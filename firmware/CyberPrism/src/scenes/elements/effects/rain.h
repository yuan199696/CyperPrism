/** 特效 · 数据雨（数据雨场景下坠数据块方案，固件元素包）。 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：effects&jT43vNiRY5ZfyxF7 */
#define EL_UID_RAIN "effects&jT43vNiRY5ZfyxF7"
#include "../../scene_gfx.h"
#include <math.h>

static inline float elRainFract(float v) { return v - floorf(v); }

static void elRain(int x, int y, int size, uint16_t c,
                   float tt, float speed, float phase, int count) {
  int cols = count < 1 ? 1 : count;
  if (cols > 20) cols = 20;
  int colW = SCR_W / cols;
  int blockW = size / 2;
  if (blockW < 3) blockW = 3;
  if (blockW > 7) blockW = 7;
  int maxLen = size / 2;
  if (maxLen < 3) maxLen = 3;
  if (maxLen > 11) maxLen = 11;
  int offset = (int)((x - SCR_W / 2) * 0.16f);

  uint16_t grid = sceneMix(c, sceneRGB(0, 0, 0), 0.9f);
  for (int gx = 0; gx < SCR_W; gx += 32) sceneRect(gx, 0, 1, SCR_H, grid);
  for (int gy = 0; gy < SCR_H; gy += 32) sceneRect(0, gy, SCR_W, 1, grid);

  for (int i = 0; i < cols; i++) {
    float h1 = elRainFract(sinf(i * 12.9898f + 78.233f) * 43758.5453f);
    float h2 = elRainFract(sinf(i * 4.1414f + 21.7f) * 43758.5453f);
    int len = 3 + (int)(h1 * (maxLen - 2));
    float total = SCR_H + len * 9.0f;
    float spd = 45.0f + h2 * 110.0f;
    int headY = (int)(fmodf(tt * spd * speed + phase * 0.0f, total)) - len * 9;
    int bx = i * colW + (colW - blockW) / 2 + offset;
    bx %= SCR_W;
    if (bx < 0) bx += SCR_W;
    for (int s = 0; s < len; s++) {
      int by = headY - s * 9;
      if (by < -8 || by > SCR_H) continue;
      uint16_t dc;
      if (s == 0) dc = sceneRGB(235, 255, 250);
      else if (s < 3) dc = c;
      else dc = sceneMix(c, sceneRGB(0, 18, 14), 0.55f + (s / (float)len) * 0.35f);
      sceneRect(bx, by, blockW, 6, dc);
    }
  }

  float tear = fmodf(tt * 0.37f, 3.0f);
  if (tear < 0.12f) {
    int ty = 40 + (int)fmodf(tt * 240.0f, 240.0f);
    sceneRect(0, ty, SCR_W, 3, sceneMix(c, sceneRGB(255, 255, 255), 0.55f));
  }
  (void)y;
}
