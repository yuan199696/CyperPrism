/** 自然 · 水草（深海鱼缸场景海草方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&8Rrj2l515YwtQLQP */
#define EL_UID_PLANT "nature&8Rrj2l515YwtQLQP"
#include "../../scene_gfx.h"
#include <math.h>

static void elPlant(int x, int y, int size, uint16_t c,
                    float tt, float speed, float phase, int count) {
  int blades = count < 1 ? 1 : count;
  if (blades > 8) blades = 8;
  uint16_t dark = sceneMix(sceneRGB(10, 106, 80), c, 0.22f);
  uint16_t mid = sceneMix(sceneRGB(30, 154, 106), c, 0.22f);
  uint16_t bright = sceneMix(sceneRGB(138, 255, 204), c, 0.2f);
  const int bladeGap = 5;

  for (int b = 0; b < blades; b++) {
    float baseX = x + (b - (blades - 1) * 0.5f) * bladeGap;
    float h = size * (b == 0 ? 1.0f : 0.74f);
    float ph = phase + b * 1.6f;
    float lean = (b - (blades - 1) * 0.5f) * 17;
    float px = baseX;
    float py = y;
    uint16_t tint = (b % 3 == 1) ? mid : dark;

    for (int s = 1; s <= 9; s++) {
      float k = s / 9.0f;
      float xx = baseX + sinf(tt * 0.7f * speed + ph + k * 2.3f) * (1.4f + k * k * 9.5f)
               + lean * k * k;
      float yy = y - h * k;
      uint16_t col = sceneMix(tint, bright, k * 0.8f);
      sceneLine((int)px, (int)py, (int)xx, (int)yy, col);
      if (k < 0.45f) sceneLine((int)px + 1, (int)py, (int)xx + 1, (int)yy, col);
      px = xx;
      py = yy;
    }
    scenePixel((int)px, (int)py, bright);
    scenePixel((int)px + 1, (int)py, sceneMix(bright, sceneRGB(255, 255, 255), 0.45f));
  }
}
