/**
 * 月光下的海 — CyberPrism 自定义场景
 * @scene-id: moon_wave
 * @scene-name: 月光下的海
 * @scene-category: 动态
 * @scene-type: custom
 * @scene-uid: SCENEaUf8aECrFacCiAl7
 * @element-ids: nature&kwc3VOyuxIKWcqQF|CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP|nature&Pb7Hy3w0hphADlmS
 * @scene-spec: @bg,#000000,#000000;9,0,225,78,16,2,1.00,0.00,1,0,0,0,0,0;12,0,160,300,32,1,1.00,0.00,4,0,0,0,0,1,,,,,%7B%22runtime%22%3A%7B%22version%22%3A1%2C%22dynamic%22%3Atrue%2C%22jsEntry%22%3A%22draw%22%2C%22cppEntry%22%3A%22elOceanWave%22%2C%22cppArgs%22%3A%5B%7B%22param%22%3A%22y%22%7D%2C%7B%22param%22%3A%22size%22%2C%22cast%22%3A%22int%22%7D%2C%7B%22param%22%3A%22count%22%2C%22cast%22%3A%22int%22%7D%2C%7B%22param%22%3A%22lineColorA%22%2C%22color%22%3Atrue%7D%2C%7B%22param%22%3A%22lineColorB%22%2C%22color%22%3Atrue%7D%2C%7B%22builtin%22%3A%22tt%22%7D%2C%7B%22param%22%3A%22speed%22%2C%22cast%22%3A%22float%22%7D%2C%7B%22param%22%3A%22phase%22%2C%22cast%22%3A%22float%22%7D%5D%2C%22cppFile%22%3A%22imported%2Fpkg-mxk7wk7w-cf2j3u%2Fcustom%2Focean-wave.h%22%2C%22display%22%3A%7B%22icon%22%3A%22%F0%9F%8C%8A%22%2C%22accent%22%3A%22%2335F0D0%22%2C%22summary%22%3A%22%E6%B5%AA%E9%AB%98%20%7Bsize%7Dpx%20%C2%B7%20%7Bcount%7D%20%E5%B1%82%22%7D%2C%22params%22%3A%5B%7B%22key%22%3A%22lineMode%22%2C%22label%22%3A%22%E6%B5%AA%E8%89%B2%E6%A8%A1%E5%BC%8F%22%2C%22type%22%3A%22select%22%2C%22default%22%3A%22gradient%22%2C%22options%22%3A%5B%7B%22value%22%3A%22solid%22%2C%22label%22%3A%22%E5%8D%95%E8%89%B2%22%7D%2C%7B%22value%22%3A%22gradient%22%2C%22label%22%3A%22%E6%B8%90%E5%8F%98%22%7D%5D%2C%22ui%22%3A%7B%22control%22%3A%22select%22%2C%22width%22%3A%22full%22%7D%7D%2C%7B%22key%22%3A%22lineColorA%22%2C%22label%22%3A%22%E8%BF%91%E5%A4%84%E6%B5%AA%E8%89%B2%22%2C%22type%22%3A%22color%22%2C%22default%22%3A%22%2335F0D0%22%2C%22ui%22%3A%7B%22width%22%3A%22half%22%7D%7D%2C%7B%22key%22%3A%22lineColorB%22%2C%22label%22%3A%22%E8%BF%9C%E5%A4%84%E6%B5%AA%E8%89%B2%22%2C%22type%22%3A%22color%22%2C%22default%22%3A%22%230B4F9E%22%2C%22ui%22%3A%7B%22width%22%3A%22half%22%7D%7D%2C%7B%22key%22%3A%22size%22%2C%22label%22%3A%22%E6%B5%AA%E9%AB%98%22%2C%22type%22%3A%22number%22%2C%22default%22%3A95%2C%22min%22%3A10%2C%22max%22%3A200%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22accent%22%3A%22%2335F0D0%22%2C%22unit%22%3A%22px%22%7D%7D%2C%7B%22key%22%3A%22speed%22%2C%22label%22%3A%22%E6%8B%8D%E6%89%93%E9%A2%91%E7%8E%87%22%2C%22type%22%3A%22number%22%2C%22default%22%3A1%2C%22min%22%3A0.2%2C%22max%22%3A3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22x%22%7D%7D%2C%7B%22key%22%3A%22count%22%2C%22label%22%3A%22%E6%B5%AA%E5%B1%82%E6%95%B0%22%2C%22type%22%3A%22number%22%2C%22default%22%3A4%2C%22min%22%3A1%2C%22max%22%3A8%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22%E5%B1%82%22%7D%7D%2C%7B%22key%22%3A%22y%22%2C%22label%22%3A%22%E6%B5%B7%E5%B9%B3%E9%9D%A2%20Y%22%2C%22type%22%3A%22number%22%2C%22default%22%3A300%2C%22min%22%3A0%2C%22max%22%3A319%2C%22step%22%3A1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22px%22%7D%7D%2C%7B%22key%22%3A%22phase%22%2C%22label%22%3A%22%E7%9B%B8%E4%BD%8D%22%2C%22type%22%3A%22number%22%2C%22default%22%3A0%2C%22min%22%3A0%2C%22max%22%3A6.3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%7D%7D%5D%2C%22jsUrl%22%3A%22%2Fapps%2Felements%2Fimported%2Fpkg-mxk7wk7w-cf2j3u%2Fcustom%2Focean-wave.js%22%7D%2C%22params%22%3A%7B%22lineMode%22%3A%22gradient%22%2C%22lineColorA%22%3A%22%2386E4D5%22%2C%22lineColorB%22%3A%22%23264F7E%22%2C%22size%22%3A32%2C%22speed%22%3A1%2C%22count%22%3A4%2C%22y%22%3A300%2C%22phase%22%3A0%7D%2C%22label%22%3A%22%F0%9F%8C%8A%5Cn%20%20%20%20%20%20%20%20%20%20%20%20%20%20%E6%B5%B7%E6%B5%AA%22%2C%22uid%22%3A%22CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP%22%7D;8,0,106,44,16,0,1.00,0.50,3,0,0,0,0,0;8,0,299,30,16,0,1.00,0.50,3,0,0,0,0,0;8,0,63,124,16,0,1.00,0.50,3,0,0,0,0,0;8,0,136,160,16,0,1.00,0.50,3,0,0,0,0,0;8,0,28,61,16,0,1.00,0.50,3,0,0,0,0,0
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 月亮: nature&kwc3VOyuxIKWcqQF
 *   - 🌊               海浪: CP_0bd068d29c44388775071182873c0bda_3dtBHQlDUR50MvfP
 *   - 星星: nature&Pb7Hy3w0hphADlmS
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEaUf8aECrFacCiAl7.cpp
 * 2. registry.cpp 已自动登记，无需手写场景清单
 * 3. 重新编译并烧录固件
 * 4. 重新烧录后，可在首页场景库直接推送这个场景
 *
 * 可直接调用的绘制函数（都在 scene_gfx.h 中声明，自动处理镜像与亮度）：
 *   sceneRGB(r, g, b)                    把 0-255 的 RGB 转成屏幕颜色（RGB565）
 *   sceneClear(color)                    用纯色铺满整屏，通常每帧开头调用
 *   scenePixel(x, y, color)              画一个像素
 *   sceneLine(x1, y1, x2, y2, color)     画直线
 *   sceneRect(x, y, w, h, color)         画实心矩形
 *   sceneCircle(x, y, r, color)          画实心圆
 *   sceneRing(x, y, r, color)            画空心圆环
 *   sceneTri(x1,y1, x2,y2, x3,y3, color) 画实心三角形
 *   sceneMix(colorA, colorB, t)          按比例 t(0~1) 混合两种颜色
 *   sceneDim(color)                      手动应用全局亮度（绘制函数已自动处理）
 *   sceneRnd32() / sceneRndf() / sceneRndi(lo, hi)  随机数
 *
 * 可读取的全局状态：
 *   app.fg / app.accent / app.bg   主色 / 辅色 / 背景色（RGB565）
 *   app.speed                      速度倍率（0.2~3.0）
 *   app.brightness                 亮度（10~100）
 *   SCR_W / SCR_H                  屏幕宽高（默认 320×320）
 *
 * 可以直接修改下面的数值或绘制逻辑，再重新编译。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include "scene_elements.h"
#include "elements/imported/pkg-mxk7wk7w-cf2j3u/custom/ocean-wave.h"
#include <math.h>

#define SCENE_UID "SCENEaUf8aECrFacCiAl7"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEaUf8aECrFacCiAl7() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEaUf8aECrFacCiAl7(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：月亮 · 动态
  float tt = t;
  int x = 225;
  int y = 78;
  int size = 16;
  uint16_t c = sceneRGB(255, 255, 255);
  elMoon(x, y, size, c);
  }

  {
  // 元素 2：🌊               海浪 · 动态
  float tt = t;
  int x = 160;
  int y = 300;
  int size = 32;
  uint16_t c = app.accent;
  // 导入元素：🌊               海浪
  elOceanWave(300, (int)(32), (int)(4), sceneRGB(134, 228, 213), sceneRGB(38, 79, 126), tt, (float)(1), (float)(0));
  }

  {
  // 元素 3：星星 · 动态
  float tt = t;
  int x = 106;
  int y = 44;
  int size = 16;
  uint16_t c = app.fg;
  elStar(x, y, size, c, tt, 1.00f, 0.50f);
  }

  {
  // 元素 4：星星 · 动态
  float tt = t;
  int x = 299;
  int y = 30;
  int size = 16;
  uint16_t c = app.fg;
  elStar(x, y, size, c, tt, 1.00f, 0.50f);
  }

  {
  // 元素 5：星星 · 动态
  float tt = t;
  int x = 63;
  int y = 124;
  int size = 16;
  uint16_t c = app.fg;
  elStar(x, y, size, c, tt, 1.00f, 0.50f);
  }

  {
  // 元素 6：星星 · 动态
  float tt = t;
  int x = 136;
  int y = 160;
  int size = 16;
  uint16_t c = app.fg;
  elStar(x, y, size, c, tt, 1.00f, 0.50f);
  }

  {
  // 元素 7：星星 · 动态
  float tt = t;
  int x = 28;
  int y = 61;
  int size = 16;
  uint16_t c = app.fg;
  elStar(x, y, size, c, tt, 1.00f, 0.50f);
  }
}
