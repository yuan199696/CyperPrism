/**
 * @scene-id: bitmap
 * @scene-uid: SCENE6C51xGadLFrGw9uM
 */
#define SCENE_UID "SCENE6C51xGadLFrGw9uM"

/**
 * 场景：位图（全息文字 / 图案）
 * 1bpp 320×320 帧缓冲 + 扫描线 + 偶发水平撕裂
 *
 * 注意：文字画面是静态的，不再每帧整屏清空重画，否则会明显闪烁。
 * 只在收到新位图 / 亮度变化时整屏画一次，撕裂效果只重画受影响的横条。
 */

#include "../../scenes.h"
#include "../display_s3.h"
#include "scene_gfx.h"
#include <math.h>

static bool gDirty = true;
static uint8_t gDrawnBright = 255;
static uint32_t gLastFullDraw = 0;
// 静态文字场景定期重绘一次，避免首帧/差异推屏偶发未刷新时一直黑屏。
static const uint32_t FULL_REDRAW_MS = 1500;

static uint32_t gLastGlitch = 0;
static bool gGlitchOn = false;
static uint32_t gGlitchUntil = 0;
static int gGlitchY = 0, gGlitchH = 0, gGlitchShift = 0;

static inline bool bitAt(const uint8_t *row, int x) {
  return (row[x >> 3] >> (7 - (x & 7))) & 1;
}

void enterBitmap() {
  gDirty = true;
  gLastFullDraw = 0;
  gGlitchOn = false;
  gLastGlitch = millis();
}

// 把 320x320 的文字位图按最短边等比缩放到屏幕中央，只画 [y0, y1) 行
static void drawTextRows(int y0, int y1, int shift) {
  const int drawSize = SCR_W < SCR_H ? SCR_W : SCR_H;
  const int offsetX = (SCR_W - drawSize) / 2;
  const int offsetY = (SCR_H - drawSize) / 2;
  const int rowBytes = BITMAP_W / 8;
  uint16_t fg = sceneDim(app.fg);

  for (int sy = y0; sy < y1; sy++) {
    int srcY = (sy * BITMAP_H) / drawSize;
    if (srcY >= BITMAP_H) srcY = BITMAP_H - 1;
    const uint8_t *row = &frameBits[srcY * rowBytes];
    int runStart = -1;
    for (int sx = 0; sx <= drawSize; sx++) {
      bool on = false;
      if (sx < drawSize) {
        int srcX = (sx * BITMAP_W) / drawSize;
        if (srcX >= BITMAP_W) srcX = BITMAP_W - 1;
        on = bitAt(row, srcX);
      }
      if (on && runStart < 0) {
        runStart = sx;
      } else if (!on && runStart >= 0) {
        int screenX = offsetX + runStart + shift;
        int w = sx - runStart;
        if (screenX < 0) { w += screenX; screenX = 0; }
        if (screenX + w > SCR_W) w = SCR_W - screenX;
        if (w > 0) sceneRawHLine(screenX, offsetY + sy, w, fg);
        runStart = -1;
      }
    }
  }
}

static void drawScanlines(int y0, int y1) {
  for (int y = y0; y < y1; y += 4) {
    sceneRawHLine(0, y, SCR_W, sceneRGB(0, 10, 12));
  }
}

static void drawVignette() {
  for (int i = 0; i < 18; i++) {
    uint16_t c = sceneMix(app.bg, sceneRGB(0, 0, 0), i / 18.0f);
    sceneRawHLine(0, i, SCR_W, c);
    sceneRawHLine(0, SCR_H - 1 - i, SCR_W, c);
  }
}

static void redrawBand(int y, int h, int shift) {
  if (y < 0) { h += y; y = 0; }
  if (y + h > SCR_H) h = SCR_H - y;
  if (h <= 0) return;
  sceneRawRect(0, y, SCR_W, h, sceneDim(app.bg));
  drawTextRows(y, y + h, shift);
  drawScanlines(y, y + h);
}

void renderBitmap(uint32_t now) {
  const bool refresh = now - gLastFullDraw >= FULL_REDRAW_MS;
  if (gDirty || refresh || gDrawnBright != app.brightness) {
    gDirty = false;
    gDrawnBright = app.brightness;
    gLastFullDraw = now;
    gGlitchOn = false;
    sceneSetBreath(1.0f);
    sceneClear(app.bg);
    drawTextRows(0, SCR_H, 0);
    drawScanlines(0, SCR_H);
    drawVignette();
#if USE_FRAMEBUFFER
    if (refresh) displayS3ForceFull();
#endif
  }

  // 每隔约 2.8 秒来一次短暂的水平撕裂（只重画那一条，不闪整屏）
  if (!gGlitchOn && now - gLastGlitch > 2800) {
    gLastGlitch = now;
    gGlitchOn = true;
    gGlitchUntil = now + 220;
    gGlitchY = sceneRndi(20, BITMAP_H - 50);
    gGlitchH = sceneRndi(6, 26);
    gGlitchShift = sceneRndi(-7, 7);
    redrawBand(gGlitchY, gGlitchH, gGlitchShift);
  } else if (gGlitchOn && now >= gGlitchUntil) {
    redrawBand(gGlitchY, gGlitchH, 0);
    gGlitchOn = false;
  }
}
