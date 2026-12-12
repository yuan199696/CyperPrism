/** 生物 · 水母（固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&cGlHVVd0X6NradeZ */
#define EL_UID_JELLYFISH "creatures&cGlHVVd0X6NradeZ"
#include "../../scene_gfx.h"
#include <math.h>
static void elJellyfish(int x, int y, int size, uint16_t c,
                        float tt, float phase, int count) {
  int tent = count < 3 ? 3 : count;
  sceneCircle(x, y, (int)(size * 1.8f), sceneMix(c, sceneRGB(0, 0, 0), 0.85f));
  for (int k = 0; k < 3; k++) {
    sceneCircle(x, y - (int)(k * size * 0.35f), (int)(size * (1.0f - k * 0.18f)), c);
  }
  for (int k = 0; k < tent; k++) {
    int tx = x + (k - (tent - 1) / 2) * (int)(size * 0.5f);
    int tx2 = tx + (int)(sinf(tt * 2.0f + k) * size * 0.18f);
    sceneLine(tx, y, tx2, y + (int)(size * 1.6f), c);
    sceneLine(tx2, y + (int)(size * 1.6f), tx, y + (int)(size * 2.4f), c);
  }
  (void)phase;
}
