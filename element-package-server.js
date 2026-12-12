/**
 * .CPE 元素包服务端辅助：提供元素 JS/C++ 源码索引，把导入包中的源码写入工程目录。
 * 只负责文件读写，不执行包内代码。
 */
const fs = require('node:fs');
const path = require('node:path');

function walkFiles(dir, ext, out = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, ext, out);
    else if (entry.isFile() && entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

function collectSources(jsRoot, cppRoot) {
  const jsFiles = [];
  const cppFiles = [];
  const byUid = new Map();

  for (const file of walkFiles(jsRoot, '.js')) {
    const content = fs.readFileSync(file, 'utf8');
    const match = content.match(/\buid:\s*'([^']+)'/);
    const relative = path.relative(jsRoot, file).replace(/\\/g, '/');
    const item = { path: relative, content };
    jsFiles.push(item);
    if (match) {
      const entry = byUid.get(match[1]) || {};
      entry.uid = match[1];
      entry.js = item;
      byUid.set(match[1], entry);
    }
  }

  for (const file of walkFiles(cppRoot, '.h')) {
    const content = fs.readFileSync(file, 'utf8');
    const match = content.match(/#define\s+EL_UID_[A-Z0-9_]+\s+"([^"]+)"/);
    const relative = path.relative(cppRoot, file).replace(/\\/g, '/');
    const item = { path: relative, content };
    cppFiles.push(item);
    if (match) {
      const entry = byUid.get(match[1]) || {};
      entry.uid = match[1];
      entry.cpp = item;
      byUid.set(match[1], entry);
    }
  }

  return {
    ok: true,
    files: { js: jsFiles, cpp: cppFiles },
    elements: [...byUid.values()].map((entry) => ({
      uid: entry.uid,
      jsPath: entry.js?.path || '',
      cppPath: entry.cpp?.path || '',
    })),
  };
}

function safeRelative(raw, expectedExt) {
  const normalized = String(raw || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0')) throw new Error('源文件路径为空');
  if (normalized.split('/').some((part) => part === '..' || part === '.' || part === '')) {
    throw new Error(`源文件路径不合法：${raw}`);
  }
  if (!normalized.endsWith(expectedExt)) throw new Error(`源文件扩展名不正确：${raw}`);
  return normalized;
}

function importSources({ jsRoot, cppRoot, packageId, files }) {
  const id = String(packageId || '');
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(id)) throw new Error('元素包 ID 不合法');
  const jsDir = path.join(jsRoot, 'imported', id);
  const cppDir = path.join(cppRoot, 'imported', id);
  let written = 0;

  for (const file of Array.isArray(files) ? files : []) {
    const kind = file.kind === 'cpp' ? 'cpp' : 'js';
    const normalized = safeRelative(file.path, kind === 'cpp' ? '.h' : '.js');
    const targetRoot = kind === 'cpp' ? cppDir : jsDir;
    const target = path.join(targetRoot, normalized);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, String(file.content || ''), 'utf8');
    written += 1;
  }

  return {
    ok: true,
    packageId: id,
    written,
    jsUrlRoot: `/apps/elements/imported/${id}`,
    cppDir: `firmware/CyberPrism/src/scenes/elements/imported/${id}`,
  };
}

module.exports = { collectSources, importSources };
