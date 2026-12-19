#pragma once

#include "../scenes.h"

#if USE_FRAMEBUFFER

/* 创建 320×320 帧缓冲（PSRAM）并把场景绘制目标切过去。
   需在 tft.init() 之后、任何场景绘制之前调用。 */
bool displayS3CreateFramebuffer();

/* 初始化 ESP-IDF SPI Master + DMA，正式接管像素写入。
   之前 TFT_eSPI 只负责面板初始化。 */
bool displayS3Begin();

/* 标记下一帧整屏刷新 */
void displayS3ForceFull();

/* 比较帧缓冲与上一帧，把变化的行推给屏幕 */
void displayS3Present();

/* 是否已经由帧缓冲模式接管 */
bool displayS3Active();

/* 运行时缩放铺满：320×320 源帧缓冲 → 当前面板分辨率 */
void displayS3SetScaleFill(bool on);

#endif
