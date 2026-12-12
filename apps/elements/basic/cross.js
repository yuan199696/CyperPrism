/** 基础图形 · 十字。 */
import { rgba } from '../_shared.js';
export const meta = { kind: 3, id: 'cross', uid: 'basic&N4qDNCxP4aVBtW8i', label: '十字', group: '基础图形', hint: '十字标记' };
export function draw(ctx, { x, y, size, color, alpha }) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
}
