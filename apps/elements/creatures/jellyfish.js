/** 线条鱼 · 水母。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 17, id: 'jellyfish', uid: 'creatures&cGlHVVd0X6NradeZ', label: '水母', group: '生物', hint: '半透明伞盖与触须' };
export function draw(ctx, { x, y, size, color, alpha, tt, phase, count }) {
  const tent = Math.max(3, Number(count) || 5);
  ctx.fillStyle = rgba(color, alpha * 0.2);
  ctx.beginPath();
  ctx.arc(x, y, size * 1.8, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.arc(x, y, size, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = 1.4;
  for (let k = 0; k < tent; k++) {
    const tx = x + (k - (tent - 1) / 2) * (size * 0.5);
    ctx.beginPath();
    ctx.moveTo(tx, y);
    for (let seg = 1; seg <= 4; seg++) {
      ctx.lineTo(tx + Math.sin(tt * 2 + k + seg * 0.7) * size * 0.16, y + seg * size * 0.42);
    }
    ctx.stroke();
  }
  void phase;
}
