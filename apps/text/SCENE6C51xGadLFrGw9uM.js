import { W, H, rgba, base, hud } from '../_kit.js';
import { renderTextCanvas } from '/js/text.js';

export default {
  id: 'text',
  order: 5,
  type: 'SCENE6C51xGadLFrGw9uM',
  sceneId: 'bitmap',
  sceneUid: 'SCENE6C51xGadLFrGw9uM',
  name: '全息文字',
  en: 'Hologram Text',
  category: 'text',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: '1BPP',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M12 6v13M8.5 19h7"></path></svg>`,
  tagline: '任意中文 / 图案，实时生成位图',
  defaults: {
    fps: 10,
    brightness: 100,
    fg: '#26F7FF',
    accent: '#FF2D95',
    text: 'CYBER\nPRISM',
    font: 'Orbitron',
    size: 64,
    tracking: 0.04,
    glow: 18,
    mirror: true,
    fish: 7,
    plants: 6,
    stars: 90,
    speed: 1,
  },
  controls: [],

  createScene(ctx, initial) {
    let p = { ...initial };
    let source = null;
    let dirty = true;

    document.fonts?.ready.then(() => { dirty = true; });

    function rebuild() {
      source = renderTextCanvas(p);
      dirty = false;
    }

    function draw(now) {
      if (dirty || !source) rebuild();

      base(ctx);
      const t = now / 1000;
      const breathe = 1 + Math.sin(t * 1.25) * 0.007;

      ctx.save();
      ctx.translate(160, 160);
      ctx.scale(breathe, breathe);
      ctx.translate(-160, -160);
      // 预览“棱镜里看到的样子”：关闭镜像时，反射会让文字变成反的
      if (p.mirror === false) {
        ctx.translate(320, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(source, 0, 0);

      // occasional horizontal tear
      if (now % 2900 < 210) {
        const bandY = 70 + ((now / 110) % 140);
        const shift = Math.sin(now * 0.06) * 5;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, bandY, W, 16);
        ctx.clip();
        ctx.drawImage(source, shift, bandY, W, 16, shift, bandY, W, 16);
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(0, bandY, W, 16);
        ctx.restore();
      }
      ctx.restore();

      // moving scan bar
      ctx.fillStyle = 'rgba(160,255,255,0.06)';
      ctx.fillRect(0, (t * 46) % H, W, 3);

      // top / bottom falloff
      const fade = ctx.createLinearGradient(0, 0, 0, 38);
      fade.addColorStop(0, 'rgba(0,0,0,0.85)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, W, 38);

      const fade2 = ctx.createLinearGradient(0, H - 38, 0, H);
      fade2.addColorStop(0, 'rgba(0,0,0,0)');
      fade2.addColorStop(1, 'rgba(0,0,0,0.85)');
      ctx.fillStyle = fade2;
      ctx.fillRect(0, H - 38, W, 38);

      hud(ctx, rgba(p.fg, 0.14));
    }

    return {
      setParams(next) {
        p = { ...p, ...next };
        dirty = true;
      },
      draw,
    };
  },
};
