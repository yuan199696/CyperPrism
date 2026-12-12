/** 基础图形 · 圆环。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 1, id: 'ring', uid: 'basic&d8sJrWY68WTniTP4', label: '圆环', group: '基础图形', hint: '空心圆环' };
export function draw(ctx, { x, y, size, color, alpha }) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.stroke();
}
