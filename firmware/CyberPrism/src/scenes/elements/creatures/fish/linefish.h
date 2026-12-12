/** 线条鱼 · 线稿鱼元素包（固件）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&fish&mytEdrYSf8S3cPqE */
#define EL_UID_LINEFISH "creatures&fish&mytEdrYSf8S3cPqE"

#include "_shared.h"

/* ------------------------------- 线条鱼 ------------------------------- */

/** 线条鱼的线稿鱼：摆动脊线 + 镜像轮廓 + 尾鳍 / 背鳍 / 鳃线 / 眼。 */
static void elLineFish(float x, float y, float size, float len, int8_t dir, float phase,
                       uint16_t cA, uint16_t cB, uint32_t now, bool small) {
  const int n = small ? 6 : (size > 11.0f ? 16 : 10);
  const float t = now * 0.001f;
  const float beat = t * (small ? 7.5f : (size > 11.0f ? 2.1f : 5.0f)) + phase;
  const float wave = 2.6f;
  const float amp = size * 0.42f;
  const uint16_t white = sceneRGB(236, 250, 255);
  const uint16_t ink = sceneRGB(1, 4, 9);

  float cx[17], cy[17], cu[17], cr[17];
  for (int i = 0; i <= n; i++) {
    float th = 3.14159265f * i / n;
    float u = (1.0f - cosf(th)) * 0.5f;
    cx[i] = x - dir * len * u;
    cy[i] = y + sinf(beat - u * wave) * amp * powf(u, 1.35f);
    cu[i] = u;
    cr[i] = size * powf(sinf(th), 0.65f) * (1.0f - 0.2f * u);
  }

  float ox[40], oy[40], ou[40];
  int m = 0;
  ox[m] = cx[0]; oy[m] = cy[0]; ou[m] = 0; m++;
  for (int i = 1; i < n; i++) { ox[m] = cx[i]; oy[m] = cy[i] - cr[i]; ou[m] = cu[i]; m++; }
  ox[m] = cx[n]; oy[m] = cy[n]; ou[m] = 1; m++;
  for (int i = n - 1; i > 0; i--) { ox[m] = cx[i]; oy[m] = cy[i] + cr[i]; ou[m] = cu[i]; m++; }
  ox[m] = ox[0]; oy[m] = oy[0]; ou[m] = 0; m++;

  if (!small && size <= 11.0f) {
    for (int i = 1; i < m; i++) {
      float u = (ou[i - 1] + ou[i]) * 0.5f;
      sceneLine((int)ox[i - 1], (int)oy[i - 1] + 1, (int)ox[i], (int)oy[i] + 1,
                sceneMix(sceneMix(cA, cB, elClamp01(u)), ink, 0.52f));
    }
  }
  for (int i = 1; i < m; i++) {
    float u = (ou[i - 1] + ou[i]) * 0.5f;
    sceneLine((int)ox[i - 1], (int)oy[i - 1], (int)ox[i], (int)oy[i],
              sceneMix(cA, cB, elClamp01(u)));
  }

  const float tbX = cx[n], tbY = cy[n];
  const float wag = sinf(beat - wave - 0.7f) * amp * 1.6f;
  const float tailLen = size * (small ? 1.1f : 1.45f);
  const float spread = size * (small ? 0.62f : 0.85f);
  const float tx = tbX - dir * tailLen;
  const float upY = tbY - spread + wag;
  const float loY = tbY + spread + wag;
  const float notchX = tx + dir * tailLen * 0.42f;
  const float notchY = tbY + wag * 0.5f;
  const float midX = tbX - dir * tailLen * 0.62f;
  sceneLine(tbX, tbY, midX, tbY - spread * 0.55f + wag * 0.85f, cB);
  sceneLine(midX, tbY - spread * 0.55f + wag * 0.85f, tx, upY, cB);
  sceneLine(tbX, tbY, midX, tbY + spread * 0.55f + wag * 0.85f, cB);
  sceneLine(midX, tbY + spread * 0.55f + wag * 0.85f, tx, loY, cB);
  sceneLine(tx, upY, notchX, notchY, cB);
  sceneLine(notchX, notchY, tx, loY, cB);

  if (small) {
    scenePixel((int)(x + dir * size * 0.3f), (int)(y - size * 0.25f), white);
    return;
  }

  for (int i = 1; i < n - 1; i++) {
    sceneLine((int)cx[i], (int)cy[i], (int)cx[i + 1], (int)cy[i + 1],
              sceneMix(sceneMix(cA, cB, cu[i]), white, 0.16f));
  }

  const uint16_t finC = sceneMix(cB, white, 0.3f);
  const int i1 = elAtIdx(0.34f, n), i2 = elAtIdx(0.58f, n);
  const float d1x = cx[i1], d1y = cy[i1] - cr[i1];
  const float d2x = cx[i2], d2y = cy[i2] - cr[i2];
  const float peakX = (d1x + d2x) * 0.5f - dir * size * 0.32f;
  const float peakY = fminf(d1y, d2y) - size * 0.52f;
  sceneLine(d1x, d1y, peakX, peakY, finC);
  sceneLine(peakX, peakY, d2x, d2y, finC);

  const int i3 = elAtIdx(0.36f, n), i4 = elAtIdx(0.5f, n);
  const float v1x = cx[i3], v1y = cy[i3] + cr[i3];
  const float v2x = cx[i4], v2y = cy[i4] + cr[i4];
  const float vpX = (v1x + v2x) * 0.5f - dir * size * 0.3f;
  const float vpY = fmaxf(v1y, v2y) + size * 0.4f;
  sceneLine(v1x, v1y, vpX, vpY, finC);
  sceneLine(vpX, vpY, v2x, v2y, finC);

  const int i5 = elAtIdx(0.26f, n);
  const float p1x = cx[i5], p1y = cy[i5] + cr[i5] * 0.35f;
  sceneLine(p1x, p1y, p1x - dir * size * 0.48f, p1y + size * 0.4f, finC);
  sceneLine(p1x, p1y, p1x - dir * size * 0.16f, p1y + size * 0.52f, finC);

  const int i6 = elAtIdx(0.18f, n);
  const float gx = cx[i6], gy = cy[i6] - cr[i6];
  sceneLine(gx, gy, gx - dir * size * 0.16f, gy + size * 0.72f, sceneMix(cA, cB, 0.2f));

  const float ex = x - dir * len * 0.1f;
  const float ey = y - size * 0.28f;
  int er = (int)(size * 0.14f + 0.5f);
  if (er < 1) er = 1;
  sceneRing((int)ex, (int)ey, er, sceneMix(cA, white, 0.4f));
  scenePixel((int)(ex + 0.5f), (int)(ey - 0.5f), white);

  const uint16_t streak = sceneMix(cB, ink, 0.5f);
  sceneLine(tx, loY, tx - dir * 7, tbY + spread * 1.1f + wag * 0.8f, streak);
  sceneLine(tx, upY, tx - dir * 5, tbY - spread * 1.1f + wag * 0.8f, streak);
}
