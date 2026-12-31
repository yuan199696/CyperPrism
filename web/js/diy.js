/**
 * DIY scene studio: compose visual elements, preview live, generate a C++ scene,
 * publish it to the firmware registry, and optionally publish a matching app card.
 */

import { controlsFor } from './catalog.js';
import { ELEMENT_BY_KIND, FISH_PACKS, fishPackFor } from '/apps/elements/index.js';
import {
  analyzeImport,
  buildPaletteGroups,
  defaultImportCategory,
  exportPackage,
  importPackage,
  listAllElements,
  listCategoryPaths,
  listTrashElements,
  moveElementToTrash,
  purgeAllElements,
  purgeElement,
  readPackage,
  readPackageSources,
  resolveCategoryInput,
  restoreAllElements,
  restoreElement,
} from './element-library.js';
import {
  drawCustom,
  parseCustomSpec,
  parseCustomBackground,
  preloadCustomRuntime,
  refreshCustomRuntimeCache,
  serializeCustomSpec,
} from '/apps/_kit.js';
import { runtimeParamDefaults } from './element-runtime.js';
import { openElementStudio } from './element-studio.js';
import { openAiCreative } from './ai-creative.js';
import { BUTTERFLY_DEFAULTS, BUTTERFLY_PARTS, butterflyConfigValues } from '/apps/elements/creatures/butterfly.js';
import {
  DEFAULTS as CLAY_FISH_DEFAULTS,
  CONTROLS as CLAY_FISH_CONTROLS,
  configValues as clayFishConfigValues,
} from '/apps/elements/creatures/clay-fish.js';
import {
  DEFAULTS as PARTICLE_CLOCK_DEFAULTS,
  CONTROLS as PARTICLE_CLOCK_CONTROLS,
  configValues as particleClockConfigValues,
} from '/apps/elements/effects/particle-clock.js';
import {
  DEFAULTS as MUSIC_RING_DEFAULTS,
  CONTROLS as MUSIC_RING_CONTROLS,
  configValues as musicRingConfigValues,
} from '/apps/elements/effects/music-ring.js';
import {
  DEFAULTS as SNOWFALL_DEFAULTS,
  CONTROLS as SNOWFALL_CONTROLS,
  configValues as snowfallConfigValues,
} from '/apps/elements/effects/snowfall.js';
import {
  DEFAULTS as AUTUMN_TREE_DEFAULTS,
  CONTROLS as AUTUMN_TREE_CONTROLS,
  configValues as autumnTreeConfigValues,
} from '/apps/elements/effects/autumn-tree.js';
import {
  DEFAULTS as KEYBOARD_TYPING_DEFAULTS,
  CONTROLS as KEYBOARD_TYPING_CONTROLS,
  configValues as keyboardTypingConfigValues,
} from '/apps/elements/effects/keyboard-typing.js';

const CUSTOM_PRESET = '@bg,#000000,#000000;0,0,160,160,10,0,1.00,0.00,1,0;1,2,160,160,44,1,1.20,0.00,1,0;4,0,160,160,72,0,0.80,0.00,10,0;3,3,160,160,12,2,1.40,0.00,1,0';

function bflySummary(el) {
  const flapRaw = Number(el?.bflyFlapHz ?? BUTTERFLY_DEFAULTS.bflyFlapHz);
  const flap = Number.isFinite(flapRaw) ? flapRaw : 1.05;
  const particlesOn = el?.bflyParticles === undefined ? true : Number(el.bflyParticles) !== 0;
  return particlesOn ? `${flap.toFixed(2)}Hz · 96 粒子池` : `${flap.toFixed(2)}Hz · 无粒子`;
}

/** 蝴蝶元素 -> C++ 扁平 float 配置由 butterfly.js 的 butterflyConfigValues 统一提供。 */

const SCENE_UIDS = {
  aquarium: 'SCENEEeMxo8uE5y2P4hBG',
  rain: 'SCENEdegiidFCIYCfbiAC',
  starfield: 'SCENEjTm4iEQPVMTQ57AL',
  rings: 'SCENEScLpaeMPzXljojqD',
  clock: 'SCENEGeFKdm82VvdUw6mv',
  bitmap: 'SCENE6C51xGadLFrGw9uM',
  lissajous: 'SCENEVAKL0sWuPHNaMN3V',
  snow: 'SCENErv3MPfBj2phg18gn',
  linefish: 'SCENEl24HEbzIIXvDOKob',
  butterfly: 'SCENEBflyHoloFull2026',
};

const BUILTIN_SCENES = [
  { id: SCENE_UIDS.aquarium, sceneId: 'aquarium', name: '深海鱼缸' },
  { id: SCENE_UIDS.rain, sceneId: 'rain', name: '数据雨' },
  { id: SCENE_UIDS.starfield, sceneId: 'starfield', name: '曲速星场' },
  { id: SCENE_UIDS.rings, sceneId: 'rings', name: '脉冲环' },
  { id: SCENE_UIDS.clock, sceneId: 'clock', name: '轨道时钟' },
  { id: SCENE_UIDS.lissajous, sceneId: 'lissajous', name: '光绘利萨茹' },
  { id: SCENE_UIDS.snow, sceneId: 'snow', name: '冬雪' },
  { id: SCENE_UIDS.linefish, sceneId: 'linefish', name: '线条鱼' },
  { id: SCENE_UIDS.butterfly, sceneId: 'butterfly', name: '呼吸蝴蝶' },
];

const SCENE_SPEC_KEY = 'cyberprism.diy.sceneSpecs';
const SCENE_CATEGORIES = ['动态', '几何', '时间', '实验'];

function loadSceneSpecs() {
  try {
    const raw = JSON.parse(localStorage.getItem(SCENE_SPEC_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveSceneSpecs(map) {
  try {
    localStorage.setItem(SCENE_SPEC_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

const SHAPE_OPTIONS = [
  { value: 0, label: '圆点' },
  { value: 1, label: '圆环' },
  { value: 2, label: '横线' },
  { value: 3, label: '十字' },
  { value: 4, label: '粒子环' },
];

const ICON_WRAP = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

const ELEMENT_ICONS = {
  0: ICON_WRAP('<circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none"></circle>'),
  1: ICON_WRAP('<circle cx="12" cy="12" r="6"></circle>'),
  2: ICON_WRAP('<path d="M4 12h16"></path>'),
  3: ICON_WRAP('<path d="M4 12h16M12 4v16"></path>'),
  4: ICON_WRAP('<circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none"></circle><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"></circle>'),
  5: ICON_WRAP('<path d="M19 12c0 2-2.4 4-5.5 4S8 14 8 12s2.4-4 5.5-4S19 10 19 12Z"></path><path d="M8 12 4 8v8Z"></path><circle cx="16.4" cy="10.6" r=".8" fill="currentColor" stroke="none"></circle>'),
  6: ICON_WRAP('<circle cx="9" cy="14" r="3"></circle><circle cx="16" cy="9" r="1.8"></circle><circle cx="17" cy="16" r="1"></circle>'),
  7: ICON_WRAP('<path d="M7 20c0-5 2-9 5-12M12 20c0-4 2-7 4-9M10 20c-2-3-3-6-3-9"></path>'),
  8: ICON_WRAP('<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6.5 6.5 10 10M14 14l3.5 3.5M17.5 6.5 14 10M10 14l-3.5 3.5"></path>'),
  9: ICON_WRAP('<path d="M17.5 15.5A7 7 0 0 1 8.5 6.5a7 7 0 1 0 9 9Z"></path>'),
  10: ICON_WRAP('<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"></path>'),
  11: ICON_WRAP('<path d="M7 4v7M12 8v7M17 5v8M9 16l-2 4M14 16l-2 4M19 16l-2 4"></path>'),
  12: ICON_WRAP('<path d="M2.5 19 8 11l3 4 4-6 6.5 10Z"></path>'),
  13: ICON_WRAP('<path d="M12 3 7 11h3l-3 5h10l-3-5h3Z"></path><path d="M12 16v4"></path>'),
  14: ICON_WRAP('<path d="M4 11 12 4l8 7"></path><path d="M6 10v9h12v-9"></path><path d="M10 19v-5h4v5"></path>'),
  15: ICON_WRAP('<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"></circle><circle cx="12" cy="12" r="6" opacity=".55"></circle><circle cx="12" cy="12" r="9" opacity=".25"></circle>'),
  16: ICON_WRAP('<path d="M4 15c3-8 6 8 9 0s4-6 7 1"></path>'),
  17: ICON_WRAP('<path d="M5 12a7 7 0 0 1 14 0Z"></path><path d="M8 12c0 3 1 5 2 8M12 12v9M16 12c0 3-1 5-2 8"></path>'),
  18: ICON_WRAP('<circle cx="12" cy="12" r="7"></circle><path d="M12 3v2M12 19v2M3 12h2M19 12h2M6.2 6.2l1.4 1.4M16.4 16.4l1.4 1.4M17.8 6.2l-1.4 1.4M7.6 16.4l-1.4 1.4"></path>'),
  19: ICON_WRAP('<path d="M12 12c-1.5-4.8-5-7.4-8.2-5.7S2 14.2 12 12c-4.8 1.7-6.9 6.9-3.2 8.4 2.4 1 5.1-1.8 3.2-8.4Z"></path><path d="M12 12c1.5-4.8 5-7.4 8.2-5.7S22 14.2 12 12c4.8 1.7 6.9 6.9 3.2 8.4-2.4 1-5.1-1.8-3.2-8.4Z"></path><path d="M12 11v9M10.5 7.5 9 5M13.5 7.5 15 5"></path>'),
  20: ICON_WRAP('<path d="M20 12c0 2.3-2.5 4.2-5.6 4.2-1.3 0-2.4-.3-3.3-.8L5 17l1.8-3.1C6.2 13 6 12.3 6 11.6 6 9.4 9.3 7 13 7c3.7 0 7 2.2 7 5Z"></path><circle cx="16.5" cy="10.8" r=".8" fill="currentColor" stroke="none"></circle><path d="M20 6.5v2M19 7.5h2"></path>'),
  21: ICON_WRAP('<rect x="3" y="5" width="18" height="14" rx="4"></rect><path d="M8 9v6M8 12h2M12 9v6M12 12h2M16 9v6M16 12h2"></path>'),
  22: ICON_WRAP('<circle cx="12" cy="12" r="5.2"></circle><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"></circle><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"></path>'),
  23: ICON_WRAP('<circle cx="12" cy="6.3" r="2.7"></circle><path d="M9.4 8.8c-2 1.1-3.3 3.4-3.3 5.4 0 2.7 2.7 4.3 5.9 4.3s5.9-1.6 5.9-4.3c0-2-1.3-4.3-3.3-5.4"></path><path d="M4.2 8.8 7 10.4M19.8 8.8 17 10.4M10.7 5.6h2.6M11 4.1h2"></path><circle cx="11" cy="5.9" r=".45" fill="currentColor" stroke="none"></circle><circle cx="13" cy="5.9" r=".45" fill="currentColor" stroke="none"></circle><path d="M14.7 6.7 15.8 6.5M12 11.3v.02M12 13.8v.02"></path>'),
  24: ICON_WRAP('<path d="M12 21v-7M12 14c-2.4-.2-4.1-1.1-5.3-2.9M12 16c2.3-.1 4.1-.9 5.4-2.4M12 10.5c-2-.6-3.5-2.2-3.8-4.5M12 10.5c2-.6 3.5-2.2 3.8-4.5"></path><path d="M12 4.2c1.9 1.1 3.2 2.8 3.4 5.1-2.1 1.1-4 1.1-6.8 0 .2-2.3 1.5-4 3.4-5.1Z"></path><path d="M8.9 17.8c2.4 1.3 5 1.3 7.5 0"></path>'),
  25: ICON_WRAP('<rect x="2.5" y="5.5" width="19" height="13" rx="3"></rect><path d="M6.2 9h.1M9.6 9h.1M13 9h.1M16.4 9h.1M6.2 12.3h.1M9.6 12.3h.1M13 12.3h.1M16.4 12.3h.1M8 15.6h8"></path>'),
};

let ELEMENT_GROUPS = buildPaletteGroups();

const ELEMENT_INFO = new Map([
  [0, { name: '圆点', hint: '实心圆点' }],
  [1, { name: '圆环', hint: '空心圆环' }],
  [2, { name: '横线', hint: '水平线段' }],
  [3, { name: '十字', hint: '十字标记' }],
  [4, { name: '粒子环', hint: '脉冲环场景的扩散环与扫描粒子' }],
  [5, { name: '鱼', hint: '霓虹鱼，可吃小鱼' }],
  [6, { name: '气泡', hint: '从底部升起' }],
  [7, { name: '水草', hint: '深海鱼缸场景的分段海草' }],
  [8, { name: '星星', hint: '冬雪场景的像素星点' }],
  [9, { name: '月亮', hint: '月亮 / 柔和光球' }],
  [10, { name: '雪花', hint: '冬雪场景的三层飘雪' }],
  [11, { name: '数据雨', hint: '数据雨场景的下坠数据块' }],
  [12, { name: '山脊', hint: '冬雪场景的远山与近山雪脊' }],
  [13, { name: '松树', hint: '冬雪场景的雪顶松树' }],
  [14, { name: '小屋', hint: '冬雪场景的暖窗小屋' }],
  [15, { name: '光晕', hint: '柔和径向光斑' }],
  [16, { name: '光绘', hint: '利萨茹曲线' }],
  [17, { name: '水母', hint: '半透明伞盖与触须' }],
  [18, { name: '刻度环', hint: '脉冲环场景的旋转刻度环' }],
  [19, { name: '蝴蝶', hint: '呼吸振翅 · 半透明全息薄膜蝴蝶' }],
  [20, { name: '橡皮泥鱼群', hint: '圆胖分件软陶鱼群 · 四槽多巴胺配色' }],
  [21, { name: '彩色粒子时钟', hint: '5×7 糖果珠子点阵 · 跳字炸成粒子' }],
  [22, { name: '音频律动频谱环', hint: '64 条放射频谱光条 · 歌词 / 进度 · 模拟音乐' }],
  [23, { name: '雪夜堆雪人', hint: '真实飘雪 · 搞怪雪人 · 6 款帽子/表情 · 按键 / IMU 互动' }],
  [24, { name: '秋日落叶树', hint: '枫树 / 银杏 / 梧桐 / 白桦 · 随机落叶 · 摇一摇 / 倾斜互动' }],
  [25, { name: '键盘打字', hint: '实时键盘输入 · 字号/配色/粒子消散 · 5 种打字音效' }],
]);

const ADD_KINDS = [...ELEMENT_INFO.keys()].map((value) => ({ value, label: ELEMENT_INFO.get(value).name }));

const FISH_PACK_OPTIONS = FISH_PACKS.map((pack, index) => ({ value: index, label: pack.label }));
const LINE_FISH_PACK_INDEX = FISH_PACKS.findIndex((pack) => pack.style === 1);
const SPECIES_OPTIONS = FISH_PACKS.filter((pack) => pack.style === 0).map((pack) => ({
  value: pack.species,
  label: pack.label,
}));

function fishPackOf(el) {
  if (Number(el.style) === 1) return LINE_FISH_PACK_INDEX >= 0 ? LINE_FISH_PACK_INDEX : 0;
  return Math.min(3, Math.max(0, Number(el.species) || 0));
}

function fishPackLabel(el) {
  return FISH_PACKS[fishPackOf(el)]?.label || '小丑鱼';
}

function elementDisplayName(el) {
  if (el.label) return el.label;
  if (Number(el.shape) === 5) return fishPackLabel(el);
  return ELEMENT_INFO.get(Number(el.shape))?.name || '元素';
}

const MOTION_OPTIONS = [
  { value: 0, label: '静止' },
  { value: 1, label: '环绕' },
  { value: 2, label: '呼吸' },
  { value: 3, label: '漂浮' },
];

const COLOR_OPTIONS = [
  { value: 0, label: '主色' },
  { value: 1, label: '辅色' },
  { value: 2, label: '白色' },
];

function defaultElement(kind) {
  const value = Number(kind) || 0;
  const base = {
    shape: value,
    motion: 1,
    x: 160,
    y: 160,
    size: 44,
    color: 0,
    speed: 1,
    phase: 0,
    count: 1,
    trail: 0,
    species: 0,
    eat: 0,
    random: 0,
  };
  switch (value) {
    case 4:
      return { ...base, size: 72, count: 9, speed: 0.8, motion: 0 };
    case 5:
      return { ...base, size: 10, count: 3, motion: 0, style: 0 };
    case 6:
      return { ...base, x: 120, y: 300, size: 9, count: 7, motion: 3, speed: 0.8 };
    case 7:
      return { ...base, x: 90, y: 310, size: 110, count: 5, color: 1, motion: 0 };
    case 8:
      return { ...base, size: 18, count: 3, motion: 0 };
    case 9:
      return { ...base, x: 225, y: 78, size: 26, color: 2, motion: 0 };
    case 10:
      return { ...base, size: 5, count: 32, speed: 1.2, motion: 3 };
    case 11:
      return { ...base, size: 14, count: 18, speed: 1.6, motion: 3 };
    case 12:
      return { ...base, y: 300, size: 95, count: 6, color: 1, motion: 0 };
    case 13:
      return { ...base, x: 80, y: 310, size: 46, count: 3, color: 1, motion: 0 };
    case 14:
      return { ...base, x: 230, y: 300, size: 30, color: 1, motion: 0 };
    case 15:
      return { ...base, size: 40, speed: 0.8, motion: 2 };
    case 16:
      return { ...base, size: 70, count: 2, speed: 1, motion: 0 };
    case 17:
      return { ...base, x: 140, y: 130, size: 28, count: 6, color: 1, motion: 0 };
    case 18:
      return { ...base, size: 70, count: 48, speed: 0.7, motion: 0 };
    case 19:
      return { ...base, x: 160, y: 158, size: 88, count: 64, speed: 1, motion: 0, ...BUTTERFLY_DEFAULTS };
    case 20:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...CLAY_FISH_DEFAULTS };
    case 21:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...PARTICLE_CLOCK_DEFAULTS };
    case 22:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...MUSIC_RING_DEFAULTS };
    case 23:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...SNOWFALL_DEFAULTS };
    case 24:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...AUTUMN_TREE_DEFAULTS };
    case 25:
      return { ...base, x: 160, y: 160, size: 160, motion: 0, speed: 1, ...KEYBOARD_TYPING_DEFAULTS };
    default:
      return base;
  }
}

const numField = (key, label, min, max, step = 1) => ({ key, label, type: 'number', min, max, step });
const selectField = (key, label, options) => ({ key, label, type: 'select', options });
const checkField = (key, label) => ({ key, label, type: 'check' });
const colorField = (key, label, fallback = '#26F7FF') => ({ key, label, type: 'color', fallback });

/** 只有 style=1 的鱼元素是线条鱼，线条鱼专属参数只对它生效。 */
function isLineFishElement(el) {
  return Number(el?.shape) === 5 && Number(el?.style) === 1;
}

/** 读取元素关联的动态运行时契约（导入元素记录里保存）。 */
function customRuntimeFor(el) {
  if (el?.customRuntime?.dynamic) return el.customRuntime;
  if (!el?.uid) return null;
  const record = listAllElements().find((item) => item.uid === el.uid);
  const runtime = record?.runtime;
  if (!runtime?.dynamic) return null;
  return {
    ...runtime,
    jsUrl: record.jsUrl || runtime.jsUrl || '',
    cppFile: record.cppFile || runtime.cppFile || '',
  };
}

function runtimeFieldsFor(runtime) {
  return (runtime.params || []).map((param) => {
    const label = param.label || param.key;
    const ui = param.ui || {};
    const extra = {
      control: ui.control,
      width: ui.width,
      accent: ui.accent,
      unit: ui.unit,
      help: ui.help,
    };
    if (param.type === 'color') return { ...colorField(param.key, label, param.default || '#26F7FF'), ...extra };
    if (param.type === 'select') return { ...selectField(param.key, label, param.options || []), ...extra };
    if (param.type === 'checkbox') return { ...checkField(param.key, label), ...extra };
    if (param.type === 'text') return { key: param.key, label, type: 'text', fallback: param.default || '', ...extra };
    return {
      ...numField(param.key, label, param.min ?? 0, param.max ?? 999, param.step ?? 1),
      default: param.default,
      ...extra,
    };
  });
}

/** 每种元素只暴露真正有用的参数，保持编辑区紧凑。 */
function fieldsFor(el) {
  const kind = Number(el.shape) || 0;
  const customRuntime = customRuntimeFor(el);
  if (customRuntime?.dynamic) return runtimeFieldsFor(customRuntime);
  const color = selectField('color', '颜色', COLOR_OPTIONS);
  const x = numField('x', 'X', 0, 319);
  const y = numField('y', 'Y', 0, 319);
  const size = numField('size', '大小', 1, 160);
  const speed = numField('speed', '速度', 0.1, 3, 0.1);
  const phase = numField('phase', '相位', 0, 6.3, 0.1);
  const count = numField('count', '数量', 1, 32);
  if (kind <= 4) {
    return [
      selectField('shape', '形状', SHAPE_OPTIONS),
      selectField('motion', '运动', MOTION_OPTIONS),
      color,
      numField('size', '大小', 1, 120),
      x,
      y,
      speed,
      phase,
      numField('count', '数量', 1, 16),
      numField('trail', '拖尾', 0, 100, 5),
    ];
  }
  if (kind === 5) {
    if (isLineFishElement(el)) {
      const lineMode = el.lineMode === 'solid' ? 'solid' : 'gradient';
      const fixedLineFishIndex = LINE_FISH_PACK_INDEX >= 0 ? LINE_FISH_PACK_INDEX : 4;
      return [
        {
          ...selectField('species', '鱼种（固定）', [{
            value: fixedLineFishIndex,
            label: FISH_PACKS[fixedLineFishIndex]?.label || '线条鱼',
          }]),
          disabled: true,
        },
        selectField('lineMode', '线色模式', [{ value: 'solid', label: '单色' }, { value: 'gradient', label: '渐变' }]),
        colorField('lineColorA', lineMode === 'gradient' ? '头部颜色' : '线色', '#26F7FF'),
        ...(lineMode === 'gradient' ? [colorField('lineColorB', '尾部颜色', '#FF2D95')] : []),
        checkField('randomSize', '随机大小'),
        checkField('random', '随机游动'),
        selectField('phase', '方向', [{ value: 0, label: '向右' }, { value: 3.15, label: '向左' }]),
        numField('y', '高度 Y', 0, 319),
        numField('size', el.randomSize ? '基础大小' : '大小', 4, 80),
        numField('speed', '游速', 0.2, 3, 0.1),
      ];
    }
    return [
      selectField('species', '鱼种（元素包）', FISH_PACK_OPTIONS),
      checkField('random', '随机游动'),
      selectField('phase', '方向', [{ value: 0, label: '向右' }, { value: 3.15, label: '向左' }]),
      numField('y', '高度 Y', 0, 319),
      numField('size', '大小', 4, 80),
      numField('speed', '游速', 0.2, 3, 0.1),
    ];
  }
  if (kind >= 20 && kind <= 25) {
    const controls = kind === 20
      ? CLAY_FISH_CONTROLS
      : (kind === 21 ? PARTICLE_CLOCK_CONTROLS
        : (kind === 22 ? MUSIC_RING_CONTROLS
          : (kind === 23 ? SNOWFALL_CONTROLS
            : (kind === 24 ? AUTUMN_TREE_CONTROLS : KEYBOARD_TYPING_CONTROLS))));
    // 复用共享控件声明（group 头 → DIY 的 section 头，由 elementFieldMarkup 适配）。
    return [
      { type: 'section', label: '位置与大小', width: 'full' },
      x, y, numField('size', '元素范围', 16, 160),
      ...controls.map((field) => (field.type === 'group' ? { ...field, type: 'section' } : field)),
    ];
  }
  if (kind === 19) {
    const section = (label) => ({ type: 'section', label, width: 'full' });
    const withUnit = (field, unit) => ({ ...field, unit });
    return [
      section('位置与动画'),
      x, y, numField('size', '大小', 16, 160), speed, phase,
      section('振翅 · 呼吸 · 亮度'),
      withUnit(numField('bflyFlapHz', '振翅频率', 0.2, 3, 0.05), 'Hz'),
      withUnit(numField('bflyBreathS', '呼吸周期', 0.8, 12, 0.1), 's'),
      numField('bflyAlpha', '翅膀透明', 0.05, 1, 0.05),
      numField('bflyBright', '亮度', 40, 255, 1),
      { ...checkField('bflyHalo', '翼缘辉光'), control: 'switch' },
      section('发光粒子'),
      { ...checkField('bflyParticles', '发光粒子'), control: 'switch' },
      withUnit(numField('bflyPartRate', '粒子密度', 0, 80, 1), '/s'),
      withUnit(numField('bflyPartLife', '粒子寿命', 0.2, 6, 0.1), 's'),
      numField('bflyPartSize', '粒子尺寸', 0.4, 8, 0.05),
      numField('bflyPartSpeed', '粒子初速', 0, 260, 1),
      numField('bflyPartGlow', '粒子辉光', 0, 2, 0.05),
      section('部件配色 · 单色 / 三停渐变'),
      { type: 'butterfly-palette', key: '__butterflyPalette', width: 'full' },
    ];
  }
  const map = {
    6: [color, numField('x', 'X', 0, 319), numField('size', '大小', 2, 40), count, speed, phase],
    7: [color, numField('x', 'X', 0, 319), numField('y', '底部 Y', 0, 319), numField('size', '高度', 8, 160), numField('count', '叶片数', 1, 8), speed, phase],
    8: [color, x, y, numField('size', '大小', 2, 60), phase],
    9: [color, x, y, numField('size', '半径', 4, 100), phase],
    10: [color, numField('x', 'X', 0, 319), numField('size', '大小', 2, 20), numField('count', '数量', 4, 120), speed, phase],
    11: [color, numField('x', 'X', 0, 319), numField('size', '长度', 4, 60), numField('count', '列数', 1, 20), speed, phase],
    12: [color, numField('y', '地平线 Y', 0, 319), numField('size', '高度', 10, 200), numField('count', '山峰数', 1, 12), phase],
    13: [color, numField('x', 'X', 0, 319), numField('y', '底部 Y', 0, 319), numField('size', '大小', 10, 100), numField('count', '棵数', 1, 8), phase],
    14: [color, numField('x', 'X', 0, 319), numField('y', '底部 Y', 0, 319), numField('size', '大小', 8, 80), phase],
    15: [color, x, y, numField('size', '半径', 4, 120), speed, phase],
    16: [color, x, y, numField('size', '振幅', 10, 160), numField('count', '频率', 1, 8), speed, phase],
    17: [color, x, y, numField('size', '大小', 6, 80), numField('count', '触须数', 3, 12), speed, phase],
    18: [color, x, y, numField('size', '半径', 10, 160), numField('count', '刻度数', 3, 64), speed, phase],
  };
  return map[kind] || [color, x, y, size, speed, phase];
}

const ICONS = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.2 4.2L19 7"></path></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 21 20H3L12 3.5Z"></path><path d="M12 9v5M12 17h.01"></path></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 7v6M12 17h.01"></path><circle cx="12" cy="12" r="9"></circle></svg>',
  bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"></path><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.4.9 1 .9 1.7V17h5.2v-1.4c0-.7.3-1.3.9-1.7A6 6 0 0 0 12 3Z"></path></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"></path></svg>',
};

const q = (value) => JSON.stringify(String(value ?? ''));

const SCENE_UID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function makeSceneUid() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  let value = 'SCENE';
  for (let i = 0; i < bytes.length; i += 1) value += SCENE_UID_ALPHABET[bytes[i] % SCENE_UID_ALPHABET.length];
  return value;
}

/** 场景源文件名固定为 <sceneUid>.cpp。 */
function sceneSourceFileName(sceneUid) {
  return `${sceneUid}.cpp`;
}

/** DIY 应用的内部 ID 必须全局唯一，使用 sceneUid 的小写形式。 */
function appIdForSceneUid(sceneUid) {
  return `diy-${String(sceneUid || '').toLowerCase()}`.slice(0, 32);
}

function sceneUidBase(sceneUid) {
  return `Scene${String(sceneUid || '')}`;
}

function customTemplateFor(meta) {
  return `/**
 * ${meta.name} — 自定义 DIY 场景（type = custom）
 * ================================================
 * 固件里的 custom 场景会用一组“图元”把画面画到真实屏幕上。
 * 图元描述保存在 defaults.custom，格式：
 *   @bg,#RRGGBB,#RRGGBB;shape,motion,x,y,size,color,speed,phase,count,trail;...
 *   （#RRGGBB 为任意背景色；top=bottom 表示单色，不同表示渐变。旧场景的 0/1/2 索引仍兼容）
 *
 * 这里的 JS 只负责网页预览 / 应用卡片 / 棱镜模拟器；
 * 真机由固件同名的 custom 场景执行。改图元请回到 DIY 的
 * “DIY 场景”子标签，重新生成模板即可。
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: ${q(meta.id)},
  order: 50,
  type: 'custom',
  name: ${q(meta.name)},
  en: ${q(meta.en)},
  category: ${q(meta.category)},
  badge: 'DIY',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"></circle><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"></path></svg>',
  tagline: ${q(meta.tagline)},

  defaults: {
    fps: ${Number(meta.fps) || 16},
    brightness: 100,
    fg: ${q(meta.fg)},
    accent: ${q(meta.accent)},
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,
    // 图元：shape(0点/1环/2线/3十字/4粒子环) motion(0静/1环绕/2呼吸/3漂浮)
    // x y size color(0主色/1辅色/2白) speed phase count trail
    custom: ${q(meta.custom || CUSTOM_PRESET)},
  },

  controls: [
    { key: 'speed', label: '动画速度', min: 0.2, max: 3, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    return {
      draw(now) {
        drawCustom(ctx, p.custom, now, {
          fg: p.fg,
          accent: p.accent,
          speed: p.speed,
          brightness: p.brightness,
        });
      },
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};
`;
}

function sceneAppTemplateFor(meta, spec, elementEntries = [], sceneUid = '') {
  const used = Array.isArray(elementEntries) ? elementEntries : [];
  const safeSceneUid = /^SCENE[A-Za-z0-9]{16}$/.test(String(sceneUid || meta.sceneUid || ''))
    ? String(sceneUid || meta.sceneUid)
    : '';
  const safeComment = (value) => String(value || '').replace(/[\r\n*]/g, ' ').slice(0, 80);
  const elementLines = used.length
    ? used.map((item) => ` *   - ${safeComment(item.name)}: ${item.uid}`).join('\n')
    : ' *   - 无';
  const elementIds = JSON.stringify(used.map((item) => item.uid));
  const sceneFile = meta.sceneFile || sceneSourceFileName(meta.deviceType || safeSceneUid);
  return `/**
 * ${meta.name} — 网页预览（DIY 场景：${meta.deviceType}）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/${sceneFile}。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：${safeSceneUid}
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
${elementLines}
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: ${q(meta.id)},
  order: 50,
  type: ${q(meta.deviceType)},
  sceneType: 'custom',
  sceneUid: ${q(safeSceneUid)},
  sceneId: ${q(meta.sceneId || '')},
  elementIds: ${elementIds},
  name: ${q(meta.name)},
  en: ${q(meta.en)},
  category: ${q(meta.category)},
  badge: ${q(meta.sceneId || 'DIY')},
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"></circle><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"></path></svg>',
  tagline: ${q(meta.tagline)},

  defaults: {
    fps: ${Number(meta.fps) || 16},
    brightness: 100,
    fg: ${q(meta.fg)},
    accent: ${q(meta.accent)},
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,
    custom: ${q(spec)},
  },

  controls: [
    { key: 'speed', label: '动画速度', min: 0.2, max: 3, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    return {
      draw(now) {
        drawCustom(ctx, p.custom, now, {
          fg: p.fg,
          accent: p.accent,
          speed: p.speed,
          brightness: p.brightness,
        });
      },
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};
`;
}

function templateFor(meta) {
  if (meta.sceneSpec) return sceneAppTemplateFor(meta, meta.sceneSpec, [], meta.sceneUid || '');
  if (meta.deviceType === 'custom') return customTemplateFor(meta);
  const isText = meta.deviceType === 'text';
  const textDefaults = isText
    ? `
    text: 'CYBER\\nPRISM',
    font: 'Orbitron',
    size: 64,
    tracking: 0.04,
    glow: 18,
    mirror: true,`
    : '';
  return `/**
 * ${meta.name} — CyberPrism DIY 应用
 * =====================================
 * 这是一个 ES 模块，默认导出一个“应用对象”。管理界面、应用卡片、
 * 屏幕与棱镜模拟器都会调用这里的 createScene 来绘制 320×320 画面。
 *
 * 步骤提示：
 * 1. 改 id / name / defaults / controls；
 * 2. 在 createScene 的 draw() 里写你的画面；
 * 3. 点击“校验并预览”，确认没问题后一键发布。
 *
 * 注意：真正上传到开发板时，运行的是固件里的 C++ 场景（type 决定），
 * 这里的 JS 只负责网页预览和模拟器效果。
 */

// 共享工具：W/H = 320、TAU、clamp、rgba、base、hud 等
import { W, H, TAU, clamp, rgba, base, hud } from '/apps/_kit.js';

export default {
  // 应用唯一 id：小写字母 / 数字 / - / _，发布后就是 apps/<id>/ 目录
  id: ${q(meta.id)},
  // 排序，数字越小越靠前
  order: 50,
  // 开发板固件支持的场景类型：aquarium / rain / starfield / rings / clock / text
  type: ${q(meta.deviceType)},
  name: ${q(meta.name)},
  en: ${q(meta.en)},
  // 场景库筛选分类：可自定义，内置 motion / text / system
  category: ${q(meta.category)},
  badge: 'DIY',
  // 侧栏和卡片上显示的小图标，可以换成任意 SVG 字符串
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"></circle><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"></path></svg>',
  tagline: ${q(meta.tagline)},

  // 首次打开时的参数；也是“上传到开发板”后保存到 Flash 的参数
  defaults: {
    fps: ${Number(meta.fps) || 16},
    brightness: 100,
    fg: ${q(meta.fg)},
    accent: ${q(meta.accent)},
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,${textDefaults}
  },

  // 右侧参数面板里的滑块；fps 和 brightness 会自动补上
  controls: [
    { key: 'speed', label: '动画速度', min: 0.2, max: 3, step: 0.1, suffix: '×' },
  ],

  /**
   * createScene 会在 320×320 的 Canvas 2D context 上调用。
   * 必须返回 { draw(now, dt), setParams(next) }。
   *   now  — 毫秒时间戳
   *   dt   — 距上一帧的毫秒数
   *   next — 新的参数对象（来自滑块）
   */
  createScene(ctx, initial) {
    let p = { ...initial };

    function draw(now, dt) {
      const t = now / 1000;
      base(ctx); // 先用深色铺满整屏（黑底是悬浮效果的关键）

      // ===================== 从这里开始写你的画面 =====================
      const cx = W / 2;
      const cy = H / 2;
      const spin = t * 0.8 * p.speed;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 * p.speed);

      // 中心呼吸光晕
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 150);
      glow.addColorStop(0, rgba(p.fg, 0.26));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 三圈轨道 + 旋转的点
      for (let i = 0; i < 3; i++) {
        const r = 52 + pulse * 18 + i * 18;
        const angle = spin + (i * TAU) / 3;

        ctx.strokeStyle = rgba(p.accent, 0.22);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TAU);
        ctx.stroke();

        const x = cx + Math.cos(angle) * r;
        const y = cy + Math.sin(angle) * r;
        ctx.fillStyle = p.fg;
        ctx.beginPath();
        ctx.arc(x, y, 4 + i * 1.6, 0, TAU);
        ctx.fill();
      }

      // 中心十字
      ctx.strokeStyle = rgba(p.accent, 0.65);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - 13, cy); ctx.lineTo(cx + 13, cy);
      ctx.moveTo(cx, cy - 13); ctx.lineTo(cx, cy + 13);
      ctx.stroke();
      // ===================== 你的画面到这里结束 =====================

      hud(ctx, rgba(p.fg, 0.2)); // 四角装饰线，不需要可以删掉
    }

    return {
      draw,
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};
`;
}

const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function api(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  }).then(async (res) => {
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = { ok: false, error: `HTTP ${res.status}` };
    }
    if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  });
}

export function createDiy({ onPush, toast, onFlashScene, onScenePublished, onLibraryChanged } = {}) {
  const overlay = document.getElementById('diyOverlay');
  if (!overlay) return { open() {}, close() {}, isOpen: () => false };

  const body = document.getElementById('diyBody');
  const footNote = document.getElementById('diyFootNote');
  const backBtn = document.getElementById('diyBack');
  const nextBtn = document.getElementById('diyNext');
  const closeBtn = document.getElementById('diyClose');
  const stepEls = Array.from(document.querySelectorAll('#diySteps .diy-step'));

  const state = {
    step: 0,
    meta: {
      id: 'my-app',
      name: '我的应用',
      en: 'My App',
      category: 'motion',
      deviceType: SCENE_UIDS.rain,
      tagline: '我自己的悬浮场景',
      fg: '#26F7FF',
      accent: '#FF2D95',
      fps: 16,
      custom: CUSTOM_PRESET,
    },
    code: '',
    app: null,
    params: {},
    checks: [],
    conflict: false,
    published: false,
    publishing: false,
    pushing: false,
    scene: null,
    raf: 0,
    lastFrame: 0,
    boardTab: 'info',
    scenes: [],
    sceneIds: [],
    sceneDraftId: 'my-scene',
    sceneDraftName: '我的场景',
    sceneUid: makeSceneUid(),
    sceneCategory: '动态',
    sceneCategories: ['动态'],
    sceneCode: '',
    scenePublishing: false,
    scenePublished: '',
    sceneFlashDone: false,
    sceneAppId: '',
    sceneEditOriginalId: '',
    sceneEditOriginalUid: '',
    publishApp: true,
    publishFlash: true,
    openEl: -1,
    sceneSpecs: loadSceneSpecs(),
    customElements: parseCustomSpec(CUSTOM_PRESET),
    customBg: parseCustomBackground(CUSTOM_PRESET),
    boardRaf: 0,
    boardLast: 0,
    canvasSel: -1,
    canvasHover: -1,
    canvasHovering: false,
    drag: null,
    editing: false,
    editLoaded: false,
  };

  const $ = (sel, root = body) => root.querySelector(sel);
  const $$ = (sel, root = body) => Array.from(root.querySelectorAll(sel));

  /* ------------------------------- chrome ---------------------------------- */

  function updateSteps() {
    stepEls.forEach((el, i) => {
      el.classList.toggle('is-active', i === state.step);
      el.classList.toggle('is-done', i < state.step);
    });
  }

  function updateFooter() {
    const footPublish = document.getElementById('diyPublishSceneFoot');
    if (footPublish) {
      footPublish.hidden = false;
      footPublish.disabled = state.scenePublishing;
    }
    footNote.textContent = state.sceneAppId
      ? '已发布并上架首页场景库；重新烧录固件后即可推送。'
      : '拼装元素后发布，会写入固件并自动上架首页场景库；重新烧录固件后即可推送。';
  }

  function stopPreview() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.scene = null;
  }

  function setStep(step) {
    if (step === state.step) return;
    if (step !== 2) stopPreview();
    if (step !== 0) stopBoardPreview();
    state.step = step;
    render();
  }

  function render() {
    renderInfo();
    updateFooter();
    body.scrollTop = 0;
  }

  /* -------------------------------- step 1 --------------------------------- */

  /* --------------------------- 画布拖拽 / 选中 --------------------------- */

  function boardCanvasPoint(canvas, event) {
    const rect = canvas.getBoundingClientRect();
    const sx = rect.width ? 320 / rect.width : 1;
    const sy = rect.height ? 320 / rect.height : 1;
    return {
      x: Math.max(0, Math.min(319, (event.clientX - rect.left) * sx)),
      y: Math.max(0, Math.min(319, (event.clientY - rect.top) * sy)),
    };
  }

  function elementAnchor(el) {
    const kind = Number(el.shape) || 0;
    const size = Math.max(4, Number(el.size) || 10);
    if (kind === 5) {
      return { x: 160, y: Number(el.y) || 160, r: Math.max(30, size * 2.4), movableX: false, movableY: true, axis: 'h' };
    }
    if (kind === 6 || kind === 10 || kind === 11) {
      return { x: Number(el.x) || 160, y: 160, r: Math.max(24, size * 2), movableX: true, movableY: false, axis: 'v' };
    }
    if (kind === 12) {
      return { x: 160, y: Number(el.y) || 300, r: Math.max(30, size), movableX: false, movableY: true, axis: 'h' };
    }
    return {
      x: Number(el.x) || 160,
      y: Number(el.y) || 160,
      r: Math.max(14, Math.min(90, size * 0.8)),
      movableX: true,
      movableY: true,
      axis: 'box',
    };
  }

  function hitBoardElement(px, py) {
    for (let i = state.customElements.length - 1; i >= 0; i -= 1) {
      const a = elementAnchor(state.customElements[i]);
      if (a.axis === 'h') {
        if (Math.abs(py - a.y) <= a.r) return i;
      } else if (a.axis === 'v') {
        if (Math.abs(px - a.x) <= a.r) return i;
      } else if (Math.hypot(px - a.x, py - a.y) <= a.r) {
        return i;
      }
    }
    return -1;
  }

  function drawBoardOverlay(ctx) {
    const list = state.customElements;
    if (!list.length) return;
    const showAnchors = state.canvasHovering || Boolean(state.drag);
    if (showAnchors) {
      ctx.save();
      for (let i = 0; i < list.length; i += 1) {
        if (i === state.canvasSel) continue;
        const a = elementAnchor(list[i]);
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x - 3, a.y);
        ctx.lineTo(a.x + 3, a.y);
        ctx.moveTo(a.x, a.y - 3);
        ctx.lineTo(a.x, a.y + 3);
        ctx.stroke();
      }
      ctx.restore();
    }
    const idx = Number.isInteger(state.canvasSel) ? state.canvasSel : -1;
    if (idx < 0 || idx >= list.length) return;
    const el = list[idx];
    const a = elementAnchor(el);
    const label = elementDisplayName(el);
    ctx.save();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(38,247,255,0.95)';
    ctx.fillStyle = 'rgba(38,247,255,0.95)';
    ctx.setLineDash([5, 4]);
    if (a.axis === 'h') {
      ctx.beginPath();
      ctx.moveTo(8, a.y);
      ctx.lineTo(312, a.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(160, a.y, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (a.axis === 'v') {
      ctx.beginPath();
      ctx.moveTo(a.x, 8);
      ctx.lineTo(a.x, 312);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(a.x, 160, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeRect(a.x - a.r, a.y - a.r, a.r * 2, a.r * 2);
      ctx.setLineDash([]);
      for (const [hx, hy] of [
        [a.x - a.r, a.y - a.r],
        [a.x + a.r, a.y - a.r],
        [a.x - a.r, a.y + a.r],
        [a.x + a.r, a.y + a.r],
      ]) {
        ctx.fillRect(hx - 2.5, hy - 2.5, 5, 5);
      }
    }
    ctx.setLineDash([]);
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const text = `${label} 拖动定位`;
    const tw = ctx.measureText(text).width;
    ctx.fillRect(8, 8, tw + 10, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(text, 13, 18.5);
    ctx.restore();
  }

  let dragCodeRaf = 0;
  let sizeCommitTimer = 0;

  function scheduleBoardCodeRefresh() {
    if (dragCodeRaf) return;
    dragCodeRaf = requestAnimationFrame(() => {
      dragCodeRaf = 0;
      refreshSceneCode();
    });
  }

  function syncSelectedInputs() {
    const row = $('#diyElements [data-index="' + state.canvasSel + '"]');
    if (!row) return;
    const el = state.customElements[state.canvasSel];
    for (const key of ['x', 'y', 'size']) {
      const input = row.querySelector(`[data-key="${key}"]`);
      if (input && el[key] !== undefined) input.value = el[key];
    }
  }

  function bindBoardCanvas(canvas) {
    if (!canvas || canvas.dataset.diyCanvasBound) return;
    canvas.dataset.diyCanvasBound = '1';

    canvas.addEventListener('pointerdown', (event) => {
      canvas.focus?.({ preventScroll: true });
      const point = boardCanvasPoint(canvas, event);
      const idx = hitBoardElement(point.x, point.y);
      if (idx < 0) {
        state.canvasSel = -1;
        renderElementList();
        return;
      }
      state.canvasSel = idx;
      state.openEl = idx;
      renderElementList();
      const anchor = elementAnchor(state.customElements[idx]);
      state.drag = { index: idx, dx: point.x - anchor.x, dy: point.y - anchor.y };
      canvas.setPointerCapture?.(event.pointerId);
      canvas.style.cursor = 'grabbing';
      event.preventDefault();
    });

    canvas.addEventListener('pointermove', (event) => {
      const point = boardCanvasPoint(canvas, event);
      if (state.drag && state.customElements[state.drag.index]) {
        const el = state.customElements[state.drag.index];
        const anchor = elementAnchor(el);
        let nx = anchor.movableX ? Math.round(point.x - state.drag.dx) : el.x;
        let ny = anchor.movableY ? Math.round(point.y - state.drag.dy) : el.y;
        if (anchor.movableX) {
          nx = Math.max(0, Math.min(319, nx));
          if (Math.abs(nx - 160) <= 5) nx = 160;
          el.x = nx;
        }
        if (anchor.movableY) {
          ny = Math.max(0, Math.min(319, ny));
          if (Math.abs(ny - 160) <= 5) ny = 160;
          el.y = ny;
        }
        syncSelectedInputs();
        scheduleBoardCodeRefresh();
        event.preventDefault();
        return;
      }
      const hover = hitBoardElement(point.x, point.y);
      state.canvasHover = hover;
      canvas.style.cursor = hover >= 0 ? 'grab' : 'default';
    });

    const endDrag = () => {
      if (!state.drag) return;
      state.drag = null;
      renderElementList();
      refreshSceneCode();
      canvas.style.cursor = 'grab';
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerenter', () => {
      state.canvasHovering = true;
    });
    canvas.addEventListener('pointerleave', () => {
      state.canvasHovering = false;
      state.canvasHover = -1;
      canvas.style.cursor = 'default';
    });

    canvas.addEventListener('wheel', (event) => {
      if (!Number.isInteger(state.canvasSel) || !state.customElements[state.canvasSel]) return;
      const el = state.customElements[state.canvasSel];
      const kind = Number(el.shape) || 0;
      const delta = event.deltaY > 0 ? -2 : 2;
      const max = kind === 5 ? 80 : 160;
      el.size = Math.max(2, Math.min(max, Math.round((Number(el.size) || 10) + delta)));
      event.preventDefault();
      syncSelectedInputs();
      scheduleBoardCodeRefresh();
      clearTimeout(sizeCommitTimer);
      sizeCommitTimer = window.setTimeout(() => renderElementList(), 180);
    }, { passive: false });

    canvas.addEventListener('dblclick', (event) => {
      if (!Number.isInteger(state.canvasSel) || !state.customElements[state.canvasSel]) return;
      const el = state.customElements[state.canvasSel];
      const anchor = elementAnchor(el);
      if (anchor.movableX) el.x = 160;
      if (anchor.movableY) el.y = anchor.axis === 'h' && Number(el.shape) === 12 ? 300 : 160;
      renderElementList();
      refreshSceneCode();
      event.preventDefault();
    });

    canvas.addEventListener('keydown', (event) => {
      const el = state.customElements[state.canvasSel];
      if (!el) return;
      const step = event.shiftKey ? 10 : 2;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const anchor = elementAnchor(el);
        if (event.key === 'ArrowLeft' && anchor.movableX) el.x = Math.max(0, (Number(el.x) || 0) - step);
        if (event.key === 'ArrowRight' && anchor.movableX) el.x = Math.min(319, (Number(el.x) || 0) + step);
        if (event.key === 'ArrowUp' && anchor.movableY) el.y = Math.max(0, (Number(el.y) || 0) - step);
        if (event.key === 'ArrowDown' && anchor.movableY) el.y = Math.min(319, (Number(el.y) || 0) + step);
        syncSelectedInputs();
        scheduleBoardCodeRefresh();
        event.preventDefault();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        state.customElements.splice(state.canvasSel, 1);
        state.canvasSel = -1;
        state.openEl = -1;
        renderElementList();
        refreshSceneCode();
        event.preventDefault();
      } else if (event.key === 'Escape') {
        state.canvasSel = -1;
        renderElementList();
        event.preventDefault();
      }
    });
  }

  function boardPreviewStart() {
    stopBoardPreview();
    const canvas = $('#diyBoardCanvas');
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    bindBoardCanvas(canvas);
    state.boardLast = 0;
    const loop = (now) => {
      if (!canvas.isConnected) {
        state.boardRaf = 0;
        return;
      }
      state.boardRaf = requestAnimationFrame(loop);
      if (!state.boardLast) state.boardLast = now;
      if (now - state.boardLast < 30) return;
      state.boardLast = now;
      drawCustom(ctx, serializeCustomSpec(state.customElements, state.customBg), now, {
        fg: state.meta.fg,
        accent: state.meta.accent,
        speed: 1,
        brightness: 100,
      });
      drawBoardOverlay(ctx);
    };
    state.boardRaf = requestAnimationFrame(loop);
  }

  function stopBoardPreview() {
    if (state.boardRaf) cancelAnimationFrame(state.boardRaf);
    state.boardRaf = 0;
    state.boardLast = 0;
  }

  const optionList = (list, current) => list
    .map((item) => `<option value="${item.value}"${Number(current) === Number(item.value) ? ' selected' : ''}>${item.label}</option>`)
    .join('');

  function normalizeHexColor(value, fallback = '#000000') {
    const s = String(value || '').trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(s)) return `#${s.toUpperCase()}`;
    if (/^[0-9a-f]{3}$/i.test(s)) return `#${s.split('').map((ch) => ch + ch).join('').toUpperCase()}`;
    return fallback;
  }

  function backgroundColorValue(value, meta) {
    if (typeof value === 'string') return normalizeHexColor(value, meta.fg || '#26F7FF');
    const palette = [meta.fg || '#26F7FF', meta.accent || '#FF2D95', '#FFFFFF'];
    return palette[Math.max(0, Math.min(2, Number(value) || 0))];
  }

  function normalizeBackground(bg, meta) {
    if (!bg) return null;
    const top = backgroundColorValue(bg.top, meta);
    const bottom = backgroundColorValue(bg.bottom, meta);
    return {
      mode: top.toLowerCase() === bottom.toLowerCase() ? 'solid' : 'gradient',
      top,
      bottom,
    };
  }

  function elementFieldMarkup(field, el) {
    if (field.type === 'section' || field.type === 'group') {
      return `<div class="diy-el-section">${esc(field.label)}</div>`;
    }
    if (field.type === 'butterfly-palette') {
      const rows = BUTTERFLY_PARTS.map((part) => {
        const prefix = part.field;
        const mode = Number(el[`${prefix}Mode`] ?? part.defaultMode) === 1 ? 1 : 0;
        let axis = Number(el[`${prefix}Axis`] ?? part.defaultAxis);
        if (!part.axes.some((item) => item.value === axis)) axis = part.defaultAxis;
        const modeOptions = [
          { value: 0, label: '单色' },
          { value: 1, label: '渐变' },
        ].map((option) => `<option value="${option.value}"${mode === option.value ? ' selected' : ''}>${option.label}</option>`).join('');
        const axisOptions = part.axes
          .map((option) => `<option value="${option.value}"${axis === option.value ? ' selected' : ''}>${esc(option.label)}</option>`)
          .join('');
        const fixedAxis = part.axes.length <= 1;
        const colors = [0, 1, 2].map((index) => {
          const value = normalizeHexColor(el[`${prefix}C${index}`], part.colors[index]);
          return `<input type="color" data-key="${prefix}C${index}" value="${esc(value)}" aria-label="${esc(part.label)}颜色 ${index + 1}" title="${esc(part.label)}颜色 ${index + 1}">`;
        }).join('');
        return `<div class="diy-bfly-part${mode === 0 ? ' is-solid' : ''}" data-bfly-part="${esc(part.key)}">
          <span class="diy-bfly-part-name">${esc(part.label)}</span>
          <select class="diy-bfly-mode" data-key="${prefix}Mode" aria-label="${esc(part.label)}模式">${modeOptions}</select>
          <span class="diy-bfly-colors">${colors}</span>
          <select class="diy-bfly-axis" data-key="${prefix}Axis" data-fixed="${fixedAxis ? '1' : '0'}" aria-label="${esc(part.label)}渐变轴"${fixedAxis || mode === 0 ? ' disabled' : ''}${fixedAxis ? ' title="触角固定从根到尖"' : ''}>${axisOptions}</select>
        </div>`;
      }).join('');
      return `<div class="diy-bfly-palette" data-bfly-palette>
        <div class="diy-bfly-palette-head"><span>部件</span><span>模式</span><span>颜色</span><span>渐变轴</span></div>
        ${rows}
      </div>`;
    }
    const classes = ['diy-el-field'];
    if (field.width === 'full') classes.push('is-full');
    if (field.control) classes.push(`is-${field.control}`);
    if (field.type === 'check') classes.push('is-check');
    const style = field.accent ? ` style="--field-accent:${esc(field.accent)}"` : '';
    const help = field.help ? `<small class="diy-field-help">${esc(field.help)}</small>` : '';
    const unit = field.unit ? `<em class="diy-field-unit">${esc(field.unit)}</em>` : '';
    const open = `<label class="${classes.join(' ')}"${style}>`;
    if (field.type === 'check') {
      const switchMarkup = field.control === 'switch' ? '<i class="diy-switch-track" aria-hidden="true"></i>' : '';
      return `${open}<input type="checkbox" data-key="${field.key}"${el[field.key] ? ' checked' : ''}><span class="diy-el-check-label">${esc(field.label)}</span>${switchMarkup}${help}</label>`;
    }
    if (field.type === 'color') {
      const value = normalizeHexColor(el[field.key], field.fallback || '#26F7FF');
      return `${open}<span>${esc(field.label)}</span><input type="color" data-key="${field.key}" value="${value}">${help}</label>`;
    }
    if (field.type === 'select') {
      const current = field.key === 'species' && Number(el.shape) === 5 ? fishPackOf(el) : el[field.key];
      return `${open}<span>${esc(field.label)}</span><select data-key="${field.key}"${field.disabled ? ' disabled title="线条鱼固定为线条鱼，不能切换其它鱼种"' : ''}>${field.options
        .map((opt) => {
          const numeric = !(typeof opt.value === 'string' && Number.isNaN(Number(opt.value)));
          const selected = numeric ? Number(current) === Number(opt.value) : String(current ?? '') === String(opt.value);
          return `<option value="${opt.value}"${selected ? ' selected' : ''}>${opt.label}</option>`;
        })
        .join('')}</select>${help}</label>`;
    }
    if (field.type === 'text') {
      if (field.control === 'textarea') {
        return `${open}<span>${esc(field.label)}</span><textarea data-key="${field.key}">${esc(el[field.key] ?? field.fallback ?? '')}</textarea>${help}</label>`;
      }
      return `${open}<span>${esc(field.label)}</span><input type="text" data-key="${field.key}" value="${esc(el[field.key] ?? field.fallback ?? '')}">${help}</label>`;
    }
    const value = el[field.key] ?? field.default ?? '';
    if (field.control === 'slider') {
      return `${open}<span class="diy-field-slider-label"><b>${esc(field.label)}</b><em data-value-for="${field.key}">${esc(String(value))}${unit}</em></span><input type="range" data-key="${field.key}" min="${field.min}" max="${field.max}" step="${field.step || 1}" value="${value}">${help}</label>`;
    }
    return `${open}<span>${esc(field.label)}</span><input type="number" data-key="${field.key}" min="${field.min}" max="${field.max}" step="${field.step || 1}" value="${value}">${unit}${help}</label>`;
  }

  function runtimeDisplay(runtime) {
    return runtime?.display && typeof runtime.display === 'object' ? runtime.display : null;
  }

  function renderSummaryTemplate(template, el) {
    return String(template || '').replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, key) => {
      const value = el?.[key];
      return value === undefined || value === null ? '' : String(value);
    }).trim();
  }

  function elementSummary(el) {
    const kind = Number(el.shape) || 0;
    const customRuntime = customRuntimeFor(el);
    if (customRuntime?.dynamic) {
      const display = runtimeDisplay(customRuntime);
      if (display?.summary) {
        const text = renderSummaryTemplate(display.summary, el);
        if (text) return text;
      }
      const count = Number(el.count) > 1 ? ` ×${el.count}` : '';
      return `自定义元素${count}`;
    }
    if (kind === 5) {
      const lineMode = isLineFishElement(el)
        ? ` · ${el.lineMode === 'solid' ? '单色' : '渐变'}${el.randomSize ? ' · 随机大小' : ''}`
        : '';
      return `${fishPackLabel(el)}${lineMode}${el.random ? ' · 随机游动' : ''}`;
    }
    if (kind === 19) return bflySummary(el);
    if (kind === 20) {
      const count = Math.max(1, Math.min(10, Number(el.cfCount) || 5));
      return `${count} 条 · 橡皮泥鱼群`;
    }
    if (kind === 21) {
      return Number(el.ckRealtime ?? 1) !== 0 ? '系统时间 · 粒子时钟' : '10:24 起走 · 粒子时钟';
    }
    if (kind === 22) {
      const titles = ['夜航鲸', '薄荷汽水', '星尘列车'];
      const idx = Math.max(0, Math.min(2, Math.round(Number(el.mrTrack) || 0)));
      return `${titles[idx]} · 模拟频谱`;
    }
    if (kind === 23) {
      const build = Math.max(0, Math.min(100, Math.round(Number(el.snBuild ?? 100))));
      if (build <= 0) return '空雪地 · 飘雪';
      if (build >= 100) {
        const hats = ['经典礼帽', '针织毛线帽', '圣诞帽', '毛绒护耳帽', '小水桶', '巫师尖帽'];
        const moods = ['经典微笑', '憨憨吐舌', '眨眼搞怪', '惊讶呆萌'];
        const hatOn = Number(el.snHat ?? 1) !== 0;
        const hatIdx = Math.max(0, Math.min(5, Math.round(Number(el.snHatType ?? 1) || 0)));
        const moodIdx = Math.max(0, Math.min(3, Math.round(Number(el.snMood ?? 1) || 0)));
        return `雪人堆好了 · ${hatOn ? hats[hatIdx] : '雪帽'} · ${moods[moodIdx]}`;
      }
      return `堆雪人 ${build}% · 飘雪`;
    }
    if (kind === 24) {
      const species = ['枫树', '银杏', '梧桐', '白桦'];
      const idx = Math.max(0, Math.min(3, Math.round(Number(el.atSpecies) || 0)));
      const leaves = Math.max(20, Math.min(160, Math.round(Number(el.atLeaves) || 70)));
      return `${species[idx]} · ${leaves} 片落叶`;
    }
    if (kind === 25) {
      const fades = ['柔和淡入淡出', '粒子消散', '余烬上浮', '故障溶解'];
      const sounds = ['静音', '机械键盘', '打字机', '气泡轻敲', '电子按键', '木鱼'];
      const f = Math.max(0, Math.min(3, Math.round(Number(el.kbFade) || 0)));
      const s = Math.max(0, Math.min(5, Math.round(Number(el.kbSound) || 0)));
      return `键盘打字 · ${fades[f]} · ${sounds[s]}`;
    }
    const color = COLOR_OPTIONS.find((item) => Number(item.value) === Number(el.color))?.label || '主色';
    const count = Number(el.count) > 1 ? ` ×${el.count}` : '';
    return `${color}${count}`;
  }

  function renderElementList() {
    const wrap = $('#diyElements');
    if (!wrap) return;
    if (!state.customElements.length) {
      wrap.innerHTML = `<div class="diy-elements-empty">还没有元素<br><span>从右侧元素库点击或拖拽到画布</span></div>`;
      const emptyCount = $('#diyElCount');
      if (emptyCount) emptyCount.textContent = '0 个元素';
      return;
    }
    const openIndex = Number.isInteger(state.openEl) ? state.openEl : -1;
    wrap.innerHTML = state.customElements
      .map((el, i) => {
        const kind = Number(el.shape) || 0;
        const displayName = elementDisplayName(el);
        const customRuntime = customRuntimeFor(el);
        const display = runtimeDisplay(customRuntime);
        const icon = display?.icon ? esc(display.icon) : (ELEMENT_ICONS[kind] || ELEMENT_ICONS[0]);
        const cardStyle = display?.accent ? ` style="--el-accent:${esc(display.accent)}"` : '';
        const isOpen = openIndex === i;
        return `<div class="diy-el${isOpen ? ' is-open' : ''}${state.canvasSel === i ? ' is-selected' : ''}" data-index="${i}"${cardStyle}>
          <div class="diy-el-head">
            <span class="diy-el-icon">${icon}</span>
            <button class="diy-el-toggle" type="button" data-toggle="${i}" aria-expanded="${isOpen}">
              <b>${displayName}</b><i>${elementSummary(el)}</i>
            </button>
            <span class="diy-el-actions">
              <button type="button" data-act="up" data-index="${i}" title="上移" aria-label="上移元素 ${i + 1}">↑</button>
              <button type="button" data-act="down" data-index="${i}" title="下移" aria-label="下移元素 ${i + 1}">↓</button>
              <button type="button" data-act="dup" data-index="${i}" title="复制" aria-label="复制元素 ${i + 1}">⧉</button>
              <button type="button" data-act="del" data-index="${i}" title="删除" aria-label="删除元素 ${i + 1}">✕</button>
            </span>
          </div>
          ${isOpen ? `<div class="diy-el-grid">${fieldsFor(el).map((field) => elementFieldMarkup(field, el)).join('')}</div>` : ''}
        </div>`;
      })
      .join('');
    const count = $('#diyElCount');
    if (count) count.textContent = `${state.customElements.length} 个元素`;
  }

  async function loadScenes() {
    try {
      const info = await api('/api/scenes');
      const all = Array.isArray(info.scenes) ? info.scenes : [];
      const list = all.filter((s) => s.sceneId !== 'custom' && s.sceneId !== 'bitmap' && !s.hidden);
      state.scenes = list.length ? list : BUILTIN_SCENES;
    } catch {
      state.scenes = BUILTIN_SCENES;
    }
    state.sceneIds = state.scenes.map((s) => s.id);
    if (!state.sceneIds.includes(state.meta.deviceType)) {
      state.meta.deviceType = state.sceneIds[0] || SCENE_UIDS.aquarium;
    }
  }

  function colorExpr(value) {
    if (typeof value === 'string') {
      const hex = normalizeHexColor(value, '#000000').replace('#', '');
      return `sceneRGB(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)})`;
    }
    if (Number(value) === 1) return 'app.accent';
    if (Number(value) === 2) return 'sceneRGB(255, 255, 255)';
    return 'app.fg';
  }

  /** 场景使用到的元素唯一 ID（JS / C++ 同源）。 */
  function usedElementEntries(elements) {
    const seen = new Map();
    for (const el of elements || []) {
      const shape = Number(el.shape);
      const pack = shape === 5 ? fishPackFor(el) : ELEMENT_BY_KIND.get(shape);
      const uid = el.uid || pack?.uid || '';
      if (!uid || seen.has(uid)) continue;
      const name = el.label || pack?.label || ELEMENT_INFO.get(shape)?.name || `元素 ${shape}`;
      seen.set(uid, name);
    }
    return [...seen.entries()].map(([uid, name]) => ({ uid, name }));
  }

  /** 判断画布上的一个元素实例是否属于刚被删除的元素库元素。 */
  function selectedElementMatches(el, target) {
    const shape = Number(el.shape);
    const targetUid = String(target.uid || '');
    if (el.uid) return Boolean(targetUid) && String(el.uid) === targetUid;
    if (!target.builtin) return false;
    if (shape !== Number(target.kind)) return false;
    if (shape === 5) {
      return (Number(el.style) || 0) === (Number(target.style) || 0)
        && (Number(el.species) || 0) === (Number(target.species) || 0);
    }
    return true;
  }

  /** 元素从元素库删除时，同步从当前场景已选元素中移除。 */
  function removeSelectedElementsFor(target) {
    if (!target || !Array.isArray(state.customElements)) return 0;
    const before = state.customElements.length;
    state.customElements = state.customElements.filter((el) => !selectedElementMatches(el, target));
    const removed = before - state.customElements.length;
    if (!removed) return 0;
    state.openEl = -1;
    state.canvasSel = -1;
    state.canvasHover = -1;
    renderElementList();
    refreshSceneCode();
    return removed;
  }

  function normalizeSceneDraftId(base) {
    const candidate = String(base || 'my-scene').trim().toLowerCase() || 'my-scene';
    return candidate.slice(0, 32);
  }

  function updateSceneIdValidation() {
    const input = $('#diySceneId');
    if (!input) return;
    const id = String(input.value || '').trim().toLowerCase();
    const hint = $('#diySceneIdHint');
    let text = '展示 ID 仅用于卡片显示，可重复';
    let cls = '';
    let invalid = false;
    if (state.sceneEditOriginalId) {
      text = '正在编辑已有场景，展示 ID 不可修改';
      cls = 'is-info';
    } else if (!id) {
      text = '请填写场景展示 ID';
      cls = 'is-error';
      invalid = true;
    } else if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      text = '只能使用小写字母、数字、- 和 _';
      cls = 'is-error';
      invalid = true;
    } else {
      text = '';
      cls = '';
    }
    if (hint) {
      hint.textContent = text;
      hint.hidden = !text;
      hint.className = `diy-field-hint${cls ? ` ${cls}` : ''}`;
    }
    const publish = $('#diyPublishScene');
    if (publish) publish.disabled = invalid || state.scenePublishing;
    const footPublish = document.getElementById('diyPublishSceneFoot');
    if (footPublish) footPublish.disabled = invalid || state.scenePublishing;
  }

  function sceneCppFor(id, name, elements, bg, categories, sceneUid) {
    const safeSceneUid = /^SCENE[A-Za-z0-9]{16}$/.test(String(sceneUid || ''))
      ? String(sceneUid)
      : makeSceneUid();
    const base = sceneUidBase(safeSceneUid);
    const safeName = String(name || id).replace(/[\r\n*]/g, ' ').slice(0, 40) || id;
    const categoryList = (Array.isArray(categories) ? categories : [categories])
      .map((value) => String(value || '').replace(/[\r\n*,，、;；]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 16))
      .filter(Boolean)
      .filter((value, index, list) => list.indexOf(value) === index)
      .slice(0, 3);
    if (!categoryList.length) categoryList.push('动态');
    const safeCategory = categoryList.join(', ');
    const safeComment = (value) => String(value || '').replace(/[\r\n*]/g, ' ').slice(0, 80);
    const usedElements = usedElementEntries(elements);
    const staticCache = elements.length > 0 && elements.every((el) => {
      const runtime = customRuntimeFor(el);
      return Boolean(runtime?.dynamic && runtime.staticDraw === true);
    });
    const spec = serializeCustomSpec(elements, bg);
    const out = [];
    out.push('/**');
    out.push(` * ${safeName} — CyberPrism 自定义场景`);
    out.push(` * @scene-id: ${safeComment(id)}`);
    out.push(` * @scene-name: ${safeName}`);
    out.push(` * @scene-category: ${safeCategory}`);
    out.push(` * @scene-type: custom`);
    out.push(` * @scene-uid: ${safeSceneUid}`);
    if (usedElements.length) {
      out.push(` * @element-ids: ${usedElements.map((item) => item.uid).join('|')}`);
    }
    out.push(` * @scene-spec: ${spec}`);
    out.push(' *');
    if (usedElements.length) {
      out.push(' * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：');
      for (const item of usedElements) out.push(` *   - ${safeComment(item.name)}: ${item.uid}`);
      out.push(' *');
    }
    out.push(' * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。');
    out.push(' *');
    out.push(' * 由 DIY 工作室生成。使用步骤：');
    out.push(` * 1. 文件已保存到 firmware/CyberPrism/src/scenes/${sceneSourceFileName(safeSceneUid)}`);
    out.push(' * 2. registry.cpp 已自动登记，无需手写场景清单');
    out.push(' * 3. 重新编译并烧录固件');
    out.push(' * 4. 重新烧录后，可在首页场景库直接推送这个场景');
    out.push(' *');
    out.push(' * 可直接调用的绘制函数（都在 scene_gfx.h 中声明，自动处理镜像与亮度）：');
    out.push(' *   sceneRGB(r, g, b)                    把 0-255 的 RGB 转成屏幕颜色（RGB565）');
    out.push(' *   sceneClear(color)                    用纯色铺满整屏，通常每帧开头调用');
    out.push(' *   scenePixel(x, y, color)              画一个像素');
    out.push(' *   sceneLine(x1, y1, x2, y2, color)     画直线');
    out.push(' *   sceneRect(x, y, w, h, color)         画实心矩形');
    out.push(' *   sceneCircle(x, y, r, color)          画实心圆');
    out.push(' *   sceneRing(x, y, r, color)            画空心圆环');
    out.push(' *   sceneTri(x1,y1, x2,y2, x3,y3, color) 画实心三角形');
    out.push(' *   sceneMix(colorA, colorB, t)          按比例 t(0~1) 混合两种颜色');
    out.push(' *   sceneDim(color)                      手动应用全局亮度（绘制函数已自动处理）');
    out.push(' *   sceneRnd32() / sceneRndf() / sceneRndi(lo, hi)  随机数');
    out.push(' *');
    out.push(' * 可读取的全局状态：');
    out.push(' *   app.fg / app.accent / app.bg   主色 / 辅色 / 背景色（RGB565）');
    out.push(' *   app.speed                      速度倍率（0.2~3.0）');
    out.push(' *   app.brightness                 亮度（10~100）');
    out.push(' *   SCR_W / SCR_H                  屏幕宽高（默认 320×320）');
    out.push(' *');
    out.push(' * 可以直接修改下面的数值或绘制逻辑，再重新编译。');
    out.push(' */');
    out.push('');
    out.push('#include "../../scenes.h"');
    out.push('#include "scene_gfx.h"');
    out.push('#include "scene_elements.h"');
    const customIncludes = [];
    for (const element of elements || []) {
      const runtime = element?.customRuntime;
      if (!runtime?.dynamic || !runtime.cppFile) continue;
      const cppFile = String(runtime.cppFile).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!/\.h$/i.test(cppFile) || cppFile.split('/').some((part) => part === '..' || part === '.' || part === '')) continue;
      if (!customIncludes.includes(cppFile)) customIncludes.push(cppFile);
    }
    for (const cppFile of customIncludes) out.push(`#include "elements/${cppFile}"`);
    out.push('#include <math.h>');
    out.push('');
    out.push(`#define SCENE_UID "${safeSceneUid}"`);
    out.push('');
    if (staticCache) {
      out.push('static bool sceneStaticReady = false;');
      out.push('static uint8_t sceneStaticBrightness = 0;');
      out.push('');
    }
    out.push('// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。');
    out.push(`void enter${base}() {`);
    out.push('  sceneClear(sceneRGB(0, 0, 0));');
    if (staticCache) out.push('  sceneStaticReady = false;');
    out.push('}');
    out.push('');
    out.push('/**');
    out.push(' * 每帧调用一次（由固件按 app.fps 调度）。');
    out.push(' * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。');
    out.push(' */');
    out.push(`void render${base}(uint32_t now, uint32_t dt) {`);
    if (staticCache) {
      out.push('  if (sceneStaticReady && sceneStaticBrightness == app.brightness) return;');
    }
    out.push('  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt');
    out.push('  float t = now / 1000.0f * app.speed;');
    out.push('');
    if (bg) {
      const topColor = colorExpr(bg.top);
      const bottomColor = colorExpr(bg.bottom);
      const solid = String(bg.mode || '') === 'solid' || String(bg.top).toLowerCase() === String(bg.bottom).toLowerCase();
      if (solid) {
        out.push('  // 单色背景（自动压暗，避免抢主体）');
        out.push(`  sceneClear(sceneMix(${topColor}, sceneRGB(0, 0, 0), 0.78f));`);
      } else {
        out.push('  // 渐变背景（自动压暗，避免抢主体）');
        out.push('  for (int y = 0; y < SCR_H; y++) {');
        out.push(`    uint16_t c = sceneMix(${topColor}, ${bottomColor}, (float)y / (SCR_H - 1));`);
        out.push('    c = sceneMix(c, sceneRGB(0, 0, 0), 0.78f);');
        out.push('    sceneRect(0, y, SCR_W, 1, c);');
        out.push('  }');
      }
    } else {
      out.push('  sceneClear(sceneRGB(0, 0, 0));');
    }

    const customArgExpr = (arg, el, runtime, c, speedExpr, phaseExpr) => {
      if (arg && typeof arg === 'object') {
        if (arg.literal !== undefined) return String(Number(arg.literal) || 0);
        if (arg.builtin) return customArgExpr(String(arg.builtin), el, runtime, c, speedExpr, phaseExpr);
        const key = String(arg.param || '');
        if (!key) return '0';
        const param = (runtime?.params || []).find((item) => item.key === key);
        const value = el[key];
        const wantsColor = arg.color === true || param?.type === 'color' || /Color$/i.test(key);
        if (wantsColor) {
          if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) return colorExpr(value);
          return key === 'colorB' ? 'app.accent' : 'c';
        }
        const numeric = param?.type === 'checkbox' ? (Number(value) ? 1 : 0) : Number(value) || 0;
        if (arg.cast === 'float') return `(float)(${numeric})`;
        if (arg.cast === 'int') return `(int)(${numeric})`;
        if (arg.cast === 'uint16_t') return `(uint16_t)(${numeric})`;
        if (arg.cast === 'bool') return numeric ? 'true' : 'false';
        return String(numeric);
      }
      const key = String(arg || '');
      if (key === 'x') return 'x';
      if (key === 'y') return 'y';
      if (key === 'size') return 'size';
      if (key === 'count') return `(int)(${Number(el.count) || 1})`;
      if (key === 'speed') return speedExpr;
      if (key === 'phase') return phaseExpr;
      if (key === 'tt' || key === 't') return 'tt';
      if (key === 'now') return 'now';
      if (key === 'color') return 'c';
      if (key === 'colorA' || key === 'lineColorA') {
        const value = el.lineColorA || el.colorA;
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? colorExpr(value) : 'c';
      }
      if (key === 'colorB' || key === 'lineColorB') {
        if (el.lineMode === 'solid') return customArgExpr('colorA', el, runtime, c, speedExpr, phaseExpr);
        const value = el.lineColorB || el.colorB;
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? colorExpr(value) : 'app.accent';
      }
      const param = (runtime?.params || []).find((item) => item.key === key);
      if (param?.type === 'color') {
        const value = el[key];
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? colorExpr(value) : 'c';
      }
      if (param?.type === 'number') return String(Number(el[key]) || 0);
      return '0';
    };

    let bflyOrdinal = 0;
    elements.forEach((el, index) => {
      const shapeId = Number(el.shape);
      const isFish = shapeId === 5;
      const customRuntime = customRuntimeFor(el);
      const isCustomRuntime = Boolean(customRuntime?.dynamic);
      const fishStyle = Number(el.style) || 0;
      const shape = isCustomRuntime
        ? (el.label || '自定义元素')
        : isFish
          ? fishPackLabel(el)
          : ELEMENT_INFO.get(shapeId)?.name || '圆点';
      const shapeComment = String(shape).replace(/[\r\n*]/g, ' ').slice(0, 80);
      const motion = isFish
        ? (el.random ? '随机游动' : `${Number(el.phase) >= 3.14 ? '向左' : '向右'}游动`)
        : shapeId <= 4
          ? MOTION_OPTIONS.find((m) => Number(m.value) === Number(el.motion))?.label || '静止'
          : '动态';
      const speed = Number(el.speed || 1).toFixed(2);
      const phase = Number(el.phase || 0).toFixed(2);
      const ghost = !isFish && !isCustomRuntime && Number(el.trail) > 0 && shapeId !== 4;
      out.push('');
      out.push('  {');
      out.push(`  // 元素 ${index + 1}：${shapeComment} · ${motion}${ghost ? ' · 拖尾' : ''}`);
      if (ghost) out.push('  for (int g = 3; g >= 0; g--) {');
      const pad = ghost ? '    ' : '  ';
      out.push(`${pad}float tt = ${ghost ? 't - 0.10f * g' : 't'};`);
      if (isFish) {
        out.push(`${pad}int span = SCR_W + 120;`);
        out.push(`${pad}float total = tt * ${speed}f * 90.0f + ${phase}f * 100.0f + 1000.0f;`);
        if (el.random || (fishStyle === 1 && el.randomSize)) {
          out.push(`${pad}int lap = (int)(total / span);`);
        }
        if (el.random) {
          out.push(`${pad}float prog = total - lap * span;`);
          out.push(`${pad}uint32_t h = (uint32_t)(lap * 2654435761u + (uint32_t)(${phase}f * 100.0f));`);
          out.push(`${pad}h ^= h >> 15; h *= 2246822507u; h ^= h >> 13; h *= 3266489909u; h ^= h >> 16;`);
          out.push(`${pad}int dir = (h & 1) ? 1 : -1;`);
          out.push(`${pad}int x = dir > 0 ? (int)prog - 60 : SCR_W + 60 - (int)prog;`);
          out.push(`${pad}int y = 40 + (int)((h >> 8) % 240) + (int)(sinf(tt * 1.6f + (float)((h >> 16) % 628) / 100.0f) * 10.0f);`);
        } else {
          out.push(`${pad}float adv = fmodf(total, (float)span);`);
          out.push(`${pad}int dir = ${phase}f >= 3.14f ? -1 : 1;`);
          out.push(`${pad}int x = dir > 0 ? (int)adv - 60 : SCR_W + 60 - (int)adv;`);
          out.push(`${pad}int y = ${Number(el.y)} + (int)(sinf(tt * 1.8f * ${speed}f + ${phase}f) * 8.0f);`);
        }
        out.push(`${pad}int size = ${Number(el.size)};`);
        if (fishStyle === 1 && el.randomSize) {
          out.push(`${pad}// 线条鱼随机大小：每完成一次横向游动换一个大小`);
          out.push(`${pad}uint32_t sh = (uint32_t)(lap * 2654435761u + (uint32_t)(${phase}f * 100.0f) + 977u);`);
          out.push(`${pad}sh ^= sh >> 15; sh *= 2246822507u; sh ^= sh >> 13; sh *= 3266489909u; sh ^= sh >> 16;`);
          out.push(`${pad}int scale = 55 + (int)((sh >> 8) % 91u);`);
          out.push(`${pad}size = size * scale / 100;`);
          out.push(`${pad}if (size < 4) size = 4;`);
        }
      } else {
        out.push(`${pad}int x = ${Number(el.x)};`);
        out.push(`${pad}int y = ${Number(el.y)};`);
        out.push(`${pad}int size = ${Number(el.size)};`);
        if (Number(el.motion) === 1) {
          out.push(`${pad}float a = tt * ${speed}f + ${phase}f;`);
          out.push(`${pad}x = 160 + (int)(cosf(a) * ${Number(el.size)}.0f);`);
          out.push(`${pad}y = 160 + (int)(sinf(a) * ${Number(el.size)}.0f);`);
          out.push(`${pad}size = 4;`);
        } else if (Number(el.motion) === 2) {
          out.push(`${pad}size = (int)(${Number(el.size)}.0f * (0.7f + 0.3f * sinf(tt * ${speed}f + ${phase}f)));`);
          out.push(`${pad}if (size < 1) size = 1;`);
        } else if (Number(el.motion) === 3) {
          out.push(`${pad}y = ${Number(el.y)} + (int)(sinf(tt * ${speed}f + ${phase}f) * 30.0f);`);
        }
      }
      out.push(`${pad}uint16_t c = ${colorExpr(el.color)};`);
      if (ghost) out.push(`${pad}if (g > 0) c = sceneMix(c, sceneRGB(0, 0, 0), 0.22f * g);`);
      if (isCustomRuntime) {
        if (customRuntime.cppEntry && customRuntime.cppFile) {
          const args = (customRuntime.cppArgs || []).map((token) => customArgExpr(token, el, customRuntime, 'c', `${speed}f`, `${phase}f`));
          out.push(`${pad}// 导入元素：${shapeComment}`);
          out.push(`${pad}${customRuntime.cppEntry}(${args.join(', ')});`);
        } else {
          out.push(`${pad}// 导入元素 ${shape} 没有声明可用的 C++ 入口，跳过固件绘制`);
        }
      } else if (isFish) {
        if (fishStyle === 1) {
          out.push(`${pad}// 元素包：线条鱼（与 linefish 场景同一套线稿）`);
          const solid = el.lineMode === 'solid';
          const lineColorA = typeof el.lineColorA === 'string' ? colorExpr(el.lineColorA) : 'app.fg';
          const lineColorB = solid
            ? lineColorA
            : (typeof el.lineColorB === 'string' ? colorExpr(el.lineColorB) : 'app.accent');
          out.push(`${pad}elLineFish((float)x, (float)y, (float)size, (float)(size * 3.3f), (int8_t)dir, ${phase}f, ${lineColorA}, ${lineColorB}, now, false);`);
        } else {
          out.push(`${pad}// 元素包：深海鱼缸鱼（与 aquarium 场景同一套画法）`);
          out.push(`${pad}float wag = sinf(tt * (6.5f + size * 0.4f) + ${phase}f) * (size * 0.4f);`);
          out.push(`${pad}elAquariumFish(${Number(el.species) || 0}, (float)x, (float)y, (float)dir, (float)size, wag);`);
        }
      } else if (shapeId === 0) {
        out.push(`${pad}elShapeDot(x, y, size, c);`);
      } else if (shapeId === 1) {
        out.push(`${pad}elShapeRing(x, y, size, c);`);
      } else if (shapeId === 2) {
        out.push(`${pad}elShapeBar(x, y, size, c);`);
      } else if (shapeId === 3) {
        out.push(`${pad}elShapeCross(x, y, size, c);`);
      } else if (shapeId === 4) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elShapeParticles(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 6) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elBubble(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 7) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elPlant(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 8) {
        out.push(`${pad}elStar(x, y, size, c, tt, ${speed}f, ${phase}f);`);
      } else if (shapeId === 9) {
        out.push(`${pad}elMoon(x, y, size, c);`);
      } else if (shapeId === 10) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elSnow(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 11) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elRain(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 12) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elMountain(x, y, size, c, ${phase}f, ${elementCount});`);
      } else if (shapeId === 13) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elPine(x, y, size, c, ${phase}f, ${elementCount});`);
      } else if (shapeId === 14) {
        out.push(`${pad}elHouse(x, y, size, c, tt, ${phase}f);`);
      } else if (shapeId === 15) {
        out.push(`${pad}elGlow(x, y, size, c, tt, ${speed}f, ${phase}f);`);
      } else if (shapeId === 16) {
        const elementCount = Math.max(1, Math.min(64, Number(el.count) || 1));
        out.push(`${pad}elCurve(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 17) {
        const elementCount = Math.max(3, Math.min(64, Number(el.count) || 4));
        out.push(`${pad}elJellyfish(x, y, size, c, tt, ${phase}f, ${elementCount});`);
      } else if (shapeId === 18) {
        const elementCount = Math.max(3, Math.min(64, Number(el.count) || 12));
        out.push(`${pad}elTickRing(x, y, size, c, tt, ${speed}f, ${phase}f, ${elementCount});`);
      } else if (shapeId === 19) {
        const bflyCfg = butterflyConfigValues(el);
        const bflyCfgText = bflyCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 蝴蝶配置：振翅 / 呼吸 / 透明 / 亮度 / 翼缘辉光 / 发光粒子 + 8 部件配色`);
        out.push(`${pad}const float bflyCfg[${bflyCfg.length}] = { ${bflyCfgText} };`);
        out.push(`${pad}elButterfly(x, y, size, c, tt, ${speed}f, ${phase}f, bflyCfg, ${bflyOrdinal});`);
        bflyOrdinal += 1;
      } else if (shapeId === 20) {
        const fishCfg = clayFishConfigValues(el);
        const fishCfgText = fishCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 橡皮泥鱼群配置：数量 / 大小 / 游速 / 亮度 / 鱼食 / IMU / 镜像 + 四槽配色`);
        out.push(`${pad}const float clayFishCfg[${fishCfg.length}] = { ${fishCfgText} };`);
        out.push(`${pad}elClayFish(x, y, size, tt, ${speed}f, ${phase}f, clayFishCfg);`);
      } else if (shapeId === 21) {
        const clockCfg = particleClockConfigValues(el);
        const clockCfgText = clockCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 粒子时钟配置：亮度 / 重力 / 留存 / 系统时间 / 镜像`);
        out.push(`${pad}const float particleClockCfg[${clockCfg.length}] = { ${clockCfgText} };`);
        out.push(`${pad}elParticleClock(x, y, size, tt, ${speed}f, ${phase}f, particleClockCfg);`);
      } else if (shapeId === 22) {
        const ringCfg = musicRingConfigValues(el);
        const ringCfgText = ringCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 音乐频谱环配置：亮度 / 响应 / 半径 / 歌词 / 镜像 / 曲目 / 歌名·状态·序号开关 / 歌词效果·渐变`);
        out.push(`${pad}const float musicRingCfg[${ringCfg.length}] = { ${ringCfgText} };`);
        out.push(`${pad}elMusicRing(x, y, size, tt, ${speed}f, ${phase}f, musicRingCfg, ${ringCfg.length});`);
      } else if (shapeId === 23) {
        const snowCfg = snowfallConfigValues(el);
        const snowCfgText = snowCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 雪夜堆雪人配置：雪量/大小/速度/风/积雪/堆雪人/雪人大小/戴帽/围巾/星芒/亮度/背景/镜像/帽型/帽色/表情/围巾色`);
        out.push(`${pad}const float snowfallCfg[${snowCfg.length}] = { ${snowCfgText} };`);
        out.push(`${pad}elSnowfall(x, y, size, tt, ${speed}f, ${phase}f, snowfallCfg);`);
      } else if (shapeId === 24) {
        const treeCfg = autumnTreeConfigValues(el);
        const treeCfgText = treeCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 秋日落叶树配置：树种/树大小/落叶密度/叶大小/落速/风/铺地/亮度/背景/IMU/镜像`);
        out.push(`${pad}const float autumnTreeCfg[${treeCfg.length}] = { ${treeCfgText} };`);
        out.push(`${pad}elAutumnTree(x, y, size, tt, ${speed}f, ${phase}f, autumnTreeCfg);`);
      } else if (shapeId === 25) {
        const kbCfg = keyboardTypingConfigValues(el);
        const kbCfgText = kbCfg.map((value) => `${Number(value).toFixed(3)}f`).join(', ');
        out.push(`${pad}// 键盘打字配置：字号/文字色RGB/光晕色RGB/淡入淡出/时长/停留/发光/音效/音量/背景/镜像/演示`);
        out.push(`${pad}const float keyboardTypingCfg[${kbCfg.length}] = { ${kbCfgText} };`);
        out.push(`${pad}elKeyboardTyping(x, y, size, tt, ${speed}f, ${phase}f, keyboardTypingCfg);`);
      } else {
        out.push(`${pad}// 自定义元素类型 ${shapeId}：当前固件暂无对应绘制实现`);
      }
      if (ghost) out.push('  }');
      out.push('  }');
    });

    if (staticCache) {
      out.push('  sceneStaticReady = true;');
      out.push('  sceneStaticBrightness = app.brightness;');
    }
    out.push('}');
    return out.join('\n') + '\n';
  }

  function refreshSceneCode() {
    const code = sceneCppFor(state.sceneDraftId, state.sceneDraftName, state.customElements, state.customBg, state.sceneCategories, state.sceneUid);
    state.sceneCode = code;
    const view = $('#diySceneCode');
    if (view) view.value = code;
  }

  function sceneFlowMarkup() {
    const done = Boolean(state.scenePublished);
    const flashDone = Boolean(state.sceneFlashDone);
    const steps = [
      { n: '1', title: '拼装元素', text: '从元素库添加、调整参数，左侧实时预览', state: done ? 'is-done' : 'is-active' },
      { n: '2', title: '发布场景', text: `写入 src/scenes/${state.sceneUid}.cpp 并登记 registry.cpp`, state: done ? 'is-done' : '' },
      { n: '3', title: '上架首页', text: '发布时自动生成场景卡片，直接出现在场景库', state: done ? 'is-done' : '' },
      { n: '4', title: '烧录使用', text: '勾选「同时烧录到固件」或使用顶部「烧录固件」重新编译上传，之后即可将该场景推送到设备', state: flashDone ? 'is-done' : (done ? 'is-active' : '') },
    ];
    return `<div class="diy-flow">${steps.map((step) => `
      <div class="diy-flow-step ${step.state}">
        <div class="diy-flow-head"><span class="diy-flow-num">${step.n}</span><span class="diy-flow-line"></span></div>
        <b>${esc(step.title)}</b>
        <p>${esc(step.text)}</p>
      </div>`).join('')}</div>`;
  }

  function updateSceneSourcePath() {
    const el = $('#diyScenePath');
    if (!el) return;
    const id = state.sceneDraftId || 'my-scene';
    el.textContent = `firmware/CyberPrism/src/scenes/${sceneSourceFileName(state.sceneUid || id)}`;
  }

  function sceneCategoriesOf(scene) {
    const raw = Array.isArray(scene?.categories) ? scene.categories : [];
    const list = [...raw, scene?.category];
    const out = [];
    for (const item of list) {
      const cat = String(item || '').replace(/[\r\n\t]/g, ' ').trim();
      if (!cat || out.includes(cat)) continue;
      out.push(cat);
      if (out.length >= 3) break;
    }
    return out.length ? out : ['动态'];
  }

  function renderDiyCategoryPicker() {
    const picker = $('#diySceneCategoryPicker');
    const hint = $('#diySceneCategoryHint');
    const addBtn = $('#diySceneCategoryAdd');
    const input = $('#diySceneCategory');
    const summaryText = $('#diyCategorySummaryText');
    const summaryCount = $('#diyCategorySummaryCount');
    if (!picker) return;
    const known = [...new Set([
      ...SCENE_CATEGORIES,
      ...state.scenes.flatMap((scene) => sceneCategoriesOf(scene)),
      ...state.sceneCategories,
    ])].filter((cat) => cat !== '自定义');
    picker.innerHTML = known.map((cat) => {
      const selected = state.sceneCategories.includes(cat);
      return `<button class="scene-category-chip${selected ? ' is-active' : ''}" type="button" data-diy-category="${esc(cat)}" aria-pressed="${selected}">${esc(cat)}</button>`;
    }).join('');
    if (summaryText) summaryText.textContent = state.sceneCategories.join(' / ') || '未分类';
    if (summaryCount) summaryCount.textContent = `${state.sceneCategories.length}/3`;
    if (hint) hint.textContent = `已选 ${state.sceneCategories.length} / 3`;
    const atLimit = state.sceneCategories.length >= 3;
    if (input) {
      input.disabled = atLimit;
      if (atLimit) input.value = '';
    }
    if (addBtn) addBtn.disabled = atLimit;
  }

  function addDiyCategory(raw) {
    const value = String(raw || '').replace(/[\r\n\t]/g, ' ').trim().slice(0, 16);
    if (!value) return;
    if (value === '自定义') {
      toastSafe('该分类名称不可用', 'error');
      return;
    }
    if (state.sceneCategories.includes(value)) {
      toastSafe('这个分类已经选中', 'info');
      return;
    }
    if (state.sceneCategories.length >= 3) {
      toastSafe('最多选择 3 个分类', 'error');
      return;
    }
    state.sceneCategories.push(value);
    state.sceneCategory = state.sceneCategories[0] || '动态';
    const categoryInput = $('#diySceneCategory');
    if (categoryInput) categoryInput.value = '';
    renderDiyCategoryPicker();
    refreshSceneCode();
  }

  function boardPaneMarkup() {
    const id = state.sceneDraftId || 'my-scene';
    const path = `firmware/CyberPrism/src/scenes/${sceneSourceFileName(state.sceneUid || id)}`;
    const background = normalizeBackground(state.customBg, state.meta);
    const bgMode = background?.mode || 'off';
    const bgTop = background?.top || normalizeHexColor(state.meta.fg, '#26F7FF');
    const bgBottom = background?.bottom || normalizeHexColor(state.meta.accent, '#FF2D95');
    const palette = ELEMENT_GROUPS.map((group) => `
      <div class="diy-palette-group">
        <span class="diy-palette-label">${group.label}</span>
        <div class="diy-palette-grid">
          ${group.items.map((item) => {
            const spec = typeof item === 'number' ? { kind: item } : item;
            const kind = Number(spec.kind);
            const info = ELEMENT_INFO.get(kind) || {};
            const label = spec.name || spec.label || info.name || '元素';
            const display = runtimeDisplay(spec.runtime);
            const icon = display?.icon ? esc(display.icon) : (ELEMENT_ICONS[kind] || ELEMENT_ICONS[0] || '');
            const itemStyle = display?.accent ? ` style="--el-accent:${esc(display.accent)}"` : '';
            return `<button class="diy-palette-item" type="button" data-add-kind="${kind}" data-style="${spec.style ?? 0}" data-species="${spec.species ?? 0}" data-uid="${esc(spec.uid || '')}" title="${esc(spec.hint || info.hint || label)}" draggable="true"${itemStyle}>
              <span class="diy-palette-icon">${icon}</span>
              <span>${esc(label)}</span>
            </button>`;
          }).join('')}
        </div>
      </div>`).join('');
    return `
      <p class="diy-lede"><b>像搭积木一样组合元素并最终形成可运行在设备上的场景</b>：点击或拖入元素到画布，选中元素卡片调整参数，左侧实时预览；支持导入、导出元素。</p>
      <div class="diy-studio">
        <div class="diy-studio-main">
          <div class="diy-form diy-scene-meta">
            <label class="diy-field"><span>场景展示 ID（仅卡片显示）</span>
              <input id="diySceneId" type="text" maxlength="32" spellcheck="false" value="${esc(state.sceneDraftId)}" placeholder="my-scene"${state.sceneEditOriginalId ? ' readonly' : ''}>
              <small class="diy-field-hint" id="diySceneIdHint"></small>
            </label>
            <label class="diy-field"><span>场景名称</span>
              <input id="diySceneName" type="text" maxlength="40" value="${esc(state.sceneDraftName)}" placeholder="我的场景">
            </label>
            <div class="diy-field diy-category-field">
              <span>分类</span>
              <details class="diy-category-dropdown" id="diyCategoryDropdown">
                <summary class="diy-category-summary">
                  <span class="diy-category-summary-text" id="diyCategorySummaryText">动态</span>
                  <span class="diy-category-summary-count" id="diyCategorySummaryCount">1/3</span>
                </summary>
                <div class="diy-category-menu">
                  <div class="scene-category-picker diy-category-picker" id="diySceneCategoryPicker" role="group" aria-label="场景分类"></div>
                  <div class="scene-category-custom diy-category-custom">
                    <input id="diySceneCategory" type="text" maxlength="16" placeholder="输入新分类，按回车添加">
                    <button class="btn btn-secondary btn-sm" id="diySceneCategoryAdd" type="button">添加</button>
                  </div>
                  <small class="diy-field-hint" id="diySceneCategoryHint">已选 1 / 3</small>
                </div>
              </details>
            </div>
          </div>
          <div class="diy-canvas-card">
            <div class="diy-canvas-frame"><canvas id="diyBoardCanvas" width="320" height="320" tabindex="0" aria-label="生成的 C++ 场景预览，可拖动元素调整位置"></canvas></div>
            <div class="diy-canvas-caption"><span>${esc(state.sceneDraftName || '我的场景')} · C++</span><span>320 × 320</span></div>
          </div>
          <div class="diy-canvas-hint">从元素库拖入画布 · 拖动元素定位 · 滚轮缩放 · 双击居中</div>
          <div class="diy-bg-row" id="diyBgRow">
            <label>背景<select id="diyBgMode">
              <option value="off"${bgMode === 'off' ? ' selected' : ''}>关闭</option>
              <option value="solid"${bgMode === 'solid' ? ' selected' : ''}>单色</option>
              <option value="gradient"${bgMode === 'gradient' ? ' selected' : ''}>渐变</option>
            </select></label>
            <label class="diy-bg-color" id="diyBgTopWrap"><span id="diyBgTopLabel">${bgMode === 'gradient' ? '顶部' : '颜色'}</span><input type="color" id="diyBgTop" value="${bgTop}"></label>
            <label class="diy-bg-color" id="diyBgBottomWrap"><span>底部</span><input type="color" id="diyBgBottom" value="${bgBottom}"></label>
            <span class="diy-note">背景会自动压暗</span>
          </div>
          <div class="diy-publish-row">
            <div class="diy-publish-options">
              <label class="diy-publish-check"><input type="checkbox" id="diyPublishApp"${state.publishApp ? ' checked' : ''}><span>同时上架到首页场景库</span></label>
              <label class="diy-publish-check"><input type="checkbox" id="diyPublishFlash"${state.publishFlash ? ' checked' : ''}><span>同时烧录到固件</span></label>
              <p class="diy-publish-hint" id="diyPublishHint">${state.publishApp ? '发布后会同时生成首页场景卡片。' : '发布场景后，稍后可进入「场景管理」继续编辑'}</p>
            </div>
          </div>
          <div id="diySceneResult"></div>
        </div>
        <div class="diy-studio-side">
          <div class="diy-selection">
            <div class="diy-panel-head">
              <b>已选元素</b>
              <span id="diyElCount">${state.customElements.length} 个元素</span>
              <button class="diy-link-btn" id="diyClearEl" type="button">清空</button>
            </div>
            <div class="diy-elements" id="diyElements"></div>
          </div>
          <div class="diy-palette">
            <div class="diy-panel-head">
              <b>元素库</b>
              <span>点击或拖拽添加</span>
            </div>
            <div class="diy-palette-tools">
              <button class="diy-link-btn diy-ai-btn" id="diyAiCreative" type="button">AI创意</button>
              <button class="diy-link-btn" id="diyManageElements" type="button">管理元素</button>
              <button class="diy-link-btn" id="diyElementStudio" type="button">元素工坊</button>
              <button class="diy-link-btn" id="diyCoCreateElements" type="button">共创元素库</button>
              <button class="diy-link-btn" id="diyImportPackage" type="button">导入元素包</button>
              <button class="diy-link-btn" id="diyExportPackage" type="button">导出元素包</button>
              <span class="diy-note">.CPE</span>
              <input id="diyImportFile" type="file" accept=".cpe,.CPE,application/zip" hidden>
            </div>
            <div class="diy-palette-groups">${palette}</div>
          </div>
        </div>
      </div>
      <details class="diy-code-details">
        <summary><span>查看生成的场景源代码</span><span class="diy-note" id="diyScenePath">${esc(path)}</span></summary>
        <div class="diy-editor-bar">
          <button class="btn btn-secondary btn-sm" id="diyCopyScene" type="button">复制代码</button>
          <span class="diy-note">修改元素后自动更新</span>
        </div>
        <textarea class="diy-editor diy-scene-code" id="diySceneCode" readonly spellcheck="false" aria-label="生成的 C++ 代码"></textarea>
      </details>
      ${sceneFlowMarkup()}
    `;
  }

  function renderInfo() {
    state.step = 0;
    state.boardTab = 'board';
    body.innerHTML = boardPaneMarkup();
    renderDiyCategoryPicker();

    // 下方绑定保留可选元素判断：现在只会渲染 DIY 场景界面。
    $('#diyFg')?.addEventListener('input', (event) => {
      state.meta.fg = event.target.value.toUpperCase();
      $('#diyFgText').textContent = state.meta.fg;
    });
    $('#diyAccent')?.addEventListener('input', (event) => {
      state.meta.accent = event.target.value.toUpperCase();
      $('#diyAccentText').textContent = state.meta.accent;
    });

    $$('[data-diy-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.boardTab = btn.dataset.diyTab;
        renderInfo();
        updateFooter();
      });
    });

    $('#diyScene')?.addEventListener('change', (event) => {
      state.meta.deviceType = event.target.value;
    });

    $('#diySceneId')?.addEventListener('input', (event) => {
      state.sceneDraftId = event.target.value.trim().toLowerCase();
      updateSceneIdValidation();
      updateSceneSourcePath();
      refreshSceneCode();
    });
    $('#diySceneName')?.addEventListener('input', (event) => {
      state.sceneDraftName = event.target.value;
      updateSceneSourcePath();
      refreshSceneCode();
    });
    $('#diySceneCategoryPicker')?.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-diy-category]');
      if (!chip) return;
      const value = chip.dataset.diyCategory;
      if (state.sceneCategories.includes(value)) {
        if (state.sceneCategories.length <= 1) {
          toastSafe('至少保留一个分类', 'error');
          return;
        }
        state.sceneCategories = state.sceneCategories.filter((cat) => cat !== value);
      } else if (state.sceneCategories.length >= 3) {
        toastSafe('最多选择 3 个分类', 'error');
        return;
      } else {
        state.sceneCategories.push(value);
      }
      state.sceneCategory = state.sceneCategories[0] || '动态';
      renderDiyCategoryPicker();
      refreshSceneCode();
    });

    $('#diySceneCategoryAdd')?.addEventListener('click', () => addDiyCategory($('#diySceneCategory')?.value));
    $('#diySceneCategory')?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      addDiyCategory(event.target.value);
    });

    const addElement = (kind, preset = {}, dropPoint = null) => {
      const el = { ...defaultElement(kind), ...preset };
      if (preset.runtime?.dynamic) {
        const runtime = {
          ...preset.runtime,
          jsUrl: preset.jsUrl || preset.runtime.jsUrl || '',
          cppFile: preset.cppFile || preset.runtime.cppFile || '',
        };
        el.customRuntime = runtime;
        el.motion = 0;
        const defaults = runtimeParamDefaults(runtime);
        for (const [key, value] of Object.entries(defaults)) {
          el[key] = value;
        }
        preloadCustomRuntime(runtime);
      }
      if (Number(el.shape) === 5) {
        if (isLineFishElement(el)) {
          if (!el.lineMode) el.lineMode = 'gradient';
          if (!el.lineColorA) el.lineColorA = normalizeHexColor(state.meta.fg, '#26F7FF');
          if (!el.lineColorB) el.lineColorB = normalizeHexColor(state.meta.accent, '#FF2D95');
          if (el.randomSize === undefined) el.randomSize = 0;
        }
        // 每条鱼给一个随机出发相位 / 游速，避免所有鱼叠在同一位置
        if (!('phase' in preset)) el.phase = Math.round(Math.random() * 628) / 100;
        if (!('speed' in preset)) el.speed = Math.round((0.8 + Math.random() * 0.6) * 10) / 10;
        if (!dropPoint && !('y' in preset)) el.y = Math.round(70 + Math.random() * 170);
      }
      if (dropPoint) {
        const px = Math.max(0, Math.min(319, Math.round(dropPoint.x)));
        const py = Math.max(0, Math.min(319, Math.round(dropPoint.y)));
        if (Number(el.shape) === 5) {
          el.y = py;
        } else if ([6, 10, 11].includes(Number(el.shape))) {
          el.x = px;
        } else if (Number(el.shape) === 12) {
          el.y = py;
        } else {
          el.x = px;
          el.y = py;
        }
      }
      state.customElements.push(el);
      state.openEl = state.customElements.length - 1;
      state.canvasSel = state.openEl;
      renderElementList();
      refreshSceneCode();
    };

    $$('[data-add-kind]').forEach((btn) => {
      btn.draggable = true;
      const paletteSpec = () => {
        const kind = Number(btn.dataset.addKind);
        const style = Number(btn.dataset.style) || 0;
        const species = Number(btn.dataset.species) || 0;
        const uid = btn.dataset.uid || '';
        for (const group of ELEMENT_GROUPS || []) {
          const match = (group.items || []).find((item) => String(item.uid || '') === uid
            && Number(item.kind) === kind
            && (Number(item.style) || 0) === style
            && (Number(item.species) || 0) === species);
          if (match) return match;
        }
        return null;
      };
      const payload = () => {
        const item = paletteSpec();
        return {
          kind: Number(btn.dataset.addKind),
          style: Number(btn.dataset.style) || 0,
          species: Number(btn.dataset.species) || 0,
          name: btn.textContent.trim(),
          uid: btn.dataset.uid || '',
          runtime: item?.runtime || null,
          jsUrl: item?.jsUrl || '',
          cppFile: item?.cppFile || '',
        };
      };
      btn.addEventListener('click', () => {
        const data = payload();
        addElement(data.kind, {
          style: data.style,
          species: data.species,
          label: data.name,
          uid: data.uid,
          runtime: data.runtime,
          jsUrl: data.jsUrl,
          cppFile: data.cppFile,
        });
      });
      btn.addEventListener('dragstart', (event) => {
        const data = payload();
        event.dataTransfer.effectAllowed = 'copy';
        event.dataTransfer.setData('application/x-cyberprism-element', JSON.stringify(data));
        event.dataTransfer.setData('text/plain', data.name);
        btn.classList.add('is-dragging');
      });
      btn.addEventListener('dragend', () => btn.classList.remove('is-dragging'));
    });

    // 元素库 → 左侧场景画布：直接拖入并落在鼠标位置
    const boardCanvas = $('#diyBoardCanvas');
    const boardCard = boardCanvas?.closest('.diy-canvas-card');
    if (boardCanvas && boardCard) {
      const setDropTarget = (on) => boardCard.classList.toggle('is-drop-target', on);
      boardCard.addEventListener('dragover', (event) => {
        if (!event.dataTransfer?.types?.includes('application/x-cyberprism-element')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropTarget(true);
      });
      boardCard.addEventListener('dragleave', (event) => {
        if (!boardCard.contains(event.relatedTarget)) setDropTarget(false);
      });
      boardCard.addEventListener('drop', (event) => {
        event.preventDefault();
        setDropTarget(false);
        const raw = event.dataTransfer?.getData('application/x-cyberprism-element');
        if (!raw) return;
        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          return;
        }
        const rect = boardCanvas.getBoundingClientRect();
        const point = {
          x: Math.max(0, Math.min(319, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 320)),
          y: Math.max(0, Math.min(319, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 320)),
        };
        addElement(Number(data.kind), {
          style: Number(data.style) || 0,
          species: Number(data.species) || 0,
          label: data.name || undefined,
          uid: data.uid || undefined,
          runtime: data.runtime || null,
          jsUrl: data.jsUrl || '',
          cppFile: data.cppFile || '',
        }, point);
      });
    }

    $('#diyExportPackage')?.addEventListener('click', openExportDialog);
    $('#diyImportPackage')?.addEventListener('click', () => $('#diyImportFile')?.click());
    $('#diyManageElements')?.addEventListener('click', () => openElementManager());
    $('#diyElementStudio')?.addEventListener('click', () => {
      openElementStudio({
        onImport: (manifest, fileName) => openImportDialog(manifest, fileName),
      });
    });
    $('#diyCoCreateElements')?.addEventListener('click', () => openElementManager({ remoteOnly: true }));
    $('#diyAiCreative')?.addEventListener('click', () => {
      openAiCreative({
        notify: toastSafe,
        onImported: () => syncElementLibraryUi(),
      });
    });
    $('#diyImportFile')?.addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        const buffer = await file.arrayBuffer();
        const manifest = readPackage(buffer);
        openImportDialog(manifest, file.name);
      } catch (error) {
        toastSafe(error?.message || '元素包读取失败', 'error');
      }
    });

    $('#diyClearEl')?.addEventListener('click', () => {
      if (!state.customElements.length) return;
      state.customElements = [];
      state.openEl = -1;
      state.canvasSel = -1;
      renderElementList();
      refreshSceneCode();
    });

    $('#diyPublishApp')?.addEventListener('change', (event) => {
      state.publishApp = Boolean(event.target.checked);
      const hint = $('#diyPublishHint');
      if (hint) {
        hint.textContent = state.publishApp
          ? '发布后会同时生成首页场景卡片。'
          : '发布场景后，稍后可进入「场景管理」继续编辑';
      }
    });
    $('#diyPublishFlash')?.addEventListener('change', (event) => {
      state.publishFlash = Boolean(event.target.checked);
    });

    $('#diyElements')?.addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-toggle]');
      if (toggle) {
        const idx = Number(toggle.dataset.toggle);
        state.openEl = state.openEl === idx ? -1 : idx;
        state.canvasSel = state.openEl;
        renderElementList();
        return;
      }
      const actBtn = event.target.closest('[data-act]');
      if (!actBtn) return;
      const idx = Number(actBtn.dataset.index);
      const act = actBtn.dataset.act;
      if (act === 'up' && idx > 0) {
        const [item] = state.customElements.splice(idx, 1);
        state.customElements.splice(idx - 1, 0, item);
        state.openEl = idx - 1;
        state.canvasSel = idx - 1;
      } else if (act === 'down' && idx < state.customElements.length - 1) {
        const [item] = state.customElements.splice(idx, 1);
        state.customElements.splice(idx + 1, 0, item);
        state.openEl = idx + 1;
        state.canvasSel = idx + 1;
      } else if (act === 'dup') {
        const source = state.customElements[idx];
        const copy = { ...source };
        // 复制鱼时给一个不同相位：随机游动的路径种子不同，避免和原鱼完全重叠。
        if (copy && Number(copy.shape) === 5) {
          const oldPhase = Number(copy.phase) || 0;
          const left = oldPhase >= Math.PI;
          copy.phase = left
            ? Math.PI + Math.random() * Math.PI * 0.92
            : Math.random() * Math.PI * 0.92;
        }
        state.customElements.splice(idx + 1, 0, copy);
        state.openEl = idx + 1;
        state.canvasSel = idx + 1;
      } else if (act === 'del') {
        state.customElements.splice(idx, 1);
        state.openEl = -1;
        state.canvasSel = -1;
      }
      renderElementList();
      refreshSceneCode();
    });

    $('#diyElements')?.addEventListener('input', (event) => {
      const input = event.target.closest('[data-key]');
      if (!input) return;
      const row = input.closest('[data-index]');
      const el = state.customElements[Number(row?.dataset.index)];
      if (!el) return;
      const key = input.dataset.key;
      const customRuntime = customRuntimeFor(el);
      if (customRuntime?.dynamic) {
        const param = (customRuntime.params || []).find((item) => item.key === key);
        if (input.type === 'checkbox') {
          el[key] = input.checked ? 1 : 0;
        } else if (param?.type === 'color' || input.type === 'color') {
          el[key] = normalizeHexColor(input.value, input.value || '#26F7FF');
        } else if (param?.type === 'number' || input.type === 'number' || input.type === 'range') {
          el[key] = Number(input.value) || 0;
        } else if (param?.type === 'select') {
          const matched = (param.options || []).find((opt) => String(opt.value) === String(input.value));
          el[key] = matched ? matched.value : input.value;
        } else {
          el[key] = input.value;
        }
        const output = row?.querySelector(`[data-value-for="${key}"]`);
        if (output) output.textContent = `${el[key]}${param?.ui?.unit || ''}`;
        const summaryEl = row?.querySelector('.diy-el-toggle i');
        if (summaryEl) summaryEl.textContent = elementSummary(el);
        refreshSceneCode();
        return;
      }
      if (input.type === 'checkbox') {
        el[key] = input.checked ? 1 : 0;
        if (key === 'eat' || key === 'randomSize') {
          renderElementList();
          refreshSceneCode();
          return;
        }
      } else if (key === 'species' && Number(el.shape) === 5) {
        // 线条鱼固定为线条鱼，不允许通过任何输入切换鱼种。
        if (isLineFishElement(el)) return;
        const pack = Number(input.value);
        if (pack === 4) {
          el.style = 1;
          el.species = 0;
          if (!el.lineMode) el.lineMode = 'gradient';
          if (!el.lineColorA) el.lineColorA = normalizeHexColor(state.meta.fg, '#26F7FF');
          if (!el.lineColorB) el.lineColorB = normalizeHexColor(state.meta.accent, '#FF2D95');
          if (el.randomSize === undefined) el.randomSize = 0;
        } else {
          el.style = 0;
          el.species = Math.max(0, Math.min(3, pack));
          delete el.lineMode;
          delete el.lineColorA;
          delete el.lineColorB;
          delete el.randomSize;
        }
        state.openEl = Number(row?.dataset.index);
        state.canvasSel = state.openEl;
        renderElementList();
      } else if (key === 'lineMode') {
        el.lineMode = input.value === 'solid' ? 'solid' : 'gradient';
        if (el.lineMode === 'gradient') {
          if (!el.lineColorA) el.lineColorA = normalizeHexColor(state.meta.fg, '#26F7FF');
          if (!el.lineColorB) el.lineColorB = normalizeHexColor(state.meta.accent, '#FF2D95');
        }
        state.openEl = Number(row?.dataset.index);
        state.canvasSel = state.openEl;
        renderElementList();
      } else if (input.type === 'color') {
        el[key] = normalizeHexColor(input.value, input.value || '#26F7FF');
      } else if (['shape', 'motion', 'color', 'species', 'style'].includes(key)) {
        el[key] = Number(input.value);
        if (key === 'shape' || key === 'style') {
          state.openEl = Number(row?.dataset.index);
          state.canvasSel = state.openEl;
          renderElementList();
        }
      } else {
        el[key] = Number(input.value) || 0;
      }
      if (key.startsWith('bfly')) {
        const partRow = input.closest('.diy-bfly-part');
        if (partRow && /(Mode|Axis)$/.test(key)) {
          const prefix = key.replace(/(Mode|Axis)$/, '');
          const mode = Number(el[`${prefix}Mode`] ?? 0) === 1 ? 1 : 0;
          partRow.classList.toggle('is-solid', mode === 0);
          const axisSel = partRow.querySelector('.diy-bfly-axis');
          if (axisSel && axisSel.dataset.fixed !== '1') axisSel.disabled = mode === 0;
        }
        const summaryEl = row?.querySelector('.diy-el-toggle i');
        if (summaryEl) summaryEl.textContent = elementSummary(el);
      } else {
        // 新元素的摘要（如「堆雪人 35%」）也随参数即时刷新；旧元素同样受益。
        const summaryEl = row?.querySelector('.diy-el-toggle i');
        if (summaryEl) summaryEl.textContent = elementSummary(el);
      }
      refreshSceneCode();
    });

    // 兼容只触发 change 的浏览器 / 自动化操作；正常浏览器 select 会同时触发 input。
    $('#diyElements')?.addEventListener('change', (event) => {
      if (event.target?.tagName === 'SELECT') {
        event.target.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    const bgModeInput = $('#diyBgMode');
    const bgTopInput = $('#diyBgTop');
    const bgBottomInput = $('#diyBgBottom');
    const bgTopWrap = $('#diyBgTopWrap');
    const bgBottomWrap = $('#diyBgBottomWrap');
    const bgTopLabel = $('#diyBgTopLabel');

    const updateBgUi = () => {
      const mode = bgModeInput?.value || 'off';
      if (bgTopWrap) bgTopWrap.hidden = mode === 'off';
      if (bgBottomWrap) bgBottomWrap.hidden = mode !== 'gradient';
      if (bgTopLabel) bgTopLabel.textContent = mode === 'gradient' ? '顶部' : '颜色';
      if (bgTopInput) bgTopInput.disabled = mode === 'off';
      if (bgBottomInput) bgBottomInput.disabled = mode !== 'gradient';
      if (mode === 'solid' && bgTopInput && bgBottomInput) bgBottomInput.value = bgTopInput.value;
      if (mode === 'gradient' && bgTopInput && bgBottomInput
        && bgBottomInput.value.toLowerCase() === bgTopInput.value.toLowerCase()) {
        bgBottomInput.value = normalizeHexColor(state.meta.accent, '#FF2D95');
      }
    };

    const syncBg = () => {
      const mode = bgModeInput?.value || 'off';
      if (mode === 'off') {
        state.customBg = null;
        refreshSceneCode();
        return;
      }
      const top = normalizeHexColor(bgTopInput?.value, state.meta.fg);
      const bottom = mode === 'solid'
        ? top
        : normalizeHexColor(bgBottomInput?.value, top);
      state.customBg = { mode, top, bottom };
      if (mode === 'solid' && bgBottomInput) bgBottomInput.value = top;
      refreshSceneCode();
    };

    bgModeInput?.addEventListener('change', () => {
      updateBgUi();
      syncBg();
    });
    bgTopInput?.addEventListener('input', () => {
      if ((bgModeInput?.value || '') === 'solid' && bgBottomInput) bgBottomInput.value = bgTopInput.value;
      syncBg();
    });
    bgBottomInput?.addEventListener('input', syncBg);
    updateBgUi();

    $('#diyCopyScene')?.addEventListener('click', async () => {
      const code = $('#diySceneCode')?.value || state.sceneCode;
      try {
        await navigator.clipboard.writeText(code);
        toastSafe('场景代码已复制');
      } catch {
        toastSafe('复制失败，请手动选择代码复制', 'error');
      }
    });
    $('#diyPublishScene')?.addEventListener('click', publishScene);

    if (state.boardTab === 'board') {
      renderElementList();
      refreshSceneCode();
      updateSceneIdValidation();
      boardPreviewStart();
    } else {
      stopBoardPreview();
    }
  }

  function collectMeta(keepCode = false) {
    const id = String($('#diyId')?.value || '').trim().toLowerCase();
    const name = String($('#diyName')?.value || '').trim();
    if (!id) throw new Error('请填写应用 ID');
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      throw new Error('应用 ID 只能包含小写字母、数字、- 和 _，且以字母或数字开头');
    }
    if (!name) throw new Error('请填写显示名称');
    const deviceType = $('#diyScene')?.value || state.meta.deviceType || 'aquarium';
    state.meta = {
      id,
      name,
      en: String($('#diyEn')?.value || '').trim() || name,
      category: String($('#diyCategory')?.value || '').trim().slice(0, 16) || 'motion',
      deviceType,
      tagline: String($('#diyTagline')?.value || '').trim() || name,
      fg: String($('#diyFg')?.value || state.meta.fg || '#26F7FF').toUpperCase(),
      accent: String($('#diyAccent')?.value || state.meta.accent || '#FF2D95').toUpperCase(),
      fps: Number($('#diyFps')?.value) || 16,
      custom: serializeCustomSpec(state.customElements, state.customBg),
      sceneSpec: state.sceneSpecs[deviceType]?.spec || '',
    };
    state.code = keepCode && state.code ? state.code : templateFor(state.meta);
  }

  /* -------------------------------- step 2 --------------------------------- */

  function renderCode() {
    body.innerHTML = `
      <h3>编辑模板代码</h3>
      <p class="diy-lede">代码是一个 ES 模块：<code class="tut-code">export default { ... }</code>。
      已经写好注释和示例动画，改 <code class="tut-code">draw()</code> 里的内容即可。</p>
      <div class="diy-editor-bar">
        <button class="btn btn-secondary btn-sm" id="diyReset" type="button">重置为模板</button>
        <button class="btn btn-secondary btn-sm" id="diyCopy" type="button">复制代码</button>
        <span class="diy-note">使用 /apps/_kit.js 里的工具；发布后会被写入 apps/${esc(state.meta.id)}/app.js</span>
      </div>
      <textarea class="diy-editor" id="diyCode" spellcheck="false" aria-label="应用代码"></textarea>
      <div class="diy-tip">${ICONS.code}<span>提示：先用基础图形（圆、线、矩形、渐变）把想法跑起来，再考虑复杂效果。320×320 里每个坐标都是像素。</span></div>
      <div class="diy-checks" id="diyInlineChecks"></div>
    `;
    const editor = $('#diyCode');
    editor.value = state.code;
    editor.addEventListener('input', () => { state.code = editor.value; });
    $('#diyReset')?.addEventListener('click', () => {
      state.code = templateFor(state.meta);
      editor.value = state.code;
    });
    $('#diyCopy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(editor.value);
        toastSafe('代码已复制');
      } catch {
        editor.select();
        toastSafe('复制失败，已选中代码，请手动复制');
      }
    });
  }

  /* ------------------------------ validation ------------------------------- */

  function addCheck(tone, title, detail = '') {
    state.checks.push({ tone, title, detail });
  }

  function renderChecks(container = $('#diyChecks')) {
    if (!container) return;
    container.innerHTML = state.checks.map((c) => `
      <div class="diy-check-row is-${c.tone}">
        ${c.tone === 'ok' ? ICONS.check : c.tone === 'warn' ? ICONS.warn : ICONS.error}
        <div><b>${esc(c.title)}</b>${c.detail ? `<pre>${esc(c.detail)}</pre>` : ''}</div>
      </div>`).join('');
  }

  async function validateCode() {
    const editor = $('#diyCode');
    if (editor) state.code = editor.value;
    state.checks = [];
    state.app = null;
    state.conflict = false;

    const code = String(state.code || '').trim();
    if (!code) {
      addCheck('error', '代码为空', '请先生成或粘贴一份模板');
      renderChecks($('#diyInlineChecks') || $('#diyChecks'));
      return false;
    }

    let app = null;
    try {
      // 预览时把绝对路径 import 补全为当前 origin，blob 模块才能解析
      const previewCode = code.replace(/(from\s*['"])\/(apps|js)\//g, `$1${location.origin}/$2/`);
      const blob = new Blob([previewCode], { type: 'text/javascript' });
      const url = URL.createObjectURL(blob);
      try {
        const mod = await import(/* @vite-ignore */ url);
        app = mod && mod.default;
      } finally {
        URL.revokeObjectURL(url);
      }
      addCheck('ok', '语法检查通过', '模块可以正常 import');
    } catch (err) {
      addCheck('error', '无法加载模块', err?.message || String(err));
      renderChecks($('#diyInlineChecks') || $('#diyChecks'));
      return false;
    }

    if (!app || typeof app !== 'object') {
      addCheck('error', '缺少默认导出', '请使用 export default { ... }');
      renderChecks($('#diyInlineChecks') || $('#diyChecks'));
      return false;
    }

    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(String(app.id || ''))) {
      addCheck('error', '应用 id 不合法', '只能使用小写字母、数字、- 和 _，1–32 位');
    } else {
      addCheck('ok', `应用 id：${app.id}`);
    }
    if (!app.name) addCheck('error', '缺少 name', '请给应用一个显示名称');
    else addCheck('ok', `名称：${app.name}`);
    if (typeof app.createScene !== 'function') {
      addCheck('error', '缺少 createScene 函数', '导出的对象必须包含 createScene(ctx, params)');
    } else {
      addCheck('ok', 'createScene 已定义');
    }
    if (!state.sceneIds.includes(app.type)) {
      addCheck('warn', '场景尚未在固件中登记', '应用仍可在网页预览；请先在“DIY 场景”生成并烧录，或换一个已存在的场景');
    } else {
      addCheck('ok', `DIY 场景：${app.type}`);
    }

    if (typeof app.createScene === 'function') {
      try {
        const probe = document.createElement('canvas');
        probe.width = 320;
        probe.height = 320;
        const ctx = probe.getContext('2d');
        const scene = app.createScene(ctx, { ...(app.defaults || {}) });
        if (!scene || typeof scene.draw !== 'function') {
          throw new Error('createScene 必须返回 { draw(now, dt), setParams(next) }');
        }
        scene.draw(performance.now(), 16);
        addCheck('ok', '首帧渲染成功');
      } catch (err) {
        addCheck('error', '渲染时出错', err?.message || String(err));
      }
    }

    try {
      const info = await api('/api/apps');
      const exists = (info.apps || []).some((item) => item.id === app.id);
      state.conflict = exists;
      if (exists) addCheck('warn', '已存在同名应用', '发布时会覆盖 apps/\u003cid\u003e/app.js，需要勾选“覆盖已有应用”');
    } catch {
      /* 忽略列表读取失败 */
    }

    const ok = !state.checks.some((c) => c.tone === 'error');
    if (ok) {
      state.app = app;
      state.params = { ...(app.defaults || {}) };
    }
    renderChecks($('#diyInlineChecks') || $('#diyChecks'));
    return ok;
  }

  /* -------------------------------- preview -------------------------------- */

  function renderParams() {
    const wrap = $('#diyParams');
    if (!wrap || !state.app) return;
    wrap.innerHTML = '';
    for (const control of controlsFor(state.app)) {
      const row = document.createElement('div');
      row.className = 'diy-param';
      if (control.type === 'toggle') {
        const on = Number(state.params[control.key]) > 0;
        row.innerHTML = `
          <div class="diy-param-head"><span>${esc(control.label)}</span></div>
          <label class="flash-switch">
            <input type="checkbox" ${on ? 'checked' : ''}>
            <span class="track" aria-hidden="true"></span>
            <span>${on ? '已开启' : '已关闭'}</span>
          </label>`;
        const input = row.querySelector('input');
        const text = row.querySelector('.flash-switch span:last-child');
        input.addEventListener('change', () => {
          const val = input.checked ? 1 : 0;
          state.params[control.key] = val;
          if (text) text.textContent = val ? '已开启' : '已关闭';
          state.scene?.setParams(state.params);
        });
        wrap.appendChild(row);
        continue;
      }
      const value = state.params[control.key] ?? control.min;
      const step = Number(control.step) || 1;
      const shown = step < 1 ? Number(value).toFixed(1) : String(Math.round(Number(value)));
      row.innerHTML = `
        <div class="diy-param-head"><span>${esc(control.label)}</span><b>${shown}${esc(control.suffix || '')}</b></div>
        <input type="range" min="${control.min}" max="${control.max}" step="${control.step}" value="${value}">`;
      const input = row.querySelector('input');
      const label = row.querySelector('b');
      const suffix = control.suffix || '';
      input.addEventListener('input', () => {
        const num = Number(input.value);
        state.params[control.key] = num;
        label.textContent = `${step < 1 ? num.toFixed(1) : Math.round(num)}${suffix}`;
        state.scene?.setParams(state.params);
      });
      wrap.appendChild(row);
    }

    const colors = ['fg', 'accent'].filter((key) => key in state.params);
    if (colors.length) {
      const row = document.createElement('div');
      row.className = 'diy-param';
      row.innerHTML = `<div class="diy-param-head"><span>颜色</span></div><div class="diy-swatches"></div>`;
      const swatches = row.querySelector('.diy-swatches');
      for (const key of colors) {
        const input = document.createElement('input');
        input.type = 'color';
        input.value = state.params[key];
        input.setAttribute('aria-label', key === 'fg' ? '主色' : '辅色');
        input.addEventListener('input', () => {
          state.params[key] = input.value.toUpperCase();
          state.scene?.setParams(state.params);
        });
        swatches.appendChild(input);
      }
      wrap.appendChild(row);
    }
  }

  function startPreview() {
    stopPreview();
    const canvas = $('#diyCanvas');
    const ctx = canvas?.getContext('2d');
    if (!ctx || !state.app) return;
    try {
      state.scene = state.app.createScene(ctx, { ...state.params });
    } catch (err) {
      addCheck('error', '无法启动预览', err?.message || String(err));
      renderChecks();
      return;
    }
    if (!state.scene || typeof state.scene.draw !== 'function') {
      addCheck('error', 'createScene 返回值不正确', '需要返回 { draw, setParams }');
      renderChecks();
      return;
    }
    state.lastFrame = 0;
    const loop = (now) => {
      if (!state.scene) return;
      state.raf = requestAnimationFrame(loop);
      if (!state.lastFrame) state.lastFrame = now;
      const dt = Math.min(60, now - state.lastFrame);
      if (dt < 30) return;
      state.lastFrame = now;
      try {
        state.scene.draw(now, dt);
      } catch (err) {
        stopPreview();
        addCheck('error', '运行时错误', err?.message || String(err));
        renderChecks();
      }
    };
    state.raf = requestAnimationFrame(loop);
  }

  function renderPublished() {
    const box = $('#diyResult');
    if (!box) return;
    box.innerHTML = `<div class="diy-success">
      <b>已发布到 ${esc(state.publishedPath || `apps/${state.app?.id}/app.js`)}</b>
      <span>刷新场景库即可看到它；也可以直接点“上传到开发板”使用当前参数。</span>
    </div>`;
    const openBtn = $('#diyOpenLibrary');
    if (openBtn) openBtn.disabled = false;
  }

  function renderPreview() {
    const app = state.app || {};
    body.innerHTML = `
      <h3>预览与发布</h3>
      <p class="diy-lede">左边是你代码的实时画面，右边可以拖动参数。确认后一键发布到 apps/，或直接把当前参数上传到开发板。</p>
      <div class="diy-preview-grid">
        <div class="diy-canvas-card">
          <div class="diy-canvas-frame"><canvas id="diyCanvas" width="320" height="320" aria-label="DIY 应用实时预览"></canvas></div>
          <div class="diy-canvas-caption">
            <span>${esc(app.name || '')} · ${esc(app.type || '')}</span>
            <span>320 × 320 · LIVE</span>
          </div>
        </div>
        <div class="diy-params" id="diyParams"></div>
      </div>
      <div class="diy-checks" id="diyChecks"></div>
      ${state.conflict ? '<label class="diy-overwrite"><input type="checkbox" id="diyOverwrite"> 覆盖已有应用（会替换 apps/&lt;id&gt;/app.js）</label>' : ''}
      <div id="diyResult"></div>
      <div class="diy-actions">
        <button class="btn btn-secondary btn-sm" id="diyUpload" type="button">上传到开发板</button>
        <button class="btn btn-secondary btn-sm" id="diyOpenLibrary" type="button" ${state.published ? '' : 'disabled'}>在场景库查看</button>
      </div>
    `;
    renderParams();
    renderChecks();
    if (state.published) renderPublished();

    $('#diyUpload')?.addEventListener('click', uploadToBoard);
    $('#diyOpenLibrary')?.addEventListener('click', () => {
      close();
      location.reload();
    });

    startPreview();
  }

  /* -------------------------------- actions -------------------------------- */

  async function publishScene() {
    if (state.scenePublishing) return;
    const id = String($('#diySceneId')?.value || '').trim().toLowerCase();
    const name = String($('#diySceneName')?.value || '').trim() || id;
    if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(id)) {
      toastSafe('场景展示 ID 只能包含小写字母、数字、- 和 _', 'error');
      return;
    }
    if (state.sceneEditOriginalId && id !== state.sceneEditOriginalId) {
      toastSafe('编辑已有场景时不能修改场景展示 ID，请从场景管理重新创建', 'error');
      return;
    }
    const previousUid = state.sceneEditOriginalUid || '';
    const categories = state.sceneCategories
      .map((cat) => String(cat || '').replace(/[\r\n\t]/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!categories.length) {
      toastSafe('至少保留一个分类', 'error');
      return;
    }
    const category = categories[0];
    const spec = serializeCustomSpec(state.customElements, state.customBg);
    const code = sceneCppFor(id, name, state.customElements, state.customBg, categories, state.sceneUid);
    state.sceneAppId = '';
    state.sceneFlashDone = false;
    state.scenePublishing = true;
    const btn = $('#diyPublishScene');
    if (btn) btn.disabled = true;
    const resultBox = $('#diySceneResult');
    if (resultBox) resultBox.innerHTML = '';
    try {
      const res = await api('/api/scenes/publish', {
        method: 'POST',
        body: JSON.stringify({ sceneUid: state.sceneUid, sceneId: id, name, code, previousUid }),
      });
      state.scenePublished = res.path || '';
      state.sceneUid = res.sceneUid || state.sceneUid;
      state.sceneEditOriginalUid = state.sceneUid;
      state.sceneEditOriginalId = id;
      state.sceneCategories = categories;
      state.sceneCategory = category;
      // C++ 场景头只能带一个主分类；完整分类写入场景元数据，供场景管理多选展示。
      try {
        await api('/api/scenes/meta', {
          method: 'POST',
          body: JSON.stringify({ id: state.sceneUid, name, category, categories }),
        });
      } catch {
        /* 老服务端或元数据写入失败时，至少保留 C++ 里的主分类 */
      }
      state.sceneSpecs[id] = { name, category, categories, spec };
      saveSceneSpecs(state.sceneSpecs);
      if (!state.sceneIds.includes(state.sceneUid)) {
        state.sceneIds.push(state.sceneUid);
        state.scenes.push({ id: state.sceneUid, sceneUid: state.sceneUid, sceneId: id, name, category, categories, spec, builtin: false });
      }
      state.meta.deviceType = state.sceneUid;
      state.sceneDraftId = id;

      let appLine = '';
      if ($('#diyPublishApp')?.checked) {
        const appId = appIdForSceneUid(state.sceneUid);
        const appMeta = {
          id: appId,
          name,
          en: name,
          category,
          tagline: '由 DIY 场景生成',
          fg: state.meta.fg,
          accent: state.meta.accent,
          fps: state.meta.fps,
          deviceType: state.sceneUid,
          sceneId: id,
          sceneFile: sceneSourceFileName(state.sceneUid),
        };
        const elementEntries = usedElementEntries(state.customElements);
        try {
          await api('/api/apps/publish', {
            method: 'POST',
            body: JSON.stringify({ id: appId, code: sceneAppTemplateFor(appMeta, spec, elementEntries, state.sceneUid), overwrite: true, sceneUid: state.sceneUid }),
          });
          state.sceneAppId = appId;
          appLine = `<span class="diy-success-ok">已同步到首页场景库 · 卡片“${esc(name)}”</span>`;
        } catch (appErr) {
          appLine = `<span class="diy-success-warn">场景已发布，但上架首页失败：${esc(appErr.message)}</span>`;
        }
      }

      let flashLine = '';
      if (state.publishFlash) {
        if (typeof onFlashScene !== 'function') {
          flashLine = '<span class="diy-success-warn">场景已发布，但当前页面没有可用的静默烧录服务</span>';
        } else {
          const progressBox = $('#diySceneResult');
          if (progressBox) {
            progressBox.innerHTML = `<div class="diy-success">
              <b>已发布场景 ${esc(id)}</b>
              <span id="diyFlashStage">正在静默编译并烧录到固件…</span>
            </div>`;
          }
          try {
            const flashResult = await onFlashScene(state.sceneUid, {
              onProgress: ({ stage }) => {
                const stageEl = $('#diyFlashStage');
                if (stageEl) stageEl.textContent = stage ? `固件烧录：${stage}` : '正在静默编译并烧录到固件…';
              },
            });
            const sizeText = Number(flashResult?.size) > 0 ? ` · ${(Number(flashResult.size) / 1024).toFixed(1)} KB` : '';
            state.sceneFlashDone = true;
            flashLine = `<span class="diy-success-ok">已编译并烧录到固件${sizeText}</span>`;
          } catch (flashErr) {
            state.sceneFlashDone = false;
            flashLine = `<span class="diy-success-warn">场景已发布，但静默烧录失败：${esc(flashErr.message)}</span>`;
          }
        }
      }

      renderInfo();
      updateFooter();
      const sceneSavedLine = !state.publishApp
        ? '<span class="diy-success-note">未上架首页；场景已保存到固件场景库，可稍后在「场景管理」继续编辑。</span>'
        : '';
      const flashed = flashLine.includes('已编译并烧录');
      const nextStep = flashed
        ? (state.sceneAppId
          ? '固件已更新，设备重启后可直接在首页场景库推送该场景。'
          : '固件已更新；可稍后在「场景管理」继续编辑，或重新发布并勾选上架生成首页卡片。')
        : (state.sceneAppId
          ? '下一步：使用顶部「烧录固件」重新编译上传；或发布时勾选“同时烧录到固件”。烧录后即可在首页场景库推送这个场景。'
          : '场景已保存到固件场景库；可稍后在「场景管理」继续编辑，或重新发布并勾选上架生成首页卡片。');
      const box = $('#diySceneResult');
      if (box) {
        box.innerHTML = `<div class="diy-success">
          <b>已发布场景 ${esc(id)}</b>
          <span>${esc(res.path || '')} · registry.cpp 已登记</span>
          ${appLine}
          ${flashLine}
          ${sceneSavedLine}
          <span>${nextStep}</span>
        </div>`;
      }
      toastSafe('场景已发布' + (state.sceneAppId ? '，并已上架首页场景库' : '') + (flashLine.includes('已编译并烧录') ? '，并已烧录到固件' : ''), 'success');
      onScenePublished?.(id);
    } catch (err) {
      const box = $('#diySceneResult');
      if (box) {
        box.innerHTML = `<div class="diy-checks"><div class="diy-check-row is-error">${ICONS.error}<div><b>发布失败</b><pre>${esc(err.message)}</pre></div></div></div>`;
      }
      toastSafe(`发布场景失败：${err.message}`, 'error');
    } finally {
      state.scenePublishing = false;
      updateFooter();
      if (btn) btn.disabled = false;
    }
  }

  async function publish() {
    if (!state.app || state.publishing) return;
    const overwrite = Boolean($('#diyOverwrite')?.checked);
    if (state.conflict && !overwrite) {
      toastSafe('已存在同名应用，请勾选“覆盖已有应用”再发布', 'error');
      return;
    }
    state.publishing = true;
    updateFooter();
    try {
      const res = await api('/api/apps/publish', {
        method: 'POST',
        body: JSON.stringify({ id: state.app.id, code: state.code, overwrite }),
      });
      state.published = true;
      state.publishedPath = res.path || `apps/${res.id}/app.js`;
      state.conflict = true;
      state.checks = state.checks.filter((c) => !c.title.startsWith('已发布'));
      addCheck('ok', '发布成功', state.publishedPath);
      renderPreview();
      toastSafe('已发布，刷新场景库即可看到', 'success');
    } catch (err) {
      addCheck('error', '发布失败', err?.message || String(err));
      renderChecks();
      toastSafe(`发布失败：${err.message}`, 'error');
    } finally {
      state.publishing = false;
      updateFooter();
    }
  }

  async function uploadToBoard() {
    if (!state.app || state.pushing) return;
    if (typeof onPush !== 'function') {
      toastSafe('当前页面不支持上传到开发板', 'error');
      return;
    }
    state.pushing = true;
    updateFooter();
    try {
      await onPush(state.app, { ...state.params });
    } catch (err) {
      const message = err?.message || String(err);
      if (!/设备未连接/.test(message)) toastSafe(`上传失败：${message}`, 'error');
    } finally {
      state.pushing = false;
      updateFooter();
    }
  }

  /* ---------------------------- element packages ---------------------------- */

  let cpeRoot = null;

  function closeCpeDialog() {
    if (!cpeRoot) return;
    cpeRoot.remove();
    cpeRoot = null;
  }

  function openCpeDialog(title, bodyHtml, footerHtml, options = {}) {
    closeCpeDialog();
    cpeRoot = document.createElement('div');
    cpeRoot.className = 'cpe-overlay';
    cpeRoot.innerHTML = `
      <div class="cpe-panel${options.wide ? ' cpe-panel--wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="cpeTitle">
        <header class="cpe-head">
          <div>
            <p class="eyebrow">Element package · .CPE</p>
            <b id="cpeTitle">${esc(title)}</b>
          </div>
          <button class="cpe-close" type="button" aria-label="关闭">×</button>
        </header>
        <div class="cpe-body">${bodyHtml}</div>
        <footer class="cpe-foot">${footerHtml}</footer>
      </div>`;
    cpeRoot.addEventListener('click', (event) => {
      if (event.target === cpeRoot) closeCpeDialog();
    });
    cpeRoot.querySelector('.cpe-close')?.addEventListener('click', closeCpeDialog);
    document.body.appendChild(cpeRoot);
    return cpeRoot;
  }

  function openExportDialog() {
    const elements = listAllElements();
    if (!elements.length) {
      toastSafe('元素库为空，无法导出', 'error');
      return;
    }
    const groups = new Map();
    for (const element of elements) {
      if (!groups.has(element.categoryLabel)) groups.set(element.categoryLabel, []);
      groups.get(element.categoryLabel).push(element);
    }
    const rows = [...groups.entries()].map(([categoryLabel, items]) => `
      <div class="cpe-group">
        <div class="cpe-group-title">${esc(categoryLabel)}<span>${items.length}</span></div>
        ${items.map((element) => `
          <label class="cpe-row">
            <input type="checkbox" data-element-key="${esc(element.key)}">
            <span class="cpe-row-main"><b>${esc(element.name)}</b><em>${esc(element.uid)}</em></span>
          </label>`).join('')}
      </div>`).join('');
    const body = `
      <p class="cpe-lede">选择要分享的元素；导出文件为 <b>.CPE</b> 压缩包，其他用户可以导入自己的元素库。</p>
      <div class="cpe-toolbar">
        <label class="cpe-check"><input type="checkbox" id="cpeSelectAll"> 全选</label>
        <span class="cpe-note" id="cpeSelectedCount">未选择元素</span>
      </div>
      <div class="cpe-list">${rows}</div>`;
    const footer = `
      <button class="btn btn-secondary btn-sm" id="cpeCancel" type="button">取消</button>
      <button class="btn btn-primary btn-sm" id="cpeExportConfirm" type="button" disabled>导出 .CPE</button>`;
    const root = openCpeDialog('导出元素包', body, footer);
    const boxes = () => [...root.querySelectorAll('input[data-element-key]')];
    const update = () => {
      const selected = boxes().filter((box) => box.checked);
      const count = root.querySelector('#cpeSelectedCount');
      if (count) count.textContent = selected.length ? `已选择 ${selected.length} 个元素` : '未选择元素';
      const confirm = root.querySelector('#cpeExportConfirm');
      if (confirm) confirm.disabled = selected.length === 0;
    };
    boxes().forEach((box) => box.addEventListener('change', update));
    root.querySelector('#cpeSelectAll')?.addEventListener('change', (event) => {
      boxes().forEach((box) => { box.checked = event.target.checked; });
      update();
    });
    root.querySelector('#cpeCancel')?.addEventListener('click', closeCpeDialog);
    root.querySelector('#cpeExportConfirm')?.addEventListener('click', async () => {
      const button = root.querySelector('#cpeExportConfirm');
      if (button) button.disabled = true;
      try {
        const result = await exportPackage(boxes().filter((box) => box.checked).map((box) => box.dataset.elementKey));
        closeCpeDialog();
        toastSafe(`已导出 ${result.count} 个元素（含 JS / C++ 源码）`, 'success');
      } catch (error) {
        toastSafe(error?.message || '导出失败', 'error');
        if (button) button.disabled = false;
      }
    });
    update();
  }

  function openImportDialog(manifest, fileName = '', options = {}) {
    const overwrite = Boolean(options.overwrite);
    const categoryOptions = listCategoryPaths()
      .sort((a, b) => a.localeCompare(b, 'zh-CN'))
      .map((path) => `<option value="${esc(path)}"></option>`)
      .join('');
    const defaultCategory = options.defaultCategory || defaultImportCategory(manifest);
    const remoteContext = options.remoteContext || null;
    const remoteLogBox = remoteContext ? `
      <div class="cpe-remote-result cpe-remote-import-pending">
        <div class="cpe-remote-progress-head"><span>共创元素仓库导入日志</span><b>80%</b></div>
        <div class="cpe-remote-progress-bar"><i style="width:80%"></i></div>
        <div class="cpe-remote-log-lines">${(remoteContext.logs || []).map((line) => `<span>${esc(line)}</span>`).join('')}</div>
      </div>` : '';
    const body = `
      <p class="cpe-lede">${fileName ? `<b>${esc(fileName)}</b> · ` : ''}包含 <b>${manifest.elements.length}</b> 个元素。导入后可在任意 DIY 场景中使用。</p>
      ${remoteLogBox}
      <label class="cpe-field"><span>导入到分类</span>
        <input id="cpeCategoryInput" type="text" spellcheck="false" list="cpeCategoryOptions" value="${esc(defaultCategory)}" placeholder="例如：我的分类 / 自然 / 鱼">
        <datalist id="cpeCategoryOptions">${categoryOptions}</datalist>
      </label>
      <p class="cpe-hint">使用 <b>/</b> 分隔多级分类；至少一级，每一级名称不能和已有分类重名。分类不存在时会自动新建；${overwrite ? '同名元素会更新源码与参数，保留原元素 ID。' : '分类与元素 ID 都重复的元素会标红并跳过。'}</p>
      <p class="cpe-status" id="cpeCategoryStatus"></p>
      <div class="cpe-package-elements" id="cpePackageElements"></div>`;
    const footer = `
      <button class="btn btn-secondary btn-sm" id="cpeCancel" type="button">取消</button>
      <button class="btn btn-primary btn-sm" id="cpeImportConfirm" type="button">${overwrite ? '更新元素包' : '导入元素包'}</button>`;
    const root = openCpeDialog(overwrite ? '更新元素包' : '导入元素包', body, footer);
    const input = root.querySelector('#cpeCategoryInput');
    const status = root.querySelector('#cpeCategoryStatus');
    const confirm = root.querySelector('#cpeImportConfirm');
    const elementsRoot = root.querySelector('#cpePackageElements');

    const renderRows = (rows) => {
      if (!elementsRoot) return;
      elementsRoot.innerHTML = rows.map((row) => `
        <div class="cpe-package-row${row.duplicate ? ' is-duplicate' : ''}${row.update ? ' is-update' : ''}">
          <span class="cpe-package-name">${esc(row.name || '元素')}</span>
          <em>${esc(row.sourceUid || '')}</em>
          ${row.update ? '<span class="cpe-update-tag">已导入 · 将更新</span>' : row.duplicate ? '<span class="cpe-dup-tag">已存在 · 将跳过</span>' : ''}
        </div>`).join('');
    };

    const validate = () => {
      try {
        const resolved = resolveCategoryInput(input.value);
        const analysis = analyzeImport(manifest, input.value, { overwrite });
        renderRows(analysis.rows);
        const categoryText = resolved.created.length
          ? `将新建分类：${resolved.created.map((path) => path.join(' / ')).join(' → ')}`
          : `将导入到已有分类：${resolved.path.join(' / ')}`;
        const duplicateText = analysis.duplicateCount
          ? `；已存在 ${analysis.duplicateCount} 个重复元素，将跳过`
          : '';
        const updateText = analysis.updateCount ? `；将更新 ${analysis.updateCount} 个已导入元素` : '';
        status.textContent = `${categoryText}${duplicateText}${updateText}`;
        status.className = analysis.importableCount ? (resolved.created.length ? 'cpe-status is-new' : 'cpe-status is-ok') : 'cpe-status is-error';
        confirm.disabled = analysis.importableCount === 0;
        confirm.textContent = analysis.importableCount
          ? `${overwrite ? '更新元素包' : '导入元素包'}（${analysis.importableCount}）`
          : '没有可导入元素';
      } catch (error) {
        renderRows(manifest.elements.map((source) => ({
          name: source.name,
          sourceUid: source.sourceUid || source.uid || '',
          duplicate: false,
        })));
        status.textContent = error?.message || '分类无效';
        status.className = 'cpe-status is-error';
        confirm.disabled = true;
        confirm.textContent = overwrite ? '更新元素包' : '导入元素包';
      }
    };
    input.addEventListener('input', validate);
    root.querySelector('#cpeCancel')?.addEventListener('click', closeCpeDialog);
    confirm.addEventListener('click', async () => {
      confirm.disabled = true;
      try {
        const analysis = analyzeImport(manifest, input.value, { overwrite });
        if (!analysis.importableCount) {
          status.textContent = '所有元素都已存在，本次不会导入';
          status.className = 'cpe-status is-error';
          confirm.textContent = '没有可导入元素';
          return;
        }
        const sourceData = readPackageSources(manifest);
        const packageId = `pkg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const response = await fetch('/api/elements/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ packageId, files: sourceData.files }),
        });
        const saved = await response.json().catch(() => ({}));
        if (!response.ok || !saved.ok) throw new Error(saved.error || `源码写入失败（HTTP ${response.status}）`);
        const result = importPackage(manifest, input.value, saved, { overwrite });
        ELEMENT_GROUPS = buildPaletteGroups();
        closeCpeDialog();
        renderInfo();
        const skippedText = result.duplicateCount ? `，跳过 ${result.duplicateCount} 个重复元素` : '';
        const updatedText = result.updated.length ? `，更新 ${result.updated.length} 个元素` : '';
        toastSafe(`已导入 ${result.imported.length} 个元素${updatedText}（JS ${sourceData.jsCount} / C++ ${sourceData.cppCount}）到「${result.categoryPath.join(' / ')}」${skippedText}`, 'success');
        if (typeof options.onImported === 'function') {
          try { options.onImported(result, sourceData); } catch { /* ignore */ }
        }
      } catch (error) {
        status.textContent = error?.message || '导入失败';
        status.className = 'cpe-status is-error';
        confirm.disabled = false;
      }
    });
    validate();
    input.focus({ preventScroll: true });
  }

  /* ---------------------------- element manager ---------------------------- */

  function syncElementLibraryUi() {
    // 覆盖重生成会复用同一 JS 路径；清掉旧模块缓存并按新版本重新加载，
    // 让当前页面里已经放置的元素也能立即表现新版本。
    refreshCustomRuntimeCache();
    ELEMENT_GROUPS = buildPaletteGroups();
    if (overlay && !overlay.hidden) renderInfo();
  }

  async function scenesUsingElements(elements) {
    const uids = new Set((elements || []).map((element) => element.uid).filter(Boolean));
    if (!uids.size) return [];
    let scenes = [];
    try {
      const info = await api('/api/scenes');
      scenes = Array.isArray(info.scenes) ? info.scenes : [];
    } catch {
      return [];
    }
    return scenes.filter((scene) => !scene.native
      && Array.isArray(scene.elementIds)
      && scene.elementIds.some((uid) => uids.has(uid)));
  }

  function sceneDeletePrompt(elements, scenes) {
    const names = (elements || []).map((element) => element.name || element.uid).join('、');
    if (scenes.length) {
      const lines = scenes.map((scene) => `· ${scene.name}（${scene.id}）`).join('\n');
      return window.confirm(`以下自定义场景绑定了要删除的元素：\n\n${lines}\n\n物理删除元素时，这些场景也会被物理删除并从场景库 / 首页移除，且无法恢复。\n\n继续删除「${names}」？`);
    }
    return window.confirm(`确定物理删除「${names}」？删除后无法恢复。`);
  }

  async function purgeScenesForElements(scenes) {
    if (!scenes.length) return 0;
    for (const scene of scenes) {
      await api('/api/scenes/delete', {
        method: 'POST',
        body: JSON.stringify({ id: scene.id }),
      });
      await api('/api/scenes/trash/delete', {
        method: 'POST',
        body: JSON.stringify({ id: scene.id }),
      });
      const appId = appIdForSceneUid(scene.sceneUid || scene.id);
      try {
        await api('/api/apps/delete', {
          method: 'POST',
          body: JSON.stringify({ id: appId }),
        });
      } catch {
        /* 没有对应应用卡片时忽略 */
      }
    }
    await loadScenes();
    if (typeof onLibraryChanged === 'function') {
      try {
        onLibraryChanged();
      } catch {
        /* ignore */
      }
    }
    return scenes.length;
  }

  function openElementManager({ remoteOnly = false } = {}) {
    let tab = remoteOnly ? 'remote' : 'active';
    let query = '';
    const MIRROR_KEY = 'cyberprism.elements.remoteMirror';
    let remoteItems = [];
    let remoteImportedRecords = [];
    let remoteUpdates = {};
    let remoteLoaded = false;
    let remoteLoading = false;
    let remoteUpdating = false;
    let remoteError = '';
    let remoteSource = '';

    const loadMirror = () => {
      try { return localStorage.getItem(MIRROR_KEY) || ''; } catch { return ''; }
    };
    const saveMirror = (value) => {
      try { localStorage.setItem(MIRROR_KEY, String(value || '').trim()); } catch { /* ignore */ }
    };

    const remoteMarkup = `
      <div class="el-remote-tools" id="elRemoteTools">
        <label class="el-remote-mirror"><span>镜像地址（可选）</span>
          <input id="elRemoteMirror" type="text" spellcheck="false" value="${esc(loadMirror())}" placeholder="https://mirror.com">
        </label>
        <button class="btn btn-secondary btn-sm" id="elRemoteRefresh" type="button">刷新共创元素</button>
      </div>
      <div class="el-remote-progress" id="elRemoteProgress" hidden>
        <div class="el-remote-progress-head"><span id="elRemoteProgressLabel">准备导入</span><b id="elRemoteProgressValue">0%</b></div>
        <div class="el-remote-progress-bar"><i id="elRemoteProgressFill"></i></div>
        <div class="el-remote-log" id="elRemoteLog"></div>
      </div>
      <p class="el-remote-status" id="elRemoteStatus" hidden></p>
      <div class="el-remote-list" id="elRemoteList" hidden></div>`;

    const body = remoteOnly
      ? `
      <p class="cpe-lede">共创元素库：浏览社区共创的元素包，一键导入或更新到本地元素库，导入后即可在场景中直接使用。</p>
      <div class="el-manager-tools">
        <input id="elManagerSearch" type="search" spellcheck="false" placeholder="搜索共创元素名称 / 作者 / 分类" autocomplete="off">
      </div>
      ${remoteMarkup}
      <div class="el-manager-list" id="elManagerList" hidden></div>`
      : `
      <p class="cpe-lede">管理元素库：按名称搜索，移入回收站，或恢复 / 物理删除元素。物理删除会同时清理绑定它的自定义场景。</p>
      <div class="el-manager-tools">
        <input id="elManagerSearch" type="search" spellcheck="false" placeholder="搜索元素名称 / ID / 分类" autocomplete="off">
      </div>
      <div class="el-manager-tabs">
        <button class="el-manager-tab is-active" type="button" data-el-tab="active">元素库 <span id="elManagerActiveCount">0</span></button>
        <button class="el-manager-tab" type="button" data-el-tab="trash">回收站 <span id="elManagerTrashCount">0</span></button>
      </div>
      <div class="el-manager-list" id="elManagerList"></div>`;
    const footer = remoteOnly
      ? '<button class="btn btn-primary btn-sm" id="elManagerClose" type="button">关闭</button>'
      : `
      <button class="btn btn-secondary btn-sm" id="elManagerRestoreAll" type="button" hidden>一键恢复</button>
      <button class="btn btn-secondary btn-sm is-danger" id="elManagerClearTrash" type="button" hidden>清空回收站</button>
      <button class="btn btn-primary btn-sm" id="elManagerClose" type="button">关闭</button>`;

    const root = openCpeDialog(remoteOnly ? '共创元素库' : '元素管理', body, footer, { wide: remoteOnly });
    const listRoot = root.querySelector('#elManagerList');
    const remoteTools = root.querySelector('#elRemoteTools');
    const remoteStatus = root.querySelector('#elRemoteStatus');
    const remoteList = root.querySelector('#elRemoteList');
    const remoteMirrorInput = root.querySelector('#elRemoteMirror');
    const remoteRefreshBtn = root.querySelector('#elRemoteRefresh');
    const remoteProgress = root.querySelector('#elRemoteProgress');
    const remoteProgressLabel = root.querySelector('#elRemoteProgressLabel');
    const remoteProgressValue = root.querySelector('#elRemoteProgressValue');
    const remoteProgressFill = root.querySelector('#elRemoteProgressFill');
    const remoteLog = root.querySelector('#elRemoteLog');
    const searchInput = root.querySelector('#elManagerSearch');
    const activeCount = root.querySelector('#elManagerActiveCount');
    const trashCount = root.querySelector('#elManagerTrashCount');
    const restoreAllBtn = root.querySelector('#elManagerRestoreAll');
    const clearTrashBtn = root.querySelector('#elManagerClearTrash');

    const matches = (element) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return [
        element.name,
        element.id,
        element.uid,
        element.categoryLabel,
        element.hint,
      ].filter(Boolean).some((value) => String(value).toLowerCase().includes(needle));
    };

    const remoteMatches = (item) => {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return [item.show_name, item.author, item.category, item.github_repo_url]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    };

    const base64ToBytes = (base64) => {
      const binary = atob(String(base64 || ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    };

    const showRemoteResult = (item, result, context = {}) => {
      const imported = Array.isArray(result?.imported) ? result.imported : [];
      const updated = Array.isArray(result?.updated) ? result.updated : [];
      const changed = [...updated, ...imported];
      const skipped = Number(result?.duplicateCount) || 0;
      const logs = Array.isArray(context.logs) ? [...context.logs] : [];
      logs.push(`完成：更新 ${updated.length} 个元素，导入 ${imported.length} 个元素${skipped ? `，跳过 ${skipped} 个重复元素` : ''}`);
      const packageIds = [...new Set(changed.map((element) => element.packageId).filter(Boolean))];
      if (packageIds.length) {
        logs.push(`前端元素源码目录：apps/elements/imported/${packageIds.join('、')}/`);
        logs.push(`固件元素源码目录：firmware/CyberPrism/src/scenes/elements/imported/${packageIds.join('、')}/`);
      }
      if (result?.categoryPath?.length) logs.push(`元素库分类：${result.categoryPath.join(' / ')}`);
      if (context.commitId) logs.push(`已记录 commit：${context.commitId}`);
      const rows = changed.map((element) => {
        const isUpdate = updated.includes(element);
        return `<div class="cpe-package-row${isUpdate ? ' is-update' : ''}">
          <span class="cpe-package-name">${esc(element.name || '元素')}</span>
          <em>${esc((element.categoryPath || []).join(' / '))}</em>
          <span class="${isUpdate ? 'cpe-update-tag' : 'cpe-dup-tag'}">${isUpdate ? '已更新' : '已导入'}</span>
        </div>`;
      }).join('');
      const actionText = updated.length ? `已更新 ${updated.length} 个元素` : '';
      const importText = imported.length ? `已导入 ${imported.length} 个元素` : '';
      const body = `
        <p class="cpe-lede">共创元素${updated.length ? '更新' : '导入'}完成：<b>${esc(item.show_name || '')}</b>（作者：${esc(item.author || '未知')}）。</p>
        <div class="cpe-remote-result">
          <div class="cpe-remote-progress-head"><span>导入进度</span><b>100%</b></div>
          <div class="cpe-remote-progress-bar"><i style="width:100%"></i></div>
          <div class="cpe-remote-log-lines">${logs.map((line) => `<span>${esc(line)}</span>`).join('')}</div>
        </div>
        <p class="cpe-status is-ok">${[actionText, importText].filter(Boolean).join('，') || '没有变更'}${skipped ? `，跳过 ${skipped} 个重复元素` : ''}</p>
        <div class="cpe-package-elements">${rows || '<span class="cpe-note">没有新增元素</span>'}</div>`;
      const footer = '<button class="btn btn-primary btn-sm" id="cpeRemoteResultClose" type="button">关闭</button>';
      const root = openCpeDialog(updated.length ? '共创元素更新完成' : '共创元素导入完成', body, footer);
      root.querySelector('#cpeRemoteResultClose')?.addEventListener('click', closeCpeDialog);
    };

    let remoteLogs = [];
    const resetRemoteLogs = () => {
      remoteLogs = [];
      if (remoteLog) remoteLog.innerHTML = '';
      if (remoteProgress) remoteProgress.hidden = false;
      if (remoteProgressLabel) remoteProgressLabel.textContent = '准备导入';
      if (remoteProgressValue) remoteProgressValue.textContent = '0%';
      if (remoteProgressFill) remoteProgressFill.style.width = '0%';
    };
    const setRemoteProgress = (percent, label) => {
      if (remoteProgress) remoteProgress.hidden = false;
      if (remoteProgressLabel) remoteProgressLabel.textContent = label;
      if (remoteProgressValue) remoteProgressValue.textContent = `${Math.max(0, Math.min(100, percent))}%`;
      if (remoteProgressFill) remoteProgressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    };
    const addRemoteLog = (line) => {
      remoteLogs.push(String(line || ''));
      if (remoteLog) {
        const lineEl = document.createElement('span');
        lineEl.textContent = String(line || '');
        remoteLog.appendChild(lineEl);
      }
    };

    const remoteRecordFor = (url) => remoteImportedRecords.find((record) => (
      String(record.repoUrl || '').toLowerCase() === String(url || '').toLowerCase()
    )) || null;

    const recordRemoteImport = async (record) => {
      const result = await api('/api/elements/remote/record', {
        method: 'POST',
        body: JSON.stringify(record),
      });
      return result.record || null;
    };

    const importRemoteItem = async (index, options = {}) => {
      const update = Boolean(options.update);
      const item = remoteItems[index];
      if (!item) return;
      const url = String(item.github_repo_url || '');
      const existingRecord = remoteRecordFor(url);
      if (!update && existingRecord) {
        toastSafe('这个共创元素已经导入过，请点击更新', 'info');
        return;
      }
      if (update && !existingRecord) {
        toastSafe('没有找到该仓库的导入记录', 'error');
        return;
      }
      resetRemoteLogs();
      setRemoteProgress(5, update ? '准备更新' : '准备导入');
      addRemoteLog(`仓库地址：${url}`);
      addRemoteLog(`默认分类：${existingRecord?.category || item.category || '自定义'}`);
      if (update) addRemoteLog(`本地记录 commit：${existingRecord.commitId || '未知'}`);
      try {
        saveMirror(remoteMirrorInput?.value || '');
        setRemoteProgress(20, update ? '拉取仓库最新版本' : '拉取共创元素仓库');
        addRemoteLog('正在拉取元素仓库（已存在时执行 git pull）...');
        const result = await api('/api/elements/remote/import', {
          method: 'POST',
          body: JSON.stringify({ repoUrl: url, mirror: remoteMirrorInput?.value || '' }),
        });
        setRemoteProgress(50, '仓库拉取完成');
        addRemoteLog(`仓库目录：${result.repoDir || '未知'}`);
        addRemoteLog(`最新 commit：${result.commitId || '未知'}`);
        const files = Array.isArray(result.files) ? result.files : [];
        addRemoteLog(`发现 ${files.length} 个 .CPE 文件`);
        if (!files.length) throw new Error('共创元素仓库没有可导入的 .CPE 文件');
        setRemoteProgress(65, '解析元素包');
        const elements = [];
        const sourceFiles = new Map();
        for (const file of files) {
          const manifest = readPackage(base64ToBytes(file.base64));
          if (Array.isArray(manifest.elements)) elements.push(...manifest.elements);
          if (manifest.files instanceof Map) {
            for (const [name, data] of manifest.files) sourceFiles.set(name, data);
          }
          addRemoteLog(`读取元素包：${file.name || '元素包'}`);
        }
        if (!elements.length) throw new Error('共创元素包中没有元素');
        addRemoteLog(`共解析到 ${elements.length} 个元素`);
        setRemoteProgress(80, update ? '等待确认更新分类' : '等待确认导入分类');
        addRemoteLog(update ? '仓库已就绪，确认后将更新已导入元素' : '仓库已就绪，请选择导入分类并确认');
        const merged = {
          format: 'CyberPrism Element Package',
          version: 1,
          elements,
          files: sourceFiles,
        };
        const remoteContext = {
          logs: [...remoteLogs],
          repoUrl: url,
          repoDir: result.repoDir || '',
          commitId: result.commitId || '',
          update,
          fileCount: files.length,
          elementCount: elements.length,
        };
        const defaultCategory = existingRecord?.category || item.category || '自定义';
        openImportDialog(merged, `${item.author || '未知作者'} / ${item.show_name || '共创元素'}`, {
          defaultCategory,
          overwrite: update,
          remoteContext,
          onImported: async (importResult) => {
            try {
              await recordRemoteImport({
                repoUrl: url,
                author: item.author || existingRecord?.author || '',
                showName: item.show_name || existingRecord?.showName || '',
                category: importResult.categoryPath.join('/'),
                commitId: result.commitId || '',
              });
            } catch (error) {
              toastSafe(error?.message || '写入导入记录失败', 'error');
            }
            showRemoteResult(item, importResult, remoteContext);
          },
        });
      } catch (error) {
        setRemoteProgress(100, update ? '更新中断' : '导入中断');
        addRemoteLog(`错误：${error?.message || (update ? '共创元素更新失败' : '共创元素导入失败')}`);
        if (remoteStatus) {
          remoteStatus.hidden = false;
          remoteStatus.textContent = error?.message || (update ? '共创元素更新失败' : '共创元素导入失败');
          remoteStatus.className = 'el-remote-status is-error';
        }
        toastSafe(error?.message || (update ? '共创元素更新失败' : '共创元素导入失败'), 'error');
      }
    };

    const renderRemote = () => {
      if (!remoteList) return;
      if (remoteStatus) remoteStatus.hidden = false;
      remoteList.hidden = false;
      listRoot.hidden = true;
      if (remoteLoading) {
        if (remoteStatus) {
          remoteStatus.textContent = '正在拉取共创元素库元数据...';
          remoteStatus.className = 'el-remote-status is-loading';
        }
        remoteList.innerHTML = '';
        return;
      }
      if (remoteError) {
        if (remoteStatus) {
          remoteStatus.textContent = remoteError;
          remoteStatus.className = 'el-remote-status is-error';
        }
        remoteList.innerHTML = '';
        return;
      }
      if (remoteStatus) {
        remoteStatus.textContent = remoteSource === 'local'
          ? '共创元素库不可用，当前显示本地元数据仓库内容'
          : remoteSource === 'cache'
            ? '共创元素库刷新失败，当前显示本地缓存'
            : '共创元素库元数据已加载';
        remoteStatus.className = 'el-remote-status is-ok';
      }
      const importedMap = new Map(remoteImportedRecords.map((record) => [
        String(record.repoUrl || '').toLowerCase(),
        record,
      ]));
      const items = remoteItems.filter(remoteMatches);
      if (!items.length) {
        remoteList.innerHTML = `<div class="el-manager-empty">${remoteItems.length ? '没有匹配的共创元素。' : '共创元素库元数据文件中暂无元素。'}</div>`;
        return;
      }
      remoteList.innerHTML = items.map((item) => {
        const index = remoteItems.indexOf(item);
        const url = String(item.github_repo_url || '');
        const record = importedMap.get(url.toLowerCase()) || null;
        const updateInfo = remoteUpdates[url] || null;
        let button = `<button class="btn btn-secondary btn-sm" type="button" data-remote-import="${index}">一键导入</button>`;
        if (record && updateInfo?.hasUpdate) {
          button = `<button class="btn btn-primary btn-sm el-remote-update-btn" type="button" data-remote-update="${index}" title="最新 commit：${esc(updateInfo.latestCommitId || '')}">更新</button>`;
        } else if (record) {
          button = '<button class="btn btn-secondary btn-sm" type="button" disabled>已导入</button>';
        }
        const commitText = record?.commitId ? `最新提交 commit ${esc(String(record.commitId).slice(0, 12))}` : '';
        const updateText = updateInfo?.hasUpdate
          ? ` · 可更新 ${esc(String(updateInfo.latestCommitId || '').slice(0, 12))}`
          : '';
        const categoryParts = String(item.category || '自定义')
          .split(/[\/／]/)
          .map((part) => part.trim())
          .filter(Boolean);
        const categoryMarkup = (categoryParts.length ? categoryParts : ['自定义'])
          .map((part, index) => `<span class="el-remote-cat cat-tone-${index % 3}">${esc(part)}</span>`)
          .join('<i class="el-remote-cat-sep" aria-hidden="true">/</i>');
        return `<div class="el-remote-row">
          <div class="el-manager-copy">
            <div class="el-manager-name">
              <b class="el-remote-name">${esc(item.show_name || '未命名元素')}</b>
              <span class="el-remote-cats">${categoryMarkup}</span>
            </div>
            <span class="el-remote-author">作者：${esc(item.author || '未知作者')}</span>
            <button class="el-remote-repo" type="button" data-remote-copy-url="${esc(url)}" title="点击复制仓库地址">仓库地址：${esc(url)}</button>
            ${commitText ? `<span class="el-remote-commit">${commitText}${updateText}</span>` : ''}
          </div>
          ${button}
        </div>`;
      }).join('');
    };

    const loadRemoteUpdates = async () => {
      const repoUrls = remoteImportedRecords.map((record) => record.repoUrl).filter(Boolean);
      if (!repoUrls.length) {
        remoteUpdates = {};
        renderRemote();
        return;
      }
      remoteUpdating = true;
      try {
        const result = await api('/api/elements/remote/updates', {
          method: 'POST',
          body: JSON.stringify({
            mirror: remoteMirrorInput?.value || '',
            repoUrls,
          }),
        });
        remoteUpdates = result.updates && typeof result.updates === 'object' ? result.updates : {};
      } catch {
        remoteUpdates = {};
      } finally {
        remoteUpdating = false;
        renderRemote();
      }
    };

    const loadRemote = async (force = false) => {
      if (remoteLoading) return;
      if (remoteLoaded && !force) {
        renderRemote();
        return;
      }
      remoteLoading = true;
      remoteError = '';
      renderRemote();
      try {
        saveMirror(remoteMirrorInput?.value || '');
        const result = await api('/api/elements/remote', {
          method: 'POST',
          body: JSON.stringify({ mirror: remoteMirrorInput?.value || '' }),
        });
        remoteItems = Array.isArray(result.items) ? result.items : [];
        remoteImportedRecords = Array.isArray(result.imported) ? result.imported : [];
        remoteUpdates = {};
        remoteSource = result.source || '';
        remoteLoaded = true;
      } catch (error) {
        remoteItems = [];
        remoteImportedRecords = [];
        remoteUpdates = {};
        remoteError = error?.message || '拉取共创元素库失败';
        remoteLoaded = false;
      } finally {
        remoteLoading = false;
        renderRemote();
      }
      if (remoteLoaded) loadRemoteUpdates();
    };

    const rowMarkup = (element, trashed) => `
      <div class="el-manager-row">
        <div class="el-manager-copy">
          <div class="el-manager-name">
            <b>${esc(element.name || '元素')}</b>
            <span class="el-manager-badge">${element.builtin ? '内置' : '导入'}</span>
          </div>
          <em>${esc(element.uid || '')}</em>
          <span>${esc(element.categoryLabel || (element.categoryPath || []).join(' / '))}</span>
          ${trashed ? `<span class="el-manager-time">删除于 ${esc(new Date(element.trashedAt).toLocaleString('zh-CN'))}</span>` : ''}
        </div>
        <div class="el-manager-actions">
          ${trashed
            ? `<button class="btn btn-secondary btn-sm" type="button" data-el-action="restore" data-el-key="${esc(element.key)}">恢复</button>
               <button class="btn btn-ghost btn-sm is-danger" type="button" data-el-action="purge" data-el-key="${esc(element.key)}">物理删除</button>`
            : `<button class="btn btn-ghost btn-sm is-danger" type="button" data-el-action="trash" data-el-key="${esc(element.key)}">移入回收站</button>`}
        </div>
      </div>`;

    const render = () => {
      const all = listAllElements();
      const trash = listTrashElements();
      if (activeCount) activeCount.textContent = String(all.length);
      if (trashCount) trashCount.textContent = String(trash.length);
      root.querySelectorAll('[data-el-tab]').forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.elTab === tab);
      });
      const isRemote = tab === 'remote';
      if (restoreAllBtn) restoreAllBtn.hidden = isRemote || tab !== 'trash' || trash.length === 0;
      if (clearTrashBtn) clearTrashBtn.hidden = isRemote || tab !== 'trash' || trash.length === 0;
      if (remoteTools) remoteTools.hidden = !isRemote;
      if (remoteProgress) remoteProgress.hidden = !isRemote || remoteLogs.length === 0;
      if (searchInput) {
        searchInput.placeholder = isRemote
          ? '搜索共创元素名称 / 作者 / 分类'
          : '搜索元素名称 / ID / 分类';
      }
      if (isRemote) {
        renderRemote();
        return;
      }
      if (remoteList) remoteList.hidden = true;
      if (remoteStatus) remoteStatus.hidden = true;
      if (listRoot) listRoot.hidden = false;

      const source = tab === 'trash' ? trash : all;
      const filtered = source.filter(matches);
      if (!listRoot) return;
      if (!filtered.length) {
        listRoot.innerHTML = `<div class="el-manager-empty">${tab === 'trash' ? '回收站是空的。' : '没有匹配的元素。'}</div>`;
        return;
      }
      listRoot.innerHTML = filtered.map((element) => rowMarkup(element, tab === 'trash')).join('');
    };

    const refreshAfterChange = () => {
      syncElementLibraryUi();
      render();
    };

    const trashOne = (key) => {
      try {
        const element = listAllElements().find((item) => item.key === key);
        moveElementToTrash(key);
        const removed = element ? removeSelectedElementsFor(element) : 0;
        refreshAfterChange();
        toastSafe(removed
          ? `元素已移入回收站，并从画布移除 ${removed} 个实例`
          : '元素已移入回收站', 'success');
      } catch (error) {
        toastSafe(error?.message || '删除元素失败', 'error');
      }
    };

    const restoreOne = (key) => {
      try {
        restoreElement(key);
        refreshAfterChange();
        toastSafe('元素已恢复', 'success');
      } catch (error) {
        toastSafe(error?.message || '恢复元素失败', 'error');
      }
    };

    const purgeOne = async (key) => {
      const record = listTrashElements().find((element) => element.key === key);
      if (!record) return;
      try {
        const scenes = await scenesUsingElements([record]);
        if (!sceneDeletePrompt([record], scenes)) return;
        if (scenes.length) await purgeScenesForElements(scenes);
        const removed = removeSelectedElementsFor(record);
        purgeElement(key);
        refreshAfterChange();
        const removedText = removed ? `，并从画布移除 ${removed} 个实例` : '';
        toastSafe(scenes.length ? `元素及 ${scenes.length} 个绑定场景已物理删除${removedText}` : `元素已物理删除${removedText}`, 'success');
      } catch (error) {
        toastSafe(error?.message || '物理删除失败', 'error');
      }
    };

    listRoot?.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-el-action]');
      if (!button) return;
      const key = button.dataset.elKey || '';
      if (button.dataset.elAction === 'trash') trashOne(key);
      else if (button.dataset.elAction === 'restore') restoreOne(key);
      else if (button.dataset.elAction === 'purge') await purgeOne(key);
    });

    root.querySelectorAll('[data-el-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.elTab;
        tab = next === 'trash' ? 'trash' : next === 'remote' ? 'remote' : 'active';
        render();
        if (tab === 'remote' && !remoteLoaded) loadRemote();
      });
    });
    searchInput?.addEventListener('input', () => {
      query = searchInput.value;
      render();
    });
    remoteMirrorInput?.addEventListener('input', () => {
      saveMirror(remoteMirrorInput.value);
      remoteLoaded = false;
    });
    remoteMirrorInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        loadRemote(true);
      }
    });
    remoteRefreshBtn?.addEventListener('click', () => loadRemote(true));
    remoteList?.addEventListener('click', async (event) => {
      const copyButton = event.target.closest('[data-remote-copy-url]');
      if (copyButton) {
        const url = copyButton.dataset.remoteCopyUrl || '';
        try {
          await navigator.clipboard.writeText(url);
          toastSafe('仓库地址已复制', 'success');
        } catch {
          try {
            const area = document.createElement('textarea');
            area.value = url;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            const ok = document.execCommand('copy');
            area.remove();
            toastSafe(ok ? '仓库地址已复制' : '复制失败，请手动选择地址复制', ok ? 'success' : 'error');
          } catch {
            toastSafe('复制失败，请手动选择地址复制', 'error');
          }
        }
        return;
      }
      const updateButton = event.target.closest('[data-remote-update]');
      if (updateButton) {
        const index = Number(updateButton.dataset.remoteUpdate);
        if (!Number.isFinite(index)) return;
        updateButton.disabled = true;
        importRemoteItem(index, { update: true });
        return;
      }
      const button = event.target.closest('[data-remote-import]');
      if (!button) return;
      const index = Number(button.dataset.remoteImport);
      if (!Number.isFinite(index)) return;
      button.disabled = true;
      importRemoteItem(index);
    });
    restoreAllBtn?.addEventListener('click', () => {
      try {
        const count = restoreAllElements();
        refreshAfterChange();
        toastSafe(`已恢复 ${count} 个元素`, 'success');
      } catch (error) {
        toastSafe(error?.message || '恢复失败', 'error');
      }
    });
    clearTrashBtn?.addEventListener('click', async () => {
      const records = listTrashElements();
      if (!records.length) return;
      try {
        const scenes = await scenesUsingElements(records);
        if (!sceneDeletePrompt(records, scenes)) return;
        if (scenes.length) await purgeScenesForElements(scenes);
        let removedElements = 0;
        for (const record of records) removedElements += removeSelectedElementsFor(record);
        const purged = purgeAllElements();
        refreshAfterChange();
        const removedText = removedElements ? `，并从画布移除 ${removedElements} 个实例` : '';
        toastSafe(scenes.length
          ? `已清空回收站，物理删除 ${purged.length} 个元素和 ${scenes.length} 个绑定场景${removedText}`
          : `已清空回收站，物理删除 ${purged.length} 个元素${removedText}`, 'success');
      } catch (error) {
        toastSafe(error?.message || '清空回收站失败', 'error');
      }
    });
    root.querySelector('#elManagerClose')?.addEventListener('click', closeCpeDialog);
    render();
    if (remoteOnly) loadRemote();
  }

  /* -------------------------------- wiring --------------------------------- */

  let lastFocus = null;
  let notify = typeof toast === 'function'
    ? toast
    : (message, type = 'info') => {
      if (type === 'error') console.warn(message);
      else console.log(message);
    };

  function toastSafe(message, type = 'info') {
    notify(message, type);
  }

  async function open(options = {}) {
    const editScene = options && options.scene;
    if (!overlay.hidden) return;
    lastFocus = document.activeElement;
    state.step = 0;
    state.checks = [];
    state.app = null;
    state.published = false;
    state.publishedPath = '';
    state.conflict = false;
    state.scenePublished = '';
    state.sceneAppId = '';
    state.sceneFlashDone = false;
    state.sceneEditOriginalId = '';
    state.sceneEditOriginalUid = '';
    state.sceneUid = makeSceneUid();
    state.sceneCategories = ['动态'];
    state.sceneCategory = '动态';
    state.editing = false;
    state.editLoaded = false;
    if (editScene && (editScene.id || editScene.sceneUid)) {
      state.boardTab = 'board';
      state.sceneEditOriginalUid = String(editScene.sceneUid || editScene.id);
      state.sceneEditOriginalId = String(editScene.sceneId || editScene.id);
      state.sceneUid = state.sceneEditOriginalUid;
      state.sceneDraftId = state.sceneEditOriginalId;
      state.sceneDraftName = editScene.name || state.sceneEditOriginalId;
      state.sceneCategories = sceneCategoriesOf(editScene).filter((cat) => cat !== '自定义');
      if (!state.sceneCategories.length) state.sceneCategories = ['动态'];
      state.sceneCategory = state.sceneCategories[0] || '动态';
      const spec = editScene.spec || state.sceneSpecs[editScene.sceneId || editScene.id]?.spec || '';
      if (spec) {
        state.customElements = parseCustomSpec(spec);
        state.customBg = parseCustomBackground(spec);
      } else {
        state.customElements = parseCustomSpec(CUSTOM_PRESET);
        state.customBg = parseCustomBackground(CUSTOM_PRESET);
      }
    }
    await loadScenes();
    if (state.sceneEditOriginalUid) {
      const existing = state.scenes.find((scene) => scene.id === state.sceneEditOriginalUid);
      state.sceneDraftId = state.sceneEditOriginalId || existing?.sceneId || state.sceneDraftId;
      state.sceneUid = state.sceneUid || existing?.sceneUid || existing?.id || makeSceneUid();
    } else {
      state.sceneUid = makeSceneUid();
      state.sceneDraftId = normalizeSceneDraftId(state.sceneDraftId || 'my-scene');
    }
    state.customBg = normalizeBackground(state.customBg, state.meta);
    ELEMENT_GROUPS = buildPaletteGroups();
    state.boardTab = 'board';
    state.step = 0;
    overlay.hidden = false;
    document.body.classList.add('is-locked');
    render();
    requestAnimationFrame(() => closeBtn?.focus({ preventScroll: true }));
  }

  function close() {
    if (overlay.hidden) return;
    stopPreview();
    stopBoardPreview();
    overlay.hidden = true;
    document.body.classList.remove('is-locked');
    lastFocus?.focus?.({ preventScroll: true });
  }

  backBtn?.addEventListener('click', () => {
    if (state.step <= 0) return;
    if (state.step === 2) stopPreview();
    state.step -= 1;
    render();
  });

  document.getElementById('diyPublishSceneFoot')?.addEventListener('click', publishScene);

  nextBtn?.addEventListener('click', async () => {
    if (state.step === 0) {
      try {
        collectMeta(state.editing && state.editLoaded);
        toastSafe(state.editing ? '已载入应用代码，可以开始修改了' : '模板已生成，可以开始改代码了');
        setStep(1);
      } catch (err) {
        toastSafe(err.message, 'error');
      }
      return;
    }
    if (state.step === 1) {
      nextBtn.disabled = true;
      let ok = false;
      try {
        ok = await validateCode();
      } finally {
        nextBtn.disabled = false;
      }
      if (!ok) {
        toastSafe('校验未通过，请看代码下方的错误信息', 'error');
        return;
      }
      toastSafe('校验通过，已生成预览', 'success');
      setStep(2);
      return;
    }
    if (state.published) close();
    else publish();
  });

  closeBtn?.addEventListener('click', close);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('click', (event) => {
    const dropdown = document.getElementById('diyCategoryDropdown');
    if (dropdown && dropdown.open && !dropdown.contains(event.target)) dropdown.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || overlay.hidden) return;
    const flash = document.getElementById('flashOverlay');
    if (flash && !flash.hidden) return;
    event.preventDefault();
    close();
  });

  return {
    open,
    close,
    isOpen: () => !overlay.hidden,
    setToast(fn) {
      if (typeof fn === 'function') notify = fn;
    },
  };
}
