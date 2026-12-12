/**
 * @scene-id: lissajous
 * @scene-uid: SCENEVAKL0sWuPHNaMN3V
 */
#define SCENE_UID "SCENEVAKL0sWuPHNaMN3V"

/**
 * 示例：专用 C++ 场景
 *
 * 演示“写专用渲染器”的路径：为某个效果单独写 enter/render，
 * 然后在 registry.cpp 里登记一行即可。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

static uint32_t gPrevNow = 0;
static bool gHasPrev = false;

void enterLissajous() {
  sceneClear(sceneRGB(1, 3, 6));
  gHasPrev = false;
}

/* erase = true 时把曲线用背景色重画一遍，擦掉上一帧 */
static void drawLissajous(uint32_t now, bool erase) {
  const uint16_t bg = sceneRGB(0, 1, 3);
  float t = now / 1000.0f * app.speed;
  const int cx = 160;
  const int cy = 160;

  // 三条不同频率比的利萨茹曲线，用短线逼近
  for (int k = 0; k < 3; k++) {
    float ax = 118.0f - k * 27.0f;
    float ay = 96.0f - k * 19.0f;
    float fx = 3.0f + k * 0.5f;
    float fy = 2.0f + k * 0.4f;
    uint16_t color = (k == 1) ? app.accent : app.fg;
    if (erase) color = bg;
    int px = 0;
    int py = 0;

    for (int i = 0; i <= 110; i++) {
      float u = (i / 110.0f) * 6.2831853f;
      int x = cx + (int)(sinf(u * fx + t * (0.35f + k * 0.10f) + k * 1.7f) * ax);
      int y = cy + (int)(sinf(u * fy + t * (0.28f + k * 0.08f)) * ay);
      if (i > 0) sceneLine(px, py, x, y, color);
      px = x;
      py = y;
    }
  }

  // 中心呼吸光点
  float pulse = 0.5f + 0.5f * sinf(t * 1.6f);
  sceneRing(cx, cy, (int)(6 + pulse * 16), erase ? bg : app.accent);
  sceneCircle(cx, cy, 2 + (int)(pulse * 3), erase ? bg : app.fg);
}

void renderLissajous(uint32_t now, uint32_t dt) {
  (void)dt;
  if (gHasPrev) drawLissajous(gPrevNow, true);
  drawLissajous(now, false);
  gPrevNow = now;
  gHasPrev = true;
}
