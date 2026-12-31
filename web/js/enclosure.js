/**
 * Enclosure Studio — parametric 3D printable shell configurator.
 *
 * The heavy lifting (STL / multi-colour 3MF generation) happens on the local
 * server. This module only owns the interactive editor and the orbit preview.
 */

import { openStlViewer, openAssemblyViewer } from './model-viewer.js';

const BOARDS = [
  { id: 'esp32-s3-devkit', name: 'ESP32-S3-DevKitC-1', w: 63, d: 26, h: 8 },
  { id: 'esp32-s3-supermini', name: 'ESP32-S3 SuperMini', w: 22.5, d: 18, h: 6 },
  { id: 'xiao-esp32s3', name: 'Seeed XIAO ESP32S3', w: 21, d: 17.5, h: 5 },
  { id: 'esp32-devkit-v1', name: 'ESP32 DevKit V1', w: 55, d: 28, h: 8 },
];

const SCREENS = [
  { id: '1.28-round', name: '1.28" 圆形 · 240×240', w: 40, h: 40, t: 3 },
  { id: '1.54-square', name: '1.54" 方形 · 240×240', w: 35, h: 35, t: 3 },
  { id: '2.0-tft', name: '2.0" TFT · 320×240', w: 46, h: 34, t: 3 },
  { id: '2.4-tft', name: '2.4" TFT · 320×240', w: 52, h: 40, t: 3 },
  { id: '2.8-tft', name: '2.8" TFT · 320×240', w: 60, h: 47, t: 3 },
  { id: '3.2-tft', name: '3.2" TFT · 320×240', w: 68, h: 52, t: 3 },
  { id: '3.5-tft', name: '3.5" TFT · 480×320', w: 78, h: 58, t: 3 },
];

const PRISMS = [20, 25, 30, 40, 50];
const WALL = 2.4;
const CLEARANCE = 0.4;
const DEFAULT_VIEW = { yaw: -34, pitch: 20, zoom: 1 };

const overlay = document.getElementById('enclosureOverlay');
const trigger = document.getElementById('enclosureTrigger');
const closeBtn = document.getElementById('encClose');
const boardSelect = document.getElementById('encBoard');
const screenSelect = document.getElementById('encScreen');
const boardW = document.getElementById('encBoardW');
const boardD = document.getElementById('encBoardD');
const boardH = document.getElementById('encBoardH');
const screenW = document.getElementById('encScreenW');
const screenH = document.getElementById('encScreenH');
const screenT = document.getElementById('encScreenT');
const prismBox = document.getElementById('encPrisms');
const prismCustom = document.getElementById('encPrismCustom');
const screenHint = document.getElementById('encScreenHint');
const canvas = document.getElementById('encCanvas');
const specEl = document.getElementById('encSpec');
const legendEl = document.getElementById('encLegend');
const generateBtn = document.getElementById('encGenerate');
const noteEl = document.getElementById('encNote');
const generatedEl = document.getElementById('encGenerated');
const dirEl = document.getElementById('encDir');
const downloadsEl = document.getElementById('encDownloads');
const historyEl = document.getElementById('encHistory');
const historyListEl = document.getElementById('encHistoryList');
const resetViewBtn = document.getElementById('encResetView');
const tabEditor = document.getElementById('encTabEditor');
const tabLibrary = document.getElementById('encTabLibrary');
const editorView = document.getElementById('encEditorView');
const libraryView = document.getElementById('encLibraryView');
const libraryCards = document.getElementById('encLibraryCards');
const libraryStatus = document.getElementById('encLibraryStatus');
const libraryCount = document.getElementById('encLibraryCount');
const libraryBadge = document.getElementById('encLibraryBadge');
const libraryCanvasHost = document.getElementById('encLibraryCanvasHost');
const libraryName = document.getElementById('encLibraryName');
const libraryDesc = document.getElementById('encLibraryDesc');
const librarySpec = document.getElementById('encLibrarySpec');
const libraryLegend = document.getElementById('encLibraryLegend');
const libraryDownload = document.getElementById('encLibraryDownload');
const libraryEdit = document.getElementById('encLibraryEdit');
const libraryAssemble = document.getElementById('encLibraryAssemble');
const libraryWorkflow = document.getElementById('encLibraryWorkflow');
const libraryTip = document.getElementById('encLibraryTip');
const libraryFiles = document.getElementById('encLibraryFiles');
const specialPreview = document.getElementById('encSpecialPreview');
const specialImage = document.getElementById('encSpecialImage');

const editorCanvasWrap = canvas.closest('.enc-canvas-wrap');
const editorPreviewEl = editorCanvasWrap?.parentElement;
let previewConfig;
let activeTab = 'editor';
let libraryLoaded = false;
let libraryItems = [];
let selectedLibraryId = '';
let libraryView3d = { ...DEFAULT_VIEW };

const state = {
  boardId: BOARDS[0].id,
  board: { ...BOARDS[0] },
  screenId: SCREENS[3].id,
  screen: { ...SCREENS[3] },
  prism: 40,
  colors: {
    base: '#1b2733',
    screenFrame: '#10e0ea',
    prismHolder: '#ff2d95',
    lid: '#3a4a58',
  },
  view: { ...DEFAULT_VIEW },
};

previewConfig = state;

const colorInputs = [
  ['base', document.getElementById('encColorBase'), document.getElementById('encColorBaseHex'), document.getElementById('encColorDotBase')],
  ['screenFrame', document.getElementById('encColorScreen'), document.getElementById('encColorScreenHex'), document.getElementById('encColorDotScreen')],
  ['prismHolder', document.getElementById('encColorPrism'), document.getElementById('encColorPrismHex'), document.getElementById('encColorDotPrism')],
  ['lid', document.getElementById('encColorLid'), document.getElementById('encColorLidHex'), document.getElementById('encColorDotLid')],
];

const ctx = canvas.getContext('2d');
let raf = 0;
let lastFocus = null;
let dragging = null;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || min));
}

function derive(scene = state) {
  const board = scene.board;
  const screen = scene.screen;
  const innerW = Math.max(screen.w + 8, board.w + 8, scene.prism + 12);
  const innerD = Math.max(screen.h * 0.85 + 10, board.d + 14, scene.prism + 22);
  const outerW = innerW + WALL * 2;
  const outerD = innerD + WALL * 2;
  const baseH = Math.max(16, board.h + 10, scene.prism * 0.35);
  return { innerW, innerD, outerW, outerD, baseH };
}

function buildSelects() {
  boardSelect.innerHTML =
    BOARDS.map((board) => `<option value="${board.id}">${board.name} · ${board.w}×${board.d} mm</option>`).join('') +
    '<option value="custom">自定义板卡尺寸</option>';
  boardSelect.value = state.boardId;
  screenSelect.innerHTML =
    SCREENS.map((screen) => `<option value="${screen.id}">${screen.name} · ${screen.w}×${screen.h} mm</option>`).join('') +
    '<option value="custom">自定义屏幕尺寸</option>';
  screenSelect.value = state.screenId;
  prismBox.innerHTML = PRISMS.map(
    (size) => `<button class="enc-prism" type="button" data-size="${size}">${size}mm</button>`
  ).join('');
  prismCustom.value = state.prism;
  syncControls();
  syncColorControls();
}

function syncColorControls() {
  for (const [key, input, hex, dot] of colorInputs) {
    if (!input) continue;
    input.value = state.colors[key];
    if (hex) hex.textContent = state.colors[key].toUpperCase();
    if (dot) dot.style.background = state.colors[key];
  }
}

function makeSpec() {
  const d = derive();
  const screen = state.screen;
  specEl.innerHTML = [
    `外壳 <b>${d.outerW.toFixed(1)} × ${d.outerD.toFixed(1)} × ${d.baseH.toFixed(1)} mm</b>`,
    `板卡 <b>${state.board.w} × ${state.board.d} × ${state.board.h} mm</b>`,
    `屏幕 <b>${screen.w} × ${screen.h} mm</b>`,
    `棱镜 <b>${state.prism} mm</b>`,
    `壁厚 <b>${WALL} mm</b>`,
  ].join('');
}

function makeLegend() {
  const items = [
    ['底座', state.colors.base],
    ['屏幕压框', state.colors.screenFrame],
    ['棱镜支架', state.colors.prismHolder],
    ['底部盖板', state.colors.lid],
  ];
  legendEl.innerHTML = items
    .map(([label, color]) => `<span><i style="background:${color}"></i>${label}</span>`)
    .join('');
}

function syncControls() {
  if (document.activeElement !== boardW) boardW.value = state.board.w;
  if (document.activeElement !== boardD) boardD.value = state.board.d;
  if (document.activeElement !== boardH) boardH.value = state.board.h;
  if (document.activeElement !== screenW) screenW.value = state.screen.w;
  if (document.activeElement !== screenH) screenH.value = state.screen.h;
  if (document.activeElement !== screenT) screenT.value = state.screen.t;
  if (document.activeElement !== prismCustom) prismCustom.value = state.prism;
  [...prismBox.children].forEach((button) => {
    button.classList.toggle('is-active', Number(button.dataset.size) === Number(state.prism));
  });
  if (screenHint) {
    screenHint.textContent =
      state.screenId === 'custom'
        ? `自定义屏幕 · ${state.screen.w} × ${state.screen.h} mm · 厚 ${state.screen.t} mm`
        : `外观 ${state.screen.w} × ${state.screen.h} mm · 厚 ${state.screen.t} mm · 45° 安装`;
  }
}

function update() {
  syncControls();
  makeSpec();
  makeLegend();
  scheduleDraw();
}

/* -------------------------------- preview -------------------------------- */

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  // 1× backing store keeps the software z-buffer fast; CSS still renders sharply.
  canvas.width = Math.max(1, Math.round(rect.width));
  canvas.height = Math.max(1, Math.round(rect.height));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function hexToRgb(hex) {
  const value = String(hex || '#000000').replace('#', '');
  return {
    r: parseInt(value.slice(0, 2), 16) || 0,
    g: parseInt(value.slice(2, 4), 16) || 0,
    b: parseInt(value.slice(4, 6), 16) || 0,
  };
}

function shade(hex, factor = 1, alpha = 1) {
  const { r, g, b } = hexToRgb(hex);
  const mix = (v) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgba(${mix(r)}, ${mix(g)}, ${mix(b)}, ${alpha})`;
}

function rotatePoint(point, view = previewConfig.view) {
  const { yaw, pitch } = view;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const x1 = point[0] * cy - point[1] * sy;
  const y1 = point[0] * sy + point[1] * cy;
  const y2 = y1 * cp - point[2] * sp;
  const z2 = y1 * sp + point[2] * cp;
  return { x: x1, y: -z2, z: y2 };
}

function buildScene(now, scene = previewConfig) {
  const d = derive(scene);
  const prism = scene.prism;
  const board = scene.board;
  const screen = scene.screen;
  const colors = scene.colors;
  const faces = [];

  const addFace = (points, fill, stroke = null, lineWidth = 1) => {
    faces.push({ points, fill, stroke, lineWidth });
  };

  const addBox = (x0, x1, y0, y1, z0, z1, color, options = {}) => {
    const alpha = options.alpha ?? 1;
    const edge = options.edge || 'rgba(190, 255, 238, 0.26)';
    const edgeAlpha = options.edgeAlpha ?? 0.55;
    const stroke = edgeAlpha > 0 ? shade(colors.screenFrame, 1, edgeAlpha) : null;
    addFace([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shade(color, 1.08, alpha), stroke, 1);
    addFace([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], shade(color, 0.76, alpha), stroke, 1);
    addFace([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(color, 0.66, alpha), stroke, 1);
    addFace([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], shade(color, 0.62, alpha), stroke, 1);
    addFace([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(color, 0.82, alpha), stroke, 1);
    if (options.bottom !== false) {
      addFace([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], shade(color, 0.46, alpha), stroke, 1);
    }
  };

  const outerW = d.outerW;
  const outerD = d.outerD;
  const halfW = outerW / 2;
  const halfD = outerD / 2;
  const baseH = d.baseH;

  /* lid, deliberately exploded below the base so its colour is visible */
  addBox(-halfW - 1.6, halfW + 1.6, -halfD - 1.6, halfD + 1.6, -9.2, -5.6, colors.lid, {
    edgeAlpha: 0.42,
  });

  /* open base tray: floor + four walls, no solid top face */
  addBox(-halfW, halfW, -halfD, halfD, 0, 2.4, colors.base, { edgeAlpha: 0.3, bottom: false });
  addBox(-halfW, -halfW + WALL, -halfD, halfD, 2.4, baseH, colors.base);
  addBox(halfW - WALL, halfW, -halfD, halfD, 2.4, baseH, colors.base);
  addBox(-halfW + WALL, halfW - WALL, halfD - WALL, halfD, 2.4, baseH * 0.86, colors.base);
  addBox(-halfW + WALL, halfW - WALL, -halfD, -halfD + WALL, 2.4, baseH * 0.3, colors.base);

  /* interior floor + board bay */
  addFace(
    [
      [-halfW + WALL, -halfD + WALL, 2.5],
      [halfW - WALL, -halfD + WALL, 2.5],
      [halfW - WALL, halfD - WALL, 2.5],
      [-halfW + WALL, halfD - WALL, 2.5],
    ],
    'rgba(4, 10, 14, 0.88)',
    'rgba(190, 255, 238, 0.16)',
    0.8
  );
  addFace(
    [
      [-board.w / 2, -board.d / 2, 2.8],
      [board.w / 2, -board.d / 2, 2.8],
      [board.w / 2, board.d / 2, 2.8],
      [-board.w / 2, board.d / 2, 2.8],
    ],
    'rgba(16, 224, 234, 0.09)',
    'rgba(16, 224, 234, 0.38)',
    0.9
  );
  // four board stand-off posts
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const px = sx * Math.max(2, board.w / 2 - 5);
      const py = sy * Math.max(2, board.d / 2 - 5);
      addBox(px - 2, px + 2, py - 2, py + 2, 2.4, 7.4, colors.base, { edgeAlpha: 0.28 });
    }
  }

  /* screen, leaning back at 45° */
  const angle = Math.PI / 4;
  const screenCenter = {
    x: 0,
    y: -halfD * 0.52,
    z: baseH + screen.h * 0.5,
  };
  const u = [1, 0, 0];
  const v = [0, Math.cos(angle), Math.sin(angle)];
  const n = [0, -Math.sin(angle), Math.cos(angle)];
  const panelCorner = (sx, sy, scale = 1, offset = 0) => [
    screenCenter.x + u[0] * (sx * screen.w * scale) / 2 + v[0] * (sy * screen.h * scale) / 2 + n[0] * offset,
    screenCenter.y + u[1] * (sx * screen.w * scale) / 2 + v[1] * (sy * screen.h * scale) / 2 + n[1] * offset,
    screenCenter.z + u[2] * (sx * screen.w * scale) / 2 + v[2] * (sy * screen.h * scale) / 2 + n[2] * offset,
  ];
  addFace(
    [panelCorner(-1, 1, 1.16), panelCorner(1, 1, 1.16), panelCorner(1, -1, 1.16), panelCorner(-1, -1, 1.16)],
    shade(colors.screenFrame, 0.82, 0.92),
    shade(colors.screenFrame, 1.2, 0.95),
    1.2
  );
  const screenFront = [
    panelCorner(-1, 1, 1, 1.2),
    panelCorner(1, 1, 1, 1.2),
    panelCorner(1, -1, 1, 1.2),
    panelCorner(-1, -1, 1, 1.2),
  ];
  addFace(screenFront, 'rgb(3, 10, 14)', shade(colors.screenFrame, 1.5, 0.9), 1);
  // soft lit LCD surface
  addFace(
    [panelCorner(-0.86, 0.86, 1, 1.7), panelCorner(0.86, 0.86, 1, 1.7), panelCorner(0.86, -0.86, 1, 1.7), panelCorner(-0.86, -0.86, 1, 1.7)],
    shade(colors.screenFrame, 1.15, 0.13),
    null
  );
  // subtle screen scanlines
  for (let i = 1; i < 7; i += 1) {
    const t = i / 7;
    const a = panelCorner(-1, 1 - 2 * t);
    const b = panelCorner(1, 1 - 2 * t);
    addFace([a, b, [b[0], b[1], b[2]], [a[0], a[1], a[2]]], null, shade(colors.screenFrame, 1.2, 0.24), 0.6);
  }

  /* prism holder rails */
  const prismCenter = {
    x: 0,
    y: 0,
    z: screenCenter.z + screen.h * 0.5 + prism * 0.5 + 10 + Math.sin(now / 1500) * 1.1,
  };
  const railW = 3;
  for (const sx of [-1, 1]) {
    addBox(
      sx * (prism / 2 + 2.5) - railW / 2,
      sx * (prism / 2 + 2.5) + railW / 2,
      -8,
      8,
      screenCenter.z + screen.h * 0.28,
      prismCenter.z - prism / 2 - 1,
      colors.prismHolder,
      { edgeAlpha: 0.5 }
    );
  }
  // short back lip that keeps the prism from sliding backwards
  addBox(
    -prism / 2 - 2,
    prism / 2 + 2,
    prism / 2 + 1,
    prism / 2 + 3,
    prismCenter.z - prism / 2 - 1,
    prismCenter.z - prism / 2 + 4,
    colors.prismHolder,
    { edgeAlpha: 0.45 }
  );

  /* prism cube — glass with coloured edges */
  addBox(
    prismCenter.x - prism / 2,
    prismCenter.x + prism / 2,
    prismCenter.y - prism / 2,
    prismCenter.y + prism / 2,
    prismCenter.z - prism / 2,
    prismCenter.z + prism / 2,
    colors.screenFrame,
    { alpha: 0.13, edgeAlpha: 0.82, bottom: false }
  );

  /* faint beams from screen to prism */
  addFace(
    [
      [-screen.w * 0.22, screenCenter.y - 2, screenCenter.z + 5],
      [screen.w * 0.22, screenCenter.y - 2, screenCenter.z + 5],
      [prism * 0.2, prismCenter.y, prismCenter.z - prism * 0.12],
      [-prism * 0.2, prismCenter.y, prismCenter.z - prism * 0.12],
    ],
    'rgba(16, 224, 234, 0.06)',
    'rgba(16, 224, 234, 0.22)',
    0.8
  );

  return { faces, prismCenter, screenCenter, screenFront, d };
}

function parseFillColor(value) {
  const match = /rgba?\(([^)]+)\)/.exec(value || '');
  if (!match) return null;
  const parts = match[1].split(',').map((part) => Number(part.trim()));
  if (parts.length < 3 || parts.some((part, index) => index < 3 && !Number.isFinite(part))) return null;
  return {
    r: Math.max(0, Math.min(255, parts[0])),
    g: Math.max(0, Math.min(255, parts[1])),
    b: Math.max(0, Math.min(255, parts[2])),
    a: Number.isFinite(parts[3]) ? Math.max(0, Math.min(1, parts[3])) : 1,
  };
}

function shadedFaceColor(fill, normal) {
  const light = [-0.38, -0.55, -0.74];
  const len = Math.hypot(...light) || 1;
  const dot = Math.abs((normal.x * light[0] + normal.y * light[1] + normal.z * light[2]) / len);
  const luma = 0.56 + dot * 0.54;
  const spec = Math.pow(dot, 20) * 0.16;
  return {
    r: Math.min(255, fill.r * luma + 255 * spec),
    g: Math.min(255, fill.g * luma + 255 * spec),
    b: Math.min(255, fill.b * luma + 255 * spec),
    a: fill.a,
  };
}

function triangleNormal(a, b, c) {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vy = c.y - a.y;
  const vz = c.z - a.z;
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  return { x: nx, y: ny, z: nz };
}

function rasterizeTriangle(data, width, height, zbuf, a, b, c, color, writeDepth) {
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

function renderScene3D(scene, config, scale, ox, oy) {
  const width = canvas.width;
  const height = canvas.height;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const zbuf = new Float32Array(width * height).fill(Infinity);
  const opaque = [];
  const transparent = [];

  for (const face of scene.faces) {
    if (!face.fill || face.fill === 'none' || face.points.length < 3) continue;
    const fill = parseFillColor(face.fill);
    if (!fill) continue;
    const projected = face.points.map((point) => {
      const rotated = rotatePoint(point, config.view);
      return {
        x: rotated.x * scale + ox,
        y: rotated.y * scale + oy,
        z: rotated.z,
      };
    });
    const baseNormal = triangleNormal(projected[0], projected[1], projected[2]);
    const color = shadedFaceColor(fill, baseNormal);
    const list = fill.a >= 0.82 ? opaque : transparent;
    for (let i = 1; i < projected.length - 1; i += 1) {
      list.push({
        a: projected[0],
        b: projected[i],
        c: projected[i + 1],
        color,
        depth: (projected[0].z + projected[i].z + projected[i + 1].z) / 3,
      });
    }
  }

  for (const triangle of opaque) {
    rasterizeTriangle(data, width, height, zbuf, triangle.a, triangle.b, triangle.c, triangle.color, true);
  }
  transparent.sort((a, b) => b.depth - a.depth);
  for (const triangle of transparent) {
    rasterizeTriangle(data, width, height, zbuf, triangle.a, triangle.b, triangle.c, triangle.color, false);
  }

  ctx.putImageData(image, 0, 0);
}

function drawScene(now, config = previewConfig) {
  const width = canvas.width;
  const height = canvas.height;
  if (!width || !height) return;

  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#0a151d');
  bg.addColorStop(0.58, '#071017');
  bg.addColorStop(1, '#050b10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // ambient glow
  const glow = ctx.createRadialGradient(width * 0.5, height * 0.46, 8, width * 0.5, height * 0.46, width * 0.52);
  glow.addColorStop(0, 'rgba(16, 224, 234, 0.1)');
  glow.addColorStop(0.48, 'rgba(255, 45, 149, 0.04)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // grid
  ctx.save();
  ctx.strokeStyle = 'rgba(120, 190, 165, 0.045)';
  ctx.lineWidth = 1;
  for (let x = -width; x < width * 2; x += 26) {
    ctx.beginPath();
    ctx.moveTo(x, height);
    ctx.lineTo(x - 250, 0);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  const scene = buildScene(now, config);
  const rotated = scene.faces.map((face) => ({
    ...face,
    projected: face.points.map((point) => rotatePoint(point, config.view)),
  }));
  const all = rotated.flatMap((face) => face.projected);
  const minX = Math.min(...all.map((p) => p.x));
  const maxX = Math.max(...all.map((p) => p.x));
  const minY = Math.min(...all.map((p) => p.y));
  const maxY = Math.max(...all.map((p) => p.y));
  const fit = Math.min((width - 120) / Math.max(1, maxX - minX), (height - 130) / Math.max(1, maxY - minY));
  const scale = fit * config.view.zoom;
  const ox = width / 2 - ((minX + maxX) / 2) * scale;
  const oy = height / 2 - ((minY + maxY) / 2) * scale + 10;

  // ground shadow
  ctx.save();
  ctx.translate(width / 2, oy + scene.d.baseH * scale * 0.3);
  ctx.scale(1, 0.3);
  const shadow = ctx.createRadialGradient(0, 0, 2, 0, 0, scene.d.outerW * scale * 0.65);
  shadow.addColorStop(0, 'rgba(16, 224, 234, 0.16)');
  shadow.addColorStop(0.5, 'rgba(255, 45, 149, 0.05)');
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.arc(0, 0, scene.d.outerW * scale * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  renderScene3D(scene, config, scale, ox, oy);

  const projectPoint3 = (point) => {
    const rotated = rotatePoint(point, config.view);
    return { x: rotated.x * scale + ox, y: rotated.y * scale + oy };
  };

  // Clean LCD surface overlay: hides z-buffer seams and makes the screen read
  // as a real powered panel rather than a semi-transparent plane.
  const screenPoints = (scene.screenFront || []).map(projectPoint3);
  if (screenPoints.length >= 3) {
    const xs = screenPoints.map((point) => point.x);
    const ys = screenPoints.map((point) => point.y);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    ctx.save();
    ctx.beginPath();
    screenPoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#041015';
    ctx.fill();
    ctx.clip();
    const panel = ctx.createLinearGradient(left, top, right, bottom);
    panel.addColorStop(0, '#07131a');
    panel.addColorStop(0.5, '#041015');
    panel.addColorStop(1, '#081c23');
    ctx.fillStyle = panel;
    ctx.fillRect(left, top, right - left, bottom - top);
    const halo = ctx.createRadialGradient(
      (left + right) / 2,
      (top + bottom) / 2,
      2,
      (left + right) / 2,
      (top + bottom) / 2,
      Math.max(right - left, bottom - top) * 0.72
    );
    halo.addColorStop(0, 'rgba(16, 224, 234, 0.2)');
    halo.addColorStop(0.55, 'rgba(16, 224, 234, 0.04)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(left, top, right - left, bottom - top);
    // very soft scanline veil instead of a dense line grid
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = config.colors.screenFrame;
    ctx.lineWidth = 1;
    for (let y = top + 3; y < bottom; y += 7) {
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = 'rgba(190, 255, 238, 0.55)';
    ctx.fillRect(left + (right - left) * 0.14, top + (bottom - top) * 0.24, (right - left) * 0.22, 2);
    ctx.fillStyle = 'rgba(255, 45, 149, 0.4)';
    ctx.fillRect(left + (right - left) * 0.62, top + (bottom - top) * 0.68, (right - left) * 0.26, 2);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = config.colors.screenFrame;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    screenPoints.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // crisp prism edges: glass needs a little structure on top of the z-buffer
  const projectEdge = projectPoint3;
  const c = scene.prismCenter;
  const h = config.prism / 2;
  const corners = [
    [c.x - h, c.y - h, c.z - h],
    [c.x + h, c.y - h, c.z - h],
    [c.x + h, c.y + h, c.z - h],
    [c.x - h, c.y + h, c.z - h],
    [c.x - h, c.y - h, c.z + h],
    [c.x + h, c.y - h, c.z + h],
    [c.x + h, c.y + h, c.z + h],
    [c.x - h, c.y + h, c.z + h],
  ].map(projectEdge);
  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  ctx.save();
  ctx.strokeStyle = 'rgba(190, 255, 238, 0.68)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [a, b] of edges) {
    ctx.moveTo(corners[a].x, corners[a].y);
    ctx.lineTo(corners[b].x, corners[b].y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190, 255, 238, 0.12)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  // labels + annotations
  ctx.save();
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = 'rgba(190, 255, 238, 0.46)';
  ctx.fillText('LIVE PREVIEW', 18, 24);
  ctx.textAlign = 'right';
  ctx.fillText('BAMBU MULTI-COLOUR', width - 18, 24);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190, 255, 238, 0.34)';
  ctx.fillText(
    `BASE ${scene.d.outerW.toFixed(0)} × ${scene.d.outerD.toFixed(0)} × ${scene.d.baseH.toFixed(0)} mm`,
    18,
    height - 18
  );
  ctx.textAlign = 'right';
  ctx.fillText('DRAG TO ORBIT', width - 18, height - 18);
  ctx.restore();
}

let lastLoopDraw = 0;

function loop(now) {
  if (!overlay || overlay.hidden) {
    raf = 0;
    return;
  }
  // software rasterizer: keep the floating prism animation at a calm 30fps
  if (!lastLoopDraw || now - lastLoopDraw > 32) {
    drawScene(now || 0);
    lastLoopDraw = now;
  }
  raf = requestAnimationFrame(loop);
}

function scheduleDraw() {
  if (!overlay || overlay.hidden) return;
  resizeCanvas();
  drawScene(performance.now());
}

/* -------------------------------- actions --------------------------------- */

function showNote(message, isError = false) {
  if (!noteEl) return;
  noteEl.textContent = message;
  noteEl.style.color = isError ? 'var(--danger, #ff5c8a)' : '';
}

function resetNote() {
  showNote('文件会写入项目根目录 enclosures/ 的独立子目录，可直接导入 Bambu Studio。');
}

function colorChips(colors = state.colors) {
  return ['base', 'screenFrame', 'prismHolder', 'lid']
    .map((key) => `<i style="background:${colors[key]}" title="${key}"></i>`)
    .join('');
}

function renderGenerated(design) {
  generatedEl.hidden = false;
  const files = design.files || [];
  dirEl.innerHTML = `已写入 <code>${design.dir || `enclosures/${design.id}`}/</code>`;
  const colors = design.params?.colors || state.colors;
  downloadsEl.innerHTML =
    files
      .map((file) => {
        const size = (file.bounds?.size || []).map((v) => Math.round(v * 10) / 10).join(' × ');
        const bundle = file.file.endsWith('.3mf');
        const isStl = file.file.toLowerCase().endsWith('.stl');
        const body = `<span>${file.file}</span><small>${file.label}${size ? ` · ${size} mm` : ''}${bundle ? ' · 含分件颜色' : ''}</small>`;
        if (!isStl) {
          return `<a class="enc-download${bundle ? ' is-bundle' : ''}" href="${file.url}" download>${body}</a>`;
        }
        const color = stlPreviewColor({ colors }, file);
        return `<div class="enc-download-wrap">
          <a class="enc-download" href="${file.url}" download>${body}</a>
          <button class="enc-file-preview enc-download-preview" type="button" data-preview-url="${file.url}" data-preview-file="${file.file}" data-preview-label="${file.label}" data-preview-color="${color}" aria-label="3D 预览 ${file.file}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z"></path><path d="M4 8.5 12 13l8-4.5M12 13v7"></path></svg>3D 预览
          </button>
        </div>`;
      })
      .join('') +
    (design.readme
      ? `<a class="enc-download" href="${design.readme}" download><span>README.md</span><small>打印参数 · 装配说明 · 颜色清单</small></a>`
      : '');
}

async function refreshHistory() {
  if (!historyEl) return;
  try {
    const res = await fetch('/api/enclosures', { cache: 'no-store' });
    const data = await res.json();
    const designs = data.designs || [];
    if (!designs.length) {
      historyEl.hidden = true;
      return;
    }
    historyEl.hidden = false;
    historyListEl.innerHTML = designs
      .slice(0, 5)
      .map((design) => {
        const stl = design.files?.find((file) => file.file.endsWith('.3mf')) || design.files?.[0];
        return `<div class="enc-history-row">
          <strong>${design.id}</strong>
          <span class="enc-history-meta">${colorChips(design.params?.colors || state.colors)}<a href="${stl?.url || '#'}" download>3MF</a><a href="${design.readme}" download>README</a></span>
        </div>`;
      })
      .join('');
  } catch {
    historyEl.hidden = true;
  }
}

async function generate() {
  if (!generateBtn) return;
  const d = derive();
  if (d.outerW > 250 || d.outerD > 250 || d.baseH > 250) {
    showNote('当前尺寸超过拓竹打印床，请减小屏幕、棱镜或板卡尺寸。', true);
    return;
  }
  generateBtn.disabled = true;
  generateBtn.textContent = '正在生成…';
  showNote('正在生成 STL / 多色 3MF 与打印说明，请稍候…');
  try {
    const res = await fetch('/api/enclosures/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        boardId: state.boardId,
        board: state.board,
        screenId: state.screenId,
        screen: state.screen,
        prism: state.prism,
        wall: WALL,
        clearance: CLEARANCE,
        colors: state.colors,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '生成失败');
    renderGenerated(data);
    showNote('生成完成：STL + 多色 3MF 已写入项目目录。');
    requestAnimationFrame(() => generatedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    await refreshHistory();
  } catch (err) {
    showNote(`生成失败：${err.message || err}`, true);
  } finally {
    generateBtn.disabled = false;
    generateBtn.textContent = '生成 3D 打印文件';
  }
}

/* ------------------------------ built-in library --------------------------- */

let libraryLoading = false;

function libraryConfig(item) {
  const p = item.params;
  libraryView3d = { ...DEFAULT_VIEW };
  return {
    board: { ...p.board },
    screen: { ...p.screen },
    prism: p.prism,
    colors: { ...p.colors },
    view: libraryView3d,
  };
}

function colorSwatch(colors, keys = ['base', 'screenFrame', 'prismHolder', 'lid']) {
  return keys
    .map((key) => `<i style="background:${colors[key] || '#222'}"></i>`)
    .join('');
}

function renderLibraryCards() {
  libraryCards.innerHTML = libraryItems
    .map((item) => {
      const p = item.params;
      const special = item.special === 'waveshare-216-tilt-dock';
      if (special) {
        return `<button class="enc-library-card is-special${item.id === selectedLibraryId ? ' is-active' : ''}" type="button" data-library-id="${item.id}">
<span class="enc-library-swatch">${colorSwatch(p.colors, ['base', 'shell', 'rearCover', 'sideCap'])}</span>
          <span class="enc-library-card-copy">
            <strong>${item.preset.name}<em>DEVICE</em></strong>
<small>屏幕朝上 · 棱镜居中 · 四色 · 无笼架</small>
          </span>
        </button>`;
      }
      return `<button class="enc-library-card${item.id === selectedLibraryId ? ' is-active' : ''}" type="button" data-library-id="${item.id}">
        <span class="enc-library-swatch">${colorSwatch(p.colors)}</span>
        <span class="enc-library-card-copy">
          <strong>${item.preset.name}</strong>
          <small>屏幕 ${p.screen.w}×${p.screen.h} mm · 棱镜 ${p.prism} mm</small>
        </span>
      </button>`;
    })
    .join('');
  libraryCount.textContent = String(libraryItems.length);
  libraryBadge.textContent = String(libraryItems.length);
}

function stlPreviewColor(item, file) {
  const colors = item.colors || item.params?.colors || {};
  const key = file.key === 'prismHolder40' ? 'prismHolder' : file.key;
  if (key && colors[key]) return colors[key];
  const name = file.file || '';
  if (name.startsWith('01-')) return colors.base || '#1b2733';
  if (name.startsWith('02-')) return colors.shell || colors.screenFrame || '#ece7dc';
  if (name.startsWith('03-')) return colors.prismHolder || '#14d7e6';
  if (name.startsWith('04-')) return colors.rearCover || colors.lid || '#2e4c5a';
  if (name.startsWith('05-')) return colors.sideCap || colors.knob || '#ff3d8b';
  return colors.base || '#7effe0';
}

function selectLibrary(id) {
  const item = libraryItems.find((entry) => entry.id === id);
  if (!item) return;
  selectedLibraryId = id;
  [...libraryCards.querySelectorAll('.enc-library-card')].forEach((card) => {
    card.classList.toggle('is-active', card.dataset.libraryId === id);
  });

  const p = item.params;
  const special = item.special === 'waveshare-216-tilt-dock';
  libraryName.textContent = item.preset.name;
  libraryDesc.textContent = item.preset.description;
  libraryEdit.textContent = special ? '装配说明' : '二次编辑';
  if (libraryAssemble) libraryAssemble.hidden = !special;
  // the print-workflow catalog is available for every built-in enclosure
  if (libraryWorkflow) libraryWorkflow.hidden = false;
  if (libraryTip) libraryTip.hidden = !special;
  if (libraryCanvasHost) libraryCanvasHost.hidden = special;
  if (specialPreview) specialPreview.hidden = !special;
  if (special && specialImage) specialImage.src = item.preview;

  if (special) {
    librarySpec.innerHTML = [
      `设备 <b>Waveshare ESP32-S3-Touch-AMOLED-2.16 · 46 × 46 × 22.5 mm</b>`,
      `朝向 <b>屏幕朝上 · 棱镜位于显示区正上方</b>`,
      `棱镜 <b>40 mm（唯一 / 默认）</b>`,
      `俯仰 <b>15°–55° · 四档定位销</b>`,
      `配色 <b>4 色 · P3C / AMS</b>`,
    ].join('');
    libraryLegend.innerHTML = [
      ['底座', p.colors.base],
      ['设备托盘', p.colors.shell],
      ['底盖', p.colors.rearCover],
      ['侧盖', p.colors.sideCap],
    ]
      .map(([label, color]) => `<span><i style="background:${color}"></i>${label}</span>`)
      .join('');
  } else {
    librarySpec.innerHTML = [
      `外壳 <b>${p.outer.w.toFixed(1)} × ${p.outer.d.toFixed(1)} × ${p.outer.h.toFixed(1)} mm</b>`,
      `屏幕 <b>${p.screen.w} × ${p.screen.h} mm</b>`,
      `棱镜 <b>${p.prism} mm</b>`,
      `板卡 <b>${p.board.w} × ${p.board.d} mm</b>`,
    ].join('');
    libraryLegend.innerHTML = [
      ['底座', p.colors.base],
      ['屏幕压框', p.colors.screenFrame],
      ['棱镜支架', p.colors.prismHolder],
      ['底部盖板', p.colors.lid],
    ]
      .map(([label, color]) => `<span><i style="background:${color}"></i>${label}</span>`)
      .join('');
  }

  const kit = item.files.find((file) => file.file.endsWith('.3mf'));
  const stl = item.files.find((file) => file.file.endsWith('.stl'));
  libraryDownload.href = kit?.url || stl?.url || '#';
  libraryDownload.textContent = kit ? '下载 3MF' : '下载 STL';
  libraryDownload.title = kit ? `下载 ${kit.file}` : '';
  libraryFiles.innerHTML =
    item.files
      .map((file) => {
        const size = (file.bounds?.size || []).map((v) => Math.round(v * 10) / 10).join(' × ');
        const isStl = file.file.toLowerCase().endsWith('.stl');
        const color = isStl ? stlPreviewColor(item, file) : '';
        const main = `<a class="enc-library-file-main" href="${file.url}" download><strong>${file.file}</strong><small>${file.label}${size ? ` · ${size} mm` : ''}</small></a>`;
        const preview = isStl
          ? `<button class="enc-file-preview" type="button" data-preview-url="${file.url}" data-preview-file="${file.file}" data-preview-label="${file.label}" data-preview-color="${color}" aria-label="3D 预览 ${file.file}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Z"></path><path d="M4 8.5 12 13l8-4.5M12 13v7"></path></svg>3D 预览</button>`
          : '';
        return `<div class="enc-library-file${isStl ? ' has-preview' : ''}">${main}${preview}</div>`;
      })
      .join('') +
    `<div class="enc-library-file"><a class="enc-library-file-main" href="${item.readme}" download><strong>README.md</strong><small>打印参数 · 颜色清单 · 装配说明</small></a></div>`;

  if (special) return;

  const cfg = libraryConfig(item);
  if (activeTab === 'library') {
    previewConfig = cfg;
    resizeCanvas();
    scheduleDraw();
  }
}

async function loadLibrary() {
  if (libraryLoaded || libraryLoading) return;
  libraryLoading = true;
  if (libraryStatus) {
    libraryStatus.hidden = false;
    libraryStatus.textContent = '正在准备内置外壳文件…';
  }
  try {
    const res = await fetch('/api/enclosures/library', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || '内置外壳库加载失败');
    libraryItems = data.presets || [];
    libraryLoaded = true;
    if (!libraryItems.length) {
      libraryStatus.textContent = '暂时没有内置外壳。';
      return;
    }
    libraryStatus.hidden = true;
    renderLibraryCards();
    selectLibrary(libraryItems[0].id);
  } catch (err) {
    libraryStatus.hidden = false;
    libraryStatus.textContent = `内置外壳库加载失败：${err.message || err}`;
  } finally {
    libraryLoading = false;
  }
}

function editLibraryItem() {
  const item = libraryItems.find((entry) => entry.id === selectedLibraryId);
  if (!item) return;
  if (item.special === 'waveshare-216-tilt-dock') {
    window.open(item.readme, '_blank', 'noopener');
    return;
  }
  const p = item.params;
  const board = BOARDS.find((entry) => entry.id === p.boardId);
  const screen = SCREENS.find(
    (entry) => entry.w === p.screen.w && entry.h === p.screen.h && entry.t === p.screen.t
  );
  state.board = { ...p.board };
  state.boardId = board?.id || 'custom';
  state.screen = { ...p.screen };
  state.screenId = screen?.id || 'custom';
  state.prism = p.prism;
  state.colors = { ...p.colors };
  boardSelect.value = state.boardId === 'custom' ? 'custom' : state.boardId;
  screenSelect.value = state.screenId === 'custom' ? 'custom' : state.screenId;
  syncColorControls();
  previewConfig = state;
  switchTab('editor');
  update();
  showNote('已载入内置外壳，可继续调整尺寸或颜色后重新生成。');
}

function switchTab(tab) {
  activeTab = tab;
  const showLibrary = tab === 'library';
  if (showLibrary) loadLibrary();
  tabEditor.classList.toggle('is-active', !showLibrary);
  tabLibrary.classList.toggle('is-active', showLibrary);
  tabEditor.setAttribute('aria-selected', String(!showLibrary));
  tabLibrary.setAttribute('aria-selected', String(showLibrary));
  editorView.hidden = showLibrary;
  libraryView.hidden = !showLibrary;
  if (showLibrary) {
    if (editorCanvasWrap && editorCanvasWrap.parentElement !== libraryCanvasHost) {
      libraryCanvasHost.appendChild(editorCanvasWrap);
    }
    if (libraryItems.length) selectLibrary(selectedLibraryId || libraryItems[0].id);
    else previewConfig = state;
  } else if (editorCanvasWrap && editorPreviewEl && editorCanvasWrap.parentElement !== editorPreviewEl) {
    editorPreviewEl.insertBefore(editorCanvasWrap, specEl);
    previewConfig = state;
  }
  requestAnimationFrame(() => {
    resizeCanvas();
    scheduleDraw();
  });
}

function open() {
  if (!overlay) return;
  lastFocus = document.activeElement;
  overlay.hidden = false;
  document.body.classList.add('is-locked');
  resetNote();
  previewConfig = state;
  switchTab('editor');
  loadLibrary();
  requestAnimationFrame(() => {
    resizeCanvas();
    if (!raf) raf = requestAnimationFrame(loop);
  });
  refreshHistory();
  setTimeout(() => closeBtn?.focus(), 60);
}

function close() {
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove('is-locked');
  if (raf) {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  if (dragging) {
    dragging = null;
    canvas.classList.remove('is-dragging');
  }
  if (lastFocus?.focus) lastFocus.focus();
}

/* --------------------------------- wiring --------------------------------- */

buildSelects();
makeSpec();
makeLegend();

boardSelect?.addEventListener('change', () => {
  if (boardSelect.value === 'custom') {
    state.boardId = 'custom';
    update();
    return;
  }
  const board = BOARDS.find((item) => item.id === boardSelect.value) || BOARDS[0];
  state.boardId = board.id;
  state.board = { ...board };
  update();
});

screenSelect?.addEventListener('change', () => {
  if (screenSelect.value === 'custom') {
    state.screenId = 'custom';
    update();
    return;
  }
  const screen = SCREENS.find((item) => item.id === screenSelect.value) || SCREENS[0];
  state.screenId = screen.id;
  state.screen = { ...screen };
  update();
});

[boardW, boardD, boardH].forEach((input, index) => {
  input?.addEventListener('input', () => {
    const limits = [
      [10, 260],
      [10, 260],
      [2, 80],
    ][index];
    const key = ['w', 'd', 'h'][index];
    state.board[key] = clamp(input.value, limits[0], limits[1]);
    state.boardId = 'custom';
    boardSelect.value = 'custom';
    update();
  });
});

[screenW, screenH, screenT].forEach((input, index) => {
  input?.addEventListener('input', () => {
    const limits = [
      [10, 220],
      [10, 220],
      [1, 20],
    ][index];
    const key = ['w', 'h', 't'][index];
    state.screen[key] = clamp(input.value, limits[0], limits[1]);
    state.screenId = 'custom';
    screenSelect.value = 'custom';
    update();
  });
});

prismBox?.addEventListener('click', (event) => {
  const button = event.target.closest('.enc-prism');
  if (!button) return;
  state.prism = Number(button.dataset.size);
  prismCustom.value = state.prism;
  update();
});

prismCustom?.addEventListener('input', () => {
  state.prism = clamp(prismCustom.value, 10, 80);
  update();
});

for (const [key, input, hex, dot] of colorInputs) {
  input?.addEventListener('input', () => {
    state.colors[key] = input.value;
    if (hex) hex.textContent = input.value.toUpperCase();
    if (dot) dot.style.background = input.value;
    makeLegend();
    scheduleDraw();
  });
}

trigger?.addEventListener('click', open);
closeBtn?.addEventListener('click', close);
tabEditor?.addEventListener('click', () => switchTab('editor'));
tabLibrary?.addEventListener('click', () => switchTab('library'));
libraryCards?.addEventListener('click', (event) => {
  const card = event.target.closest('.enc-library-card');
  if (card) selectLibrary(card.dataset.libraryId);
});
libraryEdit?.addEventListener('click', editLibraryItem);
libraryFiles?.addEventListener('click', (event) => {
  const button = event.target.closest('.enc-file-preview');
  if (!button) return;
  openStlViewer({
    url: button.dataset.previewUrl,
    file: button.dataset.previewFile,
    label: button.dataset.previewLabel,
    color: button.dataset.previewColor,
  });
});
downloadsEl?.addEventListener('click', (event) => {
  const button = event.target.closest('.enc-file-preview');
  if (!button) return;
  openStlViewer({
    url: button.dataset.previewUrl,
    file: button.dataset.previewFile,
    label: button.dataset.previewLabel,
    color: button.dataset.previewColor,
  });
});
libraryAssemble?.addEventListener('click', () => {
  const item = libraryItems.find((entry) => entry.id === selectedLibraryId);
  if (!item || item.special !== 'waveshare-216-tilt-dock') return;
  const byName = (name) => item.files.find((file) => file.file === name)?.url;
  openAssemblyViewer({
    urls: {
      base: byName('01-base.stl'),
      shell: byName('02-device-shell.stl'),
      cover: byName('04-rear-cover.stl'),
      cap: byName('05-side-cap.stl'),
      hingePin: byName('07-cover-pin.stl'),
    },
    colors: item.colors,
  });
});
resetViewBtn?.addEventListener('click', () => {
  previewConfig.view = { ...DEFAULT_VIEW };
  scheduleDraw();
});
overlay?.addEventListener('click', (event) => {
  if (event.target === overlay) close();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && overlay && !overlay.hidden) close();
});
generateBtn?.addEventListener('click', generate);
window.addEventListener('resize', scheduleDraw);

/* ------------------------------- orbit input ------------------------------ */

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  dragging = { x: event.clientX, y: event.clientY };
  canvas.classList.add('is-dragging');
  canvas.setPointerCapture?.(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  const dx = event.clientX - dragging.x;
  const dy = event.clientY - dragging.y;
  dragging.x = event.clientX;
  dragging.y = event.clientY;
  previewConfig.view.yaw += dx * 0.009;
  previewConfig.view.pitch = clamp(previewConfig.view.pitch + dy * 0.008, 4, 78);
  scheduleDraw();
});

function endDrag(event) {
  if (!dragging) return;
  dragging = null;
  canvas.classList.remove('is-dragging');
  if (event?.pointerId !== undefined) {
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* pointer already released */
    }
  }
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', (event) => {
  if (event.buttons === 0) endDrag(event);
});

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.92 : 1.08;
    previewConfig.view.zoom = clamp(previewConfig.view.zoom * factor, 0.55, 2.2);
    scheduleDraw();
  },
  { passive: false }
);

canvas.addEventListener('dblclick', () => {
  previewConfig.view = { ...DEFAULT_VIEW };
  scheduleDraw();
});
