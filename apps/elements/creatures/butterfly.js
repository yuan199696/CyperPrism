/**
 * 生物 · 蝴蝶。
 *
 * 参考 cyper-prism-scene/butterfly 的「呼吸蝴蝶」：
 * 四片半透明全息翼膜、青色翼缘辉光、沿翼展渐变、放射翅脉、翼缘白斑、
 * 分段腹部 / 胸节 / 复眼、贝塞尔触角，以及随下扑洒落的发光星点。
 * 翼型控制点来自参考工程的 UP0/DN0/UP1/DN1，按元素 size 自适应缩放。
 *
 * 可配置项尽量对齐参考工程：振翅频率 / 呼吸周期 / 翅膀透明 / 亮度 /
 * 翼缘辉光 / 发光粒子（开关、密度、寿命、尺寸、初速、辉光）以及
 * 前翅 / 后翅 / 翅脉 / 暗边 / 翼缘光 / 白斑 / 身体 / 触角 八个部件的
 * 单色 / 三停渐变配色与渐变轴。
 */
import { TAU, mix, rgb, css, hash01 } from '../_shared.js';

export const meta = {
  kind: 19,
  id: 'butterfly',
  uid: 'creatures&ButterflyHolo001',
  label: '蝴蝶',
  group: '生物',
  hint: '呼吸振翅 · 半透明全息薄膜蝴蝶',
};

const WING_AXES = [
  { value: 0, label: '沿展' },
  { value: 1, label: '弦向' },
  { value: 2, label: '对角' },
];
const BODY_AXES = [
  { value: 0, label: '头尾' },
  { value: 1, label: '左右' },
  { value: 2, label: '对角' },
];

/** 八个可独立配色的部件（顺序必须与 C++ 配置数组一致）。 */
export const BUTTERFLY_PARTS = [
  { key: 'fore', field: 'bflyFore', label: '前翅', defaultMode: 1, defaultAxis: 0, axes: WING_AXES, colors: ['#05061F', '#2E80FE', '#39C9FE'] },
  { key: 'hind', field: 'bflyHind', label: '后翅', defaultMode: 1, defaultAxis: 0, axes: WING_AXES, colors: ['#05061F', '#2670FA', '#37C1FE'] },
  { key: 'vein', field: 'bflyVein', label: '翅脉', defaultMode: 0, defaultAxis: 0, axes: WING_AXES, colors: ['#080F24', '#080F24', '#080F24'] },
  { key: 'band', field: 'bflyBand', label: '暗边', defaultMode: 0, defaultAxis: 0, axes: WING_AXES, colors: ['#040B26', '#040B26', '#040B26'] },
  { key: 'glow', field: 'bflyGlow', label: '翼缘光', defaultMode: 0, defaultAxis: 0, axes: WING_AXES, colors: ['#42C8FF', '#42C8FF', '#42C8FF'] },
  { key: 'spot', field: 'bflySpot', label: '白斑', defaultMode: 0, defaultAxis: 0, axes: WING_AXES, colors: ['#6CD0F6', '#6CD0F6', '#6CD0F6'] },
  { key: 'body', field: 'bflyBody', label: '身体', defaultMode: 1, defaultAxis: 0, axes: BODY_AXES, colors: ['#080C14', '#080D16', '#0A101B'] },
  { key: 'ant', field: 'bflyAnt', label: '触角', defaultMode: 0, defaultAxis: 0, axes: [{ value: 0, label: '根→尖' }], colors: ['#6EDEFF', '#6EDEFF', '#6EDEFF'] },
];

const BUTTERFLY_BASE_DEFAULTS = {
  bflyFlapHz: 1.05,
  bflyBreathS: 4.6,
  bflyAlpha: 0.55,
  bflyBright: 235,
  bflyHalo: 1,
  bflyParticles: 1,
  bflyPartRate: 26,
  bflyPartLife: 1.8,
  bflyPartSize: 3.2,
  bflyPartSpeed: 95,
  bflyPartGlow: 1.1,
};

/** 蝴蝶元素的默认配置（扁平键，直接作为 DIY 元素字段保存）。 */
export const BUTTERFLY_DEFAULTS = (() => {
  const out = { ...BUTTERFLY_BASE_DEFAULTS };
  for (const part of BUTTERFLY_PARTS) {
    out[`${part.field}Mode`] = part.defaultMode;
    out[`${part.field}Axis`] = part.defaultAxis;
    part.colors.forEach((color, index) => { out[`${part.field}C${index}`] = color; });
  }
  return out;
})();

/**
 * 元素 / 全屏场景配置 → C++ 99 项 float 配置数组。
 * 顺序与 butterfly.h 的 BFLY_CFG_* 索引、butterfly_live 的 CSV 解析完全一致；
 * DIY 场景生成器与首页场景推送共用这一份转换。
 */
export function butterflyConfigValues(el) {
  const read = (key, lo, hi, integer = false) => {
    const fallback = Number(BUTTERFLY_DEFAULTS[key]);
    const raw = el?.[key];
    let value = raw === undefined || raw === '' ? fallback : Number(raw);
    if (!Number.isFinite(value)) value = fallback;
    value = Math.max(lo, Math.min(hi, value));
    return integer ? Math.round(value) : value;
  };
  const values = [
    read('bflyFlapHz', 0.2, 3),
    read('bflyBreathS', 0.8, 12),
    read('bflyAlpha', 0.05, 1),
    read('bflyBright', 40, 255),
    read('bflyHalo', 0, 1, true),
    read('bflyParticles', 0, 1, true),
    read('bflyPartRate', 0, 80),
    read('bflyPartLife', 0.2, 6),
    read('bflyPartSize', 0.4, 8),
    read('bflyPartSpeed', 0, 260),
    read('bflyPartGlow', 0, 2),
  ];
  for (const part of BUTTERFLY_PARTS) {
    const prefix = part.field;
    const mode = Number(el?.[`${prefix}Mode`] ?? part.defaultMode) === 1 ? 1 : 0;
    let axis = Number(el?.[`${prefix}Axis`] ?? part.defaultAxis);
    if (!part.axes.some((item) => item.value === axis)) axis = part.defaultAxis;
    values.push(mode, axis);
    for (let i = 0; i < 3; i += 1) {
      const color = hexToRgb(el?.[`${prefix}C${i}`], part.colors[i]);
      values.push(color[0], color[1], color[2]);
    }
  }
  return values;
}

const N = 16;const FORE_UP = [0.05, 0.3707, 0.5837, 0.7262, 0.8102, 0.8664, 0.9092, 0.9373, 0.955, 0.9703, 0.9788, 0.9795, 0.9732, 0.9538, 0.9113, 0.7779, 0.04];
const FORE_DN = [0.02, 0.1241, 0.2241, 0.3206, 0.4044, 0.4858, 0.5573, 0.6206, 0.67, 0.7048, 0.7214, 0.7054, 0.6537, 0.561, 0.4213, 0.2311, 0.03];
const HIND_UP = [0.04, 0.1888, 0.3697, 0.4921, 0.609, 0.712, 0.8039, 0.8776, 0.9281, 0.9592, 0.9748, 0.9719, 0.9424, 0.8735, 0.7612, 0.5514, 0.06];
const HIND_DN = [0.02, 0.1268, 0.2685, 0.3854, 0.5066, 0.6139, 0.7112, 0.7969, 0.8711, 0.9324, 0.9767, 1.0035, 0.9951, 0.9341, 0.8194, 0.5922, 0.07];

const KINDS = [
  {
    span: 212, chord: 80, dir: -0.66,
    up: FORE_UP, dn: FORE_DN,
    veins: [-0.62, -0.30, 0.02, 0.36, 0.70],
    spots: [0.52, 0.62, 0.72, 0.80], spotR: 2.9, dot: 0.84,
  },
  {
    span: 156, chord: 76, dir: 0.36,
    up: HIND_UP, dn: HIND_DN,
    veins: [-0.55, -0.16, 0.22, 0.60],
    spots: [0.46, 0.57, 0.68, 0.78], spotR: 2.7, dot: 0.86,
  },
];

// 后翅先画、前翅后画；hx/hy 是翼根铰点（参考工程坐标）。
const WINGS = [
  { kind: 1, side: 1, hx: 13, hy: -20 },
  { kind: 1, side: -1, hx: -13, hy: -20 },
  { kind: 0, side: 1, hx: 16, hy: -74 },
  { kind: 0, side: -1, hx: -16, hy: -74 },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, fallback, lo, hi) => {
  const n = Number(v);
  return clamp(Number.isFinite(n) ? n : fallback, lo, hi);
};
const hexToRgb = (value, fallback) => {
  const raw = String(value || '').trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(raw)) {
    return [parseInt(raw.slice(0, 2), 16), parseInt(raw.slice(2, 4), 16), parseInt(raw.slice(4, 6), 16)];
  }
  return rgb(fallback);
};
const rgbaC = (arr, a) => `rgba(${arr[0]},${arr[1]},${arr[2]},${clamp(a, 0, 1)})`;

/** 把元素字段 / 默认值解析为渲染用的配置。 */
function readSettings(el) {
  const src = el && typeof el === 'object' ? el : {};
  const parts = {};
  for (const spec of BUTTERFLY_PARTS) {
    const prefix = spec.field;
    const modeRaw = src[`${prefix}Mode`];
    const mode = modeRaw === undefined || modeRaw === '' ? spec.defaultMode : (Number(modeRaw) === 1 ? 1 : 0);
    const axisRaw = src[`${prefix}Axis`];
    let axis = axisRaw === undefined || axisRaw === '' ? spec.defaultAxis : Number(axisRaw);
    if (!spec.axes.some((item) => item.value === axis)) axis = spec.defaultAxis;
    const c = [0, 1, 2].map((index) => hexToRgb(src[`${prefix}C${index}`], spec.colors[index]));
    parts[spec.key] = { mode, axis, c };
  }
  return {
    flapHz: num(src.bflyFlapHz, BUTTERFLY_DEFAULTS.bflyFlapHz, 0.2, 3),
    breathS: num(src.bflyBreathS, BUTTERFLY_DEFAULTS.bflyBreathS, 0.8, 12),
    alpha: num(src.bflyAlpha, BUTTERFLY_DEFAULTS.bflyAlpha, 0.05, 1),
    bright: num(src.bflyBright, BUTTERFLY_DEFAULTS.bflyBright, 40, 255),
    halo: src.bflyHalo === undefined ? Boolean(BUTTERFLY_DEFAULTS.bflyHalo) : Number(src.bflyHalo) !== 0,
    particles: src.bflyParticles === undefined ? Boolean(BUTTERFLY_DEFAULTS.bflyParticles) : Number(src.bflyParticles) !== 0,
    partRate: num(src.bflyPartRate, BUTTERFLY_DEFAULTS.bflyPartRate, 0, 80),
    partLife: num(src.bflyPartLife, BUTTERFLY_DEFAULTS.bflyPartLife, 0.2, 6),
    partSize: num(src.bflyPartSize, BUTTERFLY_DEFAULTS.bflyPartSize, 0.4, 8),
    partSpeed: num(src.bflyPartSpeed, BUTTERFLY_DEFAULTS.bflyPartSpeed, 0, 260),
    partGlow: num(src.bflyPartGlow, BUTTERFLY_DEFAULTS.bflyPartGlow, 0, 2),
    parts,
  };
}

function partColor(part, t) {
  if (part.mode !== 1) return part.c[0];
  const u = clamp(Number(t) || 0, 0, 1);
  return u < 0.5
    ? mix(part.c[0], part.c[1], u * 2)
    : mix(part.c[1], part.c[2], (u - 0.5) * 2);
}

function wingWeight(part, u, tv) {
  if (part.mode !== 1) return 0;
  if (part.axis === 1) return tv;
  if (part.axis === 2) return 0.5 * (u + tv);
  return u;
}

function wingColor(part, u, tv) {
  return partColor(part, wingWeight(part, u, tv));
}

function wingGradientEndpoints(meta, map, axis) {
  if (axis === 1) {
    const idx = Math.round(N * 0.72);
    return [map(0.72, -meta.dn[idx] * 0.62), map(0.72, meta.up[idx] * 0.62)];
  }
  if (axis === 2) {
    return [map(0.12, -meta.dn[2] * 0.55), map(0.9, meta.up[14] * 0.55)];
  }
  return [map(0, 0), map(1, 0)];
}

function wingStyle(ctx, part, meta, map) {
  if (part.mode !== 1) return css(part.c[0]);
  const [a, b] = wingGradientEndpoints(meta, map, part.axis);
  const gradient = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
  gradient.addColorStop(0, css(part.c[0]));
  gradient.addColorStop(0.5, css(part.c[1]));
  gradient.addColorStop(1, css(part.c[2]));
  return gradient;
}

function wingMapper(meta, wing, flap, lift, k, x, y) {
  const cf = Math.cos(flap);
  const s0 = Math.sin(meta.dir);
  const c0 = Math.cos(meta.dir);
  const m0 = wing.side * meta.span * c0 * cf;
  const m1 = wing.side * meta.chord * s0;
  const m2 = wing.hx;
  const m3 = meta.span * s0;
  const m4 = -meta.chord * c0;
  const m5 = wing.hy + lift;
  // +52 把参考工程 (240,250) 的体轴中心移到元素包围盒中心附近。
  return (u, v) => [x + (m0 * u + m1 * v + m2) * k, y + (m3 * u + m4 * v + m5 + 52) * k];
}

function wingOutline(map, meta, vScale = 1, maxIndex = N) {
  const pts = [];
  for (let i = 0; i <= maxIndex; i += 1) pts.push(map(i / N, meta.up[i] * vScale));
  for (let i = maxIndex; i >= 0; i -= 1) pts.push(map(i / N, -meta.dn[i] * vScale));
  return pts;
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function scalePoly(pts, factor) {
  let cx = 0;
  let cy = 0;
  for (const [px, py] of pts) { cx += px; cy += py; }
  cx /= pts.length;
  cy /= pts.length;
  return pts.map(([px, py]) => [cx + (px - cx) * factor, cy + (py - cy) * factor]);
}

function fillPoly(ctx, pts, style) {
  tracePoly(ctx, pts);
  ctx.fillStyle = style;
  ctx.fill();
}

function drawWing(ctx, {
  x, y, k, size, meta, wing, flap, lift, settings, level, br,
}) {
  const part = settings.parts[wing.kind === 0 ? 'fore' : 'hind'];
  const band = settings.parts.band;
  const vein = settings.parts.vein;
  const glow = settings.parts.glow;
  const spot = settings.parts.spot;
  const wingAlpha = settings.alpha;
  const halo = settings.halo;
  const map = wingMapper(meta, wing, flap, lift, k, x, y);
  const outer = wingOutline(map, meta, 1, N);
  const inner = wingOutline(map, meta, 0.80, N - 1);
  const root = map(0, 0);
  const tip = map(1, 0);
  const glowBase = partColor(glow, 0.5);

  // 翼缘外发光：两层放大的低透明度膜，叠在翼后面。
  if (halo) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = level;
    fillPoly(ctx, scalePoly(outer, 1.125), rgbaC(glowBase, 0.075 * (0.82 + 0.26 * br)));
    fillPoly(ctx, scalePoly(outer, 1.065), rgbaC(glowBase, 0.13 * (0.82 + 0.26 * br)));
    ctx.restore();
  }

  // 深色翼缘带 + 内侧渐变膜；翅膀透明参数只作用在翼膜上。
  ctx.globalAlpha = level * wingAlpha;
  fillPoly(ctx, outer, wingStyle(ctx, band, meta, map));
  fillPoly(ctx, inner, wingStyle(ctx, part, meta, map));

  // 薄膜中央的柔和高光（靠近翼尖更亮）。
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = level * wingAlpha * 0.20;
  const sheen = wingOutline(map, meta, 0.44, Math.round(N * 0.78));
  const core = ctx.createLinearGradient(root[0], root[1], tip[0], tip[1]);
  const sheenColor = mix(partColor(part, 1), [255, 255, 255], 0.22);
  core.addColorStop(0, 'rgba(0,0,0,0)');
  core.addColorStop(0.55, rgbaC(sheenColor, 0.36));
  core.addColorStop(1, rgbaC(sheenColor, 0.78));
  fillPoly(ctx, sheen, core);
  ctx.globalCompositeOperation = 'source-over';

  // 放射翅脉：从翼根向外，沿 u 展开，越靠翼根越明显。
  ctx.globalAlpha = level * 0.82;
  ctx.lineWidth = Math.max(0.7, size * 0.008);
  ctx.lineCap = 'round';
  for (const v0 of meta.veins) {
    if (vein.mode !== 1) {
      ctx.strokeStyle = css(vein.c[0]);
      ctx.beginPath();
      for (let i = 0; i <= 8; i += 1) {
        const u = 0.10 + (i / 8) * 0.84;
        const v = v0 * u * (0.85 + 0.30 * u);
        const [px, py] = map(u, v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else {
      let prev = null;
      for (let i = 0; i <= 8; i += 1) {
        const u = 0.10 + (i / 8) * 0.84;
        const v = v0 * u * (0.85 + 0.30 * u);
        const p = map(u, v);
        if (prev) {
          const mu = (prev.u + u) * 0.5;
          const mv = (prev.v + v) * 0.5;
          const idx = clamp(Math.round(mu * N), 0, N);
          const tv = clamp((mv + meta.dn[idx]) / Math.max(0.001, meta.up[idx] + meta.dn[idx]), 0, 1);
          ctx.strokeStyle = css(wingColor(vein, mu, tv));
          ctx.beginPath();
          ctx.moveTo(prev.p[0], prev.p[1]);
          ctx.lineTo(p[0], p[1]);
          ctx.stroke();
        }
        prev = { p, u, v };
      }
    }
  }

  // 翼缘白斑：上、下翼缘各四颗，靠近外缘。
  for (const u0 of meta.spots) {
    const idx = Math.round(u0 * N);
    const spots = [
      { v: meta.up[idx] * meta.dot, u: u0 - 0.012 },
      { v: -meta.dn[idx] * meta.dot, u: u0 + 0.012 },
    ];
    for (const sp of spots) {
      const tv = clamp((sp.v + meta.dn[idx]) / Math.max(0.001, meta.up[idx] + meta.dn[idx]), 0, 1);
      const color = wingColor(spot, sp.u, tv);
      const [sx, sy] = map(sp.u, sp.v);
      const rad = Math.max(0.8, meta.spotR * k);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = level * 0.22;
      ctx.fillStyle = css(color);
      ctx.beginPath();
      ctx.arc(sx, sy, rad * 2.6, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = level * 0.92;
      ctx.fillStyle = css(color);
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, TAU);
      ctx.fill();
    }
  }

  // 翼缘高光：沿外缘一圈发光描边；关闭翼缘辉光时改为一圈暗而细的边。
  ctx.save();
  ctx.globalCompositeOperation = halo ? 'lighter' : 'source-over';
  ctx.globalAlpha = level;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, (halo ? 3.0 : 1.8) * k);
  ctx.strokeStyle = halo
    ? wingStyle(ctx, glow, meta, map)
    : css(partColor(glow, 0.5));
  ctx.globalAlpha = level * (halo ? (0.62 + 0.32 * br) : 0.34);
  if (halo) {
    ctx.shadowColor = rgbaC(glowBase, 0.92);
    ctx.shadowBlur = Math.max(2, size * 0.15);
  }
  tracePoly(ctx, outer);
  ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = level;
}

function bodyWeight(part, lx, ly) {
  if (part.mode !== 1) return 0;
  if (part.axis === 1) return clamp(0.5 + lx / 60, 0, 1);
  let t = (ly + 132) / 266;
  if (part.axis === 2) {
    const tv = clamp(0.5 + lx / 60, 0, 1);
    t = 0.5 * (t + tv);
  }
  return clamp(t, 0, 1);
}

function bodyColor(part, lx, ly) {
  return partColor(part, bodyWeight(part, lx, ly));
}

function bodyGradientStyle(ctx, part, mapL) {
  if (part.mode !== 1) return css(part.c[0]);
  let a;
  let b;
  if (part.axis === 1) {
    a = mapL(-30, 0);
    b = mapL(30, 0);
  } else if (part.axis === 2) {
    a = mapL(-22, -132);
    b = mapL(22, 134);
  } else {
    a = mapL(0, -132);
    b = mapL(0, 134);
  }
  const gradient = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
  gradient.addColorStop(0, css(part.c[0]));
  gradient.addColorStop(0.5, css(part.c[1]));
  gradient.addColorStop(1, css(part.c[2]));
  return gradient;
}

function drawBody(ctx, {
  x, y, k, size, settings, baseAlpha,
}) {
  const body = settings.parts.body;
  const glow = settings.parts.glow;
  const ant = settings.parts.ant;
  const mapL = (lx, ly) => [x + lx * k, y + (ly + 52) * k];
  const px = (lx) => x + lx * k;
  const py = (ly) => y + (ly + 52) * k;

  const bodyBase = bodyColor(body, 0, 0);
  const bodyHi = mix(bodyBase, [104, 146, 184], 0.55);
  const bodyDark = mix(bodyBase, [0, 0, 0], 0.55);
  const eye = mix(bodyColor(body, 8.6, -113), [0, 0, 0], 0.58);
  const antBase = partColor(ant, 0);
  const antMid = partColor(ant, 0.5);
  const antTip = partColor(ant, 1);
  const glowBase = partColor(glow, 0.5);
  const antDark = mix(antBase, [0, 0, 0], 0.68);

  // 腹部：根部最宽，末端收成尖；横向节间沟。
  const abdomen = [];
  const halfWidth = (s) => 19 * Math.pow(Math.max(0.02, 1 - s), 0.58);
  for (let i = 0; i <= 12; i += 1) {
    const s = i / 12;
    abdomen.push([-halfWidth(s), -26 + s * 160]);
  }
  for (let i = 12; i >= 0; i -= 1) {
    const s = i / 12;
    abdomen.push([halfWidth(s), -26 + s * 160]);
  }
  const mappedAbdomen = abdomen.map(([lx, ly]) => mapL(lx, ly));
  ctx.globalAlpha = baseAlpha;
  fillPoly(ctx, mappedAbdomen, bodyGradientStyle(ctx, body, mapL));

  // 腹部边缘冷光 + 节间暗沟。
  ctx.strokeStyle = rgbaC(bodyHi, 0.28);
  ctx.lineWidth = Math.max(0.7, size * 0.007);
  tracePoly(ctx, mappedAbdomen);
  ctx.stroke();
  ctx.lineWidth = Math.max(0.7, size * 0.008);
  for (let i = 1; i <= 8; i += 1) {
    const ly = -24 + i * 17.5;
    const s = (ly + 26) / 160;
    const hw = halfWidth(s) * 0.93;
    const groove = mix(bodyColor(body, 0, ly), [0, 0, 0], 0.60);
    ctx.strokeStyle = rgbaC(groove, 0.60);
    ctx.beginPath();
    ctx.moveTo(px(-hw), py(ly));
    ctx.quadraticCurveTo(px(0), py(ly + 3.2), px(hw), py(ly));
    ctx.stroke();
    ctx.strokeStyle = rgbaC(bodyHi, 0.16);
    ctx.beginPath();
    ctx.moveTo(px(-hw * 0.82), py(ly + 1.3));
    ctx.quadraticCurveTo(px(0), py(ly + 4.3), px(hw * 0.82), py(ly + 1.3));
    ctx.stroke();
  }

  // 胸节：深色椭圆 + 边缘微光 + 柔和高光。
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(px(0), py(-68), 26 * k, 42 * k, 0, 0, TAU);
  ctx.fillStyle = css(bodyColor(body, 0, -68));
  ctx.fill();
  ctx.strokeStyle = rgbaC(bodyHi, 0.30);
  ctx.lineWidth = Math.max(0.7, size * 0.008);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(px(-7), py(-76), 7 * k, 24 * k, -0.18, 0, TAU);
  ctx.fillStyle = rgbaC(bodyHi, 0.12);
  ctx.fill();
  ctx.restore();

  // 头节 + 复眼。
  ctx.beginPath();
  ctx.arc(px(0), py(-116), 16.5 * k, 0, TAU);
  ctx.fillStyle = css(bodyColor(body, 0, -116));
  ctx.fill();
  ctx.strokeStyle = rgbaC(bodyHi, 0.28);
  ctx.lineWidth = Math.max(0.7, size * 0.007);
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(px(side * 8.6), py(-113), 6.6 * k, 7 * k, 0, 0, TAU);
    ctx.fillStyle = css(eye);
    ctx.fill();
    ctx.strokeStyle = rgbaC(bodyHi, 0.35);
    ctx.lineWidth = Math.max(0.5, size * 0.005);
    ctx.stroke();
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgbaC(mix(antTip, [255, 255, 255], 0.45), 0.9);
    ctx.beginPath();
    ctx.arc(px(side * 7.6), py(-115.6), Math.max(0.8, 2.0 * k), 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 触角：二次贝塞尔细线 + 发光末端；颜色支持单色 / 根→尖渐变。
  const antStyle = ant.mode === 1
    ? (() => {
      const g = ctx.createLinearGradient(...mapL(4, -126), ...mapL(27, -178));
      g.addColorStop(0, css(antBase));
      g.addColorStop(0.5, css(antMid));
      g.addColorStop(1, css(antTip));
      return g;
    })()
    : css(antBase);
  for (const side of [-1, 1]) {
    const p0 = [side * 4, -126];
    const p1 = [side * 9, -153];
    const p2 = [side * 27, -178];
    const traceAnt = () => {
      ctx.beginPath();
      for (let i = 0; i <= 12; i += 1) {
        const s = i / 12;
        const m = 1 - s;
        const lx = m * m * p0[0] + 2 * m * s * p1[0] + s * s * p2[0];
        const ly = m * m * p0[1] + 2 * m * s * p1[1] + s * s * p2[1];
        const [sx, sy] = mapL(lx, ly);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
    };
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // 深色底描边让触角在亮翼膜上也能读清。
    ctx.strokeStyle = rgbaC(antDark, 0.60);
    ctx.lineWidth = Math.max(1.8, size * 0.019);
    traceAnt();
    ctx.stroke();
    ctx.strokeStyle = antStyle;
    ctx.globalAlpha = baseAlpha * 0.96;
    ctx.lineWidth = Math.max(1, size * 0.013);
    ctx.shadowColor = rgbaC(glowBase, 0.82);
    ctx.shadowBlur = Math.max(2, size * 0.075);
    traceAnt();
    ctx.stroke();
    ctx.globalAlpha = baseAlpha;
    ctx.fillStyle = rgbaC(mix(antTip, [255, 255, 255], 0.45), 0.95);
    const [tx, ty] = mapL(p2[0], p2[1]);
    ctx.beginPath();
    ctx.arc(tx, ty, Math.max(1.0, 3.3 * k), 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.globalAlpha = baseAlpha;
}

/* ---- 96 颗共享粒子池（与固件 butterfly_live.cpp 同一模型） ----
   下扑阶段按密度生成，随后按屏幕坐标积分、衰减；运行期只用固定 96 格池。 */
const BFLY_POOL_MAX = 96;
const bflyPool = [];
let bflyPoolLastTT = -1e9;
let bflyPoolDt = 0;
const bflyOwnerMap = new WeakMap();
let bflyOwnerSeq = 1;
const bflyEmitAcc = new Map();
const bflyWingNext = new Map();

export function resetButterflyRuntime() {
  bflyPool.length = 0;
  bflyPoolLastTT = -1e9;
  bflyPoolDt = 0;
  bflyEmitAcc.clear();
  bflyWingNext.clear();
}

/** 调试 / 测试用：查看共享粒子池状态。 */
export function butterflyPoolDebug() {
  return {
    count: bflyPool.length,
    owners: [...new Set(bflyPool.map((q) => q.owner))],
    lastTT: bflyPoolLastTT,
    dt: bflyPoolDt,
    emit: [...bflyEmitAcc.entries()],
  };
}

/* ---- 通用 FX 池接口：供 AI 创意生成的矢量元素 / 自定义元素共用同一个 96 池 ---- */
export function fxPoolUseFrame(tt) {
  return poolUseFrame(Number(tt) || 0);
}
export function fxPoolEmit(owner, rate, dt, emitting) {
  return poolEmit(owner, rate, dt, emitting);
}
export function fxPoolClearOwner(owner) {
  poolClearOwner(owner);
}
export function fxPoolSpawn(owner, x, y, vx, vy, life, size, grav, r, g, b, ph) {
  if (bflyPool.length >= BFLY_POOL_MAX) bflyPool.shift();
  bflyPool.push({
    owner,
    x,
    y,
    vx,
    vy,
    age: 0,
    life,
    size,
    grav,
    r: clamp(r, 0, 1),
    g: clamp(g, 0, 1),
    b: clamp(b, 0, 1),
    ph,
  });
}
export function fxPoolDraw(ctx, owner, glow) {
  poolDraw(ctx, owner, glow);
}

const bflyCanvasOwners = new WeakMap();
let bflyCanvasSeq = 1;

function bflyOwnerFor(el) {
  if (!el || typeof el !== 'object') return 0;
  let owner = bflyOwnerMap.get(el);
  if (owner === undefined) {
    owner = bflyOwnerSeq++;
    bflyOwnerMap.set(el, owner);
  }
  return owner;
}

/* 浏览器预览里同一元素每帧可能被重新解析成新对象；按「画布 + 元素槽位」分配
   稳定 owner，多个画布预览同一元素时也互不串粒子。 */
function bflyOwnerForDraw(ctx, slot, el) {
  const canvas = ctx && ctx.canvas;
  if (!canvas || typeof canvas !== 'object') return bflyOwnerFor(el);
  let map = bflyCanvasOwners.get(canvas);
  if (!map) {
    map = new Map();
    bflyCanvasOwners.set(canvas, map);
  }
  let key;
  if (Number.isInteger(slot)) {
    key = `slot:${slot}`;
  } else if (el && typeof el === 'object') {
    const parts = Object.keys(el)
      .filter((name) => name.startsWith('bfly') || ['x', 'y', 'size', 'phase'].includes(name))
      .sort()
      .map((name) => `${name}=${el[name]}`);
    key = `sig:${parts.join(';')}`;
  } else {
    key = 'slot:0';
  }
  let owner = map.get(key);
  if (owner === undefined) {
    owner = bflyCanvasSeq++;
    map.set(key, owner);
  }
  return owner;
}

function poolUseFrame(tt) {
  if (!Number.isFinite(tt)) tt = 0;
  const diff = tt - bflyPoolLastTT;
  if (diff < -0.001 || diff > 0.5) {
    bflyPool.length = 0;
    bflyEmitAcc.clear();
    bflyPoolLastTT = tt;
    bflyPoolDt = 0;
    return 0;
  }
  if (diff > 0.0001) {
    bflyPoolDt = Math.min(0.1, diff);
    bflyPoolLastTT = tt;
    const dt = bflyPoolDt;
    const drag = Math.exp(-1.1 * dt);
    for (let i = 0; i < bflyPool.length; i += 1) {
      const q = bflyPool[i];
      q.age += dt;
      if (q.age >= q.life) {
        bflyPool[i] = bflyPool[bflyPool.length - 1];
        bflyPool.pop();
        i -= 1;
        continue;
      }
      q.vx *= drag;
      q.vy = q.vy * drag - q.grav * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
  }
  return bflyPoolDt;
}

function poolEmit(owner, rate, dt, emitting) {
  if (!emitting || rate <= 0) {
    bflyEmitAcc.set(owner, 0);
    return 0;
  }
  if (dt <= 0) return 0;
  let acc = (bflyEmitAcc.get(owner) || 0) + rate * dt;
  let count = 0;
  while (acc >= 1 && count < 8) {
    acc -= 1;
    count += 1;
  }
  bflyEmitAcc.set(owner, Math.min(acc, 8));
  return count;
}

function poolNextWing(owner) {
  const w = (bflyWingNext.get(owner) || 0) & 3;
  bflyWingNext.set(owner, w + 1);
  return w;
}

function poolClearOwner(owner) {
  for (let i = bflyPool.length - 1; i >= 0; i -= 1) {
    if (bflyPool[i].owner !== owner) continue;
    bflyPool[i] = bflyPool[bflyPool.length - 1];
    bflyPool.pop();
  }
  bflyEmitAcc.set(owner, 0);
}

function poolDraw(ctx, owner, glow) {
  if (!bflyPool.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 1;
  for (const q of bflyPool) {
    if (q.owner !== owner) continue;
    const k = 1 - q.age / q.life;
    if (k <= 0) continue;
    const tw = 0.78 + 0.22 * Math.sin(q.ph + q.age * 16);
    const a = k * k * tw * glow;
    if (a <= 0.003) continue;
    const rad = Math.max(0.5, q.size * (0.75 + 0.45 * k));
    const H = rad * 2.6;
    const c = [Math.round(q.r * 255), Math.round(q.g * 255), Math.round(q.b * 255)];
    const grad = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, H);
    grad.addColorStop(0, rgbaC(c, Math.min(1, a * 0.58)));
    grad.addColorStop(0.24, rgbaC(c, Math.min(1, a * 0.30)));
    grad.addColorStop(0.55, rgbaC(c, Math.min(1, a * 0.10)));
    grad.addColorStop(1, rgbaC(c, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(q.x, q.y, H, 0, TAU);
    ctx.fill();
    ctx.fillStyle = rgbaC(mix(c, [255, 255, 255], 0.36), Math.min(1, a * 0.95));
    ctx.beginPath();
    ctx.arc(q.x, q.y, rad, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function tiltPoint(px, py, env) {
  const dx = px - env.x;
  const dy = py - env.y;
  const rx = dx * env.cosR - dy * env.sinR;
  let ry = dx * env.sinR + dy * env.cosR;
  ry *= env.cosP;
  let ox = env.x + rx;
  const oy = env.y + ry + env.bob;
  if (env.mirror < 0) ox = 2 * env.x - ox;
  return [ox, oy];
}

function poolSpawn(ctx, env, owner, settings, wingIndex, flap) {
  const wing = WINGS[wingIndex & 3];
  const meta = KINDS[wing.kind];
  const part = settings.parts[wing.kind === 0 ? 'fore' : 'hind'];
  const u = 0.55 + 0.45 * Math.random();
  const idx = clamp(Math.round(u * N), 0, N);
  const upper = Math.random() < 0.5;
  const envV = upper ? meta.up[idx] : meta.dn[idx];
  const v = (upper ? 1 : -1) * envV * 0.93;
  const tv = clamp((v + meta.dn[idx]) / Math.max(0.001, meta.up[idx] + meta.dn[idx]), 0, 1);
  const map = wingMapper(meta, wing, flap, env.lift, env.k, env.x, env.y);
  const [ux, uy] = map(u, v);
  const [sx, sy] = tiltPoint(ux, uy, env);
  const color = wingColor(part, u, tv);
  const r = Math.min(1, (color[0] / 255) * 1.15 + 0.04);
  const g = Math.min(1, (color[1] / 255) * 1.15 + 0.04);
  const b = Math.min(1, (color[2] / 255) * 1.15 + 0.04);
  const dx = sx - env.x;
  const dy = sy - env.y;
  const dl = Math.max(0.001, Math.hypot(dx, dy));
  const spd = settings.partSpeed * env.k * (0.55 + 0.55 * Math.random());
  const vx = (dx / dl) * spd * 0.85 + (Math.random() - 0.5) * spd * 0.45;
  const vy = (dy / dl) * spd * 0.85 - spd * 0.30 + (Math.random() - 0.5) * spd * 0.45;
  const life = settings.partLife * (0.75 + 0.5 * Math.random());
  const size = settings.partSize * env.k * (0.7 + 0.6 * Math.random());
  bflyPool.push({
    owner,
    x: sx,
    y: sy,
    vx,
    vy,
    age: 0,
    life,
    size,
    grav: 10 * env.k,
    r,
    g,
    b,
    ph: Math.random() * TAU,
  });
  if (bflyPool.length > BFLY_POOL_MAX) bflyPool.shift();
}

export function draw(ctx, { x, y, size, alpha, tt, sp, phase, el, live, slot }) {
  const s = Math.max(8, Number(size) || 44);
  const k = s / 180;
  const speed = Math.max(0.05, Number(sp) || 1);
  const rawTT = Number(tt) || 0;
  const t = rawTT * speed + (Number(phase) || 0) * 0.35;
  const baseAlpha = clamp(Number(alpha ?? 1), 0, 1);
  if (baseAlpha <= 0) return;
  const settings = readSettings(el);
  const br = 0.5 - 0.5 * Math.cos(TAU * t / settings.breathS);
  const brightK = clamp(settings.bright / 255, 0.15, 1);
  const level = clamp(baseAlpha * brightK * (0.78 + 0.34 * br), 0, 1);
  const cx = Number(x) || 0;
  const cy = Number(y) || 0;

  const liveState = live && typeof live === 'object' ? live : {};
  const burstIntegral = Number.isFinite(Number(liveState.burstIntegral)) ? Number(liveState.burstIntegral) : 0;
  const flapTime = t + 1.6 * burstIntegral;
  const flapAngle = TAU * settings.flapHz * flapTime;
  const flap = 0.55 + 0.42 * Math.sin(flapAngle) + 0.10 * (br - 0.5);
  const flapH = flap - 0.16;
  const lift = 13 * Math.sin(flap);

  // 真实 IMU 由 live 传入；没有设备输入时用参考工程的慢速合成摆动。
  const roll = Number.isFinite(Number(liveState.roll)) ? Number(liveState.roll) : 0.12 * Math.sin(t * 0.23 + 1.0);
  const pitch = Number.isFinite(Number(liveState.pitch)) ? Number(liveState.pitch) : 0.10 * Math.sin(t * 0.37);
  const env = {
    x: cx,
    y: cy,
    k,
    cosR: Math.cos(roll),
    sinR: Math.sin(roll),
    cosP: Math.cos(pitch),
    bob: (Math.sin(flapAngle + 1.1) * 3 + Math.sin(t * 0.43) * 5) * k,
    mirror: Number(liveState.mirror) === -1 ? -1 : 1,
    lift,
  };
  const haloOverride = liveState.haloOverride === 0 || liveState.haloOverride === 1 ? Number(liveState.haloOverride) : null;
  if (haloOverride !== null) settings.halo = haloOverride === 1;
  const owner = Number.isInteger(liveState.owner) ? liveState.owner : bflyOwnerForDraw(ctx, slot, el);

  // 粒子池推进 + 下扑发射（粒子颜色取对应翼膜渐变；生成后存屏幕坐标）。
  const pdt = poolUseFrame(rawTT);
  if (!settings.particles) {
    poolClearOwner(owner);
  } else if (pdt > 0) {
    const down = Math.cos(flapAngle) < -0.05;
    const spawnCount = poolEmit(owner, settings.partRate, pdt, down);
    for (let i = 0; i < spawnCount; i += 1) {
      const wi = poolNextWing(owner);
      poolSpawn(ctx, env, owner, settings, wi, WINGS[wi & 3].kind === 0 ? flap : flapH);
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 姿态变换：输出端水平镜像 → 滚转 → 俯仰压缩 → bob；与参考工程 T 矩阵同序。
  ctx.save();
  if (env.mirror < 0) {
    ctx.translate(cx, 0);
    ctx.scale(-1, 1);
    ctx.translate(-cx, 0);
  }
  ctx.translate(cx, cy + env.bob);
  ctx.rotate(roll);
  ctx.scale(1, env.cosP);
  ctx.translate(-cx, -cy);

  for (const wing of WINGS) {
    drawWing(ctx, {
      x: cx,
      y: cy,
      k,
      size: s,
      meta: KINDS[wing.kind],
      wing,
      flap: wing.kind === 0 ? flap : flapH,
      lift,
      settings,
      level,
      br,
    });
  }
  ctx.globalCompositeOperation = 'source-over';
  drawBody(ctx, {
    x: cx,
    y: cy,
    k,
    size: s,
    settings,
    baseAlpha,
  });
  ctx.restore();

  // 粒子在屏幕坐标系绘制，不随倾斜 / 镜像再次变换。
  ctx.globalCompositeOperation = 'source-over';
  poolDraw(ctx, owner, settings.partGlow);
  ctx.restore();
}
