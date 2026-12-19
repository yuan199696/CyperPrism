/**
 * 我的场景 — 网页预览（DIY 场景：SCENEwitdOr8JW0dxfsWb）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEwitdOr8JW0dxfsWb.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEwitdOr8JW0dxfsWb
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - ✦               霓虹蝴蝶: CP_4d9d28775d071704cb9f88804e3650b1_CXYb2oyokkSm3Bih
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-scenewitdor8jw0dxfswb",
  order: 50,
  type: "SCENEwitdOr8JW0dxfsWb",
  sceneType: 'custom',
  sceneUid: "SCENEwitdOr8JW0dxfsWb",
  sceneId: "my-scene",
  elementIds: ["CP_4d9d28775d071704cb9f88804e3650b1_CXYb2oyokkSm3Bih"],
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
    custom: "@bg,#000000,#000000;990,0,160,160,44,0,0.90,0.00,1,0,0,0,0,0,,,,,%7B%22runtime%22%3A%7B%22version%22%3A1%2C%22dynamic%22%3Atrue%2C%22jsEntry%22%3A%22draw%22%2C%22cppEntry%22%3A%22elStudio10014a7e%22%2C%22cppArgs%22%3A%5B%7B%22builtin%22%3A%22x%22%7D%2C%7B%22builtin%22%3A%22y%22%7D%2C%7B%22param%22%3A%22size%22%2C%22cast%22%3A%22int%22%7D%2C%7B%22builtin%22%3A%22tt%22%7D%2C%7B%22param%22%3A%22speed%22%2C%22cast%22%3A%22float%22%7D%2C%7B%22builtin%22%3A%22phase%22%7D%5D%2C%22cppFile%22%3A%22imported%2Fpkg-mxqag3pd-93c5w6%2Fcustom%2Felement-fd609ea5.h%22%2C%22display%22%3A%7B%22icon%22%3A%22%E2%9C%A6%22%2C%22accent%22%3A%22%2326F7FF%22%2C%22summary%22%3A%22AI%20%E5%88%9B%E6%84%8F%20%C2%B7%20%7Bsize%7Dpx%22%7D%2C%22params%22%3A%5B%7B%22key%22%3A%22size%22%2C%22label%22%3A%22%E5%A4%A7%E5%B0%8F%22%2C%22type%22%3A%22number%22%2C%22default%22%3A44%2C%22min%22%3A10%2C%22max%22%3A160%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22px%22%7D%7D%2C%7B%22key%22%3A%22speed%22%2C%22label%22%3A%22%E5%8A%A8%E7%94%BB%E9%80%9F%E5%BA%A6%22%2C%22type%22%3A%22number%22%2C%22default%22%3A0.9%2C%22min%22%3A0.1%2C%22max%22%3A3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22x%22%7D%7D%5D%2C%22jsUrl%22%3A%22%2Fapps%2Felements%2Fimported%2Fpkg-mxqag3pd-93c5w6%2Fcustom%2Felement-fd609ea5.js%22%7D%2C%22params%22%3A%7B%22size%22%3A44%2C%22speed%22%3A0.9%7D%2C%22label%22%3A%22%E2%9C%A6%5Cn%20%20%20%20%20%20%20%20%20%20%20%20%20%20%E9%9C%93%E8%99%B9%E8%9D%B4%E8%9D%B6%22%2C%22uid%22%3A%22CP_4d9d28775d071704cb9f88804e3650b1_CXYb2oyokkSm3Bih%22%7D",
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
