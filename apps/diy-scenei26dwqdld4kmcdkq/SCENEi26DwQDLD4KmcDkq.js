/**
 * 我的场景 — 网页预览（DIY 场景：SCENEi26DwQDLD4KmcDkq）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEi26DwQDLD4KmcDkq.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEi26DwQDLD4KmcDkq
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 🎞               我的手绘元素: CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenei26dwqdld4kmcdkq",
  order: 50,
  type: "SCENEi26DwQDLD4KmcDkq",
  sceneType: 'custom',
  sceneUid: "SCENEi26DwQDLD4KmcDkq",
  sceneId: "my-scene",
  elementIds: ["CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2"],
  name: "我的场景",
  en: "我的场景",
  category: "动态",
  badge: "my-scene",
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
    custom: "@bg,#000000,#000000;990,0,160,160,44,0,0.10,0.00,1,0,0,0,0,0,,,,,%7B%22runtime%22%3A%7B%22version%22%3A1%2C%22dynamic%22%3Atrue%2C%22jsEntry%22%3A%22draw%22%2C%22cppEntry%22%3A%22elStudioSprite36f91844%22%2C%22cppArgs%22%3A%5B%7B%22builtin%22%3A%22tt%22%7D%2C%7B%22param%22%3A%22speed%22%2C%22cast%22%3A%22float%22%7D%5D%2C%22cppFile%22%3A%22imported%2Fpkg-mxq6jju5-h3oucq%2Fcustom%2Felement-6a61e3c9.h%22%2C%22display%22%3A%7B%22icon%22%3A%22%F0%9F%8E%9E%22%2C%22accent%22%3A%22%2326F7FF%22%2C%22summary%22%3A%22%E5%BA%8F%E5%88%97%E5%B8%A7%20%C2%B7%20%7Bspeed%7Dx%22%7D%2C%22params%22%3A%5B%7B%22key%22%3A%22speed%22%2C%22label%22%3A%22%E6%92%AD%E6%94%BE%E9%80%9F%E5%BA%A6%22%2C%22type%22%3A%22number%22%2C%22default%22%3A1%2C%22min%22%3A0.1%2C%22max%22%3A3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22x%22%7D%7D%5D%2C%22jsUrl%22%3A%22%2Fapps%2Felements%2Fimported%2Fpkg-mxq6jju5-h3oucq%2Fcustom%2Felement-6a61e3c9.js%22%7D%2C%22params%22%3A%7B%22speed%22%3A0.1%7D%2C%22label%22%3A%22%F0%9F%8E%9E%5Cn%20%20%20%20%20%20%20%20%20%20%20%20%20%20%E6%88%91%E7%9A%84%E6%89%8B%E7%BB%98%E5%85%83%E7%B4%A0%22%2C%22uid%22%3A%22CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2%22%7D",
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
