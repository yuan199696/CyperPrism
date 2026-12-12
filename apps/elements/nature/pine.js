/** 自然 · 松树（采用「冬雪」场景的雪顶松树方案）。 */
import { mix, css, rgb, hash01, tri } from '../_shared.js';
export const meta = { kind: 13, id: 'pine', uid: 'nature&L8M8QIzlhv7B7GHj', label: '松树', group: '自然', hint: '冬雪场景的雪顶松树' };

function toneColors(tone, chosen) {
  if (tone === 0) {
    return {
      trunk: mix([12, 26, 38], chosen, 0.1),
      needle: mix([10, 30, 42], chosen, 0.14),
      cap: mix([132, 162, 188], [255, 255, 255], 0.25),
      lit: mix([24, 58, 74], chosen, 0.1),
    };
  }
  if (tone === 1) {
    return {
      trunk: [22, 18, 18],
      needle: mix([11, 38, 52], chosen, 0.16),
      cap: [186, 210, 230],
      lit: [28, 66, 84],
    };
  }
  return {
    trunk: [26, 20, 18],
    needle: mix([8, 30, 44], chosen, 0.14),
    cap: [226, 240, 252],
    lit: [30, 74, 92],
  };
}

export function draw(ctx, { x, y, size, color, alpha, phase, count }) {
  const trees = Math.max(1, Math.min(12, Math.round(Number(count) || 1)));
  const chosen = rgb(color);
  const spacing = Math.max(12, size * 0.9);
  ctx.globalAlpha = alpha;

  for (let k = 0; k < trees; k += 1) {
    const tone = k % 3;
    const c = toneColors(tone, chosen);
    const tx = x + (k - (trees - 1) / 2) * spacing;
    const h = size * (0.78 + hash01(k * 3.1 + 1) * 0.28);
    const baseY = y;
    const trunkH = h * 0.16;
    ctx.fillStyle = css(c.trunk);
    ctx.fillRect(Math.round(tx - Math.max(1, size * 0.025)), Math.round(baseY - trunkH), Math.max(2, Math.round(size * 0.05)), Math.round(trunkH + 3));

    const tiers = 3;
    for (let i = 0; i < tiers; i += 1) {
      const topY = baseY - h + i * h * 0.23;
      const th = h * (0.4 - i * 0.05);
      const tw = h * (0.31 - i * 0.055);
      ctx.fillStyle = css(c.needle);
      tri(ctx, tx, topY, tx + tw, topY + th, tx - tw, topY + th);
      ctx.fillStyle = css(c.lit);
      tri(ctx, tx, topY, tx - tw * 0.62, topY + th * 0.78, tx - tw * 0.18, topY + th);
      ctx.fillStyle = css(c.cap);
      tri(ctx, tx, topY - 1, tx + tw * 0.54, topY + th * 0.4, tx - tw * 0.54, topY + th * 0.4);
      ctx.fillStyle = css(mix(c.cap, [255, 255, 255], 0.45));
      tri(ctx, tx, topY - 1, tx + tw * 0.24, topY + th * 0.22, tx - tw * 0.24, topY + th * 0.22);
    }
  }
  ctx.globalAlpha = 1;
  void phase;
}
