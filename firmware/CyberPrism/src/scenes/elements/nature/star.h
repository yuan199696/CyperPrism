/** 自然 · 星星（冬雪场景像素星点方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&Pb7Hy3w0hphADlmS */
#define EL_UID_STAR "nature&Pb7Hy3w0hphADlmS"
#include "../../scene_gfx.h"
#include <math.h>
static void elStar(int x, int y, int size, uint16_t c,
                   float tt, float speed, float phase) {
  float tw = 0.55f + 0.45f * sinf(tt * 1.8f * speed + phase);
  uint16_t pale = sceneMix(sceneRGB(236, 246, 255), c, 0.28f);
  uint16_t dim = sceneMix(pale, sceneRGB(14, 32, 52), 0.55f);
  scenePixel(x, y, pale);
  if (size >= 22) {
    scenePixel(x - 1, y, dim);
    scenePixel(x + 1, y, dim);
  }
  (void)tw;
}
