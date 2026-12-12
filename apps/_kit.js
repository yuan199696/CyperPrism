/**
 * Shared canvas helpers for plug-in apps in `apps/`.
 * Keep this file small and dependency-free so app folders stay portable.
 */

import { ELEMENT_BY_KIND, fishPackFor } from './elements/index.js';

export const W = 320;
export const H = 320;
export const TAU = Math.PI * 2;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function rgba(hex, alpha) {
  const s = String(hex || '').replace('#', '');
  if (s.length !== 6) return `rgba(38,247,255,${alpha})`;
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function base(ctx) {
  ctx.fillStyle = '#02050a';
  ctx.fillRect(0, 0, W, H);
}

export function hud(ctx, color = 'rgba(120,240,255,0.24)') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  const c = 10;
  const len = 16;
  ctx.beginPath();
  ctx.moveTo(c, c + len); ctx.lineTo(c, c); ctx.lineTo(c + len, c);
  ctx.moveTo(W - c - len, c); ctx.lineTo(W - c, c); ctx.lineTo(W - c, c + len);
  ctx.moveTo(c, H - c - len); ctx.lineTo(c, H - c); ctx.lineTo(c + len, H - c);
  ctx.moveTo(W - c - len, H - c); ctx.lineTo(W - c, H - c); ctx.lineTo(W - c, H - c - len);
  ctx.stroke();
  ctx.restore();
}

export function sevenSeg(ctx, x, y, w, h, digit, on, off) {  const segs = {
    0: [1, 1, 1, 1, 1, 1, 0],
    1: [0, 1, 1, 0, 0, 0, 0],
    2: [1, 1, 0, 1, 1, 0, 1],
    3: [1, 1, 1, 1, 0, 0, 1],
    4: [0, 1, 1, 0, 0, 1, 1],
    5: [1, 0, 1, 1, 0, 1, 1],
    6: [1, 0, 1, 1, 1, 1, 1],
    7: [1, 1, 1, 0, 0, 0, 0],
    8: [1, 1, 1, 1, 1, 1, 1],
    9: [1, 1, 1, 1, 0, 1, 1],
  }[digit] || [0, 0, 0, 0, 0, 0, 0];

  const t = Math.max(4, Math.floor(w / 5));
  const half = Math.floor((h - 3 * t) / 2);
  const bars = [
    [x + t, y, w - 2 * t, t],
    [x + w - t, y + t, t, half],
    [x + w - t, y + t + half + t, t, half],
    [x + t, y + h - t, w - 2 * t, t],
    [x, y + t + half + t, t, half],
    [x, y + t, t, half],
    [x + t, y + Math.floor(h / 2) - Math.floor(t / 2), w - 2 * t, t],
  ];

  bars.forEach((b, i) => {
    ctx.fillStyle = segs[i] ? on : off;
    ctx.fillRect(b[0], b[1], b[2], b[3]);
  });
}

/* --------------------------------------------------------------------------
   Custom board scene (type = "custom")
   A compact spec string shared by the browser preview and the firmware:
   "shape,motion,x,y,size,color,speed,phase;..."
   shape  : 0 dot · 1 ring · 2 bar · 3 cross
   motion : 0 still · 1 orbit · 2 pulse · 3 drift
   color  : 0 fg · 1 accent · 2 white
   -------------------------------------------------------------------------- */

export function parseCustomSpec(spec) {
  return String(spec || '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith('@'))
    .map((part) => {
      const a = part.split(',');
      const lineModeRaw = a[14];
      const lineMode = lineModeRaw === undefined || lineModeRaw === ''
        ? undefined
        : Number(lineModeRaw) === 0 ? 'solid' : 'gradient';
      let customRuntime;
      let customParams = {};
      if (a[18]) {
        try {
          const payload = JSON.parse(decodeURIComponent(a[18]));
          if (payload?.runtime?.dynamic) {
            customRuntime = payload.runtime;
            customParams = payload.params && typeof payload.params === 'object' ? payload.params : {};
            if (payload.label) customParams.__label = String(payload.label);
            if (payload.uid) customParams.__uid = String(payload.uid);
          }
        } catch {
          customRuntime = undefined;
        }
      }
      const el = {
        shape: clamp(Math.round(Number(a[0]) || 0), 0, 32767),
        motion: Math.min(3, Math.max(0, Number(a[1]) || 0)),
        x: clamp(Math.round(Number(a[2]) || 160), 0, 319),
        y: clamp(Math.round(Number(a[3]) || 160), 0, 319),
        size: clamp(Math.round(Number(a[4]) || 10), 1, 240),
        color: clamp(Number(a[5]) || 0, 0, 2),
        speed: clamp(Number(a[6]) || 1, 0.1, 3),
        phase: Number(a[7]) || 0,
        count: clamp(Math.round(Number(a[8]) || 1), 1, 140),
        trail: clamp(Math.round(Number(a[9]) || 0), 0, 100),
        species: clamp(Math.round(Number(a[10]) || 0), 0, 3),
        eat: Number(a[11]) ? 1 : 0,
        random: Number(a[12]) ? 1 : 0,
        style: clamp(Number(a[13]) || 0, 0, 1),
        lineMode,
        lineColorA: normalizeHexColor(a[15]) || undefined,
        lineColorB: normalizeHexColor(a[16]) || undefined,
        randomSize: Number(a[17]) ? 1 : 0,
      };
      if (customRuntime) {
        el.customRuntime = customRuntime;
        if (customParams.__label) el.label = customParams.__label;
        if (customParams.__uid) el.uid = customParams.__uid;
        for (const param of customRuntime.params || []) {
          if (customParams[param.key] !== undefined) el[param.key] = customParams[param.key];
        }
      }
      return el;
    });
}

function normalizeHexColor(value) {
  const s = String(value || '').trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(s)) return `#${s.toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(s)) return `#${s.split('').map((ch) => ch + ch).join('').toUpperCase()}`;
  return null;
}

export function parseCustomBackground(spec) {
  const part = String(spec || '')
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith('@bg'));
  if (!part) return null;
  const a = part.split(',');
  if (a.length < 3) return null;
  const rawTop = normalizeHexColor(a[1]);
  const rawBottom = normalizeHexColor(a[2]);
  const top = rawTop || clamp(Number(a[1]) || 0, 0, 2);
  const bottom = rawBottom || clamp(Number(a[2]) || 0, 0, 2);
  const solid = String(top).toLowerCase() === String(bottom).toLowerCase();
  return { top, bottom, mode: solid ? 'solid' : 'gradient' };
}

export function serializeCustomSpec(elements, background) {
  const items = (elements || [])
    .map((el) => {
      const fields = [
        el.shape,
        el.motion,
        el.x,
        el.y,
        el.size,
        el.color,
        Number(el.speed || 1).toFixed(2),
        Number(el.phase || 0).toFixed(2),
        el.count ?? 1,
        el.trail ?? 0,
        el.species ?? 0,
        el.eat ? 1 : 0,
        el.random ? 1 : 0,
        el.style ?? 0,
      ];
      // 线条鱼可选线色：0 单色 / 1 渐变；后面是两个 #RRGGBB（不带 #）。
      if (Number(el.shape) === 5 && Number(el.style) === 1 && (el.lineMode || el.lineColorA || el.lineColorB || el.randomSize)) {
        fields.push(el.lineMode === 'solid' ? 0 : 1);
        fields.push(String(el.lineColorA || '').replace('#', ''));
        fields.push(String(el.lineColorB || '').replace('#', ''));
        fields.push(el.randomSize ? 1 : 0);
      }
      // 导入式自定义元素：附加运行时描述和参数，供本地/远程预览使用。
      if (el.customRuntime?.dynamic) {
        const params = {};
        for (const param of el.customRuntime.params || []) params[param.key] = el[param.key];
        while (fields.length < 18) fields.push('');
        fields[18] = encodeURIComponent(JSON.stringify({
          runtime: el.customRuntime,
          params,
          label: el.label || '',
          uid: el.uid || '',
        }));
      }
      return fields.join(',');
    });
  if (background) items.unshift(`@bg,${background.top},${background.bottom}`);
  return items.join(';');
}

function toRgb(hex) {
  const s = String(hex || '').replace('#', '');
  if (s.length !== 6) return [38, 247, 255];
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

/** Small deterministic hash used by random-swimming fish (per lap seed). */
function hash32(n) {
  let h = Math.imul(n | 0, 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

function mixHex(a, b, t) {
  const A = toRgb(a);
  const B = toRgb(b);
  return [
    Math.round(A[0] + (B[0] - A[0]) * t),
    Math.round(A[1] + (B[1] - A[1]) * t),
    Math.round(A[2] + (B[2] - A[2]) * t),
  ];
}

const customModuleCache = new Map();

/** 预加载导入元素的 JS 渲染模块；只允许加载 imported 目录下的源码。 */
export function preloadCustomRuntime(runtime) {
  const url = String(runtime?.jsUrl || '');
  if (!url.startsWith('/apps/elements/imported/')) return Promise.resolve(null);
  if (customModuleCache.has(url)) return customModuleCache.get(url).promise;
  const entry = { renderer: null, error: null };
  entry.promise = import(url).then((mod) => {
    const entryName = String(runtime?.jsEntry || 'draw');
    entry.renderer = mod?.[entryName] || mod?.default?.[entryName] || mod?.default || mod?.draw || null;
    return entry.renderer;
  }).catch((error) => {
    entry.error = error;
    return null;
  });
  customModuleCache.set(url, entry);
  return entry.promise;
}

function customRendererFor(runtime) {
  const url = String(runtime?.jsUrl || '');
  if (!url.startsWith('/apps/elements/imported/')) return null;
  const entry = customModuleCache.get(url);
  if (!entry) {
    preloadCustomRuntime(runtime);
    return null;
  }
  return entry.renderer;
}

function drawCustomRuntime(ctx, el, { x, y, size, alpha, tt, sp, fg, accent, palette }) {
  const runtime = el.customRuntime;
  const renderer = customRendererFor(runtime);
  if (typeof renderer !== 'function') return;
  const params = {};
  for (const param of runtime.params || []) params[param.key] = el[param.key];
  const colorAHex = normalizeHexColor(params.lineColorA)
    || normalizeHexColor(params.colorA)
    || normalizeHexColor(params.color)
    || palette[Number(el.color) % 3]
    || fg;
  const solid = params.lineMode === 'solid';
  const colorBHex = solid
    ? colorAHex
    : (normalizeHexColor(params.lineColorB)
      || normalizeHexColor(params.colorB)
      || palette[(Number(el.color) + 1) % 3]
      || accent);
  const options = {
    ...params,
    x,
    y,
    size,
    count: Number(el.count) || 1,
    speed: sp,
    phase: Number(el.phase) || 0,
    color: colorAHex,
    colorA: toRgb(colorAHex),
    colorB: toRgb(colorBHex),
    colorAHex,
    colorBHex,
    alpha,
    tt,
    t: tt,
    elapsed: tt * sp,
    sp,
    width: W,
    height: H,
    el,
  };
  try {
    renderer(ctx, options);
  } catch {
    /* 单个自定义元素的渲染错误不应中断整个场景 */
  }
}

export function drawCustom(ctx, spec, now, options = {}) {
  const fg = options.fg || '#26F7FF';
  const accent = options.accent || '#FF2D95';
  const speed = Number(options.speed) || 1;
  const bright = clamp(Number(options.brightness ?? 100), 10, 100) / 100;
  const t = now / 1000;
  const palette = [fg, accent, '#FFFFFF'];

  // 每帧先铺不透明黑底，避免半透明渐变逐帧叠加变亮
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  const bg = parseCustomBackground(spec);
  if (bg) {
    const top = typeof bg.top === 'string' ? normalizeHexColor(bg.top) || fg : palette[bg.top] || fg;
    const bottom = typeof bg.bottom === 'string' ? normalizeHexColor(bg.bottom) || top : palette[bg.bottom] || top;
    const alpha = bright * 0.22;
    if (top.toLowerCase() === bottom.toLowerCase()) {
      const c = toRgb(top);
      ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      for (let y = 0; y < H; y++) {
        const c = mixHex(top, bottom, y / (H - 1));
        // 与固件一致：背景压暗到约 22%，避免抢主体
        ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
        ctx.fillRect(0, y, W, 1);
      }
    }
  }

  const tri = (x1, y1, x2, y2, x3, y3) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();
  };

  for (const el of parseCustomSpec(spec)) {
    const sp = el.speed * speed;
    const isFish = el.shape === 5;
    const isCustom = Boolean(el.customRuntime?.dynamic);
    const ghosts = isCustom || isFish || el.shape === 4 || el.trail === 0 ? 1 : 4;
    const baseColor = palette[el.color] || fg;

    for (let g = ghosts - 1; g >= 0; g--) {
      const tt = t - g * 0.1;
      let x = el.x;
      let y = el.y;
      let size = el.size;
      let fishDir = 1;
      if (isCustom) {
        // 导入元素自己决定如何使用 x / y / size / 参数。
      } else if (isFish) {
        const span = W + 120;
        const total = tt * sp * 90 + el.phase * 100 + 1000;
        const lap = Math.floor(total / span);
        if (el.random) {
          const prog = total - lap * span;
          const h = hash32(lap + Math.floor(el.phase * 100));
          fishDir = (h & 1) ? 1 : -1;
          x = fishDir > 0 ? prog - 60 : W + 60 - prog;
          y = 40 + ((h >>> 8) % 240) + Math.sin(tt * 1.6 + ((h >>> 16) % 628) / 100) * 10;
        } else {
          const adv = total % span;
          fishDir = el.phase >= Math.PI ? -1 : 1;
          x = fishDir > 0 ? adv - 60 : W + 60 - adv;
          y = el.y + Math.sin(tt * 1.8 * sp + el.phase) * 8;
        }
        if (el.randomSize && Number(el.style) === 1) {
          const h = hash32(lap + Math.floor(el.phase * 100) + 977);
          const scale = 55 + ((h >>> 8) % 91);
          size = Math.max(4, Math.min(80, Math.round((el.size * scale) / 100)));
        }
      } else if (el.motion === 1) {
        const a = tt * sp + el.phase;
        x = 160 + Math.cos(a) * el.size;
        y = 160 + Math.sin(a) * el.size;
        size = 4;
      } else if (el.motion === 2) {
        size = Math.max(1, Math.round(el.size * (0.7 + 0.3 * Math.sin(tt * sp + el.phase))));
      } else if (el.motion === 3) {
        y = el.y + Math.sin(tt * sp + el.phase) * 30;
      }

      const alpha = bright * (g > 0 ? 1 - g * 0.22 : 1);
      const color = baseColor;
      ctx.strokeStyle = rgba(color, alpha);
      ctx.fillStyle = rgba(color, alpha);
      ctx.lineWidth = 2;

      if (isCustom) {
        drawCustomRuntime(ctx, el, { x, y, size, alpha, tt, sp, fg, accent, palette });
      } else if (isFish) {
        const pack = fishPackFor(el);
        if (pack.style === 1) {
          const hasLineColors = el.lineMode || el.lineColorA || el.lineColorB;
          const solid = el.lineMode === 'solid';
          const customA = normalizeHexColor(el.lineColorA);
          const customB = normalizeHexColor(el.lineColorB);
          const toLineRgb = (hex, fallback = fg) => toRgb(normalizeHexColor(hex) || fallback);
          const colorA = customA
            ? toLineRgb(customA)
            : (hasLineColors ? toLineRgb(fg) : toLineRgb(palette[Number(el.color) % 3], fg));
          const colorB = solid
            ? colorA
            : (customB
              ? toLineRgb(customB)
              : (hasLineColors ? toLineRgb(accent) : toLineRgb(palette[(Number(el.color) + 1) % 3], accent)));
          pack.draw(ctx, {
            x,
            y,
            size,
            len: size * 3.3,
            dir: fishDir,
            phase: el.phase,
            colorA,
            colorB,
            t: tt * sp,
            small: false,
          });
        } else {
          pack.draw(ctx, {
            x,
            y,
            dir: fishDir,
            size,
            wag: Math.sin(tt * (6.5 + size * 0.4) + el.phase) * (size * 0.4),
          });
        }
      } else {
        const pack = ELEMENT_BY_KIND.get(Number(el.shape));
        if (pack) {
          pack.draw(ctx, {
            x,
            y,
            size,
            color,
            alpha,
            tt,
            sp,
            phase: el.phase,
            count: el.count,
            el,
          });
        }
      }
    }
  }
}
