#pragma once

#include <stdint.h>

/* Fixed logical source used by the "scale fill" display mode. */
#define DISPLAY_SCALE_SRC_W 320
#define DISPLAY_SCALE_SRC_H 320

/*
 * Nearest-neighbour RGB565 copy from src (srcW x srcH) to dst (dstW x dstH).
 * Pixel words are copied unchanged, so both host-order framebuffers and
 * wire-order QSPI framebuffers are safe to pass through this function.
 * The target resolution is the only layout input: no hardware module is
 * involved in the scaling path.
 */
void displayScaleNearest(const uint16_t *src, int srcW, int srcH,
                         uint16_t *dst, int dstW, int dstH);
