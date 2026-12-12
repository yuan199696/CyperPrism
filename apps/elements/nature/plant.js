/** 自然 · 水草（采用「深海鱼缸」场景的海草方案）。 */
import { mix, css, rgb } from '../_shared.js';
export const meta = { kind: 7, id: 'plant', uid: 'nature&8Rrj2l515YwtQLQP', label: '水草', group: '自然', hint: '深海鱼缸场景的分段海草' };

export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase, count }) {
  const blades = Math.max(1, Math.min(8, Math.round(Number(count) || 1)));
  const chosen = rgb(color);
  const dark = mix([10, 106, 80], chosen, 0.22);
  const mid = mix([30, 154, 106], chosen, 0.22);
  const bright = mix([138, 255, 204], chosen, 0.2);
  const bladeGap = 5;
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';

  for (let b = 0; b < blades; b += 1) {
    const baseX = x + (b - (blades - 1) / 2) * bladeGap;
    const h = size * (b === 0 ? 1 : 0.74);
    const ph = phase + b * 1.6;
    const lean = (b - (blades - 1) / 2) * 17;
    let px = baseX;
    let py = y;
    const tint = b % 3 === 1 ? mid : dark;
    for (let s = 1; s <= 9; s += 1) {
      const k = s / 9;
      const xx = baseX + Math.sin(tt * 0.7 * sp + ph + k * 2.3) * (1.4 + k * k * 9.5) + lean * k * k;
      const yy = y - h * k;
      ctx.strokeStyle = css(mix(tint, bright, k * 0.8));
      ctx.lineWidth = k < 0.45 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(xx, yy);
      ctx.stroke();
      px = xx;
      py = yy;
    }
    ctx.fillStyle = css(bright);
    ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
    ctx.fillStyle = css(mix(bright, [255, 255, 255], 0.45));
    ctx.fillRect(Math.round(px) + 1, Math.round(py), 1, 1);
  }
  ctx.globalAlpha = 1;
}
