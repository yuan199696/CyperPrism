/** 自然 · 雪花（冬雪场景三层飘雪方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&noOtSDClkBn9pvNv */
#define EL_UID_SNOW "nature&noOtSDClkBn9pvNv"
#include "../../scene_gfx.h"
#include <math.h>

static inline float elSnowFract(float v) { return v - floorf(v); }

static void elSnow(int x, int y, int size, uint16_t c,
                   float tt, float speed, float phase, int count) {
  int n = count < 1 ? 1 : count;
  if (n > 140) n = 140;
  uint16_t pale = sceneMix(sceneRGB(246, 252, 255), c, 0.22f);
  uint16_t deep = sceneRGB(128, 162, 194);
  float growth = size / 5.0f;
  if (growth < 0.6f) growth = 0.6f;
  if (growth > 1.6f) growth = 1.6f;

  for (int k = 0; k < n; k++) {
    float z = 0.1f + elSnowFract(sinf(k * 1.7f + 1.0f) * 43758.5453f) * 0.52f;
    float ph = elSnowFract(sinf(k * 3.1f + 2.0f) * 43758.5453f) * 6.2831853f + phase;
    float fall = (9.0f + 25.0f * z) * speed;
    float fx = x + k * 53.0f + sinf(tt * 1.1f + ph) * (6.0f + 15.0f * z);
    int sx = (int)fx % SCR_W;
    if (sx < 0) sx += SCR_W;
    float fy = tt * fall + elSnowFract(sinf(k * 5.3f + 3.0f) * 43758.5453f) * SCR_H;
    int sy = (int)fmodf(fy, SCR_H);
    if (sy < 0) sy += SCR_H;
    int r = (int)((1.0f + z * 2.0f) * growth + 0.5f);
    if (r < 1) r = 1;
    if (r > 3) r = 3;
    uint16_t fc = sceneMix(sceneMix(deep, pale, 0.32f + z * 0.68f), c, 0.14f);
    if (r <= 1) {
      scenePixel(sx, sy, fc);
    } else if (r == 2) {
      scenePixel(sx - 1, sy, fc);
      scenePixel(sx + 1, sy, fc);
      scenePixel(sx, sy - 1, fc);
      scenePixel(sx, sy + 1, fc);
    } else {
      int arm = r + 1;
      uint16_t dim = sceneMix(fc, sceneRGB(200, 226, 248), 0.35f);
      for (int d = -arm; d <= arm; d++) {
        scenePixel(sx + d, sy, fc);
      }
      for (int d = 1; d <= (int)(arm * 0.7f); d++) {
        scenePixel(sx - d, sy - d, dim);
        scenePixel(sx + d, sy + d, dim);
        scenePixel(sx - d, sy + d, dim);
        scenePixel(sx + d, sy - d, dim);
      }
      scenePixel(sx, sy, sceneRGB(255, 255, 255));
    }
  }
  (void)y;
}
