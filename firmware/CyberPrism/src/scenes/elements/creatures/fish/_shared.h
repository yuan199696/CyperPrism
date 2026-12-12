/**
 * 元素库共享绘制工具（固件侧）。
 * 每种鱼 / 元素各自一个文件，只在这里复用最基础的笔刷。
 */
#pragma once

#include "../../../scene_gfx.h"
#include <math.h>
#include <stdint.h>

static inline float elClamp01(float v) {
  if (v < 0.0f) return 0.0f;
  if (v > 1.0f) return 1.0f;
  return v;
}

static inline int elAtIdx(float u, int n) {
  int i = (int)(u * n + 0.5f);
  if (i < 0) i = 0;
  if (i > n) i = n;
  return i;
}

/* 椭圆填充：TFT_eSPI 的 fillEllipse 要求 rx、ry ≥ 2，太细的椭圆退化成矩形 */
static void elEllipse(float x, float y, float rx, float ry, uint16_t c) {
  int ix = (int)(x + 0.5f);
  int iy = (int)(y + 0.5f);
  int irx = (int)(rx + 0.5f);
  int iry = (int)(ry + 0.5f);
  if (irx < 1 || iry < 1) return;
  if (irx >= 2 && iry >= 2) {
    sceneEllipse(ix, iy, irx, iry, c);
  } else {
    sceneRect(ix - irx, iy - iry, irx * 2 + 1, iry * 2 + 1, c);
  }
}

/* 带深色描边的三角形：先画外圈描边色，再画内缩 0.68 的填充 */
static void elFinTri(float x1, float y1, float x2, float y2, float x3, float y3,
                     uint16_t fill, uint16_t outline) {
  sceneTri((int)x1, (int)y1, (int)x2, (int)y2, (int)x3, (int)y3, outline);
  float cx = (x1 + x2 + x3) / 3.0f;
  float cy = (y1 + y2 + y3) / 3.0f;
  const float k = 0.68f;
  sceneTri((int)(cx + (x1 - cx) * k), (int)(cy + (y1 - cy) * k),
           (int)(cx + (x2 - cx) * k), (int)(cy + (y2 - cy) * k),
           (int)(cx + (x3 - cx) * k), (int)(cy + (y3 - cy) * k), fill);
}

static void elAquariumEye(float x, float y, float s, uint16_t white, uint16_t ink) {
  int r = (int)(s * 0.32f + 0.5f);
  if (r < 1) r = 1;
  sceneCircle((int)x, (int)y, r, sceneRGB(250, 252, 255));
  sceneCircle((int)x, (int)y, (r >= 3) ? 2 : 1, ink);
  scenePixel((int)x + 1, (int)y - 1, white);
}
