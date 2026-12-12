/**
 * 月光下的海 — 网页预览（DIY 场景：SCENEaUf8aECrFacCiAl7）
 * 场景的 C++ 实现由 DIY 生成在 firmware/CyberPrism/src/scenes/SCENEaUf8aECrFacCiAl7.cpp。
 * 这里只负责应用卡片 / 模拟器的实时预览。
 *
 * 场景类型：自定义场景（custom）
 * 场景 UID：SCENEaUf8aECrFacCiAl7
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 月亮: nature&kwc3VOyuxIKWcqQF
 *   - 🌊               海浪: CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP
 *   - 星星: nature&Pb7Hy3w0hphADlmS
 */
import { drawCustom } from '/apps/_kit.js';

export default {
  id: "diy-sceneauf8aecrfaccial7",
  order: 50,
  type: "SCENEaUf8aECrFacCiAl7",
  sceneType: 'custom',
  sceneUid: "SCENEaUf8aECrFacCiAl7",
  sceneId: "moon_wave",
  elementIds: ["nature&kwc3VOyuxIKWcqQF","CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP","nature&Pb7Hy3w0hphADlmS"],
  name: "月光下的海",
  en: "月光下的海",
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
    custom: "@bg,#000000,#000000;9,0,225,78,16,2,1.00,0.00,1,0,0,0,0,0;12,0,160,300,32,1,1.00,0.00,4,0,0,0,0,1,,,,,%7B%22runtime%22%3A%7B%22version%22%3A1%2C%22dynamic%22%3Atrue%2C%22jsEntry%22%3A%22draw%22%2C%22cppEntry%22%3A%22elOceanWave%22%2C%22cppArgs%22%3A%5B%7B%22param%22%3A%22y%22%7D%2C%7B%22param%22%3A%22size%22%2C%22cast%22%3A%22int%22%7D%2C%7B%22param%22%3A%22count%22%2C%22cast%22%3A%22int%22%7D%2C%7B%22param%22%3A%22lineColorA%22%2C%22color%22%3Atrue%7D%2C%7B%22param%22%3A%22lineColorB%22%2C%22color%22%3Atrue%7D%2C%7B%22builtin%22%3A%22tt%22%7D%2C%7B%22param%22%3A%22speed%22%2C%22cast%22%3A%22float%22%7D%2C%7B%22param%22%3A%22phase%22%2C%22cast%22%3A%22float%22%7D%5D%2C%22cppFile%22%3A%22imported%2Fpkg-mxk7wk7w-cf2j3u%2Fcustom%2Focean-wave.h%22%2C%22display%22%3A%7B%22icon%22%3A%22%F0%9F%8C%8A%22%2C%22accent%22%3A%22%2335F0D0%22%2C%22summary%22%3A%22%E6%B5%AA%E9%AB%98%20%7Bsize%7Dpx%20%C2%B7%20%7Bcount%7D%20%E5%B1%82%22%7D%2C%22params%22%3A%5B%7B%22key%22%3A%22lineMode%22%2C%22label%22%3A%22%E6%B5%AA%E8%89%B2%E6%A8%A1%E5%BC%8F%22%2C%22type%22%3A%22select%22%2C%22default%22%3A%22gradient%22%2C%22options%22%3A%5B%7B%22value%22%3A%22solid%22%2C%22label%22%3A%22%E5%8D%95%E8%89%B2%22%7D%2C%7B%22value%22%3A%22gradient%22%2C%22label%22%3A%22%E6%B8%90%E5%8F%98%22%7D%5D%2C%22ui%22%3A%7B%22control%22%3A%22select%22%2C%22width%22%3A%22full%22%7D%7D%2C%7B%22key%22%3A%22lineColorA%22%2C%22label%22%3A%22%E8%BF%91%E5%A4%84%E6%B5%AA%E8%89%B2%22%2C%22type%22%3A%22color%22%2C%22default%22%3A%22%2335F0D0%22%2C%22ui%22%3A%7B%22width%22%3A%22half%22%7D%7D%2C%7B%22key%22%3A%22lineColorB%22%2C%22label%22%3A%22%E8%BF%9C%E5%A4%84%E6%B5%AA%E8%89%B2%22%2C%22type%22%3A%22color%22%2C%22default%22%3A%22%230B4F9E%22%2C%22ui%22%3A%7B%22width%22%3A%22half%22%7D%7D%2C%7B%22key%22%3A%22size%22%2C%22label%22%3A%22%E6%B5%AA%E9%AB%98%22%2C%22type%22%3A%22number%22%2C%22default%22%3A95%2C%22min%22%3A10%2C%22max%22%3A200%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22accent%22%3A%22%2335F0D0%22%2C%22unit%22%3A%22px%22%7D%7D%2C%7B%22key%22%3A%22speed%22%2C%22label%22%3A%22%E6%8B%8D%E6%89%93%E9%A2%91%E7%8E%87%22%2C%22type%22%3A%22number%22%2C%22default%22%3A1%2C%22min%22%3A0.2%2C%22max%22%3A3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22x%22%7D%7D%2C%7B%22key%22%3A%22count%22%2C%22label%22%3A%22%E6%B5%AA%E5%B1%82%E6%95%B0%22%2C%22type%22%3A%22number%22%2C%22default%22%3A4%2C%22min%22%3A1%2C%22max%22%3A8%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22%E5%B1%82%22%7D%7D%2C%7B%22key%22%3A%22y%22%2C%22label%22%3A%22%E6%B5%B7%E5%B9%B3%E9%9D%A2%20Y%22%2C%22type%22%3A%22number%22%2C%22default%22%3A300%2C%22min%22%3A0%2C%22max%22%3A319%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22px%22%7D%7D%2C%7B%22key%22%3A%22phase%22%2C%22label%22%3A%22%E7%9B%B8%E4%BD%8D%22%2C%22type%22%3A%22number%22%2C%22default%22%3A0%2C%22min%22%3A0%2C%22max%22%3A6.3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%7D%7D%5D%2C%22jsUrl%22%3A%22%2Fapps%2Felements%2Fimported%2Fpkg-mxk7wk7w-cf2j3u%2Fcustom%2Focean-wave.js%22%7D%2C%22params%22%3A%7B%22lineMode%22%3A%22gradient%22%2C%22lineColorA%22%3A%22%2386E4D5%22%2C%22lineColorB%22%3A%22%23264F7E%22%2C%22size%22%3A32%2C%22speed%22%3A1%2C%22count%22%3A4%2C%22y%22%3A300%2C%22phase%22%3A0%7D%2C%22label%22%3A%22%F0%9F%8C%8A%5Cn%20%20%20%20%20%20%20%20%20%20%20%20%20%20%E6%B5%B7%E6%B5%AA%22%2C%22uid%22%3A%22CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP%22%7D;8,0,106,44,16,0,1.00,0.50,3,0,0,0,0,0;8,0,299,30,16,0,1.00,0.50,3,0,0,0,0,0;8,0,63,124,16,0,1.00,0.50,3,0,0,0,0,0;8,0,136,160,16,0,1.00,0.50,3,0,0,0,0,0;8,0,28,61,16,0,1.00,0.50,3,0,0,0,0,0",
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
