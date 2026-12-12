/** 深海鱼缸 · 神仙鱼元素包。 */
import { aquariumPen, aquariumPalette, mix } from './_shared.js';

export const meta = {
  id: 'angel', uid: 'creatures&fish&ImjhVqM7Ahy4SNtp',
  label: '神仙鱼',
  style: 0,
  species: 3,
  hint: '深海鱼缸 · 神仙鱼',
};

export function draw(ctx, { x, y, dir, size, wag }) {
  const s = Math.max(1, Number(size) || 8);
  const d = dir < 0 ? -1 : 1;
  const { base: c1, c2, belly, outline, white, ink } = aquariumPalette(3);
  const pen = aquariumPen(ctx);
  const rx = s * 0.72;
  const ry = s * 1.4;

  pen.fin([x + d * rx * 0.7, y - ry * 0.45, x - d * rx * 0.25, y - ry * 2.0, x - d * rx * 1.5, y - ry * 0.75], c2, outline);
  pen.fin([x + d * rx * 0.7, y + ry * 0.45, x - d * rx * 0.25, y + ry * 2.0, x - d * rx * 1.5, y + ry * 0.75], c2, outline);
  pen.fin([x - d * rx * 0.7, y, x - d * (rx + s * 0.85), y - s * 0.7 + wag, x - d * (rx + s * 0.85), y + s * 0.7 + wag], c2, outline);
  pen.ellipse(x, y, rx + 1.2, ry + 1.2, outline);
  pen.ellipse(x, y, rx, ry, c1);
  pen.ellipse(x + d * 1, y + ry * 0.1, rx * 0.56, ry * 0.62, belly);
  const dark = mix(c1, [5, 12, 20], 0.7);
  for (const bx of [-0.34, 0.34]) {
    pen.ellipse(x + d * s * bx, y, s * 0.14, ry * 0.86, dark);
  }
  pen.tri(x + d * rx * 0.6, y - 1.6, x + d * (rx + 3.2), y, x + d * rx * 0.6, y + 1.6, c1);
  pen.eye(x + d * rx * 0.34, y - ry * 0.24, s * 0.9, white, ink);
}
