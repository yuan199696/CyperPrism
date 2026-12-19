/**
 * 全息蝴蝶 — CyberPrism 自定义场景
 * @scene-id: butterfly
 * @scene-name: 全息蝴蝶
 * @scene-category: 动态, 全息
 * @scene-type: custom
 * @scene-uid: SCENEi2D6ffxmiHFAZFg1
 * @element-ids: creatures&ButterflyHolo001
 * @scene-spec: @bg,#000000,#000000;19,0,160,158,88,0,1.00,0.00,64,0,0,0,0,0,,,,,,%7B%22bfly%22%3A%7B%22bflyFlapHz%22%3A1.05%2C%22bflyBreathS%22%3A4.6%2C%22bflyAlpha%22%3A1%2C%22bflyBright%22%3A253%2C%22bflyHalo%22%3A0%2C%22bflyParticles%22%3A1%2C%22bflyPartRate%22%3A48%2C%22bflyPartLife%22%3A1.8%2C%22bflyPartSize%22%3A3.2%2C%22bflyPartSpeed%22%3A109%2C%22bflyPartGlow%22%3A1.35%2C%22bflyForeMode%22%3A1%2C%22bflyForeAxis%22%3A0%2C%22bflyForeC0%22%3A%22%23D0C549%22%2C%22bflyForeC1%22%3A%22%23FEED34%22%2C%22bflyForeC2%22%3A%22%23EA2E2E%22%2C%22bflyHindMode%22%3A1%2C%22bflyHindAxis%22%3A0%2C%22bflyHindC0%22%3A%22%23FFFFFF%22%2C%22bflyHindC1%22%3A%22%23150914%22%2C%22bflyHindC2%22%3A%22%23FE3939%22%2C%22bflyVeinMode%22%3A0%2C%22bflyVeinAxis%22%3A0%2C%22bflyVeinC0%22%3A%22%23080F24%22%2C%22bflyVeinC1%22%3A%22%23080F24%22%2C%22bflyVeinC2%22%3A%22%23080F24%22%2C%22bflyBandMode%22%3A0%2C%22bflyBandAxis%22%3A0%2C%22bflyBandC0%22%3A%22%23040B26%22%2C%22bflyBandC1%22%3A%22%23040B26%22%2C%22bflyBandC2%22%3A%22%23040B26%22%2C%22bflyGlowMode%22%3A0%2C%22bflyGlowAxis%22%3A0%2C%22bflyGlowC0%22%3A%22%2390C1D5%22%2C%22bflyGlowC1%22%3A%22%2342C8FF%22%2C%22bflyGlowC2%22%3A%22%2342C8FF%22%2C%22bflySpotMode%22%3A0%2C%22bflySpotAxis%22%3A0%2C%22bflySpotC0%22%3A%22%23FFFFFF%22%2C%22bflySpotC1%22%3A%22%2380F497%22%2C%22bflySpotC2%22%3A%22%236CD0F6%22%2C%22bflyBodyMode%22%3A1%2C%22bflyBodyAxis%22%3A0%2C%22bflyBodyC0%22%3A%22%23C9C9C9%22%2C%22bflyBodyC1%22%3A%22%237298DF%22%2C%22bflyBodyC2%22%3A%22%233C2020%22%2C%22bflyAntMode%22%3A0%2C%22bflyAntAxis%22%3A0%2C%22bflyAntC0%22%3A%22%236EDEFF%22%2C%22bflyAntC1%22%3A%22%236EDEFF%22%2C%22bflyAntC2%22%3A%22%236EDEFF%22%7D%7D
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 蝴蝶: creatures&ButterflyHolo001
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEi2D6ffxmiHFAZFg1.cpp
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

#define SCENE_UID "SCENEi2D6ffxmiHFAZFg1"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEi2D6ffxmiHFAZFg1() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEi2D6ffxmiHFAZFg1(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：蝴蝶 · 动态
  float tt = t;
  int x = 160;
  int y = 158;
  int size = 88;
  uint16_t c = app.fg;
  // 蝴蝶配置：振翅 / 呼吸 / 透明 / 亮度 / 翼缘辉光 / 发光粒子 + 8 部件配色
  const float bflyCfg[99] = { 1.050f, 4.600f, 1.000f, 253.000f, 0.000f, 1.000f, 48.000f, 1.800f, 3.200f, 109.000f, 1.350f, 1.000f, 0.000f, 208.000f, 197.000f, 73.000f, 254.000f, 237.000f, 52.000f, 234.000f, 46.000f, 46.000f, 1.000f, 0.000f, 255.000f, 255.000f, 255.000f, 21.000f, 9.000f, 20.000f, 254.000f, 57.000f, 57.000f, 0.000f, 0.000f, 8.000f, 15.000f, 36.000f, 8.000f, 15.000f, 36.000f, 8.000f, 15.000f, 36.000f, 0.000f, 0.000f, 4.000f, 11.000f, 38.000f, 4.000f, 11.000f, 38.000f, 4.000f, 11.000f, 38.000f, 0.000f, 0.000f, 144.000f, 193.000f, 213.000f, 66.000f, 200.000f, 255.000f, 66.000f, 200.000f, 255.000f, 0.000f, 0.000f, 255.000f, 255.000f, 255.000f, 128.000f, 244.000f, 151.000f, 108.000f, 208.000f, 246.000f, 1.000f, 0.000f, 201.000f, 201.000f, 201.000f, 114.000f, 152.000f, 223.000f, 60.000f, 32.000f, 32.000f, 0.000f, 0.000f, 110.000f, 222.000f, 255.000f, 110.000f, 222.000f, 255.000f, 110.000f, 222.000f, 255.000f };
  elButterfly(x, y, size, c, tt, 1.00f, 0.00f, bflyCfg, 0);
  }
}
