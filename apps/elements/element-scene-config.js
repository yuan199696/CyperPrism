/**
 * 单元素 DIY 场景 → 首页场景调参适配。
 *
 * 当用户把一个新元素（橡皮泥鱼群 / 粒子时钟 / 音乐频谱环 / 雪夜堆雪人）单独做成场景并上架，
 * 首页该场景的调参面板会追加元素自己的全部配置；改动会写回 custom spec 供
 * 网页预览 / 模拟器使用，并在推送时编码成 elemCfg CSV，设备端元素函数通过
 * element_scene_cfg.h 的全局覆盖读取（无需重新生成/编译场景）。
 *
 * 只处理「恰好一个可配置元素」的场景；含多个可配置元素的复杂场景保持各自
 * 生成时的默认配置（蝴蝶场景由 butterfly-scene.js 单独处理）。
 */
import { parseCustomSpec, serializeCustomSpec, parseCustomBackground } from '../_kit.js';
import {
  DEFAULTS as CLAY_FISH_DEFAULTS,
  CONTROLS as CLAY_FISH_CONTROLS,
  CFG_LEN as CLAY_FISH_CFG_LEN,
  configValues as clayFishConfigValues,
} from './creatures/clay-fish.js';
import {
  DEFAULTS as CLOCK_DEFAULTS,
  CONTROLS as CLOCK_CONTROLS,
  CFG_LEN as CLOCK_CFG_LEN,
  configValues as clockConfigValues,
} from './effects/particle-clock.js';
import {
  DEFAULTS as RING_DEFAULTS,
  CONTROLS as RING_CONTROLS,
  CFG_LEN as RING_CFG_LEN,
  configValues as ringConfigValues,
} from './effects/music-ring.js';
import {
  DEFAULTS as SNOWFALL_DEFAULTS,
  CONTROLS as SNOWFALL_CONTROLS,
  CFG_LEN as SNOWFALL_CFG_LEN,
  configValues as snowfallConfigValues,
} from './effects/snowfall.js';
import {
  DEFAULTS as AUTUMN_TREE_DEFAULTS,
  CONTROLS as AUTUMN_TREE_CONTROLS,
  CFG_LEN as AUTUMN_TREE_CFG_LEN,
  configValues as autumnTreeConfigValues,
} from './effects/autumn-tree.js';
import {
  DEFAULTS as KEYBOARD_TYPING_DEFAULTS,
  CONTROLS as KEYBOARD_TYPING_CONTROLS,
  CFG_LEN as KEYBOARD_TYPING_CFG_LEN,
  configValues as keyboardTypingConfigValues,
} from './effects/keyboard-typing.js';

const DESCRIPTORS = {
  20: {
    id: 1,
    name: 'clay-fish',
    defaults: CLAY_FISH_DEFAULTS,
    controls: CLAY_FISH_CONTROLS,
    len: CLAY_FISH_CFG_LEN,
    configValues: clayFishConfigValues,
  },
  21: {
    id: 2,
    name: 'particle-clock',
    defaults: CLOCK_DEFAULTS,
    controls: CLOCK_CONTROLS,
    len: CLOCK_CFG_LEN,
    configValues: clockConfigValues,
  },
  22: {
    id: 3,
    name: 'music-ring',
    defaults: RING_DEFAULTS,
    controls: RING_CONTROLS,
    len: RING_CFG_LEN,
    configValues: ringConfigValues,
  },
  23: {
    id: 4,
    name: 'snowfall',
    defaults: SNOWFALL_DEFAULTS,
    controls: SNOWFALL_CONTROLS,
    len: SNOWFALL_CFG_LEN,
    configValues: snowfallConfigValues,
  },
  24: {
    id: 5,
    name: 'autumn-tree',
    defaults: AUTUMN_TREE_DEFAULTS,
    controls: AUTUMN_TREE_CONTROLS,
    len: AUTUMN_TREE_CFG_LEN,
    configValues: autumnTreeConfigValues,
  },
  25: {
    id: 6,
    name: 'keyboard-typing',
    defaults: KEYBOARD_TYPING_DEFAULTS,
    controls: KEYBOARD_TYPING_CONTROLS,
    len: KEYBOARD_TYPING_CFG_LEN,
    configValues: keyboardTypingConfigValues,
  },
};

const CONFIGURABLE_SHAPES = new Set([19, 20, 21, 22, 23, 24, 25]);

function configOfElement(shape, src) {
  const desc = DESCRIPTORS[shape];
  const out = {};
  if (!desc || !src || typeof src !== 'object') return out;
  for (const key of Object.keys(desc.defaults)) {
    const value = src[key];
    if (value !== undefined && ['number', 'string', 'boolean'].includes(typeof value)) out[key] = value;
  }
  return out;
}

function patchSpecWithConfig(spec, draft, shape) {
  if (typeof spec !== 'string' || !spec) return spec;
  try {
    const bg = parseCustomBackground(spec);
    const els = parseCustomSpec(spec);
    const target = els.find((el) => Number(el.shape) === shape);
    const desc = DESCRIPTORS[shape];
    if (!target || !desc) return spec;
    for (const key of Object.keys(desc.defaults)) {
      if (draft && draft[key] !== undefined) target[key] = draft[key];
    }
    return serializeCustomSpec(els, bg);
  } catch {
    return spec;
  }
}

/** 给单元素（橡皮泥鱼群 / 粒子时钟 / 音乐频谱环）DIY 场景补上元素配置面板。 */
export function augmentElementSceneApp(app) {
  if (!app || app.__elementSceneAugmented) return app;
  app.__elementSceneAugmented = true;
  const defaults = app.defaults || {};
  if (typeof defaults.custom !== 'string' || !defaults.custom) return app;
  let els;
  try { els = parseCustomSpec(defaults.custom); } catch { return app; }
  // 只要场景里出现音频律动频谱环，首页就要提供「本地音乐 → SD 卡」入口；
  // 元素配置面板仍只对「恰好一个可配置元素」自动补充。
  if (els.some((el) => Number(el.shape) === 22)) app.hasMusicRing = true;
  const configurable = els.filter((el) => CONFIGURABLE_SHAPES.has(Number(el.shape)));
  // 只有恰好一个可配置元素；且形状 19（蝴蝶）由 butterfly-scene.js 处理。
  if (configurable.length !== 1) return app;
  const target = configurable[0];
  const shape = Number(target.shape);
  const desc = DESCRIPTORS[shape];
  if (!desc) return app;

  const fromSpec = configOfElement(shape, target);
  const mergedDefaults = { ...desc.defaults, ...fromSpec, ...defaults };
  app.defaults = mergedDefaults;
  // 首页弹窗用 toggle，DIY 字段用 check；同一份声明在这里转换。
  const sceneControls = (desc.controls || []).map((control) => (
    control.type === 'check' ? { ...control, type: 'toggle' } : control
  ));
  app.controls = [...(app.controls || []), ...sceneControls];
  app.elementScene = true;
  app.elementSceneKind = desc.id;
  app.elementSceneShape = shape;

  const original = app.createScene;
  if (typeof original !== 'function') return app;
  app.createScene = function createElementScene(ctx, initial) {
    const seed = { ...mergedDefaults, ...(initial || {}) };
    seed.custom = patchSpecWithConfig(seed.custom, seed, shape);
    const instance = original.call(this, ctx, seed);
    if (!instance || typeof instance.setParams !== 'function') return instance;
    return {
      ...instance,
      setParams(next) {
        const merged = { ...seed, ...(next || {}) };
        merged.custom = patchSpecWithConfig(merged.custom, merged, shape);
        instance.setParams({ ...(next || {}), custom: merged.custom });
      },
    };
  };
  return app;
}

/** buildPayload 使用：根据场景对应的元素类型把 draft 编码成设备 elemCfg CSV。 */
export function elementScenePayload(kind, draft) {
  const desc = Object.values(DESCRIPTORS).find((item) => item.id === Number(kind));
  if (!desc) return null;
  let values = [];
  try { values = desc.configValues(draft || {}); } catch { values = []; }
  values = values.slice(0, desc.len).map((v) => Number(v));
  if (values.length !== desc.len || values.some((v) => !Number.isFinite(v))) return null;
  return {
    elemKind: desc.id,
    elemCfg: values.map((v) => (Number.isInteger(v) ? String(v) : v.toFixed(3))).join(','),
  };
}

export function elementSceneConfigInfo() {
  return Object.values(DESCRIPTORS).map((desc) => ({ id: desc.id, name: desc.name, len: desc.len }));
}
