#!/usr/bin/env node
/**
 * v8.0 minimal print-verification coupon for the tray-integrated prism cradle:
 * the top plate frame with all four low L-shaped corner guides, cut directly
 * from the real v8 tray (02-device-shell.sculta).  No separate prism holder.
 * Print the frame, drop a 40 mm prism into the four guides and check that it
 * seats freely with the low 5 mm corner lips and open side spans.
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
const lines = src.split(/\r?\n/);
let idx = -1;
for (let i = lines.length - 1; i >= 0; i -= 1) if (lines[i].startsWith('part = ')) { idx = i; break; }
if (idx < 0) throw new Error('part line not found');
lines[idx] = `# --- v8.0 prism-cradle coupon: tray top plate frame + four low L guides ---\n${lines[idx]} | intersect(box(56, 56, 8.6, at=(0, 0, 0), z0=11.9))`;
const couponScript = path.join(srcDir, 'test-coupon-prism-cradle-frame.sculta');
fs.writeFileSync(couponScript, lines.join('\n'));
const frameStl = path.join(outDir, 'test-coupon-prism-cradle-frame.stl');
const r = spawnSync(npx, ['-y', 'sculta-3d', 'eval', '--unit', 'mm', '--strict', '--json', '--out', frameStl, couponScript], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true });
let j = null;
try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* below */ }
if (!j?.ok) { console.error('FAILED prism-cradle frame', (r.stderr || r.stdout || '').slice(-400)); process.exit(1); }
const p = j.parts?.part;
console.log(`test-coupon-prism-cradle-frame.stl  WT=${p?.watertight ? 'ok' : 'FAIL'} comp=${p?.components} tris=${p?.tris} size=${p?.size?.map((v) => v.toFixed(1)).join('x')}`);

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
  { key: 'prismCradleFrame', file: 'test-coupon-prism-cradle-frame.stl', label: '验证件 · 托盘顶框：四角 5 mm L 形低棱镜定位唇 + 42×42 屏窗（无笼架）', mesh: parseStl(frameStl) },
];
const transforms = {
  // frame raw z 11.9..20.4 -> z 0..8.5; center at (60,60)
  prismCradleFrame: '1 0 0 0 1 0 0 0 1 60 60 -11.9',
};
const out3mf = 'Prism-Dock-216-v8.0-prism-fit-coupon.3mf';
fs.writeFileSync(path.join(outDir, out3mf), build3MF(meshes, { prismCradleFrame: '#ece7dc' }, 'Prism Dock v8.0 · tray top frame with four low L-shaped prism corner guides · fit & occlusion verification coupon', transforms));
console.log('wrote ' + out3mf);
