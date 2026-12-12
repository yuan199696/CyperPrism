/** 深海鱼缸 · 气泡。 */
import { TAU, H, rgba } from '../_shared.js';
export const meta = { kind: 6, id: 'bubble', uid: 'nature&7AT4dR0RjDQrqees', label: '气泡', group: '自然', hint: '从底部升起' };
export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase, count }) {
  const n = Math.max(1, Number(count) || 1);
  ctx.lineWidth = Math.max(1, size * 0.14);
  for (let k = 0; k < n; k++) {
    const p = ((tt * 0.2 * sp + k * 0.37 + phase) % 1 + 1) % 1;
    const bx = x + Math.sin(tt * 1.4 + k * 2.1) * size * 2.2;
    const by = H - 16 - p * (H - 36);
    const br = Math.max(1.5, size * (0.5 + 0.5 * p));
    ctx.strokeStyle = rgba(color, alpha * (1 - p * 0.55));
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${alpha * (1 - p) * 0.7})`;
    ctx.beginPath();
    ctx.arc(bx + br * 0.3, by - br * 0.3, Math.max(0.8, br * 0.22), 0, TAU);
    ctx.fill();
  }
}
