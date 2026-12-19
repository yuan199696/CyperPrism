/*
 * 2.16" 480x480 AMOLED (CO5300) —— ESP32-S3 QSPI 帧缓冲推屏
 *
 * 显示模块：H0216F002AMV0（CO5300，480RGBx480，QSPI/MIPI）
 * 本文件只实现 QSPI 显示；触摸 CST9220 暂未接入。
 *
 * QSPI 协议（CO5300/ esp_lcd_co5300）：
 *   - 命令/参数阶段：单线（QSPI-D0）
 *   - 像素数据阶段：四线（D0~D3）
 *   - 命令字 4 字节：02 00 <cmd> 00
 *   - 写像素命令：32 00 2C 00，随后 RGB565 四线数据
 *
 * 与 ST7796 的 display_s3.cpp 一样，场景先画进 PSRAM 精灵，
 * 再按 16x8 瓦片做差异比较，只推发生变化的矩形。
 */

#include "display_amoled.h"
#include "display_scale.h"
#include "../scenes.h"

#if defined(CO5300_DRIVER) && USE_FRAMEBUFFER && !defined(CO5300_WAVESHARE)

#include <driver/spi_master.h>
#include <driver/gpio.h>
#include <math.h>

#ifndef CO5300_PIN_SCLK
  #define CO5300_PIN_SCLK 12
#endif
#ifndef CO5300_PIN_D0
  #define CO5300_PIN_D0 11
#endif
#ifndef CO5300_PIN_D1
  #define CO5300_PIN_D1 13
#endif
#ifndef CO5300_PIN_D2
  #define CO5300_PIN_D2 14
#endif
#ifndef CO5300_PIN_D3
  #define CO5300_PIN_D3 21
#endif
#ifndef CO5300_PIN_CS
  #define CO5300_PIN_CS 10
#endif
#ifndef CO5300_PIN_RST
  #define CO5300_PIN_RST 9
#endif

/* 面板是 480x480；场景逻辑分辨率仍是 SCR_W x SCR_H（默认 320x320），居中显示。 */
#ifndef AMOLED_PANEL_W
  #define AMOLED_PANEL_W 480
#endif
#ifndef AMOLED_PANEL_H
  #define AMOLED_PANEL_H 480
#endif
#ifndef AMOLED_OFFSET_X
  #define AMOLED_OFFSET_X ((AMOLED_PANEL_W - SCR_W) / 2)
#endif
#ifndef AMOLED_OFFSET_Y
  #define AMOLED_OFFSET_Y ((AMOLED_PANEL_H - SCR_H) / 2)
#endif

#define CO5300_HOST SPI2_HOST
#define TILE_W 16
#define TILE_H 8
#define TILES_X (SCR_W / TILE_W)
#define TILES_Y (SCR_H / TILE_H)
#define PANEL_TILES_X ((AMOLED_PANEL_W + TILE_W - 1) / TILE_W)
#define PANEL_TILES_Y ((AMOLED_PANEL_H + TILE_H - 1) / TILE_H)

static spi_device_handle_t panel = nullptr;
TFT_eSprite sceneFb(&tft);
TFT_eSprite *gfxSprite = nullptr;
static bool fbReady = false;
static bool panelReady = false;
static bool forceFull = true;
static uint32_t prevHash[TILES_X * TILES_Y];
static uint32_t prevPanelHash[PANEL_TILES_X * PANEL_TILES_Y];
static uint16_t *scaleFb = nullptr;
static bool scaleFillActive = false;

/* 一条 480x8 行瓦片 = 3840 像素 = 7.5KB，放内部 RAM 足够 */
static uint16_t stage[TILE_H * AMOLED_PANEL_W];
static uint16_t clearStage[TILE_H * AMOLED_PANEL_W];
static bool spiErrorLogged = false;

static void qspiCheck(esp_err_t err, const char *what) {
  if (err != ESP_OK && !spiErrorLogged) {
    Serial.printf("[amoled] %s failed: %s\n", what, esp_err_to_name(err));
    spiErrorLogged = true;
  }
}

/* 命令/参数阶段：QSPI 单线；像素阶段单独用四线。
 * SPI_TRANS_CS_KEEP_ACTIVE 要求调用方先持有总线锁，否则 IDF 会报
 * "polling can't get buslock"；这里每个命令序列显式 acquire/release。 */
static bool qspiLock() {
  if (!panel) return false;
  esp_err_t err = spi_device_acquire_bus(panel, portMAX_DELAY);
  if (err != ESP_OK) {
    qspiCheck(err, "bus acquire");
    return false;
  }
  return true;
}

static void qspiUnlock() {
  if (panel) spi_device_release_bus(panel);
}

static void qspiCmd(uint8_t cmd, const uint8_t *data = nullptr, size_t len = 0) {
  if (!qspiLock()) return;
  uint8_t cmdBuf[4] = {0x02, 0x00, cmd, 0x00};
  spi_transaction_t t = {};
  t.length = 32;
  t.tx_buffer = cmdBuf;
  if (data && len) t.flags |= SPI_TRANS_CS_KEEP_ACTIVE;
  qspiCheck(spi_device_polling_transmit(panel, &t), "command");

  if (data && len) {
    spi_transaction_t d = {};
    d.length = len * 8;
    d.tx_buffer = data;
    qspiCheck(spi_device_polling_transmit(panel, &d), "parameter");
  }
  qspiUnlock();
}

/* 四线写像素；命令字 0x32 是 CO5300/ST77916 的 QSPI 写 GRAM 操作码。 */
static void qspiWriteColor(const uint8_t *data, size_t len) {
  if (!data || !len || !qspiLock()) return;
  uint8_t cmdBuf[4] = {0x32, 0x00, 0x2C, 0x00};
  spi_transaction_t cmd = {};
  cmd.length = 32;
  cmd.tx_buffer = cmdBuf;
  cmd.flags = SPI_TRANS_CS_KEEP_ACTIVE;
  qspiCheck(spi_device_polling_transmit(panel, &cmd), "pixel command");

  while (len) {
    size_t chunk = len > 32768 ? 32768 : len;
    spi_transaction_t t = {};
    t.length = chunk * 8;
    t.tx_buffer = data;
    t.flags = SPI_TRANS_MODE_QIO;
    if (chunk < len) t.flags |= SPI_TRANS_CS_KEEP_ACTIVE;
    qspiCheck(spi_device_polling_transmit(panel, &t), "pixel data");
    data += chunk;
    len -= chunk;
  }
  qspiUnlock();
}

static void setWindow(int x0, int y0, int x1, int y1) {
  uint8_t caset[4] = {(uint8_t)(x0 >> 8), (uint8_t)x0, (uint8_t)(x1 >> 8), (uint8_t)x1};
  uint8_t raset[4] = {(uint8_t)(y0 >> 8), (uint8_t)y0, (uint8_t)(y1 >> 8), (uint8_t)y1};
  qspiCmd(0x2A, caset, sizeof(caset));
  qspiCmd(0x2B, raset, sizeof(raset));
}

static void pushRect(const uint16_t *fb, int stride, int x, int y, int w, int h,
                     int ox, int oy) {
  if (w <= 0 || h <= 0 || w > AMOLED_PANEL_W || h > TILE_H) return;
  for (int row = 0; row < h; row++) {
    memcpy(stage + (size_t)row * w,
           fb + (size_t)(y + row) * stride + x, (size_t)w * 2);
  }
  setWindow(x + ox, y + oy, x + ox + w - 1, y + oy + h - 1);
  qspiWriteColor((const uint8_t *)stage, (size_t)w * h * 2);
}

static uint8_t madctlForConfig() {
  uint8_t madctl = 0;
  switch (SCREEN_ROTATION & 3) {
#if defined(CO5300_WAVESHARE)
    case 0: madctl = 0xA0; break;
#else
    case 0: madctl = 0x00; break;
#endif
    case 1: madctl = 0x60; break;
    case 2: madctl = 0xC0; break;
    default: madctl = 0x00; break;
  }
  /* MIRROR_X 由 scene_gfx 软件完成；这里不再重复镜像。 */
#if !defined(TFT_RGB_ORDER) || (TFT_RGB_ORDER != 1)
  madctl |= 0x08;   // BGR；选择 RGB 时由 TFT_RGB_ORDER=1 去掉该位
#endif
  return madctl;
}

static void panelReset() {
  gpio_set_direction((gpio_num_t)CO5300_PIN_RST, GPIO_MODE_OUTPUT);
  gpio_set_level((gpio_num_t)CO5300_PIN_RST, 0);
  delay(20);
  gpio_set_level((gpio_num_t)CO5300_PIN_RST, 1);
  delay(120);
}

static void panelInit() {
#if defined(CO5300_WAVESHARE)
  /* Waveshare ESP32-S3-Touch-AMOLED-2.16 / CO5300 generic init */
  qspiCmd(0x11, nullptr, 0);
  delay(120);
  qspiCmd(0xFE, (const uint8_t[]){0x00}, 1);
  qspiCmd(0xC4, (const uint8_t[]){0x80}, 1);
  qspiCmd(0x3A, (const uint8_t[]){0x55}, 1);
  qspiCmd(0x53, (const uint8_t[]){0x20}, 1);
  qspiCmd(0x63, (const uint8_t[]){0xFF}, 1);
  qspiCmd(0x29, nullptr, 0);
  uint8_t madctl = madctlForConfig();
  qspiCmd(0x36, &madctl, 1);
  qspiCmd(0x51, (const uint8_t[]){0xD0}, 1);
  qspiCmd(0x58, (const uint8_t[]){0x00}, 1);
#else
  /* H0216F002AMV0 vendor init */
  qspiCmd(0xFE, (const uint8_t[]){0x00}, 1);
  qspiCmd(0xC4, (const uint8_t[]){0x80}, 1);
  qspiCmd(0x3A, (const uint8_t[]){0x55}, 1);
  qspiCmd(0x35, (const uint8_t[]){0x00}, 1);
  qspiCmd(0x53, (const uint8_t[]){0x20}, 1);
  qspiCmd(0x51, (const uint8_t[]){0xFF}, 1);
  qspiCmd(0x63, (const uint8_t[]){0xFF}, 1);
  qspiCmd(0x2A, (const uint8_t[]){0x00, 0x00, 0x01, 0xDF}, 4);
  qspiCmd(0x2B, (const uint8_t[]){0x00, 0x00, 0x01, 0xDF}, 4);
  uint8_t madctl = madctlForConfig();
  qspiCmd(0x36, &madctl, 1);
  qspiCmd(0x11, nullptr, 0);
  delay(120);
#ifdef TFT_INVERSION_ON
  qspiCmd(0x21, nullptr, 0);
#endif
  qspiCmd(0x29, nullptr, 0);
  delay(20);
#endif
}

static void clearPanel() {
  for (int y = 0; y < AMOLED_PANEL_H; y += TILE_H) {
    int h = (y + TILE_H <= AMOLED_PANEL_H) ? TILE_H : (AMOLED_PANEL_H - y);
    setWindow(0, y, AMOLED_PANEL_W - 1, y + h - 1);
    qspiWriteColor((const uint8_t *)clearStage, (size_t)AMOLED_PANEL_W * h * 2);
  }
}

static inline uint32_t hashTile(const uint16_t *fb, int stride, int w, int h,
                                int tx, int ty) {
  const int x = tx * TILE_W;
  const int y = ty * TILE_H;
  int tw = TILE_W;
  int th = TILE_H;
  if (x + tw > w) tw = w - x;
  if (y + th > h) th = h - y;
  uint32_t hsh = 2166136261u;
  for (int row = 0; row < th; row++) {
    const uint16_t *p = fb + (size_t)(y + row) * stride + x;
    if ((tw & 1) == 0) {
      const uint32_t *p32 = (const uint32_t *)p;
      for (int i = 0; i < tw / 2; i++) {
        hsh ^= p32[i];
        hsh *= 16777619u;
      }
    } else {
      for (int i = 0; i < tw; i++) {
        hsh ^= p[i];
        hsh *= 16777619u;
      }
    }
  }
  return hsh;
}

bool amoledCreateFramebuffer() {
  if (fbReady) return true;
  bool ok = false;
  if (psramFound()) {
    sceneFb.setColorDepth(16);
    ok = sceneFb.createSprite(SCR_W, SCR_H) != nullptr;
  }
  if (!ok) {
    sceneFb.setColorDepth(16);
    sceneFb.createSprite(8, 8);
    gfxSprite = &sceneFb;
    return false;
  }
  gfxSprite = &sceneFb;
  fbReady = true;
  if (AMOLED_PANEL_W != SCR_W || AMOLED_PANEL_H != SCR_H) {
    scaleFb = (uint16_t *)ps_malloc((size_t)AMOLED_PANEL_W * AMOLED_PANEL_H * 2);
    if (!scaleFb) {
      Serial.println("[amoled] scale output allocation failed");
    }
  }
  forceFull = true;
  if (scaleFillActive) amoledSetScaleFill(true);
  return true;
}

void amoledSetScaleFill(bool on) {
  if (on && !scaleFb) return;
  if (on == scaleFillActive) return;
  scaleFillActive = on;
  forceFull = true;
  if (panelReady) clearPanel();
}

bool amoledBegin() {
  if (panelReady) return true;

  spi_bus_config_t buscfg = {};
  buscfg.sclk_io_num = CO5300_PIN_SCLK;
  buscfg.mosi_io_num = CO5300_PIN_D0;
  buscfg.miso_io_num = CO5300_PIN_D1;
  buscfg.quadwp_io_num = CO5300_PIN_D2;
  buscfg.quadhd_io_num = CO5300_PIN_D3;
  buscfg.max_transfer_sz = 32768;
  buscfg.flags = SPICOMMON_BUSFLAG_MASTER | SPICOMMON_BUSFLAG_QUAD;
  esp_err_t err = spi_bus_initialize(CO5300_HOST, &buscfg, SPI_DMA_CH_AUTO);
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[amoled] spi bus err=%d\n", err);
    return false;
  }

  spi_device_interface_config_t devcfg = {};
  devcfg.clock_speed_hz = LCD_DATA_FREQ;
  devcfg.mode = 0;
  devcfg.spics_io_num = CO5300_PIN_CS;
  devcfg.queue_size = 2;
  /* QIO 多线传输必须使用半双工，否则 IDF 会拒绝 SPI_TRANS_MODE_QIO。 */
  devcfg.flags = SPI_DEVICE_HALFDUPLEX;
  err = spi_bus_add_device(CO5300_HOST, &devcfg, &panel);
  if (err != ESP_OK) {
    Serial.printf("[amoled] spi dev err=%d\n", err);
    return false;
  }

  panelReset();
  panelInit();
  clearPanel();
  for (int i = 0; i < TILES_X * TILES_Y; i++) prevHash[i] = 0;
  forceFull = true;
  panelReady = true;
  Serial.printf("[amoled] CO5300 %dx%d QSPI @%dMHz\n", SCR_W, SCR_H, LCD_DATA_FREQ / 1000000);
  return true;
}

void amoledForceFull() { forceFull = true; }

/* 兼容全息文字等场景里直接调用的旧接口 */
void displayS3ForceFull() { amoledForceFull(); }

bool amoledActive() { return panelReady; }

void amoledSetInvert(bool invert) {
  if (!panelReady) return;
  qspiCmd(invert ? 0x21 : 0x20, nullptr, 0);
}

void amoledSetBrightness(uint8_t percent) {
  if (!panelReady) return;
  int v = 20 + (int)percent * 235 / 100;
  if (v < 0) v = 0;
  if (v > 255) v = 255;
  uint8_t level = (uint8_t)v;
  qspiCmd(0x51, &level, 1);
}

static void presentFramebuffer(const uint16_t *fb, int stride, int w, int h,
                               int ox, int oy, uint32_t *prev,
                               int cols, int rows) {
  if (!fb) return;

  if (forceFull) {
    for (int y = 0; y < h; y += TILE_H) {
      int th = (y + TILE_H <= h) ? TILE_H : (h - y);
      pushRect(fb, stride, 0, y, w, th, ox, oy);
    }
    for (int ty = 0; ty < rows; ty++) {
      for (int tx = 0; tx < cols; tx++) {
        prev[ty * cols + tx] = hashTile(fb, stride, w, h, tx, ty);
      }
    }
    forceFull = false;
    return;
  }

  static uint8_t changed[PANEL_TILES_X * PANEL_TILES_Y];
  int changedCount = 0;
  for (int ty = 0; ty < rows; ty++) {
    for (int tx = 0; tx < cols; tx++) {
      uint32_t hsh = hashTile(fb, stride, w, h, tx, ty);
      int idx = ty * cols + tx;
      bool diff = (hsh != prev[idx]);
      prev[idx] = hsh;
      changed[idx] = diff ? 1 : 0;
      if (diff) changedCount++;
    }
  }
  if (!changedCount) return;

  for (int ty = 0; ty < rows; ty++) {
    int tx = 0;
    while (tx < cols) {
      if (!changed[ty * cols + tx]) { tx++; continue; }
      int start = tx;
      while (tx < cols && changed[ty * cols + tx]) tx++;
      int x = start * TILE_W;
      int cw = (tx - start) * TILE_W;
      if (x + cw > w) cw = w - x;
      int y = ty * TILE_H;
      int th = (y + TILE_H <= h) ? TILE_H : (h - y);
      pushRect(fb, stride, x, y, cw, th, ox, oy);
    }
  }
}

void amoledPresent() {
  if (!panelReady || !fbReady) return;
  const uint16_t *src = (const uint16_t *)sceneFb.getPointer();
  if (!src) return;

  if (scaleFillActive && scaleFb) {
    displayScaleNearest(src, SCR_W, SCR_H, scaleFb,
                        AMOLED_PANEL_W, AMOLED_PANEL_H);
    presentFramebuffer(scaleFb, AMOLED_PANEL_W, AMOLED_PANEL_W, AMOLED_PANEL_H,
                       0, 0, prevPanelHash, PANEL_TILES_X, PANEL_TILES_Y);
  } else {
    presentFramebuffer(src, SCR_W, SCR_W, SCR_H,
                       AMOLED_OFFSET_X, AMOLED_OFFSET_Y,
                       prevHash, TILES_X, TILES_Y);
  }
}

#endif
