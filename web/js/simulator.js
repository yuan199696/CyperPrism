/**
 * Device simulator: draws a 1.54" TFT module and a 30 mm beam-splitter cube
 * in a canvas, using an orthographic 3D projection so the whole rig can be
 * orbited with the mouse. The live scene is rendered offscreen at 320×320
 * (same engines as the firmware) and mapped onto both the panel and the
 * floating virtual image.
 */

import { createScene } from './scenes.js';
import { hexToRgb } from './text.js';

const TW = 320;
const TH = 320;
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const VIEWS = {
  front: { yaw: 0, pitch: 0.13 },
  hero: { yaw: -0.58, pitch: 0.2 },
  top: { yaw: -0.28, pitch: 0.52 },
};

const CUBE_FACES = [
  { idx: [0, 1, 2, 3], normal: [0, 0, 1] },
  { idx: [5, 4, 7, 6], normal: [0, 0, -1] },
  { idx: [1, 5, 6, 2], normal: [1, 0, 0] },
  { idx: [4, 0, 3, 7], normal: [-1, 0, 0] },
  { idx: [3, 2, 6, 7], normal: [0, 1, 0] },
  { idx: [4, 5, 1, 0], normal: [0, -1, 0] },
];

const CUBE_VERTS = [
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
];

const CUBE_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const PANEL = { x: 0.02, y: -1.34, z: 0.8, hw: 1.06, hh: 0.92, tilt: 55 * (Math.PI / 180) };
const LIGHT = (() => {
  const v = [-0.38, 0.76, 0.54];
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len];
})();

function makeRotation(yaw, pitch) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cx = Math.cos(pitch);
  const sx = Math.sin(pitch);
  return ([x, y, z]) => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
  };
}

export function createSimulator({ isOnline, getStatus, inline = false, onRibbonGuide } = {}) {
  const overlay = inline ? null : document.getElementById('simOverlay');
  if (!inline && !overlay) return { open() {}, close() {}, update() {}, action() { return false; }, setMask() {}, isOpen: () => false };

  const stage = document.getElementById('simStage');
  const canvas = document.getElementById('simCanvas');
  const ctx = canvas?.getContext('2d');
  if (!stage || !canvas || !ctx) return { open() {}, close() {}, update() {}, action() { return false; }, setMask() {}, isOpen: () => false };

  const source = document.createElement('canvas');
  source.width = TW;
  source.height = TH;
  const sourceCtx = source.getContext('2d');
  let maskSide = 0;
  let maskPercent = 0;
  let scaleFillOn = false;

  const el = {
    caption: document.getElementById('simCaption'),
    status: document.getElementById('simStatusText'),
    appName: document.getElementById('simAppName'),
    appType: document.getElementById('simAppType'),
    boards: document.getElementById('simBoards'),
    link: document.getElementById('simMetricLink'),
    rssi: document.getElementById('simMetricRssi'),
    heap: document.getElementById('simMetricHeap'),
    brightness: document.getElementById('simBrightness'),
    brightnessValue: document.getElementById('simBrightnessValue'),
    beam: document.getElementById('simBeam'),
    power: document.getElementById('simPower'),
    close: document.getElementById('simClose'),
    views: Array.from(document.querySelectorAll('.sim-views [data-view]')),
  };

  const setText = (node, text) => {
    if (node) node.textContent = text;
  };

  let app = null;
  let params = {};
  let scene = null;
  let running = false;
  let raf = 0;
  let lastFrame = 0;
  let metaTimer = 0;

  let yaw = VIEWS.hero.yaw;
  let pitch = VIEWS.hero.pitch;
  let targetYaw = null;
  let targetPitch = null;
  let velYaw = 0;
  let velPitch = 0;
  let zoom = 1;
  let autoSpin = true;
  let dragging = false;
  let brightness = 100;
  let powered = true;
  let showBeam = true;
  let pointer = { x: 0.5, y: 0.4, active: false };

  let W = 0;
  let H = 0;
  let dpr = 1;
  let S = 120;
  let cx = 0;
  let cy = 0;
  let accent = [16, 224, 234];
  let ribbonGuide = { x: 0, y: 0, dx: 0, dy: 0 };
  let lastRibbonGuide = null;

  /* ------------------------------- geometry ------------------------------- */

  function projectFactory() {
    const rot = makeRotation(yaw, pitch);
    return {
      rot,
      P: (p) => {
        const r = rot(p);
        return { x: cx + r[0] * S, y: cy - r[1] * S, z: r[2] };
      },
    };
  }

  function panelPoint(P, u, v, su, sv, inset = 1) {
    const hw = PANEL.hw * inset;
    const hh = PANEL.hh * inset;
    return P([
      PANEL.x + u[0] * su * hw + v[0] * sv * hh,
      PANEL.y + u[1] * su * hw + v[1] * sv * hh,
      PANEL.z + u[2] * su * hw + v[2] * sv * hh,
    ]);
  }

  function panelAxes() {
    return {
      u: [1, 0, 0],
      v: [0, Math.cos(PANEL.tilt), -Math.sin(PANEL.tilt)],
    };
  }

  function polygon(points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
  }

  function textureQuad(tex, a, b, c, { alpha = 1, blur = 0, dim = 0, scan = true, composite = '' } = {}) {
    const ux = (b.x - a.x) / TW;
    const uy = (b.y - a.y) / TW;
    const vx = (c.x - a.x) / TH;
    const vy = (c.y - a.y) / TH;
    ctx.save();
    ctx.setTransform(dpr * ux, dpr * uy, dpr * vx, dpr * vy, dpr * a.x, dpr * a.y);
    ctx.globalAlpha = alpha;
    if (composite) ctx.globalCompositeOperation = composite;
    if (blur) {
      ctx.filter = `blur(${blur}px)`;
      ctx.drawImage(tex, 0, 0);
    } else {
      ctx.drawImage(tex, 0, 0);
      if (scan) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.17)';
        for (let y = 0; y < TH; y += 3) ctx.fillRect(0, y, TW, 1);
      }
      if (dim > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${dim})`;
        ctx.fillRect(0, 0, TW, TH);
      }
    }
    ctx.restore();
  }

  /* --------------------------------- scene --------------------------------- */

  function buildScene() {
    scene = createScene(source, app.type, params, app);
    // 主页模拟器把 320×320 逻辑画面画在离屏 source 上，再投影到可见 #simCanvas。
    // 键盘打字等需要真实输入焦点的元素据此把点击绑定到可见画布（点击后聚焦
    // 隐藏 textarea，支持中文输入法）；没有这个映射时点模拟器画面不会聚焦。
    try { source.__cyberprismHostCanvas = canvas; } catch { /* ignore */ }
  }

  function applyMask() {
    if (!sourceCtx || maskSide === 0 || maskPercent <= 0) return;
    const top = Math.round(TH * maskPercent / 100);
    const left = Math.round(TW * maskPercent / 100);
    sourceCtx.save();
    sourceCtx.setTransform(1, 0, 0, 1, 0, 0);
    sourceCtx.globalAlpha = 1;
    sourceCtx.globalCompositeOperation = 'source-over';
    sourceCtx.fillStyle = '#000';
    if (maskSide === 1 || maskSide === 5) sourceCtx.fillRect(0, 0, TW, top);
    if (maskSide === 2 || maskSide === 5) sourceCtx.fillRect(0, TH - top, TW, top);
    if (maskSide === 3 || maskSide === 5) sourceCtx.fillRect(0, 0, left, TH);
    if (maskSide === 4 || maskSide === 5) sourceCtx.fillRect(TW - left, 0, left, TH);
    sourceCtx.restore();
  }

  function setMask(side, percent) {
    maskSide = Math.max(0, Math.min(5, Math.round(Number(side) || 0)));
    maskPercent = Math.max(0, Math.min(20, Math.round(Number(percent) || 0)));
  }

  function setScaleFill(on) {
    scaleFillOn = Boolean(on);
    updateMeta();
  }

  /* --------------------------------- render -------------------------------- */

  function drawShadow() {
    const y = cy + S * 1.72;
    const g = ctx.createRadialGradient(cx, y, S * 0.1, cx, y, S * 1.9);
    g.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
    g.addColorStop(0.6, 'rgba(0, 0, 0, 0.24)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, 0.3);
    ctx.translate(-cx, -y);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, y, S * 1.9, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawRibbon(P, u, v) {
    const start = panelPoint(P, u, v, 1, -1, 0.98);
    const p1 = { x: start.x + S * 0.34, y: start.y + S * 0.22 };
    const p2 = { x: W * 0.84, y: H * 0.82 };
    const p3 = { x: W * 0.96, y: H * 1.04 };
    // 记录排线从画布边缘出去的位置与切线，供页面上的连接引导线接续
    const curve = (t) => {
      const mt = 1 - t;
      return {
        x: mt * mt * mt * start.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
        y: mt * mt * mt * start.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
      };
    };
    const derivative = (t) => {
      const mt = 1 - t;
      return {
        x: 3 * mt * mt * (p1.x - start.x) + 6 * mt * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
        y: 3 * mt * mt * (p1.y - start.y) + 6 * mt * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
      };
    };
    const inside = (pt) => pt.x >= 0 && pt.x <= W && pt.y >= 0 && pt.y <= H;
    if (inside(start)) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (inside(curve(mid))) lo = mid;
        else hi = mid;
      }
      const pt = curve(lo);
      const d = derivative(lo);
      const len = Math.hypot(d.x, d.y) || 1;
      ribbonGuide = { x: pt.x, y: pt.y, dx: d.x / len, dy: d.y / len };
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(7, 11, 15, 0.96)';
    ctx.lineWidth = Math.max(9, S * 0.15);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120, 190, 165, 0.16)';
    for (let i = -1; i <= 1; i++) {
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(start.x + i * 3, start.y);
      ctx.bezierCurveTo(p1.x + i * 3, p1.y, p2.x + i * 3, p2.y, p3.x + i * 3, p3.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPanel(P, u, v) {
    const bl = panelPoint(P, u, v, -1, -1);
    const br = panelPoint(P, u, v, 1, -1);
    const tr = panelPoint(P, u, v, 1, 1);
    const tl = panelPoint(P, u, v, -1, 1);

    const pcb = ctx.createLinearGradient(tl.x, tl.y, bl.x, bl.y);
    pcb.addColorStop(0, '#141d24');
    pcb.addColorStop(0.5, '#0b1218');
    pcb.addColorStop(1, '#070c11');
    ctx.save();
    ctx.fillStyle = pcb;
    polygon([bl, br, tr, tl]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 140, 160, 0.32)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // mounting holes
    const holes = [
      panelPoint(P, u, v, -1, -1, 0.92),
      panelPoint(P, u, v, 1, -1, 0.92),
      panelPoint(P, u, v, 1, 1, 0.92),
      panelPoint(P, u, v, -1, 1, 0.92),
    ];
    for (const h of holes) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, Math.max(2, S * 0.028), 0, TAU);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150, 190, 200, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // screen recess
    const sbl = panelPoint(P, u, v, -1, -1, 0.8);
    const sbr = panelPoint(P, u, v, 1, -1, 0.8);
    const str = panelPoint(P, u, v, 1, 1, 0.8);
    const stl = panelPoint(P, u, v, -1, 1, 0.8);
    ctx.fillStyle = '#010305';
    polygon([sbl, sbr, str, stl]);
    ctx.fill();

    if (powered) {
      const mid = panelPoint(P, u, v, 0, 0, 0.8);
      const glow = ctx.createRadialGradient(mid.x, mid.y, 2, mid.x, mid.y, S * 1.15);
      glow.addColorStop(0, `rgba(${accent[0]},${accent[1]},${accent[2]},0.16)`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, S * 1.15, 0, TAU);
      ctx.fill();
      ctx.restore();

      textureQuad(source, stl, str, sbl, {
        alpha: 1,
        dim: (1 - brightness / 100) * 0.55,
      });
    }

    // FPC connector on the PCB edge
    const ibl = panelPoint(P, u, v, -0.26, -0.97);
    const ibr = panelPoint(P, u, v, 0.26, -0.97);
    const itr = panelPoint(P, u, v, 0.26, -0.74);
    const itl = panelPoint(P, u, v, -0.26, -0.74);
    ctx.fillStyle = 'rgba(6, 9, 12, 0.95)';
    polygon([ibl, ibr, itr, itl]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 190, 200, 0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // glass sheen across the LCD
    ctx.save();
    polygon([sbl, sbr, str, stl]);
    ctx.clip();
    const sheen = ctx.createLinearGradient(stl.x, stl.y, sbr.x, sbr.y);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
    sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.02)');
    sheen.addColorStop(0.62, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(120, 220, 255, 0.05)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // panel edge highlight
    ctx.save();
    ctx.strokeStyle = 'rgba(190, 235, 250, 0.16)';
    ctx.lineWidth = 1;
    polygon([bl, br, tr, tl]);
    ctx.stroke();
    ctx.restore();
  }

  function drawCubeImage(P) {
    const half = 0.87;
    const z = 0.18;
    const center = P([0, 0, z]);
    const tl = P([-half, half, z]);
    const tr = P([half, half, z]);
    const bl = P([-half, -half, z]);

    const glow = ctx.createRadialGradient(center.x, center.y, 2, center.x, center.y, S * 1.6);
    glow.addColorStop(0, `rgba(${accent[0]},${accent[1]},${accent[2]},0.34)`);
    glow.addColorStop(0.55, `rgba(${accent[0]},${accent[1]},${accent[2]},0.09)`);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center.x, center.y, S * 1.6, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (!powered) return;

    textureQuad(source, tl, tr, bl, {
      alpha: 0.5,
      blur: 8,
      composite: 'lighter',
    });
    textureQuad(source, tl, tr, bl, {
      alpha: 1,
      dim: (1 - brightness / 100) * 0.5,
    });
  }

  function drawCubeGlare() {
    if (!pointer.active) return;
    const gx = pointer.x * W;
    const gy = pointer.y * H;
    const r = Math.max(S * 0.9, 80);
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
    g.addColorStop(0.5, 'rgba(190, 245, 255, 0.04)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBeam(P) {
    if (!showBeam || !powered) return;
    const a = P([0, -0.1, 0.15]);
    const b = P([-0.75, -1.15, 0.7]);
    const c = P([0.75, -1.15, 0.7]);
    const g = ctx.createLinearGradient(a.x, a.y, (b.x + c.x) / 2, (b.y + c.y) / 2);
    g.addColorStop(0, `rgba(${accent[0]},${accent[1]},${accent[2]},0.18)`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if ('filter' in ctx) ctx.filter = `blur(${Math.max(4, S * 0.06)}px)`;
    ctx.fillStyle = g;
    polygon([a, b, c]);
    ctx.fill();
    ctx.restore();
  }

  function drawCube(P) {
    const rot = makeRotation(yaw, pitch);
    const verts2d = CUBE_VERTS.map((v) => P(v));
    const verts3d = CUBE_VERTS.map((v) => rot(v));

    const items = CUBE_FACES.map((face) => {
      const depth = face.idx.reduce((sum, i) => sum + verts3d[i][2], 0) / 4;
      const n = rot(face.normal);
      const lit = 0.35 + 0.65 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      return {
        depth,
        draw() {
          const pts = face.idx.map((i) => verts2d[i]);
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.closePath();
          const alpha = 0.06 + lit * 0.085;
          const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[2].x, pts[2].y);
          grad.addColorStop(0, `rgba(190, 236, 255, ${(alpha * 1.25).toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(150, 210, 235, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, `rgba(95, 150, 180, ${(alpha * 0.7).toFixed(3)})`);
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.strokeStyle = `rgba(205, 245, 255, ${(0.16 + lit * 0.16).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        },
      };
    });

    items.push({ depth: 0.18, draw: () => drawCubeImage(P) });
    items.sort((a, b) => a.depth - b.depth);

    // soft halo behind the glass
    const halo = ctx.createRadialGradient(cx, cy, S * 0.2, cx, cy, S * 2.1);
    halo.addColorStop(0, 'rgba(60, 190, 215, 0.1)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, S * 2.1, 0, TAU);
    ctx.fill();
    ctx.restore();

    for (const item of items) item.draw();

    // crisp glass wireframe
    ctx.save();
    ctx.strokeStyle = 'rgba(205, 245, 255, 0.62)';
    ctx.lineWidth = 1.3;
    ctx.shadowColor = 'rgba(90, 230, 255, 0.7)';
    ctx.shadowBlur = 15;
    for (const [a, b] of CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2d[a].x, verts2d[a].y);
      ctx.lineTo(verts2d[b].x, verts2d[b].y);
      ctx.stroke();
    }
    ctx.restore();

    // inner refraction accent along the front edges
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(${accent[0]},${accent[1]},${accent[2]},0.13)`;
    ctx.lineWidth = 2;
    for (const [a, b] of CUBE_EDGES) {
      ctx.beginPath();
      ctx.moveTo(verts2d[a].x, verts2d[a].y);
      ctx.lineTo(verts2d[b].x, verts2d[b].y);
      ctx.stroke();
    }
    ctx.restore();

    // hologram bleed through the front glass
    if (powered) {
      const half = 0.8;
      const z = 0.22;
      const tl = P([-half, half, z]);
      const tr = P([half, half, z]);
      const bl = P([-half, -half, z]);
      textureQuad(source, tl, tr, bl, { alpha: 0.14, blur: 5, composite: 'lighter' });
    }
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    S = Math.min(W * 0.215, H * 0.27) * zoom;
    cx = W * 0.5;
    cy = H * 0.42;

    const { P } = projectFactory();
    const { u, v } = panelAxes();

    drawShadow();
    drawRibbon(P, u, v);
    drawCube(P);
    drawBeam(P);
    drawPanel(P, u, v);
    drawCubeGlare();

    if (typeof onRibbonGuide === 'function') {
      const prev = lastRibbonGuide;
      const moved = !prev
        || Math.abs(prev.x - ribbonGuide.x) > 0.5
        || Math.abs(prev.y - ribbonGuide.y) > 0.5
        || Math.abs(prev.dx - ribbonGuide.dx) > 0.01
        || Math.abs(prev.dy - ribbonGuide.dy) > 0.01;
      if (moved) {
        lastRibbonGuide = { ...ribbonGuide };
        onRibbonGuide(lastRibbonGuide);
      }
    }
  }

  /* --------------------------------- loop ---------------------------------- */

  function step(dt) {
    if (targetYaw !== null && targetPitch !== null) {
      yaw += (targetYaw - yaw) * 0.16;
      pitch += (targetPitch - pitch) * 0.16;
      if (Math.abs(targetYaw - yaw) < 0.002 && Math.abs(targetPitch - pitch) < 0.002) {
        yaw = targetYaw;
        pitch = targetPitch;
        targetYaw = null;
        targetPitch = null;
      }
    } else if (!dragging) {
      yaw += velYaw;
      pitch += velPitch;
      velYaw *= 0.9;
      velPitch *= 0.9;
      if (Math.abs(velYaw) < 0.0002) velYaw = 0;
      if (Math.abs(velPitch) < 0.0002) velPitch = 0;
    }
    if (autoSpin && !dragging && targetYaw === null) yaw += dt * 0.00009;
    pitch = clamp(pitch, -0.7, 0.95);
  }

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (!lastFrame) lastFrame = now;
    const dt = Math.min(60, now - lastFrame);
    if (dt < 30) return;
    lastFrame = now;
    try {
      scene?.draw(now, dt);
    } catch (err) {
      console.error(err);
    }
    applyMask();
    step(dt);
    render();
  }

  /* -------------------------------- resize --------------------------------- */

  function resize() {
    const rect = stage.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(resize).observe(stage);
  } else {
    window.addEventListener('resize', resize);
  }

  /* ------------------------------ interaction ------------------------------ */

  function setView(name) {
    const view = VIEWS[name] || VIEWS.hero;
    targetYaw = view.yaw;
    targetPitch = view.pitch;
    autoSpin = false;
    el.views.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.view === name));
  }

  function resetView() {
    zoom = 1;
    setView('hero');
    toastHint('视角已复位');
  }

  let hintTimer = 0;
  function toastHint(message) {
    setText(el.status, message);
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(updateMeta, 1400);
  }

  let dragX = 0;
  let dragY = 0;

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    dragging = true;
    autoSpin = false;
    targetYaw = null;
    targetPitch = null;
    velYaw = 0;
    velPitch = 0;
    dragX = event.clientX;
    dragY = event.clientY;
    stage.setPointerCapture?.(event.pointerId);
    pointer.active = true;
    const rect = stage.getBoundingClientRect();
    pointer.x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    pointer.y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
  });

  stage.addEventListener('pointermove', (event) => {
    const rect = stage.getBoundingClientRect();
    pointer.x = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    pointer.y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    pointer.active = true;
    if (!dragging) return;
    const dx = event.clientX - dragX;
    const dy = event.clientY - dragY;
    dragX = event.clientX;
    dragY = event.clientY;
    yaw += dx * 0.0062;
    pitch = clamp(pitch + dy * 0.005, -0.7, 0.95);
    velYaw = dx * 0.0062 * 0.6;
    velPitch = dy * 0.005 * 0.6;
  });

  const endDrag = () => {
    dragging = false;
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('pointerleave', () => {
    pointer.active = false;
    dragging = false;
  });

  stage.addEventListener('wheel', (event) => {
    event.preventDefault();
    zoom = clamp(zoom * (event.deltaY > 0 ? 0.93 : 1.07), 0.6, 1.7);
  }, { passive: false });

  stage.addEventListener('dblclick', resetView);

  el.views.forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  el.beam?.addEventListener('click', () => {
    showBeam = !showBeam;
    el.beam.setAttribute('aria-pressed', String(showBeam));
  });

  el.power?.addEventListener('click', () => {
    powered = !powered;
    el.power.setAttribute('aria-pressed', String(powered));
    toastHint(powered ? '屏幕已点亮' : '屏幕已关闭');
  });

  el.brightness?.addEventListener('input', () => {
    brightness = Number(el.brightness.value) || 100;
    setText(el.brightnessValue, `${brightness}%`);
  });

  /* --------------------------------- meta ---------------------------------- */

  function updateMeta() {
    if (!app) return;
    const fps = params.fps ?? 12;
    setText(el.caption, `${String(app.en || app.type).toUpperCase()} · ${fps} FPS · 320 × 320${scaleFillOn ? ' · 缩放铺满' : ''}`);
    setText(el.appName, app.name);
    setText(el.appType, String(app.en || app.type).toUpperCase());
    if (el.boards) {
      const modules = Array.isArray(app.sceneModules) ? app.sceneModules : [];
      el.boards.innerHTML = modules.length
        ? `<span class="sim-boards-label">适配模组</span>${modules
            .map((mod) => `<span class="sim-board-chip">${String(mod.label || mod.name || mod)}</span>`)
            .join('')}`
        : '';
    }
    const online = isOnline?.() === true;
    setText(el.status, online ? '已连接 · 实时镜像' : '本地模拟');
    setText(el.link, online ? 'ONLINE' : 'LOCAL');
    const status = getStatus?.() || {};
    const rssi = Number(status.rssi);
    setText(el.rssi, Number.isFinite(rssi) && rssi !== 0 ? `${rssi} dBm` : '—');
    setText(el.heap, status.heap ? `${(status.heap / 1024).toFixed(1)} KB` : '—');
  }

  /* --------------------------------- open ---------------------------------- */

  function open(appInfo, appParams) {
    if (!appInfo || !appParams) return;
    app = appInfo;
    params = { ...appParams };
    accent = hexToRgb(params.accent);
    brightness = clamp(Number(params.brightness) || 100, 15, 100);
    powered = true;
    showBeam = true;
    autoSpin = true;
    zoom = 1;
    velYaw = 0;
    velPitch = 0;
    targetYaw = null;
    targetPitch = null;
    dragging = false;

    buildScene();

    if (el.brightness) el.brightness.value = String(brightness);
    setText(el.brightnessValue, `${brightness}%`);
    el.power?.setAttribute('aria-pressed', 'true');
    el.beam?.setAttribute('aria-pressed', 'true');
    el.views.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.view === 'hero'));
    updateMeta();

    if (overlay) overlay.hidden = false;
    if (!inline) document.body.classList.add('is-locked');
    resize();

    if (!running) {
      running = true;
      lastFrame = 0;
      raf = requestAnimationFrame(frame);
    }

    clearInterval(metaTimer);
    metaTimer = window.setInterval(updateMeta, 1600);
    if (!inline) requestAnimationFrame(() => el.close?.focus({ preventScroll: true }));
  }

  /** 首页内联模拟：同一应用只更新参数，切换应用时才重建场景，保留当前视角。 */
  function update(appInfo, appParams) {
    if (!appInfo || !appParams) return;
    if (!app || !scene || app.id !== appInfo.id || app.type !== appInfo.type) {
      open(appInfo, appParams);
      return;
    }
    app = appInfo;
    params = { ...appParams };
    accent = hexToRgb(params.accent);
    brightness = clamp(Number(params.brightness) || 100, 15, 100);
    try {
      scene.setParams?.(params);
    } catch (err) {
      console.warn('[sim] 参数更新失败', err);
    }
    updateMeta();
  }

  function close() {
    if (inline) return;
    if (!running && overlay.hidden) return;
    running = false;
    cancelAnimationFrame(raf);
    clearInterval(metaTimer);
    metaTimer = 0;
    scene = null;
    app = null;
    overlay.hidden = true;
    document.body.classList.remove('is-locked');
  }

  /** 触发当前场景的一次性互动动作（例如线条鱼 action('feed')）。 */
  function action(name, payload) {
    if (!scene || !name) return false;
    try {
      if (typeof scene.action === 'function') return scene.action(name, payload) !== false;
      const fn = scene[name];
      if (typeof fn === 'function') {
        fn.call(scene, payload);
        return true;
      }
    } catch (err) {
      console.warn('[sim] 场景动作失败', name, err);
    }
    return false;
  }

  /* -------------------------------- wiring --------------------------------- */

  el.close?.addEventListener('click', close);
  overlay?.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener('keydown', (event) => {
    if (inline) return;
    if (event.key === 'Escape' && !overlay.hidden) {
      event.preventDefault();
      close();
    }
  });

  return {
    open,
    close,
    update,
    action,
    setMask,
    setScaleFill,
    getRibbonGuide: () => ({ ...ribbonGuide }),
    isOpen: () => (inline ? running : Boolean(overlay && !overlay.hidden)),
  };
}
