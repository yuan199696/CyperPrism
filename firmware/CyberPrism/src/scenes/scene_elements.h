/**
 * 最小元素包（固件侧）聚合入口。
 *
 * 每个元素一个文件，例如：
 *   elements/creatures/fish/clownfish.h   生物 · 小丑鱼
 *   elements/basic/shape_dot.h            基础图形 · 圆点
 *   elements/nature/snow.h                自然 · 雪花
 *   elements/effects/glow.h               特效 · 光晕
 *   elements/architecture/house.h         建筑 · 小屋
 *
 * DIY 生成的 C++ 场景会包含本文件，然后调用 elXxx 元素函数。
 */
#pragma once

#include "elements/elements.h"
