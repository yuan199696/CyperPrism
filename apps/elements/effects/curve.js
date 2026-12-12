/** 特效 · 光绘利萨茹曲线。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 16, id: 'curve', uid: 'effects&w5DAAmKUb5tgjFL8', label: '光绘', group: '特效', hint: '利萨茹曲线' };
export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase, count }) {
  const a = 2 + (Number(count) % 4);
  const b = 2 + Math.floor(Number(count) / 4);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = rgba(color, alpha);
  ctx.beginPath();
  for (let i = 0; i <= 240; i++) {
    const u = (i / 240) * TAU;
    const px = x + Math.sin(a * u + tt * 0.6 * sp + phase) * size;
    const py = y + Math.sin(b * u + tt * 0.4 * sp) * size;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}
