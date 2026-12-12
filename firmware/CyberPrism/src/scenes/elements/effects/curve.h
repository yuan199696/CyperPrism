/** 特效 · 光绘利萨茹曲线（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：effects&w5DAAmKUb5tgjFL8 */
#define EL_UID_CURVE "effects&w5DAAmKUb5tgjFL8"
#include "../../scene_gfx.h"
#include <math.h>
static void elCurve(int x, int y, int size, uint16_t c,
                    float tt, float speed, float phase, int count) {
  int ca = 2 + (count % 4);
  int cb = 2 + (count / 4);
  int ppx = x;
  int ppy = y;
  for (int i = 0; i <= 160; i++) {
    float u = i / 160.0f * 6.2831853f;
    int nx = x + (int)(sinf(ca * u + tt * 0.6f * speed + phase) * size);
    int ny = y + (int)(sinf(cb * u + tt * 0.4f * speed) * size);
    if (i > 0) sceneLine(ppx, ppy, nx, ny, c);
    ppx = nx;
    ppy = ny;
  }
}
