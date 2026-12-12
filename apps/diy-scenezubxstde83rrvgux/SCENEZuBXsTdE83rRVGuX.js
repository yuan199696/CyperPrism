/**
 * 我的场景 — 网页预览（DIY 场景：my-scene）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEZuBXsTdE83rRVGuX.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenezubxstde83rrvgux",
  order: 50,
  type: 'SCENEZuBXsTdE83rRVGuX',
  sceneId: 'my-scene',
  sceneUid: 'SCENEZuBXsTdE83rRVGuX',
  name: "我的场景",
  en: "我的场景",
  category: "动态",
  badge: 'DIY',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"></circle><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"></path></svg>',
  tagline: "由 DIY 场景生成",

  defaults: {
    fps: 16,
    brightness: 100,
    fg: "#26F7FF",
    accent: "#FF2D95",
    speed: 1,
    fish: 7,
    plants: 6,
    stars: 90,
    custom: "5,0,160,218,10,0,1.30,1.78,3,0,1,0,0,0;5,0,160,119,10,0,1.10,4.69,3,0,3,0,0,0;5,0,160,179,10,0,0.90,1.22,3,0,2,0,0,0;5,0,160,74,10,0,1.20,4.56,3,0,0,0,0,1;6,3,120,300,9,0,0.80,0.00,7,0,0,0,0,0;6,3,255,300,9,0,0.80,0.00,7,0,0,0,0,0",
  },

  controls: [
    { key: 'speed', label: '动画速度', min: 0.2, max: 3, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    return {
      draw(now) {
        drawCustom(ctx, p.custom, now, {
          fg: p.fg,
          accent: p.accent,
          speed: p.speed,
          brightness: p.brightness,
        });
      },
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};
