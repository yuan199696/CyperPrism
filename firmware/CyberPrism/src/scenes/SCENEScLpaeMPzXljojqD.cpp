/**
 * @scene-id: rings
 * @scene-uid: SCENEScLpaeMPzXljojqD
 */
#define SCENE_UID "SCENEScLpaeMPzXljojqD"

/**
 * 场景：脉冲环
 * 48 格刻度 + 扩散圆环 + 雷达扫描点
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

static uint32_t gPrevNow = 0;
static bool gHasPrev = false;

void enterRings() {
  sceneClear(sceneRGB(0, 1, 4));
  gHasPrev = false;
}

/* erase = true 时把所有图元用背景色重画一遍，用来擦掉上一帧 */
static void drawRings(uint32_t now, bool erase) {
  const uint16_t bg = sceneRGB(0, 1, 4);
  int cx = SCR_W / 2, cy = SCR_H / 2;

  // 外圈刻度
  float rs = (SCR_W < SCR_H ? SCR_W : SCR_H) / 320.0f;
  if (rs <= 0) rs = 1.0f;
  for (int i = 0; i < 48; i++) {
    float a = i * 6.2831f / 48.0f + now * 0.00018f * app.speed;
    int r1 = (int)(138 * rs);
    int r2 = (int)((i % 4 == 0) ? 148 * rs : 143 * rs);
    int x1 = cx + (int)(cosf(a) * r1), y1 = cy + (int)(sinf(a) * r1);
    int x2 = cx + (int)(cosf(a) * r2), y2 = cy + (int)(sinf(a) * r2);
    uint16_t c = (i % 4 == 0) ? app.fg : sceneRGB(14, 44, 50);
    sceneLine(x1, y1, x2, y2, erase ? bg : c);
  }

  // 扩散圆环
  float maxRing = 150.0f * rs;
  for (int i = 0; i < 6; i++) {
    float phase = now * 0.00035f * app.speed + i / 6.0f;
    float r = (phase - floorf(phase)) * maxRing;
    float fade = 1.0f - r / maxRing;
    uint16_t c = sceneMix(app.bg, (i % 2) ? app.accent : app.fg, fade * fade);
    sceneRing(cx, cy, (int)r, erase ? bg : c);
  }

  // 中心脉冲
  float pulse = 0.5f + 0.5f * sinf(now * 0.003f * app.speed);
  sceneCircle(cx, cy, 3 + (int)(pulse * 3 * rs), erase ? bg : app.fg);
  sceneRing(cx, cy, (int)((10 + pulse * 8) * rs), erase ? bg : app.accent);

  // 扫描指针
  for (int i = 0; i < 9; i++) {
    float a = now * 0.0012f * app.speed - i * 0.035f;
    int r = (int)((26 + i * 14) * rs);
    scenePixel(cx + (int)(cosf(a) * r), cy + (int)(sinf(a) * r), erase ? bg : app.fg);
  }
}

void renderRings(uint32_t now) {
  if (gHasPrev) drawRings(gPrevNow, true);
  drawRings(now, false);
  gPrevNow = now;
  gHasPrev = true;
}
