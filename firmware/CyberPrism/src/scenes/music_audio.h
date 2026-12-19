/*
 * music_audio.h — CyberPrism 真机音乐播放服务（Waveshare ESP32-S3 2.16" AMOLED）
 *
 * 硬件（仅 Waveshare 板启用，其它板全部是安全 no-op）：
 *   · TF 卡：SPI3  CLK=2 / MOSI=1 / MISO=3 / CS=41，VFS 挂载点 /sdcard
 *     曲库 = /sdcard/music/ 下的 .mp3 / .wav / .flac（兼容 /sdcard 根目录），同名 .lrc / .txt 歌词
 *     （.txt 可为纯文本或 LRC 时间戳；同名两种格式时取修改时间较新者）
 *   · ES8311：I2C 0x18（共享 Wire：SDA=15 / SCL=14），PA 使能 GPIO46
 *   · I2S0：MCLK=42 / BCLK=9 / LRCK=45 / DOUT=8，16-bit stereo，MCLK=256fs
 *   · MP3：Helix 定点解码（见 helix/）；WAV：PCM16 mono/stereo 手写解析；
 *     FLAC：vendored microFLAC 流式解码（原生 .flac，单/双声道，4–32-bit，8–48kHz）
 *   · 可选 BOOT(GPIO0)：单击 播放/暂停，双击 下一首，长按 >=600ms 上一首
 *
 * 典型接线（Lead 的 CyberPrism.ino）：
 *   1) setup()：amoledBegin() / bflyLiveBegin() 之后调用一次 musicAudioInit()。
 *      它幂等，挂 SD、初始化 ES8311+I2S、扫描曲库、创建音频任务（core 0），
 *      但 **不会自动播放**（在别的场景开机不会出声）。
 *   2) elMusicRing 每帧调用 musicAudioMarkActive() 作为心跳；约 1.5s 没有心跳
 *      音频任务会自动停播（保留当前曲目/进度），心跳恢复后再继续。
 *      心跳存在且曲库就绪、用户没有暂停时，服务会自动从当前/首曲开始播放。
 *   3) 上传到 SD 的 HTTP handler：
 *        musicAudioUploadBegin();      // 停播、关闭 SD 文件并等待音频任务到达安全点
 *        ... fopen("/sdcard/music/xxx.mp3", "wb") 写文件 ...
 *        musicAudioUploadEnd();        // 重扫曲库；若 ring 仍活跃则恢复当前/首曲
 *      这两个函数必须在主循环（与 http handler 同一任务）里调用。
 *      上传期间 VFS 只允许该 handler 访问 SD；音频任务不会碰 SD。
 *   4) 没插卡时 musicAudioSdMounted()/musicAudioReady() 为 false，ring 走模拟
 *      fallback；之后可随时在主循环里调用 musicAudioRemount() 重试挂载+扫描。
 *
 * 线程模型：
 *   · 所有 getter 可在任意任务调用（内部快照 + 临界区），返回的字符串指针指向
 *     模块内部静态缓冲，下一次调用同一 getter 或下次曲目/歌词更新前有效；
 *     不要长期保存，也不要 free。
 *   · musicAudioTitleAt() 返回曲库表里的持久字符串；曲库重扫（init/remount/
 *     uploadEnd）会改写它，请只在主循环中使用，并在重扫后重新读取。
 *   · musicAudioInit/Remount/UploadBegin/UploadEnd 请在主循环任务调用，不要
 *     在音频任务/ISR 里调用。
 *   · 若把音频服务接到别的渲染任务，仍可调用 getter；控制类函数（可选）也
 *     是线程安全的。
 *
 * 显存/内存：FFT、MP3/FLAC 输入输出、LRC 表都放 PSRAM；内部 RAM 只占曲库表、
 * 少量状态与任务栈。FLAC 使用 microFLAC 的内部少量 std::vector 状态（解码工作缓冲走 PSRAM）。
 */

#pragma once

#include <stdint.h>
#ifndef __cplusplus
#include <stdbool.h>
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* musicAudioSpectrum() 的频段数（与 ring 的 64 段一致） */
#define MUSIC_AUDIO_SPECTRUM_BINS 64

/* ------------------------------ 固定契约 API ------------------------------ */

/* 幂等；挂 SD、初始化 ES8311/I2S、扫描曲库、创建音频任务。不自动播放。
   非 Waveshare 板 / 未定义 CO5300_WAVESHARE 时为空操作。 */
void musicAudioInit();

/* ring 每帧调用的心跳；约 1.5s 无心跳后自动暂停/停播，恢复心跳后继续。 */
void musicAudioMarkActive();

/* SD 已挂载且曲库至少 1 首。false 时 ring 应使用模拟演示 fallback。 */
bool musicAudioReady();

/* SD 卡当前是否已挂载（/sdcard）。 */
bool musicAudioSdMounted();

/* 读取 SD 卡 FAT 文件系统总容量与剩余容量（字节）；未挂载/查询失败返回 false。 */
bool musicAudioSdSpace(uint64_t *total_bytes, uint64_t *free_bytes);

/* 未挂载时重试挂载 + 扫描；返回是否已挂载。已挂载时直接返回 true。
   可在主循环随时调用（例如 /api/status 轮询或插卡后）。 */
bool musicAudioRemount();

/* 曲库曲目数 0..64（按路径排序，兼容 /sdcard/music 与 /sdcard 根目录）。 */
int musicAudioTrackCount();

/* 当前曲目 1 起；无曲目返回 0。 */
int musicAudioIndex();

/* 当前曲名（去扩展名，UTF-8，最长 95 字节）；无则 ""。 */
const char *musicAudioTitle();

/* 第 idx 首（0 起）曲名；越界返回 ""。字符串在下次曲库重扫前有效。 */
const char *musicAudioTitleAt(int idx);

/* 第 idx 首（0 起）SD 文件名（含扩展名，basename）；越界返回 ""。 */
const char *musicAudioFileNameAt(int idx);

/* 正在出声（非暂停）。心跳超时、用户暂停、上传中、切歌空档都为 false。 */
bool musicAudioPlaying();

/* 用户暂停或场景暂停（心跳超时 / 上传 / 尚未进入音乐场景）。无曲目为 false。 */
bool musicAudioPaused();

/* 真实播放位置（秒，按已送入 I2S 的解码 PCM 累计）。 */
float musicAudioPositionSec();

/* 曲目总时长（秒；WAV 按 data 块精确计算，MP3 用首帧码率估算）。 */
float musicAudioTotalSec();

/* 用当前解码 PCM 更新的 64 个 0..1 原始频谱 bin（1024 点 Hann FFT + 64 对数
   分箱）。n<=64，最多写 n 个，返回实际写入个数；还没有可用曲目/真实数据时
   返回 0（不会解引用 out 之外的内存）。有曲目但暂停/静音时写入 0 并返回 n。 */
int musicAudioSpectrum(float *out, int n);

/* 0..1 原始响度（RMS*4.2 截断；暂停/静音为 0）。 */
float musicAudioLevel();

/* 当前 LRC 句；无则 ""。 */
const char *musicAudioLyricCur();

/* 下一句 LRC；无则 ""。 */
const char *musicAudioLyricNext();

/* 当前句已演唱秒数（当前句开始时为 0；无歌词为 0）。 */
float musicAudioLyricAge();

/* 当前句时间窗进度 0..1（用于歌词切入 / 消散动效；无歌词为 0）。 */
float musicAudioLyricPhase();

/* 上传前：停播、让音频任务关闭 SD 文件并到达安全点（最多等约 3s）。
   返回后直到 musicAudioUploadEnd() 之前，音频任务不会访问 SD。 */
void musicAudioUploadBegin();

/* 上传后：重扫曲库；若 ring 心跳仍活跃且用户未暂停，恢复当前/首曲。
   必须在 musicAudioUploadBegin() 之后、且上传文件已关闭后调用。 */
void musicAudioUploadEnd();

/* ---------------------- 可选控制（BOOT 键之外，供 HTTP 端点用） ---------------------- */

/* 单击逻辑：播放中→用户暂停；暂停/停播→继续（必要时从当前/首曲开始）。 */
void musicAudioTogglePlay();

/* 设置用户暂停（true=暂停，false=继续）。播放端点也可直接用这个。 */
void musicAudioSetPaused(bool paused);

/* 当前音量百分比 0..100（默认 80；KEY3 单击 +10、双击 −10；掉电保存）。 */
int musicAudioVolume();

/* 设置音量 0..100（越界钳制）；立即生效并保存到 NVS。 */
void musicAudioSetVolume(int percent);

/* 下一首 / 上一首（循环）；会清除用户暂停并开始播放当前曲目。 */
void musicAudioNext();
void musicAudioPrev();

/* 0 起选择曲目并播放（越界按曲数取模）；idx<0 无操作。 */
void musicAudioPlayIndex(int idx);

/* 当前曲目原始路径（/sdcard/...）；无则 ""。供日志/状态接口使用。 */
const char *musicAudioPath();

#ifdef __cplusplus
}
#endif
