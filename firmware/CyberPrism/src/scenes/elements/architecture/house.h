/** 建筑 · 小屋（冬雪场景暖窗小屋方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：architecture&F2AML0Figicr8P3r */
#define EL_UID_HOUSE "architecture&F2AML0Figicr8P3r"
#include "../../scene_gfx.h"
#include <math.h>

static void elHouse(int x, int y, int size, uint16_t c, float tt, float phase) {
  float s = size / 20.0f;
  if (s < 0.5f) s = 0.5f;
  int bw = (int)(34 * s);
  int bh = (int)(20 * s);
  int bx = x - bw / 2;
  int gy = y;
  uint16_t shadow = sceneMix(sceneRGB(120, 146, 172), sceneRGB(46, 70, 96), 0.45f);
  sceneEllipse(x, gy + (int)(2 * s), (int)(28 * s), (int)(5 * s), shadow);

  sceneRect(bx, gy - bh, bw, bh, sceneRGB(46, 34, 30));
  sceneRect(bx, gy - bh, (int)(2 * s), bh, sceneRGB(30, 22, 20));

  sceneTri(bx - (int)(6 * s), gy - bh + (int)s, x, gy - bh - (int)(16 * s),
           bx + bw + (int)(6 * s), gy - bh + (int)s, sceneRGB(38, 32, 34));
  sceneTri(bx - (int)(5 * s), gy - bh, x, gy - bh - (int)(14 * s),
           bx + bw + (int)(5 * s), gy - bh, sceneRGB(226, 240, 252));
  sceneTri(bx - (int)(3 * s), gy - bh - (int)s, x, gy - bh - (int)(12 * s),
           bx + bw + (int)(3 * s), gy - bh - (int)s, sceneRGB(246, 251, 255));

  sceneRect(bx + bw - (int)(7 * s), gy - bh - (int)(22 * s),
            (int)(5 * s), (int)(10 * s), sceneRGB(56, 42, 36));
  sceneRect(bx + bw - (int)(8 * s), gy - bh - (int)(23 * s),
            (int)(7 * s), (int)(2 * s), sceneRGB(232, 242, 252));

  for (int i = 0; i < 3; i++) {
    float ph = tt * 0.7f + phase + i * 1.9f;
    int sx = bx + bw - (int)(5 * s) + (int)(sinf(ph) * 3.0f * s);
    int sy = gy - bh - (int)(26 * s) - (int)(i * 6 * s);
    sceneCircle(sx, sy, (int)((2 + i * 0.7f) * s),
                sceneMix(sceneRGB(150, 172, 196), sceneRGB(226, 238, 250), 0.15f + i * 0.12f));
  }

  sceneRect(x - (int)(10 * s), gy - bh + (int)(6 * s), (int)(9 * s), (int)(8 * s), sceneRGB(72, 48, 32));
  sceneRect(x - (int)(9 * s), gy - bh + (int)(7 * s), (int)(7 * s), (int)(6 * s), sceneRGB(255, 196, 108));
  sceneRect(x - (int)(7 * s), gy - bh + (int)(8 * s), (int)(3 * s), (int)(3 * s), sceneRGB(255, 232, 170));
  sceneRect(x - (int)(9 * s), gy - bh + (int)(9 * s), (int)s, (int)(3 * s), sceneRGB(180, 116, 56));

  sceneRect(x + (int)(5 * s), gy - bh + (int)(9 * s), (int)(7 * s), bh - (int)(9 * s), sceneRGB(52, 36, 30));
  sceneRect(x - (int)(15 * s), gy, (int)(30 * s), (int)(3 * s),
            sceneMix(sceneRGB(232, 243, 252), sceneRGB(224, 170, 96), 0.32f));
  sceneRect(x - (int)(9 * s), gy + (int)(2 * s), (int)(18 * s), (int)(2 * s),
            sceneMix(sceneRGB(232, 243, 252), sceneRGB(224, 170, 96), 0.18f));
  sceneRect(x - (int)(4 * s), gy - bh + (int)(10 * s), (int)(2 * s), (int)(2 * s),
            sceneMix(c, sceneRGB(255, 232, 170), 0.18f));
}
