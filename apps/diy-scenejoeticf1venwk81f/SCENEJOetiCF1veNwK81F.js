/**
 * 浪漫雪夜 — 网页预览（DIY 场景：SCENEJOetiCF1veNwK81F）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEJOetiCF1veNwK81F.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEJOetiCF1veNwK81F
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 雪夜堆雪人: effects&SnowfallSnowman001
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenejoeticf1venwk81f",
  order: 50,
  type: "SCENEJOetiCF1veNwK81F",
  sceneType: 'custom',
  sceneUid: "SCENEJOetiCF1veNwK81F",
  sceneId: "snowman",
  elementIds: ["effects&SnowfallSnowman001"],
  name: "浪漫雪夜",
  en: "浪漫雪夜",
  category: "动态",
  badge: "snowman",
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
    custom: "@bg,#000000,#000000;23,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22snow%22%3A%7B%22snFlakes%22%3A140%2C%22snSize%22%3A1%2C%22snSpeed%22%3A1%2C%22snWind%22%3A18%2C%22snAccum%22%3A55%2C%22snBuild%22%3A100%2C%22snManSize%22%3A1%2C%22snHat%22%3A1%2C%22snScarf%22%3A1%2C%22snSparkle%22%3A1%2C%22snBright%22%3A255%2C%22snBackdrop%22%3A0%2C%22snMirror%22%3A0%2C%22snHatType%22%3A1%2C%22snHatColor%22%3A%22%23D9434E%22%2C%22snMood%22%3A1%2C%22snScarfColor%22%3A%22%23B8272E%22%7D%7D",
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
