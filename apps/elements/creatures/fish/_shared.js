/**
 * 元素库共享绘图工具。
 * 这里只放最小、通用的笔刷与配色，具体元素在各自的文件里。
 */

export const TAU = Math.PI * 2;

export const AQUARIUM_WHITE = [244, 252, 255];
export const AQUARIUM_INK = [5, 12, 20];
export const AQUARIUM_BASE = [
  [255, 122, 40], // 小丑鱼
  [40, 92, 255], // 蓝倒吊
  [150, 214, 255], // 霓虹灯
  [222, 230, 238], // 神仙鱼
];
export const AQUARIUM_YELLOW = [255, 206, 70];
export const AQUARIUM_BAND = [252, 247, 234];
export const TETRA_STRIPE = [70, 244, 255];
export const TETRA_RED = [255, 88, 108];

export const LINE_WHITE = [236, 250, 255];
export const LINE_INK = [1, 4, 9];

export const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
export const css = (color) => `rgb(${color[0]},${color[1]},${color[2]})`;
export const clamp01 = (value) => Math.max(0, Math.min(1, value));

/** 深海鱼缸鱼的笔刷。 */
export function aquariumPen(ctx) {
  const pixel = (px, py, c) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
  };
  const ellipse = (cx, cy, rx, ry, c) => {
    if (rx < 0.4 || ry < 0.4) return;
    ctx.fillStyle = css(c);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
    ctx.fill();
  };
  const tri = (x1, y1, x2, y2, x3, y3, c) => {
    ctx.fillStyle = css(c);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.closePath();
    ctx.fill();
  };
  const fin = (pts, fill, lineColor) => {
    tri(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], lineColor);
    const cx = (pts[0] + pts[2] + pts[4]) / 3;
    const cy = (pts[1] + pts[3] + pts[5]) / 3;
    const k = 0.68;
    tri(
      cx + (pts[0] - cx) * k,
      cy + (pts[1] - cy) * k,
      cx + (pts[2] - cx) * k,
      cy + (pts[3] - cy) * k,
      cx + (pts[4] - cx) * k,
      cy + (pts[5] - cy) * k,
      fill,
    );
  };
  const line = (x1, y1, x2, y2, c, w = 1) => {
    ctx.strokeStyle = css(c);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  const eye = (x, y, size, white = AQUARIUM_WHITE, ink = AQUARIUM_INK) => {
    const r = Math.max(1.8, size * 0.32);
    ellipse(x, y, r, r, [250, 252, 255]);
    ellipse(x, y, r * 0.56, r * 0.56, ink);
    pixel(x + 0.6, y - 0.7, white);
  };
  return { pixel, ellipse, tri, fin, line, eye };
}

export function aquariumPalette(species) {
  const sp = Math.max(0, Math.min(3, Number(species) || 0));
  const base = AQUARIUM_BASE[sp];
  return {
    sp,
    base,
    c2: mix(base, AQUARIUM_WHITE, sp === 2 ? 0.55 : 0.34),
    belly: mix(base, AQUARIUM_WHITE, sp === 2 ? 0.5 : 0.66),
    outline: mix(base, AQUARIUM_INK, sp === 2 ? 0.6 : 0.7),
    white: AQUARIUM_WHITE,
    ink: AQUARIUM_INK,
  };
}

/** 线条鱼的线稿笔刷。 */
export function linePen(ctx) {
  const line = (x1, y1, x2, y2, color, width = 1) => {
    ctx.strokeStyle = css(color);
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(Math.round(x1), Math.round(y1));
    ctx.lineTo(Math.round(x2), Math.round(y2));
    ctx.stroke();
  };
  const ring = (x, y, r, color) => {
    if (r < 0.6) return;
    ctx.strokeStyle = css(color);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  };
  const pixel = (x, y, color) => {
    ctx.fillStyle = css(color);
    ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
  };
  return { line, ring, pixel };
}
