/**
 * 橡皮泥鱼 — 网页预览（DIY 场景：SCENEqn5NQzASkSCxkPLo）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEqn5NQzASkSCxkPLo.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEqn5NQzASkSCxkPLo
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 橡皮泥鱼群: creatures&ClayFishHolo001
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-sceneqn5nqzaskscxkplo",
  order: 50,
  type: "SCENEqn5NQzASkSCxkPLo",
  sceneType: 'custom',
  sceneUid: "SCENEqn5NQzASkSCxkPLo",
  sceneId: "plasticinefish",
  elementIds: ["creatures&ClayFishHolo001"],
  name: "橡皮泥鱼",
  en: "橡皮泥鱼",
  category: "动态",
  badge: "plasticinefish",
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
    custom: "@bg,#000000,#000000;20,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22fish%22%3A%7B%22cfCount%22%3A5%2C%22cfFishSize%22%3A1%2C%22cfSpeed%22%3A1%2C%22cfBright%22%3A255%2C%22cfFoodNum%22%3A4%2C%22cfImuPar%22%3A1%2C%22cfImuGrav%22%3A1%2C%22cfImuScare%22%3A1%2C%22cfMirror%22%3A0%2C%22cfMode0%22%3A0%2C%22cfAxis0%22%3A0%2C%22cfC0%22%3A%22%23FF5C8A%22%2C%22cfD0%22%3A%22%23D92A6A%22%2C%22cfMode1%22%3A0%2C%22cfAxis1%22%3A0%2C%22cfC1%22%3A%22%23FFD23F%22%2C%22cfD1%22%3A%22%23F08C1A%22%2C%22cfMode2%22%3A0%2C%22cfAxis2%22%3A0%2C%22cfC2%22%3A%22%232FDCC0%22%2C%22cfD2%22%3A%22%230F9E8A%22%2C%22cfMode3%22%3A0%2C%22cfAxis3%22%3A0%2C%22cfC3%22%3A%22%23A86BFF%22%2C%22cfD3%22%3A%22%236C3CE0%22%7D%7D",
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
