/** 自然 · 月亮 / 光球。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 9, id: 'moon', uid: 'nature&kwc3VOyuxIKWcqQF', label: '月亮', group: '自然', hint: '月亮 / 柔和光球' };
export function draw(ctx, { x, y, size, color, alpha }) {
  const halo = ctx.createRadialGradient(x, y, size, x, y, size * 3.2);
  halo.addColorStop(0, rgba(color, alpha * 0.3));
  halo.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, size * 3.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.fill();
}
