#!/usr/bin/env node
/**
 * v7.1 minimal print-verification coupon: tray bottom collar + insertion cover
 * + 4 independent cover pins.  The tray-bottom strip is cut from the real
 * 02-device-shell.sculta with an intersect box, so the 3.2 mm collar and four
 * Ø1.6 pin holes are exact production geometry.  The cover is the full real
 * 04-rear-cover.stl (plate + 3.2 mm plug + 4 blind pin holes).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { _Mesh: Mesh } = require('../enclosure-generator.js');
const { build3MF } = require('../waveshare-216-enclosure.js');

const root = process.cwd();
const srcDir = path.join(root, 'sculta', 'waveshare-216');
const outDir = path.join(root, 'enclosures', 'library', 'waveshare-amoled-216', 'test-coupon');
fs.mkdirSync(outDir, { recursive: true });
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

// Tray bottom strip: x -28..28, y -30..28, z -17..-7 (4.4 mm collar exposed
// from z -16.3 to -11.9; four Ø2.8 pin holes at x +/-15, z -14.1).
const src = fs.readFileSync(path.join(srcDir, '02-device-shell.sculta'), 'utf8');
const lines = src.split(/\r?\n/);
let idx = -1;
for (let i = lines.length - 1; i >= 0; i -= 1) if (lines[i].startsWith('part = ')) { idx = i; break; }
if (idx < 0) throw new Error('part line not found');
lines[idx] = `# --- v7.3 cover-joint coupon: tray bottom collar strip ---\n${lines[idx]} | intersect(box(56, 58, 10, at=(0, -1, 0), z0=-17))`;
const couponScript = path.join(srcDir, 'test-coupon-tray-bottom.sculta');
fs.writeFileSync(couponScript, lines.join('\n'));
const trayStl = path.join(outDir, 'test-coupon-tray-bottom.stl');
const r = spawnSync(npx, ['-y', 'sculta-3d', 'eval', '--unit', 'mm', '--strict', '--json', '--out', trayStl, couponScript], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true });
let j = null;
try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
if (!j?.ok) { console.error('FAILED tray-bottom', (r.stderr || r.stdout || '').slice(-400)); process.exit(1); }
const tp = j.parts?.part;
console.log(`test-coupon-tray-bottom.stl  WT=${tp?.watertight ? 'ok' : 'FAIL'} comp=${tp?.components} tris=${tp?.tris} size=${tp?.size?.map((v) => v.toFixed(1)).join('x')}`);

// Copy the full real cover and the cover pin (4 copies in the 3MF).
const coverDst = path.join(outDir, 'test-coupon-cover.stl');
const pinDst = path.join(outDir, 'test-coupon-cover-pin.stl');
fs.copyFileSync(path.join(srcDir, 'build', '04-rear-cover.stl'), coverDst);
fs.copyFileSync(path.join(srcDir, 'build', '07-cover-pin.stl'), pinDst);
console.log('test-coupon-cover.stl  (copy of 04-rear-cover.stl)');
console.log('test-coupon-cover-pin.stl  (copy of 07-cover-pin.stl; 4 copies in 3MF)');

const parseStl = (file) => {
  const b = fs.readFileSync(file);
  const n = b.readUInt32LE(80);
  const m = new Mesh();
  for (let i = 0; i < n; i += 1) {
    const o = 84 + i * 50 + 12;
    m.tri([b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)], [b.readFloatLE(o + 12), b.readFloatLE(o + 16), b.readFloatLE(o + 20)], [b.readFloatLE(o + 24), b.readFloatLE(o + 28), b.readFloatLE(o + 32)]);
  }
  return m;
};
const meshes = [
  { key: 'couponTray', file: 'test-coupon-tray-bottom.stl', label: '验证件 · 托盘底部 3.2 mm 插接套环 + 4 个 Ø1.6 侧销孔', mesh: parseStl(trayStl) },
  { key: 'couponCover', file: 'test-coupon-cover.stl', label: '验证件 · 底盖：46.2 mm 插合部（4.4 高）+ 4 个 Ø2.8 盲销孔 + 散热凹槽', mesh: parseStl(coverDst) },
  { key: 'couponPin1', file: 'test-coupon-cover-pin.stl', label: '验证件 · 盖板侧插销 1/4（Ø7×2.0 头 + Ø2.7×6.4 杆）', mesh: parseStl(pinDst) },
  { key: 'couponPin2', file: 'test-coupon-cover-pin.stl', label: '验证件 · 盖板侧插销 2/4', mesh: parseStl(pinDst) },
  { key: 'couponPin3', file: 'test-coupon-cover-pin.stl', label: '验证件 · 盖板侧插销 3/4', mesh: parseStl(pinDst) },
  { key: 'couponPin4', file: 'test-coupon-cover-pin.stl', label: '验证件 · 盖板侧插销 4/4', mesh: parseStl(pinDst) },
];
const transforms = {
  couponTray: '1 0 0 0 1 0 0 0 1 48 34 16.3', // X 20.3..75.7, Y 6.3..62.3, Z 0..10.3
  couponCover: '1 0 0 0 1 0 0 0 1 108 34 18.3', // X 82.3..133.7, Y 7..61, Z 0..6.4
  couponPin1: '1 0 0 0 1 0 0 0 1 150 40 0',   // X 146.5..153.5, Y 36.5..43.5, Z 0..8.4
  couponPin2: '1 0 0 0 1 0 0 0 1 158 40 0',
  couponPin3: '1 0 0 0 1 0 0 0 1 166 40 0',
  couponPin4: '1 0 0 0 1 0 0 0 1 174 40 0',
};
const out3mf = 'Prism-Dock-216-v7.4-cover-joint-coupon.3mf';
fs.writeFileSync(path.join(outDir, out3mf), build3MF(meshes, { couponTray: '#ece7dc', couponCover: '#2e4c5a', couponPin1: '#ff3d8b', couponPin2: '#ff3d8b', couponPin3: '#ff3d8b', couponPin4: '#ff3d8b' }, 'Prism Dock v7.4 · snug Ø2.7 cover pins in Ø2.8 holes · verification coupon', transforms));
console.log('wrote ' + out3mf);
