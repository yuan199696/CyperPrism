/** 特效 · 光晕（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：effects&44Ew4TBgxS73GJO6 */
#define EL_UID_GLOW "effects&44Ew4TBgxS73GJO6"
#include "../../scene_gfx.h"
#include <math.h>
static void elGlow(int x, int y, int size, uint16_t c,
                   float tt, float speed, float phase) {
  (void)tt; (void)speed; (void)phase;
  for (int r = 5; r >= 1; r--) {
    uint16_t gc = sceneMix(c, sceneRGB(0, 0, 0), 0.45f + r * 0.1f);
    sceneCircle(x, y, (int)(size * r * 0.55f), gc);
  }
}
