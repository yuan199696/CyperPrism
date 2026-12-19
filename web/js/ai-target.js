/**
 * AI 创意生成目标解析。
 *
 * 读取当前烧录面板配置（模组、芯片、PSRAM、驱动、分辨率），
 * 据此决定 AI 元素的设计画布尺寸、质量等级与形状上限，并渲染全局提示词模板。
 * 不再把 320×320 写死在提示词里。
 */

const STORAGE = {
  module: 'cyberprism.flash.module',
  psram: 'cyberprism.flash.psram',
  driver: 'cyberprism.flash.driver',
  resolution: 'cyberprism.flash.resolution',
  customResolutions: 'cyberprism.flash.resolutions',
};

const FALLBACK_MODULES = {
  waveshare_amoled216: {
    id: 'waveshare_amoled216',
    label: 'Waveshare AMOLED 2.16 (CO5300)',
    chip: 'ESP32-S3',
    family: 'esp32s3',
    defaultPsram: 'opi',
    psramOptions: [{ id: 'opi', label: '8MB PSRAM (OPI, 16MB Flash)' }],
  },
  esp32s3: {
    id: 'esp32s3',
    label: 'ESP32-S3',
    chip: 'ESP32-S3',
    family: 'esp32s3',
    defaultPsram: 'opi',
    psramOptions: [
      { id: 'opi', label: '8MB PSRAM (OPI)' },
      { id: 'enabled', label: 'PSRAM' },
    ],
  },
  esp8266: {
    id: 'esp8266',
    label: 'ESP8266',
    chip: 'ESP8266',
    family: 'esp8266',
    defaultPsram: 'none',
    psramOptions: [{ id: 'none', label: '无 PSRAM', disabled: true }],
  },
};

const FALLBACK_DRIVERS = {
  co5300: { id: 'co5300', name: 'CO5300 AMOLED（QSPI）' },
  st7796: { id: 'st7796', name: 'ST7796' },
  ili9341: { id: 'ili9341', name: 'ILI9341' },
  st7789: { id: 'st7789', name: 'ST7789' },
};

const FALLBACK_RESOLUTIONS = {
  '320x320': { id: '320x320', label: '320×320', width: 320, height: 320 },
  '480x480': { id: '480x480', label: '480×480', width: 480, height: 480 },
  '320x480': { id: '320x480', label: '320×480', width: 320, height: 480 },
  '480x320': { id: '480x320', label: '480×320', width: 480, height: 320 },
  '240x320': { id: '240x320', label: '240×320', width: 240, height: 320 },
  '240x240': { id: '240x240', label: '240×240', width: 240, height: 240 },
};

const QUALITY_PROFILES = {
  ultra: {
    label: '旗舰',
    maxShapes: 32,
    maxPoints: 96,
    guidance(designSize) {
      return `旗舰质量：与内置手工元素同库并列的完成度。推荐 20–32 个真正有职责的形状（上限 32）：主体大形 4–8 个、结构/纹理 6–12 个、明暗与高光 5–8 个、点睛 0–4 个；主体轮廓 24–56 点；至少 4 级明暗与最多 2 种材质；在 ${designSize}×${designSize} 设计画布上把预算花在剪影、体积、材质与 1–2 个记忆点上。不要用形状数量、同心圆或低透明度叠片冒充细节。`;
    },
  },
  high: {
    label: '高',
    maxShapes: 24,
    maxPoints: 80,
    guidance(designSize) {
      return `高质量：推荐 16–24 个有职责的形状（上限 24）：主体大形 3–6 个、结构/纹理 5–9 个、明暗与高光 4–7 个、点睛 0–3 个；主体轮廓 20–52 点；至少 3–4 级明暗与明确主材质；在 ${designSize}×${designSize} 设计画布上优先保住剪影、体积与一个记忆点，细节干净而有主次。`;
    },
  },
  standard: {
    label: '标准',
    maxShapes: 18,
    maxPoints: 64,
    guidance(designSize) {
      return `标准质量：推荐 12–18 个有职责的形状（上限 18）：主体大形 3–5 个、结构/纹理 4–7 个、明暗与高光 3–5 个；主体轮廓 16–44 点；至少 3 级明暗与明确主材质；在 ${designSize}×${designSize} 设计画布上以清晰剪影、实心主体面和克制高光为主，把有限预算用在辨识度上。`;
    },
  },
  basic: {
    label: '基础',
    maxShapes: 12,
    maxPoints: 48,
    guidance(designSize) {
      return `基础质量：推荐 8–12 个有职责的形状（上限 12）：主体大形 2–4 个、结构/纹理 3–5 个、明暗与高光 2–4 个；主体轮廓 12–36 点；以粗轮廓、实心主体、强对比和大色块为主，保留 2–3 级明暗与一个清楚记忆点；粒子与细碎纹理收敛，确保在资源受限设备与 ${designSize}×${designSize} 设计画布上清晰稳定。`;
    },
  },
};

let metaCache = null;

function readStore(key, fallback = '') {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function domValue(id) {
  const el = document.getElementById(id);
  return el && typeof el.value === 'string' ? el.value : '';
}

function flattenModules(meta) {
  const out = [];
  for (const group of meta?.modules || []) {
    for (const item of group?.items || []) out.push(item);
  }
  return out;
}

async function loadMeta(refresh = false) {
  if (metaCache && !refresh) return metaCache;
  try {
    const res = await fetch('/api/flash/meta', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok !== false) {
      metaCache = data;
      return metaCache;
    }
  } catch {
    /* 使用内置回退数据 */
  }
  return metaCache;
}

function parseResolutionId(id) {
  const match = /^(\d+)\s*x\s*(\d+)$/i.exec(String(id || ''));
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height) return null;
  return { id: String(id), label: `${width}×${height}`, width, height };
}

function psramOptionFor(module, psramId) {
  const options = module?.psramOptions || [];
  return options.find((option) => option.id === psramId) || options.find((option) => option.id !== 'none') || null;
}

function normalizePsramId(value, module) {
  const raw = String(value || '').trim();
  if (!raw || raw === 'none' || raw === 'off') return 'none';
  if (raw === 'on' || raw === '1' || raw === 'true') {
    const options = (module?.psramOptions || []).filter((option) => !option.disabled && option.id !== 'none');
    const preferred = options.find((option) => option.id === 'opi')
      || options.find((option) => option.id === 'enabled')
      || options[0];
    return preferred?.id || 'enabled';
  }
  return raw;
}

function readCurrentPsram(module, meta) {
  const supported = (module?.psramOptions || []).some((option) => !option.disabled && option.id !== 'none');
  if (!supported) return 'none';
  const box = document.getElementById('flashPsram');
  // 烧录面板未打开时，模块/分辨率下拉仍为空但 PSRAM 复选框可能保持未勾选；
  // 这时以 localStorage 中记录的上一次配置为准，避免把有 PSRAM 的模组误判为无 PSRAM。
  const uiReady = Boolean(domValue('flashModule')) && Boolean(domValue('flashResolution'));
  if (box && uiReady && !box.disabled) {
    if (box.checked) {
      const options = (module?.psramOptions || []).filter((option) => !option.disabled && option.id !== 'none');
      const preferred = options.find((option) => option.id === 'opi')
        || options.find((option) => option.id === 'enabled')
        || options[0];
      return preferred?.id || 'enabled';
    }
    return 'none';
  }
  const rawStored = readStore(STORAGE.psram, '');
  if (rawStored) return normalizePsramId(rawStored, module);
  const fallback = meta?.defaults?.psram || module?.defaultPsram || 'none';
  return normalizePsramId(fallback, module);
}

function readCustomResolution(id) {
  try {
    const map = JSON.parse(readStore(STORAGE.customResolutions, '{}') || '{}');
    const entry = map?.[id];
    if (entry && Number(entry.width) > 0 && Number(entry.height) > 0) {
      return {
        id,
        label: entry.label || `${entry.width}×${entry.height}`,
        width: Number(entry.width),
        height: Number(entry.height),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** 当前烧录选择的快照（优先读烧录面板，其次本地存储，最后默认值）。 */
function readFlashSelection(meta) {
  const modules = flattenModules(meta);
  const stored = {
    module: readStore(STORAGE.module, ''),
    driver: readStore(STORAGE.driver, ''),
    resolution: readStore(STORAGE.resolution, ''),
    psram: readStore(STORAGE.psram, ''),
  };
  let moduleId = domValue('flashModule') || stored.module || meta?.defaults?.module || 'esp8266';
  let driverId = domValue('flashDriver') || stored.driver || meta?.defaults?.driver || 'st7796';
  let resolutionId = domValue('flashResolution') || stored.resolution || meta?.defaults?.resolution || '320x320';
  let module = modules.find((item) => item.id === moduleId) || FALLBACK_MODULES[moduleId] || null;
  if (!module) {
    moduleId = meta?.defaults?.module || 'esp8266';
    module = modules.find((item) => item.id === moduleId) || FALLBACK_MODULES[moduleId] || FALLBACK_MODULES.esp8266;
  }
  // Waveshare 2.16 是固定 480×480 CO5300 模组；驱动和分辨率不跟随普通下拉。
  if (moduleId === 'waveshare_amoled216') {
    driverId = 'co5300';
    resolutionId = '480x480';
  }
  if (driverId === 'co5300') resolutionId = '480x480';

  let psramId = readCurrentPsram(module, meta);
  if (moduleId === 'waveshare_amoled216' && (!psramId || psramId === 'none')) {
    psramId = module?.psramOptions?.find((option) => !option.disabled && option.id !== 'none')?.id || 'opi';
  }

  const drivers = Array.isArray(meta?.drivers) ? meta.drivers : Object.values(FALLBACK_DRIVERS);
  const driver = drivers.find((item) => item.id === driverId) || FALLBACK_DRIVERS[driverId] || { id: driverId, name: driverId };
  const resolutions = Array.isArray(meta?.resolutions) ? meta.resolutions : Object.values(FALLBACK_RESOLUTIONS);
  let resolution = resolutions.find((item) => item.id === resolutionId)
    || readCustomResolution(resolutionId)
    || parseResolutionId(resolutionId)
    || FALLBACK_RESOLUTIONS[resolutionId]
    || FALLBACK_RESOLUTIONS['320x320'];

  if (driverId === 'co5300') {
    resolution = resolutions.find((item) => item.id === '480x480') || FALLBACK_RESOLUTIONS['480x480'];
    resolutionId = '480x480';
  }

  const psramLabel = psramId && psramId !== 'none'
    ? (psramOptionFor(module, psramId)?.label || String(psramId).toUpperCase())
    : '无 PSRAM';

  return { module, moduleId, driver, driverId, resolution, resolutionId, psramId, psramLabel };
}

function resolveQuality({ module, targetWidth, targetHeight, hasPsram, nativeAmoled }) {
  const family = String(module?.family || '');
  const chip = String(module?.chip || '');
  const isS3 = family === 'esp32s3' || /ESP32-S3/i.test(chip);
  const area = targetWidth * targetHeight;

  let key = 'basic';
  if (nativeAmoled && hasPsram) key = 'ultra';
  else if (hasPsram && (isS3 || area >= 480 * 480)) key = 'high';
  else if (hasPsram || (isS3 && area >= 320 * 320) || area >= 480 * 480) key = 'standard';
  return key;
}

/**
 * 解析当前 AI 元素生成目标。
 * 返回包含模组、驱动、目标分辨率、设计画布、质量等级、形状上限与提示词变量的对象。
 */
export async function resolveAiTarget({ refreshMeta = false } = {}) {
  const meta = await loadMeta(refreshMeta);
  const selection = readFlashSelection(meta);
  const { module, moduleId, driver, driverId, resolution, psramId, psramLabel } = selection;
  const targetWidth = Number(resolution?.width) || 320;
  const targetHeight = Number(resolution?.height) || 320;
  const nativeAmoled = moduleId === 'waveshare_amoled216';
  const hasPsram = Boolean(psramId && psramId !== 'none');
  const qualityKey = resolveQuality({ module, targetWidth, targetHeight, hasPsram, nativeAmoled });
  const profile = QUALITY_PROFILES[qualityKey] || QUALITY_PROFILES.standard;
  // 元素系统使用方形设计画布；取目标屏幕短边，保证方形元素完整落在屏幕内。
  const designSize = Math.max(64, Math.min(targetWidth, targetHeight));
  const centerX = designSize / 2;
  const centerY = designSize / 2;
  const qualityGuidance = profile.guidance(designSize);
  const resolutionLabel = resolution?.label || `${targetWidth}×${targetHeight}`;
  const driverName = driver?.name || driverId;
  const displayName = `${driverName} ${resolutionLabel}`;
  const moduleName = module?.label || moduleId;
  const moduleChip = module?.chip || (moduleId === 'esp8266' ? 'ESP8266' : moduleId === 'esp32s3' ? 'ESP32-S3' : moduleId);
  const nativeLabel = nativeAmoled ? '原生矢量铺满' : '按当前驱动渲染';
  const sourceLabel = meta ? '烧录配置' : '回退配置';
  const sensorCaps = nativeAmoled
    ? 'QMI8658 六轴 IMU 与 BOOT 键自动启用：IMU 倾斜跟随 + 摇一摇约 1.2 秒加速快扇；BOOT 短按切换辉光、长按 ≥600ms 切换水平镜像。所有模组共用 96 颗状态化粒子池。'
    : '当前模组未启用 IMU 与 BOOT 输入：倾斜由设备慢速合成摆动替代，BOOT 短按 / 长按不生效；辉光与所有模组共用的 96 颗状态化粒子池仍可用，镜像保持默认正向。';

  return {
    moduleId,
    moduleName,
    moduleChip,
    moduleFamily: module?.family || '',
    driverId,
    driverName,
    displayName,
    resolutionId: resolution?.id || `${targetWidth}x${targetHeight}`,
    resolutionLabel,
    targetWidth,
    targetHeight,
    psramId,
    psramLabel,
    hasPsram,
    nativeAmoled,
    nativeLabel,
    qualityKey,
    qualityLabel: profile.label,
    qualityGuidance,
    maxShapes: profile.maxShapes,
    maxPoints: profile.maxPoints,
    designWidth: designSize,
    designHeight: designSize,
    designSize,
    centerX,
    centerY,
    sourceLabel,
    sensorCaps,
    hasImuButton: nativeAmoled,
  };
}

function targetVars(target) {
  const designSize = Number(target.designSize || target.designWidth || 320);
  const cx = Number(target.centerX);
  const cy = Number(target.centerY);
  const R = Math.max(8, Math.round(designSize * 0.15));
  const pt = (dx, dy) => [Math.round(cx + dx * R), Math.round(cy + dy * R)];
  // 只用于「输出格式」的结构示例：展示数组绘制顺序与常见字段。提示词会明确说明
  // 不要照抄造型；坐标按当前设计画布动态生成，避免写死分辨率。
  const exampleShapes = [
    { kind: 'polygon', points: [pt(0, -1), pt(0.62, -0.22), pt(0.5, 0.58), pt(0, 0.78), pt(-0.5, 0.58), pt(-0.62, -0.22)], stroke: '#0B1C26', fill: '#123047', width: 3, opacity: 0.96 },
    { kind: 'polygon', points: [pt(0, -0.55), pt(0.34, -0.1), pt(0.28, 0.36), pt(0, 0.55), pt(-0.28, 0.36), pt(-0.34, -0.1)], stroke: '#26F7FF', fill: '#1B6C86', width: 2, opacity: 0.9 },
    { kind: 'ellipse', cx: Math.round(cx - R * 0.18), cy: Math.round(cy - R * 0.2), rx: Math.round(R * 0.28), ry: Math.round(R * 0.18), rotation: -22, stroke: '#BDF7FF', fill: '#9AF2FF', width: 2, opacity: 0.85 },
    { kind: 'arc', cx, cy, r: Math.round(R * 0.92), start: 198, end: 342, stroke: '#8CFFFB', width: 3, opacity: 0.9 },
    { kind: 'ellipse', cx: Math.round(cx + R * 0.25), cy: Math.round(cy + R * 0.13), rx: Math.max(2, Math.round(R * 0.1)), ry: Math.max(3, Math.round(R * 0.15)), rotation: 8, stroke: '#061520', fill: '#061520', width: 1, opacity: 0.95 },
    { kind: 'circle', cx: Math.round(cx + R * 0.22), cy: Math.round(cy + R * 0.08), r: Math.max(1, Math.round(R * 0.04)), stroke: '#FFFFFF', fill: '#FFFFFF', width: 1, opacity: 1 },
  ];
  return {
    MODULE_NAME: target.moduleName,
    MODULE_CHIP: target.moduleChip,
    MODULE_GROUP: target.moduleFamily || '',
    PSRAM_LABEL: target.psramLabel,
    DRIVER_NAME: target.driverName,
    DISPLAY_NAME: target.displayName,
    TARGET_WIDTH: target.targetWidth,
    TARGET_HEIGHT: target.targetHeight,
    TARGET_RESOLUTION: `${target.targetWidth}×${target.targetHeight}`,
    DESIGN_WIDTH: target.designWidth,
    DESIGN_HEIGHT: target.designHeight,
    DESIGN_RESOLUTION: `${target.designWidth}×${target.designHeight}`,
    CENTER_X: target.centerX,
    CENTER_Y: target.centerY,
    QUALITY_LABEL: target.qualityLabel,
    QUALITY_TIER: target.qualityKey,
    QUALITY_GUIDANCE: target.qualityGuidance,
    MAX_SHAPES: target.maxShapes,
    MAX_POINTS: target.maxPoints,
    EXAMPLE_RADIUS: Math.round(target.designWidth * 0.15),
    EXAMPLE_INNER: Math.round(target.designWidth * 0.065),
    EXAMPLE_SHAPES: JSON.stringify(exampleShapes),
    PARTICLE_MIN: Math.max(3, Math.round(target.designWidth * 0.015)),
    NATIVE_LABEL: target.nativeLabel,
    SENSOR_CAPS: target.sensorCaps || '',
  };
}

/**
 * 渲染全局提示词模板。
 * 若用户自定义提示词没有包含目标相关变量，则自动在末尾追加当前目标上下文，保证分辨率不会丢失。
 */
export function renderPromptTemplate(template, target) {
  if (!target) return String(template || '');
  const vars = targetVars(target);
  const source = String(template || '');
  const hasTargetContext = /\{\{\s*(TARGET_WIDTH|TARGET_HEIGHT|TARGET_RESOLUTION|DESIGN_WIDTH|DESIGN_HEIGHT|DESIGN_RESOLUTION|QUALITY_GUIDANCE|MAX_SHAPES|MAX_POINTS)\s*\}\}/.test(source);
  let rendered = source.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (match, key) => (
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match
  ));
  if (!hasTargetContext) {
    rendered += `\n\n【当前显示目标（根据烧录配置自动注入）】
- 烧录模组：${target.moduleName}（芯片 ${target.moduleChip}，${target.psramLabel}）
- 显示驱动与分辨率：${target.driverName}，${target.targetWidth}×${target.targetHeight}
- 元素设计画布：${target.designWidth}×${target.designHeight}，中心 (${target.centerX},${target.centerY})
- 质量等级：${target.qualityLabel}。${target.qualityGuidance}
- 上限：shapes 最多 ${target.maxShapes} 个；polygon/polyline 每个最多 ${target.maxPoints} 个点。`;
  }
  return rendered;
}

/** 配置页展示的变量帮助。 */
export const PROMPT_VARIABLES = [
  ['{{MODULE_NAME}}', '烧录模组名称'],
  ['{{MODULE_CHIP}}', '模组芯片'],
  ['{{PSRAM_LABEL}}', 'PSRAM 配置'],
  ['{{DRIVER_NAME}}', '显示驱动'],
  ['{{DISPLAY_NAME}}', '驱动 + 分辨率'],
  ['{{TARGET_WIDTH}}', '目标显示宽度'],
  ['{{TARGET_HEIGHT}}', '目标显示高度'],
  ['{{DESIGN_WIDTH}}', '元素设计画布宽度'],
  ['{{DESIGN_HEIGHT}}', '元素设计画布高度'],
  ['{{CENTER_X}}', '设计画布中心 X'],
  ['{{CENTER_Y}}', '设计画布中心 Y'],
  ['{{QUALITY_LABEL}}', '质量等级名称'],
  ['{{QUALITY_GUIDANCE}}', '质量等级详细要求'],
  ['{{MAX_SHAPES}}', '本次允许的最大形状数'],
  ['{{MAX_POINTS}}', '本次允许的单形状最大点数'],
  ['{{EXAMPLE_RADIUS}}', '按设计画布计算的基础半径示例'],
  ['{{EXAMPLE_INNER}}', '按设计画布计算的内半径示例'],
  ['{{EXAMPLE_SHAPES}}', '按当前设计画布生成的 layers/字段 JSON 示例（仅示意结构，不要照抄造型）'],
  ['{{PARTICLE_MIN}}', '按设计画布计算的粒子最小直径参考'],
  ['{{SENSOR_CAPS}}', '当前模组的 IMU / BOOT / 粒子池能力'],
];
