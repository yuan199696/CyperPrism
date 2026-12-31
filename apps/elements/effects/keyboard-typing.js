/**
 * 特效 · 键盘打字（keyboard-typing / kind 25）
 *
 * 480×480 设计空间的深色「全息打字机 / live typing」：深海军蓝渐变 + 青/紫/洋红
 * 柔光 + 透视射线/点阵/浮尘 + 暗角；中间亚克力玻璃面板带细亮边、顶部 LIVE TYPING
 * 状态栏（输入指示灯 + 当前淡入淡出/音效名）、底部输入提示；正文按 measureText
 * 自动换行（中英混排、单词整体换行）、自动行高 1.44×字号、最近 N 行平滑上滚、
 * 逐字淡入 + 末尾闪烁光标。kbBackdrop=0 只保留文字/粒子/光标（上方透明可叠加）。
 * kbMirror=1 用设计坐标镜像整幅画面。
 *
 * 淡入淡出 4 种风格（kbFade，同为逐字入场 + 闲置整体淡出的轻/重版本）：
 *   0 柔和：透明度 + 上浮 + 轻微模糊；1 粒子：离屏字形 mask 取样，粒子从原位
 *   向上/旋涡散开（每字 4–60 点，总量硬上限 800，mask 按字+字号缓存，无 DOM 时
 *   程序化采样）；2 余烬：文字变暖变亮上浮，火星/细亮点向上飘散；3 故障：RGB
 *   错位 + 逐字闪烁消失 + 水平切片抖动 + 故障条。闲置公式：
 *   clamp((time - lastInput - kbLife) / kbFadeDur, 0, 1)。淡完清空，kbDemo=1 时
 *   短暂停顿后恢复自动演示。演示逐字 ~75–135ms/字，中英短句循环，全程无声。
 *
 * 真实键盘（网页）：
 *   - window keydown capture：仅当某键盘元素最近 1.5s 内 draw 过、且事件目标/
 *     activeElement 不是文本类控件时生效。字符（含空格/B/N/S）、Enter、Backspace
 *     被处理并 preventDefault + stopImmediatePropagation；Tab、方向键、Esc、F 键
 *     与带 Ctrl/Meta/Alt 的组合一律放行（未处理按键不拦截）。
 *   - 点击画布（pointerdown capture，不阻止默认拖拽/选择）把该槽绑定到隐藏
 *     textarea 并 focus：原生事件负责中文 IME（composition 预览/下划线、提交）、
 *     粘贴、Enter、Backspace；失焦后回到直接键盘模式。真实浏览器里 pointerdown
 *     的默认动作会夺走焦点，pointerup（未拖动）时再补一次 focus。
 *   - 状态按 canvas+slot 用 WeakMap 隔离；输入进入最近绘制/点击的槽；演示各槽独立。
 *   - 文本上限 200 码点（裁掉最旧），BRIDGE 发送最后 128 码点（保留 \n）。
 *
 * 音效（仅网页，WebAudio 纯合成，懒创建 AudioContext、master gain=kbVolume/100、
 * 最多 8 个并发声部，无 AudioContext 静默）：1 机械键盘 / 2 打字机 / 3 气泡轻敲 /
 * 4 电子按键 / 5 木鱼；0 与 kbVolume=0 静音。只有用户输入（直接键/IME/粘贴/
 * Backspace）触发，自动演示不发声。
 *
 * 设备 bridge：live 文本变化时 45ms 防抖，POST 到 localStorage
 * 'cyberprism.device.url' + '/api/typing'（{text}，最后 128 码点），AbortController
 * 900ms 超时；任何失败静默。淡完清空发 {text:''}；演示不发。
 *
 * 调试（非合同导出）：window.__cyberprismKeyboardTypingV1.{debugState(canvas,slot),
 * debugPeek(canvas,slot),debugLast()}；隐藏 textarea 的 id 为
 * 'cyberprism-typing-input'，带 data-cyberprism-typing-input="1"。
 */

export const meta = {
  kind: 25,
  id: 'keyboard-typing',
  uid: 'effects&KeyboardTyping001',
  label: '键盘打字',
  group: '特效',
  hint: '实时键盘输入 · 字号/配色/粒子消散 · 5 种打字音效',
};

export const DEFAULTS = {
  kbSize: 34,
  kbColor: '#EAF6FF',
  kbAccent: '#42F5FF',
  kbFade: 0,
  kbFadeDur: 1.4,
  kbLife: 7.0,
  kbGlow: 55,
  kbSound: 1,
  kbVolume: 55,
  kbBackdrop: 1,
  kbMirror: 0,
  kbDemo: 1,
};

export const CONTROLS = [
  { type: 'group', group: 'typingText', label: '文字 · 字号 · 配色' },
  { key: 'kbSize', label: '字号', type: 'number', min: 16, max: 72, step: 1, group: 'typingText' },
  { key: 'kbColor', label: '文字颜色', type: 'color', fallback: '#EAF6FF', group: 'typingText' },
  { key: 'kbAccent', label: '光晕 / 粒子色', type: 'color', fallback: '#42F5FF', group: 'typingText' },
  { key: 'kbGlow', label: '发光强度', type: 'number', min: 0, max: 100, step: 1, group: 'typingText' },
  { type: 'group', group: 'typingFade', label: '淡入淡出 · 停留' },
  {
    key: 'kbFade', label: '淡入淡出', type: 'select', group: 'typingFade',
    options: [
      { value: 0, label: '柔和淡入淡出' },
      { value: 1, label: '粒子消散' },
      { value: 2, label: '余烬上浮' },
      { value: 3, label: '故障溶解' },
    ],
  },
  { key: 'kbFadeDur', label: '淡入淡出时长', type: 'number', min: 0.3, max: 3.0, step: 0.05, group: 'typingFade' },
  {
    key: 'kbLife', label: '文字停留', type: 'number', min: 2, max: 20, step: 0.5, group: 'typingFade',
    help: '停止打字后停留多久开始淡出；期间继续输入会恢复',
  },
  { key: 'kbDemo', label: '待机自动演示', type: 'check', group: 'typingFade' },
  { type: 'group', group: 'typingSound', label: '打字音效' },
  {
    key: 'kbSound', label: '打字音效', type: 'select', group: 'typingSound',
    options: [
      { value: 0, label: '关闭' },
      { value: 1, label: '机械键盘' },
      { value: 2, label: '打字机' },
      { value: 3, label: '气泡轻敲' },
      { value: 4, label: '电子按键' },
      { value: 5, label: '木鱼' },
    ],
  },
  { key: 'kbVolume', label: '音量', type: 'number', min: 0, max: 100, step: 1, group: 'typingSound' },
  { type: 'group', group: 'typingMood', label: '画面 · 氛围' },
  { key: 'kbBackdrop', label: '深色背景', type: 'check', group: 'typingMood' },
  {
    key: 'kbMirror', label: '元素内镜像', type: 'check', group: 'typingMood',
    help: '设备已有全局镜像；这是额外的元素内翻转',
  },
];

/** CSV 16 项：size,colorR,colorG,colorB,accentR,accentG,accentB,fade,fadeDur,life,glow,sound,volume,backdrop,mirror,demo */
export const CFG_LEN = 16;

/* ------------------------------------------------------------------ */
/* 配置读取：缺省/非法回退 DEFAULTS，夹取，布尔 1/0                       */
/* ------------------------------------------------------------------ */

const KB_RANGES = {
  kbSize: [16, 72, 1],
  kbFade: [0, 3, 1],
  kbFadeDur: [0.3, 3.0, 0],
  kbLife: [2, 20, 0],
  kbGlow: [0, 100, 1],
  kbSound: [0, 5, 1],
  kbVolume: [0, 100, 1],
};
const KB_FLAGS = ['kbBackdrop', 'kbMirror', 'kbDemo'];

function kbRaw(el, key) {
  try { return el ? el[key] : undefined; } catch (err) { return undefined; }
}

function kbClamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function kbNum(el, key) {
  const range = KB_RANGES[key];
  const def = DEFAULTS[key];
  let raw = kbRaw(el, key);
  if (raw === undefined || raw === null || raw === '') return def;
  if (typeof raw === 'boolean') raw = raw ? 1 : 0;
  let v = Number(raw);
  if (!Number.isFinite(v)) return def;
  v = kbClamp(v, range[0], range[1]);
  if (range[2]) v = Math.round(v);
  return v;
}

function kbFlag(el, key) {
  const def = DEFAULTS[key] ? 1 : 0;
  const raw = kbRaw(el, key);
  if (raw === undefined || raw === null || raw === '') return def;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'true') return 1;
    if (s === 'false') return 0;
    if (!s) return def;
  }
  const v = Number(raw);
  if (!Number.isFinite(v)) return def;
  return v >= 0.5 ? 1 : 0;
}

function kbParseHex(raw, fallback) {
  const fb = fallback || [234, 246, 255];
  if (typeof raw !== 'string') return fb.slice();
  let s = raw.trim();
  if (s.charAt(0) === '#') s = s.slice(1);
  if (/^[0-9a-fA-F]{3}$/.test(s)) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return fb.slice();
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function kbReadConfig(el) {
  const src = el && (typeof el === 'object' || typeof el === 'function') ? el : {};
  const color = kbParseHex(kbRaw(src, 'kbColor'), [234, 246, 255]);
  const accent = kbParseHex(kbRaw(src, 'kbAccent'), [66, 245, 255]);
  return {
    size: kbNum(src, 'kbSize'),
    color: color,
    accent: accent,
    fade: kbNum(src, 'kbFade'),
    fadeDur: kbNum(src, 'kbFadeDur'),
    life: kbNum(src, 'kbLife'),
    glow: kbNum(src, 'kbGlow'),
    sound: kbNum(src, 'kbSound'),
    volume: kbNum(src, 'kbVolume'),
    backdrop: kbFlag(src, 'kbBackdrop'),
    mirror: kbFlag(src, 'kbMirror'),
    demo: kbFlag(src, 'kbDemo'),
  };
}

export function configValues(el) {
  const c = kbReadConfig(el);
  return [c.size, c.color[0], c.color[1], c.color[2], c.accent[0], c.accent[1], c.accent[2],
    c.fade, c.fadeDur, c.life, c.glow, c.sound, c.volume, c.backdrop, c.mirror, c.demo];
}

/* ------------------------------------------------------------------ */
/* 常量 / 小工具                                                         */
/* ------------------------------------------------------------------ */

const KB_TAU = Math.PI * 2;
const KB_DESIGN = 480;
const KB_TEXT_X = 44;
const KB_TEXT_W = 392;
const KB_TEXT_TOP = 94;
const KB_TEXT_BOTTOM = 406;
const KB_TEXT_H = 312;
const KB_ACTIVE_MS = 1500;
const KB_MAX_CHARS = 200;
const KB_BRIDGE_CHARS = 128;
const KB_ENTRY_CAP = 0.5;

const KB_FADE_NAMES = ['柔和淡入淡出', '粒子消散', '余烬上浮', '故障溶解'];
const KB_SOUND_NAMES = ['关闭', '机械键盘', '打字机', '气泡轻敲', '电子按键', '木鱼'];
const KB_DEMO_LINES = [
  '你好，CyberPrism。',
  'Type something beautiful...',
  '敲下键盘，让文字像星尘一样消散。',
  'Every key becomes a little light.',
];
const KB_MONO = '"JetBrains Mono","Cascadia Mono","SFMono-Regular",Consolas,"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';
const KB_UI_FONT = '"JetBrains Mono","Cascadia Mono",Consolas,"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';
const KB_CJK_FONT = '"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif';
const KB_WARM = [255, 196, 120];

function kbFont(size) {
  return '600 ' + size + 'px ' + KB_MONO;
}

function kbMix(a, b, t) {
  const u = kbClamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

function kbCol(r, g, b, a) {
  const R = r < 0 ? 0 : (r > 255 ? 255 : Math.round(r));
  const G = g < 0 ? 0 : (g > 255 ? 255 : Math.round(g));
  const B = b < 0 ? 0 : (b > 255 ? 255 : Math.round(b));
  const A = a <= 0 ? 0 : (a >= 1 ? 1 : Math.round(a * 1000) / 1000);
  return 'rgba(' + R + ',' + G + ',' + B + ',' + A + ')';
}

function kbRgba(rgb, a) {
  return kbCol(rgb[0], rgb[1], rgb[2], a);
}

/** 不带 alpha 的 rgb() 字符串（配合 globalAlpha 复用，避免每粒子生成上千个唯一 rgba 字符串拖慢 GC） */
function kbRgbCss(r, g, b) {
  const R = r < 0 ? 0 : (r > 255 ? 255 : Math.round(r));
  const G = g < 0 ? 0 : (g > 255 ? 255 : Math.round(g));
  const B = b < 0 ? 0 : (b > 255 ? 255 : Math.round(b));
  return 'rgb(' + R + ',' + G + ',' + B + ')';
}

function kbSmooth(t) {
  const u = kbClamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function kbEaseOut(t) {
  const u = kbClamp(t, 0, 1);
  return 1 - Math.pow(1 - u, 3);
}

function h01(i, k, seed) {
  const v = Math.sin(i * 127.1 + k * 311.7 + (seed || 0) * 74.7 + 19.19) * 43758.5453123;
  return v - Math.floor(v);
}

function kbNowMs() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
  return Date.now();
}

function kbLin(ctx, x0, y0, x1, y1, stops) {
  if (!ctx || typeof ctx.createLinearGradient !== 'function') return null;
  try {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (let i = 0; i < stops.length; i += 1) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  } catch (err) { return null; }
}

function kbRad(ctx, cx, cy, r, stops) {
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  try {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (let i = 0; i < stops.length; i += 1) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  } catch (err) { return null; }
}

function kbRadIR(ctx, x0, y0, r0, x1, y1, r1, stops) {
  if (!ctx || typeof ctx.createRadialGradient !== 'function') return null;
  try {
    const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
    for (let i = 0; i < stops.length; i += 1) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  } catch (err) { return null; }
}

function kbGlow(ctx, x, y, r, rgb, a) {
  if (!(r > 0) || !(a > 0)) return;
  const aa = kbClamp(a, 0, 1);
  if (typeof ctx.createRadialGradient !== 'function') {
    ctx.fillStyle = kbRgba(rgb, aa * 0.32);
    if (typeof ctx.arc === 'function') {
      ctx.beginPath();
      ctx.arc(x, y, r * 0.62, 0, KB_TAU);
      ctx.fill();
    }
    return;
  }
  const g = kbRad(ctx, x, y, r, [
    [0, kbRgba(rgb, aa)],
    [0.34, kbRgba(rgb, aa * 0.62)],
    [0.68, kbRgba(rgb, aa * 0.22)],
    [1, kbRgba(rgb, 0)],
  ]);
  if (!g) return;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function kbGlowE(ctx, x, y, rx, ry, rgb, a) {
  if (!(rx > 0) || !(ry > 0) || !(a > 0)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  kbGlow(ctx, 0, 0, 1, rgb, a);
  ctx.restore();
}

function kbRoundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  if (typeof ctx.quadraticCurveTo === 'function') ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  else ctx.lineTo(x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  if (typeof ctx.quadraticCurveTo === 'function') ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  else ctx.lineTo(x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  if (typeof ctx.quadraticCurveTo === 'function') ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  else ctx.lineTo(x, y + h - rr);
  ctx.lineTo(x, y + rr);
  if (typeof ctx.quadraticCurveTo === 'function') ctx.quadraticCurveTo(x, y, x + rr, y);
  else ctx.lineTo(x + rr, y);
  ctx.closePath();
}

function kbIsWide(ch) {
  if (!ch) return false;
  const cp = ch.codePointAt(0);
  return (cp >= 0x1100 && cp <= 0x11ff)
    || (cp >= 0x2e80 && cp <= 0x9fff)
    || (cp >= 0xa960 && cp <= 0xa97f)
    || (cp >= 0xac00 && cp <= 0xd7ff)
    || (cp >= 0xf900 && cp <= 0xfaff)
    || (cp >= 0xfe30 && cp <= 0xfe4f)
    || (cp >= 0xff00 && cp <= 0xffef)
    || (cp >= 0x1f000 && cp <= 0x1faff);
}

function kbIsBlankChar(ch) {
  return ch === ' ' || ch === '\u3000' || ch === '\t' || ch === '\n' || ch === '\r';
}

/* ------------------------------------------------------------------ */
/* 状态（WeakMap canvas+slot 隔离）                                      */
/* ------------------------------------------------------------------ */

const KB_BUCKETS = new WeakMap();
const KB_WIDTH_CACHE = new Map();
const KB_GLYPH_MASKS = new Map();
const KB_BG_CACHE = new Map();

let KB_SEED = 0;
let KB_DRAW_SEQ = 0;
let KB_LAST = null;

function kbNewState(host, key) {
  KB_SEED = (KB_SEED + 1) % 100003;
  return {
    seed: KB_SEED,
    text: '',
    births: [],
    mode: 'empty',          // empty | demo | live
    demoPhase: null,        // type | hold | gap
    demoLine: 0,
    demoChar: 0,
    demoNextCharAt: 0,
    nextDemoAt: Infinity,
    lastInput: 0,
    time: 0,
    scroll: 0,
    focused: false,
    composition: '',
    compositionActive: false,
    _compBase: null,
    _layout: null,
    _layoutSig: '',
    _cfg: null,
    _hasInit: false,
    _prevDemo: 0,
    _scrollInit: false,
    _hit: null,
    _drawSeq: 0,
    _owner: host,
    _key: key,
    _lastScale: 1,
    _frameFadeP: 0,
    _frameFx: { particles: 0 },
  };
}

function kbBucket(host) {
  if (!host) return null;
  let b = KB_BUCKETS.get(host);
  if (!b) {
    b = { states: new Map(), lastKey: null, lastAtMs: -1e9 };
    KB_BUCKETS.set(host, b);
  }
  return b;
}

function kbHostOf(ctx) {
  let host = ctx && ctx.canvas;
  if (host && (typeof host === 'object' || typeof host === 'function')) return host;
  if (ctx && (typeof ctx === 'object' || typeof ctx === 'function')) return ctx;
  return null;
}

function kbStateFor(host, slot) {
  const b = kbBucket(host);
  const key = slot === undefined || slot === null ? '0' : String(slot);
  let st = b.states.get(key);
  if (!st) {
    st = kbNewState(host, key);
    b.states.set(key, st);
  }
  st._owner = host;
  st._key = key;
  return st;
}

function kbFindState(canvas, slot) {
  let host = canvas;
  if (!host && KB_LAST) host = KB_LAST.owner;
  if (!host) return null;
  const b = KB_BUCKETS.get(host);
  if (!b) return null;
  const key = slot === undefined || slot === null ? '0' : String(slot);
  return b.states.get(key) || null;
}

/* ------------------------------------------------------------------ */
/* 布局：measureText 自动换行 + 单词整体换行 + 行数/滚动                    */
/* ------------------------------------------------------------------ */

function kbCharWidth(ctx, ch, size) {
  const key = size + '|' + ch;
  let w = KB_WIDTH_CACHE.get(key);
  if (typeof w === 'number') return w;
  w = NaN;
  try {
    if (ctx && typeof ctx.measureText === 'function') {
      const m = ctx.measureText(ch);
      if (m && typeof m.width === 'number' && Number.isFinite(m.width)) w = m.width;
    }
  } catch (err) { w = NaN; }
  if (!Number.isFinite(w) || w < 0) w = kbIsWide(ch) ? size : size * 0.6;
  if (!(w > 0) && (ch === ' ' || ch === '\u3000')) w = size * (ch === ' ' ? 0.34 : 1);
  if (KB_WIDTH_CACHE.size > 6000) KB_WIDTH_CACHE.clear();
  KB_WIDTH_CACHE.set(key, w);
  return w;
}

function kbBuildLayout(ctx, st, cfg) {
  const font = kbFont(cfg.size);
  const comp = st.composition || '';
  const sig = cfg.size + '|' + st.text + '|' + comp;
  if (st._layout && st._layoutSig === sig) return st._layout;
  try { ctx.font = font; } catch (err) { /* ignore */ }
  const size = cfg.size;
  const lines = [];
  let items = [];
  let curW = 0;
  const flush = () => {
    lines.push({ items: items, width: curW });
    items = [];
    curW = 0;
  };
  const cps = Array.from(st.text);
  const tokens = [];
  for (let i = 0; i < cps.length; i += 1) {
    const b = st.births[i];
    tokens.push({ ch: cps[i], birth: typeof b === 'number' ? b : -1e9, idx: i, preview: false });
  }
  if (comp) {
    const pc = Array.from(comp);
    for (let j = 0; j < pc.length; j += 1) tokens.push({ ch: pc[j], birth: 0, idx: -(j + 1), preview: true });
  }
  const push = (tk, w) => {
    items.push({ ch: tk.ch, x: curW, w: w, birth: tk.birth, idx: tk.idx, preview: tk.preview });
    curW += w;
  };
  let i = 0;
  let loops = 0;
  while (i < tokens.length && loops < 6000) {
    loops += 1;
    const tk = tokens[i];
    const ch = tk.ch;
    if (ch === '\n') { flush(); i += 1; continue; }
    if (ch === ' ' || ch === '\u3000' || ch === '\t') {
      const w = kbCharWidth(ctx, ch, size);
      if (curW + w > KB_TEXT_W + 0.01 && curW > 0) flush();
      push(tk, w);
      i += 1;
      continue;
    }
    if (kbIsWide(ch)) {
      const w = kbCharWidth(ctx, ch, size);
      if (curW + w > KB_TEXT_W + 0.01 && curW > 0) flush();
      push(tk, w);
      i += 1;
      continue;
    }
    // 连续的非宽字符组成一个英文单词/数字串：先整词换行，超长再按字符折行
    let j = i;
    const seg = [];
    let segW = 0;
    while (j < tokens.length) {
      const c = tokens[j].ch;
      if (c === '\n' || c === ' ' || c === '\u3000' || c === '\t' || kbIsWide(c)) break;
      const w = kbCharWidth(ctx, c, size);
      seg.push({ tk: tokens[j], w: w });
      segW += w;
      j += 1;
    }
    if (j === i) {
      const w = kbCharWidth(ctx, ch, size);
      if (curW + w > KB_TEXT_W + 0.01 && curW > 0) flush();
      push(tk, w);
      i += 1;
      continue;
    }
    if (curW + segW > KB_TEXT_W + 0.01 && curW > 0) flush();
    for (let q = 0; q < seg.length; q += 1) {
      if (curW + seg[q].w > KB_TEXT_W + 0.01 && curW > 0) flush();
      push(seg[q].tk, seg[q].w);
    }
    i = j;
  }
  flush();
  const lineH = size * 1.44;
  let nVisible = Math.floor(KB_TEXT_H / lineH + 1e-6);
  if (!Number.isFinite(nVisible) || nVisible < 3) nVisible = 3;
  const layout = { lines: lines, lineH: lineH, nVisible: nVisible, font: font, sig: sig, charCount: cps.length };
  st._layout = layout;
  st._layoutSig = sig;
  return layout;
}

function kbViewRange(st, layout) {
  const first = Math.max(0, Math.floor(st.scroll) - 1);
  const last = Math.min(layout.lines.length - 1, Math.floor(st.scroll + layout.nVisible) + 1);
  return [first, last];
}

function kbLineCY(st, layout, li) {
  return KB_TEXT_TOP + (li - st.scroll) * layout.lineH + layout.lineH * 0.5;
}

function kbUpdateScroll(st, layout, dtRaw) {
  const target = Math.max(0, layout.lines.length - layout.nVisible);
  if (!st._scrollInit) { st.scroll = target; st._scrollInit = true; return; }
  if (st.scroll > target) { st.scroll = target; return; }
  if (st.scroll < target) {
    const dt = kbClamp(dtRaw || 0, 0, 0.35);
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 15);
      st.scroll += (target - st.scroll) * k;
      if (target - st.scroll < 0.003) st.scroll = target;
    }
  }
  if (st.scroll < 0) st.scroll = 0;
}

/* ------------------------------------------------------------------ */
/* 生命周期 / 演示 / 淡出时钟                                            */
/* ------------------------------------------------------------------ */

function kbInitState(st, cfg, time) {
  st._hasInit = true;
  st.time = time;
  st.lastInput = time;
  st._prevDemo = cfg.demo ? 1 : 0;
  st.mode = st.text ? 'live' : 'empty';
  st.demoPhase = null;
  st.demoLine = 0;
  st.demoChar = 0;
  st.demoNextCharAt = time;
  st.nextDemoAt = (st.mode === 'empty' && cfg.demo) ? time + 0.35 : Infinity;
  st.scroll = 0;
  st._scrollInit = false;
}

function kbShiftTimers(st, delta) {
  if (!Number.isFinite(delta) || Math.abs(delta) < 1e-9) return;
  for (let i = 0; i < st.births.length; i += 1) st.births[i] += delta;
  st.lastInput += delta;
  if (Number.isFinite(st.nextDemoAt)) st.nextDemoAt += delta;
  if (Number.isFinite(st.demoNextCharAt)) st.demoNextCharAt += delta;
  st.time += delta;
}

function kbFadeProgress(st, cfg, time) {
  return kbClamp((time - st.lastInput - cfg.life) / Math.max(0.05, cfg.fadeDur), 0, 1);
}

function kbGetFadeP(st, cfg, time) {
  if (!st.text || st.focused) return 0;
  if (st.mode === 'live') return kbFadeProgress(st, cfg, time);
  if (st.mode === 'demo' && st.demoPhase === 'hold') return kbFadeProgress(st, cfg, time);
  return 0;
}

function kbStopDemo(st, time) {
  st.mode = 'empty';
  st.demoPhase = null;
  st.demoChar = 0;
  st.text = '';
  st.births = [];
  st.scroll = 0;
  st.composition = '';
  st.compositionActive = false;
  st._compBase = null;
  st.lastInput = time;
  st.nextDemoAt = Infinity;
}

function kbStartDemo(st, cfg, time) {
  st.mode = 'demo';
  st.demoPhase = 'type';
  st.demoChar = 0;
  st.text = '';
  st.births = [];
  st.scroll = 0;
  st.composition = '';
  st.compositionActive = false;
  st._compBase = null;
  st.lastInput = time;
  st.nextDemoAt = Infinity;
  st.demoNextCharAt = time + 0.12;
  if (!Number.isFinite(st.demoLine) || st.demoLine < 0) st.demoLine = 0;
  st.demoLine = st.demoLine % KB_DEMO_LINES.length;
}

function kbAdvanceState(st, cfg, time) {
  const prevDemo = st._prevDemo;
  st._prevDemo = cfg.demo ? 1 : 0;
  if (!cfg.demo) {
    if (st.mode === 'demo') kbStopDemo(st, time);
    else if (st.mode === 'empty' && !st.focused) st.nextDemoAt = Infinity;
  } else if (st.mode === 'empty' && !st.focused) {
    if (!Number.isFinite(st.nextDemoAt)) st.nextDemoAt = time + 0.35;
    else if (!prevDemo) st.nextDemoAt = Math.min(st.nextDemoAt, time + 0.35);
    if (time >= st.nextDemoAt - 1e-9) kbStartDemo(st, cfg, time);
  }

  if (st.mode === 'demo') {
    if (st.demoPhase === 'gap') {
      if (time >= st.nextDemoAt - 1e-9) kbStartDemo(st, cfg, time);
    } else if (st.demoPhase === 'type') {
      const cps = Array.from(KB_DEMO_LINES[st.demoLine % KB_DEMO_LINES.length]);
      let guard = 0;
      while (st.demoChar < cps.length && time >= st.demoNextCharAt - 1e-9 && guard < 300) {
        const birthAt = st.demoNextCharAt;
        const ch = cps[st.demoChar];
        st.text += ch;
        st.births.push(birthAt);
        st.lastInput = birthAt;
        st.demoChar += 1;
        guard += 1;
        const k = st.demoLine * 71 + st.demoChar * 1.37;
        st.demoNextCharAt += 0.075 + h01(k, 2, st.seed) * 0.06;
      }
      if (st.demoChar >= cps.length) {
        st.demoPhase = 'hold';
        st.lastInput = time; // 打完后再完整停留 kbLife
      }
    }
    if (st.demoPhase === 'hold') {
      const fp = kbFadeProgress(st, cfg, time);
      if (fp >= 1 - 1e-9) {
        st.text = '';
        st.births = [];
        st.scroll = 0;
        st.lastInput = time;
        st.demoPhase = 'gap';
        st.nextDemoAt = time + 0.75;
        st.demoLine = (st.demoLine + 1) % KB_DEMO_LINES.length;
      }
    }
  } else if (st.mode === 'live' && !st.focused) {
    if (st.text !== '') {
      const fp = kbFadeProgress(st, cfg, time);
      if (fp >= 1 - 1e-9) {
        st.text = '';
        st.births = [];
        st.scroll = 0;
        st.composition = '';
        st.compositionActive = false;
        st._compBase = null;
        st.mode = 'empty';
        st.demoPhase = null;
        st.lastInput = time;
        st.nextDemoAt = time + 0.7;
        kbSyncIdleTextarea(st);
        kbBridgeSchedule('');
      }
    } else if (!st.focused) {
      st.mode = 'empty';
      st.demoPhase = null;
    }
  }
}

/* ------------------------------------------------------------------ */
/* 文本输入（直接键 / textarea）                                          */
/* ------------------------------------------------------------------ */

function kbNormalizeText(v) {
  let s = v === undefined || v === null ? '' : String(v);
  s = s.replace(/\r\n?/g, '\n').replace(/\t/g, '  ').replace(/\u0000/g, '');
  return s;
}

function kbSyncIdleTextarea(st) {
  const hub = KB_HUB;
  if (!hub) return;
  const ta = hub.textarea;
  if (!ta) return;
  try {
    if (typeof document === 'undefined' || document.activeElement !== ta) {
      if (ta.value !== st.text) ta.value = st.text;
    }
  } catch (err) { /* ignore */ }
}

function kbBeginLive(st) {
  if (st.mode === 'live') return;
  st.text = '';
  st.births = [];
  st.scroll = 0;
  st.composition = '';
  st.compositionActive = false;
  st._compBase = null;
  st.mode = 'live';
  st.demoPhase = null;
  st.demoChar = 0;
}

function kbLiveInsert(st, ch, kind) {
  kbBeginLive(st);
  const cps = Array.from(st.text);
  cps.push(ch);
  let births = st.births.concat([st.time]);
  if (cps.length > KB_MAX_CHARS) {
    cps.splice(0, cps.length - KB_MAX_CHARS);
    births = births.slice(births.length - KB_MAX_CHARS);
  }
  st.text = cps.join('');
  st.births = births;
  st.lastInput = st.time;
  st.mode = 'live';
  st.demoPhase = null;
  kbBridgeSchedule(st.text);
  kbPlayFor(kind, ch, st._cfg);
  kbSyncIdleTextarea(st);
}

function kbLiveBackspace(st) {
  kbBeginLive(st);
  const cps = Array.from(st.text);
  if (cps.length > 0) {
    cps.pop();
    st.text = cps.join('');
    st.births = st.births.slice(0, cps.length);
  }
  st.lastInput = st.time;
  if (st.text === '') {
    st.mode = 'empty';
    st.demoPhase = null;
    st.scroll = 0;
    st.nextDemoAt = st.time + (st._cfg ? st._cfg.life : 7);
  }
  kbBridgeSchedule(st.text);
  kbPlayFor('back', '', st._cfg);
  kbSyncIdleTextarea(st);
}

function kbCommitTextareaValue(st, rawValue) {
  const hub = KB_HUB;
  const ta = hub ? hub.textarea : null;
  const syncTa = () => {
    if (!ta) return;
    try {
      if (ta.value !== st.text) {
        ta.value = st.text;
        const n = st.text.length;
        if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(n, n);
      }
    } catch (err) { /* ignore */ }
  };
  let norm = kbNormalizeText(rawValue);
  let cps = Array.from(norm);
  if (cps.length > KB_MAX_CHARS) cps = cps.slice(cps.length - KB_MAX_CHARS);
  const newText = cps.join('');
  if (newText === st.text) {
    if (ta && ta.value !== newText) syncTa();
    return false;
  }
  const oldCps = Array.from(st.text);
  let pre = 0;
  while (pre < oldCps.length && pre < cps.length && oldCps[pre] === cps[pre]) pre += 1;
  let suf = 0;
  while (suf < oldCps.length - pre && suf < cps.length - pre
    && oldCps[oldCps.length - 1 - suf] === cps[cps.length - 1 - suf]) suf += 1;
  const addedLen = cps.length - pre - suf;
  const removed = oldCps.length - pre - suf;
  const added = cps.slice(pre, cps.length - suf).join('');
  const t = st.time;
  const newBirths = st.births.slice(0, pre)
    .concat(new Array(addedLen).fill(t), st.births.slice(Math.max(0, st.births.length - suf)));
  st.text = newText;
  st.births = newBirths;
  st.lastInput = t;
  st.mode = 'live';
  st.demoPhase = null;
  st.composition = '';
  st.compositionActive = false;
  st._compBase = null;
  if (newText === '') {
    st.mode = 'empty';
    st.nextDemoAt = t + (st._cfg ? st._cfg.life : 7);
    st.births = [];
    st.scroll = 0;
  }
  syncTa();
  kbBridgeSchedule(st.text);
  if (st._cfg) {
    if (added) kbPlayAdded(added, st._cfg);
    else if (removed > 0) kbPlayFor('back', '', st._cfg);
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* 离屏字形 mask（粒子/余烬采样；无 DOM 回退程序化）                        */
/* ------------------------------------------------------------------ */

function kbGlyphSamples(ch, size, w, budget) {
  const key = size + '|' + ch;
  if (KB_GLYPH_MASKS.has(key)) return KB_GLYPH_MASKS.get(key);
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  if (budget && budget.left <= 0) return null;
  if (budget) budget.left -= 1;
  let pts = null;
  try {
    const cw = Math.max(2, Math.ceil(w) + 2);
    const hh = Math.max(4, Math.ceil(size * 1.55));
    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = hh;
    const c2 = cv.getContext && cv.getContext('2d', { willReadFrequently: true });
    if (c2) {
      c2.font = kbFont(size);
      c2.textBaseline = 'middle';
      c2.textAlign = 'left';
      c2.fillStyle = '#ffffff';
      c2.fillText(ch, 0, hh / 2);
      const img = c2.getImageData(0, 0, cw, hh);
      const data = img && img.data;
      if (data && data.length >= 4) {
        const list = [];
        for (let y = 0; y < hh; y += 1) {
          for (let x = 0; x < cw; x += 1) {
            if (data[(y * cw + x) * 4 + 3] > 64) list.push([x + 0.5, y - hh / 2 + 0.5]);
          }
        }
        if (list.length) {
          const target = Math.min(96, list.length);
          pts = [];
          for (let j = 0; j < target; j += 1) {
            const idx = Math.floor((j * list.length) / target);
            pts.push(list[Math.min(list.length - 1, idx)]);
          }
        }
      }
    }
  } catch (err) { pts = null; }
  if (KB_GLYPH_MASKS.size > 560) KB_GLYPH_MASKS.delete(KB_GLYPH_MASKS.keys().next().value);
  KB_GLYPH_MASKS.set(key, pts);
  return pts;
}

/* ------------------------------------------------------------------ */
/* 背景静态层缓存 + 玻璃面板 + 状态栏 / 页脚 / 提示                        */
/* ------------------------------------------------------------------ */

function kbPaintBackdropStatic(c, acc) {
  c.save();
  const bg = kbLin(c, 0, 0, 0, 480, [
    [0, '#040a15'], [0.36, '#071322'], [0.68, '#081529'], [1, '#02050b'],
  ]);
  c.fillStyle = bg || '#061120';
  c.fillRect(0, 0, 480, 480);

  c.save();
  c.globalCompositeOperation = 'lighter';
  kbGlow(c, 36, 20, 260, acc, 0.20);
  kbGlow(c, 448, 42, 230, [126, 88, 255], 0.14);
  kbGlow(c, 476, 470, 250, [255, 60, 160], 0.12);
  kbGlow(c, 0, 478, 240, [30, 118, 255], 0.10);
  kbGlow(c, 240, 230, 330, [42, 95, 175], 0.06);
  c.restore();

  // 微弱透视射线
  c.save();
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(140,195,255,0.032)';
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * KB_TAU + 0.11;
    c.beginPath();
    c.moveTo(240, 240);
    c.lineTo(240 + Math.cos(a) * 560, 240 + Math.sin(a) * 560);
    c.stroke();
  }
  c.restore();

  // 点阵
  c.save();
  c.fillStyle = 'rgba(155,205,255,0.072)';
  c.beginPath();
  for (let gy = 8; gy < 480; gy += 18) {
    for (let gx = 8; gx < 480; gx += 18) {
      c.moveTo(gx + 0.8, gy);
      c.arc(gx, gy, 0.8, 0, KB_TAU);
    }
  }
  c.fill();
  c.fillStyle = 'rgba(195,228,255,0.11)';
  c.beginPath();
  for (let gy = 8, iy = 0; gy < 480; gy += 18, iy += 1) {
    for (let gx = 8, ix = 0; gx < 480; gx += 18, ix += 1) {
      if ((ix + iy) % 5 !== 0) continue;
      c.moveTo(gx + 1.3, gy);
      c.arc(gx, gy, 1.3, 0, KB_TAU);
    }
  }
  c.fill();
  c.restore();

  // 颗粒
  c.save();
  c.fillStyle = 'rgba(205,232,255,0.065)';
  for (let i = 0; i < 110; i += 1) c.fillRect(h01(i, 1) * 480, h01(i, 2) * 480, 0.9, 0.9);
  c.restore();

  // 暗角
  const vg = kbRadIR(c, 240, 224, 130, 240, 236, 356, [
    [0, 'rgba(1,5,12,0)'], [0.58, 'rgba(1,5,12,0.10)'],
    [0.82, 'rgba(1,4,11,0.38)'], [1, 'rgba(0,3,9,0.78)'],
  ]);
  if (vg) {
    c.fillStyle = vg;
    c.fillRect(0, 0, 480, 480);
  }
  c.restore();
}

function kbBackdropSprite(cfg) {
  if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
  const key = cfg.accent.join(',');
  if (KB_BG_CACHE.has(key)) return KB_BG_CACHE.get(key);
  let cv = null;
  try {
    cv = document.createElement('canvas');
    cv.width = 480;
    cv.height = 480;
    const c = cv.getContext && cv.getContext('2d');
    if (!c) return null;
    kbPaintBackdropStatic(c, cfg.accent);
  } catch (err) { return null; }
  if (KB_BG_CACHE.size >= 4) KB_BG_CACHE.delete(KB_BG_CACHE.keys().next().value);
  KB_BG_CACHE.set(key, cv);
  return cv;
}

function kbDrawBackdropBase(ctx, cfg) {
  const cv = kbBackdropSprite(cfg);
  if (cv && typeof ctx.drawImage === 'function') {
    try { ctx.drawImage(cv, 0, 0, 480, 480); return; } catch (err) { /* fall through */ }
  }
  kbPaintBackdropStatic(ctx, cfg.accent);
}

function kbDrawDust(ctx, cfg, time, st) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const seed = st.seed * 0.137 + 11;
  for (let i = 0; i < 24; i += 1) {
    const depth = h01(i, 1, seed);
    const bx = h01(i, 2, seed + 23) * 480;
    const by = h01(i, 3, seed + 37) * 480;
    const x = ((bx + Math.sin(time * (0.2 + 0.2 * h01(i, 4, seed)) + i * 1.7) * 12 + time * (3 + 5 * depth)) % 480 + 480) % 480;
    const y = ((by - time * (2.5 + 7 * depth)) % 480 + 480) % 480;
    const tw = 0.45 + 0.55 * Math.sin(time * (0.7 + 1.2 * h01(i, 5, seed)) + i * 2.3);
    const a = (0.12 + 0.25 * depth) * Math.max(0.12, tw);
    const r = 0.55 + 1.2 * depth;
    const col = i % 3 === 0 ? cfg.accent : [190, 225, 255];
    ctx.fillStyle = kbCol(col[0], col[1], col[2], a);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, KB_TAU);
    ctx.fill();
    if (i % 7 === 0) {
      ctx.strokeStyle = kbCol(col[0], col[1], col[2], a * 0.7);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(x - r * 3, y); ctx.lineTo(x + r * 3, y);
      ctx.moveTo(x, y - r * 3); ctx.lineTo(x, y + r * 3);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function kbDrawInnerMotes(ctx, cfg, time, st) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const seed = st.seed * 0.271 + 53;
  for (let i = 0; i < 9; i += 1) {
    const x = 52 + h01(i, 11, seed) * 376;
    const span = 300;
    const y = 100 + (((h01(i, 12, seed) * span - time * (2.4 + h01(i, 13, seed) * 4.2)) % span) + span) % span;
    const a = 0.055 + 0.095 * h01(i, 14, seed) + 0.03 * Math.sin(time * 0.7 + i);
    ctx.fillStyle = kbRgba(i % 2 ? cfg.accent : [220, 238, 255], a);
    ctx.beginPath();
    ctx.arc(x, y, 0.45 + h01(i, 15, seed) * 0.85, 0, KB_TAU);
    ctx.fill();
  }
  ctx.restore();
}

function kbPaintPanel(ctx, cfg, time) {
  const x = 24, y = 52, w = 432, h = 392, r = 22;
  // 面板下方压暗 + 周围环境光
  kbGlowE(ctx, 240, 448, 250, 26, [0, 0, 0], 0.42);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  kbGlowE(ctx, 240, 58, 230, 24, cfg.accent, 0.08);
  ctx.restore();

  const fill = kbLin(ctx, x, y, x + w, y + h, [
    [0, 'rgba(18,35,60,0.80)'], [0.45, 'rgba(9,20,38,0.85)'], [1, 'rgba(3,9,20,0.91)'],
  ]);
  kbRoundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill || 'rgba(8,17,32,0.85)';
  ctx.fill();

  ctx.save();
  kbRoundRectPath(ctx, x, y, w, h, r);
  if (typeof ctx.clip === 'function') ctx.clip();
  kbGlow(ctx, x + 78, y + 24, 260, cfg.accent, 0.11);
  const sheen = kbLin(ctx, x, y, x + w, y + h, [
    [0, 'rgba(255,255,255,0.060)'], [0.34, 'rgba(255,255,255,0.014)'],
    [0.6, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0.022)'],
  ]);
  if (sheen) { ctx.fillStyle = sheen; ctx.fillRect(x, y, w, h); }
  // 极淡的玻璃横纹
  ctx.fillStyle = 'rgba(190,225,255,0.014)';
  for (let sy = y + 6; sy < y + h; sy += 6) ctx.fillRect(x, sy, w, 1);
  ctx.restore();

  const border = kbLin(ctx, x, y, x + w, y + h, [
    [0, 'rgba(196,236,255,0.42)'], [0.28, 'rgba(150,204,246,0.17)'],
    [0.72, 'rgba(118,168,232,0.10)'], [1, 'rgba(202,236,255,0.28)'],
  ]);
  kbRoundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = border || 'rgba(150,205,245,0.24)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const hi = kbLin(ctx, x + 28, 0, x + w - 28, 0, [
    [0, 'rgba(255,255,255,0)'], [0.25, 'rgba(220,245,255,0.42)'],
    [0.75, 'rgba(220,245,255,0.28)'], [1, 'rgba(255,255,255,0)'],
  ]);
  ctx.strokeStyle = hi || 'rgba(220,245,255,0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 30, y + 1.1);
  ctx.lineTo(x + w - 30, y + 1.1);
  ctx.stroke();

  // 角标
  ctx.save();
  ctx.strokeStyle = kbRgba(cfg.accent, 0.52);
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(36, 62); ctx.lineTo(36, 80); ctx.moveTo(36, 62); ctx.lineTo(55, 62);
  ctx.moveTo(444, 414); ctx.lineTo(444, 434); ctx.lineTo(425, 434);
  ctx.stroke();
  ctx.restore();
}

function kbMeasureUISafe(ctx, text) {
  try {
    if (ctx && typeof ctx.measureText === 'function') {
      const m = ctx.measureText(text);
      if (m && typeof m.width === 'number' && Number.isFinite(m.width)) return m.width;
    }
  } catch (err) { /* ignore */ }
  return String(text).length * 6.4;
}

function kbDrawHeader(ctx, cfg, st, time) {
  if (typeof ctx.fillText !== 'function') return;
  const focused = !!st.focused;
  const demo = st.mode === 'demo';
  const live = st.mode === 'live' && st.text !== '';
  const activeCol = (focused || live) ? cfg.accent : (demo ? [150, 205, 255] : [130, 160, 195]);
  const pulse = 0.5 + 0.5 * Math.sin(time * (focused ? 5.5 : 3.1) + st.seed);
  ctx.save();
  if (cfg.glow > 0.01) kbGlow(ctx, 48, 75, 10 + pulse * 3, kbMix(activeCol, cfg.accent, 0.3), 0.16 + 0.10 * pulse);
  ctx.fillStyle = kbRgba(activeCol, 0.92);
  ctx.beginPath();
  ctx.arc(48, 75, 2.15, 0, KB_TAU);
  ctx.fill();
  ctx.strokeStyle = kbRgba(activeCol, 0.26 + 0.24 * pulse);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(48, 75, 4.2 + pulse * 1.4, 0, KB_TAU);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  try { ctx.letterSpacing = '1.15px'; } catch (err) { /* ignore */ }
  ctx.font = '700 9.4px ' + KB_UI_FONT;
  ctx.fillStyle = kbCol(196, 228, 250, focused ? 0.9 : 0.76);
  ctx.fillText('CYBERPRISM · LIVE TYPING', 58, 75.5);
  try { ctx.letterSpacing = '0px'; } catch (err) { /* ignore */ }

  const fadeName = KB_FADE_NAMES[cfg.fade] || '';
  const soundName = KB_SOUND_NAMES[cfg.sound] || '';
  ctx.textAlign = 'right';
  ctx.font = '600 9px ' + KB_UI_FONT;
  ctx.fillStyle = kbCol(168, 203, 235, 0.52);
  ctx.fillText(soundName, 436, 75.5);
  const sw = kbMeasureUISafe(ctx, soundName);
  ctx.fillStyle = kbCol(125, 166, 206, 0.42);
  ctx.fillText('·', 436 - sw - 4.5, 75.5);
  ctx.fillStyle = kbRgba(cfg.accent, 0.70);
  ctx.fillText(fadeName, 436 - sw - 12.5, 75.5);

  ctx.textAlign = 'left';
  const sep = kbLin(ctx, 44, 89.5, 436, 89.5, [
    [0, 'rgba(120,190,240,0)'], [0.16, kbRgba(cfg.accent, 0.30)],
    [0.7, 'rgba(130,180,230,0.12)'], [1, 'rgba(120,170,220,0)'],
  ]);
  ctx.strokeStyle = sep || 'rgba(120,180,230,0.15)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(44, 89.5);
  ctx.lineTo(436, 89.5);
  ctx.stroke();
  ctx.restore();
}

function kbDrawFooter(ctx, cfg, st) {
  if (typeof ctx.fillText !== 'function') return;
  let hint;
  let col;
  let fa;
  if (st.focused) {
    hint = 'INPUT LIVE · 中文输入法 / 粘贴 / Esc 退出';
    col = kbMix(cfg.accent, [255, 255, 255], 0.35);
    fa = 0.86;
  } else if (st.mode === 'demo') {
    hint = 'AUTO DEMO · 按任意键接管';
    col = [150, 200, 240];
    fa = 0.32;
  } else if (st.text) {
    hint = '点击画面继续输入 · 支持中文输入法';
    col = [170, 205, 235];
    fa = 0.50;
  } else {
    hint = '点击画面输入 · 支持中文输入法';
    col = [170, 205, 235];
    fa = 0.52;
  }
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '600 9.4px ' + KB_UI_FONT;
  ctx.fillStyle = kbRgba(col, fa);
  ctx.fillText(hint, 44, 427.5);
  if (st.focused) {
    ctx.fillStyle = kbRgba(cfg.accent, 0.9);
    ctx.beginPath();
    ctx.arc(38.5, 427.5, 1.8, 0, KB_TAU);
    ctx.fill();
  }
  ctx.textAlign = 'right';
  ctx.font = '600 8.6px ' + KB_UI_FONT;
  ctx.fillStyle = kbCol(150, 186, 220, 0.34);
  ctx.fillText(Array.from(st.text).length + ' / 200', 436, 427.5);
  ctx.restore();
}

function kbDrawPlaceholder(ctx, cfg, st, time) {
  if (st.text || st.composition || st.mode === 'demo' || st.focused) return;
  if (typeof ctx.fillText !== 'function') return;
  const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
  ctx.save();
  const kx = 219, ky = 166, kw = 42, kh = 46;
  kbRoundRectPath(ctx, kx, ky, kw, kh, 10);
  ctx.fillStyle = 'rgba(140,200,245,0.035)';
  ctx.fill();
  ctx.strokeStyle = kbRgba(cfg.accent, 0.18 + 0.10 * pulse);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = kbRgba(cfg.accent, 0.28 + 0.34 * (0.5 + 0.5 * Math.sin(time * 5.2)));
  kbRoundRectPath(ctx, kx + kw / 2 - 1.4, ky + 12, 2.8, kh - 24, 1.4);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 17.5px ' + KB_UI_FONT;
  ctx.fillStyle = kbCol(cfg.color[0], cfg.color[1], cfg.color[2], 0.42);
  ctx.fillText('点击画面开始输入', 240, 262);
  ctx.font = '600 9.6px ' + KB_UI_FONT;
  ctx.fillStyle = kbRgba(kbMix(cfg.accent, [255, 255, 255], 0.5), 0.34);
  ctx.fillText('支持中文输入法 · 粘贴 · Enter 换行', 240, 285);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* 正文字符绘制                                                         */
/* ------------------------------------------------------------------ */

function kbStrokeChar(ctx, ch, px, py, cfg, rgb, alpha, haloBoost, glowRgb) {
  if (!(alpha > 0.003)) return;
  const g = cfg.glow / 100;
  if (g > 0.012 && haloBoost > 0.01) {
    const gc = glowRgb || cfg.accent;
    ctx.shadowColor = kbRgba(gc, kbClamp(0.55 * g * (0.5 + 0.5 * haloBoost), 0, 1));
    ctx.shadowBlur = cfg.size * 0.46 * g * haloBoost;
    ctx.fillStyle = kbCol(rgb[0], rgb[1], rgb[2], alpha * 0.62);
    ctx.fillText(ch, px, py);
  }
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.fillStyle = kbCol(rgb[0], rgb[1], rgb[2], alpha);
  ctx.fillText(ch, px, py);
}

function kbDrawSoft(ctx, cfg, st, layout, time, fadeP) {
  const total = Math.max(1, layout.charCount);
  const entryDur = Math.min(KB_ENTRY_CAP, cfg.fadeDur);
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li);
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (it.preview || kbIsBlankChar(it.ch)) continue;
      const age = time - it.birth;
      const ep = kbClamp(age / entryDur, 0, 1);
      if (ep <= 0) continue;
      const ee = kbEaseOut(ep);
      let a = ee;
      let dy = (1 - ee) * 3.2;
      let pf = 0;
      if (fadeP > 0) {
        const delay = 0.16 * Math.min(1, it.idx / total);
        const lf = kbClamp((fadeP - delay) / (1 - 0.16), 0, 1);
        pf = kbSmooth(lf);
        a *= (1 - pf);
        dy -= pf * 4.2;
        if (a < 0.004) continue;
      }
      const xx = KB_TEXT_X + it.x;
      const yy = cy + dy;
      kbStrokeChar(ctx, it.ch, xx, yy, cfg, cfg.color, a,
        1 + (1 - ee) * 0.45 + (fadeP > 0 ? fadeP * 1.25 : 0), null);
      if (fadeP > 0.06 && a > 0.05) {
        // 软件模糊：不依赖昂贵的 canvas filter，在上下左右叠 4 层极淡偏移字，兼顾性能与柔化观感
        const spread = 0.6 + fadeP * 1.7;
        const ga = a * 0.17 * fadeP;
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillStyle = kbCol(cfg.color[0], cfg.color[1], cfg.color[2], ga);
        ctx.fillText(it.ch, xx - spread, yy + 0.25);
        ctx.fillText(it.ch, xx + spread, yy - 0.25);
        ctx.fillText(it.ch, xx, yy + spread * 0.75);
        ctx.fillText(it.ch, xx, yy - spread * 0.75);
      }
    }
  }
}

function kbDrawDissolveParticles(ctx, cfg, st, layout, fadeP) {
  if (!(fadeP > 0) || fadeP >= 1) return;
  const size = cfg.size;
  const g = cfg.glow / 100;
  const pscale = kbClamp(size / 34, 0.72, 1.65);
  const baseAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  const palLight = kbRgbCss(cfg.color[0] * 0.78 + 58, cfg.color[1] * 0.78 + 58, cfg.color[2] * 0.78 + 58);
  const palAccent = kbRgbCss(cfg.accent[0], cfg.accent[1], cfg.accent[2]);
  const palWarm = kbRgbCss(255, 236, 206);
  const palWhite = kbRgbCss(255, 250, 235);
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  const sources = [];
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li) - 3.2 * fadeP;
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (it.preview || kbIsBlankChar(it.ch) || !(it.w > 0)) continue;
      sources.push({ it: it, cy: cy });
    }
  }
  if (sources.length > 800) sources.length = 800;
  const n = sources.length;
  if (!n) return;
  // 每字采样数随可见字数自适应，总数硬 cap 800（正常文本 n<=200 → 每字 >=4 点）
  const per = Math.max(1, Math.min(60, Math.floor(800 / n)));
  const budget = { left: 18 };
  // 按 (颜色 × 量化亮度) 分桶后批量生成 arc 路径：每帧把上千次独立 fill 压到 ~100 次，
  // 软件光栅/headless 下不再周期性触发昂贵的 Canvas 命令缓冲 flush。
  const BINS = 24;
  const binA = new Array(BINS);
  for (let b = 0; b < BINS; b += 1) { const q = (b + 0.5) / BINS; binA[b] = q * q; }
  const coreB = new Array(3 * BINS);
  const haloB = new Array(3 * BINS);
  const highB = new Array(BINS);
  const streakB = new Array(3 * BINS);
  const add3 = (arr, idx, x, y, r) => { let q = arr[idx]; if (!q) { q = arr[idx] = []; } q.push(x, y, r); };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let drawn = 0;
  for (let s = 0; s < n; s += 1) {
    const src = sources[s];
    const it = src.it;
    const samples = kbGlyphSamples(it.ch, size, it.w, budget);
    const ox = KB_TEXT_X + it.x;
    const oy = src.cy;
    for (let i = 0; i < per; i += 1) {
      const sd = st.seed * 17.3 + it.idx * 131.7 + i * 7.13;
      const delay = h01(sd, 1) * 0.30;
      const life = 0.42 + h01(sd, 2) * 0.24;
      const u = (fadeP - delay) / life;
      if (u <= 0 || u >= 1) continue;
      const t = u * life * cfg.fadeDur;
      let px;
      let py;
      if (samples && samples.length) {
        const si = Math.floor(((i + 0.5) * samples.length) / per) % samples.length;
        px = samples[si][0];
        py = samples[si][1];
        if (per > samples.length) {
          px += (h01(sd, 30) - 0.5) * size * 0.15;
          py += (h01(sd, 31) - 0.5) * size * 0.15;
        }
      } else {
        px = (0.1 + 0.8 * h01(sd, 30)) * Math.max(it.w, size * 0.25);
        py = (h01(sd, 31) - 0.5) * size * 0.8;
      }
      const ph = h01(sd, 5) * KB_TAU;
      const vx = (h01(sd, 6) - 0.5) * (46 + 72 * h01(sd, 7));
      const vy = -(16 + 62 * h01(sd, 8));
      const sw = 5 + 9 * h01(sd, 9);
      const x = ox + px + vx * t + Math.sin(t * 5.2 + ph) * sw * t + 7 * t * t;
      const y = oy + py + vy * t - 20 * t * t + Math.cos(t * 4.4 + ph) * sw * 0.55 * t;
      const fade = Math.pow(1 - u, 1.25);
      const cw = h01(sd, 10);
      const bright = 0.74 + 0.42 * h01(sd, 11);
      const rr = (0.85 + 1.75 * h01(sd, 12)) * pscale * (0.55 + 0.45 * (1 - u));
      const a = fade * (0.78 + 0.45 * Math.min(1, g * 1.5)) * bright;
      if (a <= 0.006) continue;
      const pi = cw < 0.36 ? 0 : (cw < 0.74 ? 1 : 2);
      if (g > 0.02) {
        let bi = Math.floor(Math.sqrt(kbClamp(a * 0.24 * g, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        add3(haloB, pi * BINS + bi, x, y, rr * 4.7);
        bi = Math.floor(Math.sqrt(kbClamp(a * 0.28 * g, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        add3(haloB, pi * BINS + bi, x, y, rr * 2.1);
      }
      if ((i & 3) === 0) {
        let bi = Math.floor(Math.sqrt(kbClamp(a * 0.32, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        const idx = pi * BINS + bi;
        let q = streakB[idx];
        if (!q) { q = streakB[idx] = []; }
        q.push(x - vx * 0.035, y - vy * 0.035, x, y);
      }
      let cbi = Math.floor(Math.sqrt(kbClamp(a * 1.1, 0, 0.9999)) * BINS);
      if (cbi >= BINS) cbi = BINS - 1;
      add3(coreB, pi * BINS + cbi, x, y, rr);
      if ((i % 3) === 0) {
        let hbi = Math.floor(Math.sqrt(kbClamp(a * 0.72, 0, 0.9999)) * BINS);
        if (hbi >= BINS) hbi = BINS - 1;
        add3(highB, hbi, x, y, Math.max(0.35, rr * 0.4));
      }
      drawn += 1;
    }
  }
  const pals = [palLight, palAccent, palWarm];
  const drawCircles = (arr, fill, al) => {
    ctx.fillStyle = fill;
    ctx.globalAlpha = baseAlpha * al;
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 3) {
      const qx = arr[k], qy = arr[k + 1], qr = arr[k + 2];
      ctx.moveTo(qx + qr, qy);
      ctx.arc(qx, qy, qr, 0, KB_TAU);
    }
    ctx.fill();
  };
  if (g > 0.02) {
    for (let idx = 0; idx < haloB.length; idx += 1) {
      const arr = haloB[idx];
      if (arr) drawCircles(arr, pals[(idx / BINS) | 0], binA[idx % BINS]);
    }
  }
  for (let idx = 0; idx < streakB.length; idx += 1) {
    const arr = streakB[idx];
    if (!arr) continue;
    ctx.strokeStyle = pals[(idx / BINS) | 0];
    ctx.globalAlpha = baseAlpha * binA[idx % BINS];
    ctx.lineWidth = Math.max(0.55, 1.15 * pscale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 4) {
      ctx.moveTo(arr[k], arr[k + 1]);
      ctx.lineTo(arr[k + 2], arr[k + 3]);
    }
    ctx.stroke();
  }
  for (let idx = 0; idx < coreB.length; idx += 1) {
    const arr = coreB[idx];
    if (arr) drawCircles(arr, pals[(idx / BINS) | 0], binA[idx % BINS]);
  }
  for (let bi = 0; bi < BINS; bi += 1) {
    const arr = highB[bi];
    if (arr) drawCircles(arr, palWhite, binA[bi]);
  }
  ctx.restore();
  st._frameFx.particles = drawn;
}

function kbDrawParticleStyle(ctx, cfg, st, layout, time, fadeP) {
  const entryDur = Math.min(KB_ENTRY_CAP, cfg.fadeDur);
  const textFade = fadeP > 0 ? kbSmooth(kbClamp((fadeP - 0.08) / 0.82, 0, 1)) : 0;
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li);
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (it.preview || kbIsBlankChar(it.ch)) continue;
      const age = time - it.birth;
      const ep = kbClamp(age / entryDur, 0, 1);
      if (ep <= 0) continue;
      const ee = kbEaseOut(ep);
      const a = ee * (1 - textFade * 0.97);
      if (a < 0.004) continue;
      const sc = 1 + (1 - ee) * 0.20;
      const dy = (1 - ee) * 1.5 - fadeP * 3.2;
      const x = KB_TEXT_X + it.x;
      const y = cy + dy;
      const boost = 1 + (1 - ee) * 1.2 + textFade * 0.75;
      if (sc > 1.003) {
        ctx.save();
        ctx.translate(x + it.w * 0.5, y);
        ctx.scale(sc, sc);
        kbStrokeChar(ctx, it.ch, -it.w * 0.5, 0, cfg, cfg.color, a, boost, null);
        ctx.restore();
      } else {
        kbStrokeChar(ctx, it.ch, x, y, cfg, cfg.color, a, boost, null);
      }
    }
  }
  if (fadeP > 0) kbDrawDissolveParticles(ctx, cfg, st, layout, fadeP);
}

function kbDrawEmbers(ctx, cfg, st, layout, fadeP) {
  if (!(fadeP > 0) || fadeP >= 1) return;
  const size = cfg.size;
  const g = cfg.glow / 100;
  const pscale = kbClamp(size / 34, 0.72, 1.65);
  const baseAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  const palAccent = kbRgbCss(cfg.accent[0], cfg.accent[1], cfg.accent[2]);
  const palGold = kbRgbCss(255, 215, 150);
  const palOrange = kbRgbCss(255, 172, 96);
  const palEmber = kbRgbCss(255, 122, 62);
  const palHot = kbRgbCss(255, 247, 224);
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  const sources = [];
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li);
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (it.preview || kbIsBlankChar(it.ch) || !(it.w > 0)) continue;
      const rise = fadeP * (6 + 5 * h01(it.idx + st.seed, 3));
      sources.push({ it: it, cy: cy - rise });
    }
  }
  const n = sources.length;
  if (!n) return;
  const per = Math.max(1, Math.min(10, Math.floor(420 / n)));
  const budget = { left: 14 };
  const BINS = 24;
  const binA = new Array(BINS);
  for (let b = 0; b < BINS; b += 1) { const q = (b + 0.5) / BINS; binA[b] = q * q; }
  const coreB = new Array(4 * BINS);
  const haloB = new Array(4 * BINS);
  const highB = new Array(BINS);
  const streakB = new Array(4 * BINS);
  const add3 = (arr, idx, x, y, r) => { let q = arr[idx]; if (!q) { q = arr[idx] = []; } q.push(x, y, r); };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  let drawn = 0;
  for (let s = 0; s < n; s += 1) {
    const src = sources[s];
    const it = src.it;
    const samples = kbGlyphSamples(it.ch, size, it.w, budget);
    const ox = KB_TEXT_X + it.x;
    const oy = src.cy;
    for (let i = 0; i < per; i += 1) {
      const sd = st.seed * 23.9 + it.idx * 173.3 + i * 11.7 + 3;
      const delay = h01(sd, 21) * 0.32;
      const life = 0.44 + h01(sd, 22) * 0.24;
      const u = (fadeP - delay) / life;
      if (u <= 0 || u >= 1) continue;
      const t = u * life * cfg.fadeDur;
      let px;
      let py;
      if (samples && samples.length) {
        const si = Math.floor(((i + 0.5) * samples.length) / per) % samples.length;
        px = samples[si][0];
        py = samples[si][1];
        if (per > samples.length) {
          px += (h01(sd, 32) - 0.5) * size * 0.15;
          py += (h01(sd, 33) - 0.5) * size * 0.15;
        }
      } else {
        px = (0.18 + 0.64 * h01(sd, 32)) * Math.max(it.w, size * 0.2);
        py = (h01(sd, 33) - 0.5) * size * 0.78;
      }
      const wob = h01(sd, 23) * KB_TAU;
      const vx = (h01(sd, 25) - 0.5) * 18;
      const lift = 22 + 48 * h01(sd, 26);
      const x = ox + px + vx * t + Math.sin(t * 4.2 + wob) * (4 + 7 * h01(sd, 24)) * (0.4 + t);
      const y = oy + py - lift * t - 10 * t * t;
      const fade = Math.pow(1 - u, 1.35);
      const cw = h01(sd, 27);
      const pi = cw < 0.12 ? 0 : (cw < 0.52 ? 1 : (cw < 0.82 ? 2 : 3));
      const rr = (0.65 + 1.4 * h01(sd, 28)) * pscale * (0.65 + 0.35 * (1 - u));
      const a = fade * (0.80 + 0.25 * Math.min(1, g * 1.5));
      if (a <= 0.006) continue;
      if (g > 0.02) {
        const gm = Math.max(0.25, g);
        let bi = Math.floor(Math.sqrt(kbClamp(a * 0.24 * gm, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        add3(haloB, pi * BINS + bi, x, y, rr * 5.0);
        bi = Math.floor(Math.sqrt(kbClamp(a * 0.28 * gm, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        add3(haloB, pi * BINS + bi, x, y, rr * 2.2);
      }
      if ((i & 1) === 0) {
        let bi = Math.floor(Math.sqrt(kbClamp(a * 0.34, 0, 0.9999)) * BINS);
        if (bi >= BINS) bi = BINS - 1;
        const idx = pi * BINS + bi;
        let q = streakB[idx];
        if (!q) { q = streakB[idx] = []; }
        q.push(x, y + 2.5 + rr * 2.2, x, y);
      }
      let cbi = Math.floor(Math.sqrt(kbClamp(a * 1.1, 0, 0.9999)) * BINS);
      if (cbi >= BINS) cbi = BINS - 1;
      add3(coreB, pi * BINS + cbi, x, y, rr);
      if ((i % 3) === 0) {
        let hbi = Math.floor(Math.sqrt(kbClamp(a * 0.75, 0, 0.9999)) * BINS);
        if (hbi >= BINS) hbi = BINS - 1;
        add3(highB, hbi, x, y, Math.max(0.35, rr * 0.42));
      }
      drawn += 1;
    }
  }
  const pals = [palAccent, palGold, palOrange, palEmber];
  const drawCircles = (arr, fill, al) => {
    ctx.fillStyle = fill;
    ctx.globalAlpha = baseAlpha * al;
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 3) {
      const qx = arr[k], qy = arr[k + 1], qr = arr[k + 2];
      ctx.moveTo(qx + qr, qy);
      ctx.arc(qx, qy, qr, 0, KB_TAU);
    }
    ctx.fill();
  };
  if (g > 0.02) {
    for (let idx = 0; idx < haloB.length; idx += 1) {
      const arr = haloB[idx];
      if (arr) drawCircles(arr, pals[(idx / BINS) | 0], binA[idx % BINS]);
    }
  }
  for (let idx = 0; idx < streakB.length; idx += 1) {
    const arr = streakB[idx];
    if (!arr) continue;
    ctx.strokeStyle = pals[(idx / BINS) | 0];
    ctx.globalAlpha = baseAlpha * binA[idx % BINS];
    ctx.lineWidth = Math.max(0.55, 1.05 * pscale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 4) {
      ctx.moveTo(arr[k], arr[k + 1]);
      ctx.lineTo(arr[k + 2], arr[k + 3]);
    }
    ctx.stroke();
  }
  for (let idx = 0; idx < coreB.length; idx += 1) {
    const arr = coreB[idx];
    if (arr) drawCircles(arr, pals[(idx / BINS) | 0], binA[idx % BINS]);
  }
  for (let bi = 0; bi < BINS; bi += 1) {
    const arr = highB[bi];
    if (arr) drawCircles(arr, palHot, binA[bi]);
  }
  ctx.restore();
  st._frameFx.particles = drawn;
}

function kbDrawEmberStyle(ctx, cfg, st, layout, time, fadeP) {
  const entryDur = Math.min(KB_ENTRY_CAP, cfg.fadeDur);
  const warmFade = kbSmooth(kbClamp(fadeP * 1.6, 0, 1));
  const alphaFade = fadeP > 0 ? Math.pow(1 - fadeP, 0.62) : 1;
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  const g = cfg.glow / 100;
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li);
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (it.preview || kbIsBlankChar(it.ch)) continue;
      const age = time - it.birth;
      const ep = kbClamp(age / entryDur, 0, 1);
      if (ep <= 0) continue;
      const ee = kbEaseOut(ep);
      const warm = Math.max((1 - ee) * 0.8, warmFade * 0.84);
      const rgb = kbMix(cfg.color, KB_WARM, warm);
      const a = ee * alphaFade;
      if (a < 0.004) continue;
      const rise = (1 - ee) * 4 + fadeP * (6 + 5 * h01(it.idx + st.seed, 3));
      const boost = 1 + (1 - ee) * 1.0 + fadeP * 2.2;
      const warmGlow = kbMix(cfg.accent, [255, 205, 140], kbClamp(warmFade * 0.55 + (1 - ee) * 0.35, 0, 1));
      kbStrokeChar(ctx, it.ch, KB_TEXT_X + it.x, cy - rise, cfg, rgb, a, boost, g > 0.012 ? warmGlow : null);
    }
  }
  if (fadeP > 0) kbDrawEmbers(ctx, cfg, st, layout, fadeP);
}

function kbDrawGlitchGlyph(ctx, ch, px, py, cfg, alpha, split, haloBoost) {
  if (!(alpha > 0.004)) return;
  if (split > 0.25) {
    let prev = 'source-over';
    try { prev = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter'; } catch (err) { /* ignore */ }
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'rgba(0,0,0,0)';
    const sa = Math.min(1, alpha * 0.55 * (0.45 + split * 0.12));
    ctx.fillStyle = kbCol(255, 62, 78, sa);
    ctx.fillText(ch, px + split, py);
    ctx.fillStyle = kbCol(54, 235, 255, sa * 0.9);
    ctx.fillText(ch, px - split, py + (split > 2 ? 0.6 : 0));
    try { ctx.globalCompositeOperation = prev; } catch (err) { /* ignore */ }
  }
  kbStrokeChar(ctx, ch, px, py, cfg, cfg.color, alpha, haloBoost || 1, null);
}

function kbDrawGlitchStyle(ctx, cfg, st, layout, time, fadeP) {
  const entryDur = Math.min(0.34, cfg.fadeDur);
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  const size = cfg.size;
  const seed = st.seed;
  const f = fadeP;

  if (!(f > 0)) {
    for (let li = first; li <= last; li += 1) {
      const line = lines[li];
      const cy = kbLineCY(st, layout, li);
      for (let q = 0; q < line.items.length; q += 1) {
        const it = line.items[q];
        if (it.preview || kbIsBlankChar(it.ch)) continue;
        const age = time - it.birth;
        const ep = kbClamp(age / entryDur, 0, 1);
        if (ep <= 0) continue;
        if (ep >= 1) { kbStrokeChar(ctx, it.ch, KB_TEXT_X + it.x, cy, cfg, cfg.color, 1, 1, null); continue; }
        const ee = kbEaseOut(ep * 1.3 > 1 ? 1 : ep * 1.3);
        if (ee < 0.02) continue;
        const bucket = Math.floor(time * 42);
        const jx = (h01(it.idx * 3.1 + seed, bucket, seed) - 0.5) * 3.4 * (1 - ee);
        const split = (1 - ee) * 3.6;
        kbDrawGlitchGlyph(ctx, it.ch, KB_TEXT_X + it.x + jx, cy, cfg, Math.min(1, ee + 0.15), split, 1 + (1 - ee));
      }
    }
    return;
  }

  const bucket = Math.floor(time * (12 + f * 20));
  const outA = 1 - kbSmooth(kbClamp((f - 0.78) / 0.22, 0, 1));
  if (outA <= 0.004) return;
  const threshold = Math.pow(f, 1.28) * 0.88;
  const drawPass = (yMin, yMax, extraX, seedOff, haloBoost) => {
    for (let li = first; li <= last; li += 1) {
      const line = lines[li];
      const cy = kbLineCY(st, layout, li);
      if (cy + size * 0.55 < yMin || cy - size * 0.55 > yMax) continue;
      for (let q = 0; q < line.items.length; q += 1) {
        const it = line.items[q];
        if (it.preview || kbIsBlankChar(it.ch)) continue;
        const s = it.idx * 7.77 + seedOff;
        const hf = h01(s, bucket, seed);
        if (hf < threshold) continue;
        const lf = h01(s + 1.1, bucket, seed);
        const a = outA * (0.72 + 0.28 * lf);
        if (a < 0.004) continue;
        const jx = (h01(s + 2.2, bucket, seed) - 0.5) * (1.8 + 8 * f);
        const dy = (h01(s + 3.3, bucket, seed) - 0.5) * 3.6 * f;
        const split = (1.4 + 5 * f) * (0.45 + 0.8 * h01(s + 4.4, bucket, seed));
        kbDrawGlitchGlyph(ctx, it.ch, KB_TEXT_X + it.x + jx + extraX, cy + dy, cfg, a, split, haloBoost);
      }
    }
  };
  drawPass(-Infinity, Infinity, 0, 0, 1 + f * 0.8);

  // 水平切片抖动：把文字按随机条带裁切后整体水平位移重画
  if (f > 0.05) {
    const bands = 5;
    const bandH = KB_TEXT_H / bands;
    for (let b = 0; b < bands; b += 1) {
      const hb = h01(b * 5.3 + 1.9, bucket, seed);
      if (hb > 0.42 + 0.22 * f) continue;
      const y0 = KB_TEXT_TOP + b * bandH;
      const y1 = y0 + bandH;
      const shift = (h01(b * 2.9 + 7.1, bucket, seed) - 0.5) * (10 + 24 * f);
      ctx.save();
      ctx.beginPath();
      ctx.rect(34, y0, 412, y1 - y0);
      if (typeof ctx.clip === 'function') ctx.clip();
      drawPass(y0, y1, shift, 61 + b * 17, 1 + f * 0.4);
      ctx.restore();
    }
  }

  // 故障条 / 少量噪点块
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 4; k += 1) {
    const hk = h01(k * 4.7 + 5.2, bucket, seed);
    if (hk < 0.34) continue;
    const by = KB_TEXT_TOP + h01(k * 3.1 + 0.4, bucket, seed) * (KB_TEXT_H - 10);
    const bw = 34 + h01(k * 2.3 + 9.1, bucket, seed) * 170;
    const bx = 44 + h01(k * 5.9 + 1.7, bucket, seed) * (392 - bw);
    const bh = 0.8 + hk * 2.2;
    const pick = h01(k * 8.3 + 2.2, bucket, seed);
    let cr;
    let cg;
    let cb;
    if (pick < 0.3) { cr = 255; cg = 78; cb = 92; }
    else if (pick < 0.6) { cr = 62; cg = 236; cb = 255; }
    else if (pick < 0.85) { cr = cfg.accent[0]; cg = cfg.accent[1]; cb = cfg.accent[2]; }
    else { cr = 235; cg = 246; cb = 255; }
    ctx.fillStyle = kbCol(cr, cg, cb, (0.10 + 0.22 * hk) * outA * (0.4 + 0.6 * f));
    ctx.fillRect(bx, by, bw, bh);
  }
  const scanY = KB_TEXT_TOP + ((time * 150 + seed * 13) % KB_TEXT_H);
  ctx.fillStyle = kbRgba(cfg.accent, (0.045 + 0.07 * f) * outA);
  ctx.fillRect(44, scanY, 392, 1.2);
  ctx.restore();
}

function kbDrawPreview(ctx, cfg, st, layout, time) {
  const [first, last] = kbViewRange(st, layout);
  const lines = layout.lines;
  const accent = cfg.accent;
  const textColor = kbMix(accent, [255, 255, 255], 0.38);
  for (let li = first; li <= last; li += 1) {
    const line = lines[li];
    const cy = kbLineCY(st, layout, li);
    let ux0 = Infinity;
    let ux1 = -Infinity;
    for (let q = 0; q < line.items.length; q += 1) {
      const it = line.items[q];
      if (!it.preview) continue;
      if (it.x < ux0) ux0 = it.x;
      if (it.x + it.w > ux1) ux1 = it.x + it.w;
      if (kbIsBlankChar(it.ch)) continue;
      kbStrokeChar(ctx, it.ch, KB_TEXT_X + it.x, cy, cfg, textColor, 0.93, 1.25, accent);
    }
    if (ux1 > ux0) {
      ctx.save();
      ctx.strokeStyle = kbRgba(accent, 0.72);
      ctx.lineWidth = Math.max(1.2, cfg.size * 0.045);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(KB_TEXT_X + ux0, cy + cfg.size * 0.53);
      ctx.lineTo(KB_TEXT_X + ux1, cy + cfg.size * 0.53);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function kbDrawCaret(ctx, cfg, st, layout, time, fadeP) {
  const lines = layout.lines;
  const li = lines.length - 1;
  if (li < 0) return;
  const line = lines[li];
  const cy = kbLineCY(st, layout, li);
  const cw = Math.max(2, Math.min(4.4, cfg.size * 0.075));
  const chh = cfg.size * 1.04;
  let a;
  const active = time - st.lastInput < 0.32;
  if (fadeP > 0) {
    if (cfg.fade === 1) a = Math.max(0, 1 - fadeP * 4);
    else if (cfg.fade === 2) a = Math.max(0, 1 - fadeP * 2.2);
    else if (cfg.fade === 3) a = Math.max(0, 1 - fadeP * 2.5) * (h01(st.seed + Math.floor(time * 24), 3) > 0.45 ? 1 : 0.35);
    else a = 1 - fadeP;
  } else {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2 + st.seed * 0.21);
    a = (st.focused || active) ? 0.96 : 0.18 + 0.74 * Math.pow(Math.max(0, pulse), 0.7);
  }
  if (a <= 0.01) return;
  let x = KB_TEXT_X + line.width + Math.max(1.5, cfg.size * 0.05);
  if (x > KB_TEXT_X + KB_TEXT_W + 2.5) x = KB_TEXT_X + KB_TEXT_W + 2.5;
  let y = cy;
  if (cfg.fade === 3 && fadeP > 0) {
    x += (h01(st.seed + Math.floor(time * 30), 7) - 0.5) * 4 * fadeP;
    y += (h01(st.seed + Math.floor(time * 29), 8) - 0.5) * 2 * fadeP;
  }
  const c = cfg.accent;
  const g = cfg.glow / 100;
  ctx.save();
  if (g > 0.015) {
    ctx.shadowColor = kbRgba(c, 0.5 + 0.4 * g);
    ctx.shadowBlur = cfg.size * 0.5 * g + 2;
  }
  ctx.fillStyle = kbCol(c[0], c[1], c[2], Math.min(1, a));
  kbRoundRectPath(ctx, x, y - chh * 0.5, cw, chh, cw * 0.5);
  ctx.fill();
  ctx.restore();
}

function kbDrawTyped(ctx, cfg, st, layout, time, fadeP) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(36, 90, 408, 326);
  if (typeof ctx.clip === 'function') ctx.clip();
  ctx.font = layout.font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  if (typeof ctx.fillText === 'function') {
    if (cfg.fade === 0) kbDrawSoft(ctx, cfg, st, layout, time, fadeP);
    else if (cfg.fade === 1) kbDrawParticleStyle(ctx, cfg, st, layout, time, fadeP);
    else if (cfg.fade === 2) kbDrawEmberStyle(ctx, cfg, st, layout, time, fadeP);
    else kbDrawGlitchStyle(ctx, cfg, st, layout, time, fadeP);
    kbDrawPreview(ctx, cfg, st, layout, time);
  }
  kbDrawCaret(ctx, cfg, st, layout, time, fadeP);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* WebAudio：5 种合成音效                                               */
/* ------------------------------------------------------------------ */

function kbAudioEngine() {
  const hub = KB_HUB;
  if (!hub) return null;
  if (!hub.audio) hub.audio = { ctx: null, master: null, noise: null, noiseFailed: false, voices: [] };
  return hub.audio;
}

function kbAudioCtor() {
  try {
    if (typeof window !== 'undefined' && window) {
      const a = window.AudioContext || window.webkitAudioContext;
      if (a) return a;
    }
  } catch (err) { /* ignore */ }
  try {
    if (typeof globalThis !== 'undefined') return globalThis.AudioContext || globalThis.webkitAudioContext || null;
  } catch (err) { /* ignore */ }
  return null;
}

function kbAudioUnlock(cfg) {
  const eng = kbAudioEngine();
  if (!eng) return null;
  if (!eng.ctx) {
    const AC = kbAudioCtor();
    if (!AC) return null;
    let ctx = null;
    try { ctx = new AC(); } catch (err) { return null; }
    if (!ctx) return null;
    let master = null;
    try {
      if (typeof ctx.createGain === 'function') {
        master = ctx.createGain();
        if (master && master.gain) master.gain.value = cfg ? kbClamp(cfg.volume / 100, 0, 1) : 0.55;
        if (master && typeof master.connect === 'function' && ctx.destination) master.connect(ctx.destination);
      }
    } catch (err) { master = null; }
    eng.ctx = ctx;
    eng.master = master;
    eng.voices = [];
    eng.noise = null;
    eng.noiseFailed = false;
  }
  try {
    const c = eng.ctx;
    if (eng.master && eng.master.gain && cfg) eng.master.gain.value = kbClamp(cfg.volume / 100, 0, 1);
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      const p = c.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (err) { /* ignore */ }
  return eng;
}

function kbAudioNow(eng) {
  const t = Number(eng && eng.ctx && eng.ctx.currentTime);
  return Number.isFinite(t) ? t : 0;
}

function kbReserveVoice(eng, endAt) {
  const now = kbAudioNow(eng);
  const voices = eng.voices || (eng.voices = []);
  let w = 0;
  for (let i = 0; i < voices.length; i += 1) {
    if (voices[i] > now - 0.001) voices[w++] = voices[i];
  }
  voices.length = w;
  if (voices.length >= 8) return false;
  voices.push(endAt);
  return true;
}

function kbSetParam(param, value, when) {
  if (!param) return;
  try {
    if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, when);
    else param.value = value;
  } catch (err) { try { param.value = value; } catch (e2) { /* ignore */ } }
}

function kbRampLin(param, value, when) {
  if (!param) return;
  try {
    if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(value, when);
    else param.value = value;
  } catch (err) { try { param.value = value; } catch (e2) { /* ignore */ } }
}

function kbRampExp(param, value, when) {
  if (!param) return;
  const v = Math.max(0.00001, value);
  try {
    if (typeof param.exponentialRampToValueAtTime === 'function') param.exponentialRampToValueAtTime(v, when);
    else param.value = v;
  } catch (err) { try { param.value = v; } catch (e2) { /* ignore */ } }
}

function kbMakeEnv(eng, when, peak, attack, decay) {
  let g = null;
  try {
    if (typeof eng.ctx.createGain !== 'function') return null;
    g = eng.ctx.createGain();
  } catch (err) { return null; }
  if (!g) return null;
  const p = g.gain;
  const a = Math.max(0.001, attack);
  const d = Math.max(0.002, decay);
  const pk = Math.max(0.0002, peak);
  if (p) {
    const canSched = typeof p.setValueAtTime === 'function' && typeof p.linearRampToValueAtTime === 'function'
      && typeof p.exponentialRampToValueAtTime === 'function';
    if (canSched) {
      kbSetParam(p, 0.0001, when);
      kbRampLin(p, pk, when + a);
      kbRampExp(p, 0.0001, when + a + d);
    } else {
      try { p.value = pk; } catch (err) { /* ignore */ }
    }
  }
  return g;
}

function kbStartStop(node, when, end) {
  if (!node) return;
  try { if (typeof node.start === 'function') node.start(when); } catch (err) { /* ignore */ }
  try { if (typeof node.stop === 'function') node.stop(Math.max(end, when + 0.005)); } catch (err) { /* ignore */ }
}

function kbSetFreq(osc, f0, f1, when, dur) {
  const fp = osc && osc.frequency;
  if (!fp) return;
  try {
    if (typeof fp.setValueAtTime === 'function') {
      fp.setValueAtTime(f0, when);
      if (f1 && f1 !== f0) {
        if (typeof fp.exponentialRampToValueAtTime === 'function') fp.exponentialRampToValueAtTime(Math.max(1, f1), when + Math.max(0.008, dur));
        else fp.value = f1;
      }
    } else {
      fp.value = f0;
      if (f1 && f1 !== f0) fp.value = f1;
    }
  } catch (err) { /* ignore */ }
}

function kbOutNode(eng, node) {
  if (!node || typeof node.connect !== 'function') return;
  try {
    if (eng.master) { node.connect(eng.master); return; }
    if (eng.ctx.destination) node.connect(eng.ctx.destination);
  } catch (err) {
    try { if (eng.ctx.destination) node.connect(eng.ctx.destination); } catch (e2) { /* ignore */ }
  }
}

function kbAddOsc(eng, when, opts) {
  if (!eng || !eng.ctx || typeof eng.ctx.createOscillator !== 'function') return null;
  let osc = null;
  try { osc = eng.ctx.createOscillator(); } catch (err) { return null; }
  if (!osc) return null;
  const a = Math.max(0.001, opts.attack || 0.004);
  const d = Math.max(0.003, opts.decay || 0.04);
  try { osc.type = opts.type || 'sine'; } catch (err) { /* ignore */ }
  kbSetFreq(osc, opts.f0 || 440, opts.f1, when, opts.glide || (a + d));
  const g = kbMakeEnv(eng, when, opts.peak || 0.2, a, d);
  if (!g) return null;
  try { if (typeof osc.connect === 'function') osc.connect(g); } catch (err) { /* ignore */ }
  kbOutNode(eng, g);
  kbStartStop(osc, when, when + a + d + 0.015);
  return osc;
}

function kbNoiseBuffer(eng) {
  if (eng.noise) return eng.noise;
  if (eng.noiseFailed) return null;
  const ctx = eng.ctx;
  if (!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function') {
    eng.noiseFailed = true;
    return null;
  }
  try {
    const sr = Number(ctx.sampleRate) || 44100;
    const len = Math.max(256, Math.floor(sr * 0.3));
    const buf = ctx.createBuffer(1, len, sr);
    if (!buf) { eng.noiseFailed = true; return null; }
    let data = null;
    if (typeof buf.getChannelData === 'function') data = buf.getChannelData(0);
    if (data && data.length) {
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    }
    eng.noise = buf;
    return buf;
  } catch (err) { eng.noiseFailed = true; return null; }
}

function kbAddNoise(eng, when, opts) {
  const ctx = eng.ctx;
  if (!ctx || typeof ctx.createBufferSource !== 'function') return false;
  const buf = kbNoiseBuffer(eng);
  if (!buf) return false;
  let src = null;
  try { src = ctx.createBufferSource(); } catch (err) { return false; }
  if (!src) return false;
  try { src.buffer = buf; } catch (err) { /* ignore */ }
  let node = src;
  if (opts.filter && typeof ctx.createBiquadFilter === 'function') {
    try {
      const flt = ctx.createBiquadFilter();
      flt.type = opts.filter;
      if (flt.frequency) {
        if (typeof flt.frequency.setValueAtTime === 'function') flt.frequency.setValueAtTime(opts.freq || 2000, when);
        else flt.frequency.value = opts.freq || 2000;
      }
      if (flt.Q) flt.Q.value = opts.q || 1;
      if (typeof src.connect === 'function') src.connect(flt);
      node = flt;
    } catch (err) { /* ignore */ }
  }
  const attack = Math.max(0.0008, opts.attack || 0.001);
  const decay = opts.decay || 0.02;
  const g = kbMakeEnv(eng, when, opts.peak || 0.1, attack, decay);
  if (!g) return false;
  try { if (typeof node.connect === 'function') node.connect(g); } catch (err) { /* ignore */ }
  kbOutNode(eng, g);
  kbStartStop(src, when, when + attack + decay + 0.015);
  return true;
}

/* ---- 5 presets：每次触发按声部计时（≤160ms），并发声部 cap 8 ---- */

function kbPresetMechanical(eng, t, kind) {
  const enter = kind === 'enter';
  const space = kind === 'space';
  const back = kind === 'back';
  const r = Math.random;
  const thockF = enter ? 122 : (space ? 132 : (back ? 148 : 160 + r() * 38));
  const thockDur = enter ? 0.058 : (space ? 0.05 : (back ? 0.032 : 0.034 + r() * 0.014));
  kbAddOsc(eng, t, {
    type: 'triangle', f0: thockF * 1.25, f1: thockF * 0.86, glide: thockDur,
    peak: enter ? 0.42 : (space ? 0.38 : 0.33), attack: 0.002, decay: thockDur,
  });
  kbAddOsc(eng, t, {
    type: 'sine', f0: thockF * 2.05, f1: thockF * 1.7, glide: 0.018,
    peak: 0.07, attack: 0.001, decay: 0.016,
  });
  const cf = 2000 + r() * 1900 + (enter ? -300 : 0);
  kbAddNoise(eng, t, { filter: 'bandpass', freq: cf, q: 0.9, peak: 0.17, attack: 0.0008, decay: 0.012 + r() * 0.005 });
  const rwhen = t + (enter ? 0.038 : (space ? 0.034 : 0.026));
  kbAddNoise(eng, rwhen, { filter: 'bandpass', freq: 3000 + r() * 1800, q: 1.2, peak: 0.055, attack: 0.0006, decay: 0.006 });
  if (enter) kbAddNoise(eng, t + 0.002, { filter: 'lowpass', freq: 600, q: 0.7, peak: 0.10, attack: 0.001, decay: 0.03 });
}

function kbPresetTypewriter(eng, t, kind) {
  const enter = kind === 'enter';
  const space = kind === 'space';
  const back = kind === 'back';
  const r = Math.random;
  const base = back ? 176 : (enter ? 224 : 230 + r() * 60);
  kbAddNoise(eng, t, { filter: 'bandpass', freq: 1000 + r() * 350, q: 1.3, peak: 0.24, attack: 0.0008, decay: 0.02 });
  kbAddOsc(eng, t, {
    type: 'triangle', f0: base, f1: base * 0.78, glide: 0.03,
    peak: 0.22, attack: 0.001, decay: 0.032,
  });
  kbAddOsc(eng, t, {
    type: 'sine', f0: base * 1.82, f1: base * 1.55, glide: 0.024,
    peak: 0.065, attack: 0.001, decay: 0.024,
  });
  kbAddNoise(eng, t + 0.03, { filter: 'highpass', freq: 2200, q: 0.7, peak: 0.085, attack: 0.0006, decay: 0.013 });
  if (enter) {
    const bf = 1900 + r() * 400;
    kbAddOsc(eng, t + 0.018, {
      type: 'sine', f0: bf, f1: bf, peak: enter || space ? 0.20 : 0.15, attack: 0.004, decay: 0.112, glide: 0.1,
    });
    kbAddOsc(eng, t + 0.018, {
      type: 'sine', f0: bf * 1.52, f1: bf * 1.52, peak: 0.055, attack: 0.004, decay: 0.08, glide: 0.08,
    });
  }
}

function kbPresetBubble(eng, t, kind) {
  const enter = kind === 'enter';
  const space = kind === 'space';
  const back = kind === 'back';
  const r = Math.random;
  if (enter || space) {
    const f = 420 + r() * 70;
    kbAddOsc(eng, t, { type: 'sine', f0: f, f1: Math.min(1080, f * 2.0), glide: 0.05, peak: 0.26, attack: 0.003, decay: 0.048 });
    kbAddOsc(eng, t + 0.045, { type: 'sine', f0: f * 1.25, f1: Math.min(1100, f * 2.25), glide: 0.045, peak: 0.20, attack: 0.003, decay: 0.04 });
  } else if (back) {
    const f = 880 + r() * 180;
    kbAddOsc(eng, t, { type: 'sine', f0: f, f1: Math.max(430, f * 0.55), glide: 0.045, peak: 0.23, attack: 0.003, decay: 0.048 });
  } else {
    const f = 520 + r() * 230;
    kbAddOsc(eng, t, {
      type: 'sine', f0: f, f1: Math.min(1100, f * (1.35 + r() * 0.28)), glide: 0.045,
      peak: 0.26, attack: 0.004, decay: 0.042 + r() * 0.018,
    });
    kbAddOsc(eng, t, { type: 'triangle', f0: f * 0.5, f1: f * 0.7, glide: 0.04, peak: 0.05, attack: 0.004, decay: 0.035 });
  }
}

function kbPresetElectronic(eng, t, kind) {
  const enter = kind === 'enter';
  const space = kind === 'space';
  const back = kind === 'back';
  const r = Math.random;
  if (enter || space) {
    const base = enter ? 740 : 660;
    const dur = enter ? 0.055 : 0.046;
    kbAddOsc(eng, t, { type: 'square', f0: base, f1: base * 1.06, glide: 0.02, peak: 0.085, attack: 0.002, decay: dur });
    kbAddOsc(eng, t + 0.055, { type: 'square', f0: base * 1.33, f1: base * 1.4, glide: 0.02, peak: 0.07, attack: 0.002, decay: dur * 0.8 });
    kbAddOsc(eng, t, { type: 'triangle', f0: base * 0.5, f1: base * 0.53, glide: 0.025, peak: 0.09, attack: 0.002, decay: dur });
  } else {
    const base = back ? 520 : 680 + r() * 160;
    const dur = back ? 0.045 : 0.04 + r() * 0.018;
    const f1 = back ? base * 0.72 : base * 1.045;
    kbAddOsc(eng, t, {
      type: 'square', f0: base, f1: f1, glide: 0.025,
      peak: back ? 0.07 : 0.088, attack: 0.002, decay: dur,
    });
    kbAddOsc(eng, t, {
      type: 'triangle', f0: base * 0.5, f1: f1 * 0.5, glide: 0.025,
      peak: 0.08, attack: 0.002, decay: dur * 1.05,
    });
  }
}

function kbPresetWoodfish(eng, t, kind) {
  const enter = kind === 'enter';
  const space = kind === 'space';
  const back = kind === 'back';
  const r = Math.random;
  const base = enter ? 308 : (back ? 332 : (space ? 360 : 382 + r() * 82));
  const dur = enter ? 0.105 : (back ? 0.085 : 0.082 + r() * 0.028);
  kbAddOsc(eng, t, { type: 'sine', f0: base * 1.09, f1: base * 0.92, glide: dur * 0.8, peak: 0.42, attack: 0.002, decay: dur });
  kbAddOsc(eng, t, { type: 'sine', f0: base * 2.04, f1: base * 1.95, glide: 0.035, peak: 0.095, attack: 0.001, decay: 0.036 });
  kbAddOsc(eng, t, { type: 'triangle', f0: base * 0.52, f1: base * 0.48, glide: 0.06, peak: 0.12, attack: 0.002, decay: 0.07 });
  kbAddNoise(eng, t, { filter: 'bandpass', freq: 820 + r() * 400, q: 1.6, peak: 0.085, attack: 0.0008, decay: 0.009 });
}

function kbPlayTrigger(cfg, kind, ch, offset) {
  if (!cfg || cfg.sound <= 0 || cfg.volume <= 0) return;
  const eng = kbAudioUnlock(cfg);
  if (!eng || !eng.ctx) return;
  try { if (eng.master && eng.master.gain) eng.master.gain.value = kbClamp(cfg.volume / 100, 0, 1); } catch (err) { /* ignore */ }
  const now = kbAudioNow(eng) + (offset || 0);
  const preset = cfg.sound;
  if (!kbReserveVoice(eng, now + 0.16)) return;
  try {
    if (preset === 1) kbPresetMechanical(eng, now, kind);
    else if (preset === 2) kbPresetTypewriter(eng, now, kind);
    else if (preset === 3) kbPresetBubble(eng, now, kind);
    else if (preset === 4) kbPresetElectronic(eng, now, kind);
    else if (preset === 5) kbPresetWoodfish(eng, now, kind);
  } catch (err) { /* 音频异常静默 */ }
}

function kbPlayFor(kind, ch, cfg) {
  if (!cfg || cfg.sound <= 0 || cfg.volume <= 0) return;
  kbPlayTrigger(cfg, kind, ch, 0);
}

function kbPlayAdded(added, cfg) {
  if (!cfg || cfg.sound <= 0 || cfg.volume <= 0) return;
  if (!kbAudioUnlock(cfg)) return;
  let cps = [];
  try { cps = Array.from(added); } catch (err) { cps = []; }
  if (!cps.length) return;
  const take = cps.length > 3 ? cps.slice(cps.length - 3) : cps;
  for (let i = 0; i < take.length; i += 1) {
    const ch = take[i];
    const kind = ch === '\n' ? 'enter' : (ch === ' ' ? 'space' : 'char');
    kbPlayTrigger(cfg, kind, ch, i * 0.018);
  }
}

/* ------------------------------------------------------------------ */
/* 设备 bridge：live 文本 → 防抖 POST /api/typing                        */
/* ------------------------------------------------------------------ */

const KB_BRIDGE = { timer: 0, pending: '', abort: null, abortTimer: 0 };

function kbBridgeSchedule(text) {
  let s = text === undefined || text === null ? '' : String(text);
  try { s = Array.from(s).slice(-KB_BRIDGE_CHARS).join(''); } catch (err) { /* ignore */ }
  KB_BRIDGE.pending = s;
  try {
    if (KB_BRIDGE.timer) clearTimeout(KB_BRIDGE.timer);
    KB_BRIDGE.timer = setTimeout(kbBridgeFlush, 45);
    if (KB_BRIDGE.timer && typeof KB_BRIDGE.timer.unref === 'function') KB_BRIDGE.timer.unref();
  } catch (err) { KB_BRIDGE.timer = 0; }
}

function kbBridgeFlush() {
  KB_BRIDGE.timer = 0;
  const text = KB_BRIDGE.pending;
  let base = '';
  let auto = null;
  try {
    if (typeof localStorage !== 'undefined' && localStorage && typeof localStorage.getItem === 'function') {
      const v = localStorage.getItem('cyberprism.device.url');
      if (typeof v === 'string') base = v.trim();
      auto = localStorage.getItem('cyberprism.device.auto');
    }
  } catch (err) { return; }
  base = base.replace(/\/+$/, '').trim();
  if (!base && auto !== '0') {
    // localStorage 不可写（隐私模式等）时，首页设备输入框里可能已是连接后的 IP。
    // 不自动回退到 prism.local：部分系统没有 mDNS，会让每个按键都挂起一次请求。
    try {
      const input = typeof document !== 'undefined' && document && typeof document.getElementById === 'function'
        ? document.getElementById('deviceUrl') : null;
      let v = input && typeof input.value === 'string' ? input.value.trim() : '';
      if (v && !/^https?:\/\//i.test(v)) v = 'http://' + v;
      v = v.replace(/\/+$/, '');
      if (v && !/^https?:\/\/(?:prism\.local|localhost)(?:[:/]|$)/i.test(v)) base = v;
    } catch (err) { /* ignore */ }
  }
  if (!base) return;
  let fetchFn = null;
  try { if (typeof fetch === 'function') fetchFn = fetch; } catch (err) { fetchFn = null; }
  if (!fetchFn) return;
  let ctrl = null;
  let signal;
  try {
    if (typeof AbortController === 'function') { ctrl = new AbortController(); signal = ctrl.signal; }
  } catch (err) { ctrl = null; signal = undefined; }
  if (KB_BRIDGE.abort) { try { KB_BRIDGE.abort.abort(); } catch (err) { /* ignore */ } KB_BRIDGE.abort = null; }
  if (KB_BRIDGE.abortTimer) { try { clearTimeout(KB_BRIDGE.abortTimer); } catch (err) { /* ignore */ } KB_BRIDGE.abortTimer = 0; }
  if (ctrl) {
    KB_BRIDGE.abort = ctrl;
    try {
      KB_BRIDGE.abortTimer = setTimeout(() => { try { ctrl.abort(); } catch (err) { /* ignore */ } }, 900);
      if (KB_BRIDGE.abortTimer && typeof KB_BRIDGE.abortTimer.unref === 'function') KB_BRIDGE.abortTimer.unref();
    } catch (err) { /* ignore */ }
  }
  const opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text }) };
  if (signal) opts.signal = signal;
  try {
    const p = fetchFn(base + '/api/typing', opts);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch (err) { /* 静默 */ }
}

/* ------------------------------------------------------------------ */
/* DOM 键盘输入：window capture / 隐藏 textarea / 指针绑定                 */
/* ------------------------------------------------------------------ */

function kbEditableNode(node) {
  let cur = node;
  for (let d = 0; cur && d < 5; d += 1) {
    if (cur.nodeType === 1) {
      const tag = cur.tagName ? String(cur.tagName).toUpperCase() : '';
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = String(cur.type || 'text').toLowerCase();
        if (type !== 'button' && type !== 'submit' && type !== 'reset' && type !== 'color'
          && type !== 'checkbox' && type !== 'radio' && type !== 'file' && type !== 'image'
          && type !== 'range' && type !== 'hidden') return true;
      } else if (cur.isContentEditable === true) {
        return true;
      } else if (typeof cur.getAttribute === 'function') {
        let ce = null;
        let role = null;
        try { ce = cur.getAttribute('contenteditable'); role = cur.getAttribute('role'); } catch (err) { /* ignore */ }
        if (ce !== null && ce !== 'false') return true;
        if (role === 'textbox' || role === 'searchbox') return true;
      }
    }
    cur = cur.parentElement || null;
  }
  return false;
}

function kbIsTextControlEvent(ev) {
  try {
    if (kbEditableNode(ev.target)) return true;
    if (typeof ev.composedPath === 'function') {
      const p = ev.composedPath();
      if (p && p.length && kbEditableNode(p[0])) return true;
    }
    if (typeof document !== 'undefined' && document && kbEditableNode(document.activeElement)) return true;
  } catch (err) { /* ignore */ }
  return false;
}

function kbIsActivator(node) {
  let cur = node;
  for (let d = 0; cur && d < 3; d += 1) {
    try {
      const tag = cur.tagName ? String(cur.tagName).toUpperCase() : '';
      if (tag === 'BUTTON' || tag === 'SUMMARY') return true;
      if (tag === 'A' && typeof cur.hasAttribute === 'function' && cur.hasAttribute('href')) return true;
      if (tag === 'INPUT') {
        const type = String(cur.type || 'text').toLowerCase();
        if (type === 'button' || type === 'submit' || type === 'reset' || type === 'image'
          || type === 'checkbox' || type === 'radio') return true;
      }
      if (typeof cur.getAttribute === 'function' && cur.getAttribute('role') === 'button') return true;
    } catch (err) { /* ignore */ }
    cur = cur.parentElement || null;
  }
  return false;
}

function kbHandleKeyDown(ev) {
  if (!ev || typeof ev.key !== 'string') return;
  const hub = KB_HUB;
  const key = ev.key;
  // 隐藏 textarea 聚焦时，Escape 释放焦点。必须放在 window capture 入口最前面：
  // 页面上其它 window/document capture 的 Escape（弹层关闭等）可能先截断事件，
  // 让事件到不了 textarea 自己的 keydown。第一次 Escape 只退出输入并拦下，第二次
  // （hub.bound 已清空）交回页面原有监听。
  if (key === 'Escape' && hub && hub.bound) {
    let active = false;
    try {
      active = !!(hub.textarea && typeof document !== 'undefined' && document.activeElement === hub.textarea);
    } catch (err) { active = false; }
    if (active || (hub.bound.state && hub.bound.state.focused)) {
      kbReleaseBound();
      try { if (typeof ev.preventDefault === 'function') ev.preventDefault(); } catch (err) { /* ignore */ }
      try {
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        else if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      } catch (err) { /* ignore */ }
      return;
    }
  }
  if (kbIsTextControlEvent(ev)) {
    // 隐藏 textarea / 页面其它输入控件：让原生事件处理；顺手在用户手势里解锁音频
    if (hub && hub.bound && hub.bound.state && hub.bound.state._cfg) kbAudioUnlock(hub.bound.state._cfg);
    return;
  }
  if (ev.isComposing || key === 'Process' || ev.keyCode === 229) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (key !== 'Enter' && key !== 'Backspace' && key.length !== 1) return;
  if (key === ' ' || key === 'Enter') {
    let act = null;
    try { act = document.activeElement; } catch (err) { act = null; }
    if (kbIsActivator(act) || kbIsActivator(ev.target)) return; // 不抢按钮/链接的 Space/Enter
  }
  const now = kbNowMs();
  const last = KB_LAST;
  if (!last || !last.state || now - last.atMs > KB_ACTIVE_MS) return;
  const st = last.state;
  if (st.focused) return; // 正常路径 activeElement=textarea 已提前返回；防御
  if (key === 'Enter') kbLiveInsert(st, '\n', 'enter');
  else if (key === 'Backspace') kbLiveBackspace(st);
  else kbLiveInsert(st, key, key === ' ' ? 'space' : 'char');
  try { if (typeof ev.preventDefault === 'function') ev.preventDefault(); } catch (err) { /* ignore */ }
  try {
    if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
    else if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
  } catch (err) { /* ignore */ }
}

function kbEnsureTextarea() {
  const hub = KB_HUB;
  if (!hub) return null;
  try {
    if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
    let ta = hub.textarea;
    if (ta && ta.isConnected !== false) return ta;
    if (!ta) {
      let prev = null;
      try { prev = document.getElementById('cyberprism-typing-input'); } catch (err) { prev = null; }
      ta = prev && String(prev.tagName || '').toUpperCase() === 'TEXTAREA' ? prev : document.createElement('textarea');
      if (!ta.id) ta.id = 'cyberprism-typing-input';
      let boundFlag = false;
      try { boundFlag = ta.getAttribute && ta.getAttribute('data-cyberprism-typing-input') === '1'; } catch (err) { boundFlag = false; }
      if (!boundFlag) {
        try {
          ta.setAttribute('data-cyberprism-typing-input', '1');
          ta.setAttribute('aria-hidden', 'true');
          ta.setAttribute('autocomplete', 'off');
          ta.setAttribute('autocapitalize', 'off');
          ta.setAttribute('autocorrect', 'off');
          ta.setAttribute('spellcheck', 'false');
          ta.setAttribute('tabindex', '-1');
          ta.setAttribute('enterkeyhint', 'enter');
          ta.tabIndex = -1;
          ta.spellcheck = false;
          ta.wrap = 'soft';
          ta.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:24px;margin:0;padding:0;border:0;outline:0;resize:none;overflow:hidden;opacity:0;background:transparent;color:transparent;caret-color:transparent;pointer-events:none;z-index:-1;font-family:"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif;line-height:1.4;white-space:pre-wrap;word-break:break-word;';
        } catch (err) { /* ignore */ }
        const parent = document.body || document.documentElement;
        if (prev !== ta || !ta.parentNode) {
          if (!parent) return null;
          try { if (ta.parentNode !== parent) parent.appendChild(ta); } catch (err) { return null; }
        }
      }
      hub.textarea = ta;
    } else {
      const parent = document.body || document.documentElement;
      if (parent && ta.parentNode !== parent) { try { parent.appendChild(ta); } catch (err) { /* ignore */ } }
    }
    if (!ta.__cyberKbBound) {
      ta.__cyberKbBound = true;
      const fire = (name) => (ev) => {
        const a = hub.api;
        if (a && typeof a[name] === 'function') a[name](ev);
      };
      ta.addEventListener('input', fire('textareaInput'));
      ta.addEventListener('compositionstart', fire('compositionStart'));
      ta.addEventListener('compositionupdate', fire('compositionUpdate'));
      ta.addEventListener('compositionend', fire('compositionEnd'));
      ta.addEventListener('blur', fire('textareaBlur'));
      ta.addEventListener('keydown', fire('textareaKeyDown'));
    }
    return ta;
  } catch (err) { return null; }
}

function kbUpdateTextareaStyle(ta, st) {
  const cfg = st._cfg;
  if (!ta || !ta.style || !cfg) return;
  let px = cfg.size;
  try {
    px = cfg.size * (st._lastScale || (2 / 3));
    const owner = st._owner;
    if (owner && owner.width > 0 && typeof owner.getBoundingClientRect === 'function') {
      const rect = owner.getBoundingClientRect();
      if (rect.width > 0) px *= rect.width / owner.width;
    }
  } catch (err) { /* ignore */ }
  px = Math.round(kbClamp(px, 12, 40));
  ta.style.fontSize = px + 'px';
  ta.style.fontFamily = KB_CJK_FONT;
  ta.style.lineHeight = Math.round(px * 1.44) + 'px';
  ta.style.width = Math.max(24, Math.round(px * 4)) + 'px';
  ta.style.height = Math.max(24, Math.round(px * 1.6)) + 'px';
}

function kbMoveTextarea(ta, st, clientX, clientY) {
  if (!ta || !ta.style) return;
  let x = 0;
  let y = 0;
  let havePoint = false;
  if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
    x = clientX + 6;
    y = clientY + 6;
    havePoint = true;
  } else {
    try {
      const owner = st._owner;
      if (owner && typeof owner.getBoundingClientRect === 'function') {
        const r = owner.getBoundingClientRect();
        x = r.left + r.width * 0.5;
        y = r.top + r.height * 0.75;
        havePoint = true;
      }
    } catch (err) { /* ignore */ }
  }
  if (!havePoint) return;
  try {
    const vw = (typeof window !== 'undefined' && window && window.innerWidth) || 1024;
    const vh = (typeof window !== 'undefined' && window && window.innerHeight) || 768;
    const w = parseFloat(ta.style.width) || 40;
    const h = parseFloat(ta.style.height) || 30;
    x = kbClamp(x, 0, Math.max(0, vw - w - 2));
    y = kbClamp(y, 0, Math.max(0, vh - h - 2));
  } catch (err) { /* ignore */ }
  ta.style.left = Math.round(x) + 'px';
  ta.style.top = Math.round(y) + 'px';
}

function kbBindState(state, canvas, clientX, clientY) {
  const hub = KB_HUB;
  if (!hub || !state) return false;
  const ta = kbEnsureTextarea();
  if (!ta) return false;
  let doc = null;
  try { doc = typeof document !== 'undefined' ? document : null; } catch (err) { doc = null; }
  const sameBound = !!(hub.bound && hub.bound.state === state);
  if (hub.bound && hub.bound.state !== state) {
    kbReleaseBound();
    if (hub.bound) kbOnTextareaBlur(null);
  }
  if (sameBound && doc && doc.activeElement === ta) {
    state.lastInput = state.time;
    hub.bound.owner = canvas;
    hub.bound.key = state._key;
    kbUpdateTextareaStyle(ta, state);
    kbMoveTextarea(ta, state, clientX, clientY);
    return true;
  }
  if (sameBound) {
    state.focused = true;
    hub.bound.owner = canvas;
    hub.bound.key = state._key;
  } else {
    if (state.mode === 'demo') kbStopDemo(state, state.time);
    state.composition = '';
    state.compositionActive = false;
    state._compBase = null;
    state.focused = true;
    hub.bound = { state: state, owner: canvas, key: state._key };
    try {
      ta.value = state.text;
      const n = ta.value.length;
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(n, n);
    } catch (err) { /* ignore */ }
  }
  state.lastInput = state.time;
  kbUpdateTextareaStyle(ta, state);
  kbMoveTextarea(ta, state, clientX, clientY);
  try { ta.focus({ preventScroll: true }); } catch (err) { try { ta.focus(); } catch (e2) { /* ignore */ } }
  return true;
}

function kbOnTextareaBlur() {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const B = hub.bound;
  hub.bound = null;
  const st = B.state;
  st.focused = false;
  st.composition = '';
  st.compositionActive = false;
  st._compBase = null;
  if (hub.textarea) {
    try { hub.textarea.value = st.text; } catch (err) { /* ignore */ }
  }
  st.lastInput = st.time;
  if (st.mode === 'empty' && st._cfg && st._cfg.demo) {
    st.nextDemoAt = Math.min(Number.isFinite(st.nextDemoAt) ? st.nextDemoAt : Infinity, st.time + 1.2);
  }
}

function kbReleaseBound() {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const ta = hub.textarea;
  let active = false;
  try { active = !!(ta && typeof document !== 'undefined' && document.activeElement === ta); } catch (err) { active = false; }
  if (active) {
    try { ta.blur(); } catch (err) { /* ignore */ }
  }
  if (hub.bound) kbOnTextareaBlur(null);
}

function kbWindowBlur() {
  const hub = KB_HUB;
  if (!hub) return;
  hub.pendingClick = null;
  if (hub.bound) kbReleaseBound();
}

function kbOnVisibility() {
  try {
    if (typeof document !== 'undefined' && document && document.hidden) kbWindowBlur();
  } catch (err) { /* ignore */ }
}

function kbTextareaInput(ev) {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const st = hub.bound.state;
  const ta = hub.textarea;
  if (!st || !ta) return;
  if (st.compositionActive || (ev && ev.isComposing)) {
    kbUpdatePreview(st, ta);
    st.lastInput = st.time;
    return;
  }
  st.composition = '';
  kbCommitTextareaValue(st, ta.value);
}

function kbUpdatePreview(st, ta) {
  const base = typeof st._compBase === 'string' ? st._compBase : st.text;
  let val = '';
  try { val = ta && typeof ta.value === 'string' ? ta.value : ''; } catch (err) { val = ''; }
  let comp = '';
  if (val.indexOf(base) === 0) comp = val.slice(base.length);
  else comp = val;
  st.composition = kbNormalizeText(comp);
}

function kbCompositionStart() {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const st = hub.bound.state;
  if (!st) return;
  st.compositionActive = true;
  st._compBase = st.text;
  st.composition = '';
  st.lastInput = st.time;
}

function kbCompositionUpdate(ev) {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const st = hub.bound.state;
  const ta = hub.textarea;
  if (!st) return;
  if (!st.compositionActive) {
    st.compositionActive = true;
    if (typeof st._compBase !== 'string') st._compBase = st.text;
  }
  if (ev && typeof ev.data === 'string') st.composition = kbNormalizeText(ev.data);
  else kbUpdatePreview(st, ta);
  st.lastInput = st.time;
}

function kbCompositionEnd(ev) {
  const hub = KB_HUB;
  if (!hub || !hub.bound) return;
  const st = hub.bound.state;
  const ta = hub.textarea;
  if (!st || !ta) return;
  st.compositionActive = false;
  st.composition = '';
  const base = typeof st._compBase === 'string' ? st._compBase : st.text;
  let val = '';
  try { val = typeof ta.value === 'string' ? ta.value : st.text; } catch (err) { val = st.text; }
  if (val === base && ev && typeof ev.data === 'string' && ev.data.length) {
    // 某些环境 value 尚未更新：用 data 兜底，随后 input 事件会幂等重放同一个值
    val = base + ev.data;
    try { ta.value = val; if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(val.length, val.length); } catch (err) { /* ignore */ }
  }
  st._compBase = null;
  kbCommitTextareaValue(st, val);
}

function kbTextareaKeyDown(ev) {
  if (!ev || ev.key !== 'Escape') return;
  const hub = KB_HUB;
  if (hub && hub.bound && hub.textarea) kbReleaseBound();
}

function kbPointerPoint(ev, canvas) {
  let cx = Number(ev && ev.clientX);
  let cy = Number(ev && ev.clientY);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
  try {
    if (canvas && typeof canvas.getBoundingClientRect === 'function' && canvas.width > 0 && canvas.height > 0) {
      const r = canvas.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        return { x: (cx - r.left) * canvas.width / r.width, y: (cy - r.top) * canvas.height / r.height };
      }
    }
  } catch (err) { /* ignore */ }
  return { x: cx, y: cy };
}

function kbPointerDown(ev, canvas) {
  if (!ev) return;
  if (typeof ev.button === 'number' && ev.button !== 0) return;
  const hub = KB_HUB;
  if (!hub) return;
  const bucket = kbBucket(canvas);
  const now = kbNowMs();
  if (!bucket || !bucket.lastKey || now - bucket.lastAtMs > KB_ACTIVE_MS) return;
  const pt = kbPointerPoint(ev, canvas);
  let chosen = null;
  let best = -1;
  if (pt) {
    bucket.states.forEach((st) => {
      if (now - st._lastDrawMs > KB_ACTIVE_MS) return;
      const h = st._hit;
      if (h && pt.x >= h.x0 && pt.x <= h.x1 && pt.y >= h.y0 && pt.y <= h.y1) {
        if (st._drawSeq > best) { best = st._drawSeq; chosen = st; }
      }
    });
  }
  if (!chosen) chosen = bucket.states.get(bucket.lastKey) || null;
  if (!chosen) return;
  bucket.lastKey = chosen._key;
  bucket.lastAtMs = now;
  KB_LAST = { state: chosen, owner: canvas, key: chosen._key, atMs: now, seq: chosen._drawSeq || 0 };
  if (chosen._cfg) kbAudioUnlock(chosen._cfg);
  let pid;
  try { pid = ev.pointerId; } catch (err) { pid = undefined; }
  hub.pendingClick = {
    state: chosen, owner: canvas,
    x: pt ? pt.x : 0, y: pt ? pt.y : 0,
    cx: Number(ev.clientX) || 0, cy: Number(ev.clientY) || 0,
    at: now, pointerId: pid,
  };
  kbBindState(chosen, canvas, Number(ev.clientX) || 0, Number(ev.clientY) || 0);
}

function kbPointerUp(ev, canvas) {
  const hub = KB_HUB;
  if (!hub || !hub.pendingClick) return;
  const pc = hub.pendingClick;
  hub.pendingClick = null;
  if (pc.owner !== canvas) return;
  if (ev && typeof ev.pointerId === 'number' && typeof pc.pointerId === 'number' && ev.pointerId !== pc.pointerId) return;
  if (kbNowMs() - pc.at > 1400) return;
  if (ev) {
    const cx = Number(ev.clientX);
    const cy = Number(ev.clientY);
    if (Number.isFinite(cx) && Number.isFinite(cy)) {
      const dx = cx - pc.cx;
      const dy = cy - pc.cy;
      if (dx * dx + dy * dy > 144) return; // 拖拽/选择不抢焦点
    }
  }
  const ta = hub.textarea;
  if (!ta) return;
  let active = false;
  try { active = document.activeElement === ta; } catch (err) { active = false; }
  if (!active || !hub.bound || hub.bound.state !== pc.state) {
    kbBindState(pc.state, canvas, Number(ev && ev.clientX) || 0, Number(ev && ev.clientY) || 0);
  }
}

function kbPointerCancel() {
  if (KB_HUB) KB_HUB.pendingClick = null;
}

function kbAttachCanvas(canvas) {
  const hub = KB_HUB;
  if (!hub || !canvas || typeof canvas.addEventListener !== 'function') return;
  try {
    if (!hub.canvasSet) hub.canvasSet = new WeakSet();
    if (hub.canvasSet.has(canvas)) return;
    hub.canvasSet.add(canvas);
    const down = (ev) => { const a = hub.api; if (a && a.pointerDown) a.pointerDown(ev, canvas); };
    const up = (ev) => { const a = hub.api; if (a && a.pointerUp) a.pointerUp(ev, canvas); };
    const cancel = () => { hub.pendingClick = null; };
    canvas.addEventListener('pointerdown', down, true);
    canvas.addEventListener('pointerup', up, true);
    canvas.addEventListener('pointercancel', cancel, true);
    kbAttachHostAlias(canvas);
  } catch (err) { /* ignore */ }
}

/* 有些宿主（主页模拟器）把场景画到离屏 canvas 再投影到可见 canvas；点击发生
   在可见画布上。源画布通过 hostCanvas 属性声明可见宿主，这里把 pointer 事件
   转给源画布的状态桶，于是点击可见画面也能聚焦隐藏 textarea（中文 IME）。 */
function kbAttachHostAlias(canvas) {
  const hub = KB_HUB;
  if (!hub || !canvas) return;
  let visible = null;
  try { visible = canvas.__cyberprismHostCanvas || null; } catch (err) { visible = null; }
  if (!visible || visible === canvas || typeof visible.addEventListener !== 'function') return;
  try {
    if (!hub.aliasCanvasSet) hub.aliasCanvasSet = new WeakSet();
    if (hub.aliasCanvasSet.has(canvas)) return;
    hub.aliasCanvasSet.add(canvas);
    const down = (ev) => { const a = hub.api; if (a && a.pointerDown) a.pointerDown(ev, canvas); };
    visible.addEventListener('pointerdown', down, true);
    // 主页模拟器在 pointerdown 时把指针捕获到外层 stage，pointerup 不会再经过
    // 可见 canvas；在 window capture 统一收尾，否则 pointerdown 获得的焦点会被
    // 随后的浏览器默认聚焦抢走，textarea 失焦（中文输入法无法输入）。
    if (!hub.aliasWindowBound && typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
      hub.aliasWindowBound = true;
      window.addEventListener('pointerup', (ev) => {
        const a = hub.api;
        const pc = hub.pendingClick;
        if (a && a.pointerUp && pc && pc.owner && pc.owner.__cyberprismHostCanvas) a.pointerUp(ev, pc.owner);
      }, true);
      window.addEventListener('pointercancel', () => {
        const pc = hub.pendingClick;
        if (pc && pc.owner && pc.owner.__cyberprismHostCanvas) hub.pendingClick = null;
      }, true);
    }
  } catch (err) { /* ignore */ }
}

function kbMapHit(x, y, size, baseM) {
  let x0 = x - size / 2;
  let y0 = y - size / 2;
  let x1 = x + size / 2;
  let y1 = y + size / 2;
  try {
    if (baseM && typeof baseM === 'object') {
      const a = Number(baseM.a), b = Number(baseM.b), c = Number(baseM.c);
      const d = Number(baseM.d), e = Number(baseM.e), f = Number(baseM.f);
      if ([a, b, c, d, e, f].every(Number.isFinite)) {
        const pts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < 4; i += 1) {
          const px = a * pts[i][0] + c * pts[i][1] + e;
          const py = b * pts[i][0] + d * pts[i][1] + f;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
        return { x0: minX, y0: minY, x1: maxX, y1: maxY };
      }
    }
  } catch (err) { /* ignore */ }
  return { x0: x0, y0: y0, x1: x1, y1: y1 };
}

/* ------------------------------------------------------------------ */
/* 一套 window 监听（固定 hub 防止重复加载重复绑定，新实例接管 api）         */
/* ------------------------------------------------------------------ */

const KB_HUB = (() => {
  if (typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return null;
  try {
    let hub = window.__cyberprismKeyboardTypingV1;
    if (!hub) {
      hub = {
        api: null,
        canvasSet: new WeakSet(),
        textarea: null,
        audio: null,
        bound: null,
        pendingClick: null,
      };
      hub.onKeyDown = (ev) => { const a = hub.api; if (a && a.keyDown) a.keyDown(ev); };
      hub.onWindowBlur = () => { const a = hub.api; if (a && a.windowBlur) a.windowBlur(); };
      hub.onVisibility = () => { const a = hub.api; if (a && a.visibility) a.visibility(); };
      window.addEventListener('keydown', hub.onKeyDown, true);
      window.addEventListener('blur', hub.onWindowBlur, false);
      try {
        if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
          document.addEventListener('visibilitychange', hub.onVisibility, false);
        }
      } catch (err) { /* ignore */ }
      window.__cyberprismKeyboardTypingV1 = hub;
    }
    if (!hub.canvasSet) hub.canvasSet = new WeakSet();
    return hub;
  } catch (err) { return null; }
})();

if (KB_HUB) {
  try {
    const hub = KB_HUB;
    if (hub.bound) {
      const oldTa = hub.textarea;
      let active = false;
      try { active = !!(oldTa && typeof document !== 'undefined' && document.activeElement === oldTa); } catch (err) { active = false; }
      if (active) { try { oldTa.blur(); } catch (err) { /* ignore */ } }
      hub.bound = null;
    }
    hub.pendingClick = null;
    hub.api = {
      keyDown: kbHandleKeyDown,
      windowBlur: kbWindowBlur,
      visibility: kbOnVisibility,
      pointerDown: kbPointerDown,
      pointerUp: kbPointerUp,
      pointerCancel: kbPointerCancel,
      textareaInput: kbTextareaInput,
      compositionStart: kbCompositionStart,
      compositionUpdate: kbCompositionUpdate,
      compositionEnd: kbCompositionEnd,
      textareaBlur: kbOnTextareaBlur,
      textareaKeyDown: kbTextareaKeyDown,
    };
    // 非合同调试入口（测试/排查用）
    hub.debugState = (canvas, slot) => kbFindState(canvas, slot);
    hub.debugLast = () => (KB_LAST ? KB_LAST.state : null);
    hub.debugPeek = (canvas, slot) => {
      const st = kbFindState(canvas, slot);
      if (!st) return null;
      const layout = st._layout;
      return {
        text: st.text,
        charCount: Array.from(st.text).length,
        mode: st.mode,
        demoPhase: st.demoPhase,
        demoLine: st.demoLine,
        focused: !!st.focused,
        composing: st.composition || '',
        compositionActive: !!st.compositionActive,
        lastInput: st.lastInput,
        time: st.time,
        scroll: st.scroll,
        fadeP: st._frameFadeP || 0,
        particles: st._frameFx ? st._frameFx.particles : 0,
        lines: layout ? layout.lines.length : 0,
        visibleLines: layout ? layout.nVisible : 0,
      };
    };
  } catch (err) { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/* 对外 draw（320 逻辑坐标）                                             */
/* ------------------------------------------------------------------ */

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x?:number,y?:number,size?:number,tt?:number,sp?:number,phase?:number,el?:object,slot?:any,count?:number,alpha?:number}} options
 */
export function draw(ctx, options = {}) {
  if (!ctx || typeof ctx.save !== 'function' || typeof ctx.restore !== 'function' || typeof ctx.beginPath !== 'function'
    || typeof ctx.translate !== 'function' || typeof ctx.scale !== 'function' || typeof ctx.rect !== 'function') return;
  const opt = options && typeof options === 'object' ? options : {};
  const nx = Number(opt.x);
  const ny = Number(opt.y);
  const ns = Number(opt.size);
  const ntt = Number(opt.tt);
  const nsp = Number(opt.sp);
  const na = Number(opt.alpha);
  const x = Number.isFinite(nx) ? nx : 160;
  const y = Number.isFinite(ny) ? ny : 160;
  const size = Number.isFinite(ns) && ns > 0 ? ns : 160;
  const tt = Number.isFinite(ntt) ? ntt : 0;
  const sp = Number.isFinite(nsp) ? nsp : 1;
  const alpha = Number.isFinite(na) ? kbClamp(na, 0, 1) : 1;
  if (alpha <= 0.002) return;

  const cfg = kbReadConfig(opt.el);
  const slot = opt.slot === undefined || opt.slot === null ? 0 : opt.slot;
  const sc = size / 240;
  const time = tt * sp;

  let baseM = null;
  try { if (typeof ctx.getTransform === 'function') baseM = ctx.getTransform(); } catch (err) { baseM = null; }

  const host = kbHostOf(ctx);
  let st = null;
  if (host) st = kbStateFor(host, slot);
  if (!st) st = kbNewState(null, String(slot));
  st._cfg = cfg;
  st._lastScale = sc;
  if (host && KB_HUB) kbAttachCanvas(host);
  if (KB_HUB) kbEnsureTextarea();

  let dtForState = 0;
  if (!st._hasInit) {
    kbInitState(st, cfg, time);
  } else {
    const rawDt = time - st.time;
    if (rawDt < -1e-6) {
      kbShiftTimers(st, rawDt);
      st.time = time;
      dtForState = 0;
    } else {
      st.time = time;
      dtForState = rawDt > 0 ? rawDt : 0;
    }
  }
  st._cfg = cfg;
  if (dtForState > 0.35) dtForState = 0.35;
  // 先推进演示/淡出时钟，再布局（演示新字符本帧即可见）
  kbAdvanceState(st, cfg, time);
  let fontBeforeLayout = null;
  try { fontBeforeLayout = ctx.font; } catch (err) { fontBeforeLayout = null; }
  const layout = kbBuildLayout(ctx, st, cfg);
  // layout 构建会用 ctx.measureText 并临时设置 font；这里立即还原，避免把状态泄漏给调用方/其它元素
  if (fontBeforeLayout !== null) { try { ctx.font = fontBeforeLayout; } catch (err) { /* ignore */ } }
  kbUpdateScroll(st, layout, dtForState);
  const fadeP = kbGetFadeP(st, cfg, time);
  st._frameFadeP = fadeP;
  st._frameFx = { particles: 0 };

  const nowMs = kbNowMs();
  st._hit = kbMapHit(x, y, size, baseM);
  st._lastDrawMs = nowMs;
  st._drawSeq = (KB_DRAW_SEQ += 1);
  if (host) {
    const bucket = kbBucket(host);
    if (bucket) {
      bucket.lastKey = st._key;
      bucket.lastAtMs = nowMs;
    }
  }
  KB_LAST = { state: st, owner: host, key: st._key, atMs: nowMs, seq: st._drawSeq };

  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.translate(-240, -240);
    if (cfg.mirror) {
      ctx.translate(KB_DESIGN, 0);
      ctx.scale(-1, 1);
    }
    ctx.beginPath();
    ctx.rect(0, 0, KB_DESIGN, KB_DESIGN);
    if (typeof ctx.clip === 'function') ctx.clip();
    const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
    ctx.globalAlpha = prevAlpha * alpha;

    if (cfg.backdrop) {
      kbDrawBackdropBase(ctx, cfg);
      kbDrawDust(ctx, cfg, time, st);
      kbPaintPanel(ctx, cfg, time);
      kbDrawInnerMotes(ctx, cfg, time, st);
      kbDrawHeader(ctx, cfg, st, time);
      kbDrawPlaceholder(ctx, cfg, st, time);
    }
    kbDrawTyped(ctx, cfg, st, layout, time, fadeP);
    if (cfg.backdrop) kbDrawFooter(ctx, cfg, st);
  } finally {
    ctx.restore();
  }
}
