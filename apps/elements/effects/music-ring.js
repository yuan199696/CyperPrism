/**
 * 特效 · 音频律动频谱环（music-ring）
 *
 * 网页预览为视觉模拟（无真实音频）：用参考网页 mpMockAudio 的程序化
 * 120BPM「音乐」驱动 64 段频谱；微雪 ESP32-S3 设备端则由固件
 * music_audio.* 播放 SD 卡 /music 里的 MP3/WAV/FLAC 并用真实 PCM 频谱、LRC
 * 与进度驱动（无 SD 音乐时才回退到这里的 3 首模拟演示）。
 *   - 64 根放射光条 + 双层基环 + 高光环 + 中心脉动光球 + 播放符号；
 *   - 顶部曲名 / 序号 / 状态（三项均可配置，默认关闭不展示；歌名过长自动换行，
 *     最多 3 行），当前 / 下一句歌词，底部进度条与时间；
 *   - mrTrack 仅在无 SD 音乐的回退演示里作为起始曲目。
 *
 * 所有坐标按参考工程的 480×480 设计空间书写，通过 sc = size / 240 映射到
 * 320 逻辑画布；多个实例的音频平滑状态按 canvas + slot 隔离（WeakMap）。
 */
import { TAU } from '../_shared.js';

export const meta = {
  kind: 22,
  id: 'music-ring',
  uid: 'effects&MusicRing001',
  label: '音频律动频谱环',
  group: '特效',
  hint: 'SD 卡真实音乐 · 64 条放射频谱光条 + 歌词进度（无 SD 音乐时用模拟演示）',
};

export const DEFAULTS = {
  mrBright: 255,
  mrReact: 1.0,
  mrRadius: 0.160,
  mrLyricSize: 1.0,
  mrLyricColor: '#FFECA8',
  mrShowLyric: 1,
  mrMirror: 0,
  mrTrack: 0,
  mrShowTitle: 0,
  mrShowState: 0,
  mrShowCount: 0,
  mrLyricFx: 0,
  mrLyricGrad: 0,
  mrLyricColor2: '#FF8FB8',
};

export const CONTROLS = [
  { type: 'group', group: 'ringBase', label: '频谱环 · 基础' },
  { key: 'mrBright', label: '亮度', type: 'number', min: 40, max: 255, step: 1, group: 'ringBase' },
  { key: 'mrReact', label: '频谱响应', type: 'number', min: 0.4, max: 2, step: 0.05, group: 'ringBase' },
  { key: 'mrRadius', label: '基环半径', type: 'number', min: 0.135, max: 0.2, step: 0.005, group: 'ringBase' },
  { key: 'mrMirror', label: '元素内镜像', type: 'check', group: 'ringBase' },
  { type: 'group', group: 'ringHeader', label: '曲目信息 · 默认关闭不展示' },
  { key: 'mrShowTitle', label: '显示歌名（超长自动换行）', type: 'check', group: 'ringHeader' },
  { key: 'mrShowState', label: '显示播放状态（正在播放 / 已暂停）', type: 'check', group: 'ringHeader' },
  { key: 'mrShowCount', label: '显示当前播放 / 总数（01/03）', type: 'check', group: 'ringHeader' },
  { type: 'group', group: 'ringLyric', label: '歌词 · 演示曲目' },
  { key: 'mrShowLyric', label: '显示歌词', type: 'check', group: 'ringLyric' },
  {
    key: 'mrLyricFx',
    label: '歌词展示效果',
    type: 'select',
    options: [
      { value: 0, label: '通用' },
      { value: 1, label: '粒子消散 · IMU 联动' },
      { value: 2, label: '从顶部掉落' },
    ],
    group: 'ringLyric',
  },
  { key: 'mrLyricGrad', label: '歌词渐变颜色（主色 → 末端色）', type: 'check', group: 'ringLyric' },
  { key: 'mrLyricColor2', label: '歌词渐变末端色', type: 'color', fallback: '#FF8FB8', group: 'ringLyric' },
  { key: 'mrLyricSize', label: '歌词字号', type: 'number', min: 0.6, max: 2, step: 0.05, group: 'ringLyric' },
  { key: 'mrLyricColor', label: '歌词颜色（主色）', type: 'color', fallback: '#FFECA8', group: 'ringLyric' },
  {
    key: 'mrTrack',
    label: '演示曲目（无 SD 音乐时）',
    type: 'select',
    options: [
      { value: 0, label: '夜航鲸' },
      { value: 1, label: '薄荷汽水' },
      { value: 2, label: '星尘列车' },
    ],
    group: 'ringLyric',
  },
];

/** 与固件 music_ring.h 的 MR_CFG_* 索引一致：
 *  [bright, react, radius, lyricSize, lyricR, lyricG, lyricB, showLyric, mirror, track,
 *   showTitle, showState, showCount, lyricFx, lyricGrad, lyric2R, lyric2G, lyric2B]
 *  旧版 10 / 13 项配置仍兼容：缺省项按默认值（关闭 / 通用 / #FF8FB8）处理。 */
export const CFG_LEN = 18;

/* ------------------------------------------------------------------ */
/* 演示曲库（与参考网页 index.html 4012–4081 / ring 的 3 首歌单一致）      */
/* ------------------------------------------------------------------ */

export const MR_PLAYLIST = [
  {
    title: '夜航鲸',
    total: 214,
    lrc: [
      [0, '夜色把城市折成一片海'],
      [11, '霓虹在水面慢慢散开'],
      [21, '我听见鲸在楼宇之间歌唱'],
      [31, '每一次呼吸都染成深蓝'],
      [42, '你站在天台的边缘发呆'],
      [52, '风把星光吹成碎屑'],
      [62, '如果整座城市都入睡'],
      [72, '就让我替你守这一夜'],
      [85, '海浪在耳朵里涨潮'],
      [95, '灯光像鱼群穿过街道'],
      [105, '我们把名字写进泡泡'],
      [115, '让它一直漂到天亮'],
      [130, '夜色把城市折成一片海'],
      [140, '霓虹在水面慢慢散开'],
      [150, '我听见鲸在楼宇之间歌唱'],
      [160, '每一次呼吸都染成深蓝'],
      [172, '如果整座城市都入睡'],
      [182, '就让我替你守这一夜'],
    ],
  },
  {
    title: '薄荷汽水',
    total: 186,
    lrc: [
      [0, '把夏天拧开一瓶汽水'],
      [9, '气泡沿着吸管往上跑'],
      [18, '薄荷味的阳光洒在肩膀'],
      [27, '脚步踩出轻快的拍子'],
      [38, '冰块碰杯叮当作响'],
      [48, '我们不说太远的事情'],
      [58, '只说今天要去哪里'],
      [68, '风把笑声吹成一条河'],
      [80, '流过整条老街的午后'],
      [91, '把夏天拧开一瓶汽水'],
      [101, '气泡沿着吸管往上跑'],
      [112, '薄荷味的阳光洒在肩膀'],
      [123, '脚步踩出轻快的拍子'],
      [136, '冰块碰杯叮当作响'],
      [147, '我们不说太远的事情'],
      [158, '只说今天要去哪里'],
      [170, '风把笑声吹成一条河'],
    ],
  },
  {
    title: '星尘列车',
    total: 241,
    lrc: [
      [0, '列车驶出最后的站台'],
      [12, '隧道尽头是整片星海'],
      [24, '车窗映出我安静的脸'],
      [36, '像一颗尘埃在发光'],
      [49, '轨道穿过猎户的肩膀'],
      [61, '广播念着陌生的站名'],
      [73, '有人在车厢里轻轻哼唱'],
      [85, '把寂寞唱成了摇篮曲'],
      [99, '如果终点没有名字'],
      [111, '我们就一直坐下去'],
      [123, '让时间在窗外拉成线'],
      [135, '把夜空缝成一条围巾'],
      [150, '列车驶出最后的站台'],
      [162, '隧道尽头是整片星海'],
      [174, '车窗映出我安静的脸'],
      [186, '像一颗尘埃在发光'],
      [200, '如果终点没有名字'],
      [212, '我们就一直坐下去'],
    ],
  },
];

const BINS = 64;
const TRACK_COUNT = MR_PLAYLIST.length;
const CYCLE_TOTAL = MR_PLAYLIST.reduce((acc, item) => acc + item.total, 0);
const WARM_STEPS = 48;          // 1.6s @ 30Hz 预热，让首帧就有平滑后的频谱
const WARM_DT = 1 / 30;
const FONT_STACK = '"Noto Sans SC", "Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", sans-serif';

/* ------------------------------------------------------------------ */
/* 配置读取（缺失 / 非法值回退 DEFAULTS，并与 C++ 的夹取范围一致）          */
/* ------------------------------------------------------------------ */

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function parseHexColor(value, fallback) {
  const fb = fallback || [255, 236, 168];
  if (typeof value !== 'string') return fb.slice();
  let s = value.trim().replace(/^#/, '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return fb.slice();
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function readNumber(el, key, lo, hi, def, integer = false) {
  const raw = el ? el[key] : undefined;
  let value = (raw === undefined || raw === null || raw === '') ? def : Number(raw);
  if (!Number.isFinite(value)) value = def;
  value = clamp(value, lo, hi);
  return integer ? Math.round(value) : value;
}

function configOf(el) {
  const color = parseHexColor(el ? el.mrLyricColor : undefined, parseHexColor(DEFAULTS.mrLyricColor));
  const color2 = parseHexColor(el ? el.mrLyricColor2 : undefined, parseHexColor(DEFAULTS.mrLyricColor2));
  return {
    bright: readNumber(el, 'mrBright', 40, 255, DEFAULTS.mrBright),
    react: readNumber(el, 'mrReact', 0.4, 2, DEFAULTS.mrReact),
    radius: readNumber(el, 'mrRadius', 0.135, 0.2, DEFAULTS.mrRadius),
    lyricSize: readNumber(el, 'mrLyricSize', 0.6, 2, DEFAULTS.mrLyricSize),
    lyricR: color[0],
    lyricG: color[1],
    lyricB: color[2],
    showLyric: readNumber(el, 'mrShowLyric', 0, 1, DEFAULTS.mrShowLyric, true),
    mirror: readNumber(el, 'mrMirror', 0, 1, DEFAULTS.mrMirror, true),
    track: readNumber(el, 'mrTrack', 0, TRACK_COUNT - 1, DEFAULTS.mrTrack, true),
    showTitle: readNumber(el, 'mrShowTitle', 0, 1, DEFAULTS.mrShowTitle, true),
    showState: readNumber(el, 'mrShowState', 0, 1, DEFAULTS.mrShowState, true),
    showCount: readNumber(el, 'mrShowCount', 0, 1, DEFAULTS.mrShowCount, true),
    lyricFx: readNumber(el, 'mrLyricFx', 0, 2, DEFAULTS.mrLyricFx, true),
    lyricGrad: readNumber(el, 'mrLyricGrad', 0, 1, DEFAULTS.mrLyricGrad, true),
    lyric2R: color2[0],
    lyric2G: color2[1],
    lyric2B: color2[2],
  };
}

export function configValues(el) {
  const c = configOf(el);
  return [c.bright, c.react, c.radius, c.lyricSize, c.lyricR, c.lyricG, c.lyricB, c.showLyric, c.mirror, c.track,
    c.showTitle, c.showState, c.showCount,
    c.lyricFx, c.lyricGrad, c.lyric2R, c.lyric2G, c.lyric2B];
}

/* ------------------------------------------------------------------ */
/* 时间轴：按 tt*sp + phase 在 641s 的 3 首演示曲目循环中推演              */
/* ------------------------------------------------------------------ */

function trackAt(time, startIdx) {
  let cyc = time % CYCLE_TOTAL;
  if (cyc < 0) cyc += CYCLE_TOTAL;
  let pos = cyc;
  for (let k = 0; k < TRACK_COUNT; k += 1) {
    const ti = (startIdx + k) % TRACK_COUNT;
    const total = MR_PLAYLIST[ti].total;
    if (pos < total) return { ti, pos };
    pos -= total;
  }
  const last = (startIdx + TRACK_COUNT - 1) % TRACK_COUNT;
  return { ti: last, pos: Math.max(0, MR_PLAYLIST[last].total - 0.001) };
}

function seekLyric(ti, pos) {
  const lrc = MR_PLAYLIST[ti].lrc;
  let cur = '';
  let next = '';
  let age = 0;
  let phase = 0;
  let idx = -1;
  for (let i = 0; i < lrc.length; i += 1) {
    if (lrc[i][0] <= pos) {
      cur = lrc[i][1];
      next = (i + 1 < lrc.length) ? lrc[i + 1][1] : '';
      idx = i;
    } else {
      break;
    }
  }
  if (idx >= 0) {
    const start = lrc[idx][0];
    const end = (idx + 1 < lrc.length) ? lrc[idx + 1][0] : MR_PLAYLIST[ti].total;
    age = Math.max(0, pos - start);
    phase = end > start ? clamp((pos - start) / (end - start), 0, 1) : 0;
  }
  return { cur, next, age, phase };
}

/* ------------------------------------------------------------------ */
/* 程序化模拟音频 + 平滑状态（参考网页 mpMockAudio / mpUpdate）            */
/* ------------------------------------------------------------------ */

function makeState() {
  return {
    spec: new Float32Array(BINS),
    tgt: new Float32Array(BINS),
    level: 0,
    levelRaw: 0,
    avg: 0,
    pulse: 0,
    beatCd: 0,
    time: 0,
    startIdx: -1,
    ready: false,
  };
}

const CANVAS_STATES = new WeakMap();   // canvas -> Map(slotKey -> state)
const FALLBACK_STATES = new Map();     // mock ctx / 非对象宿主兜底

function stateFor(ctx, slot) {
  const host = ctx && (ctx.canvas || ctx);
  let bucket;
  if (host && (typeof host === 'object' || typeof host === 'function')) {
    bucket = CANVAS_STATES.get(host);
    if (!bucket) {
      bucket = new Map();
      CANVAS_STATES.set(host, bucket);
    }
  } else {
    bucket = FALLBACK_STATES;
  }
  const key = String(slot === undefined || slot === null ? 0 : slot);
  let st = bucket.get(key);
  if (!st) {
    st = makeState();
    bucket.set(key, st);
  }
  return st;
}

/** 参考网页 mpMockAudio：120BPM 底鼓 / 贝斯 / 和弦垫 / 旋律峰 / hi-hat → 64 段目标频谱。 */
function mockSpectrum(st, bt) {
  const kick = Math.exp(-((bt * 2) % 1) * 7.5);
  const hat = Math.exp(-((bt * 8) % 1) * 14);
  const snare = Math.exp(-((bt * 1) % 1) * 11);
  const melPos = 20 + 15 * Math.sin(bt * 0.37 + 1.1) + 5 * Math.sin(bt * 0.13);
  const melEnv = 0.55 + 0.45 * Math.sin(bt * 2.4 + 0.7);
  const chord = 0.5 + 0.5 * Math.sin(bt * 0.21 + 0.4);
  for (let b = 0; b < BINS; b += 1) {
    const lo = Math.max(0, 1 - b / 14);
    const mid = Math.exp(-((b - 27) * (b - 27)) / 98) * (0.50 + 0.50 * chord);
    const top = Math.max(0, (b - 36) / 28);
    const mel = Math.exp(-((b - melPos) * (b - melPos)) / 13) * melEnv;
    const body = 0.16 + 0.10 * Math.sin(bt * 0.9 + b * 0.35);
    let v = 0.62 * kick * lo + 0.34 * snare * lo * 0.55 + 0.52 * mid +
            0.40 * mel + 0.22 * hat * top + body;
    st.tgt[b] = v < 0 ? 0 : (v > 1 ? 1 : v);
  }
  const lv = 0.52 * kick + 0.30 * melEnv + 0.12 * hat + 0.20 * chord;
  st.levelRaw = lv > 1 ? 1 : lv;
}

/** 参考网页 mpUpdate 的一步：快起慢落 + 节拍脉冲。 */
function simulateStep(st, bt, dt) {
  mockSpectrum(st, bt);
  const ea = 1 - Math.exp(-dt / 0.045);
  const ed = 1 - Math.exp(-dt / 0.26);
  for (let i = 0; i < BINS; i += 1) {
    const d = st.tgt[i] - st.spec[i];
    st.spec[i] += d * (d > 0 ? ea : ed);
  }
  st.level += (st.levelRaw - st.level) * (1 - Math.exp(-dt / 0.05));
  st.avg += (st.level - st.avg) * dt * 0.8;
  if (st.level > st.avg * 1.30 + 0.015 && st.beatCd <= 0) {
    st.pulse = 1;
    st.beatCd = 0.16;
  }
  if (st.beatCd > 0) st.beatCd -= dt;
  st.pulse -= st.pulse * dt * 3.4;
  if (st.pulse < 0) st.pulse = 0;
}

function warmAudio(st, time, startIdx) {
  st.spec.fill(0);
  st.tgt.fill(0);
  st.level = 0;
  st.levelRaw = 0;
  st.avg = 0;
  st.pulse = 0;
  st.beatCd = 0;
  for (let i = 1; i <= WARM_STEPS; i += 1) {
    const ts = time - (WARM_STEPS - i) * WARM_DT;
    const at = trackAt(ts, startIdx);
    simulateStep(st, at.pos, WARM_DT);
  }
  st.time = time;
  st.startIdx = startIdx;
  st.ready = true;
}

function updateAudio(st, time, startIdx) {
  const delta = time - st.time;
  if (!st.ready || st.startIdx !== startIdx || delta < 0 || delta > 0.25) {
    warmAudio(st, time, startIdx);
    return;
  }
  if (delta > 0.0002) {
    const at = trackAt(time, startIdx);
    simulateStep(st, at.pos, Math.min(delta, 0.1));
    st.time = time;
  }
}

/* ------------------------------------------------------------------ */
/* 颜色 / 文字工具                                                       */
/* ------------------------------------------------------------------ */

/** 参考网页 mpHSV：h 0..6，s/v 0..1 → [r,g,b] 0..1。 */
function hsv2rgb(h, s, v) {
  h -= 6 * Math.floor(h / 6);
  const i = Math.floor(h);
  const f = h - i;
  const p = v * (1 - s);
  const q = v * (1 - s * f);
  const t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

function mmss(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${m}:${rest < 10 ? '0' : ''}${rest}`;
}

function two(n) {
  return n < 10 ? `0${n}` : `${n}`;
}

/* ------------------------------------------------------------------ */
/* 场景绘制（480 设计坐标）                                               */
/* ------------------------------------------------------------------ */

function drawScene(ctx, env) {
  const { cfg, st, time, at, bright } = env;
  const col = (r, g, b, a = 1) => {
    const rr = Math.max(0, Math.min(255, Math.round(r * bright)));
    const gg = Math.max(0, Math.min(255, Math.round(g * bright)));
    const bb = Math.max(0, Math.min(255, Math.round(b * bright)));
    return `rgba(${rr},${gg},${bb},${Math.round(clamp01(a) * 1000) / 1000})`;
  };

  const t = time;
  const pulse = clamp01(st.pulse);
  const level = clamp01(st.level);
  // 没有 IMU 的预览里用与固件合成摆动同频的轻摆，给环一点悬浮的「呼吸」。
  const roll = 0.12 * Math.sin(t * 0.23 + 1.0);
  const pitch = 0.10 * Math.sin(t * 0.37);
  const cx = 240 + Math.sin(t * 0.37 + 1.3) * 2.88 + Math.sin(roll) * 24;
  const cy = 211.2 + Math.sin(t * 0.55) * 3.84 + Math.sin(pitch) * 24;
  const r0 = cfg.radius * 480;
  const sy = 1 - 0.16 * Math.abs(Math.sin(roll));
  const step = TAU / BINS;
  const rot = t * 0.10;
  const hw = 2.4 + r0 * 0.010;
  const maxlen = r0 * 0.80;
  const react = cfg.react;

  /* ---------- 1. 中心光球（参考 mpDrawCore 的径向衰减公式） ---------- */
  const coreR = r0 * 0.42 * (0.94 + 0.10 * pulse + 0.06 * level);
  const coreGain = 0.20 + 0.55 * level + 0.55 * pulse;
  const cr0 = 70 + 110 * pulse;
  const cg0 = 190 + 45 * pulse;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // 外层柔光
  let grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 2.1);
  grad.addColorStop(0, col(cr0, cg0, 255, 0.15 + 0.26 * coreGain));
  grad.addColorStop(0.42, col(50, 140, 235, 0.06 + 0.12 * coreGain));
  grad.addColorStop(1, col(30, 80, 180, 0));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR * 2.1, 0, TAU);
  ctx.fill();
  // 球体：按参考公式在若干归一化半径上取样，给出由白热青到深蓝的渐变
  grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  const coreStops = [0, 0.16, 0.3, 0.42, 0.56, 0.7, 0.84, 0.94, 1];
  for (let k = 0; k < coreStops.length; k += 1) {
    const d = coreStops[k];
    const tt = 1 - d;
    const f = tt * tt * (0.55 + 0.45 * tt);
    const hot = d < 0.42 ? (1 - d / 0.42) * 0.55 : 0;
    const rr = (cr0 * f + 150 * hot) * coreGain;
    const gg = (cg0 * f + 170 * hot) * coreGain;
    const bb = (255 * f + 190 * hot) * coreGain;
    grad.addColorStop(d, col(rr, gg, bb, d >= 0.999 ? 0 : 1));
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, coreR, 0, TAU);
  ctx.fill();
  // 核心外圈的一圈高光（随节拍呼吸）
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, sy);
  ctx.strokeStyle = col(130, 225, 255, 0.10 + 0.36 * pulse + 0.08 * level);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, coreR * 1.16, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  /* ---------- 2. 基环：两层极淡的环把光条串成悬浮的「镯子」 ---------- */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(cx, cy);
  ctx.scale(1, sy);
  const ringStroke = (radius, width, r, g, b, a) => {
    ctx.strokeStyle = col(r, g, b, a);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.stroke();
  };
  ringStroke(r0, hw * 2.2, 42, 92, 130, 0.10 + 0.14 * level);       // 外侧柔晕
  ringStroke(r0, 2.0, 78, 132, 168, 0.44 + 0.30 * level);           // 主基环
  ringStroke(r0 * 0.955, 0.9, 60, 110, 148, 0.28 + 0.16 * level);   // 第二层极淡基环
  ctx.restore();

  /* ---------- 3. 64 根放射光条（长度随频谱 × mrReact） ---------- */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < BINS; i += 1) {
    const m = Math.min(st.spec[i] * react, 1.2);
    const mc = Math.min(m, 1);
    const len = 1.6 + maxlen * m;
    const ang = -Math.PI / 2 + rot + i * step;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const ax = cx + ca * r0;
    const ay = cy + sa * r0 * sy;
    const bx = cx + ca * (r0 + len);
    const by = cy + sa * (r0 + len) * sy;
    const rgb = hsv2rgb((i * 360 / BINS + t * 16) / 60, 0.86, 0.58 + 0.42 * mc);
    const cr = rgb[0] * 255;
    const cg = rgb[1] * 255;
    const cb = rgb[2] * 255;
    const gain = 0.55 + 0.55 * mc;

    // 柔光：宽胶囊（加色叠加），内端略暗
    ctx.lineWidth = hw * 4.8;
    ctx.strokeStyle = col(cr, cg, cb, 0.06 + 0.10 * mc);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // 主体：内端压暗 → 外端亮
    const gr = ctx.createLinearGradient(ax, ay, bx, by);
    gr.addColorStop(0, col(cr, cg, cb, 0.26 * gain));
    gr.addColorStop(0.48, col(cr, cg, cb, 0.72 * gain));
    gr.addColorStop(1, col(cr, cg, cb, gain));
    ctx.lineWidth = hw * 2;
    ctx.strokeStyle = gr;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // 外半段的一根亮芯，模拟参考里外端 1.35× 增亮
    const hx = ax + (bx - ax) * 0.5;
    const hy = ay + (by - ay) * 0.5;
    ctx.lineWidth = hw * 0.72;
    ctx.strokeStyle = col(cr + (255 - cr) * 0.3, cg + (255 - cg) * 0.3, cb + (255 - cb) * 0.3, 0.16 + 0.34 * mc);
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // 末端高光珠
    const wmix = 0.30 + 0.45 * mc;
    ctx.fillStyle = col(cr + (255 - cr) * wmix, cg + (255 - cg) * wmix, cb + (255 - cb) * wmix, 0.45 + 0.50 * mc);
    ctx.beginPath();
    ctx.arc(bx, by, hw * 0.85, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  /* ---------- 4. 高光环：基环上两段镜面高光 + 一圈细亮边 ---------- */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(cx, cy);
  ctx.scale(1, sy);
  const specArc = (a0, a1, width, alpha) => {
    ctx.strokeStyle = col(178, 236, 255, alpha);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, r0 + 0.8, a0, a1);
    ctx.stroke();
  };
  specArc(-Math.PI * 0.92, -Math.PI * 0.58, 1.7, 0.16 + 0.22 * pulse + 0.10 * level);
  specArc(0.22, 0.62, 1.7, 0.12 + 0.18 * pulse);
  ctx.strokeStyle = col(120, 200, 240, 0.10 + 0.16 * pulse);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, r0 + 1.2, 0, TAU);
  ctx.stroke();
  ctx.restore();

  /* ---------- 5. 播放 / 暂停符号（默认自动播放 → 暂停双竖条） ---------- */
  const playing = true;
  const iconW = Math.max(9, 480 * 0.030);
  const iconH = iconW * 1.20;
  const iconGain = 0.60 + 0.40 * pulse;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = col(235, 250, 255, iconGain);
  if (playing) {
    const bw = iconW * 0.26;
    const gap = iconW * 0.24;
    ctx.strokeStyle = col(235, 250, 255, iconGain);
    ctx.lineCap = 'round';
    ctx.lineWidth = bw;
    for (let s = -1; s <= 1; s += 2) {
      const bx = cx + s * (gap * 0.5 + bw * 0.5);
      ctx.beginPath();
      ctx.moveTo(bx, cy - iconH * 0.5 + bw * 0.5);
      ctx.lineTo(bx, cy + iconH * 0.5 - bw * 0.5);
      ctx.stroke();
    }
  } else {
    // 备用：暂停状态下显示右向播放三角（视觉模拟版始终自动播放，不会走到这里）。
    ctx.beginPath();
    ctx.moveTo(cx - iconW * 0.3, cy - iconH * 0.5);
    ctx.lineTo(cx + iconW * 0.46, cy);
    ctx.lineTo(cx - iconW * 0.3, cy + iconH * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  /* ---------- 6. 文字：曲名 / 序号 / 状态 / 歌词 / 时间 ---------- */
  const setFont = (px, weight) => {
    ctx.font = `${weight} ${Math.max(1, px).toFixed(2)}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  };
  /** 适配宽度：先等比缩小字号，过小则截断并加省略号。 */
  const fitLine = (text, basePx, maxWidth, weight) => {
    setFont(basePx, weight);
    let width = ctx.measureText(text).width || 0;
    if (width <= maxWidth || width <= 0) return { text, px: basePx };
    let px = basePx * maxWidth / width;
    if (px >= basePx * 0.66) return { text, px };
    px = basePx * 0.66;
    setFont(px, weight);
    let out = text;
    while (out.length > 1 && (ctx.measureText(`${out}…`).width || 0) > maxWidth) out = out.slice(0, -1);
    return { text: `${out}…`, px };
  };
  const drawLine = (text, ytop, basePx, maxWidth, weight, r, g, b, alpha) => {
    const fit = fitLine(text, basePx, maxWidth, weight);
    setFont(fit.px, weight);
    ctx.fillStyle = col(r, g, b, alpha);
    ctx.fillText(fit.text, 240, ytop + fit.px * 0.5);
    return fit;
  };

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  /* 顶部：歌名（超长换行，最多 3 行）、播放状态、当前曲目 / 总数。
     三项都由 mrShowTitle / mrShowState / mrShowCount 独立开关，默认关闭。 */
  const titleTop = 480 * 0.040;
  const titleMaxW = 480 * 0.90;
  /** 按实际字宽换行：中文逐字、英文按单词；超过 maxLines 时末行加省略号。 */
  const wrapTitle = (text, basePx, maxWidth, weight, maxLines = 3) => {
    setFont(basePx, weight);
    const raw = String(text || '').replace(/\s+/g, ' ').trim();
    if (!raw) return { lines: [], px: basePx };
    const units = [];
    let word = '';
    for (const ch of Array.from(raw)) {
      if (/[A-Za-z0-9]/.test(ch)) { word += ch; continue; }
      if (word) { units.push(word); word = ''; }
      if (ch === ' ') {
        if (units.length && units[units.length - 1] !== ' ') units.push(' ');
      } else {
        units.push(ch);
      }
    }
    if (word) units.push(word);
    const all = [];
    let line = '';
    for (const unit of units) {
      if (unit === ' ') { if (line) line += ' '; continue; }
      const candidate = line + unit;
      if (!line || (ctx.measureText(candidate).width || 0) <= maxWidth) {
        line = candidate;
      } else {
        all.push(line.trimEnd());
        line = unit;
      }
    }
    if (line.trim()) all.push(line.trimEnd());
    const lines = all.slice(0, maxLines);
    if (all.length > maxLines && lines.length) {
      let chars = Array.from(lines[lines.length - 1]);
      while (chars.length > 1 && (ctx.measureText(`${chars.join('')}…`).width || 0) > maxWidth) chars.pop();
      lines[lines.length - 1] = `${chars.join('')}…`;
    }
    return { lines, px: basePx };
  };
  let metaTop = titleTop;
  if (cfg.showTitle) {
    const titleWrap = wrapTitle(MR_PLAYLIST[at.ti].title, 16, titleMaxW, '600', 3);
    const lineStep = 16 * 1.18;
    titleWrap.lines.forEach((lineText, i) => {
      const fit = fitLine(lineText, 16, titleMaxW, '600');
      setFont(fit.px, '600');
      ctx.fillStyle = col(220, 236, 248, 0.92);
      ctx.fillText(fit.text, 240, titleTop + i * lineStep + fit.px * 0.5);
    });
    if (titleWrap.lines.length) {
      metaTop = titleTop + (titleWrap.lines.length - 1) * lineStep + 16 + 480 * 0.006;
    }
  }
  const metaParts = [];
  if (cfg.showCount) metaParts.push(`${two(at.ti + 1)}/${two(TRACK_COUNT)}`);
  if (cfg.showState) metaParts.push('正在播放');
  if (metaParts.length) {
    drawLine(metaParts.join('  '), metaTop, 16, titleMaxW, '500', 118, 168, 190, 0.85);
  }

  // 歌词：当前句居中高亮，下一句 0.66× 字号 / 0.38 透明度。
  // mrLyricFx：0 通用 / 1 粒子消散（IMU 联动）/ 2 从顶部掉落；
  // mrLyricGrad + mrLyricColor2 控制当前 / 下一句的横向渐变颜色。
  if (cfg.showLyric) {
    const { cur, next, age, phase } = seekLyric(at.ti, at.pos);
    if (cur) {
      const maxWidth = 480 * 0.92;
      const basePx = 16 * cfg.lyricSize;
      const fitCur = fitLine(cur, basePx, maxWidth, '600');
      const cyLyric = 480 * 0.765;
      const top = cyLyric - fitCur.px * 0.5;
      const hash01 = (n) => {
        let x = (Math.imul(n, 747796405) + 2891336453) >>> 0;
        x = Math.imul(((x >>> ((x >>> 28) + 4)) ^ x) >>> 0, 277803737) >>> 0;
        x = ((x >>> 22) ^ x) >>> 0;
        return (x & 0xFFFFFF) / 16777216;
      };
      const easeOutBounce = (x) => {
        const n1 = 7.5625;
        const d1 = 2.75;
        if (x < 1 / d1) return n1 * x * x;
        if (x < 2 / d1) { x -= 1.5 / d1; return n1 * x * x + 0.75; }
        if (x < 2.5 / d1) { x -= 2.25 / d1; return n1 * x * x + 0.9375; }
        x -= 2.625 / d1;
        return n1 * x * x + 0.984375;
      };
      const lyricRgb = (t) => [
        cfg.lyricR + (cfg.lyric2R - cfg.lyricR) * (cfg.lyricGrad ? t : 0),
        cfg.lyricG + (cfg.lyric2G - cfg.lyricG) * (cfg.lyricGrad ? t : 0),
        cfg.lyricB + (cfg.lyric2B - cfg.lyricB) * (cfg.lyricGrad ? t : 0),
      ];
      const lyricFill = (width, alpha) => {
        if (!cfg.lyricGrad) return col(cfg.lyricR, cfg.lyricG, cfg.lyricB, alpha);
        const g = ctx.createLinearGradient(240 - width * 0.5, 0, 240 + width * 0.5, 0);
        g.addColorStop(0, col(cfg.lyricR, cfg.lyricG, cfg.lyricB, alpha));
        g.addColorStop(1, col(cfg.lyric2R, cfg.lyric2G, cfg.lyric2B, alpha));
        return g;
      };
      setFont(fitCur.px, '600');
      const curText = fitCur.text;
      const curW = ctx.measureText(curText).width || 0;
      const curChars = Array.from(curText);
      const charXs = [];
      let prefixW = 0;
      for (const ch of curChars) {
        const cw = ctx.measureText(ch).width || 0;
        charXs.push(240 - curW * 0.5 + prefixW + cw * 0.5);
        prefixW += cw;
      }
      if (cfg.lyricFx === 0) {
        ctx.fillStyle = lyricFill(curW, 1);
        ctx.fillText(curText, 240, top + fitCur.px * 0.5);
      } else if (cfg.lyricFx === 2) {
        // 从顶部逐字掉落：带回弹归位；下一句保持静态预览。
        const dropFrom = -(top + fitCur.px + 16);
        ctx.save();
        ctx.fillStyle = lyricFill(curW, 1);
        for (let i = 0; i < curChars.length; i += 1) {
          const u = clamp((age - i * 0.035) / 0.62, 0, 1);
          const dy = dropFrom * (1 - easeOutBounce(u));
          ctx.fillText(curChars[i], charXs[i], top + fitCur.px * 0.5 + dy);
        }
        ctx.restore();
      } else {
        // 粒子消散：逐字错峰淡出并上浮；粒子从整行飘出，随 IMU roll / pitch 牵引。
        ctx.save();
        ctx.fillStyle = lyricFill(curW, 1);
        for (let i = 0; i < curChars.length; i += 1) {
          const h = hash01(i * 13 + 5);
          const local = clamp((phase - (0.56 + 0.12 * h)) / 0.25, 0, 1);
          const a = 1 - local;
          if (a <= 0.01) continue;
          ctx.globalAlpha = a;
          ctx.fillText(
            curChars[i],
            charXs[i] + Math.sin(roll) * 6 * local,
            top + fitCur.px * 0.5 - fitCur.px * 0.55 * local
          );
        }
        ctx.restore();
        const nParticles = curChars.length < 3 ? 14 : 24;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < nParticles; k += 1) {
          const h1 = hash01(k * 17 + 3);
          const h2 = hash01(k * 29 + 7);
          const h3 = hash01(k * 43 + 11);
          const birth = 0.56 + 0.28 * h1;
          const u = (phase - birth) / 0.30;
          if (u <= 0 || u >= 1) continue;
          let fx = (k + 0.5) / nParticles + (h2 - 0.5) * 0.4 / nParticles;
          fx = clamp(fx, 0, 1);
          const x0 = 240 - curW * 0.5 + fx * curW;
          const y0 = top + (0.22 + 0.58 * h3) * fitCur.px;
          const dx = ((h2 - 0.5) * 28 + Math.sin(roll) * 90) * u + Math.sin(u * 6.5 + k) * 3 * u;
          const dy = -(10 + 28 * h3 + Math.abs(pitch) * 34) * u;
          const rgb = lyricRgb(fx);
          const alpha = (1 - u) * 0.92;
          ctx.fillStyle = col(rgb[0], rgb[1], rgb[2], alpha);
          ctx.beginPath();
          ctx.arc(x0 + dx, y0 + dy, Math.max(0.9, (1.1 + 1.6 * h1) * (fitCur.px / 16)), 0, TAU);
          ctx.fill();
          if (h1 > 0.58 && u < 0.72) {
            ctx.fillStyle = col(rgb[0], rgb[1], rgb[2], alpha * 0.5);
            ctx.beginPath();
            ctx.arc(x0 + dx + Math.sin(k) * 3, y0 + dy + 3, 0.9, 0, TAU);
            ctx.fill();
          }
        }
        ctx.restore();
      }
      if (next) {
        const nextTop = top + fitCur.px + 6;
        const fitNext = fitLine(next, fitCur.px * 0.66, maxWidth, '500');
        setFont(fitNext.px, '500');
        const nw = ctx.measureText(fitNext.text).width || 0;
        ctx.fillStyle = lyricFill(nw, 0.38);
        ctx.fillText(fitNext.text, 240, nextTop + fitNext.px * 0.5);
      }
    }
  }

  // 底部：进度条 + 时间
  const total = MR_PLAYLIST[at.ti].total;
  const p = clamp(at.pos / total, 0, 1);
  const px0 = 480 * 0.12;
  const px1 = 480 * 0.88;
  const py = 480 * 0.900;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = col(26, 44, 56, 1);
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(px0, py);
  ctx.lineTo(px1, py);
  ctx.stroke();
  if (p > 0.004) {
    ctx.strokeStyle = col(64, 214, 255, 0.95);
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(px0, py);
    ctx.lineTo(px0 + (px1 - px0) * p, py);
    ctx.stroke();
    ctx.fillStyle = col(210, 250, 255, 0.95);
    ctx.beginPath();
    ctx.arc(px0 + (px1 - px0) * p, py, 3.1, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  drawLine(`${mmss(at.pos)} / ${mmss(total)}`, 480 * 0.929, 16, 480 * 0.90, '500', 126, 158, 176, 0.80);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 对外 draw                                                          */
/* ------------------------------------------------------------------ */

export function draw(ctx, options = {}) {
  if (!ctx || typeof ctx.save !== 'function') return;
  const opt = options || {};
  const x = Number.isFinite(opt.x) ? opt.x : 160;
  const y = Number.isFinite(opt.y) ? opt.y : 160;
  let size = Number(opt.size);
  if (!Number.isFinite(size) || size <= 0) size = 160;
  const tt = Number.isFinite(opt.tt) ? opt.tt : 0;
  const sp = Number.isFinite(opt.sp) ? opt.sp : 1;
  const phase = Number.isFinite(opt.phase) ? opt.phase : 0;
  const time = tt * sp + phase;
  const alpha = Number.isFinite(opt.alpha) ? clamp01(opt.alpha) : 1;
  if (alpha <= 0.001) return;

  const cfg = configOf(opt.el);
  const slot = opt.slot === undefined || opt.slot === null ? 0 : opt.slot;
  const st = stateFor(ctx, slot);
  updateAudio(st, time, cfg.track);
  const at = trackAt(time, cfg.track);
  const sc = size / 240;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  ctx.translate(-240, -240);
  if (cfg.mirror) {
    ctx.translate(480, 0);
    ctx.scale(-1, 1);
  }
  ctx.beginPath();
  ctx.rect(0, 0, 480, 480);
  ctx.clip();
  ctx.globalAlpha = alpha;
  drawScene(ctx, { cfg, st, time, at, bright: cfg.bright / 255 });
  ctx.restore();
}
