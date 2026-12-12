/** 特效 · 粒子环（采用「脉冲环」场景的扩散环 + 扫描点方案）。 */
import { TAU, mix, css, rgb } from '../_shared.js';
export const meta = { kind: 4, id: 'particles', uid: 'effects&U1ktzAuccSYOomSy', label: '粒子环', group: '特效', hint: '脉冲环场景的扩散环与扫描粒子' };

export function draw(ctx, { x, y, size, color, alpha, tt, sp, phase, count }) {
  const maxR = Math.max(6, size);
  const fg = rgb(color);
  const accent = mix([255, 45, 149], fg, 0.18);
  const cx = Math.round(x);
  const cy = Math.round(y);
  ctx.globalAlpha = alpha;
  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = rgbaSafe(color);
  for (let i = 0; i < 6; i += 1) {
    const p = ((tt * 0.11 * sp + i / 6 + phase) % 1 + 1) % 1;
    const r = p * maxR;
    const fade = (1 - p) * (1 - p);
    const c = i % 2 ? accent : fg;
    ctx.strokeStyle = css(c);
    ctx.globalAlpha = alpha * (0.1 + fade * 0.75);
    ctx.lineWidth = 1 + fade * 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.shadowBlur = 0;

  // 中心脉冲
  const pulse = 0.5 + 0.5 * Math.sin(tt * 1.6 * sp + phase);
  ctx.globalAlpha = alpha * 0.9;
  ctx.fillStyle = css(fg);
  ctx.beginPath();
  ctx.arc(cx, cy, 2 + pulse * 3.5, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = alpha * 0.6;
  ctx.strokeStyle = css(accent);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, 10 + pulse * 9, 0, TAU);
  ctx.stroke();

  // 扫描粒子
  const n = Math.max(3, Math.min(24, Math.round(Number(count) || 1)));
  for (let i = 0; i < n; i += 1) {
    const a = tt * 1.1 * sp + phase - i * 0.035;
    const r = maxR * (0.22 + (i / Math.max(1, n)) * 0.78);
    ctx.globalAlpha = alpha * Math.max(0.18, 0.9 - i * 0.05);
    ctx.fillStyle = css(fg);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.7, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function rgbaSafe(color) {
  const c = rgb(color);
  return `rgba(${c[0]},${c[1]},${c[2]},0.8)`;
}
