/**
 * 键盘同步 — 网页预览（DIY 场景：SCENECYb2T1XdI3GVJtTM）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENECYb2T1XdI3GVJtTM.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENECYb2T1XdI3GVJtTM
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 键盘打字: effects&KeyboardTyping001
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenecyb2t1xdi3gvjttm",
  order: 50,
  type: "SCENECYb2T1XdI3GVJtTM",
  sceneType: 'custom',
  sceneUid: "SCENECYb2T1XdI3GVJtTM",
  sceneId: "typewriter",
  elementIds: ["effects&KeyboardTyping001"],
  name: "键盘同步",
  en: "键盘同步",
  category: "动态",
  badge: "typewriter",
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
    custom: "@bg,#000000,#000000;25,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22typing%22%3A%7B%22kbSize%22%3A34%2C%22kbColor%22%3A%22%23EAF6FF%22%2C%22kbAccent%22%3A%22%23FFB042%22%2C%22kbFade%22%3A1%2C%22kbFadeDur%22%3A1.4%2C%22kbLife%22%3A7%2C%22kbGlow%22%3A64%2C%22kbSound%22%3A5%2C%22kbVolume%22%3A55%2C%22kbBackdrop%22%3A0%2C%22kbMirror%22%3A0%2C%22kbDemo%22%3A1%7D%7D",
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
