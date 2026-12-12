/**
 * @scene-id: my-scene
 * @scene-uid: SCENEZuBXsTdE83rRVGuX
 */
#define SCENE_UID "SCENEZuBXsTdE83rRVGuX"

/**
 * 我的场景 — CyberPrism 自定义场景
 * @scene-name: 我的场景
 * @scene-category: 动态
 * @scene-spec: 5,0,160,218,10,0,1.30,1.78,3,0,1,0,0,0;5,0,160,119,10,0,1.10,4.69,3,0,3,0,0,0;5,0,160,179,10,0,0.90,1.22,3,0,2,0,0,0;5,0,160,74,10,0,1.20,4.56,3,0,0,0,0,1;6,3,120,300,9,0,0.80,0.00,7,0,0,0,0,0;6,3,255,300,9,0,0.80,0.00,7,0,0,0,0,0
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEZuBXsTdE83rRVGuX.cpp
 * 2. registry.cpp 已自动登记，无需手写场景清单
 * 3. 重新编译并烧录固件
 * 4. 重新烧录后，可在首页应用库直接推送这个场景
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
#include <math.h>

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEZuBXsTdE83rRVGuX() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEZuBXsTdE83rRVGuX(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  sceneClear(sceneRGB(0, 0, 0));

  {
  // 元素 1：蓝倒吊 · 向右游动
  float tt = t;
  float adv = fmodf(tt * 1.30f * 90.0f + 1.78f * 100.0f + 1000.0f, (float)(SCR_W + 120));
  int dir = 1.78f >= 3.14f ? -1 : 1;
  int x = dir > 0 ? (int)adv - 60 : SCR_W + 60 - (int)adv;
  int y = 218 + (int)(sinf(tt * 1.8f * 1.30f + 1.78f) * 8.0f);
  int size = 10;
  uint16_t c = app.fg;
  // 元素包：深海鱼缸鱼（与 aquarium 场景同一套画法）
  float wag = sinf(tt * (6.5f + size * 0.4f) + 1.78f) * (size * 0.4f);
  elAquariumFish(1, (float)x, (float)y, (float)dir, (float)size, wag);
  }

  {
  // 元素 2：神仙鱼 · 向左游动
  float tt = t;
  float adv = fmodf(tt * 1.10f * 90.0f + 4.69f * 100.0f + 1000.0f, (float)(SCR_W + 120));
  int dir = 4.69f >= 3.14f ? -1 : 1;
  int x = dir > 0 ? (int)adv - 60 : SCR_W + 60 - (int)adv;
  int y = 119 + (int)(sinf(tt * 1.8f * 1.10f + 4.69f) * 8.0f);
  int size = 10;
  uint16_t c = app.fg;
  // 元素包：深海鱼缸鱼（与 aquarium 场景同一套画法）
  float wag = sinf(tt * (6.5f + size * 0.4f) + 4.69f) * (size * 0.4f);
  elAquariumFish(3, (float)x, (float)y, (float)dir, (float)size, wag);
  }

  {
  // 元素 3：霓虹灯 · 向右游动
  float tt = t;
  float adv = fmodf(tt * 0.90f * 90.0f + 1.22f * 100.0f + 1000.0f, (float)(SCR_W + 120));
  int dir = 1.22f >= 3.14f ? -1 : 1;
  int x = dir > 0 ? (int)adv - 60 : SCR_W + 60 - (int)adv;
  int y = 179 + (int)(sinf(tt * 1.8f * 0.90f + 1.22f) * 8.0f);
  int size = 10;
  uint16_t c = app.fg;
  // 元素包：深海鱼缸鱼（与 aquarium 场景同一套画法）
  float wag = sinf(tt * (6.5f + size * 0.4f) + 1.22f) * (size * 0.4f);
  elAquariumFish(2, (float)x, (float)y, (float)dir, (float)size, wag);
  }

  {
  // 元素 4：线条鱼 · 向左游动
  float tt = t;
  float adv = fmodf(tt * 1.20f * 90.0f + 4.56f * 100.0f + 1000.0f, (float)(SCR_W + 120));
  int dir = 4.56f >= 3.14f ? -1 : 1;
  int x = dir > 0 ? (int)adv - 60 : SCR_W + 60 - (int)adv;
  int y = 74 + (int)(sinf(tt * 1.8f * 1.20f + 4.56f) * 8.0f);
  int size = 10;
  uint16_t c = app.fg;
  // 元素包：线条鱼（与 linefish 场景同一套线稿）
  elLineFish((float)x, (float)y, (float)size, (float)(size * 3.3f), (int8_t)dir, 4.56f, app.fg, app.accent, now, false);
  }

  {
  // 元素 5：气泡 · 动态
  float tt = t;
  int x = 120;
  int y = 300;
  int size = 9;
  y = 300 + (int)(sinf(tt * 0.80f + 0.00f) * 30.0f);
  uint16_t c = app.fg;
  // 气泡：从底部缓缓升起
  for (int k = 0; k < 7; k++) {
    float p = fmodf(tt * 0.2f * 0.80f + k * 0.37f + 0.00f, 1.0f);
    int bx = x + (int)(sinf(tt * 1.4f + k * 2.1f) * size * 2.2f);
    int by = SCR_H - 16 - (int)(p * (SCR_H - 36));
    int br = (int)(size * (0.5f + 0.5f * p)); if (br < 1) br = 1;
    uint16_t bc = sceneMix(c, sceneRGB(0, 0, 0), p * 0.55f);
    sceneRing(bx, by, br, bc);
    sceneCircle(bx + br / 3, by - br / 3, 1, sceneRGB(255, 255, 255));
  }
  }

  {
  // 元素 6：气泡 · 动态
  float tt = t;
  int x = 255;
  int y = 300;
  int size = 9;
  y = 300 + (int)(sinf(tt * 0.80f + 0.00f) * 30.0f);
  uint16_t c = app.fg;
  // 气泡：从底部缓缓升起
  for (int k = 0; k < 7; k++) {
    float p = fmodf(tt * 0.2f * 0.80f + k * 0.37f + 0.00f, 1.0f);
    int bx = x + (int)(sinf(tt * 1.4f + k * 2.1f) * size * 2.2f);
    int by = SCR_H - 16 - (int)(p * (SCR_H - 36));
    int br = (int)(size * (0.5f + 0.5f * p)); if (br < 1) br = 1;
    uint16_t bc = sceneMix(c, sceneRGB(0, 0, 0), p * 0.55f);
    sceneRing(bx, by, br, bc);
    sceneCircle(bx + br / 3, by - br / 3, 1, sceneRGB(255, 255, 255));
  }
  }
}
