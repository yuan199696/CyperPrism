/**
 * DIY 元素工坊：
 * - 手绘 / 拖拽生成受限矢量元素
 * - 保存可编辑 AST
 * - 生成独立 JS / C++ 源码、运行时契约和 .CPE
 * - 可直接交给现有 CPE 导入流程
 *
 * 不依赖第三方编辑器库，方便离线运行；后续可以替换为 Fabric.js 编辑器外观。
 */
import * as fabric from '../vendor/fabric.mjs';
import { createZip, downloadBlob } from './element-package.js';
import { createElementUid, validElementUidForCategory } from './element-uid.js';
import { appendRuntimeContract } from './element-runtime.js';

const SIZE = 320;
const ELEMENT_KIND = 990;
const MOTION_OPTIONS = [
  { value: 'none', label: '静止' },
  { value: 'float', label: '上下漂浮' },
  { value: 'bob', label: '缓慢游移' },
  { value: 'pulse', label: '呼吸缩放' },
  { value: 'rotate', label: '轻微旋转' },
];
const TIMELINE_EASINGS = [
  { value: 'linear', label: '线性' },
  { value: 'in', label: '渐入' },
  { value: 'out', label: '渐出' },
  { value: 'inout', label: '缓入缓出' },
];
const UID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function randomSuffix(length = 16) {
  let value = '';
  for (let i = 0; i < length; i += 1) value += UID_ALPHABET[Math.floor(Math.random() * UID_ALPHABET.length)];
  return value;
}

function stableHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < String(text).length; i += 1) {
    hash ^= String(text).charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function slugify(value) {
  const base = String(value || 'element')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || 'element';
}

function normalizeHex(value, fallback = '#26F7FF') {
  const text = String(value || '').replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(text)) return `#${text.toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(text)) return `#${text.split('').map((ch) => ch + ch).join('').toUpperCase()}`;
  return fallback;
}

function defaultTimeline() {
  return {
    enabled: false,
    duration: 4,
    loop: true,
    keyframes: [
      { t: 0, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'linear' },
      { t: 1, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'linear' },
    ],
  };
}

function normalizeTimeline(value) {
  const base = defaultTimeline();
  if (!value || typeof value !== 'object') return base;
  const keyframes = Array.isArray(value.keyframes) && value.keyframes.length >= 2
    ? value.keyframes.map((frame) => ({
      t: clamp(Number(frame?.t) || 0, 0, 1),
      x: Number(frame?.x) || 0,
      y: Number(frame?.y) || 0,
      scale: Number.isFinite(Number(frame?.scale)) ? Number(frame.scale) : 1,
      rotate: Number(frame?.rotate) || 0,
      opacity: clamp(Number(frame?.opacity ?? 1), 0, 1),
      easing: ['linear', 'in', 'out', 'inout'].includes(frame?.easing) ? frame.easing : 'linear',
    })).sort((a, b) => a.t - b.t)
    : base.keyframes;
  return {
    enabled: Boolean(value.enabled),
    duration: clamp(Number(value.duration) || 4, 0.2, 30),
    loop: value.loop !== false,
    keyframes,
  };
}

function blankAst() {
  return {
    format: 'CyberPrism DIY Element',
    version: 1,
    width: SIZE,
    height: SIZE,
    name: '我的手绘元素',
    categoryPath: ['共创', '手绘'],
    motion: { type: 'float', amplitude: 5, speed: 1 },
    timeline: defaultTimeline(),
    rasterStatic: false,
    layers: [],
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function pathBounds(points) {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const [x, y] of points || []) {
    x1 = Math.min(x1, x); y1 = Math.min(y1, y);
    x2 = Math.max(x2, x); y2 = Math.max(y2, y);
  }
  if (!Number.isFinite(x1)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function boundsHit(bounds, x, y, pad = 7) {
  return x >= bounds.x - pad && x <= bounds.x + bounds.w + pad
    && y >= bounds.y - pad && y <= bounds.y + bounds.h + pad;
}

function createLayer(points, style = {}, extra = {}) {
  return {
    id: `L${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    type: 'path',
    points: points.map(([x, y]) => [Math.round(x), Math.round(y)]),
    closed: Boolean(extra.closed),
    stroke: normalizeHex(style.stroke, '#26F7FF'),
    fill: style.fill ? normalizeHex(style.fill, '#FF2D95') : '',
    width: clamp(Number(style.width) || 2, 1, 8),
    opacity: clamp(Number(style.opacity ?? 1), 0.05, 1),
  };
}

/** 兼容旧版元素工坊工程（旧颜色角色）。 */
function normalizeLayer(layer, legacyColors = {}) {
  if (!layer || typeof layer !== 'object') return null;
  const resolve = (role, custom) => {
    if (role === 'none') return '';
    if (role === 'custom') return normalizeHex(custom, '#26F7FF');
    if (role === 'b') return normalizeHex(legacyColors.b, '#FF2D95');
    if (role === 'a') return normalizeHex(legacyColors.a, '#26F7FF');
    return '';
  };
  const stroke = layer.strokeRole
    ? resolve(layer.strokeRole, layer.stroke)
    : normalizeHex(layer.stroke, '#26F7FF');
  let fill = '';
  if (layer.fillRole) fill = resolve(layer.fillRole, layer.fill);
  else if (layer.fill) fill = normalizeHex(layer.fill, '#FF2D95');
  return {
    ...layer,
    stroke,
    fill,
    strokeRole: undefined,
    fillRole: undefined,
  };
}

function rectPoints(x1, y1, x2, y2) {
  return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
}

function ellipsePoints(x1, y1, x2, y2) {
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const rx = Math.abs(x2 - x1) / 2;
  const ry = Math.abs(y2 - y1) / 2;
  const count = 56;
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const a = (Math.PI * 2 * i) / count;
    points.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return points;
}

function simplifyPoints(points, tolerance = 1.4) {
  if (!points || points.length <= 4) return points || [];
  const sq = tolerance * tolerance;
  const distSq = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const distToSegmentSq = (p, a, b) => {
    let x = a[0];
    let y = a[1];
    let dx = b[0] - x;
    let dy = b[1] - y;
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
      if (t > 1) { x = b[0]; y = b[1]; }
      else if (t > 0) { x += dx * t; y += dy * t; }
    }
    return (p[0] - x) ** 2 + (p[1] - y) ** 2;
  };
  const rdp = (list) => {
    let maxDist = 0;
    let index = 0;
    for (let i = 1; i < list.length - 1; i += 1) {
      const d = distToSegmentSq(list[i], list[0], list[list.length - 1]);
      if (d > maxDist) { maxDist = d; index = i; }
    }
    if (maxDist > sq) {
      const left = rdp(list.slice(0, index + 1));
      const right = rdp(list.slice(index));
      return left.slice(0, -1).concat(right);
    }
    return [list[0], list[list.length - 1]];
  };
  return rdp(points);
}

function drawPath(ctx, layer, colors, alpha = 1) {
  const points = layer.points || [];
  if (points.length < 2) return;
  const stroke = layer.strokeRole === 'none' ? null : (
    layer.strokeRole === 'custom' ? layer.stroke : (layer.strokeRole === 'b' ? colors.b : colors.a)
  );
  const fill = layer.fillRole === 'none' ? null : (
    layer.fillRole === 'custom' ? layer.fill : (layer.fillRole === 'b' ? colors.b : colors.a)
  );
  ctx.save();
  ctx.globalAlpha = (Number(layer.opacity ?? 1)) * alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (layer.closed) ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && Number(layer.width) > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Number(layer.width) || 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawStudioCanvas(ctx, ast, selectedIndex = -1, draft = null) {
  ctx.clearRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#04070c';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.save();
  ctx.strokeStyle = 'rgba(38,247,255,0.07)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i += 1) {
    const p = (SIZE / 8) * i;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, SIZE); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(SIZE, p); ctx.stroke();
  }
  ctx.restore();
  const colors = { a: normalizeHex(ast.colors?.a), b: normalizeHex(ast.colors?.b) };
  for (const layer of ast.layers || []) drawPath(ctx, layer, colors);
  if (draft) drawPath(ctx, draft, colors, 0.82);
  if (selectedIndex >= 0 && ast.layers?.[selectedIndex]) {
    const b = pathBounds(ast.layers[selectedIndex].points);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(38,247,255,0.9)';
    ctx.strokeRect(Math.round(b.x - 4) + 0.5, Math.round(b.y - 4) + 0.5, Math.round(b.w + 8), Math.round(b.h + 8));
    ctx.restore();
  }
}

function hexToRgb(hex) {
  const text = normalizeHex(hex).replace('#', '');
  return [parseInt(text.slice(0, 2), 16), parseInt(text.slice(2, 4), 16), parseInt(text.slice(4, 6), 16)];
}

function fxBoundsOf(ast) {
  const w = Math.max(1, Number(ast.width) || 320);
  const h = Math.max(1, Number(ast.height) || 320);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const layer of ast.layers || []) {
    for (const point of layer.points || []) {
      if (!Array.isArray(point) || point.length < 2) continue;
      minX = Math.min(minX, Number(point[0]) || 0);
      maxX = Math.max(maxX, Number(point[0]) || 0);
      minY = Math.min(minY, Number(point[1]) || 0);
      maxY = Math.max(maxY, Number(point[1]) || 0);
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = w * 0.3; maxX = w * 0.7; minY = h * 0.3; maxY = h * 0.7;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = Math.max(8, (maxX - minX) / 2);
  const ry = Math.max(8, (maxY - minY) / 2);
  return { minX, maxX, minY, maxY, cx, cy, rx, ry };
}

/** 与 C++ 端共用的粒子 owner 常量（JS 预览通常会被 options.fxOwner 覆盖）。 */
function fxOwnerOfHash(hash) {
  const n = parseInt(String(hash || '0').slice(0, 5), 16);
  return (Number.isFinite(n) ? n : 1) + 1;
}

function fxParticleColors(particles, fallback) {
  const list = Array.isArray(particles?.colors) && particles.colors.length ? particles.colors : [fallback || '#FFC14D'];
  return list.slice(0, 3).map((color) => {
    const rgb = hexToRgb(color);
    return { r: +(rgb[0] / 255).toFixed(4), g: +(rgb[1] / 255).toFixed(4), b: +(rgb[2] / 255).toFixed(4) };
  });
}

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

function roleColor(role, custom, a, b) {
  if (role === 'a') return a;
  if (role === 'b') return b;
  if (role === 'custom') return custom;
  return null;
}

function generatedJs(ast, meta, contract) {
  const astJson = JSON.stringify(ast, null, 2);
  const fxGlow = ast.glow || { enabled: false, radius: 8, color: '#26F7FF', strength: 0.6 };
  const fxParticles = ast.particles || { enabled: false, mode: 'aura', rate: 7, life: 1.4, size: 2.2, speed: 18, glow: 1.0, colors: ['#FFC14D', '#FFFFFF'] };
  const fxInteraction = ast.interaction || { tilt: 0, shake: false, shortPress: 'none', longPress: 'none' };
  const fxBounds = fxBoundsOf(ast);
  const fxOwner = fxOwnerOfHash(meta.hash);
  const fxColors = fxParticleColors(fxParticles, fxGlow.color);
  const poolImport = fxParticles.enabled
    ? "import { fxPoolUseFrame, fxPoolEmit, fxPoolSpawn, fxPoolDraw } from '../../../creatures/butterfly.js';\n"
    : '';
  const source = `/**
 * ${meta.name} — 由 ${meta.generator || 'CyberPrism 元素工坊'} 生成
 * 纯 Canvas2D，无第三方依赖。
 */
${poolImport}export const meta = ${JSON.stringify({
    kind: ELEMENT_KIND,
    style: 0,
    species: 0,
    id: meta.slug,
    uid: meta.uid,
    label: meta.name,
    group: meta.group || '手绘',
    hint: meta.hint || '元素工坊手绘元素',
  }, null, 2)};

const AST = ${astJson};
const DESIGN_W = Math.max(1, Number(AST.width) || 320);
const DESIGN_H = Math.max(1, Number(AST.height) || 320);
const DESIGN_SCALE = 320 / Math.max(DESIGN_W, DESIGN_H);
const GLOW = ${JSON.stringify(fxGlow)};
const PARTICLES = ${JSON.stringify(fxParticles)};
const INTERACTION = ${JSON.stringify(fxInteraction)};
const FX_OWNER = ${fxOwner};
const FX_BOUNDS = ${JSON.stringify(fxBounds)};
const FX_COLORS = ${JSON.stringify(fxColors)};
const TWO_PI = Math.PI * 2;

function rgbaHex(hex, alpha) {
  const s = String(hex || '#26F7FF').replace('#', '');
  if (s.length !== 6) return 'rgba(38,247,255,' + alpha + ')';
  return 'rgba(' + parseInt(s.slice(0, 2), 16) + ',' + parseInt(s.slice(2, 4), 16) + ',' + parseInt(s.slice(4, 6), 16) + ',' + alpha + ')';
}

function drawPath(ctx, layer, alpha) {
  const points = layer.points || [];
  if (points.length < 2) return;
  const stroke = layer.stroke ? layer.stroke : null;
  const fill = layer.fill ? layer.fill : null;
  ctx.save();
  ctx.globalAlpha = Number(layer.opacity ?? 1) * alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (layer.closed) ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Number(layer.width) || 1; ctx.stroke(); }
  ctx.restore();
}

function easeT(t, mode) {
  t = Math.max(0, Math.min(1, t));
  if (mode === 'in') return t * t;
  if (mode === 'out') return t * (2 - t);
  if (mode === 'inout') return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
  return t;
}

function timelineAt(time) {
  const tl = AST.timeline;
  const neutral = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };
  if (!tl || !tl.enabled) return neutral;
  const frames = Array.isArray(tl.keyframes) ? tl.keyframes : [];
  if (frames.length < 2) return neutral;
  const duration = Math.max(0.2, Number(tl.duration) || 4);
  const cycle = tl.loop === false ? Math.min(time, duration) : ((time % duration) + duration) % duration;
  const u = Math.max(0, Math.min(1, cycle / duration));
  let index = 0;
  for (let i = 1; i < frames.length; i += 1) {
    if (u >= (Number(frames[i].t) || 0)) index = i;
  }
  const from = frames[index];
  const to = frames[Math.min(frames.length - 1, index + 1)];
  const t0 = Math.max(0, Math.min(1, Number(from.t) || 0));
  const t1 = Math.max(0, Math.min(1, Number(to.t) || 0));
  const raw = t1 > t0 ? (u - t0) / (t1 - t0) : 0;
  const f = easeT(raw, to.easing || 'linear');
  const lerp = (a, b) => a + (b - a) * f;
  return {
    x: lerp(Number(from.x) || 0, Number(to.x) || 0),
    y: lerp(Number(from.y) || 0, Number(to.y) || 0),
    scale: lerp(Number(from.scale) || 1, Number(to.scale) || 1),
    rotate: lerp(Number(from.rotate) || 0, Number(to.rotate) || 0),
    opacity: Math.max(0, Math.min(1, lerp(Number(from.opacity) ?? 1, Number(to.opacity) ?? 1))),
  };
}

export function draw(ctx, options = {}) {
  const x = Number(options.x ?? 160);
  const y = Number(options.y ?? 160);
  const size = Math.max(10, Number(options.size) || 44);
  const speed = Math.max(0.05, Number(options.speed) || 1);
  const phase = Number(options.phase) || 0;
  const tt = Number(options.tt) || 0;
  const alpha = Math.max(0, Math.min(1, Number(options.alpha ?? 1)));
  const motion = AST.motion || { type: 'none', amplitude: 0, speed: 1 };
  const fxGlow = GLOW;
  const fxParticles = PARTICLES;
  const fxInteraction = INTERACTION;
  const fxOwner = Number.isFinite(Number(options.fxOwner)) ? Number(options.fxOwner) : FX_OWNER;
  const fxBurst = Number.isFinite(Number(options.burstIntegral)) ? Number(options.burstIntegral) : 0;
  const time = tt * speed + phase + (fxInteraction.shake ? 1.6 * fxBurst : 0);
  const amp = Number(motion.amplitude) || 0;
  let ox = 0, oy = 0, pulse = 1, rot = 0;
  if (motion.type === 'float') oy = Math.sin(time) * amp;
  else if (motion.type === 'bob') { ox = Math.sin(time) * amp; oy = Math.cos(time * 0.7) * amp * 0.6; }
  else if (motion.type === 'pulse') pulse = 1 + Math.sin(time) * amp / 100;
  else if (motion.type === 'rotate') rot = Math.sin(time) * amp * Math.PI / 180;
  const tl = timelineAt(time);
  const logicalScale = size / 44;
  const scale = logicalScale * DESIGN_SCALE;
  const fxGlowOn = Boolean(fxGlow && fxGlow.enabled) && options.glowEnabled !== false;
  const tiltW = Number(fxInteraction.tilt) || 0;
  const tiltRoll = tiltW ? 0.12 * Math.sin(time * 0.23 + 1.0) * tiltW : 0;
  const tiltPitch = tiltW ? 0.10 * Math.sin(time * 0.37) * tiltW : 0;

  // 96 颗共享粒子池：stateful 发射 / 积分 / 淡出；粒子生成后存屏幕坐标，不随倾斜。
  if (fxParticles && fxParticles.enabled) {
    const fxDt = typeof fxPoolUseFrame === 'function' ? fxPoolUseFrame(tt) : 0;
    const fxCount = fxDt > 0 ? fxPoolEmit(fxOwner, fxParticles.rate, fxDt, true) : 0;
    const B = FX_BOUNDS;
    for (let i = 0; i < fxCount; i += 1) {
      let px, py, vxDir, vyDir;
      const mode = fxParticles.mode;
      if (mode === 'rise') {
        px = B.minX + Math.random() * Math.max(1, B.maxX - B.minX);
        py = B.maxY - Math.random() * Math.min(18, Math.max(4, B.maxY - B.minY));
        vxDir = (Math.random() - 0.5) * 0.5; vyDir = -1;
      } else if (mode === 'orbit') {
        const a = Math.random() * TWO_PI;
        px = B.cx + Math.cos(a) * B.rx * 0.78; py = B.cy + Math.sin(a) * B.ry * 0.78;
        vxDir = -Math.sin(a); vyDir = Math.cos(a) * 0.6;
      } else if (mode === 'spark') {
        const a = Math.random() * TWO_PI; const f = 0.68 + Math.random() * 0.36;
        px = B.cx + Math.cos(a) * B.rx * f; py = B.cy + Math.sin(a) * B.ry * f;
        vxDir = Math.cos(a); vyDir = Math.sin(a);
      } else {
        const a = Math.random() * TWO_PI;
        px = B.cx + Math.cos(a) * B.rx * 1.06; py = B.cy + Math.sin(a) * B.ry * 1.06;
        vxDir = Math.cos(a); vyDir = Math.sin(a);
      }
      const sp = fxParticles.speed * (0.55 + Math.random() * 0.65) * scale;
      const sx = x + (px - DESIGN_W / 2) * scale;
      const sy = y + (py - DESIGN_H / 2) * scale;
      const cc = FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)] || FX_COLORS[0];
      const life = fxParticles.life * (0.75 + Math.random() * 0.5);
      const psize = fxParticles.size * (0.7 + Math.random() * 0.6) * scale;
      const grav = (mode === 'rise' ? 2.0 : 6.0) * scale;
      fxPoolSpawn(fxOwner, sx, sy, vxDir * sp, vyDir * sp, life, Math.max(0.6, psize), grav, cc.r, cc.g, cc.b, Math.random() * TWO_PI);
    }
  }

  ctx.save();
  ctx.translate(x + ox * logicalScale + tl.x, y + oy * logicalScale + tl.y);
  if (tiltRoll || tiltPitch) {
    ctx.rotate(tiltRoll);
    ctx.scale(1, Math.cos(tiltPitch));
  }
  ctx.scale(scale * pulse * tl.scale, scale * pulse * tl.scale);
  const totalRot = rot + tl.rotate * Math.PI / 180;
  if (totalRot) ctx.rotate(totalRot);
  ctx.translate(-DESIGN_W / 2, -DESIGN_H / 2);
  if (fxGlowOn) {
    ctx.save();
    ctx.shadowColor = rgbaHex(fxGlow.color, Math.max(0.25, Math.min(1, fxGlow.strength)));
    ctx.shadowBlur = Math.max(1, fxGlow.radius * scale);
    for (const layer of AST.layers || []) drawPath(ctx, layer, alpha * tl.opacity);
    ctx.restore();
  }
  for (const layer of AST.layers || []) drawPath(ctx, layer, alpha * tl.opacity);
  ctx.restore();
  if (fxParticles && fxParticles.enabled) fxPoolDraw(ctx, fxOwner, fxParticles.glow);
}

/* __CYBERPRISM_RUNTIME_BEGIN__ */
export const CYBERPRISM_RUNTIME = ${JSON.stringify(contract)};
/* __CYBERPRISM_RUNTIME_END__ */
`;
  return appendRuntimeContract(source, contract);
}

function generatedCpp(ast, meta, contract) {
  const lines = [];
  const designW = Math.max(1, Number(ast.width) || 320);
  const designH = Math.max(1, Number(ast.height) || 320);
  const designMax = Math.max(designW, designH);
  const designScale = 320 / designMax;
  const halfW = designW / 2;
  const halfH = designH / 2;
  const fxGlow = ast.glow || { enabled: false, radius: 8, color: '#26F7FF', strength: 0.6 };
  const fxParticles = ast.particles || { enabled: false, mode: 'aura', rate: 7, life: 1.4, size: 2.2, speed: 18, glow: 1.0, colors: ['#FFC14D', '#FFFFFF'] };
  const fxInteraction = ast.interaction || { tilt: 0, shake: false, shortPress: 'none', longPress: 'none' };
  const fxBounds = fxBoundsOf(ast);
  const fxOwner = fxOwnerOfHash(meta.hash);
  const fxColors = fxParticleColors(fxParticles, fxGlow.color);
  const fxPrefix = `FX_${meta.hash.toUpperCase()}`;
  const fxTilt = Number(fxInteraction.tilt) || 0;
  const fxShortGlow = fxInteraction.shortPress === 'glow';
  const fxLongMirror = fxInteraction.longPress === 'mirror';
  const fxLive = Boolean(fxParticles.enabled || fxGlow.enabled || fxShortGlow || fxLongMirror || fxTilt > 0 || fxInteraction.shake);
  const fxGlowPass = Boolean(fxGlow.enabled || fxShortGlow);
  lines.push('/**');
  lines.push(` * ${meta.name} — 由 ${meta.generator || 'CyberPrism 元素工坊'} 生成的矢量元素。`);
  lines.push(' * 由受限矢量 AST 自动生成，不依赖外部位图。');
  lines.push(' */');
  lines.push('#pragma once');
  lines.push('');
  lines.push('#include <math.h>');
  if (fxLive) lines.push('#include "../../../../butterfly_live.h"');
  lines.push('');
  lines.push(`#define EL_UID_STUDIO_${meta.hash.toUpperCase()} "${meta.uid}"`);
  if (fxParticles.enabled) {
    lines.push(`static const int ${fxPrefix}_OWNER = ${fxOwner};`);
    lines.push(`static const float ${fxPrefix}_COLORS[${fxColors.length}][3] = {`);
    fxColors.forEach((c) => lines.push(`  { ${c.r.toFixed(4)}f, ${c.g.toFixed(4)}f, ${c.b.toFixed(4)}f },`));
    lines.push('};');
  }
  lines.push('');
  const layerArrays = [];
  const layers = (ast.layers || []).map((layer) => normalizeLayer(layer, ast.colors || {})).filter(Boolean);
  layers.forEach((layer, index) => {
    const flat = (layer.points || []).flatMap(([x, y]) => [Math.round(x), Math.round(y)]);
    const name = `STUDIO_${meta.hash.toUpperCase()}_P${index}`;
    layerArrays.push({ name, layer, count: flat.length / 2 });
    lines.push(`static const int16_t ${name}[] = { ${flat.join(', ')} };`);
  });
  lines.push('');
  const tl = ast.timeline;
  const tlEnabled = Boolean(tl?.enabled && Array.isArray(tl.keyframes) && tl.keyframes.length >= 2);
  const tlFrames = tlEnabled
    ? [...tl.keyframes]
      .map((frame) => ({
        t: clamp(Number(frame.t) || 0, 0, 1),
        x: Number(frame.x) || 0,
        y: Number(frame.y) || 0,
        scale: Number.isFinite(Number(frame.scale)) ? Number(frame.scale) : 1,
        rotate: Number(frame.rotate) || 0,
        opacity: clamp(Number(frame.opacity ?? 1), 0, 1),
        easing: frame.easing || 'linear',
      }))
      .sort((a, b) => a.t - b.t)
    : [];
  const easingCode = (easing) => ({ in: 1, out: 2, inout: 3 }[easing] || 0);
  const tlPrefix = `TL_${meta.hash.toUpperCase()}`;
  if (tlEnabled) {
    lines.push(`#define ${tlPrefix}_COUNT ${tlFrames.length}`);
    lines.push(`static const float ${tlPrefix}_T[] = { ${tlFrames.map((frame) => frame.t.toFixed(4)).join(', ')} };`);
    lines.push(`static const float ${tlPrefix}_X[] = { ${tlFrames.map((frame) => frame.x.toFixed(2)).join(', ')} };`);
    lines.push(`static const float ${tlPrefix}_Y[] = { ${tlFrames.map((frame) => frame.y.toFixed(2)).join(', ')} };`);
    lines.push(`static const float ${tlPrefix}_SCALE[] = { ${tlFrames.map((frame) => frame.scale.toFixed(4)).join(', ')} };`);
    lines.push(`static const float ${tlPrefix}_ROT[] = { ${tlFrames.map((frame) => frame.rotate.toFixed(2)).join(', ')} };`);
    lines.push(`static const float ${tlPrefix}_OPACITY[] = { ${tlFrames.map((frame) => frame.opacity.toFixed(4)).join(', ')} };`);
    lines.push(`static const uint8_t ${tlPrefix}_EASE[] = { ${tlFrames.map((frame) => easingCode(frame.easing)).join(', ')} };`);
    lines.push('');
    lines.push(`static float ${tlPrefix}_ease(float t, uint8_t mode) {`);
    lines.push('  t = t < 0 ? 0 : (t > 1 ? 1 : t);');
    lines.push('  if (mode == 1) return t * t;');
    lines.push('  if (mode == 2) return t * (2.0f - t);');
    lines.push('  if (mode == 3) return t < 0.5f ? 2.0f * t * t : -1.0f + (4.0f - 2.0f * t) * t;');
    lines.push('  return t;');
    lines.push('}');
    lines.push(`static void ${tlPrefix}_at(float time, float &tx, float &ty, float &ts, float &tr, float &to) {`);
    lines.push(`  float dur = ${Math.max(0.2, Number(tl.duration) || 4).toFixed(3)}f;`);
    lines.push('  float cycle = fmodf(time, dur);');
    lines.push('  if (cycle < 0) cycle += dur;');
    if (tl.loop === false) lines.push('  if (time >= dur) cycle = dur;');
    lines.push('  float u = cycle / dur;');
    lines.push('  if (u < 0) u = 0;');
    lines.push('  if (u > 1) u = 1;');
    lines.push('  int k = 0;');
    lines.push(`  for (int i = 1; i < ${tlPrefix}_COUNT; i++) if (u >= ${tlPrefix}_T[i]) k = i;`);
    lines.push(`  int n = (k + 1 < ${tlPrefix}_COUNT) ? k + 1 : k;`);
    lines.push(`  float span = ${tlPrefix}_T[n] - ${tlPrefix}_T[k];`);
    lines.push(`  float f = span > 0.0001f ? (u - ${tlPrefix}_T[k]) / span : 0.0f;`);
    lines.push(`  f = ${tlPrefix}_ease(f, ${tlPrefix}_EASE[n]);`);
    lines.push(`  tx = ${tlPrefix}_X[k] + (${tlPrefix}_X[n] - ${tlPrefix}_X[k]) * f;`);
    lines.push(`  ty = ${tlPrefix}_Y[k] + (${tlPrefix}_Y[n] - ${tlPrefix}_Y[k]) * f;`);
    lines.push(`  ts = ${tlPrefix}_SCALE[k] + (${tlPrefix}_SCALE[n] - ${tlPrefix}_SCALE[k]) * f;`);
    lines.push(`  tr = ${tlPrefix}_ROT[k] + (${tlPrefix}_ROT[n] - ${tlPrefix}_ROT[k]) * f;`);
    lines.push(`  to = ${tlPrefix}_OPACITY[k] + (${tlPrefix}_OPACITY[n] - ${tlPrefix}_OPACITY[k]) * f;`);
    lines.push('}');
    lines.push('');
  }
  lines.push(`static void ${contract.cppEntry}(int x, int y, int size, float tt, float speed, float phase) {`);
  lines.push('  if (size < 10) size = 10;');
  lines.push('  if (size > 160) size = 160;');
  lines.push('  float sizeScale = (float)size / 44.0f;');
  if (fxLive) {
    lines.push('  // 设备能力自动接入：IMU 倾斜 / 摇一摇、BOOT 短按辉光 / 长按镜像。');
    lines.push('  float fxRoll = 0.0f, fxPitch = 0.0f;');
    lines.push('  bflyLiveGetTilt(&fxRoll, &fxPitch);');
    if (fxTilt > 0) lines.push(`  fxRoll *= ${fxTilt.toFixed(3)}f; fxPitch *= ${fxTilt.toFixed(3)}f;`);
    else lines.push('  fxRoll = 0.0f; fxPitch = 0.0f;');
    lines.push('  float fxCosR = cosf(fxRoll), fxSinR = sinf(fxRoll), fxCosP = cosf(fxPitch);');
    lines.push(`  int fxMirror = ${fxLongMirror ? 'bflyLiveMirror()' : '1'};`);
    if (fxShortGlow) {
      lines.push('  int fxHaloOv = bflyLiveHaloOverride();');
      lines.push(`  int fxGlowOn = fxHaloOv >= 0 ? (fxHaloOv > 0 ? 1 : 0) : ${fxGlow.enabled ? 1 : 0};`);
      lines.push('  bflyLiveReportHalo(fxGlowOn);');
    } else {
      lines.push(`  int fxGlowOn = ${fxGlow.enabled ? 1 : 0};`);
    }
    if (fxInteraction.shake) lines.push('  float fxBurstI = bflyLiveBurstIntegral();');
  }
  lines.push(`  float time = tt * speed + phase${fxLive && fxInteraction.shake ? ' + 1.6f * fxBurstI' : ''};`);
  lines.push('  float pulse = 1.0f, rot = 0.0f, ox = 0.0f, oy = 0.0f;');
  const motion = ast.motion || { type: 'none', amplitude: 0 };
  const amp = Number(motion.amplitude) || 0;
  if (motion.type === 'float') lines.push(`  oy = sinf(time) * ${amp.toFixed(3)}f;`);
  else if (motion.type === 'bob') {
    lines.push(`  ox = sinf(time) * ${amp.toFixed(3)}f;`);
    lines.push(`  oy = cosf(time * 0.7f) * ${(amp * 0.6).toFixed(3)}f;`);
  } else if (motion.type === 'pulse') lines.push(`  pulse = 1.0f + sinf(time) * ${(amp / 100).toFixed(4)}f;`);
  else if (motion.type === 'rotate') lines.push(`  rot = sinf(time) * ${(amp * 0.0174533).toFixed(5)}f;`);
  lines.push('  float tlX = 0, tlY = 0, tlScale = 1, tlRot = 0, tlOpacity = 1;');
  if (tlEnabled) lines.push(`  ${tlPrefix}_at(time, tlX, tlY, tlScale, tlRot, tlOpacity);`);
  lines.push(`  float renderScale = sizeScale * pulse * tlScale * ${designScale.toFixed(6)}f;`);
  lines.push('  float renderRot = rot + tlRot * 0.0174533f;');
  lines.push('  float cosR = cosf(renderRot), sinR = sinf(renderRot);');
  lines.push('  auto tx = [&](int px, int py, int &outX, int &outY) {');
  lines.push(`    float lx = (px - ${halfW.toFixed(3)}f) * renderScale;`);
  lines.push(`    float ly = (py - ${halfH.toFixed(3)}f) * renderScale;`);
  lines.push('    float dx = lx * cosR - ly * sinR + ox * sizeScale + tlX;');
  lines.push('    float dy = lx * sinR + ly * cosR + oy * sizeScale + tlY;');
  if (fxLive) {
    lines.push('    float trx = dx * fxCosR - dy * fxSinR;');
    lines.push('    float tryp = (dx * fxSinR + dy * fxCosR) * fxCosP;');
    lines.push('    float outXf = x + trx;');
    lines.push('    if (fxMirror < 0) outXf = 2.0f * x - outXf;');
    lines.push('    outX = (int)lroundf(outXf);');
    lines.push('    outY = (int)lroundf(y + tryp);');
  } else {
    lines.push('    outX = x + (int)(dx);');
    lines.push('    outY = y + (int)(dy);');
  }
  lines.push('  };');

  // 辉光：在主体前铺 3 层椭圆光晕；BOOT 短按通过 fxGlowOn 开关。
  if (fxLive && fxGlowPass) {
    const glowRgb = hexToRgb(fxGlow.color);
    const gr = Math.max(6, Math.max(fxBounds.rx, fxBounds.ry) + Number(fxGlow.radius || 8));
    const strength = clamp(Number(fxGlow.strength) || 0.62, 0.15, 1);
    lines.push('  if (fxGlowOn) {');
    lines.push(`    int gcx, gcy; tx(${Math.round(fxBounds.cx)}, ${Math.round(fxBounds.cy)}, gcx, gcy);`);
    lines.push(`    int gr = (int)(${gr.toFixed(2)}f * renderScale); if (gr < 3) gr = 3;`);
    lines.push(`    uint16_t fgC = sceneRGB(${glowRgb.join(', ')});`);
    lines.push(`    sceneCircle(gcx, gcy, gr * 14 / 10, sceneMix(sceneRGB(0, 0, 0), fgC, ${(0.10 * strength).toFixed(3)}f));`);
    lines.push(`    sceneCircle(gcx, gcy, gr, sceneMix(sceneRGB(0, 0, 0), fgC, ${(0.17 * strength).toFixed(3)}f));`);
    lines.push(`    sceneCircle(gcx, gcy, gr * 7 / 10, sceneMix(sceneRGB(0, 0, 0), fgC, ${(0.26 * strength).toFixed(3)}f));`);
    lines.push('  }');
  }
  layerArrays.forEach(({ name, layer, count }, index) => {
    if (count < 2) return;
    const stroke = layer.stroke ? `sceneRGB(${hexToRgb(layer.stroke).join(', ')})` : '0';
    const fill = layer.fill ? `sceneRGB(${hexToRgb(layer.fill).join(', ')})` : '0';
    const opacity = clamp(Number(layer.opacity ?? 1), 0.05, 1);
    const strokePx = Math.max(1, Math.round((Number(layer.width) || 1) * designScale));
    lines.push(`  // 图层 ${index + 1}`);
    lines.push('  {');
    lines.push(`    const float lOpacity = ${opacity.toFixed(3)}f * tlOpacity;`);
    if (fill !== '0' && count >= 3) {
      lines.push(`    uint16_t fillC = ${fill};`);
      lines.push('    if (lOpacity < 0.999f) fillC = sceneMix(fillC, sceneRGB(0, 0, 0), 1.0f - lOpacity);');
      lines.push('    int cxp = 0, cyp = 0;');
      lines.push(`    for (int i = 0; i < ${count}; i++) { cxp += ${name}[i * 2]; cyp += ${name}[i * 2 + 1]; }`);
      lines.push(`    cxp /= ${count}; cyp /= ${count};`);
      lines.push('    int cfx, cfy; tx(cxp, cyp, cfx, cfy);');
      lines.push(`    for (int i = 0; i < ${count}; i++) {`);
      lines.push(`      int j = (i + 1) % ${count};`);
      lines.push(`      int ax, ay, bx, by; tx(${name}[i * 2], ${name}[i * 2 + 1], ax, ay); tx(${name}[j * 2], ${name}[j * 2 + 1], bx, by);`);
      lines.push('      sceneTri(cfx, cfy, ax, ay, bx, by, fillC);');
      lines.push('    }');
    }
    if (stroke !== '0') {
      lines.push(`    uint16_t strokeC = ${stroke};`);
      lines.push('    if (lOpacity < 0.999f) strokeC = sceneMix(strokeC, sceneRGB(0, 0, 0), 1.0f - lOpacity);');
      lines.push(`    for (int i = 1; i < ${count}; i++) {`);
      lines.push(`      int ax, ay, bx, by; tx(${name}[(i - 1) * 2], ${name}[(i - 1) * 2 + 1], ax, ay); tx(${name}[i * 2], ${name}[i * 2 + 1], bx, by);`);
      lines.push(`      for (int w = 0; w < ${strokePx}; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);`);
      lines.push('    }');
      if (layer.closed) {
        lines.push(`    int ax, ay, bx, by; tx(${name}[${(count - 1) * 2}], ${name}[${(count - 1) * 2 + 1}], ax, ay); tx(${name}[0], ${name}[1], bx, by);`);
        lines.push(`    for (int w = 0; w < ${strokePx}; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);`);
      }
    }
    lines.push('  }');
  });

  // 96 颗共享粒子池（owner 专属；与内置蝴蝶共用同一池）。
  if (fxParticles.enabled) {
    const B = fxBounds;
    const mode = fxParticles.mode;
    const colorsName = `${fxPrefix}_COLORS`;
    lines.push('  // 96 颗共享粒子池：按 FX 配置持续发射，生成后存屏幕坐标。');
    lines.push('  float fxDt = bflyPoolUseFrame((float)tt);');
    lines.push(`  int fxN = bflyPoolEmit(${fxPrefix}_OWNER, ${Number(fxParticles.rate).toFixed(2)}f, fxDt, true);`);
    lines.push('  static uint32_t fxs = 0x9E3779B1u;');
    lines.push('  auto fr = [&]() { fxs ^= fxs << 13; fxs ^= fxs >> 17; fxs ^= fxs << 5; return (float)((fxs >> 8) & 0xFFFFu) / 65536.0f; };');
    lines.push('  for (int i = 0; i < fxN; i++) {');
    lines.push('    float px, py, vdx, vdy;');
    if (mode === 'rise') {
      lines.push(`    px = ${B.minX.toFixed(2)}f + fr() * ${Math.max(1, B.maxX - B.minX).toFixed(2)}f;`);
      lines.push(`    py = ${B.maxY.toFixed(2)}f - fr() * fminf(18.0f, fmaxf(4.0f, ${(B.maxY - B.minY).toFixed(2)}f));`);
      lines.push('    vdx = (fr() - 0.5f) * 0.5f; vdy = -1.0f;');
    } else if (mode === 'orbit') {
      lines.push('    float fa = fr() * 6.2831853f;');
      lines.push(`    px = ${B.cx.toFixed(2)}f + cosf(fa) * ${B.rx.toFixed(2)}f * 0.78f;`);
      lines.push(`    py = ${B.cy.toFixed(2)}f + sinf(fa) * ${B.ry.toFixed(2)}f * 0.78f;`);
      lines.push('    vdx = -sinf(fa); vdy = cosf(fa) * 0.6f;');
    } else if (mode === 'spark') {
      lines.push('    float fa = fr() * 6.2831853f; float ff = 0.68f + fr() * 0.36f;');
      lines.push(`    px = ${B.cx.toFixed(2)}f + cosf(fa) * ${B.rx.toFixed(2)}f * ff;`);
      lines.push(`    py = ${B.cy.toFixed(2)}f + sinf(fa) * ${B.ry.toFixed(2)}f * ff;`);
      lines.push('    vdx = cosf(fa); vdy = sinf(fa);');
    } else {
      lines.push('    float fa = fr() * 6.2831853f;');
      lines.push(`    px = ${B.cx.toFixed(2)}f + cosf(fa) * ${B.rx.toFixed(2)}f * 1.06f;`);
      lines.push(`    py = ${B.cy.toFixed(2)}f + sinf(fa) * ${B.ry.toFixed(2)}f * 1.06f;`);
      lines.push('    vdx = cosf(fa); vdy = sinf(fa);');
    }
    lines.push('    int spx, spy; tx((int)px, (int)py, spx, spy);');
    lines.push(`    float fs = ${Number(fxParticles.speed).toFixed(2)}f * (0.55f + fr() * 0.65f) * renderScale;`);
    lines.push(`    int ci = (int)(fr() * ${fxColors.length}); if (ci >= ${fxColors.length}) ci = ${fxColors.length - 1};`);
    lines.push(`    float flife = ${Number(fxParticles.life).toFixed(2)}f * (0.75f + fr() * 0.5f);`);
    lines.push(`    float fsize = ${Number(fxParticles.size).toFixed(2)}f * (0.7f + fr() * 0.6f) * renderScale;`);
    lines.push(`    float fgrav = ${mode === 'rise' ? '2.0f' : '6.0f'} * renderScale;`);
    lines.push(`    bflyPoolSpawn(${fxPrefix}_OWNER, (float)spx, (float)spy, vdx * fs, vdy * fs, flife, fsize < 0.6f ? 0.6f : fsize, fgrav, ${colorsName}[ci][0], ${colorsName}[ci][1], ${colorsName}[ci][2], fr() * 6.2831853f);`);
    lines.push('  }');
    lines.push(`  bflyPoolDrawOwner(${fxPrefix}_OWNER, ${Number(fxParticles.glow).toFixed(2)}f);`);
  }

  lines.push('}');
  return lines.join('\n') + '\n';
}

function buildArtifacts(ast, name, categoryInput, options = {}) {
  const categoryPath = String(categoryInput || '')
    .split('/').map((part) => part.trim()).filter(Boolean);
  if (!categoryPath.length) throw new Error('请至少填写一级分类');
  if (categoryPath.some((part) => part.length > 20)) throw new Error('分类名称不能超过 20 个字符');
  if (categoryPath.some((part) => /[\\&<>:"|?*]/.test(part))) {
    throw new Error('分类名称不能包含 \\ & < > : " | ? * 等字符');
  }
  if (!String(name || '').trim()) throw new Error('请填写元素名称');
  if (!ast.layers.length) throw new Error('请先绘制至少一个图层');
  const displayName = String(name).trim().slice(0, 40);
  const slug = `${slugify(displayName)}-${stableHash(displayName + categoryPath.join('/'))}`;
  // AI 创意重新生成已有元素时传入原 UID：保持元素身份、C++ 函数名和注册关系不变，
  // 文件名仍由名称 + 分类决定，因此同一元素覆盖后不会产生新的 UID / 源码路径。
  const uid = options.uid && validElementUidForCategory(options.uid, categoryPath)
    ? String(options.uid)
    : createElementUid(categoryPath);
  const hash = stableHash(uid);
  const fn = `elStudio${hash}`;
  const jsPath = `custom/${slug}.js`;
  const cppPath = `custom/${slug}.h`;
  const normalizedLayers = (ast.layers || []).map((layer) => normalizeLayer(layer, ast.colors || {})).filter(Boolean);
  if (!normalizedLayers.length) throw new Error('请先绘制至少一个图层');
  ast = { ...ast, layers: normalizedLayers };
  const accent = normalizedLayers.find((layer) => layer.stroke)?.stroke || '#26F7FF';
  const contract = {
    version: 1,
    dynamic: true,
    jsEntry: 'draw',
    cppEntry: fn,
    cppArgs: [
      { builtin: 'x' },
      { builtin: 'y' },
      { param: 'size', cast: 'int' },
      { builtin: 'tt' },
      { param: 'speed', cast: 'float' },
      { builtin: 'phase' },
    ],
    display: {
      icon: String(options.icon || '✎').slice(0, 8),
      accent,
      summary: String(options.summary || '手绘 · {size}px').slice(0, 60),
    },
    params: [
      { key: 'size', label: '大小', type: 'number', min: 10, max: 160, step: 1, default: 44, ui: { control: 'slider', width: 'full', unit: 'px' } },
      { key: 'speed', label: '动画速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: clamp(Number(ast.motion?.speed) || 1, 0.1, 3), ui: { control: 'slider', width: 'full', unit: 'x' } },
    ],
  };
  const hint = String(options.hint || '元素工坊手绘元素').slice(0, 80);
  const group = String(options.group || '手绘').slice(0, 40);
  const generator = String(options.generator || 'CyberPrism 元素工坊').slice(0, 60);
  const meta = { name: displayName, slug, uid, hash, hint, group, generator };
  const js = generatedJs(ast, meta, contract);
  const cpp = generatedCpp(ast, meta, contract);
  const astText = JSON.stringify(ast, null, 2);
  const manifest = {
    format: 'CyberPrism Element Package',
    version: 1,
    createdAt: new Date().toISOString(),
    generator,
    elements: [{
      uid,
      sourceUid: uid,
      id: slug,
      name: displayName,
      hint,
      kind: ELEMENT_KIND,
      style: 0,
      species: 0,
      categoryPath,
      source: { js: jsPath, cpp: cppPath },
    }],
  };
  const entries = [
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'README.txt', data: `CyberPrism 元素包\n\n元素：${displayName}\n由${generator}生成；包含可编辑 AST、JS 与 C++ 源码。\n` },
    { name: 'ast.json', data: astText },
    { name: `js/${jsPath}`, data: js },
    { name: `cpp/${cppPath}`, data: cpp },
  ];
  const files = new Map();
  const encoder = new TextEncoder();
  for (const entry of entries) files.set(entry.name, encoder.encode(String(entry.data)));
  Object.defineProperty(manifest, 'files', { value: files, enumerable: false });
  const zip = createZip(entries.map((entry) => ({ name: entry.name, data: entry.data })));
  return { manifest, entries, zip, fileName: `${displayName}.CPE`, ast };
}

function formatCppArray(values, perLine = 20) {
  const lines = [];
  for (let i = 0; i < values.length; i += perLine) {
    lines.push(`  ${values.slice(i, i + perLine).join(', ')},`);
  }
  return lines.join('\n');
}

function generatedRasterJs(meta, contract, dataUrl, staticDraw) {
  const dxExpr = staticDraw ? '0' : 'Math.sin(tt * speed) * 3';
  const source = `/**
 * ${meta.name} — CyberPrism 元素工坊烘焙位图元素
 * 由 Fabric 画布烘焙为 320×320 PNG，导入后作为整体位图渲染。
 */
export const meta = ${JSON.stringify({
    kind: ELEMENT_KIND,
    style: 0,
    species: 0,
    id: meta.slug,
    uid: meta.uid,
    label: meta.name,
    group: '手绘',
    hint: '元素工坊位图元素',
  }, null, 2)};

const RASTER = ${JSON.stringify(dataUrl)};
const IMG = new Image();
let ready = false;
IMG.onload = () => { ready = true; };
IMG.src = RASTER;

export function draw(ctx, options = {}) {
  if (!ready) return;
  const alpha = Math.max(0, Math.min(1, Number(options.alpha ?? 1)));
  const tt = Number(options.tt) || 0;
  const speed = Math.max(0.05, Number(options.speed) || 1);
  const dx = ${dxExpr};
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(IMG, dx, 0, 320, 320);
  ctx.restore();
}
`;
  return appendRuntimeContract(source, contract);
}

function generatedRasterCpp(meta, contract, pixels, width, height, staticDraw) {
  const colors = [];
  let hasMask = false;
  const maskBytes = new Uint8Array(Math.ceil((width * height) / 8));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const a = pixels[i + 3];
      const index = y * width + x;
      const visible = a >= 16;
      if (!visible) hasMask = true;
      else maskBytes[index >> 3] |= 0x80 >> (index & 7);
      colors.push(visible ? (((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)) : 0);
    }
  }
  const lines = [];
  lines.push('/**');
  lines.push(` * ${meta.name} — 由 CyberPrism 元素工坊烘焙的位图元素。`);
  lines.push(` * RGB565 ${width}×${height}${hasMask ? ' + 1bpp 透明掩码' : ''}，数据位于 Flash。`);
  lines.push(' */');
  lines.push('#pragma once');
  lines.push('');
  lines.push('#if defined(ARDUINO_ARCH_ESP8266) || defined(ARDUINO_ARCH_ESP32)');
  lines.push('#include <pgmspace.h>');
  lines.push('#endif');
  lines.push('#ifndef PROGMEM');
  lines.push('#define PROGMEM');
  lines.push('#endif');
  lines.push('#include <math.h>');
  lines.push('');
  lines.push(`#define EL_UID_STUDIO_${meta.hash.toUpperCase()} "${meta.uid}"`);
  lines.push('');
  const rasterPrefix = `STUDIO_${meta.hash.toUpperCase()}_RASTER`;
  lines.push(`static const uint16_t ${rasterPrefix}[] PROGMEM = {`);
  lines.push(formatCppArray(colors));
  lines.push('};');
  if (hasMask) {
    lines.push('');
    lines.push(`static const uint8_t ${rasterPrefix}_MASK[] PROGMEM = {`);
    lines.push(formatCppArray(Array.from(maskBytes)));
    lines.push('};');
  }
  lines.push('');
  lines.push(`static void ${contract.cppEntry}(float tt, float speed) {`);
  if (staticDraw) {
    lines.push('  (void)tt;');
    lines.push('  (void)speed;');
    lines.push(`  sceneBitmap(0, 0, ${width}, ${height}, ${rasterPrefix}, ${hasMask ? `${rasterPrefix}_MASK` : 'nullptr'});`);
  } else {
    lines.push(`  int dx = (int)(sinf(tt * speed) * 3.0f);`);
    lines.push(`  sceneBitmap(dx, 0, ${width}, ${height}, ${rasterPrefix}, ${hasMask ? `${rasterPrefix}_MASK` : 'nullptr'});`);
  }
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function buildRasterArtifacts(ast, name, categoryInput, dataUrl, pixels) {
  const categoryPath = String(categoryInput || '').split('/').map((part) => part.trim()).filter(Boolean);
  if (!categoryPath.length) throw new Error('请至少填写一级分类');
  if (categoryPath.some((part) => part.length > 20)) throw new Error('分类名称不能超过 20 个字符');
  if (categoryPath.some((part) => /[\\&<>:"|?*]/.test(part))) throw new Error('分类名称不能包含非法字符');
  if (!String(name || '').trim()) throw new Error('请填写元素名称');
  const displayName = String(name).trim().slice(0, 40);
  const slug = `${slugify(displayName)}-${stableHash(displayName + categoryPath.join('/'))}`;
  const uid = createElementUid(categoryPath);
  const hash = stableHash(uid);
  const fn = `elStudioRaster${hash}`;
  const jsPath = `custom/${slug}.js`;
  const cppPath = `custom/${slug}.h`;
  const staticDraw = ast.rasterStatic === true;
  const contract = {
    version: 1,
    dynamic: true,
    jsEntry: 'draw',
    cppEntry: fn,
    staticDraw: staticDraw || undefined,
    cppArgs: [
      { builtin: 'tt' },
      { param: 'speed', cast: 'float' },
    ],
    display: {
      icon: '🖼',
      accent: '#26F7FF',
      summary: '位图元素',
    },
    params: [
      { key: 'speed', label: '位图浮动速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1, ui: { control: 'slider', width: 'full', unit: 'x' } },
    ],
  };
  const meta = { name: displayName, slug, uid, hash };
  const js = generatedRasterJs(meta, contract, dataUrl, staticDraw);
  const cpp = generatedRasterCpp(meta, contract, pixels, 320, 320, staticDraw);
  const manifest = {
    format: 'CyberPrism Element Package',
    version: 1,
    createdAt: new Date().toISOString(),
    generator: 'CyberPrism Element Studio (baked raster)',
    elements: [{
      uid,
      sourceUid: uid,
      id: slug,
      name: displayName,
      hint: '元素工坊烘焙位图元素',
      kind: ELEMENT_KIND,
      style: 0,
      species: 0,
      categoryPath,
      source: { js: jsPath, cpp: cppPath },
    }],
  };
  const entries = [
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'README.txt', data: `CyberPrism 元素包\n\n元素：${displayName}\n由元素工坊烘焙生成；包含 RGB565 位图资源与 JS 预览。\n位图资源：320×320 RGB565（约 200KB）+ 1bpp 透明掩码；\n建议 ESP32-S3 N16R8（16MB Flash + 8MB PSRAM）并使用足够大的 Flash 分区。\n` },
    { name: `js/${jsPath}`, data: js },
    { name: `cpp/${cppPath}`, data: cpp },
  ];
  const files = new Map();
  const encoder = new TextEncoder();
  for (const entry of entries) files.set(entry.name, encoder.encode(String(entry.data)));
  Object.defineProperty(manifest, 'files', { value: files, enumerable: false });
  return {
    manifest,
    entries,
    zip: createZip(entries.map((entry) => ({ name: entry.name, data: entry.data }))),
    fileName: `${displayName}.CPE`,
    ast: { ...ast, raster: dataUrl, layers: ast.layers || [] },
  };
}


function generatedSpriteJs(meta, contract, dataUrls, fps, loop) {
  const source = `/**
 * ${meta.name} — CyberPrism 元素工坊序列帧元素
 * 由多张 320×320 PNG 帧组成，按时间循环播放。
 */
export const meta = ${JSON.stringify({
    kind: ELEMENT_KIND,
    style: 0,
    species: 0,
    id: meta.slug,
    uid: meta.uid,
    label: meta.name,
    group: '手绘',
    hint: '元素工坊序列帧元素',
  }, null, 2)};

const FRAMES = ${JSON.stringify(dataUrls)};
const IMAGES = FRAMES.map((src) => {
  const image = new Image();
  const item = { image, ready: false };
  image.onload = () => { item.ready = true; };
  image.src = src;
  return item;
});

export function draw(ctx, options = {}) {
  const tt = Number(options.tt) || 0;
  const speed = Math.max(0.05, Number(options.speed) || 1);
  const alpha = Math.max(0, Math.min(1, Number(options.alpha ?? 1)));
  const count = IMAGES.length;
  if (!count) return;
  let frame = Math.floor(tt * speed * ${Number(fps).toFixed(3)});
  ${loop
    ? 'frame = ((frame % count) + count) % count;'
    : 'if (frame < 0) frame = 0; if (frame >= count) frame = count - 1;'}
  const item = IMAGES[frame];
  if (!item.ready) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(item.image, 0, 0, 320, 320);
  ctx.restore();
}
`;
  return appendRuntimeContract(source, contract);
}

function generatedSpriteCpp(meta, contract, framePixels, fps, loop, compressed) {
  const lines = [];
  const prefix = `STUDIO_${meta.hash.toUpperCase()}_FRAME`;
  const frameCount = framePixels.length;
  const frameMasks = [];
  lines.push('/**');
  lines.push(` * ${meta.name} — 由 CyberPrism 元素工坊烘焙的序列帧元素。`);
  lines.push(` * ${frameCount} 帧 ${compressed ? 'RGB332 索引' : 'RGB565'} 320×320${loop ? '，循环播放' : '，单次播放'}。`);
  lines.push(' */');
  lines.push('#pragma once');
  lines.push('');
  lines.push('#if defined(ARDUINO_ARCH_ESP8266) || defined(ARDUINO_ARCH_ESP32)');
  lines.push('#include <pgmspace.h>');
  lines.push('#endif');
  lines.push('#ifndef PROGMEM');
  lines.push('#define PROGMEM');
  lines.push('#endif');
  lines.push('#include <math.h>');
  lines.push('');
  lines.push(`#define EL_UID_STUDIO_${meta.hash.toUpperCase()} "${meta.uid}"`);
  lines.push('');
  framePixels.forEach((pixels, frameIndex) => {
    const colors = [];
    const indices = [];
    const maskBytes = new Uint8Array(Math.ceil((320 * 320) / 8));
    let hasMask = false;
    for (let y = 0; y < 320; y += 1) {
      for (let x = 0; x < 320; x += 1) {
        const i = (y * 320 + x) * 4;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const a = pixels[i + 3];
        const index = y * 320 + x;
        const visible = a >= 16;
        if (!visible) hasMask = true;
        else maskBytes[index >> 3] |= 0x80 >> (index & 7);
        if (compressed) indices.push(visible ? (((r >> 5) << 5) | ((g >> 5) << 2) | (b >> 6)) : 0);
        else colors.push(visible ? (((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)) : 0);
      }
    }
    frameMasks[frameIndex] = hasMask;
    lines.push(`static const ${compressed ? 'uint8_t' : 'uint16_t'} ${prefix}${frameIndex}[] PROGMEM = {`);
    lines.push(formatCppArray(compressed ? indices : colors));
    lines.push('};');
    if (hasMask) {
      lines.push('');
      lines.push(`static const uint8_t ${prefix}${frameIndex}_MASK[] PROGMEM = {`);
      lines.push(formatCppArray(Array.from(maskBytes)));
      lines.push('};');
    }
    lines.push('');
  });
  lines.push(`static void ${contract.cppEntry}(float tt, float speed) {`);
  lines.push(`  int count = ${frameCount};`);
  lines.push(`  int frame = (int)(tt * speed * ${Number(fps).toFixed(3)}f);`);
  if (loop) lines.push('  frame = ((frame % count) + count) % count;');
  else lines.push('  if (frame < 0) frame = 0; if (frame >= count) frame = count - 1;');
  lines.push('  switch (frame) {');
  for (let i = 0; i < frameCount; i += 1) {
    const mask = frameMasks[i];
    const fn = compressed ? 'sceneBitmap332' : 'sceneBitmap';
    lines.push(`    case ${i}: ${fn}(0, 0, 320, 320, ${prefix}${i}, ${mask ? `${prefix}${i}_MASK` : 'nullptr'}); break;`);
  }
  lines.push('  }');
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function buildSpriteArtifacts(ast, name, categoryInput, frames, dataUrls) {
  const categoryPath = String(categoryInput || '').split('/').map((part) => part.trim()).filter(Boolean);
  if (!categoryPath.length) throw new Error('请至少填写一级分类');
  if (categoryPath.some((part) => part.length > 20)) throw new Error('分类名称不能超过 20 个字符');
  if (categoryPath.some((part) => /[\\&<>:"|?*]/.test(part))) throw new Error('分类名称不能包含非法字符');
  if (!String(name || '').trim()) throw new Error('请填写元素名称');
  if (frames.length < 2) throw new Error('序列帧至少需要 2 帧');
  const displayName = String(name).trim().slice(0, 40);
  const slug = `${slugify(displayName)}-${stableHash(displayName + categoryPath.join('/') + frames.length)}`;
  const uid = createElementUid(categoryPath);
  const hash = stableHash(uid);
  const fn = `elStudioSprite${hash}`;
  const jsPath = `custom/${slug}.js`;
  const cppPath = `custom/${slug}.h`;
  const fps = clamp(Number(ast.sequence?.fps) || 12, 1, 60);
  const loop = ast.sequence?.loop !== false;
  const compressed = ast.sequence?.compress === true;
  const contract = {
    version: 1,
    dynamic: true,
    jsEntry: 'draw',
    cppEntry: fn,
    cppArgs: [
      { builtin: 'tt' },
      { param: 'speed', cast: 'float' },
    ],
    display: {
      icon: '🎞',
      accent: '#26F7FF',
      summary: '序列帧 · {speed}x',
    },
    params: [
      { key: 'speed', label: '播放速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1, ui: { control: 'slider', width: 'full', unit: 'x' } },
    ],
  };
  const meta = { name: displayName, slug, uid, hash };
  const js = generatedSpriteJs(meta, contract, dataUrls, fps, loop);
  const cpp = generatedSpriteCpp(meta, contract, frames, fps, loop, compressed);
  const manifest = {
    format: 'CyberPrism Element Package',
    version: 1,
    createdAt: new Date().toISOString(),
    generator: 'CyberPrism Element Studio (sprite frames)',
    elements: [{
      uid,
      sourceUid: uid,
      id: slug,
      name: displayName,
      hint: '元素工坊序列帧元素',
      kind: ELEMENT_KIND,
      style: 0,
      species: 0,
      categoryPath,
      source: { js: jsPath, cpp: cppPath },
    }],
  };
  const bytesPerPixel = compressed ? 1 : 2;
  const flashKB = Math.round((frames.length * 320 * 320 * bytesPerPixel) / 1024);
  const entries = [
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'README.txt', data: `CyberPrism 元素包\n\n元素：${displayName}\n序列帧：${frames.length} 帧 · ${fps} FPS${loop ? ' · 循环' : ' · 单次'}\n${compressed ? 'RGB332 索引位图' : 'RGB565 位图'}资源约 ${flashKB}KB（不含掩码）；建议 ESP32-S3 N16R8 并使用足够大的 Flash 分区。\n` },
    { name: `js/${jsPath}`, data: js },
    { name: `cpp/${cppPath}`, data: cpp },
  ];
  const files = new Map();
  const encoder = new TextEncoder();
  for (const entry of entries) files.set(entry.name, encoder.encode(String(entry.data)));
  Object.defineProperty(manifest, 'files', { value: files, enumerable: false });
  return {
    manifest,
    entries,
    zip: createZip(entries.map((entry) => ({ name: entry.name, data: entry.data }))),
    fileName: `${displayName}.CPE`,
    ast: { ...ast, sequence: { ...ast.sequence, frames: dataUrls } },
  };
}


/**
 * 由受限矢量 AST 构建可直接导入的元素包（JS / C++ / UID / CPE）。
 * 供元素工坊与 AI 创意共用。
 */
export function buildElementPackageFromAst(ast, name, categoryInput, options = {}) {
  return buildArtifacts(ast, name, categoryInput, options);
}

export function openElementStudio({ onImport } = {}) {
  const previous = document.querySelector('.es-overlay');
  if (previous) previous.remove();
  const ast = blankAst();
  const state = {
    ast,
    tool: 'select',
    selected: -1,
    draft: null,
    style: { stroke: '#26F7FF', fill: '#FF2D95', fillEnabled: false, width: 2, opacity: 1 },
    effects: { glow: false, radius: 14, color: '#26F7FF' },
    sequence: { frames: [], dataUrls: [], fps: 12, loop: true, compress: false, selected: 0 },
    history: [],
    future: [],
    restoring: false,
  };
  const root = document.createElement('div');
  root.className = 'es-overlay';
  root.innerHTML = `
    <div class="es-panel" role="dialog" aria-modal="true" aria-label="DIY 元素工坊">
      <header class="es-head">
        <div><p class="eyebrow">DIY ELEMENT STUDIO · FABRIC.JS</p><b>元素工坊</b><span>手绘元素 · 自动生成 JS / C++ / .CPE</span></div>
        <button class="es-close" type="button" aria-label="关闭">×</button>
      </header>
      <div class="es-body">
        <aside class="es-left">
          <section class="es-section">
            <span class="es-section-title">绘制工具</span>
            <div class="es-tools">
              <button type="button" data-es-tool="select" class="is-active">选择</button>
              <button type="button" data-es-tool="pen">画笔</button>
              <button type="button" data-es-tool="line">直线</button>
              <button type="button" data-es-tool="rect">矩形</button>
              <button type="button" data-es-tool="ellipse">椭圆</button>
              <button type="button" data-es-tool="erase">橡皮</button>
            </div>
          </section>
          <section class="es-section">
            <span class="es-section-title">图层样式</span>
            <label class="es-field"><span>描边颜色</span><input id="esStrokeColor" type="color" value="#26F7FF"></label>
            <label class="es-field is-check"><span>启用填充</span><input id="esFillEnabled" type="checkbox"></label>
            <label class="es-field"><span>填充颜色</span><input id="esFillColor" type="color" value="#FF2D95"></label>
            <label class="es-field"><span>线宽</span><input id="esWidth" type="range" min="1" max="8" step="1" value="2"><b id="esWidthValue">2</b></label>
            <label class="es-field"><span>透明度</span><input id="esOpacity" type="range" min="5" max="100" step="5" value="100"><b id="esOpacityValue">100%</b></label>
          </section>
          <section class="es-section">
            <span class="es-section-title">动画</span>
            <label class="es-field"><span>动画类型</span><select id="esMotionType">${MOTION_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}</select></label>
            <label class="es-field"><span>幅度</span><input id="esMotionAmp" type="range" min="0" max="60" step="1" value="5"><b id="esMotionAmpValue">5</b></label>
            <label class="es-field"><span>速度</span><input id="esMotionSpeed" type="range" min="10" max="300" step="10" value="100"><b id="esMotionSpeedValue">1.0x</b></label>
          </section>
        </aside>
        <main class="es-center">
          <div class="es-canvas-wrap"><canvas id="esCanvas" width="320" height="320" aria-label="元素绘制画布"></canvas></div>
          <p class="es-hint" id="esHint">选择工具：拖动 / 缩放 / 旋转；画笔工具：直接绘制。</p>
          <div class="es-history">
            <button type="button" id="esUndo">撤销</button>
            <button type="button" id="esRedo">重做</button>
            <button type="button" id="esClear" class="is-danger">清空画布</button>
            <button type="button" id="esPreview" class="is-preview">预览成品</button>
          </div>
        </main>
        <aside class="es-right">
          <div class="es-right-scroll">
            <section class="es-meta-section">
              <label class="es-field"><span>元素名称</span><input id="esName" type="text" maxlength="40" value="${esc(ast.name)}"></label>
              <label class="es-field"><span>默认分类</span><input id="esCategory" type="text" maxlength="80" value="${esc(ast.categoryPath.join('/'))}" placeholder="共创/手绘"></label>
            </section>
            <div class="es-layer-panel">
              <div class="es-layer-head"><span>图层 <b id="esLayerCount">0</b></span><button type="button" id="esLayerDown" title="下移">↓</button><button type="button" id="esLayerUp" title="上移">↑</button><button type="button" id="esLayerDelete" title="删除">✕</button></div>
              <div id="esLayerList"></div>
            </div>
            <details class="es-accordion" id="esTimelinePanel" open>
              <summary><span>时间轴关键帧</span></summary>
              <div class="es-accordion-body">
                <div class="es-timeline-head">
                  <span>整体动画</span>
                  <label class="es-mini-check"><input id="esTimelineEnabled" type="checkbox">启用</label>
                </div>
                <div class="es-timeline-meta">
                  <label>周期 <input id="esTimelineDuration" type="number" min="0.2" max="30" step="0.1" value="4"> 秒</label>
                  <label class="es-mini-check"><input id="esTimelineLoop" type="checkbox" checked>循环</label>
                </div>
                <div id="esTimelineRows"></div>
                <button type="button" id="esTimelineAdd" class="es-timeline-add">+ 添加关键帧</button>
                <p class="es-hint">仅矢量元素参与时间轴；位图元素请使用序列帧。</p>
              </div>
            </details>
            <details class="es-accordion" id="esEffectPanel">
              <summary><span>离线烘焙特效</span><em>发光</em></summary>
              <div class="es-accordion-body">
                <label class="es-field is-check"><span>启用发光</span><input id="esGlowEnabled" type="checkbox"></label>
                <label class="es-field"><span>发光半径</span><input id="esGlowRadius" type="range" min="2" max="40" step="1" value="14"><b id="esGlowRadiusValue">14</b></label>
                <label class="es-field"><span>发光颜色</span><input id="esGlowColor" type="color" value="#26F7FF"></label>
                <label class="es-field is-check"><span>静态位图（只绘制一次）</span><input id="esRasterStatic" type="checkbox"></label>
                <p class="es-hint">位图元素启用后，纯静态场景只绘制一次并缓存帧，不再逐帧重绘。</p>
              </div>
            </details>
            <details class="es-accordion" id="esSequencePanel">
              <summary><span>序列帧</span><em>多帧动画</em></summary>
              <div class="es-accordion-body">
                <div class="es-sequence-head"><span>帧列表</span><button type="button" id="esUploadFrames">上传序列帧</button><button type="button" id="esClearFrames">清空</button></div>
                <div class="es-sequence-meta">
                  <label>FPS <input id="esFrameFps" type="number" min="1" max="60" step="1" value="12"></label>
                  <label class="es-mini-check"><input id="esFrameLoop" type="checkbox" checked>循环</label>
                  <label class="es-mini-check"><input id="esFrameCompress" type="checkbox">RGB332 压缩</label>
                  <span id="esFrameCount">0 帧</span>
                </div>
                <div id="esFrameList"></div>
                <input id="esFrameFiles" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden>
                <p class="es-hint">序列帧优先于位图烘焙；建议 320×320 PNG，帧数越多占用 Flash 越大。</p>
              </div>
            </details>
          </div>
          <div class="es-right-footer">
            <div class="es-actions">
              <button type="button" id="esUploadImage" class="is-wide">上传位图 / 贴图</button>
              <button type="button" id="esSaveProject">保存工程</button>
              <button type="button" id="esLoadProject">加载工程</button>
              <button type="button" id="esDownloadCpe">下载 .CPE</button>
              <button type="button" id="esImportCpe" class="is-primary is-wide">生成并导入元素库</button>
            </div>
            <p class="es-status" id="esStatus"></p>
            <input id="esImageFile" type="file" accept="image/png,image/jpeg,image/webp" hidden>
            <input id="esProjectFile" type="file" accept=".json,application/json" hidden>
          </div>
        </aside>
      </div>
      <div class="es-preview" id="esPreviewOverlay" hidden>
        <div class="es-preview-panel" role="dialog" aria-modal="true" aria-label="元素成品预览">
          <header class="es-preview-head">
            <div><b>元素成品预览</b><span id="esPreviewInfo">正在准备生成预览…</span></div>
            <button type="button" class="es-preview-close" id="esPreviewClose" aria-label="关闭预览">×</button>
          </header>
          <div class="es-preview-body">
            <div class="es-preview-stage"><canvas id="esPreviewCanvas" width="320" height="320"></canvas></div>
            <aside class="es-preview-side">
              <p class="es-preview-note" id="esPreviewNote">按真实运行时参数渲染，修改参数会立即刷新。</p>
              <div id="esPreviewParams"></div>
              <div class="es-preview-actions">
                <button type="button" id="esPreviewPlay">暂停</button>
                <button type="button" id="esPreviewReset">重置</button>
              </div>
              <p class="es-preview-error" id="esPreviewError"></p>
            </aside>
          </div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const $ = (selector) => root.querySelector(selector);
  const status = $('#esStatus');
  const nameInput = $('#esName');
  const categoryInput = $('#esCategory');
  const strokeColor = $('#esStrokeColor');
  const fillEnabled = $('#esFillEnabled');
  const fillColor = $('#esFillColor');
  const widthInput = $('#esWidth');
  const widthValue = $('#esWidthValue');
  const opacityInput = $('#esOpacity');
  const opacityValue = $('#esOpacityValue');
  const motionType = $('#esMotionType');
  const motionAmp = $('#esMotionAmp');
  const motionAmpValue = $('#esMotionAmpValue');
  const motionSpeed = $('#esMotionSpeed');
  const motionSpeedValue = $('#esMotionSpeedValue');
  const layerList = $('#esLayerList');
  const layerCount = $('#esLayerCount');
  const imageInput = $('#esImageFile');
  const glowEnabled = $('#esGlowEnabled');
  const glowRadius = $('#esGlowRadius');
  const glowRadiusValue = $('#esGlowRadiusValue');
  const glowColor = $('#esGlowColor');
  const rasterStatic = $('#esRasterStatic');
  const timelineEnabled = $('#esTimelineEnabled');
  const timelineDuration = $('#esTimelineDuration');
  const timelineLoop = $('#esTimelineLoop');
  const timelineRows = $('#esTimelineRows');
  const timelineAdd = $('#esTimelineAdd');
  const frameInput = $('#esFrameFiles');
  const frameCount = $('#esFrameCount');
  const frameList = $('#esFrameList');
  const frameFps = $('#esFrameFps');
  const frameLoop = $('#esFrameLoop');
  const frameCompress = $('#esFrameCompress');

  const fabricCanvas = new fabric.Canvas($('#esCanvas'), {
    width: SIZE,
    height: SIZE,
    backgroundColor: null,
    selection: true,
    preserveObjectStacking: true,
    stopContextMenu: true,
    fireRightClick: false,
  });
  fabricCanvas.set({
    selectionColor: 'rgba(38,247,255,0.10)',
    selectionBorderColor: 'rgba(38,247,255,0.75)',
    selectionLineWidth: 1,
  });
  const applyObjectStyle = (obj) => {
    obj.set({
      stroke: normalizeHex(obj.cprStroke, '#26F7FF'),
      fill: obj.cprFillEnabled ? normalizeHex(obj.cprFill, '#FF2D95') : null,
      strokeWidth: Math.max(1, Number(obj.cprWidth) || 1),
      opacity: clamp(Number(obj.cprOpacity ?? 1), 0.05, 1),
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
      objectCaching: false,
    });
    obj.setCoords();
  };
  const makeObject = (points, layer = {}) => {
    const pts = (points || []).map(([x, y]) => ({ x, y }));
    const obj = new fabric.Polyline(pts.length >= 2 ? pts : [{ x: pts[0]?.x || 0, y: pts[0]?.y || 0 }, { x: pts[0]?.x || 0, y: pts[0]?.y || 0 }], {
      selectable: true,
      evented: true,
      objectCaching: false,
      hoverCursor: 'move',
      strokeUniform: false,
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
    });
    obj.cprStroke = normalizeHex(layer.stroke || state.style.stroke, '#26F7FF');
    obj.cprFill = normalizeHex(layer.fill || state.style.fill, '#FF2D95');
    obj.cprFillEnabled = layer.fill !== undefined ? Boolean(layer.fill) : Boolean(state.style.fillEnabled);
    obj.cprWidth = clamp(Number(layer.width ?? state.style.width) || 2, 1, 8);
    obj.cprOpacity = clamp(Number(layer.opacity ?? state.style.opacity ?? 1), 0.05, 1);
    obj.cprClosed = Boolean(layer.closed);
    applyObjectStyle(obj);
    return obj;
  };
  const flattenObject = (obj) => {
    const matrix = obj.calcTransformMatrix();
    const offset = obj.pathOffset || { x: 0, y: 0 };
    const points = (obj.points || []).map((point) => {
      const local = new fabric.Point(point.x - offset.x, point.y - offset.y);
      const final = fabric.util.transformPoint(local, matrix);
      return [Math.round(final.x), Math.round(final.y)];
    });
    const scaling = obj.getTotalObjectScaling ? obj.getTotalObjectScaling() : { x: obj.scaleX || 1, y: obj.scaleY || 1 };
    const scale = Math.max(0.01, (Math.abs(scaling.x) + Math.abs(scaling.y)) / 2);
    return {
      type: 'path',
      points,
      closed: Boolean(obj.cprClosed),
      stroke: normalizeHex(obj.cprStroke, '#26F7FF'),
      fill: obj.cprFillEnabled ? normalizeHex(obj.cprFill, '#FF2D95') : '',
      width: clamp(Math.round((Number(obj.cprWidth) || 1) * scale * 10) / 10, 1, 8),
      opacity: clamp(Number(obj.cprOpacity ?? 1), 0.05, 1),
    };
  };
  const readLayers = () => fabricCanvas.getObjects().filter((obj) => obj.type === 'polyline').map(flattenObject);
  const rebuildLayers = (layers) => {
    state.restoring = true;
    fabricCanvas.discardActiveObject();
    fabricCanvas.clear();
    fabricCanvas.backgroundColor = null;
    for (const layer of layers || []) {
      const obj = makeObject(layer.points, layer);
      obj.cprClosed = Boolean(layer.closed);
      applyObjectStyle(obj);
      fabricCanvas.add(obj);
    }
    fabricCanvas.requestRenderAll();
    state.restoring = false;
    state.selected = -1;
    renderLayerList();
    syncStyleInputs();
  };
  const commitHistory = () => {
    if (state.restoring) return;
    state.history.push(JSON.stringify(readLayers()));
    if (state.history.length > 60) state.history.shift();
    state.future = [];
  };
  const undo = () => {
    if (state.history.length <= 1) return;
    const current = state.history.pop();
    state.future.push(current);
    rebuildLayers(JSON.parse(state.history[state.history.length - 1]));
  };
  const redo = () => {
    if (!state.future.length) return;
    const next = state.future.pop();
    state.history.push(next);
    rebuildLayers(JSON.parse(next));
  };
  const setStatus = (text, kind = '') => {
    if (!status) return;
    status.textContent = text || '';
    status.className = `es-status${kind ? ` is-${kind}` : ''}`;
  };
  const renderLayerList = () => {
    const objects = fabricCanvas.getObjects().filter((obj) => obj.type === 'polyline' || obj.type === 'image');
    const active = fabricCanvas.getActiveObject();
    layerCount.textContent = String(objects.length);
    layerList.innerHTML = objects.map((obj, index) => {
      const selected = obj === active || (active?.type === 'activeselection' && active._objects?.includes(obj));
      const bounds = obj.getBoundingRect();
      const label = obj.type === 'image' ? '位图' : '图层';
      return `<div class="es-layer-row${selected ? ' is-selected' : ''}" data-es-object="${index}">
        <span>${label} ${index + 1}</span><em>${Math.round(bounds.width)}×${Math.round(bounds.height)}</em>
      </div>`;
    }).join('') || '<div class="es-layer-empty">还没有图层</div>';
  };
  const renderTimeline = () => {
    const timeline = normalizeTimeline(state.ast.timeline);
    state.ast.timeline = timeline;
    timelineEnabled.checked = timeline.enabled;
    timelineDuration.value = String(timeline.duration);
    timelineLoop.checked = timeline.loop;
    timelineRows.innerHTML = timeline.keyframes.map((frame, index) => `
      <div class="es-kf-row${timeline.enabled ? '' : ' is-disabled'}" data-kf-index="${index}">
        <div class="es-kf-head"><b>关键帧 ${index + 1}</b><label class="es-kf-time">时间<input data-kf="t" type="number" min="0" max="100" step="1" value="${Math.round(frame.t * 100)}"><span>%</span></label><button type="button" data-kf-delete title="删除关键帧">×</button></div>
        <div class="es-kf-grid">
          <label>X<input data-kf="x" type="number" step="1" value="${frame.x}"></label>
          <label>Y<input data-kf="y" type="number" step="1" value="${frame.y}"></label>
          <label>缩放<input data-kf="scale" type="number" min="0.1" max="4" step="0.1" value="${frame.scale}"></label>
          <label>旋转<input data-kf="rotate" type="number" step="1" value="${frame.rotate}"></label>
          <label>透明<input data-kf="opacity" type="number" min="0" max="100" step="5" value="${Math.round(frame.opacity * 100)}"></label>
          <label>缓动<select data-kf="easing">${TIMELINE_EASINGS.map((item) => `<option value="${item.value}"${frame.easing === item.value ? ' selected' : ''}>${item.label}</option>`).join('')}</select></label>
        </div>
      </div>`).join('');
  };
  const readTimelineFromRow = (row) => {
    const index = Number(row.dataset.kfIndex);
    const frame = state.ast.timeline?.keyframes?.[index];
    if (!frame) return null;
    row.querySelectorAll('[data-kf]').forEach((input) => {
      const field = input.dataset.kf;
      if (field === 't') frame.t = clamp(Number(input.value) / 100, 0, 1);
      else if (field === 'opacity') frame.opacity = clamp(Number(input.value) / 100, 0, 1);
      else if (field === 'easing') frame.easing = input.value;
      else if (field === 'scale') frame.scale = clamp(Number(input.value) || 1, 0.1, 4);
      else frame[field] = Number(input.value) || 0;
    });
    return frame;
  };
  const syncStyleInputs = () => {    const active = fabricCanvas.getActiveObject();
    const obj = active?.type === 'polyline' ? active
      : (active?.type === 'activeselection' ? active._objects?.find((item) => item.type === 'polyline') : null);
    const style = obj ? {
      stroke: obj.cprStroke,
      fill: obj.cprFill,
      fillEnabled: obj.cprFillEnabled,
      width: obj.cprWidth,
      opacity: obj.cprOpacity,
    } : state.style;
    strokeColor.value = normalizeHex(style.stroke, '#26F7FF');
    fillEnabled.checked = Boolean(style.fillEnabled);
    fillColor.value = normalizeHex(style.fill, '#FF2D95');
    widthInput.value = String(clamp(Number(style.width) || 2, 1, 8));
    widthValue.textContent = String(clamp(Number(style.width) || 2, 1, 8));
    opacityInput.value = String(Math.round(clamp(Number(style.opacity ?? 1), 0.05, 1) * 100));
    opacityValue.textContent = `${Math.round(clamp(Number(style.opacity ?? 1), 0.05, 1) * 100)}%`;
    fillColor.disabled = !fillEnabled.checked;
    renderLayerList();
  };
  const activeObjects = () => {
    const active = fabricCanvas.getActiveObject();
    if (!active) return [];
    if (active.type === 'activeselection') return active._objects || [];
    return [active];
  };
  const applyStyleFromInputs = () => {
    const width = clamp(Number(widthInput.value) || 2, 1, 8);
    const opacity = clamp(Number(opacityInput.value) / 100, 0.05, 1);
    const style = {
      stroke: normalizeHex(strokeColor.value, '#26F7FF'),
      fill: normalizeHex(fillColor.value, '#FF2D95'),
      fillEnabled: fillEnabled.checked,
      width,
      opacity,
    };
    Object.assign(state.style, style);
    widthValue.textContent = String(width);
    opacityValue.textContent = `${Math.round(opacity * 100)}%`;
    fillColor.disabled = !style.fillEnabled;
    const objects = activeObjects().filter((obj) => obj.type === 'polyline');
    if (objects.length) {
      for (const obj of objects) {
        obj.cprStroke = style.stroke;
        obj.cprFill = style.fill;
        obj.cprFillEnabled = style.fillEnabled;
        obj.cprWidth = width;
        obj.cprOpacity = opacity;
        applyObjectStyle(obj);
      }
      fabricCanvas.requestRenderAll();
      commitHistory();
    }
    renderLayerList();
  };
  const setTool = (tool) => {
    state.tool = tool;
    root.querySelectorAll('[data-es-tool]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.esTool === tool);
    });
    const drawing = tool !== 'select' && tool !== 'erase';
    fabricCanvas.selection = tool === 'select';
    fabricCanvas.skipTargetFind = tool !== 'select' && tool !== 'erase';
    fabricCanvas.getObjects().forEach((obj) => {
      obj.selectable = tool === 'select';
      obj.evented = tool !== 'erase';
    });
    if (tool === 'select') {
      fabricCanvas.requestRenderAll();
    } else {
      fabricCanvas.discardActiveObject();
      fabricCanvas.requestRenderAll();
    }
    state.draft = null;
    if (drawing) {
      $('#esHint').textContent = tool === 'pen' ? '按住鼠标自由绘制路径。' : tool === 'line' ? '拖动画直线。' : tool === 'rect' ? '拖动画矩形。' : '拖动画椭圆。';
    } else if (tool === 'erase') {
      $('#esHint').textContent = '点击图层删除。';
    } else {
      $('#esHint').textContent = '拖动移动，拖控制点缩放 / 旋转。';
    }
  };
  const pointerOnCanvas = (event) => {
    const pointer = fabricCanvas.getPointer(event.e);
    return { x: clamp(pointer.x, 0, SIZE - 1), y: clamp(pointer.y, 0, SIZE - 1) };
  };
  const pointsForShape = (type, start, end) => {
    if (type === 'line') return [[start.x, start.y], [end.x, end.y]];
    if (type === 'rect') return rectPoints(start.x, start.y, end.x, end.y);
    return ellipsePoints(start.x, start.y, end.x, end.y);
  };
  const finishDraft = () => {
    const draft = state.draft;
    state.draft = null;
    if (!draft?.obj) return;
    const obj = draft.obj;
    if (draft.type === 'pen') {
      const simplified = simplifyPoints(obj.points.map((p) => [p.x, p.y]), 1.2);
      obj.points = simplified.map(([x, y]) => ({ x, y }));
    }
    if (!obj.points || obj.points.length < 2) {
      fabricCanvas.remove(obj);
      fabricCanvas.requestRenderAll();
      return;
    }
    obj.cprClosed = draft.type !== 'pen' && draft.type !== 'line';
    obj.selectable = true;
    obj.evented = true;
    obj.setDimensions();
    applyObjectStyle(obj);
    obj.setCoords();
    fabricCanvas.requestRenderAll();
    if (state.tool === 'select') fabricCanvas.setActiveObject(obj);
    commitHistory();
    renderLayerList();
  };
  fabricCanvas.on('mouse:down', (event) => {
    if (state.tool === 'select') return;
    const point = pointerOnCanvas(event);
    if (state.tool === 'erase') {
      if (event.target) {
        fabricCanvas.remove(event.target);
        fabricCanvas.discardActiveObject();
        fabricCanvas.requestRenderAll();
        commitHistory();
        renderLayerList();
      }
      return;
    }
    if (state.tool === 'pen') {
      const obj = makeObject([[point.x, point.y], [point.x, point.y]]);
      state.draft = { type: 'pen', obj };
    } else {
      const layer = {
        stroke: state.style.stroke,
        fill: state.style.fillEnabled ? state.style.fill : '',
        width: state.style.width,
        opacity: state.style.opacity,
        closed: false,
      };
      const obj = makeObject(pointsForShape(state.tool, point, point), layer);
      state.draft = { type: state.tool, obj, start: point };
    }
    fabricCanvas.add(state.draft.obj);
    fabricCanvas.requestRenderAll();
  });
  fabricCanvas.on('mouse:move', (event) => {
    if (!state.draft) return;
    const point = pointerOnCanvas(event);
    const obj = state.draft.obj;
    if (state.draft.type === 'pen') {
      const last = obj.points[obj.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) >= 1.5) {
        obj.points.push({ x: point.x, y: point.y });
        obj.setDimensions();
        obj.setCoords();
        fabricCanvas.requestRenderAll();
      }
    } else {
      const points = pointsForShape(state.draft.type, state.draft.start, point);
      obj.points = points.map(([x, y]) => ({ x, y }));
      obj.setDimensions();
      obj.setCoords();
      fabricCanvas.requestRenderAll();
    }
  });
  fabricCanvas.on('mouse:up', finishDraft);
  fabricCanvas.on('selection:created', () => { syncStyleInputs(); fabricCanvas.requestRenderAll(); });
  fabricCanvas.on('selection:updated', () => { syncStyleInputs(); fabricCanvas.requestRenderAll(); });
  fabricCanvas.on('selection:cleared', () => { syncStyleInputs(); fabricCanvas.requestRenderAll(); });
  fabricCanvas.on('object:modified', () => { syncStyleInputs(); commitHistory(); renderLayerList(); });
  fabricCanvas.on('object:added', () => { if (!state.restoring) renderLayerList(); });
  fabricCanvas.on('object:removed', () => { if (!state.restoring) renderLayerList(); });

  root.querySelectorAll('[data-es-tool]').forEach((button) => {
    button.addEventListener('click', () => setTool(button.dataset.esTool));
  });
  [strokeColor, fillEnabled, fillColor, widthInput, opacityInput].forEach((input) => {
    input.addEventListener('input', applyStyleFromInputs);
    input.addEventListener('change', applyStyleFromInputs);
  });
  timelineEnabled.addEventListener('change', () => {
    state.ast.timeline = normalizeTimeline({ ...state.ast.timeline, enabled: timelineEnabled.checked });
    renderTimeline();
  });
  timelineDuration.addEventListener('input', () => {
    state.ast.timeline = normalizeTimeline({ ...state.ast.timeline, duration: Number(timelineDuration.value) });
  });
  timelineLoop.addEventListener('change', () => {
    state.ast.timeline = normalizeTimeline({ ...state.ast.timeline, loop: timelineLoop.checked });
  });
  timelineRows.addEventListener('input', (event) => {
    const row = event.target.closest('[data-kf-index]');
    if (row) readTimelineFromRow(row);
  });
  timelineRows.addEventListener('change', (event) => {
    const row = event.target.closest('[data-kf-index]');
    if (row) {
      readTimelineFromRow(row);
      state.ast.timeline = normalizeTimeline(state.ast.timeline);
    }
  });
  timelineRows.addEventListener('click', (event) => {
    if (!event.target.closest('[data-kf-delete]')) return;
    const row = event.target.closest('[data-kf-index]');
    const index = Number(row?.dataset.kfIndex);
    if (!Number.isInteger(index) || state.ast.timeline.keyframes.length <= 2) return;
    state.ast.timeline.keyframes.splice(index, 1);
    state.ast.timeline = normalizeTimeline(state.ast.timeline);
    renderTimeline();
  });
  timelineAdd.addEventListener('click', () => {
    const frames = state.ast.timeline?.keyframes || [];
    const last = frames[frames.length - 1] || { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'linear' };
    const nextT = frames.length ? Math.min(1, Math.max(0.05, last.t + 0.25)) : 0;
    state.ast.timeline = normalizeTimeline({
      ...state.ast.timeline,
      keyframes: [...frames, { ...last, t: nextT }],
    });
    renderTimeline();
  });
  layerList.addEventListener('click', (event) => {
    const row = event.target.closest('[data-es-object]');
    if (!row) return;
    const index = Number(row.dataset.esObject);
    const objects = fabricCanvas.getObjects().filter((obj) => obj.type === 'polyline' || obj.type === 'image');
    const obj = objects[index];
    if (!obj) return;
    setTool('select');
    fabricCanvas.setActiveObject(obj);
    fabricCanvas.requestRenderAll();
    syncStyleInputs();
  });
  $('#esLayerUp').addEventListener('click', () => {
    const active = fabricCanvas.getActiveObject();
    if (!active || !['polyline', 'image'].includes(active.type)) return;
    fabricCanvas.bringObjectForward(active);
    fabricCanvas.requestRenderAll();
    commitHistory();
    renderLayerList();
  });
  $('#esLayerDown').addEventListener('click', () => {
    const active = fabricCanvas.getActiveObject();
    if (!active || !['polyline', 'image'].includes(active.type)) return;
    fabricCanvas.sendObjectBackwards(active);
    fabricCanvas.requestRenderAll();
    commitHistory();
    renderLayerList();
  });
  $('#esLayerDelete').addEventListener('click', () => {
    const objects = activeObjects();
    if (!objects.length) return;
    for (const obj of objects) fabricCanvas.remove(obj);
    fabricCanvas.discardActiveObject();
    fabricCanvas.requestRenderAll();
    commitHistory();
    renderLayerList();
  });
  $('#esUndo').addEventListener('click', undo);
  $('#esRedo').addEventListener('click', redo);
  $('#esClear').addEventListener('click', () => {
    if (!fabricCanvas.getObjects().length) return;
    fabricCanvas.discardActiveObject();
    fabricCanvas.getObjects().slice().forEach((obj) => fabricCanvas.remove(obj));
    fabricCanvas.requestRenderAll();
    commitHistory();
    renderLayerList();
  });
  nameInput.addEventListener('input', () => { state.ast.name = nameInput.value; });
  categoryInput.addEventListener('input', () => { state.ast.categoryPath = categoryInput.value.split('/').map((v) => v.trim()).filter(Boolean); });
  motionType.addEventListener('change', () => {
    state.ast.motion.type = motionType.value;
    motionAmp.value = String(state.ast.motion.amplitude);
  });
  motionAmp.addEventListener('input', () => {
    state.ast.motion.amplitude = Number(motionAmp.value) || 0;
    motionAmpValue.textContent = String(state.ast.motion.amplitude);
  });
  motionSpeed.addEventListener('input', () => {
    state.ast.motion.speed = clamp(Number(motionSpeed.value) / 100, 0.1, 3);
    motionSpeedValue.textContent = `${state.ast.motion.speed.toFixed(1)}x`;
  });
  const currentAst = () => {
    state.ast.layers = readLayers();
    state.ast.timeline = normalizeTimeline(state.ast.timeline);
    return clone(state.ast);
  };
  const hasImageLayers = () => fabricCanvas.getObjects().some((obj) => obj.type === 'image');
  const rasterDataUrl = async () => {
    fabricCanvas.discardActiveObject();
    fabricCanvas.requestRenderAll();
    const base = fabricCanvas.toCanvasElement(1).toDataURL('image/png');
    if (!state.effects.glow) return base;
    const image = await loadImageElement(base);
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, 320, 320);
    context.save();
    context.shadowColor = state.effects.color;
    context.shadowBlur = state.effects.radius;
    context.drawImage(image, 0, 0, 320, 320);
    context.restore();
    context.drawImage(image, 0, 0, 320, 320);
    return canvas.toDataURL('image/png');
  };
  const loadImageElement = (url) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
  const rasterPixels = async (url) => {
    const image = await loadImageElement(url);
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, 320, 320);
    context.drawImage(image, 0, 0, 320, 320);
    return context.getImageData(0, 0, 320, 320).data;
  };
  const addImageFromDataUrl = async (url, { fit = true } = {}) => {
    const image = await fabric.FabricImage.fromURL(url, { crossOrigin: 'anonymous' });
    const max = 280;
    const scale = fit ? Math.min(1, max / Math.max(image.width || 1, image.height || 1)) : 1;
    image.set({
      left: 160,
      top: 160,
      originX: 'center',
      originY: 'center',
      scaleX: scale,
      scaleY: scale,
      selectable: true,
      evented: true,
      hoverCursor: 'move',
    });
    fabricCanvas.add(image);
    fabricCanvas.setActiveObject(image);
    setTool('select');
    fabricCanvas.requestRenderAll();
    renderLayerList();
    syncStyleInputs();
    return image;
  };
  const normalizeFrameDataUrl = async (dataUrl) => {
    const image = await loadImageElement(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const context = canvas.getContext('2d');
    const scale = Math.min(320 / (image.width || 1), 320 / (image.height || 1), 1);
    const w = (image.width || 1) * scale;
    const h = (image.height || 1) * scale;
    context.clearRect(0, 0, 320, 320);
    context.drawImage(image, (320 - w) / 2, (320 - h) / 2, w, h);
    return canvas.toDataURL('image/png');
  };
  const renderFrameList = () => {
    const frames = state.sequence.dataUrls;
    frameCount.textContent = `${frames.length} 帧`;
    frameList.innerHTML = frames.map((url, index) => `
      <button type="button" class="es-frame-item${index === state.sequence.selected ? ' is-selected' : ''}" data-frame-index="${index}" title="第 ${index + 1} 帧">
        <img src="${url}" alt="帧 ${index + 1}"><span>${index + 1}</span>
      </button>`).join('') || '<div class="es-layer-empty">还没有序列帧</div>';
  };
  const showSequenceFrame = async (index) => {
    const url = state.sequence.dataUrls[index];
    if (!url) return;
    state.sequence.selected = index;
    fabricCanvas.discardActiveObject();
    fabricCanvas.clear();
    fabricCanvas.backgroundColor = null;
    await addImageFromDataUrl(url, { fit: false });
    renderFrameList();
  };

  /* ------------------------------ 成品预览 ------------------------------ */
  const previewOverlay = $('#esPreviewOverlay');
  const previewCanvas = $('#esPreviewCanvas');
  const previewInfo = $('#esPreviewInfo');
  const previewNote = $('#esPreviewNote');
  const previewParams = $('#esPreviewParams');
  const previewError = $('#esPreviewError');
  const previewPlayButton = $('#esPreviewPlay');
  const previewState = {
    module: null,
    contract: null,
    values: {},
    defaults: {},
    time: 0,
    last: 0,
    raf: 0,
    playing: true,
    kind: '',
  };
  const buildPreviewSource = async () => {
    const name = nameInput.value.trim() || '元素预览';
    const meta = { name, slug: 'preview', uid: 'preview-local', hash: '00000000' };
    const display = { icon: '✎', accent: '#26F7FF', summary: name };
    const makeContract = (params) => ({
      version: 1,
      dynamic: true,
      jsEntry: 'draw',
      cppEntry: '',
      cppArgs: [],
      display,
      params,
    });
    if (state.sequence.dataUrls.length >= 2) {
      const params = [{ key: 'speed', label: '播放速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1, ui: { control: 'slider', width: 'full', unit: 'x' } }];
      return {
        source: generatedSpriteJs(meta, makeContract(params), state.sequence.dataUrls, state.sequence.fps, state.sequence.loop),
        contract: makeContract(params),
        kind: `序列帧 · ${state.sequence.dataUrls.length} 帧${state.sequence.compress ? ' · RGB332 压缩' : ''}`,
      };
    }
    if (hasImageLayers()) {
      const dataUrl = await rasterDataUrl();
      const staticDraw = state.ast.rasterStatic === true;
      const params = staticDraw ? [] : [{ key: 'speed', label: '动画速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1, ui: { control: 'slider', width: 'full', unit: 'x' } }];
      return {
        source: generatedRasterJs(meta, makeContract(params), dataUrl, staticDraw),
        contract: makeContract(params),
        kind: staticDraw ? '静态位图 · 只绘制一次' : '位图元素',
      };
    }
    const ast = currentAst();
    if (!ast.layers || !ast.layers.length) throw new Error('还没有可预览的图层，请先绘制或上传位图');
    const params = [
      { key: 'size', label: '元素大小', type: 'number', min: 10, max: 160, step: 1, default: 44, ui: { control: 'slider', width: 'full', unit: 'px' } },
      { key: 'speed', label: '动画速度', type: 'number', min: 0.1, max: 3, step: 0.1, default: 1, ui: { control: 'slider', width: 'full', unit: 'x' } },
    ];
    const contract = makeContract(params);
    return { source: generatedJs(ast, meta, contract), contract, kind: '矢量元素 · 含时间轴 / 动画' };
  };
  const drawPreview = () => {
    if (!previewState.module) return;
    const ctx = previewCanvas.getContext('2d');
    ctx.clearRect(0, 0, 320, 320);
    ctx.fillStyle = '#04070c';
    ctx.fillRect(0, 0, 320, 320);
    const options = {
      x: 160,
      y: 160,
      size: Number(previewState.values.size) || 44,
      speed: Number(previewState.values.speed) || 1,
      tt: previewState.time,
      phase: 0,
      alpha: 1,
      ...previewState.values,
    };
    try {
      previewState.module.draw(ctx, options);
      previewError.textContent = '';
    } catch (error) {
      previewError.textContent = error?.message || '预览渲染失败';
    }
  };
  const stopPreviewLoop = () => {
    if (previewState.raf) cancelAnimationFrame(previewState.raf);
    previewState.raf = 0;
    previewState.last = 0;
  };
  const previewTick = (now) => {
    if (!previewState.playing) return;
    if (!previewState.last) previewState.last = now;
    previewState.time += (now - previewState.last) / 1000;
    previewState.last = now;
    drawPreview();
    previewState.raf = requestAnimationFrame(previewTick);
  };
  const renderPreviewParams = () => {
    previewParams.innerHTML = '';
    const params = previewState.contract?.params || [];
    for (const param of params) {
      const label = document.createElement('label');
      label.className = 'es-preview-field';
      const name = document.createElement('span');
      name.textContent = param.label || param.key;
      label.appendChild(name);
      let input;
      if (param.type === 'color') {
        input = document.createElement('input');
        input.type = 'color';
        input.value = normalizeHex(previewState.values[param.key], '#26F7FF');
      } else if (param.type === 'checkbox') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(previewState.values[param.key]);
      } else if (param.type === 'select' && Array.isArray(param.options)) {
        input = document.createElement('select');
        for (const option of param.options) {
          const opt = document.createElement('option');
          opt.value = String(option.value);
          opt.textContent = option.label || option.value;
          input.appendChild(opt);
        }
        input.value = String(previewState.values[param.key]);
      } else {
        input = document.createElement('input');
        input.type = 'range';
        input.min = String(param.min ?? 0);
        input.max = String(param.max ?? 100);
        input.step = String(param.step ?? 1);
        input.value = String(previewState.values[param.key]);
      }
      input.dataset.previewParam = param.key;
      label.appendChild(input);
      const value = document.createElement('b');
      const raw = previewState.values[param.key];
      value.textContent = `${raw}${param.ui?.unit || ''}`;
      value.dataset.previewValue = param.key;
      label.appendChild(value);
      previewParams.appendChild(label);
    }
  };
  const handlePreviewParamInput = (event) => {
    const input = event.target.closest('[data-preview-param]');
    if (!input) return;
    const key = input.dataset.previewParam;
    let value;
    if (input.type === 'checkbox') value = input.checked;
    else if (input.type === 'color') value = normalizeHex(input.value, '#26F7FF');
    else if (input.tagName === 'SELECT') value = input.value;
    else if (input.type === 'range') value = Number(input.value);
    else value = input.value;
    previewState.values[key] = value;
    const valueEl = previewParams.querySelector(`[data-preview-value="${key}"]`);
    if (valueEl) {
      const param = (previewState.contract?.params || []).find((item) => item.key === key);
      valueEl.textContent = `${value}${param?.ui?.unit || ''}`;
    }
    if (!previewState.playing) drawPreview();
  };
  previewParams.oninput = handlePreviewParamInput;
  previewParams.onchange = handlePreviewParamInput;
  const resetPreviewValues = () => {
    previewState.values = { ...previewState.defaults };
    renderPreviewParams();
    drawPreview();
  };
  const closePreview = () => {
    stopPreviewLoop();
    previewOverlay.hidden = true;
    previewState.module = null;
    previewState.contract = null;
    previewParams.innerHTML = '';
    previewError.textContent = '';
  };
  const openPreview = async () => {
    previewOverlay.hidden = false;
    previewError.textContent = '';
    previewParams.innerHTML = '';
    previewInfo.textContent = '正在生成运行时预览…';
    previewNote.textContent = '按真实运行时参数渲染，修改参数会立即刷新。';
    previewState.module = null;
    previewState.time = 0;
    previewState.last = 0;
    previewState.playing = true;
    previewPlayButton.textContent = '暂停';
    stopPreviewLoop();
    try {
      const preview = await buildPreviewSource();
      const blob = new Blob([preview.source], { type: 'text/javascript' });
      const url = URL.createObjectURL(blob);
      let module;
      try {
        module = await import(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (typeof module.draw !== 'function') throw new Error('生成的预览模块缺少 draw 入口');
      previewState.module = module;
      previewState.contract = preview.contract;
      previewState.kind = preview.kind;
      previewState.defaults = {};
      for (const param of preview.contract.params || []) {
        previewState.defaults[param.key] = param.default;
      }
      previewState.values = { ...previewState.defaults };
      previewInfo.textContent = preview.kind;
      renderPreviewParams();
      drawPreview();
      previewState.raf = requestAnimationFrame(previewTick);
    } catch (error) {
      previewInfo.textContent = '预览失败';
      previewError.textContent = error?.message || '无法生成预览';
      previewState.module = null;
    }
  };
  $('#esPreview').addEventListener('click', openPreview);
  $('#esPreviewClose').addEventListener('click', closePreview);
  previewOverlay.addEventListener('click', (event) => {
    if (event.target === previewOverlay) closePreview();
  });
  previewPlayButton.addEventListener('click', () => {
    previewState.playing = !previewState.playing;
    previewPlayButton.textContent = previewState.playing ? '暂停' : '继续';
    if (previewState.playing) {
      previewState.last = 0;
      previewState.raf = requestAnimationFrame(previewTick);
    } else {
      stopPreviewLoop();
      drawPreview();
    }
  });
  $('#esPreviewReset').addEventListener('click', () => {
    previewState.time = 0;
    previewState.last = 0;
    resetPreviewValues();
  });

  const generate = async (importAfter) => {
    try {
      const current = clone(state.ast);
      current.name = nameInput.value.trim() || '我的手绘元素';
      current.categoryPath = categoryInput.value.split('/').map((v) => v.trim()).filter(Boolean);
      current.timeline = normalizeTimeline(current.timeline);
      let artifacts;
      if (state.sequence.dataUrls.length >= 2) {
        setStatus('正在烘焙序列帧并生成 RGB565 资源…');
        const dataUrls = [...state.sequence.dataUrls];
        current.sequence = { frames: dataUrls, fps: state.sequence.fps, loop: state.sequence.loop, compress: state.sequence.compress };
        const frames = await Promise.all(dataUrls.map((url) => rasterPixels(url)));
        artifacts = buildSpriteArtifacts(current, current.name, current.categoryPath.join('/'), frames, dataUrls);
      } else if (hasImageLayers()) {
        setStatus('正在烘焙位图并生成 RGB565 资源…');
        const dataUrl = await rasterDataUrl();
        const pixels = await rasterPixels(dataUrl);
        current.raster = dataUrl;
        artifacts = buildRasterArtifacts(current, current.name, current.categoryPath.join('/'), dataUrl, pixels);
      } else {
        current.layers = readLayers();
        artifacts = buildArtifacts(current, current.name, current.categoryPath.join('/'));
      }
      if (importAfter && typeof onImport === 'function') {
        onImport(artifacts.manifest, artifacts.fileName);
        setStatus('已生成元素包，请在导入弹窗中确认分类并导入。', 'ok');
      } else {
        downloadBlob(new Blob([artifacts.zip], { type: 'application/zip' }), artifacts.fileName);
        setStatus(`已下载 ${artifacts.fileName}`, 'ok');
      }
    } catch (error) {
      setStatus(error?.message || '生成失败', 'error');
    }
  };
  $('#esDownloadCpe').addEventListener('click', () => generate(false));
  $('#esImportCpe').addEventListener('click', () => generate(true));
  $('#esUploadImage').addEventListener('click', () => imageInput.click());
  imageInput.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      if (!dataUrl) throw new Error('无法读取图片');
      await addImageFromDataUrl(dataUrl);
      setStatus('位图已添加；生成时会自动烘焙为 RGB565 元素资源。', 'ok');
    } catch (error) {
      setStatus(error?.message || '图片加载失败', 'error');
    }
  });
  $('#esUploadFrames').addEventListener('click', () => frameInput.click());
  frameInput.addEventListener('change', async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    try {
      setStatus('正在归一化序列帧…');
      const dataUrls = [];
      for (const file of files) {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        if (dataUrl) dataUrls.push(await normalizeFrameDataUrl(dataUrl));
      }
      state.sequence.dataUrls = dataUrls;
      state.sequence.frames = dataUrls;
      state.sequence.selected = 0;
      frameFps.value = String(state.sequence.fps);
      frameLoop.checked = state.sequence.loop;
      renderFrameList();
      await showSequenceFrame(0);
      setStatus(`已添加 ${dataUrls.length} 帧；生成时会烘焙为设备端序列帧。`, 'ok');
    } catch (error) {
      setStatus(error?.message || '序列帧加载失败', 'error');
    }
  });
  $('#esClearFrames').addEventListener('click', () => {
    state.sequence.dataUrls = [];
    state.sequence.frames = [];
    state.sequence.selected = 0;
    renderFrameList();
    fabricCanvas.discardActiveObject();
    fabricCanvas.clear();
    fabricCanvas.backgroundColor = null;
    fabricCanvas.requestRenderAll();
    setStatus('序列帧已清空', 'ok');
  });
  frameFps.addEventListener('input', () => {
    state.sequence.fps = clamp(Number(frameFps.value) || 12, 1, 60);
  });
  frameLoop.addEventListener('change', () => {
    state.sequence.loop = frameLoop.checked;
  });
  frameCompress.addEventListener('change', () => {
    state.sequence.compress = frameCompress.checked;
  });
  frameList.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-frame-index]');
    if (!button) return;
    try {
      await showSequenceFrame(Number(button.dataset.frameIndex));
    } catch (error) {
      setStatus(error?.message || '帧预览失败', 'error');
    }
  });
  glowEnabled.addEventListener('change', () => { state.effects.glow = glowEnabled.checked; });
  glowRadius.addEventListener('input', () => {
    state.effects.radius = clamp(Number(glowRadius.value) || 14, 2, 40);
    glowRadiusValue.textContent = String(state.effects.radius);
  });
  glowColor.addEventListener('input', () => {
    state.effects.color = normalizeHex(glowColor.value, '#26F7FF');
  });
  rasterStatic.addEventListener('change', () => {
    state.ast.rasterStatic = rasterStatic.checked;
  });
  $('#esSaveProject').addEventListener('click', async () => {
    try {
      let current;
      if (state.sequence.dataUrls.length >= 2) {
        current = { ...clone(state.ast), sequence: { ...state.sequence, frames: [...state.sequence.dataUrls] }, layers: [] };
      } else if (hasImageLayers()) {
        current = { ...clone(state.ast), raster: await rasterDataUrl(), layers: readLayers(), effects: { ...state.effects } };
      } else {
        current = { ...currentAst(), effects: { ...state.effects } };
      }
      current.name = nameInput.value.trim() || current.name;
      downloadBlob(new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' }), `${slugify(current.name || 'element')}.json`);
    } catch (error) {
      setStatus(error?.message || '保存工程失败', 'error');
    }
  });
  $('#esLoadProject').addEventListener('click', () => $('#esProjectFile').click());
  $('#esProjectFile').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.format !== 'CyberPrism DIY Element' || !Array.isArray(data.layers)) throw new Error('不是元素工坊工程文件');
      state.ast = data;
      state.ast.layers = (data.layers || []).map((layer) => normalizeLayer(layer, data.colors || {})).filter(Boolean);
      state.ast.raster = typeof data.raster === 'string' ? data.raster : '';
      delete state.ast.colors;
      state.ast.motion = { type: data.motion?.type || 'none', amplitude: Number(data.motion?.amplitude) || 0, speed: Number(data.motion?.speed) || 1 };
      state.ast.timeline = normalizeTimeline(data.timeline);
      state.ast.rasterStatic = data.rasterStatic === true;
      rasterStatic.checked = state.ast.rasterStatic;
      const sequenceFrames = Array.isArray(data.sequence?.frames) ? data.sequence.frames.filter((item) => typeof item === 'string') : [];
      state.sequence = {
        dataUrls: sequenceFrames,
        frames: sequenceFrames,
        fps: clamp(Number(data.sequence?.fps) || 12, 1, 60),
        loop: data.sequence?.loop !== false,
        compress: data.sequence?.compress === true,
        selected: 0,
      };
      frameFps.value = String(state.sequence.fps);
      frameLoop.checked = state.sequence.loop;
      frameCompress.checked = state.sequence.compress;
      renderFrameList();
      state.effects = {
        glow: Boolean(data.effects?.glow),
        radius: clamp(Number(data.effects?.radius) || 14, 2, 40),
        color: normalizeHex(data.effects?.color, '#26F7FF'),
      };
      glowEnabled.checked = state.effects.glow;
      glowRadius.value = String(state.effects.radius);
      glowRadiusValue.textContent = String(state.effects.radius);
      glowColor.value = state.effects.color;
      nameInput.value = state.ast.name || '';
      categoryInput.value = (state.ast.categoryPath || []).join('/');
      motionType.value = state.ast.motion.type;
      motionAmp.value = String(state.ast.motion.amplitude);
      motionAmpValue.textContent = String(state.ast.motion.amplitude);
      motionSpeed.value = String(Math.round(state.ast.motion.speed * 100));
      motionSpeedValue.textContent = `${state.ast.motion.speed.toFixed(1)}x`;
      fabricCanvas.discardActiveObject();
      fabricCanvas.clear();
      fabricCanvas.backgroundColor = null;
      if (state.sequence.dataUrls.length >= 2) {
        await showSequenceFrame(0);
      } else if (state.ast.raster) {
        await addImageFromDataUrl(state.ast.raster, { fit: false });
      } else {
        rebuildLayers(state.ast.layers);
      }
      state.history = [JSON.stringify(readLayers())];
      state.future = [];
      renderTimeline();
      setStatus('工程已加载', 'ok');
    } catch (error) {
      setStatus(error?.message || '加载工程失败', 'error');
    }
  });
  root.querySelector('.es-close').addEventListener('click', () => {
    closePreview();
    fabricCanvas.dispose();
    root.remove();
  });
  root.addEventListener('click', (event) => {
    if (event.target === root) {
      closePreview();
      fabricCanvas.dispose();
      root.remove();
    }
  });
  const keyHandler = (event) => {
    if (!root.isConnected) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.key === 'Escape') {
      if (document.querySelector('.cpe-overlay')) return;
      if (!previewOverlay.hidden) {
        event.preventDefault();
        closePreview();
        return;
      }
      event.preventDefault();
      root.remove();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const objects = activeObjects();
      if (!objects.length) return;
      event.preventDefault();
      for (const obj of objects) fabricCanvas.remove(obj);
      fabricCanvas.discardActiveObject();
      fabricCanvas.requestRenderAll();
      commitHistory();
      renderLayerList();
    }
  };
  document.addEventListener('keydown', keyHandler);
  const originalRemove = root.remove.bind(root);
  root.remove = () => {
    closePreview();
    document.removeEventListener('keydown', keyHandler);
    try { fabricCanvas.dispose(); } catch { /* ignore */ }
    originalRemove();
  };
  setTool('select');
  motionType.value = state.ast.motion.type;
  motionAmp.value = String(state.ast.motion.amplitude);
  motionAmpValue.textContent = String(state.ast.motion.amplitude);
  motionSpeed.value = String(Math.round(state.ast.motion.speed * 100));
  motionSpeedValue.textContent = `${state.ast.motion.speed.toFixed(1)}x`;
  glowEnabled.checked = state.effects.glow;
  glowRadius.value = String(state.effects.radius);
  glowRadiusValue.textContent = String(state.effects.radius);
  glowColor.value = state.effects.color;
  rasterStatic.checked = state.ast.rasterStatic === true;
  frameFps.value = String(state.sequence.fps);
  frameLoop.checked = state.sequence.loop;
  frameCompress.checked = state.sequence.compress;
  renderFrameList();
  renderTimeline();
  renderLayerList();
  syncStyleInputs();
  state.history = [JSON.stringify(readLayers())];
  state.future = [];
  return root;
}
