/** 特效 · 刻度环（脉冲环场景旋转刻度方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：effects&OPVb7RlO6mQyztPZ */
#define EL_UID_TICKRING "effects&OPVb7RlO6mQyztPZ"
#include "../../scene_gfx.h"
#include <math.h>

static void elTickRing(int x, int y, int size, uint16_t c,
                       float tt, float speed, float phase, int count) {
  int ticks = count < 3 ? 3 : count;
  if (ticks > 64) ticks = 64;
  uint16_t minor = sceneMix(sceneRGB(14, 44, 50), c, 0.25f);
  float rot = tt * 0.1f * speed + phase;

  for (int i = 0; i < ticks; i++) {
    float a = rot + (i / (float)ticks) * 6.2831853f;
    bool major = (i % 4 == 0);
    int r1 = (int)(size * (major ? 0.90f : 0.94f));
    int r2 = (int)(size * (major ? 1.0f : 0.97f));
    sceneLine(x + (int)(cosf(a) * r1), y + (int)(sinf(a) * r1),
              x + (int)(cosf(a) * r2), y + (int)(sinf(a) * r2),
              major ? c : minor);
  }
}
