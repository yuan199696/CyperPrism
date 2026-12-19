#pragma once

#include "../../scenes.h"

/* 引擎内部共享的绘图/随机数工具（不对外暴露） */
uint16_t sceneMix(uint16_t a, uint16_t b, float t);
uint16_t sceneDim(uint16_t c);

void sceneRect(int x, int y, int w, int h, uint16_t c);
void scenePixel(int x, int y, uint16_t c);
void sceneTri(int x1, int y1, int x2, int y2, int x3, int y3, uint16_t c);
void sceneEllipse(int x, int y, int rx, int ry, uint16_t c);
/* 不做左右镜像的绘制（位图场景自己已经处理过镜像） */
void sceneRawHLine(int x, int y, int w, uint16_t c);
void sceneRawRect(int x, int y, int w, int h, uint16_t c);
void sceneClear(uint16_t c);
bool sceneClip(int x, int y, int w, int h);
void sceneUnclip();
void sceneLine(int x1, int y1, int x2, int y2, uint16_t c);
void sceneCircle(int x, int y, int r, uint16_t c);
void sceneRing(int x, int y, int r, uint16_t c);
/* 位图：RGB565 像素 + 可选 1bpp 透明掩码（高位先，行优先）。 */
void sceneBitmap(int x, int y, int w, int h, const uint16_t* data, const uint8_t* mask);
/* RGB332 索引位图 + 可选 1bpp 透明掩码，用于序列帧压缩。 */
void sceneBitmap332(int x, int y, int w, int h, const uint8_t* data, const uint8_t* mask);

uint32_t sceneRnd32();
float sceneRndf();
int sceneRndi(int lo, int hi);
void sceneSeedRandom();

void sceneSetBreath(float b);
void sceneSetRenderSize(int w, int h);
void sceneSetWireOrder(bool enabled);
