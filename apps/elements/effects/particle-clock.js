/**
 * 特效 · 彩色粒子时钟（particle-clock）
 *
 * 参考 cyper-prism-scene/particle-clock 的 24 小时制糖果粒子时钟：
 *   - 三角形构图：顶部居中放大「秒」，左下「时」，右下「分」；
 *   - 六位数字都是 5×7 的珠子点阵，每颗珠子在九色糖果盘里按整数散列
 *     取邻色、混色、抖明暗，颜色在网页与固件之间逐颗一致；
 *   - 任意一位跳变时，旧数字的每个亮格当场炸成 1~2 颗粒子：沿格子相对
 *     数字中心的方向初速 + 上抛，受重力下落、碰边反弹，最后 0.9s 淡出；
 *   - 数字变化后 0.22s 的 pop 重组（尺寸 55%→100%，亮度 34%→100%）；
 *   - 时/分两组冒号随秒节拍呼吸，刚跳秒时最亮。
 *
 * 状态按 canvas + slot 隔离（WeakMap<canvas, Map<slot, state>>），不依赖
 * DOM、全局画布或 window；draw 内只画元素范围（480 设计空间 → size/240），
 * 以 'lighter' 加色混合叠在场景上，不铺不透明底色。
 */

export const meta = {
  kind: 21,
  id: 'particle-clock',
  uid: 'effects&ParticleClock001',
  label: '彩色粒子时钟',
  group: '特效',
  hint: '24 小时制 5×7 糖果珠子时钟：大秒置顶、时左分右，跳秒旧数字炸成粒子',
};

/** 本元素配置键（不含 x/y/size/speed）。 */
export const DEFAULTS = {
  ckBright: 255,
  ckGravity: 1.0,
  ckLifeMul: 1.0,
  ckRealtime: 1,
  ckMirror: 0,
};

/** 共享控件声明：只用 number / check + group 头。 */
export const CONTROLS = [
  { type: 'group', group: 'clockBase', label: '时钟 · 粒子' },
  { key: 'ckBright', label: '亮度', type: 'number', min: 40, max: 255, step: 1, group: 'clockBase' },
  { key: 'ckGravity', label: '重力倍率', type: 'number', min: 0, max: 2, step: 0.05, group: 'clockBase' },
  { key: 'ckLifeMul', label: '粒子留存', type: 'number', min: 0.3, max: 2, step: 0.05, group: 'clockBase' },
  { key: 'ckRealtime', label: '跟随系统时间', type: 'check', group: 'clockBase' },
  { key: 'ckMirror', label: '元素内镜像', type: 'check', group: 'clockBase' },
];

/** 设备端 CSV 长度：bright, gravity, lifeMul, realtime, mirror。 */
export const CFG_LEN = 5;

/* ------------------------------------------------------------------ *
 * 配置读取
 * ------------------------------------------------------------------ */

function ckClamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function ckNum(v, def) {
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}

function ckFlag(v, def) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'true') return 1;
    if (s === 'false') return 0;
    if (!s) return def ? 1 : 0;
  }
  if (v === undefined || v === null || v === '') return def ? 1 : 0;
  const n = Number(v);
  return Number.isFinite(n) ? (n >= 0.5 ? 1 : 0) : (def ? 1 : 0);
}

function ckReadCfg(el) {
  const e = el || {};
  return {
    bright: ckClamp(ckNum(e.ckBright, DEFAULTS.ckBright), 40, 255),
    gravity: ckClamp(ckNum(e.ckGravity, DEFAULTS.ckGravity), 0, 2),
    lifeMul: ckClamp(ckNum(e.ckLifeMul, DEFAULTS.ckLifeMul), 0.3, 2),
    realtime: ckFlag(e.ckRealtime, DEFAULTS.ckRealtime) === 1,
    mirror: ckFlag(e.ckMirror, DEFAULTS.ckMirror) === 1,
  };
}

/**
 * 与 C++ 配置数组逐项对应的 CSV 数值：
 *   [bright, gravity, lifeMul, realtime, mirror]
 * 布尔用 1/0，范围与控件一致；缺失键回退 DEFAULTS。
 */
export function configValues(el) {
  const e = el || {};
  return [
    ckClamp(ckNum(e.ckBright, DEFAULTS.ckBright), 40, 255),
    ckClamp(ckNum(e.ckGravity, DEFAULTS.ckGravity), 0, 2),
    ckClamp(ckNum(e.ckLifeMul, DEFAULTS.ckLifeMul), 0.3, 2),
    ckFlag(e.ckRealtime, DEFAULTS.ckRealtime),
    ckFlag(e.ckMirror, DEFAULTS.ckMirror),
  ];
}

/* ------------------------------------------------------------------ *
 * 参考算法常量（480 设计空间，与 clock.c 同源）
 * ------------------------------------------------------------------ */

const CK_W = 480;
const CK_H = 480;
const CK_MAX = 420;
const CK_TAU = Math.PI * 2;
const CK_SEED = 0x6C6F636B;

/* 5x7 点阵数字，每个字节低 5 位，bit4 是最左一列 */
const CK_FONT = [
  [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
  [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
  [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
  [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E],
  [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
  [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
  [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
  [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
  [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
];

/* 九色糖果盘，按色相排成一圈 */
const CK_PAL = [
  [255, 64, 96],
  [255, 138, 48],
  [255, 214, 64],
  [168, 240, 72],
  [52, 224, 140],
  [48, 214, 255],
  [72, 148, 255],
  [158, 120, 255],
  [240, 96, 224],
];

/* 六位数字的底色起点：时十/时个/分十/分个/秒十/秒个 */
const CK_DIGHUE = [0, 2, 4, 6, 8, 1];

/* 位数越高炸得越猛（时十位 > … > 秒个位） */
const CK_POW = [3.4, 3.0, 2.5, 2.1, 1.6, 1.2];

/* 三角形构图：秒置顶居中放大，时、分缩到 0.72 分列下层左右 */
const CK_ROWK = [0.72, 0.72, 1.24];
const CK_COLCX = [0.235, 0.235, 0.765, 0.765, 0.5, 0.5];
const CK_ROWCY = [0.735, 0.735, 0.345];

/* 时/秒、秒/分之间的两组冒号 */
const CK_COLONX = [0.235, 0.765];
const CK_COLONHUE = [[1, 4], [5, 2]];

function ckRowK(idx) {
  return CK_ROWK[idx >> 1];
}

function ckLayout(idx) {
  const col = idx & 1;
  const k = CK_ROWK[idx >> 1];
  ckL.cx = CK_W * CK_COLCX[idx] + (col ? 1 : -1) * CK_W * 0.108 * k;
  ckL.cy = CK_H * CK_ROWCY[idx >> 1];
}

const ckL = { cx: 0, cy: 0 };
const ckD = { x: 0, y: 0 };
const ckC = { r: 0, g: 0, b: 0 };

function ckDotPos(idx, c, r) {
  ckLayout(idx);
  const k = ckRowK(idx);
  ckD.x = ckL.cx + (c - 2) * CK_W * 0.0396 * k;
  ckD.y = ckL.cy + (r - 3) * CK_H * 0.0396 * k;
}

function ckFontOn(val, c, r) {
  return (CK_FONT[val][r] >> (4 - c)) & 1;
}

/* 每颗珠子的邻色与明暗：纯整数散列，两端逐颗一致 */
function ckHash(idx, c, r, salt) {
  let h = (idx * 131 + r * 41 + c * 17 + salt * 79 + 11) | 0;
  h ^= h << 9;
  h ^= h >> 7;
  h ^= h << 3;
  return h >>> 0;
}

function ckDotHue(idx, c, r) {
  const off = ((ckHash(idx, c, r, 0) >>> 4) % 5) - 2;
  return ((CK_DIGHUE[idx] + off) % 9 + 9) % 9;
}

function ckDotColor(idx, c, r) {
  const a = CK_PAL[CK_DIGHUE[idx]];
  const b = CK_PAL[ckDotHue(idx, c, r)];
  const h = ckHash(idx, c, r, 1);
  const mix = 0.34 + 0.46 * ((h >>> 8) % 256) / 255;
  const g = 0.84 + 0.34 * ((h >>> 16) % 256) / 255;
  ckC.r = ((1 - mix) * a[0] + mix * b[0]) * g;
  ckC.g = ((1 - mix) * a[1] + mix * b[1]) * g;
  ckC.b = ((1 - mix) * a[2] + mix * b[2]) * g;
}

/* ------------------------------------------------------------------ *
 * 每实例状态（canvas + slot → state）
 * ------------------------------------------------------------------ */

const ckStates = new WeakMap();

function ckNewState() {
  const p = new Array(CK_MAX);
  for (let i = 0; i < CK_MAX; i += 1) {
    p[i] = { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxlife: 0, r: 0, cr: 0, cg: 0, cb: 0 };
  }
  return {
    lastTime: null,
    started: false,
    dig: [0, 0, 0, 0, 0, 0],
    pop: [1, 1, 1, 1, 1, 1],
    np: 0,
    p,
    rng: CK_SEED,
  };
}

function ckStateFor(ctx, slot) {
  const owner = (ctx && ctx.canvas) || ctx;
  if (owner === null || owner === undefined || (typeof owner !== 'object' && typeof owner !== 'function')) {
    return ckNewState();
  }
  let map = ckStates.get(owner);
  if (!map) {
    map = new Map();
    ckStates.set(owner, map);
  }
  const key = slot === undefined || slot === null ? '0' : String(slot);
  let st = map.get(key);
  if (!st) {
    st = ckNewState();
    map.set(key, st);
  }
  return st;
}

function ckResetState(S) {
  S.started = false;
  S.np = 0;
  S.rng = CK_SEED;
  for (let i = 0; i < 6; i += 1) S.pop[i] = 1;
}

/* xorshift32，种子 0x6C6F636B；与参考网页 / clock.c 同一随机序列 */
function ckRand(S) {
  let x = S.rng;
  x ^= x << 13;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5;
  x >>>= 0;
  S.rng = x;
  return x;
}

function ckRnd(S) {
  return (ckRand(S) >>> 8) / 16777216;
}

function ckSpawn(S, x, y, vx, vy, r, cr, cg, cb, life) {
  if (S.np >= CK_MAX) return;
  const p = S.p[S.np];
  S.np += 1;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.r = r;
  p.life = life;
  p.maxlife = life;
  p.cr = cr;
  p.cg = cg;
  p.cb = cb;
}

/* 把某一位当前的数字点阵炸成粒子，power 控制初速、上抛与数量 */
function ckExplode(S, idx, power, lifeMul) {
  const val = S.dig[idx];
  ckLayout(idx);
  const cx = ckL.cx;
  const cy = ckL.cy;
  const rad = CK_W * 0.0096 * ckRowK(idx);
  const per = power >= 2.4 ? 2 : 1;
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      if (!ckFontOn(val, c, r)) continue;
      ckDotPos(idx, c, r);
      const x = ckD.x;
      const y = ckD.y;
      ckDotColor(idx, c, r);
      const cr = ckC.r;
      const cg = ckC.g;
      const cb = ckC.b;
      for (let k = 0; k < per; k += 1) {
        let dx = x - cx;
        let dy = y - cy;
        let len = Math.sqrt(dx * dx + dy * dy);
        if (len < 1) {
          dx = ckRnd(S) - 0.5;
          dy = ckRnd(S) - 0.5;
          len = Math.sqrt(dx * dx + dy * dy) + 1e-3;
        }
        const sp = (46 + 62 * power) * (0.55 + 0.90 * ckRnd(S));
        const vx = dx / len * sp + (ckRnd(S) - 0.5) * 42;
        const vy = dy / len * sp + (ckRnd(S) - 0.5) * 42
          - (34 + 44 * power) * (0.40 + 0.60 * ckRnd(S));
        const rr = rad * (0.40 + 0.45 * ckRnd(S));
        const life = (3.0 + 2.6 * ckRnd(S) + 0.4 * power) * lifeMul;
        /* 碎屑在自身色上抖一点明暗，另外 28% 直接换成九色盘里的另一种糖果色 */
        const jit = 0.82 + 0.36 * ckRnd(S);
        const alt = ckRand(S) % 100 < 28;
        const pc = alt ? CK_PAL[ckRand(S) % 9] : null;
        ckSpawn(
          S, x, y, vx, vy, rr,
          (pc ? pc[0] : cr) * jit,
          (pc ? pc[1] : cg) * jit,
          (pc ? pc[2] : cb) * jit,
          life,
        );
      }
    }
  }
}

/* 24 小时制时间；首次调用只记录不爆炸，之后仅变化的那几位爆炸 */
function ckSetTime(S, h, m, s, lifeMul) {
  const hh = h < 0 ? 0 : (h > 23 ? 23 : (h | 0));
  const mm = m < 0 ? 0 : (m > 59 ? 59 : (m | 0));
  const ss = s < 0 ? 0 : (s > 59 ? 59 : (s | 0));
  const d = [
    (hh / 10) | 0, hh % 10,
    (mm / 10) | 0, mm % 10,
    (ss / 10) | 0, ss % 10,
  ];
  if (!S.started) {
    for (let i = 0; i < 6; i += 1) {
      S.dig[i] = d[i];
      S.pop[i] = 1;
    }
    S.started = true;
    return;
  }
  for (let i = 0; i < 6; i += 1) {
    if (d[i] === S.dig[i]) continue;
    ckExplode(S, i, CK_POW[i], lifeMul);
    S.dig[i] = d[i];
    S.pop[i] = 0;
  }
}

/* 粒子物理 + pop 重组；dt 已限幅到 0..0.1 */
function ckUpdate(S, dt, cfg, time, phase) {
  for (let i = 0; i < 6; i += 1) {
    S.pop[i] += dt / 0.22;
    if (S.pop[i] > 1) S.pop[i] = 1;
  }
  if (!(dt > 0)) return;

  /* 合成慢摆（与固件 bflyLiveTick 的非 IMU 回退同一套 0.12/0.10 rad 摆动），
     倾斜时重力矢量转向；真实 IMU 端由 C++ 直接读 bflyLiveGetTilt。 */
  const roll = 0.12 * Math.sin(time * 0.23 + 1.0 + phase * 1.7);
  const pitch = 0.10 * Math.sin(time * 0.37 + phase * 0.9);

  const gs = cfg.gravity;
  const gx = Math.sin(roll) * 260 * gs;
  const gy = (170 + 130 * Math.sin(pitch)) * gs;
  let drag = 1 - 1.1 * dt;
  if (drag < 0) drag = 0;

  for (let i = 0; i < S.np;) {
    const p = S.p[i];
    p.vx = (p.vx + gx * dt) * drag;
    p.vy = (p.vy + gy * dt) * drag;

    const sp2 = p.vx * p.vx + p.vy * p.vy;
    if (sp2 > 480 * 480) {
      const k = 480 / Math.sqrt(sp2);
      p.vx *= k;
      p.vy *= k;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.x < p.r) {
      p.x = p.r;
      p.vx = -p.vx * 0.42;
    } else if (p.x > CK_W - p.r) {
      p.x = CK_W - p.r;
      p.vx = -p.vx * 0.42;
    }
    if (p.y < p.r) {
      p.y = p.r;
      p.vy = -p.vy * 0.38;
    } else if (p.y > CK_H - p.r) {
      p.y = CK_H - p.r;
      p.vy = -p.vy * 0.38;
      p.vx *= 0.92;
      if (p.vy > -25 && p.vy < 25) p.vy = 0;
    }

    p.life -= dt;
    if (p.life <= 0) {
      S.p[i] = S.p[S.np - 1];
      S.p[S.np - 1] = p;
      S.np -= 1;
      continue;
    }
    i += 1;
  }
}

/* ------------------------------------------------------------------ *
 * Canvas2D 绘制（加色混合，软边渐变珠子）
 * ------------------------------------------------------------------ */

function ckRgba(r, g, b, a) {
  const rr = r < 0 ? 0 : (r > 255 ? 255 : (r + 0.5) | 0);
  const gg = g < 0 ? 0 : (g > 255 ? 255 : (g + 0.5) | 0);
  const bb = b < 0 ? 0 : (b > 255 ? 255 : (b + 0.5) | 0);
  const aa = a < 0 ? 0 : (a > 1 ? 1 : Math.round(a * 1000) / 1000);
  return `rgba(${rr},${gg},${bb},${aa})`;
}

/* 数字/冒号的软边珠子：外层柔光 + 左上高光内芯 + 边缘衰减，全部加色叠加 */
function ckDrawBead(ctx, x, y, rad, cr, cg, cb, gain, bs) {
  if (rad < 0.45 || gain <= 0.004 || bs <= 0.001) return;
  const R = ckClamp(cr * bs, 0, 255);
  const G = ckClamp(cg * bs, 0, 255);
  const B = ckClamp(cb * bs, 0, 255);
  const k = gain;

  /* 柔光外晕 */
  const gr = rad * 1.62;
  let grad = ctx.createRadialGradient(x, y, rad * 0.12, x, y, gr);
  grad.addColorStop(0, ckRgba(R, G, B, 0.34 * k));
  grad.addColorStop(0.55, ckRgba(R, G, B, 0.12 * k));
  grad.addColorStop(1, ckRgba(R, G, B, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, gr, 0, CK_TAU);
  ctx.fill();

  /* 珠体：高光偏向圆心左上，边缘渐隐回背景 */
  const hx = x - rad * 0.30;
  const hy = y - rad * 0.30;
  grad = ctx.createRadialGradient(hx, hy, rad * 0.06, x, y, rad);
  grad.addColorStop(0, ckRgba(R + 46, G + 46, B + 46, 0.98 * k));
  grad.addColorStop(0.42, ckRgba(R, G, B, 0.88 * k));
  grad.addColorStop(0.82, ckRgba(R * 0.84, G * 0.84, B * 0.84, 0.58 * k));
  grad.addColorStop(1, ckRgba(R * 0.58, G * 0.58, B * 0.58, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, CK_TAU);
  ctx.fill();
}

/* 爆炸碎屑：小半径，用三层实心圆近似软边，省去逐颗建渐变 */
function ckDrawMote(ctx, x, y, rad, cr, cg, cb, gain, bs) {
  if (rad < 0.3 || gain <= 0.004 || bs <= 0.001) return;
  const R = ckClamp(cr * bs, 0, 255);
  const G = ckClamp(cg * bs, 0, 255);
  const B = ckClamp(cb * bs, 0, 255);
  const k = gain;

  ctx.fillStyle = ckRgba(R, G, B, 0.20 * k);
  ctx.beginPath();
  ctx.arc(x, y, rad * 1.75, 0, CK_TAU);
  ctx.fill();

  ctx.fillStyle = ckRgba(R + 14, G + 14, B + 14, 0.84 * k);
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, CK_TAU);
  ctx.fill();

  if (rad >= 1.25) {
    ctx.fillStyle = ckRgba(R * 0.55 + 140, G * 0.55 + 140, B * 0.55 + 140, 0.34 * k);
    ctx.beginPath();
    ctx.arc(x - rad * 0.30, y - rad * 0.30, rad * 0.44, 0, CK_TAU);
    ctx.fill();
  }
}

function ckDrawDigit(ctx, S, idx, bs) {
  let pop = S.pop[idx];
  if (pop > 1) pop = 1;
  if (pop < 0) pop = 0;
  const gain = 0.34 + 0.66 * pop;
  const rad = CK_W * 0.0096 * ckRowK(idx) * (0.55 + 0.45 * pop);
  const val = S.dig[idx];
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 5; c += 1) {
      if (!ckFontOn(val, c, r)) continue;
      ckDotPos(idx, c, r);
      ckDotColor(idx, c, r);
      ckDrawBead(ctx, ckD.x, ckD.y, rad, ckC.r, ckC.g, ckC.b, gain, bs);
    }
  }
}

function ckDrawColons(ctx, S, ph, bs) {
  const p = ph - Math.floor(ph);
  const pulse = 0.30 + 0.70 * (1 - p) * (1 - p);
  const k = CK_ROWK[0];
  const cy = CK_H * CK_ROWCY[0];
  const rad = CK_W * 0.0080 * k * 0.8;
  for (let ci = 0; ci < 2; ci += 1) {
    const a = CK_PAL[CK_DIGHUE[CK_COLONHUE[ci][0]]];
    const b = CK_PAL[CK_DIGHUE[CK_COLONHUE[ci][1]]];
    const cr = 0.5 * (a[0] + b[0]);
    const cg = 0.5 * (a[1] + b[1]);
    const cb = 0.5 * (a[2] + b[2]);
    for (let j = 0; j < 2; j += 1) {
      const cyy = cy + (j ? 1 : -1) * CK_H * 0.050 * k;
      ckDrawBead(ctx, CK_W * CK_COLONX[ci], cyy, rad, cr, cg, cb, pulse, bs);
    }
  }
}

function ckDrawParticles(ctx, S, bs) {
  for (let i = 0; i < S.np; i += 1) {
    const p = S.p[i];
    let a = p.life / 0.9; /* 最后 0.9s 淡出 */
    if (a > 1) a = 1;
    if (a <= 0) continue;
    ckDrawMote(ctx, p.x, p.y, p.r * (0.55 + 0.45 * a), p.cr, p.cg, p.cb, a, bs);
  }
}

/* 24 小时制显示时间：实时跟随系统，否则 10:24:00 + 已走过的秒数自走 */
function ckClockNow(cfg, time) {
  if (cfg.realtime) {
    const d = new Date();
    return {
      h: d.getHours(),
      m: d.getMinutes(),
      s: d.getSeconds(),
      ph: d.getMilliseconds() / 1000,
    };
  }
  let sec = 10 * 3600 + 24 * 60 + Math.floor(time);
  sec %= 86400;
  if (sec < 0) sec += 86400;
  return {
    h: Math.floor(sec / 3600),
    m: Math.floor(sec / 60) % 60,
    s: sec % 60,
    ph: time - Math.floor(time),
  };
}

/* ------------------------------------------------------------------ *
 * 绘制入口
 * ------------------------------------------------------------------ */

export function draw(ctx, options) {
  const opt = options || {};
  const el = opt.el || {};
  const cfg = ckReadCfg(el);

  const x = ckNum(opt.x, 160);
  const y = ckNum(opt.y, 160);
  const rawSize = ckNum(opt.size, 160);
  const size = rawSize > 0 ? rawSize : 160;
  const sc = size / 240;
  const tt = ckNum(opt.tt, 0);
  const sp = ckNum(opt.sp, 1);
  const phase = ckNum(opt.phase, 0);
  const time = tt * sp;

  const S = ckStateFor(ctx, opt.slot);

  /* 动画时间推进：倒退超过 0.25s 视为换场景/速度重置；回放 ghost 帧不推进 */
  let dt = 0;
  if (S.lastTime === null) {
    S.lastTime = time;
  } else {
    const raw = time - S.lastTime;
    if (raw < -0.25) {
      ckResetState(S);
      S.lastTime = time;
    } else if (raw > 0) {
      dt = raw > 0.1 ? 0.1 : raw;
      S.lastTime = time;
    }
  }

  const now = ckClockNow(cfg, time);
  ckSetTime(S, now.h, now.m, now.s, cfg.lifeMul);
  ckUpdate(S, dt, cfg, time, phase);

  /* 480 设计空间 → 320 逻辑画布（size/240），元素内镜像 + 裁剪 */
  ctx.save();
  ctx.translate(x, y);
  /* 元素内镜像：设计坐标绕 240 水平翻转，x → 2x - X（与 C++ pclk_px 同式） */
  ctx.scale(cfg.mirror ? -sc : sc, sc);
  ctx.translate(-240, -240);
  ctx.beginPath();
  ctx.rect(0, 0, CK_W, CK_H);
  ctx.clip();

  const prevOp = ctx.globalCompositeOperation;
  ctx.globalCompositeOperation = 'lighter';
  /* ckBright 直接缩 RGB；外层 drawCustom 若设了 globalAlpha，由 Canvas 再叠乘 */
  const bs = cfg.bright / 255;

  for (let i = 0; i < 6; i += 1) ckDrawDigit(ctx, S, i, bs);
  ckDrawColons(ctx, S, now.ph, bs);
  ckDrawParticles(ctx, S, bs);

  ctx.globalCompositeOperation = prevOp;
  ctx.restore();
}
