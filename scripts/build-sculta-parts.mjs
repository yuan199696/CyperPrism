#!/usr/bin/env node
/**
 * Rebuild all Waveshare 2.16 Tilt Dock Sculta parts (v8.0).
 * v8.0: the separate 03-prism-holder part is removed; the tray carries four
 * low L-shaped corner guides and cradles the 40 mm prism directly.
 * Usage: node scripts/build-sculta-parts.mjs
 * Outputs STL to sculta/waveshare-216/build/*.stl and expects `npx sculta-3d`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const srcDir = path.join(root, 'sculta', 'waveshare-216');
const outDir = path.join(srcDir, 'build');
fs.mkdirSync(outDir, { recursive: true });
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const jobs = [
  ['01-base.sculta', '01-base.stl'],
  ['02-device-shell.sculta', '02-device-shell.stl'],
  ['04-rear-cover.sculta', '04-rear-cover.stl'],
  ['05-side-cap.sculta', '05-side-cap.stl'],
  ['06-index-plug.sculta', '06-index-plug.stl'],
  ['07-cover-pin.sculta', '07-cover-pin.stl'],
];

let failed = 0;
for (const [src, dst] of jobs) {
  const srcPath = path.join(srcDir, src);
  const dstPath = path.join(outDir, dst);
  const r = spawnSync(npx, ['-y', 'sculta-3d', 'eval', '--unit', 'mm', '--strict', '--json', '--out', dstPath, srcPath], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true,
  });
  let j = null;
  try { j = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* printed below */ }
  const p = j?.parts?.part;
  if (!j?.ok || !p) {
    failed += 1;
    console.error(`FAILED ${src}: ${(r.stderr || r.stdout || '').slice(-500)}`);
    continue;
  }
  console.log(`${dst}  ok  WT=${p.watertight ? 'pass' : 'FAIL'}  comp=${p.components}  tris=${p.tris}  size=${(p.size || []).map((v) => v.toFixed(1)).join('x')}`);
}
if (failed) process.exitCode = 1;
