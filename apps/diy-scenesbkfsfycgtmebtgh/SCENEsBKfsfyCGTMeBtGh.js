/**
 * 秋日落叶 — 网页预览（DIY 场景：SCENEsBKfsfyCGTMeBtGh）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEsBKfsfyCGTMeBtGh.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEsBKfsfyCGTMeBtGh
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 秋日落叶树: effects&AutumnTree001
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenesbkfsfycgtmebtgh",
  order: 50,
  type: "SCENEsBKfsfyCGTMeBtGh",
  sceneType: 'custom',
  sceneUid: "SCENEsBKfsfyCGTMeBtGh",
  sceneId: "autumnleaves",
  elementIds: ["effects&AutumnTree001"],
  name: "秋日落叶",
  en: "秋日落叶",
  category: "动态",
  badge: "autumnleaves",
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
    custom: "@bg,#000000,#000000;24,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22tree%22%3A%7B%22atSpecies%22%3A0%2C%22atSize%22%3A1%2C%22atLeaves%22%3A70%2C%22atLeafSize%22%3A1%2C%22atFallSpeed%22%3A1%2C%22atWind%22%3A18%2C%22atGround%22%3A55%2C%22atBright%22%3A255%2C%22atBackdrop%22%3A1%2C%22atImu%22%3A1%2C%22atMirror%22%3A0%7D%7D",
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
