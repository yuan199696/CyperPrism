/** 深海鱼缸 · 小丑鱼元素包。 */
import { aquariumPen, aquariumPalette, AQUARIUM_BAND } from './_shared.js';

export const meta = {
  id: 'clownfish', uid: 'creatures&fish&m4g6A16nGYGkqOqC',
  label: '小丑鱼',
  style: 0,
  species: 0,
  hint: '深海鱼缸 · 小丑鱼',
};

export function draw(ctx, { x, y, dir, size, wag }) {
  const s = Math.max(1, Number(size) || 8);
  const d = dir < 0 ? -1 : 1;
  const { base: c1, c2, belly, outline, white, ink } = aquariumPalette(0);
  const pen = aquariumPen(ctx);
  const rx = s * 1.58;
  const ry = s * 1.04;

  pen.fin([x - d * rx * 0.72, y - s * 0.42, x - d * (rx + s * 1.5), y - s * 1.05 + wag, x - d * (rx + s * 1.5), y + s * 1.05 + wag], c1, outline);
  pen.fin([x - d * rx * 0.72, y + s * 0.42, x - d * (rx + s * 1.5), y + s * 1.05 + wag, x - d * rx * 0.72, y], c1, outline);
  pen.fin([x - d * s * 0.55, y - ry * 0.7, x + d * s * 0.2, y - ry * 1.62, x + d * s * 0.72, y - ry * 0.55], c2, outline);
  pen.ellipse(x, y, rx + 1.4, ry + 1.4, outline);
  pen.ellipse(x, y, rx, ry, c1);
  pen.ellipse(x + d * 1.2, y + ry * 0.38, rx * 0.66, ry * 0.46, belly);
  for (const bx of [-0.42, 0.62]) {
    pen.ellipse(x + d * s * bx - 1.6, y, s * 0.3, ry * 0.96, outline);
    pen.ellipse(x + d * s * bx + 1.6, y, s * 0.18, ry * 0.99, outline);
    pen.ellipse(x + d * s * bx, y, s * 0.24, ry * 0.93, AQUARIUM_BAND);
  }
  pen.ellipse(x - d * s * 0.08, y + ry * 0.16, s * 0.46, s * 0.27, c2);
  pen.eye(x + d * rx * 0.6, y - ry * 0.22, s, white, ink);
  pen.pixel(x + d * (rx - 1), y + ry * 0.24, outline);
}
