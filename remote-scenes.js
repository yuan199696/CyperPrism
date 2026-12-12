/**
 * 共创场景库：拉取 GitHub 元数据、克隆 / 更新场景作者仓库、校验 .CPS 内容。
 *
 * 所有 git 操作都通过 execFile 参数数组执行，不经过 shell。
 * remote_scene/ 只保存可重新拉取的远程仓库和导入记录。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const PROJECT = __dirname;
const REMOTE_ROOT = path.join(PROJECT, 'remote_scene');
const META_DIR = path.join(REMOTE_ROOT, 'registry');
const REPOS_DIR = path.join(REMOTE_ROOT, 'repos');
const IMPORTED_FILE = path.join(REMOTE_ROOT, 'imported.json');
const LOCAL_META_DIR = path.join(path.dirname(PROJECT), 'CyperPrismScene');
const METADATA_URL = 'https://github.com/yuan199696/CyperPrismScene.git';
const RAW_METADATA_URL = 'https://raw.githubusercontent.com/yuan199696/CyperPrismScene/main/scenes.json';
const METADATA_FILE = 'scenes.json';
const GIT_TIMEOUT = 120000;

function git(args, cwd = PROJECT, timeout = GIT_TIMEOUT) {
  return new Promise((resolve) => {
    execFile('git', args, {
      cwd,
      timeout,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: error ? (error.message || String(error)) : '',
      });
    });
  });
}

function applyMirror(url, mirror) {
  const prefix = String(mirror || '').trim().replace(/\/+$/, '');
  if (!prefix) return url;
  return `${prefix}/${url}`;
}

function validRepoUrl(raw) {
  const value = String(raw || '').trim();
  if (!value || /[\s\u0000-\u001f]/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validCommitId(raw) {
  return /^[0-9a-f]{7,64}$/i.test(String(raw || '').trim());
}

function normalizeCategory(raw) {
  const rawParts = String(raw || '')
    .split(/[\/／]/)
    .map((part) => part.replace(/\s+/g, '').slice(0, 16))
    .filter(Boolean);
  const parts = [];
  const seen = new Set();
  for (const part of rawParts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(part);
    if (parts.length >= 3) break;
  }
  return parts.length ? parts.join('/') : '自定义';
}

function normalizeSceneMetadataItems(raw) {
  if (!Array.isArray(raw)) throw new Error(`${METADATA_FILE} 必须是 JSON 数组`);
  const seen = new Set();
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const type = String(entry.type || 'scene').trim();
    if (type !== 'scene') continue;
    const repoUrl = String(entry.github_repo_url || '').trim();
    if (!validRepoUrl(repoUrl)) continue;
    const key = repoUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const showName = String(entry.show_name || entry.name || '未命名场景').trim().slice(0, 80) || '未命名场景';
    const author = String(entry.author || '未知作者').trim().slice(0, 60) || '未知作者';
    const category = normalizeCategory(entry.category || '自定义');
    const id = String(entry.id || crypto.createHash('sha1').update(repoUrl).digest('hex').slice(0, 10)).trim();
    items.push({ type: 'scene', id, author, show_name: showName, category, github_repo_url: repoUrl });
  }
  return items;
}

function readMetadataFrom(dir) {
  const file = path.join(dir, METADATA_FILE);
  if (!fs.existsSync(file)) throw new Error(`元数据文件不存在：${METADATA_FILE}`);
  const text = fs.readFileSync(file, 'utf8');
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`${METADATA_FILE} 不是有效的 JSON`);
  }
  return normalizeSceneMetadataItems(raw);
}

function readLocalFallback() {
  try {
    return readMetadataFrom(LOCAL_META_DIR);
  } catch {
    return null;
  }
}

async function ensureRepo(dir, repoUrl, mirror) {
  const cloneUrl = applyMirror(repoUrl, mirror);
  const hasGit = fs.existsSync(path.join(dir, '.git'));
  if (hasGit) {
    const setUrl = await git(['remote', 'set-url', 'origin', cloneUrl], dir);
    if (!setUrl.ok) throw new Error(setUrl.stderr || setUrl.error || 'git remote 设置失败');
    const pull = await git(['pull', '--ff-only'], dir);
    if (!pull.ok) throw new Error(pull.stderr || pull.error || 'git pull 失败');
    return { dir, cloneUrl, fresh: false };
  }
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const clone = await git(['clone', cloneUrl, dir]);
  if (!clone.ok) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(clone.stderr || clone.error || 'git clone 失败');
  }
  return { dir, cloneUrl, fresh: true };
}

/** 新克隆元数据仓库到临时目录，成功后替换旧缓存，避免旧空仓库阻断更新。 */
async function recloneMetadataRepo(cloneUrl) {
  const temp = `${META_DIR}.tmp-${process.pid}-${Date.now()}`;
  fs.rmSync(temp, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(temp), { recursive: true });
  const clone = await git(['clone', cloneUrl, temp]);
  if (!clone.ok) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw new Error(clone.stderr || clone.error || 'git clone 失败');
  }
  fs.rmSync(META_DIR, { recursive: true, force: true });
  fs.renameSync(temp, META_DIR);
}

/**
 * 元数据仓库是只读缓存，可以安全丢弃本地改动。
 * 兼容早期克隆到的空仓库/本地 fallback 文件导致的 git pull 失败。
 */
async function ensureMetadataRepo(mirror) {
  const cloneUrl = applyMirror(METADATA_URL, mirror);
  const hasGit = fs.existsSync(path.join(META_DIR, '.git'));
  if (!hasGit) {
    fs.rmSync(META_DIR, { recursive: true, force: true });
    return ensureRepo(META_DIR, METADATA_URL, mirror);
  }

  const setUrl = await git(['remote', 'set-url', 'origin', cloneUrl], META_DIR);
  if (!setUrl.ok) throw new Error(setUrl.stderr || setUrl.error || 'git remote 设置失败');

  const head = await git(['rev-parse', '--verify', 'HEAD'], META_DIR, 20000);
  if (!head.ok) {
    // 早期远程仓库为空时克隆出来的 .git：没有本地提交，直接重新克隆。
    await recloneMetadataRepo(cloneUrl);
    return;
  }

  const fetch = await git(['fetch', 'origin'], META_DIR, 90000);
  if (fetch.ok) {
    let branch = 'main';
    let remote = await git(['rev-parse', '--verify', 'origin/main'], META_DIR, 20000);
    if (!remote.ok) {
      branch = 'master';
      remote = await git(['rev-parse', '--verify', 'origin/master'], META_DIR, 20000);
    }
    if (remote.ok) {
      // 去掉本地 fallback 文件 / 本地改动，再对齐远端；缓存仓库只读，不会丢用户数据。
      try {
        fs.rmSync(path.join(META_DIR, METADATA_FILE), { force: true });
      } catch {
        /* ignore */
      }
      const reset = await git(['reset', '--hard', `origin/${branch}`], META_DIR, 30000);
      if (reset.ok) return;
    }
  }

  // 最后尝试普通 pull；若远端不可达保留旧缓存，由上层 fallback 到 cache/local。
  const pull = await git(['pull', '--ff-only'], META_DIR);
  if (pull.ok) return;
  throw new Error(pull.stderr || pull.error || '元数据仓库更新失败');
}

/** 直接读取 GitHub raw 元数据，避免元数据仓库 clone/pull 失败或网络卡住。 */
async function fetchMetadataFromRaw(mirror = '') {
  const prefix = String(mirror || '').trim().replace(/\/+$/, '');
  const candidates = [];
  if (prefix) candidates.push(`${prefix}/${RAW_METADATA_URL}`);
  candidates.push(RAW_METADATA_URL);
  let lastError = null;
  for (const url of candidates) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { 'user-agent': 'CyberPrism' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        throw new Error(`${METADATA_FILE} 不是有效的 JSON`);
      }
      const items = normalizeSceneMetadataItems(raw);
      fs.mkdirSync(META_DIR, { recursive: true });
      fs.writeFileSync(path.join(META_DIR, METADATA_FILE), JSON.stringify(items, null, 2), 'utf8');
      return items;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError || new Error('读取远程元数据失败');
}

async function refreshSceneMetadata({ mirror = '' } = {}) {
  let source = 'remote';
  let items = null;
  let remoteError = '';
  try {
    items = await fetchMetadataFromRaw(mirror);
  } catch (rawError) {
    remoteError = rawError?.message || String(rawError);
    // 网络失败时优先使用已有缓存，避免界面长时间卡住。
    try {
      items = readMetadataFrom(META_DIR);
      source = 'cache';
    } catch {
      try {
        await ensureMetadataRepo(mirror);
        items = readMetadataFrom(META_DIR);
      } catch (error) {
        remoteError = error?.message || remoteError;
        items = readLocalFallback();
        if (items) {
          source = 'local';
          fs.mkdirSync(META_DIR, { recursive: true });
          fs.writeFileSync(path.join(META_DIR, METADATA_FILE), JSON.stringify(items, null, 2), 'utf8');
        }
      }
    }
  }
  if (!items || !Array.isArray(items)) {
    throw new Error(`拉取共创场景库失败：${remoteError || '没有可用元数据'}`);
  }
  return { ok: true, items, source, metadataUrl: METADATA_URL };
}

function repoSlug(url) {
  let name = 'scene';
  try {
    const parsed = new URL(url);
    const base = parsed.pathname.split('/').filter(Boolean).pop() || 'scene';
    name = base.replace(/\.git$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 48) || 'scene';
  } catch {
    /* ignore */
  }
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 10);
  return `${name}-${hash}`;
}

function validateSceneRepoContents(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== '.git');
  const cpsFiles = [];
  const readmes = [];
  const illegal = [];
  for (const entry of entries) {
    if (entry.isFile() && /\.cps$/i.test(entry.name)) {
      cpsFiles.push(entry.name);
    } else if (entry.isFile() && /^readme(?:\.[a-z0-9]+)?$/i.test(entry.name)) {
      readmes.push(entry.name);
    } else {
      illegal.push(entry.isDirectory() ? `${entry.name}/` : entry.name);
    }
  }
  if (illegal.length) {
    throw Object.assign(new Error(`非法场景仓库：只允许 .CPS 文件和最多一个 README，发现 ${illegal.slice(0, 5).join('、')}`), { status: 422 });
  }
  if (readmes.length > 1) {
    throw Object.assign(new Error(`非法场景仓库：最多只能包含一个 README，发现 ${readmes.length} 个`), { status: 422 });
  }
  if (!cpsFiles.length) {
    throw Object.assign(new Error('非法场景仓库：至少需要包含一个 .CPS 文件'), { status: 422 });
  }
  return { cpsFiles, readmes, entries };
}

function normalizeSceneImportedRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const repoUrl = String(raw.repoUrl || raw.github_repo_url || '').trim();
  if (!validRepoUrl(repoUrl)) return null;
  const sceneUids = Array.isArray(raw.sceneUids)
    ? raw.sceneUids.map((uid) => String(uid || '').trim()).filter((uid) => /^SCENE[A-Za-z0-9]{16}$/.test(uid))
    : [];
  const sceneMappings = Array.isArray(raw.sceneMappings || raw.scene_mappings)
    ? (raw.sceneMappings || raw.scene_mappings)
      .map((entry) => {
        const sourceUid = String(entry?.sourceUid || entry?.source_uid || '').trim();
        const localUid = String(entry?.localUid || entry?.local_uid || '').trim();
        if (!/^SCENE[A-Za-z0-9]{16}$/.test(sourceUid) || !/^SCENE[A-Za-z0-9]{16}$/.test(localUid)) return null;
        return { sourceUid, localUid };
      })
      .filter(Boolean)
    : [];
  return {
    repoUrl,
    author: String(raw.author || '').slice(0, 60),
    showName: String(raw.showName || raw.show_name || '').slice(0, 80),
    category: normalizeCategory(raw.category || ''),
    commitId: validCommitId(raw.commitId || raw.commit_id) ? String(raw.commitId || raw.commit_id).trim() : '',
    sceneUids: [...new Set(sceneUids)],
    sceneMappings,
    importedAt: Number(raw.importedAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function readSceneImportedRecords() {
  try {
    const parsed = JSON.parse(fs.readFileSync(IMPORTED_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeSceneImportedRecord).filter(Boolean);
  } catch {
    return [];
  }
}

function writeSceneImportedRecords(records) {
  fs.mkdirSync(REMOTE_ROOT, { recursive: true });
  const serialized = records.map((record) => ({
    author: record.author,
    show_name: record.showName,
    github_repo_url: record.repoUrl,
    commit_id: record.commitId,
    category: record.category,
    sceneUids: record.sceneUids,
    scene_mappings: record.sceneMappings,
    importedAt: record.importedAt,
    updatedAt: record.updatedAt,
  }));
  const temp = `${IMPORTED_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(serialized, null, 2), 'utf8');
  fs.renameSync(temp, IMPORTED_FILE);
}

function recordSceneImported(raw) {
  const record = normalizeSceneImportedRecord(raw);
  if (!record) throw new Error('导入记录参数不合法');
  if (!record.commitId) throw new Error('导入记录缺少 commit id');
  const records = readSceneImportedRecords();
  const index = records.findIndex((item) => item.repoUrl.toLowerCase() === record.repoUrl.toLowerCase());
  if (index >= 0) {
    record.importedAt = records[index].importedAt || record.importedAt;
    records[index] = record;
  } else {
    records.push(record);
  }
  writeSceneImportedRecords(records);
  return record;
}

/** 场景被删除时，从共创场景导入记录中移除该本地 UID；记录清空后整条移除。 */
function removeImportedScene(localUid) {
  const uid = String(localUid || '').trim();
  if (!/^SCENE[A-Za-z0-9]{16}$/.test(uid)) return { changed: false, recordRemoved: false };
  const records = readSceneImportedRecords();
  const next = [];
  let changed = false;
  let recordRemoved = false;
  for (const record of records) {
    const hadScene = record.sceneUids.includes(uid);
    if (!hadScene) {
      next.push(record);
      continue;
    }
    changed = true;
    record.sceneUids = record.sceneUids.filter((sceneUid) => sceneUid !== uid);
    record.sceneMappings = record.sceneMappings.filter((mapping) => mapping.localUid !== uid);
    if (!record.sceneUids.length) {
      recordRemoved = true;
      continue;
    }
    record.updatedAt = Date.now();
    next.push(record);
  }
  if (changed) writeSceneImportedRecords(next);
  return { changed, recordRemoved };
}

async function remoteHead(repoUrl, mirror = '') {
  if (!validRepoUrl(repoUrl)) return { ok: false, error: '仓库地址无效' };
  const result = await git(['ls-remote', applyMirror(repoUrl, mirror), 'HEAD'], PROJECT, 30000);
  if (!result.ok) return { ok: false, error: result.stderr || result.error || 'git ls-remote 失败' };
  const match = result.stdout.match(/^([0-9a-f]{7,64})\s+HEAD/mi);
  if (!match) return { ok: false, error: '无法读取远端 HEAD' };
  return { ok: true, commitId: match[1] };
}

async function checkSceneImportedUpdates({ mirror = '', repoUrls = [] } = {}) {
  const records = readSceneImportedRecords();
  const wanted = new Set((Array.isArray(repoUrls) ? repoUrls : []).map((url) => String(url || '').trim().toLowerCase()));
  const results = {};
  await Promise.all(records.map(async (record) => {
    if (wanted.size && !wanted.has(record.repoUrl.toLowerCase())) return;
    const head = await remoteHead(record.repoUrl, mirror);
    results[record.repoUrl] = {
      currentCommitId: record.commitId,
      latestCommitId: head.ok ? head.commitId : '',
      hasUpdate: Boolean(head.ok && record.commitId && head.commitId.toLowerCase() !== record.commitId.toLowerCase()),
      error: head.ok ? '' : (head.error || '检查更新失败'),
    };
  }));
  return { records, updates: results };
}

async function importRemoteScene({ repoUrl, mirror = '' } = {}) {
  const url = String(repoUrl || '').trim();
  if (!validRepoUrl(url)) throw Object.assign(new Error('github_repo_url 不是有效的 HTTP(S) 仓库地址'), { status: 400 });
  const dir = path.join(REPOS_DIR, repoSlug(url));
  let invalid = false;
  try {
    await ensureRepo(dir, url, mirror);
    const { cpsFiles, readmes } = validateSceneRepoContents(dir);
    const files = [];
    let total = 0;
    for (const name of cpsFiles) {
      const filePath = path.join(dir, name);
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      total += stat.size;
      if (total > 64 * 1024 * 1024) {
        invalid = true;
        throw Object.assign(new Error('场景包总大小超过 64MB 限制'), { status: 422 });
      }
      files.push({ name, base64: fs.readFileSync(filePath).toString('base64') });
    }
    if (!files.length) throw Object.assign(new Error('非法场景仓库：没有可读取的 .CPS 文件'), { status: 422 });
    const head = await git(['rev-parse', 'HEAD'], dir, 20000);
    return {
      ok: true,
      repoUrl: url,
      repoDir: path.relative(PROJECT, dir).replace(/\\/g, '/'),
      commitId: head.ok ? head.stdout.trim() : '',
      readme: readmes[0] || '',
      files,
    };
  } catch (error) {
    if (invalid || error?.status === 422) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    throw error;
  }
}

module.exports = {
  refreshSceneMetadata,
  importRemoteScene,
  validateSceneRepoContents,
  normalizeSceneMetadataItems,
  normalizeSceneImportedRecord,
  applyMirror,
  readSceneImportedRecords,
  recordSceneImported,
  removeImportedScene,
  remoteHead,
  checkSceneImportedUpdates,
  METADATA_URL,
};
