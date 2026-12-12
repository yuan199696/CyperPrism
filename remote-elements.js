/**
 * 远程元素库：拉取 GitHub 元数据、克隆 / 更新元素仓库、校验 .CPE 内容。
 *
 * 所有 git 操作都通过 execFile 参数数组执行，不经过 shell。
 * remote_element/ 已加入 .gitignore，只保存可重新拉取的远程仓库。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const PROJECT = __dirname;
const REMOTE_ROOT = path.join(PROJECT, 'remote_element');
const META_DIR = path.join(REMOTE_ROOT, 'registry');
const REPOS_DIR = path.join(REMOTE_ROOT, 'repos');
const IMPORTED_FILE = path.join(REMOTE_ROOT, 'imported.json');
const LOCAL_META_DIR = path.join(path.dirname(PROJECT), 'CyperPrismElement');
const METADATA_URL = 'https://github.com/yuan199696/CyperPrismElement.git';
const METADATA_FILE = 'elements.json';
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

function normalizeImportedRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const repoUrl = String(raw.repoUrl || raw.github_repo_url || '').trim();
  if (!validRepoUrl(repoUrl)) return null;
  return {
    repoUrl,
    author: String(raw.author || '').slice(0, 60),
    showName: String(raw.showName || raw.show_name || '').slice(0, 80),
    category: String(raw.category || '').slice(0, 80),
    commitId: validCommitId(raw.commitId) ? String(raw.commitId).trim() : '',
    importedAt: Number(raw.importedAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}

function readImportedRecords() {
  try {
    const parsed = JSON.parse(fs.readFileSync(IMPORTED_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeImportedRecord).filter(Boolean);
  } catch {
    return [];
  }
}

function writeImportedRecords(records) {
  fs.mkdirSync(REMOTE_ROOT, { recursive: true });
  const temp = `${IMPORTED_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(temp, IMPORTED_FILE);
}

function recordImported(raw) {
  const record = normalizeImportedRecord(raw);
  if (!record) throw new Error('导入记录参数不合法');
  if (!record.commitId) throw new Error('导入记录缺少 commit id');
  const records = readImportedRecords();
  const index = records.findIndex((item) => item.repoUrl.toLowerCase() === record.repoUrl.toLowerCase());
  if (index >= 0) {
    record.importedAt = records[index].importedAt || record.importedAt;
    records[index] = record;
  } else {
    records.push(record);
  }
  writeImportedRecords(records);
  return record;
}

async function remoteHead(repoUrl, mirror = '') {
  if (!validRepoUrl(repoUrl)) return { ok: false, error: '仓库地址无效' };
  const result = await git(['ls-remote', applyMirror(repoUrl, mirror), 'HEAD'], PROJECT, 30000);
  if (!result.ok) return { ok: false, error: result.stderr || result.error || 'git ls-remote 失败' };
  const match = result.stdout.match(/^([0-9a-f]{7,64})\s+HEAD/mi);
  if (!match) return { ok: false, error: '无法读取远端 HEAD' };
  return { ok: true, commitId: match[1] };
}

async function checkImportedUpdates({ mirror = '', repoUrls = [] } = {}) {
  const records = readImportedRecords();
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

function repoSlug(url) {
  let name = 'element';
  try {
    const parsed = new URL(url);
    const base = parsed.pathname.split('/').filter(Boolean).pop() || 'element';
    name = base.replace(/\.git$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 48) || 'element';
  } catch {
    /* ignore */
  }
  const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 10);
  return `${name}-${hash}`;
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

function normalizeMetadataItems(raw) {
  if (!Array.isArray(raw)) throw new Error('elements.json 必须是 JSON 数组');
  const seen = new Set();
  const items = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const type = String(entry.type || 'element').trim();
    if (type !== 'element') continue;
    const repoUrl = String(entry.github_repo_url || '').trim();
    if (!validRepoUrl(repoUrl)) continue;
    const key = repoUrl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const showName = String(entry.show_name || entry.name || '未命名元素').trim().slice(0, 80) || '未命名元素';
    const author = String(entry.author || '未知作者').trim().slice(0, 60) || '未知作者';
    const category = String(entry.category || '自定义').trim().slice(0, 40) || '自定义';
    const id = String(entry.id || crypto.createHash('sha1').update(repoUrl).digest('hex').slice(0, 10)).trim();
    items.push({ type: 'element', id, author, show_name: showName, category, github_repo_url: repoUrl });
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
  return normalizeMetadataItems(raw);
}

function readLocalFallback() {
  try {
    return readMetadataFrom(LOCAL_META_DIR);
  } catch {
    return null;
  }
}

async function refreshMetadata({ mirror = '' } = {}) {
  let source = 'remote';
  let items = null;
  let remoteError = '';
  try {
    await ensureRepo(META_DIR, METADATA_URL, mirror);
    items = readMetadataFrom(META_DIR);
  } catch (error) {
    remoteError = error?.message || String(error);
    // 网络不可用或远端仓库为空时，优先使用本地已有缓存，再回退到本地元数据仓库。
    try {
      items = readMetadataFrom(META_DIR);
      source = 'cache';
    } catch {
      items = readLocalFallback();
      if (items) {
        source = 'local';
        fs.mkdirSync(META_DIR, { recursive: true });
        fs.writeFileSync(path.join(META_DIR, METADATA_FILE), JSON.stringify(items, null, 2), 'utf8');
      }
    }
  }
  if (!items || !Array.isArray(items)) {
    throw new Error(`拉取远程元素库失败：${remoteError || '没有可用元数据'}`);
  }
  return { ok: true, items, source, metadataUrl: METADATA_URL };
}

function validateElementRepoContents(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== '.git');
  const cpeFiles = [];
  const illegal = [];
  for (const entry of entries) {
    if (entry.isFile() && /\.cpe$/i.test(entry.name)) {
      cpeFiles.push(entry.name);
    } else if (entry.isFile() && entry.name === 'README.md') {
      // optional
    } else {
      illegal.push(entry.name);
    }
  }
  if (illegal.length) {
    throw Object.assign(new Error(`非法元素仓库：只允许 .CPE 文件和 README.md，发现 ${illegal.slice(0, 5).join('、')}`), { status: 422 });
  }
  if (!cpeFiles.length) {
    throw Object.assign(new Error('非法元素仓库：至少需要包含一个 .CPE 文件'), { status: 422 });
  }
  return { cpeFiles, entries };
}

async function importRemoteElement({ repoUrl, mirror = '' } = {}) {
  const url = String(repoUrl || '').trim();
  if (!validRepoUrl(url)) throw Object.assign(new Error('github_repo_url 不是有效的 HTTP(S) 仓库地址'), { status: 400 });
  const dir = path.join(REPOS_DIR, repoSlug(url));
  let invalid = false;
  try {
    await ensureRepo(dir, url, mirror);
    const { cpeFiles } = validateElementRepoContents(dir);
    const files = [];
    let total = 0;
    for (const name of cpeFiles) {
      const filePath = path.join(dir, name);
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      total += stat.size;
      if (total > 20 * 1024 * 1024) {
        invalid = true;
        throw Object.assign(new Error('元素包总大小超过 20MB 限制'), { status: 422 });
      }
      files.push({ name, base64: fs.readFileSync(filePath).toString('base64') });
    }
    if (!files.length) throw Object.assign(new Error('非法元素仓库：没有可读取的 .CPE 文件'), { status: 422 });
    const head = await git(['rev-parse', 'HEAD'], dir, 20000);
    return {
      ok: true,
      repoUrl: url,
      repoDir: path.relative(PROJECT, dir).replace(/\\/g, '/'),
      commitId: head.ok ? head.stdout.trim() : '',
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
  refreshMetadata,
  importRemoteElement,
  validateElementRepoContents,
  normalizeMetadataItems,
  applyMirror,
  readImportedRecords,
  recordImported,
  remoteHead,
  checkImportedUpdates,
};
