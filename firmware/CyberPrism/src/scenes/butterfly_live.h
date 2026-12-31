/**
 * 呼吸蝴蝶 · 设备能力与运行时状态。
 *
 * 自动探测 / 自动启用：
 *   - QMI8658 六轴（Waveshare ESP32-S3-Touch-AMOLED-2.16，I2C 0x6B / SDA15 SCL14）：
 *     面板倾斜跟随；加速度尖峰 >1.75g 触发 1.2s「受惊快扇」。
 *   - BOOT 键（GPIO0，Waveshare 板）：短按开关翼缘辉光，长按 ≥600ms 开关水平镜像；
 *     同时在通用事件计数器里记录短按 / 长按 / 双击，供其他新元素（雪夜堆雪人等）
 *     读取做交互；计数器单调递增、不随场景切换清零，元素自行记录已消费值。
 *     只在 GPIO0 未被显示总线占用的板型启用。
 *   - 没有 IMU 时自动退回参考工程的慢速合成摆动。
 *   - 共享的 96 颗发光粒子状态池（固定数组，运行期不分配内存）。
 *
 * 全屏场景（SCENEBflyHoloFull2026）在 Waveshare AMOLED 原生 480×480 下自动走
 * 40 行条带推屏；其他设备 / 开启缩放填充 / 遮罩时自动退回普通帧缓冲推送。
 */
#pragma once

#include <stdint.h>

#define BFLY_LIVE_POOL_MAX 96
#define BFLY_LIVE_OWNERS 16
#define BFLY_LIVE_CFG_LEN 99
#define BFLY_FULLSCENE_UID "SCENEBflyHoloFull2026"

/* 在 setup() 中调用一次（显示后端初始化 I2C 之后）。 */
void bflyLiveBegin();
/* 在循环的每一帧调用，传入 millis() 与帧间隔毫秒。 */
void bflyLiveTick(uint32_t nowMs, uint32_t dtMs);
/* 切换场景时清空粒子池、快扇计时与发射累计。 */
void bflyLiveResetScene();

bool bflyLiveImuOk();
void bflyLiveGetTilt(float *roll, float *pitch);
float bflyLiveBurst();           /* 0..1，快扇衰减强度 */
float bflyLiveBurstIntegral();   /* ∫(burst/1.2)dt，用于连续推进振翅相位 */
int bflyLiveMirror();            /* +1 / -1（BOOT 长按切换） */
int bflyLiveHaloOverride();      /* -1 使用元素配置；0 / 1 为 BOOT 短按覆盖 */
void bflyLiveReportHalo(int halo); /* 元素上报当前生效的辉光，供首次按键翻转 */

/* 通用 BOOT 事件计数器（单调递增；无 BOOT 的板 / 非 Waveshare 恒为 0）。
 * 元素保存上次已消费值，发现计数变化即触发自己的交互；不要要求清零。
 * 短按 = 释放时按下 <600ms；长按 = 按住 ≥600ms 后释放；双击 = 两次短按
 * 释放间隔 ≤650ms。原有“短按切辉光 / 长按切镜像”行为保持不变。
 *
 * 另有 IO18 / KEY3 用户键（GPIO18，active low，Waveshare 板）：
 * bflyLiveKey3ShortPressCount()/bflyLiveKey3LongPressCount()。按键用主循环
 * 高频轮询 + GPIO 中断锁定边沿，即使高帧耗时期间短按也不会漏；主循环每轮
 * 调用 bflyLiveButtonPoll() 处理锁存事件。 */
uint32_t bflyLiveShortPressCount();
uint32_t bflyLiveLongPressCount();
uint32_t bflyLiveDoublePressCount();
uint32_t bflyLiveKey3ShortPressCount();
uint32_t bflyLiveKey3LongPressCount();
/* 高频按键轮询（每个 loop 调一次；bflyLiveTick 内也会兜底调用一次）。 */
void bflyLiveButtonPoll(uint32_t nowMs);
/* 场景世代：每次 sceneEnter() → bflyLiveResetScene() 递增。元素发现世代变化时
 * 应把自己的互动状态（如雪人已堆进度）重置，并把上述计数器同步为当前值，
 * 避免把上一场景的按键在进入本场景时补触发。 */
uint32_t bflyLiveSceneEpoch();

/* 首页场景参数：把 AppState.bflyCfg 的 CSV（99 项）解析进 float 数组；返回写入数量。 */
int bflyParseCsvConfig(const char *csv, float *out, int maxValues);

/* 首页 / 自定义单蝴蝶场景下发的全局配置覆盖：非空时 elButterfly 忽略代码里的
   硬编码配置，改用首页调参结果；空串 / 无效输入自动清除覆盖。 */
void bflyLiveSetCsvConfig(const char *csv);
const float *bflyLiveConfigOverride();

/* 首页「蝴蝶大小」覆盖（16..160，0 = 不覆盖，沿用调用方 / 场景源码的 size）。 */
void bflyLiveSetSizeOverride(int size);
int bflyLiveSizeOverride();

/* 96 颗共享粒子池：元素按 owner 生成 / 绘制自己的那部分。 */
float bflyPoolUseFrame(float tt);  /* 每个新时间戳推进一次；返回本帧 dt，同帧重复调用返回同一 dt */
void bflyPoolReset();
void bflyPoolClearOwner(int owner);
int bflyPoolEmit(int owner, float rate, float dt, bool emitting);
int bflyPoolNextWing(int owner);
bool bflyPoolSpawn(int owner, float x, float y, float vx, float vy,
                   float life, float size, float grav, float r, float g, float b, float ph);
void bflyPoolDrawOwner(int owner, float glow);
int bflyPoolCount();
