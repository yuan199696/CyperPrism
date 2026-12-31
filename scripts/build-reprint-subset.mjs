#!/usr/bin/env node
/**
 * v9.0 reprint-only subset (ONE 3MF, TWO objects / TWO colours):
 *   01-base.stl (v9.0: thicker C-cradles + back USB-side 4-hole dial)
 *   06-index-plug.stl (v9.0: Ø3.4 x 9.2 post)
 * Both are the only parts changed since v8.7/v8.9; tray and all other parts
 * are unchanged and reused. The single complete 9-object final 3MF stays as
 * the only complete 3MF shown on the library page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { _Mesh: Mesh } = require('../enclosure-generator.js');
const gen = require('../waveshare-216-enclosure.js');
const root = process.cwd();
const dir = path.join(root, 'enclosures', 'library', 'waveshare-amoled-216');
const outDir = path.join(dir, 'reprint');
fs.mkdirSync(outDir, { recursive: true });
const [lib] = gen.listWaveshareLibrary({ force: true });
const tr = lib.printLayout.transforms;
const colors = lib.colors;
const parseStl = (file) => {
  const b = fs.readFileSync(path.join(dir, file));
  const n = b.readUInt32LE(80);
  const m = new Mesh();
  for (let i = 0; i < n; i += 1) {
    const o = 84 + i * 50 + 12;
    m.tri([b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)], [b.readFloatLE(o + 12), b.readFloatLE(o + 16), b.readFloatLE(o + 20)], [b.readFloatLE(o + 24), b.readFloatLE(o + 28), b.readFloatLE(o + 32)]);
  }
  return m;
};
const meshes = [
  { key: 'base', file: '01-base.stl', label: '底座 · v9.0 加厚 C 形卡座（弹臂 2.8×6、鞍体 r12、开口 8.86）+ 后侧四孔盘', mesh: parseStl('01-base.stl') },
  { key: 'indexPlug', file: '06-index-plug.stl', label: '右边轮毂插销 · v9.0 Ø10×3 旋钮 + Ø3.4×9.2 支柱', mesh: parseStl('06-index-plug.stl') },
];
const subsetTransforms = { base: tr.base, indexPlug: tr.indexPlug };
const out = 'Prism-Dock-216-v9.0-reprint-base-plug.3mf';
fs.writeFileSync(path.join(outDir, out), gen.build3MF(meshes, { base: colors.base, indexPlug: colors.indexPlug }, 'Prism Dock v9.0 · REPRINT ONLY · base + index plug · 2 objects / 2 colours · pre-arranged 256×256', subsetTransforms));
console.log(`wrote reprint/${out}: 2 objects, bytes=${fs.statSync(path.join(outDir, out)).size}`);
