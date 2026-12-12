#include "scene_gfx.h"

float gBreath = 1.0f;

static uint32_t gSeed = 0x9E3779B9u;

static uint16_t rgb(uint8_t r, uint8_t g, uint8_t b) {
  return tft.color565(r, g, b);
}

uint16_t sceneRGB(uint8_t r, uint8_t g, uint8_t b) { return rgb(r, g, b); }

/* 帧缓冲模式下所有场景图元画进 PSRAM 精灵，再按行差异推屏 */
#if USE_FRAMEBUFFER
  #define GFX (*gfxSprite)
#else
  #define GFX tft
#endif

uint16_t sceneMix(uint16_t a, uint16_t b, float t) {
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  int ar = (a >> 11) & 0x1F, ag = (a >> 5) & 0x3F, ab = a & 0x1F;
  int br = (b >> 11) & 0x1F, bg = (b >> 5) & 0x3F, bb = b & 0x1F;
  int r = ar + (int)((br - ar) * t);
  int g = ag + (int)((bg - ag) * t);
  int bl = ab + (int)((bb - ab) * t);
  return (uint16_t)((r << 11) | (g << 5) | bl);
}

uint16_t sceneDim(uint16_t c) {
  float f = (app.brightness / 100.0f) * gBreath;
  if (f >= 0.999f) return c;
  if (f <= 0.01f) return 0;
  uint16_t r = (uint16_t)(((c >> 11) & 0x1F) * f);
  uint16_t g = (uint16_t)(((c >> 5) & 0x3F) * f);
  uint16_t b = (uint16_t)((c & 0x1F) * f);
  return (uint16_t)((r << 11) | (g << 5) | b);
}

static inline int mx(int x) {
#if MIRROR_X
  return SCR_W - 1 - x;
#else
  return x;
#endif
}

void sceneRect(int x, int y, int w, int h, uint16_t c) {
  if (w <= 0 || h <= 0) return;
#if MIRROR_X
  x = SCR_W - x - w;
#endif
  GFX.fillRect(x, y, w, h, sceneDim(c));
}

void scenePixel(int x, int y, uint16_t c) {
  if (x < 0 || y < 0 || x >= SCR_W || y >= SCR_H) return;
  GFX.drawPixel(mx(x), y, sceneDim(c));
}

void sceneCircle(int x, int y, int r, uint16_t c) {
  if (r <= 0) return;
  GFX.fillCircle(mx(x), y, r, sceneDim(c));
}

void sceneRing(int x, int y, int r, uint16_t c) {
  if (r <= 0) return;
  GFX.drawCircle(mx(x), y, r, sceneDim(c));
}

#if defined(ARDUINO_ARCH_ESP8266) || defined(ARDUINO_ARCH_ESP32)
  #include <pgmspace.h>
  #define SCENE_PGM_READ_WORD(p) pgm_read_word(p)
  #define SCENE_PGM_READ_BYTE(p) pgm_read_byte(p)
#else
  #define SCENE_PGM_READ_WORD(p) (*(p))
  #define SCENE_PGM_READ_BYTE(p) (*(p))
#endif

void sceneBitmap(int x, int y, int w, int h, const uint16_t* data, const uint8_t* mask) {
  if (!data || w <= 0 || h <= 0) return;
#if USE_FRAMEBUFFER
  /* S3 PSRAM 帧缓冲：直接写 16bpp Sprite，避免 10 万次 drawPixel。 */
  uint16_t* framebuf = (uint16_t*)gfxSprite->getPointer();
  if (!framebuf) return;
  const int stride = gfxSprite->width();
  const float dimFactor = (app.brightness / 100.0f) * gBreath;
  const bool needDim = dimFactor < 0.999f;
#if MIRROR_X
  /* 全屏 + 镜像：先按行反序写，透明区只扫描掩码。 */
  if (!needDim && x == 0 && y == 0 && w == SCR_W && h == SCR_H && stride == SCR_W) {
    if (!mask) {
      for (int row = 0; row < h; row++) {
        const uint16_t* src = data + (uint32_t)row * w;
        uint16_t* dst = framebuf + (uint32_t)row * stride;
        for (int col = 0; col < w; col++) dst[col] = SCENE_PGM_READ_WORD(src + (w - 1 - col));
      }
      return;
    }
    const int maskStride = (w + 7) >> 3;
    for (int row = 0; row < h; row++) {
      const uint8_t* mrow = mask + (uint32_t)row * maskStride;
      const uint16_t* src = data + (uint32_t)row * w;
      uint16_t* dst = framebuf + (uint32_t)row * stride;
      int col = 0;
      while (col < w) {
        while (col < w && !(SCENE_PGM_READ_BYTE(mrow + (col >> 3)) & (0x80u >> (col & 7)))) col++;
        int start = col;
        while (col < w && (SCENE_PGM_READ_BYTE(mrow + (col >> 3)) & (0x80u >> (col & 7)))) col++;
        int len = col - start;
        int dstStart = SCR_W - col;
        for (int i = 0; i < len; i++) {
          dst[dstStart + i] = SCENE_PGM_READ_WORD(src + start + len - 1 - i);
        }
      }
    }
    return;
  }
#else
  /* 全屏、无透明、无压暗时整块拷贝，PSRAM 顺序写最快。 */
  if (!mask && !needDim && x == 0 && y == 0 && w == SCR_W && h == SCR_H && stride == SCR_W) {
    memcpy(framebuf, data, (size_t)w * (size_t)h * sizeof(uint16_t));
    return;
  }
  /* 全屏 + 1bpp 透明：按不透明行段整块拷贝，仅扫描掩码。 */
  if (mask && !needDim && x == 0 && y == 0 && w == SCR_W && h == SCR_H && stride == SCR_W) {
    const int maskStride = (w + 7) >> 3;
    for (int row = 0; row < h; row++) {
      const uint8_t* mrow = mask + (uint32_t)row * maskStride;
      const uint16_t* src = data + (uint32_t)row * w;
      uint16_t* dst = framebuf + (uint32_t)row * stride;
      int col = 0;
      while (col < w) {
        while (col < w && !(SCENE_PGM_READ_BYTE(mrow + (col >> 3)) & (0x80u >> (col & 7)))) col++;
        int start = col;
        while (col < w && (SCENE_PGM_READ_BYTE(mrow + (col >> 3)) & (0x80u >> (col & 7)))) col++;
        if (col > start) memcpy(dst + start, src + start, (size_t)(col - start) * sizeof(uint16_t));
      }
    }
    return;
  }
#endif
  for (int row = 0; row < h; row++) {
    int py = y + row;
    if (py < 0 || py >= SCR_H) continue;
    uint16_t* dst = framebuf + py * stride;
    for (int col = 0; col < w; col++) {
      int px = x + col;
      if (px < 0 || px >= SCR_W) continue;
      uint32_t index = (uint32_t)row * (uint32_t)w + (uint32_t)col;
      if (mask && !(SCENE_PGM_READ_BYTE(mask + (index >> 3)) & (0x80u >> (index & 7)))) continue;
      uint16_t color = SCENE_PGM_READ_WORD(data + index);
      if (needDim) color = sceneDim(color);
#if MIRROR_X
      px = SCR_W - 1 - px;
#endif
      dst[px] = color;
    }
  }
#else
  for (int row = 0; row < h; row++) {
    int py = y + row;
    if (py < 0 || py >= SCR_H) continue;
    for (int col = 0; col < w; col++) {
      int px = x + col;
      if (px < 0 || px >= SCR_W) continue;
      uint32_t index = (uint32_t)row * (uint32_t)w + (uint32_t)col;
      if (mask && !(SCENE_PGM_READ_BYTE(mask + (index >> 3)) & (0x80u >> (index & 7)))) continue;
      scenePixel(px, py, SCENE_PGM_READ_WORD(data + index));
    }
  }
#endif
}

static inline uint16_t sceneRGB332(uint8_t idx) {
  uint16_t r = (idx >> 5) & 0x07;
  uint16_t g = (idx >> 2) & 0x07;
  uint16_t b = idx & 0x03;
  uint16_t r5 = (r << 2) | (r >> 1);
  uint16_t g6 = (g << 3) | g;
  uint16_t b5 = (b << 3) | (b << 1) | (b >> 1);
  return (uint16_t)((r5 << 11) | (g6 << 5) | b5);
}

void sceneBitmap332(int x, int y, int w, int h, const uint8_t* data, const uint8_t* mask) {
  if (!data || w <= 0 || h <= 0) return;
#if USE_FRAMEBUFFER
  uint16_t* framebuf = (uint16_t*)gfxSprite->getPointer();
  if (!framebuf) return;
  const int stride = gfxSprite->width();
  const float dimFactor = (app.brightness / 100.0f) * gBreath;
  const bool needDim = dimFactor < 0.999f;
  for (int row = 0; row < h; row++) {
    int py = y + row;
    if (py < 0 || py >= SCR_H) continue;
    uint16_t* dst = framebuf + py * stride;
    for (int col = 0; col < w; col++) {
      int px = x + col;
      if (px < 0 || px >= SCR_W) continue;
      uint32_t index = (uint32_t)row * (uint32_t)w + (uint32_t)col;
      if (mask && !(SCENE_PGM_READ_BYTE(mask + (index >> 3)) & (0x80u >> (index & 7)))) continue;
      uint16_t color = sceneRGB332(SCENE_PGM_READ_BYTE(data + index));
      if (needDim) color = sceneDim(color);
#if MIRROR_X
      px = SCR_W - 1 - px;
#endif
      dst[px] = color;
    }
  }
#else
  for (int row = 0; row < h; row++) {
    int py = y + row;
    if (py < 0 || py >= SCR_H) continue;
    for (int col = 0; col < w; col++) {
      int px = x + col;
      if (px < 0 || px >= SCR_W) continue;
      uint32_t index = (uint32_t)row * (uint32_t)w + (uint32_t)col;
      if (mask && !(SCENE_PGM_READ_BYTE(mask + (index >> 3)) & (0x80u >> (index & 7)))) continue;
      scenePixel(px, py, sceneRGB332(SCENE_PGM_READ_BYTE(data + index)));
    }
  }
#endif
}

void sceneTri(int x1, int y1, int x2, int y2, int x3, int y3, uint16_t c) {
  GFX.fillTriangle(mx(x1), y1, mx(x2), y2, mx(x3), y3, sceneDim(c));
}

void sceneEllipse(int x, int y, int rx, int ry, uint16_t c) {
  if (rx <= 0 || ry <= 0) return;
  GFX.fillEllipse(mx(x), y, rx, ry, sceneDim(c));
}

void sceneLine(int x1, int y1, int x2, int y2, uint16_t c) {
  GFX.drawLine(mx(x1), y1, mx(x2), y2, sceneDim(c));
}

void sceneClear(uint16_t c) {
  // 只清 320×320 的可见区域：ST7796 的 GRAM 是 480 行，fillScreen 会多刷 50%
  GFX.fillRect(0, 0, SCR_W, SCR_H, sceneDim(c));
}

/* 临时把绘制裁剪到一块矩形（逻辑坐标，内部处理镜像）。
   返回 false 表示矩形无效或当前面板带 GRAM 偏移、无法安全裁剪。
   调用成功后必须配对调用 sceneUnclip()。 */
bool sceneClip(int x, int y, int w, int h) {
  if (w <= 0 || h <= 0) return false;
  if (x < 0) { w += x; x = 0; }
  if (y < 0) { h += y; y = 0; }
  if (x + w > SCR_W) w = SCR_W - x;
  if (y + h > SCR_H) h = SCR_H - y;
  if (w < 1 || h < 1) return false;
#if TFT_Y_OFFSET > 0
  (void)x; (void)y;
  return false;   // 有纵向偏移时绘制坐标经过 datum，裁剪会错位，交给调用方降级处理
#else
#if MIRROR_X
  x = SCR_W - x - w;
#endif
  GFX.setViewport(x, y, w, h, false);
  return true;
#endif
}

void sceneUnclip() {
#if TFT_Y_OFFSET > 0
  GFX.setViewport(0, TFT_Y_OFFSET, SCR_W, SCR_H);
#else
  GFX.resetViewport();
#endif
}

uint32_t sceneRnd32() {
  gSeed ^= gSeed << 13;
  gSeed ^= gSeed >> 17;
  gSeed ^= gSeed << 5;
  return gSeed;
}

float sceneRndf() { return (sceneRnd32() & 0xFFFF) / 65535.0f; }

int sceneRndi(int lo, int hi) {
  return lo + (int)(sceneRnd32() % (uint32_t)(hi - lo + 1));
}

void sceneSeedRandom() {
  gSeed = 0x9E3779B9u ^ (uint32_t)micros();
}

void sceneSetBreath(float b) { gBreath = b; }

/* 不做镜像的绘制：位图场景的坐标已由浏览器按棱镜方向镜像过 */
void sceneRawHLine(int x, int y, int w, uint16_t c) {
  if (w <= 0) return;
  if (x < 0) { w += x; x = 0; }
  if (x + w > SCR_W) w = SCR_W - x;
  if (w <= 0) return;
  GFX.drawFastHLine(x, y, w, sceneDim(c));
}

void sceneRawRect(int x, int y, int w, int h, uint16_t c) {
  if (w <= 0 || h <= 0) return;
  GFX.fillRect(x, y, w, h, sceneDim(c));
}