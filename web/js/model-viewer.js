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
    this.onHover = options.onHover || null;
    this.pick = null;
    this.hoverPart = null;
    this.handleResize = () => this.resize();
    window.addEventListener('resize', this.handleResize);
    this.bindInput();
  }

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.setHover(null);
      this.dragging = { x: e.clientX, y: e.clientY };
      c.classList.add('is-dragging');
      c.setPointerCapture?.(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.dragging) { this.updateHover(e); return; }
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
    c.addEventListener('pointerup', (e) => { end(e); this.updateHover(e); });
    c.addEventListener('pointercancel', (e) => { end(e); this.setHover(null); });
    c.addEventListener('pointerleave', (e) => { if (e.buttons === 0) { end(e); this.setHover(null); } });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.55, Math.min(2.4, this.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      this.render(performance.now());
    }, { passive: false });
    c.addEventListener('dblclick', () => this.reset());
  }

  updateHover(e) {
    if (!this.onHover || !this.pick) return;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * this.pick.W);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * this.pick.H);
    if (x < 0 || y < 0 || x >= this.pick.W || y >= this.pick.H) { this.setHover(null); return; }
    const partIndex = this.pick.idbuf[y * this.pick.W + x];
    const part = partIndex >= 0 ? this.pick.parts[partIndex] : null;
    this.hoverPart = part;
    this.onHover(part, e);
  }

  setHover(part, e) {
    if (this.hoverPart === part && part !== null) { this.onHover?.(part, e); return; }
    this.hoverPart = part;
    this.onHover?.(part, e);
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
    const idbuf = new Int16Array(W * H).fill(-1);
    const opaque = [];
    const transparent = [];
    const light = [-0.38, -0.55, -0.74];
    const lightLen = Math.hypot(...light) || 1;

    for (let pi = 0; pi < projectedParts.length; pi += 1) {
      const part = projectedParts[pi];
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
        const tri = { a: { x: ax, y: ay, z: az }, b: { x: bx, y: by, z: bz }, c: { x: cx, y: cy2, z: cz }, color: shaded, id: pi };
        if (alpha >= 0.8) opaque.push(tri); else transparent.push(tri);
      }
    }

    for (const tri of opaque) {
      rasterize(data, W, H, zbuf, idbuf, tri.id, tri.a, tri.b, tri.c, tri.color, true);
    }
    transparent.sort((p, q) => (q.a.z + q.b.z + q.c.z) - (p.a.z + p.b.z + p.c.z));
    for (const tri of transparent) {
      rasterize(data, W, H, zbuf, idbuf, tri.id, tri.a, tri.b, tri.c, tri.color, false);
    }
    ctx.putImageData(image, 0, 0);
    this.pick = { idbuf, W, H, parts: projectedParts };
    this.view = { W, H, yaw: this.yaw, pitch: this.pitch, scale, ox, oy };

    // tiny axis + hint
    ctx.save();
    ctx.font = '10px ui-monospace,SFMono-Regular,Menlo,monospace';
    ctx.fillStyle = 'rgba(190,255,238,0.38)';
    ctx.fillText(scene.label || 'STL · INTERACTIVE PREVIEW', 16, 22);
    ctx.textAlign = 'right';
    ctx.fillText('DRAG · ORBIT / WHEEL · ZOOM', W - 16, H - 14);
    ctx.restore();
  }

  /** Orthographic world-space ray through a client point (for feature picking). */
  rayAtClient(clientX, clientY) {
    const v = this.view;
    if (!v) return null;
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const px = ((clientX - rect.left) / rect.width) * v.W;
    const py = ((clientY - rect.top) / rect.height) * v.H;
    const cx = (px - v.ox) / v.scale;
    const cy = (py - v.oy) / v.scale;
    const cyaw = Math.cos(v.yaw), syaw = Math.sin(v.yaw);
    const cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    // camera rows: camX, camY, camDepth; inverse of the render transform
    const rowX = [cyaw, -syaw, 0];
    const rowY = [-sp * syaw, -sp * cyaw, -cp];
    const rowZ = [cp * syaw, cp * cyaw, -sp];
    return {
      origin: [cx * rowX[0] + cy * rowY[0], cx * rowX[1] + cy * rowY[1], cx * rowX[2] + cy * rowY[2]],
      dir: rowZ,
    };
  }
}

function rasterize(data, width, height, zbuf, idbuf, id, a, b, c, color, writeDepth) {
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
        if (idbuf) idbuf[index] = id;
        data[offset] = color.r;
        data[offset + 1] = color.g;
        data[offset + 2] = color.b;
        data[offset + 3] = 255;
      } else {
        if (idbuf && alpha > 0.05) idbuf[index] = id;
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
const stlTip = $('stlViewerTip');
const asTip = $('assemblyTip');
const stlCanvasWrap = stlCanvas?.closest('.mv-canvas-wrap') || null;
const asCanvasWrap = asCanvas?.closest('.mv-canvas-wrap') || null;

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

/* --------------------------- hover inspector helpers ----------------------- */

function escapeHoverText(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function hoverSizeText(mesh) {
  const s = mesh?.size || [0, 0, 0];
  if (s[2] < 0.05 && s[0] > 0) return `${formatNumber(s[0])} × ${formatNumber(s[1])} mm（面）`;
  return `${formatNumber(s[0])} × ${formatNumber(s[1])} × ${formatNumber(s[2])} mm`;
}

function hoverTipHTML({ name, tag = '结构', size, desc = '', neighbors = null, note = '', adjacentTitle = '相邻结构 · 当前姿态最近表面距离' }) {
  const neighborBlock = Array.isArray(neighbors)
    ? `<div class="mht-sep"></div><p class="mht-sub">${escapeHoverText(adjacentTitle)}</p>${
        neighbors.length
          ? neighbors.map((n) => `<div class="mht-neighbor"><span>${escapeHoverText(n.label)}</span><b>${escapeHoverText(n.dist)}</b></div>`).join('')
          : '<div class="mht-neighbor"><span>无可见相邻结构</span><b>—</b></div>'
      }`
    : '';
  return `<div class="mht-head"><span class="mht-name">${escapeHoverText(name)}</span><span class="mht-tag">${escapeHoverText(tag)}</span></div>
    <div class="mht-row"><span>结构尺寸</span><b>${escapeHoverText(size)}</b></div>${desc ? `<p class="mht-desc">${escapeHoverText(desc)}</p>` : ''}${neighborBlock}${note ? `<p class="mht-note">${escapeHoverText(note)}</p>` : ''}`;
}

function placeHoverTip(tip, wrap, e) {
  if (!tip || !wrap) return;
  tip.hidden = false;
  if (!e) return;
  const wr = wrap.getBoundingClientRect();
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  let x = e.clientX - wr.left + 14;
  let y = e.clientY - wr.top + 16;
  x = Math.max(8, Math.min(x, wr.width - tw - 8));
  if (y + th > wr.height - 8) y = Math.max(8, e.clientY - wr.top - th - 14);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideHoverTip(tip) {
  if (tip) tip.hidden = true;
}

// --- closest-surface distance (BVH over transformed triangles) ---------------
function aabbPointDistSq(min, max, px, py, pz) {
  const dx = px < min[0] ? min[0] - px : px > max[0] ? px - max[0] : 0;
  const dy = py < min[1] ? min[1] - py : py > max[1] ? py - max[1] : 0;
  const dz = pz < min[2] ? min[2] - pz : pz > max[2] ? pz - max[2] : 0;
  return dx * dx + dy * dy + dz * dz;
}

function pointTriangleDistSq(px, py, pz, t) {
  const ax = t[0], ay = t[1], az = t[2], bx = t[3], by = t[4], bz = t[5], cx = t[6], cy = t[7], cz = t[8];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); const x = apx - v * abx, y = apy - v * aby, z = apz - v * abz; return x * x + y * y + z * z; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); const x = apx - w * acx, y = apy - w * acy, z = apz - w * acz; return x * x + y * y + z * z; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    const x = bpx - w * (cx - bx), y = bpy - w * (cy - by), z = bpz - w * (cz - bz);
    return x * x + y * y + z * z;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  const x = apx - abx * v - acx * w, y = apy - aby * v - acy * w, z = apz - abz * v - acz * w;
  return x * x + y * y + z * z;
}

function buildWorldBVH(mesh, transform) {
  const pos = mesh.positions;
  const count = mesh.triangles || Math.floor(pos.length / 9);
  const tris = new Array(count);
  const points = [];
  const seen = new Set();
  const addPoint = (x, y, z) => {
    const key = `${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}`;
    if (!seen.has(key)) { seen.add(key); points.push([x, y, z]); }
  };
  for (let i = 0; i < count; i += 1) {
    const t = new Array(9);
    let cx = 0, cy = 0, cz = 0;
    for (let v = 0; v < 3; v += 1) {
      let x = pos[i * 9 + v * 3], y = pos[i * 9 + v * 3 + 1], z = pos[i * 9 + v * 3 + 2];
      if (transform) ({ x, y, z } = transform(x, y, z));
      t[v * 3] = x; t[v * 3 + 1] = y; t[v * 3 + 2] = z;
      addPoint(x, y, z);
      cx += x; cy += y; cz += z;
    }
    tris[i] = t;
    addPoint(cx / 3, cy / 3, cz / 3);
  }
  const build = (list) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    let cmin = [Infinity, Infinity, Infinity], cmax = [-Infinity, -Infinity, -Infinity];
    for (const t of list) {
      for (let v = 0; v < 3; v += 1) for (let k = 0; k < 3; k += 1) {
        const val = t[v * 3 + k];
        if (val < min[k]) min[k] = val;
        if (val > max[k]) max[k] = val;
      }
      const cc = [(t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3];
      for (let k = 0; k < 3; k += 1) { if (cc[k] < cmin[k]) cmin[k] = cc[k]; if (cc[k] > cmax[k]) cmax[k] = cc[k]; }
    }
    if (list.length <= 8) return { min, max, tris: list };
    let axis = 0;
    for (let k = 1; k < 3; k += 1) if (cmax[k] - cmin[k] > cmax[axis] - cmin[axis]) axis = k;
    list.sort((p, q) => ((p[axis] + p[3 + axis] + p[6 + axis]) - (q[axis] + q[3 + axis] + q[6 + axis])));
    const mid = list.length >> 1;
    return { min, max, left: build(list.slice(0, mid)), right: build(list.slice(mid)) };
  };
  return { root: build(tris.slice()), points };
}

function nearestBVH(node, px, py, pz, best) {
  if (aabbPointDistSq(node.min, node.max, px, py, pz) >= best) return best;
  if (node.tris) {
    for (const t of node.tris) {
      const d = pointTriangleDistSq(px, py, pz, t);
      if (d < best) best = d;
    }
    return best;
  }
  const children = [node.left, node.right].map((child) => ({ child, d: aabbPointDistSq(child.min, child.max, px, py, pz) })).sort((a, b) => a.d - b.d);
  for (const { child, d } of children) { if (d < best) best = nearestBVH(child, px, py, pz, best); }
  return best;
}

function meshPairMinDistSq(a, b) {
  let best = Infinity;
  for (const p of a.points) {
    best = nearestBVH(b.bvh, p[0], p[1], p[2], best);
    if (best < 1e-8) return 0;
  }
  for (const p of b.points) {
    best = nearestBVH(a.bvh, p[0], p[1], p[2], best);
    if (best < 1e-8) return 0;
  }
  return best;
}

const asHoverCache = { sig: '', parts: new Map(), dist: new Map() };
const AS_HOVER_NAMES = {
  base: '底座', shell: '设备托盘', device: 'Waveshare 整机', screen: '屏幕玻璃',
  cover: '底盖', prism: '分光棱镜（40 mm）', cap: '按压侧盖',
  pinFL: '盖板侧插销 · 左前', pinFR: '盖板侧插销 · 右前', pinBL: '盖板侧插销 · 左后', pinBR: '盖板侧插销 · 右后',
};
// Detailed mechanism hotspots (local STL coordinates of each part).  A ray hit
// selects the nearest box; if no box is hit the whole-part tooltip is shown.
const AS_FEATURES = {
  base: [
    { name: '定位孔 1 · 15°（Ø3.6 @ r22 · 观看右侧 · USB/后侧）', size: 'Ø3.6 通孔 + 两端 Ø4.2 导入锥 · 孔深 3.0 mm', desc: '作用：小轮毂支柱插入后把托盘锁定在 15° 俯仰位；v8.7 回到观看右侧 + USB/后侧（−Y）；v8.6 Ø3.6 孔 + 两端 Ø4.2×0.7 导入锥。', boxes: [[-32.8, -23.8, 37.8, -29.2, -18.7, 42.8]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }, { label: '相邻锁定孔', dist: '中心距 5.12 mm · 孔间壁 1.52 mm' }] },
    { name: '定位孔 2 · 28.33°（Ø3.6 @ r22 · 观看右侧 · USB/后侧）', size: 'Ø3.6 通孔 + 两端 Ø4.2 导入锥 · 孔深 3.0 mm', desc: '作用：锁定在 28.33° 俯仰位；v8.6 加大到 Ø3.6 并加两端导入锥。', boxes: [[-32.8, -21.9, 33.1, -29.2, -16.8, 38.1]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }, { label: '相邻锁定孔', dist: '中心距 5.12 mm · 孔间壁 1.52 mm' }] },
    { name: '定位孔 3 · 41.67°（Ø3.6 @ r22 · 观看右侧 · USB/后侧）', size: 'Ø3.6 通孔 + 两端 Ø4.2 导入锥 · 孔深 3.0 mm', desc: '作用：锁定在 41.67° 俯仰位；v8.6 加大到 Ø3.6 并加两端导入锥。', boxes: [[-32.8, -18.9, 28.9, -29.2, -13.8, 33.9]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }, { label: '相邻锁定孔', dist: '中心距 5.12 mm · 孔间壁 1.52 mm' }] },
    { name: '定位孔 4 · 55°（Ø3.6 @ r22 · 观看右侧 · USB/后侧）', size: 'Ø3.6 通孔 + 两端 Ø4.2 导入锥 · 孔深 3.0 mm', desc: '作用：锁定在最大俯仰 55° 位；v8.6 加大到 Ø3.6 并加两端导入锥。', boxes: [[-32.8, -15.2, 25.5, -29.2, -10.4, 30.5]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }, { label: '相邻锁定孔', dist: '中心距 5.12 mm · 孔间壁 1.52 mm' }] },
    { name: '左后夹爪（C 形卡座后爪）', size: '6 mm 宽 × 2.8 mm 厚（v9.0）· 与鞍座一体', desc: '作用：从后方包住托盘左光轴；顶部留 8.86 mm 开口供竖直压入（v9.0：弹臂加厚 1.8→2.8 mm、宽 5→6 mm）。', boxes: [[-32, 5.5, 44.1, -27, 7.0, 49.5]], adjacent: [{ label: '托盘左光轴 Ø9', dist: '卡口干涉 0.07 mm / 侧（Ø9 轴过 8.86 开口）' }, { label: '顶部开口', dist: '8.86 mm' }] },
    { name: '左前夹爪（C 形卡座前爪）', size: '6 mm 宽 × 2.8 mm 厚（v9.0）· 与鞍座一体', desc: '作用：从前方包住托盘左光轴，提供回弹卡持。', boxes: [[-32, -7.0, 43.0, -27, -5.5, 49.5]], adjacent: [{ label: '托盘左光轴 Ø9', dist: '卡口干涉 0.07 mm / 侧（Ø9 轴过 8.86 开口）' }, { label: '顶部开口', dist: '8.86 mm' }] },
    { name: '左鞍座（C 形卡座下半弧）', size: '内孔 Ø9.7 · 径向厚 7.15 mm（r4.85–12，v9.0）', desc: '作用：承托托盘左光轴，作为 15–55° 俯仰转轴；与左立柱一体。', boxes: [[-32.5, -10.8, 34.8, -26.5, 11.2, 46.3]], adjacent: [{ label: '托盘左光轴 Ø9', dist: '鞍座内孔 Ø9.7 → 径向间隙 0.35 mm' }, { label: '夹爪顶部开口（v9.0）', dist: '8.86 mm' }] },
    { name: '右后夹爪（C 形卡座后爪）', size: '6 mm 宽 × 2.8 mm 厚（v9.0）· 与鞍座一体', desc: '作用：从后方包住托盘右光轴。', boxes: [[27, 5.5, 44.1, 32, 7.0, 49.5]], adjacent: [{ label: '托盘右光轴 Ø9', dist: '卡口干涉 0.07 mm / 侧（Ø9 轴过 8.86 开口）' }, { label: '顶部开口', dist: '8.86 mm' }] },
    { name: '右前夹爪（C 形卡座前爪）', size: '6 mm 宽 × 2.8 mm 厚（v9.0）· 与鞍座一体', desc: '作用：从前方包住托盘右光轴。', boxes: [[27, -7.0, 43.0, 32, -5.5, 49.5]], adjacent: [{ label: '托盘右光轴 Ø9', dist: '卡口干涉 0.07 mm / 侧（Ø9 轴过 8.86 开口）' }, { label: '顶部开口', dist: '8.86 mm' }] },
    { name: '右鞍座（C 形卡座下半弧）', size: '内孔 Ø9.7 · 径向厚 7.15 mm（r4.85–12，v9.0）', desc: '作用：承托托盘右光轴并与 r22 定位盘相连，作为俯仰转轴。', boxes: [[26.5, -10.8, 34.8, 32.5, 11.2, 46.3]], adjacent: [{ label: '托盘右光轴 Ø9', dist: '鞍座内孔 Ø9.7 → 径向间隙 0.35 mm' }, { label: '夹爪顶部开口（v9.0）', dist: '8.86 mm' }] },
    { name: 'r22 四孔定位盘盘体（r25 · 观看右侧 · USB/后侧）', size: 'r10–25 扇形 · 204°–266° · 3 mm 厚', desc: '作用：v8.6 四孔会加大到 Ø3.6 并把两端放宽到 204–266°，保住端孔 ≥1 mm 边；孔间壁 1.52 mm（Ø4.2 口处 0.92 mm）。', boxes: [[-32.5, -25.6, 22.5, -29.5, -9.5, 44.5]], adjacent: [{ label: '托盘偏心耳座', dist: '轴向间隙 0.5 mm' }, { label: '小轮毂旋钮 Ø10', dist: '旋钮贴耳座外侧' }, { label: '相邻孔间壁', dist: '1.52 mm（Ø4.2 口 0.92 mm）' }] },
    { name: '左立柱（含底部加强肩）', size: '6 × 22 × 32.5 mm', desc: '作用：把左 C 形卡座抬高到 z≈46 枢轴高度，并把载荷传到底板。', boxes: [[-32.5, -11, 7.2, -26.5, 11, 40.2]] },
    { name: '右立柱（含底部加强肩）', size: '6 × 22 × 32.5 mm', desc: '作用：把右 C 形卡座与定位盘抬高到枢轴高度。', boxes: [[26.5, -11, 7.2, 32.5, 11, 40.2]] },
    { name: '左加强肩（立柱根部前/后）', size: '6 × 34 × 4.5 mm', desc: '作用：加大立柱根部，降低悬臂根部应力。', boxes: [[-32.5, -17, 7.2, -26.5, 17, 12.2]] },
    { name: '右加强肩（立柱根部前/后）', size: '6 × 34 × 4.5 mm', desc: '作用：加大立柱根部，降低定位盘悬挑根部应力。', boxes: [[26.5, -17, 7.2, 32.5, 17, 12.2]] },
    { name: '左底板（阶梯底板左翼）', size: '28 × 52 × 5.2 mm', desc: '作用：平底支撑、承托左立柱；免支撑直接贴床。', boxes: [[-37, -26, 0, -9, 26, 5.3]] },
    { name: '右底板（阶梯底板右翼）', size: '28 × 52 × 5.2 mm', desc: '作用：平底支撑、承托右立柱与定位盘。', boxes: [[9, -26, 0, 37, 26, 5.3]] },
    { name: '后端连接板', size: '18 × 14 × 5.2 mm', desc: '作用：把左右底板在后方连成一体。', boxes: [[-9, 12, 0, 9, 26, 5.3]] },
    { name: '上层阶梯加强台', size: '25 × 48 × 3 mm', desc: '作用：加厚立柱/走线槽两侧底板，提高抗弯。', boxes: [[-35, -24, 5.2, -10, 24, 8.2], [10, -24, 5.2, 35, 24, 8.2], [-10, 12, 5.2, 10, 24, 8.2]] },
    { name: '中央走线槽', size: '槽宽 18 mm · 长 38 mm · 深 8 mm', desc: '作用：USB-C 线从前侧进入并向后方走线，槽底低于底板顶面。', boxes: [[-9, -26, 0, 9, 12, 8]] },
    { name: '跨槽桥（走线压线桥）', size: '20 × 3 × 2.5 mm', desc: '作用：横跨走线槽，压住/遮住线缆并加强槽口两侧。', boxes: [[-10, -23.2, 4.4, 10, -19.8, 7.2]], adjacent: [{ label: '中央走线槽', dist: '跨 18 mm 槽宽' }] },
  ],
  shell: [
    { name: '顶部 42 × 42 屏窗', size: '42 × 42 mm 开口 · 顶板 1.1 mm', desc: '作用：屏幕正上方露出显示区并容纳 40 mm 棱镜，底面轻贴屏幕；四角集成 5 mm 高 L 形低定位唇。', boxes: [[-21, -21, 11.9, 21, 21, 13.2]], adjacent: [{ label: '40 mm 分光棱镜', dist: '底面距屏约 0.25 mm（上方）' }, { label: 'Waveshare 屏幕玻璃', dist: '0.0 mm（正下方）' }] },
    { name: '顶部屏窗边框（4 边加强边）', size: '顶板 1.1 mm 厚 · 窗框宽 4.7 mm', desc: '作用：围成 42×42 屏窗，并在四角集成 v8.0 低角棱镜定位唇（每边中段敞开 28.8 mm）。', boxes: [[-25.7, -25.7, 11.9, -21, 25.7, 13.1], [21, -25.7, 11.9, 25.7, 25.7, 13.1], [-21, -25.7, 11.9, 21, -21, 13.1], [-21, 21, 11.9, 21, 25.7, 13.1]] },
    { name: '前侧 USB-C 缺口', size: '16 × 23.8 mm 缺口', desc: '作用：USB-C 线缆直插，不拆外壳即可供电/刷机。', boxes: [[-8, -25.8, -11.9, 8, -23.2, 11.9]], adjacent: [{ label: 'USB-C 插头', dist: '16 mm 宽直插' }, { label: '整机 USB-C 口', dist: '前侧正对' }] },
    { name: '后侧三键开放按键舱', size: '30 × 23.8 mm 开放舱', desc: '作用：完整露出背面 BOOT / PWR / IO18 三键，方便刷机与按键操作。', boxes: [[-15, 23.2, -11.9, 15, 25.8, 11.9]], adjacent: [{ label: 'BOOT / PWR / IO18 三键', dist: '三键全露出' }] },
    { name: '右侧 MIC2 大窗（后部 · USB/后侧）', size: '18.5 × 20 mm 大窗', desc: '作用：v8.5 把后部 MIC 小窗由 9×14 放大到与前面大窗相同的 18.5×20（y +4.8…+23.3，z −10…10），完全露出 MIC2；前端距 r4.5 光轴/轮毂 0.3 mm，后端止于后壁内面，光轴不受影响。', boxes: [[-25.8, 4.8, -10, -23.2, 23.3, 10]], adjacent: [{ label: '整机 MIC2', dist: '正对后窗' }, { label: '光轴/轮毂安全距', dist: '窗前端距 r4.5 轴 0.3 mm · 后壁保留' }] },
    { name: '右侧 microSD 大窗口', size: '18.5 × 20 mm 大窗', desc: '作用：v8.2 由 10×13 放大到 18.5×20；从按键侧观看位于右手边，方便插拔 microSD、尽量露出卡槽。', boxes: [[-25.8, -23, -10, -23.2, -4.5, 10]], adjacent: [{ label: '整机 microSD 卡槽', dist: '正对窗口' }, { label: '侧窗下方/前侧余量', dist: '底/顶轨 1.9 mm · 前轨 2.7 mm' }] },
    { name: '左侧 MIC1 大窗（后部 · USB/后侧）', size: '18.5 × 20 mm 大窗', desc: '作用：v8.5 把后部 MIC 小窗由 9×14 放大到与前面大窗相同的 18.5×20（y +4.8…+23.3，z −10…10），完全露出 MIC1；前端距 r4.5 光轴/轮毂 0.3 mm，后端止于后壁内面，光轴不受影响。', boxes: [[23.2, 4.8, -10, 25.8, 23.3, 10]], adjacent: [{ label: '整机 MIC1', dist: '正对后窗' }, { label: '光轴/轮毂安全距', dist: '窗前端距 r4.5 轴 0.3 mm · 后壁保留' }] },
    { name: '左侧扬声器大窗口', size: '18.5 × 20 mm 大窗', desc: '作用：v8.2 由 14×14 放大到 18.5×20；从按键侧观看位于左手边，扬声器完全露出、出声不再被侧壁挡住。', boxes: [[23.2, -23, -10, 25.8, -4.5, 10]], adjacent: [{ label: '整机扬声器', dist: '正对窗口' }, { label: '侧窗下方/前侧余量', dist: '底/顶轨 1.9 mm · 前轨 2.7 mm' }] },
    { name: '左光轴凸台（观看左侧 +X）', size: 'Ø9 × 8.7 mm · 内孔 Ø3.6', desc: '作用：v8.3 空心轴在观看左侧（+X），压入底座左 C 形卡座；外端由插销式侧盖压住。', boxes: [[23.2, -4.5, -4.5, 33.5, 4.5, 4.5]], adjacent: [{ label: '底座左 C 形卡座', dist: '夹爪过盈 0.30 mm / 侧' }, { label: '插销式侧盖 Ø3.5 杆', dist: '径向间隙 0.05 mm' }] },
    { name: '右侧轮毂 / 主轴（观看右侧 −X）', size: 'Ø18.4 × 3.3 mm · 右轴 Ø9', desc: '作用：v8.3 实心主轴/耳座在观看右侧（−X），压入底座右 C 形卡座，并向外承载偏心耳座与调节拨杆。', boxes: [[-36.2, -9.2, -9.2, -32.4, 9.2, 9.2]], adjacent: [{ label: '底座右 C 形卡座', dist: '夹爪过盈 0.30 mm / 侧' }, { label: '偏心耳座 / 拨杆', dist: '贴合 / 一体' }] },
    { name: '4 个盖板侧插销孔 Ø2.8', size: '4 × Ø2.8 通孔 · x=±15 mm · 间距 30 mm', desc: '作用：让 4 支 Ø2.7 盖板侧插销从前后两侧穿过 4.4 mm 套环，进入底盖插合部 Ø2.8 盲孔 3.8 mm（孔深 4.0 mm）。', boxes: [[-16.4, -25.8, -15.5, -13.6, -23.2, -12.7], [13.6, -25.8, -15.5, 16.4, -23.2, -12.7], [-16.4, 23.2, -15.5, -13.6, 25.8, -12.7], [13.6, 23.2, -15.5, 16.4, 25.8, -12.7]], adjacent: [{ label: '盖板侧插销 Ø2.7', dist: '径向间隙 0.05 mm' }, { label: '底盖插合部盲孔', dist: '对准 · 入孔 3.8 mm' }] },
    { name: '底部插接套环（4.4 mm 高）', size: '51.4 × 51.4 外框 · 46.6 × 46.6 内口 · 高 4.4 mm', desc: '作用：套环围住底盖 46.2 mm 插合部（单边 0.2 mm 间隙），引导底盖向上插入，并给 4 支 Ø2.7 盖板侧插销提供 Ø2.8 孔壁（上下壁厚 0.8 mm）。', boxes: [[-25.7, -25.7, -16.3, 25.7, 25.7, -11.7]], adjacent: [{ label: '底盖插合部 46.2 mm', dist: '单边间隙 0.2 mm' }, { label: '底盖盖板顶面', dist: '贴住套环下沿 0.0 mm' }] },
    { name: '耳座 Ø3.6 通孔（观看右侧 · USB/后侧）', size: 'Ø3.6 通孔 + 两端 Ø4.2 导入锥 · 孔心 r22 / 局部 270°（−X, −Y）', desc: '作用：v8.7 在观看右侧 + USB/后侧（−Y）；v8.6 起 Ø3.6 + 两端 Ø4.2×0.7 导入锥；让小轮毂 Ø3.4×9.2 支柱顺畅穿过（0.10 mm/边），再插进底座定位盘。', boxes: [[-35.6, -24.1, -2.1, -33, -19.9, 2.1]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }, { label: '底座定位盘', dist: '轴向间隙 0.5 mm' }] },
    { name: '可抽拔定位销偏心耳座 / 调节拨杆（观看右侧 · USB/后侧）', size: '2.5 mm 厚 · 扇形 r9–25 · 孔心 r22（−X, −Y）', desc: '作用：v8.7 耳座/拨杆与底座四孔在观看右侧（−X）、USB/后侧（−Y），都向后；v8.6 起 Ø3.6 孔 + 两端 Ø4.2 导入锥；倾角增大时 USB/后侧（−Y）下降，棱镜顶部向 −Y（后）倒，按键侧正面抬起。', boxes: [[-35.6, -25.6, -10, -33, -8, 10]], adjacent: [{ label: '小轮毂 Ø3.4 支柱', dist: '径向间隙 0.10 mm/边' }, { label: '底座定位盘', dist: '轴向间隙 0.5 mm' }, { label: '耳座孔外缘', dist: '余量约 0.9 mm（Ø4.2 导入口）' }] },
    { name: '后左低角棱镜定位唇（L 形）', size: '两腿 7.6 × 1.6 × 5.0 mm · 内口 40.8 mm', desc: '作用：v8.0 取消笼架后，直接扶住 40 mm 棱镜后左角；只占角部，后侧中段 28.8 mm 敞开。', boxes: [[-22, 20.4, 13.1, -14.4, 22, 18.1], [-22, 14.4, 13.1, -20.4, 22, 18.1]], adjacent: [{ label: '40 mm 分光棱镜', dist: '单边间隙约 0.40 mm' }, { label: '定位唇高度', dist: '5.0 mm（棱镜高 40 mm）' }] },
    { name: '后右低角棱镜定位唇（L 形）', size: '两腿 7.6 × 1.6 × 5.0 mm · 内口 40.8 mm', desc: '作用：直接扶住 40 mm 棱镜后右角；只占角部，后侧中段敞开。', boxes: [[14.4, 20.4, 13.1, 22, 22, 18.1], [20.4, 14.4, 13.1, 22, 22, 18.1]], adjacent: [{ label: '40 mm 分光棱镜', dist: '单边间隙约 0.40 mm' }] },
    { name: '前左低角棱镜定位唇（L 形）', size: '两腿 7.6 × 1.6 × 5.0 mm · 内口 40.8 mm', desc: '作用：直接扶住 40 mm 棱镜前左角；只占角部，前侧中段 28.8 mm 敞开。', boxes: [[-22, -22, 13.1, -14.4, -20.4, 18.1], [-22, -22, 13.1, -20.4, -14.4, 18.1]], adjacent: [{ label: '40 mm 分光棱镜', dist: '单边间隙约 0.40 mm' }] },
    { name: '前右低角棱镜定位唇（L 形）', size: '两腿 7.6 × 1.6 × 5.0 mm · 内口 40.8 mm', desc: '作用：直接扶住 40 mm 棱镜前右角；只占角部，前侧中段敞开。', boxes: [[14.4, -22, 13.1, 22, -20.4, 18.1], [20.4, -22, 13.1, 22, -14.4, 18.1]], adjacent: [{ label: '40 mm 分光棱镜', dist: '单边间隙约 0.40 mm' }] },
    { name: '左侧壁（2.4 mm 厚）', size: '2.4 × 51.4 × 23.8 mm', desc: '作用：形成左侧保护壁，开有 MIC2 与 microSD 两个窗口。', boxes: [[-25.7, -25.7, -11.9, -23.3, 25.7, 11.9]] },
    { name: '右侧壁（2.4 mm 厚）', size: '2.4 × 51.4 × 23.8 mm', desc: '作用：形成右侧保护壁，开有 MIC1 与扬声器窗口。', boxes: [[23.3, -25.7, -11.9, 25.7, 25.7, 11.9]] },
    { name: '前侧壁（2.4 mm 厚）', size: '51.4 × 2.4 × 23.8 mm', desc: '作用：前侧保护壁，中间开 16 mm USB-C 缺口。', boxes: [[-25.7, -25.7, -11.9, 25.7, -23.3, 11.9]] },
    { name: '后侧壁（2.4 mm 厚）', size: '51.4 × 2.4 × 23.8 mm', desc: '作用：后侧保护壁，中央开 30 mm 三键按键舱。', boxes: [[-25.7, 23.3, -11.9, 25.7, 25.7, 11.9]] },
    { name: '设备内腔', size: '46.6 × 46.6 × 23.8 mm 净空', desc: '作用：容纳 46×46×22.5 mm 整机；四周约 0.3 mm 间隙，屏幕朝上。', boxes: [[-23.3, -23.3, -11.9, 23.3, 23.3, 11.9]], adjacent: [{ label: 'Waveshare 整机', dist: '单边约 0.3 mm' }, { label: '屏幕玻璃', dist: '与屏窗正对' }] },
  ],
  cover: [
    { name: '外盖板 51.4 × 51.4', size: '51.4 × 51.4 × 2.0 mm', desc: '作用：底面外盖，平整外侧直接贴床；前缘保留指片方便取下底盖。', boxes: [[-25.7, -25.7, -18.3, 25.7, 25.7, -16.3]] },
    { name: '中央插合部（向上插入）', size: '46.2 × 46.2 × 4.4 mm', desc: '作用：向上插入托盘底部 46.6 mm 开口与 4.4 mm 高套环，单边 0.2 mm 间隙；不再有卡扣，插入后由 4 支侧插销锁住。', boxes: [[-23.1, -23.1, -16.3, 23.1, 23.1, -11.9]], adjacent: [{ label: '托盘底部套环内口 46.6 mm', dist: '单边间隙 0.20 mm' }, { label: '托盘底部套环下沿', dist: '外盖板顶面贴合 0.0 mm' }] },
    { name: '左前盲销孔 Ø2.8（深 4.0 mm）', size: 'Ø2.8 × 4.0 mm 盲孔 · x=−15', desc: '作用：接收左前 Ø2.7 侧插销 3.8 mm；孔壁上下各 0.8 mm。', boxes: [[-16.4, -23.3, -15.5, -13.6, -19.1, -12.7]], adjacent: [{ label: '左前盖板侧插销 Ø2.7', dist: '径向间隙 0.05 mm · 入孔 3.8 mm' }] },
    { name: '右前盲销孔 Ø2.8（深 4.0 mm）', size: 'Ø2.8 × 4.0 mm 盲孔 · x=+15', desc: '作用：接收右前 Ø2.7 侧插销 3.8 mm。', boxes: [[13.6, -23.3, -15.5, 16.4, -19.1, -12.7]], adjacent: [{ label: '右前盖板侧插销 Ø2.7', dist: '径向间隙 0.05 mm · 入孔 3.8 mm' }] },
    { name: '左后盲销孔 Ø2.8（深 4.0 mm）', size: 'Ø2.8 × 4.0 mm 盲孔 · x=−15', desc: '作用：接收左后 Ø2.7 侧插销 3.8 mm。', boxes: [[-16.4, 19.1, -15.5, -13.6, 23.3, -12.7]], adjacent: [{ label: '左后盖板侧插销 Ø2.7', dist: '径向间隙 0.05 mm · 入孔 3.8 mm' }] },
    { name: '右后盲销孔 Ø2.8（深 4.0 mm）', size: 'Ø2.8 × 4.0 mm 盲孔 · x=+15', desc: '作用：接收右后 Ø2.7 侧插销 3.8 mm。', boxes: [[13.6, 19.1, -15.5, 16.4, 23.3, -12.7]], adjacent: [{ label: '右后盖板侧插销 Ø2.7', dist: '径向间隙 0.05 mm · 入孔 3.8 mm' }] },
    { name: '散热凹槽 1（最靠后）', size: '30 × 1.6 × 0.9 mm 凹槽', desc: '作用：平底凹槽散热筋，增加底面面积且不悬空。', boxes: [[-15, -14, -18.3, 15, -12.4, -17.35]] },
    { name: '散热凹槽 2', size: '30 × 1.6 × 0.9 mm 凹槽', desc: '作用：平底散热凹槽。', boxes: [[-15, -10.8, -18.3, 15, -9.2, -17.35]] },
    { name: '散热凹槽 3（中央）', size: '30 × 1.6 × 0.9 mm 凹槽', desc: '作用：平底散热凹槽。', boxes: [[-15, -7.6, -18.3, 15, -6, -17.35]] },
    { name: '散热凹槽 4', size: '30 × 1.6 × 0.9 mm 凹槽', desc: '作用：平底散热凹槽。', boxes: [[-15, -4.4, -18.3, 15, -2.8, -17.35]] },
    { name: '散热凹槽 5（最靠前）', size: '30 × 1.6 × 0.9 mm 凹槽', desc: '作用：平底散热凹槽。', boxes: [[-15, -1.2, -18.3, 15, 0.4, -17.35]] },
    { name: '前缘开启指片', size: '14 × 2.7 × 2.0 mm', desc: '作用：拔掉 4 支侧插销后，从前方捏住指片向下拉，取下底盖。', boxes: [[-7, -28.3, -18.3, 7, -25.6, -16.3]] },
  ],
  cap: [
    { name: '插销式左侧盖头 Ø16.4（观看左侧 +X）', size: 'Ø16.4 × 2.0 mm', desc: '作用：v8.3 插销式侧盖在观看左侧（+X）；按压头内侧面贴住托盘左光轴端面，限制插入深度并盖住轴端。', boxes: [[33.5, -8.2, -8.2, 35.5, 8.2, 8.2]], adjacent: [{ label: '托盘左光轴端面', dist: '贴合 0.0 mm' }] },
    { name: '插销杆 Ø3.5 × 6.1', size: 'Ø3.5 × 6.1 mm（插入总长 7.0 mm）', desc: '作用：插进托盘左光轴端面的 Ø3.6 孔（孔深 7.8 mm），靠 0.05 mm/边摩擦固定；v8.3 在观看左侧（+X）。', boxes: [[27.4, -1.75, -1.75, 33.6, 1.75, 1.75]], adjacent: [{ label: '左光轴端面 Ø3.6 孔', dist: '径向间隙 0.05 mm · 孔深 7.8 mm' }, { label: '左侧盖头 Ø16.4', dist: '轴端限位 0.0 mm' }] },
    { name: '插销导入端 Ø2.8 × 1.0', size: 'Ø2.8 × 1.0 mm', desc: '作用：细端引导插销杆进入 Ø3.6 孔，减少对不准时顶偏；孔底留 0.75 mm 间隙。', boxes: [[26.45, -1.4, -1.4, 27.45, 1.4, 1.4]], adjacent: [{ label: '左光轴端面 Ø3.6 孔', dist: '导入间隙 0.40 mm/边' }] },
  ],
  plug: [
    { name: '小轮毂旋钮 Ø10', size: 'Ø10 × 3.0 mm', desc: '作用：手指捏持抽拔；旋钮内侧面贴住耳座外侧。', boxes: [[-5, -5, 0, 5, 5, 3]], adjacent: [{ label: '托盘耳座外侧面', dist: '贴合 0.0 mm' }] },
    { name: '定位支柱 Ø3.4 × 9.2（v9.0）', size: 'Ø3.4 × 9.2 mm（v9.0，+0.2 mm 粗）', desc: '作用：穿过 Ø3.6 耳座孔与 4×Ø3.6 底座孔（v9.0：Ø3.2→Ø3.4；Ø3.6 孔内 0.10 mm/边标称，两端 Ø4.2 导入锥；长 9.2 不变，穿出底座盘约 2.5 mm）。', boxes: [[-1.7, -1.7, 2.3, 1.7, 1.7, 11.5]], adjacent: [{ label: '托盘耳座孔 Ø3.6', dist: '径向间隙 0.10 mm/边' }, { label: '底座四孔 Ø3.6', dist: '径向间隙 0.10 mm/边 · 导入锥 Ø4.2' }] },
  ],
  hingePin: [
    { name: '盖板侧插销旋钮头 Ø7', size: 'Ø7 × 2.0 mm', desc: '作用：手捏/抵住托盘底部套环外侧，限制插入深度，也方便拔出。共 4 支：左前、右前、左后、右后各 1 支。', boxes: [[-3.5, -3.5, 0, 3.5, 3.5, 2.0]], adjacent: [{ label: '托盘套环外侧面', dist: '贴住套环 0.0 mm' }] },
    { name: '盖板侧插销杆 Ø2.7 × 6.4', size: 'Ø2.7 × 6.4 mm', desc: '作用：穿过托盘套环 Ø2.8 孔（2.4 mm 厚），再进入底盖插合部 Ø2.8 盲孔 3.8 mm（孔深 4.0 mm）；前后各 2 支（x=±15，z 托盘局部 −14.1）。', boxes: [[-1.35, -1.35, 2.0, 1.35, 1.35, 8.4]], adjacent: [{ label: '托盘套环销孔 Ø2.8', dist: '径向间隙 0.05 mm' }, { label: '底盖盲销孔 Ø2.8', dist: '入孔 3.8 mm · 孔深 4.0 mm' }] },
  ],
  device: [
    { name: 'Waveshare 整机机身', size: '46 × 46 × 22.5 mm', desc: '作用：屏幕朝上从托盘底部装入；顶部三键朝后、USB-C 朝前。', boxes: [[-23, -23, -11.25, 23, 23, 11.25]], adjacent: [{ label: '屏幕玻璃', dist: '0.03 mm（正面）' }, { label: '设备托盘', dist: '单边约 0.3 mm' }] },
  ],
  screen: [
    { name: 'AMOLED 屏幕玻璃 40 × 40', size: '40 × 40 mm 玻璃面', desc: '作用：显示区正对 42×42 屏窗和 40 mm 棱镜，是光路底部。', boxes: [[-20, -20, 11.24, 20, 20, 11.32]], adjacent: [{ label: '40 mm 分光棱镜', dist: '约 0.25 mm（正上方）' }, { label: '整机机身', dist: '0.03 mm（贴合）' }] },
  ],
  prism: [
    { name: '40 mm 分光棱镜', size: '40 × 40 × 40 mm', desc: '作用：位于屏幕正上方，把屏幕光反射向观看方向；v8.0 直接从托盘顶部放入四角低定位唇，无独立笼架。', boxes: [[-20, -20, 11.5, 20, 20, 51.5]], adjacent: [{ label: 'AMOLED 屏幕玻璃', dist: '约 0.25 mm（正下方）' }, { label: '托盘四角低定位唇', dist: '单边约 0.40 mm · 高 5 mm' }, { label: '每边中段敞开', dist: '28.8 mm' }] },
  ],
};


function rayAabbHit(origin, dir, box) {
  let tmin = -Infinity, tmax = Infinity;
  for (let axis = 0; axis < 3; axis += 1) {
    const o = origin[axis], d = dir[axis], lo = box[axis], hi = box[axis + 3];
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    let t1 = (lo - o) / d, t2 = (hi - o) / d;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : 0;
}

function pickFeature(partId, viewer, clientX, clientY, transform) {
  const features = AS_FEATURES[partId];
  if (!features || !viewer) return null;
  const ray = viewer.rayAtClient(clientX, clientY);
  if (!ray) return null;
  let origin = ray.origin, dir = ray.dir;
  if (transform?.inverse) {
    const inv = transform.inverse;
    const o = inv(origin[0], origin[1], origin[2]);
    const q = inv(origin[0] + dir[0], origin[1] + dir[1], origin[2] + dir[2]);
    origin = [o.x, o.y, o.z];
    dir = [q.x - o.x, q.y - o.y, q.z - o.z];
  }
  let best = null, bestT = Infinity;
  for (const feat of features) {
    for (const box of feat.boxes) {
      const t = rayAabbHit(origin, dir, box);
      if (t !== null && t < bestT) { bestT = t; best = feat; }
    }
  }
  return best;
}

function featureTipHTML(partId, feature, liveNeighbors, forStlPreview = false) {
  const design = Array.isArray(feature.adjacent) && feature.adjacent.length > 0;
  return hoverTipHTML({
    name: feature.name,
    tag: `${AS_HOVER_NAMES[partId] || partId} · 机构`,
    size: feature.size,
    desc: feature.desc || '',
    neighbors: design ? feature.adjacent : liveNeighbors,
    adjacentTitle: design ? '相邻 / 配合结构 · 设计间隙' : '相邻结构 · 当前姿态最近表面距离',
    note: design
      ? (forStlPreview ? '单件 STL 预览：显示机构尺寸与设计配合值；当前姿态实测请在交互装配中查看。' : '设计间隙来自结构定义；部件级当前姿态实测距离可在未命中机构区域时查看。')
      : (forStlPreview ? '单件 STL 预览：无相邻结构；相邻件距离请在交互装配中查看。' : '当前姿态最小表面距离；0 表示贴合、咬合或过盈。'),
  });
}
let stlTipMesh = null;
let stlTipLabel = '';
let stlFeaturePartId = '';

function asHoverGeo() {
  const sig = [asState.step, asState.explode, asState.tilt, asState.prismSize].join('|');
  if (asHoverCache.sig === sig) return asHoverCache;
  const parts = new Map();
  for (const part of asScene().parts) {
    if (parts.has(part.id)) continue;
    const bvh = buildWorldBVH(part.mesh, part.transform);
    parts.set(part.id, { bvh: bvh.root, points: bvh.points, mesh: part.mesh });
  }
  asHoverCache.sig = sig;
  asHoverCache.parts = parts;
  asHoverCache.dist = new Map();
  return asHoverCache;
}

function asNearestParts(partId) {
  const geo = asHoverGeo();
  if (geo.dist.has(partId)) return geo.dist.get(partId);
  const self = geo.parts.get(partId);
  if (!self) return [];
  const list = [];
  for (const [id, other] of geo.parts) {
    if (id === partId) continue;
    list.push({ id, d: Math.sqrt(meshPairMinDistSq(self, other)) });
  }
  list.sort((a, b) => a.d - b.d);
  const out = list.slice(0, 3).map(({ id, d }) => ({
    label: AS_HOVER_NAMES[id] || id,
    dist: d < 0.005 ? '0.0 mm（接触 / 过盈）' : d < 0.1 ? `${d.toFixed(2)} mm` : `${d.toFixed(1)} mm`,
  }));
  geo.dist.set(partId, out);
  return out;
}

function stlHoverHandler(part, e) {
  if (!stlTip || !stlCanvasWrap) return;
  if (!part || !stlTipMesh) { hideHoverTip(stlTip); return; }
  const feature = (stlViewer && stlFeaturePartId && e)
    ? pickFeature(stlFeaturePartId, stlViewer, e.clientX, e.clientY, null)
    : null;
  if (feature) {
    stlTip.innerHTML = featureTipHTML(stlFeaturePartId, feature, [], true);
    placeHoverTip(stlTip, stlCanvasWrap, e);
    return;
  }
  stlTip.innerHTML = hoverTipHTML({
    name: stlTipLabel || 'STL 结构', tag: 'STL 单件', size: hoverSizeText(stlTipMesh),
    neighbors: [], note: '单件 STL 预览没有相邻结构；相邻件距离请在「交互装配」中悬浮查看。',
  });
  placeHoverTip(stlTip, stlCanvasWrap, e);
}

function asHoverHandler(part, e) {
  if (!asTip || !asCanvasWrap) return;
  if (!part) { hideHoverTip(asTip); return; }
  const feature = (asState.viewer && e)
    ? pickFeature(part.id, asState.viewer, e.clientX, e.clientY, part.transform)
    : null;
  if (feature) {
    const liveNeighbors = feature.adjacent?.length ? [] : asNearestParts(part.id);
    asTip.innerHTML = featureTipHTML(part.id, feature, liveNeighbors, false);
    placeHoverTip(asTip, asCanvasWrap, e);
    return;
  }
  asTip.innerHTML = hoverTipHTML({
    name: AS_HOVER_NAMES[part.id] || part.id, tag: '装配结构', size: hoverSizeText(part.mesh),
    neighbors: asNearestParts(part.id), note: '当前俯仰 / 爆炸视图下的最小表面距离；0 表示贴合、卡扣咬合或过盈。',
  });
  placeHoverTip(asTip, asCanvasWrap, e);
}

function closeStlViewer() {
  if (!stlOverlay || stlOverlay.hidden) return;
  stlOverlay.hidden = true;
  hideHoverTip(stlTip);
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
    onHover: stlHoverHandler,
  });
  stlTipMesh = mesh;
  stlTipLabel = label || file || 'STL 结构';
  const filePrefix = /^(0[1-7])-/.exec(file || '');
  stlFeaturePartId = filePrefix ? ({ '01': 'base', '02': 'shell', '03': 'holder', '04': 'cover', '05': 'cap', '06': 'plug', '07': 'hingePin' }[filePrefix[1]] || '') : '';
  hideHoverTip(stlTip);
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
    desc: '把托盘两侧 Ø9 光轴对准底座两个顶部开口 C 形卡座，竖直下压，听到/感觉到“咔哒”声即卡住；v9.0 C 形卡座弹臂加厚到 2.8×6 mm（开口 8.86 mm，比 v8.x 更耐用），底座立柱、C 形鞍座与双夹爪会夹住光轴。',
    active: ['base', 'shell'],
  },
  {
    title: '从底部装入 Waveshare 整机',
    desc: '屏幕朝上，从托盘底部向上装入整机；三键朝按键/观看近侧（+Y）、USB-C 朝 USB/远侧（−Y），让屏幕对准顶部 42 × 42 屏窗；左扬声器/MIC1、右 microSD/MIC2 对侧窗。',
    active: ['device'],
  },
  {
    title: '插入底盖并装入 4 支盖板侧插销',
    desc: '把底盖中央 46.2 mm 插合部向上插入托盘底部 46.6 mm 开口，四边 4.4 mm 套环包住，外盖板贴住套环下沿；再从**前侧** 2 个孔（左前/右前）与**后侧** 2 个孔（左后/右后）水平推入 4 支 Ø2.7 盖板侧插销（Ø7×2.0 头），穿过 Ø2.8 套环孔进入 Ø2.8 盲孔 3.8 mm，直至 Ø7 头贴住套环；轻拉底盖应被销挡住。拔掉 4 支销即可向下取下底盖。',
    active: ['cover'],
  },
  {
    title: '把 40 mm 棱镜放入托盘低角定位唇',
    desc: 'v8.0 已取消独立棱镜笼架：托盘顶面四角直接做出 4 个 5 mm 高、L 形低定位唇，内口 40.8 mm；把 40 mm 分光棱镜从托盘顶部竖直放入，让底面轻贴屏幕中央（约 0.25 mm 间隙），四边各有约 0.4 mm 间隙，四角被轻轻扶住。每边中段 28.8 mm 完全敞开，不再有笼架立柱/侧轨/前唇挡住棱镜。确认 45° 光路方向。',
    active: ['prism'],
  },
  {
    title: '插入侧盖，调节俯仰',
    desc: '把插销式侧盖的 Ø3.5 插杆对准观看左侧（+X）光轴端面的 Ø3.6 孔（前端有 Ø2.8 导入端），水平压入到底，直到 Ø16.4 头贴住轴端，靠 0.05 mm/边摩擦固定；把可抽拔小轮毂的支柱穿过观看右侧（−X）USB/后侧（−Y）的耳座孔，插进底座观看右侧（−X）USB/后侧（−Y）四孔盘的 15° / 28.33° / 41.67° / 55° 任一孔（v8.7：四孔与耳座都向后，在 USB 侧 −Y；v9.0 小轮毂支柱 Ø3.4×9.2，0.10 mm/边；C 形卡座已加厚）。倾角增大时 USB/后侧（−Y）下降，棱镜顶部向 −Y（后）倒、按键侧正面抬起。换角度时拔出小轮毂、转动托盘、换孔插入。',
    active: ['cap'],
  },
];

const asState = {
  step: 0,
  explode: 0.0,
  tilt: 25,
  prismSize: 40,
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
  const move = (x, y, z) => {
    // tilt around the X axis through the hinge centre (local origin), then shift to pivot z=46.
    // v8.7: ear/lever/dial are on the viewer-right (-X) and BACK on the USB side (-Y);
    // positive tilt drops the USB side and leans the prism top BACK toward -Y.
    const yt = y * cos - z * sin;
    const zt = y * sin + z * cos;
    return { x: x + dx, y: yt + dy, z: zt + 46 + dz };
  };
  move.inverse = (x, y, z) => {
    const x0 = x - dx;
    const y0 = y - dy;
    const z0 = z - 46 - dz;
    return { x: x0, y: y0 * cos + z0 * sin, z: z0 * cos - y0 * sin };
  };
  return move;
}

function asScene() {
  const m = asState.meshes;
  const c = asState.colors;
  if (!m.base) return { parts: [] };
  const step = asState.step;
  const partStep = {
    base: 0, shell: 0, device: 1, cover: 2, prism: 3, cap: 4,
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
  const add = (id, part, mesh, color, extra = {}) => {
    if (!mesh) return;
    const alpha = extra.alpha ?? alphaOf(part);
    if (!(alpha > 0)) return;
    parts.push({
      id,
      part,
      mesh,
      color,
      alpha,
      explode: extra.explode,
      transform: extra.transform !== undefined
        ? extra.transform
        : (part === 'base' ? null : asTransform({ explode: extra.explode || [0, 0, 0] })),
    });
  };
  add('base', 'base', m.base, c.base, { explode: [0, 0, 0] });
  add('shell', 'shell', m.shell, c.shell, { explode: [0, 0, 0] });
  // device
  const deviceStep = stateOf('device');
  add('device', 'device', m.device, '#202d38', { alpha: deviceStep === 'future' ? 0 : 1, explode: [0, -95, -18] });
  add('screen', 'device', m.screen, '#0d4752', { alpha: deviceStep === 'future' ? 0 : 0.95, explode: [0, -95, -18] });
  add('cover', 'cover', m.cover, c.rearCover, { explode: [0, -120, -30] });
  add('prism', 'prism', m['prism' + asState.prismSize], '#9dfcf0', { alpha: step >= 3 ? (step === 3 ? 0.72 : 0.46) : 0, explode: [0, 0, 126] });
  add('cap', 'cap', m.cap, c.sideCap, { explode: [47, 0, 0] });
  // v7.1 four cover pins: they belong to the bottom-cover joint and tilt/explode with the cover.
  if (m.hingePin) {
    const coverPinTransform = asTransform({ explode: [0, -120, -30] });
    const pinAlpha = step >= 2 ? (step === 2 ? 1 : 0.88) : 0;
    const pinColor = c.coverPin1 || c.sideCap;
    const pin = (id, cx, front) => add(id, 'pin', m.hingePin, pinColor, {
      alpha: pinAlpha,
      transform: (x, y, pz) => coverPinTransform(
        cx + x,
        front ? -27.7 + pz : 27.7 - pz,
        -14.1 + y
      ),
    });
    pin('pinFL', -15, true);
    pin('pinFR', 15, true);
    pin('pinBL', -15, false);
    pin('pinBR', 15, false);
  }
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
    ['prism', '棱镜', '#9dfcf0'],
    ['cap', '侧盖', c.sideCap],
    ['pin', '盖板侧插销 ×4', c.coverPin1 || c.sideCap],
  ];
  const step = asState.step;
  asLegend.innerHTML = items
    .map(([key, label, color], idx) => {
      const partStep = [0, 0, 1, 2, 3, 4, 0][idx];
      const cls = partStep === step ? 'is-active' : partStep < step ? 'is-done' : '';
      return `<span class="${cls}"><i style="background:${color}"></i>${label}</span>`;
    })
    .join('');
}

function applyAsStep() {
  hideHoverTip(asTip);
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
  hideHoverTip(asTip);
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
  hideHoverTip(asTip);
  asHoverCache.sig = '';
  asHoverCache.dist.clear();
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
  asStepDesc.textContent = '正在读取底座、屏幕朝上托盘、底盖与侧盖的 STL 网格。';
  asLegend.innerHTML = '';
  asSteps.innerHTML = '';
  asPlay.disabled = true;

  try {
    // v8.0: the separate prism holder is removed; the tray top carries the low corner guides.
    const names = ['base', 'shell', 'cover', 'cap', 'hingePin'];
    const [base, shell, cover, cap, hingePin] = await Promise.all(names.map((name) => fetchSTL(urls[name])));
    if (token !== asState.token || asOverlay.hidden) return;
    asState.meshes = {
      base, shell, cover, cap, hingePin,
      device: makeBoxMesh(46, 46, 22.5),
      screen: makeTopQuadMesh(40, 40, 11.28),
      prism40: makeBoxMesh(40, 40, 40),
    };
    // v3: prism centre sits directly above the screen centre (x=0, y=0),
    // resting with its bottom at z = 11.5 mm in the screen-up tray frame.
    for (const size of [40]) {
      const m = asState.meshes['prism' + size];
      const bottom = 11.5;
      for (let i = 0; i < m.positions.length; i += 3) {
        m.positions[i + 2] += bottom + size / 2;
      }
      m.min[2] += bottom + size / 2; m.max[2] += bottom + size / 2;
    }
    asState.loading = false;
    asPlay.disabled = false;

    asState.prismSize = 40;
    asState.viewer = new OrbitViewer(asCanvas, {
      autoRotate: false,
      // v8.3: view from the button side (+Y), the actual viewing front; this makes
      // the push-in side cap appear on the viewer's LEFT (+X) and the lever/dial on the RIGHT (-X).
      yaw: Math.PI - 0.7,
      pitch: 0.36,
      getScene: asScene,
      onHover: asHoverHandler,
    });
    asState.viewer.restYaw = Math.PI - 0.7;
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
  hideHoverTip(asTip);
  asExplodeValue.textContent = `${asExplode.value}%`;
  asState.viewer?.render(performance.now());
});
asTilt?.addEventListener('input', () => {
  asState.tilt = Number(asTilt.value);
  hideHoverTip(asTip);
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
