import { W, H } from '../_kit.js';
import { draw, resetButterflyRuntime, BUTTERFLY_DEFAULTS } from '../elements/creatures/butterfly.js';
import { BUTTERFLY_CONFIG_CONTROLS, clampButterflySize } from '../elements/creatures/butterfly-scene.js';

/*
 * 呼吸蝴蝶 · 全屏
 * 参考 cyper-prism-scene/butterfly 的完整设备形态：全息翼膜 + IMU 倾斜 +
 * 摇一摇快扇 + BOOT 短/长按 + 96 颗共享粒子池。
 *
 * 首页场景面板与 DIY 蝴蝶元素共用同一套配置：大小 / 振翅 / 呼吸 / 透明度 / 亮度 /
 * 辉光 / 发光粒子 / 八部件配色。浏览器没有 IMU / BOOT，所以这里自动显示参考
 * 工程的慢速合成摆动；悬停预览后可演示交互：点按画布 / 空格 = 摇一摇，
 * B = 短按 BOOT（辉光），长按 B ≥600ms = 长按 BOOT（镜像）。
 */

const BFLY_CONTROLS = [
  { key: 'fps', label: '渲染帧率', min: 10, max: 60, step: 1, suffix: ' fps' },
  { key: 'speed', label: '呼吸 / 振翅速度', min: 0.4, max: 2, step: 0.1, suffix: '×' },
  ...BUTTERFLY_CONFIG_CONTROLS,
];

export default {
  id: 'butterfly',
  order: 95,
  butterflyScene: true,
  type: 'SCENEBflyHoloFull2026',
  sceneId: 'butterfly',
  sceneUid: 'SCENEBflyHoloFull2026',
  name: '呼吸蝴蝶',
  en: 'Breathing Butterfly',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'BFLY',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 12c-1.5-4.8-5-7.4-8.2-5.7S2 14.2 12 12c-4.8 1.7-6.9 6.9-3.2 8.4 2.4 1 5.1-1.8 3.2-8.4Z"></path><path d="M12 12c1.5-4.8 5-7.4 8.2-5.7S22 14.2 12 12c4.8 1.7 6.9 6.9 3.2 8.4-2.4 1-5.1-1.8-3.2-8.4Z"></path><path d="M12 11v9M10.5 7.5 9 5M13.5 7.5 15 5"></path></svg>`,
  tagline: '全屏全息蝴蝶 · IMU 倾斜 · BOOT 键 · 96 粒子池（悬停预览：点按摇一摇 / B 辉光 / 长按 B 镜像）',
  defaults: {
    fps: 30,
    brightness: 100,
    fg: '#42C8FF',
    accent: '#FF2D95',
    speed: 1,
    bflySize: 120,
    ...BUTTERFLY_DEFAULTS,
  },
  controls: BFLY_CONTROLS,

  createScene(ctx, initial) {
    let p = { ...initial };
    resetButterflyRuntime();

    let last = 0;
    let burstLeft = 0;
    let burstIntegral = 0;
    let haloOverride = null;
    let mirror = 1;
    let btnDownAt = 0;
    let pressedPointer = false;

    const canvas = ctx.canvas;

    const shake = () => { burstLeft = 1.2; };

    const onKeyDown = (event) => {
      if (!canvas || !canvas.isConnected || !canvas.matches(':hover')) return;
      const target = event.target;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName || '')) return;
      if (event.code === 'Space') {
        event.preventDefault();
        shake();
        return;
      }
      if (event.key === 'b' || event.key === 'B') {
        if (event.repeat) return;
        event.preventDefault();
        if (!btnDownAt) btnDownAt = performance.now();
      }
    };
    const onKeyUp = (event) => {
      if (!(event.key === 'b' || event.key === 'B') || !btnDownAt) return;
      const held = performance.now() - btnDownAt;
      btnDownAt = 0;
      if (held >= 600) {
        mirror = -mirror;
      } else if (haloOverride === null) {
        const current = p.bflyHalo === undefined ? true : Number(p.bflyHalo) !== 0;
        haloOverride = current ? 0 : 1;
      } else {
        haloOverride = haloOverride ? 0 : 1;
      }
    };
    const onPointerDown = () => {
      pressedPointer = true;
      shake();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas?.addEventListener('pointerdown', onPointerDown);

    function drawFrame(now) {
      if (!last) last = now;
      const sec = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      if (burstLeft > 0) {
        const burst = burstLeft / 1.2;
        burstIntegral += burst * sec;
        burstLeft = Math.max(0, burstLeft - sec);
      }
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);
      draw(ctx, {
        x: W / 2,
        y: H / 2,
        size: clampButterflySize(p.bflySize, 120),
        alpha: 1,
        tt: now / 1000,
        sp: Math.max(0.4, Math.min(2, Number(p.speed) || 1)),
        phase: 0,
        el: p,
        live: {
          owner: 0,
          burstIntegral,
          mirror,
          haloOverride,
        },
      });
    }

    return {
      draw(now) {
        drawFrame(now);
      },
      setParams(next) {
        p = { ...p, ...next };
      },
    };
  },
};
