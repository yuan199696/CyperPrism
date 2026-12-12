/** 特效 · 刻度环（采用「脉冲环」场景的外圈 48 格刻度方案）。 */
import { TAU, mix, css, rgb } from '../_shared.js';
export const meta = { kind: 18, id: 'tickring', uid: 'effects&OPVb7RlO6mQyztPZ', label: '刻度环', group: '特效', hint: '脉冲环场景的旋转刻度环' };

export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase, count }) {
  const ticks = Math.max(3, Math.min(64, Math.round(Number(count) || 1)));
  const chosen = rgb(color);
  const minor = mix([14, 44, 50], chosen, 0.25);
  const rot = tt * 0.1 * sp + phase;
  const cx = Math.round(x);
  const cy = Math.round(y);
  ctx.globalAlpha = alpha;
  for (let i = 0; i < ticks; i += 1) {
    const a = rot + (i / ticks) * TAU;
    const major = i % 4 === 0;
    const r1 = major ? size * 0.9 : size * 0.94;
    const r2 = major ? size : size * 0.97;
    ctx.strokeStyle = css(major ? chosen : minor);
    ctx.globalAlpha = alpha * (major ? 0.8 : 0.36);
    ctx.lineWidth = major ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
