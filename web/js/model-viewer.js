/**
 * Interactive STL viewer + interactive assembly guide for the Waveshare dock.
 * Pure Canvas 2D software renderer (z-buffer + directional shading); no deps.
 */

/* --------------------------------- STL parse -------------------------------- */

const stlCache = new Map();

function parseBinarySTL(buffer) {
  if (buffer.byteLength < 84) return null;
  const view = new DataView(buffer);
  const count = view.getUint32(80, true);
  if (count <= 0 || 84 + count * 50 > buffer.byteLength) return null;
  const positions = new Float32Array(count * 9);
  let offset = 84;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i += 1) {
    offset += 12; // skip stored normal (we compute exact face normals ourselves)
    for (let v = 0; v < 3; v += 1) {
      const x = view.getFloat32(offset, true);
      const y = view.getFloat32(offset + 4, true);
      const z = view.getFloat32(offset + 8, true);
      offset += 12;
      const p = i * 9 + v * 3;
      positions[p] = x;
      positions[p + 1] = y;
      positions[p + 2] = z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    offset += 2;
  }
  return {
    positions,
    triangles: count,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}

function parseAsciiSTL(buffer) {
  const text = new TextDecoder().decode(buffer);
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  const values = [];
  let m;
  while ((m = re.exec(text))) values.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (values.length < 9) return null;
  const count = Math.floor(values.length / 9);
  const positions = new Float32Array(count * 9);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < count * 9; i += 3) {
    const x = values[i], y = values[i + 1], z = values[i + 2];
    positions[i] = x; positions[i + 1] = y; positions[i + 2] = z;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return {
    positions,
    triangles: count,
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
    size: [maxX - minX, maxY - minY, maxZ - minZ],
  };
}

async function fetchSTL(url) {
  if (stlCache.has(url)) return stlCache.get(url);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`STL 加载失败（HTTP ${res.status}）`);
  const buffer = await res.arrayBuffer();
  let mesh = parseBinarySTL(buffer);
  if (!mesh) mesh = parseAsciiSTL(buffer);
  if (!mesh) throw new Error('无法解析 STL 文件');
  mesh.url = url;
  stlCache.set(url, mesh);
  return mesh;
}

/* ------------------------------- color helpers ----------------------------- */

function hexToRgb(hex) {
  const s = String(hex || '#7effe0').replace('#', '');
  return {
    r: parseInt(s.slice(0, 2), 16) || 0,
    g: parseInt(s.slice(2, 4), 16) || 0,
    b: parseInt(s.slice(4, 6), 16) || 0,
  };
}

function makeBoxMesh(w, d, h) {
  const x = w / 2, y = d / 2, z = h / 2;
  const v = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [
    [0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [3, 2, 6, 7], [0, 3, 7, 4], [1, 5, 6, 2],
  ];
  const tri = [];
  for (const [a, b, c, d2] of faces) {
    tri.push(v[a], v[b], v[c], v[a], v[c], v[d2]);
  }
  const positions = new Float32Array(tri.length * 3);
  tri.forEach((p, i) => positions.set(p, i * 3));
  return {
    positions,
    triangles: tri.length,
    min: [-x, -y, -z],
    max: [x, y, z],
    size: [w, d, h],
  };
}

function makeQuadMesh(w, h, y = 0) {
  const x = w / 2, z = h / 2;
  const positions = new Float32Array([
    -x, y, -z, x, y, -z, x, y, z,
    -x, y, -z, x, y, z, -x, y, z,
  ]);
  return { positions, triangles: 2, min: [-x, y, -z], max: [x, y, z], size: [w, 0, h] };
}

function makeTopQuadMesh(w, h, z = 0) {
  const x = w / 2, y = h / 2;
  const positions = new Float32Array([
    -x, -y, z, x, -y, z, x, y, z,
    -x, -y, z, x, y, z, -x, y, z,
  ]);
  return { positions, triangles: 2, min: [-x, -y, z], max: [x, y, z], size: [w, h, 0] };
}

/* ------------------------------ orbit renderer ----------------------------- */

class OrbitViewer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getScene = options.getScene;
    this.yaw = options.yaw ?? -0.62;
    this.pitch = options.pitch ?? 0.37;
    this.zoom = 1;
    this.autoRotate = options.autoRotate ?? false;
    this.running = false;
    this.raf = 0;
    this.last = 0;
    this.dragging = null;
    this.autoDelay = 0;
    this.resizeObserver = null;
    this.handleResize = () => this.resize();
    window.addEventListener('resize', this.handleResize);
    this.bindInput();
  }

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.dragging = { x: e.clientX, y: e.clientY };
      c.classList.add('is-dragging');
      c.setPointerCapture?.(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragging.x;
      const dy = e.clientY - this.dragging.y;
      this.dragging.x = e.clientX;
      this.dragging.y = e.clientY;
      this.yaw += dx * 0.009;
      this.pitch = Math.max(0.06, Math.min(1.32, this.pitch + dy * 0.007));
      this.render(performance.now());
    });
    const end = (e) => {
      if (!this.dragging) return;
      this.dragging = null;
      c.classList.remove('is-dragging');
      if (e?.pointerId !== undefined) {
        try { c.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      }
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', (e) => { if (e.buttons === 0) end(e); });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.55, Math.min(2.4, this.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      this.render(performance.now());
    }, { passive: false });
    c.addEventListener('dblclick', () => this.reset());
  }

  reset() {
    this.yaw = this.restYaw ?? -0.62;
    this.pitch = this.restPitch ?? 0.37;
    this.zoom = 1;
    this.render(performance.now());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    requestAnimationFrame(() => { this.resize(); this.render(performance.now()); });
    const tick = (now) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      if (this.autoRotate) {
        const dt = this.last ? Math.min(60, now - this.last) : 16;
        this.yaw += dt * 0.00042;
        if (now - this.last >= 30) {
          this.last = now;
          this.render(now);
        }
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this.handleResize);
  }

  render(now) {
    if (!this.running) return;
    this.resize();
    const canvas = this.canvas;
    const ctx = this.ctx;
    const W = canvas.width;
    const H = canvas.height;
    if (!W || !H) return;

    const scene = this.getScene ? this.getScene() : { parts: [] };
    const parts = scene.parts || [];

    // First pass: transform all vertices and compute view-space bounds.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const projectedParts = [];
    for (const part of parts) {
      const pos = part.mesh.positions;
      const count = pos.length / 3;
      const cam = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        if (part.transform) ({ x, y, z } = part.transform(x, y, z));
        // camera yaw (Z), then pitch (X), orthographic
        const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
        const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
        const x1 = x * cy - y * sy;
        const y1 = x * sy + y * cy;
        const y2 = y1 * cp - z * sp;
        const z2 = y1 * sp + z * cp;
        cam[i * 3] = x1;
        cam[i * 3 + 1] = -z2;
        cam[i * 3 + 2] = y2;
        if (x1 < minX) minX = x1;
        if (x1 > maxX) maxX = x1;
        if (-z2 < minY) minY = -z2;
        if (-z2 > maxY) maxY = -z2;
      }
      projectedParts.push({ ...part, cam });
    }

    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const fit = Math.min((W - 88) / spanX, (H - 96) / spanY);
    const scale = fit * this.zoom;
    const ox = W / 2 - ((minX + maxX) / 2) * scale;
    const oy = H / 2 - ((minY + maxY) / 2) * scale;

    // background
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0b1720');
    bg.addColorStop(0.58, '#071017');
    bg.addColorStop(1, '#040a0e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.52, H * 0.44, 10, W * 0.52, H * 0.44, Math.max(W, H) * 0.55);
    glow.addColorStop(0, 'rgba(16, 224, 234, 0.1)');
    glow.addColorStop(0.5, 'rgba(255, 45, 149, 0.035)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.strokeStyle = 'rgba(120, 190, 165, 0.045)';
    ctx.lineWidth = 1;
    for (let gx = -W; gx < W * 2; gx += 30) {
      ctx.beginPath(); ctx.moveTo(gx, H); ctx.lineTo(gx - 240, 0); ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 30) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }
    ctx.restore();

    const image = ctx.getImageData(0, 0, W, H);
    const data = image.data;
    const zbuf = new Float32Array(W * H).fill(Infinity);
    const opaque = [];
    const transparent = [];
    const light = [-0.38, -0.55, -0.74];
    const lightLen = Math.hypot(...light) || 1;

    for (const part of projectedParts) {
      const cam = part.cam;
      const color = hexToRgb(part.color);
      const alpha = part.alpha ?? 1;
      for (let t = 0; t < cam.length; t += 9) {
        const ax = cam[t] * scale + ox, ay = cam[t + 1] * scale + oy, az = cam[t + 2];
        const bx = cam[t + 3] * scale + ox, by = cam[t + 4] * scale + oy, bz = cam[t + 5];
        const cx = cam[t + 6] * scale + ox, cy2 = cam[t + 7] * scale + oy, cz = cam[t + 8];
        // face normal in camera space from unprojected camera coords
        const ux = cam[t + 3] - cam[t], uy = cam[t + 4] - cam[t + 1], uz = cam[t + 5] - cam[t + 2];
        const vx = cam[t + 6] - cam[t], vy = cam[t + 7] - cam[t + 1], vz = cam[t + 8] - cam[t + 2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const dot = Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / lightLen);
        const luma = 0.5 + dot * 0.58;
        const spec = Math.pow(dot, 16) * 0.18;
        const shaded = {
          r: Math.min(255, color.r * luma + 255 * spec),
          g: Math.min(255, color.g * luma + 255 * spec),
          b: Math.min(255, color.b * luma + 255 * spec),
          a: alpha,
        };
        const tri = { a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, c: { x: cx, y: cy2, z: cz }, color: shaded };
        if (alpha >= 0.8) opaque.push(tri); else transparent.push(tri);
      }
    }

    for (const tri of opaque) {
      rasterize(data, W, H, zbuf, tri.a, tri.b, tri.c, tri.color, true);
    }
    transparent.sort((p, q) => (q.a.z + q.b.z + q.c.z) - (p.a.z + p.b.z + p.c.z));
    for (const tri of transparent) {
      rasterize(data, W, H, zbuf, tri.a, tri.b, tri.c, tri.color, false);
    }
    ctx.putImageData(image, 0, 0);

    // tiny axis + hint
    ctx.save();
    ctx.font = '10px ui-monospace,SFMono-Regular,Menlo,monospace';
    ctx.fillStyle = 'rgba(190,255,238,0.38)';
    ctx.fillText(scene.label || 'STL · INTERACTIVE PREVIEW', 16, 22);
    ctx.textAlign = 'right';
    ctx.fillText('DRAG · ORBIT / WHEEL · ZOOM', W - 16, H - 14);
    ctx.restore();
  }
}

function rasterize(data, width, height, zbuf, a, b, c, color, writeDepth) {
  const minX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
  const minY = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
  if (minX > maxX || minY > maxY) return;
  const denom = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
  if (Math.abs(denom) < 1e-6) return;
  const alpha = color.a;
  for (let y = minY; y <= maxY; y += 1) {
    const py = y + 0.5;
    const row = y * width;
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5;
      const l0 = ((b.y - c.y) * (px - c.x) + (c.x - b.x) * (py - c.y)) / denom;
      const l1 = ((c.y - a.y) * (px - c.x) + (a.x - c.x) * (py - c.y)) / denom;
      const l2 = 1 - l0 - l1;
      if (l0 < 0 || l1 < 0 || l2 < 0) continue;
      const z = l0 * a.z + l1 * b.z + l2 * c.z;
      const index = row + x;
      if (writeDepth ? z >= zbuf[index] : z > zbuf[index] + 0.08) continue;
      const offset = index * 4;
      if (writeDepth) {
        zbuf[index] = z;
        data[offset] = color.r;
        data[offset + 1] = color.g;
        data[offset + 2] = color.b;
        data[offset + 3] = 255;
      } else {
        const inv = 1 - alpha;
        data[offset] = Math.round(color.r * alpha + data[offset] * inv);
        data[offset + 1] = Math.round(color.g * alpha + data[offset + 1] * inv);
        data[offset + 2] = Math.round(color.b * alpha + data[offset + 2] * inv);
        data[offset + 3] = 255;
      }
    }
  }
}

/* --------------------------------- DOM refs -------------------------------- */

const $ = (id) => document.getElementById(id);

const stlOverlay = $('stlViewerOverlay');
const stlCanvas = $('stlViewerCanvas');
const stlTitle = $('stlViewerTitle');
const stlFile = $('stlViewerFile');
const stlDesc = $('stlViewerDesc');
const stlStats = $('stlViewerStats');
const stlSwatch = $('stlViewerSwatch');
const stlColorName = $('stlViewerColorName');
const stlClose = $('stlViewerClose');
const stlReset = $('stlViewerReset');
const stlAuto = $('stlViewerAuto');

const asOverlay = $('assemblyOverlay');
const asCanvas = $('assemblyCanvas');
const asClose = $('assemblyClose');
const asReset = $('assemblyReset');
const asAuto = $('assemblyAuto');
const asSteps = $('assemblySteps');
const asStepIndex = $('assemblyStepIndex');
const asStepTitle = $('assemblyStepTitle');
const asStepDesc = $('assemblyStepDesc');
const asExplode = $('assemblyExplode');
const asExplodeValue = $('assemblyExplodeValue');
const asTilt = $('assemblyTilt');
const asTiltValue = $('assemblyTiltValue');
const asPrismSize = $('assemblyPrismSize');
const asPlay = $('assemblyPlay');
const asPrev = $('assemblyPrev');
const asNext = $('assemblyNext');
const asLegend = $('assemblyLegend');

let stlViewer = null;
let stlToken = 0;
let stlLastFocus = null;

const colorNames = {
  '#1b2733': '石墨黑',
  '#ece7dc': '象牙白',
  '#14d7e6': '冰青',
  '#2e4c5a': '深青',
  '#ff3d8b': '品红',
  '#10e0ea': '青蓝',
  '#ff2d95': '荧光粉',
  '#3a4a58': '灰蓝',
  '#f8f8f2': '暖白',
};

function formatNumber(n) {
  return Math.round(n * 10) / 10;
}

function closeStlViewer() {
  if (!stlOverlay || stlOverlay.hidden) return;
  stlOverlay.hidden = true;
  if (stlViewer) {
    stlViewer.dispose();
    stlViewer = null;
  }
  stlLastFocus?.focus?.();
}

async function openStlViewer({ url, file, label, color = '#7effe0' }) {
  if (!stlOverlay) return;
  stlLastFocus = document.activeElement;
  stlOverlay.hidden = false;
  stlTitle.textContent = label || file || '3D 预览';
  stlFile.textContent = file || 'STL';
  stlDesc.textContent = label || '直接读取 STL 网格生成动态预览。';
  stlStats.innerHTML = '<div class="mv-stat"><span>正在加载 STL…</span></div>';
  const swatchColor = color || '#7effe0';
  if (stlSwatch) stlSwatch.style.background = swatchColor;
  if (stlColorName) stlColorName.textContent = colorNames[swatchColor.toLowerCase()] || swatchColor.toUpperCase();
  if (stlViewer) { stlViewer.dispose(); stlViewer = null; }
  const token = ++stlToken;

  let mesh;
  try {
    mesh = await fetchSTL(url);
  } catch (err) {
    stlStats.innerHTML = `<div class="mv-stat"><span>加载失败</span><b>${err.message || err}</b></div>`;
    return;
  }
  if (token !== stlToken || stlOverlay.hidden) return;

  stlStats.innerHTML = [
    `<div class="mv-stat"><span>三角面</span><b>${mesh.triangles.toLocaleString()}</b></div>`,
    `<div class="mv-stat"><span>包围盒 X</span><b>${formatNumber(mesh.size[0])} mm</b></div>`,
    `<div class="mv-stat"><span>包围盒 Y</span><b>${formatNumber(mesh.size[1])} mm</b></div>`,
    `<div class="mv-stat"><span>包围盒 Z</span><b>${formatNumber(mesh.size[2])} mm</b></div>`,
    `<div class="mv-stat"><span>单位</span><b>毫米 · 二进制 STL</b></div>`,
  ].join('');

  stlViewer = new OrbitViewer(stlCanvas, {
    autoRotate: true,
    yaw: -0.66,
    pitch: 0.38,
    getScene: () => ({ parts: [{ mesh, color: swatchColor, alpha: 1 }], label: `STL · ${file || ''}` }),
  });
  stlViewer.restYaw = -0.66;
  stlViewer.restPitch = 0.38;
  stlViewer.start();
  stlAuto.classList.add('is-active');
  stlClose.focus?.();
}

/* ------------------------------- assembly data ----------------------------- */

const AS_STEPS = [
  {
    title: '从上方卡入设备托盘',
    desc: '抬起托盘右侧拨杆，把托盘两侧光轴对准底座两个顶部开口的 C 形卡座，竖直下压，听到“咔哒”声即卡住。',
    active: ['base', 'shell'],
  },
  {
    title: '从底部装入 Waveshare 整机',
    desc: '屏幕朝上，从托盘底部向上装入整机；顶部三键朝托盘背面、USB-C 朝前侧，让屏幕对准顶部 42 × 42 屏窗。',
    active: ['device'],
  },
  {
    title: '扣上底盖',
    desc: '把底盖从下方扣上：前、后两边共 4 只弹性卡扣卡入托盘底部的卡扣凸缘，轻压听到“咔”声；拆时向外轻掰卡扣拇指片。',
    active: ['cover'],
  },
  {
    title: '压上棱镜笼架',
    desc: '把笼架四角的四只方形定位脚，对准托盘顶部四角的四个方形卡座，自上向下直压到底，靠轻微过盈摩擦锁紧。',
    active: ['holder'],
  },
  {
    title: '把棱镜放到屏幕正上方',
    desc: '从笼架顶部竖直放入分光棱镜，让底面轻贴屏幕中央（约 0.25 mm 间隙）；确认 45° 光路方向。',
    active: ['prism'],
  },
  {
    title: '扣上侧盖，调节俯仰',
    desc: '把侧盖按在左侧轴端；抬起右侧拨杆，让屏幕与棱镜一起俯仰到 15°–55° 的观看角度，松手自动落入卡座端面的定位凸点。',
    active: ['cap'],
  },
];

const asState = {
  step: 0,
  explode: 0.0,
  tilt: 25,
  prismSize: 30,
  meshes: {},
  colors: {},
  viewer: null,
  loading: false,
  autoRotate: false,
  playTimer: null,
  lastFocus: null,
  token: 0,
};
let asLastFocus = null;

function asTransform(part) {
  const tilt = (asState.tilt * Math.PI) / 180;
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  const ex = asState.explode;
  const offset = part.explode || [0, 0, 0];
  const dx = offset[0] * ex, dy = offset[1] * ex, dz = offset[2] * ex;
  return (x, y, z) => {
    // tilt around the X axis through the hinge centre (local origin), then shift to pivot z=46
    const yt = y * cos + z * sin;
    const zt = -y * sin + z * cos;
    return { x: x + dx, y: yt + dy, z: zt + 46 + dz };
  };
}

function asScene() {
  const m = asState.meshes;
  const c = asState.colors;
  if (!m.base) return { parts: [] };
  const step = asState.step;
  const partStep = {
    base: 0, shell: 0, device: 1, cover: 2, holder: 3, prism: 4, cap: 5,
  };
  const stateOf = (part) => {
    if (step === partStep[part]) return 'active';
    if (step > partStep[part]) return 'done';
    return 'future';
  };
  const alphaOf = (part) => {
    const s = stateOf(part);
    if (s === 'active') return 1;
    if (s === 'done') return 0.88;
    return 0;
  };
  const parts = [];
  const add = (part, mesh, color, extra = {}) => {
    if (!mesh) return;
    const alpha = extra.alpha ?? alphaOf(part);
    if (!(alpha > 0)) return;
    parts.push({
      part,
      mesh,
      color,
      alpha,
      explode: extra.explode,
      transform: part === 'base' ? null : asTransform({ explode: extra.explode || [0, 0, 0] }),
    });
  };
  add('base', m.base, c.base, { explode: [0, 0, 0] });
  add('shell', m.shell, c.shell, { explode: [0, 0, 0] });
  // device
  const deviceStep = stateOf('device');
  add('device', m.device, '#202d38', { alpha: deviceStep === 'future' ? 0 : 1, explode: [0, -95, -18] });
  add('device', m.screen, '#0d4752', { alpha: deviceStep === 'future' ? 0 : 0.95, explode: [0, -95, -18] });
  add('cover', m.cover, c.rearCover, { explode: [0, -120, -30] });
  add('holder', m['holder' + asState.prismSize], c.prismHolder, { explode: [0, 0, 82] });
  add('prism', m['prism' + asState.prismSize], '#9dfcf0', { alpha: step >= 4 ? (step === 4 ? 0.66 : 0.42) : 0, explode: [0, 0, 126] });
  add('cap', m.cap, c.sideCap, { explode: [-47, 0, 0] });
  return { parts, label: 'ASSEMBLY · WAVESHARE 2.16 TILT DOCK' };
}

function renderAsSteps() {
  if (!asSteps) return;
  asSteps.innerHTML = AS_STEPS.map((step, i) => `<button class="as-step${i === asState.step ? ' is-active' : ''}${i < asState.step ? ' is-done' : ''}" type="button" role="tab" aria-selected="${i === asState.step}" data-step="${i}"><i>${String(i + 1).padStart(2, '0')}</i><span>${step.title}</span></button>`).join('');
}

function renderAsLegend() {
  if (!asLegend) return;
  const c = asState.colors;
  const items = [
    ['base', '底座', c.base],
    ['shell', '设备托盘', c.shell],
    ['device', 'Waveshare 整机', '#202d38'],
    ['cover', '底盖', c.rearCover],
    ['holder', '棱镜笼架', c.prismHolder],
    ['prism', '棱镜', '#9dfcf0'],
    ['cap', '侧盖', c.sideCap],
  ];
  const step = asState.step;
  asLegend.innerHTML = items
    .map(([key, label, color], idx) => {
      const partStep = [0, 0, 1, 2, 3, 4, 5][idx];
      const cls = partStep === step ? 'is-active' : partStep < step ? 'is-done' : '';
      return `<span class="${cls}"><i style="background:${color}"></i>${label}</span>`;
    })
    .join('');
}

function applyAsStep() {
  renderAsSteps();
  const step = AS_STEPS[asState.step];
  asStepIndex.textContent = `STEP ${String(asState.step + 1).padStart(2, '0')} / ${String(AS_STEPS.length).padStart(2, '0')}`;
  asStepTitle.textContent = step.title;
  asStepDesc.textContent = step.desc;
  renderAsLegend();
  asPrev.disabled = asState.step === 0 && !asState.playTimer;
  asNext.textContent = asState.step === AS_STEPS.length - 1 ? '重新开始' : '下一步';
  asState.viewer?.render(performance.now());
}

function setAsStep(index) {
  asState.step = (index + AS_STEPS.length) % AS_STEPS.length;
  applyAsStep();
}

let asPlayTimer = null;

function stopAsPlay() {
  if (asState.playTimer) {
    clearInterval(asState.playTimer);
    asState.playTimer = null;
  }
  asPlay.classList.remove('is-active');
  asPlay.textContent = '自动演示';
}

function startAsPlay() {
  stopAsPlay();
  asPlay.classList.add('is-active');
  asPlay.textContent = '暂停演示';
  asState.playTimer = setInterval(() => setAsStep(asState.step + 1), 2800);
  asPrev.disabled = false;
}

function closeAssembly() {
  if (!asOverlay || asOverlay.hidden) return;
  asOverlay.hidden = true;
  stopAsPlay();
  if (asState.viewer) {
    asState.viewer.dispose();
    asState.viewer = null;
  }
  asState.autoRotate = false;
  asAuto.classList.remove('is-active');
  asLastFocus?.focus?.();
}

async function openAssemblyViewer({ urls, colors }) {
  if (!asOverlay) return;
  asLastFocus = document.activeElement;
  asOverlay.hidden = false;
  asState.colors = { ...colors };
  asState.step = 0;
  asState.explode = Number(asExplode.value) / 100;
  asState.tilt = Number(asTilt.value);
  asState.playTimer = null;
  asExplodeValue.textContent = `${Math.round(asState.explode * 100)}%`;
  asTiltValue.textContent = `${asState.tilt}°`;
  asState.autoRotate = false;
  asAuto.classList.remove('is-active');
  stopAsPlay();

  const token = ++asState.token;
  asStepIndex.textContent = 'LOADING';
  asStepTitle.textContent = '正在加载 STL 模型…';
  asStepDesc.textContent = '正在读取底座、屏幕朝上托盘、棱镜笼架、底盖与侧盖的 STL 网格。';
  asLegend.innerHTML = '';
  asSteps.innerHTML = '';
  asPlay.disabled = true;

  try {
    const names = ['base', 'shell', 'holder30', 'holder40', 'cover', 'cap'];
    const [base, shell, holder30, holder40, cover, cap] = await Promise.all(names.map((name) => fetchSTL(urls[name])));
    if (token !== asState.token || asOverlay.hidden) return;
    asState.meshes = {
      base, shell, holder30, holder40, cover, cap,
      device: makeBoxMesh(46, 46, 22.5),
      screen: makeTopQuadMesh(40, 40, 11.28),
      prism30: makeBoxMesh(30, 30, 30),
      prism40: makeBoxMesh(40, 40, 40),
    };
    // v3: prism centre sits directly above the screen centre (x=0, y=0),
    // resting with its bottom at z = 11.5 mm in the screen-up tray frame.
    for (const size of [30, 40]) {
      const m = asState.meshes['prism' + size];
      const bottom = 11.5;
      for (let i = 0; i < m.positions.length; i += 3) {
        m.positions[i + 2] += bottom + size / 2;
      }
      m.min[2] += bottom + size / 2; m.max[2] += bottom + size / 2;
    }
    asState.loading = false;
    asPlay.disabled = false;

    const defaultSize = Number(asPrismSize.querySelector('.is-active')?.dataset.size) || 30;
    if (defaultSize !== 30 && defaultSize !== 40) asState.prismSize = 30;
    asState.viewer = new OrbitViewer(asCanvas, {
      autoRotate: false,
      yaw: -0.7,
      pitch: 0.36,
      getScene: asScene,
    });
    asState.viewer.restYaw = -0.7;
    asState.viewer.restPitch = 0.36;
    asState.viewer.start();
    applyAsStep();
  } catch (err) {
    asStepTitle.textContent = '模型加载失败';
    asStepDesc.textContent = err.message || String(err);
  }
}

/* --------------------------------- events --------------------------------- */

stlClose?.addEventListener('click', closeStlViewer);
stlOverlay?.addEventListener('click', (e) => { if (e.target === stlOverlay) closeStlViewer(); });
stlReset?.addEventListener('click', () => stlViewer?.reset());
stlAuto?.addEventListener('click', () => {
  if (!stlViewer) return;
  stlViewer.autoRotate = !stlViewer.autoRotate;
  stlAuto.classList.toggle('is-active', stlViewer.autoRotate);
});

asClose?.addEventListener('click', closeAssembly);
asOverlay?.addEventListener('click', (e) => { if (e.target === asOverlay) closeAssembly(); });
asReset?.addEventListener('click', () => asState.viewer?.reset());
asAuto?.addEventListener('click', () => {
  if (!asState.viewer) return;
  asState.autoRotate = !asState.autoRotate;
  asState.viewer.autoRotate = asState.autoRotate;
  asAuto.classList.toggle('is-active', asState.autoRotate);
});
asSteps?.addEventListener('click', (e) => {
  const button = e.target.closest('.as-step');
  if (button) {
    stopAsPlay();
    setAsStep(Number(button.dataset.step));
  }
});
asPrev?.addEventListener('click', () => { stopAsPlay(); setAsStep(asState.step - 1); });
asNext?.addEventListener('click', () => { stopAsPlay(); setAsStep(asState.step + 1); });
asPlay?.addEventListener('click', () => {
  if (asState.playTimer) stopAsPlay();
  else startAsPlay();
});
asExplode?.addEventListener('input', () => {
  asState.explode = Number(asExplode.value) / 100;
  asExplodeValue.textContent = `${asExplode.value}%`;
  asState.viewer?.render(performance.now());
});
asTilt?.addEventListener('input', () => {
  asState.tilt = Number(asTilt.value);
  asTiltValue.textContent = `${asState.tilt}°`;
  asState.viewer?.render(performance.now());
});
asPrismSize?.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-size]');
  if (!button) return;
  asState.prismSize = Number(button.dataset.size) === 40 ? 40 : 30;
  [...asPrismSize.querySelectorAll('button')].forEach((b) => b.classList.toggle('is-active', b === button));
  renderAsLegend();
  asState.viewer?.render(performance.now());
});

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const stlOpen = stlOverlay && !stlOverlay.hidden;
  const asOpen = asOverlay && !asOverlay.hidden;
  if (!stlOpen && !asOpen) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (stlOpen) closeStlViewer();
  else closeAssembly();
}, true);

export { openStlViewer, openAssemblyViewer };
