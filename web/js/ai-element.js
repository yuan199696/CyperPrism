/**
 * AI 创意元素：把模型返回的受限矢量描述转换为 CyberPrism 元素 AST，
 * 并提供卡片预览绘制与演示模式（无需 API Key）的示例结果。
 */

export const AI_ELEMENT_FORMAT = 'CyberPrism DIY Element';
export const AI_DEFAULT_CATEGORY = 'AI创意';

/* 设计画布与点数上限由「当前烧录目标」动态决定；这里仅作为默认回退。 */
let designWidth = 320;
let designHeight = 320;
let maxPointsLimit = 64;
const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeHex(value, fallback = '#26F7FF') {
  const text = String(value || '').trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(text)) return `#${text.toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(text)) return `#${text.split('').map((c) => c + c).join('').toUpperCase()}`;
  return fallback;
}

function colorOrEmpty(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return normalizeHex(text, '');
}

function colorToUnit(hex) {
  const value = normalizeHex(hex, '#26F7FF').replace('#', '');
  return [
    parseInt(value.slice(0, 2), 16) / 255,
    parseInt(value.slice(2, 4), 16) / 255,
    parseInt(value.slice(4, 6), 16) / 255,
  ];
}

/* ---- AI 元素的可选「全息增强」字段：辉光 / 96 粒子池 / IMU·BOOT 交互 ---- */

function normalizeGlow(input, accent) {
  const fallbackColor = normalizeHex(accent, '#26F7FF');
  if (input === false) {
    return { enabled: false, radius: 8, color: fallbackColor, strength: 0.6 };
  }
  const src = input && typeof input === 'object' ? input : {};
  return {
    enabled: input === undefined || input === true ? true : src.enabled !== false,
    radius: clamp(number(src.radius, 8), 2, 24),
    color: normalizeHex(src.color, fallbackColor),
    strength: clamp(number(src.strength, 0.62), 0.15, 1),
  };
}

function normalizeParticles(input, accent) {
  const src = input && typeof input === 'object' ? input : {};
  const enabled = input === true || (input && typeof input === 'object' && input.enabled !== false);
  const modes = ['aura', 'rise', 'orbit', 'spark'];
  const rawColors = Array.isArray(src.colors)
    ? src.colors
    : (typeof src.color === 'string' ? [src.color] : []);
  let colors = rawColors.map((c) => normalizeHex(c, '')).filter(Boolean).slice(0, 3);
  if (!colors.length) colors = [normalizeHex(accent, '#FFC14D'), '#FFFFFF'];
  return {
    enabled,
    mode: modes.includes(src.mode) ? src.mode : 'aura',
    rate: clamp(number(src.rate, 7), 1, 24),
    life: clamp(number(src.life, 1.4), 0.3, 3.5),
    size: clamp(number(src.size, 2.2), 1, 5),
    speed: clamp(number(src.speed, 18), 4, 90),
    glow: clamp(number(src.glow, 1.0), 0.3, 1.8),
    colors,
  };
}

function normalizeInteraction(input) {
  const src = input && typeof input === 'object' ? input : {};
  let tilt = 1;
  if (src.tilt === false) tilt = 0;
  else if (src.tilt === true || src.tilt === undefined) tilt = 1;
  else tilt = clamp(number(src.tilt, 1), 0, 1.5);
  return {
    tilt,
    shake: src.shake !== false,
    shortPress: src.shortPress === 'none' ? 'none' : 'glow',
    longPress: src.longPress === 'none' ? 'none' : 'mirror',
  };
}

function roundPoint(x, y) {
  return [clamp(Math.round(number(x)), 0, designWidth), clamp(Math.round(number(y)), 0, designHeight)];
}

function pointsFromPairs(raw, maxPoints = maxPointsLimit) {
  if (!Array.isArray(raw)) return [];
  const pts = [];
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) pts.push(roundPoint(item[0], item[1]));
    else if (item && typeof item === 'object') pts.push(roundPoint(item.x, item.y));
    if (pts.length >= maxPoints) break;
  }
  return pts;
}

function ellipsePoints(cx, cy, rx, ry, rotation = 0, segments = 32) {
  const n = clamp(Math.round(number(segments, 32)), 10, 64);
  const rad = number(rotation) * Math.PI / 180;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * TAU;
    const x = rx * Math.cos(a);
    const y = ry * Math.sin(a);
    out.push(roundPoint(cx + x * Math.cos(rad) - y * Math.sin(rad), cy + x * Math.sin(rad) + y * Math.cos(rad)));
  }
  return out;
}

function roundedRectPoints(x, y, w, h, radius) {
  const safeW = clamp(w, 1, designWidth);
  const safeH = clamp(h, 1, designHeight);
  const r = clamp(number(radius), 0, Math.min(safeW, safeH) / 2);
  if (r <= 0.5) return [roundPoint(x, y), roundPoint(x + safeW, y), roundPoint(x + safeW, y + safeH), roundPoint(x, y + safeH)];
  const pts = [];
  const x2 = x + safeW;
  const y2 = y + safeH;
  const corners = [
    [x2 - r, y + r, -Math.PI / 2, 0],
    [x2 - r, y2 - r, 0, Math.PI / 2],
    [x + r, y2 - r, Math.PI / 2, Math.PI],
    [x + r, y + r, Math.PI, Math.PI * 1.5],
  ];
  for (const [cx, cy, start, end] of corners) {
    for (let i = 0; i <= 5; i += 1) {
      const a = start + (end - start) * (i / 5);
      pts.push(roundPoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  }
  return pts;
}

function starPoints(cx, cy, outer, inner, points, rotation = 0) {
  const count = clamp(Math.round(number(points, 5)), 3, 16);
  const rot = number(rotation) * Math.PI / 180 - Math.PI / 2;
  const out = [];
  for (let i = 0; i < count * 2; i += 1) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i / (count * 2)) * TAU;
    out.push(roundPoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return out;
}

function arcPoints(cx, cy, r, start, end) {
  const a0 = number(start, 0) * Math.PI / 180;
  let a1 = number(end, 180) * Math.PI / 180;
  if (a1 <= a0) a1 += TAU;
  const sweep = clamp(a1 - a0, 0.05, TAU * 2);
  const n = clamp(Math.ceil(sweep / (Math.PI / 14)) + 1, 6, maxPointsLimit);
  const out = [];
  for (let i = 0; i <= n; i += 1) {
    const a = a0 + sweep * (i / n);
    out.push(roundPoint(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return out;
}

function layerFromShape(shape, maxPoints = maxPointsLimit) {
  if (!shape || typeof shape !== 'object') return null;
  const kind = String(shape.kind || '').toLowerCase();
  const fill = colorOrEmpty(shape.fill);
  // 允许纯填充形状不描边；元素工坊的 normalizeLayer 会把空描边回退成青色，
  // 所以这里用填充色代替空描边，避免纯填充形状意外出现青色轮廓。
  const strokeRaw = String(shape.stroke ?? '').trim();
  const stroke = strokeRaw ? normalizeHex(strokeRaw) : (fill || '#26F7FF');
  const width = clamp(Math.round(number(shape.width, 2)), 1, 8);
  const opacity = clamp(number(shape.opacity, 1), 0.05, 1);
  const cxDefault = designWidth / 2;
  const cyDefault = designHeight / 2;
  const shortSide = Math.min(designWidth, designHeight);
  const maxRadius = Math.max(2, shortSide / 2);
  let points = [];
  let closed = false;

  if (kind === 'circle') {
    const rr = Math.max(1, number(shape.r, shortSide * 0.16));
    points = ellipsePoints(number(shape.cx, cxDefault), number(shape.cy, cyDefault), rr, rr);
    closed = true;
  } else if (kind === 'ellipse') {
    points = ellipsePoints(number(shape.cx, cxDefault), number(shape.cy, cyDefault), Math.max(1, number(shape.rx, shortSide * 0.2)), Math.max(1, number(shape.ry, shortSide * 0.13)), number(shape.rotation, 0));
    closed = true;
  } else if (kind === 'rect') {
    const w = clamp(number(shape.w, shortSide * 0.26), 1, designWidth);
    const h = clamp(number(shape.h, shortSide * 0.26), 1, designHeight);
    const xDefault = (designWidth - w) / 2;
    const yDefault = (designHeight - h) / 2;
    points = roundedRectPoints(number(shape.x, xDefault), number(shape.y, yDefault), w, h, number(shape.radius, 0));
    closed = true;
  } else if (kind === 'line' || kind === 'polyline') {
    points = pointsFromPairs(shape.points, maxPoints);
    closed = false;
  } else if (kind === 'polygon') {
    points = pointsFromPairs(shape.points, maxPoints);
    closed = shape.closed !== false;
  } else if (kind === 'star') {
    points = starPoints(
      number(shape.cx, cxDefault),
      number(shape.cy, cyDefault),
      clamp(number(shape.outer, shortSide * 0.18), 2, maxRadius),
      clamp(number(shape.inner, shortSide * 0.075), 1, maxRadius),
      shape.points,
      number(shape.rotation, 0),
    );
    closed = true;
  } else if (kind === 'arc') {
    points = arcPoints(
      number(shape.cx, cxDefault),
      number(shape.cy, cyDefault),
      clamp(number(shape.r, shortSide * 0.18), 1, maxRadius),
      number(shape.start, 0),
      number(shape.end, 180),
    );
    closed = false;
  } else {
    return null;
  }

  if (points.length < 2) return null;
  if (points.length > maxPoints) points = points.slice(0, maxPoints);
  return {
    type: 'path',
    points,
    closed,
    stroke,
    fill: kind === 'line' || kind === 'polyline' || kind === 'arc' ? '' : fill,
    width,
    opacity,
  };
}

function stripThinkTags(text) {
  return String(text || '')
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, '')
    .trim();
}

/** 擦除 JSON 字符串之外的注释与尾随逗号，兼容模型常见的“近 JSON”输出。 */
function cleanNearJson(input) {
  const text = String(input || '');
  let noComments = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inString) {
      noComments += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      noComments += ch;
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      noComments += '\n';
    } else if (ch === '/' && next === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 1;
    } else {
      noComments += ch;
    }
  }
  let out = '';
  inString = false;
  escaped = false;
  for (let i = 0; i < noComments.length; i += 1) {
    const ch = noComments[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < noComments.length && /\s/.test(noComments[j])) j += 1;
      if (noComments[j] === '}' || noComments[j] === ']') continue;
    }
    out += ch;
  }
  return out;
}

/** 从任意文本中提取所有顶层、字符串感知的平衡 JSON 对象。 */
function balancedJsonObjects(input) {
  const text = String(input || '');
  const objects = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '{') {
      i += 1;
      continue;
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;
    for (let j = i; j < text.length; j += 1) {
      const ch = text[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }
    if (end > i) {
      objects.push(text.slice(i, end + 1));
      i = end + 1;
    } else {
      i += 1;
    }
  }
  return objects;
}

function looksLikeElementSpec(value) {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.length > 0 && value.some((item) => item && typeof item === 'object' && 'kind' in item);
  const shapes = Array.isArray(value.shapes) ? value.shapes : (Array.isArray(value.element?.shapes) ? value.element.shapes : null);
  return Boolean(shapes && shapes.length);
}

/** 从模型文本中提取并解析 JSON（容忍思考标签、代码块、前后说明、注释与尾随逗号）。 */
export function parseAiElementText(text) {
  let raw = stripThinkTags(text);
  if (!raw) throw new Error('模型没有返回元素内容');

  const candidates = [];
  const add = (value) => {
    const v = String(value || '').trim();
    if (v) candidates.push(v);
  };
  // 优先提取完整的 Markdown 代码块（无论在文本的哪个位置）
  for (const match of raw.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) add(match[1]);
  // 去除首尾围栏后作为候选
  add(raw.replace(/^```(?:json|JSON)?\s*/i, '').replace(/```\s*$/i, ''));
  add(raw);
  // 文本中任意位置的平衡对象（先于整段文本尝试，避免解释文字中的括号干扰）
  const objects = balancedJsonObjects(raw);
  for (const object of objects) add(object);
  // 代码块里也可能包含说明文字，再提取一次平衡对象
  for (const match of raw.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)) {
    for (const object of balancedJsonObjects(match[1])) add(object);
  }

  let fallback = null;
  const parsed = [];
  for (const candidate of candidates) {
    for (const variant of [candidate, cleanNearJson(candidate)]) {
      try {
        const value = JSON.parse(variant);
        if (value && (typeof value === 'object' || Array.isArray(value))) {
          parsed.push(value);
          if (!fallback) fallback = value;
        }
      } catch {
        /* 尝试下一个候选 */
      }
    }
  }
  const spec = parsed.find(looksLikeElementSpec);
  if (spec) return spec;
  if (fallback) return fallback;
  throw new Error('模型返回的内容不是有效 JSON，请重试或在全局提示词中保留输出格式要求');
}

function normalizeSpec(raw) {
  let spec = raw;
  if (spec && typeof spec === 'object' && !Array.isArray(spec) && spec.element && typeof spec.element === 'object') {
    spec = spec.element;
  }
  if (Array.isArray(spec)) spec = { shapes: spec };
  if (!spec || typeof spec !== 'object') throw new Error('模型返回的元素结构无效');
  const shapes = Array.isArray(spec.shapes) ? spec.shapes : [];
  if (!shapes.length) throw new Error('模型没有生成任何 shapes（请让全局提示词保留 shapes 输出格式）');
  return { ...spec, shapes };
}

/**
 * 把模型 JSON 转成元素工坊同款 AST。
 * 设计画布尺寸与形状/点数上限来自当前烧录目标；不会把模型返回的名称/分类写入。
 */
export function buildAiElementAst(rawSpec, {
  name,
  categoryPath,
  designWidth: inputWidth = 320,
  designHeight: inputHeight = 320,
  maxShapes = 20,
  maxPoints = 64,
} = {}) {
  const safeWidth = clamp(Math.round(number(inputWidth, 320)), 64, 1024);
  const safeHeight = clamp(Math.round(number(inputHeight, 320)), 64, 1024);
  const safeShapes = clamp(Math.round(number(maxShapes, 20)), 1, 64);
  const safePoints = clamp(Math.round(number(maxPoints, 64)), 8, 160);
  designWidth = safeWidth;
  designHeight = safeHeight;
  maxPointsLimit = safePoints;
  const spec = normalizeSpec(rawSpec);
  const layers = [];
  for (const shape of spec.shapes.slice(0, safeShapes)) {
    const layer = layerFromShape(shape, safePoints);
    if (layer) layers.push(layer);
  }
  if (!layers.length) throw new Error('生成的 shapes 无法转换为有效矢量图层');
  const motionInput = spec.motion && typeof spec.motion === 'object' ? spec.motion : {};
  const motionType = ['none', 'float', 'bob', 'pulse', 'rotate'].includes(motionInput.type) ? motionInput.type : 'float';
  const motion = {
    type: motionType,
    amplitude: clamp(number(motionInput.amplitude, motionType === 'none' ? 0 : 6), 0, 80),
    speed: clamp(number(motionInput.speed, 1), 0.1, 3),
  };
  const accent = layers.find((layer) => layer.stroke)?.stroke
    || layers.find((layer) => layer.fill)?.fill
    || '#26F7FF';
  const glow = normalizeGlow(spec.glow, accent);
  const particles = normalizeParticles(spec.particles, accent);
  const interaction = normalizeInteraction(spec.interaction);
  const path = Array.isArray(categoryPath) && categoryPath.length ? categoryPath.map(String) : [AI_DEFAULT_CATEGORY];
  return {
    format: AI_ELEMENT_FORMAT,
    version: 1,
    width: safeWidth,
    height: safeHeight,
    name: String(name || 'AI 元素').trim(),
    categoryPath: path,
    motion,
    glow,
    particles,
    interaction,
    timeline: {
      enabled: false,
      duration: 4,
      loop: true,
      keyframes: [
        { t: 0, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'linear' },
        { t: 1, x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, easing: 'linear' },
      ],
    },
    rasterStatic: false,
    layers,
    description: String(spec.description || '').trim().slice(0, 160),
  };
}

/** 按 AST 的设计画布尺寸绘制静态预览（t=0），自动缩放适配卡片画布。 */
export function renderElementPreview(canvas, ast) {
  if (!canvas || !ast) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const size = canvas.width || 160;
  const designW = Math.max(1, Number(ast.width) || 320);
  const designH = Math.max(1, Number(ast.height) || 320);
  const scale = Math.min(size / designW, size / designH);
  const offsetX = (size - designW * scale) / 2;
  const offsetY = (size - designH * scale) / 2;
  const layers = ast.layers || [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const layer of layers) {
    for (const point of layer.points || []) {
      if (!Array.isArray(point) || point.length < 2) continue;
      minX = Math.min(minX, Number(point[0]) || 0); maxX = Math.max(maxX, Number(point[0]) || 0);
      minY = Math.min(minY, Number(point[1]) || 0); maxY = Math.max(maxY, Number(point[1]) || 0);
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = designW * 0.3; maxX = designW * 0.7; minY = designH * 0.3; maxY = designH * 0.7;
  }
  const bcx = (minX + maxX) / 2;
  const bcy = (minY + maxY) / 2;
  const brx = Math.max(8, (maxX - minX) / 2);
  const bry = Math.max(8, (maxY - minY) / 2);

  function paintLayers() {
    for (const layer of layers) {
      const pts = layer.points || [];
      if (pts.length < 2) continue;
      ctx.save();
      ctx.globalAlpha = clamp(number(layer.opacity, 1), 0.05, 1);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
      if (layer.closed) ctx.closePath();
      if (layer.fill) { ctx.fillStyle = layer.fill; ctx.fill(); }
      if (layer.stroke) { ctx.strokeStyle = layer.stroke; ctx.lineWidth = clamp(number(layer.width, 2), 1, 8); ctx.stroke(); }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#05080d';
  ctx.fillRect(0, 0, size, size);
  const halo = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size * 0.62);
  halo.addColorStop(0, 'rgba(38, 247, 255, 0.10)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // 静态缩略图也展示粒子氛围（按 mode 取固定分布，避免每次重绘闪动）。
  const particles = ast.particles;
  if (particles && particles.enabled) {
    const colors = Array.isArray(particles.colors) && particles.colors.length ? particles.colors : ['#FFC14D', '#FFFFFF'];
    const n = clamp(Math.round(number(particles.rate, 7) * 1.4), 4, 18);
    for (let i = 0; i < n; i += 1) {
      const a = (i * 2.399963) % (Math.PI * 2);
      const f = 0.42 + ((i * 37) % 100) / 100 * 0.68;
      let px, py;
      if (particles.mode === 'rise') { px = minX + ((i * 53) % 100) / 100 * (maxX - minX); py = maxY - f * (maxY - minY) * 0.6; }
      else if (particles.mode === 'orbit') { px = bcx + Math.cos(a) * brx * 0.85 * f; py = bcy + Math.sin(a) * bry * 0.85 * f; }
      else { px = bcx + Math.cos(a) * brx * f; py = bcy + Math.sin(a) * bry * f; }
      ctx.save();
      ctx.globalAlpha = 0.55 + f * 0.35;
      ctx.fillStyle = colors[i % colors.length];
      ctx.shadowColor = colors[i % colors.length];
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.2, number(particles.size, 2.2) * (0.55 + f * 0.5)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 静态缩略图的辉光预览：主体先带 shadow 画一遍，再画实色层。
  const glow = ast.glow;
  if (glow && glow.enabled) {
    ctx.save();
    ctx.shadowColor = String(glow.color || '#42C8FF');
    ctx.shadowBlur = Math.max(2, number(glow.radius, 8) * scale);
    paintLayers();
    ctx.restore();
  }
  paintLayers();
  ctx.restore();
}

function starShape(cx, cy, outer, inner, points, rotation, extra = {}) {
  return {
    kind: 'star',
    cx,
    cy,
    outer,
    inner,
    points,
    rotation,
    stroke: '#FF2D95',
    fill: '#FF2D95',
    width: 1.5,
    opacity: 0.55,
    ...extra,
  };
}

function buildDemoSpec(description = '') {
  const text = String(description || '');
  if (/猫|cat/i.test(text)) {
    return {
      description: '霓虹猫脸 · 尖耳、胡须与星点',
      motion: { type: 'bob', amplitude: 4, speed: 0.9 },
      shapes: [
        { kind: 'circle', cx: 160, cy: 174, r: 78, stroke: '#26F7FF', fill: '#07151C', width: 2.5 },
        { kind: 'polygon', points: [[94, 124], [112, 58], [151, 105]], closed: true, stroke: '#FF2D95', fill: '#12202A', width: 2.5 },
        { kind: 'polygon', points: [[226, 124], [208, 58], [169, 105]], closed: true, stroke: '#FF2D95', fill: '#12202A', width: 2.5 },
        { kind: 'polygon', points: [[103, 116], [114, 79], [138, 108]], closed: true, stroke: '#FFC14D', fill: '#FF2D95', width: 1, opacity: 0.8 },
        { kind: 'polygon', points: [[217, 116], [206, 79], [182, 108]], closed: true, stroke: '#FFC14D', fill: '#FF2D95', width: 1, opacity: 0.8 },
        { kind: 'ellipse', cx: 132, cy: 163, rx: 12, ry: 16, stroke: '#26F7FF', fill: '#26F7FF', width: 1, opacity: 0.95 },
        { kind: 'ellipse', cx: 188, cy: 163, rx: 12, ry: 16, stroke: '#26F7FF', fill: '#26F7FF', width: 1, opacity: 0.95 },
        { kind: 'ellipse', cx: 132, cy: 163, rx: 4, ry: 12, stroke: '', fill: '#07151C', width: 1, opacity: 1 },
        { kind: 'ellipse', cx: 188, cy: 163, rx: 4, ry: 12, stroke: '', fill: '#07151C', width: 1, opacity: 1 },
        { kind: 'polygon', points: [[153, 186], [167, 186], [160, 196]], closed: true, stroke: '#FFC14D', fill: '#FFC14D', width: 1 },
        { kind: 'line', points: [[80, 178], [122, 184]], stroke: '#FFFFFF', width: 1.5, opacity: 0.55 },
        { kind: 'line', points: [[80, 194], [121, 195]], stroke: '#FFFFFF', width: 1.5, opacity: 0.55 },
        { kind: 'line', points: [[240, 178], [198, 184]], stroke: '#FFFFFF', width: 1.5, opacity: 0.55 },
        { kind: 'line', points: [[240, 194], [199, 195]], stroke: '#FFFFFF', width: 1.5, opacity: 0.55 },
        { kind: 'circle', cx: 160, cy: 174, r: 104, stroke: '#9B7BFF', fill: '', width: 2, opacity: 0.42 },
        starShape(160, 64, 14, 5, 4, 0, { stroke: '#FFC14D', fill: '#FFC14D' }),
        starShape(58, 150, 9, 3, 4, 0, { stroke: '#26F7FF', fill: '#26F7FF', opacity: 0.7 }),
        starShape(266, 226, 10, 4, 4, 0, { stroke: '#9B7BFF', fill: '#9B7BFF', opacity: 0.7 }),
      ],
    };
  }
  if (/蝴蝶|butterfly/i.test(text)) {
    return {
      description: '霓虹蝴蝶 · 对称翼面与光点',
      motion: { type: 'float', amplitude: 8, speed: 1 },
      shapes: [
        { kind: 'ellipse', cx: 114, cy: 132, rx: 54, ry: 68, rotation: -24, stroke: '#FF2D95', fill: '#FF2D95', width: 2, opacity: 0.22 },
        { kind: 'ellipse', cx: 206, cy: 132, rx: 54, ry: 68, rotation: 24, stroke: '#FF2D95', fill: '#FF2D95', width: 2, opacity: 0.22 },
        { kind: 'ellipse', cx: 118, cy: 216, rx: 36, ry: 46, rotation: 18, stroke: '#26F7FF', fill: '#26F7FF', width: 2, opacity: 0.18 },
        { kind: 'ellipse', cx: 202, cy: 216, rx: 36, ry: 46, rotation: -18, stroke: '#26F7FF', fill: '#26F7FF', width: 2, opacity: 0.18 },
        { kind: 'circle', cx: 112, cy: 132, r: 24, stroke: '#FFC14D', fill: '', width: 2, opacity: 0.85 },
        { kind: 'circle', cx: 208, cy: 132, r: 24, stroke: '#FFC14D', fill: '', width: 2, opacity: 0.85 },
        { kind: 'circle', cx: 122, cy: 214, r: 16, stroke: '#9B7BFF', fill: '', width: 2, opacity: 0.8 },
        { kind: 'circle', cx: 198, cy: 214, r: 16, stroke: '#9B7BFF', fill: '', width: 2, opacity: 0.8 },
        { kind: 'ellipse', cx: 160, cy: 170, rx: 12, ry: 62, stroke: '#FFFFFF', fill: '#26F7FF', width: 2, opacity: 0.9 },
        { kind: 'circle', cx: 160, cy: 108, r: 14, stroke: '#FFFFFF', fill: '#26F7FF', width: 1.5, opacity: 0.95 },
        { kind: 'polyline', points: [[154, 96], [136, 66]], stroke: '#FFC14D', width: 2, opacity: 0.9 },
        { kind: 'polyline', points: [[166, 96], [184, 66]], stroke: '#FFC14D', width: 2, opacity: 0.9 },
        { kind: 'circle', cx: 135, cy: 64, r: 4, stroke: '#FFC14D', fill: '#FFC14D', width: 1 },
        { kind: 'circle', cx: 185, cy: 64, r: 4, stroke: '#FFC14D', fill: '#FFC14D', width: 1 },
        { kind: 'circle', cx: 160, cy: 170, r: 108, stroke: '#9B7BFF', fill: '', width: 2, opacity: 0.35 },
        starShape(62, 104, 10, 4, 4, 0, { stroke: '#FFC14D', fill: '#FFC14D' }),
        starShape(270, 246, 9, 3, 4, 0, { stroke: '#26F7FF', fill: '#26F7FF', opacity: 0.75 }),
      ],
    };
  }
  if (/鱼|fish/i.test(text)) {
    return {
      description: '全息鱼 · 流线鱼身与气泡',
      motion: { type: 'bob', amplitude: 6, speed: 1 },
      shapes: [
        { kind: 'ellipse', cx: 148, cy: 164, rx: 74, ry: 44, stroke: '#26F7FF', fill: '#0A2933', width: 2.5 },
        { kind: 'polygon', points: [[84, 164], [38, 122], [52, 164], [38, 206]], closed: true, stroke: '#FF2D95', fill: '#2B0E21', width: 2.5 },
        { kind: 'polygon', points: [[146, 122], [178, 92], [188, 128]], closed: true, stroke: '#9B7BFF', fill: '#9B7BFF', width: 1.5, opacity: 0.75 },
        { kind: 'polygon', points: [[148, 204], [180, 226], [186, 198]], closed: true, stroke: '#9B7BFF', fill: '#9B7BFF', width: 1.5, opacity: 0.75 },
        { kind: 'circle', cx: 190, cy: 154, r: 10, stroke: '#FFFFFF', fill: '#FFFFFF', width: 1, opacity: 0.95 },
        { kind: 'circle', cx: 191, cy: 155, r: 5, stroke: '', fill: '#05080D', width: 1, opacity: 1 },
        { kind: 'polyline', points: [[114, 158], [138, 144], [160, 148], [178, 160]], stroke: '#FFC14D', width: 2, opacity: 0.8 },
        { kind: 'polyline', points: [[114, 172], [140, 180], [162, 178], [180, 168]], stroke: '#9B7BFF', width: 2, opacity: 0.8 },
        { kind: 'circle', cx: 226, cy: 112, r: 7, stroke: '#26F7FF', fill: '', width: 1.5, opacity: 0.8 },
        { kind: 'circle', cx: 244, cy: 92, r: 4, stroke: '#26F7FF', fill: '', width: 1.5, opacity: 0.65 },
        { kind: 'circle', cx: 210, cy: 82, r: 3, stroke: '#FFC14D', fill: '#FFC14D', width: 1, opacity: 0.8 },
        { kind: 'circle', cx: 160, cy: 164, r: 106, stroke: '#9B7BFF', fill: '', width: 1.5, opacity: 0.3 },
        starShape(270, 214, 10, 4, 4, 0, { stroke: '#FFC14D', fill: '#FFC14D' }),
        starShape(60, 80, 8, 3, 4, 0, { stroke: '#26F7FF', fill: '#26F7FF', opacity: 0.75 }),
      ],
    };
  }
  return {
    description: '全息星环 · 同心轨道、星芒与光点',
    motion: { type: 'rotate', amplitude: 5, speed: 0.8 },
    shapes: [
      { kind: 'circle', cx: 160, cy: 160, r: 106, stroke: '#9B7BFF', fill: '', width: 2.5, opacity: 0.42 },
      { kind: 'circle', cx: 160, cy: 160, r: 88, stroke: '#26F7FF', fill: '', width: 2, opacity: 0.9 },
      { kind: 'circle', cx: 160, cy: 160, r: 62, stroke: '#FF2D95', fill: '', width: 3, opacity: 0.82 },
      { kind: 'circle', cx: 160, cy: 160, r: 32, stroke: '#26F7FF', fill: '#26F7FF', width: 1.5, opacity: 0.2 },
      { kind: 'star', cx: 160, cy: 160, outer: 50, inner: 18, points: 8, rotation: 22.5, stroke: '#FF2D95', fill: '#FF2D95', width: 1.5, opacity: 0.38 },
      { kind: 'circle', cx: 160, cy: 160, r: 12, stroke: '#FFFFFF', fill: '#FFC14D', width: 2, opacity: 0.95 },
      { kind: 'circle', cx: 160, cy: 54, r: 7, stroke: '#FFC14D', fill: '#FFC14D', width: 1 },
      { kind: 'circle', cx: 267, cy: 160, r: 5, stroke: '#26F7FF', fill: '#26F7FF', width: 1 },
      { kind: 'circle', cx: 160, cy: 266, r: 6, stroke: '#9B7BFF', fill: '#9B7BFF', width: 1 },
      { kind: 'circle', cx: 53, cy: 160, r: 4, stroke: '#FF2D95', fill: '#FF2D95', width: 1 },
      { kind: 'line', points: [[160, 28], [160, 42]], stroke: '#26F7FF', width: 2, opacity: 0.8 },
      { kind: 'line', points: [[278, 160], [292, 160]], stroke: '#26F7FF', width: 2, opacity: 0.8 },
      { kind: 'line', points: [[160, 278], [160, 292]], stroke: '#26F7FF', width: 2, opacity: 0.8 },
      { kind: 'line', points: [[28, 160], [42, 160]], stroke: '#26F7FF', width: 2, opacity: 0.8 },
      starShape(78, 94, 10, 4, 4, 0, { stroke: '#FFC14D', fill: '#FFC14D' }),
      starShape(242, 226, 8, 3, 4, 0, { stroke: '#26F7FF', fill: '#26F7FF', opacity: 0.75 }),
    ],
  };
}

/** 演示元素以 320 为基准绘制；按目标设计画布等比放大，便于与当前烧录目标一致。 */
function scaleDemoSpec(spec, designSize) {
  const target = Math.max(64, Math.round(Number(designSize) || 320));
  if (target === 320) return spec;
  const k = target / 320;
  const num = (value) => Math.round(Number(value) * k * 100) / 100;
  const scaleShape = (shape) => {
    const next = { ...shape };
    for (const key of ['cx', 'cy', 'x', 'y', 'w', 'h', 'r', 'rx', 'ry', 'outer', 'inner', 'radius']) {
      if (next[key] !== undefined) next[key] = num(next[key]);
    }
    if (Array.isArray(next.points)) {
      next.points = next.points.map(([x, y]) => [num(x), num(y)]);
    }
    if (next.width !== undefined) {
      next.width = Math.min(8, Math.max(1, Number(next.width) * k));
    }
    return next;
  };
  return {
    ...spec,
    shapes: (spec.shapes || []).map(scaleShape),
  };
}

/** 演示模式：根据描述生成一个示例元素，用于无 API Key 时体验完整链路。 */
export function demoElementResponse(description, name = '', options = {}) {
  const designSize = Math.max(64, Math.round(Number(options.designSize) || 320));
  const targetInfo = options.target || null;
  const baseSpec = buildDemoSpec(description);
  // 演示模式也走完整的新链路：辉光 + 交互默认开启；粒子仅在有氛围描述（蝶/萤/星/雪/花）时打开。
  const demoBase = {
    ...baseSpec,
    glow: baseSpec.glow || { enabled: true, radius: 9, color: '#42C8FF', strength: 0.62 },
    interaction: baseSpec.interaction || { tilt: true, shake: true, shortPress: 'glow', longPress: 'mirror' },
  };
  if (!demoBase.particles && /蝴蝶|butterfly|萤|星|雪|花|精灵|firefl|fairy/i.test(String(description || ''))) {
    demoBase.particles = { enabled: true, mode: 'aura', rate: 7, life: 1.5, size: 2.2, speed: 16, glow: 1.0, colors: ['#FFC14D', '#FFFFFF'] };
  }
  const spec = scaleDemoSpec(demoBase, designSize);
  const label = String(name || '这个元素').trim() || '这个元素';
  const targetLine = targetInfo
    ? `当前烧录目标：${targetInfo.moduleName}（${targetInfo.moduleChip}，${targetInfo.psramLabel}），显示分辨率 ${targetInfo.targetWidth}×${targetInfo.targetHeight}，${targetInfo.qualityLabel}质量，设计画布 ${designSize}×${designSize}。`
    : `设计画布 ${designSize}×${designSize}。`;
  const reasoning = [
    `先分析「${label}」的造型：${baseSpec.description}。`,
    targetLine,
    `确定构图：主体围绕 ${designSize}×${designSize} 设计画布中心 (${designSize / 2},${designSize / 2})，保留四周安全边距，方便棱镜裁切后仍保持完整轮廓。`,
    '配色采用全息青 #26F7FF、品红 #FF2D95、琥珀 #FFC14D 与紫色 #9B7BFF，并用低透明度填充与外环营造层次。',
    '结构上先放外圈光晕/轨道，再叠加主体轮廓、内部细节、星芒和高光点，避免大面积纯白实心填充。',
    '动效选择 ' + baseSpec.motion.type + '，幅度 ' + baseSpec.motion.amplitude + '，速度 ' + baseSpec.motion.speed + '；最后输出严格 JSON。',
  ].join('\n');
  return {
    spec,
    reasoning,
    jsonText: JSON.stringify(spec, null, 2),
  };
}

/* ---------------------- demo mode: follow-up modifications ---------------------- */

const DEMO_COLOR_TARGETS = [
  { re: /金|黄|gold|yellow/i, colors: ['#FFC14D', '#FFD166', '#F6B44C'], label: '金色' },
  { re: /粉|桃红|洋红|品红|magenta|pink/i, colors: ['#FF2D95', '#FF6FB5', '#FF4D8D'], label: '品红色' },
  { re: /青|蓝|cyan|blue/i, colors: ['#26F7FF', '#4CE6FF', '#35F0D0'], label: '青色' },
  { re: /紫|violet|purple/i, colors: ['#9B7BFF', '#B497FF'], label: '紫色' },
  { re: /红|red/i, colors: ['#FF3B5C', '#FF2D95'], label: '红色' },
  { re: /绿|green/i, colors: ['#35F0D0', '#50E3A4'], label: '绿色' },
  { re: /橙|orange/i, colors: ['#FF8A3D', '#FFC14D'], label: '橙色' },
  { re: /白|white/i, colors: ['#FFFFFF'], label: '白色' },
];

function demoColorLuminance(value) {
  const match = String(value || '').match(/^#([0-9a-f]{6})$/i);
  if (!match) return 1;
  const n = parseInt(match[1], 16);
  return (((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255)) / 765;
}

function scaleDemoSpecForModification(spec, factor, designSize) {
  const k = Number(factor);
  if (!Number.isFinite(k) || Math.abs(k - 1) < 0.001) return spec;
  const center = designSize / 2;
  const num = (value) => Math.round(Number(value) * k * 100) / 100;
  const scaled = (value) => Math.round((center + (Number(value) - center) * k) * 100) / 100;
  const shapes = (spec.shapes || []).map((shape) => {
    if (!shape || typeof shape !== 'object') return shape;
    const next = { ...shape };
    for (const key of ['cx', 'cy', 'x', 'y']) {
      if (next[key] !== undefined) next[key] = scaled(next[key]);
    }
    for (const key of ['w', 'h', 'r', 'rx', 'ry', 'outer', 'inner', 'radius']) {
      if (next[key] !== undefined) next[key] = num(next[key]);
    }
    if (Array.isArray(next.points)) {
      next.points = next.points.map(([x, y]) => [scaled(x), scaled(y)]);
    }
    return next;
  });
  const motion = spec.motion && typeof spec.motion === 'object'
    ? {
      ...spec.motion,
      amplitude: Math.max(0, Math.min(80, Math.round(Number(spec.motion.amplitude || 0) * k * 10) / 10)),
    }
    : spec.motion;
  return { ...spec, shapes, motion };
}

/** 演示模式：基于上一版 JSON 做一次可解释的定向修改，供“继续对话”完整链路自测。 */
export function demoModifyElementResponse(previousRawText, instruction, options = {}) {
  const designSize = Math.max(64, Math.round(Number(options.designSize) || 320));
  const previousDesignSize = Math.max(64, Math.round(Number(options.previousDesignSize) || designSize));
  const targetInfo = options.target || null;
  const label = String(options.name || '这个元素').trim() || '这个元素';
  const text = String(instruction || '').trim();
  const notes = [];
  let base;
  try {
    base = parseAiElementText(previousRawText);
  } catch {
    base = null;
  }

  if (!base || typeof base !== 'object') {
    const fallback = demoElementResponse(`${options.description || ''} ${text}`, label, { designSize, target: targetInfo });
    return fallback;
  }

  let spec = JSON.parse(JSON.stringify(base));
  if (Array.isArray(spec)) spec = { shapes: spec };
  if (!Array.isArray(spec.shapes)) spec.shapes = [];
  spec.shapes = spec.shapes.filter((shape) => shape && typeof shape === 'object');
  const targetLine = targetInfo
    ? `当前烧录目标：${targetInfo.moduleName}（${targetInfo.moduleChip}，${targetInfo.psramLabel}），显示分辨率 ${targetInfo.targetWidth}×${targetInfo.targetHeight}，${targetInfo.qualityLabel}质量，设计画布 ${designSize}×${designSize}。`
    : `设计画布 ${designSize}×${designSize}。`;

  if (previousDesignSize !== designSize) {
    const ratio = designSize / previousDesignSize;
    spec = scaleDemoSpecForModification(spec, ratio, designSize);
    notes.push(`把上一版坐标从 ${previousDesignSize} 画布等比适配到 ${designSize} 画布`);
  }

  const wantsRemove = /(去掉|移除|删除|不要|减少|少一点|简化|取消)/.test(text);
  const explicitlyDeniedColor = /(不要|去掉|移除|删除)(金色|黄色|粉色|红色|青色|蓝色|紫色|绿色|白色|橙色|这个颜色|这些颜色)/.test(text);
  const colorTarget = !explicitlyDeniedColor && DEMO_COLOR_TARGETS.find((entry) => entry.re.test(text));
  if (colorTarget) {
    let index = 0;
    const mapColor = (value) => {
      const raw = String(value || '');
      if (!/^#[0-9a-f]{6}$/i.test(raw)) return raw;
      if (raw.toLowerCase() === '#ffffff') return raw;
      if (demoColorLuminance(raw) < 0.28) return raw;
      const next = colorTarget.colors[index % colorTarget.colors.length];
      index += 1;
      return next;
    };
    for (const shape of spec.shapes) {
      if (shape.stroke) shape.stroke = mapColor(shape.stroke);
      if (shape.fill) shape.fill = mapColor(shape.fill);
    }
    notes.push(`把高亮面的主色改为${colorTarget.label}（保留深色底面和白色高光）`);
  }

  if (!wantsRemove && /(更亮|亮一点|亮一些|提亮|发光|光效|glow|shine)/i.test(text)) {
    for (const shape of spec.shapes) {
      if (shape.opacity !== undefined) shape.opacity = Math.min(1, Math.round((Number(shape.opacity) * 1.16 + 0.02) * 100) / 100);
      if (shape.stroke && shape.width !== undefined) shape.width = Math.min(8, Math.round((Number(shape.width) + 0.4) * 100) / 100);
    }
    notes.push('提高主形状的透明度和描边亮度');
  }
  if (/更暗|暗一点|暗一些|低调/.test(text) && !/不暗/.test(text)) {
    for (const shape of spec.shapes) {
      if (shape.opacity !== undefined) shape.opacity = Math.max(0.05, Math.round(Number(shape.opacity) * 0.84 * 100) / 100);
    }
    notes.push('降低整体亮度，让光效更含蓄');
  }

  const wantsEnlarge = /(放大|更大|大一点|大一些|加大|再大|更粗|粗一点|变大)/.test(text) && !wantsRemove;
  const wantsShrink = /(缩小|更小|小一点|小一些|变细|细一点|变小)/.test(text) && !wantsRemove;
  if (wantsEnlarge) {
    spec = scaleDemoSpecForModification(spec, 1.12, designSize);
    notes.push('把主体整体放大约 12%');
  } else if (wantsShrink) {
    spec = scaleDemoSpecForModification(spec, 0.9, designSize);
    notes.push('把主体整体缩小约 10%');
  }

  if (wantsRemove) {
    const before = spec.shapes.length;
    let nextShapes = spec.shapes;
    if (/(光环|轨道|外环|外圈|圆环|光圈)/.test(text)) {
      nextShapes = nextShapes.filter((shape) => {
        if (!/^(circle|ellipse)$/.test(shape.kind)) return true;
        if (shape.fill) return true;
        const radius = Number(shape.r ?? Math.max(shape.rx || 0, shape.ry || 0));
        return radius < designSize * 0.3;
      });
    }
    if (/(粒子|星点|光点|星芒|星光)/.test(text)) {
      nextShapes = nextShapes.filter((shape) => {
        if (shape.kind === 'star') return false;
        if (shape.kind === 'circle' && !shape.fill) return true;
        if (shape.kind === 'circle') return Number(shape.r || 0) >= designSize * 0.06;
        return true;
      });
    }
    if (/(简化|少一点|减少|不要太多|简洁)/.test(text) && nextShapes.length > 8) {
      nextShapes = nextShapes.slice(0, -3);
    }
    spec.shapes = nextShapes;
    if (spec.shapes.length !== before) notes.push('去掉了一些装饰性光环、散点或多余细节');
  } else {
    if (/(光环|外环|外圈|轨道|光圈|圆环)/.test(text) && !/(不要|去掉|移除|删除)/.test(text)) {
      const color = colorTarget?.colors[0] || '#9B7BFF';
      const ring = {
        kind: 'circle',
        cx: designSize / 2,
        cy: designSize / 2,
        r: Math.round(designSize * 0.43 * 100) / 100,
        stroke: color,
        fill: '',
        width: 2,
        opacity: 0.55,
      };
      spec.shapes.unshift(ring);
      notes.push(`新增一圈${colorTarget ? colorTarget.label : '紫色'}光环`);
    }
    if (/(粒子|星点|星光|繁星|光点|星芒)/.test(text) && /(加|增加|更多|多一|添|点缀)/.test(text)) {
      const palette = colorTarget?.colors || ['#FFC14D', '#26F7FF', '#FF2D95', '#9B7BFF'];
      const count = 5;
      for (let i = 0; i < count; i += 1) {
        const angle = -Math.PI * 0.9 + i * (Math.PI * 1.8 / (count - 1));
        const radius = designSize * (0.3 + (i % 2) * 0.08);
        const color = palette[i % palette.length];
        spec.shapes.push({
          kind: i % 2 === 0 ? 'star' : 'circle',
          cx: Math.round((designSize / 2 + Math.cos(angle) * radius) * 100) / 100,
          cy: Math.round((designSize / 2 + Math.sin(angle) * radius) * 100) / 100,
          ...(i % 2 === 0
            ? { outer: Math.round(designSize * 0.026 * 100) / 100, inner: Math.round(designSize * 0.011 * 100) / 100, points: 4 }
            : { r: Math.round(designSize * 0.012 * 100) / 100 }),
          stroke: color,
          fill: color,
          width: 1,
          opacity: 0.85,
        });
      }
      notes.push(`在主体周围新增 ${count} 个${colorTarget ? colorTarget.label : '彩色'}星芒/光点`);
    }
  }

  if (/不要.*(旋转|转动|动效|动画|动)|取消.*(旋转|转动|动效|动画)/.test(text)) {
    spec.motion = { type: 'none', amplitude: 0, speed: 1 };
    notes.push('关闭动画，改为静态元素');
  } else if (/旋转|转动|转起来/.test(text) && !wantsRemove) {
    spec.motion = { ...(spec.motion || {}), type: 'rotate', amplitude: Math.max(4, Number(spec.motion?.amplitude) || 5) };
    notes.push('把动效改为旋转');
  } else if (/飘|浮动|悬浮/.test(text) && !wantsRemove) {
    spec.motion = { ...(spec.motion || {}), type: 'float', amplitude: Math.max(4, Number(spec.motion?.amplitude) || 7) };
    notes.push('把动效改为上下漂浮');
  } else if (/呼吸|脉冲|跳动/.test(text) && !wantsRemove) {
    spec.motion = { ...(spec.motion || {}), type: 'pulse', amplitude: Math.max(4, Number(spec.motion?.amplitude) || 5) };
    notes.push('把动效改为呼吸脉冲');
  } else if (/抖动|摇摆|上下/.test(text) && !wantsRemove) {
    spec.motion = { ...(spec.motion || {}), type: 'bob', amplitude: Math.max(4, Number(spec.motion?.amplitude) || 5) };
    notes.push('把动效改为轻微摇摆');
  }
  const baseSpeed = Math.max(0.1, Math.min(3, Number(spec.motion?.speed) || 1));
  if (/快一点|快一些|加速|更快/.test(text)) {
    spec.motion = { ...(spec.motion || {}), speed: Math.min(3, Math.round(baseSpeed * 1.2 * 100) / 100) };
    notes.push('加快动画速度');
  } else if (/慢一点|慢一些|减速|更慢/.test(text)) {
    spec.motion = { ...(spec.motion || {}), speed: Math.max(0.1, Math.round(baseSpeed * 0.8 * 100) / 100) };
    notes.push('放慢动画速度');
  }

  if (!notes.length) {
    spec.shapes.push(starShape(
      Math.round((designSize / 2 + designSize * 0.18) * 100) / 100,
      Math.round((designSize / 2 - designSize * 0.22) * 100) / 100,
      Math.round(designSize * 0.034 * 100) / 100,
      Math.round(designSize * 0.014 * 100) / 100,
      4,
      0,
      { stroke: '#FFC14D', fill: '#FFC14D', width: 1, opacity: 0.9 },
    ));
    notes.push('保留原构图并增加一处金色高光星芒，让元素更醒目');
  }

  const maxShapes = Math.max(1, Math.min(64, Number(targetInfo?.maxShapes) || 32));
  if (spec.shapes.length > maxShapes) spec.shapes = spec.shapes.slice(0, maxShapes);
  if (!spec.shapes.length) {
    spec = buildDemoSpec(options.description || text);
    spec = scaleDemoSpec(spec, designSize);
    notes.push('上一版形状为空，已重新生成基础构图');
  }

  const reasoning = [
    `继续对话：基于「${label}」的上一版完整 JSON 做定向修改，不从头重画。`,
    targetLine,
    `本轮修改要求：${text}`,
    `本轮实际调整：${notes.join('；')}。`,
    '保留未要求改动的主体轮廓、构图与主要配色，仍输出完整、合法的 JSON，并遵守形状上限与设计规范。',
  ].join('\n');

  return {
    spec,
    reasoning,
    jsonText: JSON.stringify(spec, null, 2),
  };
}

/** 粗略估算 token（演示模式用，非真实计费）。 */
export function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text || '').length / 3.2));
}
