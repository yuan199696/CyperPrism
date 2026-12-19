/**
 * Application catalog loader.
 *
 * Each scene app lives in `apps/<app-id>/<sceneUid>.js` and default-exports
 * its metadata plus a `createScene` factory. Non-scene apps may use `app.js`.
 * The Node server exposes `GET /api/apps` (directory scan) and serves the
 * folder at `/apps/...`, so adding or removing an app folder is enough — no
 * core file edits.
 */
import { augmentButterflyApp } from '/apps/elements/creatures/butterfly-scene.js';
import { augmentElementSceneApp } from '/apps/elements/element-scene-config.js';

export const PALETTE = [
  '#26F7FF',
  '#8CFF5A',
  '#FFC14D',
  '#FF2D95',
  '#9B7BFF',
  '#EAF7FF',
];

const common = [
  { key: 'fps', label: '渲染帧率', min: 1, max: 30, step: 1, suffix: ' fps' },
  { key: 'brightness', label: '悬空亮度', min: 10, max: 100, step: 1, suffix: '%' },
];

/** Filled by loadApps(); mutated in place so existing imports stay valid. */
export const APPS = [];

let loading = null;

export function loadApps() {
  if (loading) return loading;
  loading = (async () => {
    let list = [];
    try {
      const res = await fetch('/api/apps', { cache: 'no-store' });
      const data = await res.json();
      list = Array.isArray(data.apps) ? data.apps : [];
    } catch (err) {
      console.error('[apps] 无法读取应用列表', err);
      return APPS;
    }

    const loaded = [];
    for (const item of list) {
      if (!item || !item.url) continue;
      try {
        const mod = await import(item.url);
        const app = mod?.default;
        if (!app || !app.id || typeof app.createScene !== 'function') {
          console.warn(`[apps] ${item.id || item.url} 缺少 id / createScene，已跳过`);
          continue;
        }
        // 单蝴蝶自定义场景：补上首页调参控件，并把 draft 配置写回 custom spec。
        augmentButterflyApp(app);
        // 单元素 DIY 场景（橡皮泥鱼群 / 粒子时钟 / 音乐频谱环）：同样补全员配置。
        augmentElementSceneApp(app);
        loaded.push(app);
      } catch (err) {
        console.warn(`[apps] ${item.id || item.url} 加载失败`, err);
      }
    }

    loaded.sort((a, b) => {
      const ao = Number.isFinite(a.order) ? a.order : 999;
      const bo = Number.isFinite(b.order) ? b.order : 999;
      if (ao !== bo) return ao - bo;
      return String(a.name || a.id).localeCompare(String(b.name || b.id));
    });

    APPS.length = 0;
    APPS.push(...loaded);
    return APPS;
  })();
  return loading;
}

export function appForType(type) {
  return APPS.find((app) => app.type === type) || null;
}

export function reloadApps() {
  loading = null;
  return loadApps();
}

export function controlsFor(app) {
  const own = app.controls || [];
  const keys = new Set(own.map((c) => c.key));
  return [...own, ...common.filter((c) => !keys.has(c.key))];
}

export const FILTERS = [
  { id: 'all', label: '全部' },
  { id: '3D', label: '3D' },
  { id: 'motion', label: '动态' },
  { id: 'text', label: '文字' },
  { id: 'system', label: '系统' },
  { id: 'mine', label: '我的' },
];

/** 开发板标签：场景应用文件里用 boards: ['esp8266', ...] 声明适配的板子 */
export const BOARD_TAGS = [
  { id: 'esp8266', label: 'ESP8266' },
  { id: 'esp32', label: 'ESP32' },
  { id: 'esp32s3', label: 'ESP32-S3' },
];

/** 未声明 boards 的应用（如旧版 DIY 应用）视为全平台可用 */
export function boardsFor(app) {
  const list = Array.isArray(app?.boards) ? app.boards : [];
  return list.length ? list : BOARD_TAGS.map((tag) => tag.id);
}

export function boardsFilterId(id) {
  return `board:${id}`;
}
