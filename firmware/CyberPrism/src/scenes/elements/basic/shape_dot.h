/** 基础图形 · 圆点（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：basic&p4kGnDow7jxIxDDB */
#define EL_UID_DOT "basic&p4kGnDow7jxIxDDB"
#include "../../scene_gfx.h"
static void elShapeDot(int x, int y, int size, uint16_t c) { sceneCircle(x, y, size, c); }
