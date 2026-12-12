/**
 * 我的手绘元素 — 由 CyberPrism 元素工坊生成的手绘元素。
 * 由受限矢量 AST 自动生成，不依赖外部位图。
 */
#pragma once

#include <math.h>

#define EL_UID_STUDIO_779F5788 "CP_2823462654e05c6b9f08062022c67f24_EFVIUII59U3ZJBk2"

static const int16_t STUDIO_779F5788_P0[] = { 92, 106, 78, 116, 76, 125, 80, 133, 93, 137, 117, 135, 122, 125, 120, 113, 113, 107, 95, 106 };
static const int16_t STUDIO_779F5788_P1[] = { 126, 123, 132, 115, 149, 114, 183, 124, 186, 131, 185, 135, 178, 140, 167, 143, 156, 143, 130, 134, 126, 130, 126, 127 };
static const int16_t STUDIO_779F5788_P2[] = { 182, 140, 198, 153 };
static const int16_t STUDIO_779F5788_P3[] = { 193, 140, 214, 130 };

#define TL_779F5788_COUNT 2
static const float TL_779F5788_T[] = { 0.0000, 1.0000 };
static const float TL_779F5788_X[] = { 5.00, 10.00 };
static const float TL_779F5788_Y[] = { 3.00, -6.00 };
static const float TL_779F5788_SCALE[] = { 1.0000, 0.8000 };
static const float TL_779F5788_ROT[] = { 0.00, -2.00 };
static const float TL_779F5788_OPACITY[] = { 1.0000, 1.0000 };
static const uint8_t TL_779F5788_EASE[] = { 0, 3 };

static float TL_779F5788_ease(float t, uint8_t mode) {
  t = t < 0 ? 0 : (t > 1 ? 1 : t);
  if (mode == 1) return t * t;
  if (mode == 2) return t * (2.0f - t);
  if (mode == 3) return t < 0.5f ? 2.0f * t * t : -1.0f + (4.0f - 2.0f * t) * t;
  return t;
}
static void TL_779F5788_at(float time, float &tx, float &ty, float &ts, float &tr, float &to) {
  float dur = 4.000f;
  float cycle = fmodf(time, dur);
  if (cycle < 0) cycle += dur;
  float u = cycle / dur;
  if (u < 0) u = 0;
  if (u > 1) u = 1;
  int k = 0;
  for (int i = 1; i < TL_779F5788_COUNT; i++) if (u >= TL_779F5788_T[i]) k = i;
  int n = (k + 1 < TL_779F5788_COUNT) ? k + 1 : k;
  float span = TL_779F5788_T[n] - TL_779F5788_T[k];
  float f = span > 0.0001f ? (u - TL_779F5788_T[k]) / span : 0.0f;
  f = TL_779F5788_ease(f, TL_779F5788_EASE[n]);
  tx = TL_779F5788_X[k] + (TL_779F5788_X[n] - TL_779F5788_X[k]) * f;
  ty = TL_779F5788_Y[k] + (TL_779F5788_Y[n] - TL_779F5788_Y[k]) * f;
  ts = TL_779F5788_SCALE[k] + (TL_779F5788_SCALE[n] - TL_779F5788_SCALE[k]) * f;
  tr = TL_779F5788_ROT[k] + (TL_779F5788_ROT[n] - TL_779F5788_ROT[k]) * f;
  to = TL_779F5788_OPACITY[k] + (TL_779F5788_OPACITY[n] - TL_779F5788_OPACITY[k]) * f;
}

static void elStudio779f5788(int x, int y, int size, float tt, float speed, float phase) {
  if (size < 10) size = 10;
  if (size > 160) size = 160;
  float scale = (float)size / 44.0f;
  float time = tt * speed + phase;
  float pulse = 1.0f, rot = 0.0f, ox = 0.0f, oy = 0.0f;
  oy = sinf(time) * 5.000f;
  float tlX = 0, tlY = 0, tlScale = 1, tlRot = 0, tlOpacity = 1;
  TL_779F5788_at(time, tlX, tlY, tlScale, tlRot, tlOpacity);
  float renderScale = scale * pulse * tlScale;
  float renderRot = rot + tlRot * 0.0174533f;
  float cosR = cosf(renderRot), sinR = sinf(renderRot);
  auto tx = [&](int px, int py, int &outX, int &outY) {
    float lx = (px - 160) * renderScale;
    float ly = (py - 160) * renderScale;
    outX = x + (int)(lx * cosR - ly * sinR + ox * scale + tlX);
    outY = y + (int)(lx * sinR + ly * cosR + oy * scale + tlY);
  };
  // 图层 1
  {
    const float lOpacity = 1.000f * tlOpacity;
    uint16_t strokeC = sceneRGB(38, 247, 255);
    if (lOpacity < 0.999f) strokeC = sceneMix(strokeC, sceneRGB(0, 0, 0), 1.0f - lOpacity);
    for (int i = 1; i < 10; i++) {
      int ax, ay, bx, by; tx(STUDIO_779F5788_P0[(i - 1) * 2], STUDIO_779F5788_P0[(i - 1) * 2 + 1], ax, ay); tx(STUDIO_779F5788_P0[i * 2], STUDIO_779F5788_P0[i * 2 + 1], bx, by);
      for (int w = 0; w < 3; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);
    }
  }
  // 图层 2
  {
    const float lOpacity = 1.000f * tlOpacity;
    uint16_t strokeC = sceneRGB(255, 80, 36);
    if (lOpacity < 0.999f) strokeC = sceneMix(strokeC, sceneRGB(0, 0, 0), 1.0f - lOpacity);
    for (int i = 1; i < 12; i++) {
      int ax, ay, bx, by; tx(STUDIO_779F5788_P1[(i - 1) * 2], STUDIO_779F5788_P1[(i - 1) * 2 + 1], ax, ay); tx(STUDIO_779F5788_P1[i * 2], STUDIO_779F5788_P1[i * 2 + 1], bx, by);
      for (int w = 0; w < 3; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);
    }
  }
  // 图层 3
  {
    const float lOpacity = 1.000f * tlOpacity;
    uint16_t strokeC = sceneRGB(0, 64, 255);
    if (lOpacity < 0.999f) strokeC = sceneMix(strokeC, sceneRGB(0, 0, 0), 1.0f - lOpacity);
    for (int i = 1; i < 2; i++) {
      int ax, ay, bx, by; tx(STUDIO_779F5788_P2[(i - 1) * 2], STUDIO_779F5788_P2[(i - 1) * 2 + 1], ax, ay); tx(STUDIO_779F5788_P2[i * 2], STUDIO_779F5788_P2[i * 2 + 1], bx, by);
      for (int w = 0; w < 3; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);
    }
  }
  // 图层 4
  {
    const float lOpacity = 1.000f * tlOpacity;
    uint16_t strokeC = sceneRGB(0, 64, 255);
    if (lOpacity < 0.999f) strokeC = sceneMix(strokeC, sceneRGB(0, 0, 0), 1.0f - lOpacity);
    for (int i = 1; i < 2; i++) {
      int ax, ay, bx, by; tx(STUDIO_779F5788_P3[(i - 1) * 2], STUDIO_779F5788_P3[(i - 1) * 2 + 1], ax, ay); tx(STUDIO_779F5788_P3[i * 2], STUDIO_779F5788_P3[i * 2 + 1], bx, by);
      for (int w = 0; w < 3; w++) sceneLine(ax, ay + w, bx, by + w, strokeC);
    }
  }
}
