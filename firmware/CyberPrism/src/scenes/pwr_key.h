/*
 * pwr_key.h — Waveshare 2.16 中间 PWR 键（AXP2101 PWRON）事件读取
 *
 * 中间键接 AXP2101 的 PWRON 引脚（I2C 0x34，共享 Wire 15/14），不是普通 GPIO：
 * 需要读 PMU 的 IRQ 状态 1（0x49）并写 1 清除。只上报短按事件；长按仍由 PMU
 * 硬切断电源，本模块不拦截、也不把长按当短按。
 */
#pragma once

#include <stdint.h>
#include <stdbool.h>

#define PWR_KEY_EVENT_SHORT 0x01

/* 探测 AXP2101、清除启动残留的 PWRON 事件、使能 PWRON 中断位。返回是否就绪。 */
bool pwrKeyBegin();

/* 最近一次 pwrKeyBegin() 是否成功（AXP2101 已识别）。 */
bool pwrKeyReady();

/* 轮询 AXP2101；返回 PWR_KEY_EVENT_SHORT 或 0。需要主循环约 15–30 ms 调用一次。 */
uint8_t pwrKeyPoll();
