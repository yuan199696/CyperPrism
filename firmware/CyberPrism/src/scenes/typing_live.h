/**
 * 首页 / 浏览器 → 设备「实时打字」状态。
 *
 * 浏览器端「键盘打字」元素在用户输入时，把当前文本经 POST /api/typing 发到设备
 * （见 CyberPrism.ino 的 handleTyping）。这里只保存一小段 UTF-8 文本和每个字符
 * 的出生时间，供固件元素 keyboard_typing.h 做逐字淡入、闲置淡出与粒子消散。
 *
 * 设计要点：
 *   - 固定 128 个 Unicode 码点（不含终止符），固定数组，运行期不分配内存；
 *   - 每次 set 计算新旧文本的最长公共前缀：公共前缀保留原出生时间，新后缀取当前
 *     时间，删除的部分直接裁掉；这样逐字追加 / 退格 / 输入法提交都能自然处理；
 *   - 如果新旧文本没有任何公共前缀（比如清空后重新输入、输入法改写），整段按
 *     新输入重新计时；
 *   - 只做“瞬时输入状态”，不写入 app.json / LittleFS；重启即清空。换场景不清空，
 *     回到打字场景仍可看到最近输入（便于切场景再回来继续）。
 */

#pragma once

#include <stdint.h>

#define TYPING_LIVE_MAX 128

/* 用 UTF-8 文本替换当前状态。空串 / nullptr = 清空。 */
void typingLiveSetUtf8(const char *text);
void typingLiveClear();

int typingLiveCount();
uint16_t typingLiveCodepoint(int index);
uint32_t typingLiveBirthMs(int index);
/* 最近一次文本发生变化的时间（millis），用于闲置后淡出计时。 */
uint32_t typingLiveLastChangeMs();
/* 每次文本变化 +1（仅用于调试/元素判断是否需要重排缓存）。 */
uint32_t typingLiveRevision();
/* 当前毫秒时钟；独立成函数方便主机端测试替换。 */
uint32_t typingLiveNowMs();
