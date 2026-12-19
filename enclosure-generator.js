'use strict';

/**
 * CyberPrism enclosure kit generator.
 *
 * Produces printable binary STL parts for a small ESP32 + screen + beam-splitter
 * prism display. Everything is generated parametrically in millimetres; no CAD
 * kernel is required.
 */

const fs = require('fs');
const path = require('path');

const ENCLOSURES_DIR = path.join(__dirname, 'enclosures');
const DEFAULT_COLORS = {
  base: '#1b2733',
  screenFrame: '#10e0ea',
  prismHolder: '#ff2d95',
  lid: '#3a4a58',
};

function normalizeColor(value, fallback) {
  const hex = String(value || '').trim();
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : fallback;
}

const PRINTER = {
  name: 'Bambu Lab X1 / P1 / A1 系列',
  buildVolume: { x: 256, y: 256, z: 256 },
  note: 'A1 mini 打印床为 180 × 180 mm，请确认单件尺寸后再打印。',
};

function num(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
}

class Mesh {
  constructor() {
    this.triangles = [];
  }

  tri(a, b, c) {
    this.triangles.push([a, b, c]);
  }

  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  box(x0, x1, y0, y1, z0, z1) {
    const p = {
      a: [x0, y0, z0],
      b: [x1, y0, z0],
      c: [x1, y1, z0],
      d: [x0, y1, z0],
      e: [x0, y0, z1],
      f: [x1, y0, z1],
      g: [x1, y1, z1],
      h: [x0, y1, z1],
    };
    this.quad(p.a, p.d, p.c, p.b); // bottom
    this.quad(p.e, p.f, p.g, p.h); // top
    this.quad(p.a, p.b, p.f, p.e); // front
    this.quad(p.d, p.h, p.g, p.c); // back
    this.quad(p.a, p.e, p.h, p.d); // left
    this.quad(p.b, p.c, p.g, p.f); // right
  }

  /** A right-triangle prism extruded along X (slope rises from y0 to y1). */
  wedge(x0, x1, y0, y1, z0, z1) {
    const a = [x0, y0, z0];
    const b = [x1, y0, z0];
    const c = [x1, y1, z0];
    const d = [x0, y1, z0];
    const e = [x0, y1, z1];
    const f = [x1, y1, z1];
    this.tri(a, b, c); // bottom
    this.tri(a, c, d);
    this.quad(d, c, f, e); // back
    this.tri(a, d, e); // left sloping side
    this.tri(b, f, c); // right sloping side
    this.quad(a, e, f, b); // hypotenuse
  }

  bounds() {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const tri of this.triangles) {
      for (const p of tri) {
        for (let i = 0; i < 3; i += 1) {
          if (p[i] < min[i]) min[i] = p[i];
          if (p[i] > max[i]) max[i] = p[i];
        }
      }
    }
    return {
      min: min.map((v) => Math.round(v * 10) / 10),
      max: max.map((v) => Math.round(v * 10) / 10),
      size: max.map((v, i) => Math.round((v - min[i]) * 10) / 10),
    };
  }

  toSTL() {
    const count = this.triangles.length;
    const buffer = Buffer.alloc(84 + count * 50);
    buffer.write('CyberPrism parametric enclosure', 0, 80, 'ascii');
    buffer.writeUInt32LE(count, 80);
    let offset = 84;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const normalize = (v) => {
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / len, v[1] / len, v[2] / len];
    };
    for (const tri of this.triangles) {
      const normal = normalize(cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])));
      for (let i = 0; i < 3; i += 1) buffer.writeFloatLE(normal[i], offset + i * 4);
      offset += 12;
      for (const p of tri) {
        for (let i = 0; i < 3; i += 1) buffer.writeFloatLE(p[i], offset + i * 4);
        offset += 12;
      }
      buffer.writeUInt16LE(0, offset);
      offset += 2;
    }
    return buffer;
  }
}

function normaliseParams(input = {}) {
  const board = input.board || {};
  const screen = input.screen || {};
  const boardW = num(board.w, 63, 10, 260);
  const boardD = num(board.d, 26, 10, 260);
  const boardH = num(board.h, 8, 2, 80);
  const screenW = num(screen.w, 52, 10, 220);
  const screenH = num(screen.h, 40, 10, 220);
  const screenT = num(screen.t, 3, 1, 20);
  const prism = num(input.prism, 30, 10, 80);
  const wall = num(input.wall, 2.4, 1.2, 6);
  const clearance = num(input.clearance, 0.4, 0.1, 2);
  return {
    board: { w: boardW, d: boardD, h: boardH },
    screen: { w: screenW, h: screenH, t: screenT },
    prism,
    wall,
    clearance,
    boardId: slugify(input.boardId || 'esp32-s3-devkit'),
    screenId: slugify(input.screenId || 'screen'),
    colors: {
      base: normalizeColor(input.colors?.base, DEFAULT_COLORS.base),
      screenFrame: normalizeColor(input.colors?.screenFrame, DEFAULT_COLORS.screenFrame),
      prismHolder: normalizeColor(input.colors?.prismHolder, DEFAULT_COLORS.prismHolder),
      lid: normalizeColor(input.colors?.lid, DEFAULT_COLORS.lid),
    },
  };
}

function derive(p) {
  const innerW = Math.max(p.screen.w + 8, p.board.w + 8, p.prism + 12);
  const innerD = Math.max(p.screen.h * 0.85 + 10, p.board.d + 14, p.prism + 22);
  const outerW = innerW + p.wall * 2;
  const outerD = innerD + p.wall * 2;
  const baseH = Math.max(16, p.board.h + 10, p.prism * 0.35);
  return { innerW, innerD, outerW, outerD, baseH };
}

function buildBase(p, d) {
  const m = new Mesh();
  const { wall, clearance } = p;
  const { innerW, innerD, outerW, outerD, baseH } = d;
  const floorT = 2.4;
  // floor
  m.box(-outerW / 2, outerW / 2, -outerD / 2, outerD / 2, 0, floorT);
  // side walls
  m.box(-outerW / 2, -outerW / 2 + wall, -outerD / 2, outerD / 2, floorT, baseH);
  m.box(outerW / 2 - wall, outerW / 2, -outerD / 2, outerD / 2, floorT, baseH);
  // low front lip
  m.box(-outerW / 2 + wall, outerW / 2 - wall, -outerD / 2, -outerD / 2 + wall, floorT, baseH * 0.34);
  // low back wall, leaves room for USB / power cable
  m.box(-outerW / 2 + wall, outerW / 2 - wall, outerD / 2 - wall, outerD / 2, floorT, baseH * 0.62);
  // board stand-off posts
  const px = Math.max(2, p.board.w / 2 - 5);
  const py = Math.max(2, p.board.d / 2 - 5);
  const post = 4;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      m.box(sx * px - post / 2, sx * px + post / 2, sy * py - post / 2, sy * py + post / 2, floorT, floorT + 5);
    }
  }
  // two 45° screen rests, rising towards the back
  const restW = 5;
  const restX = Math.max(8, Math.min(innerW / 2 - restW, p.screen.w / 2 - restW / 2));
  const y0 = -innerD / 2 + wall + 2;
  const rise = Math.min(innerD * 0.55, p.screen.h * 0.55 + 8);
  const z0 = floorT;
  const z1 = z0 + rise;
  for (const sx of [-1, 1]) {
    const cx = sx * restX;
    m.wedge(cx - restW / 2, cx + restW / 2, y0, y0 + rise, z0, z1);
  }
  // small retaining lip at the top of the rests
  for (const sx of [-1, 1]) {
    const cx = sx * restX;
    m.box(cx - restW / 2, cx + restW / 2, y0 + rise - 3, y0 + rise, z1 - 3, z1 + 3);
  }
  // cable clip on back edge
  m.box(-7, 7, outerD / 2 - wall - 2, outerD / 2 - wall, baseH * 0.62, baseH * 0.62 + 4);
  return m;
}

function buildScreenFrame(p) {
  const m = new Mesh();
  const bar = 3;
  const outerW = p.screen.w + 8;
  const outerH = p.screen.h + 8;
  const depth = 3.2;
  const x0 = -outerW / 2;
  const x1 = outerW / 2;
  const y0 = -outerH / 2;
  const y1 = outerH / 2;
  // four rails (a flat printable bezel; the screen is clamped between bezel and base rests)
  m.box(x0, x1, y0, y0 + bar, 0, depth);
  m.box(x0, x1, y1 - bar, y1, 0, depth);
  m.box(x0, x0 + bar, y0 + bar, y1 - bar, 0, depth);
  m.box(x1 - bar, x1, y0 + bar, y1 - bar, 0, depth);
  // two small mounting ears
  m.box(x0 - 2, x0, -6, 6, 0, depth);
  m.box(x1, x1 + 2, -6, 6, 0, depth);
  return m;
}

function buildPrismHolder(p) {
  const m = new Mesh();
  const plate = 3;
  const footprint = p.prism + 14;
  const half = footprint / 2;
  // base plate
  m.box(-half, half, -half, half, 0, plate);
  // two 45° cradles
  const arm = 5;
  const armX = p.prism / 2 + 3;
  const y0 = -p.prism / 2 - 2;
  const rise = Math.min(p.prism * 0.9 + 8, footprint - 4);
  const y1 = y0 + rise;
  for (const sx of [-1, 1]) {
    m.wedge(sx * armX - arm / 2, sx * armX + arm / 2, y0, y1, plate, plate + rise);
  }
  // back stop rail
  m.box(-half, half, y1 - 3, y1, plate + rise - 4, plate + rise + 4);
  // front retaining lip
  m.box(-half, half, -half, -half + 3, plate, plate + 5);
  // two feet/tabs so it can be glued to the base
  m.box(-half, -half + 8, -half, -half + 3, 0, plate + 1);
  m.box(half - 8, half, -half, -half + 3, 0, plate + 1);
  return m;
}

function buildLid(p, d) {
  const m = new Mesh();
  const { outerW, outerD } = d;
  const thickness = 2.2;
  const rail = 6;
  const x0 = -outerW / 2;
  const x1 = outerW / 2;
  const y0 = -outerD / 2;
  const y1 = outerD / 2;
  // side rails
  m.box(x0, x0 + rail, y0, y1, 0, thickness);
  m.box(x1 - rail, x1, y0, y1, 0, thickness);
  // vent slats across the middle with gaps between them
  const slats = 7;
  const usableY = (y1 - y0) - 16;
  const gap = 4;
  const slat = (usableY - gap * (slats - 1)) / slats;
  for (let i = 0; i < slats; i += 1) {
    const sy = y0 + 8 + i * (slat + gap);
    m.box(x0 + rail, x1 - rail, sy, sy + Math.max(2, slat), 0, thickness);
  }
  // end bars
  m.box(x0 + rail, x1 - rail, y0, y0 + 6, 0, thickness);
  m.box(x0 + rail, x1 - rail, y1 - 6, y1, 0, thickness);
  return m;
}

function formatMm(v) {
  return `${Math.round(v * 10) / 10} mm`;
}

function readmeFor(p, d, parts, id) {
  const rows = parts
    .map((part) => `| ${part.label} | \`${part.file}\` | ${part.bounds.size.join(' × ')} mm |`)
    .join('\n');
  return `# CyberPrism 3D 打印外壳 · ${id}

本目录由 CyberPrism 外壳方案自动生成，所有尺寸均为毫米。

## 配置

| 参数 | 值 |
| --- | --- |
| 开发板 | ${p.boardId}，${formatMm(p.board.w)} × ${formatMm(p.board.d)} × ${formatMm(p.board.h)} |
| 屏幕模组 | ${p.screenId}，${formatMm(p.screen.w)} × ${formatMm(p.screen.h)}，厚 ${formatMm(p.screen.t)} |
| 分光棱镜 | ${formatMm(p.prism)} 立方体 |
| 壁厚 | ${formatMm(p.wall)} |
| 装配间隙 | ${formatMm(p.clearance)} |
| 外壳外廓 | ${formatMm(d.outerW)} × ${formatMm(d.outerD)} × ${formatMm(d.baseH)} |
| 打印机 | ${PRINTER.name}（${PRINTER.buildVolume.x} × ${PRINTER.buildVolume.y} × ${PRINTER.buildVolume.z} mm） |

## 分件颜色（多色打印）

| 零件 | 颜色 |
| --- | --- |
| 底座 | \`${p.colors.base}\` |
| 屏幕压框 | \`${p.colors.screenFrame}\` |
| 棱镜支架 | \`${p.colors.prismHolder}\` |
| 底部盖板 | \`${p.colors.lid}\` |

> 拓竹 P3C / AMS 支持多色打印。\`CyberPrism-kit.3mf\` 已把四个零件作为独立对象写入对应颜色，直接导入 Bambu Studio 后按颜色分配耗材即可；也可以分别导入 STL 后手动给零件上色。

## 打印文件

| 零件 | 文件 | 外形尺寸 |
| --- | --- | --- |
${rows}

- **推荐优先打印 \`CyberPrism-kit.3mf\`**：包含 4 个独立对象与颜色信息，适合 P3C / AMS 叠色打印。
- 单色打印时也可以分别使用 \`01-base.stl\`、\`02-screen-frame.stl\`、\`03-prism-holder.stl\`、\`04-lid.stl\`，自行分配耗材。

## 拓竹打印机建议

- 推荐机型：X1 Carbon / P1S / P1P / A1，打印床 256 × 256 mm；以上零件均可放入单盘。
- 若使用 A1 mini（180 × 180 mm），请先在 Bambu Studio 中检查单件尺寸，必要时旋转或分盘。
- 多色机型（P3C / 带 AMS 的 X1、P1S）：导入 3MF 后在对象列表中检查每个零件的颜色，必要时为不同对象分配不同耗材槽。
- 材料：PLA 或 PETG；喷嘴 0.4 mm，层高 0.2 mm，墙数 3，填充 15%–20%。
- 外壳主体与屏幕框无需支撑；棱镜支架的 45° 悬垂建议开启“仅支撑悬垂/树状支撑”。
- 导入方式：Bambu Studio → 文件 → 导入 → 选择 \`CyberPrism-kit.3mf\` 或本目录中的 \`.stl\`，按零件分别摆放打印。

## 装配顺序

1. 打印 \`01-base.stl\`、\`02-screen-frame.stl\`、\`03-prism-holder.stl\`、\`04-lid.stl\`。
2. 将开发板放入底座板卡区，四根定位柱对准安装孔；USB 线从低矮后墙上方引出。
3. 屏幕背面贴双面胶或薄泡棉，放在底座的 45° 支撑面上，再用 \`02-screen-frame.stl\` 从正面压紧。
4. 棱镜支架粘在底座后方，棱镜放入 45° 托槽，用少量无痕胶固定；棱镜反射面朝向屏幕。
5. 合上 \`04-lid.stl\`，先试运行，再逐步增加胶量。
6. 屏幕角度、棱镜距离可在切片前微调模型比例；重新生成会覆盖到新的子目录，不会修改旧方案。

## 注意

- 本设计为参数化简化外壳，打印前请在 Bambu Studio 中预览一次。
- 分光棱镜为光学件，装配时避免指纹和划伤；不要用强力胶直接粘接光学面。
- 不同屏幕模组 PCB 外形和排线位置可能不同，请先测量再打印。
`;
}

function ensureDir() {
  fs.mkdirSync(ENCLOSURES_DIR, { recursive: true });
}

function uniqueDir(id) {
  ensureDir();
  let candidate = id;
  let index = 2;
  while (fs.existsSync(path.join(ENCLOSURES_DIR, candidate))) {
    candidate = `${id}-${index}`;
    index += 1;
  }
  return candidate;
}

/* --------------------------- 3MF (multi-colour) --------------------------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Minimal ZIP writer using stored (uncompressed) entries. */
function zipStore(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    locals.push(local, data);
    centrals.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centrals.reduce((sum, item) => sum + item.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, ...centrals, end]);
}

function xmlEscape(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function build3MF(meshes, colors, id) {
  const materials = [
    ['Base', colors.base],
    ['Screen frame', colors.screenFrame],
    ['Prism holder', colors.prismHolder],
    ['Lid', colors.lid],
  ];
  const materialXml = materials
    .map(([name, color]) => `   <base name="${xmlEscape(name)}" displaycolor="${color.toUpperCase()}FF" />`)
    .join('\n');
  const objects = meshes
    .map((part, index) => {
      const vertices = [];
      const triangles = [];
      for (const triangle of part.mesh.triangles) {
        for (const p of triangle) {
          vertices.push(`      <vertex x="${p[0].toFixed(3)}" y="${p[1].toFixed(3)}" z="${p[2].toFixed(3)}" />`);
        }
        const v = triangles.length * 3;
        triangles.push(`      <triangle v1="${v}" v2="${v + 1}" v3="${v + 2}" />`);
      }
      return `  <object id="${index + 2}" type="model" name="${xmlEscape(part.label)}" pid="1" pindex="${index}">
   <mesh>
    <vertices>
${vertices.join('\n')}
    </vertices>
    <triangles>
${triangles.join('\n')}
    </triangles>
   </mesh>
  </object>`;
    })
    .join('\n');
  const items = meshes.map((_, index) => `  <item objectid="${index + 2}" />`).join('\n');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Title">CyberPrism enclosure ${xmlEscape(id)}</metadata>
 <metadata name="Description">Parametric multi-colour enclosure kit for Bambu Lab printers</metadata>
 <metadata name="Application">CyberPrism Enclosure Studio</metadata>
 <resources>
  <basematerials id="1">
${materialXml}
  </basematerials>
${objects}
 </resources>
 <build>
${items}
 </build>
</model>
`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`;
  return zipStore([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rels },
    { name: '3D/3dmodel.model', data: model },
  ]);
}

const LIBRARY_VERSION = '1';

const LIBRARY_PRESETS = [
  {
    id: 'pocket-128',
    name: 'Pocket 1.28',
    description: '掌心大小，圆屏 + 20 mm 棱镜，适合随身桌面摆件。',
    boardId: 'esp32-s3-supermini',
    board: { w: 22.5, d: 18, h: 6 },
    screenId: '1.28-round',
    screen: { w: 40, h: 40, t: 3 },
    prism: 20,
    colors: { base: '#16242c', screenFrame: '#10e0ea', prismHolder: '#9b7bff', lid: '#2b3a46' },
  },
  {
    id: 'square-154',
    name: 'Square 1.54',
    description: '小方屏入门款，比例工整，适合做时钟或像素画。',
    boardId: 'esp32-s3-supermini',
    board: { w: 22.5, d: 18, h: 6 },
    screenId: '1.54-square',
    screen: { w: 35, h: 35, t: 3 },
    prism: 25,
    colors: { base: '#202f38', screenFrame: '#f8f8f2', prismHolder: '#ff2d95', lid: '#303f4a' },
  },
  {
    id: 'classic-20',
    name: 'Classic 2.0',
    description: '最常见的 2.0" TFT 比例，体积与观感最均衡。',
    boardId: 'esp32-s3-devkit',
    board: { w: 63, d: 26, h: 8 },
    screenId: '2.0-tft',
    screen: { w: 46, h: 34, t: 3 },
    prism: 25,
    colors: { base: '#1b2733', screenFrame: '#10e0ea', prismHolder: '#ff2d95', lid: '#3a4a58' },
  },
  {
    id: 'studio-24',
    name: 'Studio 2.4',
    description: '经典工作室款，2.4" 屏幕 + 30 mm 棱镜，画面更饱满。',
    boardId: 'esp32-s3-devkit',
    board: { w: 63, d: 26, h: 8 },
    screenId: '2.4-tft',
    screen: { w: 52, h: 40, t: 3 },
    prism: 30,
    colors: { base: '#18242b', screenFrame: '#5eead4', prismHolder: '#f0abfc', lid: '#2d3b45' },
  },
  {
    id: 'immersive-28',
    name: 'Immersive 2.8',
    description: '更大的 2.8" 屏幕，适合深色场景和漂浮影像。',
    boardId: 'esp32-s3-devkit',
    board: { w: 63, d: 26, h: 8 },
    screenId: '2.8-tft',
    screen: { w: 60, h: 47, t: 3 },
    prism: 30,
    colors: { base: '#141f27', screenFrame: '#38bdf8', prismHolder: '#fb7185', lid: '#253540' },
  },
  {
    id: 'wide-32',
    name: 'Wide 3.2',
    description: '3.2" 横向宽屏，适合长文案与横向光效。',
    boardId: 'esp32-s3-devkit',
    board: { w: 63, d: 26, h: 8 },
    screenId: '3.2-tft',
    screen: { w: 68, h: 52, t: 3 },
    prism: 40,
    colors: { base: '#1d2b33', screenFrame: '#22d3ee', prismHolder: '#a78bfa', lid: '#31434e' },
  },
  {
    id: 'cinema-35',
    name: 'Cinema 3.5',
    description: '最大号展示款，3.5" 屏幕 + 50 mm 棱镜，适合固定桌面。',
    boardId: 'esp32-s3-devkit',
    board: { w: 63, d: 26, h: 8 },
    screenId: '3.5-tft',
    screen: { w: 78, h: 58, t: 3 },
    prism: 50,
    colors: { base: '#111a21', screenFrame: '#67e8f9', prismHolder: '#f472b6', lid: '#22313b' },
  },
];

function createDesign(input = {}, options = {}) {
  const p = normaliseParams(input);
  const d = derive(p);
  const meshes = [
    { file: '01-base.stl', label: '底座（含屏幕 45° 支撑）', mesh: buildBase(p, d) },
    { file: '02-screen-frame.stl', label: '屏幕压框', mesh: buildScreenFrame(p) },
    { file: '03-prism-holder.stl', label: '棱镜支架', mesh: buildPrismHolder(p) },
    { file: '04-lid.stl', label: '底部盖板（散热槽）', mesh: buildLid(p, d) },
  ];

  const parts = meshes.map((part) => {
    const bounds = part.mesh.bounds();
    const size = bounds.size;
    if (size[0] > PRINTER.buildVolume.x || size[1] > PRINTER.buildVolume.y || size[2] > PRINTER.buildVolume.z) {
      throw new Error(`${part.label} 尺寸 ${size.join('×')} mm 超出拓竹打印床范围，请减小屏幕或棱镜尺寸`);
    }
    return {
      file: part.file,
      label: part.label,
      triangles: part.mesh.triangles.length,
      bounds,
    };
  });

  const slug = [p.boardId, p.screenId, `prism${Math.round(p.prism)}`].filter(Boolean).join('-');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
  const id = options.id || uniqueDir(`${slug}-${stamp}`);
  const relDir = options.dir ? String(options.dir).replace(/\\/g, '/') : id;
  const dir = path.join(ENCLOSURES_DIR, relDir);
  if (options.skipExisting && fs.existsSync(path.join(dir, 'manifest.json'))) {
    try {
      const existing = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
      if (!options.version || existing.libraryVersion === options.version) return existing;
    } catch {
      /* regenerate a broken manifest */
    }
  }
  fs.mkdirSync(dir, { recursive: true });

  for (const part of meshes) {
    fs.writeFileSync(path.join(dir, part.file), part.mesh.toSTL());
  }

  const kitFile = 'CyberPrism-kit.3mf';
  fs.writeFileSync(path.join(dir, kitFile), build3MF(meshes, p.colors, id));

  const kit = {
    file: kitFile,
    label: '多色整机（4 个对象 + 颜色）',
    triangles: parts.reduce((sum, part) => sum + part.triangles, 0),
    bounds: {
      size: [
        Math.max(...parts.map((part) => part.bounds.size[0])),
        Math.max(...parts.map((part) => part.bounds.size[1])),
        Math.max(...parts.map((part) => part.bounds.size[2])),
      ],
    },
    isBundle: true,
  };

  const manifest = {
    ok: true,
    id,
    createdAt: new Date().toISOString(),
    printer: PRINTER,
    colors: p.colors,
    library: Boolean(options.library),
    libraryVersion: options.version || null,
    dir: relDir,
    params: {
      boardId: p.boardId,
      board: p.board,
      screenId: p.screenId,
      screen: p.screen,
      prism: p.prism,
      wall: p.wall,
      clearance: p.clearance,
      colors: p.colors,
      outer: { w: d.outerW, d: d.outerD, h: d.baseH, innerW: d.innerW, innerD: d.innerD },
    },
    files: [kit, ...parts].map((part) => ({
      ...part,
      url: `/enclosures/${relDir}/${part.file}`,
    })),
    readme: `/enclosures/${relDir}/README.md`,
  };

  fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(dir, 'README.md'), readmeFor(p, d, [kit, ...parts], id), 'utf8');

  return manifest;
}

function listLibrary() {
  return LIBRARY_PRESETS.map((preset) => {
    const design = createDesign(preset, {
      id: preset.id,
      dir: path.join('library', preset.id),
      library: true,
      version: LIBRARY_VERSION,
      skipExisting: true,
    });
    return {
      ...design,
      preset: {
        id: preset.id,
        name: preset.name,
        description: preset.description,
      },
    };
  });
}

function listDesigns(limit = 30) {
  ensureDir();
  const entries = fs
    .readdirSync(ENCLOSURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(ENCLOSURES_DIR, entry.name))
    .map((dir) => {
      const manifestPath = path.join(dir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) return null;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const id = path.basename(dir);
        return {
          id,
          createdAt: manifest.createdAt,
          params: manifest.params,
          files: (manifest.files || []).map((file) => ({ ...file, url: `/enclosures/${id}/${path.basename(file.file)}` })),
          readme: `/enclosures/${id}/README.md`,
          dir: path.relative(__dirname, dir).replace(/\\/g, '/'),
        };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return entries.slice(0, limit);
}

module.exports = {
  ENCLOSURES_DIR,
  PRINTER,
  createDesign,
  listDesigns,
  listLibrary,
  LIBRARY_PRESETS,
  normaliseParams,
  // exported for tests / future tooling
  _Mesh: Mesh,
  _zipStore: zipStore,
};
