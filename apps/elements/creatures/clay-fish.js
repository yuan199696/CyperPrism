/**
 * 生物 · 橡皮泥鱼群（clay-fish）。
 *
 * 参考 cyper-prism-scene/clay-fish 的「分件橡皮泥胖鱼」：
 *   - 每条鱼由头 / 胖身体 / 口鼻 / 尾柄 / 上下两瓣扇尾 / 背鳍 / 胸鳍拼成，
 *     腮、肚皮、脸颊、小圆嘴、舌头、黑豆瞳孔和两颗高光都是单独的一层；
 *   - 四槽配色（每槽单色 / 双色渐变，头→尾 / 背→腹）分别给身体、头与口鼻、
 *     尾与鱼鳍上色；每条鱼至少两种颜色（身体按序号轮槽，头与尾从另外三槽抽）；
 *   - 轨迹与摆尾直接沿用参考 fish.c 的固定种子（0x51F15EED）、四条正弦叠加、
 *     景深 z、`wph` 摆尾相位，所以与参考工程同一时刻的游动布局一致；
 *   - 软陶明暗用屏幕左上前方的柔光 + 右下暗部 + 分件接缝压暗 + 细颗粒实现，
 *     轮廓外再叠一层同色轻辉光；
 *   - 默认每 8 秒自动撒一把鱼食（cfFoodNum 粒），鱼会各自认领最近的一粒、
 *     朝它转头、追上去吃掉；鱼食独立于 BOOT（不依赖不存在的按键 API）。
 *   - 三个 IMU 开关：视差 / 重力用合成慢摆（同 butterfly_live 无 IMU 时的
 *     0.12·sin(0.23t) / 0.10·sin(0.37t)）；惊散在预览里用每 10.5 秒一次的
 *     合成「水波惊扰」展示，C++ 版则用 bflyLiveBurst()。
 *
 * 全部图形都是解析求值、无跨帧依赖的游动（只保留追食的平滑偏移状态，按
 * canvas + slot 存在 WeakMap 里）；因此同一画布可以同时预览多个鱼群。
 */
import { hash01 } from '../_shared.js';

export const meta = {
  kind: 20,
  id: 'clay-fish',
  uid: 'creatures&ClayFishHolo001',
  label: '橡皮泥鱼群',
  group: '生物',
  hint: '分件软陶胖鱼 · 四槽多巴胺配色 · 摆尾游弋',
};

const SLOT_META = [
  { label: '草莓奶昔 / 覆盆子', c: '#FF5C8A', d: '#D92A6A' },
  { label: '柠檬汽水 / 橘子汽水', c: '#FFD23F', d: '#F08C1A' },
  { label: '薄荷汽水 / 深海薄荷', c: '#2FDCC0', d: '#0F9E8A' },
  { label: '葡萄汽水 / 深葡萄', c: '#A86BFF', d: '#6C3CE0' },
];

/** 本元素默认配置（键名 / 默认值严格对齐 element-contract.md）。 */
export const DEFAULTS = {
  cfCount: 5,
  cfFishSize: 1.0,
  cfSpeed: 1.0,
  cfBright: 255,
  cfFoodNum: 4,
  cfImuPar: 1,
  cfImuGrav: 1,
  cfImuScare: 1,
  cfMirror: 0,
  cfMode0: 0, cfAxis0: 0, cfC0: '#FF5C8A', cfD0: '#D92A6A',
  cfMode1: 0, cfAxis1: 0, cfC1: '#FFD23F', cfD1: '#F08C1A',
  cfMode2: 0, cfAxis2: 0, cfC2: '#2FDCC0', cfD2: '#0F9E8A',
  cfMode3: 0, cfAxis3: 0, cfC3: '#A86BFF', cfD3: '#6C3CE0',
};

/** 共享控件（只用 number / check / select / color + group 头）。 */
export const CONTROLS = [
  { type: 'group', group: 'fishBase', label: '鱼群 · 数量 / 大小 / 游速 / 鱼食' },
  { key: 'cfCount', label: '鱼的数量', type: 'number', min: 1, max: 10, step: 1, group: 'fishBase' },
  { key: 'cfFishSize', label: '鱼的大小', type: 'number', min: 0.5, max: 1.8, step: 0.05, group: 'fishBase' },
  { key: 'cfSpeed', label: '游动速度', type: 'number', min: 0.2, max: 2.0, step: 0.05, group: 'fishBase' },
  { key: 'cfBright', label: '亮度', type: 'number', min: 40, max: 255, step: 1, group: 'fishBase' },
  { key: 'cfFoodNum', label: '鱼食数量', type: 'number', min: 1, max: 8, step: 1, group: 'fishBase' },

  { type: 'group', group: 'fishImu', label: 'IMU 互动 · 倾斜 / 视差 / 惊散' },
  { key: 'cfImuPar', label: '分层视差', type: 'check', group: 'fishImu' },
  { key: 'cfImuGrav', label: '倾斜重力', type: 'check', group: 'fishImu' },
  { key: 'cfImuScare', label: '晃动惊散', type: 'check', group: 'fishImu' },
  { key: 'cfMirror', label: '元素内镜像', type: 'check', group: 'fishImu', help: '设备已有全局水平镜像；这里只把本元素再水平翻转一次' },

  ...SLOT_META.flatMap((slot, i) => {
    const group = `fishPalette${i}`;
    return [
      { type: 'group', group, label: `配色 ${i + 1} · ${slot.label}` },
      {
        key: `cfMode${i}`, label: `颜色 ${i + 1} 模式`, type: 'select',
        options: [{ value: 0, label: '单色' }, { value: 1, label: '渐变' }], group,
      },
      {
        key: `cfAxis${i}`, label: `颜色 ${i + 1} 渐变轴`, type: 'select',
        options: [{ value: 0, label: '头→尾' }, { value: 1, label: '背→腹' }], group,
      },
      { key: `cfC${i}`, label: `颜色 ${i + 1} 主色`, type: 'color', fallback: slot.c, group },
      { key: `cfD${i}`, label: `颜色 ${i + 1} 第二色`, type: 'color', fallback: slot.d, group },
    ];
  }),
];

export const CFG_LEN = 41;

/* ------------------------------------------------------------------ */
/* 小工具（颜色 / 数值）                                                */
/* ------------------------------------------------------------------ */

const TAU2 = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));

function cfgNumber(el, key, lo, hi, integer = false) {
  const fallback = Number(DEFAULTS[key]);
  const raw = el ? el[key] : undefined;
  let value = raw === undefined || raw === null || raw === '' ? fallback : Number(raw);
  if (!Number.isFinite(value)) value = fallback;
  value = clamp(value, lo, hi);
  return integer ? Math.round(value) : value;
}

function cfgFlag(el, key) {
  const raw = el ? el[key] : undefined;
  if (raw === undefined || raw === null || raw === '') return Number(DEFAULTS[key]) ? 1 : 0;
  if (raw === true || raw === 'true') return 1;
  if (raw === false || raw === 'false') return 0;
  const n = Number(raw);
  if (!Number.isFinite(n)) return Number(DEFAULTS[key]) ? 1 : 0;
  return n !== 0 ? 1 : 0;
}

function parseHex(value) {
  let raw = typeof value === 'string' ? value.trim() : '';
  if (raw.startsWith('#')) raw = raw.slice(1);
  if (/^[0-9a-f]{3}$/i.test(raw)) raw = raw.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-f]{6}$/i.test(raw)) return null;
  return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
}

function hexToRgb(value, fallback) {
  return parseHex(value) || parseHex(fallback) || [255, 255, 255];
}

function mixRgb(a, b, t) {
  const k = clamp(Number(t) || 0, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

const shade = (c, f) => [
  Math.max(0, Math.min(255, Math.round(c[0] * f))),
  Math.max(0, Math.min(255, Math.round(c[1] * f))),
  Math.max(0, Math.min(255, Math.round(c[2] * f))),
];
const lighten = (c, t) => mixRgb(c, [255, 246, 232], t);
const darken = (c, t) => mixRgb(c, [26, 6, 34], t);
const cssRgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const rgbaC = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(Number(a) || 0, 0, 1).toFixed(4)})`;

/* ------------------------------------------------------------------ */
/* 配置解析                                                            */
/* ------------------------------------------------------------------ */

function readSettings(el) {
  const src = el && typeof el === 'object' ? el : {};
  const slots = [];
  for (let i = 0; i < 4; i += 1) {
    const fm = Number(DEFAULTS[`cfMode${i}`]);
    const fa = Number(DEFAULTS[`cfAxis${i}`]);
    const rawMode = src[`cfMode${i}`];
    const rawAxis = src[`cfAxis${i}`];
    const mode = (rawMode === undefined || rawMode === '' ? fm : Number(rawMode)) === 1 ? 1 : 0;
    const axis = (rawAxis === undefined || rawAxis === '' ? fa : Number(rawAxis)) === 1 ? 1 : 0;
    slots.push({
      mode,
      axis,
      c: hexToRgb(src[`cfC${i}`], DEFAULTS[`cfC${i}`]),
      d: hexToRgb(src[`cfD${i}`], DEFAULTS[`cfD${i}`]),
    });
  }
  return {
    count: cfgNumber(src, 'cfCount', 1, 10, true),
    fishSize: cfgNumber(src, 'cfFishSize', 0.5, 1.8),
    speed: cfgNumber(src, 'cfSpeed', 0.2, 2.0),
    bright: cfgNumber(src, 'cfBright', 40, 255, true),
    foodNum: cfgNumber(src, 'cfFoodNum', 1, 8, true),
    imuPar: cfgFlag(src, 'cfImuPar') === 1,
    imuGrav: cfgFlag(src, 'cfImuGrav') === 1,
    imuScare: cfgFlag(src, 'cfImuScare') === 1,
    mirror: cfgFlag(src, 'cfMirror') === 1,
    slots,
  };
}

/**
 * 元素配置 → C++ 41 项 float CSV 数组。
 * 顺序：count, fishSize, speed, bright, foodNum, imuPar, imuGrav, imuScare, mirror,
 *       4 × [mode, axis, C.r, C.g, C.b, D.r, D.g, D.b]。
 * 与 firmware/.../clay_fish.h 的 CF_CFG_* 索引逐项一致。
 */
export function configValues(el) {
  const src = el && typeof el === 'object' ? el : {};
  const values = [
    cfgNumber(src, 'cfCount', 1, 10, true),
    cfgNumber(src, 'cfFishSize', 0.5, 1.8),
    cfgNumber(src, 'cfSpeed', 0.2, 2.0),
    cfgNumber(src, 'cfBright', 40, 255, true),
    cfgNumber(src, 'cfFoodNum', 1, 8, true),
    cfgFlag(src, 'cfImuPar'),
    cfgFlag(src, 'cfImuGrav'),
    cfgFlag(src, 'cfImuScare'),
    cfgFlag(src, 'cfMirror'),
  ];
  for (let i = 0; i < 4; i += 1) {
    const rawMode = src[`cfMode${i}`];
    const rawAxis = src[`cfAxis${i}`];
    const mode = Number(rawMode === undefined || rawMode === '' ? DEFAULTS[`cfMode${i}`] : rawMode) === 1 ? 1 : 0;
    const axis = Number(rawAxis === undefined || rawAxis === '' ? DEFAULTS[`cfAxis${i}`] : rawAxis) === 1 ? 1 : 0;
    const c = hexToRgb(src[`cfC${i}`], DEFAULTS[`cfC${i}`]);
    const d = hexToRgb(src[`cfD${i}`], DEFAULTS[`cfD${i}`]);
    values.push(mode, axis, c[0], c[1], c[2], d[0], d[1], d[2]);
  }
  return values;
}

/* ------------------------------------------------------------------ */
/* 鱼群种子：与参考 fish.c 完全相同的 xorshift32 与生成顺序              */
/* ------------------------------------------------------------------ */

const MAX_FISH = 10;
const MAX_FOOD = 8;
const FEED_PERIOD = 8.0;
const FEED_OFFSET = 1.0;
const FEED_T0 = 0.35;
const FEED_STAGGER = 0.22;
const SCARE_PERIOD = 10.5;
const SCARE_START = 4.0;
const SCARE_DUR = 1.5;
const LIGHT_X = -0.459;
const LIGHT_Y = -0.888;

function buildSeeds() {
  let seed = 0x51F15EED;
  const rand = () => {
    seed ^= seed << 13; seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5; seed >>>= 0;
    return seed;
  };
  const rnd = () => (rand() >>> 8) / 16777216;
  const out = [];
  for (let i = 0; i < MAX_FISH; i += 1) {
    const z = 0.45 + 0.55 * rnd();
    const f = {
      i,
      z,
      ax: 0.30 * (0.55 + 0.45 * z),
      ay: 0.26 * (0.55 + 0.45 * z),
      w1: 0.075 + 0.060 * rnd(),
      w2: 0.060 + 0.055 * rnd(),
      w3: 0.031 + 0.020 * rnd(),
      w4: 0.026 + 0.020 * rnd(),
      p1: rnd() * TAU2,
      p2: rnd() * TAU2,
      p3: rnd() * TAU2,
      p4: rnd() * TAU2,
      wf: 0.85 + 0.45 * rnd(),
      ls: 0.88 + 0.24 * rnd(),
      fs: 0.80 + 0.20 * rnd(),
      ox: (rnd() - 0.5) * 0.34,
      oy: (rnd() - 0.5) * 0.34,
      ci: i & 3,
    };
    f.ch = ((i & 3) + 1 + (rand() % 3)) & 3;
    f.ct = ((i & 3) + 1 + (rand() % 3)) & 3;
    // 每条鱼的小怪癖（与参考 fish.c 同一公式，逐帧只读）。
    f.eyeS = 0.94 + 0.14 * Math.sin(f.p1 * 2.7);
    f.eyeU = 0.330 + 0.004 * Math.sin(f.p2 * 3.3);
    f.eyeV = -0.068 + 0.005 * Math.cos(f.p1 * 1.9);
    f.mouthBase = 0.90 + 0.22 * Math.sin(f.p2 * 1.3);
    f.freckles = [
      { x: 0.350 + 0.005 * Math.sin(f.p1 * 1.7), y: 0.120 + 0.004 * Math.cos(f.p2 * 1.3), r: 0.0054 },
      { x: 0.380 + 0.004 * Math.cos(f.p1 * 1.1), y: 0.132 + 0.003 * Math.sin(f.p2 * 2.1), r: 0.0044 },
    ];
    out.push(f);
  }
  return out;
}

const SEEDS = buildSeeds();

/** 手捏陶土的细颗粒：位置固定（每条鱼不同），画在对应分件的裁剪区里。 */
function buildGrain(seed) {
  const body = [];
  for (let k = 0; k < 13; k += 1) {
    const a = hash01(seed.i * 13.7 + k * 3.71 + 0.3) * TAU2;
    const rr = Math.sqrt(hash01(seed.i * 5.3 + k * 9.17 + 0.7)) * 0.84;
    body.push({
      x: -0.095 + Math.cos(a) * 0.252 * rr,
      y: 0.014 + Math.sin(a) * 0.190 * rr,
      r: 0.004 + 0.0085 * hash01(seed.i * 7.1 + k * 2.9 + 0.2),
      squash: 0.55 + 0.4 * hash01(seed.i + k * 1.9),
      rot: a,
      a: 0.045 + 0.09 * hash01(seed.i * 3.3 + k * 5.1),
      dark: hash01(seed.i * 11.1 + k * 4.3) > 0.62,
    });
  }
  const head = [];
  for (let k = 0; k < 8; k += 1) {
    const a = hash01(seed.i * 9.3 + k * 4.13 + 1.1) * TAU2;
    const rr = Math.sqrt(hash01(seed.i * 4.1 + k * 6.17 + 0.4)) * 0.80;
    head.push({
      x: 0.258 + Math.cos(a) * 0.172 * rr,
      y: -0.008 + Math.sin(a) * 0.154 * rr,
      r: 0.0035 + 0.0075 * hash01(seed.i * 6.7 + k * 3.1 + 0.9),
      squash: 0.55 + 0.4 * hash01(seed.i * 2.3 + k * 2.7),
      rot: a,
      a: 0.04 + 0.08 * hash01(seed.i * 12.3 + k * 4.7),
      dark: hash01(seed.i * 8.9 + k * 5.3) > 0.65,
    });
  }
  return { body, head };
}

const GRAIN = SEEDS.map(buildGrain);

/* ------------------------------------------------------------------ */
/* 跨帧状态：只保存追食的平滑偏移、朝向记忆与已吃鱼食位图               */
/* （按 canvas + slot 隔离；不依赖 DOM，多实例互不影响）。               */
/* ------------------------------------------------------------------ */

let stateMap = new WeakMap();

/** 测试 / 预览重启用：清掉所有画布的追食状态。 */
export function resetClayFishRuntime() {
  stateMap = new WeakMap();
}

function stateOwner(ctx) {
  if (ctx && ctx.canvas && typeof ctx.canvas === 'object') return ctx.canvas;
  return ctx && typeof ctx === 'object' ? ctx : null;
}

function stateKey(slot, x, y) {
  return Number.isInteger(slot) ? `slot:${slot}` : `pos:${Math.round(x)}:${Math.round(y)}`;
}

function acquireState(ctx, key, time, cycle) {
  const owner = stateOwner(ctx);
  if (!owner) return null;
  let map = stateMap.get(owner);
  if (!map) {
    map = new Map();
    stateMap.set(owner, map);
  }
  let st = map.get(key);
  if (!st) {
    st = {
      lastTime: time,
      cycle,
      eaten: 0,
      lx: new Float64Array(MAX_FISH),
      ly: new Float64Array(MAX_FISH),
      dir: new Float64Array(MAX_FISH),
    };
    map.set(key, st);
  }
  return st;
}

/* ------------------------------------------------------------------ */
/* 解析鱼食：每 8 秒撒一把（feeds 不依赖 BOOT）                          */
/* ------------------------------------------------------------------ */

function ihash(ix, iy) {
  let h = (Math.imul(ix >>> 0, 374761393) + Math.imul(iy >>> 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * 与 C++ 版同一套解析鱼食：cycle 与 cycT 由 time 唯一决定，
 * 位置 / 半径 / 槽位用整数 hash 生成，不消耗任何随机序列。
 */
function activeFoods(time, settings, roll, pitch) {
  const ph = time + FEED_OFFSET;
  const cycle = Math.floor(ph / FEED_PERIOD);
  const cycT = ph - cycle * FEED_PERIOD;
  const out = [];
  for (let j = 0; j < settings.foodNum; j += 1) {
    const sd = (Math.imul(cycle, 977) + j * 131 + 7) | 0;
    const h1 = ihash(sd, 101);
    const h2 = ihash(sd, 211);
    const h3 = ihash(sd, 307);
    const h4 = ihash(sd, 401);
    const h5 = ihash(sd, 503);
    const h6 = ihash(sd, 601);
    const h7 = ihash(sd, 701);
    const age = cycT - (FEED_T0 + j * FEED_STAGGER);
    const life = 5.2 + 0.6 * h6;
    if (age < 0 || age > life) continue;
    const x0 = 480 * (0.15 + 0.70 * h1);
    const y0 = -26 - 42 * h2;
    const vx0 = (h3 - 0.5) * 16;
    const vy0 = 78 * (0.86 + 0.28 * h4);
    let x = x0 + vx0 * age;
    let y = y0 + vy0 * age;
    if (settings.imuGrav) {
      // 倾斜时糖果朝低处滚落；用梯形积分近似参考里带限速的逐步积分。
      const vx1 = clamp(vx0 + Math.sin(roll) * 95 * age, -55, 55);
      const vy1 = clamp(vy0 + Math.sin(pitch) * 95 * age, 30, 190);
      x = x0 + 0.5 * (clamp(vx0, -55, 55) + vx1) * age;
      y = y0 + 0.5 * (clamp(vy0, 30, 190) + vy1) * age;
    }
    if (x < -34 || x > 514 || y > 505) continue;
    out.push({ j, x, y, r: 8.0 + 2.6 * h5, slot: Math.min(3, Math.floor(h7 * 4)), age });
  }
  return { cycle, cycT, foods: out };
}

function syntheticScare(time) {
  const st = (((time - SCARE_START) % SCARE_PERIOD) + SCARE_PERIOD) % SCARE_PERIOD;
  if (st >= SCARE_DUR) return 0;
  return Math.sin(Math.PI * (st / SCARE_DUR)) ** 2;
}

/* ------------------------------------------------------------------ */
/* Canvas2D 绘制辅助                                                    */
/* ------------------------------------------------------------------ */

function ellipsePath(ctx, cx, cy, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, Math.max(0.0001, rx), Math.max(0.0001, ry), rot, 0, TAU2);
}

function fillEllipse(ctx, cx, cy, rx, ry, rot, fill) {
  ellipsePath(ctx, cx, cy, rx, ry, rot);
  ctx.fillStyle = fill;
  ctx.fill();
}

function softEllipse(ctx, cx, cy, rx, ry, rot, color, alpha) {
  ctx.save();
  ctx.fillStyle = rgbaC(color, alpha);
  ellipsePath(ctx, cx, cy, rx, ry, rot);
  ctx.fill();
  ctx.restore();
}

/* 分件基础色：单色 / 双色渐变按该槽的轴与鱼身局部坐标插值，再整体乘亮度。 */
function palAt(pal, u, v, gain) {
  let c = pal.c;
  if (pal.mode === 1) {
    let t = pal.axis === 0 ? (0.452 - u) / 0.847 : v * 2.94 + 0.5;
    t = clamp(t, 0, 1);
    t = t * t * (3 - 2 * t);
    c = mixRgb(pal.c, pal.d, t);
  }
  return shade(c, gain);
}

function palFill(ctx, pal, gain) {
  if (pal.mode !== 1) return cssRgb(shade(pal.c, gain));
  const a = shade(pal.c, gain);
  const b = shade(pal.d, gain);
  const g = pal.axis === 0
    ? ctx.createLinearGradient(0.452, 0, -0.395, 0)
    : ctx.createLinearGradient(0, -0.17, 0, 0.17);
  g.addColorStop(0, cssRgb(a));
  g.addColorStop(0.5, cssRgb(mixRgb(a, b, 0.5)));
  g.addColorStop(1, cssRgb(b));
  return g;
}

/**
 * 在已经 clip 好的分件内部叠光照：
 * 左上前方的宽软高光 + 右下暗部 + 一颗短促柔和的「软陶釉光」。
 * (lu, lv) 是屏幕左上光方向在鱼身局部坐标里的表示；鱼转身时高光仍朝屏幕左上。
 */
function lightInside(ctx, cx, cy, rx, ry, lu, lv, gain, strength = 1) {
  const R = Math.max(rx, ry, 0.02);
  const boxX = cx - rx * 2.4;
  const boxY = cy - ry * 2.4;
  const boxW = rx * 4.8;
  const boxH = ry * 4.8;
  const g0 = Math.pow(clamp(gain, 0.05, 1), 0.55);

  const hx = cx + rx * 0.48 * lu;
  const hy = cy + ry * 0.56 * lv;
  let g = ctx.createRadialGradient(hx, hy, 0, hx, hy, R * 1.0);
  g.addColorStop(0, `rgba(255,248,236,${(0.26 * strength * g0).toFixed(4)})`);
  g.addColorStop(0.34, `rgba(255,246,232,${(0.10 * strength * g0).toFixed(4)})`);
  g.addColorStop(0.70, 'rgba(255,246,232,0.012)');
  g.addColorStop(1, 'rgba(255,246,232,0)');
  ctx.fillStyle = g;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  const sx = cx - rx * 0.62 * lu;
  const sy = cy - ry * 0.72 * lv;
  g = ctx.createRadialGradient(sx, sy, 0, sx, sy, R * 1.34);
  g.addColorStop(0, `rgba(22,4,36,${(0.40 * strength * gain).toFixed(4)})`);
  g.addColorStop(0.55, `rgba(22,4,36,${(0.18 * strength * gain).toFixed(4)})`);
  g.addColorStop(1, 'rgba(22,4,36,0)');
  ctx.fillStyle = g;
  ctx.fillRect(boxX, boxY, boxW, boxH);

  // 软陶高光：被手捏纹理打散的一小条柔光，不是塑料镜面。
  const spx = hx - rx * 0.08;
  const spy = hy - ry * 0.07;
  const rr = Math.max(R * 0.26, 0.02);
  ctx.save();
  ctx.translate(spx, spy);
  ctx.rotate(Math.atan2(lv, lu) + Math.PI / 2);
  ctx.scale(1, 0.44);
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
  g.addColorStop(0, `rgba(255,253,247,${(0.30 * strength * Math.pow(clamp(gain, 0.05, 1), 0.7)).toFixed(4)})`);
  g.addColorStop(0.52, `rgba(255,252,244,${(0.09 * strength * gain).toFixed(4)})`);
  g.addColorStop(1, 'rgba(255,252,244,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rr, 0, TAU2);
  ctx.fill();
  ctx.restore();
}

function drawGrain(ctx, pts) {
  for (const p of pts) {
    ctx.fillStyle = p.dark ? `rgba(34,10,36,${p.a.toFixed(4)})` : `rgba(255,249,238,${p.a.toFixed(4)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.r, p.r * p.squash, p.rot, 0, TAU2);
    ctx.fill();
  }
}

/* ---- 叶子形的软陶鳍片：根窄、向外变宽、末端包成圆头 ---- */
function leafShape(rootX, rootY, dx, dy, rRoot, rTip, capScale) {
  const L = Math.hypot(dx, dy) || 0.0001;
  const ux = dx / L;
  const uy = dy / L;
  return {
    rootX, rootY, ux, uy, nx: -uy, ny: ux, L, rRoot, rTip, capScale,
  };
}

function leafPath(ctx, g) {
  const pts = [];
  const back = g.rRoot * 0.55;
  pts.push([g.rootX - g.ux * back, g.rootY - g.uy * back]);
  const N = 5;
  for (let k = 0; k <= N; k += 1) {
    const t = k / N;
    const s = t * t * (3 - 2 * t);
    const w = g.rRoot + (g.rTip - g.rRoot) * s;
    pts.push([g.rootX + g.ux * g.L * t + g.nx * w, g.rootY + g.uy * g.L * t + g.ny * w]);
  }
  for (let k = 1; k <= 5; k += 1) {
    const a = (Math.PI * k) / 6;
    const w = g.rTip * Math.cos(a);
    const ext = g.rTip * g.capScale * Math.sin(a);
    pts.push([
      g.rootX + g.ux * (g.L + ext) + g.nx * w,
      g.rootY + g.uy * (g.L + ext) + g.ny * w,
    ]);
  }
  for (let k = N; k >= 0; k -= 1) {
    const t = k / N;
    const s = t * t * (3 - 2 * t);
    const w = g.rRoot + (g.rTip - g.rRoot) * s;
    pts.push([g.rootX + g.ux * g.L * t - g.nx * w, g.rootY + g.uy * g.L * t - g.ny * w]);
  }
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let k = 0; k < n; k += 1) {
    const p = pts[k];
    const q = pts[(k + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

function drawLeafPart(ctx, g, pal, gain, lu, lv, opts = {}) {
  const rays = opts.rays === undefined ? 3 : opts.rays;
  const strength = opts.strength === undefined ? 1 : opts.strength;
  const rayAlpha = opts.rayAlpha === undefined ? 0.2 : opts.rayAlpha;

  leafPath(ctx, g);
  ctx.fillStyle = palFill(ctx, pal, gain);
  ctx.fill();

  ctx.save();
  leafPath(ctx, g);
  ctx.clip();

  const cx = g.rootX + g.ux * g.L * 0.60;
  const cy = g.rootY + g.uy * g.L * 0.60;
  lightInside(ctx, cx, cy, g.L * 0.62 + g.rTip, g.rTip * 1.15, lu, lv, gain, strength);

  // 牙签划出的鳍面细纹
  ctx.lineCap = 'round';
  for (let k = 0; k < rays; k += 1) {
    const f = rays > 1 ? (k / (rays - 1)) * 2 - 1 : 0;
    const a0 = 0.12;
    const a1 = 0.86;
    const w0 = (g.rRoot + (g.rTip - g.rRoot) * a0) * 0.36 * f;
    const w1 = (g.rRoot + (g.rTip - g.rRoot) * a1) * 0.55 * f;
    const sx = g.rootX + g.ux * g.L * a0 + g.nx * w0;
    const sy = g.rootY + g.uy * g.L * a0 + g.ny * w0;
    const mx = g.rootX + g.ux * g.L * 0.48 + g.nx * (w0 + w1) * 0.56;
    const my = g.rootY + g.uy * g.L * 0.48 + g.ny * (w0 + w1) * 0.56;
    const ex = g.rootX + g.ux * g.L * a1 + g.nx * w1;
    const ey = g.rootY + g.uy * g.L * a1 + g.ny * w1;
    ctx.strokeStyle = `rgba(36,8,36,${(rayAlpha * gain).toFixed(4)})`;
    ctx.lineWidth = 0.010;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
  }
  // 一条浅色脊线，把鳍面分成两半
  ctx.strokeStyle = `rgba(255,248,236,${(0.10 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.009;
  ctx.beginPath();
  ctx.moveTo(g.rootX + g.ux * g.L * 0.24 + g.nx * 0.006, g.rootY + g.uy * g.L * 0.24 + g.ny * 0.006);
  ctx.quadraticCurveTo(
    g.rootX + g.ux * g.L * 0.58 + g.nx * 0.010, g.rootY + g.uy * g.L * 0.58 + g.ny * 0.010,
    g.rootX + g.ux * g.L * 0.84, g.rootY + g.uy * g.L * 0.84,
  );
  ctx.stroke();
  ctx.restore();
}

/* ---- 轮廓外的一层同色轻辉光 ---- */
function drawGlow(ctx, fig) {
  const { bodyPal, headPal, tailPal, gain } = fig;
  const c1 = mixRgb(palAt(bodyPal, -0.08, 0.02, 1), palAt(headPal, 0.25, 0.0, 1), 0.34);
  const c2 = palAt(tailPal, -0.47, 0.01, 1);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let g = ctx.createRadialGradient(-0.05, 0.01, 0.03, -0.05, 0.01, 0.72);
  g.addColorStop(0, rgbaC(c1, 0.17 * gain));
  g.addColorStop(0.52, rgbaC(c1, 0.072 * gain));
  g.addColorStop(1, rgbaC(c1, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(-0.05, 0.01, 0.74, 0.49, 0.04, 0, TAU2);
  ctx.fill();
  g = ctx.createRadialGradient(-0.46, 0.02, 0.02, -0.46, 0.02, 0.34);
  g.addColorStop(0, rgbaC(c2, 0.13 * gain));
  g.addColorStop(0.55, rgbaC(c2, 0.055 * gain));
  g.addColorStop(1, rgbaC(c2, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(-0.46, 0.02, 0.36, 0.29, 0.04, 0, TAU2);
  ctx.fill();
  ctx.restore();
}

/* ---- 尾柄 + 上下两瓣扇尾 ---- */
function drawTail(ctx, fig) {
  const { tailPal, gain, lu, lv, tailA } = fig;
  const rootX = -0.398;
  const rootY = 0.012;
  const ct = Math.cos(tailA);
  const st = Math.sin(tailA);
  const rot = (x, y) => [x * ct - y * st, x * st + y * ct];

  // 尾柄：大半埋进身体的小泥团，也是摆尾的铰点。
  softEllipse(ctx, rootX + 0.018, rootY + 0.020, 0.098, 0.086, tailA, darken(palAt(tailPal, -0.39, 0.012, gain), 0.46), 0.62);
  fillEllipse(ctx, rootX + 0.004, rootY, 0.096, 0.084, tailA, palAt(tailPal, -0.39, 0.012, gain));
  ctx.save();
  ellipsePath(ctx, rootX + 0.004, rootY, 0.096, 0.084, tailA);
  ctx.clip();
  lightInside(ctx, rootX + 0.004, rootY, 0.10, 0.09, lu, lv, gain, 0.9);
  ctx.restore();

  const up = rot(-0.185, -0.115);
  const dn = rot(-0.185, 0.115);
  const gDn = leafShape(rootX, rootY + 0.004, dn[0], dn[1], 0.078, 0.094, 0.86);
  const gUp = leafShape(rootX, rootY - 0.004, up[0], up[1], 0.078, 0.094, 0.86);
  drawLeafPart(ctx, gDn, tailPal, gain, lu, lv, { rays: 3, strength: 0.9, rayAlpha: 0.19 });
  drawLeafPart(ctx, gUp, tailPal, gain, lu, lv, { rays: 3, strength: 0.97, rayAlpha: 0.19 });

  // 两瓣扇尾之间的折痕：从尾柄向后拉一道越来越淡的暗线。
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(28,6,34,${(0.30 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.moveTo(rootX + up[0] * 0.16, rootY + up[1] * 0.16);
  ctx.quadraticCurveTo(rootX + ct * -0.09, rootY + st * -0.09, rootX + ct * -0.14 + up[0] * 0.36, rootY + st * -0.14 + up[1] * 0.36);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,246,232,${(0.12 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  ctx.moveTo(rootX + ct * -0.06 + 0.012, rootY + st * -0.06 - 0.012);
  ctx.quadraticCurveTo(rootX + ct * -0.12 + 0.012, rootY + st * -0.12 - 0.012,
    rootX + ct * -0.18 + up[0] * 0.34 + 0.012, rootY + st * -0.18 + up[1] * 0.34 - 0.012);
  ctx.stroke();
  ctx.restore();
}

/* ---- 背鳍：从背脊立起来、向后掠的锥形鳍 ---- */
function drawDorsal(ctx, fig) {
  const { tailPal, gain, lu, lv, dorA } = fig;
  const ct = Math.cos(dorA);
  const st = Math.sin(dorA);
  const dx = -0.085 * ct - -0.130 * st;
  const dy = -0.085 * st + -0.130 * ct;
  const g = leafShape(-0.150, -0.148, dx, dy, 0.076, 0.040, 0.82);
  drawLeafPart(ctx, g, tailPal, gain, lu, lv, { rays: 3, strength: 0.94, rayAlpha: 0.18 });
}

/* ---- 胸鳍：腮后下方斜着贴出去的一片，一半压在肚皮上 ---- */
function drawPectoral(ctx, fig) {
  const { tailPal, gain, lu, lv, pecA } = fig;
  const ct = Math.cos(pecA);
  const st = Math.sin(pecA);
  const dx = 0.140 * ct - 0.092 * st;
  const dy = 0.140 * st + 0.092 * ct;
  // 压在肚皮上的那一圈软阴影，让胸鳍像另一块按上去的泥。
  softEllipse(ctx, -0.002, 0.140, 0.064, 0.050, pecA, darken(palAt(tailPal, 0.05, 0.17, gain), 0.50), 0.58);
  const g = leafShape(-0.010, 0.130, dx, dy, 0.050, 0.028, 0.82);
  drawLeafPart(ctx, g, tailPal, gain, lu, lv, { rays: 3, strength: 1.02, rayAlpha: 0.2 });
}

function bodyPath(ctx) {
  ctx.beginPath();
  ctx.ellipse(-0.095, 0.014, 0.280, 0.212, 0.035, 0, TAU2);
  ctx.ellipse(-0.135, 0.050, 0.220, 0.178, 0.045, 0, TAU2);
}

/* ---- 肚皮：比身体浅一档的暖奶油泥，边缘一圈细沟 ---- */
function drawBelly(ctx, fig) {
  const { bodyPal, gain } = fig;
  const base = palAt(bodyPal, -0.02, 0.112, gain);
  const belly = mixRgb(lighten(base, 0.13), [255, 228, 200], 0.22);

  ctx.save();
  ctx.translate(-0.024, 0.112);
  ctx.rotate(0.02);
  ctx.scale(1, 0.31);
  let g = ctx.createRadialGradient(-0.03, -0.025, 0.02, 0, 0, 0.208);
  g.addColorStop(0, rgbaC(lighten(belly, 0.12), 0.96));
  g.addColorStop(0.58, rgbaC(belly, 0.9));
  g.addColorStop(0.84, rgbaC(belly, 0.55));
  g.addColorStop(1, rgbaC(belly, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 0.208, 0, TAU2);
  ctx.fill();
  ctx.restore();

  // 肚皮上缘压的一道细沟，再在下方补一条柔光。
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(52,16,44,${(0.20 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.ellipse(-0.024, 0.110, 0.196, 0.056, 0.02, Math.PI * 1.06, Math.PI * 1.94);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,250,240,${(0.24 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.010;
  ctx.beginPath();
  ctx.ellipse(-0.024, 0.118, 0.170, 0.046, 0.02, Math.PI * 0.14, Math.PI * 0.82);
  ctx.stroke();
  ctx.restore();
}

/* ---- 身体 ---- */
function drawBody(ctx, fig) {
  const { bodyPal, gain, lu, lv, seed } = fig;
  bodyPath(ctx);
  ctx.fillStyle = palFill(ctx, bodyPal, gain);
  ctx.fill();

  ctx.save();
  bodyPath(ctx);
  ctx.clip();
  drawBelly(ctx, fig);
  drawGrain(ctx, GRAIN[seed.i].body);

  // 手捏陶土的几道浅压痕
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(255,246,232,${(0.11 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  ctx.ellipse(-0.165, -0.058, 0.108, 0.076, 0.42, 0.95, 2.35);
  ctx.stroke();
  ctx.strokeStyle = `rgba(38,10,36,${(0.095 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.011;
  ctx.beginPath();
  ctx.ellipse(-0.205, -0.018, 0.092, 0.062, 0.42, 1.0, 2.3);
  ctx.stroke();
  ctx.restore();

  lightInside(ctx, -0.095, 0.014, 0.33, 0.26, lu, lv, gain, 0.96);
  ctx.restore();
}

/* ---- 腮：头后部两道贴着脸颊的弧线 ---- */
function drawGill(ctx, fig) {
  const { gain } = fig;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(44,12,42,${(0.25 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.013;
  ctx.beginPath();
  ctx.moveTo(0.158, -0.104);
  ctx.quadraticCurveTo(0.090, -0.012, 0.114, 0.096);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,248,236,${(0.17 * gain).toFixed(4)})`;
  ctx.lineWidth = 0.009;
  ctx.beginPath();
  ctx.moveTo(0.176, -0.100);
  ctx.quadraticCurveTo(0.108, -0.010, 0.132, 0.094);
  ctx.stroke();
  ctx.restore();
}

/* ---- 脸颊：一团暖粉 + 两颗小雀斑 ---- */
function drawCheek(ctx, fig) {
  const { gain, seed } = fig;
  ctx.save();
  ctx.translate(0.366, 0.100);
  ctx.rotate(-0.1);
  ctx.scale(1, 0.74);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.076);
  g.addColorStop(0, `rgba(255,112,136,${(0.62 * gain).toFixed(4)})`);
  g.addColorStop(0.56, `rgba(255,112,136,${(0.30 * gain).toFixed(4)})`);
  g.addColorStop(1, 'rgba(255,112,136,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 0.076, 0, TAU2);
  ctx.fill();
  ctx.restore();
  for (const fr of seed.freckles) {
    fillEllipse(ctx, fr.x, fr.y, fr.r, fr.r * 0.86, 0, `rgba(150,45,70,${(0.42 * gain).toFixed(4)})`);
  }
}

/* ---- 眼睛：白陶眼珠 + 黑豆瞳孔 + 大小两颗高光，会眨、会瞟 ---- */
function drawEye(ctx, fig) {
  const { seed, gain, eyeS, eyeU, eyeV, pupX, pupY, blink, scare, hRot } = fig;
  const erx = 0.060 * eyeS;
  const ery = 0.066 * eyeS * (1 - 0.86 * blink) + 0.0018;

  softEllipse(ctx, eyeU + 0.005, eyeV + 0.007, erx * 1.24, Math.max(ery, 0.014) * 1.26, hRot, [30, 8, 34], 0.34 * gain);

  let g = ctx.createRadialGradient(eyeU - erx * 0.36, eyeV - ery * 0.42, 0, eyeU, eyeV, Math.max(erx, ery) * 1.08);
  g.addColorStop(0, '#fffdf8');
  g.addColorStop(0.62, '#f7eee2');
  g.addColorStop(1, '#d9c7c7');
  fillEllipse(ctx, eyeU, eyeV, erx, ery, hRot, g);

  ctx.save();
  ctx.strokeStyle = 'rgba(48,16,40,0.44)';
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  ctx.ellipse(eyeU, eyeV, erx, ery, hRot, 0, TAU2);
  ctx.stroke();
  ctx.restore();

  if (blink > 0.55) {
    // 闭眼：留下一道向下弯的睫毛弧。
    ctx.save();
    ctx.strokeStyle = '#3a152c';
    ctx.lineWidth = 0.016;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeU - erx * 0.72, eyeV + 0.004);
    ctx.quadraticCurveTo(eyeU, eyeV + 0.020, eyeU + erx * 0.72, eyeV + 0.004);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const pr = 0.033 * eyeS * (1 - 0.16 * scare) * (1 - 0.55 * blink);
  const px = eyeU + pupX;
  const py = eyeV + pupY;
  g = ctx.createRadialGradient(px - pr * 0.30, py - pr * 0.34, 0, px, py, pr * 1.05);
  g.addColorStop(0, '#3c2738');
  g.addColorStop(0.55, '#1b101d');
  g.addColorStop(1, '#0a0710');
  fillEllipse(ctx, px, py, pr, pr, 0, g);
  ctx.save();
  ctx.strokeStyle = 'rgba(104,68,96,0.36)';
  ctx.lineWidth = 0.006;
  ctx.beginPath();
  ctx.arc(px, py, pr * 0.86, 0, TAU2);
  ctx.stroke();
  ctx.restore();

  const hs = 1 - 0.5 * blink;
  fillEllipse(ctx, px - 0.0128 * eyeS, py - 0.0152 * eyeS, 0.0120 * eyeS * hs, 0.0120 * eyeS * hs, 0, 'rgba(255,255,250,0.96)');
  fillEllipse(ctx, px + 0.0112 * eyeS, py + 0.0108 * eyeS, 0.0052 * eyeS * hs, 0.0052 * eyeS * hs, 0, 'rgba(255,250,244,0.72)');
  fillEllipse(ctx, eyeU + erx * 0.30, eyeV + ery * 0.50, erx * 0.20, ery * 0.12, 0, 'rgba(255,255,255,0.42)');
}

/* ---- 口鼻 + 小圆嘴 + 舌头 + 鼻孔 + 眼睛 ---- */
function drawHead(ctx, fig) {
  const {
    headPal, gain, lu, lv, seed, hRot, headBob, headBreath, mouthS, eyeS, eyeU, eyeV, hcy,
  } = fig;
  const hcx = 0.258;
  const hrx = 0.200;
  const hry = 0.186 * headBreath;

  // 头与身体之间的拼接暗沟，再压一层右下暗边（像另一块泥按在身体前面）。
  softEllipse(ctx, 0.100, 0.000, 0.078, 0.188, -0.045, [26, 5, 32], 0.44 * gain);
  softEllipse(ctx, hcx + 0.034, hcy + 0.044, hrx * 1.022, hry * 1.022, hRot, darken(palAt(headPal, hcx, hcy, gain), 0.52), 0.68);

  fillEllipse(ctx, hcx, hcy, hrx, hry, hRot, palFill(ctx, headPal, gain));

  ctx.save();
  ellipsePath(ctx, hcx, hcy, hrx, hry, hRot);
  ctx.clip();
  drawCheek(ctx, fig);
  drawGrain(ctx, GRAIN[seed.i].head);
  drawGill(ctx, fig);
  // 额头上方一小团被捏过的软高光
  lightInside(ctx, hcx, hcy, hrx * 1.03, hry * 1.03, lu, lv, gain, 1.02);
  ctx.restore();

  // 口鼻：顶在脸最前面的小圆球，下缘留一圈按上去的阴影。
  const scx = 0.420;
  const scy = 0.048 + headBob * 0.55;
  const srx = 0.078;
  const sry = 0.088;
  const srot = 0.12;
  softEllipse(ctx, scx + 0.012, scy + 0.014, srx * 1.07, sry * 1.07, srot, darken(palAt(headPal, 0.42, 0.05, gain), 0.5), 0.62);
  fillEllipse(ctx, scx, scy, srx, sry, srot, palFill(ctx, headPal, gain));
  ctx.save();
  ellipsePath(ctx, scx, scy, srx, sry, srot);
  ctx.clip();
  lightInside(ctx, scx, scy, srx * 1.05, sry * 1.05, lu, lv, gain, 1.08);
  ctx.restore();

  // 鼻孔：一个小凹点。
  fillEllipse(ctx, 0.437, 0.022 + headBob * 0.55, 0.0068, 0.0068, 0, 'rgba(52,16,34,0.58)');
  fillEllipse(ctx, 0.435, 0.020 + headBob * 0.55, 0.0026, 0.0026, 0, 'rgba(255,240,230,0.36)');

  // 嘴：珊瑚色小嘴，里面一点舌头，随摆尾 / 受惊微微张开。
  const mcx = 0.466;
  const mcy = 0.074 + headBob * 0.55;
  const mrx = 0.031;
  const mry = 0.035 * mouthS;
  const lip = mixRgb(palAt(headPal, 0.44, 0.07, gain), [120, 34, 54], 0.55);
  fillEllipse(ctx, mcx, mcy, mrx * 1.16, mry * 1.16, 0.12, rgbaC(shade(lip, 0.95), 0.92));
  let g = ctx.createRadialGradient(mcx - mrx * 0.2, mcy - mry * 0.25, 0, mcx, mcy, Math.max(mrx, mry) * 1.15);
  g.addColorStop(0, '#3a0f1d');
  g.addColorStop(0.7, '#250a17');
  g.addColorStop(1, '#16060f');
  fillEllipse(ctx, mcx, mcy, mrx, mry, 0.12, g);
  if (mouthS > 0.45) {
    fillEllipse(ctx, mcx + 0.002, mcy + 0.013 * mouthS, 0.019, 0.013 * mouthS, 0.05, 'rgba(255,132,142,0.95)');
    fillEllipse(ctx, mcx - 0.005, mcy + 0.009 * mouthS, 0.006, 0.004 * mouthS, 0, 'rgba(255,200,200,0.55)');
  }
  fillEllipse(ctx, mcx - 0.010, mcy - mry * 0.88, 0.009, 0.0045, 0.15, 'rgba(255,210,210,0.32)');

  drawEye(ctx, fig);
}

/* ---- 一粒彩色鱼食：糖果质感的小球 ---- */
function drawFood(ctx, fd, settings) {
  const pal = settings.slots[fd.slot];
  const base = mixRgb(pal.c, pal.d, 0.22);
  const gainF = 0.42 + 0.58 * clamp(settings.bright / 255, 0, 1);
  const c = shade(base, gainF);
  const r = fd.r;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let g = ctx.createRadialGradient(fd.x, fd.y, 0, fd.x, fd.y, r * 2.9);
  g.addColorStop(0, rgbaC(c, 0.24));
  g.addColorStop(0.46, rgbaC(c, 0.10));
  g.addColorStop(1, rgbaC(c, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(fd.x, fd.y, r * 2.9, 0, TAU2);
  ctx.fill();
  ctx.restore();

  g = ctx.createRadialGradient(fd.x - r * 0.36, fd.y - r * 0.42, r * 0.06, fd.x, fd.y, r * 1.04);
  g.addColorStop(0, cssRgb(shade(lighten(base, 0.55), gainF)));
  g.addColorStop(0.38, cssRgb(shade(lighten(base, 0.18), gainF)));
  g.addColorStop(0.78, cssRgb(c));
  g.addColorStop(1, cssRgb(shade(darken(base, 0.32), gainF)));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(fd.x, fd.y, r, 0, TAU2);
  ctx.fill();

  ctx.save();
  ctx.strokeStyle = rgbaC(shade(lighten(base, 0.55), gainF), 0.5);
  ctx.lineWidth = r * 0.14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(fd.x, fd.y, r * 0.82, 0.25, 1.25);
  ctx.stroke();
  ctx.restore();

  fillEllipse(ctx, fd.x - r * 0.34, fd.y - r * 0.38, r * 0.24, r * 0.19, -0.45, 'rgba(255,255,248,0.90)');
  fillEllipse(ctx, fd.x + r * 0.22, fd.y + r * 0.24, r * 0.10, r * 0.08, 0, 'rgba(255,250,240,0.55)');
}

/* ------------------------------------------------------------------ */
/* 单条鱼                                                              */
/* ------------------------------------------------------------------ */

function drawFish(ctx, f, settings) {
  const sd = f.seed;
  const bodyPal = settings.slots[sd.ci];
  const headPal = settings.slots[sd.ch];
  const tailPal = settings.slots[sd.ct];
  const gain = (0.32 + 0.68 * clamp(settings.bright / 255, 0, 1)) * (0.76 + 0.24 * sd.z);
  const wph = f.wph;
  const chase = f.chase || 0;
  const scare = f.scare || 0;

  const tailA = 0.30 * Math.sin(wph - 0.7) * (1 + 0.26 * chase + 0.32 * scare);
  const pecA = 0.58 + 0.30 * Math.sin(wph * 1.35 + 0.8);
  const dorA = 0.05 + 0.09 * Math.sin(wph * 1.1 + 1.3);
  const headBob = 0.004 * Math.sin(wph * 0.8 + 0.6);
  const headBreath = 1 + 0.016 * Math.sin(wph * 0.8 + 0.6);
  const hRot = -0.07 + 0.015 * Math.sin(wph * 0.8 + 0.6);

  // 屏幕左上光在鱼身局部坐标里的方向（旋转 -ang）。
  const ca = Math.cos(f.ang);
  const sa = Math.sin(f.ang);
  const lu = LIGHT_X * ca + LIGHT_Y * sa;
  const lv = -LIGHT_X * sa + LIGHT_Y * ca;

  const blink = Math.max(0, Math.sin(wph * 0.31 + sd.p2 * 1.7)) ** 8;
  const eyeS = sd.eyeS * (1 + 0.10 * scare);
  const pupX = 0.010 + 0.006 * Math.sin(wph * 0.37 + sd.p1 * 2.1);
  const pupY = -0.004 + 0.004 * Math.sin(wph * 0.23 + sd.p2 * 1.9);
  const mouthS = sd.mouthBase + 0.12 * Math.sin(wph * 0.8 + sd.p2 * 1.3) + 0.55 * scare + 0.10 * chase;

  const fig = {
    seed: sd,
    bodyPal, headPal, tailPal,
    gain, lu, lv, wph,
    tailA, pecA, dorA, headBob, headBreath, hRot,
    eyeS, eyeU: sd.eyeU, eyeV: sd.eyeV, pupX, pupY, blink,
    mouthS, scare, hcy: -0.008 + headBob,
  };

  ctx.save();
  ctx.translate(f.x, f.y);
  ctx.rotate(f.ang);
  ctx.scale(f.S, f.S * f.fsc);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawGlow(ctx, fig);
  drawTail(ctx, fig);
  drawDorsal(ctx, fig);
  drawBody(ctx, fig);
  drawPectoral(ctx, fig);
  drawHead(ctx, fig);

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* draw 入口                                                           */
/* ------------------------------------------------------------------ */

export function draw(ctx, options = {}) {
  if (!ctx || typeof ctx.beginPath !== 'function' || typeof ctx.ellipse !== 'function') return;
  const {
    x = 160, y = 160, size = 160, tt = 0, sp = 1, el, slot,
  } = options || {};

  const settings = readSettings(el);
  const cx = Number.isFinite(Number(x)) ? Number(x) : 160;
  const cy = Number.isFinite(Number(y)) ? Number(y) : 160;
  const s = Math.max(8, Number.isFinite(Number(size)) ? Number(size) : 160);
  const sc = s / 240;
  const speedMul = Number.isFinite(Number(sp)) && Number(sp) > 0 ? Number(sp) : 1;
  const rawTT = Number.isFinite(Number(tt)) ? Number(tt) : 0;
  // 与参考 fish.c 的 Ts = t * speed 对齐；cfSpeed 额外乘在元素自己的时间轴上。
  const time = Math.max(0, rawTT) * speedMul * settings.speed;

  // 合成慢摆：与 butterfly_live 无 IMU 时的 0.12·sin(0.23t+1) / 0.10·sin(0.37t) 同源。
  const roll = 0.12 * Math.sin(time * 0.23 + 1.0);
  const pitch = 0.10 * Math.sin(time * 0.37);
  const scare = settings.imuScare ? syntheticScare(time) : 0;

  const feed = activeFoods(time, settings, roll, pitch);
  const cycle = feed.cycle;
  const foods = feed.foods;

  const st = acquireState(ctx, stateKey(slot, cx, cy), time, cycle);
  let dt = 0;
  if (st) {
    const rawDt = time - st.lastTime;
    if (rawDt < -0.002 || rawDt > 0.5) {
      st.lastTime = time;
      st.cycle = cycle;
      st.eaten = 0;
      st.lx.fill(0);
      st.ly.fill(0);
      st.dir.fill(0);
    } else {
      dt = Math.min(0.1, Math.max(0, rawDt));
      if (rawDt > 0) st.lastTime = time;
      if (st.cycle !== cycle) {
        st.cycle = cycle;
        st.eaten = 0;
      }
    }
    st.eaten &= (1 << settings.foodNum) - 1;
  }

  const claimed = new Uint8Array(MAX_FOOD);
  const list = [];

  for (let i = 0; i < settings.count; i += 1) {
    const sd = SEEDS[i];
    const a1 = sd.w1 * time + sd.p1;
    const a2 = sd.w2 * time + sd.p2;
    const a3 = sd.w3 * time + sd.p3;
    const a4 = sd.w4 * time + sd.p4;
    let px = 240 + sd.ox * 480 + sd.ax * 480 * Math.sin(a1) + 10 * Math.sin(a3);
    let py = 240 + sd.oy * 480 + sd.ay * 480 * Math.sin(a2) + 8 * Math.sin(a4);
    const vx = sd.ax * 480 * sd.w1 * Math.cos(a1) + 10 * sd.w3 * Math.cos(a3);
    const vy = sd.ay * 480 * sd.w2 * Math.cos(a2) + 8 * sd.w4 * Math.cos(a4);

    let bvx = vx;
    let bvy = vy;
    if (settings.imuGrav) {
      bvx -= Math.sin(roll) * 40;
      bvy -= Math.sin(pitch) * 40;
    }
    let dir = st ? st.dir[i] : 0;
    if (bvx * bvx + bvy * bvy > 0.04) {
      dir = Math.atan2(bvy, bvx);
      if (st) st.dir[i] = dir;
    }

    const zn = (sd.z - 0.45) / 0.55;
    const pd = 0.30 + 0.70 * zn;
    if (settings.imuPar) {
      px += roll * pd * 44;
      py += pitch * pd * 44;
    }

    let tgtX = 0;
    let tgtY = 0;
    if (settings.imuScare && scare > 0.02) {
      const ea = sd.p1 + i * 2.399;
      const mag = 120 * scare;
      tgtX = Math.cos(ea) * mag;
      tgtY = Math.sin(ea) * mag;
    } else {
      let pick = -1;
      let best = 1e30;
      let bestFd = null;
      for (let pass = 0; pass < 2 && pick < 0; pass += 1) {
        for (const fd of foods) {
          if (st && (st.eaten & (1 << fd.j))) continue;
          if (pass === 0 && claimed[fd.j]) continue;
          const fdx = fd.x - px;
          const fdy = fd.y - py;
          const d2 = fdx * fdx + fdy * fdy;
          if (d2 < best) {
            best = d2;
            pick = fd.j;
            bestFd = fd;
          }
        }
      }
      if (bestFd) {
        claimed[pick] = 1;
        let tx = (bestFd.x - px) * 0.55;
        let ty = (bestFd.y - py) * 0.55;
        const lm = Math.hypot(tx, ty);
        if (lm > 140) {
          tx *= 140 / lm;
          ty *= 140 / lm;
        }
        tgtX = tx;
        tgtY = ty;
      }
    }

    const k = dt > 0 ? 1 - Math.exp(-dt / 0.26) : 0;
    let lx = st ? st.lx[i] : 0;
    let ly = st ? st.ly[i] : 0;
    lx += (tgtX - lx) * k;
    ly += (tgtY - ly) * k;
    if (st) {
      st.lx[i] = lx;
      st.ly[i] = ly;
    }
    px += lx;
    py += ly;

    let eff = dir;
    const lm2 = Math.hypot(lx, ly);
    if (lm2 > 8) {
      const la = Math.atan2(ly, lx);
      let da = la - dir;
      while (da > Math.PI) da -= TAU2;
      while (da < -Math.PI) da += TAU2;
      const look = clamp((lm2 - 8) / 36, 0, 1);
      eff = dir + da * look;
    }
    const ang = eff + (settings.imuPar ? roll * (0.16 + 0.22 * pd) : 0);
    const S = 118 * settings.fishSize * (0.62 + 0.38 * sd.z) * sd.ls;
    const fsc = sd.fs * (0.97 + 0.03 * Math.sin(time * 0.9 + sd.p2));
    const wph = TAU2 * sd.wf * time * 1.9 + sd.p1 * 2;

    // 鱼嘴碰到鱼食：吃掉它（位图只在当前喂食周期内有效）。
    if (st) {
      const mx = px + Math.cos(ang) * 0.40 * S;
      const my = py + Math.sin(ang) * 0.40 * S;
      for (const fd of foods) {
        if (st.eaten & (1 << fd.j)) continue;
        const mdx = fd.x - mx;
        const mdy = fd.y - my;
        const reach = fd.r + 0.08 * S;
        if (mdx * mdx + mdy * mdy < reach * reach) st.eaten |= 1 << fd.j;
      }
    }

    list.push({
      i, seed: sd, x: px, y: py, ang, S, fsc, wph, z: sd.z,
      chase: Math.min(1, lm2 / 70),
      scare,
    });
  }

  if (st) {
    for (let i = settings.count; i < MAX_FISH; i += 1) {
      st.lx[i] = 0;
      st.ly[i] = 0;
      st.dir[i] = 0;
    }
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  ctx.translate(-240, -240);
  ctx.beginPath();
  ctx.rect(0, 0, 480, 480);
  ctx.clip();
  if (settings.mirror) {
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
  }

  list.sort((a, b) => a.z - b.z);
  for (const f of list) drawFish(ctx, f, settings);

  for (const fd of foods) {
    if (st && (st.eaten & (1 << fd.j))) continue;
    drawFood(ctx, fd, settings);
  }

  ctx.restore();
}
