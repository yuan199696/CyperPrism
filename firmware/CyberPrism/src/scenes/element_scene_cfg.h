/**
 * 首页场景参数覆盖：当单个元素被 DIY 做成场景后，首页调参面板下发的配置。
 *
 * 场景生成时元素源码里已带一份默认配置；首页调参只改参数、不重新生成 C++
 * 源码，所以这里保存最近一次推送的 float 配置数组。元素函数在入口处读取
 * 本模块；如果当前没有对应 kind 的覆盖，就沿用生成代码传入的默认数组。
 *
 * CSV 顺序与各元素 JS 模块的 configValues() 完全一致，长度固定：
 *   fish  = 41：count,size,speed,bright,foodNum,imuPar,imuGrav,imuScare,mirror,
 *               4 × [mode,axis,c0r,c0g,c0b,c1r,c1g,c1b]
 *   clock = 5 ：bright,gravity,lifeMul,realtime,mirror
 *   ring  = 18：bright,react,radius,lyricSize,lyricR,lyricG,lyricB,showLyric,mirror,track,
 *               showTitle,showState,showCount,lyricFx,lyricGrad,lyric2R,lyric2G,lyric2B
 *               （兼容旧 10 项 / 13 项 CSV，缺省字段补齐默认值）
 *   snow  = 21：flakes,size,speed,wind,accum,build,manSize,hat,scarf,sparkle,bright,backdrop,mirror,
 *               hatType,hatR,hatG,hatB,mood,scarfR,scarfG,scarfB
 *               （兼容旧 13 / 18 项 CSV，缺省帽型 / 帽色 / 表情 / 围巾色按默认补齐）
 *   tree  = 11：species,size,leaves,leafSize,fallSpeed,wind,ground,bright,backdrop,imu,mirror
 *   typing= 16：size,colorR,colorG,colorB,accentR,accentG,accentB,fade,fadeDur,life,glow,
 *               sound,volume,backdrop,mirror,demo
 */
#pragma once

#include <stdint.h>

#define ELEM_CFG_FISH  1
#define ELEM_CFG_CLOCK 2
#define ELEM_CFG_RING  3
#define ELEM_CFG_SNOW  4
#define ELEM_CFG_TREE  5
#define ELEM_CFG_TYPING 6

void elemCfgSet(int kind, const char *csv);
void elemCfgClear();
const float *elemCfgGet(int kind);
/* 最近一次 elemCfgSet 的字段数（补齐后的有效长度）；无配置返回 0。 */
int elemCfgGetCount(int kind);
