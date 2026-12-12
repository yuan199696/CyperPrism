import { TAU, clamp, rgba, base, hud } from '../_kit.js';

export default {
  id: 'starfield',
  order: 3,
  type: 'SCENEjTm4iEQPVMTQ57AL',
  sceneId: 'starfield',
  sceneUid: 'SCENEjTm4iEQPVMTQ57AL',
  name: '曲速星场',
  en: 'Warp Field',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'WARP',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5L4.5 11 10 9l2-5.5Z"></path></svg>`,
  tagline: '从中心向外扩散的光迹',
  defaults: {
    fps: 16,
    brightness: 100,
    fg: '#EAF7FF',
    accent: '#9B7BFF',
    speed: 1,
    stars: 90,
    fish: 7,
    plants: 6,
  },
  controls: [
    { key: 'stars', label: '星点数量', min: 30, max: 110, step: 5, suffix: ' 颗' },
    { key: 'speed', label: '曲速倍率', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    let stars = [];

    function rebuild() {
      const n = clamp(Math.round(p.stars), 30, 110);
      stars = Array.from({ length: n }, () => ({
        angle: Math.random() * TAU,
        dist: Math.random(),
        prev: 0,
        speed: 0.18 + Math.random() * 0.75,
        tint: Math.floor(Math.random() * 3),
      }));
    }
    rebuild();

    function draw(now, dt) {
      const t = now / 1000;
      const k = clamp(dt, 0, 50) / 1000;
      base(ctx);

      const core = ctx.createRadialGradient(160, 160, 4, 160, 160, 190);
      core.addColorStop(0, 'rgba(60,120,190,0.22)');
      core.addColorStop(0.4, 'rgba(20,50,90,0.12)');
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = core;
      ctx.fillRect(0, 0, 320, 320);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const colors = [
        [180, 240, 255],
        [38, 247, 255],
        [255, 90, 210],
      ];

      for (const s of stars) {
        s.prev = s.dist;
        s.dist += (0.08 + s.dist * 0.55) * s.speed * p.speed * k;
        if (s.dist > 1.02) {
          s.dist = 0.015;
          s.angle = Math.random() * TAU;
          s.speed = 0.18 + Math.random() * 0.75;
          continue;
        }
        const c = colors[s.tint];
        const alpha = clamp(s.dist * 1.3, 0.12, 1);
        const r1 = s.prev * 235;
        const r2 = s.dist * 235;
        const x1 = 160 + Math.cos(s.angle) * r1;
        const y1 = 160 + Math.sin(s.angle) * r1;
        const x2 = 160 + Math.cos(s.angle) * r2;
        const y2 = 160 + Math.sin(s.angle) * r2;
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha * 0.8})`;
        ctx.lineWidth = 0.8 + s.dist * 1.8;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (s.dist > 0.5) {
          ctx.fillStyle = `rgba(255,255,255,${alpha})`;
          ctx.beginPath();
          ctx.arc(x2, y2, 0.9 + s.dist, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();

      // slow halo pulse
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.1);
      ctx.strokeStyle = rgba(p.accent, 0.15 + pulse * 0.12);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(160, 160, 4 + pulse * 5, 0, TAU);
      ctx.stroke();

      hud(ctx, 'rgba(180,220,255,0.14)');
    }

    return {
      setParams(next) {
        const before = p.stars;
        p = { ...p, ...next };
        if (p.stars !== before) rebuild();
      },
      draw,
    };
  },
};
