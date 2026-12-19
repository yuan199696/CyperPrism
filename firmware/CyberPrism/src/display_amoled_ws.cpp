/**
 * Waveshare ESP32-S3-Touch-AMOLED-2.16 display backend.
 *
 * Uses the proven Arduino_GFX CO5300 QSPI path for panel initialization and
 * pixel transfer. CyberPrism keeps its existing 320x320 TFT_eSprite scene
 * framebuffer and flushes it into the center of the 480x480 panel.
 */

#include "display_amoled.h"
#include "display_scale.h"
#include "../scenes.h"
#include "scenes/scene_gfx.h"
#include "scenes/butterfly_live.h"

#if defined(CO5300_DRIVER) && USE_FRAMEBUFFER && defined(CO5300_WAVESHARE)

#include <Arduino_GFX_Library.h>
#include <Wire.h>
#include <string.h>

#ifndef AMOLED_PANEL_W
  #define AMOLED_PANEL_W 480
#endif
#ifndef AMOLED_PANEL_H
  #define AMOLED_PANEL_H 480
#endif
#ifndef CO5300_PIN_SCLK
  #define CO5300_PIN_SCLK 38
#endif
#ifndef CO5300_PIN_D0
  #define CO5300_PIN_D0 4
#endif
#ifndef CO5300_PIN_D1
  #define CO5300_PIN_D1 5
#endif
#ifndef CO5300_PIN_D2
  #define CO5300_PIN_D2 6
#endif
#ifndef CO5300_PIN_D3
  #define CO5300_PIN_D3 7
#endif
#ifndef CO5300_PIN_CS
  #define CO5300_PIN_CS 12
#endif
#ifndef CO5300_PIN_RST
  #define CO5300_PIN_RST 39
#endif

#define WS_RENDER_W AMOLED_PANEL_W
#define WS_RENDER_H AMOLED_PANEL_H

PsramCanvas nativeFb(AMOLED_PANEL_W, AMOLED_PANEL_H);
PsramCanvas scaledFb(SCR_W, SCR_H);
PsramCanvas *gfxSprite = nullptr;
static PsramCanvas *activeFb = nullptr;
static bool scaleFillActive = false;
static uint16_t *prevBuffer = nullptr;
static bool forceFull = true;

static Arduino_DataBus *wsBus = nullptr;
static Arduino_CO5300 *wsGfx = nullptr;
static bool fbReady = false;
static bool panelReady = false;

static uint8_t madctlForRotation() {
  // Waveshare 面板原厂方向为 0xA0。CO5300 的四个旋转状态依次是：
  // 0xA0 (0°) -> 0x00 (90°) -> 0x60 (180°) -> 0xC0 (270°)。
  // 不能直接照搬普通 SPI 屏的 0°/0x60/0xC0/0x00 表，否则 180° 会变成 90°。
  switch (SCREEN_ROTATION & 3) {
    case 1: return 0x00;
    case 2: return 0x60;
    case 3: return 0xC0;
    default: return 0xA0;
  }
}

bool amoledCreateFramebuffer() {
  if (fbReady) return true;
  if (!nativeFb.begin() || !scaledFb.begin()) {
    Serial.println("[amoled] PSRAM canvas allocation failed");
    return false;
  }
  activeFb = &nativeFb;
  gfxSprite = activeFb;
  fbReady = true;
  sceneSetRenderSize(WS_RENDER_W, WS_RENDER_H);
  // Native scenes write colors in wire-ready (byte-swapped) order so the
  // framebuffer can be handed to QSPI as raw bytes without a CPU swap pass.
  sceneSetWireOrder(true);
  prevBuffer = (uint16_t *)ps_malloc((size_t)WS_RENDER_W * WS_RENDER_H * 2);
  if (!prevBuffer) {
    Serial.println("[amoled] native tile buffer allocation failed");
    return false;
  }
  forceFull = true;
  return true;
}

void amoledSetScaleFill(bool on) {
  scaleFillActive = on;
  if (!fbReady) return;
  activeFb = on ? &scaledFb : &nativeFb;
  gfxSprite = activeFb;
  sceneSetRenderSize(on ? SCR_W : AMOLED_PANEL_W,
                     on ? SCR_H : AMOLED_PANEL_H);
  sceneSetWireOrder(true);
  forceFull = true;
}

bool amoledBegin() {
  if (panelReady) return true;
  Wire.begin(15, 14); // shared I2C: SDA 15 / SCL 14 (not used by this scene)

  wsBus = new Arduino_ESP32QSPI(
      CO5300_PIN_CS, CO5300_PIN_SCLK,
      CO5300_PIN_D0, CO5300_PIN_D1, CO5300_PIN_D2, CO5300_PIN_D3);
  wsGfx = new Arduino_CO5300(
      wsBus, CO5300_PIN_RST, 0, AMOLED_PANEL_W, AMOLED_PANEL_H, 0, 0, 0, 0);

  if (!wsGfx->begin(LCD_DATA_FREQ)) {
    Serial.println("[amoled] CO5300 gfx begin failed");
    return false;
  }
  // Waveshare 2.16 panel default scan direction; apply the configured rotation.
  wsBus->writeC8D8(0x36, madctlForRotation());
  wsGfx->fillScreen(0x0000);
  wsGfx->setBrightness(200);
  panelReady = true;
  Serial.printf("[amoled] Waveshare CO5300 %dx%d QSPI ready (native scenes)\n",
                AMOLED_PANEL_W, AMOLED_PANEL_H);
  return true;
}

void amoledForceFull() {
  forceFull = true;
}

bool amoledActive() { return panelReady; }

void amoledSetInvert(bool invert) {
  if (wsGfx) wsGfx->invertDisplay(invert);
}

void amoledSetBrightness(uint8_t percent) {
  if (!wsGfx) return;
  int v = 20 + (int)percent * 235 / 100;
  if (v < 0) v = 0;
  if (v > 255) v = 255;
  wsGfx->setBrightness((uint8_t)v);
}

static void applyAmoledMask(uint16_t *buf, int ox, int oy, int w, int h,
                            int panelW, int panelH) {
  const uint8_t side = app.maskSide;
  const int percent = app.maskPercent;
  if (!side || percent <= 0) return;
  const int topH = (panelH * percent + 50) / 100;
  const int leftW = (panelW * percent + 50) / 100;
  const bool top = (side == 1 || side == 5);
  const bool bottom = (side == 2 || side == 5);
  const bool left = (side == 3 || side == 5);
  const bool right = (side == 4 || side == 5);
  for (int row = 0; row < h; row++) {
    const int py = oy + row;
    uint16_t *dst = buf + (size_t)row * w;
    if ((top && py < topH) || (bottom && py >= panelH - topH)) {
      memset(dst, 0, (size_t)w * 2);
    } else if (left || right) {
      for (int x = 0; x < w; x++) {
        const int px = ox + x;
        if ((left && px < leftW) || (right && px >= panelW - leftW)) {
          dst[x] = 0;
        }
      }
    }
  }
}

void amoledPresent() {
  if (!panelReady || !fbReady || !wsGfx || !gfxSprite) return;  PsramCanvas *srcCanvas = activeFb ? activeFb : gfxSprite;
  uint16_t *srcFb = srcCanvas->getPointer();
  if (!srcFb) return;
  uint16_t *fb = srcFb;
  if (scaleFillActive) {
    uint16_t *out = nativeFb.getPointer();
    if (!out) return;
    displayScaleNearest(srcFb, SCR_W, SCR_H, out, AMOLED_PANEL_W, AMOLED_PANEL_H);
    fb = out;
  }
  const bool fullFrame = (!prevBuffer || forceFull);
  // Native 480 renders are large; transfer 80x80 tiles through an internal
  // staging buffer. Every tile is sent raw (wire-order) without a byte swap.
  static uint16_t tileBuf[80 * 80];
  const int tileSize = 80;
  for (int ty = 0; ty < WS_RENDER_H; ty += tileSize) {
    for (int tx = 0; tx < WS_RENDER_W; tx += tileSize) {
      const int tw = (tx + tileSize <= WS_RENDER_W) ? tileSize : (WS_RENDER_W - tx);
      const int th = (ty + tileSize <= WS_RENDER_H) ? tileSize : (WS_RENDER_H - ty);
      bool changed = fullFrame;
      if (!changed) {
        for (int row = 0; row < th && !changed; row++) {
          if (memcmp(fb + (uint32_t)(ty + row) * WS_RENDER_W + tx,
                     prevBuffer + (uint32_t)(ty + row) * WS_RENDER_W + tx,
                     (size_t)tw * 2) != 0) {
            changed = true;
          }
        }
      }
      if (!changed) continue;
      for (int row = 0; row < th; row++) {
        memcpy(tileBuf + row * tw,
               fb + (uint32_t)(ty + row) * WS_RENDER_W + tx,
               (size_t)tw * 2);
      }
      applyAmoledMask(tileBuf, tx, ty, tw, th, WS_RENDER_W, WS_RENDER_H);
      wsGfx->startWrite();
      wsGfx->setAddrWindow(tx, ty, tw, th);
      wsBus->writeBytes((uint8_t *)tileBuf, (uint32_t)tw * th * 2);
      wsGfx->endWrite();
      for (int row = 0; row < th; row++) {
        memcpy(prevBuffer + (uint32_t)(ty + row) * WS_RENDER_W + tx,
               fb + (uint32_t)(ty + row) * WS_RENDER_W + tx, (size_t)tw * 2);
      }
    }
  }
  forceFull = false;
}

/* 全屏呼吸蝴蝶：Waveshare 原生 480×480 下按 40 行一条带直接写 QSPI。
   参考工程用条带合成缓冲省去全帧内存；CyberPrism 已有 PSRAM 场景帧缓冲，
   这里复用渲染结果做 12 条带推送（不拷贝、不修改像素），缩放填充 / 遮罩 /
   其他场景仍走 amoledPresent() 的分块刷新路径。 */
bool amoledPresentButterflyStrips() {
  if (!panelReady || !fbReady || !wsGfx || !gfxSprite) return false;
  if (scaleFillActive || app.maskSide != 0) return false;
  if (strcmp(app.type, BFLY_FULLSCENE_UID) != 0) return false;
  PsramCanvas *srcCanvas = activeFb ? activeFb : gfxSprite;
  uint16_t *fb = srcCanvas->getPointer();
  if (!fb) return false;
  const int stripRows = 40;
  for (int y = 0; y < WS_RENDER_H; y += stripRows) {
    int rows = WS_RENDER_H - y;
    if (rows > stripRows) rows = stripRows;
    wsGfx->startWrite();
    wsGfx->setAddrWindow(0, y, WS_RENDER_W, rows);
    wsBus->writeBytes((uint8_t *)(fb + (size_t)y * WS_RENDER_W),
                      (uint32_t)WS_RENDER_W * (uint32_t)rows * 2u);
    wsGfx->endWrite();
  }
  forceFull = false;
  return true;
}

/* Compatibility for code paths that call the ST7796 helper by name. */
void displayS3ForceFull() { amoledForceFull(); }

#endif
