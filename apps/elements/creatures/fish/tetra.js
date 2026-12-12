/** 深海鱼缸 · 霓虹灯元素包。 */
import { aquariumPen, aquariumPalette, TETRA_STRIPE, TETRA_RED } from './_shared.js';

export const meta = {
  id: 'tetra', uid: 'creatures&fish&w2mQ36z4FcMAZvKt',
  label: '霓虹灯',
  style: 0,
  species: 2,
  hint: '深海鱼缸 · 霓虹灯',
};

export function draw(ctx, { x, y, dir, size, wag }) {
  const s = Math.max(1, Number(size) || 8);
  const d = dir < 0 ? -1 : 1;
  const { base: c1, c2, outline, white, ink } = aquariumPalette(2);
  const pen = aquariumPen(ctx);
  const rx = s * 2.4;
  const ry = s * 0.8;

  pen.fin([x - d * rx * 0.68, y - s * 0.3, x - d * (rx + s * 1.0), y - s * 0.5 + wag, x - d * (rx + s * 1.0), y + s * 0.5 + wag], c2, outline);
  pen.ellipse(x, y, rx + 1, ry + 1, outline);
  pen.ellipse(x, y, rx, ry, c1);
  pen.ellipse(x + d * s * 0.35, y - ry * 0.06, rx * 0.72, s * 0.34, TETRA_STRIPE);
  pen.ellipse(x - d * s * 0.95, y + ry * 0.36, s * 0.66, s * 0.34, TETRA_RED);
  pen.eye(x + d * rx * 0.52, y - ry * 0.18, s * 1.2, white, ink);
}
