/**
 * 用户元素库 / .CPE 元素包管理。
 *
 * 元素包只保存元素引用（kind / style / species / 分类 / 唯一 ID），
 * 具体绘制实现仍由当前版本的 apps/elements 元素库提供。
 * 因此导入后网页预览、DIY 场景和生成的 C++ 都使用当前版本的实现。
 */
import { PALETTE_GROUPS } from '/apps/elements/index.js';
import { createZip, readZip, textFromZip, downloadBlob } from './element-package.js';
import {
  createElementUid,
  isElementUid,
  migrateLegacyElementUid,
  randomSuffix,
  validElementUidForCategory,
} from './element-uid.js';
import { parseCustomBackground, parseCustomSpec, serializeCustomSpec } from '/apps/_kit.js';
import {
  appendRuntimeContract,
  buildDefaultRuntimeContract,
  buildFallbackRuntimeContract,
  extractRuntimeContract,
  sanitizeRuntimeContract,
} from './element-runtime.js';

const STORE_KEY = 'cyberprism.elements.library';
const PACKAGE_FORMAT = 'CyberPrism Element Package';
const PACKAGE_VERSION = 1;

const BUILTIN_CATEGORY_ROOTS = PALETTE_GROUPS.map((group) => group.label);
const BUILTIN_UIDS = new Set(
  PALETTE_GROUPS.flatMap((group) => (group.items || []).map((item) => String(item.uid || '')).filter(Boolean)),
);

function builtinElements(library = loadLibrary()) {
  const list = [];
  for (const group of PALETTE_GROUPS) {
    for (const item of group.items) {
      const uid = item.uid || createElementUid([group.label]);
      list.push({
        uid,
        id: item.id || item.name || item.label || uid,
        name: item.name || item.label || item.id || '元素',
        hint: item.hint || '',
        kind: Number(item.kind),
        style: Number(item.style) || 0,
        species: Number(item.species) || 0,
        categoryPath: [group.label],
        builtin: true,
      });
    }
  }
  const unavailable = new Set([
    ...(library.removedBuiltin || []).map(String),
    ...(library.trash || []).filter((record) => record?.builtin).map((record) => String(record.element?.uid || '')),
  ]);
  return list.filter((element) => !unavailable.has(element.uid));
}

function emptyLibrary() {
  return { categoryPaths: [], elements: [], trash: [], removedBuiltin: [] };
}

export function loadLibrary() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return emptyLibrary();
    return {
      categoryPaths: Array.isArray(raw.categoryPaths)
        ? raw.categoryPaths.filter((path) => Array.isArray(path) && path.length).map((path) => path.map(String))
        : [],
      elements: Array.isArray(raw.elements) ? raw.elements : [],
      trash: Array.isArray(raw.trash) ? raw.trash.filter((record) => record?.element?.uid) : [],
      removedBuiltin: Array.isArray(raw.removedBuiltin) ? raw.removedBuiltin.map(String) : [],
    };
  } catch {
    return emptyLibrary();
  }
}

function saveLibrary(library) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(library));
  } catch {
    /* ignore */
  }
}

const LEGACY_SCENE_SPEC_KEY = 'cyberprism.diy.sceneSpecs';

function migrateUid(uid, mapping = new Map()) {
  const text = String(uid || '');
  if (!text || isElementUid(text) || BUILTIN_UIDS.has(text)) return text;
  if (mapping.has(text)) return mapping.get(text);
  const migrated = migrateLegacyElementUid(text);
  if (migrated) mapping.set(text, migrated);
  return migrated || text;
}

function normalizeSourceUid(source) {
  const raw = String(source?.sourceUid || source?.uid || '');
  if (!raw) return '';
  if (isElementUid(raw) || BUILTIN_UIDS.has(raw)) return raw;
  return migrateLegacyElementUid(raw) || raw;
}

/**
 * 把旧中文分类 UID 迁移为 MD5 ASCII UID。
 * 同时迁移元素库、回收站和本地 DIY 场景 spec。
 */
export function migrateLegacyElementIds() {
  const mapping = new Map();
  const library = loadLibrary();
  let changed = false;
  const used = new Set();
  const migrateRecord = (record) => {
    if (!record || typeof record !== 'object') return;
    const oldUid = String(record.uid || '');
    if (record.builtin || !oldUid || isElementUid(oldUid) || BUILTIN_UIDS.has(oldUid)) return;
    let nextUid = migrateUid(oldUid, mapping);
    if (!nextUid || nextUid === oldUid) return;
    if (used.has(nextUid)) {
      const parsedCategory = Array.isArray(record.categoryPath) ? record.categoryPath : [];
      do {
        nextUid = createElementUid(parsedCategory);
      } while (used.has(nextUid));
      mapping.set(oldUid, nextUid);
    }
    used.add(nextUid);
    record.uid = nextUid;
    changed = true;
    const sourceUid = String(record.sourceUid || '');
    if (sourceUid) {
      record.sourceUid = sourceUid === oldUid
        ? nextUid
        : migrateUid(sourceUid, mapping);
    }
  };
  for (const record of library.elements) migrateRecord(record);
  for (const record of library.trash) migrateRecord(record?.element);
  if (changed) saveLibrary(library);

  let specs = null;
  try {
    specs = JSON.parse(localStorage.getItem(LEGACY_SCENE_SPEC_KEY) || 'null');
  } catch {
    specs = null;
  }
  if (specs && typeof specs === 'object') {
    let specsChanged = false;
    for (const entry of Object.values(specs)) {
      const spec = String(entry?.spec || '');
      if (!spec) continue;
      try {
        const elements = parseCustomSpec(spec);
        let elementChanged = false;
        for (const element of elements) {
          const nextUid = migrateUid(element.uid, mapping);
          if (nextUid && nextUid !== element.uid) {
            element.uid = nextUid;
            elementChanged = true;
          }
        }
        if (elementChanged) {
          entry.spec = serializeCustomSpec(elements, parseCustomBackground(spec));
          specsChanged = true;
        }
      } catch {
        /* 保留无法解析的旧场景 */
      }
    }
    if (specsChanged) {
      try {
        localStorage.setItem(LEGACY_SCENE_SPEC_KEY, JSON.stringify(specs));
      } catch {
        /* ignore */
      }
    }
  }
  return { changed, migrated: changed };
}

/** 所有已存在的分类路径（包含内建根分类与自定义多级分类）。 */
export function existingCategoryPaths(library = loadLibrary()) {
  const paths = new Set(BUILTIN_CATEGORY_ROOTS.map((name) => JSON.stringify([name])));
  for (const fullPath of library.categoryPaths) {
    for (let i = 1; i <= fullPath.length; i += 1) paths.add(JSON.stringify(fullPath.slice(0, i)));
  }
  return [...paths].map((key) => JSON.parse(key));
}

export function allCategoryNames(library = loadLibrary()) {
  const names = new Set();
  for (const path of existingCategoryPaths(library)) names.add(path[path.length - 1]);
  return names;
}

/** 校验 / 拆分类路径输入；返回 { path, created }，不合法时抛错。 */
export function resolveCategoryInput(input, library = loadLibrary()) {
  const parts = String(input || '')
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) throw new Error('请至少指定一级分类');
  if (parts.some((part) => part.length > 20)) throw new Error('分类名称不能超过 20 个字符');
  if (parts.some((part) => /[\\&<>:"|?*]/.test(part))) throw new Error('分类名称不能包含 \\ & < > : " | ? * 等字符');

  const paths = existingCategoryPaths(library);
  const existing = new Set(paths.map((path) => JSON.stringify(path)));
  const names = allCategoryNames(library);
  const created = [];
  for (let i = 0; i < parts.length; i += 1) {
    const prefix = parts.slice(0, i + 1);
    if (existing.has(JSON.stringify(prefix))) continue;
    const name = parts[i];
    if (names.has(name)) throw new Error(`分类名称「${name}」已存在，请换一个名称`);
    names.add(name);
    existing.add(JSON.stringify(prefix));
    created.push(prefix);
  }
  return { path: parts, created };
}

export function createCategory(input) {
  const library = loadLibrary();
  const result = resolveCategoryInput(input, library);
  for (const path of result.created) library.categoryPaths.push(path);
  saveLibrary(library);
  return result;
}

function allElements(library = loadLibrary()) {
  return [...builtinElements(library), ...library.elements.map((element) => ({ ...element, builtin: false }))];
}

function categoryPathKey(path) {
  return JSON.stringify(path);
}

function existingUidsInCategory(library, categoryPath) {
  const key = categoryPathKey(categoryPath);
  return new Set(allElements(library).filter((element) => categoryPathKey(element.categoryPath) === key).map((element) => element.uid));
}

/** 导入时按目标分类生成唯一 ID。 */
function importUidFor(element, categoryPath, usedUids) {
  if (validElementUidForCategory(element.uid, categoryPath) && !usedUids.has(element.uid)) {
    usedUids.add(element.uid);
    return element.uid;
  }
  let uid;
  do {
    uid = createElementUid(categoryPath, randomSuffix());
  } while (usedUids.has(uid));
  usedUids.add(uid);
  return uid;
}

function packageManifest(elements) {
  return {
    format: PACKAGE_FORMAT,
    version: PACKAGE_VERSION,
    createdAt: new Date().toISOString(),
    generator: 'CyberPrism',
    elements: elements.map((element) => ({
      uid: element.uid,
      id: element.id,
      name: element.name,
      hint: element.hint || '',
      kind: element.kind,
      style: element.style || 0,
      species: element.species || 0,
      categoryPath: element.categoryPath,
      sourceUid: element.sourceUid || element.uid,
      source: element.source || { js: '', cpp: '' },
    })),
  };
}

/** 导出选中的元素为 .CPE（ZIP，内含元素的 JS / C++ 源码）。 */
export async function exportPackage(elementKeys) {
  const library = loadLibrary();
  const elements = allElements(library);
  const wanted = new Set(elementKeys);
  const selected = elements.filter((element) => wanted.has(`${element.categoryPath.join('/')}::${element.uid}`));
  if (!selected.length) throw new Error('请至少选择一个元素');

  let sourceIndex;
  try {
    const response = await fetch('/api/elements/sources', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    sourceIndex = await response.json();
  } catch (error) {
    throw new Error(`无法读取元素源码：${error?.message || error}`);
  }
  if (!sourceIndex || !sourceIndex.ok || !sourceIndex.files) throw new Error('元素源码服务不可用');

  const sourceByUid = new Map((sourceIndex.elements || []).map((entry) => [entry.uid, entry]));
  for (const element of selected) {
    const source = sourceByUid.get(element.uid);
    element.source = {
      js: source?.jsPath || element.jsFile || '',
      cpp: source?.cppPath || element.cppFile || '',
    };
  }
  // 导出时把默认/已有运行时契约追加到元素 JS 副本末尾。
  const contractByPath = new Map();
  for (const element of selected) {
    if (!element.source?.js) continue;
    const contract = element.runtime
      ? sanitizeRuntimeContract(element.runtime, { cppFile: element.cppFile || element.source.cpp })
      : buildDefaultRuntimeContract(element);
    if (contract) contractByPath.set(element.source.js, contract);
  }
  const manifest = packageManifest(selected);
  const zipEntries = [
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    {
      name: 'README.txt',
      data: [
        'CyberPrism 元素包（.CPE）',
        '',
        `元素数量：${selected.length}`,
        '格式：ZIP + manifest.json + js/ + cpp/',
        '导入方式：DIY 场景 → 元素库 → 导入元素包',
        '',
        'js/ 与 cpp/ 中为元素的实际源码文件，导入时会写入元素库目录。',
        '分类路径与元素唯一 ID 记录在 manifest.json 中。',
        '元素 JS 末尾包含 CYBERPRISM_RUNTIME 运行时契约，供导入端读取。',
      ].join('\n'),
    },
  ];
  for (const file of sourceIndex.files.js || []) {
    const contract = contractByPath.get(file.path);
    zipEntries.push({
      name: `js/${file.path}`,
      data: contract ? appendRuntimeContract(file.content, contract) : file.content,
    });
  }
  for (const file of sourceIndex.files.cpp || []) zipEntries.push({ name: `cpp/${file.path}`, data: file.content });
  const zip = createZip(zipEntries);
  const date = new Date();
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  const filename = `CyberPrism-elements-${stamp}.CPE`;
  downloadBlob(new Blob([zip], { type: 'application/zip' }), filename);
  return { filename, count: selected.length, jsCount: (sourceIndex.files.js || []).length, cppCount: (sourceIndex.files.cpp || []).length };
}

/** 读取 .CPE 文件，校验后返回 manifest。 */
export function readPackage(buffer) {
  const files = readZip(buffer);
  const manifestText = textFromZip(files, 'manifest.json');
  if (!manifestText) throw new Error('CPE 中缺少 manifest.json');
  let manifest;
  try {
    manifest = JSON.parse(manifestText);
  } catch {
    throw new Error('manifest.json 不是有效的 JSON');
  }
  if (manifest.format !== PACKAGE_FORMAT) throw new Error('不是 CyberPrism 元素包');
  if (!Array.isArray(manifest.elements) || !manifest.elements.length) throw new Error('元素包为空');
  Object.defineProperty(manifest, 'files', { value: files, enumerable: false });
  for (const element of manifest.elements) {
    if (!String(element.name || '').trim()) throw new Error('元素包中存在没有名称的元素');
    if (!Array.isArray(element.categoryPath) || !element.categoryPath.length) throw new Error('元素包中存在无效分类');
    if (!element.categoryPath.every((segment) => typeof segment === 'string' && segment.trim())) {
      throw new Error('元素包中存在无效分类名称');
    }
  }
  return manifest;
}

/** 提取 .CPE 内的 js/、cpp/ 源文件，供写入元素库与后续烧录。 */
export function readPackageSources(manifest) {
  if (!manifest?.files) throw new Error('CPE 中没有可读取的源文件');
  const files = [];
  let jsCount = 0;
  let cppCount = 0;
  for (const [name, data] of manifest.files) {
    const kind = name.startsWith('js/') ? 'js' : name.startsWith('cpp/') ? 'cpp' : '';
    if (!kind) continue;
    const relative = name.slice(kind === 'js' ? 3 : 4);
    if (!relative) continue;
    files.push({ kind, path: relative, content: new TextDecoder().decode(data) });
    if (kind === 'js') jsCount += 1;
    else cppCount += 1;
  }
  if (!jsCount || !cppCount) throw new Error('元素包必须同时包含 js/ 和 cpp/ 源文件');
  return { files, jsCount, cppCount };
}

function existingIdentitiesInCategory(library, categoryPath) {
  const key = categoryPathKey(categoryPath);
  const identities = new Set();
  for (const element of allElements(library)) {
    if (categoryPathKey(element.categoryPath) !== key) continue;
    if (element.uid) identities.add(`uid:${element.uid}`);
    if (element.sourceUid) identities.add(`src:${element.sourceUid}`);
  }
  return identities;
}

function isDuplicateSource(source, identities) {
  const sourceUid = normalizeSourceUid(source);
  if (!sourceUid) return false;
  return identities.has(`src:${sourceUid}`) || identities.has(`uid:${sourceUid}`);
}

/**
 * 分析导入包在目标分类下的重复情况。
 * 判定重复：目标分类路径与已有记录一致，且元素 ID（manifest 中的 UID / sourceUid）已存在。
 */
export function analyzeImport(manifest, categoryInput, options = {}) {
  const overwrite = Boolean(options.overwrite);
  const library = loadLibrary();
  const resolved = resolveCategoryInput(categoryInput, library);
  const targetPath = resolved.path;
  const identities = existingIdentitiesInCategory(library, targetPath);
  const rows = manifest.elements.map((source, index) => {
    const sourceUid = normalizeSourceUid(source);
    const duplicate = isDuplicateSource(source, identities);
    const update = duplicate && overwrite;
    return {
      index,
      name: String(source.name || ''),
      sourceUid,
      categoryPath: source.categoryPath,
      duplicate: duplicate && !overwrite,
      update,
      source,
    };
  });
  return {
    rows,
    targetPath,
    duplicateCount: rows.filter((row) => row.duplicate).length,
    updateCount: rows.filter((row) => row.update).length,
    importableCount: rows.filter((row) => !row.duplicate).length,
  };
}

function runtimeForSource(manifest, source) {
  const jsPath = String(source?.source?.js || '');
  if (jsPath && manifest?.files) {
    const data = manifest.files.get(`js/${jsPath}`);
    if (data) {
      const contract = extractRuntimeContract(new TextDecoder().decode(data));
      if (contract) return sanitizeRuntimeContract(contract);
    }
  }
  return buildFallbackRuntimeContract(source);
}

/** 把元素包导入当前用户元素库；overwrite 模式下更新同 sourceUid 的已有元素。 */
export function importPackage(manifest, categoryInput, sourceInfo = {}, options = {}) {
  const overwrite = Boolean(options.overwrite);
  const library = loadLibrary();
  const resolved = resolveCategoryInput(categoryInput, library);
  const targetPath = resolved.path;
  const usedUids = existingUidsInCategory(library, targetPath);
  const identities = existingIdentitiesInCategory(library, targetPath);
  const categoryKey = categoryPathKey(targetPath);
  const existingBySource = new Map();
  if (overwrite) {
    for (const record of library.elements) {
      if (categoryPathKey(record.categoryPath) !== categoryKey) continue;
      if (record.sourceUid) existingBySource.set(`src:${record.sourceUid}`, record);
      if (record.uid) existingBySource.set(`uid:${record.uid}`, record);
    }
  }
  const imported = [];
  const updated = [];
  const skipped = [];
  for (const source of manifest.elements) {
    // 元素类型/分类以元素包的 categoryPath 和用户导入时输入的分类为准；
    // kind 只是源码渲染提示，不再要求当前元素库必须认识它。
    const kindNumber = Number(source.kind);
    const kind = Number.isFinite(kindNumber) ? Math.trunc(kindNumber) : 0;
    const sourceUid = normalizeSourceUid(source);
    const sourceJs = String(source.source?.js || '');
    const sourceCpp = String(source.source?.cpp || '');
    const runtime = runtimeForSource(manifest, source);
    const packagePrefix = sourceInfo.packageId ? `imported/${sourceInfo.packageId}/` : '';
    let existing = null;
    if (overwrite) {
      existing = existingBySource.get(`src:${sourceUid}`)
        || existingBySource.get(`uid:${sourceUid}`)
        || existingBySource.get(`uid:${String(source.uid || '')}`)
        || null;
    }
    if (existing) {
      Object.assign(existing, {
        sourceUid,
        id: String(source.id || existing.id || existing.uid),
        name: String(source.name),
        hint: String(source.hint || ''),
        kind,
        style: Number(source.style) || 0,
        species: Number(source.species) || 0,
        importedAt: Date.now(),
        packageId: sourceInfo.packageId || '',
        jsFile: sourceJs ? `${packagePrefix}${sourceJs}` : '',
        cppFile: sourceCpp ? `${packagePrefix}${sourceCpp}` : '',
        jsUrl: sourceJs && sourceInfo.jsUrlRoot ? `${sourceInfo.jsUrlRoot}/${sourceJs}` : '',
        cppPath: sourceCpp && sourceInfo.cppDir ? `${sourceInfo.cppDir}/${sourceCpp}` : '',
        runtime,
      });
      updated.push(existing);
      if (sourceUid) identities.add(`src:${sourceUid}`);
      continue;
    }
    if (isDuplicateSource(source, identities)) {
      skipped.push({
        name: String(source.name || ''),
        sourceUid,
      });
      continue;
    }
    const uid = importUidFor(source, targetPath, usedUids);
    const record = {
      uid,
      sourceUid,
      id: String(source.id || uid),
      name: String(source.name),
      hint: String(source.hint || ''),
      kind,
      style: Number(source.style) || 0,
      species: Number(source.species) || 0,
      categoryPath: targetPath,
      importedAt: Date.now(),
      packageId: sourceInfo.packageId || '',
      jsFile: sourceJs ? `${packagePrefix}${sourceJs}` : '',
      cppFile: sourceCpp ? `${packagePrefix}${sourceCpp}` : '',
      jsUrl: sourceJs && sourceInfo.jsUrlRoot ? `${sourceInfo.jsUrlRoot}/${sourceJs}` : '',
      cppPath: sourceCpp && sourceInfo.cppDir ? `${sourceInfo.cppDir}/${sourceCpp}` : '',
      runtime,
    };
    library.elements.push(record);
    imported.push(record);
    identities.add(`uid:${uid}`);
    if (sourceUid) identities.add(`src:${sourceUid}`);
  }
  if (imported.length || updated.length) {
    for (const path of resolved.created) {
      if (!library.categoryPaths.some((item) => JSON.stringify(item) === JSON.stringify(path))) library.categoryPaths.push(path);
    }
    saveLibrary(library);
  }
  return {
    imported,
    updated,
    skipped,
    categoryPath: targetPath,
    duplicateCount: skipped.length,
    importableCount: imported.length + updated.length,
  };
}

/** 为 DIY 元素库构造调色板分组：内建分组 + 自定义分类分组。 */
export function buildPaletteGroups() {
  const library = loadLibrary();
  const activeBuiltin = new Set(builtinElements(library).map((element) => element.uid));
  const groups = PALETTE_GROUPS.map((group) => ({
    label: group.label,
    items: group.items
      .filter((item) => !item.uid || activeBuiltin.has(item.uid))
      .map((item) => ({
        ...item,
        name: item.name || item.label,
      })),
  }));
  const customGroups = new Map();
  for (const element of library.elements) {
    const path = Array.isArray(element.categoryPath) ? element.categoryPath : [];
    if (!path.length) continue;
    if (path.length === 1) {
      const builtin = groups.find((group) => group.label === path[0]);
      if (builtin) {
        builtin.items.push({
          kind: element.kind,
          style: element.style,
          species: element.species,
          name: element.name,
          hint: element.hint,
          uid: element.uid,
          runtime: element.runtime || null,
          jsUrl: element.jsUrl || '',
          cppFile: element.cppFile || '',
          imported: true,
        });
        continue;
      }
    }
    const key = path.join('/');
    if (!customGroups.has(key)) {
      customGroups.set(key, {
        label: path.join(' / '),
        items: [],
        custom: true,
      });
    }
    customGroups.get(key).items.push({
      kind: element.kind,
      style: element.style,
      species: element.species,
      name: element.name,
      hint: element.hint,
      uid: element.uid,
      runtime: element.runtime || null,
      jsUrl: element.jsUrl || '',
      cppFile: element.cppFile || '',
      imported: true,
    });
  }
  return [...groups, ...customGroups.values()];
}

/** 导出对话框 / 导入对话框使用的完整元素列表。 */
export function listAllElements() {
  const library = loadLibrary();
  return allElements(library).map((element) => ({
    ...element,
    key: `${element.categoryPath.join('/')}::${element.uid}`,
    categoryLabel: element.categoryPath.join(' / '),
  }));
}

function elementKey(element) {
  return `${(element.categoryPath || []).join('/')}::${element.uid}`;
}

function trashKey(record) {
  return elementKey(record.element || {});
}

/** 元素回收站。 */
export function listTrashElements() {
  const library = loadLibrary();
  return library.trash.map((record) => ({
    ...record.element,
    key: trashKey(record),
    builtin: Boolean(record.builtin),
    trashedAt: Number(record.trashedAt) || 0,
    categoryLabel: (record.element.categoryPath || []).join(' / '),
  }));
}

/** 删除元素到回收站；内建元素只会从元素库隐藏，不删除源码。 */
export function moveElementToTrash(key) {
  const library = loadLibrary();
  const element = allElements(library).find((item) => elementKey(item) === key);
  if (!element) throw new Error('元素不存在或已删除');
  if (library.trash.some((record) => trashKey(record) === key)) return false;
  library.trash.push({
    element: { ...element },
    builtin: Boolean(element.builtin),
    trashedAt: Date.now(),
  });
  if (!element.builtin) {
    library.elements = library.elements.filter((item) => elementKey(item) !== key);
  }
  saveLibrary(library);
  return true;
}

/** 从回收站恢复单个元素。 */
export function restoreElement(key) {
  const library = loadLibrary();
  const index = library.trash.findIndex((record) => trashKey(record) === key);
  if (index < 0) throw new Error('回收站里没有这个元素');
  const record = library.trash[index];
  library.trash.splice(index, 1);
  if (record.builtin) {
    library.removedBuiltin = (library.removedBuiltin || []).filter((uid) => uid !== record.element.uid);
  } else if (!library.elements.some((item) => elementKey(item) === key)) {
    library.elements.push(record.element);
  }
  saveLibrary(library);
  return true;
}

export function restoreAllElements() {
  const library = loadLibrary();
  const count = library.trash.length;
  for (const record of library.trash) {
    if (record.builtin) {
      library.removedBuiltin = (library.removedBuiltin || []).filter((uid) => uid !== record.element.uid);
    } else if (!library.elements.some((item) => elementKey(item) === trashKey(record))) {
      library.elements.push(record.element);
    }
  }
  library.trash = [];
  saveLibrary(library);
  return count;
}

/** 物理删除回收站中的元素记录。内建元素加入永久隐藏列表，避免重新出现在元素库。 */
export function purgeElement(key) {
  const library = loadLibrary();
  const index = library.trash.findIndex((record) => trashKey(record) === key);
  if (index < 0) throw new Error('回收站里没有这个元素');
  const record = library.trash[index];
  library.trash.splice(index, 1);
  if (record.builtin) {
    const uid = String(record.element.uid || '');
    if (uid && !(library.removedBuiltin || []).includes(uid)) {
      library.removedBuiltin = [...(library.removedBuiltin || []), uid];
    }
  }
  saveLibrary(library);
  return record;
}

export function purgeAllElements() {
  const library = loadLibrary();
  const records = library.trash;
  for (const record of records) {
    if (record.builtin) {
      const uid = String(record.element.uid || '');
      if (uid && !(library.removedBuiltin || []).includes(uid)) {
        library.removedBuiltin = [...(library.removedBuiltin || []), uid];
      }
    }
  }
  library.trash = [];
  saveLibrary(library);
  return records;
}

export function listCategoryPaths() {
  return existingCategoryPaths().map((path) => path.join('/'));
}

export function defaultImportCategory(manifest) {
  const first = manifest.elements[0]?.categoryPath;
  return Array.isArray(first) ? first.join('/') : '';
}

export { PACKAGE_FORMAT };
