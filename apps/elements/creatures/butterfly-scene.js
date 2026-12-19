/**
 * 呼吸蝴蝶 · 首页场景参数与自定义场景适配。
 *
 * 首页「呼吸蝴蝶」以及任何只含一只蝴蝶元素的 DIY 场景，共用元素面板里的
 * 51 项配置（11 项动画/粒子 + 8 部件 × 5 项）以及「蝴蝶大小」几何参数。这里提供：
 *   - BUTTERFLY_CONFIG_CONTROLS：首页调参面板的控件声明（与元素面板同源）；
 *   - augmentButterflyApp()：给单蝴蝶的自定义场景应用补上同一套配置。
 *     不改写磁盘上的场景文件；只在首页运行时：
 *       · defaults 从场景 spec 的扩展参数读取；
 *       · createScene / setParams 把 draft 中的蝴蝶配置写回 custom spec 的
 *         第 20 列（扩展 JSON），网页预览和模拟器实时更新；
 *       · 推送时由 app.js 组装 99 项 bflyCfg CSV，设备端以全局覆盖生效。
 */
import { parseCustomSpec, serializeCustomSpec, parseCustomBackground } from '../../_kit.js';
import { BUTTERFLY_DEFAULTS, BUTTERFLY_PARTS } from './butterfly.js';

export const BUTTERFLY_SIZE_MIN = 16;
export const BUTTERFLY_SIZE_MAX = 160;
export const BUTTERFLY_SIZE_DEFAULT = 120;

export function clampButterflySize(value, fallback = BUTTERFLY_SIZE_DEFAULT) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(BUTTERFLY_SIZE_MIN, Math.min(BUTTERFLY_SIZE_MAX, n));
}

export const BUTTERFLY_CONFIG_CONTROLS = [
  { key: 'bflySize', label: '蝴蝶大小', min: BUTTERFLY_SIZE_MIN, max: BUTTERFLY_SIZE_MAX, step: 1 },
  { type: 'group', group: 'bflyAnim', label: '振翅 · 呼吸 · 亮度' },
  { key: 'bflyFlapHz', label: '振翅频率', min: 0.2, max: 3, step: 0.05, suffix: ' Hz', group: 'bflyAnim' },
  { key: 'bflyBreathS', label: '呼吸周期', min: 0.8, max: 12, step: 0.1, suffix: ' s', group: 'bflyAnim' },
  { key: 'bflyAlpha', label: '翅膀透明', min: 0.05, max: 1, step: 0.05, group: 'bflyAnim' },
  { key: 'bflyBright', label: '主体亮度', min: 40, max: 255, step: 1, group: 'bflyAnim' },
  { key: 'bflyHalo', label: '翼缘辉光', type: 'toggle', group: 'bflyAnim' },
  { type: 'group', group: 'bflyParticlesGroup', label: '发光粒子' },
  { key: 'bflyParticles', label: '发光粒子', type: 'toggle', group: 'bflyParticlesGroup' },
  { key: 'bflyPartRate', label: '粒子密度', min: 0, max: 80, step: 1, suffix: ' /s', group: 'bflyParticlesGroup' },
  { key: 'bflyPartLife', label: '粒子寿命', min: 0.2, max: 6, step: 0.1, suffix: ' s', group: 'bflyParticlesGroup' },
  { key: 'bflyPartSize', label: '粒子尺寸', min: 0.4, max: 8, step: 0.05, group: 'bflyParticlesGroup' },
  { key: 'bflyPartSpeed', label: '粒子初速', min: 0, max: 260, step: 1, group: 'bflyParticlesGroup' },
  { key: 'bflyPartGlow', label: '粒子辉光', min: 0, max: 2, step: 0.05, group: 'bflyParticlesGroup' },
  { type: 'group', group: 'bflyPaletteGroup', label: '部件配色 · 单色 / 三停渐变' },
  { type: 'butterfly-palette', key: '__bflyPalette', group: 'bflyPaletteGroup', parts: BUTTERFLY_PARTS },
];

function butterflyFromSpec(spec) {
  try {
    const els = parseCustomSpec(spec);
    const bflies = els.filter((el) => Number(el.shape) === 19);
    // 与新的可配置元素共存时不做单蝴蝶场景适配（避免两套面板同时改同一份 spec）。
    const configurable = els.filter((el) => [19, 20, 21, 22].includes(Number(el.shape)));
    if (bflies.length !== 1 || configurable.length !== 1) return null;
    const src = bflies[0];
    const config = {};
    for (const key of Object.keys(BUTTERFLY_DEFAULTS)) {
      if (src[key] !== undefined) config[key] = src[key];
    }
    return {
      config,
      size: clampButterflySize(src.size, 88),
    };
  } catch {
    return null;
  }
}

/** 把 draft 中的蝴蝶配置与大小写回 custom spec（第 20 列扩展参数 + 第 5 列 size）。 */
export function patchButterflySpec(spec, draft) {
  if (typeof spec !== 'string' || !spec) return spec;
  try {
    const bg = parseCustomBackground(spec);
    const els = parseCustomSpec(spec);
    const bflies = els.filter((el) => Number(el.shape) === 19);
    if (bflies.length !== 1) return spec;
    const target = bflies[0];
    for (const key of Object.keys(BUTTERFLY_DEFAULTS)) {
      if (draft && draft[key] !== undefined) target[key] = draft[key];
    }
    if (draft && draft.bflySize !== undefined) {
      target.size = clampButterflySize(draft.bflySize, Number(target.size) || 88);
    }
    return serializeCustomSpec(els, bg);
  } catch {
    return spec;
  }
}

/**
 * 给只含一只蝴蝶元素的 DIY 自定义场景补上首页调参能力。
 * 内置「呼吸蝴蝶」已在应用文件里声明 butterflyScene / controls，不走此函数。
 */
export function augmentButterflyApp(app) {
  if (!app || app.__bflySceneAugmented) return app;
  app.__bflySceneAugmented = true;
  const defaults = app.defaults || {};
  if (typeof defaults.custom !== 'string' || !defaults.custom) return app;
  const fromSpec = butterflyFromSpec(defaults.custom);
  if (!fromSpec) return app;
  const mergedDefaults = {
    bflySize: fromSpec.size,
    ...BUTTERFLY_DEFAULTS,
    ...fromSpec.config,
    ...defaults,
  };
  app.defaults = mergedDefaults;
  app.controls = [...(app.controls || []), ...BUTTERFLY_CONFIG_CONTROLS];
  app.butterflyScene = true;

  const original = app.createScene;
  if (typeof original !== 'function') return app;
  app.createScene = function createButterflyScene(ctx, initial) {
    const seed = { ...mergedDefaults, ...(initial || {}) };
    seed.custom = patchButterflySpec(seed.custom, seed);
    const instance = original.call(this, ctx, seed);
    if (!instance || typeof instance.setParams !== 'function') return instance;
    return {
      ...instance,
      setParams(next) {
        const merged = { ...seed, ...(next || {}) };
        merged.custom = patchButterflySpec(merged.custom, merged);
        instance.setParams({ ...(next || {}), custom: merged.custom });
      },
    };
  };
  return app;
}
