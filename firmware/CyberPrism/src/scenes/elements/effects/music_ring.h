/**
 * 特效 · 音频律动频谱环（music-ring，固件元素包）
 *
 * 真实音频模式（真机有 SD 卡 / 扬声器时，由 music_audio.h 提供数据）：
 *   - 每帧先 musicAudioMarkActive() 喂心跳；musicAudioReady() 为真时，
 *     用 musicAudioSpectrum() 的 64 段 0..1 频谱、musicAudioLevel() 的响度
 *     替换模拟源，仍做快起慢落 + 节拍脉冲；标题 / 序号 / 曲目数 / 进度 /
 *     时长 / 播放暂停 / 当前与下一句 LRC 都来自 music_audio。
 *   - 真实模式按 SD 曲库播放，mrTrack 不参与（仅 fallback 模拟用）。
 *   - 暂停（musicAudioPaused）等非播放状态显示播放三角，播放中显示暂停符。
 * fallback（无 SD / 无曲目 / 音频服务未就绪）：
 *   - 保持原视觉模拟：120BPM mpMockAudio → 64 段频谱，3 首演示歌单
 *     （214/186/241s = 641s 循环）、演示歌词与进度；time=tt*speed+phase 推演。
 *
 * - 所有几何按参考 ring.c / 网页的 480×480 设计坐标书写，sc = size / 240
 *   映射到 320 逻辑坐标系（scene_gfx 自动处理 480 原生缩放与全局镜像）。
 * - 64 根光条用 2~3 段锥形四边形（sceneTri）+ 末端高光珠（sceneCircle）
 *   近似参考的径向胶囊；核心用分层圆近似径向渐变；基环用一圈小圆点。
 * - 文字：music_ring_font.h 为参考 font16.h 的完整 7542 字模（95 ASCII +
 *   GB2312 一级/二级 6763 汉字 + 684 符号），base64 按字懒解码、不展开整表；
 *   任意 GB2312 中文曲名 / LRC 与 ASCII 都可显示，原演示歌词全部保留。
 *   按「逻辑像素」16 行 1:1 扫描（默认 size=160 时 480 原生下 24px 高），
 *   行内 run + 相邻行纵向合并成 sceneRect；下句用 0.75×（JS 为 0.66×）。
 * - 可选 IMU：bflyLiveGetTilt() 提供视差与轻微压扁（无 IMU 的板子会拿到
 *   合成慢摆）；元素内镜像 mrMirror 会把整幅画面（含点阵字）水平翻转。
 * - 顶部歌名 / 播放状态 / 当前播放·总数可配置（mrShowTitle / mrShowState /
 *   mrShowCount，默认关闭不展示）；歌名超出单行时最多换 3 行。
 * - 歌词展示效果 mrLyricFx：0 通用 / 1 粒子消散（IMU 联动）/ 2 从顶部掉落；
 *   mrLyricGrad + mrLyricColor2 支持当前 / 下一句逐字渐变（默认关闭）。
 * - cfg 为 nullptr 时回退 MR_RING_DEFAULT_CFG；入口先读 ELEM_CFG_RING
 *   首页覆盖，CSV 顺序 [bright, react, radius, lyricSize, lyricR, lyricG,
 *   lyricB, showLyric, mirror, track, showTitle, showState, showCount,
 *   lyricFx, lyricGrad, lyric2R, lyric2G, lyric2B] 与 JS configValues()
 *   完全一致；旧 10 / 13 项配置与旧场景调用自动兼容。
 */
#pragma once

/** 元素唯一 ID（JS / C++ 共用）：effects&MusicRing001 */
#define EL_UID_MUSIC_RING "effects&MusicRing001"

#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include "../../music_audio.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

#include "music_ring_font.h"

#define MR_RING_PI 3.14159265358979f
#define MR_RING_TAU 6.28318530717959f
#define MR_RING_BINS 64
#define MR_RING_TRACK_COUNT 3
#define MR_RING_CYCLE 641        /* 214 + 186 + 241 */
#define MR_RING_CFG_LEN 18
#define MR_RING_CFG_LEGACY_LEN 10
#define MR_RING_CFG_V2_LEN 13
#define MR_RING_LYRIC_GLYPH_MAX 160
#define MR_RING_TITLE_MAX_LINES 3
#define MR_RING_TITLE_LINE_MAX 192
#define MR_RING_WARM_STEPS 48
#define MR_RING_WARM_DT (1.0f / 30.0f)

/* 点阵字降采样阈值：逻辑像素被字模亮格覆盖到该比例才点亮（0~1）。 */
#ifndef MR_RING_TEXT_COVER
#define MR_RING_TEXT_COVER 0.40f
#endif

/* 点阵字每行 run 缓冲上限（16 宽字模一行最多 8 段；放大字号时仍 < 32）。 */
#define MR_RING_RUN_MAX 32

/* ---- 扁平配置索引（与 apps/elements/effects/music-ring.js configValues 一致） ---- */
#define MR_RING_CFG_BRIGHT 0
#define MR_RING_CFG_REACT 1
#define MR_RING_CFG_RADIUS 2
#define MR_RING_CFG_LYRIC_SIZE 3
#define MR_RING_CFG_LYRIC_R 4
#define MR_RING_CFG_LYRIC_G 5
#define MR_RING_CFG_LYRIC_B 6
#define MR_RING_CFG_SHOW_LYRIC 7
#define MR_RING_CFG_MIRROR 8
#define MR_RING_CFG_TRACK 9
#define MR_RING_CFG_SHOW_TITLE 10
#define MR_RING_CFG_SHOW_STATE 11
#define MR_RING_CFG_SHOW_COUNT 12
#define MR_RING_CFG_LYRIC_FX 13
#define MR_RING_CFG_LYRIC_GRAD 14
#define MR_RING_CFG_LYRIC2_R 15
#define MR_RING_CFG_LYRIC2_G 16
#define MR_RING_CFG_LYRIC2_B 17

static const float MR_RING_DEFAULT_CFG[MR_RING_CFG_LEN] = {
  255.0f, 1.0f, 0.160f, 1.0f, 255.0f, 236.0f, 168.0f, 1.0f, 0.0f, 0.0f,
  0.0f, 0.0f, 0.0f,
  0.0f, 0.0f, 255.0f, 143.0f, 184.0f
};

/* ------------------------------------------------------------------ */
/* 演示曲库（与参考网页 MR_PLAYLIST / JS MR_PLAYLIST 一致）                */
/* ------------------------------------------------------------------ */

static const char *const MR_RING_TITLES[MR_RING_TRACK_COUNT] = {
  "夜航鲸", "薄荷汽水", "星尘列车"
};
static const int MR_RING_TOTAL[MR_RING_TRACK_COUNT] = { 214, 186, 241 };
static const int MR_RING_LRC_N[MR_RING_TRACK_COUNT] = { 18, 17, 18 };

static const float MR_RING_LRC0_T[18] = {
  0.0f, 11.0f, 21.0f, 31.0f, 42.0f, 52.0f, 62.0f, 72.0f, 85.0f,
  95.0f, 105.0f, 115.0f, 130.0f, 140.0f, 150.0f, 160.0f, 172.0f, 182.0f
};
static const char *const MR_RING_LRC0_S[18] = {
  "夜色把城市折成一片海", "霓虹在水面慢慢散开", "我听见鲸在楼宇之间歌唱",
  "每一次呼吸都染成深蓝", "你站在天台的边缘发呆", "风把星光吹成碎屑",
  "如果整座城市都入睡", "就让我替你守这一夜", "海浪在耳朵里涨潮",
  "灯光像鱼群穿过街道", "我们把名字写进泡泡", "让它一直漂到天亮",
  "夜色把城市折成一片海", "霓虹在水面慢慢散开", "我听见鲸在楼宇之间歌唱",
  "每一次呼吸都染成深蓝", "如果整座城市都入睡", "就让我替你守这一夜"
};

static const float MR_RING_LRC1_T[17] = {
  0.0f, 9.0f, 18.0f, 27.0f, 38.0f, 48.0f, 58.0f, 68.0f, 80.0f,
  91.0f, 101.0f, 112.0f, 123.0f, 136.0f, 147.0f, 158.0f, 170.0f
};
static const char *const MR_RING_LRC1_S[17] = {
  "把夏天拧开一瓶汽水", "气泡沿着吸管往上跑", "薄荷味的阳光洒在肩膀",
  "脚步踩出轻快的拍子", "冰块碰杯叮当作响", "我们不说太远的事情",
  "只说今天要去哪里", "风把笑声吹成一条河", "流过整条老街的午后",
  "把夏天拧开一瓶汽水", "气泡沿着吸管往上跑", "薄荷味的阳光洒在肩膀",
  "脚步踩出轻快的拍子", "冰块碰杯叮当作响", "我们不说太远的事情",
  "只说今天要去哪里", "风把笑声吹成一条河"
};

static const float MR_RING_LRC2_T[18] = {
  0.0f, 12.0f, 24.0f, 36.0f, 49.0f, 61.0f, 73.0f, 85.0f, 99.0f,
  111.0f, 123.0f, 135.0f, 150.0f, 162.0f, 174.0f, 186.0f, 200.0f, 212.0f
};
static const char *const MR_RING_LRC2_S[18] = {
  "列车驶出最后的站台", "隧道尽头是整片星海", "车窗映出我安静的脸",
  "像一颗尘埃在发光", "轨道穿过猎户的肩膀", "广播念着陌生的站名",
  "有人在车厢里轻轻哼唱", "把寂寞唱成了摇篮曲", "如果终点没有名字",
  "我们就一直坐下去", "让时间在窗外拉成线", "把夜空缝成一条围巾",
  "列车驶出最后的站台", "隧道尽头是整片星海", "车窗映出我安静的脸",
  "像一颗尘埃在发光", "如果终点没有名字", "我们就一直坐下去"
};

static const float *mrRingLrcTimes(int ti) {
  if (ti == 0) return MR_RING_LRC0_T;
  if (ti == 1) return MR_RING_LRC1_T;
  return MR_RING_LRC2_T;
}

static const char *const *mrRingLrcLines(int ti) {
  if (ti == 0) return MR_RING_LRC0_S;
  if (ti == 1) return MR_RING_LRC1_S;
  return MR_RING_LRC2_S;
}

/* ------------------------------------------------------------------ */
/* 基础工具                                                           */
/* ------------------------------------------------------------------ */

static float mrRingClamp(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static int mrRingRound(float v) {
  return (int)floorf(v + 0.5f);
}

/** 读取 float 配置并夹取范围（NaN 用默认值）。 */
static float mrRingCfgRead(const float *cfg, int idx, float lo, float hi, float def) {
  float v = cfg[idx];
  if (!(v == v)) v = def;
  return v < lo ? lo : (v > hi ? hi : v);
}

/** 读取可缺省的布尔配置（旧 10 项配置没有尾部开关，越界时返回默认 0）。 */
static int mrRingCfgFlag(const float *cfg, int cfgN, int idx, int def) {
  if (!cfg || idx < 0 || idx >= cfgN) return def;
  float v = cfg[idx];
  if (!(v == v)) return def;
  return v >= 0.5f ? 1 : 0;
}

/** 读取可缺省的数值配置（旧 10/13 项配置没有末尾字段时返回默认值）。 */
static float mrRingCfgReadN(const float *cfg, int cfgN, int idx, float lo, float hi, float def) {
  if (!cfg || idx < 0 || idx >= cfgN) return def;
  float v = cfg[idx];
  if (!(v == v)) v = def;
  return v < lo ? lo : (v > hi ? hi : v);
}

/** 自定义 RGB 颜色并乘上 mrBright。gain 允许略大于 1，通道最终夹到 255。 */
static uint16_t mrRingColor(int bright, float r, float g, float b, float gain) {
  float k = ((float)bright / 255.0f) * (gain < 0.0f ? 0.0f : gain);
  int rr = mrRingRound(r * k);
  int gg = mrRingRound(g * k);
  int bb = mrRingRound(b * k);
  if (rr < 0) rr = 0; else if (rr > 255) rr = 255;
  if (gg < 0) gg = 0; else if (gg > 255) gg = 255;
  if (bb < 0) bb = 0; else if (bb > 255) bb = 255;
  return sceneRGB((uint8_t)rr, (uint8_t)gg, (uint8_t)bb);
}

/** 参考网页 mpHSV：h 0..6，s / v 0..1 → rgb 0..1。 */
static void mrRingHsv(float h, float s, float v, float *r, float *g, float *b) {
  h -= 6.0f * floorf(h / 6.0f);
  int i = (int)h;
  float f = h - (float)i;
  float p = v * (1.0f - s);
  float q = v * (1.0f - s * f);
  float t = v * (1.0f - s * (1.0f - f));
  switch (i % 6) {
    case 0: *r = v; *g = t; *b = p; break;
    case 1: *r = q; *g = v; *b = p; break;
    case 2: *r = p; *g = v; *b = t; break;
    case 3: *r = p; *g = q; *b = v; break;
    case 4: *r = t; *g = p; *b = v; break;
    default: *r = v; *g = p; *b = q; break;
  }
}

/* ------------------------------------------------------------------ */
/* 时间轴 / 歌词                                                      */
/* ------------------------------------------------------------------ */

/** time = tt*speed + phase 在 641s 循环里的位置；mrTrack 是循环里的第一首。 */
static void mrRingTimeline(float time, int startIdx, int *tiOut, float *posOut) {
  float cyc = fmodf(time, (float)MR_RING_CYCLE);
  if (cyc < 0.0f) cyc += (float)MR_RING_CYCLE;
  float pos = cyc;
  for (int k = 0; k < MR_RING_TRACK_COUNT; k++) {
    int ti = (startIdx + k) % MR_RING_TRACK_COUNT;
    if (pos < (float)MR_RING_TOTAL[ti]) {
      *tiOut = ti;
      *posOut = pos;
      return;
    }
    pos -= (float)MR_RING_TOTAL[ti];
  }
  int last = (startIdx + MR_RING_TRACK_COUNT - 1) % MR_RING_TRACK_COUNT;
  *tiOut = last;
  *posOut = (float)MR_RING_TOTAL[last] - 0.001f;
}

static void mrRingSeekLyric(int ti, float pos, const char **cur, const char **next,
                            float *ageOut, float *phaseOut) {
  const char *const *lines = mrRingLrcLines(ti);
  const float *times = mrRingLrcTimes(ti);
  int n = MR_RING_LRC_N[ti];
  int idx = -1;
  *cur = "";
  *next = "";
  if (ageOut) *ageOut = 0.0f;
  if (phaseOut) *phaseOut = 0.0f;
  for (int i = 0; i < n; i++) {
    if (times[i] <= pos) {
      *cur = lines[i];
      *next = (i + 1 < n) ? lines[i + 1] : "";
      idx = i;
    } else {
      break;
    }
  }
  if (idx >= 0) {
    float start = times[idx];
    float end = (idx + 1 < n) ? times[idx + 1] : (float)MR_RING_TOTAL[ti];
    float age = pos - start;
    if (age < 0.0f) age = 0.0f;
    if (ageOut) *ageOut = age;
    if (phaseOut && end > start) {
      float p = age / (end - start);
      if (p < 0.0f) p = 0.0f;
      if (p > 1.0f) p = 1.0f;
      *phaseOut = p;
    }
  }
}

/* ------------------------------------------------------------------ */
/* 程序化模拟音频：参考网页 mpMockAudio / mpUpdate 的 C++ 版              */
/* ------------------------------------------------------------------ */

typedef struct {
  float spec[MR_RING_BINS];   /* 平滑后的 64 段频谱 0..1（真实 / 模拟共用） */
  float level, levelRaw;      /* 整体响度 */
  float avg;                  /* 慢速平均，用来判节拍 */
  float pulse;                /* 节拍脉冲 1 → 0 */
  float beatCd;
  float time;                 /* 上一次更新时的场景时间 */
  int startIdx;               /* fallback：mrTrack 起始曲；真实模式为 -1 */
  bool ready;
  bool realMode;              /* true = 当前平滑状态接的是 music_audio 真实数据 */
} mrRingAudio_t;

static mrRingAudio_t mrRingAudio;   /* 只属于本元素；约 288 字节（64 段频谱 + 平滑状态） */

static void mrRingMockSpectrum(float bt, float *tgt, float *levelRaw) {
  const float kick = expf(-fmodf(bt * 2.0f, 1.0f) * 7.5f);
  const float hat = expf(-fmodf(bt * 8.0f, 1.0f) * 14.0f);
  const float snare = expf(-fmodf(bt * 1.0f, 1.0f) * 11.0f);
  const float melPos = 20.0f + 15.0f * sinf(bt * 0.37f + 1.1f) + 5.0f * sinf(bt * 0.13f);
  const float melEnv = 0.55f + 0.45f * sinf(bt * 2.4f + 0.7f);
  const float chord = 0.5f + 0.5f * sinf(bt * 0.21f + 0.4f);
  for (int b = 0; b < MR_RING_BINS; b++) {
    float lo = 1.0f - (float)b / 14.0f;
    if (lo < 0.0f) lo = 0.0f;
    float dm = (float)b - 27.0f;
    float mid = expf(-(dm * dm) / 98.0f) * (0.50f + 0.50f * chord);
    float top = ((float)b - 36.0f) / 28.0f;
    if (top < 0.0f) top = 0.0f;
    float dme = (float)b - melPos;
    float mel = expf(-(dme * dme) / 13.0f) * melEnv;
    float body = 0.16f + 0.10f * sinf(bt * 0.9f + (float)b * 0.35f);
    float v = 0.62f * kick * lo + 0.34f * snare * lo * 0.55f + 0.52f * mid
            + 0.40f * mel + 0.22f * hat * top + body;
    tgt[b] = v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
  }
  float lv = 0.52f * kick + 0.30f * melEnv + 0.12f * hat + 0.20f * chord;
  *levelRaw = lv > 1.0f ? 1.0f : lv;
}

/**
 * 参考 mpUpdate 的一步：快起慢落 + 节拍脉冲检测。
 * tgt / levelRaw 来自模拟音频或真实音频；playing=0（真实暂停）时不触发新节拍。
 */
static void mrRingSmoothStep(mrRingAudio_t *st, const float *tgt, float levelRaw,
                             int playing, float dt) {
  float ea = 1.0f - expf(-dt / 0.045f);
  float ed = 1.0f - expf(-dt / 0.26f);
  for (int i = 0; i < MR_RING_BINS; i++) {
    float d = tgt[i] - st->spec[i];
    st->spec[i] += d * (d > 0.0f ? ea : ed);
  }
  st->level += (levelRaw - st->level) * (1.0f - expf(-dt / 0.05f));
  st->levelRaw = levelRaw;
  st->avg += (st->level - st->avg) * dt * 0.8f;
  if (playing && st->level > st->avg * 1.30f + 0.015f && st->beatCd <= 0.0f) {
    st->pulse = 1.0f;
    st->beatCd = 0.16f;
  }
  if (st->beatCd > 0.0f) st->beatCd -= dt;
  st->pulse -= st->pulse * dt * 3.4f;
  if (st->pulse < 0.0f) st->pulse = 0.0f;
}

/** 模拟音频一步：先算 mpMockAudio 目标，再走同一套平滑。 */
static void mrRingSimStep(mrRingAudio_t *st, float bt, float dt) {
  float tgt[MR_RING_BINS];
  float levelRaw = 0.0f;
  mrRingMockSpectrum(bt, tgt, &levelRaw);
  mrRingSmoothStep(st, tgt, levelRaw, 1, dt);
}

/** 首帧 / 时间跳变 / 切曲时的 1.6s 预热，保证静止首帧也有完整平滑频谱。 */
static void mrRingWarmAudio(mrRingAudio_t *st, float time, int startIdx) {
  for (int i = 0; i < MR_RING_BINS; i++) st->spec[i] = 0.0f;
  st->level = 0.0f;
  st->levelRaw = 0.0f;
  st->avg = 0.0f;
  st->pulse = 0.0f;
  st->beatCd = 0.0f;
  for (int i = 1; i <= MR_RING_WARM_STEPS; i++) {
    float ts = time - (float)(MR_RING_WARM_STEPS - i) * MR_RING_WARM_DT;
    int ti = startIdx;
    float pos = 0.0f;
    mrRingTimeline(ts, startIdx, &ti, &pos);
    mrRingSimStep(st, pos, MR_RING_WARM_DT);
  }
  st->time = time;
  st->startIdx = startIdx;
  st->ready = true;
  st->realMode = false;
}

/** fallback 模拟音频：按 time=tt*speed+phase 推演演示歌单并预热 1.6s。 */
static void mrRingUpdateAudioMock(mrRingAudio_t *st, float time, int startIdx) {
  float delta = time - st->time;
  if (st->realMode || !st->ready || st->startIdx != startIdx || delta < 0.0f || delta > 0.25f) {
    mrRingWarmAudio(st, time, startIdx);
    return;
  }
  if (delta > 0.0002f) {
    int ti = startIdx;
    float pos = 0.0f;
    mrRingTimeline(time, startIdx, &ti, &pos);
    mrRingSimStep(st, pos, delta > 0.1f ? 0.1f : delta);
    st->time = time;
  }
}

/**
 * 真实音频：target 来自 musicAudioSpectrum()，levelRaw 来自 musicAudioLevel()，
 * playing 来自 musicAudioPlaying()（暂停时不触发新节拍）。仍做快起慢落 + 脉冲。
 *
 * 首帧 / 从 fallback 切到真实 / 场景时间跳变时，直接把平滑状态对齐到当前
 * 真实频谱与响度（不跑模拟预热，也不会沿用演示歌单的节拍相位）；之后每帧
 * 只按场景时间步长 dt 推进平滑。真实模式的曲名/歌词/进度/时间不走
 * mrRingTimeline()，全部从 music_audio.h 读取。
 */
static void mrRingUpdateAudioReal(mrRingAudio_t *st, float time, const float *raw, int rawN,
                                  float levelRaw, int playing) {
  float tgt[MR_RING_BINS];
  if (rawN < 0) rawN = 0;
  if (rawN > MR_RING_BINS) rawN = MR_RING_BINS;
  for (int i = 0; i < MR_RING_BINS; i++) {
    float v = (raw && i < rawN) ? raw[i] : 0.0f;
    if (!(v == v)) v = 0.0f;
    tgt[i] = v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
  }
  float lv = levelRaw;
  if (!(lv == lv)) lv = 0.0f;
  lv = lv < 0.0f ? 0.0f : (lv > 1.0f ? 1.0f : lv);

  float delta = time - st->time;
  if (!st->ready || !st->realMode || delta < 0.0f || delta > 0.25f) {
    for (int i = 0; i < MR_RING_BINS; i++) st->spec[i] = tgt[i];
    st->level = lv;
    st->levelRaw = lv;
    st->avg = lv;
    st->pulse = 0.0f;
    st->beatCd = 0.0f;
    st->time = time;
    st->startIdx = -1;
    st->ready = true;
    st->realMode = true;
    return;
  }
  if (delta > 0.0002f) {
    mrRingSmoothStep(st, tgt, lv, playing, delta > 0.1f ? 0.1f : delta);
    st->time = time;
  }
}

/* ------------------------------------------------------------------ */
/* 点阵字：码点查找 / 宽度 / 自适应 / 镜像扫描合并亮格                    */
/* ------------------------------------------------------------------ */

static int mrRingGlyphIndex(uint16_t cp) {
  int lo = 0;
  int hi = MR_RING_FONT_COUNT - 1;
  while (lo <= hi) {
    int mid = (lo + hi) >> 1;
    uint16_t v = MR_RING_FONT_CP[mid];
    if (v == cp) return mid;
    if (v < cp) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

static int mrRingGlyphWidth(uint16_t cp) {
  int gi = mrRingGlyphIndex(cp);
  return gi >= 0 ? (int)MR_RING_FONT_W[gi] : 16;
}

/* ---- 完整字模 base64 位图懒解码（参考 ring.c 的 font_byte / glyph_rows） ----
 * 完整 7542 字模若展开成 uint16[7542][16] 需要 241KB RAM / 源文件更大；这里
 * 保留参考的 base64 位图（只读 ~322KB），绘制到哪个字就只解哪 16 行（32B），
 * 不缓存、不分配，整表不占 RAM。 */

static inline int mrRingB64Val(unsigned char c) {
  if (c >= 'A' && c <= 'Z') return (int)(c - 'A');
  if (c >= 'a' && c <= 'z') return (int)(c - 'a') + 26;
  if (c >= '0' && c <= '9') return (int)(c - '0') + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return 0;
}

/** 第 bo 个位图字节：每 3 个 base64 字符 → 18 bit → 按 6bit 窗口取 8bit。 */
static uint8_t mrRingFontByte(size_t bo) {
  size_t bit = bo * 8u;
  size_t ci = bit / 6u;
  int sh = (int)(bit % 6u);
  int a = mrRingB64Val((unsigned char)MR_RING_FONT_B64[ci]);
  int b = mrRingB64Val((unsigned char)MR_RING_FONT_B64[ci + 1]);
  int c = mrRingB64Val((unsigned char)MR_RING_FONT_B64[ci + 2]);
  uint32_t v = ((uint32_t)a << 12) | ((uint32_t)b << 6) | (uint32_t)c;
  return (uint8_t)((v >> (10 - sh)) & 0xFFu);
}

/** 解出第 gi 个字形：16 行 × 16 bit，bit15 为最左像素。 */
static void mrRingGlyphRows(int gi, uint16_t *out) {
  for (int r = 0; r < 16; r++) {
    size_t bo = (size_t)gi * 32u + (size_t)r * 2u;
    out[r] = (uint16_t)(((uint16_t)mrRingFontByte(bo) << 8) |
                        (uint16_t)mrRingFontByte(bo + 1u));
  }
}

/** UTF-8 → 下一个码点（只处理 BMP，与参考 ring.c 的 utf8_next 同款）。 */
static int mrRingUtf8Next(const char *s, int *i) {
  const unsigned char *p = (const unsigned char *)s + *i;
  unsigned c = p[0];
  if (c == 0) return -1;
  if (c < 0x80) {
    *i += 1;
    return (int)c;
  }
  if ((c & 0xE0) == 0xC0) {
    if (p[1] == 0 || (p[1] & 0xC0) != 0x80) {
      *i += 1;
      return 0xFFFD;
    }
    *i += 2;
    return (int)(((c & 0x1Fu) << 6) | (p[1] & 0x3Fu));
  }
  if ((c & 0xF0) == 0xE0) {
    if (p[1] == 0 || (p[2] == 0) || (p[1] & 0xC0) != 0x80 || (p[2] & 0xC0) != 0x80) {
      *i += 1;
      return 0xFFFD;
    }
    *i += 3;
    return (int)(((c & 0x0Fu) << 12) | ((p[1] & 0x3Fu) << 6) | (p[2] & 0x3Fu));
  }
  if ((c & 0xF8) == 0xF0) {
    *i += 4;
    return 0xFFFD;
  }
  *i += 1;
  return 0xFFFD;
}

/**
 * 文字的「逻辑像素」宽度：fontPx = 16 时 16×16 点阵 1:1 逐格绘制。
 *
 * 为什么 C++ 不直接按设计坐标 16px 缩放：场景逻辑画布只有 320，而参考的
 * 480 画布随 size 变为 320 逻辑后，16px 的汉字只剩 ~10.7 个逻辑像素，
 * 16×16 点阵降采样后笔画会断开。这里让正文字号在默认 size=160 时保持
 * 16 个逻辑行（480 原生下是 24px），既保住点阵字的可读性，又仍随
 * size / lyricSize 等比缩放；位置与参考布局对齐（见 elMusicRing 注释）。
 */
static float mrRingTextWidthPx(const char *s, float fontPx) {
  if (!s) return 0.0f;
  int i = 0;
  float w = 0.0f;
  float unit = fontPx / 16.0f;
  while (1) {
    int cp = mrRingUtf8Next(s, &i);
    if (cp < 0) break;
    w += (float)mrRingGlyphWidth((uint16_t)cp) * unit;
  }
  return w;
}

/**
 * 适配宽度（与 JS fitLine 同策略）：先等比缩小，缩到 minRatio 仍放不下就
 * 截断并补「…」。返回实际字号（逻辑像素）；结果写入 out。
 */
static float mrRingFitFont(const char *src, float baseFontPx, float maxWidth,
                           char *out, int outSize, float minRatio) {
  if (!src) src = "";
  if (!out || outSize < 2) return baseFontPx;
  float tw = mrRingTextWidthPx(src, baseFontPx);
  float fp = baseFontPx;
  int copyFull = 1;
  if (tw > maxWidth && tw > 0.0001f) {
    fp = baseFontPx * maxWidth / tw;
    if (fp < baseFontPx * minRatio) {
      fp = baseFontPx * minRatio;
      copyFull = 0;
    }
  }
  if (copyFull) {
    int n = 0;
    while (src[n] && n < outSize - 1) {
      out[n] = src[n];
      n++;
    }
    out[n] = 0;
    return fp;
  }
  float unit = fp / 16.0f;
  float ellW = mrRingTextWidthPx("\xE2\x80\xA6", fp);
  int i = 0;
  int outLen = 0;
  float w = 0.0f;
  while (src[i]) {
    int start = i;
    int cp = mrRingUtf8Next(src, &i);
    if (cp < 0) break;
    int chunk = i - start;
    float gw = (float)mrRingGlyphWidth((uint16_t)cp) * unit;
    if (outLen > 0 && w + gw + ellW > maxWidth) break;
    if (outLen + chunk + 3 >= outSize) break;
    for (int k = 0; k < chunk; k++) out[outLen + k] = src[start + k];
    outLen += chunk;
    w += gw;
  }
  out[outLen++] = (char)0xE2;
  out[outLen++] = (char)0x80;
  out[outLen++] = (char)0xA6;
  out[outLen] = 0;
  return fp;
}

/* ---- 歌名换行（最多 MR_RING_TITLE_MAX_LINES 行） --------------------------
 * 中文逐字可断，英文/数字连续串保持整词；优先整词换行，超长单词会由
 * mrRingFitFont 再适配。末尾放不下时末行截断并补「…」。 */

static float mrRingRangeWidth(const char *s, int from, int to, float fontPx) {
  float w = 0.0f;
  float unit = fontPx / 16.0f;
  int i = from;
  while (i < to && s[i]) {
    int cp = mrRingUtf8Next(s, &i);
    if (cp < 0) break;
    w += (float)mrRingGlyphWidth((uint16_t)cp) * unit;
  }
  return w;
}

static int mrRingPrevUtf8(const char *s, int end) {
  int i;
  if (end <= 0) return 0;
  i = end - 1;
  while (i > 0 && (((unsigned char)s[i]) & 0xC0) == 0x80) i--;
  return i;
}

static void mrRingAppendEllipsis(char *line, int cap, float fontPx, float maxWidth) {
  size_t n;
  if (!line || cap < 5) return;
  n = strlen(line);
  if (n > (size_t)cap - 4u) n = (size_t)cap - 4u;
  while (n > 0) {
    char probe[MR_RING_TITLE_LINE_MAX + 4];
    if (n + 4 > sizeof(probe)) break;
    memcpy(probe, line, n);
    probe[n] = (char)0xE2;
    probe[n + 1] = (char)0x80;
    probe[n + 2] = (char)0xA6;
    probe[n + 3] = 0;
    if (mrRingTextWidthPx(probe, fontPx) <= maxWidth) break;
    n = (size_t)mrRingPrevUtf8(line, (int)n);
  }
  line[n] = (char)0xE2;
  line[n + 1] = (char)0x80;
  line[n + 2] = (char)0xA6;
  line[n + 3] = 0;
}

/**
 * 返回写入的行数；truncated 非空时写入是否还有未展示内容（末行已补 …）。
 * lines 的行缓冲为 MR_RING_TITLE_LINE_MAX 字节。
 */
static int mrRingWrapTitle(const char *src, float fontPx, float maxWidth,
                           char lines[][MR_RING_TITLE_LINE_MAX], int maxLines,
                           int *truncated) {
  static const int kMaxUnits = 192;
  short us[kMaxUnits];
  short ue[kMaxUnits];
  int un = 0;
  int len;
  int k = 0;
  int ui = 0;
  int nLines = 0;
  const int cap = MR_RING_TITLE_LINE_MAX;

  if (truncated) *truncated = 0;
  if (!src || !src[0] || maxLines <= 0) return 0;
  len = (int)strlen(src);
  while (k < len && un < kMaxUnits) {
    while (k < len && (src[k] == ' ' || src[k] == '\t' || src[k] == '\n' || src[k] == '\r')) k++;
    if (k >= len) break;
    {
      int st = k;
      unsigned char c = (unsigned char)src[k];
      if (c < 0x80) {
        /* 连续英文/数字/符号串保持整词，不在单词中间换行。 */
        while (k < len && (unsigned char)src[k] < 0x80 &&
               src[k] != ' ' && src[k] != '\t' && src[k] != '\n' && src[k] != '\r') {
          k++;
        }
      } else {
        int before = k;
        mrRingUtf8Next(src, &k);
        if (k <= before) k = before + 1;
      }
      us[un] = (short)st;
      ue[un] = (short)k;
      un++;
    }
  }
  if (un == 0) return 0;

  while (ui < un && nLines < maxLines) {
    int first = ui;
    int last = ui;
    int st;
    int en;
    int copy;
    while (last + 1 < un) {
      float w = mrRingRangeWidth(src, us[first], ue[last + 1], fontPx);
      if (w > maxWidth) break;
      last++;
    }
    st = us[first];
    en = ue[last];
    while (en > st && (src[en - 1] == ' ' || src[en - 1] == '\t')) en--;
    copy = en - st;
    if (copy > cap - 4) copy = cap - 4;
    /* 若截到字节上限，退到 UTF-8 码点边界（下一字节是续字节则回退）。 */
    while (copy > 0 && (((unsigned char)src[st + copy]) & 0xC0) == 0x80) copy--;
    memcpy(lines[nLines], src + st, (size_t)copy);
    lines[nLines][copy] = 0;
    nLines++;
    ui = last + 1;
  }

  if (nLines >= maxLines && (ui < un || k < len)) {
    if (truncated) *truncated = 1;
    mrRingAppendEllipsis(lines[nLines - 1], cap, fontPx, maxWidth);
  }
  return nLines;
}

/* ------------------------------------------------------------------ */
/* 设计坐标 ↔ 逻辑坐标（320 坐标系），支持元素内水平镜像                    */
/* ------------------------------------------------------------------ */

static inline float mrRingScale(int size) {
  return (float)size / 240.0f;
}

/** 设计 x → 逻辑 x；mirror=1 时把整幅画面按设计中心 x=240 水平翻转。 */
static inline float mrRingFX(int ox, int size, int mirror, float dx) {
  float sc = mrRingScale(size);
  return (float)ox + ((mirror ? (480.0f - dx) : dx) - 240.0f) * sc;
}

static inline float mrRingFY(int oy, int size, float dy) {
  return (float)oy + (dy - 240.0f) * mrRingScale(size);
}

static inline void mrRingPoint(int ox, int oy, int size, int mirror, float dx, float dy,
                               int *x, int *y) {
  *x = mrRingRound(mrRingFX(ox, size, mirror, dx));
  *y = mrRingRound(mrRingFY(oy, size, dy));
}

/* ------------------------------------------------------------------ */
/* 图元辅助                                                           */
/* ------------------------------------------------------------------ */

/** 设计坐标矩形 → 逻辑 sceneRect（自动处理镜像 / 缩放）。 */
static void mrRingDesignRect(int ox, int oy, int size, int mirror,
                             float dx, float dy, float dw, float dh, uint16_t color) {
  float x0 = mrRingFX(ox, size, mirror, dx);
  float x1 = mrRingFX(ox, size, mirror, dx + dw);
  float y0 = mrRingFY(oy, size, dy);
  float y1 = mrRingFY(oy, size, dy + dh);
  int ix = mrRingRound(x0 < x1 ? x0 : x1);
  int iy = mrRingRound(y0 < y1 ? y0 : y1);
  int iw = mrRingRound(fabsf(x1 - x0));
  int ih = mrRingRound(fabsf(y1 - y0));
  if (iw < 1) iw = 1;
  if (ih < 1) ih = 1;
  sceneRect(ix, iy, iw, ih, color);
}

/** 用 4 个设计坐标点拼的四边形（2 个 sceneTri）。 */
static void mrRingQuad(int ox, int oy, int size, int mirror,
                       float ax, float ay, float bx, float by,
                       float cx, float cy, float dx, float dy, uint16_t color) {
  int x1, y1, x2, y2, x3, y3, x4, y4;
  mrRingPoint(ox, oy, size, mirror, ax, ay, &x1, &y1);
  mrRingPoint(ox, oy, size, mirror, bx, by, &x2, &y2);
  mrRingPoint(ox, oy, size, mirror, cx, cy, &x3, &y3);
  mrRingPoint(ox, oy, size, mirror, dx, dy, &x4, &y4);
  sceneTri(x1, y1, x2, y2, x3, y3, color);
  sceneTri(x1, y1, x3, y3, x4, y4, color);
}

/**
 * 光条的一段：在「环空间」（半径 r，侧向偏移 ±w）里从 r1 到 r2 的锥形四边形。
 * 环空间点 (r, u) 映射到设计坐标 (cx + cos*r - sin*u, cy + (sin*r + cos*u)*sy)。
 */
static void mrRingTaper(int ox, int oy, int size, int mirror,
                        float cxD, float cyD, float sy, float ca, float sa,
                        float r1, float r2, float w1, float w2, uint16_t color) {
  float nx = -sa;
  float ny = ca;
  float ax = cxD + ca * r1 + nx * (-w1);
  float ay = cyD + (sa * r1 + ny * (-w1)) * sy;
  float bx = cxD + ca * r2 + nx * (-w2);
  float by = cyD + (sa * r2 + ny * (-w2)) * sy;
  float cx = cxD + ca * r2 + nx * w2;
  float cy = cyD + (sa * r2 + ny * w2) * sy;
  float dx = cxD + ca * r1 + nx * w1;
  float dy = cyD + (sa * r1 + ny * w1) * sy;
  mrRingQuad(ox, oy, size, mirror, ax, ay, bx, by, cx, cy, dx, dy, color);
}

/** 绕环心铺一圈小圆点（基环 / 表圈高光的点阵版，可跟随 sy 压扁）。 */
static void mrRingDotRing(int ox, int oy, int size, int mirror,
                          float cxD, float cyD, float radiusD, float sy,
                          float dotR, int count, uint16_t color) {
  int rad = mrRingRound(dotR * mrRingScale(size));
  if (rad < 1) rad = 1;
  for (int i = 0; i < count; i++) {
    float a = MR_RING_TAU * (float)i / (float)count;
    float dx = cxD + cosf(a) * radiusD;
    float dy = cyD + sinf(a) * radiusD * sy;
    int px, py;
    mrRingPoint(ox, oy, size, mirror, dx, dy, &px, &py);
    if (px < -rad || px > 320 + rad || py < -rad || py > 320 + rad) continue;
    sceneCircle(px, py, rad, color);
  }
}

/** 高光环上的一段弧（用短折线近似，scene_gfx 没有 arc 图元）。 */
static void mrRingArc(int ox, int oy, int size, int mirror,
                      float cxD, float cyD, float radiusD, float sy,
                      float a0, float a1, int segs, uint16_t color) {
  int prevX = 0, prevY = 0;
  for (int i = 0; i <= segs; i++) {
    float a = a0 + (a1 - a0) * (float)i / (float)segs;
    float dx = cxD + cosf(a) * radiusD;
    float dy = cyD + sinf(a) * radiusD * sy;
    int px, py;
    mrRingPoint(ox, oy, size, mirror, dx, dy, &px, &py);
    if (i > 0) sceneLine(prevX, prevY, px, py, color);
    prevX = px;
    prevY = py;
  }
}

/**
 * 点阵字绘制（逻辑像素版）：xcL 为文字中心（= 元素 x），ytopL 为 16 行字模
 * 的顶边，fontPx=16 时正好 1 个逻辑像素 = 1 个字模格（480 原生下 24px 高）。
 * 每行把连续亮格合并为 sceneRect；mirror=1 时字序与字形一起水平翻转。
 * 字号 / 元素较小时（fontPx < 16）按覆盖面积阈值降采样：覆盖到
 * MR_RING_TEXT_COVER 比例才点亮，保住细笔画又不会糊成一团。
 */
static void mrRingTextL(int mirror, const char *s, float xcL, float ytopL,
                        float fontPx, uint16_t color,
                        const float *glyphDy = nullptr,
                        const uint16_t *glyphColors = nullptr) {
  if (!s || !s[0] || fontPx <= 1.5f) return;
  float unit = fontPx / 16.0f;             /* 1 个设计字模像素 → 逻辑像素 */
  float twL = mrRingTextWidthPx(s, fontPx);
  float startL = xcL - twL * 0.5f;         /* 未镜像时整行左边缘 */
  float penL = 0.0f;
  float glyphHL = 16.0f * unit;

  int i = 0;
  int gidx = 0;
  while (s[i]) {
    int cp = mrRingUtf8Next(s, &i);
    if (cp < 0) break;
    int gi = mrRingGlyphIndex((uint16_t)cp);
    int gw = gi >= 0 ? (int)MR_RING_FONT_W[gi] : 16;
    float advL = (float)gw * unit;
    if (gi >= 0) {
      float gTop = ytopL + (glyphDy ? glyphDy[gidx] : 0.0f);
      uint16_t gColor = glyphColors ? glyphColors[gidx] : color;
      /* 只解当前字的 16 行位图（32 字节），供本字所有逻辑行扫描复用。 */
      uint16_t glyphRows[16];
      mrRingGlyphRows(gi, glyphRows);
      /* 镜像时从整行右边缘往左排，并把每个字形左右翻转。 */
      float cellL = mirror ? (startL + twL - penL - advL) : (startL + penL);
      float cellW = (float)gw * unit;
      int x0 = (int)floorf(cellL);
      int x1 = (int)ceilf(cellL + cellW);
      int y0 = (int)floorf(gTop);
      int y1 = (int)ceilf(gTop + glyphHL);
      if (x0 < 0) x0 = 0;
      if (x1 > 320) x1 = 320;
      if (y0 < 0) y0 = 0;
      if (y1 > 320) y1 = 320;

      /* 每个字形：行内连续亮格先合并成横向 run，再把相邻行完全相同的
       * run 纵向合并成一根 sceneRect（点阵字图元数因此大约减半）。 */
      short runX[MR_RING_RUN_MAX];
      short runW[MR_RING_RUN_MAX];
      short runY[MR_RING_RUN_MAX];
      short runH[MR_RING_RUN_MAX];
      short curX[MR_RING_RUN_MAX];
      short curW[MR_RING_RUN_MAX];
      int pendN = 0;
      for (int ly = y0; ly < y1; ly++) {
        float dY0 = ((float)ly - gTop) / unit;
        float dY1 = ((float)ly + 1.0f - gTop) / unit;
        float cellArea = (1.0f / unit) * (1.0f / unit);
        float thresh = cellArea * MR_RING_TEXT_COVER;
        int gyA = (int)floorf(dY0);
        int gyB = (int)ceilf(dY1) - 1;
        if (gyA < 0) gyA = 0;
        if (gyB > 15) gyB = 15;
        if (gyA > gyB) continue;
        int curN = 0;
        int runStart = -1;
        for (int lx = x0; lx <= x1; lx++) {
          int on = 0;
          if (lx < x1) {
            float dX0 = ((float)lx - cellL) / unit;
            float dX1 = ((float)lx + 1.0f - cellL) / unit;
            int gxA = (int)floorf(dX0);
            int gxB = (int)ceilf(dX1) - 1;
            if (gxA < 0) gxA = 0;
            if (gxB >= gw) gxB = gw - 1;
            if (gxB > 15) gxB = 15;
            if (gxA <= gxB) {
              float cov = 0.0f;
              for (int gy = gyA; gy <= gyB; gy++) {
                uint16_t bits = glyphRows[gy];
                if (!bits) continue;
                float oy0 = dY0 > (float)gy ? dY0 : (float)gy;
                float oy1 = dY1 < (float)(gy + 1) ? dY1 : (float)(gy + 1);
                if (oy1 <= oy0) continue;
                for (int gx = gxA; gx <= gxB; gx++) {
                  int bidx = mirror ? (gw - 1 - gx) : gx;
                  if (!((bits >> (15 - bidx)) & 1u)) continue;
                  float ox0 = dX0 > (float)gx ? dX0 : (float)gx;
                  float ox1 = dX1 < (float)(gx + 1) ? dX1 : (float)(gx + 1);
                  if (ox1 > ox0) cov += (ox1 - ox0) * (oy1 - oy0);
                }
              }
              if (cov >= thresh) on = 1;
            }
          }
          if (on) {
            if (runStart < 0) runStart = lx;
          } else if (runStart >= 0) {
            int rw = lx - runStart;
            if (curN < MR_RING_RUN_MAX) {
              curX[curN] = (short)runStart;
              curW[curN] = (short)rw;
              curN++;
            } else {
              sceneRect(runStart, ly, rw, 1, gColor);
            }
            runStart = -1;
          }
        }

        if (pendN + curN > MR_RING_RUN_MAX) {
          for (int p = 0; p < pendN; p++) {
            sceneRect(runX[p], runY[p], runW[p], runH[p], gColor);
          }
          pendN = 0;
        }
        unsigned int keep = 0;
        for (int c = 0; c < curN; c++) {
          int found = -1;
          for (int p = 0; p < pendN; p++) {
            if (!(keep & (1u << p)) && runX[p] == curX[c] && runW[p] == curW[c]) {
              found = p;
              break;
            }
          }
          if (found >= 0) {
            runH[found] = (short)(runH[found] + 1);
            keep |= (1u << found);
          } else if (pendN < MR_RING_RUN_MAX) {
            runX[pendN] = curX[c];
            runW[pendN] = curW[c];
            runY[pendN] = (short)ly;
            runH[pendN] = 1;
            keep |= (1u << pendN);
            pendN++;
          } else {
            sceneRect(curX[c], ly, curW[c], 1, gColor);
          }
        }
        int nn = 0;
        for (int p = 0; p < pendN; p++) {
          if (keep & (1u << p)) {
            if (nn != p) {
              runX[nn] = runX[p];
              runW[nn] = runW[p];
              runY[nn] = runY[p];
              runH[nn] = runH[p];
            }
            nn++;
          } else {
            sceneRect(runX[p], runY[p], runW[p], runH[p], gColor);
          }
        }
        pendN = nn;
      }
      for (int p = 0; p < pendN; p++) {
        sceneRect(runX[p], runY[p], runW[p], runH[p], gColor);
      }
    }
    penL += advL;
    gidx++;
  }
}

/* ---- 歌词展示效果：渐变配色 / 逐字参数 / 粒子消散（IMU 联动） ---- */

static float mrRingHash01(int n) {
  unsigned int x = (unsigned int)n * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28) + 4)) ^ x) * 277803737u;
  x = (x >> 22) ^ x;
  return (float)(x & 0xFFFFFFu) / 16777216.0f;
}

static float mrRingEaseOutBounce(float x) {
  const float n1 = 7.5625f;
  const float d1 = 2.75f;
  if (x < 1.0f / d1) return n1 * x * x;
  if (x < 2.0f / d1) { x -= 1.5f / d1; return n1 * x * x + 0.75f; }
  if (x < 2.5f / d1) { x -= 2.25f / d1; return n1 * x * x + 0.9375f; }
  x -= 2.625f / d1;
  return n1 * x * x + 0.984375f;
}

static int mrRingGlyphCount(const char *s) {
  int i = 0;
  int n = 0;
  if (!s) return 0;
  while (s[i]) {
    int cp = mrRingUtf8Next(s, &i);
    if (cp < 0) break;
    n++;
    if (n >= MR_RING_LYRIC_GLYPH_MAX) break;
  }
  return n;
}

static uint16_t mrRingLyricColor(int bright, float r, float g, float b,
                                 float r2, float g2, float b2,
                                 int grad, float t, float gain) {
  if (grad) {
    if (t < 0.0f) t = 0.0f;
    if (t > 1.0f) t = 1.0f;
    r += (r2 - r) * t;
    g += (g2 - g) * t;
    b += (b2 - b) * t;
  }
  return mrRingColor(bright, r, g, b, gain);
}

/**
 * 粒子消散：从当前歌词行所在区域连续飘出小光粒，随 IMU 的 roll / pitch
 * 偏移与加速；phase 0.56..1 时逐渐增多，与文字的逐字淡出同步。
 * 全部坐标是逻辑像素（320 画布）；mirror 时按行中心 xcL 水平翻转。
 */
static void mrRingLyricParticles(int mirror, const char *text, float xcL,
                                 float top, float fontPx, float phase,
                                 float roll, float pitch, int bright,
                                 float r, float g, float b,
                                 float r2, float g2, float b2, int grad) {
  float tw;
  float startL;
  int nParticles;
  if (!text || !text[0] || phase <= 0.5f) return;
  tw = mrRingTextWidthPx(text, fontPx);
  if (tw <= 1.0f) return;
  startL = xcL - tw * 0.5f;
  nParticles = (mrRingGlyphCount(text) < 3) ? 14 : 24;
  for (int k = 0; k < nParticles; k++) {
    float h1 = mrRingHash01(k * 17 + 3);
    float h2 = mrRingHash01(k * 29 + 7);
    float h3 = mrRingHash01(k * 43 + 11);
    float birth = 0.56f + 0.28f * h1;
    float u = (phase - birth) / 0.30f;
    float fx;
    float x0;
    float y0;
    float dx;
    float dy;
    float px;
    float py;
    float gain;
    int rad;
    int ix;
    int iy;
    if (u <= 0.0f || u >= 1.0f) continue;
    fx = (float)(k + 0.5f) / (float)nParticles + (h2 - 0.5f) * 0.4f / (float)nParticles;
    if (fx < 0.0f) fx = 0.0f;
    if (fx > 1.0f) fx = 1.0f;
    x0 = startL + fx * tw;
    y0 = top + (0.22f + 0.58f * h3) * fontPx;
    dx = ((h2 - 0.5f) * 18.0f + sinf(roll) * 42.0f) * u
       + sinf(u * 6.5f + (float)k) * 2.5f * u;
    dy = -(6.0f + 18.0f * h3 + fabsf(pitch) * 22.0f) * u;
    px = mirror ? (2.0f * xcL - (x0 + dx)) : (x0 + dx);
    py = y0 + dy;
    gain = (1.0f - u) * 0.92f;
    if (gain <= 0.02f) continue;
    rad = (int)floorf((0.8f + 1.3f * h1) * (fontPx / 16.0f) + 0.5f);
    if (rad < 1) rad = 1;
    ix = (int)floorf(px + 0.5f);
    iy = (int)floorf(py + 0.5f);
    if (ix < 2 || ix > 318 || iy < 2 || iy > 318) continue;
    sceneCircle(ix, iy, rad,
                mrRingLyricColor(bright, r, g, b, r2, g2, b2, grad, fx, gain));
    if (h1 > 0.58f && u < 0.72f) {
      sceneCircle(ix + (int)(sinf((float)k) * 2.0f), iy + 2, 1,
                  mrRingLyricColor(bright, r, g, b, r2, g2, b2, grad, fx, gain * 0.5f));
    }
  }
}

/* ------------------------------------------------------------------ */
/* 元素入口                                                           */
/* ------------------------------------------------------------------ */

/**
 * 音频律动频谱环。
 *   x, y   : 元素中心（320 逻辑坐标）
 *   size   : 对应 480 设计画布缩放，sc = size / 240（默认 160 铺满 320）
 *   tt     : 已乘场景速度的秒数（不再乘 speed）
 *   speed  : 元素速度；time = tt * speed + phase
 *   phase  : 时间相位偏移（秒）
 *   cfg    : 18 项 float（旧场景传 10/13 项也可：缺省字段用默认值）；nullptr 回退默认；
 *            非空 ELEM_CFG_RING 覆盖优先。cfgLen 缺省 10 用于兼容旧生成场景调用。
 *
 * 每帧先调用 musicAudioMarkActive() 喂音频服务心跳；musicAudioReady() 为真
 * 时消费真实 SD 曲库数据（mrTrack 不参与），否则按原 3 首演示歌单 fallback。
 * 调用前提：Lead 已在 setup 中 musicAudioInit()（不初始化也无妨，Ready=false）。
 */
static void elMusicRing(int x, int y, int size, float tt, float speed,
                        float phase, const float *cfg, int cfgLen = MR_RING_CFG_LEGACY_LEN) {
  /* 心跳必须每帧调用（即使无 SD / 无曲目也调用）；无心跳约 1.5s 后音频服务
     会暂停/停播，因此离开音乐场景后不会继续出声。 */
  musicAudioMarkActive();
  int cfgN = MR_RING_CFG_LEN;
  const float *ov = elemCfgGet(ELEM_CFG_RING);
  if (ov) {
    cfg = ov;
    cfgN = elemCfgGetCount(ELEM_CFG_RING);
    if (cfgN <= 0) cfgN = MR_RING_CFG_LEN;
  } else if (cfg) {
    /* 旧场景源码仍是 musicRingCfg[10] + 7 参数调用，读取开关时不得越界。 */
    cfgN = (cfgLen >= MR_RING_CFG_LEN) ? cfgLen
         : (cfgLen >= MR_RING_CFG_LEGACY_LEN ? cfgLen : MR_RING_CFG_LEGACY_LEN);
  } else {
    cfg = MR_RING_DEFAULT_CFG;
    cfgN = MR_RING_CFG_LEN;
  }
  if (size <= 0) return;

  /* ---------- 配置（顺序与 JS configValues 一致） ---------- */
  int bright = (int)(mrRingCfgRead(cfg, MR_RING_CFG_BRIGHT, 40.0f, 255.0f, 255.0f) + 0.5f);
  float react = mrRingCfgRead(cfg, MR_RING_CFG_REACT, 0.4f, 2.0f, 1.0f);
  float radius = mrRingCfgRead(cfg, MR_RING_CFG_RADIUS, 0.135f, 0.2f, 0.160f);
  float lyricSize = mrRingCfgRead(cfg, MR_RING_CFG_LYRIC_SIZE, 0.6f, 2.0f, 1.0f);
  float lyricR = mrRingCfgRead(cfg, MR_RING_CFG_LYRIC_R, 0.0f, 255.0f, 255.0f);
  float lyricG = mrRingCfgRead(cfg, MR_RING_CFG_LYRIC_G, 0.0f, 255.0f, 236.0f);
  float lyricB = mrRingCfgRead(cfg, MR_RING_CFG_LYRIC_B, 0.0f, 255.0f, 168.0f);
  int showLyric = mrRingCfgRead(cfg, MR_RING_CFG_SHOW_LYRIC, 0.0f, 1.0f, 1.0f) >= 0.5f ? 1 : 0;
  int mirror = mrRingCfgRead(cfg, MR_RING_CFG_MIRROR, 0.0f, 1.0f, 0.0f) >= 0.5f ? 1 : 0;
  int startTrack = mrRingRound(mrRingCfgRead(cfg, MR_RING_CFG_TRACK, 0.0f, 2.0f, 0.0f));
  if (startTrack < 0) startTrack = 0;
  if (startTrack > 2) startTrack = 2;
  int showTitle = mrRingCfgFlag(cfg, cfgN, MR_RING_CFG_SHOW_TITLE, 0);
  int showState = mrRingCfgFlag(cfg, cfgN, MR_RING_CFG_SHOW_STATE, 0);
  int showCount = mrRingCfgFlag(cfg, cfgN, MR_RING_CFG_SHOW_COUNT, 0);
  int lyricFx = (int)(mrRingCfgReadN(cfg, cfgN, MR_RING_CFG_LYRIC_FX, 0.0f, 2.0f, 0.0f) + 0.5f);
  if (lyricFx < 0) lyricFx = 0;
  if (lyricFx > 2) lyricFx = 2;
  int lyricGrad = mrRingCfgFlag(cfg, cfgN, MR_RING_CFG_LYRIC_GRAD, 0);
  float lyric2R = mrRingCfgReadN(cfg, cfgN, MR_RING_CFG_LYRIC2_R, 0.0f, 255.0f, 255.0f);
  float lyric2G = mrRingCfgReadN(cfg, cfgN, MR_RING_CFG_LYRIC2_G, 0.0f, 255.0f, 143.0f);
  float lyric2B = mrRingCfgReadN(cfg, cfgN, MR_RING_CFG_LYRIC2_B, 0.0f, 255.0f, 184.0f);

  float time = tt * speed + phase;

  /* ---------- 数据源：真实音频（SD 曲库）优先，否则回退模拟演示 ----------
   * 先读真实数据并推进平滑状态；后面所有文字/进度/图标统一使用下方
   * title / lyricCur / trackIndex / pos / total / playing，不再区分来源。 */
  bool real = musicAudioReady();
  float rawSpec[MR_RING_BINS];
  int rawN = 0;
  float realLevelRaw = 0.0f;
  int realPlaying = 0;
  int realPausedFlag = 0;
  int realIndex = 0;
  int realCount = 0;
  float realPos = 0.0f;
  float realTotal = 0.0f;
  const char *realTitle = "";
  const char *realCur = "";
  const char *realNext = "";
  float lyricAge = 0.0f;
  float lyricPhase = 0.0f;
  if (real) {
    for (int i = 0; i < MR_RING_BINS; i++) rawSpec[i] = 0.0f;
    rawN = musicAudioSpectrum(rawSpec, MR_RING_BINS);
    realLevelRaw = musicAudioLevel();
    realPlaying = musicAudioPlaying() ? 1 : 0;
    realPausedFlag = musicAudioPaused() ? 1 : 0;
    realIndex = musicAudioIndex();
    realCount = musicAudioTrackCount();
    realPos = musicAudioPositionSec();
    realTotal = musicAudioTotalSec();
    realTitle = musicAudioTitle();
    realCur = musicAudioLyricCur();
    realNext = musicAudioLyricNext();
    if (!realTitle) realTitle = "";
    if (!realCur) realCur = "";
    if (!realNext) realNext = "";
    mrRingUpdateAudioReal(&mrRingAudio, time, rawSpec, rawN, realLevelRaw, realPlaying);
  } else {
    mrRingUpdateAudioMock(&mrRingAudio, time, startTrack);
  }

  const char *title = "";
  const char *lyricCur = "";
  const char *lyricNext = "";
  int trackIndex = 1;
  int trackCount = MR_RING_TRACK_COUNT;
  float pos = 0.0f;
  float total = 0.0f;
  int playing = 1;
  int paused = 0;
  if (real) {
    title = realTitle[0] ? realTitle : "未知曲目";
    trackCount = realCount < 0 ? 0 : realCount;
    trackIndex = realIndex;
    if (trackCount > 0) {
      if (trackIndex < 1) trackIndex = 1;
      if (trackIndex > trackCount) trackIndex = trackCount;
    } else {
      trackIndex = 0;
    }
    pos = (realPos == realPos && realPos > 0.0f) ? realPos : 0.0f;
    total = (realTotal == realTotal && realTotal > 0.0f) ? realTotal : 0.0f;
    if (total > 0.0f && pos > total) pos = total;
    playing = realPlaying;
    paused = realPausedFlag;
    lyricCur = realCur;
    lyricNext = realNext;
    lyricAge = musicAudioLyricAge();
    lyricPhase = musicAudioLyricPhase();
  } else {
    int ti = startTrack;
    mrRingTimeline(time, startTrack, &ti, &pos);
    title = MR_RING_TITLES[ti];
    trackCount = MR_RING_TRACK_COUNT;
    trackIndex = ti + 1;
    total = (float)MR_RING_TOTAL[ti];
    playing = 1;
    paused = 0;
    mrRingSeekLyric(ti, pos, &lyricCur, &lyricNext, &lyricAge, &lyricPhase);
  }

  float level = mrRingAudio.level;
  float pulse = mrRingAudio.pulse;
  if (level < 0.0f) level = 0.0f; else if (level > 1.0f) level = 1.0f;
  if (pulse < 0.0f) pulse = 0.0f; else if (pulse > 1.0f) pulse = 1.0f;

  /* ---------- 悬浮 / 倾斜（参考 ring_center + sy） ---------- */
  float roll = 0.0f;
  float pitch = 0.0f;
  bflyLiveGetTilt(&roll, &pitch);
  roll = mrRingClamp(roll, -0.6f, 0.6f);
  pitch = mrRingClamp(pitch, -0.6f, 0.6f);
  float t = time;
  float cxD = 240.0f + sinf(t * 0.37f + 1.3f) * 2.88f + sinf(roll) * 24.0f;
  float cyD = 211.2f + sinf(t * 0.55f) * 3.84f + sinf(pitch) * 24.0f;
  float r0D = radius * 480.0f;
  float sy = 1.0f - 0.16f * fabsf(sinf(roll));
  float step = MR_RING_TAU / (float)MR_RING_BINS;
  float rot = t * 0.10f;
  float hwD = 2.4f + r0D * 0.010f;
  float maxlenD = r0D * 0.80f;
  float sc = mrRingScale(size);
  int cxi = mrRingRound(mrRingFX(x, size, mirror, cxD));
  int cyi = mrRingRound(mrRingFY(y, size, cyD));

  /* ---------- 1. 中心光球（分层圆近似参考 mpDrawCore 的径向衰减） ---------- */
  float coreRD = r0D * 0.42f * (0.94f + 0.10f * pulse + 0.06f * level);
  float coreGain = 0.20f + 0.55f * level + 0.55f * pulse;
  float cr0 = 70.0f + 110.0f * pulse;
  float cg0 = 190.0f + 45.0f * pulse;
  float coreRL = coreRD * sc;
  if (coreRL >= 1.0f) {
    static const float coreStops[10] = {
      0.97f, 0.86f, 0.74f, 0.62f, 0.50f, 0.38f, 0.26f, 0.14f, 0.06f, 0.0f
    };
    for (int k = 0; k < 10; k++) {
      float d = coreStops[k];
      float q = 1.0f - d;
      float f = q * q * (0.55f + 0.45f * q);
      float hot = d < 0.42f ? (1.0f - d / 0.42f) * 0.55f : 0.0f;
      float rr = (cr0 * f + 150.0f * hot) * coreGain;
      float gg = (cg0 * f + 170.0f * hot) * coreGain;
      float bb = (255.0f * f + 190.0f * hot) * coreGain;
      float rrL = coreRL * (d <= 0.0f ? 0.07f : d);
      int rad = mrRingRound(rrL);
      if (rad < 1) rad = 1;
      sceneCircle(cxi, cyi, rad, mrRingColor(bright, rr, gg, bb, 1.0f));
    }
    int pr = mrRingRound(coreRL * 1.16f);
    if (pr >= 1) {
      sceneRing(cxi, cyi, pr,
                mrRingColor(bright, 130.0f, 225.0f, 255.0f,
                            0.10f + 0.36f * pulse + 0.08f * level));
    }
  }

  /* ---------- 2. 基环：主基环点阵 + 第二层极淡内环 ---------- */
  int nRing = (int)(MR_RING_TAU * r0D / 2.7f);
  if (nRing < 48) nRing = 48;
  if (nRing > 220) nRing = 220;
  mrRingDotRing(x, y, size, mirror, cxD, cyD, r0D, sy, 1.35f, nRing,
                mrRingColor(bright, 78.0f, 132.0f, 168.0f, 0.44f + 0.30f * level));
  int innerR = mrRingRound(r0D * 0.955f * sc);
  if (innerR >= 1) {
    sceneRing(cxi, cyi, innerR,
              mrRingColor(bright, 60.0f, 110.0f, 148.0f, 0.28f + 0.16f * level));
  }

  /* ---------- 3. 64 根放射光条：外半段亮、内端压暗、末端高光珠 ---------- */
  for (int i = 0; i < MR_RING_BINS; i++) {
    float m = mrRingAudio.spec[i] * react;
    if (m > 1.2f) m = 1.2f;
    if (m < 0.0f) m = 0.0f;
    float mc = m > 1.0f ? 1.0f : m;
    float len = 1.6f + maxlenD * m;
    float ang = -MR_RING_PI * 0.5f + rot + (float)i * step;
    float ca = cosf(ang);
    float sa = sinf(ang);
    float hue = ((float)i * 360.0f / (float)MR_RING_BINS + t * 16.0f) / 60.0f;
    float hR = 0.0f, hG = 0.0f, hB = 0.0f;
    mrRingHsv(hue, 0.86f, 0.58f + 0.42f * mc, &hR, &hG, &hB);
    float cr = hR * 255.0f;
    float cg = hG * 255.0f;
    float cb = hB * 255.0f;
    float gainB = 0.55f + 0.55f * mc;
    float tipR = r0D + len;

    /* 3.1 柔光：比主体宽一圈的暗色四边形，近似参考的径向辉光 */
    mrRingTaper(x, y, size, mirror, cxD, cyD, sy, ca, sa,
                r0D - 0.8f, tipR + 1.5f, hwD * 2.1f, hwD * 1.45f,
                mrRingColor(bright, cr, cg, cb, 0.10f + 0.08f * mc));

    /* 3.2 内半段（压暗）与外半段（亮） */
    float midR = r0D + len * 0.42f;
    mrRingTaper(x, y, size, mirror, cxD, cyD, sy, ca, sa,
                r0D, midR, hwD, hwD * 0.94f,
                mrRingColor(bright, cr, cg, cb, gainB * 0.42f));
    mrRingTaper(x, y, size, mirror, cxD, cyD, sy, ca, sa,
                midR, tipR, hwD * 0.94f, hwD * 0.60f,
                mrRingColor(bright, cr, cg, cb, gainB * 0.98f));

    /* 3.3 末端高光珠：越强的条越白 */
    float wmix = 0.30f + 0.45f * mc;
    int tx, ty;
    mrRingPoint(x, y, size, mirror,
                cxD + ca * tipR, cyD + sa * tipR * sy, &tx, &ty);
    int tr = mrRingRound(hwD * 0.82f * sc);
    if (tr < 1) tr = 1;
    sceneCircle(tx, ty, tr,
                mrRingColor(bright,
                            cr + (255.0f - cr) * wmix,
                            cg + (255.0f - cg) * wmix,
                            cb + (255.0f - cb) * wmix,
                            0.45f + 0.50f * mc));
  }

  /* ---------- 4. 高光环：细亮边 + 两段镜面高光 ---------- */
  int hiR = mrRingRound((r0D + 1.8f) * sc);
  if (hiR >= 1) {
    sceneRing(cxi, cyi, hiR,
              mrRingColor(bright, 120.0f, 200.0f, 240.0f, 0.10f + 0.16f * pulse));
  }
  mrRingArc(x, y, size, mirror, cxD, cyD, r0D + 0.8f, sy,
            -MR_RING_PI * 0.92f, -MR_RING_PI * 0.58f, 10,
            mrRingColor(bright, 178.0f, 236.0f, 255.0f,
                        0.16f + 0.22f * pulse + 0.10f * level));
  mrRingArc(x, y, size, mirror, cxD, cyD, r0D + 0.8f, sy,
            0.22f, 0.62f, 8,
            mrRingColor(bright, 178.0f, 236.0f, 255.0f, 0.12f + 0.18f * pulse));

  /* ---------- 5. 播放 / 暂停符号 ----------
   * 真实模式：musicAudioPlaying()=true → 暂停双竖条；暂停 / 非播放 → 播放三角。
   * fallback 模拟始终自动播放 → 保持原来的暂停双竖条。 */
  float iconW = 480.0f * 0.030f;
  if (iconW < 9.0f) iconW = 9.0f;
  float iconH = iconW * 1.20f;
  float iconGain = 0.60f + 0.40f * pulse;
  uint16_t iconColor = mrRingColor(bright, 235.0f, 250.0f, 255.0f, iconGain);
  if (playing) {
    float bw = iconW * 0.26f;
    float gap = iconW * 0.24f;
    for (int s = -1; s <= 1; s += 2) {
      float bx = cxD + (float)s * (gap * 0.5f + bw * 0.5f);
      mrRingDesignRect(x, y, size, mirror, bx - bw * 0.5f, cyD - iconH * 0.5f,
                       bw, iconH, iconColor);
      int capR = mrRingRound(bw * 0.5f * sc);
      if (capR < 1) capR = 1;
      int capX, capY;
      mrRingPoint(x, y, size, mirror, bx, cyD - iconH * 0.5f + bw * 0.5f, &capX, &capY);
      sceneCircle(capX, capY, capR, iconColor);
      mrRingPoint(x, y, size, mirror, bx, cyD + iconH * 0.5f - bw * 0.5f, &capX, &capY);
      sceneCircle(capX, capY, capR, iconColor);
    }
  } else {
    /* 真实暂停 / 待播放：右向播放三角。 */
    int px1, py1, px2, py2, px3, py3;
    mrRingPoint(x, y, size, mirror, cxD - iconW * 0.30f, cyD - iconH * 0.5f, &px1, &py1);
    mrRingPoint(x, y, size, mirror, cxD + iconW * 0.46f, cyD, &px2, &py2);
    mrRingPoint(x, y, size, mirror, cxD - iconW * 0.30f, cyD + iconH * 0.5f, &px3, &py3);
    sceneTri(px1, py1, px2, py2, px3, py3, iconColor);
  }

  /* ---------- 6. 顶部：歌名 / 播放状态 / 当前曲目·总数（均可配置）----------
   * 文字按「逻辑像素字号」绘制：基准 16 行（默认 size=160 时 16×16 点阵 1:1，
   * 480 原生下 24px 高）。若按设计坐标 16px 随 480→320 缩放，汉字只剩
   * ~10.7 个逻辑行，点阵会断笔；这里以 16 行为基准并随 size / 160 缩放，
   * 标题 / 时间等位置仍按参考的 480 设计布局折算。
   * mrShowTitle / mrShowState / mrShowCount 默认全部为 0（不展示）；歌名超出
   * 单行时按实际字宽换行（最多 3 行，中文逐字、英文整词），必要时末行补 …。 */
  char textBuf[192];
  float textH = 16.0f * ((float)size / 160.0f);
  float maxTextW = 1.80f * (float)size;       /* 0.90 × 320 × size/160 */
  float titleTop = mrRingFY(y, size, 19.5f);  /* 默认 13.0 逻辑像素（参考 19.2 设计） */
  uint16_t titleColor = mrRingColor(bright, 220.0f, 236.0f, 248.0f, 0.92f);
  float metaTop = titleTop;

  if (showTitle && title && title[0]) {
    char titleLines[MR_RING_TITLE_MAX_LINES][MR_RING_TITLE_LINE_MAX];
    int titleTruncated = 0;
    int titleN = mrRingWrapTitle(title, textH, maxTextW, titleLines,
                                 MR_RING_TITLE_MAX_LINES, &titleTruncated);
    (void)titleTruncated;
    float lineStep = textH * 1.18f;
    for (int i = 0; i < titleN; i++) {
      float fLine = mrRingFitFont(titleLines[i], textH, maxTextW,
                                  textBuf, (int)sizeof(textBuf), 0.66f);
      mrRingTextL(mirror, textBuf, (float)x, titleTop + (float)i * lineStep, fLine, titleColor);
    }
    if (titleN > 0) {
      metaTop = titleTop + (float)(titleN - 1) * lineStep + textH + 0.0125f * (float)size;
    }
  }

  char metaBuf[96];
  metaBuf[0] = 0;
  if (showCount) {
    snprintf(metaBuf, sizeof(metaBuf), "%02d/%02d", trackIndex, trackCount);
  }
  if (showState) {
    const char *status = playing ? "正在播放" : (paused ? "已暂停" : "待播放");
    size_t used = strlen(metaBuf);
    snprintf(metaBuf + used, sizeof(metaBuf) - used, "%s%s", used ? "  " : "", status);
  }
  if (metaBuf[0]) {
    uint16_t metaColor = mrRingColor(bright, 118.0f, 168.0f, 190.0f, 0.85f);
    float fMeta = mrRingFitFont(metaBuf, textH, maxTextW, textBuf, (int)sizeof(textBuf), 0.66f);
    mrRingTextL(mirror, textBuf, (float)x, metaTop, fMeta, metaColor);
  }

  /* ---------- 7. 歌词：当前句亮，下一句淡；均适配 0.92× 宽度 ----------
   * 真实模式取 musicAudioLyricCur()/Next()；fallback 取演示 LRC。
   * 空句（无 LRC / 纯音乐）时不画歌词；mrShowLyric 仍可整句隐藏。
   * mrLyricFx：0 通用 / 1 粒子消散（IMU 联动）/ 2 从顶部掉落；mrLyricGrad +
   * mrLyricColor2 给当前/下一句逐字渐变（主色 → 末端色）。 */
  if (showLyric && lyricCur && lyricCur[0]) {
    float maxLyricW = 1.84f * (float)size;  /* 0.92 × 320 × size/160 */
    float lyricCenter = (float)y + 0.50f * (float)size;
    float fCur = mrRingFitFont(lyricCur, textH * lyricSize, maxLyricW,
                               textBuf, (int)sizeof(textBuf), 0.66f);
    float top = lyricCenter - 0.5f * fCur;
    uint16_t curColor = mrRingColor(bright, lyricR, lyricG, lyricB, 1.0f);
    float phase = lyricPhase;
    if (!(phase > 0.0f)) phase = 0.0f;
    if (phase > 1.0f) phase = 1.0f;
    float ageSec = (lyricAge > 0.0f) ? lyricAge : 0.0f;
    int curGlyphs = mrRingGlyphCount(textBuf);
    if (curGlyphs > MR_RING_LYRIC_GLYPH_MAX) curGlyphs = MR_RING_LYRIC_GLYPH_MAX;
    uint16_t curColors[MR_RING_LYRIC_GLYPH_MAX];
    float curDy[MR_RING_LYRIC_GLYPH_MAX];
    for (int i = 0; i < curGlyphs; i++) {
      float t = (curGlyphs > 1) ? (float)i / (float)(curGlyphs - 1) : 0.0f;
      float gain = 1.0f;
      float dy = 0.0f;
      if (lyricFx == 1) {
        float h = mrRingHash01(i * 13 + 5);
        float lstart = 0.56f + 0.12f * h;
        float d = mrRingClamp((phase - lstart) / 0.25f, 0.0f, 1.0f);
        gain = 1.0f - d;
        dy = -0.55f * fCur * d;
      } else if (lyricFx == 2) {
        float u = (ageSec - (float)i * 0.035f) / 0.62f;
        if (u < 0.0f) u = 0.0f;
        if (u > 1.0f) u = 1.0f;
        dy = -(top + fCur + 8.0f) * (1.0f - mrRingEaseOutBounce(u));
      }
      curColors[i] = mrRingLyricColor(bright, lyricR, lyricG, lyricB,
                                      lyric2R, lyric2G, lyric2B, lyricGrad, t, gain);
      curDy[i] = dy;
    }
    float curX = (float)x;
    if (lyricFx == 1) {
      float dAll = mrRingClamp((phase - 0.56f) / 0.44f, 0.0f, 1.0f);
      curX += sinf(roll) * 6.0f * dAll;   /* IMU 倾斜时整句轻微随动 */
    }
    mrRingTextL(mirror, textBuf, curX, top, fCur, curColor,
                (lyricFx == 1 || lyricFx == 2) ? curDy : nullptr,
                (curGlyphs > 0) ? curColors : nullptr);
    if (lyricFx == 1) {
      mrRingLyricParticles(mirror, textBuf, (float)x, top, fCur, phase,
                           roll, pitch, bright, lyricR, lyricG, lyricB,
                           lyric2R, lyric2G, lyric2B, lyricGrad);
    }
    if (lyricNext && lyricNext[0]) {
      /* 下一句 JS 是 0.66×；C++ 点阵字用 0.75×（默认 12 逻辑行）以保住笔画。 */
      uint16_t nextColor = mrRingColor(bright, lyricR, lyricG, lyricB, 0.38f);
      float fNext = mrRingFitFont(lyricNext, fCur * 0.75f, maxLyricW,
                                  textBuf, (int)sizeof(textBuf), 0.66f);
      float nextTop = top + fCur + 0.025f * (float)size;   /* 默认 +4 逻辑像素 */
      uint16_t nextColors[MR_RING_LYRIC_GLYPH_MAX];
      int nextGlyphs = mrRingGlyphCount(textBuf);
      if (nextGlyphs > MR_RING_LYRIC_GLYPH_MAX) nextGlyphs = MR_RING_LYRIC_GLYPH_MAX;
      for (int i = 0; i < nextGlyphs; i++) {
        float t = (nextGlyphs > 1) ? (float)i / (float)(nextGlyphs - 1) : 0.0f;
        nextColors[i] = mrRingLyricColor(bright, lyricR, lyricG, lyricB,
                                         lyric2R, lyric2G, lyric2B, lyricGrad, t, 0.38f);
      }
      mrRingTextL(mirror, textBuf, (float)x, nextTop, fNext, nextColor,
                  nullptr, nextGlyphs > 0 ? nextColors : nullptr);
    }
  }

  /* ---------- 8. 底部：进度条 + 时间 ---------- */
  const float barX0 = 480.0f * 0.12f;
  const float barX1 = 480.0f * 0.88f;
  const float barY = 480.0f * 0.900f;
  float prog = total > 0.0f ? pos / total : 0.0f;
  prog = mrRingClamp(prog, 0.0f, 1.0f);
  mrRingDesignRect(x, y, size, mirror, barX0, barY - 1.4f, barX1 - barX0, 2.8f,
                   mrRingColor(bright, 26.0f, 44.0f, 56.0f, 1.0f));
  if (prog > 0.004f) {
    float fillW = (barX1 - barX0) * prog;
    mrRingDesignRect(x, y, size, mirror, barX0, barY - 1.7f, fillW, 3.4f,
                     mrRingColor(bright, 64.0f, 214.0f, 255.0f, 0.95f));
    int knobX, knobY;
    mrRingPoint(x, y, size, mirror, barX0 + fillW, barY, &knobX, &knobY);
    int knobR = mrRingRound(3.1f * sc);
    if (knobR < 1) knobR = 1;
    sceneCircle(knobX, knobY, knobR,
                mrRingColor(bright, 210.0f, 250.0f, 255.0f, 0.95f));
  }

  int psec = (int)floorf(pos);
  if (psec < 0) psec = 0;
  int tsec = (int)floorf(total);
  if (tsec < 0) tsec = 0;
  char timeBuf[32];
  snprintf(timeBuf, sizeof(timeBuf), "%d:%02d / %d:%02d",
           psec / 60, psec % 60, tsec / 60, tsec % 60);
  uint16_t timeColor = mrRingColor(bright, 126.0f, 158.0f, 176.0f, 0.80f);
  float timeTop = mrRingFY(y, size, 445.5f);   /* 默认 297.0 逻辑像素 */
  float fTime = mrRingFitFont(timeBuf, textH, maxTextW, textBuf, (int)sizeof(textBuf), 0.66f);
  mrRingTextL(mirror, textBuf, (float)x, timeTop, fTime, timeColor);
}
