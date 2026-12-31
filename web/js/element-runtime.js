/**
 * 导入元素的运行时契约。
 *
 * 契约在导出 .CPE 时写入元素 JS 文件末尾（不修改项目源码），
 * 导入时不需要执行第三方代码，按标记静态读取。
 */

export const RUNTIME_MARKER_BEGIN = '/* __CYBERPRISM_RUNTIME_BEGIN__ */';
export const RUNTIME_MARKER_END = '/* __CYBERPRISM_RUNTIME_END__ */';
export const RUNTIME_EXPORT = 'CYBERPRISM_RUNTIME';

const CPP_ENTRY_BY_KIND = {
  0: 'elShapeDot',
  1: 'elShapeRing',
  2: 'elShapeBar',
  3: 'elShapeCross',
  4: 'elShapeParticles',
  5: 'elAquariumFish',
  6: 'elBubble',
  7: 'elPlant',
  8: 'elStar',
  9: 'elMoon',
  10: 'elSnow',
  11: 'elRain',
  12: 'elMountain',
  13: 'elPine',
  14: 'elHouse',
  15: 'elGlow',
  16: 'elCurve',
  17: 'elJellyfish',
  18: 'elTickRing',
  19: 'elButterfly',
  20: 'elClayFish',
  21: 'elParticleClock',
  22: 'elMusicRing',
  23: 'elSnowfall',
  24: 'elAutumnTree',
  25: 'elKeyboardTyping',
};

const DEFAULT_CPP_ARGS = ['x', 'y', 'size', 'color', 'tt', 'speed', 'phase', 'count'];

function defaultParams() {
  return [
    { key: 'x', label: 'X', type: 'number', min: 0, max: 319, step: 1, default: 160 },
    { key: 'y', label: 'Y', type: 'number', min: 0, max: 319, step: 1, default: 160 },
    { key: 'size', label: '大小', type: 'number', min: 1, max: 200, step: 1, default: 44 },
    {
      key: 'color',
      label: '颜色',
      type: 'select',
      default: 0,
      options: [
        { value: 0, label: '主色' },
        { value: 1, label: '辅色' },
        { value: 2, label: '白色' },
      ],
    },
    { key: 'speed', label: '速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1 },
    { key: 'phase', label: '相位', type: 'number', min: 0, max: 6.3, step: 0.1, default: 0 },
    { key: 'count', label: '数量', type: 'number', min: 1, max: 64, step: 1, default: 1 },
  ];
}

function sanitizeUi(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const control = String(raw.control || '').trim();
  const allowed = ['number', 'slider', 'color', 'select', 'switch', 'text', 'textarea'];
  const ui = {};
  if (allowed.includes(control)) ui.control = control;
  if (raw.width === 'full' || raw.width === 'half') ui.width = raw.width;
  const accent = String(raw.accent || '').replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(accent)) ui.accent = `#${accent.toUpperCase()}`;
  if (raw.unit) ui.unit = String(raw.unit).slice(0, 8);
  if (raw.help) ui.help = String(raw.help).slice(0, 100);
  return Object.keys(ui).length ? ui : null;
}

function sanitizeParam(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const key = String(raw.key || '').trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(key)) return null;
  const type = ['number', 'color', 'select', 'checkbox', 'text'].includes(raw.type) ? raw.type : 'number';
  const param = {
    key,
    label: String(raw.label || key).slice(0, 24),
    type,
    default: raw.default,
  };
  if (type === 'number') {
    param.min = Number.isFinite(Number(raw.min)) ? Number(raw.min) : 0;
    param.max = Number.isFinite(Number(raw.max)) ? Number(raw.max) : 999;
    param.step = Number.isFinite(Number(raw.step)) ? Number(raw.step) : 1;
    if (param.default === undefined) param.default = param.min;
  }
  if (type === 'select') {
    param.options = Array.isArray(raw.options) ? raw.options.map((opt) => ({
      value: opt?.value ?? opt?.label ?? '',
      label: String(opt?.label ?? opt?.value ?? ''),
    })).slice(0, 24) : [];
    if (!param.options.length) return null;
    if (param.default === undefined) param.default = param.options[0].value;
  }
  if (type === 'color') {
    const def = String(raw.default || '#26F7FF').replace('#', '');
    param.default = /^[0-9a-f]{6}$/i.test(def) ? `#${def.toUpperCase()}` : '#26F7FF';
  }
  if (type === 'checkbox') param.default = raw.default ? 1 : 0;
  if (type === 'text') param.default = String(raw.default ?? '');
  const ui = sanitizeUi(raw.ui);
  if (ui) param.ui = ui;
  return param;
}

function sanitizeCppArg(raw) {
  if (typeof raw === 'string') return raw.slice(0, 40);
  if (!raw || typeof raw !== 'object') return null;
  if (raw.literal !== undefined) {
    const value = Number(raw.literal);
    return Number.isFinite(value) ? { literal: value } : null;
  }
  if (raw.builtin) return { builtin: String(raw.builtin).slice(0, 40) };
  const param = String(raw.param || raw.key || '').trim();
  if (!param) return null;
  const arg = { param: param.slice(0, 32) };
  if (raw.color) arg.color = true;
  const cast = ['int', 'float', 'uint16_t', 'bool'].includes(raw.cast) ? raw.cast : '';
  if (cast) arg.cast = cast;
  return arg;
}

function sanitizeDisplay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const display = {};
  if (raw.icon) display.icon = String(raw.icon).slice(0, 8);
  const accent = String(raw.accent || '').replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(accent)) display.accent = `#${accent.toUpperCase()}`;
  if (raw.summary) display.summary = String(raw.summary).slice(0, 120);
  return Object.keys(display).length ? display : null;
}

export function sanitizeRuntimeContract(raw, fallback = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const dynamic = Boolean(raw.dynamic);
  const params = Array.isArray(raw.params)
    ? raw.params.map(sanitizeParam).filter(Boolean).slice(0, 32)
    : defaultParams();
  const cppArgs = Array.isArray(raw.cppArgs)
    ? raw.cppArgs.map(sanitizeCppArg).filter(Boolean).slice(0, 20)
    : [...DEFAULT_CPP_ARGS];
  return {
    version: 1,
    dynamic,
    jsEntry: String(raw.jsEntry || 'draw').slice(0, 40),
    cppEntry: raw.cppEntry ? String(raw.cppEntry).slice(0, 80) : '',
    cppArgs,
    cppFile: String(raw.cppFile || fallback.cppFile || '').slice(0, 240),
    staticDraw: raw.staticDraw === true ? true : undefined,
    display: sanitizeDisplay(raw.display) || undefined,
    params: params.length ? params : defaultParams(),
  };
}

/** 当前项目内置元素导出时使用的默认契约。 */
export function buildDefaultRuntimeContract(element) {
  const kind = Number(element?.kind) || 0;
  return {
    version: 1,
    dynamic: false,
    jsEntry: 'draw',
    cppEntry: CPP_ENTRY_BY_KIND[kind] || '',
    cppArgs: [...DEFAULT_CPP_ARGS],
    cppFile: '',
    params: defaultParams(),
  };
}

/** 没有契约时的导入 fallback。 */
export function buildFallbackRuntimeContract(source) {
  const kind = Number(source?.kind);
  const known = Number.isFinite(kind) && Object.prototype.hasOwnProperty.call(CPP_ENTRY_BY_KIND, Math.trunc(kind));
  return {
    version: 1,
    dynamic: !known,
    jsEntry: 'draw',
    cppEntry: known ? (CPP_ENTRY_BY_KIND[Math.trunc(kind)] || '') : '',
    cppArgs: [...DEFAULT_CPP_ARGS],
    cppFile: '',
    params: defaultParams(),
  };
}

export function appendRuntimeContract(source, contract) {
  let cleaned = String(source || '');
  const begin = cleaned.indexOf(RUNTIME_MARKER_BEGIN);
  const end = cleaned.indexOf(RUNTIME_MARKER_END, begin + RUNTIME_MARKER_BEGIN.length);
  if (begin >= 0 && end >= 0) {
    cleaned = `${cleaned.slice(0, begin)}${cleaned.slice(end + RUNTIME_MARKER_END.length)}`.trimEnd();
  } else {
    cleaned = cleaned.trimEnd();
  }
  const payload = JSON.stringify(contract);
  return `${cleaned}\n\n${RUNTIME_MARKER_BEGIN}\nexport const ${RUNTIME_EXPORT} = ${payload};\n${RUNTIME_MARKER_END}\n`;
}

export function extractRuntimeContract(source) {
  const text = String(source || '');
  const begin = text.indexOf(RUNTIME_MARKER_BEGIN);
  const end = text.indexOf(RUNTIME_MARKER_END, begin + RUNTIME_MARKER_BEGIN.length);
  if (begin < 0 || end < 0) return null;
  const block = text.slice(begin + RUNTIME_MARKER_BEGIN.length, end).trim();
  const match = block.match(/export\s+const\s+CYBERPRISM_RUNTIME\s*=\s*([\s\S]*?);?\s*$/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

export function runtimeParamDefaults(contract) {
  const values = {};
  for (const param of contract?.params || []) {
    if (param.default !== undefined) values[param.key] = param.default;
  }
  return values;
}
