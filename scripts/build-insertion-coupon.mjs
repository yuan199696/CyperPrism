#!/usr/bin/env node
/**
 * v8.7 insertion-only minimal validation print (ONE 3MF, TWO objects):
 *   1. right-side lever/ear coupon — real tray crop, Ø3.6 ear hole + Ø4.2x0.7
 *      lead-in cones on both faces, printed flat;
 *   2. base r22 four-hole dial coupon — dial sector only, 4xØ3.6 holes with
 *      Ø4.2x0.7 lead-in cones, printed flat.
 * No upper shell and no index plug in this file (the plug is unchanged
 * 06-index-plug; the upper-half coupon is a separate v8.5 test file).
 *
 * Test: lay the base dial flat, put the ear coupon flat on top with its Ø3.6
 * hole over any Ø3.6 dial hole, drop the existing Ø2.8 index-plug post through.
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

function buildCoupon(srcFile, scultaFile, stlFile, makeCode) {
  const src = fs.readFileSync(path.join(srcDir, srcFile), 'utf8');
  const code = makeCode(src);
  const sculta = path.join(srcDir, scultaFile);
  fs.writeFileSync(sculta, code);
  const r = spawnSync(npx, ['-y', 'sculta-3d', 'eval', '--unit', 'mm', '--strict', '--json', '--out', path.join(outDir, stlFile), sculta], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true });
  let j = null;
  try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
  if (!j?.ok) { console.error(`FAILED ${stlFile}: ${(r.stderr || r.stdout || '').slice(-500)}`); process.exit(1); }
  const p = j.parts?.part;
  console.log(`${stlFile}  WT=${p?.watertight ? 'ok' : 'FAIL'} comp=${p?.components} tris=${p?.tris} size=${p?.size?.map((v) => v.toFixed(1)).join('x')}`);
}

// 1) lever/ear coupon: right-side fan/hub + Ø3.6 ear hole + lead-ins at BACK (-Y), flat.
buildCoupon('02-device-shell.sculta', 'insertion-validation-lever-ear.sculta', 'insertion-validation-lever-ear.stl', (src) => {
  const marker = 'part = _stage | cut(union([_ear_hole, _cover_pin_holes]))';
  if (!src.includes(marker)) throw new Error('ear marker missing');
  return src.replace(marker, marker + ' | intersect(box(3.3, 35, 20, at=(-34.35, -7.5, 0), z0=-10))');
});

// 2) dial-only coupon: sector r10..25 / 204..266 deg (BACK, -Y), 4xØ3.6 holes + lead-ins, flat.
buildCoupon('01-base.sculta', 'insertion-validation-base-dial.sculta', 'insertion-validation-base-dial.stl', (src) =>
  src + '\n# insertion-only coupon override\npart = _dial | cut(union(_index_holes)) | intersect(box(4, 38, 22, at=(-31.0, -7.0, 34.0), z0=23))\n');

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
  { key: 'leverEar', file: 'insertion-validation-lever-ear.stl', label: '验证件 1 · 拨杆/偏心耳座裁片（Ø3.6 耳座孔 + 两端 Ø4.2×0.7 导入锥；平放）', mesh: parseStl(path.join(outDir, 'insertion-validation-lever-ear.stl')) },
  { key: 'baseDial', file: 'insertion-validation-base-dial.stl', label: '验证件 2 · 底座 r22 四孔盘裁片（4×Ø3.6 孔 + 两端 Ø4.2×0.7 导入锥；平放）', mesh: parseStl(path.join(outDir, 'insertion-validation-base-dial.stl')) },
];
const transforms = {
  // (x,y,z) -> (y+110, z+60, x+36); ear spans X85..120, Y50..70, Z0..3.3
  leverEar: '0 0 1 1 0 0 0 1 0 110 60 36',
  // (x,y,z) -> (y+151, z+25.5, x+32.5); dial spans X125..163, Y48.2..70.3, Z0..3.0
  baseDial: '0 0 1 1 0 0 0 1 0 151 25.5 32.5',
};
const out3mf = 'Prism-Dock-216-v8.7-insertion-coupon.3mf';
fs.writeFileSync(path.join(outDir, out3mf), build3MF(meshes, { leverEar: '#14d7e6', baseDial: '#2e4c5a' }, 'Prism Dock v8.7 · insertion-only minimal validation: lever/ear coupon (Ø3.6+lead-in) + base 4-hole dial coupon (Ø3.6+lead-in)', transforms));
console.log('wrote ' + out3mf + '  (2 objects)');
