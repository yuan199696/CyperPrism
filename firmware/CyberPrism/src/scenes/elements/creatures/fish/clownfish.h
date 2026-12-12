/** 深海鱼缸 · 小丑鱼元素包（固件）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&fish&m4g6A16nGYGkqOqC */
#define EL_UID_CLOWNFISH "creatures&fish&m4g6A16nGYGkqOqC"

#include "_shared.h"

static void elFishClownfish(float x, float y, float d, float s, float wag) {
  const uint16_t white = sceneRGB(244, 252, 255);
  const uint16_t ink = sceneRGB(5, 12, 20);
  const uint16_t c1 = sceneRGB(255, 122, 40);
  const uint16_t c2 = sceneMix(c1, white, 0.34f);
  const uint16_t belly = sceneMix(c1, white, 0.66f);
  const uint16_t outline = sceneMix(c1, ink, 0.7f);
  const uint16_t band = sceneRGB(252, 247, 234);
  const float rx = s * 1.58f;
  const float ry = s * 1.04f;

  elFinTri(x - d * rx * 0.72f, y - s * 0.42f,
           x - d * (rx + s * 1.5f), y - s * 1.05f + wag,
           x - d * (rx + s * 1.5f), y + s * 1.05f + wag, c1, outline);
  elFinTri(x - d * rx * 0.72f, y + s * 0.42f,
           x - d * (rx + s * 1.5f), y + s * 1.05f + wag,
           x - d * rx * 0.72f, y, c1, outline);
  elFinTri(x - d * s * 0.55f, y - ry * 0.7f,
           x + d * s * 0.2f, y - ry * 1.62f,
           x + d * s * 0.72f, y - ry * 0.55f, c2, outline);
  elEllipse(x, y, rx + 1.4f, ry + 1.4f, outline);
  elEllipse(x, y, rx, ry, c1);
  elEllipse(x + d * 1.2f, y + ry * 0.38f, rx * 0.66f, ry * 0.46f, belly);
  static const float bands[2] = {-0.42f, 0.62f};
  for (int i = 0; i < 2; i++) {
    float bx = bands[i];
    elEllipse(x + d * s * bx - 1.6f, y, s * 0.3f, ry * 0.96f, outline);
    elEllipse(x + d * s * bx + 1.6f, y, s * 0.18f, ry * 0.99f, outline);
    elEllipse(x + d * s * bx, y, s * 0.24f, ry * 0.93f, band);
  }
  elEllipse(x - d * s * 0.08f, y + ry * 0.16f, s * 0.46f, s * 0.27f, c2);
  elAquariumEye(x + d * rx * 0.6f, y - ry * 0.22f, s, white, ink);
  scenePixel((int)(x + d * (rx - 1)), (int)(y + ry * 0.24f), outline);
}
