/**
 * 橡皮泥鱼 — CyberPrism 自定义场景
 * @scene-id: plasticinefish
 * @scene-name: 橡皮泥鱼
 * @scene-category: 动态
 * @scene-type: custom
 * @scene-uid: SCENEqn5NQzASkSCxkPLo
 * @element-ids: creatures&ClayFishHolo001
 * @scene-spec: @bg,#000000,#000000;20,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22fish%22%3A%7B%22cfCount%22%3A5%2C%22cfFishSize%22%3A1%2C%22cfSpeed%22%3A1%2C%22cfBright%22%3A255%2C%22cfFoodNum%22%3A4%2C%22cfImuPar%22%3A1%2C%22cfImuGrav%22%3A1%2C%22cfImuScare%22%3A1%2C%22cfMirror%22%3A0%2C%22cfMode0%22%3A0%2C%22cfAxis0%22%3A0%2C%22cfC0%22%3A%22%23FF5C8A%22%2C%22cfD0%22%3A%22%23D92A6A%22%2C%22cfMode1%22%3A0%2C%22cfAxis1%22%3A0%2C%22cfC1%22%3A%22%23FFD23F%22%2C%22cfD1%22%3A%22%23F08C1A%22%2C%22cfMode2%22%3A0%2C%22cfAxis2%22%3A0%2C%22cfC2%22%3A%22%232FDCC0%22%2C%22cfD2%22%3A%22%230F9E8A%22%2C%22cfMode3%22%3A0%2C%22cfAxis3%22%3A0%2C%22cfC3%22%3A%22%23A86BFF%22%2C%22cfD3%22%3A%22%236C3CE0%22%7D%7D
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 橡皮泥鱼群: creatures&ClayFishHolo001
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEqn5NQzASkSCxkPLo.cpp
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
#include <math.h>

#define SCENE_UID "SCENEqn5NQzASkSCxkPLo"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEqn5NQzASkSCxkPLo() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEqn5NQzASkSCxkPLo(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：橡皮泥鱼群 · 动态
  float tt = t;
  int x = 160;
  int y = 160;
  int size = 160;
  uint16_t c = app.fg;
  // 橡皮泥鱼群配置：数量 / 大小 / 游速 / 亮度 / 鱼食 / IMU / 镜像 + 四槽配色
  const float clayFishCfg[41] = { 5.000f, 1.000f, 1.000f, 255.000f, 4.000f, 1.000f, 1.000f, 1.000f, 0.000f, 0.000f, 0.000f, 255.000f, 92.000f, 138.000f, 217.000f, 42.000f, 106.000f, 0.000f, 0.000f, 255.000f, 210.000f, 63.000f, 240.000f, 140.000f, 26.000f, 0.000f, 0.000f, 47.000f, 220.000f, 192.000f, 15.000f, 158.000f, 138.000f, 0.000f, 0.000f, 168.000f, 107.000f, 255.000f, 108.000f, 60.000f, 224.000f };
  elClayFish(x, y, size, tt, 1.00f, 0.00f, clayFishCfg);
  }
}
