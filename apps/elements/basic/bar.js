/** 基础图形 · 横线。 */
import { rgba } from '../_shared.js';
export const meta = { kind: 2, id: 'bar', uid: 'basic&UPr7LUo2h6sLMc23', label: '横线', group: '基础图形', hint: '水平线段' };
export function draw(ctx, { x, y, size, color, alpha }) {
  ctx.strokeStyle = rgba(color, alpha);
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.stroke();
}
