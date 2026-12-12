/** 基础图形 · 圆环（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：basic&d8sJrWY68WTniTP4 */
#define EL_UID_RING "basic&d8sJrWY68WTniTP4"
#include "../../scene_gfx.h"
static void elShapeRing(int x, int y, int size, uint16_t c) { sceneRing(x, y, size, c); }
