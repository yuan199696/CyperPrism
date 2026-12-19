/**
 * ESP32-S3 显示加速：PSRAM 帧缓冲 + ESP-IDF SPI Master/DMA 差异推屏
 *
 * 背景：
 *   - TFT_eSPI 2.5.44 在 ESP32-S3 上调用 initDMA() 后，普通 SPI 写会失效；
 *   - 这块 ST7796 面板在 80MHz 下不稳定，40MHz 是可靠上限；
 *   - 40MHz 下整帧 320×320×16bpp 需要约 45ms，整帧重绘会闪烁。
 *
 * 方案：
 *   1. 场景画进 PSRAM 里的 320×320 帧缓冲（TFT_eSprite，纯内存操作）；
 *   2. 每帧按 16×8 的瓦片做哈希，只把变化的瓦片区域用 IDF SPI + DMA 推给屏幕；
 *   3. 同一行的连续变化瓦片合并成一条矩形；推屏前先把非连续的行拷贝到内部
 *      暂存区，一次 DMA 发完，避免每个像素行一次 SPI 传输的开销；
 *   4. 静态背景（渐变、光柱、沙床等）只在第一帧发送。
 */

#include "display_s3.h"
#include "display_scale.h"
#include "scenes/scene_gfx.h"

#if USE_FRAMEBUFFER && !defined(CO5300_DRIVER)

#include <driver/spi_master.h>
#include <driver/gpio.h>
#include <math.h>

#define LCD_HOST SPI2_HOST
#define LCD_PIN_SCLK TFT_SCLK
#define LCD_PIN_MOSI TFT_MOSI
#define LCD_PIN_CS   TFT_CS
#define LCD_PIN_DC   TFT_DC

#define TILE_W 16
#define TILE_H 8
#define TILES_X (SCR_W / TILE_W)
#define TILES_Y (SCR_H / TILE_H)

static spi_device_handle_t lcd = nullptr;
TFT_eSprite sceneFb(&tft);
TFT_eSprite scaleSource(&tft);
TFT_eSprite *gfxSprite = nullptr;
static bool fbReady = false;
static bool spiReady = false;
static bool scaleSourceReady = false;
static bool scaleFillActive = false;
static bool forceFull = true;
static uint32_t prevHash[TILES_X * TILES_Y];

/* 推屏暂存区：把一行矩形拼成连续数据后一次发出（最大 320×8×2 = 5KB） */
#define STAGE_PIXELS (TILE_H * SCR_W)
static uint16_t stage[STAGE_PIXELS];

/* ------------------------------- 底层 SPI ------------------------------- */

static void lcdCmd(uint8_t cmd) {
  gpio_set_level((gpio_num_t)LCD_PIN_DC, 0);
  gpio_set_level((gpio_num_t)LCD_PIN_CS, 0);
  spi_transaction_t t = {};
  t.length = 8;
  t.tx_buffer = &cmd;
  spi_device_polling_transmit(lcd, &t);
  gpio_set_level((gpio_num_t)LCD_PIN_CS, 1);
}

static void lcdData(const uint8_t *data, size_t len) {
  if (!len) return;
  gpio_set_level((gpio_num_t)LCD_PIN_DC, 1);
  gpio_set_level((gpio_num_t)LCD_PIN_CS, 0);
  while (len) {
    size_t chunk = len > 20480 ? 20480 : len;
    spi_transaction_t t = {};
    t.length = chunk * 8;
    t.tx_buffer = data;
    spi_device_polling_transmit(lcd, &t);
    data += chunk;
    len -= chunk;
  }
  gpio_set_level((gpio_num_t)LCD_PIN_CS, 1);
}

static void applyS3Mask(uint16_t *buf, int ox, int oy, int w, int h) {
  const uint8_t side = app.maskSide;
  const int percent = app.maskPercent;
  if (!side || percent <= 0) return;
  const int topH = (SCR_H * percent + 50) / 100;
  const int leftW = (SCR_W * percent + 50) / 100;
  const bool top = (side == 1 || side == 5);
  const bool bottom = (side == 2 || side == 5);
  const bool left = (side == 3 || side == 5);
  const bool right = (side == 4 || side == 5);
  for (int row = 0; row < h; row++) {
    const int py = oy + row;
    uint16_t *dst = buf + (size_t)row * w;
    if ((top && py < topH) || (bottom && py >= SCR_H - topH)) {
      memset(dst, 0, (size_t)w * 2);
    } else if (left || right) {
      for (int x = 0; x < w; x++) {
        const int px = ox + x;
        if ((left && px < leftW) || (right && px >= SCR_W - leftW)) {
          dst[x] = 0;
        }
      }
    }
  }
}

static void lcdSetWindow(int x0, int y0, int x1, int y1) {
  uint8_t caset[4] = {(uint8_t)(x0 >> 8), (uint8_t)x0, (uint8_t)(x1 >> 8), (uint8_t)x1};
  uint8_t raset[4] = {(uint8_t)(y0 >> 8), (uint8_t)y0, (uint8_t)(y1 >> 8), (uint8_t)y1};
  lcdCmd(0x2A);
  lcdData(caset, 4);
  lcdCmd(0x2B);
  lcdData(raset, 4);
  lcdCmd(0x2C);
}

/* Push one rectangle through the internal staging buffer. */
static void pushRect(const uint16_t *fb, int x, int y, int w, int h) {
  if (w <= 0 || h <= 0) return;
  for (int row = 0; row < h; row++) {
    memcpy(stage + (size_t)row * w, fb + (size_t)(y + row) * SCR_W + x, (size_t)w * 2);
  }
  applyS3Mask(stage, x, y, w, h);
  lcdSetWindow(x, y, x + w - 1, y + h - 1);
  lcdData((const uint8_t *)stage, (size_t)w * h * 2);
}

/* ------------------------------- 瓦片哈希 ------------------------------- */

static inline uint32_t hashTile(const uint16_t *fb, int tx, int ty) {
  uint32_t h = 2166136261u;
  const uint16_t *base = fb + (size_t)(ty * TILE_H) * SCR_W + tx * TILE_W;
  for (int y = 0; y < TILE_H; y++) {
    const uint32_t *p = (const uint32_t *)(base + (size_t)y * SCR_W);
    for (int i = 0; i < TILE_W / 2; i++) {
      h ^= p[i];
      h *= 16777619u;
    }
  }
  return h;
}

/* ------------------------------- 对外接口 ------------------------------- */

bool displayS3CreateFramebuffer() {
  if (fbReady) return true;
  bool ok = false;
  if (psramFound()) {
    sceneFb.setColorDepth(16);
    ok = sceneFb.createSprite(SCR_W, SCR_H) != nullptr;
  }
  if (!ok) {
    // 兜底：分配一个极小的精灵，避免场景绘制访问空指针；屏幕保持启动画面
    sceneFb.setColorDepth(16);
    sceneFb.createSprite(8, 8);
    gfxSprite = &sceneFb;
    return false;
  }
  scaleSource.setColorDepth(16);
  scaleSourceReady = scaleSource.createSprite(DISPLAY_SCALE_SRC_W, DISPLAY_SCALE_SRC_H) != nullptr;
  gfxSprite = &sceneFb;
  sceneSetRenderSize(SCR_W, SCR_H);
  fbReady = true;
  forceFull = true;
  return true;
}

void displayS3SetScaleFill(bool on) {
  if (on == scaleFillActive) return;
  if (on && !scaleSourceReady) return;
  scaleFillActive = on;
  if (!fbReady) return;
  if (on) {
    gfxSprite = &scaleSource;
    sceneSetRenderSize(DISPLAY_SCALE_SRC_W, DISPLAY_SCALE_SRC_H);
  } else {
    gfxSprite = &sceneFb;
    sceneSetRenderSize(SCR_W, SCR_H);
  }
  forceFull = true;
}

bool displayS3Begin() {
  if (spiReady) return true;
  if (!fbReady && !displayS3CreateFramebuffer()) return false;

  spi_bus_config_t buscfg = {};
  buscfg.mosi_io_num = LCD_PIN_MOSI;
  buscfg.miso_io_num = -1;
  buscfg.sclk_io_num = LCD_PIN_SCLK;
  buscfg.quadwp_io_num = -1;
  buscfg.quadhd_io_num = -1;
  buscfg.max_transfer_sz = 65536;
  esp_err_t err = spi_bus_initialize(LCD_HOST, &buscfg, SPI_DMA_CH_AUTO);
  if (err != ESP_OK && err != ESP_ERR_INVALID_STATE) {
    Serial.printf("[fb] spi bus err=%d\n", err);
    return false;
  }
  spi_device_interface_config_t devcfg = {};
  devcfg.clock_speed_hz = LCD_DATA_FREQ;
  devcfg.mode = 0;
  devcfg.spics_io_num = -1;
  devcfg.queue_size = 2;
  err = spi_bus_add_device(LCD_HOST, &devcfg, &lcd);
  if (err != ESP_OK) {
    Serial.printf("[fb] spi dev err=%d\n", err);
    return false;
  }
  gpio_set_direction((gpio_num_t)LCD_PIN_CS, GPIO_MODE_OUTPUT);
  gpio_set_level((gpio_num_t)LCD_PIN_CS, 1);
  gpio_set_direction((gpio_num_t)LCD_PIN_DC, GPIO_MODE_OUTPUT);
  gpio_set_level((gpio_num_t)LCD_PIN_DC, 1);

  for (int i = 0; i < TILES_X * TILES_Y; i++) prevHash[i] = 0;
  forceFull = true;
  spiReady = true;
  Serial.printf("[fb] framebuffer ready: %dx%d @%dMHz SPI, psram free=%u\n",
                SCR_W, SCR_H, LCD_DATA_FREQ / 1000000, (unsigned)ESP.getFreePsram());
  return true;
}

void displayS3ForceFull() { forceFull = true; }

bool displayS3Active() { return spiReady; }

void displayS3Present() {
  if (!spiReady) return;
  uint16_t *fb = (uint16_t *)sceneFb.getPointer();
  if (!fb) return;
  if (scaleFillActive && scaleSourceReady) {
    const uint16_t *src = (const uint16_t *)scaleSource.getPointer();
    if (src) {
      displayScaleNearest(src, DISPLAY_SCALE_SRC_W, DISPLAY_SCALE_SRC_H,
                          fb, SCR_W, SCR_H);
    }
  }

  if (forceFull) {
    for (int y = 0; y < SCR_H; y += TILE_H) {
      pushRect(fb, 0, y, SCR_W, TILE_H);
    }
    for (int ty = 0; ty < TILES_Y; ty++) {
      for (int tx = 0; tx < TILES_X; tx++) {
        prevHash[ty * TILES_X + tx] = hashTile(fb, tx, ty);
      }
    }
    forceFull = false;
    return;
  }

  bool changed[TILES_X * TILES_Y];
  int changedCount = 0;
  for (int ty = 0; ty < TILES_Y; ty++) {
    for (int tx = 0; tx < TILES_X; tx++) {
      uint32_t h = hashTile(fb, tx, ty);
      int idx = ty * TILES_X + tx;
      bool diff = (h != prevHash[idx]);
      prevHash[idx] = h;
      changed[idx] = diff;
      if (diff) changedCount++;
    }
  }
  if (changedCount == 0) return;

  // 大面积变化：整屏一次推完（暂存区只够一块，整屏按行条分段推）
  // 不因变化面积大而整屏重推：整屏重绘静态区域会在逐行扫描时产生闪屏。


  // 每个 8 行瓦片行内，把连续变化瓦片合并成一条矩形
  for (int ty = 0; ty < TILES_Y; ty++) {
    int tx = 0;
    while (tx < TILES_X) {
      if (!changed[ty * TILES_X + tx]) { tx++; continue; }
      int start = tx;
      while (tx < TILES_X && changed[ty * TILES_X + tx]) tx++;
      pushRect(fb, start * TILE_W, ty * TILE_H, (tx - start) * TILE_W, TILE_H);
    }
  }
}

#endif  // USE_FRAMEBUFFER
