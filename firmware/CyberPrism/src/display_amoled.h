#pragma once

#include <Arduino.h>
#include "../config.h"

/*
 * 2.16" 480x480 AMOLED / CO5300 QSPI 显示后端。
 * 仅在 config.h 打开 CO5300_DRIVER 时启用。
 */
#if defined(CO5300_DRIVER)

bool amoledBegin();
bool amoledCreateFramebuffer();
void amoledForceFull();
void amoledPresent();
bool amoledActive();
void amoledSetInvert(bool invert);
void amoledSetBrightness(uint8_t percent);
void amoledSetScaleFill(bool on);
#if defined(CO5300_WAVESHARE)
/* 全屏呼吸蝴蝶：原生 480×480 下按 40 行条带推送；不满足条件时返回 false。 */
bool amoledPresentButterflyStrips();
#endif

#endif
