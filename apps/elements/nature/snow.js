/** 自然 · 雪花（采用「冬雪」场景的三层飘雪方案）。 */
import { W, H, TAU, mix, css, rgb, hash01 } from '../_shared.js';
export const meta = { kind: 10, id: 'snow', uid: 'nature&noOtSDClkBn9pvNv', label: '雪花', group: '自然', hint: '冬雪场景的三层深度飘雪' };

export function draw(ctx, { x, size, color, alpha, tt, sp, phase, count }) {
  const n = Math.max(1, Math.min(140, Number(count) || 1));
  const chosen = rgb(color);
  const pale = mix([246, 252, 255], chosen, 0.22);
  const deep = [128, 162, 194];
  const growth = Math.max(0.6, Math.min(1.6, size / 5));
  const pixel = (px, py, c) => {
    ctx.fillStyle = css(c);
    ctx.fillRect(Math.round(px), Math.round(py), 1, 1);
  };
  ctx.globalAlpha = alpha;

  for (let k = 0; k < n; k += 1) {
    const z = 0.1 + hash01(k * 1.7 + 1) * 0.52;
    const ph = hash01(k * 3.1 + 2) * TAU + phase;
    const fall = (9 + 25 * z) * sp;
    const fx = ((x + k * 53 + Math.sin(tt * 0.0011 * 1000 + ph) * (6 + 15 * z)) % W + W) % W;
    const fy = ((tt * fall + hash01(k * 5.3 + 3) * H) % H + H) % H;
    const r = Math.max(1, Math.min(3, Math.round((1 + z * 2) * growth)));
    const c = mix(mix(deep, pale, 0.32 + z * 0.68), chosen, 0.14);
    const sx = Math.round(fx);
    const sy = Math.round(fy);
    if (r <= 1) {
      pixel(sx, sy, c);
    } else if (r === 2) {
      pixel(sx - 1, sy, c);
      pixel(sx + 1, sy, c);
      pixel(sx, sy - 1, c);
      pixel(sx, sy + 1, c);
    } else {
      const arm = r + 1;
      const dim = mix(c, [200, 226, 248], 0.35);
      pixel(sx - arm, sy, c);
      pixel(sx + arm, sy, c);
      for (let d = 1; d <= arm * 0.7; d += 1) {
        pixel(sx - d, sy - d, dim);
        pixel(sx + d, sy + d, dim);
        pixel(sx - d, sy + d, dim);
        pixel(sx + d, sy - d, dim);
      }
      pixel(sx, sy, [255, 255, 255]);
    }
  }
  ctx.globalAlpha = 1;
}
