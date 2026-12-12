import { TAU, rgba, base, hud } from '../_kit.js';

export default {
  id: 'rings',
  order: 4,
  type: 'SCENEScLpaeMPzXljojqD',
  sceneId: 'rings',
  sceneUid: 'SCENEScLpaeMPzXljojqD',
  name: '脉冲环',
  en: 'Pulse Ring',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'SCAN',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="8.5"></circle><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"></circle></svg>`,
  tagline: '雷达刻度与呼吸光晕',
  defaults: {
    fps: 16,
    brightness: 100,
    fg: '#26F7FF',
    accent: '#FF2D95',
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,
  },
  controls: [
    { key: 'speed', label: '脉冲速度', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };

    function draw(now) {
      const t = now / 1000;
      base(ctx);

      const bg = ctx.createRadialGradient(160, 160, 10, 160, 160, 210);
      bg.addColorStop(0, rgba(p.fg, 0.07));
      bg.addColorStop(0.55, 'rgba(4,12,20,0.4)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 320, 320);

      // outer ticks
      const rot = t * 0.1 * p.speed;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU + rot;
        const major = i % 4 === 0;
        const r1 = 138;
        const r2 = major ? 149 : 143;
        ctx.strokeStyle = major ? rgba(p.fg, 0.75) : 'rgba(30,120,140,0.28)';
        ctx.lineWidth = major ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(160 + Math.cos(a) * r1, 160 + Math.sin(a) * r1);
        ctx.lineTo(160 + Math.cos(a) * r2, 160 + Math.sin(a) * r2);
        ctx.stroke();
      }

      // expanding rings
      ctx.save();
      ctx.shadowBlur = 14;
      for (let i = 0; i < 6; i++) {
        const phase = (t * 0.11 * p.speed + i / 6) % 1;
        const r = phase * 152;
        const fade = (1 - phase) * (1 - phase);
        const color = i % 2 ? p.accent : p.fg;
        ctx.strokeStyle = rgba(color, 0.1 + fade * 0.75);
        ctx.shadowColor = color;
        ctx.lineWidth = 1 + fade * 1.6;
        ctx.beginPath();
        ctx.arc(160, 160, r, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();

      // centre pulse
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 * p.speed);
      ctx.fillStyle = rgba(p.fg, 0.9);
      ctx.beginPath();
      ctx.arc(160, 160, 2 + pulse * 3.5, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(p.accent, 0.6);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(160, 160, 10 + pulse * 9, 0, TAU);
      ctx.stroke();

      // sweep dots
      for (let i = 0; i < 9; i++) {
        const a = t * 1.1 * p.speed - i * 0.035;
        const r = 26 + i * 14;
        ctx.fillStyle = rgba(p.fg, 0.9 - i * 0.09);
        ctx.beginPath();
        ctx.arc(160 + Math.cos(a) * r, 160 + Math.sin(a) * r, 1.7, 0, TAU);
        ctx.fill();
      }

      hud(ctx, rgba(p.fg, 0.2));
    }

    return {
      setParams(next) { p = { ...p, ...next }; },
      draw,
    };
  },
};
