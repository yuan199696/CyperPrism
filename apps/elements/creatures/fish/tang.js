/** 深海鱼缸 · 蓝倒吊元素包。 */
import { aquariumPen, aquariumPalette, AQUARIUM_YELLOW, AQUARIUM_INK, mix } from './_shared.js';

export const meta = {
  id: 'tang', uid: 'creatures&fish&UpxWBUPuxUpNn5l5',
  label: '蓝倒吊',
  style: 0,
  species: 1,
  hint: '深海鱼缸 · 蓝倒吊',
};

export function draw(ctx, { x, y, dir, size, wag }) {
  const s = Math.max(1, Number(size) || 8);
  const d = dir < 0 ? -1 : 1;
  const { base: c1, belly, outline, white, ink } = aquariumPalette(1);
  const pen = aquariumPen(ctx);
  const rx = s * 1.5;
  const ry = s;

  pen.fin([x - d * rx * 0.72, y - s * 0.42, x - d * (rx + s * 1.2), y - s * 0.95 + wag, x - d * (rx + s * 1.2), y + s * 0.95 + wag], AQUARIUM_YELLOW, outline);
  pen.fin([x - d * rx * 0.72, y + s * 0.42, x - d * (rx + s * 1.2), y + s * 0.95 + wag, x - d * rx * 0.72, y], AQUARIUM_YELLOW, outline);
  pen.fin([x - d * rx * 0.35, y - ry * 0.78, x + d * rx * 0.3, y - ry * 1.4, x + d * rx * 0.75, y - ry * 0.5], c1, outline);
  pen.ellipse(x, y, rx + 1.4, ry + 1.4, outline);
  pen.ellipse(x, y, rx, ry, c1);
  pen.ellipse(x + d * 1.4, y + ry * 0.32, rx * 0.66, ry * 0.48, belly);
  const mark = mix(c1, AQUARIUM_INK, 0.8);
  pen.line(x + d * s * 0.02, y - ry * 0.72, x + d * s * 0.4, y - ry * 0.18, mark, 2);
  pen.line(x + d * s * 0.4, y - ry * 0.18, x + d * s * 0.82, y - ry * 0.04, mark, 2);
  pen.ellipse(x - d * s * 0.1, y + ry * 0.2, s * 0.44, s * 0.26, AQUARIUM_YELLOW);
  pen.eye(x + d * rx * 0.58, y - ry * 0.3, s, white, ink);
}
