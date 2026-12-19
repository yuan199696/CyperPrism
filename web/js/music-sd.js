/**
 * 音乐到 SD 卡 · 本地目录推送
 * ============================================================================
 * 首页「音频律动频谱环」调参弹窗里的本地音乐/歌词 → 设备 SD 卡推送 UI。
 * 触发条件：单元素场景 app.elementSceneKind === 3；或 Lead 标记的含 ring 多元素
 * DIY 场景 app.hasMusicRing === true（此时 elementSceneKind 可能为 0/undefined）。
 *
 * 设计约束（见 D:\Temp\music-sd-ui-contract.md）：
 *   - 本文件自包含：不 import 其它模块，不改 app.js / index.html / CSS / server。
 *   - 唯一 UI 入口：renderMusicSdPanel({ container, app, device, toast })。
 *   - 每次 renderComposer() 重建 #paramList 时都可以再次调用；已选文件、目录名、
 *     上传结果、设备状态按「场景」保存在模块内，不会因重渲染丢失。
 *   - 所有文件/目录/曲目/设备错误文本都用 textContent 写入（绝不拼 innerHTML）。
 *   - 上传顺序：音乐（.mp3/.wav/.flac）按文件名排序优先，歌词（.lrc/.txt）随后；逐个
 *     XHR multipart POST（字段 file），带 `?name=` 冗余文件名；结束后重扫并刷新状态。
 *
 * 除 renderMusicSdPanel 外，下面 export 的纯函数/请求函数是为了在 Node 中做单元
 * 测试（也可供 Lead 复用）；它们不依赖 DOM，模块 import 时也不会访问 window/document。
 */

const SCENE_KIND_MUSIC_RING = 3;
const STYLE_ID = 'music-sd-style';

const MAX_FILE_BYTES = 40 * 1024 * 1024;
const MAX_SCAN_ENTRIES = 6000;
const MAX_SCAN_DEPTH = 24;
const MAX_VISIBLE_FILES = 300;
const MAX_TRACK_CHIPS = 200;
const MAX_VISIBLE_FAILURES = 80;
const STATUS_TIMEOUT_MS = 10000;
const RELOAD_TIMEOUT_MS = 20000;
const FILES_TIMEOUT_MS = 8000;
const DELETE_TIMEOUT_MS = 20000;
const STATUS_AUTO_REFRESH_MS = 30000;
const STATUS_ERROR_RETRY_MS = 15000;

const MUSIC_EXTS = new Set(['mp3', 'wav', 'flac']);
const LYRIC_EXTS = new Set(['lrc', 'txt']);

/* ========================================================================== */
/* 1. 纯函数：文件名、选择/Dedupe 结果、格式化                                 */
/* ========================================================================== */

/** 取 basename（同时兼容 / 与 \\；只用于本地路径 → SD 文件名）。 */
export function baseNameOf(value) {
  const text = String(value ?? '');
  if (!text) return '';
  const parts = text.split(/[\\/]/);
  return parts[parts.length - 1] || '';
}

function extensionOf(name) {
  const base = baseNameOf(name);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

function stripLeadingBom(text) {
  return String(text || '').replace(/^\uFEFF/, '');
}

/**
 * 识别歌词文件字节编码：UTF-8 原样上传；UTF-16 BOM 或 GB18030/GBK 的中文 txt
 * 在浏览器里转成 UTF-8，避免设备端只认 UTF-8 而出现乱码或空白歌词。
 * 返回 null 表示无法可靠识别（调用方保留原文件，不改写内容）。
 */
export function decodeLyricBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || []);
  const TD = globalThis.TextDecoder;
  if (typeof TD !== 'function' || !bytes.length) return null;
  try {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return { needsConversion: false, encoding: 'utf-8', text: '' };
    }
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
      const text = stripLeadingBom(new TD('utf-16le').decode(bytes));
      return { needsConversion: true, encoding: 'utf-16le', text };
    }
    if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
      const text = stripLeadingBom(new TD('utf-16be').decode(bytes));
      return { needsConversion: true, encoding: 'utf-16be', text };
    }
    // 严格 UTF-8 成功：保持原文件字节不变（已有的 BOM/换行由设备端处理）。
    try {
      new TD('utf-8', { fatal: true }).decode(bytes);
      return { needsConversion: false, encoding: 'utf-8', text: '' };
    } catch {
      /* 不是合法 UTF-8，继续尝试中文常见编码 */
    }
    for (const encoding of ['gb18030', 'gbk', 'gb2312']) {
      try {
        const text = stripLeadingBom(new TD(encoding, { fatal: true }).decode(bytes));
        return { needsConversion: true, encoding, text };
      } catch {
        /* try next encoding */
      }
    }
  } catch {
    /* TextDecoder 不支持该 encoding，保留原文件 */
  }
  return null;
}

/**
 * 上传前处理歌词文件：.lrc / .txt 的 GBK / UTF-16 等编码转 UTF-8；
 * 其它情况原样返回原 File（文件名、扩展名保持不变，设备端按原名写入 SD）。
 */
export async function prepareLyricUploadFile(file) {
  try {
    const name = String(file && file.name || '');
    if (!/\.(?:lrc|txt)$/i.test(name)) return file;
    if (!file || typeof file.arrayBuffer !== 'function') return file;
    if (typeof File !== 'function') return file;
    const info = decodeLyricBytes(new Uint8Array(await file.arrayBuffer()));
    if (!info || !info.needsConversion) return file;
    return new File([stripLeadingBom(info.text)], name, { type: 'text/plain;charset=utf-8' });
  } catch {
    return file;
  }
}

/**
 * 按扩展名（大小写不敏感）分类：音乐 .mp3/.wav/.flac、歌词 .lrc/.txt，其它/隐藏返回 null。
 * .txt 可以是带 [mm:ss] 时间戳的歌词，也可以是纯文本歌词（设备端会按曲目时长
 * 自适应分配每句时间；GB18030/UTF-16 的 txt 会在上传前自动转成 UTF-8）。
 * 只认 basename 的扩展名；不以 `.` 开头的隐藏文件一律忽略。
 */
export function classifyMusicFile(name) {
  const base = baseNameOf(name);
  if (!base || base.startsWith('.')) return null;
  const ext = extensionOf(base);
  if (MUSIC_EXTS.has(ext)) return 'music';
  if (LYRIC_EXTS.has(ext)) return 'lyrics';
  return null;
}

function dedupeKeyOf(name) {
  const text = String(name || '');
  try {
    return (typeof text.normalize === 'function' ? text.normalize('NFC') : text).toLowerCase();
  } catch {
    return text.toLowerCase();
  }
}

function hasHiddenSegment(path, stripSegments = 0) {
  const segments = String(path || '').split(/[\\/]/).filter((seg) => seg !== '');
  return segments.slice(Math.max(0, stripSegments)).some((seg) => seg.startsWith('.'));
}

function compareNames(a, b) {
  const sa = String(a ?? '');
  const sb = String(b ?? '');
  try {
    const diff = sa.localeCompare(sb, 'zh-CN', { numeric: true, sensitivity: 'base' });
    if (diff !== 0) return diff;
  } catch {
    /* localeCompare 不可用时退回码点序 */
  }
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

/** 上传队列顺序：音乐（按文件名自然序）→ 歌词（按文件名自然序）。 */
function compareQueueEntries(a, b) {
  if (a.kind !== b.kind) return a.kind === 'music' ? -1 : 1;
  return compareNames(a.name, b.name) || compareNames(a.path || '', b.path || '');
}

function emptySelection() {
  return {
    items: [],
    dirName: '',
    source: 'files',
    musicCount: 0,
    lyricsCount: 0,
    overridden: 0,
    lyricPreferred: 0,
    unpairedLyrics: 0,
    ignored: 0,
    largeCount: 0,
    totalBytes: 0,
    errors: 0,
    truncated: false,
    visited: 0,
  };
}

/**
 * 把扫描到的候选文件整理成「选择结果」：
 *   - 仅保留 .mp3/.wav/.flac/.lrc/.txt（.txt 为歌词）；忽略隐藏文件、隐藏目录内文件、其它文件；
 *   - 歌词只有在本次选择中存在同名音乐时才保留；没有对应音乐的 .lrc/.txt 直接跳过，
 *     不单独上传；
 *   - 只取 basename 作为 SD 文件名；重名（大小写不敏感，FAT32 语义）保留先出现的一份，
 *     后续重复项直接跳过，不覆盖；
 *   - 依次按 音乐→歌词、文件名词典序 排出上传顺序；
 *   - 保留原始 name 大小写与 File 对象（上传时 filename 用原名）。
 *
 * @param {Array<{file: File, name?: string, path?: string}>|File[]} rawItems
 * @param {{dirName?: string, source?: string, stripPathSegments?: number}} [options]
 */
export function buildMusicSelection(rawItems, options = {}) {
  const list = rawItems == null ? [] : Array.from(rawItems);
  const strip = Math.max(0, Math.floor(Number(options.stripPathSegments) || 0));
  const map = new Map();
  let ignored = 0;
  let overridden = 0;

  for (const raw of list) {
    if (!raw) {
      ignored += 1;
      continue;
    }
    const file = raw.file || raw;
    let fileRelative = '';
    try {
      fileRelative = typeof file.webkitRelativePath === 'string' ? file.webkitRelativePath : '';
    } catch {
      fileRelative = '';
    }
    const rawPath = String(raw.path || fileRelative || '').trim();
    const name = baseNameOf(raw.name || (file && file.name) || rawPath);
    if (!name || name.startsWith('.') || hasHiddenSegment(rawPath, strip)) {
      ignored += 1;
      continue;
    }
    const kind = classifyMusicFile(name);
    if (!kind) {
      ignored += 1;
      continue;
    }
    let size = 0;
    try {
      const n = Number(file && file.size);
      size = Number.isFinite(n) && n > 0 ? n : 0;
    } catch {
      size = 0;
    }
    const key = dedupeKeyOf(name);
    if (map.has(key)) {
      // 重名文件直接跳过：保留先出现的一份，不覆盖（音频 / 歌词一致）。
      overridden += 1;
      continue;
    }
    map.set(key, {
      file,
      name,
      path: rawPath || name,
      kind,
      size,
      large: size > MAX_FILE_BYTES,
    });
  }

  /* 只有歌词、没有对应的同名音乐时不上传：按 basename（NFC + 大小写不敏感）
     匹配本次选择中的音乐；配不上的 .lrc/.txt 不进入上传队列。 */
  const musicStems = new Set();
  for (const item of map.values()) {
    if (item.kind !== 'music') continue;
    musicStems.add(dedupeKeyOf(item.name.slice(0, item.name.lastIndexOf('.'))));
  }
  let unpairedLyrics = 0;
  for (const [key, item] of [...map]) {
    if (item.kind !== 'lyrics') continue;
    const stem = item.name.slice(0, item.name.lastIndexOf('.'));
    if (!musicStems.has(dedupeKeyOf(stem))) {
      map.delete(key);
      unpairedLyrics += 1;
    }
  }

  /* 同名歌词同时有 .lrc 和 .txt 时优先 .lrc（LRC 的时间轴更精确），跳过 .txt。 */
  let lyricPreferred = 0;
  const lyricByStem = new Map();
  for (const [key, item] of map) {
    if (item.kind !== 'lyrics') continue;
    const stem = item.name.slice(0, item.name.lastIndexOf('.'));
    const sk = dedupeKeyOf(stem);
    let group = lyricByStem.get(sk);
    if (!group) { group = { lrc: null, txt: null }; lyricByStem.set(sk, group); }
    const ext = extensionOf(item.name);
    if (ext === 'lrc') group.lrc = key;
    else if (ext === 'txt') group.txt = key;
  }
  for (const group of lyricByStem.values()) {
    if (group.lrc && group.txt) {
      map.delete(group.txt);
      lyricPreferred += 1;
    }
  }

  const items = [...map.values()].sort(compareQueueEntries);
  let musicCount = 0;
  let lyricsCount = 0;
  let largeCount = 0;
  let totalBytes = 0;
  for (const item of items) {
    if (item.kind === 'music') musicCount += 1;
    else lyricsCount += 1;
    if (item.large) largeCount += 1;
    totalBytes += item.size;
  }

  return {
    items,
    dirName: String(options.dirName || '').trim(),
    source: options.source || 'files',
    musicCount,
    lyricsCount,
    overridden,
    lyricPreferred,
    unpairedLyrics,
    ignored,
    largeCount,
    totalBytes,
    errors: 0,
    truncated: false,
    visited: list.length,
  };
}

/**
 * 回退入口（<input type="file" webkitdirectory multiple> 或普通 multiple 文件选择）
 * 的纯同步整理函数。目录选择时 webkitRelativePath 形如 "相册/子目录/a.mp3"：
 * 第一段是所选目录名（允许它是隐藏目录，因为用户明确选了它），其后的隐藏目录段忽略。
 */
export function collectMusicFilesFromFileList(fileList, options = {}) {
  const files = fileList == null ? [] : Array.from(fileList);
  const paths = files.map((file) => {
    try {
      return file && typeof file.webkitRelativePath === 'string' ? file.webkitRelativePath : '';
    } catch {
      return '';
    }
  });
  const fromDirectory = paths.some((p) => p.split(/[\\/]/).filter(Boolean).length > 1);
  let derivedDir = '';
  if (fromDirectory) {
    const first = paths.find((p) => p && p.split(/[\\/]/).filter(Boolean).length > 1) || '';
    derivedDir = first.split(/[\\/]/).filter(Boolean)[0] || '';
  }
  const raw = files.map((file, i) => ({
    file,
    name: (file && file.name) || baseNameOf(paths[i]),
    path: paths[i] || (file && file.name) || '',
  }));
  return buildMusicSelection(raw, {
    dirName: options.dirName !== undefined ? options.dirName : derivedDir,
    source: fromDirectory ? 'directory' : 'files',
    stripPathSegments: fromDirectory ? 1 : 0,
  });
}

async function listDirectoryEntries(dir) {
  const out = [];
  if (typeof dir.values === 'function') {
    for await (const entry of dir.values()) out.push(entry);
  } else if (typeof dir.entries === 'function') {
    for await (const pair of dir.entries()) out.push(Array.isArray(pair) ? pair[1] : pair);
  } else if (typeof dir[Symbol.asyncIterator] === 'function') {
    for await (const entry of dir) out.push(entry);
  } else {
    throw new Error('当前浏览器不支持读取本地目录');
  }
  out.sort((a, b) => compareNames(a && a.name, b && b.name));
  return out;
}

function isDirectoryEntry(entry) {
  if (!entry) return false;
  if (entry.kind === 'directory') return true;
  if (entry.kind === 'file') return false;
  return (
    typeof entry.values === 'function' ||
    typeof entry.entries === 'function' ||
    typeof entry[Symbol.asyncIterator] === 'function'
  );
}

/**
 * 递归扫描 FileSystemDirectoryHandle（showDirectoryPicker 的返回值）：
 *   - 忽略隐藏文件/隐藏子目录、非 .mp3/.wav/.flac/.lrc/.txt 文件；
 *   - 子目录读取失败/单文件 getFile 失败会记录 errors 并继续；根目录不可读时抛出；
 *   - 用 maxEntries / maxDepth 防止异常目录无限遍历（截断时 truncated=true）；
 *   - 所有条目名排序后遍历，保证「同名后者覆盖前者」可复现。
 *
 * @param {FileSystemDirectoryHandle} handle
 * @param {{maxEntries?: number, maxDepth?: number, dirName?: string, onProgress?: Function}} [options]
 */
export async function collectMusicFilesFromDirectory(handle, options = {}) {
  if (!handle || (typeof handle.values !== 'function' && typeof handle.entries !== 'function' && typeof handle[Symbol.asyncIterator] !== 'function')) {
    throw new Error('无效的本地目录');
  }
  const maxEntries =
    Number.isFinite(Number(options.maxEntries)) && Number(options.maxEntries) > 0
      ? Math.floor(Number(options.maxEntries))
      : MAX_SCAN_ENTRIES;
  const maxDepth =
    Number.isFinite(Number(options.maxDepth)) && Number(options.maxDepth) >= 0
      ? Math.floor(Number(options.maxDepth))
      : MAX_SCAN_DEPTH;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

  let visited = 0;
  let ignored = 0;
  let errors = 0;
  let truncated = false;
  const raw = [];

  const walk = async (dir, prefix, depth) => {
    if (truncated) return;
    if (depth > maxDepth) {
      errors += 1;
      return;
    }
    let children;
    try {
      children = await listDirectoryEntries(dir);
    } catch (err) {
      if (depth === 0) throw err;
      errors += 1;
      return;
    }
    for (const entry of children) {
      if (!entry || typeof entry.name !== 'string') continue;
      if (visited >= maxEntries) {
        truncated = true;
        break;
      }
      visited += 1;
      const name = entry.name;
      if (!name || name.startsWith('.')) {
        ignored += 1;
        continue;
      }
      const path = prefix ? `${prefix}/${name}` : name;
      if (isDirectoryEntry(entry)) {
        await walk(entry, path, depth + 1);
        if (truncated) return;
        continue;
      }
      const kind = classifyMusicFile(name);
      if (!kind || typeof entry.getFile !== 'function') {
        ignored += 1;
        continue;
      }
      try {
        const file = await entry.getFile();
        if (!file) {
          errors += 1;
          continue;
        }
        raw.push({ file, name, path });
        if (onProgress) {
          try {
            onProgress({ found: raw.length, path, ignored, errors, visited });
          } catch {
            /* 进度回调失败不影响扫描 */
          }
        }
      } catch {
        errors += 1;
      }
    }
  };

  await walk(handle, '', 0);
  const selection = buildMusicSelection(raw, {
    dirName: handle.name || options.dirName || '',
    source: 'directory',
    stripPathSegments: 0,
  });
  return {
    ...selection,
    ignored: selection.ignored + ignored,
    errors: selection.errors + errors,
    truncated: selection.truncated || truncated,
    visited,
  };
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${Math.round(n)} B`;
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || seconds === '') return '';
  const total = Number(seconds);
  if (!Number.isFinite(total)) return '';
  const s = Math.max(0, Math.floor(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function shortText(value, max = 180) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  const limit = Math.max(8, Number(max) || 180);
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function errorMessage(err) {
  if (err == null) return '未知错误';
  const name = err && err.name ? String(err.name) : '';
  if (name === 'AbortError') return '请求超时';
  let msg = '';
  try {
    msg = typeof err === 'string' ? err : String(err.message || '');
  } catch {
    msg = '';
  }
  msg = msg.trim();
  if (!msg) return '未知错误';
  if (/^(failed to fetch|fetch failed|networkerror|load failed|network request failed)\b/i.test(msg)) {
    return '网络错误，无法连接设备';
  }
  return msg;
}

function makeError(message, extra = {}) {
  const err = new Error(String(message || '未知错误'));
  for (const key of Object.keys(extra)) {
    try {
      err[key] = extra[key];
    } catch {
      /* ignore */
    }
  }
  return err;
}

function defaultFetch() {
  try {
    return typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null;
  } catch {
    return null;
  }
}

function normalizeBase(value) {
  let base = String(value ?? '').trim();
  if (!base) return '';
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`;
  return base.replace(/\/+$/, '');
}

function defaultTimeout(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * 对设备做一次轻量存活探测（/api/ping）。用于上传失败后区分「真的断开」与
 * 「设备忙 / 状态轮询超时」：只有探测连续失败才把剩余文件标为未上传。
 * 返回 Promise<boolean>；不抛异常。
 */
export async function probeMusicDevice(base, options = {}) {
  const url = normalizeBase(base);
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : defaultFetch();
  if (!url || !fetchImpl) return false;
  const timeoutMs = defaultTimeout(options.timeoutMs, 3500);
  const attempts = Math.max(1, Math.min(4, Math.floor(Number(options.attempts) || 3)));
  const retryDelayMs = Math.max(0, Number(options.retryDelayMs) || 700);
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timer = null;
    try {
      if (controller) timer = setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, timeoutMs);
      const res = await fetchImpl(`${url}/api/ping`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (res && res.ok) {
        try { await res.json(); } catch { /* 有 2xx 响应即视为在线 */ }
        return true;
      }
    } catch {
      /* 超时 / 网络错误：重试 */
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (attempt + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
  }
  return false;
}

/* ========================================================================== */
/* 2. 设备 HTTP API（status / upload / reload）                                */
/* ========================================================================== */

/**
 * GET {base}/api/music/status → 设备状态 JSON（object）。
 * 失败抛出 Error（附带 status / code）：网络错误、超时、非 2xx、ok:false、非 JSON 都覆盖。
 */
export async function fetchMusicStatus(options = {}) {
  const base = normalizeBase(options.base);
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : defaultFetch();
  const timeoutMs = defaultTimeout(options.timeoutMs, STATUS_TIMEOUT_MS);
  if (!base) throw makeError('未设置设备地址', { code: 'no-base' });
  if (!fetchImpl) throw makeError('当前环境不支持 fetch', { code: 'no-fetch' });

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  let res;
  let text = '';
  try {
    res = await fetchImpl(`${base}/api/music/status`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    text = await res.text();
  } catch (err) {
    if (controller && controller.signal && controller.signal.aborted) {
      throw makeError('读取设备状态超时', { code: 'timeout' });
    }
    throw makeError(errorMessage(err), { code: 'network', cause: err });
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  const status = Number(res && res.status) || 0;
  if (status === 404) {
    throw makeError('设备未提供音乐接口（HTTP 404）', { status, code: 'unsupported' });
  }
  if (!res || !res.ok) {
    const msg = data && typeof data === 'object' && data.error ? String(data.error) : `设备返回 HTTP ${status || '错误'}`;
    throw makeError(msg, { status, code: 'http' });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw makeError('设备状态响应无法解析', { status, code: 'bad-json' });
  }
  if (data.ok === false) {
    throw makeError(data.error ? String(data.error) : '设备返回失败状态', { status, code: 'device' });
  }
  return data;
}

/**
 * POST {base}/api/music/reload（无 body，避免触发 CORS 预检）。
 * 404（旧固件）视为可忽略的成功；其它失败以返回值表达，不抛出：
 *   { ok, ignored, error?, status? }
 */
export async function reloadDeviceMusic(options = {}) {
  const base = normalizeBase(options.base);
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : defaultFetch();
  const timeoutMs = defaultTimeout(options.timeoutMs, RELOAD_TIMEOUT_MS);
  if (!base) return { ok: false, ignored: false, error: '未设置设备地址' };
  if (!fetchImpl) return { ok: false, ignored: false, error: '当前环境不支持 fetch' };

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  try {
    const res = await fetchImpl(`${base}/api/music/reload`, {
      method: 'POST',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    let text = '';
    try {
      text = await res.text();
    } catch {
      if (controller && controller.signal && controller.signal.aborted) {
        return { ok: false, ignored: false, error: '重扫曲库超时' };
      }
      /* 有些旧固件直接关闭连接；以 HTTP 状态为准 */
    }
    const status = Number(res && res.status) || 0;
    if (status === 404) return { ok: true, ignored: true, status };
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res || !res.ok) {
      const msg = data && typeof data === 'object' && data.error ? String(data.error) : `HTTP ${status || '错误'}`;
      return { ok: false, ignored: false, status, error: shortText(msg) };
    }
    if (data && typeof data === 'object' && data.ok === false) {
      return { ok: false, ignored: false, status, error: shortText(data.error || '设备返回失败状态') };
    }
    return { ok: true, ignored: false, status };
  } catch (err) {
    if (controller && controller.signal && controller.signal.aborted) {
      return { ok: false, ignored: false, error: '重扫曲库超时' };
    }
    return { ok: false, ignored: false, error: errorMessage(err) };
  } finally {
    clearTimeout(timer);
  }
}

/** 规范化 GET /api/music/files 的返回：音频/歌词文件 + 大小 + 所在目录（music|root）。 */
export function normalizeMusicFiles(data) {
  const source = data && typeof data === 'object' ? data : {};
  const out = [];
  if (Array.isArray(source.files)) {
    for (const raw of source.files) {
      if (!raw || typeof raw !== 'object') continue;
      const name = String(raw.name || '').trim();
      if (!name) continue;
      const size = Number(raw.size);
      out.push({
        name,
        size: Number.isFinite(size) && size >= 0 ? size : 0,
        kind: raw.kind === 'lyric' ? 'lyric' : 'audio',
        scope: raw.scope === 'root' ? 'root' : 'music',
      });
    }
  }
  out.sort((a, b) => compareNames(a.name, b.name) || compareNames(a.scope, b.scope));
  return {
    files: out,
    count: out.length,
    truncated: source.truncated === true,
  };
}

/**
 * GET {base}/api/music/files → {files,count,truncated}。
 * 失败抛出 Error（带 status / code）；404 表示旧固件不支持文件管理。
 */
export async function fetchMusicFiles(options = {}) {
  const base = normalizeBase(options.base);
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : defaultFetch();
  const timeoutMs = defaultTimeout(options.timeoutMs, FILES_TIMEOUT_MS);
  if (!base) throw makeError('未设置设备地址', { code: 'no-base' });
  if (!fetchImpl) throw makeError('当前环境不支持 fetch', { code: 'no-fetch' });

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  let res;
  let text = '';
  try {
    res = await fetchImpl(`${base}/api/music/files`, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    text = await res.text();
  } catch (err) {
    if (controller && controller.signal && controller.signal.aborted) {
      throw makeError('读取 SD 文件列表超时', { code: 'timeout' });
    }
    throw makeError(errorMessage(err), { code: 'network', cause: err });
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  const status = Number(res && res.status) || 0;
  if (status === 404) {
    throw makeError('设备未提供 SD 文件管理接口（HTTP 404）', { status, code: 'unsupported' });
  }
  if (!res || !res.ok) {
    const msg = data && typeof data === 'object' && data.error ? String(data.error) : `设备返回 HTTP ${status || '错误'}`;
    throw makeError(msg, { status, code: 'http' });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw makeError('SD 文件列表响应无法解析', { status, code: 'bad-json' });
  }
  if (data.ok === false) {
    throw makeError(data.error ? String(data.error) : '设备返回失败状态', { status, code: 'device' });
  }
  return normalizeMusicFiles(data);
}

/**
 * POST {base}/api/music/delete?name=...&scope=music|root
 * 只删除指定 SD 文件；失败抛出 Error。返回设备 JSON。
 */
export async function deleteMusicFile(options = {}) {
  const base = normalizeBase(options.base);
  const name = String(options.name || '').trim();
  const scope = String(options.scope || 'music').trim().toLowerCase() === 'root' ? 'root' : 'music';
  const fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : defaultFetch();
  const timeoutMs = defaultTimeout(options.timeoutMs, DELETE_TIMEOUT_MS);
  if (!base) throw makeError('未设置设备地址', { code: 'no-base' });
  if (!name) throw makeError('缺少要删除的文件名', { code: 'no-name' });
  if (!fetchImpl) throw makeError('当前环境不支持 fetch', { code: 'no-fetch' });

  const url = `${base}/api/music/delete?name=${encodeURIComponent(name)}&scope=${encodeURIComponent(scope)}`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  let res;
  let text = '';
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined,
    });
    text = await res.text();
  } catch (err) {
    if (controller && controller.signal && controller.signal.aborted) {
      throw makeError('删除文件超时', { code: 'timeout' });
    }
    throw makeError(errorMessage(err), { code: 'network', cause: err });
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = null; }
  }
  const status = Number(res && res.status) || 0;
  if (!res || !res.ok || (data && data.ok === false)) {
    const msg = data && typeof data === 'object' && data.error ? String(data.error) : `删除失败（HTTP ${status || '错误'}）`;
    throw makeError(msg, { status, code: 'delete' });
  }
  return data && typeof data === 'object' ? data : { ok: true };
}

/**
 * 单文件上传：XHR multipart POST，字段名 `file`、内层 filename 用原名；同时在查询串
 * 带 `?name=`（设备端 filename 中文兼容性不稳时的冗余，Lead 约定）。
 * XHR timeout=0（不自动超时）；onProgress({loaded,total,percent}) 由 upload.onprogress 驱动。
 * 成功返回设备 JSON（ok !== false）；失败 reject Error（带 status/code）。
 */
export async function uploadMusicFile(options = {}) {
  const base = normalizeBase(options.base);
  const sourceFile = options.file;
  // .txt / .lrc 歌词先做编码兼容处理（GB18030 / UTF-16 → UTF-8）；非歌词原样返回。
  const file = sourceFile ? await prepareLyricUploadFile(sourceFile) : sourceFile;
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  if (!base) throw makeError('未设置设备地址', { code: 'no-base' });
  if (!file) throw makeError('缺少要上传的文件', { code: 'no-file' });
  const fileName = String(file.name || options.name || '');
  if (!fileName) throw makeError('文件名无效', { code: 'no-name' });

  let xhr;
  try {
    xhr = typeof options.xhrFactory === 'function' ? options.xhrFactory() : new XMLHttpRequest();
    if (!xhr) throw new Error('XMLHttpRequest 不可用');
  } catch (err) {
    throw makeError(errorMessage(err), { code: 'no-xhr' });
  }

  const url = `${base}/api/music/upload?name=${encodeURIComponent(fileName)}`;

  return await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      try {
        fn(value);
      } catch {
        /* ignore */
      }
    };

    try {
      xhr.open('POST', url, true);
      // 约定：不自动超时（多 MB 文件 + 设备端流式写 SD 可能很慢）。
      xhr.timeout = 0;

      if (xhr.upload) {
        xhr.upload.onprogress = (event) => {
          if (!onProgress) return;
          let loaded = 0;
          let total = 0;
          try {
            loaded = Number(event && event.loaded) || 0;
            total = Number(event && event.total) || 0;
          } catch {
            loaded = 0;
            total = 0;
          }
          if (!(total > 0) && !(event && event.lengthComputable)) {
            total = Number(file.size) || 0;
          }
          const denom = total > 0 ? total : Number(file.size) || 0;
          const percent = denom > 0 ? Math.max(0, Math.min(100, Math.round((loaded / denom) * 100))) : 0;
          try {
            onProgress({ loaded, total: denom, percent });
          } catch {
            /* ignore */
          }
        };
      }

      xhr.onload = () => {
        const status = Number(xhr.status) || 0;
        let text = '';
        try {
          if (typeof xhr.responseText === 'string') text = xhr.responseText;
          else if (typeof xhr.response === 'string') text = xhr.response;
        } catch {
          text = '';
        }
        let data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch {
            data = null;
          }
        }
        if (status === 0) {
          finish(reject, makeError('网络错误，无法连接设备', { code: 'network' }));
          return;
        }
        if (status === 404) {
          const msg = data && data.error ? String(data.error) : '设备不支持音乐上传（HTTP 404），请升级固件';
          finish(reject, makeError(msg, { status, code: 'unsupported' }));
          return;
        }
        if (status < 200 || status >= 300) {
          let msg = data && data.error ? String(data.error) : `上传失败（HTTP ${status}）`;
          if (!data || !data.error) {
            if (status === 413) msg = '文件过大，设备拒绝接收（HTTP 413）';
            else if (status === 507) msg = '设备 SD 卡空间不足（HTTP 507）';
          }
          finish(reject, makeError(msg, { status, code: 'http' }));
          return;
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          finish(reject, makeError(`上传响应无法解析（HTTP ${status}，设备可能不支持音乐上传）`, { status, code: 'bad-json' }));
          return;
        }
        if (data.ok === false) {
          finish(reject, makeError(data.error ? String(data.error) : '设备拒绝了该文件', { status, code: 'device' }));
          return;
        }
        finish(resolve, data);
      };
      xhr.onerror = () => finish(reject, makeError('网络错误，无法连接设备', { code: 'network' }));
      xhr.ontimeout = () => finish(reject, makeError('上传超时', { code: 'timeout' }));
      xhr.onabort = () => finish(reject, makeError('上传已取消', { code: 'abort' }));

      // 不手动设置 Content-Type：让浏览器生成带 boundary 的 multipart/form-data。
      const form = new FormData();
      form.append('file', file, fileName);
      xhr.send(form);
    } catch (err) {
      finish(reject, makeError(errorMessage(err), { code: 'xhr' }));
    }
  });
}

/**
 * 顺序上传队列（单个文件一个请求，绝不并发）：
 *   - 失败记录错误并继续后续文件；若设备已离线则把剩余项标记为未上传并停止；
 *   - 重名（SD 卡已有同名文件 / 本次选择中重复）直接跳过，不覆盖、不发起上传；
 *   - 上传失败后优先用 probeOffline（/api/ping）确认是否真的离线；设备只是
 *     因为长上传忙 / 状态轮询超时，不再误报「设备已断开，未上传」；
 *   - 至少一个文件成功后 POST /api/music/reload 一次（404 忽略）；
 *   - 全失败不调用 reload（仍返回结果供页面刷新状态）。
 *
 * onEvent 事件：
 *   {type:'start', index, total, name, percent}
 *   {type:'progress', index, total, name, percent, loaded, totalBytes}
 *   {type:'file-done', index, total, name, replaced, count}
 *   {type:'file-skipped', index, total, name, reason}
 *   {type:'file-error', index, total, name, error}
 *   {type:'offline', index, total}
 *   {type:'reload-start'} / {type:'reload-done', ok, ignored, error}
 *   {type:'done', total, succeeded, skipped, skippedItems, replaced, failed}
 *
 * 返回 { total, succeeded, skipped, skippedItems:[{name,reason}], replaced, failed:[{name,error}], reload }。
 */
export async function runMusicUploadQueue(options = {}) {
  const base = normalizeBase(options.base);
  const items = Array.isArray(options.items) ? options.items.filter((item) => item && item.file) : [];
  const total = items.length;
  const onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;
  const isOffline = typeof options.isOffline === 'function' ? options.isOffline : null;
  const probeOffline = typeof options.probeOffline === 'function' ? options.probeOffline : null;
  const isDuplicate = typeof options.isDuplicate === 'function' ? options.isDuplicate : null;
  const emit = (event) => {
    if (!onEvent) return;
    try {
      onEvent(event);
    } catch {
      /* 页面回调失败不应中断上传 */
    }
  };

  const failed = [];
  const skippedItems = [];
  let succeeded = 0;
  let skipped = 0;
  let replaced = 0;

  for (let i = 0; i < total; i += 1) {
    const entry = items[i];
    let offline = false;
    try {
      offline = Boolean(isOffline && isOffline());
    } catch {
      offline = false;
    }
    if (offline) {
      for (let j = i; j < total; j += 1) failed.push({ name: items[j].name, error: '设备已断开，未上传' });
      emit({ type: 'offline', index: i + 1, total });
      break;
    }

    const index = i + 1;
    let duplicate = false;
    try {
      duplicate = Boolean(isDuplicate && isDuplicate(entry.name));
    } catch {
      duplicate = false;
    }
    if (duplicate) {
      skipped += 1;
      skippedItems.push({ name: entry.name, reason: '同名文件已存在' });
      emit({ type: 'file-skipped', index, total, name: entry.name, reason: 'exists' });
      continue;
    }
    emit({ type: 'start', index, total, name: entry.name, percent: 0 });
    try {
      const data = await uploadMusicFile({
        base,
        file: entry.file,
        xhrFactory: options.xhrFactory,
        onProgress: (progress) => {
          emit({
            type: 'progress',
            index,
            total,
            name: entry.name,
            percent: progress.percent,
            loaded: progress.loaded,
            totalBytes: progress.total,
          });
        },
      });
      if (data && data.skipped === true) {
        // 设备端发现同名文件（例如刚被别处创建）：同样跳过，不覆盖。
        skipped += 1;
        skippedItems.push({ name: entry.name, reason: '同名文件已存在' });
        emit({ type: 'file-skipped', index, total, name: entry.name, reason: 'exists' });
        continue;
      }
      succeeded += 1;
      const didReplace = Boolean(data && data.replaced === true);
      if (didReplace) replaced += 1;
      emit({
        type: 'file-done',
        index,
        total,
        name: entry.name,
        replaced: didReplace,
        count: data && data.count,
      });
    } catch (err) {
      const message = shortText(errorMessage(err), 200);
      failed.push({ name: entry.name, error: message });
      emit({ type: 'file-error', index, total, name: entry.name, error: message });

      let nowOffline = false;
      if (probeOffline) {
        try {
          nowOffline = Boolean(await probeOffline());
        } catch {
          nowOffline = false;
        }
      } else {
        try {
          nowOffline = Boolean(isOffline && isOffline());
        } catch {
          nowOffline = false;
        }
      }
      if (nowOffline && i + 1 < total) {
        for (let j = i + 1; j < total; j += 1) failed.push({ name: items[j].name, error: '设备已断开，未上传' });
        emit({ type: 'offline', index, total });
        break;
      }
    }
  }

  let reload = { ok: false, ignored: false, skipped: true, error: '' };
  if (succeeded > 0) {
    emit({ type: 'reload-start' });
    reload = await reloadDeviceMusic({ base, fetchImpl: options.fetchImpl });
    emit({
      type: 'reload-done',
      ok: Boolean(reload && reload.ok),
      ignored: Boolean(reload && reload.ignored),
      error: reload && reload.error ? String(reload.error) : '',
    });
  }

  const result = { total, succeeded, skipped, skippedItems, replaced, failed, reload };
  emit({ type: 'done', ...result });
  return result;
}

function normalizeMusicStatus(data) {
  const source = data && typeof data === 'object' ? data : {};
  const tracks = [];
  const files = [];
  if (Array.isArray(source.tracks)) {
    for (const item of source.tracks) {
      if (typeof item === 'string' || typeof item === 'number') {
        const text = String(item).trim();
        if (text) tracks.push(text);
      }
    }
  }
  if (Array.isArray(source.files)) {
    for (const item of source.files) {
      if (typeof item === 'string' || typeof item === 'number') {
        const text = String(item).trim();
        if (text) files.push(text);
      }
    }
  }
  const rawCount = Number(source.count);
  const count = Number.isFinite(rawCount) && rawCount >= 0 ? Math.floor(rawCount) : tracks.length;
  const finiteOrNull = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, n) : null;
  };
  return {
    supported: source.supported !== false,
    sd: source.sd !== false,
    sdFreeBytes: finiteOrNull(source.sdFreeBytes),
    sdTotalBytes: finiteOrNull(source.sdTotalBytes),
    ready: source.ready === true,
    count,
    title: source.title == null ? '' : String(source.title).trim(),
    playing: source.playing === true,
    paused: source.paused === true,
    pos: finiteOrNull(source.pos),
    total: finiteOrNull(source.total),
    tracks,
    files,
    lyrics: typeof source.lyrics === 'boolean' ? source.lyrics : null,
    volume: (() => {
      if (source.volume === null || source.volume === undefined || source.volume === '') return null;
      const n = Number(source.volume);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
    })(),
    uploading: source.uploading === true,
  };
}

/* ========================================================================== */
/* 3. 模块级场景状态 & device.onChange 挂接                                     */
/* ========================================================================== */

const sceneStates = new Map();
const deviceHooks = new WeakMap();

function sceneKeyFor(app) {
  const id = app && (app.id || app.type || app.sceneUid);
  return String(id || 'music-ring');
}

function createSceneState(key) {
  return {
    key,
    selection: emptySelection(),
    scanning: false,
    scanText: '',
    scanSeq: 0,
    busy: false,
    upload: null,
    finishText: '',
    result: null,
    status: null,
    statusPhase: 'idle', // idle | loading | ready | nosd | unsupported | error | offline
    statusError: '',
    statusAt: 0,
    statusSeq: 0,
    statusLoading: false,
    sdFiles: [],
    sdFilesPhase: 'idle', // idle | loading | ready | unsupported | error
    sdFilesError: '',
    sdFilesLoading: false,
    sdFilesSeq: 0,
    deletingFile: '',
    open: true,
    filesOpen: true,
    wasOnline: null,
    view: null,
    device: null,
  };
}

function getSceneState(app) {
  const key = sceneKeyFor(app);
  let state = sceneStates.get(key);
  if (!state) {
    state = createSceneState(key);
    sceneStates.set(key, state);
  } else {
    // LRU：最近使用的放最后
    sceneStates.delete(key);
    sceneStates.set(key, state);
  }
  // 状态数有上限，避免长时间切换场景积累 File 引用；正在上传的状态不淘汰。
  while (sceneStates.size > 10) {
    const oldestKey = sceneStates.keys().next().value;
    if (oldestKey === key) break;
    const oldest = sceneStates.get(oldestKey);
    if (oldest && oldest.busy) break;
    sceneStates.delete(oldestKey);
  }
  return state;
}

function notifyToast(toast, message, kind) {
  if (typeof toast !== 'function') return;
  try {
    if (kind) toast(message, kind);
    else toast(message);
  } catch {
    /* 全局 toast 失败不影响面板 */
  }
}

function repaintState(state) {
  const view = state && state.view;
  if (!view) return;
  let connected = false;
  try {
    connected = Boolean(view.isConnected && view.isConnected());
  } catch {
    connected = false;
  }
  if (!connected) return;
  try {
    view.paint();
  } catch {
    /* 渲染异常不影响上传等后台流程 */
  }
}

/**
 * 包一层 device.onChange：保留原回调（app.js 的 renderDevice），并让当前仍连通的
 * 面板同步在线/离线文字；离线→在线时自动拉一次音乐状态。实现里按 device 实例
 * 去重，重复 render 不会叠加多层 wrapper；若之后别人替换了 device.onChange，
 * 下一次 render 会再次包住新的回调。
 */
function hookDeviceChanges(device) {
  if (!device || (typeof device !== 'object' && typeof device !== 'function')) return;
  let current;
  try {
    current = device.onChange;
  } catch {
    return;
  }
  const existing = deviceHooks.get(device);
  if (existing && existing.wrapped === current) return;

  const record = {
    original: typeof current === 'function' ? current : null,
    wrapped: null,
  };
  const wrapped = function musicSdDeviceChange(...args) {
    if (record.original) {
      try {
        record.original.apply(this, args);
      } catch (err) {
        try {
          console.error('[music-sd] 设备回调异常', err);
        } catch {
          /* ignore */
        }
      }
    }
    try {
      handleDeviceChange(device);
    } catch {
      /* 面板状态同步失败不应影响 device 原有流程 */
    }
  };
  record.wrapped = wrapped;
  deviceHooks.set(device, record);
  try {
    device.onChange = wrapped;
  } catch {
    /* 只读对象：退化为不监听，仍可通过「刷新」按钮更新 */
  }
}

function handleDeviceChange(device) {
  for (const state of sceneStates.values()) {
    if (state.device !== device) continue;
    const view = state.view;
    if (!view) continue;
    let connected = false;
    try {
      connected = Boolean(view.isConnected && view.isConnected());
    } catch {
      connected = false;
    }
    if (!connected) continue;
    applyDeviceOnline(state, device);
  }
}

function isDeviceOnline(device) {
  return Boolean(device && device.online && device.base);
}

function applyDeviceOnline(state, device) {
  state.device = device || null;
  const online = isDeviceOnline(device);
  const was = state.wasOnline;
  state.wasOnline = online;

  if (!online) {
    state.statusSeq += 1;
    state.statusPhase = 'offline';
    state.statusError = '';
    state.status = null;
    state.statusAt = 0;
    state.statusLoading = false;
    state.sdFilesSeq += 1;
    state.sdFiles = [];
    state.sdFilesPhase = 'idle';
    state.sdFilesLoading = false;
    repaintState(state);
    return;
  }

  if (was !== true || state.statusPhase === 'offline' || state.statusPhase === 'idle') {
    repaintState(state);
    if (!state.busy) void loadMusicStatus(state, device);
    return;
  }
  repaintState(state);
}

function syncStateWithDevice(state, device) {
  state.device = device || null;
  const online = isDeviceOnline(device);
  const was = state.wasOnline;
  state.wasOnline = online;

  if (!online) {
    if (state.statusPhase !== 'offline' || state.status !== null || was === true) {
      state.statusSeq += 1;
      state.statusPhase = 'offline';
      state.statusError = '';
      state.status = null;
      state.statusAt = 0;
      state.statusLoading = false;
    }
    repaintState(state);
    return;
  }

  if (state.busy) {
    repaintState(state);
    return;
  }
  if (was !== true || state.statusPhase === 'offline' || state.statusPhase === 'idle') {
    void loadMusicStatus(state, device);
    return;
  }
  const age = Date.now() - (state.statusAt || 0);
  if (state.statusPhase === 'error' && age > STATUS_ERROR_RETRY_MS) {
    void loadMusicStatus(state, device);
    return;
  }
  if ((state.statusPhase === 'ready' || state.statusPhase === 'nosd') && age > STATUS_AUTO_REFRESH_MS) {
    void loadMusicStatus(state, device);
    return;
  }
  repaintState(state);
}

/**
 * 读取 /api/music/status 并更新 state。永不 reject；并发用 statusSeq 去重。
 * options.allowDuringBusy: 上传收尾阶段允许刷新；options.force: 覆盖正在 loading 的旧请求。
 */
async function loadMusicStatus(state, device, options = {}) {
  if (!state) return;
  if (!options.allowDuringBusy && state.busy) return;
  const online = isDeviceOnline(device);
  if (!online) {
    state.statusSeq += 1;
    state.statusPhase = 'offline';
    state.statusError = '';
    state.status = null;
    state.statusAt = 0;
    state.statusLoading = false;
    repaintState(state);
    return;
  }
  if (state.statusPhase === 'loading' && !options.force) return;

  const seq = ++state.statusSeq;
  state.statusPhase = 'loading';
  state.statusError = '';
  state.statusLoading = true;
  repaintState(state);

  try {
    const data = await fetchMusicStatus({ base: device.base });
    if (seq !== state.statusSeq) return;
    if (!isDeviceOnline(device)) {
      state.statusPhase = 'offline';
      state.statusError = '';
      state.status = null;
      state.statusAt = 0;
      state.sdFilesSeq += 1;
      state.sdFiles = [];
      state.sdFilesPhase = 'idle';
      state.sdFilesLoading = false;
      return;
    }
    const status = normalizeMusicStatus(data);
    state.status = status;
    state.statusAt = Date.now();
    state.statusError = '';
    if (status.supported === false) state.statusPhase = 'unsupported';
    else if (status.sd === false) state.statusPhase = 'nosd';
    else state.statusPhase = 'ready';
    if (state.statusPhase === 'ready') {
      void loadSdFiles(state, device, { allowDuringBusy: Boolean(options.allowDuringBusy) });
    }
  } catch (err) {
    if (seq !== state.statusSeq) return;
    state.status = null;
    state.statusAt = Date.now();
    if (err && err.status === 404) {
      state.statusPhase = 'unsupported';
      state.statusError = '设备未提供音乐接口（HTTP 404），请升级固件后重试。';
    } else {
      state.statusPhase = 'error';
      state.statusError = shortText(errorMessage(err), 200) || '读取设备状态失败';
    }
  } finally {
    if (seq === state.statusSeq) {
      state.statusLoading = false;
      repaintState(state);
    }
  }
}

/**
 * 读取 SD 卡文件列表（音频 + 歌词，含大小 / 目录）。永不 reject；用 sdFilesSeq 防并发。
 */
async function loadSdFiles(state, device, options = {}) {
  if (!state) return;
  if (!isDeviceOnline(device)) {
    state.sdFilesSeq += 1;
    state.sdFiles = [];
    state.sdFilesPhase = 'idle';
    state.sdFilesLoading = false;
    repaintState(state);
    return;
  }
  if (state.busy && !options.allowDuringBusy) return;
  if (state.sdFilesPhase === 'loading' && !options.force) return;
  const seq = ++state.sdFilesSeq;
  state.sdFilesLoading = true;
  state.sdFilesPhase = 'loading';
  state.sdFilesError = '';
  repaintState(state);
  try {
    const data = await fetchMusicFiles({ base: device.base });
    if (seq !== state.sdFilesSeq) return;
    state.sdFiles = data.files;
    state.sdFilesPhase = 'ready';
    state.sdFilesError = '';
  } catch (err) {
    if (seq !== state.sdFilesSeq) return;
    state.sdFiles = [];
    state.sdFilesPhase = (err && (err.status === 404 || err.code === 'unsupported')) ? 'unsupported' : 'error';
    state.sdFilesError = shortText(errorMessage(err), 200) || '读取 SD 文件列表失败';
  } finally {
    if (seq === state.sdFilesSeq) {
      state.sdFilesLoading = false;
      repaintState(state);
    }
  }
}

/* ========================================================================== */
/* 4. 小图标（全部为模块内静态 SVG 常量，不含任何外部数据）                      */
/* ========================================================================== */

const ICON_NOTE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 17.5V5.5l10-2v12"></path><circle cx="6.5" cy="17.5" r="2.5"></circle><circle cx="16.5" cy="15.5" r="2.5"></circle></svg>';
const ICON_FOLDER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"></path></svg>';
const ICON_FILES =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h7l4 4v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z"></path><path d="M14 3.5v4h4M9 12h6M9 15.5h4"></path></svg>';
const ICON_WARN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4 21 19.5H3L12 4Z"></path><path d="M12 9.5v4.5M12 17h.01"></path></svg>';
const ICON_CHEVRON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
const ICON_REFRESH =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"></path><path d="M20 5v6h-6"></path></svg>';
const ICON_SD =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5h8.5L19.5 7v13.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z"></path><path d="M9 7v3M12 7v3M15 7v3"></path></svg>';

function makeIcon(doc, markup, className) {
  const span = doc.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = markup;
  return span;
}

function makeSpan(doc, className, text) {
  const span = doc.createElement('span');
  if (className) span.className = className;
  if (text !== undefined) span.textContent = text;
  return span;
}

/* ========================================================================== */
/* 5. 视图构建                                                                 */
/* ========================================================================== */

function buildView(state, container, device, toast) {
  const doc = container.ownerDocument || document;
  const root = doc.createElement('details');
  root.className = 'control music-sd-card';
  root.setAttribute('data-music-sd', '');
  root.open = state.open !== false;

  /* ---- header / summary ---- */
  const head = doc.createElement('summary');
  head.className = 'music-sd-head';
  const headText = doc.createElement('span');
  headText.className = 'music-sd-head-text';
  const headTitle = makeSpan(doc, 'music-sd-head-title', '音乐到 SD 卡 · 本地目录推送');
  const headSummary = makeSpan(doc, 'music-sd-head-sub', '未选择目录');
  headText.append(headTitle, headSummary);
  head.append(makeIcon(doc, ICON_NOTE, 'music-sd-head-icon'), headText, makeIcon(doc, ICON_CHEVRON, 'music-sd-chevron'));
  root.appendChild(head);

  const body = doc.createElement('div');
  body.className = 'music-sd-body';
  root.appendChild(body);

  const lead = doc.createElement('p');
  lead.className = 'music-sd-lead';
  lead.textContent = '从本地目录挑选 .mp3 / .wav / .flac 音乐与 .lrc / .txt 歌词，逐个上传到设备 SD 卡；音乐优先，歌词随后。只有与所选音乐同名的歌词才会上传，没有对应音乐的歌词会自动跳过。.txt 支持纯文本或 LRC 时间戳，上传前自动转 UTF-8。';
  body.appendChild(lead);

  const warning = doc.createElement('div');
  warning.className = 'music-sd-warning';
  warning.append(makeIcon(doc, ICON_WARN, 'music-sd-warning-icon'), makeSpan(doc, '', '重名的音频 / 歌词将直接跳过，不覆盖 SD 卡上已有文件。'));
  body.appendChild(warning);

  /* ---- picker ---- */
  const pickRow = doc.createElement('div');
  pickRow.className = 'music-sd-pick';
  const btnPickDir = doc.createElement('button');
  btnPickDir.type = 'button';
  btnPickDir.className = 'btn btn-secondary btn-sm music-sd-pick-main';
  btnPickDir.append(makeIcon(doc, ICON_FOLDER, 'music-sd-btn-icon'), makeSpan(doc, '', '选择本地目录'));
  btnPickDir.title = '优先使用系统目录选择器；不可用时回退为文件夹选择';
  const btnPickFiles = doc.createElement('button');
  btnPickFiles.type = 'button';
  btnPickFiles.className = 'btn btn-secondary btn-sm';
  btnPickFiles.append(makeIcon(doc, ICON_FILES, 'music-sd-btn-icon'), makeSpan(doc, '', '选择文件'));
  btnPickFiles.title = '直接选择若干 .mp3 / .wav / .flac / .lrc / .txt 文件';
  const btnClear = doc.createElement('button');
  btnClear.type = 'button';
  btnClear.className = 'btn btn-ghost btn-sm music-sd-clear';
  btnClear.textContent = '清空';
  btnClear.title = '清空已选文件';
  pickRow.append(btnPickDir, btnPickFiles, btnClear);
  body.appendChild(pickRow);

  const dirInput = doc.createElement('input');
  dirInput.type = 'file';
  dirInput.multiple = true;
  dirInput.hidden = true;
  dirInput.tabIndex = -1;
  dirInput.setAttribute('aria-hidden', 'true');
  dirInput.setAttribute('webkitdirectory', '');
  dirInput.setAttribute('directory', '');
  dirInput.className = 'music-sd-native-input';
  const fileInput = doc.createElement('input');
  fileInput.type = 'file';
  fileInput.multiple = true;
  fileInput.hidden = true;
  fileInput.tabIndex = -1;
  fileInput.setAttribute('aria-hidden', 'true');
  fileInput.setAttribute('accept', '.mp3,.wav,.flac,.lrc,.txt,audio/mpeg,audio/wav,audio/x-wav,audio/wave,audio/flac,audio/x-flac,text/plain');
  fileInput.className = 'music-sd-native-input';
  body.append(dirInput, fileInput);

  /* ---- selection summary ---- */
  const selectionWrap = doc.createElement('div');
  selectionWrap.className = 'music-sd-selection';
  const dirRow = doc.createElement('div');
  dirRow.className = 'music-sd-dir';
  const dirLabel = makeSpan(doc, 'music-sd-dir-label', '目录');
  const dirName = makeSpan(doc, 'music-sd-dir-name', '未选择');
  const dirKind = makeSpan(doc, 'music-sd-dir-kind', '');
  dirRow.append(makeIcon(doc, ICON_FOLDER, 'music-sd-dir-icon'), dirLabel, dirName, dirKind);
  const stats = doc.createElement('div');
  stats.className = 'music-sd-stats';
  const note = doc.createElement('p');
  note.className = 'music-sd-note';
  note.setAttribute('role', 'status');
  const extraNotes = doc.createElement('div');
  extraNotes.className = 'music-sd-extra-notes';
  const filesDetails = doc.createElement('details');
  filesDetails.className = 'music-sd-files';
  const filesSummary = doc.createElement('summary');
  const filesSummaryText = makeSpan(doc, 'music-sd-files-summary', '已选文件');
  filesSummary.append(filesSummaryText, makeIcon(doc, ICON_CHEVRON, 'music-sd-files-caret'));
  const fileList = doc.createElement('ul');
  fileList.className = 'music-sd-filelist';
  filesDetails.append(filesSummary, fileList);
  selectionWrap.append(dirRow, stats, note, extraNotes, filesDetails);
  body.appendChild(selectionWrap);

  /* ---- device status ---- */
  const deviceBox = doc.createElement('section');
  deviceBox.className = 'music-sd-device';
  deviceBox.setAttribute('aria-label', '设备 SD 卡状态');
  const devHead = doc.createElement('div');
  devHead.className = 'music-sd-device-head';
  const devTitle = doc.createElement('span');
  devTitle.className = 'music-sd-device-title';
  devTitle.append(makeIcon(doc, ICON_SD, 'music-sd-device-icon'), makeSpan(doc, '', '设备 SD 卡'));
  const refreshBtn = doc.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'music-sd-refresh';
  refreshBtn.title = '重新读取设备 SD 卡与曲库状态';
  const refreshText = makeSpan(doc, 'music-sd-refresh-text', '刷新');
  refreshBtn.append(makeIcon(doc, ICON_REFRESH, 'music-sd-refresh-icon'), refreshText);
  devHead.append(devTitle, refreshBtn);

  const statusRow = doc.createElement('div');
  statusRow.className = 'music-sd-status';
  const statusDot = doc.createElement('span');
  statusDot.className = 'music-sd-dot';
  statusDot.setAttribute('aria-hidden', 'true');
  const statusText = makeSpan(doc, 'music-sd-status-text', '设备未连接');
  statusText.setAttribute('role', 'status');
  statusRow.append(statusDot, statusText);

  const statusHint = doc.createElement('p');
  statusHint.className = 'music-sd-device-hint';

  const nowRow = doc.createElement('div');
  nowRow.className = 'music-sd-now';
  nowRow.hidden = true;
  const nowLabel = makeSpan(doc, 'music-sd-now-label', '当前曲目');
  const nowTitle = makeSpan(doc, 'music-sd-now-title', '');
  const nowState = makeSpan(doc, 'music-sd-now-state', '');
  const nowTime = makeSpan(doc, 'music-sd-now-meta music-sd-now-time', '');
  const nowLyrics = makeSpan(doc, 'music-sd-now-meta music-sd-now-lyrics', '');
  nowRow.append(nowLabel, nowTitle, nowState, nowTime, nowLyrics);

  const tracksWrap = doc.createElement('div');
  tracksWrap.className = 'music-sd-tracks-wrap';
  tracksWrap.hidden = true;
  const tracksLabel = makeSpan(doc, 'music-sd-tracks-label', '设备曲库');
  const tracksList = doc.createElement('ul');
  tracksList.className = 'music-sd-tracks';
  tracksList.setAttribute('aria-label', '设备曲库曲目');
  tracksWrap.append(tracksLabel, tracksList);

  const manageWrap = doc.createElement('div');
  manageWrap.className = 'music-sd-manage';
  manageWrap.hidden = true;
  const manageHead = doc.createElement('div');
  manageHead.className = 'music-sd-manage-head';
  const manageTitle = makeSpan(doc, 'music-sd-manage-title', 'SD 卡文件 · 可删除');
  const sdFilesRefreshBtn = doc.createElement('button');
  sdFilesRefreshBtn.type = 'button';
  sdFilesRefreshBtn.className = 'music-sd-files-refresh';
  sdFilesRefreshBtn.textContent = '刷新列表';
  sdFilesRefreshBtn.title = '重新读取 SD 卡上的音频 / 歌词文件';
  manageHead.append(manageTitle, sdFilesRefreshBtn);
  const manageHint = doc.createElement('p');
  manageHint.className = 'music-sd-manage-hint';
  manageHint.textContent = '点击文件右侧「删除」只删除指定文件，不覆盖、不可恢复；删除当前播放曲目后会自动切歌。';
  const sdFilesList = doc.createElement('ul');
  sdFilesList.className = 'music-sd-sdlist';
  sdFilesList.setAttribute('aria-label', 'SD 卡文件列表');
  const sdFilesNote = doc.createElement('p');
  sdFilesNote.className = 'music-sd-sdnote';
  sdFilesNote.textContent = '';
  sdFilesNote.hidden = true;
  manageWrap.append(manageHead, manageHint, sdFilesNote, sdFilesList);

  const uploadingNote = doc.createElement('p');
  uploadingNote.className = 'music-sd-device-hint music-sd-uploading-note';
  uploadingNote.hidden = true;

  deviceBox.append(devHead, statusRow, statusHint, nowRow, tracksWrap, manageWrap, uploadingNote);
  body.appendChild(deviceBox);

  /* ---- progress ---- */
  const progress = doc.createElement('div');
  progress.className = 'music-sd-progress';
  progress.hidden = true;
  const progressTop = doc.createElement('div');
  progressTop.className = 'music-sd-progress-top';
  const progressText = makeSpan(doc, 'music-sd-progress-text', '');
  progressText.setAttribute('role', 'status');
  progressText.setAttribute('aria-live', 'polite');
  const progressSide = makeSpan(doc, 'music-sd-progress-side', '');
  progressTop.append(progressText, progressSide);
  const bar = doc.createElement('div');
  bar.className = 'music-sd-bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', '0');
  const barFill = doc.createElement('span');
  barFill.className = 'music-sd-bar-fill';
  bar.appendChild(barFill);
  progress.append(progressTop, bar);
  body.appendChild(progress);

  /* ---- result ---- */
  const resultBox = doc.createElement('div');
  resultBox.className = 'music-sd-result';
  resultBox.hidden = true;
  resultBox.setAttribute('aria-live', 'polite');
  const resultTitle = makeSpan(doc, 'music-sd-result-title', '本次推送结果');
  const resultLine = doc.createElement('div');
  resultLine.className = 'music-sd-result-line';
  const resultNotes = doc.createElement('div');
  resultNotes.className = 'music-sd-result-notes';
  const failLabel = makeSpan(doc, 'music-sd-fail-label', '失败文件');
  failLabel.hidden = true;
  const failList = doc.createElement('ul');
  failList.className = 'music-sd-fail-list';
  failList.hidden = true;
  resultBox.append(resultTitle, resultLine, resultNotes, failLabel, failList);
  body.appendChild(resultBox);

  /* ---- push ---- */
  const pushBtn = doc.createElement('button');
  pushBtn.type = 'button';
  pushBtn.className = 'btn btn-primary music-sd-push';
  pushBtn.textContent = '推送到 SD 卡';
  body.appendChild(pushBtn);
  const pushHint = doc.createElement('p');
  pushHint.className = 'music-sd-push-hint';
  pushHint.textContent = '一次只上传一个文件（音乐 → 歌词），上传过程中请保持设备连接与页面打开。';
  body.appendChild(pushHint);

  /* ---- events（只绑定到本次 DOM；旧 DOM 移除后自然失效） ---- */
  root.addEventListener('toggle', () => {
    state.open = root.open;
  });
  filesDetails.addEventListener('toggle', () => {
    state.filesOpen = filesDetails.open;
  });
  btnPickDir.addEventListener('click', () => {
    void pickDirectory(state, dirInput, toast);
  });
  btnPickFiles.addEventListener('click', () => {
    if (state.busy || state.scanning) return;
    try {
      fileInput.click();
    } catch {
      /* ignore */
    }
  });
  btnClear.addEventListener('click', () => {
    clearSelection(state);
  });
  dirInput.addEventListener('change', () => {
    const files = Array.from(dirInput.files || []);
    dirInput.value = '';
    if (files.length) void applyPickedFileList(state, files, toast);
  });
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files || []);
    fileInput.value = '';
    if (files.length) void applyPickedFileList(state, files, toast);
  });
  refreshBtn.addEventListener('click', () => {
    void refreshStatusByUser(state, device, toast);
  });
  sdFilesRefreshBtn.addEventListener('click', () => {
    if (state.busy || state.deletingFile) return;
    void loadSdFiles(state, device, { force: true });
  });
  sdFilesList.addEventListener('click', (ev) => {
    const target = ev && ev.target && typeof ev.target.closest === 'function'
      ? ev.target.closest('button[data-sd-file-key]')
      : null;
    if (!target) return;
    const key = target.getAttribute('data-sd-file-key') || '';
    const entry = (state.sdFiles || []).find((item) => sdFileKey(item) === key);
    if (entry) void deleteSdFileByUser(state, device, toast, entry);
  });
  pushBtn.addEventListener('click', () => {
    void startPush(state, device, toast);
  });

  const view = {
    root,
    container,
    state,
    nodes: {
      headSummary,
      btnPickDir,
      btnPickFiles,
      btnClear,
      dirLabel,
      dirName,
      dirKind,
      stats,
      note,
      extraNotes,
      filesDetails,
      filesSummaryText,
      fileList,
      statusDot,
      statusText,
      statusHint,
      nowRow,
      nowTitle,
      nowState,
      nowTime,
      nowLyrics,
      tracksWrap,
      tracksLabel,
      tracksList,
      manageWrap,
      manageTitle,
      sdFilesRefreshBtn,
      sdFilesList,
      sdFilesNote,
      uploadingNote,
      refreshBtn,
      refreshText,
      progress,
      progressText,
      progressSide,
      bar,
      barFill,
      resultBox,
      resultLine,
      resultNotes,
      failLabel,
      failList,
      pushBtn,
    },
    selectionRef: null,
    scanRef: null,
    tracksRef: null,
    resultRef: null,
    sdFilesRef: null,
    sdFilesSig: '',
    tracksCountHint: -1,
    isConnected() {
      return state.view === view && root.isConnected && container.contains(root);
    },
    paint() {
      paintView(view, state, device);
    },
  };
  return view;
}

/* ========================================================================== */
/* 6. 视图绘制（只更新文本/属性，不重复重建子树）                                */
/* ========================================================================== */

function paintView(view, state, device) {
  const n = view.nodes;
  const online = isDeviceOnline(device);

  /* header summary */
  let summary = '未选择目录';
  const sel = state.selection || emptySelection();
  if (state.upload) summary = `上传中 ${state.upload.index}/${state.upload.total} · ${state.upload.percent}%`;
  else if (state.finishText) summary = state.finishText;
  else if (state.scanning) summary = '正在扫描目录…';
  else if (sel.musicCount || sel.lyricsCount) summary = `${sel.musicCount} 首音乐 · ${sel.lyricsCount} 个歌词`;
  else if (sel.unpairedLyrics || (sel.dirName && (sel.ignored || sel.errors))) summary = '未找到可推送文件';
  n.headSummary.textContent = summary;

  view.root.setAttribute('aria-busy', state.busy ? 'true' : 'false');
  try {
    view.root.dataset.busy = state.busy ? '1' : '0';
  } catch {
    /* ignore */
  }

  /* selection block (只在选择对象或扫描文字变化时重建) */
  const scanSig = `${state.scanning ? 1 : 0}\u0000${state.scanText || ''}`;
  if (view.selectionRef !== state.selection || view.scanRef !== scanSig) {
    renderSelectionBlock(view, state, sel);
    view.selectionRef = state.selection;
    view.scanRef = scanSig;
  }

  const lockPick = Boolean(state.busy || state.scanning);
  n.btnPickDir.disabled = lockPick;
  n.btnPickFiles.disabled = lockPick;
  n.btnClear.disabled = lockPick || !sel.items.length;

  renderDeviceBlock(view, state, online);
  renderSdFilesBlock(view, state);
  renderProgressBlock(view, state);
  renderResultBlock(view, state);

  /* push button */
  n.pushBtn.disabled = Boolean(state.busy || state.scanning || state.deletingFile);
  if (state.busy) {
    if (state.upload) {
      n.pushBtn.textContent = `上传中 ${state.upload.index}/${state.upload.total} · ${state.upload.percent}%…`;
    } else {
      n.pushBtn.textContent = '正在刷新曲库…';
    }
  } else if (state.scanning) {
    n.pushBtn.textContent = '正在扫描目录…';
  } else {
    n.pushBtn.textContent = '推送到 SD 卡';
  }
}

function renderSelectionBlock(view, state, sel) {
  const doc = view.root.ownerDocument || document;
  const n = view.nodes;

  /* 目录 / 来源行 */
  if (sel.dirName) {
    n.dirLabel.textContent = '目录';
    n.dirName.textContent = sel.dirName;
    n.dirKind.textContent = sel.source === 'directory' ? '本地目录' : '';
    n.dirName.title = sel.dirName;
  } else if (sel.items.length) {
    n.dirLabel.textContent = '文件';
    n.dirName.textContent = `已选 ${sel.items.length} 个文件`;
    n.dirKind.textContent = '';
    n.dirName.title = '';
  } else {
    n.dirLabel.textContent = '目录';
    n.dirName.textContent = '未选择';
    n.dirKind.textContent = '';
    n.dirName.title = '';
  }

  /* 统计 */
  n.stats.replaceChildren();
  if (sel.musicCount || sel.lyricsCount) {
    n.stats.append(
      makeSpan(doc, 'music-sd-stat', `音乐 ${sel.musicCount} 首`),
      makeSpan(doc, 'music-sd-stat', `歌词 ${sel.lyricsCount} 个`),
      makeSpan(doc, 'music-sd-stat', `共 ${formatBytes(sel.totalBytes)}`)
    );
  }
  n.stats.hidden = !n.stats.childNodes.length;

  /* 扫描 / 空状态提示 */
  let noteText = '';
  if (state.scanning) {
    noteText = state.scanText || '正在扫描本地目录…';
  } else if (!sel.items.length) {
    if (sel.dirName || sel.ignored || sel.errors || sel.unpairedLyrics) {
      const bits = ['没有找到可推送的 .mp3 / .wav / .flac / .lrc / .txt 文件。'];
      if (sel.unpairedLyrics) bits.push(`有 ${sel.unpairedLyrics} 个歌词没有对应的同名音乐，已跳过，不会单独上传。`);
      if (sel.ignored) bits.push(`已忽略 ${sel.ignored} 个隐藏或其他文件。`);
      if (sel.errors) bits.push(`${sel.errors} 项读取失败。`);
      bits.push('可换个目录，或点「选择文件」挑选单个文件。');
      noteText = bits.join('');
    } else {
      noteText = '还没有选择文件。点「选择本地目录」开始；浏览器不支持目录选择时可用「选择文件」。';
    }
  }
  n.note.textContent = noteText;
  n.note.hidden = !noteText;
  n.note.classList.toggle('is-scanning', Boolean(state.scanning));

  /* 额外说明（去重 / 大文件 / 截断 / 读取失败 / 忽略） */
  const notes = [];
  if (sel.overridden > 0) notes.push(`目录内有 ${sel.overridden} 个重名文件，已跳过重复项（保留先出现的一份，不覆盖）。`);
  if (sel.lyricPreferred > 0) notes.push(`目录内有 ${sel.lyricPreferred} 组同名 .lrc / .txt 歌词，已优先使用 .lrc。`);
  if (sel.unpairedLyrics > 0) notes.push(`有 ${sel.unpairedLyrics} 个歌词没有对应的同名音乐（以本次所选为准），已跳过，不会单独上传。`);
  if (sel.largeCount > 0) notes.push(`有 ${sel.largeCount} 个文件超过 40 MB，上传可能较慢或失败，仍会尝试。`);
  if (sel.truncated) notes.push(`目录项目过多，已截断扫描（最多检查前 ${MAX_SCAN_ENTRIES} 项），可能未包含全部文件。`);
  if (sel.errors > 0) notes.push(`有 ${sel.errors} 项读取失败，已跳过。`);
  if (sel.ignored > 0 && sel.items.length > 0) notes.push(`已忽略 ${sel.ignored} 个隐藏或其他文件。`);
  if (sel.musicCount > 64 && sel.items.length > 0) notes.push('设备端当前固件最多索引约 64 首曲目，超出的曲目可能不会出现在设备曲库中。');
  n.extraNotes.replaceChildren(...notes.map((text) => {
    const line = doc.createElement('p');
    line.className = 'music-sd-extra-note';
    line.textContent = text;
    return line;
  }));
  n.extraNotes.hidden = !notes.length;

  /* 文件列表 */
  const hasFiles = sel.items.length > 0;
  n.filesDetails.hidden = !hasFiles;
  if (!hasFiles) {
    n.fileList.replaceChildren();
    n.filesSummaryText.textContent = '已选文件';
    return;
  }
  n.filesDetails.open = state.filesOpen !== false;
  n.filesSummaryText.textContent = `已选文件 · ${sel.items.length}（音乐优先 → 歌词随后）`;

  const limit = Math.min(sel.items.length, MAX_VISIBLE_FILES);
  const rows = [];
  for (let i = 0; i < limit; i += 1) {
    const item = sel.items[i];
    const li = doc.createElement('li');
    li.className = `music-sd-file${item.large ? ' is-large' : ''}`;
    const kind = makeSpan(doc, `music-sd-kind music-sd-kind--${item.kind}`, item.kind === 'music' ? '音乐' : '歌词');
    const name = makeSpan(doc, 'music-sd-file-name', item.name);
    const nested = item.path && item.path !== item.name ? item.path : '';
    name.title = nested ? `${item.name}\n${nested}` : item.name;
    const meta = makeSpan(doc, 'music-sd-file-meta', item.large ? `${formatBytes(item.size)} · >40MB` : formatBytes(item.size));
    meta.title = `${item.name} · ${formatBytes(item.size)}`;
    li.append(kind, name, meta);
    rows.push(li);
  }
  if (sel.items.length > limit) {
    const more = doc.createElement('li');
    more.className = 'music-sd-more';
    more.textContent = `仅显示前 ${limit} 个，共 ${sel.items.length} 个文件（全部都会按顺序上传）。`;
    rows.push(more);
  }
  n.fileList.replaceChildren(...rows);
  n.fileList.scrollTop = 0;
}

function renderDeviceBlock(view, state, online) {
  const doc = view.root.ownerDocument || document;
  const n = view.nodes;
  const phase = state.statusPhase || 'idle';
  const status = state.status || null;

  n.refreshBtn.disabled = Boolean(phase === 'loading' || state.busy || state.deletingFile);
  n.refreshBtn.classList.toggle('is-loading', phase === 'loading');
  n.refreshBtn.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
  n.refreshText.textContent = phase === 'loading' ? '读取中…' : '刷新';

  let tone = '';
  let text = '设备未连接';
  let hint = '';
  let showNow = false;
  let showTracks = false;
  let uploadingNote = '';

  if (!online && phase !== 'loading') {
    tone = '';
    text = '设备未连接';
    hint = '连接棱镜后可读取 SD 卡与曲库；本地目录仍可先选好。';
  } else if (phase === 'loading') {
    tone = 'is-loading';
    text = '正在读取设备状态…';
    hint = '正在读取 SD 卡与曲库信息。';
  } else if (phase === 'offline' || !online) {
    tone = '';
    text = '设备未连接';
    hint = '连接棱镜后可读取 SD 卡与曲库；本地目录仍可先选好。';
  } else if (phase === 'unsupported') {
    tone = 'is-warn';
    text = '当前固件/板型不支持本地音乐推送';
    hint = state.statusError || '需要 Waveshare ESP32-S3 2.16" AMOLED + SD 卡与支持音乐的固件。';
  } else if (phase === 'nosd') {
    tone = 'is-warn';
    text = '请插入 SD 卡（FAT32）';
    hint = '设备未检测到 SD 卡或未成功挂载；插入卡片后点「刷新」。';
  } else if (phase === 'error') {
    tone = 'is-error';
    text = '读取设备状态失败';
    hint = state.statusError || '请检查设备连接后重试。';
  } else if (phase === 'ready' && status) {
    const trackCount = Math.max(0, Number(status.count) || 0, status.tracks.length);
    const capacityParts = [];
    if (status.sdFreeBytes != null) capacityParts.push(`剩余 ${formatBytes(status.sdFreeBytes)}`);
    if (status.sdTotalBytes != null && status.sdTotalBytes > 0) capacityParts.push(`共 ${formatBytes(status.sdTotalBytes)}`);
    const capacityText = capacityParts.length ? ` · ${capacityParts.join(' / ')}` : '';
    const volumeHint = status.volume == null
      ? ''
      : `KEY3 音量键：单击 +10%，双击 −10% · 当前音量 ${status.volume}%`;
    if (trackCount === 0) {
      tone = '';
      text = `SD 卡就绪 · 暂无音乐${capacityText}`;
      hint = '推送成功后会自动重扫曲库；也可以点「刷新」重新读取。' + (volumeHint ? ` ${volumeHint}` : '');
    } else {
      tone = 'is-ok';
      text = `SD 卡就绪 · 曲库 ${trackCount} 首${capacityText}`;
      showNow = true;
      showTracks = status.tracks.length > 0;
      if (!status.tracks.length) hint = '设备未返回曲目列表，已按设备报告的曲库数量显示。';
      if (volumeHint) hint = hint ? `${hint} ${volumeHint}` : volumeHint;
    }
    if (status.uploading && !state.busy) {
      uploadingNote = '设备报告正在接收上传，完成后会重新扫描曲库。';
    }
  } else {
    tone = 'is-loading';
    text = '正在读取设备状态…';
  }

  n.statusDot.className = `music-sd-dot${tone ? ` ${tone}` : ''}`;
  n.statusText.textContent = text;
  n.statusHint.textContent = hint;
  n.statusHint.hidden = !hint;

  /* 当前曲目 */
  n.nowRow.hidden = !showNow;
  if (showNow && status) {
    const hasTitle = Boolean(status.title);
    n.nowTitle.textContent = hasTitle ? status.title : '—';
    const stateText = !hasTitle ? '' : status.paused ? '已暂停' : status.playing ? '播放中' : '未播放';
    n.nowState.textContent = stateText;
    n.nowState.hidden = !stateText;
    n.nowState.classList.toggle('is-playing', stateText === '播放中');
    n.nowState.classList.toggle('is-paused', stateText === '已暂停');

    let timeText = '';
    if (hasTitle) {
      if (status.pos != null && status.total != null && status.total > 0) {
        const pos = Math.min(status.pos, status.total);
        timeText = `${formatTime(pos)} / ${formatTime(status.total)}`;
      } else if (status.total != null && status.total > 0) {
        timeText = `共 ${formatTime(status.total)}`;
      } else if (status.pos != null) {
        timeText = formatTime(status.pos);
      }
    }
    n.nowTime.textContent = timeText;
    n.nowTime.hidden = !timeText;

    let lyricsText = '';
    if (hasTitle && typeof status.lyrics === 'boolean') lyricsText = status.lyrics ? '有歌词' : '无歌词';
    n.nowLyrics.textContent = lyricsText;
    n.nowLyrics.hidden = !lyricsText;
  } else {
    n.nowTitle.textContent = '';
    n.nowState.hidden = true;
    n.nowTime.hidden = true;
    n.nowLyrics.hidden = true;
  }

  /* 曲库列表（只有 tracks 数组换了引用才重建） */
  n.tracksWrap.hidden = !showTracks;
  if (!showTracks || !status) {
    if (view.tracksRef !== null) {
      n.tracksList.replaceChildren();
      view.tracksRef = null;
      view.tracksCountHint = -1;
    }
  } else {
    if (view.tracksRef !== status.tracks || view.tracksCountHint !== status.count) {
      view.tracksRef = status.tracks;
      view.tracksCountHint = status.count;
      const tracks = status.tracks;
      const limit = Math.min(tracks.length, MAX_TRACK_CHIPS);
      const rows = [];
      for (let i = 0; i < limit; i += 1) {
        const li = doc.createElement('li');
        li.className = 'music-sd-track';
        li.textContent = tracks[i];
        li.title = tracks[i];
        if (status.title && tracks[i] === status.title) li.classList.add('is-current');
        rows.push(li);
      }
      if (tracks.length > limit) {
        const more = doc.createElement('li');
        more.className = 'music-sd-track music-sd-track--more';
        more.textContent = `… 还有 ${tracks.length - limit} 首`;
        rows.push(more);
      }
      n.tracksList.replaceChildren(...rows);
    }
    const shown = Math.min(status.tracks.length, MAX_TRACK_CHIPS);
    let label = `设备曲库 · ${shown < status.tracks.length ? `前 ${shown} / 共 ${status.tracks.length}` : status.tracks.length} 首`;
    if (status.count > status.tracks.length) label += `（设备报告 ${status.count} 首）`;
    n.tracksLabel.textContent = label;
  }

  n.uploadingNote.textContent = uploadingNote;
  n.uploadingNote.hidden = !uploadingNote;
}

function sdFileKey(entry) {
  return `${entry && entry.scope ? entry.scope : 'music'}:${entry && entry.name ? entry.name : ''}`;
}

function renderSdFilesBlock(view, state) {
  const doc = view.root.ownerDocument || document;
  const n = view.nodes;
  const ready = state.statusPhase === 'ready' && state.status && state.status.ready;
  n.manageWrap.hidden = !ready;
  if (!ready) return;

  const files = Array.isArray(state.sdFiles) ? state.sdFiles : [];
  const loading = Boolean(state.sdFilesLoading || state.sdFilesPhase === 'loading');
  const blocked = Boolean(state.busy || state.deletingFile);
  n.manageTitle.textContent = loading && !files.length
    ? 'SD 卡文件 · 读取中…'
    : `SD 卡文件 · ${files.length} 个（可删除）`;
  n.sdFilesRefreshBtn.disabled = Boolean(blocked || loading);
  n.sdFilesRefreshBtn.textContent = loading ? '刷新中…' : '刷新列表';

  let note = '';
  if (state.sdFilesPhase === 'unsupported') {
    note = '当前固件不支持 SD 文件管理，请升级固件。';
  } else if (state.sdFilesPhase === 'error') {
    note = `读取 SD 文件失败：${shortText(state.sdFilesError || '未知错误', 160)}`;
  } else if (loading && !files.length) {
    note = '正在读取 SD 卡文件…';
  } else if (loading) {
    note = '正在刷新 SD 卡文件列表…';
  } else if (!files.length) {
    note = 'SD 卡上没有音频 / 歌词文件。';
  }
  n.sdFilesNote.textContent = note;
  n.sdFilesNote.hidden = !note;
  n.sdFilesList.hidden = !files.length;

  const sig = `${files.length}|${state.busy ? 1 : 0}|${state.deletingFile || ''}|${loading ? 1 : 0}|${files.map((f) => `${sdFileKey(f)}:${f.size}`).join('\u0001')}`;
  if (view.sdFilesRef === state.sdFiles && view.sdFilesSig === sig) return;
  view.sdFilesRef = state.sdFiles;
  view.sdFilesSig = sig;
  if (!files.length) {
    n.sdFilesList.replaceChildren();
    return;
  }

  const rows = [];
  for (const entry of files) {
    const key = sdFileKey(entry);
    const li = doc.createElement('li');
    li.className = 'music-sd-sdrow';
    const kind = makeSpan(
      doc,
      `music-sd-sdkind music-sd-sdkind--${entry.kind}`,
      entry.kind === 'lyric' ? '歌词' : '音乐'
    );
    const name = makeSpan(doc, 'music-sd-sdname', entry.name);
    name.title = `${entry.scope === 'root' ? '/sdcard/' : '/music/'}${entry.name}`;
    const meta = makeSpan(
      doc,
      'music-sd-sdmeta',
      `${entry.scope === 'root' ? '根目录 · ' : ''}${formatBytes(entry.size)}`
    );
    const del = doc.createElement('button');
    del.type = 'button';
    del.className = 'music-sd-sddelete';
    del.setAttribute('data-sd-file-key', key);
    del.textContent = state.deletingFile === key ? '删除中…' : '删除';
    del.title = `删除 SD 卡文件：${entry.name}`;
    del.setAttribute('aria-label', `删除 ${entry.name}`);
    del.disabled = blocked || loading;
    li.append(kind, name, meta, del);
    rows.push(li);
  }
  n.sdFilesList.replaceChildren(...rows);
}

function renderProgressBlock(view, state) {
  const n = view.nodes;
  const upload = state.upload;
  if (upload) {
    n.progress.hidden = false;
    const side = `${Math.max(0, Math.min(100, Number(upload.overall) || 0))}%`;
    const text = `上传中 ${upload.index}/${upload.total} · ${upload.percent}% · ${upload.name}`;
    n.progressText.textContent = text;
    n.progressText.title = text;
    n.progressSide.textContent = `队列 ${side}`;
    n.bar.setAttribute('aria-valuenow', side);
    n.bar.setAttribute('aria-valuetext', text);
    n.barFill.style.width = side;
    n.bar.classList.remove('is-finishing');
    return;
  }
  if (state.finishText) {
    n.progress.hidden = false;
    n.progressText.textContent = state.finishText;
    n.progressText.title = state.finishText;
    n.progressSide.textContent = '100%';
    n.bar.setAttribute('aria-valuenow', '100');
    n.bar.setAttribute('aria-valuetext', state.finishText);
    n.barFill.style.width = '100%';
    n.bar.classList.add('is-finishing');
    return;
  }
  n.progress.hidden = true;
  n.progressText.textContent = '';
  n.progressText.title = '';
  n.progressSide.textContent = '';
  n.bar.setAttribute('aria-valuenow', '0');
  n.bar.removeAttribute('aria-valuetext');
  n.barFill.style.width = '0%';
  n.bar.classList.remove('is-finishing');
}

function renderResultBlock(view, state) {
  const doc = view.root.ownerDocument || document;
  const n = view.nodes;
  const result = state.result;
  if (!result) {
    n.resultBox.hidden = true;
    view.resultRef = null;
    return;
  }
  n.resultBox.hidden = false;
  if (view.resultRef === result) return;
  view.resultRef = result;

  const failed = Array.isArray(result.failed) ? result.failed : [];
  const skippedItems = Array.isArray(result.skippedItems) ? result.skippedItems : [];
  const skipped = Math.max(0, Number(result.skipped) || skippedItems.length || 0);
  n.resultLine.replaceChildren(
    doc.createTextNode('本次推送：'),
    makeSpan(doc, 'music-sd-count is-ok', `成功 ${result.succeeded}`),
    doc.createTextNode(' / '),
    makeSpan(doc, 'music-sd-count is-replace', `跳过 ${skipped}`),
    doc.createTextNode(' / '),
    makeSpan(doc, 'music-sd-count is-fail', `失败 ${failed.length}`)
  );

  const notes = [];
  if (skipped > 0) {
    const names = skippedItems.map((item) => item.name).filter(Boolean).slice(0, 5);
    notes.push(`已跳过 ${skipped} 个重名文件（未覆盖 SD 卡上已有文件）${names.length ? `：${names.join('、')}${skipped > names.length ? ' 等' : ''}` : ''}。`);
  }
  if (result.succeeded === 0 && failed.length > 0) notes.push('本次没有文件推送成功，未执行曲库重扫。');
  const reload = result.reload || {};
  if (reload.ignored) notes.push('设备重扫接口不可用（旧固件 404），已直接刷新设备状态。');
  else if (reload.skipped) {
    /* 全失败时不重扫；上面已有说明 */
  } else if (reload.ok === false) {
    notes.push(`重扫曲库接口返回失败：${shortText(reload.error || '未知错误', 160)}；已直接刷新设备状态。`);
  }
  if (result.statusError) notes.push(result.statusError);
  else if (result.succeeded > 0 && result.statusOk) notes.push('设备曲库已刷新。');
  n.resultNotes.replaceChildren(...notes.map((textValue) => {
    const line = doc.createElement('p');
    line.className = 'music-sd-result-note';
    line.textContent = textValue;
    return line;
  }));
  n.resultNotes.hidden = !notes.length;

  n.failLabel.hidden = !failed.length;
  n.failList.hidden = !failed.length;
  if (failed.length) {
    n.failLabel.textContent = `失败文件（${failed.length}）`;
    const limit = Math.min(failed.length, MAX_VISIBLE_FAILURES);
    const rows = [];
    for (let i = 0; i < limit; i += 1) {
      const item = failed[i];
      const li = doc.createElement('li');
      li.className = 'music-sd-fail';
      const name = makeSpan(doc, 'music-sd-fail-name', item.name || '（未命名）');
      const error = makeSpan(doc, 'music-sd-fail-error', item.error || '上传失败');
      li.append(name, error);
      li.title = `${item.name || ''} — ${item.error || ''}`;
      rows.push(li);
    }
    if (failed.length > limit) {
      const more = doc.createElement('li');
      more.className = 'music-sd-fail music-sd-fail--more';
      more.textContent = `… 还有 ${failed.length - limit} 个失败文件未列出`;
      rows.push(more);
    }
    n.failList.replaceChildren(...rows);
    n.failList.scrollTop = 0;
  } else {
    n.failList.replaceChildren();
  }
}

/* ========================================================================== */
/* 7. 交互动作：选择目录/文件、清空、刷新、上传                                    */
/* ========================================================================== */

function isAbortError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  return name === 'AbortError' || err.code === 20;
}

function commitSelection(state, selection, toast) {
  state.selection = selection;
  state.result = null;
  state.filesOpen = true;
  repaintState(state);

  if (!selection.items.length) {
    let message = '所选位置没有 .mp3 / .wav / .flac / .lrc / .txt 文件。';
    if (selection.unpairedLyrics > 0) {
      message = `所选歌词没有对应的同名音乐，已跳过，不会上传（共 ${selection.unpairedLyrics} 个歌词）。`;
      if (selection.ignored > 0) message += `另忽略 ${selection.ignored} 个隐藏或其他文件。`;
    } else if (selection.errors > 0 && selection.ignored === 0) {
      message = '所选位置的文件无法读取，或没有 .mp3 / .wav / .flac / .lrc / .txt 文件。';
    } else if (selection.ignored > 0) {
      message = `所选位置没有可推送的 .mp3 / .wav / .flac / .lrc / .txt 文件（已忽略 ${selection.ignored} 个隐藏或其他文件）。`;
    } else if (selection.truncated) {
      message = '目录项目过多且未扫描到可推送的音乐或歌词。';
    }
    notifyToast(toast, message);
  }
}

function clearSelection(state) {
  if (state.busy || state.scanning) return;
  state.scanSeq += 1;
  state.selection = emptySelection();
  state.result = null;
  state.scanning = false;
  state.scanText = '';
  state.filesOpen = true;
  repaintState(state);
}

async function pickDirectory(state, dirInput, toast) {
  if (state.busy || state.scanning) return;
  let picker = null;
  try {
    if (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
      picker = window.showDirectoryPicker;
    }
  } catch {
    picker = null;
  }

  if (picker) {
    let handle = null;
    try {
      handle = await picker.call(window, { id: 'music-sd', mode: 'read' });
    } catch (err) {
      if (isAbortError(err)) return;
      // SecurityError / NotAllowedError 等：回退到 <input webkitdirectory>
      try {
        dirInput.click();
        return;
      } catch {
        /* fallthrough */
      }
      notifyToast(toast, '无法打开目录选择器，请改用「选择文件」', 'error');
      return;
    }
    if (!handle) return;
    await applyDirectoryHandle(state, handle, toast);
    return;
  }

  try {
    dirInput.click();
  } catch {
    notifyToast(toast, '当前浏览器不支持选择目录，请使用「选择文件」', 'error');
  }
}

async function applyDirectoryHandle(state, handle, toast) {
  if (state.busy || state.scanning) return;
  const seq = ++state.scanSeq;
  state.scanning = true;
  state.scanText = `正在扫描「${handle && handle.name ? handle.name : '所选目录'}」…`;
  repaintState(state);

  let lastPaint = 0;
  try {
    const selection = await collectMusicFilesFromDirectory(handle, {
      onProgress: (progress) => {
        if (seq !== state.scanSeq || !state.scanning) return;
        const now = Date.now();
        if (now - lastPaint < 80) return;
        lastPaint = now;
        state.scanText = `正在扫描「${handle && handle.name ? handle.name : '所选目录'}」… 已发现 ${progress.found} 个文件`;
        repaintState(state);
      },
    });
    if (seq !== state.scanSeq) return;
    state.scanning = false;
    state.scanText = '';
    commitSelection(state, selection, toast);
  } catch (err) {
    if (seq !== state.scanSeq) return;
    state.scanning = false;
    state.scanText = '';
    repaintState(state);
    notifyToast(toast, '扫描目录失败，请重试或改用「选择文件」', 'error');
  }
}

async function applyPickedFileList(state, files, toast) {
  if (state.busy || state.scanning || !files.length) return;
  const seq = ++state.scanSeq;
  state.scanning = true;
  state.scanText = `正在整理 ${files.length} 个本地文件…`;
  repaintState(state);
  // 让「扫描中」先绘制出来，再同步整理（大目录 FileList 整理也很快）。
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (seq !== state.scanSeq) return;
  let selection;
  try {
    selection = collectMusicFilesFromFileList(files);
  } catch {
    state.scanning = false;
    state.scanText = '';
    repaintState(state);
    notifyToast(toast, '读取本地文件失败，请重试', 'error');
    return;
  }
  state.scanning = false;
  state.scanText = '';
  commitSelection(state, selection, toast);
}

async function refreshStatusByUser(state, device, toast) {
  if (state.busy || state.deletingFile) {
    notifyToast(toast, '操作进行中，请稍候再刷新设备状态。');
    return;
  }
  if (!isDeviceOnline(device)) {
    applyDeviceOnline(state, device);
    notifyToast(toast, '设备未连接，请先连接棱镜。');
    return;
  }
  await loadMusicStatus(state, device, { force: true });
  if (state.statusPhase === 'error') {
    notifyToast(toast, '读取设备状态失败，详情见音乐面板。', 'error');
  }
}

/**
 * 删除 SD 卡上的指定文件（先确认，再 POST /api/music/delete?name=…&scope=…）。
 * 成功后刷新状态与文件列表；失败仅 toast，不清空列表。
 */
async function deleteSdFileByUser(state, device, toast, entry) {
  if (!entry || !entry.name || state.busy || state.deletingFile) return;
  if (!isDeviceOnline(device)) {
    notifyToast(toast, '设备未连接，无法删除 SD 卡文件。', 'error');
    return;
  }
  let confirmed = true;
  try {
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      confirmed = window.confirm(`删除 SD 卡上的「${entry.name}」？\n此操作不可恢复；删除后会重新扫描曲库。`);
    }
  } catch {
    confirmed = false;
  }
  if (!confirmed) return;

  const key = sdFileKey(entry);
  state.deletingFile = key;
  repaintState(state);
  try {
    await deleteMusicFile({ base: device.base, name: entry.name, scope: entry.scope });
  } catch (err) {
    state.deletingFile = '';
    repaintState(state);
    notifyToast(toast, `删除失败：${shortText(errorMessage(err), 160)}`, 'error');
    return;
  }
  notifyToast(toast, `已删除 SD 卡文件：${entry.name}`, 'success');
  try {
    await loadMusicStatus(state, device, { allowDuringBusy: true, force: true });
  } catch {
    /* 状态刷新失败时仍重试文件列表 */
  }
  state.deletingFile = '';
  await loadSdFiles(state, device, { allowDuringBusy: true, force: true });
  repaintState(state);
}

function resultToast(result) {
  const failed = Array.isArray(result.failed) ? result.failed : [];
  const skipped = Math.max(0, Number(result.skipped) || (Array.isArray(result.skippedItems) ? result.skippedItems.length : 0) || 0);
  if (failed.length === 0) {
    if (skipped > 0 && result.succeeded === 0) {
      return { message: `未上传：${skipped} 个重名文件已跳过，不覆盖 SD 卡上已有文件。`, kind: 'success' };
    }
    if (skipped > 0) {
      const tail = result.statusOk ? '设备曲库已刷新。' : '但曲库状态刷新失败，请点「刷新」重试。';
      return { message: `已推送 ${result.succeeded} 个文件，跳过 ${skipped} 个重名文件（未覆盖）；${tail}`, kind: 'success' };
    }
    if (result.statusOk) {
      return { message: `已推送 ${result.succeeded} 个文件，设备曲库已刷新。`, kind: 'success' };
    }
    return { message: `已推送 ${result.succeeded} 个文件，但曲库状态刷新失败，请点「刷新」重试。`, kind: 'success' };
  }
  if (result.succeeded === 0) {
    const extra = skipped > 0 ? `，另有 ${skipped} 个重名文件已跳过` : '';
    return { message: `推送失败：${failed.length} 个文件未上传${extra}，详情见「音乐到 SD 卡」面板。`, kind: 'error' };
  }
  return {
    message: `推送完成：成功 ${result.succeeded} / 跳过 ${skipped} / 失败 ${failed.length}，详情见「音乐到 SD 卡」面板。`,
    kind: 'error',
  };
}

function handleUploadEvent(state, event) {
  if (!event) return;
  switch (event.type) {
    case 'start':
      state.upload = {
        index: event.index,
        total: event.total,
        name: event.name,
        percent: 0,
        overall: Math.round(((event.index - 1) / Math.max(1, event.total)) * 100),
      };
      break;
    case 'progress': {
      const total = Math.max(1, Number(event.total) || 1);
      const index = Math.max(1, Number(event.index) || 1);
      const percent = Math.max(0, Math.min(100, Math.round(Number(event.percent) || 0)));
      state.upload = {
        index,
        total,
        name: event.name || '',
        percent,
        overall: Math.round(((index - 1 + percent / 100) / total) * 100),
      };
      break;
    }
    case 'file-done':
    case 'file-error':
    case 'file-skipped':
      if (state.upload) {
        state.upload = {
          ...state.upload,
          percent: 100,
          overall: Math.round((Math.max(1, Number(event.index) || 1) / Math.max(1, Number(event.total) || 1)) * 100),
        };
      }
      break;
    case 'reload-start':
      state.upload = null;
      state.finishText = '上传完成，正在重扫曲库…';
      break;
    case 'reload-done':
      state.finishText = '正在刷新设备状态…';
      break;
    default:
      return;
  }
  repaintState(state);
}

async function startPush(state, device, toast) {
  if (state.busy || state.scanning || state.deletingFile) return;
  const items = Array.isArray(state.selection.items) ? state.selection.items.slice() : [];
  if (!items.length) {
    notifyToast(toast, '请先选择本地音乐目录或文件（.mp3 / .wav / .flac / .lrc / .txt）。', 'error');
    return;
  }
  if (!isDeviceOnline(device)) {
    notifyToast(toast, '设备未连接，请先连接棱镜后再推送音乐。', 'error');
    return;
  }
  const known = state.status;
  if (state.statusPhase === 'unsupported' || (known && known.supported === false)) {
    notifyToast(toast, '当前固件或板型不支持推送音乐到 SD 卡。', 'error');
    return;
  }
  if (state.statusPhase === 'nosd' || (known && known.sd === false)) {
    notifyToast(toast, '请先插入 SD 卡（FAT32），插入后点「刷新」再推送。', 'error');
    return;
  }

  const base = normalizeBase(device.base);
  if (!base) {
    notifyToast(toast, '设备未连接，请先连接棱镜后再推送音乐。', 'error');
    return;
  }

  /* 先拿一次 SD 卡现有文件名（FAT32 大小写不敏感）；重名项直接跳过、不传输。
     旧固件没有 files 数组时为空，设备端仍会返回 skipped 兜底。 */
  const existingFiles = new Set();
  try {
    const fresh = normalizeMusicStatus(await fetchMusicStatus({ base }));
    if (Array.isArray(fresh.files)) {
      for (const fileName of fresh.files) existingFiles.add(dedupeKeyOf(fileName));
    }
  } catch {
    /* 读不到就依赖设备端同名跳过 */
  }
  if (!existingFiles.size && state.status && Array.isArray(state.status.files)) {
    for (const fileName of state.status.files) existingFiles.add(dedupeKeyOf(fileName));
  }

  state.result = null;
  state.busy = true;
  state.finishText = '';
  state.upload = {
    index: 1,
    total: items.length,
    name: items[0].name,
    percent: 0,
    overall: 0,
  };
  repaintState(state);

  // 长耗时上传期间暂停设备轮询，避免单连接设备正忙、/api/status 超时后被
  // 误判为「设备已断开」（进而把后续文件标成未上传）。
  let pollingHeld = false;
  if (device && typeof device.holdPolling === 'function') {
    try {
      device.holdPolling();
      pollingHeld = true;
    } catch {
      pollingHeld = false;
    }
  }
  const releasePollingHold = () => {
    if (!pollingHeld) return;
    pollingHeld = false;
    try {
      if (typeof device.releasePolling === 'function') device.releasePolling();
    } catch {
      /* ignore */
    }
  };

  let outcome = null;
  try {
    outcome = await runMusicUploadQueue({
      base,
      items,
      xhrFactory: () => new XMLHttpRequest(),
      onEvent: (event) => handleUploadEvent(state, event),
      isOffline: () => !isDeviceOnline(device),
      isDuplicate: (name) => existingFiles.has(dedupeKeyOf(name)),
      // 上传失败后用 /api/ping 实测设备是否真的还在线；仅超时/忙不会误标剩余文件。
      probeOffline: async () => !(await probeMusicDevice(base)),
    });
  } catch (err) {
    releasePollingHold();
    state.busy = false;
    state.upload = null;
    state.finishText = '';
    state.result = {
      total: items.length,
      succeeded: 0,
      skipped: 0,
      skippedItems: [],
      replaced: 0,
      failed: [{ name: '推送流程', error: shortText(errorMessage(err), 180) }],
      reload: { ok: false, skipped: true, error: '' },
      statusOk: false,
      statusError: '',
    };
    repaintState(state);
    notifyToast(toast, '推送流程出错，请重试并查看音乐面板。', 'error');
    return;
  }
  releasePollingHold();

  // 队列结束（已按需重扫）；接着刷新设备 status。
  state.upload = null;
  state.finishText = '正在刷新设备状态…';
  repaintState(state);

  try {
    await loadMusicStatus(state, device, { allowDuringBusy: true, force: true });
  } catch {
    /* loadMusicStatus 内部已处理；这里只防御 */
  }

  const phase = state.statusPhase;
  let statusNote = '';
  if (phase === 'offline') statusNote = '设备已断开，未能刷新曲库状态。';
  else if (phase === 'error') statusNote = `曲库状态刷新失败：${shortText(state.statusError || '未知错误', 160)}`;
  else if (phase === 'unsupported') statusNote = '设备音乐接口不可用，未能刷新曲库状态。';
  else if (phase === 'nosd') statusNote = '设备未检测到 SD 卡，未能读取曲库。';

  state.busy = false;
  state.upload = null;
  state.finishText = '';
  state.result = {
    total: outcome.total,
    succeeded: outcome.succeeded,
    skipped: Number(outcome.skipped) || 0,
    skippedItems: Array.isArray(outcome.skippedItems) ? outcome.skippedItems.map((item) => ({ name: item.name, reason: item.reason })) : [],
    replaced: outcome.replaced,
    failed: Array.isArray(outcome.failed) ? outcome.failed.map((item) => ({ name: item.name, error: item.error })) : [],
    reload: outcome.reload || { ok: false, skipped: true, error: '' },
    statusOk: phase === 'ready',
    statusError: statusNote,
    at: Date.now(),
  };
  repaintState(state);

  const summary = resultToast(state.result);
  notifyToast(toast, summary.message, summary.kind);
}

/* ========================================================================== */
/* 8. 唯一 UI 入口                                                             */
/* ========================================================================== */

/**
 * 渲染「音乐到 SD 卡 · 本地目录推送」面板并追加到 container（#paramList）。
 * 仅当 app.elementSceneKind === 3 时生效；其它情况直接返回 null，不碰 DOM。
 * 同一场景多次调用会保留已选文件/目录/上传结果/设备状态，并复用唯一 <style>。
 *
 * @param {{container: Element, app: object, device?: object, toast?: Function}} options
 * @returns {HTMLElement|null} 面板根节点（<details>）
 */
export function renderMusicSdPanel(options) {
  try {
    const { container, app, device, toast } = options || {};
    if (!container || typeof container.appendChild !== 'function') return null;
    // Lead 的接线约定：单元素 music-ring 场景（elementSceneKind === 3）以及含 ring 的
    // 多元素 DIY 场景（app.hasMusicRing === true，此时 elementSceneKind 可能为 0/undefined）。
    if (!app || (Number(app.elementSceneKind) !== SCENE_KIND_MUSIC_RING && !app.hasMusicRing)) return null;

    const state = getSceneState(app);
    state.device = device || null;
    injectStyle();

    // 防御性处理：如果 container 没有清空（Lead 的 renderComposer 通常会清空），先移除旧面板。
    try {
      const children = Array.from(container.children || []);
      for (const child of children) {
        if (child && child.classList && child.classList.contains('music-sd-card')) child.remove();
      }
    } catch {
      /* ignore */
    }

    const view = buildView(state, container, device, toast);
    state.view = view;
    container.appendChild(view.root);
    hookDeviceChanges(device);
    view.paint();
    syncStateWithDevice(state, device);
    return view.root;
  } catch (err) {
    try {
      console.error('[music-sd] 渲染音乐推送面板失败', err);
    } catch {
      /* ignore */
    }
    return null;
  }
}

/* ========================================================================== */
/* 9. 样式（一次性注入 <style id="music-sd-style">；全部作用域限定在 .music-sd-card） */
/* ========================================================================== */

function injectStyle() {
  try {
    if (typeof document === 'undefined' || !document) return;
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = MUSIC_SD_STYLE_TEXT;
    const parent = document.head || document.documentElement;
    if (parent) parent.appendChild(style);
  } catch {
    /* 样式注入失败不影响功能 */
  }
}

const MUSIC_SD_STYLE_TEXT = `
/* music-sd.js —— 首页音频律动频谱环：本地目录 → SD 卡音乐推送（只注入一次） */
.music-sd-card {
  --msd-line: var(--border-soft, rgba(0, 0, 0, 0.06));
  --msd-amber: var(--prism-amber, #ffc14d);
  display: flex;
  flex-direction: column;
  gap: 0;
  min-width: 0;
  border: 1px solid var(--border, #e5e5ea);
  border-radius: 14px;
  background:
    radial-gradient(130% 90% at 100% 0%, color-mix(in srgb, var(--primary, #0066cc) 8%, transparent), transparent 56%),
    var(--accent-surface, #f7f7fa);
  color: var(--foreground, #1d1d1f);
  font-size: 12px;
  line-height: 1.45;
  overflow: hidden;
  text-align: left;
}
.music-sd-card,
.music-sd-card *,
.music-sd-card *::before,
.music-sd-card *::after {
  box-sizing: border-box;
}

/* ---------- summary / header ---------- */
.music-sd-head {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  padding: 11px 12px;
  list-style: none;
  cursor: pointer;
  user-select: none;
  color: var(--foreground, #1d1d1f);
  outline: none;
}
.music-sd-head::-webkit-details-marker { display: none; }
.music-sd-head::marker { content: ""; }
.music-sd-head:hover { background: color-mix(in srgb, var(--primary, #0066cc) 5%, transparent); }
.music-sd-head:focus-visible {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ring, #0066cc) 55%, transparent);
}
.music-sd-head-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 27px;
  height: 27px;
  border: 1px solid color-mix(in srgb, var(--primary, #0066cc) 28%, var(--border, #e5e5ea));
  border-radius: 9px;
  background: color-mix(in srgb, var(--primary, #0066cc) 11%, var(--card, #fff));
  color: var(--primary, #0066cc);
}
.music-sd-head-icon svg { width: 14px; height: 14px; }
.music-sd-head-text {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.music-sd-head-title {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.music-sd-head-sub {
  color: var(--muted-foreground, #6e6e73);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 9.5px;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.music-sd-chevron {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--muted-foreground, #6e6e73);
  transition: transform var(--dur-2, 250ms) var(--ease, ease);
}
.music-sd-chevron svg { width: 14px; height: 14px; }
.music-sd-card[open] > .music-sd-head .music-sd-chevron { transform: rotate(180deg); }

/* ---------- body ---------- */
.music-sd-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 0 12px 12px;
}
.music-sd-lead {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10.5px;
  line-height: 1.55;
}
.music-sd-warning {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--msd-amber) 36%, var(--border, #e5e5ea));
  border-radius: 9px;
  background: color-mix(in srgb, var(--msd-amber) 9%, transparent);
  color: color-mix(in srgb, var(--foreground, #1d1d1f) 86%, var(--msd-amber));
  font-size: 10.5px;
  line-height: 1.5;
}
.music-sd-warning-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
  margin-top: 1px;
  color: color-mix(in srgb, var(--msd-amber) 80%, var(--foreground, #1d1d1f));
}
.music-sd-warning-icon svg { width: 13px; height: 13px; }

.music-sd-native-input { display: none !important; }

/* ---------- picker buttons ---------- */
.music-sd-pick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.music-sd-pick .btn,
.music-sd-card .music-sd-pick .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 34px;
  min-width: 0;
  padding: 0 11px;
  border-radius: 10px;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: -0.01em;
  white-space: nowrap;
  transition: background-color var(--dur-1, 150ms) ease, border-color var(--dur-1, 150ms) ease,
    color var(--dur-1, 150ms) ease, opacity var(--dur-1, 150ms) ease;
}
.music-sd-card .music-sd-pick .btn svg { width: 13px; height: 13px; }
.music-sd-card .music-sd-pick .music-sd-btn-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
}
.music-sd-card .music-sd-pick .music-sd-pick-main {
  flex: 1 1 auto;
  border-color: color-mix(in srgb, var(--primary, #0066cc) 34%, var(--border, #e5e5ea));
  background: color-mix(in srgb, var(--primary, #0066cc) 10%, var(--card, #fff));
  color: var(--foreground, #1d1d1f);
  box-shadow: none;
}
.music-sd-card .music-sd-pick .music-sd-pick-main:hover {
  background: color-mix(in srgb, var(--primary, #0066cc) 15%, var(--card, #fff));
  border-color: color-mix(in srgb, var(--primary, #0066cc) 46%, var(--border, #e5e5ea));
  filter: none;
}
.music-sd-card .music-sd-pick .music-sd-clear {
  flex: 0 0 auto;
  height: 34px;
  padding: 0 8px;
  border-color: transparent;
  background: transparent;
  color: var(--muted-foreground, #6e6e73);
  font-weight: 500;
}
.music-sd-card .music-sd-pick .music-sd-clear:hover:not(:disabled) {
  background: var(--secondary, #f2f2f7);
  color: var(--foreground, #1d1d1f);
}
.music-sd-card .music-sd-pick .btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* ---------- selection summary ---------- */
.music-sd-selection {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.music-sd-dir {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 11px;
  line-height: 1.45;
}
.music-sd-dir-icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
  color: var(--muted-foreground, #6e6e73);
}
.music-sd-dir-icon svg { width: 13px; height: 13px; }
.music-sd-dir-label {
  flex: 0 0 auto;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10px;
}
.music-sd-dir-name {
  min-width: 0;
  overflow: hidden;
  color: var(--foreground, #1d1d1f);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music-sd-dir-kind {
  flex: 0 0 auto;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--secondary, #f2f2f7);
  color: var(--muted-foreground, #6e6e73);
  font-size: 8.5px;
  line-height: 1.5;
}
.music-sd-dir-kind:empty { display: none; }
.music-sd-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
}
.music-sd-stats[hidden] { display: none; }
.music-sd-note {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10.5px;
  line-height: 1.55;
}
.music-sd-note[hidden] { display: none; }
.music-sd-note.is-scanning { color: color-mix(in srgb, var(--primary, #0066cc) 78%, var(--foreground, #1d1d1f)); }
.music-sd-extra-notes {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.music-sd-extra-notes[hidden] { display: none; }
.music-sd-extra-note {
  margin: 0;
  color: color-mix(in srgb, var(--msd-amber) 70%, var(--foreground, #1d1d1f));
  font-size: 10px;
  line-height: 1.5;
}

/* ---------- selected file list ---------- */
.music-sd-files {
  border: 1px solid var(--msd-line);
  border-radius: 10px;
  background: color-mix(in srgb, var(--card, #fff) 72%, transparent);
  overflow: hidden;
}
.music-sd-files[hidden] { display: none; }
.music-sd-files > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  list-style: none;
  cursor: pointer;
  user-select: none;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10px;
  line-height: 1.45;
  outline: none;
}
.music-sd-files > summary::-webkit-details-marker { display: none; }
.music-sd-files > summary::marker { content: ""; }
.music-sd-files > summary:hover { color: var(--foreground, #1d1d1f); }
.music-sd-files > summary:focus-visible {
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--ring, #0066cc) 55%, transparent);
}
.music-sd-files-summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music-sd-files-caret {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  transition: transform var(--dur-2, 250ms) var(--ease, ease);
}
.music-sd-files-caret svg { width: 12px; height: 12px; }
.music-sd-files[open] > summary .music-sd-files-caret { transform: rotate(180deg); }
.music-sd-filelist {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 184px;
  margin: 0;
  padding: 0 6px 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  list-style: none;
}
.music-sd-file {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 4px 5px;
  border-radius: 6px;
  font-size: 10.5px;
  line-height: 1.45;
}
.music-sd-file:hover { background: color-mix(in srgb, var(--primary, #0066cc) 6%, transparent); }
.music-sd-kind {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 27px;
  padding: 1px 4px;
  border-radius: 5px;
  font-size: 8.5px;
  font-weight: 600;
  line-height: 1.55;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.music-sd-kind--music {
  background: color-mix(in srgb, var(--primary, #0066cc) 12%, transparent);
  color: color-mix(in srgb, var(--primary, #0066cc) 82%, var(--foreground, #1d1d1f));
}
.music-sd-kind--lyrics {
  background: color-mix(in srgb, var(--prism-violet, #9b7bff) 14%, transparent);
  color: color-mix(in srgb, var(--prism-violet, #9b7bff) 60%, var(--foreground, #1d1d1f));
}
.music-sd-file-name {
  min-width: 0;
  overflow: hidden;
  color: var(--foreground, #1d1d1f);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.music-sd-file-meta {
  color: var(--muted-foreground, #6e6e73);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-sd-file.is-large .music-sd-file-meta { color: color-mix(in srgb, var(--msd-amber) 72%, var(--foreground, #1d1d1f)); }
.music-sd-more {
  padding: 5px 6px;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9.5px;
  line-height: 1.5;
  list-style: none;
}

/* ---------- device status ---------- */
.music-sd-device {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--msd-line);
  border-radius: 11px;
  background: color-mix(in srgb, var(--card, #fff) 78%, transparent);
}
.music-sd-device-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.music-sd-device-title {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.4;
}
.music-sd-device-icon {
  display: grid;
  place-items: center;
  width: 12px;
  height: 12px;
}
.music-sd-device-icon svg { width: 12px; height: 12px; }
.music-sd-refresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--muted-foreground, #6e6e73);
  font: inherit;
  font-size: 9.5px;
  line-height: 1.5;
  cursor: pointer;
}
.music-sd-refresh:hover:not(:disabled) {
  background: var(--secondary, #f2f2f7);
  color: var(--foreground, #1d1d1f);
}
.music-sd-refresh:disabled { opacity: 0.55; cursor: default; }
.music-sd-refresh-icon {
  display: grid;
  place-items: center;
  width: 11px;
  height: 11px;
}
.music-sd-refresh-icon svg { width: 11px; height: 11px; }
.music-sd-refresh.is-loading .music-sd-refresh-icon { animation: music-sd-spin 1s linear infinite; }
.music-sd-status {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  min-width: 0;
  color: var(--foreground, #1d1d1f);
  font-size: 11.5px;
  line-height: 1.45;
}
.music-sd-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-top: 4.5px;
  border-radius: 50%;
  background: var(--muted-foreground, #6e6e73);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--muted-foreground, #6e6e73) 15%, transparent);
}
.music-sd-dot.is-ok {
  background: var(--success, #2f9e57);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--success, #2f9e57) 16%, transparent);
}
.music-sd-dot.is-warn {
  background: var(--msd-amber);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--msd-amber) 18%, transparent);
}
.music-sd-dot.is-error {
  background: var(--danger, #d92d20);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--danger, #d92d20) 16%, transparent);
}
.music-sd-dot.is-loading {
  background: var(--primary, #0066cc);
  animation: music-sd-pulse 1.1s ease-in-out infinite;
}
.music-sd-status-text {
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.music-sd-device-hint {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 10px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.music-sd-device-hint[hidden] { display: none; }
.music-sd-now {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 7px;
  min-width: 0;
  padding-top: 5px;
  border-top: 1px dashed var(--msd-line);
  font-size: 10.5px;
  line-height: 1.5;
}
.music-sd-now[hidden] { display: none; }
.music-sd-now-label {
  flex: 0 0 auto;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9.5px;
}
.music-sd-now-title {
  min-width: 0;
  color: var(--foreground, #1d1d1f);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.music-sd-now-state {
  flex: 0 0 auto;
  padding: 1px 5px;
  border-radius: 99px;
  background: var(--secondary, #f2f2f7);
  color: var(--muted-foreground, #6e6e73);
  font-size: 8.5px;
  line-height: 1.5;
}
.music-sd-now-state.is-playing {
  background: color-mix(in srgb, var(--success, #2f9e57) 13%, transparent);
  color: color-mix(in srgb, var(--success, #2f9e57) 78%, var(--foreground, #1d1d1f));
}
.music-sd-now-state.is-paused {
  background: color-mix(in srgb, var(--msd-amber) 15%, transparent);
  color: color-mix(in srgb, var(--msd-amber) 72%, var(--foreground, #1d1d1f));
}
.music-sd-now-state[hidden] { display: none; }
.music-sd-now-meta {
  flex: 0 0 auto;
  color: var(--muted-foreground, #6e6e73);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.music-sd-now-meta[hidden] { display: none; }
.music-sd-tracks-wrap { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.music-sd-tracks-wrap[hidden] { display: none; }
.music-sd-tracks-label {
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  line-height: 1.45;
}
.music-sd-tracks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  max-height: 96px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  list-style: none;
}
.music-sd-track {
  min-width: 0;
  max-width: 100%;
  padding: 2px 6px;
  border: 1px solid var(--msd-line);
  border-radius: 6px;
  background: var(--background, #fff);
  color: var(--foreground, #1d1d1f);
  font-size: 9px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.music-sd-track.is-current {
  border-color: color-mix(in srgb, var(--primary, #0066cc) 42%, var(--border, #e5e5ea));
  background: color-mix(in srgb, var(--primary, #0066cc) 10%, transparent);
  color: color-mix(in srgb, var(--primary, #0066cc) 78%, var(--foreground, #1d1d1f));
}
.music-sd-track--more { color: var(--muted-foreground, #6e6e73); border-style: dashed; }

/* ---------- SD file manager ---------- */
.music-sd-manage { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin-top: 3px; }
.music-sd-manage[hidden] { display: none; }
.music-sd-manage-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.music-sd-manage-title {
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  line-height: 1.45;
}
.music-sd-files-refresh {
  flex: none;
  padding: 1px 6px;
  border: 1px solid var(--msd-line);
  border-radius: 6px;
  background: transparent;
  color: var(--muted-foreground, #6e6e73);
  font: inherit;
  font-size: 9px;
  line-height: 1.55;
  cursor: pointer;
}
.music-sd-files-refresh:disabled { opacity: .5; cursor: default; }
.music-sd-manage-hint {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  line-height: 1.45;
}
.music-sd-sdlist {
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 180px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  list-style: none;
}
.music-sd-sdlist[hidden] { display: none; }
.music-sd-sdrow {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 2px 4px;
  border: 1px solid var(--msd-line);
  border-radius: 7px;
  background: var(--background, #fff);
  color: var(--foreground, #1d1d1f);
  font-size: 9px;
  line-height: 1.5;
}
.music-sd-sdkind {
  flex: none;
  padding: 0 4px;
  border: 1px solid var(--msd-line);
  border-radius: 4px;
  font-size: 8px;
  line-height: 1.5;
  color: color-mix(in srgb, var(--primary, #0066cc) 72%, var(--foreground, #1d1d1f));
}
.music-sd-sdkind--lyric {
  color: color-mix(in srgb, var(--primary, #0066cc) 45%, var(--muted-foreground, #6e6e73));
  border-style: dashed;
}
.music-sd-sdname { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.music-sd-sdmeta { flex: none; color: var(--muted-foreground, #6e6e73); font-size: 8px; white-space: nowrap; }
.music-sd-sddelete {
  flex: none;
  padding: 1px 6px;
  border: 1px solid color-mix(in srgb, #c0392b 32%, var(--msd-line));
  border-radius: 6px;
  background: transparent;
  color: #b3261e;
  font: inherit;
  font-size: 9px;
  line-height: 1.5;
  cursor: pointer;
}
.music-sd-sddelete:hover:not(:disabled) { background: color-mix(in srgb, #c0392b 9%, transparent); }
.music-sd-sddelete:disabled { opacity: .45; cursor: default; }
.music-sd-sdnote {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.music-sd-sdnote[hidden] { display: none; }

/* ---------- progress ---------- */
.music-sd-progress {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--primary, #0066cc) 26%, var(--border, #e5e5ea));
  border-radius: 10px;
  background: color-mix(in srgb, var(--primary, #0066cc) 6%, transparent);
}
.music-sd-progress[hidden] { display: none; }
.music-sd-progress-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.music-sd-progress-text {
  min-width: 0;
  color: var(--foreground, #1d1d1f);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.music-sd-progress-side {
  flex: 0 0 auto;
  color: var(--muted-foreground, #6e6e73);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 8.5px;
  font-variant-numeric: tabular-nums;
  line-height: 1.7;
  white-space: nowrap;
}
.music-sd-bar {
  position: relative;
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--border, #e5e5ea) 78%, transparent);
  overflow: hidden;
}
.music-sd-bar-fill {
  display: block;
  width: 0%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--primary, #0066cc) 78%, var(--prism-cyan, #10e0ea)), var(--primary, #0066cc));
  transition: width 140ms linear;
}
.music-sd-bar.is-finishing .music-sd-bar-fill {
  background-size: 200% 100%;
  animation: music-sd-stripes 1.1s linear infinite;
}

/* ---------- result ---------- */
.music-sd-result {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 10px;
  border: 1px solid var(--msd-line);
  border-radius: 10px;
  background: color-mix(in srgb, var(--card, #fff) 72%, transparent);
}
.music-sd-result[hidden] { display: none; }
.music-sd-result-title {
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.04em;
}
.music-sd-result-line {
  color: var(--foreground, #1d1d1f);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.music-sd-count.is-ok { color: var(--success, #2f9e57); font-weight: 700; }
.music-sd-count.is-replace { color: color-mix(in srgb, var(--msd-amber) 72%, var(--foreground, #1d1d1f)); font-weight: 700; }
.music-sd-count.is-fail { color: var(--danger, #d92d20); font-weight: 700; }
.music-sd-result-notes {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.music-sd-result-notes[hidden] { display: none; }
.music-sd-result-note {
  margin: 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.music-sd-fail-label {
  margin-top: 2px;
  color: var(--danger, #d92d20);
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.45;
}
.music-sd-fail-label[hidden] { display: none; }
.music-sd-fail-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 110px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  list-style: none;
}
.music-sd-fail-list[hidden] { display: none; }
.music-sd-fail {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 6px;
  min-width: 0;
  padding: 3px 5px;
  border-radius: 5px;
  background: var(--danger-soft, #ffecea);
  font-size: 9.5px;
  line-height: 1.5;
}
.music-sd-fail-name {
  min-width: 0;
  color: var(--foreground, #1d1d1f);
  font-weight: 600;
  overflow-wrap: anywhere;
}
.music-sd-fail-error {
  min-width: 0;
  color: color-mix(in srgb, var(--danger, #d92d20) 78%, var(--foreground, #1d1d1f));
  overflow-wrap: anywhere;
}
.music-sd-fail--more { color: var(--muted-foreground, #6e6e73); background: transparent; }

/* ---------- push ---------- */
.music-sd-card .music-sd-push {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 42px;
  min-height: 42px;
  padding: 0 16px;
  border-radius: 11px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  white-space: normal;
  text-align: center;
}
.music-sd-card .music-sd-push:disabled {
  opacity: 0.6;
  cursor: wait;
  filter: none;
  transform: none;
}
.music-sd-push-hint {
  margin: -4px 0 0;
  color: var(--muted-foreground, #6e6e73);
  font-size: 9px;
  line-height: 1.5;
  text-align: center;
  overflow-wrap: anywhere;
}

@keyframes music-sd-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
@keyframes music-sd-spin {
  to { transform: rotate(360deg); }
}
@keyframes music-sd-stripes {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

/* ---------- narrow screens ---------- */
@media (max-width: 420px) {
  .music-sd-head { padding: 10px 10px; gap: 8px; }
  .music-sd-body { padding: 0 10px 10px; gap: 9px; }
  .music-sd-head-title { font-size: 12px; }
  .music-sd-card .music-sd-pick .btn { padding: 0 9px; font-size: 11px; }
  .music-sd-card .music-sd-pick .music-sd-pick-main { flex-basis: 100%; }
  .music-sd-card .music-sd-pick .music-sd-clear { margin-left: auto; }
  .music-sd-filelist { max-height: 160px; }
  .music-sd-tracks { max-height: 82px; }
  .music-sd-sdlist { max-height: 150px; }
  .music-sd-push-hint { text-align: left; }
}

@media (prefers-reduced-motion: reduce) {
  .music-sd-dot.is-loading,
  .music-sd-refresh.is-loading .music-sd-refresh-icon,
  .music-sd-bar.is-finishing .music-sd-bar-fill {
    animation: none;
  }
  .music-sd-chevron,
  .music-sd-files-caret,
  .music-sd-bar-fill {
    transition: none;
  }
}
`;

/* 仅导出 UI 入口 + 上面已 export 的测试/复用工具函数。 */
