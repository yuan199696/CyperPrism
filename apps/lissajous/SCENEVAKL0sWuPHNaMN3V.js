import { W, TAU } from '../_kit.js';

export default {
  id: 'lissajous',
  order: 7,
  type: 'SCENEVAKL0sWuPHNaMN3V',
  sceneId: 'lissajous',
  sceneUid: 'SCENEVAKL0sWuPHNaMN3V',
  name: '光绘利萨茹',
  en: 'Lissajous',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'BEAM',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12c3.5-7 5.5 7 8 0s4.5-7 8 0"></path><circle cx="12" cy="12" r="2"></circle></svg>`,
  tagline: '专用 C++ 场景 · 三束光绘曲线',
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
    { key: 'speed', label: '光绘速度', min: 0.2, max: 3, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };

    function draw(now) {
      ctx.fillStyle = '#000103';
      ctx.fillRect(0, 0, W, W);

      const t = (now / 1000) * p.speed;
      const cx = 160;
      const cy = 160;

      for (let k = 0; k < 3; k++) {
        const ax = 118 - k * 27;
        const ay = 96 - k * 19;
        const fx = 3 + k * 0.5;
        const fy = 2 + k * 0.4;
        ctx.strokeStyle = k === 1 ? p.accent : p.fg;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        for (let i = 0; i <= 110; i++) {
          const u = (i / 110) * TAU;
          const x = cx + Math.sin(u * fx + t * (0.35 + k * 0.1) + k * 1.7) * ax;
          const y = cy + Math.sin(u * fy + t * (0.28 + k * 0.08)) * ay;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 6 + pulse * 16, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = p.fg;
      ctx.beginPath();
      ctx.arc(cx, cy, 2 + pulse * 3, 0, TAU);
      ctx.fill();
    }

    return {
      draw,
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};
