#pragma once

/* 告诉 TFT_eSPI：不要再加载库里的 User_Setup.h，全部配置以本文件为准。
   若你的 TFT_eSPI 版本不认这个宏，请把本文件第 4 节的 TFT_* 配置复制到
   库目录的 User_Setup.h 中（详见 README 的“编译不过怎么办”）。 */
#define USER_SETUP_LOADED

/* 2.16" 480x480 AMOLED（CO5300，QSPI）。由烧录面板自动打开/关闭。 */
// #define CO5300_DRIVER
/* 该板为 Waveshare ESP32-S3-Touch-AMOLED-2.16 时打开；H0216F002AMV0 保持关闭 */
// #define CO5300_WAVESHARE

/* CO5300 QSPI 接线（由烧录面板的 CO5300 AMOLED 驱动默认写入） */
#define CO5300_PIN_SCLK 12
#define CO5300_PIN_D0   11
#define CO5300_PIN_D1   13
#define CO5300_PIN_D2   14
#define CO5300_PIN_D3   21
#define CO5300_PIN_CS   10
#define CO5300_PIN_RST   9

/* 面板物理尺寸；场景逻辑仍是 SCR_W x SCR_H，居中显示 */
#define AMOLED_PANEL_W 480
#define AMOLED_PANEL_H 480
#define AMOLED_OFFSET_X 80
#define AMOLED_OFFSET_Y 80


/* ==========================================================================
   CyberPrism — 用户配置
   --------------------------------------------------------------------------
   可以手动修改后用 Arduino IDE 上传，也可以在网页的“一键烧录”里填写参数，
   由本地服务自动生成这个文件。改完记得重新编译 / 烧录。
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. Wi-Fi
   把这里换成你家里 / 手机热点的 2.4GHz Wi-Fi。
   ESP8266 只支持 2.4GHz，不支持 5GHz！
   如果连接失败，开发板会自动开启热点：
     Wi-Fi 名称: CyberPrism
     密码:      cyberprism
     管理地址:  http://192.168.4.1
   -------------------------------------------------------------------------- */
#define WIFI_SSID       "YOUR_WIFI"
#define WIFI_PASS       "YOUR_PASSWORD"

/* 局域网中通过 http://prism.local 访问（mDNS），比记 IP 方便 */
#define MDNS_HOST       "prism"

/* 连不上路由器时自动开启的热点 */
#define AP_SSID         "CyberPrism"
#define AP_PASS         "cyberprism"

/* --------------------------------------------------------------------------
   2. 屏幕
   1.54 寸方形 IPS + ST7796 常见分辨率是 320 x 320。
   如果你的屏是 320 x 480 的长条屏，把 SCR_H 改成 480。
   -------------------------------------------------------------------------- */
#define SCR_W           320
#define SCR_H           320
/* 文字 / 图案帧固定为 320×320（浏览器的文字工作台按这个尺寸打包）。
   屏幕是 320×480 时，位图会自动居中显示。 */
#define BITMAP_W        320
#define BITMAP_H        320
#define FRAME_BYTES     ((BITMAP_W * BITMAP_H) / 8)   // 1bpp 位图 = 12800 字节

/* 屏幕方向：0 / 1 / 2 / 3，装进棱镜后如果画面上下颠倒就改成 2 */
#define SCREEN_ROTATION 0

/* 棱镜反射会左右镜像。1 = 软件左右翻转，让悬空文字方向正常。
   如果把屏幕直接拿在手里看，改成 0。 */
#define MIRROR_X        1

/* 默认帧率与亮度（亮度是软件调光，背光引脚直接接 3.3V） */
#define DEFAULT_FPS       30
#define DEFAULT_BRIGHTNESS 100

/* --------------------------------------------------------------------------
   帧缓冲模式（ESP32-S3 + PSRAM 自动开启）
   --------------------------------------------------------------------------
   ESP32-S3（N16R8 / 带 PSRAM）上，TFT_eSPI 自带的 DMA 与 S3 的 SPI 通道冲突，
   因此固件改为：
     · 场景先画进 PSRAM 里的 320×320 帧缓冲；
     · 每帧比较上一帧，只把发生变化的行用 ESP-IDF SPI Master + DMA 推给屏幕；
     · SPI 数据频率 40MHz（这块 ST7796 面板在 80MHz 下不稳定）。
   这样整帧数据量从 200KB 降到几 KB～几十 KB，帧率显著提高。
   如果不需要（或没有 PSRAM），把 USE_FRAMEBUFFER 改成 0 即可走原来的直绘路径。 */
#ifndef USE_FRAMEBUFFER
  #if defined(CONFIG_IDF_TARGET_ESP32S3) && defined(BOARD_HAS_PSRAM)
    #define USE_FRAMEBUFFER 1
  #else
    #define USE_FRAMEBUFFER 0
  #endif
#endif

/* CO5300 AMOLED 必须使用 PSRAM 帧缓冲（480x480x2 ≈ 460KB） */
#if defined(CO5300_DRIVER)
  #undef USE_FRAMEBUFFER
  #define USE_FRAMEBUFFER 1
#endif

/* 帧缓冲模式下 ESP-IDF SPI 的数据频率（像素传输）；40MHz 最稳 */
#define LCD_DATA_FREQ  40000000

/* --------------------------------------------------------------------------
   3. 接线（下面是默认值，网页烧录工具会按“开发板”预设覆盖）
   --------------------------------------------------------------------------
     NodeMCU / ESP8266：SCLK D5 / MOSI D7 / CS D8 / DC D3 / RST D2
     ESP32 Dev Module ：SCLK 18 / MOSI 23 / CS 15 / DC 2  / RST 4
     ESP32-S3         ：SCLK 12 / MOSI 11 / CS 10 / DC 9  / RST 8
     ---------------------------------------------------
     注意：
     • 屏幕是 3.3V 逻辑，信号脚绝对不能接 5V。
     • 所有 GND 必须共地；BLK 背光接 3V3。
     • ESP8266 的 D8/GPIO15 在启动时必须为低电平；若模块 CS 带
       上拉导致无法启动，可把 CS 改到 D0/GPIO16 并在网页里自定义。
   -------------------------------------------------------------------------- */

/* --------------------------------------------------------------------------
   4. TFT_eSPI 驱动配置（不要随意改动）
   -------------------------------------------------------------------------- */
#define TFT_MOSI   13   // D7
#define TFT_SCLK   14   // D5
#define TFT_CS     15   // D8
#define TFT_DC      0   // D3 / GPIO0
#define TFT_RST     4   // D2
/* 背光 BLK 直接接 3.3V，因此不定义 TFT_BL，避免库去操作一个不存在的引脚 */

#define ST7796_DRIVER
// #define ILI9341_DRIVER
// #define ST7789_DRIVER
// #define ST7735_DRIVER
// #define ILI9488_DRIVER
// #define GC9A01_DRIVER
#define TFT_WIDTH  SCR_W
#define TFT_HEIGHT SCR_H
/* 例外：ST7796 的 GRAM 是 320×480，320×320 面板通常只显示其中一段，
   用 TFT_Y_OFFSET 指定这段在 GRAM 里的起始行（0 或 160）。
   其它「驱动 + 分辨率」组合一律按 SCR_W × SCR_H 处理。 */
#if defined(ST7796_DRIVER) && (SCR_H == 320)
  #undef TFT_HEIGHT
  #define TFT_HEIGHT 480
#endif

#ifndef TFT_Y_OFFSET
  #define TFT_Y_OFFSET 0
#endif

/* 使用 TK015F4000 的定制 ST7796 初始化序列（电源/伽马/VCOM） */
#ifndef PANEL_VENDOR_INIT
  #define PANEL_VENDOR_INIT 0
#endif

/* 颜色顺序：默认 BGR（TFT_eSPI 的默认）。若红蓝互换，取消下面一行注释（1 = RGB） */
// #define TFT_RGB_ORDER 1

/* IPS 屏如果出现黑白/颜色整体反相，在烧录面板勾选「IPS 颜色反相」 */
// #define TFT_INVERSION_ON
// #define TFT_INVERSION_OFF

/* SPI 时钟。杜邦线较长 / 画面花屏时降到 20MHz 或 27MHz */
#define SPI_FREQUENCY 27000000

#define LOAD_GLCD
#define LOAD_FONT2
#define LOAD_FONT4
#define LOAD_GFXFF
#define SMOOTH_FONT
