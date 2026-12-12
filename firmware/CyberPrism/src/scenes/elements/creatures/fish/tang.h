/** 深海鱼缸 · 蓝倒吊元素包（固件）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&fish&UpxWBUPuxUpNn5l5 */
#define EL_UID_TANG "creatures&fish&UpxWBUPuxUpNn5l5"

#include "_shared.h"

static void elFishTang(float x, float y, float d, float s, float wag) {
  const uint16_t white = sceneRGB(244, 252, 255);
  const uint16_t ink = sceneRGB(5, 12, 20);
  const uint16_t c1 = sceneRGB(40, 92, 255);
  const uint16_t belly = sceneMix(c1, white, 0.66f);
  const uint16_t outline = sceneMix(c1, ink, 0.7f);
  const uint16_t yellow = sceneRGB(255, 206, 70);
  const uint16_t mark = sceneMix(c1, ink, 0.8f);
  const float rx = s * 1.5f;
  const float ry = s;

  elFinTri(x - d * rx * 0.72f, y - s * 0.42f,
           x - d * (rx + s * 1.2f), y - s * 0.95f + wag,
           x - d * (rx + s * 1.2f), y + s * 0.95f + wag, yellow, outline);
  elFinTri(x - d * rx * 0.72f, y + s * 0.42f,
           x - d * (rx + s * 1.2f), y + s * 0.95f + wag,
           x - d * rx * 0.72f, y, yellow, outline);
  elFinTri(x - d * rx * 0.35f, y - ry * 0.78f,
           x + d * rx * 0.3f, y - ry * 1.4f,
           x + d * rx * 0.75f, y - ry * 0.5f, c1, outline);
  elEllipse(x, y, rx + 1.4f, ry + 1.4f, outline);
  elEllipse(x, y, rx, ry, c1);
  elEllipse(x + d * 1.4f, y + ry * 0.32f, rx * 0.66f, ry * 0.48f, belly);
  sceneLine((int)(x + d * s * 0.02f), (int)(y - ry * 0.72f),
            (int)(x + d * s * 0.4f), (int)(y - ry * 0.18f), mark);
  sceneLine((int)(x + d * s * 0.02f) + 1, (int)(y - ry * 0.72f),
            (int)(x + d * s * 0.4f) + 1, (int)(y - ry * 0.18f), mark);
  sceneLine((int)(x + d * s * 0.4f), (int)(y - ry * 0.18f),
            (int)(x + d * s * 0.82f), (int)(y - ry * 0.04f), mark);
  sceneLine((int)(x + d * s * 0.4f) + 1, (int)(y - ry * 0.18f),
            (int)(x + d * s * 0.82f) + 1, (int)(y - ry * 0.04f), mark);
  elEllipse(x - d * s * 0.1f, y + ry * 0.2f, s * 0.44f, s * 0.26f, yellow);
  elAquariumEye(x + d * rx * 0.58f, y - ry * 0.3f, s, white, ink);
}
