/** 深海鱼缸 · 神仙鱼元素包（固件）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&fish&ImjhVqM7Ahy4SNtp */
#define EL_UID_ANGEL "creatures&fish&ImjhVqM7Ahy4SNtp"

#include "_shared.h"

static void elFishAngel(float x, float y, float d, float s, float wag) {
  const uint16_t white = sceneRGB(244, 252, 255);
  const uint16_t ink = sceneRGB(5, 12, 20);
  const uint16_t c1 = sceneRGB(222, 230, 238);
  const uint16_t c2 = sceneMix(c1, white, 0.34f);
  const uint16_t belly = sceneMix(c1, white, 0.66f);
  const uint16_t outline = sceneMix(c1, ink, 0.7f);
  const uint16_t dark = sceneMix(c1, ink, 0.7f);
  const float rx = s * 0.72f;
  const float ry = s * 1.4f;

  elFinTri(x + d * rx * 0.7f, y - ry * 0.45f,
           x - d * rx * 0.25f, y - ry * 2.0f,
           x - d * rx * 1.5f, y - ry * 0.75f, c2, outline);
  elFinTri(x + d * rx * 0.7f, y + ry * 0.45f,
           x - d * rx * 0.25f, y + ry * 2.0f,
           x - d * rx * 1.5f, y + ry * 0.75f, c2, outline);
  elFinTri(x - d * rx * 0.7f, y,
           x - d * (rx + s * 0.85f), y - s * 0.7f + wag,
           x - d * (rx + s * 0.85f), y + s * 0.7f + wag, c2, outline);
  elEllipse(x, y, rx + 1.2f, ry + 1.2f, outline);
  elEllipse(x, y, rx, ry, c1);
  elEllipse(x + d * 1, y + ry * 0.1f, rx * 0.56f, ry * 0.62f, belly);
  elEllipse(x - d * s * 0.34f, y, s * 0.14f, ry * 0.86f, dark);
  elEllipse(x + d * s * 0.34f, y, s * 0.14f, ry * 0.86f, dark);
  sceneTri((int)(x + d * rx * 0.6f), (int)(y - 1.6f),
           (int)(x + d * (rx + 3.2f)), (int)y,
           (int)(x + d * rx * 0.6f), (int)(y + 1.6f), c1);
  elAquariumEye(x + d * rx * 0.34f, y - ry * 0.24f, s * 0.9f, white, ink);
}
