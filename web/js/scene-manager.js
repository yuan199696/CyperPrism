/**
 * Scene manager: a dialog that browses firmware scenes with animated previews,
 * category / name / tag filters, pagination, metadata editing (name, category,
 * multiple tags, built-in flag), a DIY editor shortcut, and a recycle bin that
 * supports restore plus permanent deletion (built-in scenes cannot be deleted).
 */

import { appForType } from './catalog.js';
import { createScene } from './scenes.js';
import { createZip, downloadBlob, readZip, textFromZip } from './element-package.js';
import { drawCustom } from '/apps/_kit.js';

const ALL = 'all';
const FALLBACK_SPEC = '@bg,0,1;0,0,160,160,10,0,1.00,0.00,1,0;1,2,160,160,44,1,1.20,0.00,1,0;4,0,160,160,72,0,0.80,0.00,10,0;3,3,160,160,12,2,1.40,0.00,1,0';
const PREVIEW_PARAMS = { fg: '#26F7FF', accent: '#FF2D95', speed: 1, brightness: 100 };
const DEFAULT_CATEGORIES = ['动态', '几何', '时间', '文字', '自定义', '实验'];

/** 场景可拥有最多 3 个分类；兼容旧数据里的单个 category。 */
function categoriesOf(scene) {
  const raw = Array.isArray(scene?.categories) ? scene.categories : [];
  const list = [...raw, scene?.category];
  const out = [];
  for (const item of list) {
    const cat = String(item || '').replace(/[\r\n\t]/g, ' ').trim();
    if (!cat || out.includes(cat)) continue;
    out.push(cat);
    if (out.length >= 3) break;
  }
  return out.length ? out : ['自定义'];
}
const MAX_TAGS = 8;
const TAG_MAX_LEN = 16;

const ICONS = {
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10-10-4-4L4 16v4Z"></path><path d="m13.5 6.5 4 4"></path></svg>',
  remove: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"></path></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"></path></svg>',
};

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok || data.ok === false) {
    const error = new Error(data.error || `HTTP ${res.status}`);
    if (Array.isArray(data.details)) error.details = data.details;
    throw error;
  }
  return data;
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

function formatDate(ms) {
  const date = new Date(Number(ms) || 0);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}

const CPS_FORMAT = 'CyberPrism Scene Package';
const CPS_VERSION = 1;
const CPS_MAX_SCENES = 60;
const SCENE_REMOTE_MIRROR_KEY = 'cyberprism.scenes.remoteMirror';

/** 导入前对照当前场景库，标记名称 / 展示 ID / UID 重复。 */
function scenePackageImportConflicts(entry, scenes) {
  const warnings = [];
  const normalize = (value) => String(value || '').replace(/[\r\n\t]/g, ' ').trim().toLowerCase();
  const sceneUid = String(entry?.sceneUid || '').trim();
  const sceneId = normalize(entry?.sceneId);
  const name = normalize(entry?.name);
  const list = Array.isArray(scenes) ? scenes : [];
  const byUid = list.find((scene) => scene.id === sceneUid);
  const byName = name ? list.find((scene) => normalize(scene.name) === name) : null;
  const byId = sceneId ? list.find((scene) => normalize(scene.sceneId) === sceneId) : null;
  if (byUid) warnings.push({ level: 'warning', text: `包内 UID 与现有场景「${byUid.name || byUid.id}」相同，导入时会重新生成唯一 UID` });
  if (byName) warnings.push({ level: 'warning', text: `名称与现有场景「${byName.name}」重复` });
  if (byId) warnings.push({ level: 'warning', text: `展示 ID 与现有场景「${byId.name}」重复` });
  return warnings;
}

function parseCpsCppIdentity(source) {
  const text = String(source || '');
  return {
    sceneId: (text.match(/@scene-id:\s*([^\n*]+)/) || [])[1]?.trim() || '',
    sceneUid: (text.match(/@scene-uid:\s*(SCENE[A-Za-z0-9]{16})/) || [])[1] || '',
  };
}

function parseCpsJsIdentity(source) {
  const text = String(source || '');
  const pick = (regex) => (text.match(regex) || [])[1]?.trim() || '';
  return {
    sceneId: pick(/sceneId\s*:\s*['"]([^'"]+)['"]/),
    sceneUid: pick(/sceneUid\s*:\s*['"]([^'"]+)['"]/) || pick(/\btype\s*:\s*['"](SCENE[A-Za-z0-9]{16})['"]/),
    appId: pick(/^\s*id\s*:\s*['"]([^'"]+)['"]/m),
  };
}

function parseCpsCategories(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[,，、;；]/);
  const out = [];
  for (const item of raw) {
    const category = String(item || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 16);
    if (!category || out.includes(category)) continue;
    out.push(category);
    if (out.length >= 3) break;
  }
  return out.length ? out : ['自定义'];
}

function cpsFileName(file) {
  return String(file || '').split(/[\\/]/).filter(Boolean).pop() || '';
}

function cpsDownloadName() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `CyberPrism-Scenes-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.CPS`;
}

const SCENE_PACKAGE_META_BEGIN = '/* __CYBERPRISM_SCENE_PACKAGE_BEGIN__ */';
const SCENE_PACKAGE_META_END = '/* __CYBERPRISM_SCENE_PACKAGE_END__ */';

/**
 * 每个场景必须是 scenes/<场景 UID>/ 独立目录，
 * 目录内必须且只能有一个 .js 和一个 .cpp。
 */
function scenePackageDirectories(files) {
  const directories = new Map();
  const errors = [];
  for (const name of files.keys()) {
    const parts = String(name).split('/');
    if (parts.length === 1) {
      if (name === 'README.txt' || name === 'manifest.json') continue;
      errors.push(`根目录包含不允许的文件：${name}`);
      continue;
    }
    if (parts[0] !== 'scenes' || parts.length !== 3 || !parts[1] || !parts[2]) {
      errors.push(`场景目录结构错误：${name}；每个场景必须放在 scenes/<场景 UID>/ 下`);
      continue;
    }
    const list = directories.get(parts[1]) || [];
    list.push({ name, file: parts[2] });
    directories.set(parts[1], list);
  }
  if (!directories.size && !errors.length) errors.push('场景包中没有场景目录');
  for (const [dir, list] of directories) {
    const jsFiles = list.filter((entry) => /\.js$/i.test(entry.file));
    const cppFiles = list.filter((entry) => /\.cpp$/i.test(entry.file));
    const otherFiles = list.filter((entry) => !/\.(js|cpp)$/i.test(entry.file));
    if (jsFiles.length !== 1 || cppFiles.length !== 1 || otherFiles.length) {
      errors.push(`场景目录 ${dir} 必须且只能包含一个 .js 文件和一个 .cpp 文件`);
    }
  }
  if (errors.length) throw Object.assign(new Error(errors.join('；')), { details: errors });
  return directories;
}

/** 去掉旧包注入的元数据块，避免重复导出时叠加。 */
function stripScenePackageMeta(source) {
  let text = String(source || '');
  let start = text.indexOf(SCENE_PACKAGE_META_BEGIN);
  while (start >= 0) {
    const end = text.indexOf(SCENE_PACKAGE_META_END, start);
    if (end < 0) break;
    text = text.slice(0, start) + text.slice(end + SCENE_PACKAGE_META_END.length);
    start = text.indexOf(SCENE_PACKAGE_META_BEGIN);
  }
  return text.replace(/\s+$/, '') + '\n';
}

/** 把场景包元数据写进场景 JS；.CPS 不再需要 manifest.json。 */
function injectScenePackageMeta(source, meta) {
  const code = stripScenePackageMeta(source);
  return `${code}\n${SCENE_PACKAGE_META_BEGIN}\nexport const CYBERPRISM_SCENE_PACKAGE = ${JSON.stringify(meta, null, 2)};\n${SCENE_PACKAGE_META_END}\n`;
}

/** 从场景 JS 中动态读取包元数据。 */
function readScenePackageMeta(source, fileName = '') {
  const text = String(source || '');
  const start = text.indexOf(SCENE_PACKAGE_META_BEGIN);
  if (start < 0) return null;
  const end = text.indexOf(SCENE_PACKAGE_META_END, start);
  if (end < 0) throw new Error(`${fileName || '场景 JS'} 的场景包元数据块不完整`);
  const body = text.slice(start + SCENE_PACKAGE_META_BEGIN.length, end);
  const equal = body.indexOf('=');
  const objectStart = body.indexOf('{', equal);
  if (equal < 0 || objectStart < 0) throw new Error(`${fileName || '场景 JS'} 的场景包元数据缺少对象`);
  const jsonText = body.slice(objectStart).trim().replace(/;\s*$/, '');
  try {
    const meta = JSON.parse(jsonText);
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('元数据必须是对象');
    return meta;
  } catch (err) {
    throw new Error(`${fileName || '场景 JS'} 的场景包元数据不是有效 JSON：${err.message}`);
  }
}



/** 把输入框内容整理成和服务器一致的标签数组。 */
export function parseSceneTags(input) {
  const raw = String(input || '').split(/[,，、;；\s]+/);
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const tag = item.trim().slice(0, TAG_MAX_LEN);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

function tagsMarkup(tags, className = 'scene-card-tags') {
  if (!Array.isArray(tags) || !tags.length) return '';
  return `<div class="${className}">${tags.map((tag) => `<span class="tag-chip">${esc(tag)}</span>`).join('')}</div>`;
}

function mountPreview(canvas, scene) {
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;

  if (!scene.native && scene.spec) {
    return { draw: (now) => drawCustom(ctx, scene.spec, now, PREVIEW_PARAMS) };
  }

  const app = appForType(scene.id);
  if (!app) return null;
  try {
    const instance = createScene(canvas, app.type, { ...(app.defaults || {}) }, app);
    return { draw: (now, dt) => instance.draw(now, dt) };
  } catch (err) {
    console.warn(`[scene] ${scene.id} 预览失败`, err);
    return null;
  }
}

export function createSceneManager({ toast, onCode, onChanged } = {}) {
  const overlay = document.getElementById('sceneOverlay');
  const bodyEl = document.getElementById('sceneManager');
  const grid = document.getElementById('sceneGrid');
  if (!overlay || !bodyEl || !grid) return { open() {}, close() {}, refresh() {} };

  const trigger = document.getElementById('sceneManagerTrigger');
  const closeBtn = document.getElementById('sceneClose');
  const searchInput = document.getElementById('sceneSearch');
  const chipWrap = document.getElementById('sceneFilterChips');
  const pager = document.getElementById('scenePager');
  const refreshBtn = document.getElementById('sceneRefresh');
  const trashToggle = document.getElementById('sceneTrashToggle');
  const trashBody = document.getElementById('sceneTrashBody');
  const trashCount = document.getElementById('sceneTrashCount');

  const editOverlay = document.getElementById('sceneEditOverlay');
  const editForm = document.getElementById('sceneEditForm');
  const editName = document.getElementById('sceneEditName');
  const editSceneId = document.getElementById('sceneEditSceneId');
  const editCategory = document.getElementById('sceneEditCategory');
  const editCategoryPicker = document.getElementById('sceneEditCategoryPicker');
  const editCategoryAdd = document.getElementById('sceneEditCategoryAdd');
  const editCategoryHint = document.getElementById('sceneEditCategoryHint');
  const editTags = document.getElementById('sceneEditTags');
  const editOrder = document.getElementById('sceneEditOrder');
  const editBuiltin = document.getElementById('sceneEditBuiltin');
  const editPreview = document.getElementById('sceneEditTagPreview');
  const editModulesEl = document.getElementById('sceneEditModules');
  const editSaveBtn = document.getElementById('sceneEditSave');
  const editCloseBtn = document.getElementById('sceneEditClose');
  const editCancelBtn = document.getElementById('sceneEditCancel');

  const importBtn = document.getElementById('sceneImport');
  const exportBtn = document.getElementById('sceneExport');
  const coCreateBtn = document.getElementById('sceneCoCreate');
  const categoriesBtn = document.getElementById('sceneCategories');
  const packageFile = document.getElementById('scenePackageFile');
  const packageOverlay = document.getElementById('scenePackageOverlay');
  const packageEyebrow = document.getElementById('scenePackageEyebrow');
  const packageTitle = document.getElementById('scenePackageTitle');
  const packageBody = document.getElementById('scenePackageBody');
  const packageActions = document.getElementById('scenePackageActions');
  const packageCloseBtn = document.getElementById('scenePackageClose');

  const remoteOverlay = document.getElementById('sceneRemoteOverlay');
  const remoteCloseBtn = document.getElementById('sceneRemoteClose');
  const remoteMirrorInput = document.getElementById('sceneRemoteMirror');
  const remoteRefreshBtn = document.getElementById('sceneRemoteRefresh');
  const remoteSearchInput = document.getElementById('sceneRemoteSearch');
  const remoteProgress = document.getElementById('sceneRemoteProgress');
  const remoteProgressLabel = document.getElementById('sceneRemoteProgressLabel');
  const remoteProgressValue = document.getElementById('sceneRemoteProgressValue');
  const remoteProgressFill = document.getElementById('sceneRemoteProgressFill');
  const remoteStatus = document.getElementById('sceneRemoteStatus');
  const remoteList = document.getElementById('sceneRemoteList');

  const state = {
    scenes: [],
    trash: [],
    category: ALL,
    query: '',
    page: 1,
    pageSize: 8,
    loading: false,
    trashOpen: false,
    editing: null,
    moduleGroups: [],
    defaultModules: [],
    editModules: new Set(),
    editCategories: [],
    categoryList: [],
    hiddenCategories: [],
    pendingImport: null,
    remoteItems: [],
    remoteImported: [],
    remoteUpdates: {},
    remoteLoaded: false,
    remoteLoading: false,
    remoteError: '',
    remoteSource: '',
  };

  let opened = false;
  let previewRaf = 0;
  let previewLast = 0;
  let previews = [];

  const notify = typeof toast === 'function' ? toast : (message, type = 'info') => {
    if (type === 'error') console.warn(message);
  };

  function sceneHasCategory(scene, category) {
    return category === ALL || categoriesOf(scene).includes(category);
  }

  function categories() {
    const hidden = new Set(state.hiddenCategories);
    const managed = state.categoryList
      .filter((item) => Number(item.count) > 0 && item.name !== '自定义' && !hidden.has(item.name))
      .map((item) => item.name);
    if (managed.length) return [ALL, ...managed];
    const set = new Set();
    state.scenes.forEach((scene) => {
      categoriesOf(scene)
        .filter((cat) => cat !== '自定义' && !hidden.has(cat))
        .forEach((cat) => set.add(cat));
    });
    return [ALL, ...set];
  }

  function sceneMatches(scene, query) {
    if (!query) return true;
    const text = [
      scene.name,
      scene.id,
      ...categoriesOf(scene).filter((cat) => cat !== '自定义'),
      scene.defaultName,
      ...(Array.isArray(scene.tags) ? scene.tags : []),
      ...(Array.isArray(scene.modules) ? scene.modules.map((mod) => mod.label) : []),
    ].join(' ').toLowerCase();
    return text.includes(query);
  }

  function filtered() {
    const query = state.query.trim().toLowerCase();
    return state.scenes.filter((scene) => {
      if (!sceneHasCategory(scene, state.category)) return false;
      return sceneMatches(scene, query);
    });
  }

  function stopPreviews() {
    if (previewRaf) cancelAnimationFrame(previewRaf);
    previewRaf = 0;
    previewLast = 0;
    previews = [];
  }

  function startPreviews() {
    stopPreviews();
    if (!opened) return;

    grid.querySelectorAll('canvas[data-scene-preview]').forEach((canvas) => {
      const scene = state.scenes.find((item) => item.id === canvas.dataset.scenePreview);
      if (!scene) return;
      const instance = mountPreview(canvas, scene);
      if (instance) previews.push(instance);
    });
    if (!previews.length) return;

    const loop = (now) => {
      if (!opened) return;
      previewRaf = requestAnimationFrame(loop);
      if (now - previewLast < 33) return;
      const dt = Math.min(60, now - previewLast || 16);
      previewLast = now;
      for (const instance of previews) {
        try {
          instance.draw(now, dt);
        } catch (err) {
          console.error(err);
        }
      }
    };
    previewRaf = requestAnimationFrame(loop);
  }

  function renderChips() {
    if (!chipWrap) return;
    chipWrap.innerHTML = categories().map((cat) => {
      const label = cat === ALL ? '全部' : cat;
      const count = cat === ALL
        ? state.scenes.length
        : state.scenes.filter((scene) => sceneHasCategory(scene, cat)).length;
      return `<button class="chip" type="button" data-scene-cat="${esc(cat)}" aria-pressed="${state.category === cat}">${esc(label)}<span class="chip-count">${count}</span></button>`;
    }).join('');
  }

  function cardMarkup(scene) {
    const builtin = Boolean(scene.builtin);
    const imported = Boolean(scene.imported);
    const hasDiy = !builtin && !scene.native && !imported;
    const sceneCats = categoriesOf(scene).filter((cat) => cat !== '自定义');
    return `
      <article class="scene-card" data-scene-id="${esc(scene.id)}">
        <div class="scene-card-preview">
          <canvas width="320" height="320" data-scene-preview="${esc(scene.id)}" aria-hidden="true"></canvas>
          ${builtin ? '<span class="scene-badge is-builtin">内置</span>' : (imported ? '<span class="scene-badge is-imported">导入</span>' : (scene.native ? '<span class="scene-badge">固件</span>' : ''))}
          ${hasDiy ? `<button class="scene-card-diy" type="button" data-scene-action="code" title="用 DIY 场景编辑器打开此场景">
            ${ICONS.code}<span>DIY</span>
          </button>` : ''}
        </div>
        <div class="scene-card-body">
          <b class="scene-card-name">${esc(scene.name)}</b>
          <code class="scene-card-id">${esc(scene.sceneId || scene.id)} · #${scene.order}</code>
          <div class="scene-card-cats">${sceneCats.map((cat) => `<span class="scene-card-cat">${esc(cat)}</span>`).join('')}</div>
          ${tagsMarkup(scene.tags)}
        </div>
        <div class="scene-card-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-scene-action="edit" title="${imported ? '编辑场景基础参数' : '编辑名称、分类、标签和场景类型'}">
            ${ICONS.edit}<span>编辑</span>
          </button>

          ${builtin ? '' : `<button class="btn btn-secondary btn-sm is-danger" type="button" data-scene-action="delete" title="移入回收站">
            ${ICONS.remove}<span>删除</span>
          </button>`}
        </div>
      </article>`;
  }

  function renderGrid() {
    const list = filtered();
    const pages = Math.max(1, Math.ceil(list.length / state.pageSize));
    if (state.page > pages) state.page = pages;
    const start = (state.page - 1) * state.pageSize;
    const slice = list.slice(start, start + state.pageSize);

    grid.innerHTML = slice.length
      ? slice.map(cardMarkup).join('')
      : `<div class="empty-state"><strong>没有匹配的场景</strong><span>${state.query ? '换个关键词或标签试试；' : ''}自定义场景可以在“DIY 场景”里生成，删除的自定义场景可在下方回收站恢复或物理删除。</span></div>`;

    if (pager) {
      pager.innerHTML = `
        <button class="btn btn-secondary btn-sm" type="button" data-scene-page="prev"${state.page <= 1 ? ' disabled' : ''}>上一页</button>
        <span>第 ${state.page} / ${pages} 页 · 共 ${list.length} 个场景</span>
        <button class="btn btn-secondary btn-sm" type="button" data-scene-page="next"${state.page >= pages ? ' disabled' : ''}>下一页</button>`;
    }

    startPreviews();
  }

  function renderTrash() {
    if (!trashToggle || !trashBody) return;
    if (trashCount) {
      trashCount.textContent = state.trash.length ? `${state.trash.length} 个场景` : '空';
    }
    trashToggle.setAttribute('aria-expanded', String(state.trashOpen));
    trashBody.hidden = !state.trashOpen;
    if (!state.trashOpen) return;

    const hasDeletable = state.trash.some((scene) => !scene.builtin);
    const rows = state.trash.map((scene) => `
      <div class="scene-trash-row" data-scene-id="${esc(scene.id)}">
        <div class="scene-trash-copy">
          <b>${esc(scene.name)}</b>
          <code>${esc(scene.sceneId || scene.id)}</code>
          <span>${scene.builtin ? '内置' : '自定义'} · ${esc(categoriesOf(scene).join(' / '))} · ${esc(formatDate(scene.deletedAt))} 删除</span>
        </div>
        <div class="scene-trash-actions">
          ${scene.builtin ? '<span class="scene-trash-lock">内置 · 不可删除</span>' : ''}
          <button class="btn btn-secondary btn-sm" type="button" data-scene-action="restore">恢复</button>
          ${scene.builtin ? '' : '<button class="btn btn-ghost btn-sm is-danger" type="button" data-scene-action="purge" title="物理删除，不可恢复">物理删除</button>'}
        </div>
      </div>`).join('');
    trashBody.innerHTML = state.trash.length
      ? `<div class="scene-trash-tools">
          <span>物理删除后不可恢复；内置场景不可删除</span>
          <div class="scene-trash-actions">
            <button class="btn btn-ghost btn-sm is-danger" type="button" data-scene-action="clear"${hasDeletable ? '' : ' disabled'}>清空回收站</button>
          </div>
        </div>${rows}`
      : '<p class="scene-trash-empty">回收站是空的。删除的自定义场景会出现在这里，可以恢复或物理删除；内置场景不能删除。</p>';
  }

  function renderAll() {
    renderChips();
    renderGrid();
    renderTrash();
  }

  function changed() {
    if (typeof onChanged === 'function') {
      try {
        onChanged();
      } catch (err) {
        console.warn('[scene] onChanged 回调失败', err);
      }
    }
  }

  async function ensureModules() {
    if (state.moduleGroups.length) return;
    try {
      const info = await api('/api/modules');
      state.moduleGroups = Array.isArray(info.groups) ? info.groups : [];
      state.defaultModules = (Array.isArray(info.defaults) ? info.defaults : []).map((mod) => mod.id);
    } catch (err) {
      console.warn('[scene] 适配模组列表读取失败', err);
    }
  }

  async function refresh() {
    if (!opened || state.loading) return;
    state.loading = true;
    try {
      const [info, trash, categoryInfo] = await Promise.all([
        api('/api/scenes'),
        api('/api/scenes/trash').catch(() => ({ scenes: [] })),
        api('/api/scenes/categories').catch(() => ({ categories: [], hidden: [] })),
      ]);
      await ensureModules();
      const all = Array.isArray(info.scenes) ? info.scenes : [];
      state.scenes = all
        .filter((scene) => !scene.hidden)
        .sort((a, b) => (Number(a.order) - Number(b.order)) || String(a.id).localeCompare(String(b.id)));
      state.trash = Array.isArray(trash.scenes) ? trash.scenes : [];
      state.categoryList = Array.isArray(categoryInfo.categories) ? categoryInfo.categories : [];
      state.hiddenCategories = Array.isArray(categoryInfo.hidden) ? categoryInfo.hidden : [];
      if (state.category !== ALL && !categories().includes(state.category)) state.category = ALL;
      renderAll();
    } catch (err) {
      state.scenes = [];
      state.trash = [];
      state.categoryList = [];
      state.hiddenCategories = [];
      renderAll();
      notify(`场景列表读取失败：${err.message}`, 'error');
    } finally {
      state.loading = false;
    }
  }

  async function removeScene(scene) {
    if (scene.builtin) {
      notify('内置场景不能删除', 'error');
      return;
    }
    const message = `把场景「${scene.name}」移入回收站？重新烧录后固件将不再包含它。`;
    if (!window.confirm(message)) return;
    try {
      await api('/api/scenes/delete', { method: 'POST', body: JSON.stringify({ id: scene.id }) });
      notify(`已移入回收站 · ${scene.name}`, 'success');
      await refresh();
      changed();
    } catch (err) {
      notify(`删除失败：${err.message}`, 'error');
    }
  }

  async function restoreScene(scene) {
    try {
      await api('/api/scenes/restore', { method: 'POST', body: JSON.stringify({ id: scene.id }) });
      notify(`已恢复 · ${scene.name}`, 'success');
      await refresh();
      changed();
    } catch (err) {
      notify(`恢复失败：${err.message}`, 'error');
    }
  }

  async function purgeScene(scene) {
    if (scene.builtin) {
      notify('内置场景不能删除', 'error');
      return;
    }
    if (!window.confirm(`物理删除场景「${scene.name}」？删除后不可恢复。`)) return;
    try {
      await api('/api/scenes/trash/delete', { method: 'POST', body: JSON.stringify({ id: scene.id }) });
      notify(`已物理删除 · ${scene.name}`, 'success');
      await refresh();
      changed();
    } catch (err) {
      notify(`删除失败：${err.message}`, 'error');
    }
  }

  async function clearTrash() {
    const deletable = state.trash.filter((scene) => !scene.builtin).length;
    if (!deletable) {
      notify('回收站里没有可删除的自定义场景', 'error');
      return;
    }
    if (!window.confirm(`物理删除回收站里的 ${deletable} 个自定义场景？内置场景会保留，删除后不可恢复。`)) return;
    try {
      const res = await api('/api/scenes/trash/clear', { method: 'POST', body: '{}' });
      notify(`已清空回收站 · 删除 ${res.removed || 0} 个场景${res.skipped ? `，保留 ${res.skipped} 个内置场景` : ''}`, 'success');
      await refresh();
      changed();
    } catch (err) {
      notify(`清空回收站失败：${err.message}`, 'error');
    }
  }

  /* ------------------------------ edit dialog ------------------------------ */

  function renderEditTagPreview() {
    if (!editPreview) return;
    const tags = parseSceneTags(editTags?.value || '');
    editPreview.innerHTML = tags.length
      ? tags.map((tag) => `<span class="tag-chip">${esc(tag)}</span>`).join('')
      : '<span class="scene-edit-hint">还没有标签；标签可用于首页搜索。</span>';
  }

  function renderEditModules() {
    if (!editModulesEl) return;
    if (!state.moduleGroups.length) {
      editModulesEl.innerHTML = '<span class="scene-edit-hint">模组列表加载失败，请点“刷新”后再试。</span>';
      return;
    }
    editModulesEl.innerHTML = state.moduleGroups.map((group) => `
      <div class="scene-module-group">
        <b>${esc(group.label)}</b>
        <div class="scene-module-chips">
          ${(group.modules || []).map((mod) => `<button class="chip scene-module-chip" type="button" data-module-id="${esc(mod.id)}" aria-pressed="${state.editModules.has(mod.id)}">${esc(mod.label)}</button>`).join('')}
        </div>
      </div>`).join('');
  }

  function setAllModules(all) {
    state.editModules = new Set();
    if (all) {
      state.moduleGroups.forEach((group) => {
        (group.modules || []).forEach((mod) => state.editModules.add(mod.id));
      });
    }
    renderEditModules();
  }

  function renderEditCategoryPicker() {
    if (!editCategoryPicker) return;
    const hidden = new Set(state.hiddenCategories);
    const known = [...new Set([
      ...DEFAULT_CATEGORIES,
      ...state.scenes.flatMap((scene) => categoriesOf(scene)),
      ...state.editCategories,
    ])].filter((cat) => cat !== '自定义' && (!hidden.has(cat) || state.editCategories.includes(cat)));
    editCategoryPicker.innerHTML = known.map((cat) => {
      const selected = state.editCategories.includes(cat);
      return `<button class="scene-category-chip${selected ? ' is-active' : ''}" type="button" data-scene-edit-category="${esc(cat)}" aria-pressed="${selected}">${esc(cat)}</button>`;
    }).join('');
    if (editCategoryHint) {
      editCategoryHint.textContent = `已选 ${state.editCategories.length} / 3`;
    }
    const atLimit = state.editCategories.length >= 3;
    if (editCategory) {
      editCategory.disabled = atLimit;
      if (atLimit) editCategory.value = '';
    }
    if (editCategoryAdd) {
      editCategoryAdd.disabled = atLimit;
    }
  }

  function addEditCategory(raw) {
    const value = String(raw || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 16);
    if (!value) return;
    if (value === '自定义') {
      notify('该分类名称不可用', 'error');
      return;
    }
    if (state.editCategories.includes(value)) {
      notify('这个分类已经选中', 'info');
      return;
    }
    if (state.editCategories.length >= 3) {
      notify('最多选择 3 个分类', 'error');
      return;
    }
    state.editCategories.push(value);
    if (editCategory) editCategory.value = '';
    renderEditCategoryPicker();
  }

  async function openEdit(scene) {
    if (!editOverlay || !editForm) return;
    await ensureModules();
    state.editing = scene;
    state.editModules = new Set(
      (Array.isArray(scene.modules) ? scene.modules : []).map((mod) => mod.id)
    );
    editName.value = scene.name || '';
    if (editSceneId) editSceneId.value = scene.sceneId || '';
    state.editCategories = categoriesOf(scene).filter((cat) => cat !== '自定义');
    if (!state.editCategories.length) state.editCategories = [DEFAULT_CATEGORIES[0]];
    if (editCategory) editCategory.value = '';
    editTags.value = (Array.isArray(scene.tags) ? scene.tags : []).join(', ');
    if (editOrder) editOrder.value = String(scene.order ?? '');
    if (editBuiltin) {
      const canSetBuiltin = Boolean(scene.native);
      editBuiltin.checked = canSetBuiltin ? Boolean(scene.builtin) : false;
      editBuiltin.disabled = !canSetBuiltin;
      const label = editBuiltin.closest('.scene-edit-check');
      if (label) label.classList.toggle('is-disabled', !canSetBuiltin);
      const hint = label?.querySelector('small');
      if (hint) {
        hint.textContent = canSetBuiltin
          ? '内置场景不可删除；取消后可以删除'
          : 'DIY 场景固定为自定义场景，不能设为内置场景';
      }
    }
    renderEditCategoryPicker();
    renderEditTagPreview();
    renderEditModules();
    editOverlay.hidden = false;
    requestAnimationFrame(() => editName?.focus({ preventScroll: true }));
  }

  function closeEdit() {
    if (!editOverlay || editOverlay.hidden) return;
    editOverlay.hidden = true;
    state.editing = null;
    state.editModules = new Set();
    state.editCategories = [];
    trigger?.focus?.({ preventScroll: true });
  }

  async function saveEdit(event) {
    event?.preventDefault?.();
    const scene = state.editing;
    if (!scene) return;
    const name = String(editName?.value || '').trim();
    if (!name) {
      notify('场景名称不能为空', 'error');
      editName?.focus();
      return;
    }
    const sceneId = String(editSceneId?.value || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sceneId)) {
      notify('场景展示 ID 只能使用小写字母、数字、- 和 _，最多 32 位', 'error');
      editSceneId?.focus();
      return;
    }
    const categories = state.editCategories
      .map((cat) => String(cat || '').replace(/[\r\n\t]/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!categories.length) {
      notify('至少保留一个分类', 'error');
      return;
    }
    const category = categories[0];
    const tags = parseSceneTags(editTags?.value || '');
    const modules = [...state.editModules];
    const orderValue = Number(editOrder?.value);
    if (!Number.isFinite(orderValue)) {
      notify('排序必须是数字', 'error');
      editOrder?.focus();
      return;
    }
    const order = Math.max(0, Math.min(9999, Math.round(orderValue)));
    const builtin = scene.native ? Boolean(editBuiltin?.checked) : false;
    if (editSaveBtn) editSaveBtn.disabled = true;
    try {
      await api('/api/scenes/meta', {
        method: 'POST',
        body: JSON.stringify({ id: scene.id, sceneId, name, category, categories, tags, modules, order, builtin }),
      });
      notify(`已保存场景信息 · ${name}`, 'success');
      closeEdit();
      await refresh();
      changed();
    } catch (err) {
      notify(`保存失败：${err.message}`, 'error');
    } finally {
      if (editSaveBtn) editSaveBtn.disabled = false;
    }
  }

  /* ------------------------------ .CPS scene packages ------------------------------ */

  function openPackage(title, body, actions, eyebrow = 'Scene package · .CPS') {
    if (!packageOverlay) return;
    if (packageEyebrow) packageEyebrow.textContent = eyebrow;
    if (packageTitle) packageTitle.textContent = title;
    if (packageBody) packageBody.innerHTML = body;
    if (packageActions) packageActions.innerHTML = actions;
    packageOverlay.hidden = false;
    requestAnimationFrame(() => {
      packageBody?.querySelector('input, button, select')?.focus?.({ preventScroll: true });
    });
  }

  function closePackage() {
    if (!packageOverlay || packageOverlay.hidden) return;
    packageOverlay.hidden = true;
    state.pendingImport = null;
    if (packageBody) packageBody.innerHTML = '';
    if (packageActions) packageActions.innerHTML = '';
  }

  function packageError(title, details) {
    const list = (Array.isArray(details) ? details : [details]).filter(Boolean);
    openPackage(
      title,
      `<div class="scene-package-error">
        <b>${esc(list.length > 1 ? '场景包校验未通过' : '无法继续导入')}</b>
        <ul>${list.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
        <p>整个导入已终止，没有写入任何场景文件。</p>
      </div>`,
      '<button class="btn btn-secondary btn-sm" type="button" data-package-action="close">关闭</button>',
    );
  }

  function packageCategoriesMarkup(categories) {
    return categories.map((category) => `<span class="scene-package-cat">${esc(category)}</span>`).join('');
  }

  function updatePackageSelection() {
    if (!packageBody || !packageActions) return;
    const boxes = [...packageBody.querySelectorAll('[data-export-scene], [data-import-scene]')];
    const checked = boxes.filter((box) => box.checked);
    const count = packageBody.querySelector('[data-package-count]');
    if (count) count.textContent = String(checked.length);
    const all = packageBody.querySelector('[data-package-select-all]');
    if (all) {
      all.checked = boxes.length > 0 && checked.length === boxes.length;
      all.indeterminate = checked.length > 0 && checked.length < boxes.length;
    }
    const hasImport = Boolean(
      packageBody.querySelector('[data-import-scene]')
      || packageActions.querySelector('[data-package-action="import"]'),
    );
    const action = hasImport
      ? packageActions.querySelector('[data-package-action="import"]')
      : packageActions.querySelector('[data-package-action="export"]');
    if (action) {
      action.disabled = !checked.length;
      if (action.hasAttribute('data-import-action')) action.textContent = `导入 ${checked.length} 个场景`;
      else if (action.hasAttribute('data-export-action')) action.textContent = `导出 ${checked.length} 个场景`;
    }
  }

  function openExportPackage() {
    const scenes = state.scenes.filter((scene) => !scene.hidden);
    if (!scenes.length) {
      notify('没有可导出的场景', 'error');
      return;
    }
    const rows = scenes.map((scene) => {
      const sceneCats = categoriesOf(scene);
      const meta = [scene.sceneId || scene.id, scene.id];
      return `<div class="scene-package-row">
        <input class="scene-package-check" type="checkbox" data-export-scene="${esc(scene.id)}" aria-label="选择 ${esc(scene.name)}">
        <div class="scene-package-row-main">
          <b>${esc(scene.name)}${scene.builtin ? ' <span class="scene-package-badge">内置</span>' : ''}</b>
          <code>${esc(meta[0])} · ${esc(meta[1])}</code>
          <div class="scene-package-cats">${packageCategoriesMarkup(sceneCats)}</div>
        </div>
      </div>`;
    }).join('');
    openPackage(
      '导出场景 .CPS',
      `<div class="scene-package-toolbar">
        <label class="scene-package-selectall"><input type="checkbox" data-package-select-all> 全选</label>
        <span>已选择 <b data-package-count>0</b> 个场景；包内含 JS、C++ 和场景分类</span>
      </div>
      <div class="scene-package-list">${rows}</div>`,
      `<button class="btn btn-secondary btn-sm" type="button" data-package-action="close">取消</button>
       <button class="btn btn-primary btn-sm" type="button" data-package-action="export" data-export-action disabled>导出 0 个场景</button>`,
    );
    updatePackageSelection();
  }

  async function exportScenePackage() {
    if (!packageBody || !packageActions) return;
    const ids = [...packageBody.querySelectorAll('[data-export-scene]:checked')].map((box) => box.dataset.exportScene);
    if (!ids.length) {
      notify('请至少选择一个场景', 'error');
      return;
    }
    const button = packageActions.querySelector('[data-package-action="export"]');
    if (button) {
      button.disabled = true;
      button.textContent = '正在打包…';
    }
    try {
      const res = await api('/api/scenes/export', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      });
      if (Array.isArray(res.missing) && res.missing.length) {
        packageError('部分场景无法导出', res.missing.map((item) => `${item.name || item.id}：${item.reason}`));
        return;
      }
      const entries = [];
      let sceneCount = 0;
      const exportedAt = new Date().toISOString();
      for (const scene of res.scenes || []) {
        const uid = String(scene.sceneUid || '').replace(/[^A-Za-z0-9]/g, '');
        if (!uid) continue;
        const cppPath = `scenes/${uid}/${uid}.cpp`;
        const jsPath = `scenes/${uid}/${uid}.js`;
        const metadata = {
          format: CPS_FORMAT,
          version: CPS_VERSION,
          exportedAt,
          generator: 'CyberPrism Scene Manager',
          sceneUid: scene.sceneUid,
          sceneId: scene.sceneId,
          name: scene.name,
          categories: Array.isArray(scene.categories) && scene.categories.length ? scene.categories : ['自定义'],
          tags: Array.isArray(scene.tags) ? scene.tags : [],
          order: Number(scene.order) || 0,
          appId: scene.appId || '',
          jsFile: jsPath,
          cppFile: cppPath,
        };
        entries.push({ name: cppPath, data: String(scene.cpp || '') });
        entries.push({ name: jsPath, data: injectScenePackageMeta(scene.js, metadata) });
        sceneCount += 1;
      }
      if (!sceneCount) throw new Error('没有可打包的场景');
      entries.push({
        name: 'README.txt',
        data: `CyberPrism Scene Package (.CPS)\n版本：${CPS_VERSION}\n场景数：${sceneCount}\n\n目录：scenes/<场景 UID>/ 下包含场景 JS 和 C++ 源文件。\n场景元数据直接写在场景 JS 的 CYBERPRISM_SCENE_PACKAGE 标记块中，不需要 manifest.json。\n导入时请保持 JS 与 C++ 中的 sceneId / sceneUid 一致。\n`,
      });
      const zip = createZip(entries);
      downloadBlob(new Blob([zip], { type: 'application/zip' }), cpsDownloadName());
      closePackage();
      notify(`已导出 ${sceneCount} 个场景`, 'success');
    } catch (err) {
      packageError('导出失败', [err.message || '无法生成场景包']);
    }
  }

  function zipTextFile(files, name, fallbackBase = '') {
    let text = textFromZip(files, name);
    if (text) return text;
    const base = cpsFileName(name);
    const key = [...files.keys()].find((item) => cpsFileName(item) === base);
    if (key) return textFromZip(files, key);
    if (fallbackBase) {
      const fallbackKey = [...files.keys()].find((item) => cpsFileName(item) === fallbackBase);
      if (fallbackKey) return textFromZip(files, fallbackKey);
    }
    return '';
  }

  async function readScenePackage(file) {
    const files = readZip(await file.arrayBuffer());
    const directories = scenePackageDirectories(files);
    const sources = [];
    const manifestText = textFromZip(files, 'manifest.json');
    if (manifestText) {
      // 兼容旧版带 manifest.json 的 .CPS，但目录结构仍必须符合一场景一目录。
      let manifest;
      try {
        manifest = JSON.parse(manifestText);
      } catch {
        throw new Error('场景包 manifest.json 不是有效 JSON');
      }
      if (manifest?.format !== CPS_FORMAT) throw new Error(`不是有效的 .CPS 场景包（format：${manifest?.format || '缺失'}）`);
      if (Number(manifest.version) > CPS_VERSION) throw new Error(`场景包版本 ${manifest.version} 高于当前支持的版本 ${CPS_VERSION}`);
      const list = Array.isArray(manifest.scenes) ? manifest.scenes : [];
      if (!list.length) throw new Error('场景包中没有场景');
      if (list.length > CPS_MAX_SCENES) throw new Error(`场景包包含 ${list.length} 个场景，超过单次最多 ${CPS_MAX_SCENES} 个`);
      const usedDirectories = new Set();
      const errors = [];
      for (const raw of list) {
        const sceneUid = String(raw?.sceneUid || '').trim();
        const dirFiles = directories.get(sceneUid);
        if (!dirFiles) {
          errors.push(`${raw?.name || sceneUid || '未命名场景'}：缺少 scenes/${sceneUid}/ 场景目录`);
          continue;
        }
        usedDirectories.add(sceneUid);
        const jsFile = dirFiles.find((entry) => /\.js$/i.test(entry.file));
        const cppFile = dirFiles.find((entry) => /\.cpp$/i.test(entry.file));
        sources.push({
          raw,
          js: zipTextFile(files, jsFile.name),
          cpp: zipTextFile(files, cppFile.name),
        });
      }
      const orphans = [...directories.keys()].filter((dir) => !usedDirectories.has(dir));
      if (orphans.length) errors.push(`存在未在 manifest 中声明的场景目录：${orphans.join('、')}`);
      if (errors.length) throw Object.assign(new Error(errors.join('；')), { details: errors });
    } else {
      // 新版 .CPS：元数据直接写在每个场景 JS 的 CYBERPRISM_SCENE_PACKAGE 标记块中。
      for (const [sceneUid, dirFiles] of directories) {
        const jsFile = dirFiles.find((entry) => /\.js$/i.test(entry.file));
        const cppFile = dirFiles.find((entry) => /\.cpp$/i.test(entry.file));
        const js = zipTextFile(files, jsFile.name);
        let meta;
        try {
          meta = readScenePackageMeta(js, jsFile.name);
        } catch (err) {
          throw Object.assign(new Error(err.message), { details: [err.message] });
        }
        if (!meta) throw new Error(`场景目录 ${sceneUid} 的 JS 缺少 ${SCENE_PACKAGE_META_BEGIN} ... ${SCENE_PACKAGE_META_END} 标记块`);
        if (meta.format !== CPS_FORMAT) throw new Error(`${jsFile.name} 不是有效的场景包元数据（format：${meta.format || '缺失'}）`);
        if (Number(meta.version) > CPS_VERSION) throw new Error(`场景包版本 ${meta.version} 高于当前支持的版本 ${CPS_VERSION}`);
        if (String(meta.sceneUid || '') !== sceneUid) {
          throw new Error(`场景目录 ${sceneUid} 与 JS 元数据 sceneUid「${meta.sceneUid || ''}」不一致`);
        }
        sources.push({
          raw: meta,
          js,
          cpp: zipTextFile(files, cppFile.name),
        });
      }
      if (sources.length > CPS_MAX_SCENES) throw new Error(`场景包包含 ${sources.length} 个场景，超过单次最多 ${CPS_MAX_SCENES} 个`);
    }

    const entries = [];
    const errors = [];
    const seenUids = new Set();
    const seenSceneIds = new Set();
    for (const source of sources) {
      const raw = source.raw;
      const js = source.js;
      const cpp = source.cpp;
      const sceneUid = String(raw?.sceneUid || '').trim();
      const sceneId = String(raw?.sceneId || '').trim().toLowerCase();
      const label = String(raw?.name || sceneId || sceneUid || '未命名场景');
      if (!/^SCENE[A-Za-z0-9]{16}$/.test(sceneUid)) {
        errors.push(`${label}：场景 UID 格式错误`);
        continue;
      }
      if (seenUids.has(sceneUid)) {
        errors.push(`${label}：场景 UID 在包内重复`);
        continue;
      }
      seenUids.add(sceneUid);
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sceneId)) {
        errors.push(`${label}：场景展示 ID 格式错误`);
        continue;
      }
      if (seenSceneIds.has(sceneId)) {
        errors.push(`${label}：场景展示 ID 在包内重复`);
        continue;
      }
      seenSceneIds.add(sceneId);
      if (!cpp.trim() || !js.trim()) {
        errors.push(`${label}：缺少 JS 或 C++ 文件`);
        continue;
      }
      const cppIdentity = parseCpsCppIdentity(cpp);
      const jsIdentity = parseCpsJsIdentity(js);
      if (!cppIdentity.sceneId) errors.push(`${label}：C++ 缺少 @scene-id`);
      if (!jsIdentity.sceneId) errors.push(`${label}：JS 缺少 sceneId`);
      if (cppIdentity.sceneId && jsIdentity.sceneId && cppIdentity.sceneId !== jsIdentity.sceneId) {
        errors.push(`${label}：JS sceneId「${jsIdentity.sceneId}」与 C++ scene-id「${cppIdentity.sceneId}」不一致`);
      }
      if (cppIdentity.sceneUid && jsIdentity.sceneUid && cppIdentity.sceneUid !== jsIdentity.sceneUid) {
        errors.push(`${label}：JS sceneUid 与 C++ scene-uid 不一致`);
      }
      if (cppIdentity.sceneUid && cppIdentity.sceneUid !== sceneUid) errors.push(`${label}：C++ scene-uid 与包内 UID 不一致`);
      if (jsIdentity.sceneUid && jsIdentity.sceneUid !== sceneUid) errors.push(`${label}：JS sceneUid 与包内 UID 不一致`);
      if (jsIdentity.sceneId && jsIdentity.sceneId !== sceneId) errors.push(`${label}：JS sceneId 与包内场景展示 ID 不一致`);
      const categories = parseCpsCategories(raw?.categories || raw?.category);
      entries.push({
        sceneUid,
        sceneId,
        name: String(raw?.name || sceneId).replace(/[\r\n\t]/g, ' ').trim().slice(0, 40) || sceneId,
        categories,
        tags: Array.isArray(raw?.tags) ? raw.tags : [],
        order: Number(raw?.order) || 0,
        appId: String(raw?.appId || jsIdentity.appId || ''),
        js,
        cpp,
      });
    }
    if (errors.length) throw Object.assign(new Error(errors.join('；')), { details: errors });
    return { entries, fileName: file.name };
  }

  function renderImportPackage(entries, fileName) {
    const conflicts = entries.map((entry) => scenePackageImportConflicts(entry, state.scenes));
    const conflictCount = conflicts.filter((warnings) => warnings.length).length;
    const rows = entries.map((entry, index) => `
      <div class="scene-package-row${conflicts[index].length ? ' has-conflict' : ''}" data-import-index="${index}">
        <input class="scene-package-check" type="checkbox" data-import-scene="${index}" checked aria-label="选择 ${esc(entry.name)}">
        <div class="scene-package-row-main">
          <b>${esc(entry.name)}</b>
          <code>${esc(entry.sceneId)} · ${esc(entry.sceneUid)}</code>
          <div class="scene-package-cats">原分类：${packageCategoriesMarkup(entry.categories)}</div>
          ${conflicts[index].length ? `<div class="scene-package-warnings">${conflicts[index].map((warning) => `<span class="scene-package-warning${warning.level === 'danger' ? ' is-danger' : ''}">${esc(warning.text)}</span>`).join('')}</div>` : ''}
        </div>
        <label class="scene-package-category-field">
          <span>导入分类</span>
          <input type="text" data-import-category="${index}" value="${esc(entry.categories.join(', '))}" maxlength="64" placeholder="分类 1, 分类 2">
        </label>
      </div>`).join('');
    openPackage(
      '导入场景 .CPS',
      `<div class="scene-package-toolbar">
        <label class="scene-package-selectall"><input type="checkbox" data-package-select-all checked> 全选</label>
        <span>${esc(fileName)} · 共 ${entries.length} 个场景，已选 <b data-package-count>0</b> 个；只导入勾选的场景${conflictCount ? ` · <b class="scene-package-conflict-count">${conflictCount} 个有重复提示</b>` : ''}</span>
      </div>
      <div class="scene-package-list">${rows}</div>
      <p class="scene-package-hint">重复提示不会阻止导入；名称为提示项，展示 ID 允许重复，场景 UID 会在导入时重新生成唯一值。分类可自定义，多个分类用逗号分隔，最多 3 个；不存在的分类会在导入时自动创建。</p>`,
      `<button class="btn btn-secondary btn-sm" type="button" data-package-action="close">取消</button>
       <button class="btn btn-primary btn-sm" type="button" data-package-action="import" data-import-action>导入 0 个场景</button>`,
    );
    updatePackageSelection();
  }

  async function importScenePackage() {
    if (!packageBody || !packageActions || !state.pendingImport) return;
    const scenes = [];
    for (const row of packageBody.querySelectorAll('[data-import-index]')) {
      const checkbox = row.querySelector('[data-import-scene]');
      if (!checkbox?.checked) continue;
      const index = Number(row.dataset.importIndex);
      const entry = state.pendingImport.entries[index];
      if (!entry) continue;
      const input = row.querySelector('[data-import-category]');
      scenes.push({
        sceneUid: entry.sceneUid,
        sceneId: entry.sceneId,
        name: entry.name,
        categories: parseCpsCategories(input?.value || entry.categories.join(', ')),
        tags: entry.tags,
        order: entry.order,
        appId: entry.appId,
        js: entry.js,
        cpp: entry.cpp,
      });
    }
    if (!scenes.length) {
      notify('请至少选择一个场景', 'error');
      return;
    }
    const packageSceneCount = state.pendingImport.entries.length;
    const unselectedCount = Math.max(0, packageSceneCount - scenes.length);
    const button = packageActions.querySelector('[data-package-action="import"]');
    if (button) {
      button.disabled = true;
      button.textContent = '正在导入…';
    }
    try {
      const res = await api('/api/scenes/import', {
        method: 'POST',
        body: JSON.stringify({ scenes }),
      });
      const imported = Array.isArray(res.imported) ? res.imported : [];
      const skipped = Array.isArray(res.skipped) ? res.skipped : [];
      const created = Array.isArray(res.categoriesCreated) ? res.categoriesCreated : [];
      const importedRows = imported.map((item) => `
        <div class="scene-package-result-row is-ok">
          <b>${esc(item.name)}</b>
          <span>${esc(item.sceneId)} · ${esc(item.sceneUid)}</span>
          <div class="scene-package-cats">${packageCategoriesMarkup(item.categories || [])}</div>
        </div>`).join('');
      const skippedRows = skipped.map((item) => `
        <div class="scene-package-result-row is-skip">
          <b>${esc(item.name || item.sceneUid)}</b>
          <span>${esc(item.sceneId || '')}</span>
          <em>${esc(item.reason || '跳过')}</em>
        </div>`).join('');
      openPackage(
        '导入结果',
        `<div class="scene-package-summary">
          <b>${imported.length ? `成功导入 ${imported.length} 个场景` : '没有导入场景'}${skipped.length ? `，跳过 ${skipped.length} 个` : ''}${unselectedCount ? `，未选择 ${unselectedCount} 个` : ''}</b>
          <span>${created.length ? `自动创建分类：${created.map(esc).join('、')}` : '没有新增分类'}${unselectedCount ? `；未勾选的 ${unselectedCount} 个场景未导入` : ''}</span>
        </div>
        ${importedRows ? `<div class="scene-package-result-section"><h4>已导入</h4>${importedRows}</div>` : ''}
        ${skippedRows ? `<div class="scene-package-result-section"><h4>跳过</h4>${skippedRows}</div>` : ''}`,
        '<button class="btn btn-primary btn-sm" type="button" data-package-action="close">完成</button>',
      );
      state.pendingImport = null;
      await refresh();
      changed();
      if (imported.length) notify(`已导入 ${imported.length} 个场景`, 'success');
      else notify('没有新的场景被导入', 'info');
    } catch (err) {
      packageError('导入失败', err.details?.length ? err.details : [err.message || '无法导入场景包']);
    }
  }

  async function handleScenePackageFile(file) {
    if (!file) return;
    try {
      const parsed = await readScenePackage(file);
      state.pendingImport = parsed;
      renderImportPackage(parsed.entries, parsed.fileName);
    } catch (err) {
      packageError('无法读取 .CPS', err.details?.length ? err.details : [err.message || '场景包读取失败']);
    }
  }

  /* ------------------------------ 场景分类管理 ------------------------------ */

  function categoryManagerBody() {
    const categories = state.categoryList;
    if (!categories.length) {
      return '<div class="scene-category-manager-empty">当前没有可管理的场景分类。</div>';
    }
    return `<div class="scene-category-manager-list">
      ${categories.map((category) => `
        <div class="scene-category-manager-row">
          <div class="scene-category-manager-main">
            <b>${esc(category.name)}</b>
            <span>${Number(category.count) || 0} 个场景使用</span>
          </div>
          <button class="btn btn-ghost btn-sm is-danger" type="button" data-category-delete="${esc(category.name)}">删除分类</button>
        </div>`).join('')}
    </div>
    <p class="scene-category-manager-hint">删除分类只会从分类筛选和分类选择中移除，不会删除或修改已经使用该分类的场景。</p>`;
  }

  function renderCategoryManager() {
    openPackage(
      '场景分类管理',
      categoryManagerBody(),
      '<button class="btn btn-primary btn-sm" type="button" data-package-action="close">完成</button>',
      'Scene manager · Categories',
    );
  }

  async function openCategoryManager() {
    try {
      const result = await api('/api/scenes/categories');
      state.categoryList = Array.isArray(result.categories) ? result.categories : [];
      state.hiddenCategories = Array.isArray(result.hidden) ? result.hidden : [];
      renderCategoryManager();
    } catch (err) {
      notify(`读取场景分类失败：${err.message}`, 'error');
    }
  }

  async function deleteSceneCategory(name) {
    const category = String(name || '').trim();
    if (!category) return;
    if (!window.confirm(`删除分类「${category}」？已使用该分类的场景不会被删除或修改。`)) return;
    try {
      const result = await api('/api/scenes/categories/delete', {
        method: 'POST',
        body: JSON.stringify({ category }),
      });
      state.categoryList = Array.isArray(result.categories) ? result.categories : [];
      state.hiddenCategories = Array.isArray(result.hidden) ? result.hidden : [];
      if (state.category === category) state.category = ALL;
      renderChips();
      renderGrid();
      renderCategoryManager();
      notify(`已删除分类「${category}」`, 'success');
    } catch (err) {
      notify(`删除分类失败：${err.message}`, 'error');
    }
  }

  /* ------------------------------ 共创场景库 ------------------------------ */

  function remoteMirror() {
    return String(remoteMirrorInput?.value || '').trim();
  }

  function loadSceneRemoteMirror() {
    try {
      return localStorage.getItem(SCENE_REMOTE_MIRROR_KEY) || '';
    } catch {
      return '';
    }
  }

  function saveSceneRemoteMirror(value) {
    try {
      localStorage.setItem(SCENE_REMOTE_MIRROR_KEY, String(value || '').trim());
    } catch {
      /* ignore */
    }
  }

  function parseRemoteCategories(value) {
    const raw = String(value || '').split(/[\/／,，、;；]/);
    const out = [];
    const seen = new Set();
    for (const item of raw) {
      const category = item.replace(/\s+/g, '').slice(0, 16);
      const key = category.toLowerCase();
      if (!category || seen.has(key)) continue;
      seen.add(key);
      out.push(category);
      if (out.length >= 3) break;
    }
    return out.length ? out : ['自定义'];
  }

  function base64ToBytes(base64) {
    const binary = atob(String(base64 || ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function setRemoteProgress(percent, label, hidden = false) {
    if (!remoteProgress) return;
    remoteProgress.hidden = hidden;
    if (hidden) return;
    if (remoteProgressLabel) remoteProgressLabel.textContent = label;
    if (remoteProgressValue) remoteProgressValue.textContent = `${Math.max(0, Math.min(100, percent))}%`;
    if (remoteProgressFill) remoteProgressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  }

  function setRemoteStatus(text, kind = '') {
    if (!remoteStatus) return;
    remoteStatus.hidden = !text;
    remoteStatus.textContent = text;
    remoteStatus.className = `scene-remote-status${kind ? ` is-${kind}` : ''}`;
  }

  function remoteRecordFor(url) {
    const key = String(url || '').toLowerCase();
    return state.remoteImported.find((record) => String(record.repoUrl || '').toLowerCase() === key) || null;
  }

  function remoteMatches(item) {
    const query = String(remoteSearchInput?.value || '').trim().toLowerCase();
    if (!query) return true;
    return [
      item.show_name,
      item.author,
      item.category,
      item.github_repo_url,
    ].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
  }

  function remoteCategoriesMarkup(category) {
    return parseRemoteCategories(category)
      .map((part, index) => `<span class="scene-remote-cat cat-tone-${index % 3}">${esc(part)}</span>`)
      .join('');
  }

  function renderRemoteScenes() {
    if (!remoteList) return;
    if (state.remoteLoading) {
      setRemoteStatus('正在拉取共创场景库元数据…', 'loading');
      remoteList.innerHTML = '';
      return;
    }
    if (state.remoteError) {
      setRemoteStatus(state.remoteError, 'error');
      remoteList.innerHTML = '';
      return;
    }
    if (state.remoteSource === 'local') {
      setRemoteStatus('共创场景库已加载本地元数据，可点击“刷新共创场景库”重试远程更新', 'ok');
    } else if (state.remoteSource === 'cache') {
      setRemoteStatus('共创场景库已加载缓存版本，可点击“刷新共创场景库”重试远程更新', 'ok');
    } else if (state.remoteLoaded) {
      setRemoteStatus('共创场景库元数据已加载', 'ok');
    } else {
      setRemoteStatus('', '');
    }
    const items = state.remoteItems.filter(remoteMatches);
    if (!items.length) {
      remoteList.innerHTML = `<div class="scene-remote-empty">${state.remoteItems.length ? '没有匹配的共创场景。' : '共创场景库元数据文件中暂无场景。'}</div>`;
      return;
    }
    remoteList.innerHTML = items.map((item) => {
      const index = state.remoteItems.indexOf(item);
      const url = String(item.github_repo_url || '');
      const record = remoteRecordFor(url);
      const updateInfo = state.remoteUpdates[url] || null;
      let action;
      if (!record) {
        action = `<button class="btn btn-secondary btn-sm" type="button" data-remote-import="${index}">一键导入</button>`;
      } else if (updateInfo?.hasUpdate) {
        action = `<button class="btn btn-primary btn-sm" type="button" data-remote-update="${index}" title="最新 commit：${esc(updateInfo.latestCommitId || '')}">更新</button>`;
      } else {
        action = '<button class="btn btn-secondary btn-sm" type="button" disabled>已导入</button>';
      }
      const commit = record?.commitId ? `本地记录 commit ${esc(String(record.commitId).slice(0, 12))}` : '';
      const update = updateInfo?.hasUpdate
        ? ` · 可更新 ${esc(String(updateInfo.latestCommitId || '').slice(0, 12))}`
        : '';
      return `<article class="scene-remote-card">
        <div class="scene-remote-main">
          <div class="scene-remote-head">
            <b class="scene-remote-name">${esc(item.show_name || '未命名场景')}</b>
            <span class="scene-remote-cats">${remoteCategoriesMarkup(item.category)}</span>
          </div>
          <div class="scene-remote-meta">
            <span>作者：${esc(item.author || '未知作者')}</span>
          </div>
          <button class="scene-remote-repo" type="button" data-remote-copy="${esc(url)}" title="点击复制仓库地址">仓库地址：${esc(url)}</button>
          ${commit ? `<span class="scene-remote-commit${updateInfo?.hasUpdate ? ' is-update' : ''}">${commit}${update}</span>` : ''}
        </div>
        <div class="scene-remote-actions">${action}</div>
      </article>`;
    }).join('');
  }

  async function loadRemoteSceneUpdates() {
    const repoUrls = state.remoteImported.map((record) => record.repoUrl).filter(Boolean);
    if (!repoUrls.length) {
      state.remoteUpdates = {};
      renderRemoteScenes();
      return;
    }
    try {
      const result = await api('/api/scenes/remote/updates', {
        method: 'POST',
        body: JSON.stringify({ mirror: remoteMirror(), repoUrls }),
      });
      state.remoteUpdates = result.updates && typeof result.updates === 'object' ? result.updates : {};
    } catch {
      state.remoteUpdates = {};
    }
    renderRemoteScenes();
  }

  async function loadRemoteSceneLibrary(force = false) {
    if (state.remoteLoading) return;
    if (state.remoteLoaded && !force) {
      renderRemoteScenes();
      loadRemoteSceneUpdates();
      return;
    }
    state.remoteLoading = true;
    state.remoteError = '';
    saveSceneRemoteMirror(remoteMirror());
    renderRemoteScenes();
    setRemoteProgress(10, '正在拉取共创场景库…');
    try {
      const result = await api('/api/scenes/remote', {
        method: 'POST',
        body: JSON.stringify({ mirror: remoteMirror() }),
      });
      state.remoteItems = Array.isArray(result.items) ? result.items : [];
      state.remoteImported = Array.isArray(result.imported) ? result.imported : [];
      state.remoteSource = result.source || '';
      state.remoteLoaded = true;
      setRemoteProgress(50, '元数据加载完成');
    } catch (error) {
      state.remoteItems = [];
      state.remoteImported = [];
      state.remoteError = error?.message || '拉取共创场景库失败';
      state.remoteLoaded = false;
      setRemoteProgress(0, '拉取失败', true);
      renderRemoteScenes();
      return;
    } finally {
      state.remoteLoading = false;
    }
    renderRemoteScenes();
    setRemoteProgress(70, '正在检查已导入场景更新…');
    await loadRemoteSceneUpdates();
    setRemoteProgress(100, '共创场景库已就绪');
    setTimeout(() => setRemoteProgress(100, '', true), 900);
  }

  async function parseRemoteSceneFiles(files) {
    const entries = [];
    const seen = new Set();
    for (const file of files) {
      const bytes = base64ToBytes(file.base64);
      const pseudoFile = {
        name: file.name || 'remote.CPS',
        arrayBuffer: async () => bytes.buffer,
      };
      const parsed = await readScenePackage(pseudoFile);
      for (const entry of parsed.entries) {
        if (seen.has(entry.sceneUid)) throw new Error(`场景 UID 在仓库的多个 .CPS 中重复：${entry.sceneUid}`);
        seen.add(entry.sceneUid);
        entries.push(entry);
      }
    }
    return entries;
  }

  async function importRemoteSceneItem(index, update = false) {
    const item = state.remoteItems[index];
    if (!item) return;
    const url = String(item.github_repo_url || '');
    const existingRecord = remoteRecordFor(url);
    if (!update && existingRecord) {
      notify('这个共创场景已经导入过，请点击更新', 'info');
      return;
    }
    if (update && !existingRecord) {
      notify('没有找到该仓库的共创场景导入记录', 'error');
      return;
    }
    saveSceneRemoteMirror(remoteMirror());
    setRemoteStatus(update ? '正在更新共创场景…' : '正在导入共创场景…', 'loading');
    setRemoteProgress(8, update ? '准备更新' : '准备导入');
    try {
      const remote = await api('/api/scenes/remote/import', {
        method: 'POST',
        body: JSON.stringify({ repoUrl: url, mirror: remoteMirror() }),
      });
      setRemoteProgress(40, '仓库拉取完成');
      if (!remote.commitId) throw new Error('无法读取仓库 commit id');
      const entries = await parseRemoteSceneFiles(remote.files || []);
      if (!entries.length) throw new Error('共创场景仓库没有可导入的场景');
      setRemoteProgress(65, `解析到 ${entries.length} 个场景`);
      const category = parseRemoteCategories(
        update && existingRecord?.category ? existingRecord.category : item.category,
      );
      const mapping = new Map(
        (existingRecord?.sceneMappings || [])
          .map((entryMap) => [String(entryMap.sourceUid || ''), String(entryMap.localUid || '')])
          .filter(([sourceUid, localUid]) => sourceUid && localUid),
      );
      const targetUidFor = (entry) => {
        if (mapping.has(entry.sceneUid)) return mapping.get(entry.sceneUid);
        const local = state.scenes.find((scene) => (
          scene.sceneId === entry.sceneId
          && (existingRecord?.sceneUids || []).includes(scene.id)
        ));
        return local?.id || '';
      };
      const missingMapping = [];
      const scenes = [];
      for (const entry of entries) {
        const targetSceneUid = update ? targetUidFor(entry) : '';
        if (update && !targetSceneUid) {
          missingMapping.push(entry);
          continue;
        }
        scenes.push({
          sceneUid: entry.sceneUid,
          targetSceneUid: targetSceneUid || undefined,
          sceneId: entry.sceneId,
          name: entry.name,
          categories: category.length ? category : entry.categories,
          tags: entry.tags,
          order: entry.order,
          appId: entry.appId,
          js: entry.js,
          cpp: entry.cpp,
        });
      }
      if (update && !scenes.length) {
        throw new Error('本地导入记录缺少场景 UID 映射，无法安全更新；请重新导入该共创场景');
      }
      const overwriteSceneUids = update
        ? [...new Set(scenes.map((scene) => scene.targetSceneUid).filter(Boolean))]
        : [];
      setRemoteProgress(78, update ? '正在更新场景文件…' : '正在写入场景文件…');
      const result = await api('/api/scenes/import', {
        method: 'POST',
        body: JSON.stringify({
          scenes,
          overwriteSceneUids,
        }),
      });
      const imported = Array.isArray(result.imported) ? result.imported : [];
      const updated = Array.isArray(result.updated) ? result.updated : [];
      const skipped = Array.isArray(result.skipped) ? result.skipped : [];
      const categoriesCreated = Array.isArray(result.categoriesCreated) ? result.categoriesCreated : [];
      const changedScenes = [...imported, ...updated];
      if (changedScenes.length) {
        for (const scene of changedScenes) {
          const sourceUid = String(scene.sourceSceneUid || '');
          const localUid = String(scene.sceneUid || '');
          if (sourceUid && localUid) mapping.set(sourceUid, localUid);
        }
        const recordResult = await api('/api/scenes/remote/record', {
          method: 'POST',
          body: JSON.stringify({
            repoUrl: url,
            author: item.author || existingRecord?.author || '',
            showName: item.show_name || existingRecord?.showName || '',
            category: category.join('/'),
            commitId: remote.commitId,
            sceneUids: [...new Set([
              ...(existingRecord?.sceneUids || []),
              ...changedScenes.map((scene) => scene.sceneUid),
            ])],
            sceneMappings: [...mapping.entries()].map(([sourceUid, localUid]) => ({ sourceUid, localUid })),
          }),
        });
        if (recordResult.record) {
          const recordIndex = state.remoteImported.findIndex((record) => (
            String(record.repoUrl || '').toLowerCase() === url.toLowerCase()
          ));
          if (recordIndex >= 0) state.remoteImported[recordIndex] = recordResult.record;
          else state.remoteImported.push(recordResult.record);
        }
        state.remoteUpdates[url] = {
          currentCommitId: remote.commitId,
          latestCommitId: remote.commitId,
          hasUpdate: false,
          error: '',
        };
      }
      setRemoteProgress(100, update ? '更新完成' : '导入完成');
      const resultText = `${update ? '已更新' : '已导入'} ${changedScenes.length} 个场景`
        + (skipped.length ? `，跳过 ${skipped.length} 个` : '')
        + (missingMapping.length ? `，${missingMapping.length} 个缺少本地映射未更新` : '')
        + (changedScenes.length ? `：${changedScenes.map((scene) => scene.name).slice(0, 5).join('、')}` : '');
      if (changedScenes.length) notify(`${update ? '已更新' : '已导入'} ${changedScenes.length} 个共创场景`, 'success');
      else notify(update ? '没有可更新的场景' : '没有导入新的场景', 'info');
      await refresh();
      changed();
      renderRemoteScenes();
      setRemoteStatus(resultText, changedScenes.length ? 'ok' : 'error');
      showRemoteSceneResult({
        item,
        url,
        commitId: remote.commitId || '',
        update,
        changedScenes,
        skipped,
        missingMapping,
        categoriesCreated,
      });
    } catch (error) {
      setRemoteProgress(100, update ? '更新中断' : '导入中断', false);
      renderRemoteScenes();
      setRemoteStatus(error?.message || (update ? '共创场景更新失败' : '共创场景导入失败'), 'error');
      notify(error?.message || (update ? '共创场景更新失败' : '共创场景导入失败'), 'error');
    }
  }

  function showRemoteSceneResult({ item, url, commitId, update, changedScenes, skipped, missingMapping, categoriesCreated }) {
    const imported = update ? [] : changedScenes;
    const updated = update ? changedScenes : [];
    const changedRows = changedScenes.map((scene, index) => {
      const isUpdate = update || Boolean(scene.sceneUid && updated.some((entry) => entry.sceneUid === scene.sceneUid));
      return `<div class="scene-remote-result-row">
        <div class="scene-remote-result-main">
          <div class="scene-remote-result-name">
            <b>${esc(scene.name || '未命名场景')}</b>
            <span class="scene-remote-result-state ${isUpdate ? 'is-update' : 'is-new'}">${isUpdate ? '已更新' : '已导入'}</span>
          </div>
          <code>展示 ID：${esc(scene.sceneId || '')}</code>
          <code>本地 UID：${esc(scene.sceneUid || '')}</code>
          <code>源 UID：${esc(scene.sourceSceneUid || '')}</code>
          <div class="scene-package-cats">${packageCategoriesMarkup(Array.isArray(scene.categories) ? scene.categories : [])}</div>
        </div>
      </div>`;
    }).join('');
    const skippedRows = skipped.map((scene) => `
      <div class="scene-remote-result-row is-skip">
        <div class="scene-remote-result-main">
          <div class="scene-remote-result-name">
            <b>${esc(scene.name || scene.sceneUid || '场景')}</b>
            <span class="scene-remote-result-state is-skip">跳过</span>
          </div>
          <span class="scene-remote-result-reason">${esc(scene.reason || '未写入')}</span>
        </div>
      </div>`).join('');
    const missingRows = missingMapping.map((scene) => `
      <div class="scene-remote-result-row is-skip">
        <div class="scene-remote-result-main">
          <div class="scene-remote-result-name">
            <b>${esc(scene.name || scene.sceneId || '场景')}</b>
            <span class="scene-remote-result-state is-skip">未更新</span>
          </div>
          <span class="scene-remote-result-reason">本地导入记录缺少该场景的 UID 映射</span>
        </div>
      </div>`).join('');
    const summary = update
      ? `已更新 ${updated.length} 个场景`
      : `已导入 ${imported.length} 个场景`;
    const extras = [
      skipped.length ? `跳过 ${skipped.length} 个` : '',
      missingMapping.length ? `${missingMapping.length} 个缺少映射` : '',
      categoriesCreated.length ? `新增分类：${categoriesCreated.join('、')}` : '',
    ].filter(Boolean);
    const body = `<div class="scene-remote-result">
      <div class="scene-remote-result-summary">
        <b>${summary}</b>
        <span>${esc(item.show_name || '共创场景')} · 作者：${esc(item.author || '未知作者')}</span>
        <span class="scene-remote-result-repo">${esc(url)}</span>
        <span>commit：<code>${esc(String(commitId).slice(0, 12))}</code></span>
        ${extras.length ? `<span>${esc(extras.join(' · '))}</span>` : ''}
      </div>
      ${changedRows ? `<div class="scene-remote-result-section"><h4>场景详情</h4>${changedRows}</div>` : ''}
      ${skippedRows ? `<div class="scene-remote-result-section"><h4>未导入</h4>${skippedRows}</div>` : ''}
      ${missingRows ? `<div class="scene-remote-result-section"><h4>缺少本地映射</h4>${missingRows}</div>` : ''}
      ${!changedRows && !skippedRows && !missingRows ? '<div class="scene-remote-result-empty">没有场景发生变更。</div>' : ''}
    </div>`;
    openPackage(
      update ? '共创场景更新完成' : '共创场景导入完成',
      body,
      '<button class="btn btn-primary btn-sm" type="button" data-package-action="close">完成</button>',
    );
  }

  function openRemoteScenes() {
    if (!remoteOverlay) return;
    remoteOverlay.hidden = false;
    if (remoteMirrorInput && !remoteMirrorInput.value) remoteMirrorInput.value = loadSceneRemoteMirror();
    renderRemoteScenes();
    loadRemoteSceneLibrary(true);
  }

  function closeRemoteScenes() {
    if (!remoteOverlay || remoteOverlay.hidden) return;
    remoteOverlay.hidden = true;
  }

  function open() {
    if (opened) return;
    opened = true;
    overlay.hidden = false;
    document.body.classList.add('is-locked');
    state.page = 1;
    refresh();
    requestAnimationFrame(() => closeBtn?.focus({ preventScroll: true }));
  }

  function close() {
    if (!opened) return;
    opened = false;
    stopPreviews();
    closeEdit();
    closePackage();
    closeRemoteScenes();
    overlay.hidden = true;
    document.body.classList.remove('is-locked');
    trigger?.focus?.({ preventScroll: true });
  }

  trigger?.addEventListener('click', (event) => {
    event.preventDefault();
    open();
  });

  closeBtn?.addEventListener('click', close);

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  editOverlay?.addEventListener('click', (event) => {
    if (event.target === editOverlay) closeEdit();
  });
  editCloseBtn?.addEventListener('click', closeEdit);
  editCancelBtn?.addEventListener('click', closeEdit);
  editForm?.addEventListener('submit', saveEdit);
  editTags?.addEventListener('input', renderEditTagPreview);
  editCategoryPicker?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-scene-edit-category]');
    if (!chip) return;
    const value = chip.dataset.sceneEditCategory;
    if (state.editCategories.includes(value)) {
      if (state.editCategories.length <= 1) {
        notify('至少保留一个分类', 'error');
        return;
      }
      state.editCategories = state.editCategories.filter((cat) => cat !== value);
    } else if (state.editCategories.length >= 3) {
      notify('最多选择 3 个分类', 'error');
      return;
    } else {
      state.editCategories.push(value);
    }
    renderEditCategoryPicker();
  });
  editCategoryAdd?.addEventListener('click', () => addEditCategory(editCategory?.value));
  editCategory?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addEditCategory(editCategory.value);
  });
  editModulesEl?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-module-id]');
    if (!chip) return;
    const id = chip.dataset.moduleId;
    if (state.editModules.has(id)) state.editModules.delete(id);
    else state.editModules.add(id);
    renderEditModules();
  });
  editOverlay?.querySelector('[data-scene-module-all]')?.addEventListener('click', () => setAllModules(true));
  editOverlay?.querySelector('[data-scene-module-none]')?.addEventListener('click', () => setAllModules(false));

  importBtn?.addEventListener('click', () => packageFile?.click());
  exportBtn?.addEventListener('click', openExportPackage);
  categoriesBtn?.addEventListener('click', openCategoryManager);
  coCreateBtn?.addEventListener('click', openRemoteScenes);
  remoteCloseBtn?.addEventListener('click', closeRemoteScenes);
  remoteOverlay?.addEventListener('click', (event) => {
    if (event.target === remoteOverlay) closeRemoteScenes();
  });
  remoteRefreshBtn?.addEventListener('click', () => {
    saveSceneRemoteMirror(remoteMirror());
    loadRemoteSceneLibrary(true);
  });
  remoteSearchInput?.addEventListener('input', renderRemoteScenes);
  remoteList?.addEventListener('click', async (event) => {
    const importTarget = event.target.closest('[data-remote-import]');
    if (importTarget) {
      await importRemoteSceneItem(Number(importTarget.dataset.remoteImport), false);
      return;
    }
    const updateTarget = event.target.closest('[data-remote-update]');
    if (updateTarget) {
      await importRemoteSceneItem(Number(updateTarget.dataset.remoteUpdate), true);
      return;
    }
    const copyTarget = event.target.closest('[data-remote-copy]');
    if (copyTarget) {
      const url = copyTarget.dataset.remoteCopy || '';
      try {
        await navigator.clipboard.writeText(url);
        notify('仓库地址已复制', 'success');
      } catch {
        notify(url, 'info');
      }
    }
  });
  packageCloseBtn?.addEventListener('click', closePackage);
  packageOverlay?.addEventListener('click', (event) => {
    if (event.target === packageOverlay) closePackage();
  });
  packageFile?.addEventListener('change', () => {
    const file = packageFile.files?.[0];
    packageFile.value = '';
    if (file) handleScenePackageFile(file);
  });
  packageBody?.addEventListener('change', (event) => {
    const selectAll = event.target.closest('[data-package-select-all]');
    if (selectAll) {
      packageBody.querySelectorAll('[data-export-scene], [data-import-scene]').forEach((box) => {
        box.checked = selectAll.checked;
      });
      updatePackageSelection();
      return;
    }
    if (event.target.matches('[data-export-scene], [data-import-scene]')) updatePackageSelection();
  });
  packageBody?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category-delete]');
    if (button) deleteSceneCategory(button.dataset.categoryDelete);
  });
  packageActions?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-package-action]');
    if (!button) return;
    const action = button.dataset.packageAction;
    if (action === 'close' || action === 'cancel') closePackage();
    else if (action === 'export') exportScenePackage();
    else if (action === 'import') importScenePackage();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (remoteOverlay && !remoteOverlay.hidden) {
      event.preventDefault();
      closeRemoteScenes();
      return;
    }
    if (packageOverlay && !packageOverlay.hidden) {
      event.preventDefault();
      closePackage();
      return;
    }
    if (editOverlay && !editOverlay.hidden) {
      event.preventDefault();
      closeEdit();
      return;
    }
    if (!opened) return;
    if (document.getElementById('diyOverlay')?.hidden === false) return;
    event.preventDefault();
    close();
  });

  chipWrap?.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-scene-cat]');
    if (!chip) return;
    state.category = chip.dataset.sceneCat;
    state.page = 1;
    renderChips();
    renderGrid();
  });

  pager?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-scene-page]');
    if (!btn) return;
    state.page += btn.dataset.scenePage === 'next' ? 1 : -1;
    renderGrid();
    bodyEl.scrollTop = 0;
  });

  grid.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-scene-action]');
    const card = event.target.closest('[data-scene-id]');
    if (!btn || !card) return;
    const scene = state.scenes.find((item) => item.id === card.dataset.sceneId);
    if (!scene) return;
    const action = btn.dataset.sceneAction;
    if (action === 'edit') {
      openEdit(scene);
    } else if (action === 'code') {
      close();
      onCode?.(scene);
    } else if (action === 'delete') {
      removeScene(scene);
    }
  });

  trashToggle?.addEventListener('click', () => {
    state.trashOpen = !state.trashOpen;
    renderTrash();
  });

  trashBody?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-scene-action]');
    if (!btn) return;
    const action = btn.dataset.sceneAction;
    if (action === 'clear') {
      clearTrash();
      return;
    }
    const row = event.target.closest('[data-scene-id]');
    if (!row) return;
    const scene = state.trash.find((item) => item.id === row.dataset.sceneId);
    if (!scene) return;
    if (action === 'restore') restoreScene(scene);
    else if (action === 'purge') purgeScene(scene);
  });

  searchInput?.addEventListener('input', () => {
    state.query = searchInput.value;
    state.page = 1;
    renderGrid();
  });

  refreshBtn?.addEventListener('click', () => refresh());

  return {
    open,
    close,
    refresh,
    isOpen: () => opened,
  };
}
