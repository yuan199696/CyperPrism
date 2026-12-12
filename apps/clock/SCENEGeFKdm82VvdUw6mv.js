import { TAU, rgba, base, hud, sevenSeg } from '../_kit.js';

export default {
  id: 'clock',
  order: 6,
  type: 'SCENEGeFKdm82VvdUw6mv',
  sceneId: 'clock',
  sceneUid: 'SCENEGeFKdm82VvdUw6mv',
  name: '轨道时钟',
  en: 'Orbital Clock',
  category: 'system',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'NTP',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.5V12l3 2"></path></svg>`,
  tagline: 'NTP 自动校时 · 七段悬浮数字',
  defaults: {
    fps: 5,
    brightness: 100,
    fg: '#EAF7FF',
    accent: '#26F7FF',
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,
  },
  controls: [],

  createScene(ctx, initial) {
    let p = { ...initial };

    function draw(now) {
      const t = now / 1000;
      base(ctx);

      const d = new Date();
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      const ss = d.getSeconds();

      const off = 'rgba(5,18,22,0.9)';
      ctx.save();
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = 8;
      const w = 56;
      const h = 100;
      const y = 108;
      const xs = [21, 87, 187, 253];
      const digits = [hh[0], hh[1], mm[0], mm[1]].map(Number);
      digits.forEach((digit, i) => sevenSeg(ctx, xs[i], y, w, h, digit, p.fg, off));
      ctx.restore();

      // colon
      const on = (now / 500) % 2 < 1;
      ctx.fillStyle = on ? p.accent : off;
      ctx.fillRect(155, 140, 10, 10);
      ctx.fillRect(155, 176, 10, 10);

      // seconds bar
      ctx.fillStyle = 'rgba(80,160,170,0.14)';
      ctx.fillRect(40, 244, 240, 3);
      ctx.fillStyle = p.accent;
      ctx.fillRect(40, 244, 240 * (ss / 60), 3);

      // outer ring
      ctx.strokeStyle = rgba(p.fg, 0.14);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(160, 160, 132, 0, TAU);
      ctx.stroke();

      // rotating satellite
      const a = t * 0.5;
      ctx.fillStyle = rgba(p.accent, 0.8);
      ctx.beginPath();
      ctx.arc(160 + Math.cos(a) * 132, 160 + Math.sin(a) * 132, 2, 0, TAU);
      ctx.fill();

      hud(ctx, rgba(p.fg, 0.2));
    }

    return {
      setParams(next) { p = { ...p, ...next }; },
      draw,
    };
  },
};
