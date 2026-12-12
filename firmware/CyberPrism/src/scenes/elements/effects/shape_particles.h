/** 特效 · 粒子环（脉冲环场景扩散环 + 扫描粒子方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：effects&U1ktzAuccSYOomSy */
#define EL_UID_PARTICLES "effects&U1ktzAuccSYOomSy"
#include "../../scene_gfx.h"
#include <math.h>

static void elShapeParticles(int x, int y, int size, uint16_t c,
                             float tt, float speed, float phase, int count) {
  int maxR = size < 6 ? 6 : size;
  uint16_t accent = sceneMix(sceneRGB(255, 45, 149), c, 0.18f);

  for (int i = 0; i < 6; i++) {
    float p = tt * 0.11f * speed + i / 6.0f + phase;
    p = p - floorf(p);
    int r = (int)(p * maxR);
    float fade = (1.0f - p) * (1.0f - p);
    uint16_t col = sceneMix(sceneRGB(0, 0, 0), (i % 2) ? accent : c, 0.1f + fade * 0.75f);
    sceneRing(x, y, r, col);
  }

  float pulse = 0.5f + 0.5f * sinf(tt * 1.6f * speed + phase);
  sceneCircle(x, y, 2 + (int)(pulse * 3.5f), c);
  sceneRing(x, y, 10 + (int)(pulse * 9), accent);

  int n = count < 3 ? 3 : count;
  if (n > 24) n = 24;
  for (int i = 0; i < n; i++) {
    float a = tt * 1.1f * speed + phase - i * 0.035f;
    int r = (int)(maxR * (0.22f + (i / (float)n) * 0.78f));
    uint16_t col = sceneMix(sceneRGB(0, 0, 0), c, 0.3f + 0.6f * (1.0f - i / (float)n));
    scenePixel(x + (int)(cosf(a) * r), y + (int)(sinf(a) * r), col);
  }
}
