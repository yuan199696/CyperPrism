/**
 * 音频律动频谱环 · 完整 16×16 点阵字模（自动生成，勿手改）
 *
 * 来源：参考工程 music-ring/arduino/MusicRing/font16.h（Noto Sans SC 栅格化，
 * SIL Open Font License 1.1）。原样保留全部 7542 个字形：
 *   - ASCII 可打印区 95 个（0x20–0x7E，含序号 / 时间 / 状态）
 *   - GB2312 一级 / 二级汉字 6763 个（U+4E00–U+9FFF，覆盖常用及次常用中文）
 *   - GB2312 符号 / 标点 / 全角字符等 684 个（，。！？：；、“”‘’（）《》—…· 等）
 * 因此真实 SD 卡 LRC 的任意 GB2312 中文歌词都能显示（原有演示歌词 / ASCII 全保留）；
 * 仅 GB2312/Noto 之外的生僻字（如 囧 / 喆 / 龘）不在参考字模里，绘制时跳过。
 *
 * 体积：实际存储 base64 文本 321,792 字符（解码后位图 7542×32 = 241,344 字节），
 * 码点表 15,084 字节，字宽表 7,542 字节；只读数据合计 344,418 字节（约 336 KiB）。
 * 数据定义已从本头文件移到 music_ring_font.cpp（extern 声明 + 单一外部定义）：
 * 原先 static const 在头文件里，每个引用它的元素翻译单元都会各带一份（音乐频谱环 +
 * 键盘打字 = 两份约 336 KiB），把 3MB APP 分区撑爆；现在链接器只保留一份。
 * music_ring.h / keyboard_typing.h 按需逐字解码：每个字形读 32 字节解出 16 行，
 * 不把整表展开到 RAM；每个码点先二分查找 MR_RING_FONT_CP，再用 MR_RING_FONT_W 取宽。
 *
 * 码点表升序；每字 16 行 × 16 bit，bit15 为最左像素；位图按行优先 base64
 * 排列（与参考 font16.h 一致，每 3 个 base64 字符 → 18 bit → 2.25 字节）。
 */
#pragma once

#include <stdint.h>

#define MR_RING_FONT_COUNT 7542

/* 码点表（升序，二分查找） */
extern const uint16_t MR_RING_FONT_CP[MR_RING_FONT_COUNT];

/* 字宽（设计像素；1.0 缩放 16 像素高时 ASCII 为 8 宽，汉字 16 宽） */
extern const uint8_t MR_RING_FONT_W[MR_RING_FONT_COUNT];

/* 每字 32 字节（16 行 × 2 字节，行优先，bit15 最左），整体 base64 存储。 */
extern const char MR_RING_FONT_B64[];
