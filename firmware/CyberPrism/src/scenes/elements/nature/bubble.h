/** 深海鱼缸 · 气泡（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&7AT4dR0RjDQrqees */
#define EL_UID_BUBBLE "nature&7AT4dR0RjDQrqees"
#include "../../scene_gfx.h"
#include <math.h>
static void elBubble(int x, int y, int size, uint16_t c,
                     float tt, float speed, float phase, int count) {
  int n = count < 1 ? 1 : count;
  for (int k = 0; k < n; k++) {
    float p = fmodf(tt * 0.2f * speed + k * 0.37f + phase, 1.0f);
    int bx = x + (int)(sinf(tt * 1.4f + k * 2.1f) * size * 2.2f);
    int by = SCR_H - 16 - (int)(p * (SCR_H - 36));
    int br = (int)(size * (0.5f + 0.5f * p));
    if (br < 1) br = 1;
    uint16_t bc = sceneMix(c, sceneRGB(0, 0, 0), p * 0.55f);
    sceneRing(bx, by, br, bc);
    sceneCircle(bx + br / 3, by - br / 3, 1, sceneRGB(255, 255, 255));
  }
  (void)y;
}
