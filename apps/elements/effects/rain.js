/** 特效 · 数据雨（采用「数据雨」场景的下坠数据块方案）。 */
import { W, H, rgba, mix, css, rgb, hash01 } from '../_shared.js';
export const meta = { kind: 11, id: 'rain', uid: 'effects&jT43vNiRY5ZfyxF7', label: '数据雨', group: '特效', hint: '数据雨场景的下坠数据块与撕裂扫描' };

export function draw(ctx, { x, size, color, alpha, tt, sp, phase, count }) {
  const cols = Math.max(1, Math.min(20, Math.round(Number(count) || 1)));
  const chosen = rgb(color);
  const colW = W / cols;
  const blockW = Math.max(3, Math.min(7, Math.round(size / 2)));
  const trailLen = Math.max(3, Math.min(11, Math.round(size / 2)));
  const offset = (Number(x) - W / 2) * 0.16;

  // 背景网格（元素只叠加很淡的一层，不抢场景背景）
  ctx.globalAlpha = alpha * 0.07;
  ctx.strokeStyle = css(chosen);
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx + 0.5, 0);
    ctx.lineTo(gx + 0.5, H);
    ctx.stroke();
  }
  for (let gy = 0; gy <= H; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy + 0.5);
    ctx.lineTo(W, gy + 0.5);
    ctx.stroke();
  }

  ctx.globalAlpha = alpha;
  for (let i = 0; i < cols; i += 1) {
    const len = 3 + Math.floor(hash01(i * 2.3 + 1) * Math.max(1, trailLen - 2));
    const total = H + len * 9;
    const speed = 45 + hash01(i * 5.1 + 2) * 110;
    const headY = ((tt * speed * sp + hash01(i * 7.3 + 3) * total) % total) - len * 9 + phase * 0;
    const bx = ((i * colW + (colW - blockW) / 2 + offset) % W + W) % W;
    for (let s = 0; s < len; s += 1) {
      const by = Math.round(headY) - s * 9;
      if (by < -8 || by > H) continue;
      if (s === 0) ctx.fillStyle = `rgba(235,255,250,${alpha * 0.95})`;
      else if (s < 3) ctx.fillStyle = rgba(color, alpha * 0.9);
      else ctx.fillStyle = css(mix(chosen, [0, 18, 14], 0.55 + (s / len) * 0.35));
      ctx.fillRect(Math.round(bx), by, blockW, 6);
    }
  }

  // 偶发横向撕裂
  const tearPhase = (tt * 0.37) % 3;
  if (tearPhase < 0.12) {
    const ty = 40 + ((tt * 240) % 240);
    ctx.fillStyle = rgba(color, alpha * 0.18);
    ctx.fillRect(0, Math.round(ty), W, 3);
    ctx.fillStyle = `rgba(255,255,255,${alpha * 0.32})`;
    ctx.fillRect(0, Math.round(ty) + 14, W, 1);
  }
  ctx.globalAlpha = 1;
}
