import { W, H, clamp, rgba, base, hud } from '../_kit.js';

export default {
  id: 'rain',
  order: 2,
  type: 'SCENEdegiidFCIYCfbiAC',
  sceneId: 'rain',
  sceneUid: 'SCENEdegiidFCIYCfbiAC',
  name: '数据雨',
  en: 'Data Rain',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'STREAM',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4v6M8 14v6M12 6v4M12 14v4M16 4v8M16 16v4"></path></svg>`,
  tagline: '下坠的数据块与撕裂扫描',
  defaults: {
    fps: 16,
    brightness: 100,
    fg: '#8CFF5A',
    accent: '#26F7FF',
    speed: 1.2,
    fish: 7,
    plants: 6,
    stars: 90,
  },
  controls: [
    { key: 'speed', label: '下落速度', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    const drops = Array.from({ length: 20 }, (_, i) => ({
      x: 8 + i * 16,
      y: -Math.random() * 300,
      speed: 45 + Math.random() * 110,
      len: 3 + Math.floor(Math.random() * 9),
    }));

    function draw(now, dt) {
      const t = now / 1000;
      const k = clamp(dt, 0, 50) / 1000;
      base(ctx);

      const glow = ctx.createRadialGradient(160, 140, 20, 160, 140, 240);
      glow.addColorStop(0, rgba(p.accent, 0.1));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(70,220,190,0.07)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 32) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let y = 0; y <= H; y += 32) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }

      for (const d of drops) {
        d.y += d.speed * k * p.speed;
        if (d.y - d.len * 9 > H) {
          d.y = -Math.random() * 90;
          d.speed = 45 + Math.random() * 110;
          d.len = 3 + Math.floor(Math.random() * 9);
        }
        for (let s = 0; s < d.len; s++) {
          const y = d.y - s * 9;
          if (y < -8 || y > H) continue;
          let color;
          if (s === 0) color = 'rgba(235,255,250,0.95)';
          else if (s < 3) color = rgba(p.fg, 0.9);
          else color = rgba(p.fg, 0.42 * (1 - s / d.len));
          ctx.fillStyle = color;
          if (s === 0) {
            ctx.save();
            ctx.shadowColor = p.fg;
            ctx.shadowBlur = 10;
            ctx.fillRect(d.x, y, 7, 6);
            ctx.restore();
          } else {
            ctx.fillRect(d.x, y, 7, 6);
          }
        }
      }

      // glitch tear
      const phase = (t * 0.37) % 3;
      if (phase < 0.12) {
        const y = 40 + ((t * 240) % 240);
        ctx.fillStyle = 'rgba(87,255,200,0.16)';
        ctx.fillRect(0, y, W, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(0, y + 14, W, 1);
      }

      hud(ctx, rgba(p.fg, 0.18));
    }

    return {
      setParams(next) { p = { ...p, ...next }; },
      draw,
    };
  },
};
