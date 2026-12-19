#include "display_scale.h"
#include <stddef.h>

void displayScaleNearest(const uint16_t *src, int srcW, int srcH,
                         uint16_t *dst, int dstW, int dstH) {
  if (!src || !dst || srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return;

  // 16.16 fixed-point source coordinates; the error from truncating the step
  // is below one source pixel and keeps the inner loop division-free.
  const uint32_t stepX = (uint32_t)(((uint64_t)srcW << 16) / (uint64_t)dstW);
  const uint32_t stepY = (uint32_t)(((uint64_t)srcH << 16) / (uint64_t)dstH);
  uint32_t sy = 0;
  for (int y = 0; y < dstH; y++) {
    const uint16_t *srow = src + (size_t)(sy >> 16) * (size_t)srcW;
    uint16_t *drow = dst + (size_t)y * (size_t)dstW;
    uint32_t sx = 0;
    for (int x = 0; x < dstW; x++) {
      drow[x] = srow[sx >> 16];
      sx += stepX;
    }
    sy += stepY;
  }
}
