#!/usr/bin/env node
/**
 * Run Sculta-print DFM checks on the Waveshare 2.16 enclosure, applying the
 * exact print-layout transforms from the library manifest first.
 *
 * Usage (from the project root):
 *   node scripts/sculta-dfm.mjs
 *   node scripts/sculta-dfm.mjs --printer bambu_x1c --material PETG
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const libDir = path.join(root, 'enclosures', 'library', 'waveshare-amoled-216');
const outDir = path.join(root, 'docs', 'sculta-dfm');
const workDir = path.join(root, '.build', 'sculta-dfm', 'print-oriented');
const exe = path.join(root, '.tools', 'sculta', 'sculta-print.exe');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const printer = arg('--printer', 'bambu_p1s'); // P3C is not in Sculta 0.4.2's profile list; P1S is a close 256 mm proxy
const material = arg('--material', 'PETG');

const manifest = JSON.parse(fs.readFileSync(path.join(libDir, 'manifest.json'), 'utf8'));
const transforms = manifest.printLayout?.transforms || {};
const parts = [
  ['base', '01-base.stl'],
  ['shell', '02-device-shell.stl'],
  ['rearCover', '04-rear-cover.stl'],
  ['sideCap', '05-side-cap.stl'],
  ['indexPlug', '06-index-plug.stl'],
  ['coverPin1', '07-cover-pin.stl'],
];

function transformSTL(src, dst, tr) {
  const b = fs.readFileSync(src);
  const n = b.readUInt32LE(80);
  const out = Buffer.alloc(84 + n * 50);
  b.copy(out, 0, 0, 80);
  out.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) {
    const so = 84 + i * 50;
    const vs = [];
    for (let v = 0; v < 3; v++) {
      const x = b.readFloatLE(so + 12 + v * 12);
      const y = b.readFloatLE(so + 16 + v * 12);
      const z = b.readFloatLE(so + 20 + v * 12);
      vs.push([
        x * tr[0] + y * tr[3] + z * tr[6] + tr[9],
        x * tr[1] + y * tr[4] + z * tr[7] + tr[10],
        x * tr[2] + y * tr[5] + z * tr[8] + tr[11],
      ]);
    }
    const u = vs[1].map((v, k) => v - vs[0][k]);
    const w = vs[2].map((v, k) => v - vs[0][k]);
    let nx = u[1] * w[2] - u[2] * w[1];
    let ny = u[2] * w[0] - u[0] * w[2];
    let nz = u[0] * w[1] - u[1] * w[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    out.writeFloatLE(nx, so); out.writeFloatLE(ny, so + 4); out.writeFloatLE(nz, so + 8);
    for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) out.writeFloatLE(vs[v][k], so + 12 + v * 12 + k * 4);
  }
  fs.writeFileSync(dst, out);
}

if (!fs.existsSync(exe)) {
  console.error(`sculta-print not found at ${exe}. Install it first (see docs/sculta-dfm-report.md).`);
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(workDir, { recursive: true });
console.log(`sculta-print DFM · printer=${printer} · material=${material} · mm`);
console.log('part                     printable  minWall  thin  overhang  ceilings  islands  bedArea  mass   time');
const rows = [];
for (const [key, file] of parts) {
  const tr = (transforms[key] || '1 0 0 0 1 0 0 0 1 0 0 0').split(/\s+/).map(Number);
  const src = path.join(libDir, file);
  const oriented = path.join(workDir, file);
  transformSTL(src, oriented, tr);
  const base = file.replace(/\.stl$/i, '');
  const jsonFile = path.join(outDir, `dfm-${base}.json`);
  const heatFile = path.join(outDir, `heatmap-${base}.png`);
  const run = spawnSync(exe, ['check', oriented, '--printer', printer, '--material', material, '--unit', 'mm', '--heatmap', heatFile, '--json', '--detail', 'full'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const text = (run.stdout || '').replace(/^\uFEFF/, '');
  let j = null;
  try { j = JSON.parse(text); } catch { /* reported below */ }
  if (!j) { console.log(file.padEnd(24), 'ERROR', (run.stderr || text).slice(0, 120)); continue; }
  fs.writeFileSync(jsonFile, JSON.stringify(j, null, 2));
  const s = j.stats || {};
  console.log(
    file.padEnd(24),
    String(j.printable).padEnd(10),
    Number(s.min_wall_measured_mm || 0).toFixed(2).padStart(7),
    String(s.thin_wall_face_count ?? '-').padStart(5),
    Number(s.overhang_area_mm2 || 0).toFixed(0).padStart(9),
    String(s.unsupported_ceiling_count ?? '-').padStart(9),
    String(s.floating_island_count ?? '-').padStart(8),
    Number(s.bed_contact_area_mm2 || 0).toFixed(0).padStart(8),
    (Number(s.part_mass_g || 0).toFixed(1) + 'g').padStart(6),
    (Number(s.print_time_min || 0).toFixed(1) + 'm').padStart(6),
  );
  rows.push({ file, printable: j.printable, checks: j.checks, stats: s });
}
console.log(`\nReports: ${outDir}`);
