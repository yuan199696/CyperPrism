/**
 * 特效 · 雪夜堆雪人（snowfall）
 *
 * 480×480 设计空间里的冬夜雪原：深蓝渐变夜空 + 约 110 颗闪烁寒星、带月海与
 * 光晕的满月、掠过月面的薄云、三层带雪脊的远山与地平线冷雾；左侧前景雪松与
 * 远处小松枝层覆雪；雪坡从冷蓝高光渐变到近处深蓝阴影，带雪粒、雪堆起伏、
 * 脚印与星芒。右侧是一只三颗自然凹凸雪球堆成的雪人：
 *   - 底球 → 中球 → 头球 → 树枝手臂 → 五官/纽扣 → 围巾 → 帽子，按
 *     snBuild 0..100 分阶段滚出、落下、弹入；五官只在头球成型后出现；
 *   - 雪球有右上月光高光、左下冷蓝暗部、底边反光、接触压暗、雪粒与不规则轮廓；
 *   - 搞怪萌脸：大眼 + 双高光、眉毛、腮红雀斑、歪胡萝卜、绕颈围巾（主色来自
 *     snScarfColor，暗部/高光/罗纹/流苏全由它推导；随风摆动）、招手树枝手臂、
 *     大小不一的纽扣；snMood 4 种表情（微笑 / 吐舌 /
 *     眨眼 / 惊讶）在 tFace 阶段逐项出现，另有周期 blink 与 cheer 月牙眼；
 *   - 6 款可换色帽子（snHatType）：经典礼帽 / 针织毛线帽（默认）/ 圣诞帽 / 毛绒
 *     护耳帽 / 小水桶 / 巫师尖帽，主色来自 snHatColor，绒球毛边/金饰等配件为
 *     对比色；在 tHat 阶段掉落弹入，snHat=0 时露出头顶雪帽；
 *   - 影子统一朝左下（月亮在右上）；snHat / snScarf 可独立关闭；
 *   - snAccum 抬高雪坡，雪人、松树、脚印随雪面一起上升。
 *
 * 交互（网页预览用键盘模拟设备 BOOT / IMU；状态按 canvas + slot 隔离）：
 *   - B = BOOT 短按：live build +20%（已完成则 cheer 弹跳）；N = BOOT 长按：live build
 *     清零并强阵风；S = 摇一摇（1.2s 衰减：雪人晃、围巾/雪花被吹、树梢抖雪、雪雾）；
 *   - 方向键 = 左右 roll / 上下 pitch 倾斜（Shift 加大）；没有按键时仍按
 *     0.12·sin(0.23t) / 0.10·sin(0.37t) 合成慢摆；
 *   - 只作用于最近 1.5s 内绘制过的雪元素槽；文本类 input、textarea、select、
 *     contenteditable 聚焦时整体忽略；range 聚焦时方向键让给原生滑杆，B/N/S 仍有效；
 *     window blur / visibilitychange 清空按住状态。交互不改配置/CSV。
 *
 * 飘雪分 4 个景深层（远 45% / 中 30% / 近 18% / 焦外 7%）：解析式 hash +
 * time 驱动，位置连续、边界外绕回；中层带 6 臂雪花晶体（离屏 sprite 批绘，
 * 无 DOM 时退回矢量线），近层更大更亮并带运动拖尾，最前景是低对比 bokeh。
 *
 * 性能：地形（远山/雪原/雪坡/松树）按 canvas + slot 懒缓存到离屏 canvas（键
 * 含 snAccum / snBright / snBackdrop），缓存不可用时逐帧直接绘制。其余（月色、
 * 星星、薄云、雪人、雪花）按 time + 互动状态解析绘制（状态 WeakMap 按 canvas+slot）：
 * 不依赖 DOM 单例，
 * 不整屏清空外部 canvas；snBackdrop=0 时只画雪地 + 雪人 + 雪花（上方透明）。
 */
export const meta = {
  kind: 23,
  id: 'snowfall',
  uid: 'effects&SnowfallSnowman001',
  label: '雪夜堆雪人',
  group: '特效',
  hint: '真实飘雪 · 搞怪雪人 · 6 款帽子/表情 · 按键 / IMU 互动',
};

export const DEFAULTS = {
  snFlakes: 140,
  snSize: 1.0,
  snSpeed: 1.0,
  snWind: 18,
  snAccum: 55,
  snBuild: 100,
  snManSize: 1.0,
  snHat: 1,
  snScarf: 1,
  snSparkle: 1,
  snBright: 255,
  snBackdrop: 1,
  snMirror: 0,
  snHatType: 1,
  snHatColor: '#D9434E',
  snMood: 1,
  snScarfColor: '#B8272E',
};

export const CONTROLS = [
  { type: 'group', group: 'snowFall', label: '降雪 · 风雪' },
  { key: 'snFlakes', label: '降雪密度', type: 'number', min: 24, max: 240, step: 2, group: 'snowFall' },
  { key: 'snSize', label: '雪花大小', type: 'number', min: 0.6, max: 1.8, step: 0.05, group: 'snowFall' },
  { key: 'snSpeed', label: '落雪速度', type: 'number', min: 0.3, max: 2.2, step: 0.05, group: 'snowFall' },
  { key: 'snWind', label: '风力（左− / 右＋）', type: 'number', min: -100, max: 100, step: 1, group: 'snowFall' },
  { type: 'group', group: 'snowMan', label: '积雪 · 堆雪人' },
  { key: 'snAccum', label: '积雪厚度', type: 'number', min: 0, max: 100, step: 1, group: 'snowMan' },
  {
    key: 'snBuild', label: '堆雪人', type: 'number', min: 0, max: 100, step: 1, group: 'snowMan',
    help: '0 = 还没堆，100 = 戴好礼帽与围巾；设备 BOOT 短按 +20%，长按清空',
  },
  { key: 'snManSize', label: '雪人大小', type: 'number', min: 0.7, max: 1.5, step: 0.05, group: 'snowMan' },
  { key: 'snHat', label: '戴帽子', type: 'check', group: 'snowMan', help: '关闭时露出头顶雪帽；款式/颜色见下方' },
  { key: 'snScarf', label: '围巾', type: 'check', group: 'snowMan', help: '关闭后不画围巾；颜色见下方' },
  { key: 'snSparkle', label: '雪地星芒', type: 'check', group: 'snowMan' },
  { type: 'group', group: 'snowLook', label: '雪人装扮 · 帽子 / 围巾 / 表情' },
  {
    key: 'snHatType', label: '帽子款式', type: 'select', group: 'snowLook',
    options: [
      { value: 0, label: '经典礼帽' },
      { value: 1, label: '针织毛线帽' },
      { value: 2, label: '圣诞帽' },
      { value: 3, label: '毛绒护耳帽' },
      { value: 4, label: '小水桶' },
      { value: 5, label: '巫师尖帽' },
    ],
  },
  { key: 'snHatColor', label: '帽子颜色', type: 'color', fallback: '#D9434E', group: 'snowLook' },
  { key: 'snScarfColor', label: '围巾颜色', type: 'color', fallback: '#B8272E', group: 'snowLook' },
  {
    key: 'snMood', label: '雪人表情', type: 'select', group: 'snowLook',
    options: [
      { value: 0, label: '经典微笑' },
      { value: 1, label: '憨憨吐舌' },
      { value: 2, label: '眨眼搞怪' },
      { value: 3, label: '惊讶呆萌' },
    ],
  },
  { type: 'group', group: 'snowMood', label: '画面 · 氛围' },
  { key: 'snBright', label: '亮度', type: 'number', min: 40, max: 255, step: 1, group: 'snowMood' },
  { key: 'snBackdrop', label: '冬夜背景', type: 'check', group: 'snowMood' },
  {
    key: 'snMirror', label: '元素内镜像', type: 'check', group: 'snowMood',
    help: '设备已有全局镜像；这是额外的元素内翻转',
  },
];

/** 与固件 snowfall.h 的 SN_CFG_* 顺序一致。 */
export const CFG_LEN = 21;

/* ------------------------------------------------------------------ */
/* 配置读取：缺失 / 非法回退 DEFAULTS，数值夹到控件范围，布尔转 1/0      */
/* ------------------------------------------------------------------ */

const CFG_RANGES = {
  snFlakes: [24, 240, 1],
  snSize: [0.6, 1.8, 0],
  snSpeed: [0.3, 2.2, 0],
  snWind: [-100, 100, 0],
  snAccum: [0, 100, 0],
  snBuild: [0, 100, 0],
  snManSize: [0.7, 1.5, 0],
  snBright: [40, 255, 1],
  snHatType: [0, 5, 1],
  snMood: [0, 3, 1],
};
const CFG_FLAGS = ['snHat', 'snScarf', 'snSparkle', 'snBackdrop', 'snMirror'];

function snClamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function snNum(el, key) {
  const range = CFG_RANGES[key];
  const def = DEFAULTS[key];
  let raw = el ? el[key] : undefined;
  if (raw === undefined || raw === null || raw === '') return def;
  if (typeof raw === 'boolean') raw = raw ? 1 : 0;
  let v = Number(raw);
  if (!Number.isFinite(v)) return def;
  v = snClamp(v, range[0], range[1]);
  if (range[2]) v = Math.round(v);
  return v;
}

function snFlag(el, key) {
  const def = DEFAULTS[key] ? 1 : 0;
  const raw = el ? el[key] : undefined;
  if (raw === undefined || raw === null || raw === '') return def;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'true') return 1;
    if (s === 'false') return 0;
    if (!s) return def;
  }
  const v = Number(raw);
  if (!Number.isFinite(v)) return def;
  return v >= 0.5 ? 1 : 0;
}

/** '#D9434E' / '#abc' → [r,g,b]；缺失或非法回退 fallback（默认暖红）。 */
function snParseHexColor(raw, fallback) {
  const fb = fallback || [217, 67, 78];
  if (typeof raw !== 'string') return fb.slice();
  let s = raw.trim();
  if (s.charAt(0) === '#') s = s.slice(1);
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return fb.slice();
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function snReadConfig(el) {
  const src = el && (typeof el === 'object' || typeof el === 'function') ? el : {};
  const flags = {};
  for (let i = 0; i < CFG_FLAGS.length; i += 1) flags[CFG_FLAGS[i]] = snFlag(src, CFG_FLAGS[i]);
  const hatColor = snParseHexColor(src.snHatColor, [217, 67, 78]);
  const scarfColor = snParseHexColor(src.snScarfColor, [184, 39, 46]);
  return {
    flakes: snNum(src, 'snFlakes'),
    size: snNum(src, 'snSize'),
    speed: snNum(src, 'snSpeed'),
    wind: snNum(src, 'snWind'),
    accum: snNum(src, 'snAccum'),
    build: snNum(src, 'snBuild'),
    manSize: snNum(src, 'snManSize'),
    hat: flags.snHat,
    scarf: flags.snScarf,
    sparkle: flags.snSparkle,
    bright: snNum(src, 'snBright'),
    backdrop: flags.snBackdrop,
    mirror: flags.snMirror,
    hatType: snNum(src, 'snHatType'),
    hatR: hatColor[0],
    hatG: hatColor[1],
    hatB: hatColor[2],
    mood: snNum(src, 'snMood'),
    scarfR: scarfColor[0],
    scarfG: scarfColor[1],
    scarfB: scarfColor[2],
  };
}

/** CSV (21)：...hatType,hatR,hatG,hatB,mood,scarfR,scarfG,scarfB */
export function configValues(el) {
  const c = snReadConfig(el);
  return [c.flakes, c.size, c.speed, c.wind, c.accum, c.build, c.manSize, c.hat, c.scarf, c.sparkle, c.bright, c.backdrop, c.mirror,
    c.hatType, c.hatR, c.hatG, c.hatB, c.mood, c.scarfR, c.scarfG, c.scarfB];
}

/* ------------------------------------------------------------------ */
/* 小工具：随机、颜色、缓动                                             */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const PI = Math.PI;
const DESIGN = 480;
const MOON_X = 380;
const MOON_Y = 88;
const MOON_R = 24;
const SNOWMAN_X = 338;
const TERRAIN_Y0 = 210;
const TERRAIN_SCALE = 1.5;

function h01(i, k = 0, seed = 0) {
  const v = Math.sin(i * 127.1 + k * 311.7 + seed * 74.7 + 19.19) * 43758.5453123;
  return v - Math.floor(v);
}

function snWrap(v, span) {
  const r = v % span;
  return r < 0 ? r + span : r;
}

/** 把 0..255 的颜色乘亮度系数（snBright / 255）并转 rgba 字符串。 */
function col(r, g, b, a, bs) {
  let R = Math.round(r * bs);
  let G = Math.round(g * bs);
  let B = Math.round(b * bs);
  R = R < 0 ? 0 : (R > 255 ? 255 : R);
  G = G < 0 ? 0 : (G > 255 ? 255 : G);
  B = B < 0 ? 0 : (B > 255 ? 255 : B);
  const A = a === undefined ? 1 : (a < 0 ? 0 : (a > 1 ? 1 : a));
  return `rgba(${R},${G},${B},${Math.round(A * 1000) / 1000})`;
}

function snSpan(v, a, b) {
  if (v <= a) return 0;
  if (v >= b) return 1;
  return (v - a) / (b - a);
}

const snOutCubic = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const snOutQuad = (t) => 1 - (1 - t) * (1 - t);
const snInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
function snOutBack(t) {
  const s = 1.70158;
  const u = t - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

/** 径向渐变软椭圆（用于雾、雪堆明暗、投影）；调用方的 composite 状态保持。 */
function snGlow(ctx, x, y, rx, ry, r, g, b, a, bs) {
  if (rx <= 0 || ry <= 0 || a <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, col(r, g, b, a, bs));
  gr.addColorStop(0.5, col(r, g, b, a * 0.62, bs));
  gr.addColorStop(1, col(r, g, b, 0, bs));
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 雪面 / 山脊 基础公式（与合同建议布局一致）                            */
/* ------------------------------------------------------------------ */

function snGround(x, accum) {
  return 400 + 13 * Math.sin(x * 0.012 + 0.7) + 6 * Math.sin(x * 0.031 + 2.2) - accum * 0.36;
}

function snPlainTop(x) {
  return 308 + 2.2 * Math.sin(x * 0.019 + 1.1) + 1.15 * Math.sin(x * 0.043 + 0.4);
}

/* ------------------------------------------------------------------ */
/* 夜空：渐变 + 寒星                                                    */
/* ------------------------------------------------------------------ */

const STAR_TONES = [[228, 240, 255], [204, 226, 255], [255, 249, 236], [182, 212, 255]];

const STARS = (() => {
  const out = [];
  let i = 0;
  while (out.length < 112 && i < 600) {
    i += 1;
    const x = 4 + h01(i, 1) * 472;
    const y = 4 + Math.pow(h01(i, 2), 1.26) * 258;
    const dx = x - MOON_X;
    const dy = y - MOON_Y;
    if (dx * dx + dy * dy < 48 * 48) continue;
    const r0 = h01(i, 3);
    const rad = 0.42 + Math.pow(r0, 3.4) * 1.15;
    out.push({
      x,
      y,
      r: rad,
      a: 0.34 + h01(i, 4) * 0.58,
      c: STAR_TONES[Math.floor(h01(i, 5) * STAR_TONES.length) % STAR_TONES.length],
      tw: 0.5 + h01(i, 6) * 1.9,
      ph: h01(i, 7) * TAU,
      glint: rad > 1.08,
    });
  }
  return out;
})();

function snDrawStars(ctx, time, bs) {
  ctx.save();
  const baseA = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  for (let i = 0; i < STARS.length; i += 1) {
    const s = STARS[i];
    const tw = 0.5 + 0.5 * Math.sin(time * s.tw + s.ph);
    const a = s.a * (0.66 + 0.34 * tw);
    ctx.globalAlpha = baseA * a;
    ctx.fillStyle = col(s.c[0], s.c[1], s.c[2], 1, bs);
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, TAU);
    ctx.fill();
    if (s.glint) {
      ctx.globalAlpha = baseA * a * (0.28 + 0.22 * tw);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = Math.max(0.55, s.r * 0.4);
      ctx.beginPath();
      ctx.moveTo(s.x - s.r * 4.6, s.y);
      ctx.lineTo(s.x + s.r * 4.6, s.y);
      ctx.moveTo(s.x, s.y - s.r * 4.6);
      ctx.lineTo(s.x, s.y + s.r * 4.6);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function snDrawSky(ctx, time, bs) {
  const sg = ctx.createLinearGradient(0, 0, 0, 344);
  sg.addColorStop(0, col(3, 8, 17, 1, bs));
  sg.addColorStop(0.2, col(5, 15, 27, 1, bs));
  sg.addColorStop(0.42, col(8, 24, 40, 1, bs));
  sg.addColorStop(0.62, col(15, 40, 62, 1, bs));
  sg.addColorStop(0.8, col(31, 64, 86, 1, bs));
  sg.addColorStop(1, col(42, 80, 102, 1, bs));
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, DESIGN, 344);

  // 月落地平线附近的冷雾反光
  const hg = ctx.createRadialGradient(388, 318, 8, 388, 318, 280);
  hg.addColorStop(0, col(170, 202, 230, 0.3, bs));
  hg.addColorStop(0.45, col(110, 150, 186, 0.12, bs));
  hg.addColorStop(1, col(40, 80, 118, 0, bs));
  ctx.fillStyle = hg;
  ctx.fillRect(0, 0, DESIGN, 344);

  snDrawStars(ctx, time, bs);
}

/* ------------------------------------------------------------------ */
/* 满月 + 光晕 + 月海 + 薄云                                             */
/* ------------------------------------------------------------------ */

const MOON_MARIA = [
  [-8.5, -6, 6.8, 5.1, 0.3, 0.15],
  [2.5, 1.5, 6.1, 4.8, -0.4, 0.115],
  [9.5, -7.5, 4.2, 3.4, 0.5, 0.1],
  [-2.5, 9.5, 4.2, 3, -0.2, 0.115],
  [10, 7, 3.1, 2.6, 0.2, 0.085],
  [-12, 4.5, 3.4, 2.4, 0.6, 0.08],
  [3.5, -11, 3.6, 2.2, -0.4, 0.07],
];

function snDrawMoon(ctx, time, bs) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const hg = ctx.createRadialGradient(MOON_X, MOON_Y, MOON_R, MOON_X, MOON_Y, 152);
  hg.addColorStop(0, col(214, 232, 255, 0.30, bs));
  hg.addColorStop(0.16, col(180, 210, 246, 0.14, bs));
  hg.addColorStop(0.44, col(108, 154, 206, 0.055, bs));
  hg.addColorStop(0.72, col(70, 112, 166, 0.02, bs));
  hg.addColorStop(1, col(50, 90, 140, 0, bs));
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(MOON_X, MOON_Y, 152, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 月盘
  ctx.save();
  ctx.beginPath();
  ctx.arc(MOON_X, MOON_Y, MOON_R, 0, TAU);
  ctx.clip();
  const dg = ctx.createRadialGradient(MOON_X + 8, MOON_Y - 8, 2, MOON_X + 3, MOON_Y, 32);
  dg.addColorStop(0, col(255, 252, 240, 1, bs));
  dg.addColorStop(0.42, col(241, 246, 252, 1, bs));
  dg.addColorStop(0.78, col(214, 227, 242, 1, bs));
  dg.addColorStop(1, col(160, 186, 214, 1, bs));
  ctx.fillStyle = dg;
  ctx.fillRect(MOON_X - 28, MOON_Y - 28, 56, 56);
  for (let i = 0; i < MOON_MARIA.length; i += 1) {
    const m = MOON_MARIA[i];
    ctx.fillStyle = col(122, 145, 177, m[5], bs);
    ctx.beginPath();
    ctx.ellipse(MOON_X + m[0], MOON_Y + m[1], m[2], m[3], m[4], 0, TAU);
    ctx.fill();
    // 月海边缘的亮环（浅浅的一笔）
    ctx.strokeStyle = col(255, 252, 242, m[5] * 0.7, bs);
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(MOON_X + m[0], MOON_Y + m[1], m[2], m[3], m[4], -2.5, -0.7);
    ctx.stroke();
  }
  // 边缘压暗：左下更暗，右上留亮
  const lg = ctx.createRadialGradient(MOON_X + 8, MOON_Y - 8, 6, MOON_X, MOON_Y, 27);
  lg.addColorStop(0, col(10, 24, 44, 0, bs));
  lg.addColorStop(0.72, col(10, 24, 44, 0, bs));
  lg.addColorStop(1, col(12, 28, 50, 0.42, bs));
  ctx.fillStyle = lg;
  ctx.fillRect(MOON_X - 28, MOON_Y - 28, 56, 56);
  // 右上受光边的亮弧
  ctx.strokeStyle = col(255, 252, 238, 0.7, bs);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(MOON_X - 1.2, MOON_Y + 1.2, MOON_R - 2.2, -2.55, -0.55);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = col(222, 237, 252, 0.36, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(MOON_X, MOON_Y, MOON_R - 0.4, 0, TAU);
  ctx.stroke();
}

/**
 * 薄云不是一两块硬邦邦的椭圆，而是一串大小、高度、明暗各不相同的超柔光斑，
 * 沿着一条缓慢起伏的曲线搭成羽化雾带（再叠一点两端收尖的透明度）。
 */
function snCloudBlobs(w, h, seed, n, curve) {
  const arr = [];
  for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1);
    const taper = Math.pow(Math.sin(PI * (0.05 + 0.9 * u)), 0.6);
    arr.push({
      x: w * 0.1 + w * 0.8 * u + (h01(i, 1, seed) - 0.5) * w * 0.045,
      y: h * 0.5 + Math.sin(u * PI * 1.8 + seed) * curve + (h01(i, 2, seed) - 0.5) * h * 0.17,
      rx: w * (0.04 + h01(i, 3, seed) * 0.06),
      ry: h * (0.085 + h01(i, 4, seed) * 0.115) * (0.7 + 0.3 * taper),
      a: (0.105 + h01(i, 5, seed) * 0.12) * taper,
    });
  }
  return arr;
}

const SN_CLOUD_DEFS = [
  { w: 432, h: 104, seed: 3.13, n: 23, curve: 6.2 },
  { w: 352, h: 88, seed: 8.41, n: 18, curve: -4.6 },
  { w: 396, h: 82, seed: 5.77, n: 19, curve: 4.0 },
];
for (let ci = 0; ci < SN_CLOUD_DEFS.length; ci += 1) {
  const def = SN_CLOUD_DEFS[ci];
  def.blobs = snCloudBlobs(def.w, def.h, def.seed, def.n, def.curve);
}

// 三条薄雾带：一条常掠过月面，一条挂左上空，一条贴着远山山脊
const SN_CLOUD_BANDS = [
  { cx: 404, cy: 95, w: 432, h: 104, a: 0.9, v: 1.0, spr: 0 },
  { cx: 142, cy: 62, w: 352, h: 88, a: 0.52, v: 0.5, spr: 1 },
  { cx: 338, cy: 208, w: 396, h: 82, a: 0.46, v: 0.58, spr: 2 },
];

let SN_CLOUD_SPRITES = null;
let SN_CLOUD_TRIED = false;

function snEnsureCloudSprites() {
  if (SN_CLOUD_TRIED) return SN_CLOUD_SPRITES;
  SN_CLOUD_TRIED = true;
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  const out = [];
  for (let ci = 0; ci < SN_CLOUD_DEFS.length; ci += 1) {
    const def = SN_CLOUD_DEFS[ci];
    const sp = snMakeSpriteWH(def.w, def.h, (c) => {
      for (let bi = 0; bi < def.blobs.length; bi += 1) {
        const b = def.blobs[bi];
        c.save();
        c.translate(b.x, b.y);
        c.scale(b.rx, b.ry);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, `rgba(176,204,233,${b.a.toFixed(3)})`);
        g.addColorStop(0.42, `rgba(166,196,227,${(b.a * 0.6).toFixed(3)})`);
        g.addColorStop(0.78, `rgba(158,189,222,${(b.a * 0.16).toFixed(3)})`);
        g.addColorStop(1, 'rgba(150,182,216,0)');
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 1, 0, TAU);
        c.fill();
        c.restore();
      }
    });
    if (!sp) { SN_CLOUD_SPRITES = null; return null; }
    out.push(sp);
  }
  SN_CLOUD_SPRITES = out;
  return out;
}

function snDrawClouds(ctx, cfg, time, bs, fx) {
  const dir = cfg.wind < 0 ? -1 : 1;
  const drift = dir * (0.62 + Math.abs(cfg.wind) * 0.028);
  const sprites = snEnsureCloudSprites();
  const baseA = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  const par = fx ? fx.roll * 16 + fx.pitch * 5 : 0;
  ctx.save();
  for (let i = 0; i < SN_CLOUD_BANDS.length; i += 1) {
    const band = SN_CLOUD_BANDS[i];
    const span = 480 + band.w;
    const cx = snWrap(band.cx + band.w * 0.5 + time * band.v * drift, span) - band.w * 0.5;
    const left = cx - band.w * 0.5 + par;
    const top = band.cy - band.h * 0.5;
    if (sprites && sprites[band.spr]) {
      ctx.globalAlpha = baseA * band.a * bs;
      ctx.drawImage(sprites[band.spr], left, top, band.w, band.h);
    } else {
      // 无 DOM 时的退路：把同一串柔光斑直接画出来（仍是羽化的）
      ctx.globalAlpha = baseA;
      const def = SN_CLOUD_DEFS[band.spr];
      for (let bi = 0; bi < def.blobs.length; bi += 1) {
        const b = def.blobs[bi];
        snGlow(ctx, left + b.x, top + b.y, b.rx, b.ry, 172, 201, 231, b.a * band.a, bs);
      }
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 三层远山 + 雪帽                                                       */
/* ------------------------------------------------------------------ */

const RIDGE_DEFS = [
  {
    base: 273,
    peaks: [[24, 18, 42], [88, 31, 44], [160, 23, 40], [244, 35, 52], [322, 21, 40], [398, 29, 48], [466, 20, 42]],
    top: [62, 90, 116], bottom: [49, 78, 103], cap: [210, 231, 250],
    caps: [[88, 27, 16], [244, 31, 19], [398, 25, 17]],
  },
  {
    base: 296,
    peaks: [[12, 26, 46], [95, 24, 38], [181, 32, 52], [268, 23, 42], [348, 27, 46], [430, 29, 48], [492, 20, 36]],
    top: [36, 63, 88], bottom: [28, 55, 78], cap: [198, 222, 245],
    caps: [[95, 23, 14], [181, 28, 17], [348, 24, 15], [430, 25, 15]],
  },
  {
    base: 316,
    peaks: [[36, 27, 44], [126, 19, 36], [219, 27, 54], [305, 19, 42], [400, 24, 48], [478, 18, 38]],
    top: [20, 43, 61], bottom: [15, 34, 50], cap: [184, 212, 238],
    caps: [[36, 21, 13], [219, 23, 15], [400, 20, 13]],
  },
];

function snRidgeAt(layer, x, li) {
  let y = layer.base;
  for (let k = 0; k < layer.peaks.length; k += 1) {
    const p = layer.peaks[k];
    const d = (x - p[0]) / p[2];
    y -= p[1] * Math.exp(-d * d * 1.35);
  }
  y += 1.15 * Math.sin(x * 0.135 + li * 2.1 + 0.4);
  return y;
}

for (let li = 0; li < RIDGE_DEFS.length; li += 1) {
  const layer = RIDGE_DEFS[li];
  layer.pts = [];
  layer.topY = 300;
  for (let x = -24; x <= 504; x += 8) {
    const y = snRidgeAt(layer, x, li);
    layer.pts.push([x, y]);
    if (y < layer.topY) layer.topY = y;
  }
}

function snDrawCap(ctx, layer, cap, li, bs) {
  const c = cap[0];
  const hw = cap[1];
  const depth = cap[2];
  const x0 = c - hw * 0.62;
  const x1 = c + hw * 0.98;
  const N = 16;
  const tops = [];
  const bots = [];
  let ymax = layer.topY;
  for (let i = 0; i <= N; i += 1) {
    const u = i / N;
    const x = x0 + (x1 - x0) * u;
    const ry = snRidgeAt(layer, x, li);
    const taper = Math.pow(Math.sin(Math.PI * (0.04 + 0.92 * u)), 0.62);
    const jag = 0.5 + 0.5 * Math.abs(Math.sin(u * 23.0 + li * 1.7 + c * 0.11));
    const yy = ry + depth * taper * (0.3 + 0.7 * jag);
    tops.push([x, ry - 0.4]);
    bots.push([x, yy]);
    if (yy > ymax) ymax = yy;
  }
  ctx.beginPath();
  ctx.moveTo(tops[0][0], tops[0][1]);
  for (let i = 1; i <= N; i += 1) ctx.lineTo(tops[i][0], tops[i][1]);
  for (let i = N; i >= 0; i -= 1) ctx.lineTo(bots[i][0], bots[i][1]);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, layer.topY - 2, 0, ymax + 3);
  g.addColorStop(0, col(layer.cap[0], layer.cap[1], layer.cap[2], 0.95, bs));
  g.addColorStop(0.42, col(layer.cap[0], layer.cap[1], layer.cap[2], 0.55, bs));
  g.addColorStop(1, col(layer.cap[0], layer.cap[1], layer.cap[2], 0.05, bs));
  ctx.fillStyle = g;
  ctx.fill();

  // 山脊受光边
  ctx.strokeStyle = col(242, 249, 255, 0.5, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tops[4][0], tops[4][1]);
  for (let i = 5; i <= N - 1; i += 1) ctx.lineTo(tops[i][0], tops[i][1]);
  ctx.stroke();
}

function snDrawMountains(ctx, bs) {
  for (let li = 0; li < RIDGE_DEFS.length; li += 1) {
    const layer = RIDGE_DEFS[li];
    const g = ctx.createLinearGradient(0, layer.topY, 0, layer.base + 34);
    g.addColorStop(0, col(layer.top[0], layer.top[1], layer.top[2], 1, bs));
    g.addColorStop(0.55, col(layer.bottom[0], layer.bottom[1], layer.bottom[2], 1, bs));
    g.addColorStop(1, col(layer.bottom[0] - 4, layer.bottom[1] - 4, layer.bottom[2] - 2, 1, bs));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-24, 486);
    const pts = layer.pts;
    for (let i = 0; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(504, 486);
    ctx.closePath();
    ctx.fill();
    for (let ci = 0; ci < layer.caps.length; ci += 1) snDrawCap(ctx, layer, layer.caps[ci], li, bs);
  }
}

/* ------------------------------------------------------------------ */
/* 雪原（远处平原） + 近处雪坡（随 snAccum 升降）                         */
/* ------------------------------------------------------------------ */

function snDrawPlain(ctx, bs) {
  ctx.beginPath();
  ctx.moveTo(-12, 486);
  for (let x = -12; x <= 492; x += 8) ctx.lineTo(x, snPlainTop(x));
  ctx.lineTo(492, 486);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 300, 0, 480);
  g.addColorStop(0, col(152, 185, 215, 1, bs));
  g.addColorStop(0.16, col(128, 164, 196, 1, bs));
  g.addColorStop(0.42, col(96, 132, 165, 1, bs));
  g.addColorStop(0.75, col(66, 98, 130, 1, bs));
  g.addColorStop(1, col(43, 69, 97, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();

  // 地平线雪缘的冷光
  ctx.strokeStyle = col(214, 233, 250, 0.4, bs);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let x = -12; x <= 492; x += 8) {
    if (x === -12) ctx.moveTo(x, snPlainTop(x));
    else ctx.lineTo(x, snPlainTop(x));
  }
  ctx.stroke();

  // 远处雪原的缓慢起伏（大面积柔光）
  snGlow(ctx, 388, 332, 122, 18, 232, 246, 255, 0.2, bs);
  snGlow(ctx, 116, 348, 128, 18, 27, 52, 80, 0.22, bs);
  snGlow(ctx, 252, 338, 152, 11, 210, 231, 249, 0.1, bs);
  snGlow(ctx, 414, 360, 100, 13, 30, 55, 82, 0.2, bs);
  snGlow(ctx, 60, 336, 74, 12, 190, 214, 238, 0.1, bs);

  // 细长的风纹：几笔几乎看不见的亮线
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i += 1) {
    const yy = 322 + i * 8.5;
    ctx.strokeStyle = col(224, 239, 252, 0.11, bs);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(40 + i * 24, yy + 1.5);
    ctx.bezierCurveTo(160 + i * 14, yy - 2.5, 300 - i * 9, yy + 3.5, 450 - i * 11, yy - 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

function snDrawBank(ctx, accum, bs) {
  const top = [];
  for (let x = -24; x <= 504; x += 8) top.push([x, snGround(x, accum)]);
  ctx.beginPath();
  ctx.moveTo(-24, 486);
  for (let i = 0; i < top.length; i += 1) ctx.lineTo(top[i][0], top[i][1]);
  ctx.lineTo(504, 486);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 352, 0, 480);
  g.addColorStop(0, col(188, 213, 236, 1, bs));
  g.addColorStop(0.22, col(154, 184, 212, 1, bs));
  g.addColorStop(0.55, col(112, 145, 177, 1, bs));
  g.addColorStop(0.82, col(80, 112, 144, 1, bs));
  g.addColorStop(1, col(55, 84, 113, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();

  // 雪坡受光/暗部起伏
  snGlow(ctx, 398, snGround(398, accum) + 34, 112, 18, 240, 249, 255, 0.24, bs);
  snGlow(ctx, 108, snGround(108, accum) + 34, 102, 22, 26, 50, 79, 0.28, bs);
  snGlow(ctx, 232, snGround(232, accum) + 52, 126, 24, 220, 238, 253, 0.12, bs);
  snGlow(ctx, 52, 472, 124, 26, 18, 40, 66, 0.34, bs);
  snGlow(ctx, 436, 470, 102, 22, 24, 46, 72, 0.3, bs);
  snGlow(ctx, 344, snGround(344, accum) + 17, 74, 13, 234, 245, 255, 0.22, bs);
  snGlow(ctx, 188, 452, 66, 14, 208, 230, 250, 0.1, bs);

  // 雪脊高光：从左侧冷蓝过渡到月亮一侧的银白
  const cg = ctx.createLinearGradient(0, 0, 480, 0);
  cg.addColorStop(0, col(184, 212, 238, 0.2, bs));
  cg.addColorStop(0.45, col(214, 233, 250, 0.36, bs));
  cg.addColorStop(0.78, col(242, 249, 255, 0.68, bs));
  cg.addColorStop(1, col(255, 255, 255, 0.8, bs));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = cg;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  for (let i = 0; i < top.length; i += 1) {
    if (i === 0) ctx.moveTo(top[i][0], top[i][1] - 0.4);
    else ctx.lineTo(top[i][0], top[i][1] - 0.4);
  }
  ctx.stroke();
  // 脊线下一条更细的亮边（雪面厚度的感觉）
  ctx.globalAlpha = (Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1) * 0.55;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < top.length; i += 1) {
    if (i === 0) ctx.moveTo(top[i][0], top[i][1] + 2.1);
    else ctx.lineTo(top[i][0], top[i][1] + 2.1);
  }
  ctx.stroke();
  ctx.restore();

  // 雪粒：一半冷白反光、一半冷蓝小坑
  for (let pass = 0; pass < 3; pass += 1) {
    ctx.fillStyle = pass === 0 ? col(240, 249, 255, 0.25, bs)
      : (pass === 1 ? col(34, 60, 88, 0.2, bs) : col(252, 254, 255, 0.4, bs));
    ctx.beginPath();
    for (let i = pass; i < 690; i += 3) {
      const x = h01(i, 3) * 480;
      const gy = snGround(x, accum);
      const span = 478 - gy;
      if (span < 6) continue;
      const y = gy + 4 + Math.pow(h01(i, 4), 1.12) * (span - 4);
      if (y > 475) continue;
      const sz = pass === 2 ? 0.4 + h01(i, 5) * 0.65 : 0.45 + h01(i, 5) * 0.95;
      ctx.rect(x, y, sz, sz);
    }
    ctx.fill();
  }
}

function snDrawDistantTrees(ctx, cfg, bs) {
  ctx.save();
  for (let i = 0; i < 56; i += 1) {
    const x = 5 + i * 8.6 + (h01(i, 11) - 0.5) * 5;
    const by = snPlainTop(x) + 1.5;
    const h = 5 + h01(i, 12) * 9;
    const w = h * 0.42;
    ctx.fillStyle = col(24, 49, 70, 0.72, bs);
    ctx.beginPath();
    ctx.moveTo(x, by - h);
    ctx.lineTo(x + w, by);
    ctx.lineTo(x - w, by);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col(162, 190, 217, 0.5, bs);
    ctx.beginPath();
    ctx.moveTo(x, by - h);
    ctx.lineTo(x + w * 0.42, by - h * 0.42);
    ctx.lineTo(x - w * 0.42, by - h * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 雪松：层叠下垂枝 + 厚积雪帽 + 针叶锯齿                                 */
/* ------------------------------------------------------------------ */

const PINE_PALETTES = [
  {
    needleDark: [6, 24, 34], needleMid: [13, 41, 54], needleLit: [25, 59, 73],
    snowBright: [235, 245, 255], snowShade: [158, 190, 218],
    trunk: [36, 26, 24], trunkLit: [86, 71, 62],
  },
  {
    needleDark: [8, 28, 41], needleMid: [17, 46, 62], needleLit: [24, 57, 73],
    snowBright: [213, 232, 248], snowShade: [132, 164, 193],
    trunk: [30, 25, 28], trunkLit: [68, 60, 62],
  },
  {
    needleDark: [16, 38, 55], needleMid: [23, 50, 68], needleLit: [28, 58, 77],
    snowBright: [178, 203, 226], snowShade: [111, 141, 169],
    trunk: [27, 32, 42], trunkLit: [49, 59, 74],
  },
];

function snDrawBough(ctx, cx, y, len, droop, side, thick, P, bs, seed, brightSide) {
  const N = 14;
  const us = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const x = cx + side * (1.5 + (len - 1.5) * t);
    const yy = y + droop * Math.pow(t, 1.55) - droop * 0.1 * Math.sin(PI * t);
    const shape = Math.pow(Math.sin(PI * (0.08 + 0.9 * t)), 0.45);
    const th = (thick * (1 - 0.55 * t) + 1.0) * (0.55 + 0.45 * shape);
    us.push({ x, y: yy, t, th });
  }
  // 针叶轮廓：底边锯齿轮廓（每层小枝一根根垂下来）
  ctx.beginPath();
  ctx.moveTo(us[0].x, us[0].y - us[0].th * 0.5);
  for (let i = 1; i <= N; i += 1) ctx.lineTo(us[i].x, us[i].y - us[i].th * 0.5);
  for (let i = N; i >= 0; i -= 1) {
    const u = us[i];
    const tooth = i % 2 === 0 ? 0.95 : 0.58;
    const jit = 0.82 + 0.34 * h01(seed + i * 0.77, 5);
    ctx.lineTo(u.x + side * 0.6, u.y + u.th * tooth * jit);
  }
  ctx.closePath();
  const lf = brightSide ? 1 : 0.86;
  const dg = ctx.createLinearGradient(cx, y - thick, cx + side * len, y + droop + thick);
  dg.addColorStop(0, col(P.needleDark[0], P.needleDark[1], P.needleDark[2], 1, bs));
  dg.addColorStop(0.55, col(P.needleMid[0] * lf, P.needleMid[1] * lf, P.needleMid[2] * lf, 1, bs));
  dg.addColorStop(1, col(P.needleLit[0] * lf, P.needleLit[1] * lf, P.needleLit[2] * lf, 1, bs));
  ctx.fillStyle = dg;
  ctx.fill();

  // 枝上厚积雪：上缘顺着枝走势，下缘压进深色枝里
  const snow = [];
  for (let i = 0; i <= N; i += 1) {
    const u = us[i];
    const lens = Math.pow(Math.sin(PI * (0.07 + 0.88 * u.t)), 0.5);
    const sd = Math.max(0.75, (thick * 0.82 + 0.65) * (1 - 0.35 * u.t) * lens
      * (0.84 + 0.24 * h01(seed + i * 1.31, 9)));
    snow.push({
      x: u.x,
      top: u.y - u.th * 0.5 - sd,
      bot: u.y - u.th * 0.5 + sd * 0.3,
    });
  }
  ctx.beginPath();
  ctx.moveTo(snow[0].x, snow[0].top);
  for (let i = 1; i <= N; i += 1) ctx.lineTo(snow[i].x, snow[i].top);
  for (let i = N; i >= 0; i -= 1) ctx.lineTo(snow[i].x, snow[i].bot);
  ctx.closePath();
  const sl = (brightSide ? 1 : 0.9);
  const sg = ctx.createLinearGradient(0, y - thick * 2.6, 0, y + thick * 1.2);
  sg.addColorStop(0, col(P.snowBright[0], P.snowBright[1], P.snowBright[2], 0.98, bs));
  sg.addColorStop(0.55, col((P.snowBright[0] + P.snowShade[0]) * 0.5 * sl, (P.snowBright[1] + P.snowShade[1]) * 0.5 * sl, (P.snowBright[2] + P.snowShade[2]) * 0.5 * sl, 0.98, bs));
  sg.addColorStop(1, col(P.snowShade[0] * sl, P.snowShade[1] * sl, P.snowShade[2] * sl, 0.96, bs));
  ctx.fillStyle = sg;
  ctx.fill();
  // 雪帽上缘的月光亮线
  ctx.strokeStyle = col(255, 255, 255, 0.42, bs);
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(snow[2].x, snow[2].top + 0.4);
  for (let i = 3; i <= N - 1; i += 1) ctx.lineTo(snow[i].x, snow[i].top + 0.4);
  ctx.stroke();
  // 枝梢一小团垂雪
  const tip = snow[N];
  ctx.fillStyle = col(P.snowBright[0], P.snowBright[1], P.snowBright[2], 0.92, bs);
  ctx.beginPath();
  ctx.ellipse(tip.x + side * 1.1, tip.top + 1.4, Math.max(1.2, thick * 0.42), Math.max(1, thick * 0.3), side * 0.2, 0, TAU);
  ctx.fill();
}

function snDrawPine(ctx, x, baseY, h, tone, seed, bs) {
  const P = PINE_PALETTES[tone];
  // 树干
  ctx.fillStyle = col(P.trunk[0], P.trunk[1], P.trunk[2], 1, bs);
  ctx.beginPath();
  ctx.moveTo(x - (tone === 0 ? 2.8 : 1.8), baseY + 3);
  ctx.lineTo(x - 1.0, baseY - h * 0.92);
  ctx.lineTo(x + 1.0, baseY - h * 0.92);
  ctx.lineTo(x + (tone === 0 ? 2.8 : 1.8), baseY + 3);
  ctx.closePath();
  ctx.fill();
  // 树干受光边
  ctx.strokeStyle = col(P.trunkLit[0], P.trunkLit[1], P.trunkLit[2], 0.55, bs);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x + 1.6, baseY);
  ctx.lineTo(x + 0.7, baseY - h * 0.7);
  ctx.stroke();

  const tiers = tone === 0 ? 7 : (tone === 1 ? 5 : 4);
  const maxThick = tone === 0 ? 7.8 : (tone === 1 ? 5.8 : 4.5);
  for (let i = 0; i < tiers; i += 1) {
    const f = i / (tiers - 1);
    const yy = baseY - h * 0.125 - f * h * 0.772;
    const maxLen = h * 0.255 * (1 - 0.78 * f) + (tone === 2 ? 1.5 : 2.5);
    const droop = h * 0.055 * (1 - 0.3 * f) + 1.2;
    const thick = Math.max(2.1, maxThick * (1 - 0.55 * f));
    // 后层短枝（更暗）填满树冠
    snDrawBough(ctx, x, yy + droop * 0.55, maxLen * (0.5 + 0.12 * h01(seed + 7.1, i * 2.1)), droop * 0.7, -1, thick * 0.7, P, bs, seed + i * 3.1, false);
    snDrawBough(ctx, x, yy + droop * 0.55, maxLen * (0.5 + 0.14 * h01(seed + 9.3, i * 2.1)), droop * 0.7, 1, thick * 0.7, P, bs, seed + i * 3.1 + 1.3, true);
    // 主枝（左右长短各自带一点随机，避免机械对称）
    snDrawBough(ctx, x, yy, maxLen * (0.88 + 0.17 * h01(seed + 1.3, i * 1.7)), droop * (0.92 + 0.15 * h01(seed, i * 1.3)), -1, thick, P, bs, seed + i * 2.3 + 5, false);
    snDrawBough(ctx, x, yy, maxLen * (0.9 + 0.16 * h01(seed + 4.1, i * 1.7 + 3)), droop * (0.94 + 0.14 * h01(seed + 2.7, i * 1.3)), 1, thick, P, bs, seed + i * 2.3 + 9, true);
  }
  // 树尖：深色小尖 + 雪帽
  ctx.fillStyle = col(P.needleMid[0], P.needleMid[1], P.needleMid[2], 1, bs);
  ctx.beginPath();
  ctx.moveTo(x, baseY - h);
  ctx.lineTo(x + 5, baseY - h * 0.8);
  ctx.lineTo(x - 5, baseY - h * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = col(P.snowBright[0], P.snowBright[1], P.snowBright[2], 0.96, bs);
  ctx.beginPath();
  ctx.moveTo(x, baseY - h - 1);
  ctx.lineTo(x + 3.2, baseY - h + 11);
  ctx.lineTo(x - 3.2, baseY - h + 11);
  ctx.closePath();
  ctx.fill();
}

const SN_TREES = [
  { x: 448, h: 77, tone: 2, seed: 31 },
  { x: 126, h: 94, tone: 1, seed: 17 },
  { x: 151, h: 58, tone: 1, seed: 23 },
  { x: 56, h: 182, tone: 0, seed: 7 },
];

function snDrawPines(ctx, cfg, bs) {
  // 树下斜向左下的柔影（与月光方向一致）
  for (let i = 0; i < SN_TREES.length; i += 1) {
    const tr = SN_TREES[i];
    const by = snGround(tr.x, cfg.accum) + 3;
    ctx.save();
    ctx.translate(tr.x - tr.h * 0.16, by + 5);
    ctx.rotate(-0.13);
    ctx.scale(1, 0.21);
    const r = tr.h * 0.43;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, col(20, 42, 66, 0.5, bs));
    g.addColorStop(0.55, col(23, 46, 71, 0.27, bs));
    g.addColorStop(1, col(26, 50, 76, 0, bs));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < SN_TREES.length; i += 1) {
    const tr = SN_TREES[i];
    const by = snGround(tr.x, cfg.accum) + 3;
    snDrawPine(ctx, tr.x, by, tr.h, tr.tone, tr.seed, bs);
    // 树根积雪的一小笔
    snGlow(ctx, tr.x, by + 2, tr.h * 0.09 + 5, 4.2, 229, 243, 255, 0.5, bs);
  }
}

/* ------------------------------------------------------------------ */
/* 地形合成 + 离屏缓存（canvas + slot）                                  */
/* ------------------------------------------------------------------ */

function snDrawTerrain(ctx, cfg, bs) {
  if (cfg.backdrop) {
    snDrawMountains(ctx, bs);
    snGlow(ctx, 252, 294, 342, 23, 150, 182, 214, 0.22, bs);
    snDrawPlain(ctx, bs);
    snGlow(ctx, 310, 324, 250, 17, 163, 195, 223, 0.16, bs);
    snDrawDistantTrees(ctx, cfg, bs);
    snDrawBank(ctx, cfg.accum, bs);
    snDrawPines(ctx, cfg, bs);
  } else {
    snDrawPlain(ctx, bs);
    snDrawBank(ctx, cfg.accum, bs);
  }
}

const SN_TERRAIN_CACHE = new WeakMap();

function snCanvasOwner(ctx) {
  const c = ctx && ctx.canvas;
  return c && (typeof c === 'object' || typeof c === 'function') ? c : null;
}

/**
 * 取（或重建）当前 canvas+slot 的地形缓存。key 含 snAccum / snBright /
 * snBackdrop；缓存创建失败或宿主没有 DOM 时返回 null → 调用方直接画。
 */
function snTerrainCache(ctx, slot, cfg, bs) {
  const owner = snCanvasOwner(ctx);
  if (!owner) return null;
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  try {
    let bucket = SN_TERRAIN_CACHE.get(owner);
    if (!bucket) {
      bucket = new Map();
      SN_TERRAIN_CACHE.set(owner, bucket);
    }
    const skey = slot === undefined || slot === null ? '0' : String(slot);
    const key = `${cfg.accum}|${cfg.bright}|${cfg.backdrop}`;
    const old = bucket.get(skey);
    if (old && old.key === key && old.canvas) return old;
    const cv = document.createElement('canvas');
    cv.width = Math.round(DESIGN * TERRAIN_SCALE);
    cv.height = Math.round((DESIGN - TERRAIN_Y0) * TERRAIN_SCALE);
    const c2 = cv.getContext && cv.getContext('2d');
    if (!c2) return null;
    c2.save();
    c2.scale(TERRAIN_SCALE, TERRAIN_SCALE);
    c2.translate(0, -TERRAIN_Y0);
    snDrawTerrain(c2, cfg, bs);
    c2.restore();
    const entry = { key, canvas: cv };
    bucket.set(skey, entry);
    return entry;
  } catch (err) {
    return null;
  }
}

function snBlitTerrain(ctx, entry, offsetX) {
  try {
    const dx = Number.isFinite(offsetX) ? offsetX : 0;
    if (Math.abs(dx) < 0.02) {
      ctx.drawImage(entry.canvas, 0, TERRAIN_Y0, DESIGN, DESIGN - TERRAIN_Y0);
    } else {
      // 视差：整块地形横移，左右各多铺 1.5 design px 防止边缘露底
      ctx.drawImage(entry.canvas, 0, 0, entry.canvas.width, entry.canvas.height,
        dx - 1.5, TERRAIN_Y0, DESIGN + 3, DESIGN - TERRAIN_Y0);
    }
    return true;
  } catch (err) {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 雪地小景：脚印（随 snBuild 逐步出现）、雪面星芒、暗角                 */
/* ------------------------------------------------------------------ */

function snCubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}

function snDrawFootprints(ctx, baseY, b, bs) {
  const p0 = [100, 482];
  const p1 = [158, 442];
  const p2 = [232, 434];
  const p3 = [SNOWMAN_X - 44, baseY + 20];
  for (let i = 0; i < 10; i += 1) {
    const appear = snSpan(b, 0.025 + i * 0.017, 0.08 + i * 0.017);
    if (appear <= 0.001) continue;
    const t = 0.105 + i * 0.084;
    const pt = snCubic(p0, p1, p2, p3, t);
    const nx = snCubic(p0, p1, p2, p3, Math.min(1, t + 0.02));
    const dx = nx[0] - pt[0];
    const dy = nx[1] - pt[1];
    const len = Math.hypot(dx, dy) || 1;
    const side = i % 2 === 0 ? 1 : -1;
    const e = snOutCubic(appear);
    const x = pt[0] + (-dy / len) * side * 5.4 * e;
    const y = pt[1] + (dx / len) * side * 5.4 * e;
    const rot = Math.atan2(dy, dx) - PI / 2 + side * 0.16;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(e, e);
    // 陷入雪里的凹影
    ctx.fillStyle = col(42, 67, 97, 0.58, bs);
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.7, 10, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(24, 47, 76, 0.46, bs);
    ctx.beginPath();
    ctx.ellipse(0, 1.6, 4.25, 7.8, 0, 0, TAU);
    ctx.fill();
    // 月光照到的右上雪缘
    ctx.strokeStyle = col(235, 246, 255, 0.62, bs);
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0.5, 0.3, 5.7, 9.5, 0, -2.35, 0.2);
    ctx.stroke();
    // 鞋底防滑纹
    ctx.strokeStyle = col(17, 37, 62, 0.5, bs);
    ctx.lineWidth = 0.85;
    for (let k = 0; k < 3; k += 1) {
      ctx.beginPath();
      ctx.moveTo(-3.3, -4.1 + k * 3.3);
      ctx.quadraticCurveTo(0, -3.3 + k * 3.3, 3.3, -4.1 + k * 3.3);
      ctx.stroke();
    }
    ctx.restore();
  }
}

const SN_SPARKS = (() => {
  const a = [];
  for (let i = 0; i < 18; i += 1) {
    a.push({
      x: 12 + h01(i, 31) * 456,
      off: 14 + Math.pow(h01(i, 32), 1.25) * 64,
      r: 2.3 + h01(i, 33) * 3.8,
      sp: 0.55 + h01(i, 34) * 0.95,
      ph: h01(i, 35) * TAU,
      big: h01(i, 36) > 0.68,
    });
  }
  return a;
})();

/** 四角星芒（菱形内凹的细星，原点在中心，len 为竖向半长）。 */
function snStarShape(ctx, len, wide) {
  const lx = len * wide;
  ctx.beginPath();
  ctx.moveTo(0, -len);
  ctx.quadraticCurveTo(lx * 0.12, -len * 0.12, lx, 0);
  ctx.quadraticCurveTo(lx * 0.12, len * 0.12, 0, len);
  ctx.quadraticCurveTo(-lx * 0.12, len * 0.12, -lx, 0);
  ctx.quadraticCurveTo(-lx * 0.12, -len * 0.12, 0, -len);
  ctx.closePath();
}

function snDrawSparkles(ctx, cfg, time, bs) {
  if (!cfg.sparkle) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const baseA = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  for (let i = 0; i < SN_SPARKS.length; i += 1) {
    const s = SN_SPARKS[i];
    const gy = snGround(s.x, cfg.accum);
    let y = gy + s.off;
    if (y > 472) y = 472 - (y - 472) * 0.7;
    if (y < gy + 6 || y > 477) continue;
    const w = Math.max(0, Math.sin(time * s.sp + s.ph));
    const a = Math.pow(w, 3.2);
    if (a < 0.025) continue;
    const len = s.r * (0.78 + 0.55 * a);
    ctx.save();
    ctx.translate(s.x, y);
    ctx.globalAlpha = baseA * (0.24 + 0.76 * a);
    snGlow(ctx, 0, 0, len * 2.5, len * 2.5, 196, 224, 250, 0.16 + 0.32 * a, bs);
    ctx.fillStyle = col(240, 249, 255, 0.96, bs);
    snStarShape(ctx, len, 1.22);
    ctx.fill();
    if (s.big || a > 0.5) {
      ctx.rotate(PI / 4);
      ctx.globalAlpha = baseA * (0.1 + 0.4 * a);
      snStarShape(ctx, len * 0.46, 1.0);
      ctx.fill();
      ctx.rotate(-PI / 4);
    }
    ctx.globalAlpha = baseA * (0.5 + 0.5 * a);
    ctx.fillStyle = col(255, 255, 255, 0.98, bs);
    ctx.beginPath();
    ctx.arc(0, 0, 0.8 + a * 0.45, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function snDrawVignette(ctx, bs) {
  const g = ctx.createRadialGradient(240, 228, 148, 240, 232, 352);
  g.addColorStop(0, 'rgba(2,7,16,0)');
  g.addColorStop(0.56, 'rgba(2,7,16,0.08)');
  g.addColorStop(0.82, 'rgba(2,7,16,0.30)');
  g.addColorStop(1, 'rgba(1,5,12,0.62)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 480, 480);
  // 月亮方向的高光一侧稍微压一点冷色，使暗角更偏蓝
  if (bs > 0.3) {
    const g2 = ctx.createLinearGradient(0, 0, 480, 0);
    g2.addColorStop(0, 'rgba(8,20,38,0.10)');
    g2.addColorStop(0.45, 'rgba(8,20,38,0)');
    g2.addColorStop(1, 'rgba(8,20,38,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, 480, 480);
  }
}

/* ------------------------------------------------------------------ */
/* 雪人：雪球、明暗、五官、枝条手臂、围巾、礼帽                          */
/* ------------------------------------------------------------------ */

function snSnowballPath(ctx, cx, cy, rx, ry, seed, rot) {
  const N = 46;
  ctx.beginPath();
  for (let i = 0; i <= N; i += 1) {
    const a = (i / N) * TAU;
    const k = 1 + 0.03 * Math.sin(3 * a + seed * 1.9)
      + 0.018 * Math.sin(5 * a + seed * 0.8)
      + 0.011 * Math.sin(8 * a + seed * 2.3)
      + 0.006 * Math.sin(13 * a + seed * 3.1);
    const x = cx + Math.cos(a + rot) * rx * k;
    const y = cy + Math.sin(a + rot) * ry * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function snDrawSnowball(ctx, cx, cy, rx, ry, seed, rot, bs, specks) {
  snSnowballPath(ctx, cx, cy, rx, ry, seed, rot);
  const g = ctx.createLinearGradient(cx + rx * 0.55, cy - ry * 0.9, cx - rx * 0.62, cy + ry * 0.86);
  g.addColorStop(0, col(249, 252, 255, 1, bs));
  g.addColorStop(0.15, col(237, 246, 255, 1, bs));
  g.addColorStop(0.4, col(204, 224, 241, 1, bs));
  g.addColorStop(0.64, col(158, 188, 215, 1, bs));
  g.addColorStop(0.85, col(116, 147, 180, 1, bs));
  g.addColorStop(1, col(84, 116, 149, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  snSnowballPath(ctx, cx, cy, rx, ry, seed, rot);
  ctx.clip();

  // 右上的月光高光
  snGlow(ctx, cx + rx * 0.3, cy - ry * 0.42, rx * 0.66, ry * 0.6, 255, 255, 255, 0.56, bs);
  // 左下的冷蓝暗部
  snGlow(ctx, cx - rx * 0.52, cy + ry * 0.48, rx * 0.78, ry * 0.72, 15, 38, 68, 0.46, bs);
  // 底边反光（雪地月光反射）
  snGlow(ctx, cx - rx * 0.05, cy + ry * 0.92, rx * 0.62, ry * 0.28, 194, 222, 248, 0.24, bs);
  // 自然凹凸：几处浅浅的小坑与亮包
  for (let k = 0; k < 4; k += 1) {
    const a = 2.15 + k * 1.86 + seed * 0.7;
    const rho = 0.38 + 0.11 * k;
    snGlow(ctx, cx + Math.cos(a + rot) * rx * rho, cy + Math.sin(a + rot) * ry * rho,
      rx * 0.14, ry * 0.11, 46, 78, 112, 0.2, bs);
  }
  for (let k = 0; k < 3; k += 1) {
    const a = 0.55 + k * 2.3 + seed * 0.4;
    snGlow(ctx, cx + Math.cos(a + rot) * rx * 0.5, cy + Math.sin(a + rot) * ry * 0.5,
      rx * 0.11, ry * 0.085, 255, 255, 255, 0.3, bs);
  }

  // 雪粒：冷蓝小坑 + 白色晶粒（确定性散列，随滚动一起转）
  const nDark = Math.floor(specks * 0.58);
  ctx.fillStyle = col(44, 78, 114, 0.3, bs);
  ctx.beginPath();
  for (let i = 0; i < nDark; i += 1) {
    const a = h01(i, 1, seed) * TAU;
    const rho = Math.sqrt(h01(i, 2, seed)) * 0.91;
    const px = cx + Math.cos(a + rot) * rx * rho;
    const py = cy + Math.sin(a + rot) * ry * rho;
    const rr = 0.28 + h01(i, 3, seed) * 0.78;
    ctx.moveTo(px + rr, py);
    ctx.arc(px, py, rr, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = col(255, 255, 255, 0.48, bs);
  ctx.beginPath();
  for (let i = nDark; i < specks; i += 1) {
    const a = h01(i, 1, seed) * TAU;
    const rho = Math.sqrt(h01(i, 2, seed)) * 0.91;
    const px = cx + Math.cos(a + rot) * rx * rho;
    const py = cy + Math.sin(a + rot) * ry * rho;
    const rr = 0.27 + h01(i, 3, seed) * 0.6;
    ctx.moveTo(px + rr, py);
    ctx.arc(px, py, rr, 0, TAU);
  }
  ctx.fill();
  ctx.restore();

  // 轮廓：受光边亮白，暗边冷蓝
  snSnowballPath(ctx, cx, cy, rx, ry, seed, rot);
  const og = ctx.createLinearGradient(cx + rx * 0.6, cy - ry * 0.8, cx - rx * 0.6, cy + ry * 0.8);
  og.addColorStop(0, col(255, 255, 255, 0.62, bs));
  og.addColorStop(0.45, col(255, 255, 255, 0.16, bs));
  og.addColorStop(0.76, col(36, 64, 96, 0.36, bs));
  og.addColorStop(1, col(26, 51, 82, 0.55, bs));
  ctx.strokeStyle = og;
  ctx.lineWidth = 1.25;
  ctx.stroke();
}

function snContactShadow(ctx, lower, upper, strength, bs) {
  if (strength <= 0.001) return;
  ctx.save();
  snSnowballPath(ctx, lower.x, lower.y, lower.rx, lower.ry, lower.seed, 0);
  ctx.clip();
  snGlow(ctx, upper.x - upper.rx * 0.18, upper.y + upper.ry * 0.84,
    upper.rx * 1.24, upper.ry * 0.58, 22, 46, 76, 0.44 * strength, bs);
  ctx.restore();
}

function snSnowTuft(ctx, cx, cy, w, h, bs, lean) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(lean || 0);
  ctx.beginPath();
  ctx.moveTo(-w, h * 0.35);
  ctx.bezierCurveTo(-w * 1.02, -h * 0.15, -w * 0.66, -h * 0.55, -w * 0.32, -h * 0.6);
  ctx.bezierCurveTo(-w * 0.2, -h * 1.2, w * 0.2, -h * 1.25, w * 0.32, -h * 0.65);
  ctx.bezierCurveTo(w * 0.65, -h * 0.68, w * 0.95, -h * 0.25, w, h * 0.28);
  ctx.quadraticCurveTo(w * 0.3, h * 0.6, 0, h * 0.5);
  ctx.quadraticCurveTo(-w * 0.5, h * 0.62, -w, h * 0.35);
  ctx.closePath();
  const g = ctx.createLinearGradient(-w * 0.2, -h * 1.2, w * 0.2, h * 0.7);
  g.addColorStop(0, col(253, 254, 255, 1, bs));
  g.addColorStop(0.55, col(225, 239, 251, 1, bs));
  g.addColorStop(1, col(166, 196, 224, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = col(255, 255, 255, 0.5, bs);
  ctx.beginPath();
  ctx.ellipse(w * 0.16, -h * 0.48, w * 0.4, h * 0.3, -0.25, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col(83, 117, 150, 0.4, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.9, h * 0.38);
  ctx.quadraticCurveTo(0, h * 0.78, w * 0.9, h * 0.3);
  ctx.stroke();
  ctx.restore();
}

function snDrawCoal(ctx, x, y, r, bs, seed) {
  if (r <= 0.15) return;
  ctx.save();
  ctx.fillStyle = col(8, 11, 16, 1, bs);
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.06, r * 0.9, 0.25 * (h01(seed, 1) - 0.5), 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y + r * 0.2, r * 0.72, r * 0.66, -0.3, 0, TAU);
  ctx.fill();
  if (r > 1.1) {
    ctx.fillStyle = col(190, 216, 241, 0.62, bs);
    ctx.beginPath();
    ctx.arc(x + r * 0.32, y - r * 0.36, Math.max(0.45, r * 0.27), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = col(118, 148, 182, 0.35, bs);
    ctx.lineWidth = Math.max(0.45, r * 0.22);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.86, 0.5, 1.8);
    ctx.stroke();
  }
  ctx.restore();
}

function snDrawBaseMound(ctx, cx, baseY, eB, bs) {
  const rx = 25 + 37 * eB;
  const h = 6 + 4.8 * eB;
  ctx.beginPath();
  ctx.moveTo(cx - rx, baseY + 5);
  ctx.bezierCurveTo(cx - rx * 0.95, baseY - h * 0.3, cx - rx * 0.62, baseY - h * 1.05, cx - rx * 0.2, baseY - h * 0.82);
  ctx.bezierCurveTo(cx - rx * 0.05, baseY - h * 1.28, cx + rx * 0.26, baseY - h * 1.2, cx + rx * 0.4, baseY - h * 0.74);
  ctx.bezierCurveTo(cx + rx * 0.72, baseY - h * 0.6, cx + rx * 0.94, baseY - h * 0.16, cx + rx, baseY + 5);
  ctx.quadraticCurveTo(cx, baseY + 12.5, cx - rx, baseY + 5);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, baseY - h * 1.25, 0, baseY + 10);
  g.addColorStop(0, col(246, 251, 255, 1, bs));
  g.addColorStop(0.4, col(219, 235, 249, 1, bs));
  g.addColorStop(0.72, col(165, 194, 220, 1, bs));
  g.addColorStop(1, col(112, 143, 173, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  snGlow(ctx, cx + rx * 0.24, baseY - h * 0.62, rx * 0.44, h * 0.66, 255, 255, 255, 0.46, bs);
  snGlow(ctx, cx - rx * 0.56, baseY + 1, rx * 0.42, h * 0.7, 48, 79, 110, 0.34, bs);
  snGlow(ctx, cx + rx * 0.62, baseY + 1, rx * 0.2, h * 0.5, 60, 92, 122, 0.2, bs);
  ctx.restore();
  ctx.strokeStyle = col(255, 255, 255, 0.45, bs);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.7, baseY - h * 0.33);
  ctx.bezierCurveTo(cx - rx * 0.45, baseY - h * 0.86, cx - rx * 0.12, baseY - h * 0.94, cx + rx * 0.08, baseY - h * 0.7);
  ctx.stroke();
}

function snDrawNose(ctx, x, y, t, bs, angle, length, bend) {
  if (t <= 0.001) return;
  const e = snOutBack(Math.min(1, t));
  const ang = Number.isFinite(angle) ? angle : 0.1;
  const L = Number.isFinite(length) ? length : 28;
  const bd = Number.isFinite(bend) ? bend : 0;
  ctx.save();
  // 鼻根投在脸上的小阴影
  snGlow(ctx, x + 3, y + 3.2, 7, 5.6, 25, 50, 80, 0.3 * Math.min(1, t * 2), bs);
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(Math.max(0.06, e), Math.max(0.06, e));
  const hw = 6.8;
  ctx.beginPath();
  ctx.moveTo(0, -hw);
  ctx.quadraticCurveTo(L * 0.5, -hw * 0.72 + bd * 0.3, L, -0.6 + bd);
  ctx.quadraticCurveTo(L * 0.6, hw * 0.5 + bd * 0.6, 0, hw);
  ctx.quadraticCurveTo(-3.8, 0, 0, -hw);
  ctx.closePath();
  const g = ctx.createLinearGradient(L * 0.3, -hw, L * 0.35, hw);
  g.addColorStop(0, col(255, 196, 104, 1, bs));
  g.addColorStop(0.35, col(249, 150, 52, 1, bs));
  g.addColorStop(0.72, col(214, 98, 26, 1, bs));
  g.addColorStop(1, col(156, 62, 18, 1, bs));
  ctx.fillStyle = g;
  ctx.fill();
  // 顶部高光条（顺着弯曲）
  ctx.strokeStyle = col(255, 228, 168, 0.64, bs);
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(L * 0.13, -hw * 0.55);
  ctx.quadraticCurveTo(L * 0.5, -hw * 0.45 + bd * 0.34, L * 0.85, -1.7 + bd * 0.9);
  ctx.stroke();
  // 胡萝卜圈纹（随弯曲偏移）
  ctx.strokeStyle = col(143, 58, 18, 0.42, bs);
  ctx.lineWidth = 0.7;
  for (let k = 0; k < 4; k += 1) {
    const yy = -hw * 0.34 + k * hw * 0.34;
    const x0 = L * (0.2 + k * 0.14);
    const off = bd * (0.16 + k * 0.17);
    ctx.beginPath();
    ctx.moveTo(x0, yy + off);
    ctx.quadraticCurveTo(x0 + L * 0.07, yy + off + 1.2, x0 + L * 0.15, yy + off + 0.4);
    ctx.stroke();
  }
  // 尖端暗点与一点亮
  ctx.fillStyle = col(120, 48, 16, 0.45, bs);
  ctx.beginPath();
  ctx.arc(L - 2.2, -0.6 + bd, 1.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(255, 214, 148, 0.55, bs);
  ctx.beginPath();
  ctx.arc(L * 0.42, -hw * 0.3 + bd * 0.25, 0.9, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function snRoundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/* ---- 搞怪五官小工具：双高光煤眼、白眼球、眨眼弧、小眉毛 ---- */

function snFaceEye(ctx, x, y, r, bs, hiX, hiY, shine) {
  if (r <= 0.2) return;
  ctx.save();
  ctx.fillStyle = col(8, 11, 17, 1, bs);
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.04, r * 0.97, 0.08, 0, TAU);
  ctx.fill();
  // 底边一点冷光，让黑眼睛有圆滚滚的体积
  ctx.strokeStyle = col(96, 124, 158, 0.32, bs);
  ctx.lineWidth = Math.max(0.5, r * 0.2);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.84, 0.55, 1.9);
  ctx.stroke();
  const hx = Number.isFinite(hiX) ? hiX : 0.3;
  const hy = Number.isFinite(hiY) ? hiY : -0.36;
  const sh = Number.isFinite(shine) ? shine : 1;
  // 主高光
  ctx.fillStyle = col(232, 244, 255, 0.96, bs);
  ctx.beginPath();
  ctx.arc(x + hx * r, y + hy * r, Math.max(0.65, r * 0.33 * sh), 0, TAU);
  ctx.fill();
  // 第二颗小高光
  ctx.fillStyle = col(255, 255, 255, 0.9, bs);
  ctx.beginPath();
  ctx.arc(x + hx * r - r * 0.4, y + hy * r + r * 0.44, Math.max(0.45, r * 0.145 * sh), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function snFaceEyeWide(ctx, x, y, rx, ry, bs, px, py, pr) {
  if (rx <= 0.25 || ry <= 0.25) return;
  ctx.save();
  const g = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.42, 1, x, y, ry * 1.25);
  g.addColorStop(0, col(251, 253, 255, 1, bs));
  g.addColorStop(0.72, col(234, 243, 252, 1, bs));
  g.addColorStop(1, col(182, 205, 227, 1, bs));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col(50, 74, 102, 0.55, bs);
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = col(9, 12, 18, 1, bs);
  ctx.beginPath();
  ctx.ellipse(x + px, y + py, pr * 1.03, pr * 0.98, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(236, 246, 255, 0.97, bs);
  ctx.beginPath();
  ctx.arc(x + px + pr * 0.32, y + py - pr * 0.4, Math.max(0.75, pr * 0.36), 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(255, 255, 255, 0.9, bs);
  ctx.beginPath();
  ctx.arc(x + px - pr * 0.36, y + py + pr * 0.36, Math.max(0.5, pr * 0.16), 0, TAU);
  ctx.fill();
  ctx.restore();
}

function snFaceClosed(ctx, x, y, r, bs, lash) {
  if (r <= 0.25) return;
  ctx.save();
  ctx.strokeStyle = col(14, 17, 25, 0.98, bs);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.8, r * 0.48);
  ctx.beginPath();
  ctx.arc(x, y + r * 0.5, r * 1.12, PI * 1.12, PI * 1.88);
  ctx.stroke();
  if (lash) {
    ctx.lineWidth = Math.max(1.1, r * 0.25);
    ctx.beginPath();
    ctx.moveTo(x + r * 0.92, y - r * 0.18);
    ctx.lineTo(x + r * 1.35, y - r * 0.55);
    ctx.moveTo(x + r * 0.82, y + r * 0.14);
    ctx.lineTo(x + r * 1.35, y + r * 0.08);
    ctx.stroke();
  }
  ctx.restore();
}

function snFaceBrow(ctx, x0, y0, cx, cy, x1, y1, thick, bs) {
  ctx.save();
  ctx.strokeStyle = col(22, 21, 29, 0.96, bs);
  ctx.lineCap = 'round';
  ctx.lineWidth = thick;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.stroke();
  ctx.strokeStyle = col(126, 134, 158, 0.24, bs);
  ctx.lineWidth = Math.max(0.5, thick * 0.26);
  ctx.beginPath();
  ctx.moveTo(x0 + 1.2, y0 - 0.9);
  ctx.quadraticCurveTo(cx, cy - 1, x1 - 1, y1 - 0.7);
  ctx.stroke();
  ctx.restore();
}

/** 4 种表情 + 双高光 + 雀斑腮红 + 歪胡萝卜；只在头球成型后调用。 */
function snDrawFace(ctx, H, cfg, time, b, tFace, bs, fx) {
  const hx = H.x;
  const hy = H.y;
  const mood = cfg.mood;
  const tEyes = snSpan(b, 0.72, 0.78);
  const tNose = snSpan(b, 0.76, 0.815);
  const tMouth = snSpan(b, 0.79, 0.845);
  const cheekA = snSpan(tFace, 0.15, 0.45);

  // 暖粉腮红 + 每侧 3 颗小雀斑
  if (cheekA > 0) {
    const bk = mood === 1 ? 1.18 : (mood === 2 ? 1.04 : 0.92);
    snGlow(ctx, hx - 17.0, hy + 8.1, 9.2, 5.6, 241, 130, 148, 0.32 * cheekA * bk, bs);
    snGlow(ctx, hx + 17.8, hy + 7.1, 8.8, 5.3, 241, 130, 148, 0.3 * cheekA * bk, bs);
    snGlow(ctx, hx - 17.0, hy + 8.3, 5.0, 3.1, 247, 140, 156, 0.24 * cheekA * bk, bs);
    snGlow(ctx, hx + 17.7, hy + 7.3, 4.8, 2.9, 247, 140, 156, 0.22 * cheekA * bk, bs);
    if (cheekA > 0.45) {
      const fa = snSpan(cheekA, 0.45, 1);
      ctx.fillStyle = col(164, 96, 70, 0.62, bs);
      const fr = [[-20.6, 5.6, 1.05], [-17.2, 7.3, 0.9], [-13.8, 5.2, 0.85],
        [13.9, 6.3, 0.9], [17.1, 5.0, 0.95], [20.5, 7.0, 0.85]];
      ctx.beginPath();
      for (let i = 0; i < fr.length; i += 1) {
        const px = hx + fr[i][0];
        const py = hy + fr[i][1];
        const rr = fr[i][2] * fa;
        if (rr <= 0.05) continue;
        ctx.moveTo(px + rr, py);
        ctx.arc(px, py, rr, 0, TAU);
      }
      ctx.fill();
    }
  }

  // 眉毛：跟着眼睛一起弹入；各表情形状不同
  if (tEyes > 0.001) {
    const se = snOutBack(Math.min(1, tEyes));
    const brow = (x0, y0, cx, cy, x1, y1, thick) => {
      const midx = (x0 + x1) * 0.5;
      const midy = (y0 + y1) * 0.5;
      const ss = Math.max(0.08, se);
      ctx.save();
      ctx.translate(hx + midx, hy + midy);
      ctx.scale(ss, ss);
      snFaceBrow(ctx, x0 - midx, y0 - midy, cx - midx, cy - midy, x1 - midx, y1 - midy, thick, bs);
      ctx.restore();
    };
    if (mood === 0) {
      brow(-16.2, -11.2, -10.8, -14.4, -4.9, -11.8, 2.3);
      brow(5.1, -12.2, 11.0, -14.8, 16.6, -11.4, 2.3);
    } else if (mood === 1) {
      brow(-16.0, -13.2, -10.6, -17.2, -4.6, -13.8, 2.4);
      brow(4.7, -11.2, 10.4, -13.2, 16.4, -10.2, 2.4);
    } else if (mood === 2) {
      brow(-16.2, -12.2, -10.8, -16.8, -5.0, -14.4, 2.4);
      brow(5.0, -12.4, 10.6, -12.3, 17.0, -9.3, 2.4);
    } else {
      brow(-17.2, -12.8, -11.4, -17.4, -4.8, -13.5, 2.5);
      brow(4.8, -13.7, 11.6, -17.8, 17.4, -12.5, 2.5);
    }
  }

  // 眼睛：闪烁 blink（约 4.2s 一次，0.11s）；cheer 时弯成开心月牙
  if (tEyes > 0.001) {
    const se = snOutBack(Math.min(1, tEyes));
    const blinkClock = (((time + 0.65) % 4.2) + 4.2) % 4.2;
    const blink = blinkClock < 0.11;
    const happy = fx.cheer > 0.08;
    if (happy) {
      snFaceClosed(ctx, hx - 10.2, hy - 4.4, 4.4 * se, bs, false);
      snFaceClosed(ctx, hx + 10.4, hy - 4.6, 4.4 * se, bs, false);
    } else if (mood === 2) {
      if (blink) {
        snFaceClosed(ctx, hx - 10.2, hy - 4.6, 4.1 * se, bs, false);
        snFaceClosed(ctx, hx + 10.4, hy - 5.0, 4.2 * se, bs, true);
      } else {
        snFaceEye(ctx, hx - 10.2, hy - 4.6, 4.15 * se, bs, 0.32, -0.36, 1.05);
        snFaceClosed(ctx, hx + 10.4, hy - 5.0, 4.3 * se, bs, true);
      }
    } else if (blink) {
      snFaceClosed(ctx, hx - 10.2, hy - 4.6, 4.0 * se, bs, false);
      snFaceClosed(ctx, hx + 10.4, hy - 4.8, 4.0 * se, bs, false);
    } else if (mood === 0) {
      snFaceEye(ctx, hx - 10.2, hy - 4.7, 3.75 * se, bs, 0.3, -0.37, 1);
      snFaceEye(ctx, hx + 10.4, hy - 5.0, 3.75 * se, bs, 0.3, -0.37, 1);
    } else if (mood === 1) {
      snFaceEye(ctx, hx - 9.5, hy - 4.4, 4.25 * se, bs, 0.36, -0.33, 1.04);
      snFaceEye(ctx, hx + 10.5, hy - 4.6, 3.85 * se, bs, -0.34, -0.34, 1.04);
    } else {
      snFaceEyeWide(ctx, hx - 10.5, hy - 4.7, 5.25 * se, 5.8 * se, bs, 0.85 * se, 0.35 * se, 3.45 * se);
      snFaceEyeWide(ctx, hx + 10.6, hy - 4.8, 5.25 * se, 5.8 * se, bs, -0.85 * se, 0.35 * se, 3.45 * se);
    }
  }

  // 歪胡萝卜：每个表情的角度、长度、弯度都略有不同
  if (tNose > 0.001) {
    if (mood === 0) snDrawNose(ctx, hx + 0.5, hy + 3.1, tNose, bs, 0.05, 27, 0);
    else if (mood === 1) snDrawNose(ctx, hx + 1.0, hy + 2.6, tNose, bs, 0.15, 29, 2.2);
    else if (mood === 2) snDrawNose(ctx, hx + 1.2, hy + 2.4, tNose, bs, -0.085, 26.5, -0.8);
    else snDrawNose(ctx, hx + 0.6, hy + 2.7, tNose, bs, 0.02, 26, 0);
  }

  // 嘴：0 七点微笑 / 1 张嘴吐舌 / 2 歪嘴眨眼笑 / 3 小 O 惊讶
  if (tMouth > 0.001) {
    const sm = snOutBack(Math.min(1, tMouth));
    const pop = (cx, cy, fn) => {
      const ss = Math.max(0.08, sm);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(ss, ss);
      ctx.translate(-cx, -cy);
      fn();
      ctx.restore();
    };
    if (mood === 0) {
      for (let i = 0; i < 7; i += 1) {
        const u = i / 6;
        const a = 0.38 + u * 2.38;
        const mx = hx + 1.0 + Math.cos(a) * 12.6;
        const my = hy + 8.8 + Math.sin(a) * 12.6;
        const local = snSpan(tMouth, i * 0.07, 0.42 + i * 0.07);
        if (local <= 0.001) continue;
        const rr = (1.55 + (i === 3 ? 0.35 : (i === 0 || i === 6 ? -0.15 : 0))) * snOutBack(local);
        snDrawCoal(ctx, mx, my, rr, bs, 80 + i);
      }
    } else if (mood === 1) {
      pop(hx + 1.5, hy + 15.5, () => {
        ctx.beginPath();
        ctx.moveTo(hx - 10.4, hy + 10.0);
        ctx.quadraticCurveTo(hx + 1.2, hy + 12.9, hx + 12.2, hy + 8.9);
        ctx.bezierCurveTo(hx + 12.8, hy + 17.2, hx + 7.2, hy + 22.7, hx + 1.6, hy + 22.8);
        ctx.bezierCurveTo(hx - 4.6, hy + 22.8, hx - 10.0, hy + 16.8, hx - 10.4, hy + 10.0);
        ctx.closePath();
        const mg = ctx.createLinearGradient(0, hy + 9, 0, hy + 23);
        mg.addColorStop(0, col(27, 12, 18, 1, bs));
        mg.addColorStop(0.6, col(49, 21, 30, 1, bs));
        mg.addColorStop(1, col(88, 32, 43, 1, bs));
        ctx.fillStyle = mg;
        ctx.fill();
        ctx.strokeStyle = col(114, 56, 54, 0.35, bs);
        ctx.lineWidth = 0.9;
        ctx.stroke();
        // 两颗小门牙
        for (let i = 0; i < 2; i += 1) {
          ctx.save();
          ctx.translate(hx + 0.2 + i * 4.35, hy + 13.5);
          ctx.rotate(i === 0 ? -0.06 : 0.08);
          ctx.fillStyle = col(250, 251, 246, 1, bs);
          snRoundRectPath(ctx, -1.95, -2.3, 3.9, 4.6, 1.25);
          ctx.fill();
          ctx.fillStyle = col(190, 201, 216, 0.45, bs);
          ctx.fillRect(-1.2, 1.4, 2.4, 0.7);
          ctx.restore();
        }
        // 歪着吐出来的粉红舌头
        ctx.save();
        ctx.translate(hx + 4.9, hy + 20.3);
        ctx.rotate(0.35);
        const tgr = ctx.createLinearGradient(0, -4.4, 0, 4.6);
        tgr.addColorStop(0, col(252, 148, 162, 1, bs));
        tgr.addColorStop(0.55, col(236, 107, 130, 1, bs));
        tgr.addColorStop(1, col(194, 69, 96, 1, bs));
        ctx.fillStyle = tgr;
        ctx.beginPath();
        ctx.ellipse(0, 0, 6.7, 4.4, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = col(168, 61, 86, 0.5, bs);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-0.2, -2.9);
        ctx.quadraticCurveTo(0.5, -0.2, 0.1, 2.3);
        ctx.stroke();
        ctx.fillStyle = col(255, 214, 218, 0.65, bs);
        ctx.beginPath();
        ctx.ellipse(-2.7, -1.9, 2.1, 1.1, -0.3, 0, TAU);
        ctx.fill();
        ctx.restore();
      });
    } else if (mood === 2) {
      pop(hx + 1.0, hy + 14.0, () => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = col(20, 16, 23, 0.98, bs);
        ctx.lineWidth = 2.35;
        ctx.beginPath();
        ctx.moveTo(hx - 9.6, hy + 12.4);
        ctx.quadraticCurveTo(hx + 0.4, hy + 20.3, hx + 10.4, hy + 10.9);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(hx + 10.0, hy + 11.1);
        ctx.lineTo(hx + 13.4, hy + 8.0);
        ctx.stroke();
        // 嘴角露一点小舌头
        ctx.save();
        ctx.translate(hx + 12.6, hy + 12.5);
        ctx.rotate(0.7);
        ctx.fillStyle = col(238, 108, 131, 1, bs);
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.5, 2.4, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = col(255, 206, 212, 0.55, bs);
        ctx.beginPath();
        ctx.ellipse(-1.0, -0.7, 1.2, 0.6, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        // 单颗小门牙
        ctx.save();
        ctx.translate(hx + 3.6, hy + 15.7);
        ctx.rotate(0.13);
        ctx.fillStyle = col(250, 252, 248, 1, bs);
        snRoundRectPath(ctx, -1.7, -0.4, 3.4, 3.9, 1.1);
        ctx.fill();
        ctx.restore();
        ctx.restore();
      });
    } else {
      pop(hx + 1.2, hy + 14.2, () => {
        ctx.beginPath();
        ctx.ellipse(hx + 1.2, hy + 14.2, 4.2, 5.3, 0, 0, TAU);
        const og = ctx.createRadialGradient(hx + 0.5, hy + 12.6, 0.5, hx + 1.2, hy + 15, 6);
        og.addColorStop(0, col(32, 13, 20, 1, bs));
        og.addColorStop(0.65, col(20, 10, 15, 1, bs));
        og.addColorStop(1, col(53, 20, 28, 1, bs));
        ctx.fillStyle = og;
        ctx.fill();
        ctx.strokeStyle = col(249, 222, 226, 0.18, bs);
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.fillStyle = col(112, 35, 46, 0.78, bs);
        ctx.beginPath();
        ctx.ellipse(hx + 1.2, hy + 16.4, 2.0, 1.7, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = col(240, 160, 172, 0.35, bs);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(hx + 1.2, hy + 14.2, 3.4, 0.5, 1.4);
        ctx.stroke();
      });
    }
  }
}

const SN_ARM_LEFT = [
  [[309, -115], [293, -118], [276, -127], [260, -143], [251, -158]],
  [[276, -127], [268, -146]],
  [[293, -118], [296, -102]],
  [[260, -143], [245, -141]],
];
const SN_ARM_RIGHT = [
  [[369, -113], [390, -118], [408, -131], [419, -153], [422, -174]],
  [[408, -131], [416, -150]],
  [[390, -118], [386, -99]],
  [[419, -153], [437, -153]],
];

function snDrawTwig(ctx, pts, frac, w0, w1, bs) {
  if (frac <= 0.001) return;
  let total = 0;
  const lens = [];
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(d);
    total += d;
  }
  let remain = total * Math.min(1, frac);
  let done = 0;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length && remain > 0.001; i += 1) {
    const len = lens[i - 1];
    const part = Math.min(len, remain);
    const f0 = done / total;
    const f1 = (done + part) / total;
    const ax = pts[i - 1][0];
    const ay = pts[i - 1][1];
    const bx = ax + (pts[i][0] - ax) * (part / len);
    const by = ay + (pts[i][1] - ay) * (part / len);
    const w = w0 + (w1 - w0) * ((f0 + f1) * 0.5);
    ctx.strokeStyle = col(48, 32, 24, 1, bs);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.strokeStyle = col(104, 74, 50, 0.6, bs);
    ctx.lineWidth = Math.max(0.55, w * 0.3);
    ctx.beginPath();
    ctx.moveTo(ax - 0.35, ay - 0.65);
    ctx.lineTo(bx - 0.35, by - 0.65);
    ctx.stroke();
    remain -= part;
    done += part;
  }
  ctx.restore();
}

function snDrawSnowLine(ctx, pts, frac, off, bs) {
  if (frac <= 0.001) return;
  let total = 0;
  const lens = [];
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(d);
    total += d;
  }
  let remain = total * Math.min(1, frac);
  let started = false;
  ctx.save();
  ctx.strokeStyle = col(226, 242, 255, 0.74, bs);
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 1; i < pts.length && remain > 0.001; i += 1) {
    const len = lens[i - 1];
    const part = Math.min(len, remain);
    const ax = pts[i - 1][0];
    const ay = pts[i - 1][1] + off;
    const bx = ax + (pts[i][0] - ax) * (part / len);
    const by = ay + (pts[i][1] - pts[i - 1][1]) * (part / len);
    if (!started) {
      ctx.moveTo(ax, ay);
      started = true;
    }
    ctx.lineTo(bx, by);
    remain -= part;
  }
  ctx.stroke();
  ctx.restore();
}

function snDrawArms(ctx, baseY, tArm, bs, time, fx) {
  if (tArm <= 0.001) return;
  const sets = [SN_ARM_LEFT, SN_ARM_RIGHT];
  const grow = snOutCubic(tArm);
  const fm = snOutCubic(snSpan(tArm, 0, 0.68));
  const f1 = snOutCubic(snSpan(tArm, 0.25, 0.82));
  const f2 = snOutCubic(snSpan(tArm, 0.16, 0.72));
  const f3 = snOutCubic(snSpan(tArm, 0.55, 1));
  for (let s = 0; s < 2; s += 1) {
    const arr = sets[s].map((seg) => seg.map((p) => [p[0], baseY + p[1]]));
    ctx.save();
    // 右手像在打招呼：绕肩根轻轻招动（cheer 时更欢）；左手只很小幅度晃
    if (s === 1) {
      const wave = grow * (0.085 * Math.sin(time * 2.4 + 0.4)
        + (fx ? fx.cheer * 0.15 * Math.sin(time * 17) : 0));
      ctx.translate(369, baseY - 113);
      ctx.rotate(wave);
      ctx.translate(-369, -(baseY - 113));
    } else {
      const wave = grow * 0.03 * Math.sin(time * 1.7 + 1.2);
      ctx.translate(309, baseY - 115);
      ctx.rotate(wave);
      ctx.translate(-309, -(baseY - 115));
    }
    snDrawTwig(ctx, arr[0], fm, 3.8, 1.4, bs);
    snDrawTwig(ctx, arr[1], f1, 2.3, 1.0, bs);
    snDrawTwig(ctx, arr[2], f2, 2.1, 0.9, bs);
    snDrawTwig(ctx, arr[3], f3, 2.4, 1.0, bs);
    snDrawSnowLine(ctx, arr[0], snSpan(fm, 0.12, 1), -1.25, bs);
    ctx.restore();
  }
}

/** 围巾调色板：由 scarfR/G/B 推导暗部、亮部、褶缝、罗纹与流苏色；极端深/浅色自动调整对比。 */
function snScarfPalette(r, g, b) {
  const cl = (v) => (v < 0 ? 0 : (v > 255 ? 255 : v));
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const lift = L < 0.34 ? (0.34 - L) / 0.34 : 0;
  const pale = L > 0.8;
  const warm = [255, 238, 218];
  const tone = (k, hi) => {
    let R = cl(r * k);
    let G = cl(g * k);
    let B = cl(b * k);
    if (lift > 0 && hi) {
      const a = Math.min(0.6, lift * hi * 0.5);
      R += (warm[0] - R) * a;
      G += (warm[1] - G) * a;
      B += (warm[2] - B) * a;
    }
    return [R, G, B];
  };
  const mix = (t) => [r + (warm[0] - r) * t, g + (warm[1] - g) * t, b + (warm[2] - b) * t];
  return {
    band: [tone(0.5, 0), tone(0.79, 0), tone(1, 0), tone(1.24, 0.8), tone(0.86, 0)],
    tail: [tone(0.64, 0), tone(0.87, 0), tone(1.06, 0.2), tone(1.26, 0.9), tone(0.86, 0)],
    rib: pale ? tone(0.78, 0) : mix(0.64),
    ribSoft: pale ? tone(0.72, 0) : mix(0.58),
    knit: pale ? tone(0.7, 0) : mix(0.56),
    hi: pale ? tone(0.7, 0) : mix(0.7),
    foldLight: pale ? tone(0.62, 0) : mix(0.62),
    foldDark: lift > 0.3 ? mix(0.24) : tone(0.5, 0),
    fringe: tone(0.8, 0.25),
  };
}

function snScarfBand(ctx, cx, yTop, rx, sag, th, dark, bs, pal) {
  ctx.beginPath();
  ctx.moveTo(cx - rx, yTop);
  ctx.bezierCurveTo(cx - rx * 0.45, yTop + sag, cx + rx * 0.42, yTop + sag, cx + rx, yTop - 0.6);
  ctx.bezierCurveTo(cx + rx + 2.0, yTop + th * 0.45, cx + rx + 1.2, yTop + th, cx + rx - 1.6, yTop + th);
  ctx.bezierCurveTo(cx + rx * 0.44, yTop + sag + th * 0.98, cx - rx * 0.44, yTop + sag + th * 0.98, cx - rx + 1.6, yTop + th);
  ctx.bezierCurveTo(cx - rx - 1.2, yTop + th, cx - rx - 2.0, yTop + th * 0.45, cx - rx, yTop - 0.2);
  ctx.closePath();
  const g = ctx.createLinearGradient(cx - rx, 0, cx + rx, 0);
  const k = dark ? 0.82 : 1;
  const bandStops = [0, 0.28, 0.55, 0.8, 1];
  for (let s = 0; s < 5; s += 1) {
    const c = pal.band[s];
    g.addColorStop(bandStops[s], col(c[0] * k, c[1] * k, c[2] * k, 1, bs));
  }
  ctx.fillStyle = g;
  ctx.fill();
  // 针织罗纹：几道极淡的斜纹
  ctx.save();
  let pc = pal.rib;
  ctx.strokeStyle = col(pc[0], pc[1], pc[2], dark ? 0.1 : 0.16, bs);
  ctx.lineWidth = 0.8;
  for (let k2 = 0; k2 < 5; k2 += 1) {
    const xx = cx - rx * 0.68 + k2 * rx * 0.33;
    ctx.beginPath();
    ctx.moveTo(xx, yTop + 2.2 + sag * 0.35);
    ctx.quadraticCurveTo(xx + 1.2, yTop + th * 0.45, xx + 0.4, yTop + th - 1.8);
    ctx.stroke();
  }
  // 折缝暗线
  pc = pal.foldDark;
  ctx.strokeStyle = col(pc[0], pc[1], pc[2], 0.3, bs);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - rx * 0.72, yTop + th * 0.5 + sag * 0.46);
  ctx.quadraticCurveTo(cx, yTop + th * 0.55 + sag * 0.98, cx + rx * 0.72, yTop + th * 0.5 + sag * 0.42);
  ctx.stroke();
  // 右上亮边
  pc = pal.hi;
  ctx.strokeStyle = col(pc[0], pc[1], pc[2], dark ? 0.22 : 0.34, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx + rx * 0.12, yTop + 1.9 + sag * 0.82);
  ctx.quadraticCurveTo(cx + rx * 0.58, yTop + 1.6 + sag * 0.55, cx + rx * 0.9, yTop + 0.9);
  ctx.stroke();
  // 细罗纹：沿围巾下缘排开的小 V 形针织纹
  pc = pal.ribSoft;
  ctx.strokeStyle = col(pc[0], pc[1], pc[2], dark ? 0.11 : 0.17, bs);
  ctx.lineWidth = 0.7;
  for (let k3 = 0; k3 < 11; k3 += 1) {
    const u = (k3 + 0.5) / 11;
    const xx = cx - rx * 0.86 + rx * 1.72 * u;
    const arc = Math.sin(PI * Math.min(1, Math.max(0, u))) * sag;
    const yy = yTop + th * 0.68 + arc * 0.82;
    ctx.beginPath();
    ctx.moveTo(xx - 1.6, yy - 1.5);
    ctx.lineTo(xx, yy + 1.3);
    ctx.lineTo(xx + 1.6, yy - 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function snScarfWrap(ctx, cx, baseY, tIn, bs, pal) {
  if (tIn <= 0.001) return;
  const e = snOutCubic(tIn);
  ctx.save();
  ctx.translate(cx, baseY - 131);
  ctx.scale(0.25 + 0.75 * e, 0.6 + 0.4 * e);
  ctx.translate(-cx, -(baseY - 131));
  snScarfBand(ctx, cx, baseY - 136, 29.6, 6.4, 8.4, true, bs, pal);
  snScarfBand(ctx, cx, baseY - 141, 28, 5.2, 9.2, false, bs, pal);
  ctx.restore();
}

function snScarfTail(ctx, cx, baseY, time, phase, wind, t, bs, push, pal) {
  if (t <= 0.001) return;
  const e = snOutCubic(t);
  const swayK = 0.7 + Math.min(Math.abs(wind), 100) / 120;
  const sway = (1.7 * Math.sin(time * 1.5 + phase * 0.9 + 0.5) + 0.85 * Math.sin(time * 2.3 + phase * 0.5 + 1.2)) * swayK
    + (push || 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - 66, baseY - 128, 94, 82 * e + 2);
  ctx.clip();

  const drawRibbon = (x0, dxEnd, len, w0, w1, shade, N) => {
    const xs = [];
    const ys = [];
    const ws = [];
    for (let i = 0; i <= N; i += 1) {
      const u = i / N;
      const yy = baseY - 127 + len * u;
      const wave = Math.sin(u * 3.4 + 0.4) * 2.2;
      const sw = Math.pow(u, 1.35) * sway;
      xs.push(x0 + dxEnd * u + wave + sw * (shade ? 0.82 : 1));
      ys.push(yy);
      ws.push(w0 + (w1 - w0) * u + Math.sin(u * PI) * 1.1);
    }
    ctx.beginPath();
    ctx.moveTo(xs[0] + ws[0] * 0.5, ys[0]);
    for (let i = 1; i <= N; i += 1) ctx.lineTo(xs[i] + ws[i] * 0.5, ys[i]);
    ctx.quadraticCurveTo(xs[N], ys[N] + ws[N] * 0.55, xs[N] - ws[N] * 0.5, ys[N]);
    for (let i = N - 1; i >= 0; i -= 1) ctx.lineTo(xs[i] - ws[i] * 0.5, ys[i]);
    ctx.quadraticCurveTo(xs[0], ys[0] + ws[0] * 0.3, xs[0] + ws[0] * 0.5, ys[0]);
    ctx.closePath();
    const g = ctx.createLinearGradient(xs[N] - 9, 0, xs[N] + 9, 0);
    const k = shade ? 0.76 : 1;
    const tailStops = [0, 0.3, 0.62, 0.86, 1];
    for (let s = 0; s < 5; s += 1) {
      const c = pal.tail[s];
      g.addColorStop(tailStops[s], col(c[0] * k, c[1] * k, c[2] * k, 1, bs));
    }
    ctx.fillStyle = g;
    ctx.fill();

    if (!shade) {
      // 织物褶皱：中间一道暗折，右侧一道亮折
      let pc = pal.foldDark;
      ctx.strokeStyle = col(pc[0], pc[1], pc[2], 0.3, bs);
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 1; i < N; i += 1) {
        const px = xs[i] + ws[i] * 0.06;
        if (i === 1) ctx.moveTo(px, ys[i]);
        else ctx.lineTo(px, ys[i]);
      }
      ctx.stroke();
      pc = pal.foldLight;
      ctx.strokeStyle = col(pc[0], pc[1], pc[2], 0.3, bs);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 1; i < N; i += 1) {
        const px = xs[i] + ws[i] * 0.3;
        if (i === 1) ctx.moveTo(px, ys[i]);
        else ctx.lineTo(px, ys[i]);
      }
      ctx.stroke();
      // 针织横纹
      pc = pal.knit;
      ctx.strokeStyle = col(pc[0], pc[1], pc[2], 0.15, bs);
      ctx.lineWidth = 0.8;
      for (let j = 1; j <= 7; j += 1) {
        const i = Math.round((j / 8) * N);
        const px = xs[i];
        const py = ys[i];
        const ww = ws[i];
        ctx.beginPath();
        ctx.moveTo(px - ww * 0.36, py - 0.7);
        ctx.quadraticCurveTo(px, py + 1.2, px + ww * 0.36, py - 0.7);
        ctx.stroke();
      }
      // 中间一道细麻花（之字针织纹）
      ctx.strokeStyle = col(pc[0], pc[1], pc[2], 0.16, bs);
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let i = 1; i < N; i += 1) {
        const px = xs[i] + (i % 2 === 0 ? 1 : -1) * ws[i] * 0.13;
        if (i === 1) ctx.moveTo(px, ys[i]);
        else ctx.lineTo(px, ys[i]);
      }
      ctx.stroke();
      // 流苏
      const ex = xs[N];
      const ey = ys[N];
      const ew = ws[N];
      pc = pal.fringe;
      ctx.strokeStyle = col(pc[0], pc[1], pc[2], 1, bs);
      ctx.lineWidth = 1.55;
      for (let f = 0; f < 5; f += 1) {
        const fx = ex - ew * 0.4 + (ew * 0.8) * (f / 4);
        const fl = 7.5 + 2.3 * h01(f, 5, 3.3) + (shade ? 0 : 0);
        const bend = sway * 0.5 + (f - 2) * 0.3;
        ctx.beginPath();
        ctx.moveTo(fx, ey + 0.6);
        ctx.quadraticCurveTo(fx + bend * 0.45, ey + fl * 0.55, fx + bend, ey + fl);
        ctx.stroke();
      }
    }
  };

  // 后面短一些、暗一些的一条飘带尾巴（藏在主飘带左后侧，不挡中球纽扣）
  drawRibbon(cx - 19, -8, 34, 12.0, 10.0, true, 6);
  // 主飘带
  drawRibbon(cx - 14, -9, 57, 14.6, 12.4, false, 8);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 6 款可换色帽子：礼帽 / 针织帽 / 圣诞帽 / 护耳帽 / 水桶 / 巫师尖帽        */
/* ------------------------------------------------------------------ */

function snHatSnowDust(ctx, n, seed, x0, x1, y0, y1, bs, maxR) {
  ctx.fillStyle = col(243, 250, 255, 0.8, bs);
  ctx.beginPath();
  for (let i = 0; i < n; i += 1) {
    const px = x0 + (x1 - x0) * h01(i, 1, seed);
    const py = y0 + (y1 - y0) * h01(i, 2, seed);
    const rr = maxR * (0.35 + 0.65 * h01(i, 3, seed));
    ctx.moveTo(px + rr, py);
    ctx.arc(px, py, rr, 0, TAU);
  }
  ctx.fill();
}

function snHatFluffBall(ctx, x, y, R, r, g, b, bs) {
  ctx.save();
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * TAU + 0.3;
    ctx.fillStyle = col(r * 0.93, g * 0.93, b * 0.93, 1, bs);
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * R * 0.7, y + Math.sin(a) * R * 0.7, R * 0.45, 0, TAU);
    ctx.fill();
  }
  const gd = ctx.createRadialGradient(x - R * 0.3, y - R * 0.38, 1, x, y, R * 1.05);
  gd.addColorStop(0, col(255, 253, 246, 1, bs));
  gd.addColorStop(0.5, col(r, g, b, 1, bs));
  gd.addColorStop(1, col(r * 0.72, g * 0.72, b * 0.72, 1, bs));
  ctx.fillStyle = gd;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.93, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(255, 255, 255, 0.7, bs);
  ctx.beginPath();
  ctx.ellipse(x - R * 0.3, y - R * 0.35, R * 0.32, R * 0.2, -0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const SN_HAT_TILT = [0.085, -0.06, 0.06, 0.03, -0.13, 0.1];

/** 所有帽子共用同一套掉落/弹入节奏（tHat 0.92–1.0），按款式加不同俏皮斜度。 */
function snDrawHat(ctx, cx, hy, tHat, bs, cfg) {
  if (tHat <= 0.001) return;
  const type = Math.max(0, Math.min(5, Math.round(cfg.hatType)));
  const e = snOutCubic(tHat);
  const s = 0.6 + 0.4 * e + (tHat > 0.7 ? 0.025 * Math.sin(((tHat - 0.7) / 0.3) * PI) : 0);
  const hr = cfg.hatR;
  const hg = cfg.hatG;
  const hb = cfg.hatB;
  ctx.save();
  ctx.translate(cx, hy - 28);
  ctx.rotate(SN_HAT_TILT[type] + (1 - e) * -0.16);
  ctx.translate(0, -(1 - e) * 30);
  ctx.scale(s, s);
  if (type === 0) snHatClassic(ctx, bs, hr, hg, hb);
  else if (type === 1) snHatBeanie(ctx, bs, hr, hg, hb);
  else if (type === 2) snHatSanta(ctx, bs, hr, hg, hb);
  else if (type === 3) snHatUshanka(ctx, bs, hr, hg, hb);
  else if (type === 4) snHatBucket(ctx, bs, hr, hg, hb);
  else snHatWizard(ctx, bs, hr, hg, hb);
  ctx.restore();
}

function snHatClassic(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  const W = (t, a) => col(hr + (255 - hr) * t, hg + (255 - hg) * t, hb + (255 - hb) * t, a === undefined ? 1 : a, bs);
  // 宽帽檐
  let g = ctx.createLinearGradient(-45, -8, 45, 9);
  g.addColorStop(0, C(0.36));
  g.addColorStop(0.5, C(0.58));
  g.addColorStop(0.82, C(0.98));
  g.addColorStop(1, C(0.62));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 45, 10.4, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = W(0.45, 0.44);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(0, 0.4, 44.2, 9.9, 0, PI * 1.04, PI * 1.93);
  ctx.stroke();
  // 帽筒
  ctx.beginPath();
  ctx.moveTo(-27, -3);
  ctx.bezierCurveTo(-29, -12, -30, -27, -30, -35);
  ctx.bezierCurveTo(-30, -43.5, 30, -43.5, 30, -35);
  ctx.bezierCurveTo(30, -27, 29, -12, 27, -3);
  ctx.bezierCurveTo(12, 1.5, -12, 1.5, -27, -3);
  ctx.closePath();
  g = ctx.createLinearGradient(-30, 0, 30, -12);
  g.addColorStop(0, C(0.38));
  g.addColorStop(0.46, C(0.62));
  g.addColorStop(0.8, C(0.98));
  g.addColorStop(1, C(0.66));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = col(235, 238, 246, 0.1, bs);
  for (let k = 0; k < 22; k += 1) ctx.fillRect(-24 + h01(k, 21, 3.7) * 48, -8 - h01(k, 22, 3.7) * 25, 0.8, 0.8);
  ctx.strokeStyle = C(0.3, 0.35);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-9, -5.5);
  ctx.quadraticCurveTo(-9.6, -18, -9.2, -30);
  ctx.moveTo(9.5, -5.5);
  ctx.quadraticCurveTo(9, -18, 9.2, -30);
  ctx.stroke();
  // 帽顶
  ctx.beginPath();
  ctx.ellipse(0, -36.5, 29.5, 8.2, 0, 0, TAU);
  g = ctx.createLinearGradient(-26, -42, 28, -30);
  g.addColorStop(0, C(0.48));
  g.addColorStop(0.58, C(0.8));
  g.addColorStop(1, C(1.05));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = W(0.5, 0.38);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(28.4, -8);
  ctx.quadraticCurveTo(29.5, -22, 29.3, -34);
  ctx.stroke();
  // 深色帽带 + 金色小扣
  ctx.beginPath();
  ctx.moveTo(-28.7, -15.5);
  ctx.quadraticCurveTo(0, -11.2, 28.7, -15.5);
  ctx.lineTo(28.1, -24.2);
  ctx.quadraticCurveTo(0, -19.8, -28.1, -24.2);
  ctx.closePath();
  const bg = ctx.createLinearGradient(-28, 0, 28, 0);
  bg.addColorStop(0, col(20, 24, 36, 1, bs));
  bg.addColorStop(0.45, col(43, 50, 70, 1, bs));
  bg.addColorStop(0.78, col(63, 74, 98, 1, bs));
  bg.addColorStop(1, col(28, 34, 51, 1, bs));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = col(183, 201, 225, 0.24, bs);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-5, -16.4);
  ctx.quadraticCurveTo(13, -15.1, 26.5, -17.2);
  ctx.stroke();
  ctx.save();
  ctx.translate(14.2, -19.3);
  ctx.rotate(0.04);
  ctx.fillStyle = col(44, 37, 24, 0.9, bs);
  snRoundRectPath(ctx, -4.6, -5.1, 9.2, 10.2, 1.5);
  ctx.fill();
  const gg = ctx.createLinearGradient(-4, -4, 4, 4);
  gg.addColorStop(0, col(255, 235, 158, 1, bs));
  gg.addColorStop(0.5, col(236, 190, 88, 1, bs));
  gg.addColorStop(1, col(160, 114, 40, 1, bs));
  ctx.fillStyle = gg;
  snRoundRectPath(ctx, -3.4, -3.9, 6.8, 7.8, 1.2);
  ctx.fill();
  ctx.fillStyle = col(72, 48, 22, 0.8, bs);
  snRoundRectPath(ctx, -1.6, -1.6, 3.2, 3.2, 0.8);
  ctx.fill();
  ctx.fillStyle = col(255, 246, 198, 0.85, bs);
  ctx.fillRect(-2.6, -3.0, 1.2, 1.2);
  ctx.restore();
  // 帽顶积雪
  ctx.beginPath();
  ctx.moveTo(-28.6, -39.4);
  ctx.bezierCurveTo(-28.2, -44.6, -21, -46.8, -15, -45.2);
  ctx.bezierCurveTo(-9, -48.8, 0, -49.3, 6, -46.1);
  ctx.bezierCurveTo(13, -48.2, 22, -46.3, 25.5, -42.5);
  ctx.bezierCurveTo(29.2, -42.2, 30.2, -39.8, 28.2, -36.4);
  ctx.bezierCurveTo(15, -30.2, -12, -30.6, -28.2, -37.2);
  ctx.closePath();
  const sg = ctx.createLinearGradient(0, -49.5, 0, -32);
  sg.addColorStop(0, col(252, 254, 255, 1, bs));
  sg.addColorStop(0.5, col(230, 242, 252, 1, bs));
  sg.addColorStop(1, col(163, 194, 223, 1, bs));
  ctx.fillStyle = sg;
  ctx.fill();
  ctx.fillStyle = col(255, 255, 255, 0.55, bs);
  ctx.beginPath();
  ctx.ellipse(7, -44.6, 12.5, 2.5, -0.12, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col(80, 114, 148, 0.42, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-27, -36.6);
  ctx.quadraticCurveTo(-2, -29.4, 27.2, -35.8);
  ctx.stroke();
  // 帽檐上的落雪
  ctx.fillStyle = col(241, 249, 255, 0.95, bs);
  ctx.beginPath();
  ctx.ellipse(-31, -3.4, 9.8, 3, -0.16, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(31, -5.7, 8.2, 2.5, 0.14, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(39.5, -1.2, 3.3, 2.6, 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(184, 211, 236, 0.75, bs);
  ctx.beginPath();
  ctx.ellipse(-32, -2.1, 8.4, 1.5, -0.12, 0, TAU);
  ctx.fill();
}

function snHatBeanie(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  const cream = (k, a) => col(245 * k, 237 * k, 221 * k, a === undefined ? 1 : a, bs);
  const domePath = () => {
    ctx.beginPath();
    ctx.moveTo(-30, -7);
    ctx.bezierCurveTo(-34, -18, -28, -30, -11, -34.5);
    ctx.bezierCurveTo(5, -38.5, 24, -33, 29, -19);
    ctx.bezierCurveTo(31, -15, 31, -10, 30, -7);
    ctx.closePath();
  };
  // 软乎乎的圆顶帽身
  domePath();
  let g = ctx.createLinearGradient(-30, -12, 28, -32);
  g.addColorStop(0, C(0.48));
  g.addColorStop(0.34, C(0.72));
  g.addColorStop(0.68, C(0.98));
  g.addColorStop(1, C(1.06));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  domePath();
  ctx.clip();
  snGlow(ctx, -8, -26, 18, 13, 255, 255, 255, 0.22, bs);
  snGlow(ctx, 24, -10, 13, 15, 20, 16, 28, 0.22, bs);
  for (let i = 0; i < 17; i += 1) {
    const xx = -30 + i * 3.65;
    const ratio = Math.max(0, 1 - (xx * xx) / (32 * 32));
    const topY = -9 - 26.2 * Math.sqrt(ratio);
    ctx.strokeStyle = i % 2 === 0 ? C(0.34, 0.22) : col(255, 248, 245, 0.13, bs);
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(xx, -6);
    ctx.quadraticCurveTo(xx * 0.92, (topY - 6) * 0.5, xx * 0.7, topY + 2.4);
    ctx.stroke();
  }
  ctx.strokeStyle = col(255, 245, 236, 0.25, bs);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const yy = -11 - i * 2.8;
    const xx = i % 2 === 0 ? -2.2 : 2.2;
    if (i === 0) ctx.moveTo(xx, yy);
    else ctx.lineTo(xx, yy);
  }
  ctx.stroke();
  ctx.restore();
  // 粗罗纹翻折帽檐（奶油色）
  const cuffPath = () => {
    ctx.beginPath();
    ctx.moveTo(-30.5, -8.2);
    ctx.quadraticCurveTo(0, -12.4, 30.5, -8.2);
    ctx.quadraticCurveTo(34.5, -2.0, 30.5, 3.6);
    ctx.quadraticCurveTo(0, 8.8, -30.5, 3.6);
    ctx.quadraticCurveTo(-34.5, -2.0, -30.5, -8.2);
    ctx.closePath();
  };
  cuffPath();
  g = ctx.createLinearGradient(-32, -9, 32, 7);
  g.addColorStop(0, cream(0.72));
  g.addColorStop(0.28, cream(0.93));
  g.addColorStop(0.58, cream(1.03));
  g.addColorStop(0.84, cream(0.96));
  g.addColorStop(1, cream(0.78));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  cuffPath();
  ctx.clip();
  for (let i = 0; i < 17; i += 1) {
    const xx = -29 + i * 3.6;
    const t = xx / 30.5;
    const topY = -10.3 + 2.1 * t * t;
    const botY = 6.2 - 2.7 * t * t;
    ctx.strokeStyle = i % 2 === 0 ? col(146, 115, 84, 0.24, bs) : col(255, 252, 244, 0.3, bs);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(xx, topY + 1.2);
    ctx.quadraticCurveTo(xx + 0.9 * t, (topY + botY) * 0.5, xx, botY - 1.0);
    ctx.stroke();
  }
  ctx.strokeStyle = col(117, 91, 66, 0.3, bs);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-29, 2.5);
  ctx.quadraticCurveTo(0, 7.4, 29, 2.5);
  ctx.stroke();
  ctx.strokeStyle = col(255, 253, 244, 0.45, bs);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-18, -9.4);
  ctx.quadraticCurveTo(2, -11.6, 22, -9.1);
  ctx.stroke();
  ctx.restore();
  // 顶部大绒球（奶油白带一点帽色）
  const pr = 250 - (250 - hr) * 0.18;
  const pg = 242 - (242 - hg) * 0.18;
  const pb = 228 - (228 - hb) * 0.18;
  const px = 6.5;
  const py = -42.5;
  const R = 10.2;
  for (let k = 0; k < 9; k += 1) {
    const a = (k / 9) * TAU + 0.2;
    ctx.fillStyle = col(pr * 0.94, pg * 0.94, pb * 0.94, 1, bs);
    ctx.beginPath();
    ctx.arc(px + Math.cos(a) * R * 0.74, py + Math.sin(a) * R * 0.72, R * 0.4, 0, TAU);
    ctx.fill();
  }
  const pgr = ctx.createRadialGradient(px - 3.2, py - 4.0, 1, px, py, R * 1.08);
  pgr.addColorStop(0, col(255, 253, 246, 1, bs));
  pgr.addColorStop(0.45, col(pr, pg, pb, 1, bs));
  pgr.addColorStop(1, col(pr * 0.72, pg * 0.72, pb * 0.72, 1, bs));
  ctx.fillStyle = pgr;
  ctx.beginPath();
  ctx.arc(px, py, R * 0.93, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col(hr, hg, hb, 0.3, bs);
  ctx.lineWidth = 0.8;
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k += 1) {
    ctx.beginPath();
    ctx.arc(px, py, R * (0.35 + k * 0.14), 0.4 + k * 0.6, 1.7 + k * 0.6);
    ctx.stroke();
  }
  ctx.fillStyle = col(255, 255, 255, 0.75, bs);
  ctx.beginPath();
  ctx.ellipse(px - 3.0, py - 3.6, 3.6, 2.2, -0.5, 0, TAU);
  ctx.fill();
  snHatSnowDust(ctx, 8, 4.3, -22, 23, -34, -16, bs, 1.15);
  ctx.fillStyle = col(246, 251, 255, 0.86, bs);
  ctx.beginPath();
  ctx.ellipse(-22.5, -9.8, 5.2, 1.7, -0.18, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(20.4, -10.6, 4.3, 1.5, 0.15, 0, TAU);
  ctx.fill();
}

function snHatSanta(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  const conePath = () => {
    ctx.beginPath();
    ctx.moveTo(-25, -4);
    ctx.bezierCurveTo(-23, -20, -5, -39, 11, -49);
    ctx.bezierCurveTo(18, -53, 29, -52, 33, -46);
    ctx.bezierCurveTo(36, -41, 31, -36, 25, -36);
    ctx.bezierCurveTo(23, -36, 21, -32, 20, -28);
    ctx.bezierCurveTo(18, -19, 21, -10, 24, -4);
    ctx.closePath();
  };
  conePath();
  let g = ctx.createLinearGradient(-26, -8, 26, -48);
  g.addColorStop(0, C(0.5));
  g.addColorStop(0.4, C(0.74));
  g.addColorStop(0.8, C(1.02));
  g.addColorStop(1, C(0.8));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  conePath();
  ctx.clip();
  snGlow(ctx, 8, -30, 14, 16, 255, 255, 255, 0.2, bs);
  snGlow(ctx, -10, -10, 14, 12, 20, 15, 24, 0.2, bs);
  ctx.strokeStyle = C(0.36, 0.35);
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(2, -7);
  ctx.quadraticCurveTo(12, -25, 24, -42);
  ctx.stroke();
  ctx.strokeStyle = col(255, 242, 236, 0.22, bs);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-9, -16);
  ctx.quadraticCurveTo(-1, -34, 14, -46);
  ctx.stroke();
  ctx.restore();
  // 奶油白毛绒帽檐（一团团叠起来的绒球边）
  ctx.beginPath();
  for (let i = 0; i < 11; i += 1) {
    const xx = -27 + i * 5.4;
    const yy = -1.0 + (i % 2 === 0 ? -1.4 : 1.6) + 1.2 * Math.sin(i * 1.4);
    const rr = 6.7 + (i % 3 === 0 ? 1.2 : 0);
    ctx.moveTo(xx + rr, yy);
    ctx.arc(xx, yy, rr, 0, TAU);
  }
  for (let i = 0; i < 8; i += 1) {
    const xx = -23 + i * 6.2;
    const yy = 2.1 + (i % 2 === 0 ? 1.1 : -0.4);
    const rr = 5.4;
    ctx.moveTo(xx + rr, yy);
    ctx.arc(xx, yy, rr, 0, TAU);
  }
  const cg = ctx.createLinearGradient(0, -9, 0, 9);
  cg.addColorStop(0, col(255, 252, 242, 1, bs));
  cg.addColorStop(0.45, col(246, 238, 224, 1, bs));
  cg.addColorStop(1, col(196, 181, 164, 1, bs));
  ctx.fillStyle = cg;
  ctx.fill();
  snGlow(ctx, 0, 7.5, 28, 3.5, 135, 116, 96, 0.28, bs);
  // 帽尖大绒球
  snHatFluffBall(ctx, 32.5, -47.0, 8.4, 250, 243, 230, bs);
  // 冬青叶 + 红果
  ctx.save();
  ctx.translate(-17.5, -7.8);
  ctx.fillStyle = col(48, 108, 64, 1, bs);
  ctx.save();
  ctx.rotate(-0.75);
  ctx.beginPath();
  ctx.ellipse(-2.5, 0, 5.6, 2.4, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.rotate(0.55);
  ctx.beginPath();
  ctx.ellipse(2.8, -1.2, 5.8, 2.5, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = col(132, 184, 132, 0.5, bs);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-7, -1);
  ctx.lineTo(0.5, 0.2);
  ctx.stroke();
  ctx.fillStyle = col(216, 52, 58, 1, bs);
  ctx.beginPath();
  ctx.arc(-0.4, 1.2, 1.8, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(2.5, 2.1, 1.6, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.9, 3.8, 1.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(255, 186, 176, 0.7, bs);
  ctx.beginPath();
  ctx.arc(-0.9, 0.45, 0.55, 0, TAU);
  ctx.fill();
  ctx.restore();
  snHatSnowDust(ctx, 7, 7.9, -14, 24, -42, -12, bs, 1.05);
}

function snHatUshanka(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  // 圆顶布帽
  ctx.beginPath();
  ctx.moveTo(-29, -3);
  ctx.bezierCurveTo(-31, -19, -18, -33, 0, -33);
  ctx.bezierCurveTo(19, -33, 32, -19, 29, -3);
  ctx.closePath();
  let g = ctx.createLinearGradient(-30, -4, 26, -31);
  g.addColorStop(0, C(0.46));
  g.addColorStop(0.4, C(0.7));
  g.addColorStop(0.76, C(0.98));
  g.addColorStop(1, C(1.04));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-29, -3);
  ctx.bezierCurveTo(-31, -19, -18, -33, 0, -33);
  ctx.bezierCurveTo(19, -33, 32, -19, 29, -3);
  ctx.closePath();
  ctx.clip();
  snGlow(ctx, -8, -19, 16, 13, 255, 255, 255, 0.18, bs);
  ctx.strokeStyle = C(0.32, 0.32);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-18, -5);
  ctx.lineTo(-3, -28);
  ctx.moveTo(18, -5);
  ctx.lineTo(3, -28);
  ctx.moveTo(-28, -14);
  ctx.quadraticCurveTo(0, -20, 28, -14);
  ctx.stroke();
  ctx.restore();
  // 前额奶油白厚毛绒翻边（两排绒球似的拼接）
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const xx = -27 + i * 6;
    const yy = -3 + (i % 2 === 0 ? 0.9 : -0.9);
    const rr = 6.6 + (i % 3 === 0 ? 0.9 : 0);
    ctx.moveTo(xx + rr, yy);
    ctx.arc(xx, yy, rr, 0, TAU);
  }
  for (let i = 0; i < 8; i += 1) {
    const xx = -24 + i * 6.9;
    const yy = 1.2 + (i % 2 === 0 ? 0.5 : -0.5);
    const rr = 5.2;
    ctx.moveTo(xx + rr, yy);
    ctx.arc(xx, yy, rr, 0, TAU);
  }
  const fg = ctx.createLinearGradient(0, -10, 0, 7);
  fg.addColorStop(0, col(255, 252, 243, 1, bs));
  fg.addColorStop(0.5, col(244, 236, 221, 1, bs));
  fg.addColorStop(1, col(198, 183, 164, 1, bs));
  ctx.fillStyle = fg;
  ctx.fill();
  // 绒边细毛
  ctx.fillStyle = col(158, 133, 104, 0.24, bs);
  for (let i = 0; i < 16; i += 1) {
    ctx.beginPath();
    ctx.arc(-26 + h01(i, 31, 8.3) * 52, -4 + h01(i, 32, 8.3) * 9, 0.65, 0, TAU);
    ctx.fill();
  }
  // 两侧护耳片 + 小系带绒球
  for (let sd = -1; sd <= 1; sd += 2) {
    ctx.save();
    ctx.scale(sd, 1);
    // 奶油毛边
    ctx.beginPath();
    ctx.moveTo(19, -3);
    ctx.quadraticCurveTo(32, -4.5, 36, -0.5);
    ctx.quadraticCurveTo(38, 12, 34.5, 25.5);
    ctx.quadraticCurveTo(31, 32, 27, 26.5);
    ctx.quadraticCurveTo(23, 13, 19, -3);
    ctx.closePath();
    const fg2 = ctx.createLinearGradient(18, -4, 36, 30);
    fg2.addColorStop(0, col(252, 246, 234, 1, bs));
    fg2.addColorStop(1, col(190, 173, 151, 1, bs));
    ctx.fillStyle = fg2;
    ctx.fill();
    // 主色布面
    ctx.beginPath();
    ctx.moveTo(22.5, -0.5);
    ctx.quadraticCurveTo(31, -1.5, 32.5, 2.5);
    ctx.quadraticCurveTo(33.5, 13, 31.2, 22.5);
    ctx.quadraticCurveTo(29, 25.5, 26.8, 21);
    ctx.quadraticCurveTo(23.8, 10, 22.5, -0.5);
    ctx.closePath();
    const g2 = ctx.createLinearGradient(22, -2, 34, 22);
    g2.addColorStop(0, C(0.82));
    g2.addColorStop(0.55, C(0.66));
    g2.addColorStop(1, C(0.5));
    ctx.fillStyle = g2;
    ctx.fill();
    ctx.strokeStyle = col(255, 246, 238, 0.2, bs);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(26.5, 3);
    ctx.quadraticCurveTo(28.2, 12, 29.2, 19);
    ctx.stroke();
    // 小系带 + 绒球
    ctx.strokeStyle = col(238, 226, 205, 0.85, bs);
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(31.2, 23.6);
    ctx.quadraticCurveTo(32.8, 28, 34.2, 31.6);
    ctx.stroke();
    snHatFluffBall(ctx, 34.9, 35.0, 4.4, 250, 243, 229, bs);
    ctx.restore();
  }
  // 帽顶抓褶 + 小布扣
  ctx.fillStyle = C(0.82);
  ctx.beginPath();
  ctx.ellipse(0, -32.4, 4.6, 2.8, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = col(255, 248, 238, 0.3, bs);
  ctx.beginPath();
  ctx.ellipse(-1.3, -32.9, 2.2, 1.0, -0.2, 0, TAU);
  ctx.fill();
  snHatSnowDust(ctx, 6, 6.4, -18, 19, -30, -16, bs, 1.05);
}

function snHatBucket(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  // 金属提手（先画，两头会被桶身盖住）
  ctx.save();
  ctx.lineCap = 'round';
  const handle = () => {
    ctx.beginPath();
    ctx.moveTo(-24, -2);
    ctx.bezierCurveTo(-27, -34, -11, -55, 5, -55);
    ctx.bezierCurveTo(23, -55, 33, -26, 28, -2);
  };
  ctx.strokeStyle = col(76, 89, 105, 0.95, bs);
  ctx.lineWidth = 3.4;
  handle();
  ctx.stroke();
  ctx.strokeStyle = col(182, 195, 210, 0.95, bs);
  ctx.lineWidth = 2.0;
  handle();
  ctx.stroke();
  ctx.strokeStyle = col(240, 246, 255, 0.42, bs);
  ctx.lineWidth = 0.8;
  handle();
  ctx.stroke();
  ctx.fillStyle = col(199, 211, 225, 0.9, bs);
  ctx.beginPath();
  ctx.arc(-24, -2, 2.1, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(28, -2, 2.1, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 倒扣小水桶：桶身
  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(-20.5, -35);
    ctx.lineTo(-30, -2);
    ctx.quadraticCurveTo(-30.6, 3.5, -26.5, 4);
    ctx.quadraticCurveTo(0, 7.4, 26.5, 4);
    ctx.quadraticCurveTo(30.6, 3.5, 30, -2);
    ctx.lineTo(20.5, -35);
    ctx.closePath();
  };
  bodyPath();
  let g = ctx.createLinearGradient(-28, -33, 27, 1);
  g.addColorStop(0, C(0.42));
  g.addColorStop(0.25, C(0.78));
  g.addColorStop(0.5, C(1.02));
  g.addColorStop(0.74, C(0.82));
  g.addColorStop(1, C(0.5));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  bodyPath();
  ctx.clip();
  snGlow(ctx, -7, -20, 8, 17, 255, 255, 255, 0.24, bs);
  snGlow(ctx, 9, -14, 7, 8, 20, 26, 40, 0.2, bs);
  snGlow(ctx, 23, -5, 12, 12, 20, 30, 46, 0.2, bs);
  // 桶身接缝 + 小铆钉
  ctx.strokeStyle = C(0.36, 0.55);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-25, -23);
  ctx.quadraticCurveTo(0, -19, 25, -23);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-28, -11);
  ctx.quadraticCurveTo(0, -7, 28, -11);
  ctx.stroke();
  ctx.fillStyle = col(224, 232, 243, 0.55, bs);
  ctx.beginPath();
  ctx.arc(-22.5, -22.6, 1.05, 0, TAU);
  ctx.arc(22.5, -22.6, 1.05, 0, TAU);
  ctx.arc(-26, -10.9, 1.05, 0, TAU);
  ctx.arc(26, -10.9, 1.05, 0, TAU);
  ctx.fill();
  // 小凹痕 + 亮线
  ctx.strokeStyle = col(255, 250, 244, 0.26, bs);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-16, -29);
  ctx.quadraticCurveTo(-18, -24, -17.4, -18);
  ctx.stroke();
  ctx.restore();
  // 下口沿（厚卷边）
  const rg = ctx.createLinearGradient(-31, 0, 31, 7);
  rg.addColorStop(0, C(0.4));
  rg.addColorStop(0.25, C(0.78));
  rg.addColorStop(0.55, C(0.98));
  rg.addColorStop(0.8, C(0.75));
  rg.addColorStop(1, C(0.44));
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.ellipse(0, 1.7, 31.4, 6.9, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = col(255, 249, 236, 0.3, bs);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 1.0, 30.4, 5.9, 0, PI * 1.04, PI * 1.94);
  ctx.stroke();
  // 桶底朝上
  const tg = ctx.createLinearGradient(-20, -39, 20, -31);
  tg.addColorStop(0, C(0.7));
  tg.addColorStop(0.5, C(1.0));
  tg.addColorStop(1, C(0.72));
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.ellipse(0, -35, 20.4, 5.3, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = C(0.38, 0.6);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, -35, 14, 3.2, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = C(0.35, 0.5);
  ctx.beginPath();
  ctx.ellipse(0, -35.4, 20.0, 5.0, 0, PI * 1.06, PI * 1.94);
  ctx.stroke();
  // 桶顶积雪
  snSnowTuft(ctx, 1.5, -36.2, 15, 5.4, bs, -0.03);
  ctx.fillStyle = col(247, 251, 255, 0.92, bs);
  ctx.beginPath();
  ctx.ellipse(-13.5, -33.6, 5.2, 2.1, -0.18, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(15, -33.2, 4.2, 1.8, 0.2, 0, TAU);
  ctx.fill();
  snHatSnowDust(ctx, 6, 12.3, -18, 22, -30, -9, bs, 0.95);
}

function snHatWizard(ctx, bs, hr, hg, hb) {
  const C = (k, a) => col(hr * k, hg * k, hb * k, a === undefined ? 1 : a, bs);
  const gold = (a) => col(249, 206, 112, a === undefined ? 1 : a, bs);
  const W = (t, a) => col(hr + (255 - hr) * t, hg + (255 - hg) * t, hb + (255 - hb) * t, a === undefined ? 1 : a, bs);
  // 宽大帽檐
  let g = ctx.createLinearGradient(-45, -8, 45, 8);
  g.addColorStop(0, C(0.34));
  g.addColorStop(0.32, C(0.58));
  g.addColorStop(0.7, C(0.92));
  g.addColorStop(1, C(0.55));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, -0.7, 45, 9.4, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = W(0.48, 0.4);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(0, -1.1, 44.2, 8.9, 0, PI * 1.04, PI * 1.93);
  ctx.stroke();
  ctx.strokeStyle = C(0.34, 0.6);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 41, 7.6, 0, 0.25, PI - 0.25);
  ctx.stroke();
  // 高尖帽筒 + 弯折帽尖
  const conePath = () => {
    ctx.beginPath();
    ctx.moveTo(-21, -3);
    ctx.bezierCurveTo(-18, -22, -2, -46, 14, -68);
    ctx.bezierCurveTo(21, -78, 34, -77, 36, -68);
    ctx.bezierCurveTo(37, -63, 30, -60, 25, -62);
    ctx.bezierCurveTo(24, -45, 23, -20, 21, -3);
    ctx.closePath();
  };
  conePath();
  g = ctx.createLinearGradient(-22, -8, 25, -55);
  g.addColorStop(0, C(0.5));
  g.addColorStop(0.4, C(0.72));
  g.addColorStop(0.76, C(1.0));
  g.addColorStop(1, C(0.72));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  conePath();
  ctx.clip();
  snGlow(ctx, 5, -40, 13, 20, 255, 255, 255, 0.2, bs);
  snGlow(ctx, -13, -8, 12, 14, 20, 14, 25, 0.23, bs);
  ctx.strokeStyle = C(0.35, 0.4);
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-9, -12);
  ctx.quadraticCurveTo(-2, -31, 12, -52);
  ctx.stroke();
  ctx.strokeStyle = col(255, 244, 235, 0.22, bs);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(8, -12);
  ctx.quadraticCurveTo(14, -35, 24, -55);
  ctx.stroke();
  // 金色月亮
  ctx.save();
  ctx.translate(9.5, -28.5);
  ctx.rotate(0.55);
  ctx.fillStyle = gold(0.96);
  ctx.beginPath();
  ctx.arc(0, 0, 4.1, -PI / 2, PI / 2, false);
  ctx.arc(1.7, 0, 3.4, PI / 2, -PI / 2, true);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 金色小星星 + 星点
  const stars = [[-9, -21, 2.5], [3, -36, 2.1], [13, -47, 2.7], [-1, -50, 1.6], [16, -38, 1.4]];
  for (let k = 0; k < stars.length; k += 1) {
    ctx.save();
    ctx.translate(stars[k][0], stars[k][1]);
    ctx.rotate(0.3 + k * 0.5);
    ctx.fillStyle = gold(0.92);
    snStarShape(ctx, stars[k][2], 1.15);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = gold(0.8);
  for (let k = 0; k < 7; k += 1) {
    ctx.beginPath();
    ctx.arc(-15 + h01(k, 5, 9.1) * 30, -18 - h01(k, 6, 9.1) * 40, 0.75, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // 深色帽带 + 金扣
  ctx.beginPath();
  ctx.moveTo(-21.3, -13.2);
  ctx.quadraticCurveTo(0, -9.3, 21.5, -13.2);
  ctx.lineTo(21.1, -3.4);
  ctx.quadraticCurveTo(0, 0.4, -21.1, -3.4);
  ctx.closePath();
  const bg = ctx.createLinearGradient(-22, 0, 22, 0);
  bg.addColorStop(0, col(24, 22, 44, 1, bs));
  bg.addColorStop(0.5, col(48, 45, 80, 1, bs));
  bg.addColorStop(0.82, col(70, 64, 105, 1, bs));
  bg.addColorStop(1, col(30, 28, 52, 1, bs));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = col(210, 188, 129, 0.35, bs);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-17, -11.5);
  ctx.quadraticCurveTo(0, -8.7, 17, -11.5);
  ctx.stroke();
  ctx.save();
  ctx.translate(11, -7.8);
  ctx.rotate(0.05);
  ctx.fillStyle = gold(1);
  snRoundRectPath(ctx, -4.1, -4.4, 8.2, 8.8, 1.4);
  ctx.fill();
  ctx.fillStyle = col(104, 73, 24, 0.8, bs);
  snRoundRectPath(ctx, -2.1, -2.2, 4.2, 4.4, 0.9);
  ctx.fill();
  ctx.fillStyle = col(255, 244, 200, 0.85, bs);
  ctx.fillRect(-3.0, -3.4, 1.3, 1.3);
  ctx.restore();
  // 帽檐落雪
  ctx.fillStyle = col(244, 250, 255, 0.9, bs);
  ctx.beginPath();
  ctx.ellipse(-28, -5.4, 8.4, 2.2, -0.2, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(31, -5.8, 6.8, 1.9, 0.2, 0, TAU);
  ctx.fill();
  snHatSnowDust(ctx, 7, 15.7, -12, 22, -48, -16, bs, 1.0);
}

function snDrawSnowman(ctx, cfg, time, phase, bs, fx) {
  const baseY = snGround(SNOWMAN_X, cfg.accum) + 3;
  const b = fx.build / 100;
  const m = cfg.manSize;
  const ax = SNOWMAN_X;

  const pB = snSpan(b, 0, 0.20);
  const pM = snSpan(b, 0.18, 0.42);
  const pH = snSpan(b, 0.40, 0.62);
  const tArm = snSpan(b, 0.60, 0.75);
  const tFace = snSpan(b, 0.72, 0.86);
  const tScarf = snSpan(b, 0.84, 0.93);
  const tHat = snSpan(b, 0.92, 1.0);

  const B = { x: ax, y: baseY - 43, rx: 51, ry: 46, seed: 2.1 };
  const M = { x: ax + 2, y: baseY - 108, rx: 35, ry: 35, seed: 5.7 };
  const H = { x: ax + 3, y: baseY - 156, rx: 27, ry: 26, seed: 8.3 };
  const eB = snOutCubic(pB);

  ctx.save();
  // 以脚底为锚点整体缩放（snManSize），脚底贴地；摇一摇 wobble / 欢跳 / 倾斜都绕脚底
  const wobX = fx.shake * (5.5 * Math.sin(time * 29) + 3 * Math.sin(time * 43 + 0.8))
    + fx.gust * 1.6 * Math.sin(time * 19.3 + 0.4) + fx.roll * 20;
  const lean = fx.shake * 0.035 * Math.sin(time * 24) + fx.roll * 0.115
    + fx.gust * 0.012 * Math.sin(time * 16.7);
  const bounceY = -9 * fx.cheer * Math.abs(Math.sin(fx.cheerAge * 15));
  ctx.translate(ax + wobX * m, baseY + (bounceY + fx.pitch * 5) * m);
  ctx.rotate(lean);
  ctx.scale(m, m);
  ctx.translate(-ax, -baseY);

  // 雪人投在雪地上的影子（月亮在右上 → 影子偏左下）
  ctx.save();
  ctx.translate(ax - 30 - 9 * eB, baseY + 4.5);
  ctx.rotate(-0.12);
  ctx.scale(1, 0.185);
  const shadowR = 34 + 44 * eB;
  const shadowK = 0.14 + 0.86 * eB;
  const shg = ctx.createRadialGradient(0, 0, 0, 0, 0, shadowR);
  shg.addColorStop(0, col(19, 41, 67, 0.5 * shadowK, bs));
  shg.addColorStop(0.55, col(23, 46, 73, 0.3 * shadowK, bs));
  shg.addColorStop(1, col(26, 50, 76, 0, bs));
  ctx.fillStyle = shg;
  ctx.beginPath();
  ctx.arc(0, 0, shadowR, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 底球：滚进来 + 长大
  if (pB > 0.001) {
    const e = snOutCubic(pB);
    const xOff = -(1 - e) * 82;
    const rot = -(1 - e) * 2.9;
    const sc = 0.32 + 0.68 * e;
    ctx.save();
    ctx.translate(B.x + xOff, B.y);
    ctx.scale(sc, sc);
    ctx.translate(-B.x, -B.y);
    snDrawSnowball(ctx, B.x, B.y, B.rx, B.ry, B.seed, rot, bs, 108);
    ctx.restore();
  }

  // 雪人脚底的小雪堆（也兜住底球下缘，让雪人像“坐”在雪里）
  snDrawBaseMound(ctx, ax, baseY, eB, bs);

  // 底球上的 2 颗纽扣（底球成型后才会出现）
  if (pB > 0.9) {
    const bottomButtons = [
      { x: B.x - 1.8, y: B.y - 23, r: 3.2 },
      { x: B.x + 2.0, y: B.y - 1, r: 3.6 },
    ];
    for (let k = 0; k < bottomButtons.length; k += 1) {
      const bt = snSpan(b, 0.79 + k * 0.02, 0.825 + k * 0.02);
      if (bt <= 0.001) continue;
      snDrawCoal(ctx, bottomButtons[k].x, bottomButtons[k].y, bottomButtons[k].r * snOutBack(bt), bs, 53 + k);
    }
  }

  // 中球：落下 + 弹入
  if (pM > 0.001) {
    const e = snOutCubic(pM);
    const drop = (1 - e) * 68;
    const bounce = pM > 0.72 ? -Math.sin(((pM - 0.72) / 0.28) * PI) * 4.2 : 0;
    const sc = 0.6 + 0.4 * e;
    snContactShadow(ctx, B, M, snSpan(pM, 0.5, 1), bs);
    ctx.save();
    ctx.translate(M.x, M.y + drop + bounce);
    ctx.scale(sc, sc);
    ctx.translate(-M.x, -M.y);
    snDrawSnowball(ctx, M.x, M.y, M.rx, M.ry, M.seed, 0, bs, 72);
    ctx.restore();
  }

  // 中球上的 3 颗纽扣（中球落下后才出现，逐颗弹出）
  if (pM > 0.9) {
    const midButtons = [
      { x: M.x + 1.4, y: M.y - 11, r: 3.6 },
      { x: M.x - 1.6, y: M.y + 4.5, r: 2.9 },
      { x: M.x + 0.6, y: M.y + 19, r: 3.3 },
    ];
    for (let k = 0; k < midButtons.length; k += 1) {
      const bt = snSpan(b, 0.73 + k * 0.02, 0.765 + k * 0.02);
      if (bt <= 0.001) continue;
      snDrawCoal(ctx, midButtons[k].x, midButtons[k].y, midButtons[k].r * snOutBack(bt), bs, 50 + k);
    }
  }

  // 头球：落下 + 弹入
  if (pH > 0.001) {
    const e = snOutCubic(pH);
    const drop = (1 - e) * 50;
    const bounce = pH > 0.74 ? -Math.sin(((pH - 0.74) / 0.26) * PI) * 3.2 : 0;
    const sc = 0.55 + 0.45 * e;
    snContactShadow(ctx, M, H, snSpan(pH, 0.5, 1), bs);
    ctx.save();
    ctx.translate(H.x, H.y + drop + bounce);
    ctx.scale(sc, sc);
    ctx.translate(-H.x, -H.y);
    snDrawSnowball(ctx, H.x, H.y, H.rx, H.ry, H.seed, 0, bs, 44);
    ctx.restore();

    // 头顶的雪帽：snHat=0 时保留；戴帽子时只在帽子还没开始掉落前出现
    if (pH > 0.82) {
      const a = snSpan(pH, 0.82, 1);
      if (!cfg.hat || tHat <= 0.001) {
        snSnowTuft(ctx, H.x - 2.8, H.y - H.ry + 5.7 - (1 - a) * 4, 16.2, 6.6, bs, -0.06);
        if (!cfg.hat) {
          // 不戴帽子时再补一小团雪，像胖乎乎的“雪帽子”
          ctx.fillStyle = col(244, 250, 255, 0.9, bs);
          ctx.beginPath();
          ctx.ellipse(H.x + 11, H.y - H.ry + 6.4 - (1 - a) * 4, 4.6, 2.5, 0.2, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(H.x - 15, H.y - H.ry + 8.8 - (1 - a) * 4, 2.5, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  // 五官：表情（snMood 0..3）只在头球成型之后，按原来的 tFace 阶段逐项出现
  if (tFace > 0.001 && pH > 0.72) snDrawFace(ctx, H, cfg, time, b, tFace, bs, fx);

  // 树枝手臂（雪线沿枝生长）
  snDrawArms(ctx, baseY, tArm, bs, time, fx);

  // 红围巾（绕颈两条褶 + 两条飘带）— 压住手臂根部
  if (cfg.scarf && tScarf > 0.001) {
    const wrapP = snSpan(tScarf, 0, 0.42);
    const tailP = snSpan(tScarf, 0.28, 1);
    // 头球加大后围巾往下松一点，别遮住会说话的嘴和舌头
    const scarfY = baseY + 4.5;
    const scarfPal = snScarfPalette(cfg.scarfR, cfg.scarfG, cfg.scarfB);
    if (wrapP > 0.001) snScarfWrap(ctx, H.x, scarfY, wrapP, bs, scarfPal);
    if (tailP > 0.001) {
      const windEff = cfg.wind + fx.gust * 55 * (cfg.wind < 0 ? -1 : 1)
        + fx.shake * 55 * Math.sin(time * 6) + fx.roll * 70;
      snScarfTail(ctx, H.x, scarfY, time, phase, windEff, tailP, bs, fx.gust * 3.2 + fx.roll * 3.4, scarfPal);
    }
  }

  // 6 款帽子（按 snHatType 选款、snHatColor 上色；帽顶/帽檐带雪，微倾）
  if (cfg.hat && tHat > 0.001) snDrawHat(ctx, H.x, H.y, tHat, bs, cfg);

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 飘雪：远/中/近/焦外 4 层，解析式位置，6 臂晶体 sprite 缓存              */
/* ------------------------------------------------------------------ */

function snDrawCrystal(ctx, cx, cy, R, variant, alpha, lwMul) {
  const lw = lwMul || 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(246,251,255,${alpha})`;
  const branches = variant === 0 ? [[0.5, 0.34], [0.76, 0.25]]
    : variant === 1 ? [[0.4, 0.3], [0.61, 0.25], [0.8, 0.2]]
      : variant === 2 ? [[0.62, 0.26], [0.82, 0.16]]
        : [[0.68, 0.3]];
  const spread = variant === 1 ? 1.02 : 0.96;
  for (let k = 0; k < 6; k += 1) {
    const a = k * PI / 3;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    ctx.lineWidth = Math.max(0.7, R * 0.055 * lw);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + ca * R, cy + sa * R);
    ctx.stroke();
    for (let b = 0; b < branches.length; b += 1) {
      const br = branches[b];
      const rx = cx + ca * R * br[0];
      const ry = cy + sa * R * br[0];
      ctx.lineWidth = Math.max(0.6, R * 0.042 * lw);
      for (let s = -1; s <= 1; s += 2) {
        const ba = a + s * spread;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx + Math.cos(ba) * R * br[1], ry + Math.sin(ba) * R * br[1]);
        ctx.stroke();
      }
    }
    if (variant !== 3) {
      ctx.lineWidth = Math.max(0.65, R * 0.048 * lw);
      ctx.beginPath();
      ctx.moveTo(cx + ca * R * 0.9, cy + sa * R * 0.9);
      ctx.lineTo(cx + ca * R * 1.02 - sa * R * 0.045, cy + sa * R * 1.02 + ca * R * 0.045);
      ctx.lineTo(cx + ca * R * 1.1, cy + sa * R * 1.1);
      ctx.lineTo(cx + ca * R * 1.02 + sa * R * 0.045, cy + sa * R * 1.02 - ca * R * 0.045);
      ctx.closePath();
      ctx.stroke();
    }
  }
  if (variant !== 3) {
    ctx.lineWidth = Math.max(0.75, R * 0.04 * lw);
    ctx.beginPath();
    for (let k = 0; k < 6; k += 1) {
      const a = k * PI / 3 + PI / 6;
      const px = cx + Math.cos(a) * R * 0.22;
      const py = cy + Math.sin(a) * R * 0.22;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

let SN_SPRITES = null;
let SN_SPRITES_TRIED = false;

function snMakeSpriteWH(w, h, paint) {
  try {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const c = cv.getContext && cv.getContext('2d');
    if (!c) return null;
    paint(c, w, h);
    return cv;
  } catch (err) {
    return null;
  }
}

function snMakeSprite(size, paint) {
  return snMakeSpriteWH(size, size, (c) => paint(c, size));
}

function snEnsureSprites() {
  if (SN_SPRITES || SN_SPRITES_TRIED) return SN_SPRITES;
  SN_SPRITES_TRIED = true;
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  const dot = snMakeSprite(64, (c, S) => {
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(247,252,255,0.94)');
    g.addColorStop(0.34, 'rgba(224,239,254,0.5)');
    g.addColorStop(0.64, 'rgba(206,228,250,0.14)');
    g.addColorStop(1, 'rgba(190,216,245,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  });
  const bokeh = snMakeSprite(128, (c, S) => {
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(230,242,255,0.18)');
    g.addColorStop(0.5, 'rgba(230,242,255,0.165)');
    g.addColorStop(0.76, 'rgba(234,245,255,0.2)');
    g.addColorStop(0.9, 'rgba(232,244,255,0.13)');
    g.addColorStop(1, 'rgba(228,241,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  });
  const crystals = [];
  for (let v = 0; v < 4; v += 1) {
    crystals.push(snMakeSprite(160, (c, S) => {
      // 先画一层加宽的低透明“霜晕”，再画清晰六臂
      snDrawCrystal(c, S / 2, S / 2, S * 0.4, v, 0.085, 3.0);
      snDrawCrystal(c, S / 2, S / 2, S * 0.4, v, 1, 1);
      const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.16);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.4, 'rgba(240,250,255,0.4)');
      g.addColorStop(1, 'rgba(230,244,255,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(S / 2, S / 2, S * 0.16, 0, TAU);
      c.fill();
    }));
  }
  if (!dot || !bokeh || !crystals[0] || !crystals[1] || !crystals[2] || !crystals[3]) {
    SN_SPRITES = null;
    return null;
  }
  SN_SPRITES = { dot, bokeh, crystals };
  return SN_SPRITES;
}

// 每层：[落速 px/s] [半径 px] [alpha] [windK] [摆幅 px] [摆频 rad/s] [margin] [纵向留白]
const SN_FLAKE_LAYERS = [
  { speed: [22, 40], radius: [0.85, 1.55], alpha: [0.3, 0.56], wind: [0.26, 0.4], sway: [3, 7], freq: [0.35, 0.75], margin: 18, mv: 12 },
  { speed: [44, 64], radius: [4.4, 6.5], alpha: [0.46, 0.7], wind: [0.48, 0.64], sway: [6, 12], freq: [0.4, 0.9], margin: 28, mv: 18 },
  { speed: [68, 96], radius: [7.2, 10.0], alpha: [0.58, 0.82], wind: [0.78, 1.0], sway: [8, 15], freq: [0.45, 1.0], margin: 36, mv: 24 },
  { speed: [13, 23], radius: [8.5, 14.5], alpha: [0.36, 0.6], wind: [0.32, 0.5], sway: [4, 8], freq: [0.22, 0.45], margin: 38, mv: 32 },
];

function snDrawFlakes(ctx, cfg, time, phase, bs, fx) {
  const N = cfg.flakes;
  const sizeMul = cfg.size;
  const speedMul = cfg.speed;
  const windV = cfg.wind * 0.62;
  const gustDir = cfg.wind < 0 ? -1 : 1;
  const gustShakeBoost = fx.gust * (80 + 30 * Math.sin(time * 7.3)) * gustDir
    + fx.shake * (70 * Math.sin(time * 5.2 + 0.3));
  const tiltShift = fx.roll * 50 + fx.pitch * 20;
  const layerPar = [0.45, 0.72, 1.0, 1.25];
  const nFar = Math.round(N * 0.45);
  const nMid = Math.round(N * 0.3);
  const nNear = Math.round(N * 0.18);
  const bounds = [0, nFar, nFar + nMid, nFar + nMid + nNear, N];
  const sb = phase * 0.731 + 1.37;
  const spr = snEnsureSprites();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const baseA = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;

  for (let layer = 0; layer < 4; layer += 1) {
    const L = SN_FLAKE_LAYERS[layer];
    const wSpan = 480 + 2 * L.margin;
    const ySpan = 480 + 2 * L.mv;
    const par = layerPar[layer];
    for (let i = bounds[layer]; i < bounds[layer + 1]; i += 1) {
      const fall = (L.speed[0] + (L.speed[1] - L.speed[0]) * h01(i, 3, sb)) * speedMul;
      let y = snWrap(h01(i, 2, sb) * ySpan + fall * time, ySpan) - L.mv;
      const windK = L.wind[0] + (L.wind[1] - L.wind[0]) * h01(i, 4, sb);
      const amp = L.sway[0] + (L.sway[1] - L.sway[0]) * h01(i, 5, sb);
      const fq = L.freq[0] + (L.freq[1] - L.freq[0]) * h01(i, 6, sb);
      const ph = h01(i, 7, sb) * TAU;
      const slowSwing = Math.sin(time * 0.19 + 1.1 + layer) * (1.2 + Math.abs(cfg.wind) * 0.03) * windK;
      const sway = amp * (Math.sin(time * fq + ph) + 0.4 * Math.sin(time * fq * 0.43 + ph * 1.7));
      const x = snWrap(h01(i, 8, sb) * wSpan + windV * windK * time + sway + slowSwing, wSpan) - L.margin
        + gustShakeBoost * windK + tiltShift * par + fx.shake * 4.5 * Math.sin(time * 17 + ph) * windK;
      const rr = (L.radius[0] + (L.radius[1] - L.radius[0]) * h01(i, 9, sb)) * sizeMul;
      const al = L.alpha[0] + (L.alpha[1] - L.alpha[0]) * h01(i, 10, sb);
      const ga = baseA * al;
      y += fx.shake * (2.2 + rr * 0.3) * Math.sin(time * 21 + ph * 2.1);

      if (layer === 0) {
        // 远层：小、慢、暗的柔光雪点
        ctx.globalAlpha = ga * (0.8 + 0.2 * Math.sin(time * (0.8 + h01(i, 11, sb)) + ph));
        if (spr && spr.dot) {
          ctx.globalAlpha = ga * bs * (0.8 + 0.2 * Math.sin(time * (0.8 + h01(i, 11, sb)) + ph));
          ctx.drawImage(spr.dot, x - rr * 2.6, y - rr * 2.6, rr * 5.2, rr * 5.2);
        } else {
          ctx.fillStyle = col(198, 222, 248, 0.32, bs);
          ctx.beginPath();
          ctx.arc(x, y, rr * 1.9, 0, TAU);
          ctx.fill();
          ctx.fillStyle = col(240, 249, 255, 1, bs);
          ctx.beginPath();
          ctx.arc(x, y, rr, 0, TAU);
          ctx.fill();
        }
      } else if (layer === 1 || layer === 2) {
        // 中层/近层：多数只是虚焦的柔光雪斑，只有少数是清晰六臂晶体
        const crystalChance = layer === 1 ? 0.2 : 0.42;
        const isCrystal = h01(i, 14, sb) < crystalChance;
        const vx = windV * windK;
        const vy = fall;
        if (layer === 2) {
          if (isCrystal) {
            // 近景晶体：一条很淡的、沿速度方向渐隐的短拖尾
            const cr0 = rr * 0.72;
            ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(1, cr0 * 0.34);
            const tg = ctx.createLinearGradient(x - vx * 0.055, y - vy * 0.055, x, y);
            tg.addColorStop(0, col(222, 239, 254, 0, bs));
            tg.addColorStop(1, col(222, 239, 254, 0.42, bs));
            ctx.globalAlpha = ga;
            ctx.strokeStyle = tg;
            ctx.beginPath();
            ctx.moveTo(x - vx * 0.055, y - vy * 0.055);
            ctx.lineTo(x, y);
            ctx.stroke();
          } else if (spr && spr.dot) {
            // 近景柔光雪斑：用拉长的柔光 sprite 做轻微的曝光拖影
            const sr0 = rr * 1.9;
            const speedLen = Math.hypot(vx, vy) || 1;
            ctx.save();
            ctx.translate(x - vx / speedLen * sr0 * 0.55, y - vy / speedLen * sr0 * 0.55);
            ctx.rotate(Math.atan2(vy, vx));
            ctx.globalAlpha = ga * bs * 0.22;
            ctx.drawImage(spr.dot, -sr0 * 1.2, -sr0 * 0.5, sr0 * 2.4, sr0 * 1.0);
            ctx.restore();
          } else {
            ctx.globalAlpha = ga * 0.22;
            ctx.strokeStyle = col(222, 239, 254, 1, bs);
            ctx.lineCap = 'round';
            ctx.lineWidth = rr * 0.95;
            ctx.beginPath();
            ctx.moveTo(x - vx * 0.05, y - vy * 0.05);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
        }
        if (isCrystal) {
          const variant = Math.floor(h01(i, 11, sb) * 4) % 4;
          const cr = rr * (layer === 1 ? 0.68 : 0.62);
          const rot = h01(i, 12, sb) * TAU + time * (h01(i, 13, sb) - 0.5) * (layer === 1 ? 1.0 : 1.4);
          if (spr && spr.crystals[variant]) {
            const side = cr * 2.5;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.globalAlpha = ga * bs * (layer === 1 ? 0.82 : 0.92);
            ctx.drawImage(spr.crystals[variant], -side / 2, -side / 2, side, side);
            ctx.restore();
          } else {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rot);
            ctx.globalAlpha = ga * bs * 0.9;
            snDrawCrystal(ctx, 0, 0, cr, variant, 1, 1);
            ctx.restore();
          }
        } else {
          const softR = rr * (layer === 1 ? 1.62 : 1.86);
          if (spr && spr.dot) {
            ctx.globalAlpha = ga * bs * (layer === 1 ? 0.6 : 0.62);
            ctx.drawImage(spr.dot, x - softR, y - softR, softR * 2, softR * 2);
          } else {
            ctx.globalAlpha = ga * 0.5;
            snGlow(ctx, x, y, softR, softR, 220, 238, 254, 0.55, bs);
            ctx.globalAlpha = ga * 0.85;
            ctx.fillStyle = col(242, 250, 255, 1, bs);
            ctx.beginPath();
            ctx.arc(x, y, rr * 0.62, 0, TAU);
            ctx.fill();
          }
        }
      } else {
        // 最前景：大而虚焦的 bokeh 雪花，慢、低对比
        const br = rr * (0.92 + 0.12 * Math.sin(time * 0.6 + ph));
        ctx.globalAlpha = ga * bs;
        if (spr && spr.bokeh) {
          ctx.drawImage(spr.bokeh, x - br, y - br, br * 2, br * 2);
        } else {
          snGlow(ctx, x, y, br, br, 226, 240, 255, 0.3, bs);
          ctx.strokeStyle = col(232, 244, 255, 0.1, bs);
          ctx.lineWidth = Math.max(0.8, br * 0.07);
          ctx.beginPath();
          ctx.arc(x, y, br * 0.86, 0, TAU);
          ctx.stroke();
        }
      }
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 交互：BOOT 短/长按 · 摇一摇 · 倾斜（JS 键盘模拟；状态按 canvas+slot）   */
/* ------------------------------------------------------------------ */

const SN_LIVE_STATES = new WeakMap();
const SN_ARROW = { state: null, left: false, right: false, up: false, down: false, strong: false };
let SN_LAST_STATE = null;
let SN_LAST_DRAW_AT = -1e9;
const SN_ACTIVE_MS = 1500;

function snNowMs() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

function snNewLiveState() {
  return {
    ready: false,
    cfgBuild: -1,
    live: 0,
    queue: [],          // 1 = BOOT 长按清空, 2 = BOOT 短按, 3 = 摇一摇
    cheerAge: 99,
    gustAge: 99,
    gustPower: 0,
    shakeAge: 99,
    lastTime: null,
  };
}

function snLiveStateFor(ctx, slot) {
  let host = ctx && ctx.canvas;
  if (!host || (typeof host !== 'object' && typeof host !== 'function')) host = ctx;
  if (!host || (typeof host !== 'object' && typeof host !== 'function')) return snNewLiveState();
  let bucket = SN_LIVE_STATES.get(host);
  if (!bucket) {
    bucket = new Map();
    SN_LIVE_STATES.set(host, bucket);
  }
  const key = slot === undefined || slot === null ? '0' : String(slot);
  let st = bucket.get(key);
  if (!st) {
    st = snNewLiveState();
    bucket.set(key, st);
  }
  return st;
}

/**
 * 推进互动状态并返回这一帧的派生量（不改 cfg）。
 * 首次 / cfg.build 变化：live = cfg.build，清 cheer、gust；dt 上限 0.25s 防跳帧。
 * 队列按事件到达顺序消费：B 短按 +20（<99.5 时），完成或已满 → cheer；N 清空 + 强 gust。
 */
function snTickLive(st, cfg, time) {
  let dt = 0;
  if (st.lastTime !== null) {
    const raw = time - st.lastTime;
    if (raw > 0) dt = raw > 0.25 ? 0.25 : raw;
  }
  st.lastTime = time;

  if (!st.ready || st.cfgBuild !== cfg.build) {
    st.ready = true;
    st.cfgBuild = cfg.build;
    st.live = cfg.build;
    st.cheerAge = 99;
    st.gustAge = 99;
    st.shakeAge = 99;
    st.gustPower = 0;
  }
  if (dt > 0) {
    st.cheerAge = st.cheerAge + dt > 99 ? 99 : st.cheerAge + dt;
    st.gustAge = st.gustAge + dt > 99 ? 99 : st.gustAge + dt;
    st.shakeAge = st.shakeAge + dt > 99 ? 99 : st.shakeAge + dt;
  }
  while (st.queue.length > 0) {
    const ev = st.queue.shift();
    if (ev === 2) {
      // BOOT 短按 / B：未堆满就 +20%，刚好到 100 也触发 cheer；已满只 cheer
      if (st.live < 99.5) {
        st.live = Math.min(100, st.live + 20);
        if (st.live >= 99.5) {
          st.live = 100;
          st.cheerAge = 0;
        }
      } else {
        st.cheerAge = 0;
      }
      const remain = st.gustAge < 1.2 ? st.gustPower * (1 - st.gustAge / 1.2) : 0;
      st.gustPower = remain > 0.85 ? remain : 0.85;
      st.gustAge = 0;
    } else if (ev === 1) {
      // BOOT 长按 / N：清空雪人 + 强阵风（不补 cheer；cheer 清零）
      st.live = 0;
      st.cheerAge = 99;
      st.gustAge = 0;
      st.gustPower = 1.55;
    } else if (ev === 3) {
      // 摇一摇 / S：不改 build
      st.shakeAge = 0;
    }
  }

  // 合成慢摆（与 butterflyLive 无 IMU 回退一致）+ 方向键加力
  const rollBase = 0.12 * Math.sin(time * 0.23 + 1.0);
  const pitchBase = 0.10 * Math.sin(time * 0.37);
  let kr = 0;
  let kp = 0;
  if (SN_ARROW.state === st) {
    const mag = SN_ARROW.strong ? 0.78 : 0.52;
    kr = ((SN_ARROW.right ? 1 : 0) - (SN_ARROW.left ? 1 : 0)) * mag;
    kp = ((SN_ARROW.down ? 1 : 0) - (SN_ARROW.up ? 1 : 0)) * mag;
  }
  const cheer = st.cheerAge < 1.3 ? 1 - st.cheerAge / 1.3 : 0;
  const gust = st.gustAge < 1.2 ? st.gustPower * (1 - st.gustAge / 1.2) : 0;
  const shake = st.shakeAge < 1.2 ? 1 - st.shakeAge / 1.2 : 0;
  return {
    build: st.live,
    cheer: cheer,
    cheerAge: st.cheerAge,
    gust: gust,
    gustAge: st.gustAge,
    shake: shake,
    shakeAge: st.shakeAge,
    roll: rollBase + kr,
    pitch: pitchBase + kp,
    keyRoll: kr,
    keyPitch: kp,
  };
}

/* ---- 键盘：焦点判断（文本类整体忽略；range 只屏蔽方向键，B/N/S 仍有效） ---- */

function snScanEditable(node, info) {
  let cur = node;
  for (let depth = 0; cur && depth < 5; depth += 1) {
    if (cur.nodeType === 1) {
      const tag = cur.tagName ? String(cur.tagName).toUpperCase() : '';
      if (tag === 'TEXTAREA' || tag === 'SELECT') {
        info.blockAll = true;
        info.blockArrows = true;
      } else if (tag === 'INPUT') {
        const type = String(cur.type || 'text').toLowerCase();
        if (type === 'range') {
          info.blockArrows = true;
        } else if (type !== 'color' && type !== 'checkbox' && type !== 'radio' && type !== 'button'
          && type !== 'submit' && type !== 'reset' && type !== 'file' && type !== 'image') {
          info.blockAll = true;
          info.blockArrows = true;
        }
      } else if (cur.isContentEditable === true) {
        info.blockAll = true;
        info.blockArrows = true;
      } else if (typeof cur.getAttribute === 'function') {
        const ce = cur.getAttribute('contenteditable');
        if (ce !== null && ce !== 'false') {
          info.blockAll = true;
          info.blockArrows = true;
        }
      }
    }
    cur = cur.parentElement || null;
  }
}

function snKeyFocusInfo(ev) {
  const info = { blockAll: false, blockArrows: false };
  try {
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : null;
    if (path && path.length) snScanEditable(path[0], info);
    snScanEditable(ev.target, info);
    if (typeof document !== 'undefined' && document) snScanEditable(document.activeElement, info);
  } catch (err) { /* ignore */ }
  return info;
}

function snReleaseArrowKeys() {
  SN_ARROW.state = null;
  SN_ARROW.left = false;
  SN_ARROW.right = false;
  SN_ARROW.up = false;
  SN_ARROW.down = false;
  SN_ARROW.strong = false;
}

function snHandleKeyDown(ev) {
  if (!ev || typeof ev.key !== 'string') return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const key = ev.key;
  if (key === 'Shift') {
    if (SN_ARROW.state) SN_ARROW.strong = true;
    return;
  }
  const info = snKeyFocusInfo(ev);
  if (info.blockAll) return;
  const now = snNowMs();
  if (!SN_LAST_STATE || now - SN_LAST_DRAW_AT > SN_ACTIVE_MS) return;

  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    if (info.blockArrows) return;   // range 滑杆的箭头键保持原生调值
    if (SN_ARROW.state !== SN_LAST_STATE) snReleaseArrowKeys();
    SN_ARROW.state = SN_LAST_STATE;
    SN_ARROW.strong = !!ev.shiftKey;
    if (key === 'ArrowLeft') SN_ARROW.left = true;
    else if (key === 'ArrowRight') SN_ARROW.right = true;
    else if (key === 'ArrowUp') SN_ARROW.up = true;
    else SN_ARROW.down = true;
    ev.preventDefault();
    return;
  }
  if (ev.repeat) return;
  let code = 0;
  if (key === 'b' || key === 'B') code = 2;
  else if (key === 'n' || key === 'N') code = 1;
  else if (key === 's' || key === 'S') code = 3;
  if (!code) return;
  if (SN_LAST_STATE.queue.length < 32) SN_LAST_STATE.queue.push(code);
  ev.preventDefault();
}

function snHandleKeyUp(ev) {
  if (!ev || typeof ev.key !== 'string') return;
  const key = ev.key;
  if (key === 'Shift') {
    SN_ARROW.strong = false;
    return;
  }
  if (key === 'ArrowLeft') SN_ARROW.left = false;
  else if (key === 'ArrowRight') SN_ARROW.right = false;
  else if (key === 'ArrowUp') SN_ARROW.up = false;
  else if (key === 'ArrowDown') SN_ARROW.down = false;
  else return;
  if (!SN_ARROW.left && !SN_ARROW.right && !SN_ARROW.up && !SN_ARROW.down) {
    SN_ARROW.state = null;
    SN_ARROW.strong = false;
  }
}

function snHandleKeyBlur() {
  snReleaseArrowKeys();
}

function snHandleVisibility() {
  try {
    if (typeof document === 'undefined' || !document || document.hidden) snReleaseArrowKeys();
  } catch (err) { /* ignore */ }
}

// 只在 window 上装一套监听：用固定 hub 防止模块被重复加载时重复绑定（新实例接管 api）
const SN_KEY_HUB = (() => {
  if (typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return null;
  try {
    let hub = window.__cyberprismSnowfallKeysV1;
    if (!hub) {
      hub = { api: null };
      hub.onDown = (ev) => { const a = hub.api; if (a && a.down) a.down(ev); };
      hub.onUp = (ev) => { const a = hub.api; if (a && a.up) a.up(ev); };
      hub.onBlur = (ev) => { const a = hub.api; if (a && a.blur) a.blur(ev); };
      hub.onVis = () => { const a = hub.api; if (a && a.vis) a.vis(); };
      window.addEventListener('keydown', hub.onDown, false);
      window.addEventListener('keyup', hub.onUp, false);
      window.addEventListener('blur', hub.onBlur, false);
      if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', hub.onVis, false);
      }
      window.__cyberprismSnowfallKeysV1 = hub;
    }
    return hub;
  } catch (err) {
    return null;
  }
})();
if (SN_KEY_HUB) {
  SN_KEY_HUB.api = { down: snHandleKeyDown, up: snHandleKeyUp, blur: snHandleKeyBlur, vis: snHandleVisibility };
}

/* ---- 互动雪雾：树梢抖雪、雪人脚边雪雾、cheer 星点（全部 hash + age 解析式） ---- */

const SN_TREE_ANCHORS = (() => {
  const arr = [];
  for (let ti = 0; ti < SN_TREES.length; ti += 1) {
    const tr = SN_TREES[ti];
    const tiers = tr.tone === 0 ? 7 : (tr.tone === 1 ? 5 : 4);
    for (let i = 0; i < tiers; i += 1) {
      const f = i / (tiers - 1);
      const yy = -tr.h * 0.125 - f * tr.h * 0.772;
      const maxLen = tr.h * 0.255 * (1 - 0.78 * f) + (tr.tone === 2 ? 1.5 : 2.5);
      const droop = tr.h * 0.055 * (1 - 0.3 * f) + 1.2;
      for (let side = -1; side <= 1; side += 2) {
        arr.push({
          ti: ti,
          dx: side * maxLen * 0.76,
          dy: yy + droop * 0.62 - 1.8,
          r: 1.7 + 0.95 * ((i + (side + 1)) % 2),
          seed: arr.length + ti * 3.7,
        });
      }
    }
    arr.push({ ti: ti, dx: 0.8, dy: -tr.h + 9, r: 2.5, seed: arr.length + 91 });
  }
  return arr;
})();

function snDustPass(ctx, cfg, time, fx, bs, baseY, amp, age, kind) {
  if (amp <= 0.006 || age > 1.3) return;
  const ax = SNOWMAN_X;
  if (kind <= 1) {
    // kind 0 = gust 抖树雪, kind 1 = shake 抖树雪（必须 backdrop=1 才画，下面才有树）
    const seed = 41 + kind * 7;
    const dirSign = kind === 0 && cfg.wind < 0 ? -1 : 1;
    for (let k = 0; k < SN_TREE_ANCHORS.length; k += 1) {
      if (h01(k, 1, seed) > 0.7) continue;
      const delay = h01(k, 2, seed) * 0.28;
      const t = age - delay;
      if (t < 0 || t > 0.82) continue;
      const a = SN_TREE_ANCHORS[k];
      const tr = SN_TREES[a.ti];
      const by = snGround(tr.x, cfg.accum) + 3;
      const vx = (kind === 0 ? dirSign * (16 + 30 * amp) : (h01(k, 4, 91) - 0.5) * 42)
        + (h01(k, 4, 55) - 0.5) * 16;
      const vy0 = 4 + h01(k, 5, 57) * 14;
      const gg = 88 + h01(k, 6, 59) * 72;
      const x = tr.x + a.dx + vx * t;
      const y = by + a.dy + vy0 * t + 0.5 * gg * t * t;
      if (y > 480) continue;
      const life = 1 - t / 0.82;
      const alpha = (0.68 + 0.3 * h01(k, 7, 61)) * life * Math.min(1, amp * 1.5 + 0.25);
      const rr = a.r * (0.8 + 0.35 * h01(k, 8, 63)) * (0.85 + 0.3 * life);
      const trailX = x - vx * 0.06;
      const trailY = y - (vy0 + gg * t) * 0.06;
      ctx.strokeStyle = col(238, 248, 255, alpha * 0.3, bs);
      ctx.lineWidth = rr * 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(trailX, trailY);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = col(242, 250, 255, alpha, bs);
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * 0.72, h01(k, 9, 65) * 3, 0, TAU);
      ctx.fill();
      if (rr > 1.45) {
        ctx.fillStyle = col(255, 255, 255, alpha * 0.7, bs);
        ctx.beginPath();
        ctx.arc(x - rr * 0.25, y - rr * 0.25, rr * 0.32, 0, TAU);
        ctx.fill();
      }
    }
    return;
  }
  // kind 2 = gust 雪人脚边雪雾, kind 3 = shake 雪人周围雪雾（backdrop=0 也看得到）
  const seed = kind === 2 ? 120 : 190;
  const dirSign = kind === 2 && cfg.wind < 0 ? -1 : 1;
  for (let k = 0; k < 12; k += 1) {
    const delay = h01(k, 1, seed) * 0.2;
    const t = age - delay;
    if (t < 0 || t > 0.78) continue;
    const fromShoulder = k % 3 === 0;
    const side = k % 2 === 0 ? -1 : 1;
    const ox = ax + (fromShoulder ? side * 23 : side * (22 + h01(k, 2, seed + 1) * 20));
    const oy = baseY + (fromShoulder ? -110 : -2 + h01(k, 3, seed + 2) * 5);
    const vx = (kind === 2 ? dirSign * 26 : side * 18) * (0.6 + h01(k, 4, seed + 3)) + side * 10;
    const vy = fromShoulder ? -8 - h01(k, 5, seed + 4) * 10 : -14 - h01(k, 5, seed + 5) * 16;
    const x = ox + vx * t;
    const y = oy + vy * t + (fromShoulder ? 34 : -6) * t * t;
    const rad = 6 + 13 * t + h01(k, 6, seed + 6) * 4;
    const alpha = amp * (1 - t / 0.78) * (fromShoulder ? 0.34 : 0.5);
    snGlow(ctx, x, y, rad * 1.5, rad, 226, 242, 255, alpha, bs);
  }
  for (let k = 0; k < 18; k += 1) {
    const delay = h01(k, 11, seed) * 0.26;
    const t = age - delay;
    if (t < 0 || t > 0.9) continue;
    const side = h01(k, 12, seed) < 0.5 ? -1 : 1;
    const ox = ax + side * (12 + h01(k, 13, seed) * 26);
    const oy = baseY - 2 - h01(k, 14, seed) * 62;
    const vx = (kind === 2 ? dirSign * 28 : side * 20) * (0.5 + h01(k, 15, seed))
      + (h01(k, 16, seed) - 0.5) * 24;
    const vy = -16 - h01(k, 17, seed) * 26;
    const x = ox + vx * t;
    const y = oy + vy * t + 0.5 * 150 * t * t;
    if (y > 480) continue;
    const life = 1 - t / 0.9;
    const rr = (1.0 + h01(k, 18, seed) * 1.6) * (0.75 + 0.25 * life);
    ctx.fillStyle = col(245, 251, 255, amp * life * 0.85, bs);
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, TAU);
    ctx.fill();
  }
}

function snCheerSparkles(ctx, baseY, fx, bs) {
  const age = fx.cheerAge;
  const ax = SNOWMAN_X;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 14; k += 1) {
    const delay = h01(k, 1, 71) * 0.12;
    const t = age - delay;
    if (t < 0 || t > 0.9) continue;
    const life = 1 - t / 0.9;
    const fromHead = k < 8;
    const ang = -PI * (0.12 + 0.76 * h01(k, 2, 73));
    const sp = 34 + h01(k, 3, 75) * 62;
    const ox = ax + (fromHead ? (h01(k, 4, 77) - 0.5) * 30 : (k % 2 ? 27 : -27));
    const oy = baseY - (fromHead ? 172 + h01(k, 5, 79) * 8 : 120 + h01(k, 5, 79) * 12);
    const x = ox + Math.cos(ang) * sp * t * (fromHead ? 1.15 : 0.9) + fx.roll * 14;
    const y = oy + Math.sin(ang) * sp * t + 75 * t * t;
    const r = (1.6 + h01(k, 6, 81) * 2.3) * (0.6 + 0.4 * life);
    const tw = 0.55 + 0.45 * Math.sin(age * 30 + k * 1.7);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(h01(k, 7, 83) * 2.2 + age * (h01(k, 8, 85) - 0.5) * 4);
    ctx.globalAlpha = Math.min(1, fx.cheer * 1.2) * (0.45 + 0.55 * life) * (0.6 + 0.4 * tw);
    ctx.fillStyle = col(255, 248, 226, 0.95, bs);
    snStarShape(ctx, r, 1.15);
    ctx.fill();
    if (k < 5) {
      ctx.globalAlpha *= 0.7;
      ctx.fillStyle = col(238, 246, 255, 0.9, bs);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  const glow = fx.cheer * 0.2 * Math.max(0, Math.sin(age * 6));
  if (glow > 0.01) snGlow(ctx, ax + 2, baseY - 170, 42, 36, 255, 244, 214, glow, bs);
  ctx.restore();
}

function snDrawBurstDust(ctx, cfg, time, fx, baseY, bs) {
  if (fx.gust <= 0.005 && fx.shake <= 0.005 && fx.cheer <= 0.005) return;
  ctx.save();
  if (cfg.backdrop) {
    // 树梢抖雪只在有树（backdrop=1）时出现；backdrop=0 时树不存在，不能留“悬空树雪”
    snDustPass(ctx, cfg, time, fx, bs, baseY, fx.gust, fx.gustAge, 0);
    snDustPass(ctx, cfg, time, fx, bs, baseY, fx.shake, fx.shakeAge, 1);
  }
  snDustPass(ctx, cfg, time, fx, bs, baseY, fx.gust, fx.gustAge, 2);
  snDustPass(ctx, cfg, time, fx, bs, baseY, fx.shake, fx.shakeAge, 3);
  if (fx.cheer > 0.005) snCheerSparkles(ctx, baseY, fx, bs);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 场景合成 + 对外 draw                                                  */
/* ------------------------------------------------------------------ */

function snDrawScene(ctx, cfg, time, phase, slot, fx) {
  const bs = cfg.bright / 255;
  if (cfg.backdrop) {
    snDrawSky(ctx, time, bs);
    snDrawMoon(ctx, time, bs);
    snDrawClouds(ctx, cfg, time, bs, fx);
  }
  const cached = snTerrainCache(ctx, slot, cfg, bs);
  let blitted = false;
  if (cached) blitted = snBlitTerrain(ctx, cached, fx.roll * 6);
  if (!blitted) snDrawTerrain(ctx, cfg, bs);

  const baseY = snGround(SNOWMAN_X, cfg.accum) + 3;
  snDrawFootprints(ctx, baseY, fx.build / 100, bs);
  snDrawSparkles(ctx, cfg, time, bs);
  snDrawSnowman(ctx, cfg, time, phase, bs, fx);
  snDrawBurstDust(ctx, cfg, time, fx, baseY, bs);
  if (cfg.backdrop) snDrawVignette(ctx, bs);
  snDrawFlakes(ctx, cfg, time, phase, bs, fx);
}

/**
 * 渲染入口（320 逻辑坐标）。
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x?:number,y?:number,size?:number,tt?:number,sp?:number,phase?:number,el?:object,slot?:any,count?:number,alpha?:number}} options
 */
export function draw(ctx, options = {}) {
  if (!ctx || typeof ctx.save !== 'function' || typeof ctx.restore !== 'function' || typeof ctx.beginPath !== 'function') return;
  const opt = options && typeof options === 'object' ? options : {};
  const nx = Number(opt.x);
  const ny = Number(opt.y);
  const ns = Number(opt.size);
  const ntt = Number(opt.tt);
  const nsp = Number(opt.sp);
  const nph = Number(opt.phase);
  const na = Number(opt.alpha);
  const x = Number.isFinite(nx) ? nx : 160;
  const y = Number.isFinite(ny) ? ny : 160;
  const size = Number.isFinite(ns) && ns > 0 ? ns : 160;
  const tt = Number.isFinite(ntt) ? ntt : 0;
  const sp = Number.isFinite(nsp) ? nsp : 1;
  const phase = Number.isFinite(nph) ? nph : 0;
  const alpha = Number.isFinite(na) ? snClamp(na, 0, 1) : 1;
  if (alpha <= 0.002) return;

  const cfg = snReadConfig(opt.el);
  const slot = opt.slot === undefined || opt.slot === null ? 0 : opt.slot;
  const sc = size / 240;
  const time = tt * sp;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  ctx.translate(-240, -240);
  if (cfg.mirror) {
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
  }
  ctx.beginPath();
  ctx.rect(0, 0, 480, 480);
  ctx.clip();
  const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  ctx.globalAlpha = prevAlpha * alpha;

  const live = snLiveStateFor(ctx, slot);
  const fx = snTickLive(live, cfg, time);
  snDrawScene(ctx, cfg, time, phase, slot, fx);

  SN_LAST_STATE = live;
  SN_LAST_DRAW_AT = snNowMs();

  ctx.restore();
}
