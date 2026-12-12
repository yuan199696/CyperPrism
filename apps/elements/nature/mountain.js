/** 自然 · 山脊（采用「冬雪」场景的远山 / 近山雪脊方案）。 */
import { W, mix, css, rgb, hash01, tri } from '../_shared.js';
export const meta = { kind: 12, id: 'mountain', uid: 'nature&XNnNVXXYSmamlB7l', label: '山脊', group: '自然', hint: '冬雪场景的远山 + 近山雪脊' };

export function draw(ctx, { y, size, color, alpha, phase, count }) {
  const peaks = Math.max(1, Math.min(12, Math.round(Number(count) || 1)));
  const chosen = rgb(color);
  const pale = mix([206, 225, 242], chosen, 0.18);

  const ridge = (baseY, height, deepColor, capColor) => {
    const width = W / peaks;
    const tips = [];
    for (let k = 0; k < peaks; k += 1) {
      const px = width * (k + 0.5) + (hash01(k * 2.7 + 1) - 0.5) * width * 0.18;
      const h = height * (0.55 + hash01(k * 4.1 + 2) * 0.35 + 0.1 * Math.sin(phase + k * 1.3));
      const py = baseY - h;
      tri(ctx, px - width * 0.72, baseY, px, py, px + width * 0.72, baseY);
      tips.push([px, py]);
    }
    const capH = Math.max(5, size * 0.14);
    ctx.fillStyle = css(capColor);
    for (const [px, py] of tips) {
      tri(ctx, px - capH * 0.62, py + capH, px, py, px + capH * 0.62, py + capH);
      tri(ctx, px - capH * 0.26, py + capH, px, py, px + capH * 0.26, py + capH);
    }
    return deepColor;
  };

  ctx.globalAlpha = alpha;
  // 远山：更暗、更低
  ctx.fillStyle = css(mix([18, 36, 56], chosen, 0.18));
  ridge(y - size * 0.1, size * 0.82, mix([18, 36, 56], chosen, 0.18), mix(pale, [172, 199, 224], 0.5));
  // 近山：更深、更高，雪帽更亮
  ctx.fillStyle = css(mix([12, 28, 46], chosen, 0.24));
  ridge(y, size, mix([12, 28, 46], chosen, 0.24), pale);
  ctx.globalAlpha = 1;
}
