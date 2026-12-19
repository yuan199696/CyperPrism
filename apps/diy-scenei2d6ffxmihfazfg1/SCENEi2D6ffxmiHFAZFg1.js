/**
 * 全息蝴蝶 — 网页预览（DIY 场景：SCENEi2D6ffxmiHFAZFg1）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEi2D6ffxmiHFAZFg1.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEi2D6ffxmiHFAZFg1
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 蝴蝶: creatures&ButterflyHolo001
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenei2d6ffxmihfazfg1",
  order: 50,
  type: "SCENEi2D6ffxmiHFAZFg1",
  sceneType: 'custom',
  sceneUid: "SCENEi2D6ffxmiHFAZFg1",
  sceneId: "butterfly",
  elementIds: ["creatures&ButterflyHolo001"],
  name: "全息蝴蝶",
  en: "全息蝴蝶",
  category: "动态",
  badge: "butterfly",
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
    custom: "@bg,#000000,#000000;19,0,160,158,88,0,1.00,0.00,64,0,0,0,0,0,,,,,,%7B%22bfly%22%3A%7B%22bflyFlapHz%22%3A1.05%2C%22bflyBreathS%22%3A4.6%2C%22bflyAlpha%22%3A1%2C%22bflyBright%22%3A253%2C%22bflyHalo%22%3A0%2C%22bflyParticles%22%3A1%2C%22bflyPartRate%22%3A48%2C%22bflyPartLife%22%3A1.8%2C%22bflyPartSize%22%3A3.2%2C%22bflyPartSpeed%22%3A109%2C%22bflyPartGlow%22%3A1.35%2C%22bflyForeMode%22%3A1%2C%22bflyForeAxis%22%3A0%2C%22bflyForeC0%22%3A%22%23D0C549%22%2C%22bflyForeC1%22%3A%22%23FEED34%22%2C%22bflyForeC2%22%3A%22%23EA2E2E%22%2C%22bflyHindMode%22%3A1%2C%22bflyHindAxis%22%3A0%2C%22bflyHindC0%22%3A%22%23FFFFFF%22%2C%22bflyHindC1%22%3A%22%23150914%22%2C%22bflyHindC2%22%3A%22%23FE3939%22%2C%22bflyVeinMode%22%3A0%2C%22bflyVeinAxis%22%3A0%2C%22bflyVeinC0%22%3A%22%23080F24%22%2C%22bflyVeinC1%22%3A%22%23080F24%22%2C%22bflyVeinC2%22%3A%22%23080F24%22%2C%22bflyBandMode%22%3A0%2C%22bflyBandAxis%22%3A0%2C%22bflyBandC0%22%3A%22%23040B26%22%2C%22bflyBandC1%22%3A%22%23040B26%22%2C%22bflyBandC2%22%3A%22%23040B26%22%2C%22bflyGlowMode%22%3A0%2C%22bflyGlowAxis%22%3A0%2C%22bflyGlowC0%22%3A%22%2390C1D5%22%2C%22bflyGlowC1%22%3A%22%2342C8FF%22%2C%22bflyGlowC2%22%3A%22%2342C8FF%22%2C%22bflySpotMode%22%3A0%2C%22bflySpotAxis%22%3A0%2C%22bflySpotC0%22%3A%22%23FFFFFF%22%2C%22bflySpotC1%22%3A%22%2380F497%22%2C%22bflySpotC2%22%3A%22%236CD0F6%22%2C%22bflyBodyMode%22%3A1%2C%22bflyBodyAxis%22%3A0%2C%22bflyBodyC0%22%3A%22%23C9C9C9%22%2C%22bflyBodyC1%22%3A%22%237298DF%22%2C%22bflyBodyC2%22%3A%22%233C2020%22%2C%22bflyAntMode%22%3A0%2C%22bflyAntAxis%22%3A0%2C%22bflyAntC0%22%3A%22%236EDEFF%22%2C%22bflyAntC1%22%3A%22%236EDEFF%22%2C%22bflyAntC2%22%3A%22%236EDEFF%22%7D%7D",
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
