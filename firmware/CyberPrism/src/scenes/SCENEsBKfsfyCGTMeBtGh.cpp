/**
 * 秋日落叶 — CyberPrism 自定义场景
 * @scene-id: autumnleaves
 * @scene-name: 秋日落叶
 * @scene-category: 动态
 * @scene-type: custom
 * @scene-uid: SCENEsBKfsfyCGTMeBtGh
 * @element-ids: effects&AutumnTree001
 * @scene-spec: @bg,#000000,#000000;24,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22tree%22%3A%7B%22atSpecies%22%3A0%2C%22atSize%22%3A1%2C%22atLeaves%22%3A70%2C%22atLeafSize%22%3A1%2C%22atFallSpeed%22%3A1%2C%22atWind%22%3A18%2C%22atGround%22%3A55%2C%22atBright%22%3A255%2C%22atBackdrop%22%3A1%2C%22atImu%22%3A1%2C%22atMirror%22%3A0%7D%7D
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 秋日落叶树: effects&AutumnTree001
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEsBKfsfyCGTMeBtGh.cpp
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

#define SCENE_UID "SCENEsBKfsfyCGTMeBtGh"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEsBKfsfyCGTMeBtGh() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEsBKfsfyCGTMeBtGh(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：秋日落叶树 · 动态
  float tt = t;
  int x = 160;
  int y = 160;
  int size = 160;
  uint16_t c = app.fg;
  // 秋日落叶树配置：树种/树大小/落叶密度/叶大小/落速/风/铺地/亮度/背景/IMU/镜像
  const float autumnTreeCfg[11] = { 0.000f, 1.000f, 70.000f, 1.000f, 1.000f, 18.000f, 55.000f, 255.000f, 1.000f, 1.000f, 0.000f };
  elAutumnTree(x, y, size, tt, 1.00f, 0.00f, autumnTreeCfg);
  }
}
