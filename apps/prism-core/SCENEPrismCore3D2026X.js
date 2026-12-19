const W = 320;
const H = 320;
const TAU = Math.PI * 2;
const FOCAL = 300;
const CAM_DIST = 3.85;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const v3 = (x, y, z) => ({ x, y, z });
const add = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
const mul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const norm = (a) => { const l = Math.hypot(a.x, a.y, a.z) || 1; return mul(a, 1 / l); };
const rotX = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return v3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); };
const rotY = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return v3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); };
const rotZ = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return v3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); };
const rgb = (r, g, b) => `rgb(${r},${g},${b})`;
const C = {
  cyan: [0, 218, 255], magenta: [255, 32, 205], violet: [112, 88, 255],
  gold: [255, 190, 70], white: [235, 252, 255], deep: [3, 10, 24],
};
const mix = (a, b, t) => rgb(
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
);
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

const phi = (1 + Math.sqrt(5)) / 2;
const ico = [
  [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
  [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
  [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
].map((q) => mul(v3(...q), 1 / Math.hypot(1, phi) * 1.05));
const faces = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];
const edges = [];
for (const f of faces) for (let i = 0; i < 3; i += 1) {
  const a = f[i], b = f[(i + 1) % 3];
  if (!edges.some((e) => (e[0] === a && e[1] === b) || (e[0] === b && e[1] === a))) edges.push([a, b]);
}
const octa = [[0.58, 0, 0], [-0.58, 0, 0], [0, 0.58, 0], [0, -0.58, 0], [0, 0, 0.58], [0, 0, -0.58]].map((q) => v3(...q));
const octaFaces = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]];

export default {
  id: 'prism-core',
  order: 6,
  type: 'SCENEPrismCore3D2026X',
  sceneId: 'prism-core',
  sceneUid: 'SCENEPrismCore3D2026X',
  name: '棱镜核心',
  en: 'PRISM CORE',
  category: '3D',
  boards: ['esp32s3', 'esp32'],
  badge: '3D',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2 22 8v8l-10 6L2 16V8l10-6Z"></path><path d="M2 8l10 6 10-6M12 14v8"></path><path d="m7 5 10 6M17 5 7 11"></path></svg>',
  tagline: '3D 晶体核心 · 霓虹轨道 · 能量脉冲',
  defaults: {
    fps: 20,
    brightness: 100,
    fg: '#7FE8FF',
    accent: '#FF2D95',
    stars: 60,
    speed: 1,
  },
  controls: [
    { key: 'fps', label: '渲染帧率', min: 10, max: 40, step: 1, suffix: ' fps' },
    { key: 'speed', label: '旋转速度', min: 0.3, max: 2, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    let last = 0;
    let stars = [];
    let dust = [];

    const project = (q, yaw, pitch) => {
      let v = rotY(q, yaw);
      v = rotX(v, pitch);
      v.z += CAM_DIST;
      if (v.z < 0.4) return null;
      return { x: W / 2 + v.x * FOCAL / v.z, y: H / 2 - v.y * FOCAL / v.z, z: v.z };
    };

    const reset = () => {
      stars = Array.from({ length: 80 }, () => ({
        p: v3((Math.random() * 18 - 9), (Math.random() * 14 - 7), (Math.random() * 15 - 8)),
        s: 0.7 + Math.random() * 1.5,
        ph: Math.random() * TAU,
      }));
      dust = Array.from({ length: 50 }, () => ({
        r: 1.35 + Math.random() * 1.15,
        a: Math.random() * TAU,
        sp: 0.08 + Math.random() * 0.2,
        h: Math.random() * 1.1 - 0.55,
        ph: Math.random() * TAU,
        gold: Math.random() > 0.78,
      }));
    };
    reset();

    const glowLine = (x1, y1, x2, y2, color, width = 1.2) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 7;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };

    const draw = (frameNow, frameDt) => {
      const now = Number.isFinite(frameNow) ? frameNow : performance.now();
      const dt = Number.isFinite(frameDt) && frameDt > 0
        ? Math.min(0.05, frameDt / 1000)
        : last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const t = (now / 1000) * clamp(Number(p.speed) || 1, 0.3, 2);
      const aMix = 0.5 + 0.5 * Math.sin(t * 0.19);
      const bMix = 0.5 + 0.5 * Math.sin(t * 0.13 + 2);
      const primary = [Math.round(C.cyan[0] + (C.magenta[0] - C.cyan[0]) * aMix),
        Math.round(C.cyan[1] + (C.magenta[1] - C.cyan[1]) * aMix),
        Math.round(C.cyan[2] + (C.magenta[2] - C.cyan[2]) * aMix)];
      const secondary = [Math.round(C.violet[0] + (C.gold[0] - C.violet[0]) * bMix),
        Math.round(C.violet[1] + (C.gold[1] - C.violet[1]) * bMix),
        Math.round(C.violet[2] + (C.gold[2] - C.violet[2]) * bMix)];
      const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 1.55), 7);

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#010204';
      ctx.fillRect(0, 0, W, H);
      const bg = ctx.createRadialGradient(W / 2, H / 2 + 6, 8, W / 2, H / 2 + 6, 175);
      bg.addColorStop(0, mix(C.deep, primary, 0.12));
      bg.addColorStop(0.5, '#020914');
      bg.addColorStop(1, '#010204');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      for (const s of stars) {
        const q = project(s.p, 0.14 * Math.sin(t * 0.045), 0.08 * Math.sin(t * 0.06 + 1));
        if (!q) continue;
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.7 + s.ph));
        ctx.fillStyle = mix(primary, C.white, tw);
        ctx.globalAlpha = 0.2 + tw * 0.5;
        ctx.beginPath();
        ctx.arc(q.x, q.y, s.s, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 底部投影环
      for (let r = 0; r < 3; r += 1) {
        const radius = 1.18 + r * 0.28;
        ctx.strokeStyle = rgba(primary, 0.045 + r * 0.012);
        ctx.beginPath();
        let first = true;
        for (let i = 0; i <= 48; i += 1) {
          const a = i / 48 * TAU;
          const q = project(v3(Math.cos(a) * radius, 1.48, Math.sin(a) * radius),
            0.1 * Math.sin(t * 0.1), 0.18);
          if (!q) continue;
          if (first) { ctx.moveTo(q.x, q.y); first = false; } else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
      }

      // 轨道
      const orbits = [
        [1.62, 0, 0, primary, 0.8],
        [1.85, 0.62, 0.35, secondary, 0.68],
        [1.32, 0, 0, mix(primary, secondary, 0.45), 0.55],
      ];
      for (const [radius, rx, rz, col, alpha] of orbits) {
        ctx.strokeStyle = rgba(Array.isArray(col) ? col : primary, 0.18 * alpha);
        ctx.beginPath();
        let first = true;
        for (let i = 0; i <= 48; i += 1) {
          const a = i / 48 * TAU;
          let q = v3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
          q = rotZ(rotX(q, rx), rz);
          q = rotY(q, t * 0.23);
          const s = project(q, 0.14 * Math.sin(t * 0.1), 0.08 * Math.sin(t * 0.13));
          if (!s) continue;
          if (first) { ctx.moveTo(s.x, s.y); first = false; } else ctx.lineTo(s.x, s.y);
        }
        ctx.stroke();
      }

      // 尘埃
      for (const d of dust) {
        d.a += d.sp * dt;
        const r = d.r + Math.sin(t * 0.7 + d.ph) * 0.07;
        const q = project(rotY(v3(Math.cos(d.a) * r, d.h + Math.sin(t * 0.9 + d.ph) * 0.1,
          Math.sin(d.a) * r), t * 0.08), 0.12 * Math.sin(t * 0.1), 0.08 * Math.sin(t * 0.13));
        if (!q) continue;
        ctx.fillStyle = d.gold ? rgba(C.gold, 0.75) : rgba(primary, 0.75);
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.z < CAM_DIST ? 1.4 : 0.9, 0, TAU);
        ctx.fill();
      }

      // 晶体
      const yaw = t * 0.42;
      const pitch = Math.sin(t * 0.31) * 0.34;
      const roll = Math.sin(t * 0.23) * 0.18;
      const scale = 1 + beat * 0.05;
      const model = ico.map((q) => rotZ(rotX(rotY(mul(q, scale), yaw), pitch), roll));
      const light = norm(v3(0.35, 0.62, -0.76));
      const polys = [];
      for (const f of faces) {
        const a = model[f[0]], b = model[f[1]], c = model[f[2]];
        const n = norm(cross(sub(b, a), sub(c, a)));
        const lum = 0.26 + 0.74 * Math.abs(dot(n, light));
        const p0 = project(a, 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
        const p1 = project(b, 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
        const p2 = project(c, 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
        if (!(p0 && p1 && p2)) continue;
        polys.push({ p: [p0, p1, p2], z: (p0.z + p1.z + p2.z) / 3, color: mix(C.deep, primary, 0.1 + lum * 0.34) });
      }
      polys.sort((a, b) => b.z - a.z);
      for (const poly of polys) {
        ctx.fillStyle = poly.color;
        ctx.globalAlpha = 0.62;
        ctx.beginPath();
        ctx.moveTo(poly.p[0].x, poly.p[0].y);
        ctx.lineTo(poly.p[1].x, poly.p[1].y);
        ctx.lineTo(poly.p[2].x, poly.p[2].y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const [a, b] of edges) {
        const p0 = project(model[a], 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
        const p1 = project(model[b], 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
        if (p0 && p1) glowLine(p0.x, p0.y, p1.x, p1.y, mix(primary, C.white, 0.2 + beat * 0.3));
      }

      // 内层八面体
      const inner = octa.map((q) => rotZ(rotX(rotY(q, -t * 0.62), Math.sin(t * 0.4 + 1) * 0.5), t * 0.15));
      ctx.strokeStyle = rgba(secondary, 0.35);
      ctx.lineWidth = 0.8;
      for (const f of octaFaces) {
        for (let i = 0; i < 3; i += 1) {
          const p0 = project(inner[f[i]], 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
          const p1 = project(inner[f[(i + 1) % 3]], 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
          if (p0 && p1) {
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }
      }

      // 核心
      const center = project(v3(0, 0, 0), 0.16 * Math.sin(t * 0.11), 0.08 * Math.sin(t * 0.14 + 1));
      if (center) {
        const r = 12 + beat * 10;
        const glow = ctx.createRadialGradient(center.x, center.y, 1, center.x, center.y, r * 2.2);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.2, rgba(C.white, 0.9));
        glow.addColorStop(0.5, rgba(primary, 0.5));
        glow.addColorStop(1, rgba(primary, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(center.x, center.y, r * 2.2, 0, TAU);
        ctx.fill();
      }

      // HUD
      ctx.strokeStyle = rgba(primary, 0.2);
      ctx.lineWidth = 0.8;
      const m = 16, l = 24;
      for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x, y + sy * l);
        ctx.lineTo(x, y);
        ctx.lineTo(x + sx * l, y);
        ctx.stroke();
      }
    };

    draw(0, 16);
    return {
      draw,
      setParams(next) {
        p = { ...p, ...next };
      },
    };
  },
};
