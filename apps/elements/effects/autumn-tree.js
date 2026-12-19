/**
 * 特效 · 秋日落叶树（autumn-tree）
 *
 * 480×480 的秋日金色时刻：冷蓝灰天空向暖杏/金橙过渡，低角度暖阳带着大柔光晕，
 * 远山、雾气、秋色林带与一条蜿蜒的土路一路退到天边。主体是一棵成年秋树，
 * 树根固定在 (246, 422)，四个树种各有独立的骨架、树皮、叶形与配色：
 *   - 枫树：宽展花瓶形树冠，深褐主干分叉出多根斜展主枝，掌状五裂枫叶
 *     红 / 朱红 / 橙 / 金交错，逆光边缘发亮；
 *   - 银杏：挺拔卵形树冠，深灰褐纵裂树干，扇形银杏叶（短柄、中央浅裂），
 *     金黄 / 柠檬 / 橙黄，枝条向上伸展；
 *   - 梧桐：最宽大的伞形树冠与粗壮主干，奶白 / 橄榄 / 浅褐斑驳树皮，
 *     宽大掌状叶从黄绿到古铜，枝下挂着几颗球形梧桐果；
 *   - 白桦：纤细银白主干与一根细副干，黑色皮孔 / 横纹，上扬外展的细枝，
 *     小菱形锯齿叶金黄 / 橙黄，树冠轻盈通透。
 * 树冠不是实心圆：后层叶簇暗、前层叶簇亮，叶簇由多个小团簇 + 空隙拼成，
 * 透过叶隙能看到枝条、天空与远山。地面有草色、土路、树影与按树种配色的
 * 落叶堆 / 落叶层；atBackdrop=0 时只保留树、飘叶、树下柔影与落叶堆。
 *
 * 落叶（解析式、单帧、按 time 连续）：
 *   - 基础 atLeaves 个叶槽：hash 决定起点（树冠叶簇内外）、周期（4–9s）、
 *     横向风漂、摆幅 / 频率、旋转 / 翻面相位、大小 / 调色板、远近景深；
 *   - 下落是重力加速 + 湍流 + 摆动 + 风漂 + 翻面（横向缩放），落地前淡出；
 *   - BOOT 短按（JS: B）/ 摇一摇（JS: S）额外生成一批爆发叶槽 + 地面卷叶，
 *     树冠 / 主枝随 gust 与 shake 摆动并逐渐衰减；长按（N）切换下一树种；
 *   - 方向键 = roll / pitch 倾斜（Shift 加强）；无按键时用合成慢摆
 *     roll = 0.12·sin(0.23t+1), pitch = 0.10·sin(0.37t)；atImu=0 时忽略倾斜 /
 *     摇一摇（合成慢摆也归零），但 BOOT 短/长按仍然有效。
 *
 * 性能：天空 / 远山 / 原野 / 树皮枝干 / 叶簇 / 地面落叶层按 canvas+slot 懒缓存
 * 到离屏 canvas（键含所有影响画面的配置；无 DOM 时退回纯矢量直绘）。每帧只剩
 * 少量 drawImage（树干 1 张 + 各叶簇 + 落叶 sprite）和解析式风摆、飘叶、光尘。
 * 所有交互状态、随机相位与缓存都按 canvas + slot 用 WeakMap 隔离，不依赖
 * window 单例画布，不引用外部图片 / 字体，也不整屏清空外部画布。
 */
export const meta = {
  kind: 24,
  id: 'autumn-tree',
  uid: 'effects&AutumnTree001',
  label: '秋日落叶树',
  group: '特效',
  hint: '枫树 / 银杏 / 梧桐 / 白桦 · 随机落叶 · 摇一摇 / 倾斜互动',
};

export const DEFAULTS = {
  atSpecies: 0,
  atSize: 1.0,
  atLeaves: 70,
  atLeafSize: 1.0,
  atFallSpeed: 1.0,
  atWind: 18,
  atGround: 55,
  atBright: 255,
  atBackdrop: 1,
  atImu: 1,
  atMirror: 0,
};

export const CONTROLS = [
  { type: 'group', group: 'treeKind', label: '树种 · 树形' },
  {
    key: 'atSpecies', label: '树种', type: 'select', group: 'treeKind',
    options: [
      { value: 0, label: '枫树' },
      { value: 1, label: '银杏' },
      { value: 2, label: '梧桐' },
      { value: 3, label: '白桦' },
    ],
  },
  { key: 'atSize', label: '树的大小', type: 'number', min: 0.55, max: 1.4, step: 0.05, group: 'treeKind' },
  { key: 'atLeafSize', label: '叶片大小', type: 'number', min: 0.65, max: 1.6, step: 0.05, group: 'treeKind' },
  { key: 'atGround', label: '落叶铺地', type: 'number', min: 0, max: 100, step: 1, group: 'treeKind' },
  { type: 'group', group: 'treeFall', label: '落叶 · 风' },
  { key: 'atLeaves', label: '落叶密度', type: 'number', min: 20, max: 160, step: 2, group: 'treeFall' },
  { key: 'atFallSpeed', label: '飘落速度', type: 'number', min: 0.5, max: 2.0, step: 0.05, group: 'treeFall' },
  { key: 'atWind', label: '风力（左− / 右＋）', type: 'number', min: -100, max: 100, step: 1, group: 'treeFall' },
  {
    key: 'atImu', label: 'IMU 互动', type: 'check', group: 'treeFall',
    help: '摇一摇爆发落叶 / 倾斜吹动；BOOT 短按摇树、长按换树种',
  },
  { type: 'group', group: 'treeMood', label: '画面 · 氛围' },
  { key: 'atBright', label: '亮度', type: 'number', min: 40, max: 255, step: 1, group: 'treeMood' },
  { key: 'atBackdrop', label: '秋日背景', type: 'check', group: 'treeMood' },
  {
    key: 'atMirror', label: '元素内镜像', type: 'check', group: 'treeMood',
    help: '设备已有全局镜像；这是额外的元素内翻转',
  },
];

/** CSV 顺序 = DEFAULTS 键序：species,size,leaves,leafSize,fallSpeed,wind,ground,bright,backdrop,imu,mirror */
export const CFG_LEN = 11;

/* ------------------------------------------------------------------ */
/* 配置读取：缺失 / 非法回退 DEFAULTS，数值夹取，布尔转 1/0               */
/* ------------------------------------------------------------------ */

const AT_RANGES = {
  atSpecies: [0, 3, 1],
  atSize: [0.55, 1.4, 0],
  atLeaves: [20, 160, 1],
  atLeafSize: [0.65, 1.6, 0],
  atFallSpeed: [0.5, 2.0, 0],
  atWind: [-100, 100, 1],
  atGround: [0, 100, 1],
  atBright: [40, 255, 1],
};
const AT_FLAGS = ['atBackdrop', 'atImu', 'atMirror'];

function atClamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function atNum(el, key) {
  const range = AT_RANGES[key];
  const def = DEFAULTS[key];
  let raw = el ? el[key] : undefined;
  if (raw === undefined || raw === null || raw === '') return def;
  if (typeof raw === 'boolean') raw = raw ? 1 : 0;
  let v = Number(raw);
  if (!Number.isFinite(v)) return def;
  v = atClamp(v, range[0], range[1]);
  if (range[2]) v = Math.round(v);
  return v;
}

function atFlag(el, key) {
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

function atReadConfig(el) {
  const src = el && (typeof el === 'object' || typeof el === 'function') ? el : {};
  return {
    species: atNum(src, 'atSpecies'),
    size: atNum(src, 'atSize'),
    leaves: atNum(src, 'atLeaves'),
    leafSize: atNum(src, 'atLeafSize'),
    speed: atNum(src, 'atFallSpeed'),
    wind: atNum(src, 'atWind'),
    ground: atNum(src, 'atGround'),
    bright: atNum(src, 'atBright'),
    backdrop: atFlag(src, 'atBackdrop'),
    imu: atFlag(src, 'atImu'),
    mirror: atFlag(src, 'atMirror'),
  };
}

/** CSV (11)：species,size,leaves,leafSize,fallSpeed,wind,ground,bright,backdrop,imu,mirror */
export function configValues(el) {
  const c = atReadConfig(el);
  return [c.species, c.size, c.leaves, c.leafSize, c.speed, c.wind, c.ground, c.bright, c.backdrop, c.imu, c.mirror];
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                            */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const PI = Math.PI;
const DESIGN = 480;
const BASE_X = 246;          // 树根锚点（设计坐标）
const BASE_Y = 422;
const OVER = 14;             // 背景缓存外扩（视差留边），设计 px
const PX = 2;                // 离屏缓存像素倍率
const LEAF_BOX = 72;         // 叶形 sprite 画布尺寸

function atRgba(r, g, b, a, bs) {
  const k = bs === undefined ? 1 : bs;
  const R = atClamp(Math.round(r * k), 0, 255);
  const G = atClamp(Math.round(g * k), 0, 255);
  const B = atClamp(Math.round(b * k), 0, 255);
  const A = a === undefined ? 1 : atClamp(a, 0, 1);
  return `rgba(${R},${G},${B},${Math.round(A * 1000) / 1000})`;
}

function atCss(c, a, bs) {
  return atRgba(c[0], c[1], c[2], a === undefined ? 1 : a, bs === undefined ? 1 : bs);
}

function atMix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function atH(i, k, seed) {
  const v = Math.sin(i * 127.1 + k * 311.7 + (seed || 0) * 71.73 + 19.19) * 43758.5453123;
  return v - Math.floor(v);
}

/** 确定性 PRNG（mulberry32）。 */
function atMulberry(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function atWrap(v, span) {
  const r = v % span;
  return r < 0 ? r + span : r;
}

function atSpan(v, a, b) {
  if (v <= a) return 0;
  if (v >= b) return 1;
  return (v - a) / (b - a);
}

function atSmooth(t) {
  const u = atClamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/** 线性渐变（mock ctx 缺能力时退化为首色）。 */
function atLinear(ctx, x0, y0, x1, y1, stops) {
  try {
    if (typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (let i = 0; i < stops.length; i += 1) g.addColorStop(stops[i][0], stops[i][1]);
      return g;
    }
  } catch (err) { /* ignore */ }
  return stops.length ? stops[0][1] : '#000';
}

function atRadial(ctx, x0, y0, r0, x1, y1, r1, stops) {
  try {
    if (typeof ctx.createRadialGradient === 'function') {
      const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
      for (let i = 0; i < stops.length; i += 1) g.addColorStop(stops[i][0], stops[i][1]);
      return g;
    }
  } catch (err) { /* ignore */ }
  return stops.length ? stops[0][1] : '#000';
}

function atEllipse(ctx, x, y, rx, ry, rot, a0, a1) {
  const RRX = Math.max(0.01, rx);
  const RRY = Math.max(0.01, ry);
  const s = a0 === undefined ? 0 : a0;
  const e = a1 === undefined ? TAU : a1;
  if (typeof ctx.ellipse === 'function') {
    ctx.ellipse(x, y, RRX, RRY, rot || 0, s, e);
  } else {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.scale(RRX, RRY);
    ctx.arc(0, 0, 1, s, e);
    ctx.restore();
  }
}

/** 柔光椭圆（径向渐变到透明）；用于阴影、雾气、光晕。 */
function atSoft(ctx, x, y, rx, ry, rot, rgb, alpha, bs, inner) {
  if (!(rx > 0) || !(ry > 0) || !(alpha > 0.001)) return;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const i0 = inner === undefined ? 0 : inner;
  const g = atRadial(ctx, 0, 0, i0, 0, 0, 1, [
    [0, atRgba(rgb[0], rgb[1], rgb[2], alpha, bs)],
    [0.5, atRgba(rgb[0], rgb[1], rgb[2], alpha * 0.58, bs)],
    [0.82, atRgba(rgb[0], rgb[1], rgb[2], alpha * 0.16, bs)],
    [1, atRgba(rgb[0], rgb[1], rgb[2], 0, bs)],
  ]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function atFillCircle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.01, r), 0, TAU);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* 叶形：4 个树种 × 3 个色系 × 4 个明暗级 = 12 个 sprite 变体             */
/* ------------------------------------------------------------------ */

const AT_LEAF_COLORS = [
  // 0 枫：绯红 / 朱橙 / 琥珀金
  [
    { deep: [76, 12, 24], mid: [152, 24, 30], bright: [226, 58, 32], vein: [255, 178, 112] },
    { deep: [104, 28, 16], mid: [216, 58, 26], bright: [255, 128, 38], vein: [255, 214, 144] },
    { deep: [130, 74, 12], mid: [238, 148, 30], bright: [255, 214, 86], vein: [255, 244, 190] },
  ],
  // 1 银杏：金 / 柠檬 / 橙金
  [
    { deep: [166, 102, 12], mid: [244, 186, 40], bright: [255, 234, 108], vein: [255, 248, 198] },
    { deep: [180, 138, 22], mid: [252, 216, 70], bright: [255, 247, 164], vein: [255, 252, 218] },
    { deep: [154, 84, 12], mid: [236, 146, 28], bright: [255, 200, 72], vein: [255, 236, 170] },
  ],
  // 2 梧桐：橄榄黄 / 金棕 / 古铜
  [
    { deep: [82, 78, 24], mid: [146, 138, 46], bright: [208, 186, 86], vein: [246, 230, 170] },
    { deep: [116, 80, 22], mid: [204, 154, 50], bright: [246, 206, 100], vein: [250, 234, 170] },
    { deep: [82, 42, 18], mid: [156, 86, 36], bright: [208, 136, 60], vein: [246, 216, 160] },
  ],
  // 3 白桦：柠檬金 / 橙 / 暖浅金
  [
    { deep: [134, 94, 16], mid: [232, 178, 40], bright: [255, 222, 90], vein: [255, 244, 180] },
    { deep: [132, 62, 12], mid: [226, 122, 28], bright: [255, 174, 56], vein: [255, 226, 150] },
    { deep: [150, 112, 26], mid: [242, 200, 68], bright: [255, 236, 128], vein: [255, 248, 196] },
  ],
];
const AT_LEVEL_K = [0.60, 0.80, 1.0, 1.07];
const AT_LEVEL_LIFT = [0, 0, 0, 10];

/** 调色（含明暗级与亮度乘子）；返回深 / 中 / 亮 / 叶脉 / 受光边五组 RGB。 */
function atLeafPalette(sp, variant, bs) {
  const family = (variant >> 2) % 3;
  const lv = variant & 3;
  const src = AT_LEAF_COLORS[sp][family];
  const k = AT_LEVEL_K[lv];
  const lift = AT_LEVEL_LIFT[lv];
  const cv = (c, extra) => {
    let r = c[0], g = c[1], b = c[2];
    if (lv === 0) { r = r * 0.82 + 18; g = g * 0.78 + 8; b = b * 0.82 + 14; }
    r = r * k + lift + (extra || 0);
    g = g * k + lift * 0.8 + (extra || 0) * 0.7;
    b = b * k + (extra || 0) * 0.3;
    return [atClamp(Math.round(r * bs), 0, 255), atClamp(Math.round(g * bs), 0, 255), atClamp(Math.round(b * bs), 0, 255)];
  };
  return {
    deep: cv(src.deep),
    mid: cv(src.mid),
    bright: cv(src.bright),
    vein: cv(src.vein),
    edge: cv(src.vein, 14),
  };
}

/* ---- 叶片路径（局部坐标：叶尖朝上，约 ±30 范围，画布 72×72 居中） ---- */

function atMaplePath(c) {
  c.beginPath();
  c.moveTo(0, 15);
  c.quadraticCurveTo(6, 16.5, 13.5, 20.5);
  c.quadraticCurveTo(14.5, 15, 9.5, 9.5);
  c.quadraticCurveTo(19, 9.2, 28, 4.5);
  c.quadraticCurveTo(21, 1.5, 12.5, 0.5);
  c.quadraticCurveTo(18.5, -8, 23.5, -18.5);
  c.quadraticCurveTo(15, -15.5, 8, -11);
  c.quadraticCurveTo(5.5, -22, 0.5, -31);
  c.quadraticCurveTo(-5.5, -22, -8, -11);
  c.quadraticCurveTo(-15, -15.5, -23.5, -18.5);
  c.quadraticCurveTo(-18.5, -8, -12.5, 0.5);
  c.quadraticCurveTo(-21, 1.5, -28, 4.5);
  c.quadraticCurveTo(-19, 9.2, -9.5, 9.5);
  c.quadraticCurveTo(-14.5, 15, -13.5, 20.5);
  c.quadraticCurveTo(-6, 16.5, 0, 15);
  c.closePath();
}

function atPlanePath(c) {
  c.beginPath();
  c.moveTo(0, 16);
  c.quadraticCurveTo(7.5, 18.5, 16, 21);
  c.quadraticCurveTo(16.5, 15.5, 11, 11);
  c.quadraticCurveTo(20.5, 12.5, 29.5, 7);
  c.quadraticCurveTo(23, 5.2, 15, 2.8);
  c.quadraticCurveTo(21.5, -5.5, 26, -17.5);
  c.quadraticCurveTo(18, -16.5, 9.8, -11.5);
  c.quadraticCurveTo(7.5, -22, 0, -32);
  c.quadraticCurveTo(-7.5, -22, -9.8, -11.5);
  c.quadraticCurveTo(-18, -16.5, -26, -17.5);
  c.quadraticCurveTo(-21.5, -5.5, -15, 2.8);
  c.quadraticCurveTo(-23, 5.2, -29.5, 7);
  c.quadraticCurveTo(-20.5, 12.5, -11, 11);
  c.quadraticCurveTo(-16.5, 15.5, -16, 21);
  c.quadraticCurveTo(-7.5, 18.5, 0, 16);
  c.closePath();
}

const AT_BIRCH_HALF = [0, -32, 5, -25, 9, -19, 7, -17.2, 13.2, -11.5, 11, -9.6, 17.2, -3.5, 14.8, -2, 18.5, 3, 15.4, 4.4,
  15.8, 8.8, 11.6, 8.6, 10.6, 13.8, 7, 13.4, 5.4, 18.2, 2.2, 18.4, 0, 19.5];

function atBirchPath(c) {
  const hp = AT_BIRCH_HALF;
  c.beginPath();
  c.moveTo(0, hp[1]);
  for (let i = 2; i < hp.length; i += 2) c.lineTo(hp[i], hp[i + 1]);
  for (let i = hp.length - 4; i >= 0; i -= 2) c.lineTo(-hp[i], hp[i + 1]);
  c.closePath();
}

/** 银杏叶：以 (0, 7) 为扇柄的扇形，中央有一个 V 形浅裂，外缘微波浪。 */
function atGinkgoPath(c) {
  const ax = 0;
  const ay = 7;
  c.beginPath();
  c.moveTo(ax, ay);
  c.quadraticCurveTo(-9, ay - 1, -25.5, ay - 4.2);
  for (let i = 0; i <= 9; i += 1) {
    const a = (-154 + i * 6.8) * PI / 180;
    const r = 29.5 + 1.6 * Math.sin(i * 1.45 + 0.7) - (i > 6 ? (i - 6) * 0.6 : 0);
    c.lineTo(ax + Math.cos(a) * r, ay + Math.sin(a) * r);
  }
  c.lineTo(ax + 1.2, ay - 19.5);
  c.lineTo(ax + 3.2, ay - 18.5);
  for (let i = 0; i <= 9; i += 1) {
    const a = (-84 + i * 6.8) * PI / 180;
    const r = 29.5 + 1.6 * Math.sin((9 - i) * 1.45 + 0.7);
    c.lineTo(ax + Math.cos(a) * r, ay + Math.sin(a) * r);
  }
  c.quadraticCurveTo(10, ay + 4, ax, ay);
  c.closePath();
}

function atLeafFill(c, sp, pal) {
  const g = atLinear(c, 0, 24, 0, -30, [
    [0, atCss(pal.deep)],
    [0.46, atCss(pal.mid)],
    [0.86, atCss(pal.bright)],
    [1, atCss(pal.edge)],
  ]);
  c.fillStyle = g;
  c.fill();
}

function atVein(c, x0, y0, cx, cy, x1, y1, w, col) {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x0, y0);
  c.quadraticCurveTo(cx, cy, x1, y1);
  c.stroke();
}

/** 在局部（约 72×72，中心原点）画出完整叶片：填充渐变、叶脉、叶柄、亮边。 */
function atLeafShape(c, sp, pal, bs) {
  const v = atRgba(pal.vein[0], pal.vein[1], pal.vein[2], 0.5, 1);
  const vSoft = atRgba(pal.vein[0], pal.vein[1], pal.vein[2], 0.28, 1);
  const dark = atRgba(pal.deep[0], pal.deep[1], pal.deep[2], 0.55, 1);
  if (sp === 0) {
    atMaplePath(c);
    atLeafFill(c, sp, pal);
    c.strokeStyle = atRgba(pal.edge[0], pal.edge[1], pal.edge[2], 0.34, 1);
    c.lineWidth = 0.8;
    c.stroke();
    atVein(c, 0, 14.5, -2, -8, 0.5, -27, 1.25, v);
    atVein(c, 0, 12.5, 8, -2, 20.5, -15.5, 1.05, v);
    atVein(c, 0, 13.5, 13, 6, 24.5, 4.5, 1.0, v);
    atVein(c, 0, 14, 8, 16, 11.5, 18.6, 0.8, vSoft);
    atVein(c, 0, 12.5, -8, -2, -20.5, -15.5, 1.05, v);
    atVein(c, 0, 13.5, -13, 6, -24.5, 4.5, 1.0, v);
    atVein(c, 0, 14, -8, 16, -11.5, 18.6, 0.8, vSoft);
    atVein(c, 3.6, -8, 7.5, -14, 9, -22, 0.6, vSoft);
    atVein(c, 10, 4.5, 15, 2, 20, 0, 0.6, vSoft);
    atVein(c, -3.6, -8, -7.5, -14, -9, -22, 0.6, vSoft);
    // 叶柄
    c.strokeStyle = dark;
    c.lineWidth = 1.8;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 14.5);
    c.quadraticCurveTo(1.5, 24, 3.6, 33);
    c.stroke();
  } else if (sp === 1) {
    atGinkgoPath(c);
    atLeafFill(c, sp, pal);
    c.strokeStyle = atRgba(pal.edge[0], pal.edge[1], pal.edge[2], 0.36, 1);
    c.lineWidth = 0.75;
    c.stroke();
    // 放射叶脉
    c.lineCap = 'round';
    for (let i = 0; i <= 10; i += 1) {
      const a = (-152 + i * 12.4) * PI / 180;
      const r1 = 26 + 1.6 * Math.sin(i * 1.2);
      c.strokeStyle = i % 2 === 0 ? vSoft : atRgba(pal.vein[0], pal.vein[1], pal.vein[2], 0.22, 1);
      c.lineWidth = i === 5 || i === 6 ? 0.9 : 0.65;
      c.beginPath();
      c.moveTo(0, 7);
      c.quadraticCurveTo(Math.cos(a - 0.08) * r1 * 0.55, 7 + Math.sin(a - 0.08) * r1 * 0.55,
        Math.cos(a) * r1, 7 + Math.sin(a) * r1);
      c.stroke();
    }
    // 小短柄
    c.strokeStyle = dark;
    c.lineWidth = 1.9;
    c.beginPath();
    c.moveTo(0, 7);
    c.quadraticCurveTo(1.4, 18, 2.6, 33);
    c.stroke();
  } else if (sp === 2) {
    atPlanePath(c);
    atLeafFill(c, sp, pal);
    c.strokeStyle = atRgba(pal.edge[0], pal.edge[1], pal.edge[2], 0.34, 1);
    c.lineWidth = 0.85;
    c.stroke();
    atVein(c, 0, 15.5, -2, -8, 0.5, -28, 1.5, v);
    atVein(c, 0, 13.5, 9, -3, 22.5, -15, 1.3, v);
    atVein(c, 0, 14.5, 14, 5, 26, 6.5, 1.2, v);
    atVein(c, 0, 15, 8, 15, 13.5, 19, 0.95, vSoft);
    atVein(c, 0, 13.5, -9, -3, -22.5, -15, 1.3, v);
    atVein(c, 0, 14.5, -14, 5, -26, 6.5, 1.2, v);
    atVein(c, 0, 15, -8, 15, -13.5, 19, 0.95, vSoft);
    atVein(c, 4, -8, 8, -13, 11, -21, 0.7, vSoft);
    atVein(c, 12, 4, 17, 1, 21.5, -2, 0.7, vSoft);
    atVein(c, -4, -8, -8, -13, -11, -21, 0.7, vSoft);
    c.strokeStyle = dark;
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 15);
    c.quadraticCurveTo(1.5, 25, 3.4, 33);
    c.stroke();
  } else {
    atBirchPath(c);
    atLeafFill(c, sp, pal);
    c.strokeStyle = atRgba(pal.edge[0], pal.edge[1], pal.edge[2], 0.34, 1);
    c.lineWidth = 0.7;
    c.stroke();
    atVein(c, 0, 18, 0, 0, 0, -28, 1.2, v);
    for (let i = 0; i < 4; i += 1) {
      const y = 12 - i * 9.2;
      atVein(c, 0, y, 7, y - 4, 15.5 - i * 1.1, y - 10 - i * 0.8, 0.7, vSoft);
      atVein(c, 0, y, -7, y - 4, -15.5 + i * 1.1, y - 10 - i * 0.8, 0.7, vSoft);
    }
    c.strokeStyle = dark;
    c.lineWidth = 1.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(0, 18);
    c.quadraticCurveTo(0.6, 25, 2.2, 33);
    c.stroke();
  }
}

/* ---- 叶形 sprite 图集（按树种 + 亮度缓存；全局只存小图，LRU 8 套） ---- */

const AT_SPRITE_CACHE = new Map();

function atCanCanvas() {
  try {
    return typeof document !== 'undefined' && !!document && typeof document.createElement === 'function';
  } catch (err) {
    return false;
  }
}

function atNewCanvas(w, h) {
  if (!atCanCanvas()) return null;
  try {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    const c = cv.getContext && cv.getContext('2d');
    if (!c) return null;
    return { canvas: cv, ctx: c };
  } catch (err) {
    return null;
  }
}

/** 返回 12 张 72×72 的叶形 sprite；无 DOM 或失败返回 null（调用方走矢量）。 */
function atLeafSprites(sp, bs, bright) {
  const key = `${sp}|${bright}`;
  const hit = AT_SPRITE_CACHE.get(key);
  if (hit) {
    AT_SPRITE_CACHE.delete(key);
    AT_SPRITE_CACHE.set(key, hit);
    return hit;
  }
  const out = [];
  for (let v = 0; v < 12; v += 1) {
    const nc = atNewCanvas(LEAF_BOX, LEAF_BOX);
    if (!nc) return null;
    const c = nc.ctx;
    c.save();
    c.translate(LEAF_BOX / 2, LEAF_BOX / 2 + 1);
    atLeafShape(c, sp, atLeafPalette(sp, v, bs), bs);
    c.restore();
    out.push(nc.canvas);
  }
  AT_SPRITE_CACHE.set(key, out);
  if (AT_SPRITE_CACHE.size > 16) {
    const first = AT_SPRITE_CACHE.keys().next().value;
    AT_SPRITE_CACHE.delete(first);
  }
  return out;
}

/** 无 sprite 时的矢量叶：在 (x,y) 按 size（sprite 框宽）、rot、flip 画一片叶子。 */
function atLeafVector(ctx, sp, variant, x, y, size, rot, flip, bs, scaleY) {
  const k = size / LEAF_BOX;
  const sy = scaleY === undefined ? 1 : scaleY;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(k * (flip < 0 ? -1 : 1), k * sy);
  ctx.translate(0, -1);
  atLeafShape(ctx, sp, atLeafPalette(sp, variant, bs), bs);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 树骨架：三次贝塞尔枝干 + 手工脚手架 + 程序化小枝                        */
/* ------------------------------------------------------------------ */

function atCubicP(p, t) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p[0] + b * p[2] + c * p[4] + d * p[6], y: a * p[1] + b * p[3] + c * p[5] + d * p[7] };
}

function atCubicT(p, t) {
  const u = 1 - t;
  return {
    x: 3 * u * u * (p[2] - p[0]) + 6 * u * t * (p[4] - p[2]) + 3 * t * t * (p[6] - p[4]),
    y: 3 * u * u * (p[3] - p[1]) + 6 * u * t * (p[5] - p[3]) + 3 * t * t * (p[7] - p[5]),
  };
}

function atCurveLen(p) {
  return Math.hypot(p[6] - p[0], p[7] - p[1]) * 1.12;
}

function atLimbW(limb, t) {
  return limb.w1 + (limb.w0 - limb.w1) * Math.pow(1 - t, limb.taper || 1);
}

/** 枝条上 t 处、沿法线偏移 off（以半宽为单位）的点。 */
function atLimbOffset(p, w0, w1, taper, t, off) {
  const P = atCubicP(p, t);
  const D = atCubicT(p, t);
  const dl = Math.hypot(D.x, D.y) || 1;
  const nx = -D.y / dl;
  const ny = D.x / dl;
  const w = w1 + (w0 - w1) * Math.pow(1 - t, taper || 1);
  return { x: P.x + nx * w * off, y: P.y + ny * w * off };
}

function atSubLimbs(limbs, parent, rng, count, depth, opts) {
  const len = atCurveLen(parent.p);
  for (let i = 0; i < count; i += 1) {
    const t = 0.28 + (i + 0.25 + rng() * 0.6) / (count + 0.1) * 0.56;
    const tc = atClamp(t, 0.2, 0.9);
    const P = atCubicP(parent.p, tc);
    const D = atCubicT(parent.p, tc);
    const dl = Math.hypot(D.x, D.y) || 1;
    const dx = D.x / dl;
    const dy = D.y / dl;
    const side = (i % 2 === 0 ? 1 : -1) * (rng() < 0.22 ? -1 : 1);
    const nx = -dy * side;
    const ny = dx * side;
    let vx = dx * 0.6 + nx * 0.84;
    let vy = dy * 0.6 + ny * 0.84 - (opts.lift === undefined ? 0.34 : opts.lift);
    const vl = Math.hypot(vx, vy) || 1;
    vx /= vl;
    vy /= vl;
    const L = len * opts.len * (1.05 - 0.3 * tc) * (0.78 + rng() * 0.46);
    const ex = P.x + vx * L;
    const ey = P.y + vy * L;
    const c1x = P.x + vx * L * 0.34 + nx * L * 0.10;
    const c1y = P.y + vy * L * 0.34 + ny * L * 0.10;
    const c2x = P.x + vx * L * 0.70 - nx * L * 0.08;
    const c2y = P.y + vy * L * 0.70 - ny * L * 0.08;
    const w0 = Math.max(0.8, atLimbW(parent, tc) * opts.wScale * (0.8 + rng() * 0.4));
    const w1 = Math.max(0.26, w0 * opts.tip * 0.86);
    limbs.push({
      p: [P.x, P.y, c1x, c1y, c2x, c2y, ex, ey],
      w0, w1, tone: parent.tone, depth, taper: 1,
    });
  }
}

function atGrowLimbs(scaffolds, seed, opt) {
  const rng = atMulberry(seed);
  const limbs = [];
  const parents = [];
  for (let i = 0; i < scaffolds.length; i += 1) {
    const s = scaffolds[i];
    const limb = { p: s.p.slice(), w0: s.w0, w1: s.w1, tone: s.tone, depth: 0, taper: 1 };
    limbs.push(limb);
    parents.push(limb);
  }
  const sub = opt.sub || {};
  const twig = opt.twig || {};
  for (let i = 0; i < parents.length; i += 1) {
    const kids = limbs.length;
    atSubLimbs(limbs, parents[i], rng, sub.count || 4, 1, sub);
    const endKids = limbs.length;
    for (let k = kids; k < endKids; k += 1) {
      atSubLimbs(limbs, limbs[k], rng, twig.count || 3, 2, twig);
    }
    if (opt.droop) {
      const parent = parents[i];
      for (let j = 0; j < opt.droop; j += 1) {
        const t = 0.42 + rng() * 0.5;
        const P = atCubicP(parent.p, t);
        const side = rng() < 0.5 ? -1 : 1;
        const L = 10 + rng() * 17;
        const ex = P.x + side * L * (0.45 + rng() * 0.35);
        const ey = P.y + L * (0.38 + rng() * 0.38);
        const c1x = P.x + side * L * 0.25;
        const c1y = P.y + L * 0.06;
        const c2x = P.x + side * L * 0.52;
        const c2y = P.y + L * 0.22;
        limbs.push({
          p: [P.x, P.y, c1x, c1y, c2x, c2y, ex, ey],
          w0: Math.max(0.9, atLimbW(parent, t) * 0.34), w1: 0.4, tone: parent.tone, depth: 2, taper: 1.2,
        });
      }
    }
  }
  return limbs;
}

/* ---- 树皮调色 ---- */

const AT_WOOD_PAL = [
  { shade: [48, 30, 22], mid: [92, 58, 40], lit: [142, 98, 66], hi: [200, 150, 98], dark: [26, 16, 11], light: [182, 134, 90] },
  { shade: [40, 31, 25], mid: [80, 62, 47], lit: [124, 100, 76], hi: [178, 148, 112], dark: [23, 17, 13], light: [156, 132, 104] },
  { shade: [128, 116, 92], mid: [178, 164, 134], lit: [218, 204, 172], hi: [246, 233, 202], dark: [82, 70, 50], light: [238, 224, 194] },
  { shade: [120, 118, 108], mid: [196, 194, 178], lit: [236, 231, 214], hi: [255, 247, 229], dark: [40, 36, 31], light: [255, 250, 238] },
];

function atLimbPoly(c, p, w0, w1, taper, N) {
  const n = N || 14;
  const lx = [], ly = [], rx = [], ry = [];
  for (let i = 0; i <= n; i += 1) {
    const t = i / n;
    const P = atCubicP(p, t);
    const D = atCubicT(p, t);
    const dl = Math.hypot(D.x, D.y) || 1;
    const nx = -D.y / dl;
    const ny = D.x / dl;
    const w = Math.max(0.3, w1 + (w0 - w1) * Math.pow(1 - t, taper || 1));
    lx.push(P.x + nx * w); ly.push(P.y + ny * w);
    rx.push(P.x - nx * w); ry.push(P.y - ny * w);
  }
  c.beginPath();
  c.moveTo(lx[0], ly[0]);
  for (let i = 1; i <= n; i += 1) c.lineTo(lx[i], ly[i]);
  for (let i = n; i >= 0; i -= 1) c.lineTo(rx[i], ry[i]);
  c.closePath();
  return { lx, ly, rx, ry };
}

function atBarkStreaks(c, p, w0, w1, taper, rng, bs, kind, strength) {
  const pal = AT_WOOD_PAL[kind];
  const count = Math.max(4, Math.round(w0 * 1.2 * (strength || 1)));
  c.lineCap = 'round';
  for (let i = 0; i < count; i += 1) {
    const t0 = 0.02 + rng() * 0.88;
    const t1 = Math.min(0.995, t0 + 0.06 + rng() * 0.2);
    const o0 = (rng() * 2 - 1) * 0.74;
    const om = o0 + (rng() * 2 - 1) * 0.14;
    const o1 = o0 + (rng() * 2 - 1) * 0.16;
    const a = atLimbOffset(p, w0, w1, taper, t0, o0);
    const b = atLimbOffset(p, w0, w1, taper, (t0 + t1) * 0.5, om);
    const d = atLimbOffset(p, w0, w1, taper, t1, o1);
    const light = rng() < 0.2;
    const col = light ? atRgba(pal.light[0], pal.light[1], pal.light[2], 0.14 + rng() * 0.16, bs)
      : atRgba(pal.dark[0], pal.dark[1], pal.dark[2], 0.2 + rng() * 0.26, bs);
    c.strokeStyle = col;
    c.lineWidth = 0.55 + rng() * 1.15;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.quadraticCurveTo(b.x, b.y, d.x, d.y);
    c.stroke();
  }
  // 几笔横向小裂纹
  const nk = Math.max(2, Math.round(w0 * 0.34 * (strength || 1)));
  for (let i = 0; i < nk; i += 1) {
    const t = 0.05 + rng() * 0.86;
    const o = (rng() * 2 - 1) * 0.6;
    const P = atCubicP(p, t);
    const D = atCubicT(p, t);
    const dl = Math.hypot(D.x, D.y) || 1;
    const tx = D.x / dl, ty = D.y / dl;
    const w = (w1 + (w0 - w1) * Math.pow(1 - t, taper || 1));
    const off = atLimbOffset(p, w0, w1, taper, t, o);
    const half = w * (0.14 + rng() * 0.22);
    c.strokeStyle = atRgba(pal.dark[0], pal.dark[1], pal.dark[2], 0.3 + rng() * 0.2, bs);
    c.lineWidth = 0.6 + rng() * 0.6;
    c.beginPath();
    c.moveTo(off.x - tx * half, off.y - ty * half - 0.7);
    c.quadraticCurveTo(P.x, P.y - 0.1, off.x + tx * half, off.y + ty * half - 0.5);
    c.stroke();
  }
}

const AT_PLANE_MOTTLE = [
  [214, 203, 176], [188, 178, 150], [160, 148, 118], [130, 116, 90], [104, 92, 70],
  [228, 216, 190], [148, 138, 108], [172, 152, 116], [118, 110, 86],
];

function atBarkMottle(c, p, w0, w1, taper, rng, bs) {
  const count = Math.max(3, Math.round(w0 * 0.62 + 2));
  for (let i = 0; i < count; i += 1) {
    const t = 0.02 + rng() * 0.92;
    const o = (rng() * 2 - 1) * 0.7;
    const P = atLimbOffset(p, w0, w1, taper, t, o);
    const D = atCubicT(p, t);
    const w = w1 + (w0 - w1) * Math.pow(1 - t, taper || 1);
    const rx = Math.max(1.6, w * (0.24 + rng() * 0.4));
    const ry = rx * (0.42 + rng() * 0.75);
    const col = AT_PLANE_MOTTLE[Math.floor(rng() * AT_PLANE_MOTTLE.length) % AT_PLANE_MOTTLE.length];
    const rot = Math.atan2(D.y, D.x) + (rng() - 0.5) * 0.9;
    c.save();
    c.translate(P.x, P.y);
    c.rotate(rot);
    c.fillStyle = atRgba(col[0], col[1], col[2], 0.62 + rng() * 0.24, bs);
    c.beginPath();
    atEllipse(c, 0, 0, rx, ry, 0, 0, TAU);
    c.fill();
    if (rng() < 0.35) {
      c.fillStyle = atRgba(244, 232, 206, 0.35, bs);
      c.beginPath();
      atEllipse(c, -rx * 0.15, -ry * 0.2, rx * 0.5, ry * 0.35, 0.2, 0, TAU);
      c.fill();
    }
    c.restore();
  }
}

function atBarkBirch(c, p, w0, w1, taper, rng, bs, baseDark) {
  c.lineCap = 'round';
  const count = Math.max(5, Math.round(w0 * 2.1 + 3));
  if (baseDark) {
    const t = 0.015 + rng() * 0.05;
    const P = atLimbOffset(p, w0, w1, taper, t, (rng() * 2 - 1) * 0.25);
    const D = atCubicT(p, t);
    const dl = Math.hypot(D.x, D.y) || 1;
    const w = (w1 + (w0 - w1) * Math.pow(1 - t, taper || 1));
    c.save();
    c.translate(P.x, P.y);
    c.rotate(Math.atan2(D.y, D.x));
    c.fillStyle = atRgba(48, 40, 32, 0.82, bs);
    c.beginPath();
    atEllipse(c, 0, 0, w * 0.96, w * (0.28 + rng() * 0.2), 0, 0, TAU);
    c.fill();
    c.restore();
  }
  for (let i = 0; i < count; i += 1) {
    const t = 0.03 + rng() * 0.9;
    const o = (rng() * 2 - 1) * 0.66;
    const P = atLimbOffset(p, w0, w1, taper, t, o);
    const D = atCubicT(p, t);
    const dl = Math.hypot(D.x, D.y) || 1;
    const tx = D.x / dl, ty = D.y / dl;
    const w = w1 + (w0 - w1) * Math.pow(1 - t, taper || 1);
    const half = w * (0.14 + rng() * 0.58);
    const a = 0.45 + rng() * 0.45;
    c.strokeStyle = atRgba(38 + rng() * 16, 34 + rng() * 12, 30 + rng() * 10, a, bs);
    c.lineWidth = Math.max(0.55, w * (0.055 + rng() * 0.09));
    c.beginPath();
    c.moveTo(P.x - tx * half, P.y - ty * half + (rng() - 0.5) * 1.2);
    c.quadraticCurveTo(P.x + (rng() - 0.5) * 1.6, P.y + (rng() - 0.5) * 1.6,
      P.x + tx * half, P.y + ty * half + (rng() - 0.5) * 1.2);
    c.stroke();
    if (rng() < 0.28) {
      const off = w * (0.2 + rng() * 0.22);
      c.strokeStyle = atRgba(44, 40, 34, 0.38, bs);
      c.lineWidth = Math.max(0.5, w * 0.06);
      c.beginPath();
      c.moveTo(P.x - tx * half * 0.55, P.y - ty * half * 0.55 - off * 0.8);
      c.lineTo(P.x + tx * half * 0.42, P.y + ty * half * 0.42 - off * 0.8);
      c.stroke();
    }
  }
  // 菱形 / 倒三角黑斑
  const nd = Math.max(1, Math.round(w0 * 0.62));
  for (let i = 0; i < nd; i += 1) {
    const t = 0.08 + rng() * 0.82;
    const o = (rng() * 2 - 1) * 0.45;
    const P = atLimbOffset(p, w0, w1, taper, t, o);
    const D = atCubicT(p, t);
    const w = w1 + (w0 - w1) * Math.pow(1 - t, taper || 1);
    c.save();
    c.translate(P.x, P.y);
    c.rotate(Math.atan2(D.y, D.x));
    c.fillStyle = atRgba(40, 36, 31, 0.7 + rng() * 0.2, bs);
    c.beginPath();
    const l = w * (0.32 + rng() * 0.35);
    const hh = w * (0.16 + rng() * 0.16);
    c.moveTo(-l, 0);
    c.quadraticCurveTo(-l * 0.2, -hh * 1.1, l, 0);
    c.quadraticCurveTo(-l * 0.2, hh * 1.1, -l, 0);
    c.closePath();
    c.fill();
    c.restore();
  }
}

/**
 * 画一根带渐变、受光边与树皮纹理的枝干。
 * opts: { taper, N, bark:'streaks'|'plane'|'birch', seed, dark:boolean, strength }
 */
function atWoodLimb(c, p, w0, w1, pal, bs, opts) {
  const o = opts || {};
  const taper = o.taper === undefined ? 1 : o.taper;
  const poly = atLimbPoly(c, p, w0, w1, taper, o.N || 14);
  const mx = (p[0] + p[6]) * 0.5;
  const my = (p[1] + p[7]) * 0.5;
  const span = Math.max(8, (w0 + Math.abs(p[6] - p[0]) * 0.1) * 1.2);
  const g = atLinear(c, mx - span, my + span * 0.8, mx + span, my - span * 0.8, [
    [0, atRgba(pal.shade[0], pal.shade[1], pal.shade[2], 1, bs)],
    [0.34, atRgba(pal.mid[0], pal.mid[1], pal.mid[2], 1, bs)],
    [0.74, atRgba(pal.lit[0], pal.lit[1], pal.lit[2], 1, bs)],
    [1, atRgba(pal.hi[0], pal.hi[1], pal.hi[2], 1, bs)],
  ]);
  c.fillStyle = g;
  c.fill();

  // 受光边（朝右上）
  const N = o.N || 14;
  const hiPts = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N;
    const P = atCubicP(p, t);
    const D = atCubicT(p, t);
    const dl = Math.hypot(D.x, D.y) || 1;
    const nx = -D.y / dl, ny = D.x / dl;
    const s = (nx * 0.7 - ny * 0.7) >= 0 ? 1 : -1;
    const w = Math.max(0.3, w1 + (w0 - w1) * Math.pow(1 - t, taper));
    hiPts.push({ x: P.x + nx * s * w * 0.52, y: P.y + ny * s * w * 0.52, w });
  }
  c.strokeStyle = atRgba(pal.hi[0], pal.hi[1], pal.hi[2], o.hiA === undefined ? 0.42 : o.hiA, bs);
  c.lineWidth = Math.max(0.45, Math.min(1.9, w0 * 0.14));
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(hiPts[1].x, hiPts[1].y);
  for (let i = 2; i <= N - 1; i += 1) c.lineTo(hiPts[i].x, hiPts[i].y);
  c.stroke();

  if (o.bark) {
    const rng = atMulberry(o.seed || 7);
    c.save();
    atLimbPoly(c, p, w0, w1, taper, N);
    c.clip();
    if (o.bark === 'streaks') atBarkStreaks(c, p, w0, w1, taper, rng, bs, o.kind || 0, o.strength || 1);
    else if (o.bark === 'plane') atBarkMottle(c, p, w0, w1, taper, rng, bs);
    else if (o.bark === 'birch') atBarkBirch(c, p, w0, w1, taper, rng, bs, !!o.baseDark);
    c.restore();
  }
  return poly;
}

/** 画一整套枝干：tone=0（后层）→ 主干由调用方插入 → tone=1（前层）。 */
function atDrawLimbLayer(c, limbs, tone, sp, bs) {
  const pal = AT_WOOD_PAL[sp];
  const list = limbs.filter((l) => l.tone === tone).sort((a, b) => a.w0 - b.w0);
  for (let i = 0; i < list.length; i += 1) {
    const l = list[i];
    const isBig = l.depth === 0;
    const isMid = l.depth === 1;
    const dark = tone === 0 ? 0.82 : 1;
    let lp = dark === 1 ? pal : { shade: atMix(pal.shade, [20, 14, 10], 0.22), mid: atMix(pal.mid, [26, 18, 12], 0.18),
      lit: atMix(pal.lit, [30, 20, 14], 0.16), hi: atMix(pal.hi, [40, 28, 20], 0.14), dark: pal.dark, light: pal.light };
    if (sp === 2 && l.depth >= 1) {
      // 梧桐小枝比主干更偏褐，避免浅色树皮在树冠外缘发白
      const kk = l.depth >= 2 ? 0.46 : 0.3;
      lp = {
        shade: atMix(lp.shade, [82, 66, 46], kk), mid: atMix(lp.mid, [112, 90, 62], kk),
        lit: atMix(lp.lit, [154, 128, 92], kk), hi: atMix(lp.hi, [188, 160, 118], kk),
        dark: pal.dark, light: pal.light,
      };
    } else if (sp === 3 && l.depth >= 1) {
      // 白桦侧枝：保留银白高光，但整体压成暖灰褐，像真实桦枝
      const kk = l.depth >= 2 ? 0.55 : 0.42;
      lp = {
        shade: atMix(lp.shade, [100, 92, 78], kk), mid: atMix(lp.mid, [148, 138, 120], kk),
        lit: atMix(lp.lit, [190, 180, 162], kk), hi: atMix(lp.hi, [228, 220, 204], kk),
        dark: pal.dark, light: pal.light,
      };
    }
    if (l.depth >= 2) {
      // 末梢小枝压暗、偏褐，避免浅色树种的细枝在树冠外缘“发白”
      lp = {
        shade: atMix(lp.shade, [48, 34, 24], 0.42),
        mid: atMix(lp.mid, [68, 50, 34], 0.38),
        lit: atMix(lp.lit, [100, 74, 48], 0.36),
        hi: atMix(lp.hi, [150, 114, 76], 0.3),
        dark: pal.dark, light: pal.light,
      };
    }
    const seed = Math.floor(l.p[0] * 13 + l.p[7] * 7 + i * 31 + 3);
    let bark = null;
    if (sp === 2) bark = 'plane';
    else if (sp === 3) bark = l.w0 >= 2.8 ? 'birch' : null;
    else if (l.w0 >= 2.2 || isBig) bark = 'streaks';
    atWoodLimb(c, l.p, l.w0, l.w1 * (l.depth >= 2 ? 0.86 : 1), lp, bs, {
      taper: l.taper || 1,
      N: isBig ? 14 : (isMid ? 9 : 6),
      bark,
      seed,
      kind: sp === 0 ? 0 : 1,
      strength: isBig ? 1 : 0.62,
      hiA: tone === 0 ? 0.3 : 0.46,
    });
  }
}

/* ------------------------------------------------------------------ */
/* 树种静态模型（叶簇 + 枝干）                                          */
/* ------------------------------------------------------------------ */

const AT_LEAF_BASE = [14.5, 13.2, 18.2, 11.2];   // 树冠叶片 sprite 框尺寸（设计 px，atLeafSize=1）
const AT_FALL_SIZE = [16.4, 14.8, 20.2, 12.6];   // 飘落叶基础尺寸
const AT_GROUND_SIZE = [13.4, 12.2, 16.8, 10.6]; // 地面落叶基础尺寸
const AT_LITTER_N = [240, 226, 205, 262];        // atGround=100 时的地面落叶基数

function atMakeCluster(sp, d, i) {
  const cx = d[0], cy = d[1], r = d[2], layer = d[3], family = d[4], count = d[5];
  const seed = 900 + sp * 97 + i * 37 + Math.round(d[0] * 3 + d[1]);
  const rng = atMulberry(seed);
  const leafBase = AT_LEAF_BASE[sp];
  const nsub = 4 + Math.floor(rng() * 3);
  const subs = [];
  subs.push({ x: cx + (rng() - 0.5) * r * 0.2, y: cy + (rng() - 0.5) * r * 0.2, r: r * 0.42 });
  for (let k = 1; k < nsub; k += 1) {
    const a = rng() * TAU;
    const dist = r * (0.24 + rng() * 0.36);
    subs.push({
      x: cx + Math.cos(a) * dist * 1.08,
      y: cy + Math.sin(a) * dist * 0.82,
      r: r * (0.24 + rng() * 0.25),
    });
  }
  const leaves = [];
  let x0 = cx + r, x1 = cx - r, y0 = cy + r, y1 = cy - r;
  for (let k = 0; k < count; k += 1) {
    const s = subs[k < subs.length ? k : Math.floor(rng() * subs.length)];
    const a = rng() * TAU;
    const dist = Math.sqrt(rng()) * s.r;
    const lx = s.x + Math.cos(a) * dist * 1.08;
    const ly = s.y + Math.sin(a) * dist * 0.84;
    const size = leafBase * (0.72 + rng() * 0.5) * (layer === 0 ? 0.93 : 1);
    const rot = rng() * TAU;
    const flip = rng() < 0.5 ? -1 : 1;
    let fam = family;
    if (rng() < 0.22) fam = (family + 1 + Math.floor(rng() * 2)) % 3;
    let lvl;
    if (layer === 0) lvl = rng() < (sp === 1 ? 0.58 : 0.7) ? 0 : 1;
    else if (layer === 1) lvl = sp === 1 ? (rng() < 0.45 ? 1 : 2) : (rng() < 0.45 ? 1 : (rng() < 0.72 ? 2 : 1));
    else lvl = rng() < (sp === 1 ? 0.4 : 0.58) ? 2 : 3;
    leaves.push({ dx: lx, dy: ly, size, rot, flip, v: fam * 4 + lvl });
    const e = size * 0.52;
    if (lx - e < x0) x0 = lx - e;
    if (lx + e > x1) x1 = lx + e;
    if (ly - e < y0) y0 = ly - e;
    if (ly + e > y1) y1 = ly + e;
  }
  leaves.sort((a, b) => a.dy - b.dy);
  const pad = 3;
  return {
    cx, cy, r, layer, family,
    x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad,
    leaves,
    lev: atClamp((-cy + 40) / 330, 0.32, 1.16),
    phase: rng() * TAU,
    ph2: rng() * TAU,
  };
}

/** 后层 → 前层；同层中高的先画。 */
function atClusterOrder(clusters) {
  return clusters.map((c, i) => i).sort((a, b) => {
    const ca = clusters[a], cb = clusters[b];
    if (ca.layer !== cb.layer) return ca.layer - cb.layer;
    return ca.cy - cb.cy;
  });
}

/* ==== 0 枫树：宽展花瓶形 · 暗灰褐主干 · 掌状五裂红橙金 ==== */

const AT_MAPLE_DEFS = [
  // cx, cy, r, layer, family, count
  [-124, -236, 43, 0, 0, 30], [-52, -290, 44, 0, 1, 30], [30, -304, 45, 0, 1, 30], [108, -280, 45, 0, 1, 28],
  [148, -224, 43, 0, 0, 27], [-18, -238, 43, 1, 0, 30], [70, -238, 43, 1, 1, 29], [-106, -198, 42, 1, 1, 29],
  [-144, -178, 36, 2, 0, 25], [140, -174, 37, 2, 2, 26], [-76, -248, 42, 2, 0, 28], [-12, -282, 42, 2, 1, 29],
  [56, -290, 40, 2, 2, 26], [106, -240, 42, 2, 1, 28], [20, -208, 39, 2, 2, 26], [-46, -194, 37, 2, 1, 25],
  [158, -212, 32, 1, 2, 23], [-158, -208, 30, 1, 1, 22], [0, -256, 40, 1, 2, 26],
  [-70, -168, 35, 2, 1, 23], [72, -172, 35, 2, 0, 23], [-8, -176, 32, 2, 2, 21], [-12, -322, 27, 2, 0, 19],
  // 加密（中下层 / 顶部补隙，保持透光空隙）
  [-118, -216, 35, 2, 1, 22], [118, -206, 36, 2, 2, 22], [-30, -214, 34, 2, 0, 22], [44, -218, 34, 2, 1, 22],
  [-30, -306, 36, 2, 1, 22], [12, -338, 28, 2, 2, 19], [72, -310, 33, 2, 1, 20], [-82, -286, 33, 2, 0, 22],
];

const AT_MAPLE_SCAFFOLDS = [
  { p: [-3, -112, -26, -152, -72, -178, -122, -204], w0: 8.2, w1: 2.1, tone: 0 },
  { p: [0, -114, 30, -150, 78, -177, 130, -196], w0: 8.2, w1: 2.1, tone: 0 },
  { p: [-1, -130, -14, -196, -40, -252, -72, -292], w0: 7.6, w1: 2.0, tone: 1 },
  { p: [2, -134, 20, -200, 44, -252, 74, -288], w0: 7.6, w1: 2.0, tone: 1 },
  { p: [-1, -136, -12, -190, -12, -262, -16, -314], w0: 7.2, w1: 1.8, tone: 1 },
  { p: [2, -122, 32, -162, 72, -202, 114, -232], w0: 6.6, w1: 1.8, tone: 1 },
  { p: [-3, -120, -30, -148, -72, -176, -112, -180], w0: 6.6, w1: 1.8, tone: 1 },
];

/* ==== 1 银杏：挺拔卵形 · 深灰褐纵裂干 · 扇形金叶 ==== */

const AT_GINKGO_DEFS = [
  // 后层：更直立的卵形（下部收窄、上部渐尖，不变成大圆球）
  [-44, -192, 32, 0, 0, 26], [46, -200, 32, 0, 0, 26], [-56, -238, 35, 0, 2, 27], [58, -250, 35, 0, 0, 27],
  [-40, -282, 33, 0, 1, 26], [42, -294, 33, 0, 0, 26], [0, -322, 29, 0, 1, 25], [0, -230, 35, 0, 1, 27],
  [4, -268, 34, 0, 0, 27], [-24, -308, 30, 0, 1, 25], [22, -316, 28, 0, 0, 24],
  // 中层：加密
  [-56, -212, 30, 1, 1, 24], [58, -224, 30, 1, 2, 25], [-54, -264, 32, 1, 1, 25], [54, -278, 32, 1, 0, 25],
  [-28, -334, 25, 1, 1, 22], [4, -342, 23, 1, 2, 20], [28, -330, 24, 1, 0, 21], [-2, -202, 29, 1, 0, 23],
  [26, -244, 30, 1, 1, 24], [-28, -226, 29, 1, 2, 24], [40, -184, 25, 1, 0, 20], [-38, -176, 24, 1, 1, 20],
  [-38, -242, 30, 1, 0, 23], [34, -262, 30, 1, 2, 23],
  // 前层：受光、更亮的金黄
  [-40, -208, 30, 2, 1, 25], [42, -218, 30, 2, 2, 25], [-46, -250, 30, 2, 1, 24], [46, -262, 30, 2, 0, 24],
  [-28, -290, 28, 2, 1, 23], [30, -300, 29, 2, 0, 23], [2, -326, 26, 2, 1, 22], [-14, -268, 28, 2, 0, 23],
  [18, -282, 28, 2, 2, 23], [20, -198, 26, 2, 2, 21], [-20, -188, 24, 2, 0, 19], [-16, -314, 25, 2, 2, 20],
  [16, -340, 19, 2, 1, 17], [-58, -190, 22, 2, 2, 18], [60, -198, 22, 2, 1, 18], [-66, -232, 23, 2, 0, 19],
  [66, -246, 23, 2, 1, 19], [-50, -156, 23, 2, 1, 18], [54, -168, 23, 2, 0, 18],
];

const AT_GINKGO_SCAFFOLDS = [
  { p: [-1, -112, -22, -132, -42, -150, -58, -174], w0: 6.6, w1: 1.8, tone: 0 },
  { p: [1, -122, 24, -142, 44, -162, 60, -188], w0: 6.6, w1: 1.8, tone: 0 },
  { p: [0, -150, -28, -170, -54, -194, -82, -226], w0: 6.0, w1: 1.7, tone: 1 },
  { p: [1, -164, 28, -186, 56, -208, 80, -242], w0: 6.0, w1: 1.7, tone: 1 },
  { p: [0, -192, -20, -222, -42, -252, -64, -282], w0: 5.4, w1: 1.5, tone: 1 },
  { p: [1, -208, 22, -236, 42, -266, 62, -296], w0: 5.4, w1: 1.5, tone: 1 },
  { p: [-1, -240, -12, -266, -26, -292, -40, -316], w0: 4.6, w1: 1.2, tone: 1 },
  { p: [0, -246, 12, -272, 24, -298, 36, -324], w0: 4.6, w1: 1.2, tone: 1 },
];

/* ==== 2 梧桐：最宽伞形 · 粗壮主干 · 斑驳浅色树皮 · 宽大掌状叶 + 球果 ==== */

const AT_PLANE_DEFS = [
  [-146, -220, 50, 0, 0, 26], [-88, -258, 46, 0, 1, 25], [-24, -286, 47, 0, 0, 26], [46, -288, 47, 0, 1, 26],
  [112, -266, 47, 0, 2, 25], [160, -222, 47, 0, 0, 25], [-162, -184, 38, 0, 2, 22], [168, -186, 38, 0, 1, 22],
  [-48, -216, 43, 1, 0, 25], [30, -224, 43, 1, 1, 25], [92, -214, 41, 1, 0, 24], [-120, -180, 40, 1, 1, 24],
  [128, -180, 39, 1, 2, 23], [-108, -248, 45, 2, 1, 25], [-38, -262, 45, 2, 0, 25], [22, -256, 43, 2, 2, 24],
  [80, -252, 44, 2, 1, 24], [138, -208, 42, 2, 1, 24], [-146, -198, 40, 2, 0, 23], [0, -302, 39, 2, 0, 22],
  [-66, -292, 37, 2, 1, 22], [94, -290, 37, 2, 2, 22], [-18, -198, 37, 2, 2, 21], [56, -206, 36, 2, 0, 21],
  [150, -254, 35, 2, 0, 20], [-160, -236, 35, 1, 1, 21], [-8, -232, 40, 1, 1, 23],
  [-112, -166, 38, 2, 1, 23], [112, -166, 38, 2, 0, 23], [-66, -176, 36, 1, 2, 22], [66, -178, 36, 1, 1, 22],
  [0, -330, 26, 2, 0, 20], [-38, -318, 28, 2, 1, 19], [0, -174, 34, 1, 0, 21], [38, -186, 32, 2, 2, 19],
];

const AT_PLANE_SCAFFOLDS = [
  { p: [-2, -86, -40, -128, -100, -166, -156, -206], w0: 15, w1: 4.2, tone: 0 },
  { p: [2, -88, 44, -130, 104, -168, 164, -208], w0: 15, w1: 4.2, tone: 0 },
  { p: [-3, -96, -22, -166, -46, -232, -76, -286], w0: 12, w1: 3.0, tone: 1 },
  { p: [3, -98, 22, -166, 50, -236, 82, -288], w0: 12, w1: 3.0, tone: 1 },
  { p: [0, -100, -6, -170, 2, -246, 4, -310], w0: 13, w1: 2.8, tone: 1 },
  { p: [-3, -90, -34, -120, -76, -150, -124, -174], w0: 10, w1: 2.6, tone: 1 },
  { p: [3, -92, 36, -120, 80, -150, 128, -178], w0: 10, w1: 2.6, tone: 1 },
];

const AT_PLANE_FRUITS = [
  { x: 108, y: -214, r: 8.2, seed: 11 },
  { x: 122, y: -196, r: 6.4, seed: 23 },
  { x: -118, y: -224, r: 7.4, seed: 37 },
];

/* ==== 3 白桦：银白主干 + 细副干 · 黑色皮孔 · 小菱形金叶 ==== */

const AT_BIRCH_DEFS = [
  [-56, -222, 31, 0, 1, 19], [58, -242, 31, 0, 0, 19], [-48, -278, 30, 0, 0, 18], [40, -294, 30, 0, 1, 18],
  [-8, -318, 27, 0, 0, 17], [2, -252, 30, 0, 1, 18], [80, -200, 25, 0, 2, 15], [62, -268, 27, 0, 0, 16],
  [-16, -194, 26, 0, 1, 16], [26, -220, 25, 0, 0, 15],
  [-76, -196, 26, 2, 1, 17], [-40, -252, 27, 2, 0, 17], [-22, -300, 25, 2, 1, 16], [20, -324, 25, 2, 0, 15],
  [50, -312, 25, 2, 1, 16], [74, -264, 25, 2, 0, 16], [38, -238, 26, 2, 2, 16], [-12, -232, 26, 2, 1, 16],
  [94, -238, 23, 2, 1, 14], [72, -180, 23, 2, 0, 14], [28, -188, 23, 2, 2, 14], [-58, -198, 23, 2, 0, 14],
  [-30, -178, 22, 2, 1, 13], [8, -280, 26, 1, 2, 16], [106, -212, 21, 1, 0, 13], [-68, -236, 25, 1, 2, 15],
  [52, -278, 25, 1, 1, 15],
  [4, -338, 21, 2, 0, 14], [-12, -334, 20, 2, 2, 13], [84, -282, 23, 2, 1, 13], [60, -190, 22, 2, 1, 13],
];

const AT_BIRCH_SCAFFOLDS = [
  { p: [-2, -126, -22, -150, -44, -176, -70, -200], w0: 3.8, w1: 1.0, tone: 0 },
  { p: [4, -140, 24, -160, 48, -186, 74, -214], w0: 3.8, w1: 1.0, tone: 0 },
  { p: [-5, -180, -24, -204, -48, -232, -72, -256], w0: 3.4, w1: 0.9, tone: 1 },
  { p: [-1, -200, 18, -224, 38, -252, 58, -278], w0: 3.2, w1: 0.9, tone: 1 },
  { p: [-8, -236, -20, -258, -32, -280, -46, -300], w0: 2.8, w1: 0.8, tone: 1 },
  { p: [-8, -256, 4, -278, 16, -300, 30, -316], w0: 2.6, w1: 0.8, tone: 1 },
  { p: [36, -108, 52, -132, 72, -156, 88, -184], w0: 2.2, w1: 0.6, tone: 1 },
  { p: [48, -162, 64, -186, 80, -212, 96, -240], w0: 2.0, w1: 0.6, tone: 1 },
  { p: [54, -206, 66, -232, 78, -254, 92, -270], w0: 1.8, w1: 0.55, tone: 1 },
];

function atBuildModel(sp) {
  const defs = sp === 0 ? AT_MAPLE_DEFS : (sp === 1 ? AT_GINKGO_DEFS : (sp === 2 ? AT_PLANE_DEFS : AT_BIRCH_DEFS));
  const clusters = defs.map((d, i) => atMakeCluster(sp, d, i));
  const order = atClusterOrder(clusters);
  const scafs = sp === 0 ? AT_MAPLE_SCAFFOLDS : (sp === 1 ? AT_GINKGO_SCAFFOLDS : (sp === 2 ? AT_PLANE_SCAFFOLDS : AT_BIRCH_SCAFFOLDS));
  const opt = sp === 3
    ? { sub: { count: 3, len: 0.34, wScale: 0.55, tip: 0.3, lift: 0.3 }, twig: { count: 2, len: 0.5, wScale: 0.55, tip: 0.35, lift: 0.3 }, droop: 3 }
    : sp === 2
      ? { sub: { count: 4, len: 0.38, wScale: 0.5, tip: 0.28, lift: 0.32 }, twig: { count: 3, len: 0.52, wScale: 0.52, tip: 0.32, lift: 0.4 } }
      : sp === 1
        ? { sub: { count: 4, len: 0.29, wScale: 0.52, tip: 0.28, lift: 0.4 }, twig: { count: 3, len: 0.4, wScale: 0.54, tip: 0.34, lift: 0.46 } }
        : { sub: { count: 4, len: 0.36, wScale: 0.52, tip: 0.28, lift: 0.34 }, twig: { count: 3, len: 0.52, wScale: 0.54, tip: 0.34, lift: 0.42 } };
  const limbs = atGrowLimbs(scafs, 4201 + sp * 137, opt);
  return { sp, clusters, order, limbs, scafs, opt };
}

const AT_MODELS = [atBuildModel(0), atBuildModel(1), atBuildModel(2), atBuildModel(3)];

/* ---- 各树种的木层绘制（局部坐标：原点在树根，y 向上为负） ---- */

function atRootBlobs(c, sp, pal, bs, spread, seed) {
  const rng = atMulberry(seed);
  for (let k = 0; k < 4; k += 1) {
    const side = k % 2 === 0 ? -1 : 1;
    const x = side * (spread * (0.35 + rng() * 0.45));
    const y = 2 + rng() * 4;
    const rx = spread * (0.3 + rng() * 0.28);
    const ry = 3.8 + rng() * 3;
    atSoft(c, x, y + 1, rx * 1.2, ry * 1.5, side * 0.12, atMix(pal.mid, [24, 16, 10], 0.3), 0.8, bs);
    c.save();
    c.translate(x, y);
    c.rotate(side * (0.05 + rng() * 0.15));
    c.fillStyle = atLinear(c, -rx, 0, rx, 0, [
      [0, atRgba(pal.shade[0], pal.shade[1], pal.shade[2], 1, bs)],
      [0.55, atRgba(pal.mid[0], pal.mid[1], pal.mid[2], 1, bs)],
      [1, atRgba(pal.lit[0], pal.lit[1], pal.lit[2], 1, bs)],
    ]);
    c.beginPath();
    atEllipse(c, 0, 0, rx, ry, 0, 0, TAU);
    c.fill();
    c.strokeStyle = atRgba(pal.hi[0], pal.hi[1], pal.hi[2], 0.32, bs);
    c.lineWidth = 0.9;
    c.beginPath();
    atEllipse(c, 0, 0, rx * 0.92, ry * 0.82, 0, -0.5, 0.8);
    c.stroke();
    c.restore();
  }
}

function atDrawWood(c, sp, bs) {
  const pal = AT_WOOD_PAL[sp];
  const model = AT_MODELS[sp];
  // 后层枝
  atDrawLimbLayer(c, model.limbs, 0, sp, bs);

  if (sp === 0) {
    atRootBlobs(c, sp, pal, bs, 29, 51);
    atWoodLimb(c, [-2, 6, -6, -38, 2, -95, 0, -144], 22, 11.5, pal, bs,
      { taper: 1.9, N: 22, bark: 'streaks', seed: 71, kind: 0, strength: 1.25, hiA: 0.5 });
    // 主干到主枝的叉口结
    atSoft(c, 0, -116, 16, 24, 0, [20, 12, 8], 0.24, bs);
  } else if (sp === 1) {
    atRootBlobs(c, sp, pal, bs, 25, 52);
    atWoodLimb(c, [0, 6, 6, -70, -8, -190, -2, -336], 20, 1.3, pal, bs,
      { taper: 1.65, N: 26, bark: 'streaks', seed: 72, kind: 1, strength: 1.25, hiA: 0.48 });
    // 几条深纵裂（主干下半）
    c.save();
    atLimbPoly(c, [0, 6, 6, -70, -8, -190, -2, -336], 20, 1.3, 1.65, 26);
    c.clip();
    const rng = atMulberry(181);
    for (let k = 0; k < 13; k += 1) {
      const x = -14 + rng() * 28;
      const y0 = -12 - rng() * 150;
      const len = 18 + rng() * 52;
      c.strokeStyle = atRgba(22, 16, 12, 0.22 + rng() * 0.2, bs);
      c.lineWidth = 0.7 + rng() * 1.3;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + (rng() - 0.5) * 6, y0 - len * 0.5, x + (rng() - 0.5) * 4, y0 - len);
      c.stroke();
    }
    c.restore();
  } else if (sp === 2) {
    atRootBlobs(c, sp, pal, bs, 40, 53);
    atWoodLimb(c, [0, 7, -3, -36, 2, -70, 0, -104], 31, 17, pal, bs,
      { taper: 2.0, N: 22, bark: 'plane', seed: 73, hiA: 0.5 });
    // 主干下部的深色裂皮 / 根部泥渍
    c.save();
    atLimbPoly(c, [0, 7, -3, -36, 2, -70, 0, -104], 31, 17, 2.0, 22);
    c.clip();
    atSoft(c, 0, 8, 36, 13, 0, [64, 48, 30], 0.4, bs);
    const rng = atMulberry(917);
    for (let k = 0; k < 8; k += 1) {
      const x = -22 + rng() * 44;
      const y0 = -4 - rng() * 22;
      c.strokeStyle = atRgba(70, 56, 38, 0.3, bs);
      c.lineWidth = 0.8 + rng() * 1.2;
      c.beginPath();
      c.moveTo(x, y0);
      c.quadraticCurveTo(x + (rng() - 0.5) * 5, y0 - 12, x + (rng() - 0.5) * 4, y0 - 20 - rng() * 12);
      c.stroke();
    }
    c.restore();
    // 粗主枝根部膨大（叉口）
    atSoft(c, 0, -92, 22, 15, 0, [46, 36, 24], 0.34, bs);
  } else {
    atRootBlobs(c, sp, pal, bs, 14, 54);
    // 主树干下半的深色粗糙基部
    c.save();
    c.fillStyle = atRgba(54, 44, 34, 0.92, bs);
    c.beginPath();
    c.moveTo(-12, 5);
    c.quadraticCurveTo(-8, -9, -7, -22);
    c.quadraticCurveTo(-4, -12, -1, -26);
    c.quadraticCurveTo(4, -14, 6, -30);
    c.quadraticCurveTo(10, -12, 12, -4);
    c.closePath();
    c.fill();
    c.restore();
    // 副干先画（在主树干后面）
    atWoodLimb(c, [20, 6, 30, -70, 50, -170, 64, -258], 5.4, 0.85, pal, bs,
      { taper: 1.6, N: 20, bark: 'birch', seed: 74, hiA: 0.46 });
    // 主树干
    atWoodLimb(c, [0, 6, 6, -80, -6, -220, -8, -332], 12.2, 1.05, pal, bs,
      { taper: 2.25, N: 28, bark: 'birch', seed: 75, hiA: 0.5, baseDark: true });
    // 主干的几处大块黑斑
    c.save();
    atLimbPoly(c, [0, 6, 6, -80, -6, -220, -8, -332], 12.2, 1.05, 2.25, 28);
    c.clip();
    const rng = atMulberry(555);
    for (let k = 0; k < 7; k += 1) {
      const t = 0.05 + rng() * 0.8;
      const P = atCubicP([0, 6, 6, -80, -6, -220, -8, -332], t);
      const w = atLimbW({ w0: 12.2, w1: 1.05, taper: 2.25 }, t);
      c.fillStyle = atRgba(36, 33, 28, 0.7 + rng() * 0.2, bs);
      c.beginPath();
      atEllipse(c, P.x + (rng() - 0.5) * w * 0.5, P.y, w * (0.35 + rng() * 0.4), w * (0.16 + rng() * 0.18), (rng() - 0.5) * 0.4, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  // 前层主枝 / 小枝
  atDrawLimbLayer(c, model.limbs, 1, sp, bs);
}

/* ------------------------------------------------------------------ */
/* 背景 · 金色时刻（全静态，缓存到离屏 canvas；坐标可超出 480 供视差）      */
/* ------------------------------------------------------------------ */

const AT_SKY_STOPS = [
  [0.00, [76, 116, 156]],
  [0.15, [104, 138, 172]],
  [0.32, [144, 162, 180]],
  [0.48, [193, 181, 163]],
  [0.63, [230, 196, 153]],
  [0.78, [247, 207, 150]],
  [0.92, [252, 209, 146]],
  [1.00, [246, 186, 114]],
];

const AT_CLOUDS = [
  { x: 76, y: 60, len: 196, thick: 13, tilt: -0.045, seed: 3, a: 0.52 },
  { x: 272, y: 48, len: 152, thick: 9, tilt: 0.035, seed: 5, a: 0.4 },
  { x: 414, y: 76, len: 154, thick: 11, tilt: 0.05, seed: 7, a: 0.46 },
  { x: 164, y: 108, len: 250, thick: 14, tilt: 0.018, seed: 11, a: 0.5 },
  { x: 342, y: 146, len: 176, thick: 8, tilt: 0.025, seed: 13, a: 0.32 },
  { x: 48, y: 150, len: 176, thick: 12, tilt: -0.03, seed: 17, a: 0.42 },
  { x: 232, y: 190, len: 204, thick: 9, tilt: 0.02, seed: 19, a: 0.24 },
  { x: 470, y: 174, len: 132, thick: 9, tilt: -0.02, seed: 23, a: 0.3 },
];

function atCloudStreak(c, cl, bs) {
  const rng = atMulberry(cl.seed * 131 + 17);
  const n = 16;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < n; i += 1) {
      const u = (i + 0.5) / n;
      const taper = Math.pow(Math.sin(PI * (0.05 + 0.9 * u)), 0.75);
      const jx = (rng() - 0.5) * cl.len * 0.05;
      const jy = (rng() - 0.5) * cl.thick * 0.5;
      const x = cl.x + (u - 0.5) * cl.len + jx;
      const y = cl.y + (u - 0.5) * cl.len * cl.tilt + Math.sin(u * 5.4 + cl.seed) * cl.thick * 0.28
        + jy + (pass === 0 ? cl.thick * 0.2 : -cl.thick * 0.12);
      const rx = cl.len / n * (1.45 + rng() * 1.1);
      const ry = cl.thick * (0.38 + rng() * 0.4) * taper + 0.7;
      const col = pass === 0 ? [119, 136, 152] : [253, 231, 202];
      const a = cl.a * taper * (pass === 0 ? 0.34 : 0.58) * (0.65 + rng() * 0.4);
      atSoft(c, x, y, rx, ry, cl.tilt, col, a, bs);
    }
  }
}

function atRidgeFar(x) {
  const e = (v) => Math.exp(-v * v);
  return 266 - 22 * e((x - 70) / 66) - 15 * e((x - 212) / 86) - 19 * e((x - 432) / 62)
    - 7 * Math.sin(x * 0.021 + 0.6) - 3.2 * Math.sin(x * 0.055 + 1.9);
}

function atRidgeMid(x) {
  const e = (v) => Math.exp(-v * v);
  return 291 - 25 * e((x - 14) / 82) - 18 * e((x - 164) / 72) - 13 * e((x - 314) / 74) - 20 * e((x - 462) / 56)
    - 5 * Math.sin(x * 0.03 + 1.2) - 2.2 * Math.sin(x * 0.07 + 0.3);
}

function atRidgeNear(x) {
  const e = (v) => Math.exp(-v * v);
  return 313 - 10 * e((x - 92) / 112) - 7 * e((x - 386) / 104) - 4 * Math.sin(x * 0.028 + 0.4) - 2 * Math.sin(x * 0.07 + 1.3);
}

function atFieldTop(x) {
  return 322 + 2.2 * Math.sin(x * 0.019 + 0.7) + 1.1 * Math.sin(x * 0.047 + 2.1);
}

function atRidgePoly(c, fn, bottomY, step) {
  const st = step || 6;
  const x0 = -OVER - 14;
  const x1 = DESIGN + OVER + 14;
  c.beginPath();
  c.moveTo(x0, bottomY);
  for (let x = x0; x <= x1; x += st) c.lineTo(x, fn(x));
  c.lineTo(x1, fn(x1));
  c.lineTo(x1, bottomY);
  c.closePath();
}

function atRidgeTrees(c, fn, from, to, step, hMin, hMax, col, seed, bs, alpha) {
  c.fillStyle = atRgba(col[0], col[1], col[2], alpha === undefined ? 0.72 : alpha, bs);
  c.beginPath();
  for (let i = 0; i < 200; i += 1) {
    const x = from + i * step + (atH(i, 1, seed) - 0.5) * step * 0.9;
    if (x < -OVER - 10 || x > DESIGN + OVER + 10) continue;
    if (i % 3 === 0) continue;
    const y = fn(x);
    const h = hMin + atH(i, 2, seed) * (hMax - hMin);
    const w = h * (0.26 + atH(i, 3, seed) * 0.16);
    c.moveTo(x, y - h);
    c.lineTo(x + w, y + 1.5);
    c.lineTo(x - w, y + 1.5);
    c.closePath();
  }
  c.fill();
}

const AT_FAR_TREE_COLS = [
  [104, 106, 78], [128, 114, 72], [148, 116, 68], [164, 132, 74],
  [96, 104, 80], [138, 104, 66], [122, 120, 84], [174, 142, 86],
];

function atFarTree(c, x, by, h, seed, col, bs, alpha) {
  const rng = atMulberry(seed);
  const kind = rng();
  c.save();
  c.fillStyle = atRgba(col[0], col[1], col[2], alpha, bs);
  if (kind < 0.26) {
    // 细高杨树：竖椭圆冠
    for (let k = 0; k < 4; k += 1) {
      c.beginPath();
      atEllipse(c, x + (rng() - 0.5) * h * 0.16, by - h * (0.35 + k * 0.16), h * (0.17 + rng() * 0.06), h * (0.22 + rng() * 0.08), 0, 0, TAU);
      c.fill();
    }
    c.fillRect(x - 0.8, by - h * 0.16, 1.6, h * 0.18);
  } else if (kind < 0.4) {
    // 远松：两层三角
    c.beginPath();
    c.moveTo(x, by - h);
    c.lineTo(x + h * 0.26, by - h * 0.3);
    c.lineTo(x - h * 0.26, by - h * 0.3);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(x, by - h * 0.62);
    c.lineTo(x + h * 0.32, by);
    c.lineTo(x - h * 0.32, by);
    c.closePath();
    c.fill();
  } else {
    // 圆冠秋树：几团重叠的圆
    const cy = by - h * 0.62;
    for (let k = 0; k < 5; k += 1) {
      c.beginPath();
      atEllipse(c, x + (rng() - 0.5) * h * 0.62, cy + (rng() - 0.5) * h * 0.34,
        h * (0.22 + rng() * 0.14), h * (0.2 + rng() * 0.12), 0, 0, TAU);
      c.fill();
    }
    c.fillRect(x - 0.9, by - h * 0.42, 1.8, h * 0.44);
  }
  c.restore();
}

function atDrawBackdropFar(c, bs) {
  const W = DESIGN + OVER * 2;
  const ox = -OVER;
  // 天空
  const sky = atLinear(c, 0, -OVER, 0, 334, AT_SKY_STOPS.map((s) => [s[0], atRgba(s[1][0], s[1][1], s[1][2], 1, bs)]));
  c.fillStyle = sky;
  c.fillRect(ox, -OVER, W, 350 + OVER);

  // 低角度暖阳：大柔光晕
  atSoft(c, 368, 130, 320, 230, 0, [255, 206, 130], 0.5, bs);
  atSoft(c, 368, 130, 160, 132, 0, [255, 228, 170], 0.64, bs);
  atSoft(c, 368, 130, 56, 56, 0, [255, 244, 206], 0.72, bs);

  // 薄云
  for (let i = 0; i < AT_CLOUDS.length; i += 1) atCloudStreak(c, AT_CLOUDS[i], bs);

  // 日轮
  const sg = atRadial(c, 363, 125, 1, 368, 130, 24, [
    [0, atRgba(255, 253, 240, 1, bs)],
    [0.45, atRgba(255, 244, 204, 1, bs)],
    [0.82, atRgba(255, 222, 146, 0.98, bs)],
    [1, atRgba(255, 202, 114, 0.4, bs)],
  ]);
  c.fillStyle = sg;
  c.beginPath();
  c.arc(368, 130, 24, 0, TAU);
  c.fill();
  atSoft(c, 368, 130, 92, 76, 0, [255, 226, 160], 0.26, bs);

  // 远山
  atRidgePoly(c, atRidgeFar, 344);
  const gf = atLinear(c, 0, 230, 0, 318, [
    [0, atRgba(152, 140, 130, 0.94, bs)],
    [0.5, atRgba(174, 155, 132, 0.96, bs)],
    [1, atRgba(204, 176, 138, 0.95, bs)],
  ]);
  c.fillStyle = gf;
  c.fill();
  atRidgeTrees(c, atRidgeFar, -OVER, DESIGN + OVER, 6.5, 3.4, 6.8, [128, 122, 112], 11, bs, 0.5);
  // 远山受光暖边
  c.strokeStyle = atRgba(244, 210, 160, 0.28, bs);
  c.lineWidth = 1.2;
  c.beginPath();
  for (let x = -OVER; x <= DESIGN + OVER; x += 7) {
    if (x === -OVER) c.moveTo(x, atRidgeFar(x) + 1.1);
    else c.lineTo(x, atRidgeFar(x) + 1.1);
  }
  c.stroke();
  // 山脚雾带
  atSoft(c, 244, 284, 330, 24, 0, [250, 216, 164], 0.42, bs);

  // 中景山丘
  atRidgePoly(c, atRidgeMid, 360);
  const gm = atLinear(c, 0, 252, 0, 326, [
    [0, atRgba(132, 130, 104, 0.97, bs)],
    [0.45, atRgba(143, 137, 106, 0.98, bs)],
    [1, atRgba(164, 146, 106, 0.98, bs)],
  ]);
  c.fillStyle = gm;
  c.fill();
  atRidgeTrees(c, atRidgeMid, -OVER, DESIGN + OVER, 5.2, 3.2, 7.4, [110, 112, 86], 13, bs, 0.62);
  c.strokeStyle = atRgba(240, 204, 146, 0.24, bs);
  c.lineWidth = 1.3;
  c.beginPath();
  for (let x = -OVER; x <= DESIGN + OVER; x += 7) {
    if (x === -OVER) c.moveTo(x, atRidgeMid(x) + 1.3);
    else c.lineTo(x, atRidgeMid(x) + 1.3);
  }
  c.stroke();
  atSoft(c, 250, 300, 320, 22, 0, [250, 215, 160], 0.36, bs);

  // 近处山脊
  atRidgePoly(c, atRidgeNear, 370);
  const gn = atLinear(c, 0, 282, 0, 340, [
    [0, atRgba(104, 108, 76, 0.98, bs)],
    [0.55, atRgba(122, 118, 78, 0.98, bs)],
    [1, atRgba(154, 134, 86, 0.98, bs)],
  ]);
  c.fillStyle = gn;
  c.fill();
  atRidgeTrees(c, atRidgeNear, -OVER, DESIGN + OVER, 4.6, 2.8, 6.6, [92, 98, 68], 17, bs, 0.66);
  atSoft(c, 250, 313, 330, 18, 0, [250, 214, 156], 0.32, bs);

  // 远处秋色林带
  for (let i = 0; i < 58; i += 1) {
    const x = -14 + i * 8.8 + (atH(i, 1, 41) - 0.5) * 8;
    const by = atFieldTop(x) - 0.5 + (atH(i, 2, 41) - 0.5) * 2.4;
    const h = 9 + atH(i, 3, 41) * 17 + (i % 11 === 4 ? 10 : 0);
    const col = AT_FAR_TREE_COLS[Math.floor(atH(i, 4, 41) * AT_FAR_TREE_COLS.length) % AT_FAR_TREE_COLS.length];
    atFarTree(c, x, by, h, 700 + i * 3.7, col, bs, 0.78 + atH(i, 5, 41) * 0.16);
  }
  // 林带前薄雾，把远树压进空气透视
  const hz = atLinear(c, 0, 296, 0, 344, [
    [0, atRgba(248, 216, 166, 0, bs)],
    [0.5, atRgba(248, 216, 166, 0.34, bs)],
    [1, atRgba(246, 210, 156, 0.1, bs)],
  ]);
  c.fillStyle = hz;
  c.fillRect(ox, 292, W, 56);
  atSoft(c, 365, 296, 250, 50, 0, [255, 220, 156], 0.28, bs);
}

/* ---- 近景原野：草色、光影、土路、篱笆、石块、近草 ---- */

const AT_PATH_PTS = [
  [322, 338, 2.2], [338, 343, 4.8], [356, 354, 8.6], [378, 372, 14.6], [404, 397, 22.5],
  [432, 424, 33], [458, 448, 46], [496, 474, 66],
];

function atPathAt(y) {
  const pts = AT_PATH_PTS;
  if (y <= pts[0][0]) return { x: pts[0][1], w: pts[0][2] };
  for (let i = 1; i < pts.length; i += 1) {
    if (y <= pts[i][0]) {
      const a = pts[i - 1], b = pts[i];
      const t = (y - a[0]) / (b[0] - a[0]);
      const s = t * t * (3 - 2 * t);
      return { x: a[1] + (b[1] - a[1]) * s, w: a[2] + (b[2] - a[2]) * s };
    }
  }
  const l = pts[pts.length - 1];
  return { x: l[1], w: l[2] };
}

function atPathRibbon(c, y0, y1, k, step) {
  const st = step || 7;
  c.beginPath();
  let first = true;
  for (let y = y0; y <= y1; y += st) {
    const P = atPathAt(y);
    const x = P.x - P.w * k;
    if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
  }
  for (let y = y1; y >= y0; y -= st) {
    const P = atPathAt(y);
    c.lineTo(P.x + P.w * k, y);
  }
  c.closePath();
}

function atDrawPath(c, bs) {
  atPathRibbon(c, 323, 500, 1.06, 7);
  c.fillStyle = atLinear(c, 0, 322, 0, 492, [
    [0, atRgba(214, 182, 134, 0.92, bs)],
    [0.24, atRgba(208, 173, 126, 0.96, bs)],
    [0.6, atRgba(188, 152, 108, 0.97, bs)],
    [1, atRgba(146, 114, 80, 0.98, bs)],
  ]);
  c.fill();

  // 路面中段的暖光与车辙
  atPathRibbon(c, 326, 498, 0.52, 9);
  c.fillStyle = atLinear(c, 0, 326, 0, 492, [
    [0, atRgba(244, 212, 160, 0.5, bs)],
    [0.5, atRgba(224, 184, 132, 0.36, bs)],
    [1, atRgba(170, 128, 88, 0.16, bs)],
  ]);
  c.fill();

  // 两侧松软边缘：草色锯齿压边
  const rng = atMulberry(3117);
  for (let y = 330; y <= 492; y += 4.6) {
    const P = atPathAt(y);
    const k = (y - 322) / 164;
    for (let side = -1; side <= 1; side += 2) {
      const n = 1 + Math.floor(rng() * 2);
      for (let j = 0; j < n; j += 1) {
        const bx = P.x + side * P.w * (0.98 + rng() * 0.12);
        const bl = 1.2 + (1.6 + rng() * 3.2) * (0.5 + k);
        c.strokeStyle = rng() < 0.45 ? atRgba(150, 134, 70, 0.55, bs) : atRgba(99, 104, 54, 0.6, bs);
        c.lineWidth = 0.65 + k * 0.55;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(bx, y);
        c.quadraticCurveTo(bx + side * bl * 0.35, y - bl * 0.7, bx + side * bl * 0.8, y - bl);
        c.stroke();
      }
    }
  }

  // 路面石子 / 土斑
  for (let i = 0; i < 56; i += 1) {
    const y = 334 + atH(i, 1, 71) * 154;
    const P = atPathAt(y);
    const x = P.x + (atH(i, 2, 71) * 2 - 1) * P.w * 0.86;
    const k = (y - 322) / 164;
    const rr = (0.5 + atH(i, 3, 71) * 1.6) * (0.4 + k * 1.5);
    if (i % 3 === 0) {
      c.fillStyle = atRgba(116, 92, 64, 0.32, bs);
      c.beginPath();
      atEllipse(c, x, y, rr * 2.4, rr * 0.7, 0, 0, TAU);
      c.fill();
    } else {
      c.fillStyle = atRgba(atH(i, 4, 71) < 0.5 ? 176 : 232, 154, 118, 0.55, bs);
      c.beginPath();
      atEllipse(c, x, y, rr * 1.5, rr * 0.72, 0, 0, TAU);
      c.fill();
      c.fillStyle = atRgba(255, 236, 196, 0.36, bs);
      c.beginPath();
      atEllipse(c, x - rr * 0.35, y - rr * 0.22, rr * 0.72, rr * 0.3, 0, 0, TAU);
      c.fill();
    }
  }
}

function atDrawFence(c, bs) {
  // 左侧中景：一段褪色木篱笆，柱子随透视渐矮
  const posts = [[16, 360, 27], [42, 356, 25], [70, 351, 23], [99, 347, 21]];
  // 横栏
  for (let r = 0; r < 2; r += 1) {
    const off = r === 0 ? 8.5 : 16.5;
    c.strokeStyle = atRgba(r === 0 ? 112 : 94, r === 0 ? 86 : 72, r === 0 ? 58 : 48, 0.9, bs);
    c.lineWidth = 3.2 - r * 0.5;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(posts[0][0] - 6, posts[0][1] - off);
    c.lineTo(posts[3][0] + 10, posts[3][1] - off + 1.2);
    c.stroke();
    c.strokeStyle = atRgba(228, 190, 132, 0.5, bs);
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(posts[0][0] - 6, posts[0][1] - off - 1.5);
    c.lineTo(posts[3][0] + 10, posts[3][1] - off - 0.5);
    c.stroke();
  }
  for (let i = 0; i < posts.length; i += 1) {
    const p = posts[i];
    const w = 4.6 - i * 0.5;
    c.fillStyle = atLinear(c, p[0] - w, 0, p[0] + w, 0, [
      [0, atRgba(74, 56, 40, 1, bs)],
      [0.55, atRgba(120, 92, 62, 1, bs)],
      [1, atRgba(188, 148, 100, 1, bs)],
    ]);
    c.beginPath();
    c.moveTo(p[0] - w, p[1] + 3);
    c.lineTo(p[0] - w * 0.82, p[1] - p[2]);
    c.lineTo(p[0] - w * 0.1, p[1] - p[2] - 1.8);
    c.lineTo(p[0] + w * 0.8, p[1] - p[2] + 1.2);
    c.lineTo(p[0] + w, p[1] + 3);
    c.closePath();
    c.fill();
    c.fillStyle = atRgba(58, 42, 28, 0.4, bs);
    c.beginPath();
    atEllipse(c, p[0] + 1, p[1] + 1.5, w * 1.6, 2.6, 0, 0, TAU);
    c.fill();
    // 木纹
    c.strokeStyle = atRgba(60, 44, 30, 0.34, bs);
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(p[0] - w * 0.25, p[1] - p[2] * 0.25);
    c.lineTo(p[0] - w * 0.1, p[1] - p[2] * 0.86);
    c.stroke();
  }
}

function atDrawRock(c, x, y, rx, ry, seed, bs) {
  c.save();
  c.fillStyle = atRgba(30, 34, 20, 0.34, bs);
  c.beginPath();
  atEllipse(c, x - rx * 0.34, y + ry * 0.5, rx * 1.55, ry * 0.62, 0.04, 0, TAU);
  c.fill();
  c.beginPath();
  c.moveTo(x - rx, y + ry * 0.45);
  c.quadraticCurveTo(x - rx * 1.06, y - ry * 0.15, x - rx * 0.55, y - ry * 0.68);
  c.quadraticCurveTo(x - rx * 0.12, y - ry * 1.18, x + rx * 0.34, y - ry * 0.78);
  c.quadraticCurveTo(x + rx * 0.9, y - ry * 0.58, x + rx, y + ry * 0.12);
  c.quadraticCurveTo(x + rx * 0.8, y + ry * 0.6, x + rx * 0.22, y + ry * 0.6);
  c.quadraticCurveTo(x - rx * 0.4, y + ry * 0.72, x - rx, y + ry * 0.45);
  c.closePath();
  c.fillStyle = atLinear(c, x - rx, y - ry, x + rx, y + ry, [
    [0, atRgba(126, 120, 100, 1, bs)],
    [0.48, atRgba(96, 92, 78, 1, bs)],
    [1, atRgba(58, 56, 46, 1, bs)],
  ]);
  c.fill();
  c.fillStyle = atRgba(250, 220, 166, 0.42, bs);
  c.beginPath();
  atEllipse(c, x + rx * 0.24, y - ry * 0.52, rx * 0.42, ry * 0.26, 0.25, 0, TAU);
  c.fill();
  c.strokeStyle = atRgba(42, 40, 32, 0.3, bs);
  c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(x - rx * 0.2, y - ry * 0.76);
  c.quadraticCurveTo(x + rx * 0.1, y - ry * 0.2, x - rx * 0.1, y + ry * 0.4);
  c.stroke();
  c.restore();
}

function atDrawTerrain(c, bs) {
  const W = DESIGN + OVER * 2;
  const ox = -OVER;
  // 原野底色
  c.beginPath();
  c.moveTo(ox, 504);
  for (let x = ox; x <= DESIGN + OVER + 10; x += 6) c.lineTo(x, atFieldTop(x));
  c.lineTo(DESIGN + OVER + 10, 504);
  c.closePath();
  c.fillStyle = atLinear(c, 0, 318, 0, 492, [
    [0, atRgba(202, 176, 112, 1, bs)],
    [0.12, atRgba(180, 157, 90, 1, bs)],
    [0.32, atRgba(153, 139, 74, 1, bs)],
    [0.58, atRgba(123, 122, 62, 1, bs)],
    [0.82, atRgba(98, 104, 55, 1, bs)],
    [1, atRgba(70, 80, 43, 1, bs)],
  ]);
  c.fill();

  // 大面积受光 / 凉影
  atSoft(c, 352, 370, 205, 52, -0.06, [248, 206, 128], 0.36, bs);
  atSoft(c, 286, 338, 270, 24, 0, [246, 212, 148], 0.3, bs);
  atSoft(c, 66, 436, 168, 52, 0.04, [38, 50, 30], 0.3, bs);
  atSoft(c, 430, 462, 130, 36, 0.02, [44, 52, 30], 0.24, bs);
  atSoft(c, 190, 404, 120, 22, 0.02, [176, 154, 78], 0.24, bs);
  atSoft(c, 320, 428, 110, 24, 0.03, [218, 180, 100], 0.24, bs);
  atSoft(c, 28, 386, 78, 22, 0, [118, 118, 64], 0.32, bs);

  // 草色斑块
  const rng = atMulberry(2209);
  const patches = [[92, 108, 58], [170, 148, 82], [88, 102, 56], [196, 168, 98], [128, 128, 66], [148, 120, 72]];
  for (let i = 0; i < 22; i += 1) {
    const y = 334 + Math.pow(rng(), 0.86) * 140;
    const k = (y - 322) / 164;
    const x = -10 + rng() * 500;
    const col = patches[Math.floor(rng() * patches.length) % patches.length];
    atSoft(c, x, y, 24 + rng() * 60 * (0.4 + k), 4 + rng() * 9 * (0.3 + k), (rng() - 0.5) * 0.1, col,
      0.12 + rng() * 0.14, bs);
  }

  // 割草般的缓弧线
  c.lineCap = 'round';
  for (let i = 0; i < 9; i += 1) {
    const y = 342 + i * 15.5;
    const k = (y - 322) / 164;
    c.strokeStyle = atRgba(i % 2 === 0 ? 238 : 60, i % 2 === 0 ? 208 : 68, i % 2 === 0 ? 140 : 42,
      0.06 + k * 0.05, bs);
    c.lineWidth = 1.5 + k * 2.4;
    c.beginPath();
    c.moveTo(-10, y + 2 + Math.sin(i) * 2);
    c.bezierCurveTo(140, y - 7, 290, y + 8, 495, y - 3);
    c.stroke();
  }

  atDrawPath(c, bs);

  // 草叶（近大远小、颜色交错）
  const grassCols = [[142, 136, 64], [176, 156, 82], [108, 114, 56], [206, 180, 96], [84, 98, 48], [158, 130, 68], [232, 206, 130]];
  for (let i = 0; i < 780; i += 1) {
    const x = -14 + atH(i, 1, 53) * 508;
    const ty = Math.pow(atH(i, 2, 53), 0.78);
    const y = 328 + ty * 160;
    const k = atClamp((y - 322) / 158, 0.04, 1.1);
    const px = atPathAt(y).x;
    const pw = atPathAt(y).w;
    if (Math.abs(x - px) < pw * 0.82) continue;
    const len = (1.8 + atH(i, 3, 53) * 4.2) * (0.35 + k * 1.5);
    const lean = (atH(i, 4, 53) - 0.5) * 0.9 + (x > 280 ? 0.16 : -0.08);
    const col = grassCols[Math.floor(atH(i, 5, 53) * grassCols.length) % grassCols.length];
    const lit = x > 280 || atH(i, 6, 53) > 0.72;
    c.strokeStyle = atRgba(col[0] + (lit ? 22 : 0), col[1] + (lit ? 16 : 0), col[2], 0.42 + atH(i, 7, 53) * 0.3, bs);
    c.lineWidth = 0.5 + k * 0.75;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + lean * len * 0.42, y - len * 0.62, x + lean * len * 1.35, y - len);
    c.stroke();
    if (i % 4 === 0) {
      c.strokeStyle = atRgba(col[0], col[1], col[2], 0.32, bs);
      c.beginPath();
      c.moveTo(x + 0.9, y);
      c.quadraticCurveTo(x + 0.9 - lean * len * 0.2, y - len * 0.5, x + 0.4 - lean * len * 0.75, y - len * 0.78);
      c.stroke();
    }
  }

  atDrawFence(c, bs);
  atDrawRock(c, 54, 452, 17, 10, 31, bs);
  atDrawRock(c, 79, 460, 8.5, 5.2, 47, bs);
  atDrawRock(c, 432, 438, 9.5, 5.4, 53, bs);

  // 前景底边的高草
  for (let i = 0; i < 64; i += 1) {
    const x = -8 + atH(i, 1, 67) * 496;
    const y = 476 + atH(i, 2, 67) * 12;
    const len = 10 + atH(i, 3, 67) * 18;
    const lean = (atH(i, 4, 67) - 0.5) * 1.15;
    const lit = atH(i, 5, 67) > 0.55;
    c.strokeStyle = lit ? atRgba(196, 166, 86, 0.6, bs) : atRgba(70, 84, 42, 0.72, bs);
    c.lineWidth = 1.1 + atH(i, 6, 67) * 1.1;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + lean * len * 0.38, y - len * 0.66, x + lean * len * 1.25, y - len);
    c.stroke();
  }
}

/** 暖色暗角 + 左上冷调 + 夕阳暖洗（只在 backdrop 开启时叠加）。 */
function atDrawVignette(c) {
  const g = atRadial(c, 236, 226, 140, 240, 240, 356, [
    [0, 'rgba(28,16,8,0)'],
    [0.56, 'rgba(28,18,10,0.05)'],
    [0.82, 'rgba(24,15,9,0.2)'],
    [1, 'rgba(16,9,6,0.44)'],
  ]);
  c.fillStyle = g;
  c.fillRect(0, 0, DESIGN, DESIGN);
  const g2 = atLinear(c, 0, 0, 250, 0, [
    [0, 'rgba(38,58,82,0.1)'],
    [1, 'rgba(38,58,82,0)'],
  ]);
  c.fillStyle = g2;
  c.fillRect(0, 0, DESIGN, DESIGN);
  const g3 = atRadial(c, 368, 130, 20, 368, 130, 260, [
    [0, 'rgba(255,216,146,0.11)'],
    [0.6, 'rgba(255,204,132,0.035)'],
    [1, 'rgba(255,200,120,0)'],
  ]);
  c.fillStyle = g3;
  c.fillRect(0, 0, DESIGN, DESIGN);
}

/* ------------------------------------------------------------------ */
/* 离屏缓存：背景 / 原野 / 树干 / 叶簇图集 / 地面落叶层（canvas+slot）      */
/* ------------------------------------------------------------------ */

const AT_CACHE = new WeakMap();
const LITTER_Y0 = 332;

function atHostOf(ctx) {
  const c = ctx && ctx.canvas;
  if (c && (typeof c === 'object' || typeof c === 'function')) return c;
  if (ctx && (typeof ctx === 'object' || typeof ctx === 'function')) return ctx;
  return null;
}

function atBucket(ctx, slot) {
  const host = atHostOf(ctx);
  if (!host) return null;
  try {
    let map = AT_CACHE.get(host);
    if (!map) {
      map = new Map();
      AT_CACHE.set(host, map);
    }
    const key = slot === undefined || slot === null ? '0' : String(slot);
    let bucket = map.get(key);
    if (!bucket) {
      bucket = { farKey: null, far: null, nearKey: null, near: null,
        treeKey: null, tree: null, litterKey: null, litter: null };
      map.set(key, bucket);
    }
    return bucket;
  } catch (err) {
    return null;
  }
}

function atPaintLeaf(ctx, sprites, sp, v, x, y, size, rot, sx, bs, sy) {
  const k = size / LEAF_BOX;
  const kx = (sx >= 0 ? 1 : -1) * Math.max(0.05, Math.abs(sx)) * k;
  const ky = (sy === undefined ? 1 : sy) * k;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(kx, ky);
  if (sprites) {
    ctx.drawImage(sprites[v], -LEAF_BOX / 2, -LEAF_BOX / 2);
  } else {
    ctx.translate(0, -1);
    atLeafShape(ctx, sp, atLeafPalette(sp, v, bs), bs);
  }
  ctx.restore();
}

function atDrawFruits(ctx, time, bs, pose) {
  for (let i = 0; i < AT_PLANE_FRUITS.length; i += 1) {
    const f = AT_PLANE_FRUITS[i];
    const topY = f.y - 26;
    const sw = Math.sin(time * 1.35 + f.seed) * 0.055
      + (pose ? (pose.gust * 0.14 * Math.sin(time * 16 + f.seed) + pose.shake * 0.22 * Math.sin(time * 18 + f.seed)) : 0);
    ctx.save();
    ctx.translate(f.x, topY);
    ctx.rotate(sw);
    ctx.translate(-f.x, -topY);
    ctx.strokeStyle = atRgba(80, 62, 40, 0.92, bs);
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(f.x, topY);
    ctx.quadraticCurveTo(f.x + 2.5, f.y - 15, f.x, f.y - f.r * 0.72);
    ctx.stroke();
    const g = atRadial(ctx, f.x - f.r * 0.36, f.y - f.r * 0.38, 0.5, f.x, f.y, f.r * 1.16, [
      [0, atRgba(190, 152, 88, 1, bs)],
      [0.48, atRgba(130, 94, 50, 1, bs)],
      [1, atRgba(64, 44, 24, 1, bs)],
    ]);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, TAU);
    ctx.fill();
    for (let j = 0; j < 11; j += 1) {
      const a = atH(j, 1, f.seed) * TAU;
      const rr = Math.sqrt(atH(j, 2, f.seed)) * f.r * 0.8;
      ctx.fillStyle = j % 3 === 0 ? atRgba(54, 36, 18, 0.42, bs) : atRgba(230, 196, 128, 0.3, bs);
      ctx.beginPath();
      ctx.arc(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr, 0.6 + atH(j, 3, f.seed) * 0.8, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = atRgba(255, 228, 170, 0.52, bs);
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * 0.7, -2.45, -1.02);
    ctx.stroke();
    ctx.fillStyle = atRgba(70, 50, 28, 0.92, bs);
    ctx.beginPath();
    atEllipse(ctx, f.x, f.y - f.r * 0.94, f.r * 0.34, f.r * 0.17, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function atBuildTreeCache(sp, S, bs, bright) {
  const sprites = atLeafSprites(sp, bs, bright);
  if (!sprites) return null;
  const nc = atNewCanvas(DESIGN * PX, DESIGN * PX);
  if (!nc) return null;
  const wc = nc.ctx;
  wc.save();
  wc.scale(PX, PX);
  wc.translate(BASE_X, BASE_Y);
  wc.scale(S, S);
  atDrawWood(wc, sp, bs);
  wc.restore();

  const model = AT_MODELS[sp];
  const cls = model.clusters;
  const items = [];
  let total = 0;
  for (let i = 0; i < cls.length; i += 1) {
    const cl = cls[i];
    const w = Math.max(2, Math.ceil((cl.x1 - cl.x0) * S * PX));
    const h = Math.max(2, Math.ceil((cl.y1 - cl.y0) * S * PX));
    items.push({ i, w, h });
    total += (w + 2) * (h + 2);
  }
  const sorted = items.slice().sort((a, b) => b.h - a.h);
  const limit = Math.max(sorted[0].w, Math.ceil(Math.sqrt(total * 1.25)));
  let px = 0, py = 0, rowH = 0, usedW = 0;
  for (let k = 0; k < sorted.length; k += 1) {
    const it = sorted[k];
    if (px > 0 && px + it.w > limit) {
      px = 0;
      py += rowH + 2;
      rowH = 0;
    }
    it.sx = px;
    it.sy = py;
    px += it.w + 2;
    if (it.h > rowH) rowH = it.h;
    if (px > usedW) usedW = px;
  }
  const atlasNC = atNewCanvas(Math.max(2, usedW), Math.max(2, py + rowH));
  if (!atlasNC) return null;
  const ac = atlasNC.ctx;
  const rects = new Array(cls.length);
  for (let k = 0; k < items.length; k += 1) {
    const it = items[k];
    const ci = it.i;
    const cl = cls[ci];
    rects[ci] = { sx: it.sx, sy: it.sy, sw: it.w, sh: it.h };
    ac.save();
    ac.beginPath();
    ac.rect(it.sx, it.sy, it.w, it.h);
    ac.clip();
    ac.translate(it.sx, it.sy);
    ac.scale(S * PX, S * PX);
    ac.translate(-cl.x0, -cl.y0);
    const fam = AT_LEAF_COLORS[sp][cl.family];
    const ux = Math.min(cl.cx - cl.x0, cl.x1 - cl.cx) * 0.98;
    const uy = Math.min(cl.cy - cl.y0, cl.y1 - cl.cy) * 0.98;
    atSoft(ac, cl.cx, cl.cy, ux, uy, 0, atMix(fam.deep, [30, 16, 12], 0.35), 0.34, bs);
    for (let i = 0; i < cl.leaves.length; i += 1) {
      const l = cl.leaves[i];
      ac.save();
      ac.translate(l.dx, l.dy);
      ac.rotate(l.rot);
      ac.scale(l.flip * l.size / LEAF_BOX, l.size / LEAF_BOX);
      ac.drawImage(sprites[l.v], -LEAF_BOX / 2, -LEAF_BOX / 2);
      ac.restore();
    }
    ac.restore();
  }
  return {
    sp, S, bright, bs, sprites,
    wood: nc.canvas,
    atlas: atlasNC.canvas,
    rects,
    clusters: cls,
    order: model.order,
  };
}

/** 地面落叶槽（纯数据；缓存与矢量回退共用）。 */
function atGenLitter(sp, cfg) {
  const g = cfg.ground / 100;
  if (g <= 0.001) return [];
  const rng = atMulberry(7001 + sp * 131 + Math.round(cfg.ground * 7));
  const n = Math.round(AT_LITTER_N[sp] * Math.pow(g, 1.08));
  const S = cfg.size;
  const arr = [];
  for (let i = 0; i < n; i += 1) {
    const u = rng();
    let x, y, far = false;
    if (u < 0.13) {
      x = -12 + rng() * 504;
      y = 342 + rng() * 42;
      far = true;
    } else if (u < 0.66) {
      const a = rng() * TAU;
      const d = Math.pow(rng(), 0.7);
      x = BASE_X + Math.cos(a) * d * (104 * S + 32) + (rng() - 0.5) * 12;
      y = BASE_Y + 10 + Math.sin(a) * d * (17 * S + 10) + (rng() - 0.5) * 10;
    } else {
      x = -8 + rng() * 496;
      y = 388 + Math.pow(rng(), 0.8) * 88;
    }
    if (y < 340) y = 340 + rng() * 8;
    if (y > 479) y = 479 - rng() * 5;
    const depthK = atClamp((y - 340) / 140, 0.05, 1);
    const sz = AT_GROUND_SIZE[sp] * cfg.leafSize * (0.68 + depthK * 0.62) * (0.78 + rng() * 0.46) * (far ? 0.82 : 1);
    const fam = Math.floor(rng() * 3);
    let lvl = rng() < 0.3 ? 0 : (rng() < 0.68 ? 1 : 2);
    if (far) lvl = Math.min(lvl, 1);
    arr.push({
      x, y, rot: (rng() * 2 - 1) * PI * 0.96, flip: rng() < 0.5 ? -1 : 1, size: sz,
      sy: 0.5 + rng() * 0.28, v: fam * 4 + lvl, alpha: far ? 0.84 : 0.97, far,
    });
  }
  arr.sort((a, b) => a.y - b.y);
  return arr;
}

function atPaintGroundLeaf(ctx, leaf, sprites, sp, bs) {
  // 小投影
  ctx.save();
  ctx.translate(leaf.x - leaf.size * 0.1, leaf.y + leaf.size * 0.06);
  ctx.rotate(leaf.rot * 0.35);
  ctx.globalAlpha = (Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1) * 0.26;
  ctx.fillStyle = atRgba(28, 20, 10, 1, bs);
  ctx.beginPath();
  atEllipse(ctx, 0, 0, leaf.size * 0.4, leaf.size * 0.115, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.save();
  const ga = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  ctx.globalAlpha = ga * leaf.alpha;
  atPaintLeaf(ctx, sprites, sp, leaf.v, leaf.x, leaf.y, leaf.size, leaf.rot, leaf.flip, bs, leaf.sy);
  ctx.restore();
}

function atBuildLitterCache(sp, cfg, bs, bright) {
  const sprites = atLeafSprites(sp, bs, bright);
  if (!sprites) return null;
  const leaves = atGenLitter(sp, cfg);
  const g = cfg.ground / 100;
  if (leaves.length === 0 && g <= 0.001) return { canvas: null, empty: true, sprites };
  const S = cfg.size;
  const hDesign = DESIGN - LITTER_Y0;
  const nc = atNewCanvas(DESIGN * PX, hDesign * PX);
  if (!nc) return null;
  const c = nc.ctx;
  c.save();
  c.scale(PX, PX);
  c.translate(0, -LITTER_Y0);
  if (g > 0.015) {
    const cx = BASE_X + 2, cy = BASE_Y + 13;
    const rx = 46 * S + 68 * g, ry = 7 * S + 14 * g;
    const pal = AT_LEAF_COLORS[sp][1];
    const dark = atMix(pal.deep, [54, 36, 20], 0.36);
    const warm = atMix(pal.mid, [90, 62, 26], 0.25);
    atSoft(c, cx - 5, cy + 3, rx * 1.24, ry * 1.7, 0, dark, 0.62, bs);
    atSoft(c, cx + rx * 0.18, cy - 1, rx * 0.86, ry * 1.05, 0, warm, 0.58, bs);
    atSoft(c, cx + rx * 0.42, cy - 2, rx * 0.52, ry * 0.68, 0, AT_LEAF_COLORS[sp][0].bright, 0.34, bs);
    atSoft(c, cx - rx * 0.5, cy + ry * 0.55, rx * 0.6, ry * 0.5, 0, [30, 20, 10], 0.32, bs);
  }
  for (let i = 0; i < leaves.length; i += 1) atPaintGroundLeaf(c, leaves[i], sprites, sp, bs);
  c.restore();
  return { canvas: nc.canvas, empty: false, sprites };
}

function atBuildOverscan(drawFn, bs) {
  const w = Math.round((DESIGN + OVER * 2) * PX);
  const nc = atNewCanvas(w, w);
  if (!nc) return null;
  const c = nc.ctx;
  c.save();
  c.scale(PX, PX);
  c.translate(OVER, OVER);
  drawFn(c, bs);
  c.restore();
  return nc.canvas;
}

function atEnsureCaches(bucket, cfg, bs, sp) {
  if (!bucket) return;
  if (cfg.backdrop) {
    if (bucket.farKey !== cfg.bright) {
      bucket.farKey = cfg.bright;
      bucket.far = atBuildOverscan(atDrawBackdropFar, bs);
    }
    if (bucket.nearKey !== cfg.bright) {
      bucket.nearKey = cfg.bright;
      bucket.near = atBuildOverscan(atDrawTerrain, bs);
    }
  }
  const tk = `${sp}|${cfg.size}|${cfg.bright}`;
  if (bucket.treeKey !== tk) {
    bucket.treeKey = tk;
    bucket.tree = atBuildTreeCache(sp, cfg.size, bs, cfg.bright);
  }
  const lk = `${sp}|${cfg.size}|${cfg.leafSize}|${cfg.ground}|${cfg.bright}`;
  if (bucket.litterKey !== lk) {
    bucket.litterKey = lk;
    bucket.litter = atBuildLitterCache(sp, cfg, bs, cfg.bright);
  }
}

/* ------------------------------------------------------------------ */
/* 每帧动态绘制：树影 · 树林的摆动 · 落叶 · 地面卷叶 · 光尘 · 飞鸟           */
/* ------------------------------------------------------------------ */

function atTreePose(cfg, fx, time) {
  const w = cfg.wind / 100;
  const gd = w < -0.04 ? -1 : 1;
  const lean = fx.roll * 0.05 + w * 0.011 + fx.gust * gd * 0.021
    + fx.shake * Math.sin(fx.shakeAge * 13.2) * 0.016 + fx.pitch * 0.004 + Math.sin(time * 0.8) * 0.0035;
  const swayShift = w * 5.4 + fx.roll * 9.5 + fx.gust * gd * 10.5
    + fx.shake * Math.sin(fx.shakeAge * 14.5 + 0.6) * 5.2;
  return { lean, swayShift, liftY: fx.pitch * 5, gd, w };
}

function atClusterSway(cl, pose, fx, time) {
  const lev = cl.lev;
  const dx = pose.swayShift * (0.36 + 0.64 * lev)
    + Math.sin(time * 1.05 + cl.phase) * 1.1 + Math.sin(time * 1.7 + cl.ph2) * 0.5
    + fx.gust * pose.gd * 4 * Math.sin(fx.gustAge * 16 + cl.phase);
  const dy = pose.liftY * lev * 0.5 + Math.sin(time * 1.25 + cl.ph2) * 0.7
    - fx.gust * 1.2 * Math.sin(fx.gustAge * 13 + cl.phase);
  const rot = pose.swayShift * 0.01 * (0.45 + 0.75 * lev)
    + 0.007 * Math.sin(time * 1.1 + cl.phase)
    + fx.gust * pose.gd * 0.022 * Math.sin(fx.gustAge * 15 + cl.phase)
    + fx.shake * 0.022 * Math.sin(fx.shakeAge * 15 + cl.phase * 1.7);
  return { dx, dy, rot };
}

function atDrawTree(ctx, sp, cfg, fx, time, bs, tree, sprites, pose) {
  const S = cfg.size;
  const model = AT_MODELS[sp];
  const cosL = Math.cos(pose.lean);
  const sinL = Math.sin(pose.lean);
  const cached = tree && tree.wood && tree.atlas && tree.rects;
  if (cached) {
    ctx.save();
    ctx.translate(BASE_X, BASE_Y);
    ctx.rotate(pose.lean);
    ctx.translate(-BASE_X, -BASE_Y);
    ctx.drawImage(tree.wood, 0, 0, DESIGN, DESIGN);
    ctx.restore();
    for (let oi = 0; oi < model.order.length; oi += 1) {
      const idx = model.order[oi];
      const cl = model.clusters[idx];
      const r = tree.rects[idx];
      const kp = atClusterSway(cl, pose, fx, time);
      const lx = cl.cx * S;
      const ly = cl.cy * S;
      const ax = BASE_X + cosL * lx - sinL * ly + kp.dx;
      const ay = BASE_Y + sinL * lx + cosL * ly + kp.dy;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(pose.lean + kp.rot);
      ctx.drawImage(tree.atlas, r.sx, r.sy, r.sw, r.sh,
        -(cl.cx - cl.x0) * S, -(cl.cy - cl.y0) * S, r.sw / PX, r.sh / PX);
      ctx.restore();
    }
  } else {
    // 无 DOM / 缓存失败：直接矢量绘制（骨架 + 每片叶子）
    ctx.save();
    ctx.translate(BASE_X, BASE_Y);
    ctx.rotate(pose.lean);
    ctx.scale(S, S);
    atDrawWood(ctx, sp, bs);
    ctx.restore();
    for (let oi = 0; oi < model.order.length; oi += 1) {
      const idx = model.order[oi];
      const cl = model.clusters[idx];
      const kp = atClusterSway(cl, pose, fx, time);
      const lx = cl.cx * S;
      const ly = cl.cy * S;
      const ax = BASE_X + cosL * lx - sinL * ly + kp.dx;
      const ay = BASE_Y + sinL * lx + cosL * ly + kp.dy;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(pose.lean + kp.rot);
      ctx.scale(S, S);
      ctx.translate(-cl.cx, -cl.cy);
      atSoft(ctx, cl.cx, cl.cy + cl.r * 0.2, cl.r * 0.9, cl.r * 0.68, 0,
        atMix(AT_LEAF_COLORS[sp][cl.family].deep, [30, 16, 12], 0.35), 0.42, bs);
      for (let i = 0; i < cl.leaves.length; i += 1) {
        const l = cl.leaves[i];
        ctx.save();
        ctx.translate(l.dx, l.dy);
        ctx.rotate(l.rot);
        ctx.scale(l.flip * l.size / LEAF_BOX, l.size / LEAF_BOX);
        ctx.translate(0, -1);
        atLeafShape(ctx, sp, atLeafPalette(sp, l.v, bs), bs);
        ctx.restore();
      }
      ctx.restore();
    }
  }
  if (sp === 2) {
    ctx.save();
    ctx.translate(BASE_X, BASE_Y);
    ctx.rotate(pose.lean);
    ctx.scale(S, S);
    atDrawFruits(ctx, time, bs, { gust: fx.gust, shake: fx.shake });
    ctx.restore();
  }
}

function atDrawShadow(ctx, cfg, pose, bs) {
  const S = cfg.size;
  const k = cfg.backdrop ? 1 : 0.86;
  const bx = BASE_X - pose.swayShift * 0.6;
  atSoft(ctx, bx - 42 * S, BASE_Y + 16, 160 * S, 24 * S, -0.05, [30, 22, 12], 0.44 * k, bs);
  atSoft(ctx, bx - 106 * S, BASE_Y + 8, 64 * S, 16 * S, -0.08, [30, 22, 12], 0.27 * k, bs);
  atSoft(ctx, bx + 8 * S, BASE_Y + 4, 88 * S, 16 * S, 0, [28, 20, 10], 0.36 * k, bs);
  atSoft(ctx, bx - 4 * S, BASE_Y + 5, 36 * S, 9 * S, 0, [20, 14, 8], 0.48 * k, bs);
  atSoft(ctx, bx - 60 * S, BASE_Y + 25, 76 * S, 5 * S, 0.15, [26, 19, 10], 0.34 * k, bs);
}

function atDrawFallBase(ctx, cfg, sp, fx, pose, time, bs, sprites, backPass, stats) {
  const n = cfg.leaves;
  const S = cfg.size;
  const clusters = AT_MODELS[sp].clusters;
  const seed = 811 + sp * 23;
  const ga = ctx.globalAlpha;
  const cosL = Math.cos(pose.lean);
  const sinL = Math.sin(pose.lean);
  const wvBase = cfg.wind * 0.5;
  for (let i = 0; i < n; i += 1) {
    const rl = atH(i, 1, seed);
    const far = rl < 0.16;
    const near = rl > 0.9;
    if (far !== backPass) continue;
    const cl = clusters[Math.floor(atH(i, 2, seed) * clusters.length) % clusters.length];
    const ang = atH(i, 3, seed) * TAU;
    const rad = Math.sqrt(atH(i, 4, seed)) * cl.r * 0.86;
    const lx = (cl.cx + Math.cos(ang) * rad) * S;
    const ly = (cl.cy + Math.sin(ang) * rad * 0.84) * S;
    const x0 = BASE_X + cosL * lx - sinL * ly + pose.swayShift * cl.lev * 0.6;
    const y0 = BASE_Y + sinL * lx + cosL * ly;
    const life = 4.2 + atH(i, 5, seed) * 4.6;
    const period = life / Math.pow(cfg.speed, 0.9);
    let u = time / period + atH(i, 6, seed);
    u -= Math.floor(u);
    if (u >= 0.94) continue;
    const p = u / 0.94;
    const ta = p * life;
    const sizeK = far ? 0.68 + atH(i, 7, seed) * 0.16 : (near ? 1.22 + atH(i, 7, seed) * 0.22 : 0.88 + atH(i, 7, seed) * 0.26);
    const size = AT_FALL_SIZE[sp] * cfg.leafSize * sizeK;
    const landY = far ? 362 + atH(i, 8, seed) * 32 : (near ? 405 + atH(i, 8, seed) * 68 : 392 + atH(i, 8, seed) * 70);
    const swPh = atH(i, 15, seed) * TAU;
    const flAmp = (2.5 + atH(i, 9, seed) * 4.5) * (far ? 0.6 : 1);
    const flFreq = 1.7 + atH(i, 10, seed) * 1.8;
    let y = y0 + (landY - y0) * Math.pow(p, 1.04)
      + Math.sin(ta * flFreq + swPh) * flAmp * (0.3 + 0.7 * p) + fx.pitch * (p * 13 - 4);
    const windV = wvBase * (0.55 + atH(i, 12, seed) * 0.95) * (far ? 0.55 : 1);
    const amp = (7 + atH(i, 13, seed) * 16) * (far ? 0.6 : (near ? 1.25 : 1));
    const swFreq = 0.85 + atH(i, 14, seed) * 1.0;
    let x = x0 + (windV + fx.roll * 42) * ta
      + amp * (Math.sin(ta * swFreq + swPh) - Math.sin(swPh)) * (0.55 + 0.45 * p)
      + Math.sin(ta * 0.62 + swPh * 2.3) * 6 * p;
    if (fx.gustPow > 0.002 && fx.gustAge < 1.25) {
      const a = Math.min(fx.gustAge, 1.2);
      const s0 = Math.max(0, a - ta);
      const dd = (a - a * a / 2.4) - (s0 - s0 * s0 / 2.4);
      x += pose.gd * fx.gustPow * 150 * dd;
    }
    if (fx.shake > 0.002) x += Math.sin(fx.shakeAge * 11 + swPh * 3) * fx.shake * 9 * (0.3 + 0.7 * p);
    if (x < -42 || x > 522 || y < -30 || y > 486) continue;
    const alpha = Math.min(1, p / 0.055) * Math.min(1, (1 - p) / 0.13) * (far ? 0.78 : (near ? 0.96 : 0.9));
    const rot = swPh + (atH(i, 16, seed) - 0.5) * 2.2 * ta + Math.sin(ta * swFreq * 1.6 + swPh) * 0.85
      + (atH(i, 17, seed) - 0.5) * 0.8;
    const fc = Math.cos(ta * (1.3 + atH(i, 18, seed) * 2.8) + swPh * 1.9);
    const sx = (fc >= 0 ? 1 : -1) * (0.28 + 0.72 * Math.abs(fc));
    let fam = cl.family;
    if (atH(i, 19, seed) < 0.28) fam = Math.floor(atH(i, 20, seed) * 3) % 3;
    const lvl = far ? 1 + Math.floor(atH(i, 21, seed) * 2)
      : (near ? 2 + Math.floor(atH(i, 22, seed) * 2) : 1 + Math.floor(atH(i, 23, seed) * 3));
    const v = fam * 4 + Math.min(3, lvl);
    if (stats) {
      if (far) stats.far += 1; else stats.near += 1;
      stats.falling += 1;
    }
    ctx.globalAlpha = ga * alpha;
    atPaintLeaf(ctx, sprites, sp, v, x, y, size, rot, sx, bs);
  }
  ctx.globalAlpha = ga;
}

function atDrawFallExtras(ctx, cfg, sp, fx, pose, time, bs, sprites, stats) {
  const ga = ctx.globalAlpha;
  const S = cfg.size;
  const clusters = AT_MODELS[sp].clusters;
  const cosL = Math.cos(pose.lean);
  const sinL = Math.sin(pose.lean);
  function pass(isGust, count, age, seq) {
    if (!(age >= 0) || age > 4.9) return;
    const baseSeed = (isGust ? 5101 : 6101) + sp * 131 + seq * 17;
    for (let k = 0; k < count; k += 1) {
      const delay = atH(k, 1, baseSeed) * (isGust ? 0.42 : 0.36);
      const ta = age - delay;
      if (ta < 0) continue;
      const life = (isGust ? 1.55 : 1.4) + atH(k, 2, baseSeed) * (isGust ? 1.8 : 1.55);
      if (ta >= life) continue;
      const p = ta / life;
      const cl = clusters[Math.floor(atH(k, 3, baseSeed) * clusters.length) % clusters.length];
      const ang = atH(k, 4, baseSeed) * TAU;
      const rad = Math.sqrt(atH(k, 5, baseSeed)) * cl.r * 0.72;
      let ox = cl.cx + Math.cos(ang) * rad;
      const oy = cl.cy + Math.sin(ang) * rad * 0.8 - 10;
      if (isGust) ox -= pose.gd * (8 + atH(k, 6, baseSeed) * 14);
      const lx = ox * S, ly = oy * S;
      const x0 = BASE_X + cosL * lx - sinL * ly + pose.swayShift * 0.5;
      const y0 = BASE_Y + sinL * lx + cosL * ly;
      const side = atH(k, 7, baseSeed) < 0.5 ? -1 : 1;
      const vx0 = isGust ? pose.gd * (34 + atH(k, 8, baseSeed) * 68) : side * (22 + atH(k, 8, baseSeed) * 62);
      const wv = cfg.wind * 0.42 * (0.5 + atH(k, 9, baseSeed) * 0.9);
      const swF = 2.4 + atH(k, 10, baseSeed) * 2.3;
      const swP = atH(k, 11, baseSeed) * TAU;
      const x = x0 + (vx0 + wv + fx.roll * 30) * ta + Math.sin(ta * swF + swP) * 11 * (0.35 + 0.65 * p);
      const vy0 = -(20 + atH(k, 12, baseSeed) * 46) * (isGust ? 1 : 1.18);
      const gr = (118 + atH(k, 13, baseSeed) * 84) * Math.min(1.5, cfg.speed);
      const y = y0 + vy0 * ta + 0.5 * gr * ta * ta + fx.pitch * p * 10;
      const landY = 398 + atH(k, 14, baseSeed) * 68;
      if (y > landY || x < -42 || x > 522 || y > 486) continue;
      const size = AT_FALL_SIZE[sp] * cfg.leafSize * (0.82 + atH(k, 15, baseSeed) * 0.38) * (isGust ? 1 : 0.94);
      const alpha = Math.min(1, ta / 0.07) * Math.min(1, (life - ta) / 0.3) * Math.min(1, (landY - y) / 26) * 0.94;
      const rot = swP + side * ta * (2.0 + atH(k, 16, baseSeed) * 2.6) + Math.sin(ta * swF + swP) * 0.9;
      const fc = Math.cos(ta * (2.2 + atH(k, 17, baseSeed) * 3.4) + swP * 2);
      const sx = (fc >= 0 ? 1 : -1) * (0.3 + 0.7 * Math.abs(fc));
      let fam = cl.family;
      if (atH(k, 18, baseSeed) < 0.3) fam = Math.floor(atH(k, 19, baseSeed) * 3) % 3;
      const lvl = Math.min(3, 2 + Math.floor(atH(k, 20, baseSeed) * 2));
      if (stats) { stats.extra += 1; stats.falling += 1; }
      ctx.globalAlpha = ga * alpha;
      atPaintLeaf(ctx, sprites, sp, fam * 4 + lvl, x, y, size, rot, sx, bs);
    }
  }
  pass(true, Math.round(cfg.leaves * 1.15), fx.gustAge, fx.gustSeq);
  if (cfg.imu) pass(false, Math.round(cfg.leaves * 0.85), fx.shakeAge, fx.shakeSeq);
  ctx.globalAlpha = ga;
}

function atDrawSwirl(ctx, cfg, sp, fx, pose, time, bs, sprites, stats) {
  const g = cfg.ground / 100;
  if (g <= 0.01) return;
  const ga = ctx.globalAlpha;
  const S = cfg.size;
  function pass(isGust, age, seq, dir) {
    if (!(age >= 0) || age > 2.6) return;
    const baseSeed = (isGust ? 7101 : 7201) + sp * 67 + seq * 11;
    const n = Math.round(6 + g * 26);
    for (let k = 0; k < n; k += 1) {
      const delay = atH(k, 1, baseSeed) * 0.34;
      const ta = age - delay;
      if (ta < 0) continue;
      const life = 0.85 + atH(k, 2, baseSeed) * 0.75;
      if (ta >= life) continue;
      const side = isGust ? dir : (atH(k, 3, baseSeed) < 0.5 ? -1 : 1);
      const x0 = BASE_X + side * (18 + atH(k, 4, baseSeed) * 116) * S + (atH(k, 5, baseSeed) - 0.5) * 30;
      const y0 = 398 + atH(k, 6, baseSeed) * 58;
      const vx = side * (22 + atH(k, 7, baseSeed) * 48) + dir * (isGust ? 24 : 6) + cfg.wind * 0.15;
      const vy = -(44 + atH(k, 8, baseSeed) * 66);
      const gr = 100 + atH(k, 9, baseSeed) * 54;
      const x = x0 + vx * ta + Math.sin(ta * 5.4 + k * 1.3) * 11;
      const y = y0 + vy * ta + 0.5 * gr * ta * ta;
      if (y > y0 + 5) continue;
      const size = AT_GROUND_SIZE[sp] * cfg.leafSize * (0.88 + atH(k, 10, baseSeed) * 0.42);
      const alpha = Math.min(1, ta / 0.06) * Math.min(1, (life - ta) / 0.32) * 0.95;
      const rot = atH(k, 11, baseSeed) * TAU + ta * (3.4 + atH(k, 12, baseSeed) * 4.6) * side;
      const fc = Math.cos(ta * (4 + atH(k, 13, baseSeed) * 4) + atH(k, 14, baseSeed) * 6);
      const sx = (fc >= 0 ? 1 : -1) * (0.3 + 0.7 * Math.abs(fc));
      const fam = Math.floor(atH(k, 15, baseSeed) * 3) % 3;
      const lvl = 1 + Math.floor(atH(k, 16, baseSeed) * 2);
      if (stats) stats.swirl += 1;
      ctx.globalAlpha = ga * alpha;
      atPaintLeaf(ctx, sprites, sp, fam * 4 + Math.min(3, lvl), x, y, size, rot, sx, bs);
    }
  }
  pass(true, fx.gustAge, fx.gustSeq, pose.gd);
  if (cfg.imu) pass(false, fx.shakeAge, fx.shakeSeq, pose.gd);
  ctx.globalAlpha = ga;
}

function atDrawMotes(ctx, time, bs) {
  const ga = ctx.globalAlpha;
  ctx.save();
  try { ctx.globalCompositeOperation = 'lighter'; } catch (err) { /* ignore */ }
  for (let i = 0; i < 28; i += 1) {
    const bx = 24 + atH(i, 1, 93) * 432;
    const by = 104 + atH(i, 2, 93) * 330;
    const ph = atH(i, 3, 93) * TAU;
    const x = bx + Math.sin(time * 0.17 + atH(i, 4, 93) * 4 + ph) * 20;
    const y = by + Math.cos(time * 0.13 + ph) * 12 + Math.sin(time * 0.21 + ph * 2) * 4;
    const tw = 0.5 + 0.5 * Math.sin(time * (0.55 + atH(i, 5, 93) * 0.9) + ph * 3);
    const a = (0.12 + 0.4 * tw) * (0.6 + 0.4 * atH(i, 6, 93));
    const r = 0.55 + atH(i, 7, 93) * atH(i, 7, 93) * 1.6;
    if (atH(i, 8, 93) > 0.68) atSoft(ctx, x, y, r * 4.5, r * 4.5, 0, [255, 230, 170], a * 0.55, bs);
    ctx.globalAlpha = ga * Math.min(1, a + 0.1);
    atFillCircle(ctx, x, y, r, atRgba(255, 238, 198, 0.95, bs));
  }
  ctx.restore();
}

function atDrawBirds(ctx, time, bs) {
  const ga = ctx.globalAlpha;
  ctx.save();
  ctx.strokeStyle = atRgba(76, 60, 46, 1, bs);
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i += 1) {
    const bx = 170 + ((time * 5.5 + i * 47) % 300);
    const by = 88 + i * 13 + Math.sin(time * 0.22 + i * 1.7) * 5;
    const flap = Math.sin(time * 5.4 + i * 1.9);
    const w = 3.6 + i * 0.9;
    const yy = by + flap * 1.6;
    ctx.globalAlpha = ga * 0.58;
    ctx.beginPath();
    ctx.moveTo(bx - w, yy + flap * 1.2);
    ctx.quadraticCurveTo(bx - w * 0.4, yy - 1.4, bx, by);
    ctx.quadraticCurveTo(bx + w * 0.4, yy - 1.4, bx + w, yy + flap * 1.2);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 场景合成                                                            */
/* ------------------------------------------------------------------ */

function atDrawLitterVector(ctx, sp, cfg, bs, sprites) {
  const g = cfg.ground / 100;
  if (g <= 0.001) return;
  const S = cfg.size;
  const pal = AT_LEAF_COLORS[sp][1];
  const cx = BASE_X + 2, cy = BASE_Y + 13;
  const rx = 46 * S + 68 * g, ry = 7 * S + 14 * g;
  atSoft(ctx, cx - 5, cy + 3, rx * 1.2, ry * 1.65, 0, atMix(pal.deep, [54, 36, 20], 0.36), 0.6, bs);
  atSoft(ctx, cx + rx * 0.18, cy - 1, rx * 0.85, ry * 1.0, 0, atMix(pal.mid, [90, 62, 26], 0.25), 0.55, bs);
  atSoft(ctx, cx + rx * 0.42, cy - 2, rx * 0.5, ry * 0.66, 0, AT_LEAF_COLORS[sp][0].bright, 0.32, bs);
  atSoft(ctx, cx - rx * 0.5, cy + ry * 0.55, rx * 0.58, ry * 0.48, 0, [30, 20, 10], 0.3, bs);
  const leaves = atGenLitter(sp, cfg);
  for (let i = 0; i < leaves.length; i += 1) atPaintGroundLeaf(ctx, leaves[i], sprites, sp, bs);
}

function atDrawScene(ctx, cfg, fx, time, slot, bucket, stats) {
  const sp = fx.species;
  const bs = cfg.bright / 255;
  const pose = atTreePose(cfg, fx, time);
  const sprites = atLeafSprites(sp, bs, cfg.bright);
  if (bucket) atEnsureCaches(bucket, cfg, bs, sp);

  if (cfg.backdrop) {
    const farX = -fx.roll * 9;
    const farY = fx.pitch * 5.5;
    const nearX = -fx.roll * 3.2;
    const nearY = fx.pitch * 2.0;
    if (bucket && bucket.far) {
      ctx.drawImage(bucket.far, -OVER + farX, -OVER + farY, DESIGN + 2 * OVER, DESIGN + 2 * OVER);
    } else {
      atDrawBackdropFar(ctx, bs);
    }
    atDrawBirds(ctx, time, bs);
    if (bucket && bucket.near) {
      ctx.drawImage(bucket.near, -OVER + nearX, -OVER + nearY, DESIGN + 2 * OVER, DESIGN + 2 * OVER);
    } else {
      atDrawTerrain(ctx, bs);
    }
  }

  atDrawShadow(ctx, cfg, pose, bs);
  if (bucket) {
    if (bucket.litter && bucket.litter.canvas) {
      ctx.drawImage(bucket.litter.canvas, 0, LITTER_Y0, DESIGN, DESIGN - LITTER_Y0);
    }
  } else {
    atDrawLitterVector(ctx, sp, cfg, bs, sprites);
  }

  atDrawFallBase(ctx, cfg, sp, fx, pose, time, bs, sprites, true, stats);
  atDrawTree(ctx, sp, cfg, fx, time, bs, bucket ? bucket.tree : null, sprites, pose);
  atDrawFallBase(ctx, cfg, sp, fx, pose, time, bs, sprites, false, stats);
  atDrawFallExtras(ctx, cfg, sp, fx, pose, time, bs, sprites, stats);
  atDrawSwirl(ctx, cfg, sp, fx, pose, time, bs, sprites, stats);

  if (cfg.backdrop) {
    atDrawMotes(ctx, time, bs);
    atDrawVignette(ctx);
  }
}

/* ------------------------------------------------------------------ */
/* 交互：BOOT 短 / 长按 · 摇一摇 · 倾斜（JS 键盘模拟；状态按 canvas+slot）  */
/* ------------------------------------------------------------------ */

const AT_LIVE = new WeakMap();
const AT_ARROW = { state: null, left: false, right: false, up: false, down: false, strong: false };
let AT_LAST_STATE = null;
let AT_LAST_DRAW_AT = -1e9;
const AT_ACTIVE_MS = 1500;
const AT_DEBUG = (() => {
  try { return typeof globalThis !== 'undefined' && !!globalThis.__AUTUMN_TREE_DEBUG__; } catch (err) { return false; }
})();

function atNowMs() {
  try {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
  } catch (err) { /* ignore */ }
  return Date.now();
}

function atNewLive() {
  return {
    ready: false,
    cfgSpecies: -1,
    species: 0,
    queue: [],          // 1 = BOOT 长按（换下一树种）, 2 = BOOT 短按（gust）, 3 = 摇一摇
    gustAge: 99,
    gustPow: 0,
    gustSeq: 0,
    shakeAge: 99,
    shakeSeq: 0,
    lastTime: null,
  };
}

function atLiveFor(ctx, slot) {
  const host = atHostOf(ctx);
  if (!host) return atNewLive();
  try {
    let bucket = AT_LIVE.get(host);
    if (!bucket) {
      bucket = new Map();
      AT_LIVE.set(host, bucket);
    }
    const key = slot === undefined || slot === null ? '0' : String(slot);
    let st = bucket.get(key);
    if (!st) {
      st = atNewLive();
      bucket.set(key, st);
    }
    return st;
  } catch (err) {
    return atNewLive();
  }
}

/**
 * 推进互动状态并返回本帧派生量（不改 cfg）。
 * 首次 / cfg.species 变化：runtimeSpecies 重置为配置树种。
 * 队列顺序消费：B 短按 → gust=1.0（1.2s 线性衰减）；N 长按 → 下一树种 + 小 gust；
 * S 摇一摇 → shake（atImu=0 时忽略）。
 */
function atTickLive(st, cfg, time) {
  let dt = 0;
  if (st.lastTime !== null) {
    const raw = time - st.lastTime;
    if (raw > 0) dt = raw > 0.25 ? 0.25 : raw;
  }
  st.lastTime = time;

  if (!st.ready) {
    st.ready = true;
    st.cfgSpecies = cfg.species;
    st.species = cfg.species;
    st.gustAge = 99;
    st.shakeAge = 99;
    st.gustPow = 0;
  }
  if (st.cfgSpecies !== cfg.species) {
    st.cfgSpecies = cfg.species;
    st.species = cfg.species;
  }
  if (dt > 0) {
    st.gustAge = st.gustAge + dt > 99 ? 99 : st.gustAge + dt;
    st.shakeAge = st.shakeAge + dt > 99 ? 99 : st.shakeAge + dt;
  }
  while (st.queue.length > 0) {
    const ev = st.queue.shift();
    if (ev === 2) {
      // BOOT 短按：强 gust，1.2s 内大量额外落叶 + 树摇 + 地面卷叶
      const remain = st.gustAge < 1.2 ? st.gustPow * (1 - st.gustAge / 1.2) : 0;
      st.gustPow = remain > 1 ? remain : 1;
      st.gustAge = 0;
      st.gustSeq = (st.gustSeq + 1) % 997;
    } else if (ev === 1) {
      // BOOT 长按：切到下一树种 + 一点余风
      st.species = (st.species + 1) % 4;
      const remain = st.gustAge < 1.2 ? st.gustPow * (1 - st.gustAge / 1.2) : 0;
      st.gustPow = remain > 0.7 ? remain : 0.7;
      st.gustAge = 0;
      st.gustSeq = (st.gustSeq + 1) % 997;
    } else if (ev === 3) {
      if (cfg.imu) {
        st.shakeAge = 0;
        st.shakeSeq = (st.shakeSeq + 1) % 997;
      }
    }
  }

  // 无按键时的合成慢摆（与 butterflyLive 回退一致）；输入倾斜
  const rollBase = cfg.imu ? 0.12 * Math.sin(time * 0.23 + 1.0) : 0;
  const pitchBase = cfg.imu ? 0.10 * Math.sin(time * 0.37) : 0;
  let kr = 0;
  let kp = 0;
  if (cfg.imu && AT_ARROW.state === st) {
    const mag = AT_ARROW.strong ? 0.78 : 0.52;
    kr = ((AT_ARROW.right ? 1 : 0) - (AT_ARROW.left ? 1 : 0)) * mag;
    kp = ((AT_ARROW.down ? 1 : 0) - (AT_ARROW.up ? 1 : 0)) * mag;
  }
  const gustPow = st.gustAge < 99 ? st.gustPow : 0;
  const gust = st.gustAge < 1.2 ? st.gustPow * (1 - st.gustAge / 1.2) : 0;
  const shake = cfg.imu && st.shakeAge < 1.2 ? 1 - st.shakeAge / 1.2 : 0;
  return {
    species: st.species,
    gust, gustPow, gustAge: st.gustAge, gustSeq: st.gustSeq,
    shake, shakeAge: st.shakeAge, shakeSeq: st.shakeSeq,
    roll: rollBase + kr, pitch: pitchBase + kp, keyRoll: kr, keyPitch: kp,
  };
}

/* ---- 键盘：焦点判断（文本类整体忽略；range 只屏蔽方向键，B/N/S 仍有效） ---- */

function atScanEditable(node, info) {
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

function atKeyFocusInfo(ev) {
  const info = { blockAll: false, blockArrows: false };
  try {
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : null;
    if (path && path.length) atScanEditable(path[0], info);
    atScanEditable(ev.target, info);
    if (typeof document !== 'undefined' && document) atScanEditable(document.activeElement, info);
  } catch (err) { /* ignore */ }
  return info;
}

function atReleaseArrowKeys() {
  AT_ARROW.state = null;
  AT_ARROW.left = false;
  AT_ARROW.right = false;
  AT_ARROW.up = false;
  AT_ARROW.down = false;
  AT_ARROW.strong = false;
}

function atHandleKeyDown(ev) {
  if (!ev || typeof ev.key !== 'string') return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const key = ev.key;
  if (key === 'Shift') {
    if (AT_ARROW.state) AT_ARROW.strong = true;
    return;
  }
  const info = atKeyFocusInfo(ev);
  if (info.blockAll) return;
  const now = atNowMs();
  if (!AT_LAST_STATE || now - AT_LAST_DRAW_AT > AT_ACTIVE_MS) return;

  if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
    if (info.blockArrows) return;   // range 滑杆的箭头键保持原生调值
    if (AT_ARROW.state !== AT_LAST_STATE) atReleaseArrowKeys();
    AT_ARROW.state = AT_LAST_STATE;
    AT_ARROW.strong = !!ev.shiftKey;
    if (key === 'ArrowLeft') AT_ARROW.left = true;
    else if (key === 'ArrowRight') AT_ARROW.right = true;
    else if (key === 'ArrowUp') AT_ARROW.up = true;
    else AT_ARROW.down = true;
    if (typeof ev.preventDefault === 'function') ev.preventDefault();
    return;
  }
  if (ev.repeat) return;
  let code = 0;
  if (key === 'b' || key === 'B') code = 2;
  else if (key === 'n' || key === 'N') code = 1;
  else if (key === 's' || key === 'S') code = 3;
  if (!code) return;
  if (AT_LAST_STATE.queue.length < 32) AT_LAST_STATE.queue.push(code);
  if (typeof ev.preventDefault === 'function') ev.preventDefault();
}

function atHandleKeyUp(ev) {
  if (!ev || typeof ev.key !== 'string') return;
  const key = ev.key;
  if (key === 'Shift') {
    AT_ARROW.strong = false;
    return;
  }
  if (key === 'ArrowLeft') AT_ARROW.left = false;
  else if (key === 'ArrowRight') AT_ARROW.right = false;
  else if (key === 'ArrowUp') AT_ARROW.up = false;
  else if (key === 'ArrowDown') AT_ARROW.down = false;
  else return;
  if (!AT_ARROW.left && !AT_ARROW.right && !AT_ARROW.up && !AT_ARROW.down) {
    AT_ARROW.state = null;
    AT_ARROW.strong = false;
  }
}

function atHandleKeyBlur() {
  atReleaseArrowKeys();
}

function atHandleVisibility() {
  try {
    if (typeof document === 'undefined' || !document || document.hidden) atReleaseArrowKeys();
  } catch (err) { /* ignore */ }
}

// 只在 window 上装一套监听：用固定 hub 防止模块被重复加载时重复绑定（新实例接管 api）
const AT_KEY_HUB = (() => {
  if (typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return null;
  try {
    let hub = window.__cyberprismAutumnTreeKeysV1;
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
      window.__cyberprismAutumnTreeKeysV1 = hub;
    }
    return hub;
  } catch (err) {
    return null;
  }
})();
if (AT_KEY_HUB) {
  AT_KEY_HUB.api = { down: atHandleKeyDown, up: atHandleKeyUp, blur: atHandleKeyBlur, vis: atHandleVisibility };
}

/* ------------------------------------------------------------------ */
/* 对外 draw                                                           */
/* ------------------------------------------------------------------ */

/**
 * 渲染入口（320 逻辑坐标；设计空间 480×480）。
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
  const alpha = Number.isFinite(na) ? atClamp(na, 0, 1) : 1;
  if (alpha <= 0.002) return;

  const cfg = atReadConfig(opt.el);
  const slot = opt.slot === undefined || opt.slot === null ? 0 : opt.slot;
  const sc = size / 240;
  const time = tt * sp;

  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.translate(-240, -240);
    if (cfg.mirror) {
      ctx.translate(DESIGN, 0);
      ctx.scale(-1, 1);
    }
    ctx.beginPath();
    ctx.rect(0, 0, DESIGN, DESIGN);
    ctx.clip();
    const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
    ctx.globalAlpha = prevAlpha * alpha;

    const live = atLiveFor(ctx, slot);
    const fx = atTickLive(live, cfg, time);
    const bucket = atBucket(ctx, slot);
    const stats = {
      species: fx.species, speciesCfg: cfg.species, leaves: cfg.leaves,
      falling: 0, far: 0, near: 0, extra: 0, swirl: 0,
      gust: fx.gust, gustPow: fx.gustPow, gustAge: fx.gustAge, gustSeq: fx.gustSeq,
      shake: fx.shake, shakeAge: fx.shakeAge, shakeSeq: fx.shakeSeq,
      roll: fx.roll, pitch: fx.pitch,
    };
    atDrawScene(ctx, cfg, fx, time, slot, bucket, stats);

    AT_LAST_STATE = live;
    AT_LAST_DRAW_AT = atNowMs();
    if (AT_DEBUG) {
      try { globalThis.__AUTUMN_TREE_DEBUG_LAST__ = stats; } catch (err) { /* ignore */ }
    }
  } finally {
    ctx.restore();
  }
}
