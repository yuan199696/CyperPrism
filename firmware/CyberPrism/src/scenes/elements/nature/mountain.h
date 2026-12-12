/** 自然 · 山脊（冬雪场景远山/近山雪脊方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&XNnNVXXYSmamlB7l */
#define EL_UID_MOUNTAIN "nature&XNnNVXXYSmamlB7l"
#include "../../scene_gfx.h"
#include <math.h>

static inline float elMountainFract(float v) { return v - floorf(v); }

static void elMountainRidge(int baseY, int height, float phase, int peaks,
                            uint16_t deep, uint16_t cap, int capH) {
  int width = SCR_W / peaks;
  for (int k = 0; k < peaks; k++) {
    float h1 = elMountainFract(sinf(k * 2.7f + 1.0f) * 43758.5453f);
    float h2 = elMountainFract(sinf(k * 4.1f + 2.0f) * 43758.5453f);
    int px = width * (k + 0.5f) + (int)((h1 - 0.5f) * width * 0.18f);
    float h = height * (0.55f + h2 * 0.35f + 0.1f * sinf(phase + k * 1.3f));
    int py = baseY - (int)h;
    sceneTri(px - width * 0.72f, baseY, px, py, px + width * 0.72f, baseY, deep);
    sceneTri(px - (int)(capH * 0.62f), py + capH, px, py,
             px + (int)(capH * 0.62f), py + capH, cap);
    sceneTri(px - (int)(capH * 0.26f), py + capH, px, py,
             px + (int)(capH * 0.26f), py + capH,
             sceneMix(cap, sceneRGB(255, 255, 255), 0.45f));
  }
}

static void elMountain(int x, int y, int size, uint16_t c,
                       float phase, int count) {
  int peaks = count < 1 ? 1 : count;
  if (peaks > 12) peaks = 12;
  uint16_t pale = sceneMix(sceneRGB(206, 225, 242), c, 0.18f);
  uint16_t farDeep = sceneMix(sceneRGB(18, 36, 56), c, 0.18f);
  uint16_t nearDeep = sceneMix(sceneRGB(12, 28, 46), c, 0.24f);
  int capH = (int)(size * 0.14f);
  if (capH < 5) capH = 5;
  elMountainRidge(y - (int)(size * 0.1f), (int)(size * 0.82f), phase, peaks,
                  farDeep, sceneMix(pale, sceneRGB(172, 199, 224), 0.5f), capH);
  elMountainRidge(y, size, phase, peaks, nearDeep, pale, capH);
  (void)x;
}
