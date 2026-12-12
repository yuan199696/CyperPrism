/** 自然 · 月亮 / 光球（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&kwc3VOyuxIKWcqQF */
#define EL_UID_MOON "nature&kwc3VOyuxIKWcqQF"
#include "../../scene_gfx.h"
static void elMoon(int x, int y, int size, uint16_t c) {
  sceneCircle(x, y, (int)(size * 2.4f), sceneMix(c, sceneRGB(0, 0, 0), 0.82f));
  sceneCircle(x, y, (int)(size * 1.6f), sceneMix(c, sceneRGB(0, 0, 0), 0.55f));
  sceneCircle(x, y, size, c);
}
