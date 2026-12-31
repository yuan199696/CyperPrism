#!/usr/bin/env node
/**
 * Generic built-in 3D print workflow engine (FDM-first, profile-driven).
 *
 * A print project is described by a JSON profile (schemaVersion 1.0); the
 * first profile lives at:
 *   enclosures/library/waveshare-amoled-216/print-workflow.config.json
 * Future print projects add their own profile under a library folder and the
 * engine automatically publishes them in enclosures/print-workflows.json.
 *
 *   node scripts/print-workflow.mjs                       # verify the default profile
 *   node scripts/print-workflow.mjs --all                 # verify every discovered profile
 *   node scripts/print-workflow.mjs --profile <config>    # verify one profile
 *   node scripts/print-workflow.mjs --dfm                 # run profile's DFM command, then verify
 *   node scripts/print-workflow.mjs --build               # run profile's full build commands, then verify
 *   node scripts/print-workflow.mjs --require-physical    # exit 2 until physical sign-off is complete
 *
 * Gates: generation standard -> DFM -> minimum verification coupons -> physical sign-off.
 * Exit 0 = automated gates pass (physical may be pending); exit 2 = gate failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const FLAGS = new Set(process.argv.slice(2));
const NOW = new Date().toISOString();
const DEFAULT_PROFILE = 'enclosures/library/waveshare-amoled-216/print-workflow.config.json';
const PROFILE_GLOB_DIR = path.join(ROOT, 'enclosures', 'library');

const exists = (p) => fs.existsSync(p);
const mtime = (p) => (exists(p) ? fs.statSync(p).mtimeMs : 0);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const readJson = (p, fallback = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } };
const bbox = (buf) => {
  const n = buf.readUInt32LE(80);
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i += 1) {
    const o = 84 + i * 50 + 12;
    for (let v = 0; v < 3; v += 1) for (let k = 0; k < 3; k += 1) {
      const val = buf.readFloatLE(o + v * 12 + k * 4);
      if (val < mn[k]) mn[k] = val; if (val > mx[k]) mx[k] = val;
    }
  }
  return { min: mn, max: mx, size: mx.map((v, i) => v - mn[i]), tris: n };
};
/** Hash only triangle vertices (STL normals are recomputed by library writers). */
const geomSig = (buf) => {
  const h = crypto.createHash('sha256');
  const n = buf.readUInt32LE(80);
  const chunk = Buffer.allocUnsafe(36);
  for (let i = 0; i < n; i += 1) {
    for (let v = 0; v < 3; v += 1) for (let k = 0; k < 3; k += 1) chunk.writeFloatLE(buf.readFloatLE(84 + i * 50 + 12 + v * 12 + k * 4), (v * 3 + k) * 4);
    h.update(chunk);
  }
  return `${n}:${h.digest('hex').slice(0, 16)}`;
};
/** Read a stored/deflated entry from a zip (3MF) with Node built-ins only. */
function readZipEntry(zipPath, wanted) {
  const b = fs.readFileSync(zipPath);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65558); i -= 1) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  let p = b.readUInt32LE(eocd + 16);
  const count = b.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i += 1) {
    if (b.readUInt32LE(p) !== 0x02014b50) return null;
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20);
    const nameLen = b.readUInt16LE(p + 28), extraLen = b.readUInt16LE(p + 30), commentLen = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nameLen);
    if (name === wanted) {
      const lname = b.readUInt16LE(local + 26), lextra = b.readUInt16LE(local + 28);
      const data = b.subarray(local + 30 + lname + lextra, local + 30 + lname + lextra + csize);
      return method === 0 ? data.toString('utf8') : method === 8 ? zlib.inflateRawSync(data).toString('utf8') : null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}
function read3mf(p) {
  const xml = exists(p) ? readZipEntry(p, '3D/3dmodel.model') : null;
  if (!xml) return null;
  return {
    objects: (xml.match(/<object id="/g) || []).length,
    items: (xml.match(/<item objectid="/g) || []).length,
    materials: (xml.match(/<base name="/g) || []).length,
  };
}

// --- CLI / profile discovery ---------------------------------------------------
function discoverProfiles() {
  if (!exists(PROFILE_GLOB_DIR)) return [];
  const out = [];
  for (const ent of fs.readdirSync(PROFILE_GLOB_DIR, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const p = path.join(PROFILE_GLOB_DIR, ent.name, 'print-workflow.config.json');
    if (exists(p)) out.push(p);
  }
  return out.sort();
}
let profilePaths = [];
if (FLAGS.has('--all')) profilePaths = discoverProfiles();
else {
  const i = process.argv.indexOf('--profile');
  if (i >= 0 && process.argv[i + 1]) profilePaths = [path.resolve(ROOT, process.argv[i + 1])];
  else profilePaths = [path.resolve(ROOT, DEFAULT_PROFILE)];
}
if (!profilePaths.length) { console.error('未发现任何 print-workflow.config.json；请用 --profile <file> 指定。'); process.exit(2); }

function runNodeArgs(args, label) {
  console.log(`\n▶ ${label}: node ${args.join(' ')}`);
  const r = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0) console.error(`  ⚠ ${label} exited with ${r.status}`);
  return r.status === 0;
}
function runCommand(cmd, label) {
  const s = String(cmd).trim();
  if (s.startsWith('-e ')) return runNodeArgs(['-e', s.slice(3)], label);
  return runNodeArgs([s], label);
}
function abs(p) { return path.isAbsolute(p) ? p : path.join(ROOT, p); }

const results = [];
for (let pi = 0; pi < profilePaths.length; pi += 1) {
  const profilePath = profilePaths[pi];
  const profile = readJson(profilePath);
  if (!profile) { console.error(`无法读取 profile: ${profilePath}`); results.push({ ok: false, id: profilePath }); continue; }
  const ROOTDIR = abs(profile.rootDir || '.');
  const BUILD = profile.buildDir ? abs(profile.buildDir) : '';
  const SRC = profile.sourceRoot ? abs(profile.sourceRoot) : '';
  const DOCS = path.join(ROOT, 'docs');
  const profileName = profile.name || profile.id || path.basename(ROOTDIR);
  console.log(`\n════════ 3D 打印工作流 · ${profileName} (${profile.id || '?'} ${profile.version || ''}) ════════`);
  if (FLAGS.has('--build')) {
    for (const cmd of (profile.build?.commands || [])) runCommand(cmd, 'build');
  } else if (FLAGS.has('--dfm') && profile.dfm?.command) {
    for (const cmd of (Array.isArray(profile.dfm.command) ? profile.dfm.command : [profile.dfm.command])) runCommand(cmd, 'DFM');
  }

  // ======================= GATE 1: generation standard =======================
  const gen = { checks: [], pass: true };
  const addGen = (ok, msg) => { gen.checks.push({ ok: !!ok, msg }); if (!ok) gen.pass = false; };
  const manifest = profile.manifest && exists(path.join(ROOTDIR, profile.manifest)) ? readJson(path.join(ROOTDIR, profile.manifest)) : null;
  if (profile.manifest) addGen(manifest, `manifest 可读: ${profile.manifest}`);
  const expectedFiles = profile.build?.expectedFiles || [];
  const names = (manifest?.files || []).map((f) => f.file);
  if (expectedFiles.length) {
    addGen(JSON.stringify(names) === JSON.stringify(expectedFiles), `文件清单 = ${names.length} 个（${names.filter((n) => n.endsWith('.3mf')).length} 3MF / ${names.filter((n) => n.endsWith('.stl')).length} STL），无 -40mm/30mm 残留`);
  }
  if (profile.build?.libraryVersion && manifest) addGen(String(manifest.libraryVersion) === String(profile.build.libraryVersion), `libraryVersion = ${manifest.libraryVersion}（基线 ${profile.build.libraryVersion}）`);
  if (profile.build?.prism !== undefined && manifest) addGen(manifest.params?.prism === profile.build.prism, `默认棱镜 = ${manifest.params?.prism} mm（基线 ${profile.build.prism} mm）`);
  if (profile.build?.prismOptions && manifest) addGen(JSON.stringify(manifest.params?.prismOptions) === JSON.stringify(profile.build.prismOptions), `棱镜选项 = [${(manifest.params?.prismOptions || []).join(', ')}]`);
  if (profile.build?.requiredUniqueColors && manifest) {
    const u = new Set(Object.values(manifest.colors || {}).map((c) => String(c).toLowerCase()));
    addGen(u.size === profile.build.requiredUniqueColors, `配色唯一色数 = ${u.size}（应 ${profile.build.requiredUniqueColors} 色）`);
  }
  const outputs = profile.build?.outputs || [];
  for (const out of outputs) {
    const file = out.file;
    const libPath = path.join(ROOTDIR, file);
    const buf = exists(libPath) ? fs.readFileSync(libPath) : null;
    if (!buf) { addGen(false, `${file} 缺失`); continue; }
    const bb = bbox(buf);
    if (out.size) addGen(bb.size.every((v, i) => Math.abs(v - out.size[i]) <= (out.sizeTolerance ?? 0.12)), `${file} ${out.label || ''}: ${bb.size.map((v) => +v.toFixed(2)).join(' × ')} mm（标准 ${out.size.join(' × ')}）`);
    if (BUILD) {
      const buildPath = path.join(BUILD, file);
      addGen(exists(buildPath) && geomSig(fs.readFileSync(buildPath)) === geomSig(buf), `${file} 库内副本 == build 几何（三角形顶点一致）`);
      if (out.source) {
        const srcPath = path.join(SRC, out.source);
        addGen(exists(srcPath), `${out.source} 源文件存在`);
        addGen(!(mtime(srcPath) > mtime(buildPath) + 1000), `${file} 不早于源文件（无需重建）`);
      }
    }
  }
  let kitObjects = 0, kitItems = 0, kitMats = 0;
  const printBoxes = [];
  let printMin = [0, 0, 0], printMax = [0, 0, 0];
  if (profile.build?.bundle) {
    const b = profile.build.bundle;
    const r3 = read3mf(path.join(ROOTDIR, b.file || ''));
    addGen(!!r3, `整机 3MF 可读: ${b.file}`);
    kitObjects = r3?.objects || 0; kitItems = r3?.items || 0; kitMats = r3?.materials || 0;
    if (b.objects !== undefined) addGen(kitObjects === b.objects && kitItems === (b.items ?? b.objects), `${b.file}：${kitObjects} 对象 / ${kitItems} 打印项（应 ${b.objects}/${b.items ?? b.objects}）`);
    if (b.materials !== undefined) addGen(kitMats === b.materials, `3MF 材质槽 ${kitMats} 个（应 ${b.materials}）`);
    if (b.layout) {
      const transforms = b.transforms || manifest?.printLayout?.transforms || {};
      for (const [key, file] of Object.entries(b.layout)) {
        const tr = transforms[key];
        if (!tr) { addGen(false, `排盘缺少 ${key} 的 transform`); continue; }
        const m = tr.split(/\s+/).map(Number);
        const bb = bbox(fs.readFileSync(path.join(ROOTDIR, file)));
        let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) for (const z of [bb.min[2], bb.max[2]]) {
          const p = [x * m[0] + y * m[3] + z * m[6] + m[9], x * m[1] + y * m[4] + z * m[7] + m[10], x * m[2] + y * m[5] + z * m[8] + m[11]];
          for (let k = 0; k < 3; k += 1) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
        }
        printBoxes.push({ key, mn, mx });
      }
      let overlaps = 0;
      for (let i = 0; i < printBoxes.length; i += 1) for (let j = i + 1; j < printBoxes.length; j += 1) {
        if ([0, 1, 2].every((k) => Math.min(printBoxes[i].mx[k], printBoxes[j].mx[k]) - Math.max(printBoxes[i].mn[k], printBoxes[j].mn[k]) > 0.01)) {
          overlaps += 1; addGen(false, `排盘重叠：${printBoxes[i].key} × ${printBoxes[j].key}`);
        }
      }
      if (printBoxes.length) {
        printMin = [0, 1, 2].map((k) => Math.min(...printBoxes.map((x) => x.mn[k])));
        printMax = [0, 1, 2].map((k) => Math.max(...printBoxes.map((x) => x.mx[k])));
        const bed = b.bed || [256, 256, 256];
        addGen(printMin[0] >= 0 && printMin[1] >= 0 && printMax[0] <= bed[0] && printMax[1] <= bed[1] && printMax[2] <= (bed[2] || 256), `排盘范围 X ${printMin[0].toFixed(1)}–${printMax[0].toFixed(1)} / Y ${printMin[1].toFixed(1)}–${printMax[1].toFixed(1)} / Z 0–${printMax[2].toFixed(1)} mm，在 ${bed[0]}×${bed[1]} 盘内，无重叠`);
      }
    }
  }
  const uniqueColors = manifest ? new Set(Object.values(manifest.colors || {}).map((c) => String(c).toLowerCase())).size : 0;

  // ============================= GATE 2: DFM =================================
  const dfm = { checks: [], rows: [], pass: true };
  const dfmCfg = profile.dfm || {};
  const dfmRules = dfmCfg.rules || {};
  const requiredChecks = dfmRules.requiredChecks || ['watertight'];
  const allowedFails = new Set(dfmRules.allowedFailChecks || []);
  const minWall = dfmRules.minWallMm ?? 0.8;
  const multipliers = dfmRules.pinMultiplier || {};
  const dfmRows = [];
  const dfmReportDir = abs(dfmCfg.reportDir || 'docs/sculta-dfm');
  for (const part of (dfmCfg.parts || [])) {
    const p = path.join(dfmReportDir, part.json || '');
    if (!exists(p)) { dfm.pass = false; dfm.checks.push({ ok: false, msg: `${part.file}: 缺少 DFM 报告 ${part.json}` }); continue; }
    const j = readJson(p);
    const checks = j?.checks || {};
    const hardFail = requiredChecks.filter((k) => checks[k] !== 'pass');
    const failing = Object.entries(checks).filter(([, v]) => v === 'fail');
    const disallowed = failing.filter(([k]) => !allowedFails.has(k));
    const wallFail = checks.wall_thickness === 'fail';
    const mw = Number(j?.stats?.min_wall_measured_mm || 0);
    const fresh = !dfmRules.requireFresh || mtime(p) + 2000 >= mtime(path.join(BUILD || ROOTDIR, part.file));
    const printableOk = part.mustPrintable ? j?.printable === true : true;
    const ok = fresh && hardFail.length === 0 && !wallFail && disallowed.length === 0 && mw >= minWall && printableOk;
    if (!ok) dfm.pass = false;
    dfm.checks.push({ ok, msg: `${part.file}: ${requiredChecks.map((k) => `${k}=${checks[k]}`).join(' / ')} / 壁厚 ${mw.toFixed(2)} mm / ${part.mustPrintable ? `printable=${j?.printable}` : '允许需支撑'}${fresh ? '' : ' / DFM 过期'}` });
    dfmRows.push({
      file: part.file, label: part.label || '', printable: j?.printable, minWall: +mw.toFixed(3),
      thin: j?.stats?.thin_wall_face_count ?? 0, overhang: +(j?.stats?.overhang_area_mm2 || 0).toFixed(2),
      ceilings: j?.stats?.unsupported_ceiling_count ?? 0, islands: j?.stats?.floating_island_count ?? 0,
      bed: +(j?.stats?.bed_contact_area_mm2 || 0).toFixed(1), mass: +(j?.stats?.part_mass_g || 0).toFixed(3),
      time: +(j?.stats?.print_time_min || 0).toFixed(2), checks,
      multiplier: multipliers[part.file] || 1,
    });
  }
  dfm.rows = dfmRows;
  const totalMass = dfmRows.reduce((s, r) => s + r.mass * r.multiplier, 0);
  const totalTime = dfmRows.reduce((s, r) => s + r.time * r.multiplier, 0);
  if (dfmRows.length && dfm.pass) dfm.checks.push({ ok: true, msg: `全件合计（含 ×N 件）约 ${totalMass.toFixed(1)} g / ${totalTime.toFixed(0)} min；全 ${dfmRows.length} 件水密/可打印门禁通过` });

  // ================= GATE 3: minimum print verification ======================
  const coupon = { checks: [], pass: true, items: [] };
  const addCoupon = (ok, msg) => { coupon.checks.push({ ok: !!ok, msg }); if (!ok) coupon.pass = false; };
  const vCfg = profile.verification || {};
  const couponDir = path.join(ROOTDIR, 'test-coupon');
  for (const t of (vCfg.coupons || [])) {
    const cPath = path.join(couponDir, t.file);
    const r3 = read3mf(cPath);
    addCoupon(!!r3 && r3.objects === (t.objects ?? r3?.objects) && r3.items === r3.objects, `${t.file}: ${r3?.objects ?? '?'} 对象 / ${r3?.items ?? '?'} 项（应 ${t.objects ?? '?'}）`);
    addCoupon(exists(path.join(couponDir, t.readme || 'README.md')), `README: ${t.readme || 'README.md'}`);
    coupon.items.push({ ...t, url: `test-coupon/${t.file}`, readmeUrl: `test-coupon/${t.readme || 'README.md'}`, ok: !!r3 });
  }
  for (const eq of (vCfg.fileEquals || [])) {
    const a = path.join(ROOTDIR, eq.couponFile), b = BUILD ? path.join(BUILD, eq.buildFile) : path.join(ROOTDIR, eq.buildFile);
    addCoupon(exists(a) && exists(b) && fs.readFileSync(a).equals(fs.readFileSync(b)), eq.label || `${eq.couponFile} == ${eq.buildFile}`);
  }
  for (const rf of (vCfg.requiredFiles || [])) addCoupon(exists(path.join(ROOTDIR, rf.path)), rf.label || `${rf.path} 存在`);

  // ======================== GATE 4: physical sign-off ========================
  const physCfg = profile.physical || {};
  const physicalLog = readJson(abs(physCfg.log || 'docs/print-validation-log.json'), { records: [] });
  const records = Array.isArray(physicalLog.records) ? physicalLog.records : [];
  const requiredPhysical = (physCfg.required || []).map((r) => (typeof r === 'string' ? { id: r, name: r } : r));
  const physicalPending = requiredPhysical.filter((r) => !records.some((x) => x.id === r.id && x.status === 'pass' && x.date));
  const physical = {
    status: requiredPhysical.length && !physicalPending.length ? 'pass' : 'pending',
    required: requiredPhysical, pending: physicalPending.map((r) => r.id), records,
    log: physCfg.log || 'docs/print-validation-log.json',
    note: physicalPending.length ? `尚未实物试打/签核：${physicalPending.length} 项待签，请打印并填写 ${physCfg.log || 'docs/print-validation-log.json'}。` : '全部必需实物签核通过。',
  };

  // ============================== aggregate ==================================
  const autoPass = gen.pass && dfm.pass && coupon.pass;
  const releaseReady = autoPass && physical.status === 'pass';
  const gates = [
    { id: 'generation', name: '生成标准', status: gen.pass ? 'pass' : 'fail', detail: `${gen.checks.length} 项：源文件/STL/3MF/默认规格/排盘` },
    { id: 'dfm', name: 'DFM 验证', status: dfm.pass ? 'pass' : 'fail', detail: `${dfmRows.length} 件 watertight / 壁厚 / 支撑分类 / 排盘` },
    { id: 'coupons', name: '最小结构验证件', status: coupon.pass ? 'pass' : 'fail', detail: `${(vCfg.coupons || []).length} 个验证组合就绪，可直接打印` },
    { id: 'physical', name: '实物试打签核', status: physical.status === 'pass' ? 'pass' : 'pending', detail: `${physicalPending.length} 项待签核（见 ${physical.log}）` },
  ];
  const steps = [
    { n: '01', title: profile.build?.stepTitle || '冻结生成标准', subtitle: profile.build?.stepSubtitle || '源文件 → STL → 3MF', status: gen.pass ? 'pass' : 'fail', body: profile.build?.stepBody || '' },
    { n: '02', title: profile.dfm?.stepTitle || 'DFM 验证', subtitle: profile.dfm?.stepSubtitle || '几何可打印性门禁', status: dfm.pass ? 'pass' : 'fail', body: profile.dfm?.stepBody || '' },
    { n: '03', title: profile.verification?.stepTitle || '最小结构打印验证', subtitle: profile.verification?.stepSubtitle || '先打验证件，不先打整套', status: coupon.pass ? 'pass' : 'fail', body: profile.verification?.stepBody || '' },
    { n: '04', title: profile.production?.stepTitle || '正式打印', subtitle: profile.production?.stepSubtitle || '按已冻结版本 3MF/STL', status: autoPass ? 'pass' : 'fail', body: profile.production?.stepBody || '' },
    { n: '05', title: profile.signoff?.stepTitle || '装配与签核', subtitle: profile.signoff?.stepSubtitle || '实物通过后才标记 release', status: physical.status === 'pass' ? 'pass' : 'pending', body: profile.signoff?.stepBody || '' },
  ];
  const statusLabel = !autoPass ? '自动化门禁未通过' : releaseReady ? '自动化通过 · 实物签核通过 · 可放行' : '自动化通过 · 待实物试打签核';
  const commands = profile.commands || [];
  const reports = profile.reports || [];
  const wf = {
    ok: autoPass, workflowVersion: '1.0', generatedAt: NOW, libraryVersion: manifest?.libraryVersion ?? '',
    id: profile.id, libraryId: profile.libraryId || '', title: profileName, subtitle: profile.subtitle || '内置 3D 打印工作流',
    status: { automated: autoPass ? 'pass' : 'fail', physical: physical.status, releaseReady, label: statusLabel },
    gates, steps, standards: profile.standards || { sourceOfTruth: profile.build?.sourceOfTruth || '', rules: profile.build?.rules || [], outputs: (profile.build?.outputs || []).map((o) => o.file) },
    commands, reports,
    summary: { massG: +totalMass.toFixed(1), timeMin: +totalTime.toFixed(0), parts: outputs.length, colors: uniqueColors, kitObjects, bundleFile: profile.build?.bundle?.file || '', bundleObjects: kitObjects, printBox: { min: printMin.map((v) => +v.toFixed(1)), max: printMax.map((v) => +v.toFixed(1)) } },
    dfm: { pass: dfm.pass, rows: dfmRows, massG: +totalMass.toFixed(1), timeMin: +totalTime.toFixed(0), tool: dfmCfg.tool || '', summaryText: dfmCfg.summaryText || '' },
    verification: { singlePartsText: vCfg.singlePartsText || '', iterationRule: vCfg.iterationRule || '' },
    coupons: coupon.items, physical,
    details: { generation: gen.checks, dfm: dfm.checks, coupons: coupon.checks },
  };

  // ============================ markdown report ==============================
  const icon = (s) => (s === 'pass' ? '✅' : s === 'pending' ? '⏳' : s === 'fail' ? '❌' : s === 'warn' ? '⚠️' : '—');
  const md = [];
  md.push(`# 内置 3D 打印工作流 · ${profileName}`);
  md.push('');
  md.push(`> 自动生成：${NOW} · 工作流 1.0 · ${profile.manifest && manifest ? `library v${manifest.libraryVersion} · ` : ''}状态：**${statusLabel}**`);
  md.push('');
  md.push('本工作流把“能画出来”到“能打、能装、能签核”串成 5 个门禁：**生成标准 → DFM → 最小结构打印验证 → 正式打印 → 装配/签核**。自动门禁可重复执行；实物签核不能由脚本代填。');
  md.push('');
  md.push('## 门禁总览'); md.push('');
  md.push('| 门禁 | 状态 | 说明 |'); md.push('|---|---|---|');
  for (const g of gates) md.push(`| ${g.name} | ${g.status === 'pass' ? '✅ pass' : g.status === 'pending' ? '⏳ pending' : '❌ fail'} | ${g.detail} |`);
  md.push('');
  md.push('## 01 生成标准'); md.push('');
  if (profile.build?.sourceOfTruth || profile.standards?.sourceOfTruth) md.push(`- 唯一真源：${profile.standards?.sourceOfTruth || profile.build.sourceOfTruth}`);
  if (outputs.length) md.push(`- 输出：${outputs.map((o) => '`' + o.file + '`').join('、')}${profile.build?.bundle ? `；唯一 3MF = \`${profile.build.bundle.file}\`（${kitObjects} 对象 / ${kitItems} 打印项 / ${kitMats} 材质槽，${uniqueColors} 色）` : ''}。`);
  for (const r of (profile.standards?.rules || profile.build?.rules || [])) md.push(`- ${r}`);
  md.push(''); md.push('### 生成门禁结果'); md.push('');
  for (const c of gen.checks) md.push(`- ${c.ok ? '✅' : '❌'} ${c.msg}`);
  md.push('');
  md.push('## 02 DFM 验证'); md.push('');
  md.push(`输入：${dfmCfg.tool || 'DFM 工具'}；必须通过：${requiredChecks.join(' / ')}；允许的支撑类失败：${[...allowedFails].join(' / ') || '无'}；最小壁厚 ≥${minWall} mm${dfmRules.requireFresh ? '；DFM 必须不早于当前 STL' : ''}。`);
  md.push('');
  md.push('| 零件 | printable | min wall | thin faces | overhang mm² | ceilings | islands | bed mm² | 质量 g | 时间 min |');
  md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const r of dfmRows) md.push(`| ${r.file} | ${r.printable} | ${r.minWall} | ${r.thin} | ${r.overhang} | ${r.ceilings} | ${r.islands} | ${r.bed} | ${r.mass}${r.multiplier > 1 ? `（×${r.multiplier}）` : ''} | ${r.time}${r.multiplier > 1 ? `（×${r.multiplier}）` : ''} |`);
  md.push('');
  md.push(`**DFM 结论：${dfm.pass ? '通过' : '未通过'}。** 全 ${dfmRows.length} 件 watertight、单连通；全件（含 ×N 件）约 **${totalMass.toFixed(1)} g / ${totalTime.toFixed(0)} min**。`);
  if (dfmCfg.summaryText) md.push(''); md.push(dfmCfg.summaryText);
  md.push('');
  md.push('## 03 最小结构打印验证'); md.push('');
  md.push('**先打验证件再打整套。** 所有验证件必须是从正式几何裁出/复制并放在打印盘内的真实件；验收记录写入 `' + physical.log + '`。');
  md.push('');
  if (coupon.items.length) {
    md.push('| 验证组合 | 3MF | 质量/时间 | 验收标准 |'); md.push('|---|---|---:|---|');
    for (const t of coupon.items) md.push(`| ${t.name} | \`test-coupon/${t.file}\` | ${t.mass} g / ${t.time} min | ${t.accept} |`);
    md.push('');
  }
  if (vCfg.singlePartsText) md.push(`- ${vCfg.singlePartsText}`);
  if (vCfg.iterationRule) md.push(`- **迭代规则**：${vCfg.iterationRule}`);
  md.push(''); md.push('### 验证件就绪检查'); md.push('');
  for (const c of coupon.checks) md.push(`- ${c.ok ? '✅' : '❌'} ${c.msg}`);
  md.push('');
  md.push('## 04 正式打印'); md.push('');
  if (profile.production?.stepBody) md.push(profile.production.stepBody); md.push('');
  for (const n of (profile.production?.notes || [])) md.push(`- ${n}`);
  md.push('');
  md.push('## 05 装配与签核'); md.push('');
  if (profile.signoff?.stepBody) md.push(profile.signoff.stepBody); md.push('');
  (profile.signoff?.steps || []).forEach((s, i) => md.push(`${i + 1}. ${s}`));
  md.push(''); md.push('### 实物签核（不能由 DFM 代替）'); md.push('');
  md.push(`当前：**${physical.status === 'pass' ? '全部通过' : 'pending'}**（${physicalPending.length} 项待签：${physicalPending.map((r) => r.id).join('、') || '无'}）。记录文件：\`${physical.log}\`。`);
  md.push('');
  md.push('## 复跑命令'); md.push('');
  md.push('```powershell'); for (const c of commands) md.push(c); md.push('```'); md.push('');
  md.push(`产物：本报告写入 \`${profile.report || 'docs/print-workflow-report.md'}\`${profile.servedReport ? ` 与库内 \`${rel(path.join(ROOTDIR, profile.servedReport))}\`` : ''}；机器可读状态 \`${rel(path.join(ROOTDIR, profile.statusFile || 'workflow.json'))}\`；DFM 原始数据 \`${dfmCfg.reportDir || 'docs/sculta-dfm'}/\`。`);
  md.push('');
  for (const c of [...gen.checks, ...dfm.checks, ...coupon.checks]) if (!c.ok) console.log(`  ✖ ${c.msg}`);
  const reportText = md.join('\n');
  if (profile.report) { fs.mkdirSync(path.dirname(abs(profile.report)), { recursive: true }); fs.writeFileSync(abs(profile.report), reportText, 'utf8'); }
  if (profile.reportJson) { fs.writeFileSync(abs(profile.reportJson), JSON.stringify(wf, null, 2), 'utf8'); }
  if (profile.servedReport) { fs.writeFileSync(path.join(ROOTDIR, profile.servedReport), reportText, 'utf8'); }
  if (profile.statusFile) { fs.mkdirSync(ROOTDIR, { recursive: true }); fs.writeFileSync(path.join(ROOTDIR, profile.statusFile), JSON.stringify(wf, null, 2), 'utf8'); }
  console.log(`生成标准: ${gen.pass ? 'PASS' : 'FAIL'} (${gen.checks.length} 项) · DFM: ${dfm.pass ? 'PASS' : 'FAIL'} (${dfmRows.length} 件) · 最小验证: ${coupon.pass ? 'PASS' : 'FAIL'} (${(vCfg.coupons || []).length} 组) · 实物签核: ${physical.status.toUpperCase()} (${physicalPending.length} pending)`);
  console.log(`状态: ${statusLabel}`);
  if (profile.report) console.log(`报告: ${profile.report}${profile.reportJson ? ` / ${profile.reportJson}` : ''}`);
  results.push({ id: profile.id, name: profileName, version: profile.version || '', autoPass, physical: physical.status, releaseReady, statusLabel, profilePath, profile });
}

// --- publish catalog for the generic Web UI -------------------------------------
const catalogPath = profilePaths.map((p) => readJson(p)?.catalog).find(Boolean) || 'enclosures/print-workflows.json';
const allProfiles = [...new Set([...discoverProfiles(), ...profilePaths])];
const catalogProfiles = [];
for (const p of allProfiles) {
  const prof = readJson(p);
  if (!prof) continue;
  const root = abs(prof.rootDir || '.');
  const wf = readJson(path.join(root, prof.statusFile || 'workflow.json'));
  if (!wf) continue;
  const lib = prof.libraryId || '';
  catalogProfiles.push({
    id: prof.id, name: prof.name || prof.id, version: prof.version || '', libraryId: lib,
    workflowUrl: `/enclosures/library/${lib}/${prof.statusFile || 'workflow.json'}`,
    reportUrl: prof.servedReport ? `/enclosures/library/${lib}/${prof.servedReport}` : `/enclosures/library/${lib}/README.md`,
    status: wf.status, summary: wf.summary, generatedAt: wf.generatedAt,
  });
}
fs.mkdirSync(path.dirname(abs(catalogPath)), { recursive: true });
fs.writeFileSync(abs(catalogPath), JSON.stringify({ schemaVersion: '1.0', generatedAt: NOW, profiles: catalogProfiles }, null, 2), 'utf8');
console.log(`\n工作流目录（${catalogProfiles.length} 个 profile）: ${catalogPath}`);
console.log('════════════════════════════════════════════════════════════\n');

const anyFail = results.some((r) => !r.autoPass);
const anyPending = results.some((r) => r.physical !== 'pass');
if (FLAGS.has('--require-physical') && anyPending) console.error('\n✖ --require-physical: 仍有实物签核 pending。');
if (anyFail || (FLAGS.has('--require-physical') && anyPending)) process.exitCode = 2;
