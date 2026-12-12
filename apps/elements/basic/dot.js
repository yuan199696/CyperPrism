/** 基础图形 · 圆点。 */
import { TAU, rgba } from '../_shared.js';
export const meta = { kind: 0, id: 'dot', uid: 'basic&p4kGnDow7jxIxDDB', label: '圆点', group: '基础图形', hint: '实心圆点' };
export function draw(ctx, { x, y, size, color, alpha }) {
  ctx.fillStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.arc(x, y, size, 0, TAU);
  ctx.fill();
}
