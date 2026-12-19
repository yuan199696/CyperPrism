/**
 * 我的场景 — CyberPrism 自定义场景
 * @scene-id: my-scene
 * @scene-name: 我的场景
 * @scene-category: 动态
 * @scene-type: custom
 * @scene-uid: SCENEi26DwQDLD4KmcDkq
 * @element-ids: CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2
 * @scene-spec: @bg,#000000,#000000;990,0,160,160,44,0,0.10,0.00,1,0,0,0,0,0,,,,,%7B%22runtime%22%3A%7B%22version%22%3A1%2C%22dynamic%22%3Atrue%2C%22jsEntry%22%3A%22draw%22%2C%22cppEntry%22%3A%22elStudioSprite36f91844%22%2C%22cppArgs%22%3A%5B%7B%22builtin%22%3A%22tt%22%7D%2C%7B%22param%22%3A%22speed%22%2C%22cast%22%3A%22float%22%7D%5D%2C%22cppFile%22%3A%22imported%2Fpkg-mxq6jju5-h3oucq%2Fcustom%2Felement-6a61e3c9.h%22%2C%22display%22%3A%7B%22icon%22%3A%22%F0%9F%8E%9E%22%2C%22accent%22%3A%22%2326F7FF%22%2C%22summary%22%3A%22%E5%BA%8F%E5%88%97%E5%B8%A7%20%C2%B7%20%7Bspeed%7Dx%22%7D%2C%22params%22%3A%5B%7B%22key%22%3A%22speed%22%2C%22label%22%3A%22%E6%92%AD%E6%94%BE%E9%80%9F%E5%BA%A6%22%2C%22type%22%3A%22number%22%2C%22default%22%3A1%2C%22min%22%3A0.1%2C%22max%22%3A3%2C%22step%22%3A0.1%2C%22ui%22%3A%7B%22control%22%3A%22slider%22%2C%22width%22%3A%22full%22%2C%22unit%22%3A%22x%22%7D%7D%5D%2C%22jsUrl%22%3A%22%2Fapps%2Felements%2Fimported%2Fpkg-mxq6jju5-h3oucq%2Fcustom%2Felement-6a61e3c9.js%22%7D%2C%22params%22%3A%7B%22speed%22%3A0.1%7D%2C%22label%22%3A%22%F0%9F%8E%9E%5Cn%20%20%20%20%20%20%20%20%20%20%20%20%20%20%E6%88%91%E7%9A%84%E6%89%8B%E7%BB%98%E5%85%83%E7%B4%A0%22%2C%22uid%22%3A%22CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2%22%7D
 *
 * 使用元素（JS 元素包 / C++ 元素包头共用 ID）：
 *   - 🎞               我的手绘元素: CP_2823462654e05c6b9f08062022c67f24_Obb0gzntIpXSAFs2
 *
 * 场景类型：自定义场景（由 DIY 工作室生成，不会归类为内置场景）。
 *
 * 由 DIY 工作室生成。使用步骤：
 * 1. 文件已保存到 firmware/CyberPrism/src/scenes/SCENEi26DwQDLD4KmcDkq.cpp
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
#include "elements/imported/pkg-mxq6jju5-h3oucq/custom/element-6a61e3c9.h"
#include <math.h>

#define SCENE_UID "SCENEi26DwQDLD4KmcDkq"

// 场景进入时调用一次：切换场景或参数变化时，用来重置背景与状态。
void enterSceneSCENEi26DwQDLD4KmcDkq() {
  sceneClear(sceneRGB(0, 0, 0));
}

/**
 * 每帧调用一次（由固件按 app.fps 调度）。
 * now: 当前毫秒时间；dt: 距上一帧的毫秒数；t: 已乘速度倍率的时间（秒）。
 */
void renderSceneSCENEi26DwQDLD4KmcDkq(uint32_t now, uint32_t dt) {
  (void)dt;  // 当前未使用；需要做与帧率相关的动画时可以用 dt
  float t = now / 1000.0f * app.speed;

  // 单色背景（自动压暗，避免抢主体）
  sceneClear(sceneMix(sceneRGB(0, 0, 0), sceneRGB(0, 0, 0), 0.78f));

  {
  // 元素 1：🎞               我的手绘元素 · 动态
  float tt = t;
  int x = 160;
  int y = 160;
  int size = 44;
  uint16_t c = app.fg;
  // 导入元素：🎞               我的手绘元素
  elStudioSprite36f91844(tt, (float)(0.1));
  }
}
