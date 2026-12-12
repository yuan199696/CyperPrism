/** 基础图形 · 十字（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：basic&N4qDNCxP4aVBtW8i */
#define EL_UID_CROSS "basic&N4qDNCxP4aVBtW8i"
#include "../../scene_gfx.h"
static void elShapeCross(int x, int y, int size, uint16_t c) {
  sceneLine(x - size, y, x + size, y, c);
  sceneLine(x, y - size, x, y + size, c);
}
