/** 建筑 · 小屋（采用「冬雪」场景的林间暖窗小屋方案）。 */
import { TAU, mix, css, rgb } from '../_shared.js';
export const meta = { kind: 14, id: 'house', uid: 'architecture&F2AML0Figicr8P3r', label: '小屋', group: '建筑', hint: '冬雪场景的雪地暖窗小屋' };

function rect(ctx, x, y, w, h, c) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = css(c);
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function tri(ctx, x1, y1, x2, y2, x3, y3, c) {
  ctx.fillStyle = css(c);
  ctx.beginPath();
  ctx.moveTo(Math.round(x1), Math.round(y1));
  ctx.lineTo(Math.round(x2), Math.round(y2));
  ctx.lineTo(Math.round(x3), Math.round(y3));
  ctx.closePath();
  ctx.fill();
}

export function draw(ctx, { x, y, size, alpha, tt, phase, color }) {
  const s = Math.max(0.5, size / 20);
  const bw = 34 * s;
  const bh = 20 * s;
  const bx = x - bw / 2;
  const gy = y;
  const chosen = rgb(color);

  ctx.globalAlpha = alpha;
  ctx.fillStyle = css(mix([120, 146, 172], [46, 70, 96], 0.45));
  ctx.beginPath();
  ctx.ellipse(x, gy + 2 * s, 28 * s, 5 * s, 0, 0, TAU);
  ctx.fill();

  rect(ctx, bx, gy - bh, bw, bh, [46, 34, 30]);
  rect(ctx, bx, gy - bh, 2 * s, bh, [30, 22, 20]);

  // 屋顶 + 积雪
  tri(ctx, bx - 6 * s, gy - bh + s, x, gy - bh - 16 * s, bx + bw + 6 * s, gy - bh + s, [38, 32, 34]);
  tri(ctx, bx - 5 * s, gy - bh, x, gy - bh - 14 * s, bx + bw + 5 * s, gy - bh, [226, 240, 252]);
  tri(ctx, bx - 3 * s, gy - bh - s, x, gy - bh - 12 * s, bx + bw + 3 * s, gy - bh - s, [246, 251, 255]);

  // 烟囱
  rect(ctx, bx + bw - 7 * s, gy - bh - 22 * s, 5 * s, 10 * s, [56, 42, 36]);
  rect(ctx, bx + bw - 8 * s, gy - bh - 23 * s, 7 * s, 2 * s, [232, 242, 252]);

  // 炊烟（随 tt 摆动）
  for (let i = 0; i < 3; i += 1) {
    const ph = tt * 0.7 + phase + i * 1.9;
    const sx = bx + bw - 5 * s + Math.sin(ph) * 3 * s;
    const sy = gy - bh - 26 * s - i * 6 * s;
    ctx.fillStyle = css(mix([150, 172, 196], [226, 238, 250], 0.15 + i * 0.12));
    ctx.beginPath();
    ctx.arc(sx, sy, (2 + i * 0.7) * s, 0, TAU);
    ctx.fill();
  }

  // 暖窗
  rect(ctx, x - 10 * s, gy - bh + 6 * s, 9 * s, 8 * s, [72, 48, 32]);
  rect(ctx, x - 9 * s, gy - bh + 7 * s, 7 * s, 6 * s, [255, 196, 108]);
  rect(ctx, x - 7 * s, gy - bh + 8 * s, 3 * s, 3 * s, [255, 232, 170]);
  rect(ctx, x - 9 * s, gy - bh + 9 * s, s, 3 * s, [180, 116, 56]);

  // 门
  rect(ctx, x + 5 * s, gy - bh + 9 * s, 7 * s, bh - 9 * s, [52, 36, 30]);
  // 窗光洒在雪地上
  rect(ctx, x - 15 * s, gy, 30 * s, 3 * s, mix([232, 243, 252], [224, 170, 96], 0.32));
  rect(ctx, x - 9 * s, gy + 2 * s, 18 * s, 2 * s, mix([232, 243, 252], [224, 170, 96], 0.18));

  // 让 color 参数参与一点点暖光染色，保留场景主色
  rect(ctx, x - 4 * s, gy - bh + 10 * s, 2 * s, 2 * s, mix([255, 232, 170], chosen, 0.18));
  ctx.globalAlpha = 1;
}
