/**
 * 海浪元素包（独立 .CPE C++ 源码）。
 *
 * 兼容载体：kind = 12 / style = 1（导入式海浪，不进入内置元素库调色板）。
 * 参数：y 海平面、size 浪高、count 浪层数、nearC 近处浪色、farC 远处浪色、
 *       tt 时间秒、speed 拍打频率、phase 相位。
 */
#pragma once

#include <math.h>

#define EL_UID_OCEAN_WAVE "CP_e7eaf88759cedec20ef09ee35f3ae65b_OceanWave9c4T2mQ"

static void elOceanWave(int y, int size, int count, uint16_t nearC, uint16_t farC,
                        float tt, float speed, float phase) {
  int layers = count < 1 ? 1 : (count > 8 ? 8 : count);
  if (size < 10) size = 10;
  if (size > 200) size = 200;
  float beat = tt * speed * 1.35f + phase;
  int amp = (int)(size * 0.26f);
  if (amp < 5) amp = 5;

  for (int wl = layers - 1; wl >= 0; wl--) {
    float wt = layers > 1 ? (float)wl / (float)(layers - 1) : 0.0f;
    uint16_t wc = sceneMix(farC, nearC, wt);
    int base = y + (int)(((float)wl - (layers - 1) * 0.5f) * size * 0.13f);
    float ph = beat + wl * 1.55f;
    float a = (float)amp * (0.55f + 0.45f * (1.0f - wt));
    int prevY = base;

    for (int x = 0; x < SCR_W; x += 2) {
      float u = (float)x / (float)(SCR_W - 1);
      float th = u * 6.2831853f;
      int wy = base + (int)((sinf(th * 3.0f + ph) +
                             sinf(th * 7.0f - ph * 1.35f + wl * 1.7f) * 0.28f +
                             sinf(th * 11.0f + ph * 0.7f - wl * 0.9f) * 0.12f) * a);
      if (wy < 0) wy = 0;
      if (wy > SCR_H - 1) wy = SCR_H - 1;
      if (SCR_H > wy) sceneRect(x, wy, 2, SCR_H - wy, wc);

      uint16_t crest = sceneMix(wc, sceneRGB(245, 250, 255), 0.38f + 0.22f * wt);
      scenePixel(x, wy, crest);
      if (x > 0) sceneLine(x - 2, prevY, x, wy, crest);
      prevY = wy;
    }

    for (int f = 0; f < 8; f++) {
      float fu = fmodf(f * 0.618033f + wl * 0.137f + sinf(beat * 0.17f + f) * 0.02f, 1.0f);
      int fx = (int)(fu * (SCR_W - 1));
      int fy = base + (int)((sinf(fu * 18.849f + ph) +
                             sinf(fu * 43.98f - ph * 1.35f + wl * 1.7f) * 0.28f) * a);
      int lift = 2 + ((f * 7 + wl * 3) % 9);
      scenePixel(fx, fy - lift, sceneRGB(225, 245, 255));
      scenePixel(fx + 1, fy - lift, sceneRGB(210, 238, 255));
    }
  }
}
