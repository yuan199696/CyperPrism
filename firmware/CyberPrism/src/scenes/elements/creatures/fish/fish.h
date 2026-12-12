/**
 * 鱼元素包聚合入口（固件侧）。
 * 每种鱼一个独立头文件；这里只做 include 与按鱼种分发。
 */
#pragma once

#include "clownfish.h"
#include "tang.h"
#include "tetra.h"
#include "angel.h"
#include "linefish.h"

/** 深海鱼缸鱼：0 小丑鱼 · 1 蓝倒吊 · 2 霓虹灯 · 3 神仙鱼 */
static void elAquariumFish(int species, float x, float y, float d, float s, float wag) {
  switch (species) {
    case 0: elFishClownfish(x, y, d, s, wag); break;
    case 1: elFishTang(x, y, d, s, wag); break;
    case 2: elFishTetra(x, y, d, s, wag); break;
    default: elFishAngel(x, y, d, s, wag); break;
  }
}
