/** 基础图形 · 横线（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：basic&UPr7LUo2h6sLMc23 */
#define EL_UID_BAR "basic&UPr7LUo2h6sLMc23"
#include "../../scene_gfx.h"
static void elShapeBar(int x, int y, int size, uint16_t c) {
  sceneLine(x - size, y, x + size, y, c);
}
