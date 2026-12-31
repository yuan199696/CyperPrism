/**
 * 键盘同步 — CyberPrism 自定义场景
 * @scene-id: typewriter
 * @scene-name: 键盘同步
 * @scene-category: 动态
 * @scene-type: custom
 * @scene-uid: SCENECYb2T1XdI3GVJtTM
 * @element-ids: effects&KeyboardTyping001
 * @scene-spec: @bg,#000000,#000000;25,0,160,160,160,0,1.00,0.00,1,0,0,0,0,0,,,,,,%7B%22typing%22%3A%7B%22kbSize%22%3A34%2C%22kbColor%22%3A%22%23EAF6FF%22%2C%22kbAccent%22%3A%22%23FFB042%22%2C%22kbFade%22%3A1%2C%22kbFadeDur%22%3A1.4%2C%22kbLife%22%3A7%2C%22kbGlow%22%3A64%2C%22kbSound%22%3A5%2C%22kbVolume%22%3A55%2C%22kbBackdrop%22%3A0%2C%22kbMirror%22%3A0%2C%22kbDemo%22%3A1%7D%7D
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 键盘打字: effects&KeyboardTyping001
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENECYb2T1XdI3GVJtTM.cpp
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

#define SCENE_UID "SCENECYb2T1XdI3GVJtTM"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENECYb2T1XdI3GVJtTM() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENECYb2T1XdI3GVJtTM(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：键盘打字 · 动态
  float tt = t;
  int x = 160;
  int y = 160;
  int size = 160;
  uint16_t c = app.fg;
  // 键盘打字配置：字号/文字色RGB/光晕色RGB/淡入淡出/时长/停留/发光/音效/音量/背景/镜像/演示
  const float keyboardTypingCfg[16] = { 34.000f, 234.000f, 246.000f, 255.000f, 255.000f, 176.000f, 66.000f, 1.000f, 1.400f, 7.000f, 64.000f, 5.000f, 55.000f, 0.000f, 0.000f, 1.000f };
  elKeyboardTyping(x, y, size, tt, 1.00f, 0.00f, keyboardTypingCfg);
  }
}
