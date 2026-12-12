/** 自然 · 星星（采用「冬雪」场景的像素星点方案）。 */
import { mix, css, rgb } from '../_shared.js';
export const meta = { kind: 8, id: 'star', uid: 'nature&Pb7Hy3w0hphADlmS', label: '星星', group: '自然', hint: '冬雪夜空里的像素星点' };

export function draw(ctx, { x, y, size, color, alpha, tt, phase }) {
  const tw = 0.55 + 0.45 * Math.sin(tt * 1.8 + phase);
  const pale = mix([236, 246, 255], rgb(color), 0.28);
  const dim = mix(pale, [14, 32, 52], 0.55);
  const px = Math.round(x);
  const py = Math.round(y);
  const big = size >= 14;
  ctx.globalAlpha = alpha * (0.45 + 0.55 * tw);
  ctx.fillStyle = css(pale);
  ctx.fillRect(px, py, 1, 1);
  if (big) {
    ctx.globalAlpha = alpha * tw * 0.45;
    ctx.fillStyle = css(dim);
    ctx.fillRect(px - 1, py, 1, 1);
    ctx.fillRect(px + 1, py, 1, 1);
  }
  ctx.globalAlpha = 1;
}
