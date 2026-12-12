/** 特效 · 光晕。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 15, id: 'glow', uid: 'effects&44Ew4TBgxS73GJO6', label: '光晕', group: '特效', hint: '柔和径向光斑' };
export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase }) {
  const rad = size * 2.6;
  const pulse = 0.5 + 0.15 * Math.sin(tt * sp + phase);
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
  g.addColorStop(0, rgba(color, alpha * pulse));
  g.addColorStop(0.45, rgba(color, alpha * 0.18));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rad, 0, TAU);
  ctx.fill();
}
