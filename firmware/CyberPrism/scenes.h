#pragma once

#include <Arduino.h>
#include "config.h"
#include <TFT_eSPI.h>

/* Framebuffer mode: the scene render target is a sprite. For the Waveshare
 * CO5300 path use a host-order PSRAM canvas instead of TFT_eSprite, avoiding
 * the per-frame 16-bit byte-swap copy into the QSPI push buffer. */
#if USE_FRAMEBUFFER
  #if defined(CO5300_WAVESHARE)
    #include <Arduino_GFX_Library.h>
    class PsramCanvas : public Arduino_Canvas {
    public:
      PsramCanvas(int16_t w, int16_t h) : Arduino_Canvas(w, h, nullptr) {}
      bool begin(int32_t speed = GFX_NOT_DEFINED) override {
        (void)speed;
        if (!_framebuffer) {
          _framebuffer = (uint16_t *)ps_malloc((size_t)width() * height() * 2);
        }
        return _framebuffer != nullptr;
      }
      uint16_t *getPointer() { return _framebuffer; }
      void setViewport(int16_t, int16_t, int16_t, int16_t, bool = true) {}
      void setViewport(int16_t, int16_t, int16_t, int16_t) {}
      void resetViewport() {}
    };
    extern PsramCanvas *gfxSprite;
  #else
    extern TFT_eSprite *gfxSprite;
  #endif
#endif

/* 自定义场景（type = custom）的元素：由浏览器推送的紧凑字符串描述 */
#define MAX_CUSTOM_ELEMENTS 8

struct CustomElement {
  uint8_t shape;    // 0 dot · 1 ring · 2 bar · 3 cross · 4 particle ring
  uint8_t motion;   // 0 still · 1 orbit · 2 pulse · 3 drift
  uint8_t x;
  uint8_t y;
  uint8_t size;
  uint8_t color;    // 0 fg · 1 accent · 2 white
  float   speed;
  float   phase;
  uint8_t count;    // particle ring count (1..16)
  uint8_t trail;    // afterimage strength 0..100
};

/* 当前播放的应用 / 场景参数（由 HTTP API 或 Flash 中的配置填充） */
struct AppState {
  char     type[32];
  char     name[40];
  uint16_t fps;
  uint8_t  brightness;   // 10..100
  uint16_t fg;           // RGB565
  uint16_t bg;
  uint16_t accent;
  uint8_t  fish;         // aquarium
  uint8_t  plants;       // aquarium
  uint8_t  stars;        // starfield
  uint8_t  bubbles;      // linefish：气泡数量 0..40
  uint8_t  jelly;        // linefish：水母数量 0..8
  uint8_t  jellyType;    // linefish：0 普通 · 1 发光 · 2 随机
  uint8_t  jellyColorMode; // linefish：0 单色 · 1 渐变 · 2 随机颜色
  uint16_t jellyColorA;  // linefish：水母颜色 1（RGB565）
  uint16_t jellyColorB;  // linefish：水母颜色 2（渐变终点）
  uint8_t  jellySizeMin; // linefish：水母最小半径（px）
  uint8_t  jellySizeMax; // linefish：水母最大半径（px）
  uint8_t  snowAccum;    // snow：积雪厚度上限 0..100
  uint8_t  snowClear;    // snow：积满后是否自动清除（1 = 是）
  uint8_t  snowman;      // snow：是否显示林间小屋（1 = 是）
  uint8_t  snowflakes;   // snow：雪花数量 20..140
  float    speed;        // 0.2..3.0
  uint8_t  maskSide;     // 0 none · 1 top · 2 bottom · 3 left · 4 right · 5 all
  uint8_t  maskPercent;  // 0..20, band thickness as percent of the screen dimension
  uint8_t  scaleFill;    // 1 = 320 scene upscaled to the panel; 0 = native target
  uint8_t  customCount;
  uint8_t  customBgTop;      // 255 = 无渐变背景
  uint8_t  customBgBottom;
  CustomElement customEls[MAX_CUSTOM_ELEMENTS];
  char     custom[300];  // 原始 spec，持久化和 /api/status 返回用
  char     bflyCfg[800]; // 呼吸蝴蝶全屏场景：99 项 float 配置 CSV（来自首页场景参数）
  uint16_t bflySize;     // 首页「蝴蝶大小」；0 = 使用场景 / 元素自己的默认大小
  uint8_t  elemCfgKind;  // 首页单元素场景参数：0 无 / 1 clay-fish / 2 particle-clock / 3 music-ring / 4 snowfall / 5 autumn-tree / 6 keyboard-typing
  char     elemCfg[520]; // 对应元素的 float 配置 CSV（顺序见 element_scene_cfg.h）
};

extern AppState app;
extern TFT_eSPI tft;
extern uint8_t  frameBits[FRAME_BYTES];  // 1bpp 上传帧，MSB 在左

/* 切换场景时调用：重置该场景的粒子 / 鱼群等状态 */
void sceneEnter();

/* 由 loop() 按 fps 调用，now 为 millis()，dt 为距上一帧的毫秒数 */
void sceneTick(uint32_t now, uint32_t dt);

/* 当前时间是否已经通过 NTP 同步 */
bool clockSynced();

/* 场景是否已注册（供 HTTP API 校验 type） */
bool sceneKnown(const char *type);

/* 编译进固件的场景数量，以及按注册表顺序的 UID（越界返回 NULL）。
   供设备端「中键轮播已保存配置的场景」使用。 */
int sceneCount();
const char *sceneIdAt(int index);

/* 供独立场景文件（scene_*.cpp）使用的绘制 API，内部已处理镜像与亮度 */
uint16_t sceneRGB(uint8_t r, uint8_t g, uint8_t b);
void sceneClear(uint16_t color);
void sceneLine(int x1, int y1, int x2, int y2, uint16_t color);
void sceneCircle(int x, int y, int r, uint16_t color);
void sceneRing(int x, int y, int r, uint16_t color);

/* 解析并缓存自定义场景字符串："shape,motion,x,y,size,color,speed,phase;..." */
void setCustomScene(const String &spec);
