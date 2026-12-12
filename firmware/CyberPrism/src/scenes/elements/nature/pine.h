/** 自然 · 松树（冬雪场景雪顶松树方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：nature&L8M8QIzlhv7B7GHj */
#define EL_UID_PINE "nature&L8M8QIzlhv7B7GHj"
#include "../../scene_gfx.h"
#include <math.h>

static inline float elPineFract(float v) { return v - floorf(v); }

static void elPine(int x, int y, int size, uint16_t c,
                   float phase, int count) {
  int trees = count < 1 ? 1 : count;
  if (trees > 12) trees = 12;
  int spacing = (int)(size * 0.9f);
  if (spacing < 12) spacing = 12;

  for (int k = 0; k < trees; k++) {
    int tone = k % 3;
    uint16_t trunk, needle, cap, lit;
    if (tone == 0) {
      trunk = sceneMix(sceneRGB(12, 26, 38), c, 0.1f);
      needle = sceneMix(sceneRGB(10, 30, 42), c, 0.14f);
      cap = sceneMix(sceneRGB(132, 162, 188), sceneRGB(255, 255, 255), 0.25f);
      lit = sceneMix(sceneRGB(24, 58, 74), c, 0.1f);
    } else if (tone == 1) {
      trunk = sceneRGB(22, 18, 18);
      needle = sceneMix(sceneRGB(11, 38, 52), c, 0.16f);
      cap = sceneRGB(186, 210, 230);
      lit = sceneRGB(28, 66, 84);
    } else {
      trunk = sceneRGB(26, 20, 18);
      needle = sceneMix(sceneRGB(8, 30, 44), c, 0.14f);
      cap = sceneRGB(226, 240, 252);
      lit = sceneRGB(30, 74, 92);
    }

    float h1 = elPineFract(sinf(k * 3.1f + 1.0f) * 43758.5453f);
    int tx = x + (k - (trees - 1) / 2) * spacing;
    int th = (int)(size * (0.78f + h1 * 0.28f));
    int baseY = y;
    int trunkH = (int)(th * 0.16f);
    int trunkW = (int)(size * 0.05f);
    if (trunkW < 2) trunkW = 2;
    sceneRect(tx - trunkW / 2, baseY - trunkH, trunkW, trunkH + 3, trunk);

    for (int i = 0; i < 3; i++) {
      int topY = baseY - th + (int)(i * th * 0.23f);
      int tierH = (int)(th * (0.4f - i * 0.05f));
      int tw = (int)(th * (0.31f - i * 0.055f));
      if (tw < 2) tw = 2;
      sceneTri(tx, topY, tx + tw, topY + tierH, tx - tw, topY + tierH, needle);
      sceneTri(tx, topY, tx - (int)(tw * 0.62f), topY + (int)(tierH * 0.78f),
               tx - (int)(tw * 0.18f), topY + tierH, lit);
      sceneTri(tx, topY - 1, tx + (int)(tw * 0.54f), topY + (int)(tierH * 0.4f),
               tx - (int)(tw * 0.54f), topY + (int)(tierH * 0.4f), cap);
      sceneTri(tx, topY - 1, tx + (int)(tw * 0.24f), topY + (int)(tierH * 0.22f),
               tx - (int)(tw * 0.24f), topY + (int)(tierH * 0.22f),
               sceneMix(cap, sceneRGB(255, 255, 255), 0.45f));
    }
  }
  (void)phase;
}
