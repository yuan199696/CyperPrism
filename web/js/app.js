import {
  APPS,
  FILTERS,
  PALETTE,
  controlsFor,
  loadApps,
  reloadApps,
} from './catalog.js';
import { createScene } from './scenes.js';
import { renderTextCanvas, packCanvas } from './text.js';
import { PrismDevice } from './device.js';
import { initFlasher } from './flash.js';
import { initSerialMonitor } from './serial-monitor.js';
import { initFramePerf } from './frame-perf.js';
import { createSimulator } from './simulator.js';
import { createTutorial } from './tutorial.js';
import { createDiy } from './diy.js';
import { createSceneManager } from './scene-manager.js';
import { migrateLegacyElementIds } from './element-library.js';
import { butterflyConfigValues } from '/apps/elements/creatures/butterfly.js';
import { clampButterflySize, BUTTERFLY_SIZE_DEFAULT } from '/apps/elements/creatures/butterfly-scene.js';
import { elementScenePayload } from '/apps/elements/element-scene-config.js';
import { renderMusicSdPanel } from './music-sd.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clone = (obj) => JSON.parse(JSON.stringify(obj));
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));
const SAVED_KEY = 'cyberprism.saved';
const THEME_KEY = 'cyberprism.theme';
const MASK_KEY = 'cyberprism.mask';
const SCALE_KEY = 'cyberprism.scalefill';

// 这些场景元素密集、每帧变化区域大；限制推屏帧率可避免 ST7796 帧缓冲刷屏时的快速闪烁。
const DISPLAY_FPS_CAPPED = new Set(['peach-cats', 'summer-beach', 'ginkgo-cats']);

/* 场景元数据（名称/分类/标签/是否被隐藏）由“场景管理”维护，首页搜索与卡片标签共用。 */
const SCENE_META = new Map();

function sceneIdForApp(app) {
  return app.type;
}

function sceneForApp(app) {
  return SCENE_META.get(sceneIdForApp(app)) || null;
}

/** 首页优先展示场景管理里设置的场景名称；场景不存在时回退到应用自身名称。 */
function appDisplayName(app) {
  const scene = sceneForApp(app);
  return String(scene?.name || app?.name || '');
}

function sceneHidden(app) {
  const scene = sceneForApp(app);
  if (scene) return Boolean(scene.hidden);
  // 场景已从场景库删除但应用卡片文件仍存在时，不再在首页展示这个应用。
  return /^SCENE[A-Za-z0-9]{16}$/.test(String(app?.type || app?.sceneUid || ''));
}

function sceneModulesFor(app) {
  return sceneForApp(app)?.modules || [];
}

function sceneOrderOf(app) {
  const order = Number(sceneForApp(app)?.order);
  return Number.isFinite(order) ? order : 9999;
}

/** 首页应用顺序：优先按绑定场景的“排序”升序，再按应用自身 order、名称。 */
function compareAppsByScene(a, b) {
  const sceneDiff = sceneOrderOf(a) - sceneOrderOf(b);
  if (sceneDiff) return sceneDiff;
  if (Boolean(a.isUser) !== Boolean(b.isUser)) return a.isUser ? 1 : -1;
  const aOrder = Number.isFinite(Number(a.order)) ? Number(a.order) : 999;
  const bOrder = Number.isFinite(Number(b.order)) ? Number(b.order) : 999;
  if (aOrder !== bOrder) return aOrder - bOrder;
  return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
}

/** 模拟器显示场景的“适配模组”（替代原来的应用适配开发板）。 */
function sceneEnriched(app) {
  return { ...app, sceneModules: sceneModulesFor(app) };
}

function appTags(app) {
  const seen = new Set();
  const tags = [];
  const push = (list) => {
    (Array.isArray(list) ? list : []).forEach((tag) => {
      const text = String(tag || '').trim();
      if (!text || seen.has(text.toLowerCase())) return;
      seen.add(text.toLowerCase());
      tags.push(text);
    });
  };
  push(app.tags);
  push(sceneForApp(app)?.tags);
  return tags;
}

function appModules(app) {
  const modules = sceneForApp(app)?.modules;
  return Array.isArray(modules) ? modules : [];
}

function appSearchText(app) {
  return [
    appDisplayName(app),
    app.name,
    app.en,
    app.tagline,
    app.id,
    app.category,
    sceneForApp(app)?.sceneId,
    ...appTags(app),
    ...appModules(app).map((mod) => `${mod.label || ''} ${mod.id || ''}`.trim()),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

async function loadSceneMeta() {
  try {
    const res = await fetch('/api/scenes', { cache: 'no-store' });
    const data = await res.json();
    const list = Array.isArray(data.scenes) ? data.scenes : [];
    SCENE_META.clear();
    list.forEach((scene) => {
      if (scene && scene.id) {
        SCENE_META.set(scene.id, {
          sceneId: scene.sceneId || '',
          name: scene.name || scene.id,
          tags: Array.isArray(scene.tags) ? scene.tags : [],
          modules: Array.isArray(scene.modules) ? scene.modules : [],
          order: Number.isFinite(Number(scene.order)) ? Number(scene.order) : 9999,
          hidden: Boolean(scene.hidden),
        });
      }
    });
  } catch (err) {
    console.warn('[scenes] 场景元数据读取失败', err);
  }
}

const device = new PrismDevice();
let framePerf = null;

function readMaskState() {
  try {
    const raw = localStorage.getItem(MASK_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      return {
        side: Math.max(0, Math.min(5, Math.round(Number(data.side) || 0))),
        percent: Math.max(0, Math.min(20, Math.round(Number(data.percent) || 0))),
        stored: true,
      };
    }
  } catch {
    /* 忽略损坏的本地设置 */
  }
  return { side: 0, percent: 4, stored: false };
}

let maskState = readMaskState();
let maskPending = false;
let maskPushVersion = 0;

function readScaleFillState() {
  try {
    const raw = localStorage.getItem(SCALE_KEY);
    if (raw !== null) return { on: raw === '1', stored: true };
  } catch {
    /* 忽略损坏的本地设置 */
  }
  return { on: false, stored: false };
}

let scaleFillState = readScaleFillState();

/* ------------------------- device connect guide line ------------------------- */

const deviceGuideSvg = document.getElementById('deviceGuide');
const deviceGuideLine = document.getElementById('deviceGuidePath');
const deviceGuideLineA = document.getElementById('deviceGuidePathA');
const deviceGuideLineB = document.getElementById('deviceGuidePathB');
const deviceGuideCable = document.getElementById('deviceGuideCable');
const deviceGuideCurrent = document.getElementById('deviceGuideCurrent');
const deviceGuideCurrentA = document.getElementById('deviceGuideCurrentA');
const deviceGuideCurrentB = document.getElementById('deviceGuideCurrentB');
const deviceGuideGlow = document.getElementById('deviceGuideGlow');
const deviceGuideGradient = document.getElementById('deviceGuideGradient');
let deviceGuideRaf = 0;

function hideDeviceGuide() {
  deviceGuideSvg?.classList.remove('is-visible');
}

/** 从模拟屏幕右上角拉一条柔线到顶栏设备按钮，接近按钮时渐隐。 */
function layoutDeviceGuide() {
  if (!deviceGuideSvg || !deviceGuideLine) return;
  if (window.innerWidth <= 1080) {
    hideDeviceGuide();
    return;
  }
  const canvas = document.getElementById('simCanvas');
  const pill = document.getElementById('devicePill');
  const ribbon = simulator.getRibbonGuide?.();
  if (!canvas || !pill || !ribbon || (!ribbon.dx && !ribbon.dy)) {
    hideDeviceGuide();
    return;
  }
  const c = canvas.getBoundingClientRect();
  const s = canvas.getBoundingClientRect();
  const p = pill.getBoundingClientRect();
  if (!s.width || !p.width || s.bottom < 80 || s.top > window.innerHeight - 20 || p.bottom < 0) {
    hideDeviceGuide();
    return;
  }
  const startX = c.left + ribbon.x + ribbon.dx * 3;
  const startY = c.top + ribbon.y + ribbon.dy * 3;
  const endX = p.left - 10;
  const endY = p.top + p.height / 2;
  if (endX <= 40) {
    hideDeviceGuide();
    return;
  }
  // 先沿排线原方向短暂延伸，再绕到右侧页边，最后靠近设备按钮
  const c1x = startX + ribbon.dx * 26;
  const c1y = startY + ribbon.dy * 26;
  const c2x = Math.min(window.innerWidth - 34, s.right + 62);
  const c2y = endY + 210;
  const bundlePath = (offset) => `M ${Math.round(startX + offset)} ${Math.round(startY)} C ${Math.round(c1x + offset)} ${Math.round(c1y)}, ${Math.round(c2x + offset * 0.5)} ${Math.round(c2y)}, ${Math.round(endX)} ${Math.round(endY)}`;
  const centerD = bundlePath(0);
  deviceGuideLine?.setAttribute('d', centerD);
  deviceGuideLineA?.setAttribute('d', bundlePath(-3));
  deviceGuideLineB?.setAttribute('d', bundlePath(3));
  deviceGuideGlow?.setAttribute('d', centerD);
  deviceGuideCable?.setAttribute('d', centerD);

  // 电流在接近按钮前收住，避免亮色压住按钮
  const currentEndX = endX + (c2x - endX) * 0.14;
  const currentEndY = endY + (c2y - endY) * 0.14;
  const currentPath = (offset) => `M ${Math.round(startX + offset)} ${Math.round(startY)} C ${Math.round(c1x + offset)} ${Math.round(c1y)}, ${Math.round(c2x + offset * 0.5)} ${Math.round(c2y)}, ${Math.round(currentEndX)} ${Math.round(currentEndY)}`;
  deviceGuideCurrent?.setAttribute('d', currentPath(0));
  deviceGuideCurrentA?.setAttribute('d', currentPath(-3));
  deviceGuideCurrentB?.setAttribute('d', currentPath(3));
  deviceGuideGradient?.setAttribute('x1', String(startX));
  deviceGuideGradient?.setAttribute('y1', String(startY));
  deviceGuideGradient?.setAttribute('x2', String(endX));
  deviceGuideGradient?.setAttribute('y2', String(endY));
  deviceGuideSvg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
  deviceGuideSvg.classList.toggle('is-online', device.online);
  deviceGuideSvg.classList.add('is-visible');
}

function scheduleDeviceGuide() {
  if (!deviceGuideSvg || deviceGuideRaf) return;
  deviceGuideRaf = requestAnimationFrame(() => {
    deviceGuideRaf = 0;
    layoutDeviceGuide();
  });
}

function initDeviceGuide() {
  window.addEventListener('resize', scheduleDeviceGuide);
  window.addEventListener('scroll', scheduleDeviceGuide, { passive: true });
  const stage = document.getElementById('simStage');
  if (stage && 'ResizeObserver' in window) {
    new ResizeObserver(scheduleDeviceGuide).observe(stage);
  }
  scheduleDeviceGuide();
}
const simulator = createSimulator({
  isOnline: () => device.online,
  getStatus: () => device.status,
  inline: true,
  onRibbonGuide: () => scheduleDeviceGuide(),
});
const tutorial = createTutorial({
  onOpenFlasher: () => document.getElementById('flashTrigger')?.click(),
  onGoConnect: () => focusDevice(),
});
let sceneManager = null;
let flashApi = null;
migrateLegacyElementIds();
const diy = createDiy({
  toast,
  onPush: pushCustomApp,
  onFlashScene: (sceneUid, options) => {
    if (!flashApi?.flashScene) return Promise.reject(new Error('烧录服务未初始化'));
    return flashApi.flashScene(sceneUid, options);
  },
  onScenePublished: () => {
    sceneManager?.refresh();
    refreshLibrary();
  },
  onLibraryChanged: () => {
    sceneManager?.refresh();
    refreshLibrary();
  },
});
sceneManager = createSceneManager({
  toast,
  onCode: (scene) => diy.open({ scene }),
  onChanged: () => refreshLibrary(),
});


const state = {
  theme: 'light',
  filter: 'all',
  query: '',
  selectedId: 'aquarium',
  drafts: {},
  saved: loadSaved(),
};

/* ------------------------------- utilities ------------------------------- */

function loadSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((r) => r && r.id && r.type && r.params);
  } catch {
    return [];
  }
}

function persistSaved() {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(state.saved));
  } catch {
    /* ignore quota */
  }
}

function debounce(fn, wait) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function formatValue(value, control) {
  const step = Number(control.step) || 1;
  const decimals = step < 0.1 ? 2 : (step < 1 ? 1 : 0);
  const n = decimals > 0 ? Number(value).toFixed(decimals) : String(Math.round(Number(value)));
  return n + (control.suffix || '');
}

function setRangeFill(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const pct = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.setProperty('--fill', `${pct}%`);
}

function formatUptime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${s}s`;
}

/* --------------------------------- 设备空间 --------------------------------- */

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(n >= 1024 * 1024 * 10 ? 0 : 1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(n >= 1024 * 100 ? 0 : 1)} KB`;
  return `${Math.round(n)} B`;
}

function usagePercent(used, total) {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return null;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

function storageRowHtml(row) {
  const pct = usagePercent(Number(row.used), Number(row.total));
  if (pct === null) return '';
  const high = pct >= 85;
  const pctText = `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
  return `
    <div class="storage-row${high ? ' is-high' : ''}">
      <div class="storage-top">
        <span class="k">${row.label}</span>
        <span class="v"><b>${pctText}</b> · ${formatBytes(row.used)} / ${formatBytes(row.total)}</span>
      </div>
      <div class="storage-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
    </div>`;
}

function renderStorage(status) {
  const box = $('#deviceStorage');
  const list = $('#storageList');
  const chip = $('#storageChip');
  if (!box || !list) return;

  const s = status || {};
  const rows = [];

  const heapTotal = Number(s.heapTotal);
  const heapFree = Number(s.heap);
  if (heapTotal > 0 && Number.isFinite(heapFree)) {
    rows.push({ label: '运行内存 RAM', used: heapTotal - heapFree, total: heapTotal });
  }

  const psramTotal = Number(s.psramTotal);
  const psramFree = Number(s.psram);
  if (psramTotal > 0 && Number.isFinite(psramFree)) {
    rows.push({ label: 'PSRAM 内存', used: psramTotal - psramFree, total: psramTotal });
  }

  const fsTotal = Number(s.fsTotal);
  const fsUsed = Number(s.fsUsed);
  if (fsTotal > 0 && Number.isFinite(fsUsed)) {
    rows.push({ label: '文件系统 LittleFS', used: fsUsed, total: fsTotal });
  }

  const sketch = Number(s.sketch);
  const appTotal = Number(s.appTotal);
  const sketchFree = Number(s.sketchFree);
  if (sketch > 0 && appTotal > 0) {
    rows.push({ label: '固件程序 App', used: sketch, total: appTotal });
  } else if (sketch > 0 && sketchFree >= 0) {
    rows.push({ label: '固件程序 App', used: sketch, total: sketch + sketchFree });
  }

  if (!rows.length) {
    box.hidden = true;
    return;
  }

  const flash = Number(s.flash);
  const cpu = Number(s.cpu);
  const head = [
    s.chip,
    cpu > 0 ? `${Math.round(cpu)}MHz` : '',
    flash > 0 ? `${formatBytes(flash)} Flash` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (chip) chip.textContent = head || '—';
  list.innerHTML = rows.map(storageRowHtml).join('');
  box.hidden = false;
}

const TOAST_ICONS = {
  success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"></path></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 7v6M12 17h.01"></path><circle cx="12" cy="12" r="9"></circle></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 11v6M12 7h.01"></path><circle cx="12" cy="12" r="9"></circle></svg>',
};

function toast(message, type = 'info') {
  const stack = $('#toastStack');
  if (!stack) return;
  while (stack.children.length >= 3) stack.firstElementChild?.remove();
  const node = document.createElement('div');
  node.className = `toast is-${type}`;
  node.innerHTML = `<span class="toast-icon">${TOAST_ICONS[type] || TOAST_ICONS.info}</span><span>${message}</span>`;
  stack.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 260);
  }, type === 'error' ? 4400 : 3200);
}

/* --------------------------------- themes -------------------------------- */

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  const btn = $('#themeToggle');
  if (btn) btn.setAttribute('aria-pressed', String(state.theme === 'dark'));
  try {
    localStorage.setItem(THEME_KEY, state.theme);
  } catch {
    /* ignore */
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    /* ignore */
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  $('#themeToggle')?.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });
}

/* ------------------------------- app model ------------------------------- */

function savedToApp(record) {
  const base = APPS.find((a) => a.id === record.baseId) || APPS.find((a) => a.type === record.type) || APPS[0];
  return {
    id: record.id,
    type: record.type,
    name: record.name,
    en: 'My Preset',
    category: 'mine',
    badge: 'SAVED',
    glyph: base.glyph,
    tagline: '已保存的预设',
    defaults: { ...(base.defaults || {}), ...(record.params || {}) },
    controls: base.controls || [],
    boards: Array.isArray(base.boards) ? [...base.boards] : [],
    order: Number.isFinite(Number(base.order)) ? Number(base.order) : 999,
    isUser: true,
    baseId: record.baseId || base.id,
  };
}

function allApps() {
  return [...APPS, ...state.saved.map(savedToApp)];
}

function selectedApp() {
  return allApps().find((a) => a.id === state.selectedId) || APPS[0];
}
function draftOf(app) {
  if (!app) return {};
  if (!state.drafts[app.id]) {
    state.drafts[app.id] = clone(app.defaults);
    if (DISPLAY_FPS_CAPPED.has(app.baseId || app.id)) {
      state.drafts[app.id].fps = Math.min(Number(state.drafts[app.id].fps) || 20, 20);
    }
  }
  return state.drafts[app.id];
}

function visibleApps() {
  return allApps()
    .filter((app) => !sceneHidden(app))
    .sort(compareAppsByScene);
}

function filteredApps() {
  let apps = visibleApps();
  const query = state.query.trim().toLowerCase();
  if (query) apps = apps.filter((app) => appSearchText(app).includes(query));
  if (state.filter === 'all') return apps;
  if (state.filter === 'mine') return apps.filter((a) => a.isUser);

  return apps.filter((a) => a.category === state.filter);
}

/* ------------------------------- previews -------------------------------- */

const previews = new Map();
const observer =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const item = previews.get(entry.target);
            if (item) item.visible = entry.isIntersecting;
          }
        },
        { rootMargin: '120px' }
      )
    : null;

function mountPreview(canvas, type, params, app) {
  if (!canvas) return null;
  const scene = createScene(canvas, type, params, app);
  previews.set(canvas, { scene, visible: true });
  observer?.observe(canvas);
  return scene;
}

function unmountPreview(canvas) {
  if (!canvas) return;
  previews.delete(canvas);
  observer?.unobserve(canvas);
}

let lastTick = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (now - lastTick < 33) return;
  const dt = Math.min(60, now - lastTick || 16);
  lastTick = now;
  for (const item of previews.values()) {
    if (!item.visible) continue;
    try {
      item.scene.draw(now, dt);
    } catch (err) {
      console.error(err);
    }
  }
}
requestAnimationFrame(tick);

/* --------------------------------- library -------------------------------- */

const libraryEl = $('#appGrid');
const appPagerViewport = $('#appPagerViewport');
const appPagerDots = $('#appPagerDots');
const filterChipsViewport = $('#filterChipsViewport');

const showcaseCanvas = $('#showcaseCanvas');
const showcaseNameEl = $('#showcaseName');
const showcaseCaptionEl = $('#showcaseCaption');
let showcaseScene = null;
let showcaseAppId = '';
let showcaseRaf = 0;
let showcaseLast = 0;

function showcaseLoop(now) {
  if (!showcaseScene) {
    showcaseRaf = 0;
    return;
  }
  showcaseRaf = requestAnimationFrame(showcaseLoop);
  if (!showcaseLast) showcaseLast = now;
  const dt = now - showcaseLast;
  if (dt < 30) return;
  showcaseLast = now;
  try {
    showcaseScene.draw(now, dt);
  } catch (err) {
    console.warn('[preview] 放大预览绘制失败', err);
  }
}

/** 左侧棱镜装饰里的放大预览：始终跟随当前选中的应用。 */
function updateShowcase() {
  if (!showcaseCanvas) return;
  const app = selectedApp();
  if (!app) return;
  const draft = draftOf(app);
  const changed = app.id !== showcaseAppId || !showcaseScene;
  if (changed) {
    showcaseAppId = app.id;
    showcaseScene = null;
    try {
      showcaseScene = createScene(showcaseCanvas, app.type, draft, app);
    } catch (err) {
      console.warn('[preview] 放大预览初始化失败', err);
      showcaseScene = null;
    }
    showcaseLast = 0;
    if (showcaseScene && !showcaseRaf) {
      showcaseRaf = requestAnimationFrame(showcaseLoop);
    }
  } else if (showcaseScene?.setParams) {
    showcaseScene.setParams(draft);
  }
  if (showcaseNameEl) showcaseNameEl.textContent = appDisplayName(app);
  if (showcaseCaptionEl) {
    const label = String(app.en || sceneForApp(app)?.sceneId || app.type || 'APP').toUpperCase();
    showcaseCaptionEl.textContent = `${label} · ${draft.fps || 16} FPS`;
  }
}

const APP_PAGE_SIZE = 6;
let cardScenes = new Map();
let textPreviewScene = null;
let appPageIndex = 0;
let appPageCount = 1;
let appPageHeights = [];
let pagerAnimating = false;
let pagerWheelAcc = 0;
let pagerUnlockTimer = 0;
let pagerResizeTimer = 0;

/* ----------------------------- app pagination ----------------------------- */

function applyPagerTransform(smooth = true) {
  if (!libraryEl) return;
  libraryEl.style.transition = smooth ? '' : 'none';
  libraryEl.style.transform = `translateX(-${appPageIndex * 100}%)`;
  if (!smooth) {
    requestAnimationFrame(() => {
      libraryEl.style.transition = '';
    });
  }
}

/* ---------------------------- filter chips scroller ---------------------------- */

function updateChipFade() {
  const viewport = filterChipsViewport;
  if (!viewport) return;
  const max = viewport.scrollWidth - viewport.clientWidth;
  viewport.classList.toggle('has-left', viewport.scrollLeft > 2);
  viewport.classList.toggle('has-right', viewport.scrollLeft < max - 2);
}

/** 默认只露出前 4 个筛选标签，其余通过滚轮横向滑出 */
function layoutFilterChips() {
  const viewport = filterChipsViewport;
  const wrap = $('#filterChips');
  if (!viewport || !wrap) return;
  const chips = Array.from(wrap.children);
  if (!chips.length) {
    viewport.style.width = '';
    updateChipFade();
    return;
  }
  const last = chips[Math.min(3, chips.length - 1)];
  viewport.style.width = `${Math.ceil(last.offsetLeft + last.offsetWidth)}px`;
  updateChipFade();
}

filterChipsViewport?.addEventListener('wheel', (event) => {
  const viewport = filterChipsViewport;
  if (!viewport || viewport.scrollWidth <= viewport.clientWidth + 1) return;
  const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
  if (!delta) return;
  event.preventDefault();
  viewport.scrollBy({ left: delta, behavior: 'smooth' });
}, { passive: false });

filterChipsViewport?.addEventListener('scroll', updateChipFade, { passive: true });

function renderPagerDots() {
  if (!appPagerDots) return;
  if (appPageCount <= 1) {
    appPagerDots.hidden = true;
    appPagerDots.innerHTML = '';
    return;
  }
  appPagerDots.hidden = false;
  appPagerDots.innerHTML = '';
  for (let i = 0; i < appPageCount; i += 1) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = `app-pager-dot${i === appPageIndex ? ' is-active' : ''}`;
    dot.setAttribute('aria-label', `第 ${i + 1} 页`);
    dot.setAttribute('aria-current', String(i === appPageIndex));
    dot.addEventListener('click', () => setAppPage(i, true));
    appPagerDots.appendChild(dot);
  }
}

function syncSimHeight() {
  const heroSim = document.querySelector('#heroSim');
  if (!heroSim) return;
  if (window.innerWidth > 1080 && appPageHeights.length) {
    // 以所有卡片页里最高的那页为准，并给模拟器控制区留出最小高度，避免翻到少卡页时被裁切
    const pageHeight = Math.max(...appPageHeights);
    const height = Math.max(460, pageHeight);
    heroSim.style.setProperty('--sim-height', `${Math.round(height)}px`);
    const workspace = document.querySelector('#library');
    const pagerTop = appPagerViewport.getBoundingClientRect().top + window.scrollY;
    let contentTop = 0;
    if (workspace) {
      const style = getComputedStyle(workspace);
      contentTop = workspace.getBoundingClientRect().top + window.scrollY + (parseFloat(style.paddingTop) || 0);
    }
    heroSim.style.setProperty('--sim-offset', `${Math.max(0, Math.round(pagerTop - contentTop))}px`);
  } else {
    heroSim.style.removeProperty('--sim-height');
    heroSim.style.removeProperty('--sim-offset');
  }
}

function layoutPager() {
  if (!appPagerViewport) return;
  const pages = Array.from(libraryEl.children).filter((el) => el.classList.contains('app-page'));
  appPageCount = Math.max(1, pages.length);
  if (appPageIndex >= appPageCount) appPageIndex = appPageCount - 1;
  appPageHeights = pages.map((page) => page.offsetHeight);
  // 固定为最高一页的高度：翻到卡片较少的页时页面高度不变，页脚不会跳动
  const height = appPageHeights.length ? Math.max(...appPageHeights) : 0;
  appPagerViewport.style.height = height ? `${height}px` : '';
  syncSimHeight();
  renderPagerDots();
  applyPagerTransform(false);
}

function setAppPage(index, smooth = true) {
  if (index < 0 || index >= appPageCount || index === appPageIndex) return;
  appPageIndex = index;
  applyPagerTransform(smooth);
  renderPagerDots();
}

appPagerViewport?.addEventListener('wheel', (event) => {
  if (appPageCount <= 1) return;
  const raw = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 100 : event.deltaY;
  if (!raw) return;
  const dir = raw > 0 ? 1 : -1;
  const next = appPageIndex + dir;
  // 已经在第一页 / 最后一页时，把滚动交还给页面
  if (next < 0 || next >= appPageCount) {
    pagerWheelAcc = 0;
    return;
  }
  event.preventDefault();
  if (pagerAnimating) return;
  pagerWheelAcc += raw;
  if (Math.abs(pagerWheelAcc) < 24) return;
  pagerWheelAcc = 0;
  pagerAnimating = true;
  setAppPage(next, true);
  clearTimeout(pagerUnlockTimer);
  pagerUnlockTimer = window.setTimeout(() => {
    pagerAnimating = false;
    pagerWheelAcc = 0;
  }, 620);
}, { passive: false });

window.addEventListener('resize', () => {
  clearTimeout(pagerResizeTimer);
  pagerResizeTimer = window.setTimeout(() => {
    layoutPager();
    layoutFilterChips();
  }, 120);
});

window.addEventListener('load', () => {
  layoutFilterChips();
  updateChipFade();
});

if ('ResizeObserver' in window) {
  const head = document.querySelector('#library .section-head');
  if (head) new ResizeObserver(() => layoutPager()).observe(head);
}

function cardMarkup(app) {
  const isUser = Boolean(app.isUser);
  const scene = sceneForApp(app);
  const displayName = appDisplayName(app);
  const sceneBadge = app.sceneType === 'custom' || app.sceneId
    ? (scene?.sceneId || app.sceneId || '')
    : '';
  const badgeText = sceneBadge || app.badge;
  return `
    <div class="card-preview">
      <canvas width="320" height="320" aria-hidden="true"></canvas>
      <span class="preview-badge"><span class="dot"></span>${esc(badgeText)}</span>
      <button class="card-push" type="button" aria-label="推送 ${esc(displayName)} 到棱镜" title="推送到棱镜">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-8-8-4L21 3Z"></path></svg>
      </button>
      <button class="card-settings" type="button" aria-label="设置 ${esc(displayName)} 参数" title="设置应用参数">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"></path>
          <circle cx="15" cy="7" r="2"></circle>
          <circle cx="9" cy="12" r="2"></circle>
          <circle cx="17" cy="17" r="2"></circle>
        </svg>
      </button>
      ${
        isUser
          ? `<button class="card-delete" type="button" aria-label="删除 ${esc(displayName)}" title="删除">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"></path></svg>
            </button>`
          : ''
      }
    </div>
    <div class="card-body">
      <div class="card-title-row"><span class="card-title">${esc(displayName)}</span></div>
    </div>`;
}

function renderLibrary() {
  $$('canvas', libraryEl).forEach((c) => unmountPreview(c));
  cardScenes = new Map();
  libraryEl.innerHTML = '';
  appPageIndex = 0;

  const apps = filteredApps();
  if (!apps.length) {
    appPageCount = 1;
    libraryEl.innerHTML = state.query
      ? `<div class="empty-state">
      <strong>没有匹配的应用</strong>
      <span>换一个名称、标签或模组试试（例如 ESP32-C6）；标签和适配模组可以在“场景管理”里编辑，删除的内置场景也可以在那里还原。</span>
    </div>`
      : `<div class="empty-state">
      <strong>还没有保存的应用</strong>
      <span>点击卡片上的“设置参数”按钮调好参数后保存到“我的应用”，它会出现在这里。</span>
    </div>`;
    if (appPagerViewport) appPagerViewport.style.height = '';
    if (appPagerDots) {
      appPagerDots.hidden = true;
      appPagerDots.innerHTML = '';
    }
    updateFilterCounts();
    return;
  }

  const pages = [];
  for (let i = 0; i < apps.length; i += APP_PAGE_SIZE) pages.push(apps.slice(i, i + APP_PAGE_SIZE));

  pages.forEach((pageApps, pageIndex) => {
    const page = document.createElement('div');
    page.className = 'app-page';
    const grid = document.createElement('div');
    grid.className = 'app-grid app-page-grid';
    page.appendChild(grid);
    libraryEl.appendChild(page);

    pageApps.forEach((app, indexInPage) => {
      const index = pageIndex * APP_PAGE_SIZE + indexInPage;
      const card = document.createElement('article');
      card.className = `app-card${app.id === state.selectedId ? ' is-selected' : ''}${app.isUser ? ' is-user' : ''}`;
      card.dataset.id = app.id;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `选择应用 ${app.name}`);
      card.style.animationDelay = `${Math.min(index * 55, 330)}ms`;
      card.innerHTML = cardMarkup(app);
      grid.appendChild(card);

      const canvas = $('canvas', card);
      const scene = mountPreview(canvas, app.type, draftOf(app), app);
      if (scene) cardScenes.set(app.id, scene);

      card.addEventListener('click', (event) => {
        if (event.target.closest('.card-push')) {
          event.stopPropagation();
          pushApp(app);
          return;
        }
        if (event.target.closest('.card-settings')) {
          event.stopPropagation();
          openParams(app.id);
          return;
        }
        if (event.target.closest('.card-delete')) {
          event.stopPropagation();
          deleteSaved(app.id);
          return;
        }
        selectApp(app.id);
      });

      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectApp(app.id);
        }
      });
    });
  });

  layoutPager();
  requestAnimationFrame(layoutPager);
  updateFilterCounts();
}

function updateSelectionUI() {
  $$('.app-card', libraryEl).forEach((card) => {
    card.classList.toggle('is-selected', card.dataset.id === state.selectedId);
  });
}

function updateFilterCounts() {
  const apps = visibleApps();
  const counts = {
    all: apps.length,
    '3D': apps.filter((a) => a.category === '3D').length,
    motion: apps.filter((a) => a.category === 'motion').length,
    text: apps.filter((a) => a.category === 'text').length,
    system: apps.filter((a) => a.category === 'system').length,
    mine: apps.filter((a) => a.isUser).length,
  };
  customCategories(apps).forEach((cat) => {
    counts[cat] = apps.filter((a) => a.category === cat).length;
  });
  $$('[data-count]').forEach((el) => {
    const key = el.dataset.count;
    if (key in counts) el.textContent = counts[key];
  });
  layoutFilterChips();
}

const FIXED_CATEGORIES = new Set(['all', '3D', 'motion', 'text', 'system', 'mine']);

/** 应用里自定义的分类（motion/text/system 之外）会动态出现在筛选条里。 */
function customCategories(apps = visibleApps()) {
  const set = new Set();
  apps.forEach((app) => {
    const cat = String(app.category || '');
    if (cat && !FIXED_CATEGORIES.has(cat)) set.add(cat);
  });
  return [...set].sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'));
}

function renderFilters() {
  const wrap = $('#filterChips');
  if (!wrap) return;
  wrap.innerHTML = '';
  FILTERS.forEach((filter) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.filter = filter.id;
    btn.setAttribute('aria-pressed', String(state.filter === filter.id));
    btn.innerHTML = `${filter.label}<span class="chip-count" data-count="${filter.id}">0</span>`;
    btn.addEventListener('click', () => {
      state.filter = filter.id;
      renderFilters();
      renderLibrary();
    });
    wrap.appendChild(btn);
  });
  customCategories().forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.filter = cat;
    btn.setAttribute('aria-pressed', String(state.filter === cat));
    btn.innerHTML = `${esc(cat)}<span class="chip-count" data-count="${esc(cat)}">0</span>`;
    btn.addEventListener('click', () => {
      state.filter = cat;
      renderFilters();
      renderLibrary();
    });
    wrap.appendChild(btn);
  });
  updateFilterCounts();
}

/** Re-read apps/ and scene metadata after a delete / restore / tag edit. */
async function refreshLibrary() {
  try {
    await reloadApps();
  } catch (err) {
    console.warn('[apps] 刷新应用库失败', err);
  }
  await loadSceneMeta();

  if (!APPS.length) {
    if (libraryEl) {
      libraryEl.innerHTML = `<div class="empty-state">
        <strong>应用库是空的</strong>
        <span>可以到 DIY 场景里创建并上架一个。</span>
      </div>`;
    }
    updateFilterCounts();
    return;
  }

  const visible = visibleApps();
  if (!visible.some((app) => app.id === state.selectedId)) {
    state.selectedId = visible[0]?.id || APPS[0].id;
  }
  simulator.update(sceneEnriched(selectedApp()), draftOf(selectedApp()));
  updateShowcase();

  renderFilters();
  renderLibrary();
  renderComposer();
  updateComposerMeta();
}

/* -------------------------------- composer -------------------------------- */

function selectedDraft() {
  return draftOf(selectedApp());
}

function updateComposerMeta() {
  const app = selectedApp();
  const draft = selectedDraft();
  const typeEl = $('#composerType');
  if (typeEl) typeEl.textContent = `${app.en.toUpperCase()} · ${draft.fps} FPS`;
}

function syncSelectedPreview() {
  const app = selectedApp();
  const draft = selectedDraft();
  simulator.update(sceneEnriched(app), draft);
  updateShowcase();
  cardScenes.get(app.id)?.setParams(draft);
  updateComposerMeta();
}

function renderSwatches() {
  const app = selectedApp();
  const draft = selectedDraft();
  const build = (container, key) => {
    if (!container) return;
    container.innerHTML = '';
    const current = String(draft[key] || PALETTE[0]).toUpperCase();
    PALETTE.forEach((color) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.style.setProperty('--swatch', color);
      btn.setAttribute('aria-label', `选择颜色 ${color}`);
      btn.setAttribute('aria-pressed', String(current === color.toUpperCase()));
      btn.addEventListener('click', () => {
        draft[key] = color;
        renderSwatches();
        syncSelectedPreview();
        if (app.id === 'text') {
          textPreviewScene?.setParams(draft);
        }
      });
      container.appendChild(btn);
    });
  };
  build($('#fgSwatches'), 'fg');
  build($('#accentSwatches'), 'accent');
}

function renderComposer() {
  const app = selectedApp();
  const draft = draftOf(app);

  $('#composerName').textContent = appDisplayName(app);
  $('#composerGlyph').innerHTML = app.glyph;
  $('#composerType').textContent = `${app.en.toUpperCase()} · ${draft.fps} FPS`;

  const list = $('#paramList');
  list.innerHTML = '';

  /* 可折叠参数分组：控件声明 group，前面放一个 { type: 'group', group, label } 作为分组头 */
  const groupBodies = new Map();
  const groupBadges = new Map();
  const groupMeta = new Map();
  const refreshGroupBadges = () => {
    groupBadges.forEach((el, key) => {
      const meta = groupMeta.get(key);
      if (!meta) return;
      const v = Number(draft[meta.badgeKey]);
      el.textContent = Number.isFinite(v) ? `${v}${meta.badgeSuffix || ''}` : '';
    });
  };
  list.oninput = refreshGroupBadges;
  list.onchange = refreshGroupBadges;

  controlsFor(app).forEach((control) => {
    if (control.type === 'group') {
      const details = document.createElement('details');
      details.className = 'control-group';
      if (!control.collapsed) details.open = true;
      details.innerHTML = `
        <summary class="control-group-head">
          <span class="control-group-title">${control.label}</span>
          <span class="control-group-side">
            <span class="control-group-badge"></span>
            <svg class="control-group-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
          </span>
        </summary>
        <div class="control-group-body"></div>`;
      groupBodies.set(control.group, $('.control-group-body', details));
      groupMeta.set(control.group, control);
      groupBadges.set(control.group, $('.control-group-badge', details));
      list.appendChild(details);
      return;
    }

    const row = document.createElement('div');
    row.className = 'control';
    const target = (control.group && groupBodies.get(control.group)) || list;
    if (control.type === 'action') {
      // 一次性互动动作（例如线条鱼「喂食」）：不进 draft / payload，只触发当前场景。
      row.className = 'control control--action';
      const head = document.createElement('div');
      head.className = 'control-head';
      const lab = document.createElement('label');
      lab.textContent = control.label || '互动';
      head.appendChild(lab);
      if (control.hint) {
        const hint = document.createElement('span');
        hint.className = 'value';
        hint.textContent = control.hint;
        head.appendChild(hint);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary btn-sm';
      btn.style.width = '100%';
      btn.textContent = control.buttonLabel || control.label || '执行';
      btn.dataset.action = control.action || control.key || '';
      btn.addEventListener('click', () => {
        const ok = simulator.action(control.action || control.key, { big: false });
        if (!ok) return;
        const original = btn.textContent;
        btn.textContent = control.doneLabel || '已撒食';
        btn.disabled = true;
        window.setTimeout(() => {
          if (!btn.isConnected) return;
          btn.textContent = original;
          btn.disabled = false;
        }, 650);
      });
      row.append(head, btn);
      target.appendChild(row);
      return;
    }
    if (control.type === 'butterfly-palette') {
      row.className = 'control control--bfly-palette';
      const wrap = document.createElement('div');
      wrap.className = 'bfly-palette';
      const head = document.createElement('div');
      head.className = 'bfly-palette-head';
      head.innerHTML = '<span>部件</span><span>模式</span><span>颜色</span><span>渐变轴</span>';
      wrap.appendChild(head);
      for (const part of control.parts || []) {
        const prefix = part.field;
        const modeKey = `${prefix}Mode`;
        const axisKey = `${prefix}Axis`;
        let mode = Number(draft[modeKey] ?? part.defaultMode) === 1 ? 1 : 0;
        let axis = Number(draft[axisKey] ?? part.defaultAxis);
        if (!part.axes.some((item) => item.value === axis)) axis = part.defaultAxis;
        const fixedAxis = part.axes.length <= 1;
        const partRow = document.createElement('div');
        partRow.className = `bfly-palette-row${mode === 0 ? ' is-solid' : ''}`;

        const name = document.createElement('span');
        name.className = 'bfly-part-name';
        name.textContent = part.label;

        const modeSel = document.createElement('select');
        modeSel.className = 'bfly-palette-mode';
        modeSel.setAttribute('aria-label', `${part.label}模式`);
        modeSel.innerHTML = `<option value="0"${mode === 0 ? ' selected' : ''}>单色</option><option value="1"${mode === 1 ? ' selected' : ''}>渐变</option>`;

        const colors = document.createElement('span');
        colors.className = 'bfly-palette-colors';
        for (let i = 0; i < 3; i += 1) {
          const input = document.createElement('input');
          input.type = 'color';
          input.value = String(draft[`${prefix}C${i}`] || part.colors[i]).toUpperCase();
          input.setAttribute('aria-label', `${part.label}颜色 ${i + 1}`);
          input.addEventListener('input', () => {
            draft[`${prefix}C${i}`] = input.value.toUpperCase();
            syncSelectedPreview();
          });
          colors.appendChild(input);
        }

        const axisSel = document.createElement('select');
        axisSel.className = 'bfly-palette-axis';
        axisSel.setAttribute('aria-label', `${part.label}渐变轴`);
        axisSel.innerHTML = part.axes
          .map((option) => `<option value="${option.value}"${option.value === axis ? ' selected' : ''}>${esc(option.label)}</option>`)
          .join('');
        axisSel.disabled = fixedAxis || mode === 0;
        if (fixedAxis) axisSel.title = '触角固定从根到尖';

        modeSel.addEventListener('change', () => {
          mode = Number(modeSel.value) === 1 ? 1 : 0;
          draft[modeKey] = mode;
          partRow.classList.toggle('is-solid', mode === 0);
          axisSel.disabled = fixedAxis || mode === 0;
          syncSelectedPreview();
        });
        axisSel.addEventListener('change', () => {
          draft[axisKey] = Number(axisSel.value);
          syncSelectedPreview();
        });

        partRow.append(name, modeSel, colors, axisSel);
        wrap.appendChild(partRow);
      }
      row.appendChild(wrap);
      target.appendChild(row);
      return;
    }

    if (control.type === 'toggle') {
      const on = Number(draft[control.key]) > 0;
      row.className = 'control control--switch';
      row.innerHTML = `
        <label class="flash-switch">
          <input id="ctl-${control.key}" type="checkbox" ${on ? 'checked' : ''}>
          <span class="track" aria-hidden="true"></span>
          <span>${control.label}</span>
        </label>`;
      const input = $('input', row);
      input.addEventListener('change', () => {
        draft[control.key] = input.checked ? 1 : 0;
        syncSelectedPreview();
      });
      target.appendChild(row);
      return;
    }
    if (control.type === 'select') {
      const current = String(draft[control.key] ?? '');
      const options = (control.options || [])
        .map((opt) => `<option value="${opt.value}"${String(opt.value) === current ? ' selected' : ''}>${opt.label}</option>`)
        .join('');
      row.innerHTML = `
        <div class="control-head">
          <label for="ctl-${control.key}">${control.label}</label>
        </div>
        <div class="select-field">
          <select id="ctl-${control.key}">${options}</select>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>
        </div>`;
      const select = $('select', row);
      select.addEventListener('change', () => {
        const raw = select.value;
        draft[control.key] = /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
        syncSelectedPreview();
      });
      target.appendChild(row);
      return;
    }

    if (control.type === 'color') {
      const value = String(draft[control.key] || '#FFFFFF').toUpperCase();
      row.innerHTML = `
        <div class="control-head">
          <label for="ctl-${control.key}">${control.label}</label>
          <span class="value" id="val-${control.key}">${value}</span>
        </div>
        <input id="ctl-${control.key}" type="color" value="${value}">`;
      const input = $('input', row);
      input.addEventListener('input', () => {
        const hex = input.value.toUpperCase();
        draft[control.key] = hex;
        $(`#val-${control.key}`).textContent = hex;
        syncSelectedPreview();
      });
      target.appendChild(row);
      return;
    }

    const value = formatValue(draft[control.key], control);
    row.innerHTML = `
      <div class="control-head">
        <label for="ctl-${control.key}">${control.label}</label>
        <span class="value" id="val-${control.key}">${value}</span>
      </div>
      <input id="ctl-${control.key}" type="range" min="${control.min}" max="${control.max}" step="${control.step}" value="${draft[control.key]}">`;
    const input = $('input', row);
    setRangeFill(input);
    input.addEventListener('input', () => {
      draft[control.key] = Number(input.value);
      $('.value', row).textContent = formatValue(input.value, control);
      setRangeFill(input);
      syncSelectedPreview();
    });
    target.appendChild(row);
  });
  refreshGroupBadges();

  const isText = app.id === 'text';
  $('#textEditor').hidden = !isText;
  if (isText) {
    $('#textInput').value = draft.text || '';
    $('#textCount').textContent = `${(draft.text || '').length} / 40`;
    $('#fontSelect').value = draft.font || 'Orbitron';
    $('#textSize').value = draft.size;
    $('#textSizeValue').textContent = `${draft.size} px`;
    $('#textTracking').value = draft.tracking;
    $('#textTrackingValue').textContent = Number(draft.tracking).toFixed(2);
    $('#textGlow').value = draft.glow;
    $('#textGlowValue').textContent = String(draft.glow);
    $('#mirrorToggle').checked = draft.mirror !== false;
    setRangeFill($('#textSize'));
    setRangeFill($('#textTracking'));
    setRangeFill($('#textGlow'));
    textPreviewScene?.setParams(draft);
  }

  // 音频律动频谱环场景（单元素或含环的 DIY 场景）：本地目录 → SD 卡音乐推送。
  // 只追加 UI；元素参数仍由上面的 controls 处理。
  if (app.hasMusicRing || app.elementSceneKind === 3) {
    renderMusicSdPanel({ container: list, app, device, toast });
  }

  renderSwatches();
  updateComposerMeta();
  updateOfflineNotes();
}

const refreshTextPreview = debounce(() => {
  const app = selectedApp();
  if (app.id !== 'text') return;
  const draft = selectedDraft();
  textPreviewScene?.setParams(draft);
  syncSelectedPreview();
}, 90);

function initTextEditor() {
  $('#textInput').addEventListener('input', (event) => {
    const draft = selectedDraft();
    draft.text = event.target.value;
    $('#textCount').textContent = `${draft.text.length} / 40`;
    refreshTextPreview();
  });
  $('#fontSelect').addEventListener('change', (event) => {
    selectedDraft().font = event.target.value;
    refreshTextPreview();
  });
  const bindRange = (id, key, labelId, format) => {
    const input = $(id);
    input.addEventListener('input', () => {
      const draft = selectedDraft();
      draft[key] = Number(input.value);
      setRangeFill(input);
      const label = $(labelId);
      if (label) label.textContent = format(input.value);
      refreshTextPreview();
    });
  };
  bindRange('#textSize', 'size', '#textSizeValue', (v) => `${v} px`);
  bindRange('#textTracking', 'tracking', '#textTrackingValue', (v) => Number(v).toFixed(2));
  bindRange('#textGlow', 'glow', '#textGlowValue', (v) => String(v));
  $('#mirrorToggle').addEventListener('change', (event) => {
    selectedDraft().mirror = event.target.checked;
  });
}

/* --------------------------------- select --------------------------------- */

function selectApp(id) {
  const app = allApps().find((a) => a.id === id);
  if (!app) return;
  state.selectedId = id;
  const draft = draftOf(app);

  simulator.update(sceneEnriched(app), draft);
  updateShowcase();

  updateSelectionUI();
  renderComposer();
  updateComposerMeta();
}

/* ------------------------------ params dialog ----------------------------- */

let paramsLastFocus = null;

function openParams(id) {
  const app = allApps().find((item) => item.id === id) || selectedApp();
  if (!app) return;
  paramsLastFocus = document.activeElement;
  if (state.selectedId !== app.id) selectApp(app.id);
  else {
    renderComposer();
    updateComposerMeta();
  }
  const overlay = $('#paramsOverlay');
  if (!overlay) return;
  overlay.hidden = false;
  document.body.classList.add('is-locked');
  requestAnimationFrame(() => $('#paramsClose')?.focus({ preventScroll: true }));
}

function closeParams() {
  const overlay = $('#paramsOverlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove('is-locked');
  paramsLastFocus?.focus?.({ preventScroll: true });
  paramsLastFocus = null;
}

function initParamsDialog() {
  const overlay = $('#paramsOverlay');
  if (!overlay) return;
  $('#paramsClose')?.addEventListener('click', closeParams);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeParams();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || overlay.hidden) return;
    event.preventDefault();
    closeParams();
  });
}

/* ---------------------------------- push ---------------------------------- */

function buildPayload(app, draft) {
  const fpsCap = DISPLAY_FPS_CAPPED.has(app.baseId || app.id) ? 20 : 60;
  const payload = {
    type: app.type,
    name: app.name,
    fps: Math.min(Number(draft.fps) || 20, fpsCap),
    brightness: draft.brightness,
    fg: draft.fg,
    bg: '#000000',
    accent: draft.accent,
    fish: draft.fish ?? 7,
    plants: draft.plants ?? 6,
    stars: draft.stars ?? 90,
    bubbles: draft.bubbles ?? 20,
    jelly: draft.jelly ?? 0,
    jellyType: draft.jellyType ?? 0,
    jellyColorMode: draft.jellyColorMode ?? 0,
    jellyColorA: draft.jellyColorA || '#C9A7FF',
    jellyColorB: draft.jellyColorB || '#7FE8FF',
    jellySizeMin: draft.jellySizeMin ?? 10,
    jellySizeMax: draft.jellySizeMax ?? 22,
    snowAccum: draft.snowAccum ?? 55,
    snowClear: draft.snowClear ? 1 : 0,
    snowman: draft.snowman ? 1 : 0,
    speed: draft.speed ?? 1,
  };
  if (app.id === 'custom') payload.custom = draft.custom || '';
  // 呼吸蝴蝶场景（内置全屏场景，或只含一只蝴蝶元素的 DIY 场景）：与元素面板
  // 共用同一套 99 项 float 配置；设备收到后直接以 CSV 存入 AppState.bflyCfg，
  // 在固件内作为蝴蝶元素的全局配置覆盖生效（无需重新烧录）。
  if (app.butterflyScene) {
    payload.bflyCfg = butterflyConfigValues(draft).map((v) => Number(v).toFixed(3)).join(',');
    // 大小独立于 99 项动画/配色配置：设备侧通过全局 size 覆盖生效，
    // 既覆盖内置全屏场景的固定 120，也覆盖 DIY 单蝴蝶场景源码里的初始 size。
    payload.bflySize = clampButterflySize(draft.bflySize, BUTTERFLY_SIZE_DEFAULT);
  }
  // 单元素 DIY 场景（橡皮泥鱼群 / 粒子时钟 / 音乐频谱环）：把首页场景参数
  // 编码成 elemCfg CSV + elemKind 下发；固件通过全局覆盖让生成好的 C++ 场景
  // 不用重新编译就能采用首页设定。
  if (app.elementScene) {
    const extra = elementScenePayload(app.elementSceneKind, draft);
    if (extra) {
      payload.elemKind = extra.elemKind;
      payload.elemCfg = extra.elemCfg;
    }
  }
  return payload;
}

function setPushBusy(busy) {
  const btn = $('#pushBtn');
  if (!btn) return;
  btn.classList.toggle('is-busy', busy);
  btn.disabled = busy;
  const label = $('.push-label span:last-child', btn);
  if (label) label.textContent = busy ? '正在传输…' : '推送到棱镜';
}

async function pushApp(app) {
  const draft = draftOf(app);
  if (!device.online) {
    toast('请先连接棱镜设备，再推送应用', 'error');
    focusDevice();
    return false;
  }
  const previousType = device.status?.type || '';
  setPushBusy(true);
  try {
    if (app.id === 'text') {
      // 设备端只需要清晰字形；辉光会让 1bpp 阈值把相邻文字连成蓝色色块。
      const source = renderTextCanvas({ ...draft, glow: 0 });
      const bytes = packCanvas(source, { mirror: draft.mirror !== false, threshold: 100 });
      await device.pushFrame(bytes, {
        type: app.type,
        name: app.name,
        fg: draft.fg,
        bg: '#000000',
        accent: draft.accent,
        fps: draft.fps,
        brightness: draft.brightness,
      });
      toast(`文字已传输 · ${(bytes.length / 1024).toFixed(1)} KB`, 'success');
    } else {
      await device.pushApp(buildPayload(app, draft));
      toast(`已推送到棱镜 · ${app.name}`, 'success');
    }
    updateNowPlaying(app.name, sceneForApp(app)?.sceneId || app.type);
    if (previousType && app.type && previousType !== app.type) {
      setMaskState(0, 4, { push: false });
    }
    device.refresh().catch(() => {});
    simulator.update(sceneEnriched(app), draft);
    updateShowcase();
    return true;
  } catch (err) {
    toast(`推送失败：${err.message || '网络错误'}`, 'error');
    return false;
  } finally {
    setPushBusy(false);
  }
}

/** 参数弹窗里的「推送到棱镜设备」：用当前调好的参数直接推送并关闭弹窗。 */
async function pushCurrentFromParams() {
  const app = selectedApp();
  const btn = $('#paramsPushBtn');
  if (!device.online) {
    closeParams();
    toast('请先连接棱镜设备，再推送应用', 'error');
    focusDevice();
    return;
  }
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在传输…';
  }
  try {
    const ok = await pushApp(app);
    if (ok) closeParams();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '推送到棱镜设备';
    }
  }
}

/** Push a DIY app that is not (yet) in the loaded catalog. */
async function pushCustomApp(app, params) {
  if (!device.online) {
    toast('请先连接棱镜设备，再上传应用', 'error');
    focusDevice();
    throw new Error('设备未连接');
  }
  const draft = { ...(app.defaults || {}), ...params };
  if (app.id === 'text') {
    const source = renderTextCanvas({ ...draft, glow: 0 });
    const bytes = packCanvas(source, { mirror: draft.mirror !== false, threshold: 100 });
    await device.pushFrame(bytes, {
      type: app.type,
      name: app.name,
      fg: draft.fg,
      bg: '#000000',
      accent: draft.accent,
      fps: draft.fps,
      brightness: draft.brightness,
    });
    toast(`文字已传输 · ${(bytes.length / 1024).toFixed(1)} KB`, 'success');
  } else {
    await device.pushApp(buildPayload(app, draft));
    toast(`已上传到棱镜 · ${app.name}`, 'success');
  }
  updateNowPlaying(app.name, sceneForApp(app)?.sceneId || app.type);
  device.refresh().catch(() => {});
}

function updateNowPlaying(name, type) {
  const nameEl = $('#nowPlayingName');
  const typeEl = $('#nowPlayingType');
  if (nameEl) nameEl.textContent = name;
  if (typeEl) typeEl.textContent = `${String(type).toUpperCase()} · ON PRISM`;
}

function deleteSaved(id) {
  state.saved = state.saved.filter((r) => r.id !== id);
  persistSaved();
  delete state.drafts[id];
  if (state.selectedId === id) {
    const fallback = APPS[0];
    state.selectedId = fallback?.id || 'aquarium';
    renderComposer();
  }
  renderFilters();
  renderLibrary();
  simulator.update(sceneEnriched(selectedApp()), draftOf(selectedApp()));
  updateShowcase();
  toast('已从「我的应用」移除');
}

/* --------------------------------- device -------------------------------- */

function setConnectBusy(busy) {
  const btn = $('#connectBtn');
  if (!btn) return;
  btn.disabled = busy;
  btn.textContent = busy ? '连接中…' : device.online ? '断开' : '连接';
}

function renderDevice() {
  const online = device.online;
  const pill = $('#devicePill');
  const pillText = $('#devicePillText');
  const status = $('#deviceStatus');
  const onlineBox = $('#deviceOnline');

  pill?.classList.toggle('is-online', online);
  if (pillText) pillText.textContent = online ? '已连接' : '未连接';
  pill?.setAttribute('title', online ? `已连接 ${device.base} · 点击查看详情` : '点击连接棱镜设备');
  status?.classList.toggle('is-online', online);
  if (status) status.innerHTML = `<span class="dot"></span><span>${online ? 'ONLINE' : 'OFFLINE'}</span>`;
  if (onlineBox) onlineBox.hidden = !online;
  framePerf?.sync?.(online);
  setConnectBusy(false);
  updateOfflineNotes();
  scheduleDeviceGuide();

  if (!online) {
    $('#deviceHint').innerHTML = '电脑与开发板需在同一 Wi-Fi。prism.local 解析不稳定时请直接填设备 IP；AP 模式默认地址 <code>http://192.168.4.1</code>。';
    updateNowPlaying('—', 'offline');
    return;
  }

  const s = device.status || {};
  const ip = s.ip || device.base.replace(/^https?:\/\//, '');
  $('#deviceHint').innerHTML = `已连接 <code>${ip}</code> · 固件 ${s.version || '—'}`;

  const rssi = Number(s.rssi);
  $('#metricRssi').textContent = Number.isFinite(rssi) && rssi !== 0 ? `${rssi} dBm` : '—';
  $('#metricHeap').textContent = s.heap ? `${(s.heap / 1024).toFixed(1)} KB` : '—';
  $('#metricFps').textContent = s.fps ? `${s.fps} fps` : '—';
  $('#metricUptime').textContent = formatUptime(s.uptime);

  renderStorage(s);

  updateNowPlaying(s.app || '—', s.type || 'idle');

  const quick = $('#quickBrightness');
  if (quick && s.brightness && document.activeElement !== quick) {
    quick.value = s.brightness;
    setRangeFill(quick);
    $('#quickBrightnessValue').textContent = `${s.brightness}%`;
  }

  if (!maskPending && s.maskSide !== undefined) {
    const remoteSide = Math.max(0, Math.min(5, Math.round(Number(s.maskSide) || 0)));
    const remotePercent = Math.max(0, Math.min(20, Math.round(Number(s.maskPercent) || 0)));
    if (remoteSide !== maskState.side || remotePercent !== maskState.percent || !maskState.stored) {
      setMaskState(remoteSide, remotePercent, { push: false });
    }
  }

  if (!scaleFillState.stored && s.scaleFill !== undefined) {
    scaleFillState = { on: Boolean(s.scaleFill), stored: true };
    syncScaleFillControls();
  } else if (
    scaleFillState.stored && s.scaleFill !== undefined &&
    Boolean(s.scaleFill) !== scaleFillState.on
  ) {
    pushScaleFillValue();
  }
}

function updateOfflineNotes() {
  const note = $('#offlineNote');
  if (note) note.hidden = device.online;
}

function focusDevice() {
  // 等当前点击事件冒泡结束再打开面板，避免被“点击外部关闭”的监听器立即收起
  setTimeout(() => {
    const pop = $('#devicePopover');
    if (pop) {
      pop.hidden = false;
      $('#devicePill')?.setAttribute('aria-expanded', 'true');
    }
    setTimeout(() => $('#deviceUrl')?.focus(), 60);
  }, 0);
}

function syncMaskControls() {
  const sideEl = $('#simMaskSide');
  const percentEl = $('#simMaskPercent');
  if (sideEl) sideEl.value = String(maskState.side);
  if (percentEl) {
    percentEl.value = String(maskState.percent);
    setRangeFill(percentEl);
  }
  const label = $('#simMaskPercentValue');
  if (label) label.textContent = `${maskState.percent}%`;
  simulator.setMask?.(maskState.side, maskState.percent);
}

const pushMaskValue = debounce(async () => {
  if (!device.online) {
    maskPending = false;
    return;
  }
  const version = maskPushVersion;
  try {
    await device.setMask(maskState.side, maskState.percent);
  } catch (err) {
    toast(`圆角遮罩推送失败：${err.message || '网络错误'}`, 'error');
  } finally {
    if (version === maskPushVersion) maskPending = false;
  }
}, 180);

function setMaskState(side, percent, { push = true } = {}) {
  maskState = {
    side: Math.max(0, Math.min(5, Math.round(Number(side) || 0))),
    percent: Math.max(0, Math.min(20, Math.round(Number(percent) || 0))),
    stored: true,
  };
  try {
    localStorage.setItem(MASK_KEY, JSON.stringify({ side: maskState.side, percent: maskState.percent }));
  } catch {
    /* 本地存储不可用时仅保留当前会话设置 */
  }
  syncMaskControls();
  if (push) {
    if (device.online) {
      maskPending = true;
      maskPushVersion += 1;
    }
    pushMaskValue();
  }
}

function initMaskControls() {
  syncMaskControls();
  const sideEl = $('#simMaskSide');
  const percentEl = $('#simMaskPercent');
  sideEl?.addEventListener('change', () => {
    setMaskState(Number(sideEl.value), Number(percentEl?.value ?? maskState.percent));
  });
  percentEl?.addEventListener('input', () => {
    const label = $('#simMaskPercentValue');
    if (label) label.textContent = `${percentEl.value}%`;
    setRangeFill(percentEl);
    setMaskState(Number(sideEl?.value ?? maskState.side), Number(percentEl.value));
  });
}

function syncScaleFillControls() {
  const box = $('#simScaleFill');
  if (box) box.checked = Boolean(scaleFillState.on);
  simulator.setScaleFill?.(scaleFillState.on);
}

const pushScaleFillValue = debounce(async () => {
  if (!device.online) return;
  try {
    await device.setScaleFill(scaleFillState.on);
  } catch (err) {
    toast(`缩放铺满推送失败：${err.message || '网络错误'}`, 'error');
  }
}, 160);

function setScaleFillState(on, { push = true } = {}) {
  scaleFillState = { on: Boolean(on), stored: true };
  try {
    localStorage.setItem(SCALE_KEY, scaleFillState.on ? '1' : '0');
  } catch {
    /* 本地存储不可用时仅保留当前会话设置 */
  }
  syncScaleFillControls();
  if (push) pushScaleFillValue();
}

function initScaleFillControls() {
  syncScaleFillControls();
  const box = $('#simScaleFill');
  box?.addEventListener('change', () => setScaleFillState(box.checked));
}

const pushBrightness = debounce(async (value) => {
  if (!device.online) return;
  try {
    await device.setBrightness(value);
  } catch (err) {
    toast(`亮度调节失败：${err.message}`, 'error');
  }
}, 220);

function initDevice() {
  const input = $('#deviceUrl');
  input.value = device.base;
  device.onChange = renderDevice;
  device.onDrop = (message) => toast(message, 'error');

  // 页面刷新后自动恢复上次连接；用户主动断开过则不再自动连接。
  if (device.auto) {
    setTimeout(async () => {
      if (device.online) return;
      try {
        await device.connect(device.base);
        input.value = device.base;
      } catch {
        /* 保持离线，用户仍可手动重连 */
      }
    }, 250);
  }

  const connect = async () => {
    if (device.online) {
      device.manualDisconnect();
      toast('已断开棱镜');
      return;
    }
    setConnectBusy(true);
    try {
      const ping = await device.connect(input.value);
      input.value = device.base;
      toast(`已连接 · ${ping.ip}`, 'success');
    } catch (err) {
      let reason = err.message;
      if (err.name === 'AbortError') {
        reason = /\.local(\/|$)/i.test(input.value)
          ? 'prism.local 解析超时，请改用设备 IP（例如 192.168.3.100）'
          : '连接超时，请检查 IP 与 Wi-Fi';
      }
      toast(`连接失败：${reason}`, 'error');
      setConnectBusy(false);
    }
  };

  $('#connectBtn')?.addEventListener('click', connect);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') connect();
  });

  /* 顶栏设备控件：未连接时点击一键连接，已连接时点击查看详情；详情里可一键断开。 */
  const pop = $('#devicePopover');
  const pill = $('#devicePill');
  const setPopover = (open) => {
    if (!pop) return;
    pop.hidden = !open;
    pill?.setAttribute('aria-expanded', String(open));
  };
  const closePopover = () => setPopover(false);

  pill?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (pop && !pop.hidden) {
      closePopover();
      return;
    }
    setPopover(true);
    if (!device.online) connect();
  });

  document.addEventListener('click', (event) => {
    if (!pop || pop.hidden) return;
    if (!event.target.closest('#deviceWidget')) closePopover();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && pop && !pop.hidden) closePopover();
  });

  const quick = $('#quickBrightness');
  quick?.addEventListener('input', () => {
    const value = Number(quick.value);
    $('#quickBrightnessValue').textContent = `${quick.value}%`;
    setRangeFill(quick);
    const draft = selectedDraft();
    draft.brightness = value;
    const composerSlider = $('#ctl-brightness');
    if (composerSlider) {
      composerSlider.value = String(value);
      setRangeFill(composerSlider);
      const label = $('#val-brightness');
      if (label) label.textContent = `${value}%`;
    }
    pushBrightness(value);
  });

  renderDevice();
}

/* ---------------------------------- init --------------------------------- */

function initHero() {
  const app = selectedApp();
  simulator.open(sceneEnriched(app), draftOf(app));
  updateShowcase();
  updateComposerMeta();
}

function initTextPreview() {
  const canvas = $('#textPreview');
  const textApp = APPS.find((a) => a.id === 'text');
  if (!canvas || !textApp) return;
  textPreviewScene = mountPreview(canvas, 'text', draftOf(textApp), textApp);
}

function initShortcuts() {
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      pushApp(selectedApp());
    }
  });
  // 一次性场景动作热键（例如线条鱼：F 喂食 / Shift+F 大把）。输入框内不触发；
  // 滑杆/颜色/复选框聚焦时仍可用，避免拖完参数后按 F 没反应。
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    const t = event.target;
    if (t && t.isContentEditable) return;
    const tag = t && t.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (tag === 'INPUT') {
      const type = String(t.type || '').toLowerCase();
      if (!['range', 'color', 'checkbox', 'radio', 'button', 'submit'].includes(type)) return;
    }
    const app = selectedApp();
    const acts = controlsFor(app).filter((c) => c.type === 'action' && c.hotkey);
    if (!acts.length) return;
    const key = String(event.key || '').toLowerCase();
    const code = String(event.code || '').toLowerCase();
    const hit = acts.find((c) => {
      const hk = String(c.hotkey || '').toLowerCase();
      return hk && (hk === key || `key${hk}` === code);
    });
    if (!hit) return;
    if (simulator.action(hit.action || hit.key, { big: !!event.shiftKey })) event.preventDefault();
  });
}

function initIntroTypewriter() {
  const lines = Array.from(document.querySelectorAll('.workspace-intro [data-typewriter]'));
  if (!lines.length) return;

  const showAll = () => {
    lines.forEach((el) => {
      el.textContent = el.dataset.typewriter || '';
      el.classList.remove('is-typing');
    });
  };

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    showAll();
    return;
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const typeLine = async (el, speed, phase) => {
    const text = el.dataset.typewriter || '';
    el.textContent = '';
    el.classList.add('is-typing');
    for (let i = 0; i < text.length; i += 1) {
      const index = phase + i;
      const span = document.createElement('span');
      span.className = 'intro-char';
      span.textContent = text[i];
      span.style.setProperty('--char-i', String(index));
      span.style.setProperty('--char-dur', `${3.4 + (index % 5) * 0.32}s`);
      el.appendChild(span);
      await wait(speed);
    }
    el.classList.remove('is-typing');
    if (el === lines[lines.length - 1]) el.classList.add('is-done');
  };

  (async () => {
    let phase = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (i > 0) await wait(420);
      const text = lines[i].dataset.typewriter || '';
      await typeLine(lines[i], i === 0 ? 58 : 40, phase);
      phase += text.length;
    }
  })();
}

async function init() {
  initTheme();
  await loadApps();
  await loadSceneMeta();

  if (!APPS.length) {
    if (libraryEl) {
      libraryEl.innerHTML = `<div class="empty-state">
        <strong>没有加载到应用</strong>
        <span>请确认项目根目录下有 apps/&lt;id&gt;/app.js，然后刷新页面并确认 npm start 已重启。</span>
      </div>`;
    }
    toast('没有加载到应用，请检查项目根目录的 apps/ 文件夹', 'error');
    return;
  }

  const visible = visibleApps();
  if (!visible.some((app) => app.id === state.selectedId)) {
    state.selectedId = visible[0]?.id || APPS[0].id;
  }

  renderFilters();
  renderLibrary();
  renderComposer();
  initHero();
  initTextPreview();
  initTextEditor();
  initDevice();
  initMaskControls();
  initScaleFillControls();
  initDeviceGuide();
  initShortcuts();
  initParamsDialog();
  flashApi = initFlasher({ toast });
  initSerialMonitor({ toast });
  framePerf = initFramePerf({ device, toast });

  $('#appSearch')?.addEventListener('input', (event) => {
    state.query = event.target.value;
    renderLibrary();
  });

  $('#pushBtn')?.addEventListener('click', () => pushApp(selectedApp()));
  $('#tutorialTrigger')?.addEventListener('click', () => tutorial.open());
  $('#diyTrigger')?.addEventListener('click', () => diy.open());
  $('#paramsPushBtn')?.addEventListener('click', pushCurrentFromParams);

  initIntroTypewriter();

  // Optional hash navigation should not fight sticky layout.
  if (location.hash === '#composer') {
    setTimeout(() => $('#composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }
}

init().catch((err) => {
  console.error(err);
  toast(`初始化失败：${err.message || err}`, 'error');
});
