#!/usr/bin/env node
/**
 * v8.7 minimal print-verification coupon for the UPPER HALF of the device shell:
 * a horizontal crop of the real tray at z >= 0 (top 18.1 mm of the 34.4 mm tray),
 * keeping the 42 x 42 screen window, the four low L-shaped prism corner guides
 * and the upper half of the side walls / interface windows.  Pivot ears, hubs,
 * the bottom collar and cover-pin holes are outside this crop.
 *
 * Print it, place a 40 mm prism into the four low guides, check fit / stability /
 * visual obstruction and how the prism looks in the upper shell.  Not a tilt or
 * full-assembly verification.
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

const src = fs.readFileSync(path.join(srcDir, '02-device-shell.sculta'), 'utf8');
const marker = 'part = _stage | cut(union([_ear_hole, _cover_pin_holes]))';
if (!src.includes(marker)) throw new Error('tray part marker not found');
// x/y +/-25.7 trims off the left pivot boss and right hub/ear cleanly at the
// side walls; z 0..18.1 is the upper 18.1 mm of the 34.4 mm v8.7 tray (top rim lowered 1.5 mm).
const crop = `${marker} | intersect(box(51.4, 51.4, 19.8, at=(0, 0, 0), z0=0))`;
const couponScript = path.join(srcDir, 'test-coupon-upper-prism-shell.sculta');
fs.writeFileSync(couponScript, src.replace(marker, crop));
const frameStl = path.join(outDir, 'test-coupon-upper-prism-shell.stl');
const r = spawnSync(npx, ['-y', 'sculta-3d', 'eval', '--unit', 'mm', '--strict', '--json', '--out', frameStl, couponScript], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true });
let j = null;
try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
if (!j?.ok) { console.error('FAILED upper-prism shell coupon', (r.stderr || r.stdout || '').slice(-400)); process.exit(1); }
const p = j.parts?.part;
console.log(`test-coupon-upper-prism-shell.stl  WT=${p?.watertight ? 'ok' : 'FAIL'} comp=${p?.components} tris=${p?.tris} size=${p?.size?.map((v) => v.toFixed(1)).join('x')}`);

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
  { key: 'upperPrismShell', file: 'test-coupon-upper-prism-shell.stl', label: '验证件 · 设备上半部分外壳（z≥0，高18.1 mm）：42×42 屏窗 + 四角 5 mm L 形低棱镜定位唇 + 上半侧壁', mesh: parseStl(frameStl) },
];
const transforms = {
  // raw x/y -25.7..25.7, z 0..18.1 -> placed at (60,60), z 0..18.1
  upperPrismShell: '1 0 0 0 1 0 0 0 1 60 60 0',
};
const out3mf = 'Prism-Dock-216-v8.7-upper-prism-coupon.3mf';
fs.writeFileSync(path.join(outDir, out3mf), build3MF(meshes, { upperPrismShell: '#ece7dc' }, 'Prism Dock v8.7 · upper half of device shell (z>=0) with tray-integrated low prism guides · fit & view coupon', transforms));
console.log('wrote ' + out3mf);
