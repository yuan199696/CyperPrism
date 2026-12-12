/** 深海鱼缸 · 霓虹灯元素包（固件）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&fish&w2mQ36z4FcMAZvKt */
#define EL_UID_TETRA "creatures&fish&w2mQ36z4FcMAZvKt"

#include "_shared.h"

static void elFishTetra(float x, float y, float d, float s, float wag) {
  const uint16_t white = sceneRGB(244, 252, 255);
  const uint16_t ink = sceneRGB(5, 12, 20);
  const uint16_t c1 = sceneRGB(150, 214, 255);
  const uint16_t c2 = sceneMix(c1, white, 0.55f);
  const uint16_t outline = sceneMix(c1, ink, 0.6f);
  const uint16_t stripe = sceneRGB(70, 244, 255);
  const uint16_t red = sceneRGB(255, 88, 108);
  const float rx = s * 2.4f;
  const float ry = s * 0.8f;

  elFinTri(x - d * rx * 0.68f, y - s * 0.3f,
           x - d * (rx + s * 1.0f), y - s * 0.5f + wag,
           x - d * (rx + s * 1.0f), y + s * 0.5f + wag, c2, outline);
  elEllipse(x, y, rx + 1, ry + 1, outline);
  elEllipse(x, y, rx, ry, c1);
  elEllipse(x + d * s * 0.35f, y - ry * 0.06f, rx * 0.72f, s * 0.34f, stripe);
  elEllipse(x - d * s * 0.95f, y + ry * 0.36f, s * 0.66f, s * 0.34f, red);
  elAquariumEye(x + d * rx * 0.52f, y - ry * 0.18f, s * 1.2f, white, ink);
}
