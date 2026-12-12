/** 线条鱼 · 线稿鱼元素包。 */
import { linePen, mix, clamp01, LINE_WHITE, LINE_INK, TAU } from './_shared.js';

export const meta = {
  id: 'linefish', uid: 'creatures&fish&mytEdrYSf8S3cPqE',
  label: '线条鱼',
  style: 1,
  species: 0,
  hint: '线条鱼 · 线稿鱼',
};

export function draw(ctx, { x, y, size, len, dir, phase, colorA, colorB, t, small = false }) {
  const s = Math.max(2, Number(size) || 8);
  const L = Math.max(4, Number(len) || s * 3.3);
  const d = dir < 0 ? -1 : 1;
  const n = small ? 6 : s > 11 ? 16 : 10;
  const amp = s * 0.42;
  const beat = t * (small ? 7.5 : s > 11 ? 2.1 : 5.0) + phase;
  const wave = 2.6;
  const colorAt = (u) => mix(colorA, colorB, clamp01(u));
  const dimAt = (u) => mix(colorAt(u), LINE_INK, 0.52);
  const pen = linePen(ctx);
  const { line, ring, pixel } = pen;

  const center = [];
  const radius = [];
  for (let i = 0; i <= n; i++) {
    const th = (Math.PI * i) / n;
    const u = (1 - Math.cos(th)) / 2;
    const cx = x - d * L * u;
    const cy = y + Math.sin(beat - u * wave) * amp * Math.pow(u, 1.35);
    const r = s * Math.pow(Math.sin(th), 0.65) * (1 - 0.2 * u);
    center.push([cx, cy, u]);
    radius.push(r);
  }

  const outline = [[center[0][0], center[0][1], 0]];
  for (let i = 1; i < n; i++) outline.push([center[i][0], center[i][1] - radius[i], center[i][2]]);
  outline.push([center[n][0], center[n][1], 1]);
  for (let i = n - 1; i > 0; i--) outline.push([center[i][0], center[i][1] + radius[i], center[i][2]]);
  outline.push([center[0][0], center[0][1], 0]);

  if (!small && s <= 11) {
    for (let i = 1; i < outline.length; i++) {
      const u = (outline[i - 1][2] + outline[i][2]) * 0.5;
      line(outline[i - 1][0], outline[i - 1][1] + 1, outline[i][0], outline[i][1] + 1, dimAt(u));
    }
  }
  for (let i = 1; i < outline.length; i++) {
    const u = (outline[i - 1][2] + outline[i][2]) * 0.5;
    line(outline[i - 1][0], outline[i - 1][1], outline[i][0], outline[i][1], colorAt(u));
  }

  const tail = center[n];
  const wag = Math.sin(beat - wave - 0.7) * amp * 1.6;
  const tailLen = s * (small ? 1.1 : 1.45);
  const spread = s * (small ? 0.62 : 0.85);
  const tx = tail[0] - d * tailLen;
  const upTip = [tx, tail[1] - spread + wag];
  const loTip = [tx, tail[1] + spread + wag];
  const notch = [tx + d * tailLen * 0.42, tail[1] + wag * 0.5];
  const lobe = (tip, sign) => {
    const mid = [tail[0] - d * tailLen * 0.62, tail[1] + sign * spread * 0.55 + wag * 0.85];
    line(tail[0], tail[1], mid[0], mid[1], colorB);
    line(mid[0], mid[1], tip[0], tip[1], colorB);
  };
  lobe(upTip, -1);
  lobe(loTip, 1);
  line(upTip[0], upTip[1], notch[0], notch[1], colorB);
  line(notch[0], notch[1], loTip[0], loTip[1], colorB);

  if (small) {
    pixel(x + d * s * 0.3, y - s * 0.25, LINE_WHITE);
    return;
  }

  for (let i = 1; i < n - 1; i++) {
    line(center[i][0], center[i][1], center[i + 1][0], center[i + 1][1], mix(colorAt(center[i][2]), LINE_WHITE, 0.16));
  }

  const finColor = mix(colorB, LINE_WHITE, 0.3);
  const at = (u, side) => {
    const i = Math.max(0, Math.min(n, Math.round(u * n)));
    return [center[i][0], center[i][1] + side * radius[i], center[i][2]];
  };
  const d1 = at(0.34, -1);
  const d2 = at(0.58, -1);
  const peak = [(d1[0] + d2[0]) / 2 - d * s * 0.32, Math.min(d1[1], d2[1]) - s * 0.52];
  line(d1[0], d1[1], peak[0], peak[1], finColor);
  line(peak[0], peak[1], d2[0], d2[1], finColor);
  const v1 = at(0.36, 1);
  const v2 = at(0.5, 1);
  const vp = [(v1[0] + v2[0]) / 2 - d * s * 0.3, Math.max(v1[1], v2[1]) + s * 0.4];
  line(v1[0], v1[1], vp[0], vp[1], finColor);
  line(vp[0], vp[1], v2[0], v2[1], finColor);
  const p1 = at(0.26, 0.35);
  line(p1[0], p1[1], p1[0] - d * s * 0.48, p1[1] + s * 0.4, finColor);
  line(p1[0], p1[1], p1[0] - d * s * 0.16, p1[1] + s * 0.52, finColor);

  const g = at(0.18, -1);
  line(g[0], g[1], g[0] - d * s * 0.16, g[1] + s * 0.72, mix(colorA, colorB, 0.2));

  const ex = x - d * L * 0.1;
  const ey = y - s * 0.28;
  ring(ex, ey, Math.max(1.2, s * 0.14), mix(colorA, LINE_WHITE, 0.4));
  pixel(ex + 0.5, ey - 0.5, LINE_WHITE);

  const streak = mix(colorB, LINE_INK, 0.5);
  line(tx, tail[1] + spread + wag, tx - d * 7, tail[1] + spread * 1.1 + wag * 0.8, streak);
  line(tx, tail[1] - spread + wag, tx - d * 5, tail[1] - spread * 1.1 + wag * 0.8, streak);
}
