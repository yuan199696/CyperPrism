/**
 * 特效 · 雪夜堆雪人（snowfall）— 固件元素头文件（与 apps/elements/effects/snowfall.js 同名同源）。
 *
 * 320 逻辑坐标；480x480 设计空间按 sc = size / 240 缩入元素框。
 * 冬夜雪原：渐变夜空 + 约 70 颗闪烁寒星、带柔光晕（13 层细递进）/月海/右上亮核的满月、
 * 两条极淡高空雾带、三层带雪帽与受光面的远山、地平线薄雾、雪松（左侧前景大松 + 左中小松
 * ×2 + 右侧远松 + 远树线）、带起伏/反光/雪粒/星芒/脚印的雪原；右侧是三颗带层级明暗、
 * 凹凸轮廓与接触压暗的雪球堆成的雪人（几何锚点 / 半径 / 明暗与 JS 版本对齐）。
 *
 * snBuild 0..100 分阶段（任意中间值都自然，五官不会早于头球）：
 *   0.00-0.20 底球滚出长大 → 0.18-0.42 中球落下弹入 → 0.40-0.62 头球 → 0.60-0.75 树枝手臂
 *   0.72-0.86 五官（4 种表情）+ 纽扣 → 0.84-0.93 红围巾（绕颈 + 飘带）→ 0.92-1.00 帽子。
 *
 * 配置 21 项（与 JS DEFAULTS / configValues() 顺序一致；0..12 与旧版逐位相同）：
 *   [flakes, size, speed, wind, accum, build, manSize, hat, scarf, sparkle, bright, backdrop, mirror,
 *    hatType, hatR, hatG, hatB, mood, scarfR, scarfG, scarfB]
 *   hatType 0 经典礼帽 / 1 针织毛线帽(默认) / 2 圣诞帽 / 3 毛绒护耳帽 / 4 小水桶 / 5 巫师尖帽；
 *   hatR/G/B = snHatColor 的 RGB；mood 0 经典微笑 / 1 憨憨吐舌(默认) / 2 眨眼搞怪 / 3 惊讶呆萌；
 *   scarfR/G/B = snScarfColor 的 RGB（默认 #B8272E = 184/39/46，围巾明暗/高光/罗纹/流苏全由它推导）。
 *   帽型/帽色/表情/围巾色变化只改变造型，不重置 live build / cheer / gust（只有 snBuild 变化才重置）。
 * 入口先读 elemCfgGet(ELEM_CFG_SNOW) 首页覆盖；cfg 为空回退 SNOW_DEFAULT_CFG。
 *
 * 时间：time = tt * speed；snSpeed 只缩放雪花下落速度。
 * 图元：全部 scene_gfx（sceneRect/Circle/Ellipse/Line/Tri/Pixel/Mix/RGB），没有逐像素整屏；
 *       默认帧约 1385~1400 个图元（6 款帽 × 4 种表情均在此范围；interaction 帧约 1430~1470），
 *       没有静态可变状态（只读常量表约 1.7KB），雪花为 hash + time 的解析式 4 层（远 45% / 中 30% / 近 18% /
 *       焦外 7%：远层柔点、中层 6 臂小晶体、近层大晶体+分叉+拖尾、最前景柔光 bokeh），无粒子池。
 * 兼容：snBackdrop=0 不画天空/月亮/远山/雪松/星，只画雪地 + 雪人 + 雪花；
 *       snMirror=1 在 X 坐标层面镜像整幅画面（含光影方向）；snBright 缩放所有颜色。
 *
 * 交互（BOOT 按键 / IMU；不改 21 项配置与 CSV 顺序，不加控件）：
 *   - live build：初始 = cfg.build；cfg.build 变化 → live build 重置为 cfg.build 并清 cheer/gust；
 *     首次调用或 bflyLiveSceneEpoch() 变化 → 只同步 lastShort/lastLong/lastDouble 为当前计数，
 *     不补触发，live build 回到 cfg.build。
 *   - 短按（bflyLiveShortPressCount 增长）：live build<99.5 时 +20（封顶 100，到 100 触发 cheer）；
 *     已满时只触发 cheer；每次都触发 1.2s 小 gust。长按（LongPressCount 增长）：live build=0、
 *     cheer 清零、1.2s 强 gust。双击计数只消费同步，暂不做额外效果（不干扰两次短按 +40）。
 *   - IMU tilt（bflyLiveGetTilt）：雪人整体 design 横向位移 + 上半身错位、雪松/远山/雪花分层视差、
 *     围巾飘带风偏；位移在 design 坐标里做，snMirror 自动镜像方向。
 *   - 摇一摇（bflyLiveBurst 0..1 衰减）：雪人高频 wobble、围巾/雪花阵风、松枝/雪顶抖落雪粒雪雾；
 *     强度随 burst 衰减，不改变 live build。cheer 有上下小弹跳 + 10 颗星点。
 *   - 互动 static 状态只有 s_snowLive（约 44B，仅属于 snow 元素）；雪粒/雪雾/星点由 age + hash
 *     解析式生成（无粒子池），交互帧比默认帧多约 45~75 个图元。
 */

#pragma once

#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include <math.h>

/** 元素唯一 ID（JS/C++ 共用）：effects&SnowfallSnowman001 */
#define EL_UID_SNOWFALL "effects&SnowfallSnowman001"

#define SNOW_CFG_FLAKES   0
#define SNOW_CFG_SIZE     1
#define SNOW_CFG_SPEED    2
#define SNOW_CFG_WIND     3
#define SNOW_CFG_ACCUM    4
#define SNOW_CFG_BUILD    5
#define SNOW_CFG_MANSIZE  6
#define SNOW_CFG_HAT      7
#define SNOW_CFG_SCARF    8
#define SNOW_CFG_SPARKLE  9
#define SNOW_CFG_BRIGHT   10
#define SNOW_CFG_BACKDROP 11
#define SNOW_CFG_MIRROR   12
#define SNOW_CFG_HATTYPE  13
#define SNOW_CFG_HATR     14
#define SNOW_CFG_HATG     15
#define SNOW_CFG_HATB     16
#define SNOW_CFG_MOOD     17
#define SNOW_CFG_SCARFR   18
#define SNOW_CFG_SCARFG   19
#define SNOW_CFG_SCARFB   20
#define SNOW_CFG_LEN      21

/* 与 JS DEFAULTS 逐项一致（顺序见上）。 */
static const float SNOW_DEFAULT_CFG[SNOW_CFG_LEN] = {
  140.0f, 1.0f, 1.0f, 18.0f, 55.0f, 100.0f, 1.0f, 1.0f, 1.0f, 1.0f, 255.0f, 1.0f, 0.0f,
  1.0f, 217.0f, 67.0f, 78.0f, 1.0f, 184.0f, 39.0f, 46.0f
};

static const float SNOW_PI = 3.14159265358979f;
static const float SNOW_TAU = 6.28318530717959f;
static const float SNOW_MOON_X = 380.0f;
static const float SNOW_MOON_Y = 88.0f;
static const float SNOW_MAN_X = 338.0f;

/* ------------------------------------------------------------------ */
/* 配置解析：非法 / NaN 值回退默认，再钳到合同区间                       */
/* ------------------------------------------------------------------ */

typedef struct {
  int flakes;
  float size;
  float speed;
  float wind;
  float accum;
  float build;
  float manSize;
  int hat;
  int scarf;
  int sparkle;
  float bright;    /* 0..1 = snBright / 255 */
  int backdrop;
  int mirror;
  int hatType;     /* 0..5：礼帽/毛线帽/圣诞帽/护耳帽/水桶/巫师帽 */
  float hatR, hatG, hatB;  /* 0..255：snHatColor */
  int mood;        /* 0..3：经典微笑/憨憨吐舌/眨眼搞怪/惊讶呆萌 */
  float scarfR, scarfG, scarfB;  /* 0..255：snScarfColor（默认 184/39/46） */
} snow_cfg_t;

static inline float snow_clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static inline float snow_sat(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

static inline int snow_ri(float v) {
  return (int)floorf(v + 0.5f);
}

static inline float snow_cfg_num(const float *c, int i, float lo, float hi, float def) {
  float v = c[i];
  if (v != v) return def;           /* NaN */
  if (v < lo) v = lo;
  if (v > hi) v = hi;
  return v;
}

static inline int snow_cfg_flag(const float *c, int i, int def) {
  float v = c[i];
  if (v != v) return def;
  return v >= 0.5f ? 1 : 0;
}

static inline snow_cfg_t snow_cfg_parse(const float *c) {
  snow_cfg_t k;
  k.flakes = snow_ri(snow_cfg_num(c, SNOW_CFG_FLAKES, 24.0f, 240.0f, 140.0f));
  k.size = snow_cfg_num(c, SNOW_CFG_SIZE, 0.6f, 1.8f, 1.0f);
  k.speed = snow_cfg_num(c, SNOW_CFG_SPEED, 0.3f, 2.2f, 1.0f);
  k.wind = snow_cfg_num(c, SNOW_CFG_WIND, -100.0f, 100.0f, 18.0f);
  k.accum = snow_cfg_num(c, SNOW_CFG_ACCUM, 0.0f, 100.0f, 55.0f);
  k.build = snow_cfg_num(c, SNOW_CFG_BUILD, 0.0f, 100.0f, 100.0f);
  k.manSize = snow_cfg_num(c, SNOW_CFG_MANSIZE, 0.7f, 1.5f, 1.0f);
  k.hat = snow_cfg_flag(c, SNOW_CFG_HAT, 1);
  k.scarf = snow_cfg_flag(c, SNOW_CFG_SCARF, 1);
  k.sparkle = snow_cfg_flag(c, SNOW_CFG_SPARKLE, 1);
  k.bright = snow_cfg_num(c, SNOW_CFG_BRIGHT, 40.0f, 255.0f, 255.0f) / 255.0f;
  k.backdrop = snow_cfg_flag(c, SNOW_CFG_BACKDROP, 1);
  k.mirror = snow_cfg_flag(c, SNOW_CFG_MIRROR, 0);
  k.hatType = snow_ri(snow_cfg_num(c, SNOW_CFG_HATTYPE, 0.0f, 5.0f, 1.0f));
  k.hatR = snow_cfg_num(c, SNOW_CFG_HATR, 0.0f, 255.0f, 217.0f);
  k.hatG = snow_cfg_num(c, SNOW_CFG_HATG, 0.0f, 255.0f, 67.0f);
  k.hatB = snow_cfg_num(c, SNOW_CFG_HATB, 0.0f, 255.0f, 78.0f);
  k.mood = snow_ri(snow_cfg_num(c, SNOW_CFG_MOOD, 0.0f, 3.0f, 1.0f));
  k.scarfR = snow_cfg_num(c, SNOW_CFG_SCARFR, 0.0f, 255.0f, 184.0f);
  k.scarfG = snow_cfg_num(c, SNOW_CFG_SCARFG, 0.0f, 255.0f, 39.0f);
  k.scarfB = snow_cfg_num(c, SNOW_CFG_SCARFB, 0.0f, 255.0f, 46.0f);
  return k;
}

/* ------------------------------------------------------------------ */
/* 按键 / IMU 互动状态（仅属于 snowfall 元素；全设备共享一份，约 44 字节）   */
/* ------------------------------------------------------------------ */

typedef struct {
  uint32_t epoch;
  uint32_t lastShort;
  uint32_t lastLong;
  uint32_t lastDouble;
  float liveBuild;      /* 互动堆雪人进度 0..100（替代 cfg.build 参与绘制） */
  float lastCfgBuild;   /* 上一帧配置 snBuild，用于检测滑杆/首页覆盖变化 */
  float cheer;          /* 欢呼剩余秒 0..1.3（0 = 无） */
  float gust;           /* 阵风剩余秒 0..1.2（0 = 无） */
  float gustPow;        /* 阵风强度：0.55 短按小 gust / 1.0 长按强 gust */
  float lastTime;       /* 上一帧 time，用于按动画时间衰减 */
  uint8_t seen;         /* 首次调用标记 */
} snow_live_state_t;

static snow_live_state_t s_snowLive;   /* 只属于 snowfall 元素，无堆分配 */

/* 每帧从 static 状态 + IMU 派生的只读互动量（栈上，不增加静态占用）。 */
typedef struct {
  float liveBuild;
  float cheer, cheerAge;
  float gust, gustAge, gustAmp, gustPow;
  float shake, shakeAge;            /* bflyLiveBurst 0..1 与对应 age */
  float roll, pitch;
  float windBoost;                  /* 阵风/摇一摇叠加给围巾、雪花、雪粒的风（design 单位） */
  float manDx;                      /* 雪人整体水平偏移（tilt + wobble + gust）design px */
  float manBounce;                  /* 欢呼小跳（design px，向上为负） */
  float manLean;                    /* 上半身错位（design px） */
} snow_fx_t;

/* ------------------------------------------------------------------ */
/* hash / 视图 / 坐标与图元辅助（全部 480 设计坐标，内部映射 320 逻辑）      */
/* ------------------------------------------------------------------ */

static inline uint32_t snow_hash(uint32_t a, uint32_t b) {
  uint32_t h = a * 374761393u + b * 668265263u + 0x9E3779B9u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline float snow_h01(uint32_t a, uint32_t b) {
  return (float)(snow_hash(a, b) & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

static inline float snow_wrap(float val, float span) {
  float r = fmodf(val, span);
  return r < 0.0f ? r + span : r;
}

typedef struct {
  int x, y;
  float sc;
  int mirror;
  float bright;
  float time;
} snow_view_t;

/** 设计 x → 逻辑 x（mirror=1 时按设计中心 240 水平翻转，即 2*x - X）。 */
static inline float snow_lx(const snow_view_t &v, float dx) {
  float rx = v.mirror ? (480.0f - dx) : dx;
  return (float)v.x + (rx - 240.0f) * v.sc;
}

static inline float snow_ly(const snow_view_t &v, float dy) {
  return (float)v.y + (dy - 240.0f) * v.sc;
}

static inline int snow_px(const snow_view_t &v, float dx) {
  return snow_ri(snow_lx(v, dx));
}

static inline int snow_py(const snow_view_t &v, float dy) {
  return snow_ri(snow_ly(v, dy));
}

static inline int snow_rad(float r, const snow_view_t &v) {
  int R = snow_ri(r * v.sc);
  return R < 1 ? 1 : R;
}

static inline uint8_t snow_u8(float v) {
  int i = (int)(v + 0.5f);
  if (i < 0) i = 0;
  if (i > 255) i = 255;
  return (uint8_t)i;
}

/** 颜色按 snBright 缩放后转 RGB565；gain 只影响这一笔的相对明暗。 */
static inline uint16_t snow_rgb(const snow_view_t &v, float r, float g, float b, float gain) {
  float k = v.bright * gain;
  if (k < 0.0f) k = 0.0f;
  return sceneRGB(snow_u8(r * k), snow_u8(g * k), snow_u8(b * k));
}

/** 两色按 t 混合后再按 snBright 缩放。 */
static inline uint16_t snow_rgbmix(const snow_view_t &v, float ar, float ag, float ab,
                                   float br, float bg, float bb, float t, float gain) {
  t = snow_sat(t);
  return snow_rgb(v, ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t, gain);
}

static inline void snow_rect_d(const snow_view_t &v, float dx, float dy, float dw, float dh,
                               uint16_t c) {
  if (dw <= 0.0f || dh <= 0.0f) return;
  int xa = snow_ri(snow_lx(v, dx)), xb = snow_ri(snow_lx(v, dx + dw));
  int ya = snow_ri(snow_ly(v, dy)), yb = snow_ri(snow_ly(v, dy + dh));
  if (xb < xa) { int t = xa; xa = xb; xb = t; }
  if (yb < ya) { int t = ya; ya = yb; yb = t; }
  int w = xb - xa; if (w < 1) w = 1;
  int h = yb - ya; if (h < 1) h = 1;
  sceneRect(xa, ya, w, h, c);
}

static inline void snow_ell_d(const snow_view_t &v, float dx, float dy, float rx, float ry,
                              uint16_t c) {
  if (rx <= 0.05f || ry <= 0.05f) return;
  sceneEllipse(snow_px(v, dx), snow_py(v, dy), snow_rad(rx, v), snow_rad(ry, v), c);
}

static inline void snow_cir_d(const snow_view_t &v, float dx, float dy, float r, uint16_t c) {
  if (r <= 0.05f) return;
  sceneCircle(snow_px(v, dx), snow_py(v, dy), snow_rad(r, v), c);
}

static inline void snow_ln_d(const snow_view_t &v, float ax, float ay, float bx, float by,
                             uint16_t c) {
  sceneLine(snow_px(v, ax), snow_py(v, ay), snow_px(v, bx), snow_py(v, by), c);
}

static inline void snow_tri_d(const snow_view_t &v, float ax, float ay, float bx, float by,
                              float cx, float cy, uint16_t c) {
  sceneTri(snow_px(v, ax), snow_py(v, ay), snow_px(v, bx), snow_py(v, by),
           snow_px(v, cx), snow_py(v, cy), c);
}

static inline void snow_px_d(const snow_view_t &v, float dx, float dy, uint16_t c) {
  scenePixel(snow_px(v, dx), snow_py(v, dy), c);
}

/* ------------------------------------------------------------------ */
/* 地形公式 / 色彩渐变                                                   */
/* ------------------------------------------------------------------ */

static inline float snow_ground_y(float rx, float accum) {
  return 400.0f + 13.0f * sinf(rx * 0.012f + 0.7f) + 6.0f * sinf(rx * 0.031f + 2.2f)
         - accum * 0.36f;
}

static inline float snow_plain_top(float rx) {
  return 308.0f + 2.2f * sinf(rx * 0.019f + 1.1f) + 1.15f * sinf(rx * 0.043f + 0.4f);
}

/* 夜空：#030811 → #07182a → #10293f → #274a60（JS 同款 6 段渐变；y=0..344）。 */
static uint16_t snow_sky_col(const snow_view_t &v, float y) {
  static const float st[6] = { 0.0f, 0.2f, 0.42f, 0.62f, 0.8f, 1.0f };
  static const float cr[6] = { 3, 5, 8, 15, 31, 42 };
  static const float cg[6] = { 8, 15, 24, 40, 64, 80 };
  static const float cb[6] = { 17, 27, 40, 62, 86, 102 };
  float t = snow_sat(y / 344.0f);
  int i = 0;
  while (i < 4 && t > st[i + 1]) i++;
  float k = snow_sat((t - st[i]) / (st[i + 1] - st[i]));
  return snow_rgb(v, cr[i] + (cr[i + 1] - cr[i]) * k, cg[i] + (cg[i + 1] - cg[i]) * k,
                  cb[i] + (cb[i + 1] - cb[i]) * k, 1.0f);
}

/* 远处雪原（y=300..480）：冷蓝高光 → 近处深蓝。 */
static uint16_t snow_plain_col(const snow_view_t &v, float y) {
  static const float st[5] = { 0.0f, 0.16f, 0.42f, 0.75f, 1.0f };
  static const float cr[5] = { 152, 128, 96, 66, 43 };
  static const float cg[5] = { 185, 164, 132, 98, 69 };
  static const float cb[5] = { 215, 196, 165, 130, 97 };
  float t = snow_sat((y - 300.0f) / 180.0f);
  int i = 0;
  while (i < 3 && t > st[i + 1]) i++;
  float k = snow_sat((t - st[i]) / (st[i + 1] - st[i]));
  return snow_rgb(v, cr[i] + (cr[i + 1] - cr[i]) * k, cg[i] + (cg[i + 1] - cg[i]) * k,
                  cb[i] + (cb[i + 1] - cb[i]) * k, 1.0f);
}

/* 近处雪坡（y=352..480）：顶部月照银白 → 底部深蓝阴影。 */
static uint16_t snow_bank_col(const snow_view_t &v, float y) {
  static const float st[5] = { 0.0f, 0.22f, 0.55f, 0.82f, 1.0f };
  static const float cr[5] = { 188, 154, 112, 80, 55 };
  static const float cg[5] = { 213, 184, 145, 112, 84 };
  static const float cb[5] = { 236, 212, 177, 144, 113 };
  float t = snow_sat((y - 352.0f) / 128.0f);
  int i = 0;
  while (i < 3 && t > st[i + 1]) i++;
  float k = snow_sat((t - st[i]) / (st[i + 1] - st[i]));
  return snow_rgb(v, cr[i] + (cr[i + 1] - cr[i]) * k, cg[i] + (cg[i + 1] - cg[i]) * k,
                  cb[i] + (cb[i + 1] - cb[i]) * k, 1.0f);
}

static inline float snow_ease_out_cubic(float t) {
  t = snow_sat(t);
  float u = 1.0f - t;
  return 1.0f - u * u * u;
}

static inline float snow_ease_out_back(float t) {
  t = snow_sat(t);
  const float c1 = 1.70158f;
  float u = t - 1.0f;
  return 1.0f + (c1 + 1.0f) * u * u * u + c1 * u * u;
}

/* ------------------------------------------------------------------ */
/* 星空 + 满月 + 薄云                                                   */
/* ------------------------------------------------------------------ */

static void snow_draw_stars(const snow_view_t &v) {
  static const float tone[4][3] = {
    { 228, 240, 255 }, { 204, 226, 255 }, { 255, 249, 236 }, { 182, 212, 255 }
  };
  for (int i = 1; i <= 72; i++) {
    uint32_t id = (uint32_t)i;
    float x = 4.0f + snow_h01(id, 1u) * 472.0f;
    float y = 4.0f + powf(snow_h01(id, 2u), 1.26f) * 256.0f;
    float dx = x - SNOW_MOON_X, dy = y - SNOW_MOON_Y;
    if (dx * dx + dy * dy < 47.0f * 47.0f) continue;
    float r0 = snow_h01(id, 3u);
    float rad = 0.42f + powf(r0, 3.4f) * 1.15f;
    float alpha = 0.34f + snow_h01(id, 4u) * 0.58f;
    float tw = 0.5f + 0.5f * sinf(v.time * (0.5f + snow_h01(id, 6u) * 1.9f)
                                + snow_h01(id, 7u) * SNOW_TAU);
    float a = snow_sat(alpha * (0.66f + 0.34f * tw));
    int tn = (int)(snow_h01(id, 5u) * 4.0f) & 3;
    uint16_t base = snow_sky_col(v, y);
    uint16_t star = snow_rgb(v, tone[tn][0], tone[tn][1], tone[tn][2], 1.0f);
    uint16_t c = sceneMix(base, star, a);
    if (rad < 1.0f) {
      snow_px_d(v, x, y, c);
    } else {
      snow_ell_d(v, x, y, rad, rad, c);
    }
    if (rad > 1.08f) {
      float gl = snow_sat(alpha * (0.28f + 0.22f * tw));
      uint16_t gc = sceneMix(base, star, gl);
      float L = rad * 4.6f;
      snow_ln_d(v, x - L, y, x + L, y, gc);
      snow_ln_d(v, x, y - L, x, y + L, gc);
    }
  }
}

static void snow_draw_moon(const snow_view_t &v) {
  uint16_t sky = snow_sky_col(v, SNOW_MOON_Y);
  uint16_t pale = snow_rgb(v, 214, 232, 255, 1.0f);
  /* 光晕：13 层细微递进的同心圆模拟径向渐变（每层只差 1~3% 混色，没有硬环）。 */
  static const float hr[13] = { 148.0f, 136.0f, 124.0f, 112.0f, 100.0f, 88.0f, 77.0f,
                                66.0f, 56.0f, 47.0f, 39.0f, 32.0f, 26.0f };
  static const float hw[13] = { 0.0003f, 0.0023f, 0.0080f, 0.0175f, 0.0310f, 0.0490f, 0.0693f,
                                0.0938f, 0.1193f, 0.1455f, 0.1710f, 0.1950f, 0.2175f };
  for (int i = 0; i < 13; i++) {
    snow_cir_d(v, SNOW_MOON_X, SNOW_MOON_Y, hr[i], sceneMix(sky, pale, hw[i]));
  }
  /* 月盘：冷边 + 暖亮核（右上受光，左下压暗） */
  snow_cir_d(v, SNOW_MOON_X, SNOW_MOON_Y, 24.0f, snow_rgb(v, 166, 192, 220, 1.0f));
  snow_cir_d(v, SNOW_MOON_X + 0.6f, SNOW_MOON_Y - 0.6f, 22.7f, snow_rgb(v, 214, 229, 244, 1.0f));
  snow_cir_d(v, SNOW_MOON_X + 2.0f, SNOW_MOON_Y - 2.0f, 18.4f, snow_rgb(v, 239, 244, 250, 1.0f));
  snow_cir_d(v, SNOW_MOON_X + 3.8f, SNOW_MOON_Y - 4.2f, 11.0f, snow_rgb(v, 254, 251, 238, 1.0f));
  /* 月海纹理（JS 同款 7 处） */
  static const float maria[7][5] = {
    { -8.5f, -6.0f, 6.2f, 4.8f, 0.34f }, { 2.5f, 1.5f, 5.6f, 4.6f, 0.40f },
    { 9.5f, -7.5f, 4.0f, 3.2f, 0.20f }, { -2.5f, 9.5f, 3.8f, 2.8f, 0.22f },
    { 10.0f, 7.0f, 2.8f, 2.4f, 0.20f }, { -12.0f, 4.5f, 3.0f, 2.2f, 0.20f },
    { 3.5f, -11.0f, 3.4f, 2.0f, 0.16f }
  };
  for (int i = 0; i < 7; i++) {
    snow_ell_d(v, SNOW_MOON_X + maria[i][0], SNOW_MOON_Y + maria[i][1], maria[i][2], maria[i][3],
               snow_rgbmix(v, 240, 246, 252, 122, 145, 177, maria[i][4], 1.0f));
  }
  snow_ell_d(v, SNOW_MOON_X + 8.5f, SNOW_MOON_Y - 8.5f, 8.5f, 5.0f,
             snow_rgb(v, 255, 253, 243, 1.0f));
}

/* 高空两条极淡的羽化雾带：画在星星之前，低对比、细长，不遮月。 */
static void snow_draw_haze(const snow_view_t &v, float wind) {
  float dir = wind < 0.0f ? -1.0f : 1.0f;
  float drift = dir * (0.62f + fabsf(wind) * 0.028f) * 0.5f;
  float x1 = snow_wrap(118.0f + v.time * drift + 70.0f, 620.0f) - 70.0f;
  snow_ell_d(v, x1, 86.0f, 62.0f, 3.6f,
             sceneMix(snow_sky_col(v, 86.0f), snow_rgb(v, 176, 203, 231, 1.0f), 0.075f));
  float x2 = snow_wrap(318.0f + v.time * drift * 0.7f + 80.0f, 640.0f) - 80.0f;
  snow_ell_d(v, x2, 158.0f, 68.0f, 3.2f,
             sceneMix(snow_sky_col(v, 158.0f), snow_rgb(v, 176, 203, 231, 1.0f), 0.060f));
}

/* ------------------------------------------------------------------ */
/* 三层远山（每层带受光面 + 雪帽）                                       */
/* ------------------------------------------------------------------ */

typedef struct { float x, h, w, cap; } snow_peak_t;

static const snow_peak_t SNOW_FAR_PEAKS[7] = {
  { 22.0f, 46.0f, 40.0f, 12.0f }, { 86.0f, 62.0f, 42.0f, 16.0f },
  { 154.0f, 52.0f, 38.0f, 13.0f }, { 236.0f, 66.0f, 48.0f, 17.0f },
  { 312.0f, 52.0f, 38.0f, 13.0f }, { 392.0f, 62.0f, 46.0f, 16.0f },
  { 458.0f, 48.0f, 40.0f, 12.0f }
};
static const snow_peak_t SNOW_MID_PEAKS[7] = {
  { 10.0f, 34.0f, 44.0f, 11.0f }, { 92.0f, 42.0f, 38.0f, 14.0f },
  { 178.0f, 34.0f, 48.0f, 12.0f }, { 266.0f, 45.0f, 42.0f, 14.0f },
  { 346.0f, 32.0f, 44.0f, 11.0f }, { 428.0f, 40.0f, 46.0f, 13.0f },
  { 488.0f, 28.0f, 34.0f, 9.0f }
};
static const snow_peak_t SNOW_NEAR_PEAKS[6] = {
  { 34.0f, 22.0f, 40.0f, 8.0f }, { 124.0f, 28.0f, 36.0f, 10.0f },
  { 220.0f, 22.0f, 48.0f, 8.0f }, { 306.0f, 27.0f, 40.0f, 9.0f },
  { 398.0f, 22.0f, 44.0f, 8.0f }, { 474.0f, 26.0f, 36.0f, 9.0f }
};
static const float SNOW_RIDGE_TOP[3][3] = {
  { 62, 90, 116 }, { 36, 63, 88 }, { 20, 43, 61 }
};
static const float SNOW_RIDGE_BOT[3][3] = {
  { 49, 78, 103 }, { 28, 55, 78 }, { 15, 34, 50 }
};
static const float SNOW_RIDGE_CAP[3][3] = {
  { 210, 231, 250 }, { 198, 222, 245 }, { 184, 212, 238 }
};

static void snow_draw_ridge(const snow_view_t &v, const snow_peak_t *pk, int n, float baseY,
                            int layer, int tipDetail, float dx) {
  const float *tc = SNOW_RIDGE_TOP[layer];
  const float *bc = SNOW_RIDGE_BOT[layer];
  const float *cc = SNOW_RIDGE_CAP[layer];
  uint16_t body = snow_rgbmix(v, tc[0], tc[1], tc[2], bc[0], bc[1], bc[2], 0.56f, 1.0f);
  uint16_t lit = snow_rgbmix(v, tc[0], tc[1], tc[2], bc[0], bc[1], bc[2], 0.12f, 1.0f);
  uint16_t cap = snow_rgb(v, cc[0], cc[1], cc[2], 1.0f);
  uint16_t capHi = snow_rgbmix(v, cc[0], cc[1], cc[2], 255, 255, 255, 0.45f, 1.0f);
  for (int i = 0; i < n; i++) {
    float px = pk[i].x + dx, py = baseY - pk[i].h, w = pk[i].w, capH = pk[i].cap;
    snow_tri_d(v, px, py, px - w, baseY + 5.0f, px + w, baseY + 5.0f, body);
    /* 右侧受光面（月光来自右上） */
    snow_tri_d(v, px, py + 0.8f, px + w * 0.96f, baseY + 5.0f, px + w * 0.08f, baseY + 5.0f, lit);
    /* 雪帽：左暗右亮的大三角 + 小亮尖 */
    snow_tri_d(v, px, py, px + w * 0.44f, py + capH, px - w * 0.40f, py + capH * 1.06f, cap);
    if (tipDetail && i == 3) {
      snow_tri_d(v, px, py, px + w * 0.21f, py + capH * 0.48f, px - w * 0.19f, py + capH * 0.50f, capHi);
    }
  }
}

static void snow_draw_mountains(const snow_view_t &v, float dx) {
  snow_draw_ridge(v, SNOW_FAR_PEAKS, 7, 300.0f, 0, 0, dx);
  snow_draw_ridge(v, SNOW_MID_PEAKS, 7, 311.0f, 1, 1, dx);
  snow_draw_ridge(v, SNOW_NEAR_PEAKS, 6, 318.0f, 2, 0, dx);
}

/* ------------------------------------------------------------------ */
/* 雪原 / 雪坡 / 远树 / 雪松                                             */
/* ------------------------------------------------------------------ */

static void snow_draw_plain_field(const snow_view_t &v) {
  /* 地平线上方的雪原渐变：303..328 用 6px 条带（328 以下由 snow_draw_bank 统一铺） */
  for (float y = 303.0f; y < 329.0f; y += 6.0f) {
    snow_rect_d(v, 0.0f, y, 480.0f, 6.2f, snow_plain_col(v, y + 3.0f));
  }
  /* 远处雪缘的冷光曲线（JS 的 snPlainTop） */
  uint16_t hi = snow_rgbmix(v, 152, 185, 215, 228, 242, 255, 0.55f, 1.0f);
  for (int i = 0; i < 20; i++) {
    float x0 = (float)i * 24.0f, x1 = x0 + 24.0f;
    snow_ln_d(v, x0, snow_plain_top(x0) - 0.4f, x1, snow_plain_top(x1) - 0.4f, hi);
  }
}

static void snow_draw_distant_trees(const snow_view_t &v) {
  for (int i = 0; i < 8; i++) {
    uint32_t id = (uint32_t)i;
    float x = 14.0f + (float)i * 46.0f + (snow_h01(id, 33u) - 0.5f) * 26.0f;
    float by = snow_plain_top(x) + 1.5f;
    float h = 6.0f + snow_h01(id, 34u) * 10.0f;
    float w = h * 0.42f;
    uint16_t dark = snow_rgbmix(v, 128, 164, 196, 24, 49, 70, 0.78f, 1.0f);
    snow_tri_d(v, x, by - h, x + w, by, x - w, by, dark);
    uint16_t cap = snow_rgbmix(v, 128, 164, 196, 176, 202, 228, 0.50f, 1.0f);
    snow_tri_d(v, x, by - h, x + w * 0.42f, by - h * 0.42f, x - w * 0.42f, by - h * 0.42f, cap);
  }
}

static void snow_draw_bank(const snow_view_t &v, float accum) {
  /* 先整幅铺「雪坡渐变」6px 水平条带（y=328..480）→ 绝无竖向接缝；
     再用绝对 y 分带把雪坡线以上重新盖回「远处雪原」色。 */
  for (float y = 328.0f; y < 480.0f; y += 6.0f) {
    snow_rect_d(v, 0.0f, y, 480.0f, 6.2f, snow_bank_col(v, y + 3.0f));
  }
  /* 雪坡线以上的雪原：8px 列 × 24px 绝对 y 带（颜色取带中点，横向连续无接缝） */
  static const float HOLE_Y[4] = { 328.0f, 352.0f, 376.0f, 400.0f };
  for (int x = 0; x < 480; x += 8) {
    float top = snow_ground_y((float)x + 4.0f, accum);
    for (int b = 0; b < 4; b++) {
      float y0 = HOLE_Y[b], y1 = HOLE_Y[b] + 24.0f;
      if (y0 >= top) break;
      float yy1 = top < y1 ? top : y1;
      snow_rect_d(v, (float)x, y0, 8.0f, yy1 - y0, snow_plain_col(v, y0 + 12.0f));
    }
  }
  /* 雪原上的低对比起伏（放在雪坡线以上，不会越过雪坡顶） */
  snow_ell_d(v, 388.0f, 322.0f, 104.0f, 7.0f,
             snow_rgbmix(v, 128, 164, 196, 232, 246, 255, 0.26f, 1.0f));
  snow_ell_d(v, 116.0f, 325.0f, 92.0f, 6.4f,
             snow_rgbmix(v, 112, 148, 180, 27, 52, 80, 0.24f, 1.0f));
  /* 雪脊高光：线段连成平滑曲线，左冷蓝右月白 */
  for (int i = 0; i < 36; i++) {
    float x0 = (float)i * (480.0f / 36.0f), x1 = x0 + (480.0f / 36.0f);
    float m = (x0 + x1) * 0.5f;
    float k = 0.34f + 0.48f * (m / 480.0f);
    uint16_t c = snow_rgbmix(v, 188, 213, 236, 247, 251, 255, k, 1.0f);
    snow_ln_d(v, x0, snow_ground_y(x0, accum) - 0.9f, x1, snow_ground_y(x1, accum) - 0.9f, c);
  }
  /* 雪坡受光 / 阴影起伏：每处 2 层叠椭圆，让平涂也有渐弱的柔边 */
  {
    float gy = snow_ground_y(398.0f, accum);
    snow_ell_d(v, 398.0f, gy + 34.0f, 104.0f, 15.0f,
               snow_rgbmix(v, 150, 180, 210, 240, 249, 255, 0.16f, 1.0f));
    snow_ell_d(v, 398.0f, gy + 33.0f, 64.0f, 8.0f,
               snow_rgbmix(v, 150, 180, 210, 240, 249, 255, 0.14f, 1.0f));
  }
  {
    float gy = snow_ground_y(108.0f, accum);
    snow_ell_d(v, 108.0f, gy + 40.0f, 98.0f, 17.0f,
               snow_rgbmix(v, 120, 150, 182, 26, 50, 79, 0.22f, 1.0f));
    snow_ell_d(v, 108.0f, gy + 40.0f, 58.0f, 9.0f,
               snow_rgbmix(v, 120, 150, 182, 26, 50, 79, 0.16f, 1.0f));
  }
  snow_ell_d(v, 52.0f, 470.0f, 108.0f, 18.0f,
             snow_rgbmix(v, 100, 130, 162, 18, 40, 66, 0.30f, 1.0f));
  snow_ell_d(v, 436.0f, 468.0f, 98.0f, 16.0f,
             snow_rgbmix(v, 100, 130, 162, 24, 46, 72, 0.26f, 1.0f));
  {
    float gy = snow_ground_y(344.0f, accum);
    snow_ell_d(v, 344.0f, gy + 18.0f, 70.0f, 10.0f,
               snow_rgbmix(v, 170, 198, 224, 234, 245, 255, 0.14f, 1.0f));
    snow_ell_d(v, 344.0f, gy + 17.0f, 42.0f, 5.5f,
               snow_rgbmix(v, 170, 198, 224, 234, 245, 255, 0.12f, 1.0f));
  }
}

static void snow_pine(const snow_view_t &v, float bx, float baseY, float h, int tone) {
  static const float nd[3][3] = { { 6, 24, 34 }, { 8, 28, 41 }, { 16, 38, 55 } };
  static const float lt[3][3] = { { 25, 59, 73 }, { 24, 57, 73 }, { 28, 58, 77 } };
  static const float cp[3][3] = { { 235, 245, 255 }, { 213, 232, 248 }, { 178, 203, 226 } };
  static const float tr[3][3] = { { 36, 26, 24 }, { 30, 25, 28 }, { 27, 32, 42 } };
  static const float tl[3][3] = { { 86, 71, 62 }, { 68, 60, 62 }, { 49, 59, 74 } };
  int tiers = tone == 0 ? 5 : (tone == 1 ? 4 : 3);
  float halfT = tone == 0 ? 2.8f : 1.9f;
  float top0 = baseY - h;
  float thEnd = h * 0.34f * (1.0f - 0.11f * (float)(tiers - 1));
  float step = (h * 0.93f - thEnd) / (float)(tiers - 1);

  /* 树干 + 受光边 */
  snow_rect_d(v, bx - halfT, baseY - h * 0.30f, halfT * 2.0f, h * 0.30f + 4.0f,
              snow_rgb(v, tr[tone][0], tr[tone][1], tr[tone][2], 1.0f));
  snow_ln_d(v, bx + halfT * 0.45f, baseY - 1.0f, bx + halfT * 0.15f, baseY - h * 0.28f,
            snow_rgb(v, tl[tone][0], tl[tone][1], tl[tone][2], 0.85f));

  for (int i = 0; i < tiers; i++) {
    float f = tiers > 1 ? (float)i / (float)(tiers - 1) : 0.0f;
    float ty = top0 + (float)i * step;
    float th = h * 0.34f * (1.0f - 0.11f * f);
    float tw = h * (0.125f + 0.040f * (float)i) * (tone == 2 ? 0.92f : 1.0f);
    if (tw < 3.0f) tw = 3.0f;
    /* 深色针叶层 */
    snow_tri_d(v, bx, ty, bx - tw, ty + th, bx + tw, ty + th,
               snow_rgb(v, nd[tone][0], nd[tone][1], nd[tone][2], 1.0f));
    /* 右侧受光 */
    snow_tri_d(v, bx, ty + th * 0.14f, bx + tw * 0.93f, ty + th, bx + tw * 0.10f, ty + th,
               snow_rgb(v, lt[tone][0], lt[tone][1], lt[tone][2], 0.95f));
    /* 厚积雪帽 */
    snow_tri_d(v, bx, ty - 0.6f, bx + tw * 0.60f, ty + th * 0.38f, bx - tw * 0.58f, ty + th * 0.40f,
               snow_rgb(v, cp[tone][0], cp[tone][1], cp[tone][2], 1.0f));
  }
  /* 树尖雪帽 */
  snow_tri_d(v, bx, top0 - 1.6f, bx + 3.4f, top0 + 9.0f, bx - 3.4f, top0 + 9.0f,
             snow_rgb(v, cp[tone][0], cp[tone][1], cp[tone][2], 1.0f));
}

static const float SNOW_PINES[4][3] = {
    { 448.0f, 77.0f, 2.0f }, { 126.0f, 94.0f, 1.0f },
    { 151.0f, 58.0f, 1.0f }, { 56.0f, 182.0f, 0.0f }
};

static void snow_draw_pines(const snow_view_t &v, float accum, float dx) {
  for (int i = 0; i < 4; i++) {
    float tx = SNOW_PINES[i][0] + dx, th = SNOW_PINES[i][1];
    float by = snow_ground_y(SNOW_PINES[i][0], accum) + 3.0f;
    /* 与月光方向一致的左下柔影 */
    snow_ell_d(v, tx - th * 0.16f, by + 4.0f, th * 0.38f, th * 0.075f,
               snow_rgbmix(v, 120, 150, 182, 20, 42, 66, 0.46f, 1.0f));
    snow_ell_d(v, tx - th * 0.12f, by + 3.0f, th * 0.24f, th * 0.045f,
               snow_rgbmix(v, 120, 150, 182, 20, 42, 66, 0.40f, 1.0f));
  }
  for (int i = 0; i < 4; i++) {
    float tx = SNOW_PINES[i][0] + dx, th = SNOW_PINES[i][1];
    int tone = (int)SNOW_PINES[i][2];
    float by = snow_ground_y(SNOW_PINES[i][0], accum) + 3.0f;
    snow_pine(v, tx, by, th, tone);
    snow_ell_d(v, tx + 1.0f, by + 1.8f, th * 0.09f + 5.0f, 3.6f,
               snow_rgbmix(v, 172, 198, 222, 238, 248, 255, 0.60f, 1.0f));
  }
}

/* ------------------------------------------------------------------ */
/* 雪原装饰：雪粒 / 星芒 / 脚印                                          */
/* ------------------------------------------------------------------ */

static void snow_draw_grain(const snow_view_t &v, float accum) {
  for (int i = 0; i < 14; i++) {
    uint32_t id = (uint32_t)i;
    float x = snow_h01(id, 301u) * 480.0f;
    float gy = snow_ground_y(x, accum);
    float span = 478.0f - gy;
    if (span < 8.0f) continue;
    float y = gy + 4.0f + snow_h01(id, 302u) * (span - 5.0f);
    if (y > 476.0f) continue;
    uint16_t c;
    if (i & 1) c = snow_rgbmix(v, 180, 206, 230, 246, 251, 255, 0.46f, 1.0f);
    else c = snow_rgbmix(v, 160, 188, 214, 34, 60, 88, 0.34f, 1.0f);
    snow_ell_d(v, x, y, 1.35f, 1.0f, c);
  }
}

static void snow_draw_sparkles(const snow_view_t &v, float accum) {
  /* 18 颗四角星芒：位置/尺寸/节奏与 JS SN_SPARKS 同一套散列，闪烁由 time 解析式驱动。 */
  for (int i = 0; i < 14; i++) {
    uint32_t id = (uint32_t)i;
    float x = 12.0f + snow_h01(id, 31u) * 456.0f;
    float off = 14.0f + powf(snow_h01(id, 32u), 1.25f) * 64.0f;
    float rr = 2.3f + snow_h01(id, 33u) * 3.8f;
    float sp = 0.55f + snow_h01(id, 34u) * 0.95f;
    float ph = snow_h01(id, 35u) * SNOW_TAU;
    int big = snow_h01(id, 36u) > 0.68f;
    float gy = snow_ground_y(x, accum);
    float y = gy + off;
    if (y > 472.0f) y = 472.0f - (y - 472.0f) * 0.7f;
    if (y < gy + 6.0f || y > 477.0f) continue;
    float w = sinf(v.time * sp + ph);
    if (w < 0.0f) continue;
    float a = powf(w, 3.2f);
    if (a < 0.025f) continue;
    float len = rr * (0.78f + 0.55f * a);
    uint16_t c = snow_rgbmix(v, 214, 232, 250, 255, 255, 255, 0.45f + 0.55f * a, 1.0f);
    snow_ln_d(v, x - len, y, x + len, y, c);
    snow_ln_d(v, x, y - len, x, y + len, c);
    if (big || a > 0.62f) {
      float l2 = len * 0.46f;
      uint16_t c2 = snow_rgbmix(v, 200, 222, 244, 255, 255, 255, 0.22f + 0.36f * a, 1.0f);
      snow_ln_d(v, x - l2, y - l2, x + l2, y + l2, c2);
      snow_ln_d(v, x - l2, y + l2, x + l2, y - l2, c2);
    }
    snow_px_d(v, x, y, snow_rgb(v, 255, 255, 255, 0.86f + 0.14f * a));
  }
}

static inline void snow_cubic_pt(float p0x, float p0y, float p1x, float p1y,
                                 float p2x, float p2y, float p3x, float p3y,
                                 float t, float *ox, float *oy) {
  float u = 1.0f - t;
  float uu = u * u, tt = t * t;
  *ox = uu * u * p0x + 3.0f * uu * t * p1x + 3.0f * u * tt * p2x + tt * t * p3x;
  *oy = uu * u * p0y + 3.0f * uu * t * p1y + 3.0f * u * tt * p2y + tt * t * p3y;
}

/* 脚印：从画面左下爬上雪坡、延伸到雪人脚边（10 枚，随 snBuild 前 23% 一枚枚出现）。 */
static void snow_draw_footprints(const snow_view_t &v, float accum, float build) {
  float p3x = SNOW_MAN_X - 44.0f;
  float p3y = snow_ground_y(SNOW_MAN_X, accum) + 3.0f + 20.0f;
  float b = snow_sat(build * 0.01f);
  for (int i = 0; i < 10; i++) {
    float appear = snow_sat((b - (0.025f + (float)i * 0.017f)) / 0.055f);
    if (appear <= 0.001f) continue;
    float t = 0.105f + (float)i * 0.084f;
    float px, py, nx, ny;
    snow_cubic_pt(100.0f, 482.0f, 158.0f, 442.0f, 232.0f, 434.0f, p3x, p3y, t, &px, &py);
    snow_cubic_pt(100.0f, 482.0f, 158.0f, 442.0f, 232.0f, 434.0f, p3x, p3y,
                  t + 0.02f > 1.0f ? 1.0f : t + 0.02f, &nx, &ny);
    float dx = nx - px, dy = ny - py;
    float len = sqrtf(dx * dx + dy * dy);
    if (len < 0.001f) len = 1.0f;
    float side = (i % 2 == 0) ? 1.0f : -1.0f;
    float e = snow_ease_out_cubic(appear);
    float x = px + (-dy / len) * side * 5.4f * e;
    float y = py + (dx / len) * side * 5.4f * e;
    /* JS 里的旋转椭圆 (5.7 x 10) 用轴对齐包围椭圆近似（轴向半径按旋转角投影） */
    float rot = atan2f(dy, dx) - SNOW_PI / 2.0f + side * 0.16f;
    float cr = cosf(rot), sr = sinf(rot);
    float erx = sqrtf(5.7f * 5.7f * cr * cr + 10.0f * 10.0f * sr * sr) * e;
    float ery = sqrtf(5.7f * 5.7f * sr * sr + 10.0f * 10.0f * cr * cr) * e;
    if (erx < 0.4f || ery < 0.4f) continue;
    uint16_t rim = snow_rgbmix(v, 150, 180, 210, 238, 248, 255, 0.62f, 1.0f);
    snow_ell_d(v, x + 0.8f * e, y - 0.6f * e, erx * 1.05f, ery * 1.08f, rim);
    snow_ell_d(v, x, y, erx, ery, snow_rgbmix(v, 140, 170, 200, 42, 67, 97, 0.60f, 1.0f));
    if ((i & 1) == 0) {
      snow_ell_d(v, x + 0.2f * e, y + 1.2f * e, erx * 0.70f, ery * 0.68f,
                 snow_rgbmix(v, 140, 170, 200, 24, 47, 76, 0.62f, 1.0f));
    }
  }
}

/* ------------------------------------------------------------------ */
/* 雪人：三颗分层明暗的雪球                                              */
/* ------------------------------------------------------------------ */

static void snow_ball(const snow_view_t &v, float cx, float cy, float rx, float ry, int idx) {
  if (rx < 1.0f || ry < 1.0f) return;
  /* 轻微不规则的轮廓：4 处凸起（角度随 idx 变化，避免三球同形） */
  static const float bumpAng[3][4] = {
    { -2.96f, -1.62f, -0.38f, 2.42f }, { -2.78f, -1.24f, -0.22f, 0.54f },
    { -2.86f, -1.80f, -0.46f, 0.30f }
  };
  static const float bumpSz[3][4] = {
    { 0.205f, 0.170f, 0.215f, 0.170f }, { 0.195f, 0.180f, 0.215f, 0.165f },
    { 0.205f, 0.165f, 0.220f, 0.170f }
  };
  for (int j = 0; j < 4; j++) {
    float a = bumpAng[idx][j];
    float br = rx * bumpSz[idx][j];
    float bx = cx + cosf(a) * rx * 0.90f;
    float by = cy + sinf(a) * ry * 0.90f;
    snow_ell_d(v, bx + rx * 0.012f, by + rx * 0.016f, br + rx * 0.026f, br * 0.95f + rx * 0.024f,
               snow_rgb(v, 68, 100, 134, 1.0f));
    snow_ell_d(v, bx, by, br, br * 0.94f, snow_rgb(v, 180, 207, 231, 1.0f));
  }
  /* 冷色描边 → 左下反光边（bounce）→ 主体（整体比前一版提亮，贴近 JS 雪球的高光） */
  snow_ell_d(v, cx, cy, rx, ry, snow_rgb(v, 66, 98, 132, 1.0f));
  snow_ell_d(v, cx - rx * 0.030f, cy + ry * 0.050f, rx * 0.962f, ry * 0.955f,
             snow_rgb(v, 190, 214, 238, 1.0f));
  snow_ell_d(v, cx + rx * 0.012f, cy - ry * 0.012f, rx * 0.922f, ry * 0.922f,
             snow_rgb(v, 178, 205, 230, 1.0f));
  /* 左下冷蓝阴影两阶 */
  snow_ell_d(v, cx - rx * 0.11f, cy + ry * 0.12f, rx * 0.80f, ry * 0.79f,
             snow_rgb(v, 158, 186, 213, 1.0f));
  snow_ell_d(v, cx - rx * 0.26f, cy + ry * 0.29f, rx * 0.60f, ry * 0.57f,
             snow_rgb(v, 128, 157, 187, 1.0f));
  /* 右上月光亮部三阶（含高光点） */
  snow_ell_d(v, cx + rx * 0.15f, cy - ry * 0.16f, rx * 0.68f, ry * 0.66f,
             snow_rgb(v, 207, 227, 244, 1.0f));
  snow_ell_d(v, cx + rx * 0.29f, cy - ry * 0.32f, rx * 0.43f, ry * 0.41f,
             snow_rgb(v, 235, 245, 253, 1.0f));
  snow_ell_d(v, cx + rx * 0.36f, cy - ry * 0.43f, rx * 0.24f, ry * 0.16f,
             snow_rgb(v, 252, 253, 255, 1.0f));
  /* 雪粒纹理：亮面细白点、暗面冷蓝小坑 */
  for (int j = 0; j < 6; j++) {
    uint32_t id = (uint32_t)(idx * 16 + j);
    float a = snow_h01(id, 91u) * SNOW_TAU;
    float rr = sqrtf(snow_h01(id, 92u)) * 0.76f;
    float gx = cx + cosf(a) * rr * rx;
    float gy = cy + sinf(a) * rr * ry;
    float gr = rx * (0.028f + 0.036f * snow_h01(id, 93u));
    float lit = (gx - cx) * 0.55f - (gy - cy) * 0.83f;
    if (lit > 0.0f) snow_ell_d(v, gx, gy, gr * 1.5f, gr, snow_rgb(v, 247, 251, 255, 1.0f));
    else snow_ell_d(v, gx, gy, gr * 1.5f, gr, snow_rgb(v, 108, 138, 170, 1.0f));
  }
}

static void snow_coal(const snow_view_t &v, float x, float y, float r) {
  if (r <= 0.2f) return;
  snow_ell_d(v, x, y, r * 1.04f, r * 0.93f, snow_rgb(v, 8, 11, 16, 1.0f));
  if (r > 2.5f) {
    /* 大煤块（眼/扣）：第二块叠出微微不规则的轮廓 + 冷高光 */
    snow_ell_d(v, x + r * 0.32f, y + r * 0.20f, r * 0.74f, r * 0.68f, snow_rgb(v, 8, 11, 16, 1.0f));
  }
  /* 只有逻辑半径 >= 2 的煤块才点冷高光，否则 1px 的高光会盖掉 1px 的小煤粒（嘴/小纽扣） */
  if (r * v.sc >= 1.8f) {
    float gr = r * 0.27f;
    if (gr < 0.55f) gr = 0.55f;
    snow_ell_d(v, x + r * 0.32f, y - r * 0.38f, gr, gr, snow_rgb(v, 154, 186, 218, 0.92f));
  }
}

/* ------------------------------------------------------------------ */
/* 雪人：树枝手臂 / 礼帽 / 红围巾                                         */
/* ------------------------------------------------------------------ */

static inline void snow_rot_pt(float ox, float oy, float cs, float sn, float hs, float u, float w,
                               float *px, float *py) {
  *px = ox + (u * cs - w * sn) * hs;
  *py = oy + (u * sn + w * cs) * hs;
}

static void snow_hat_quad(const snow_view_t &v, float ox, float oy, float cs, float sn,
                          float hs, float a0, float b0, float a1, float b1, float a2,
                          float b2, float a3, float b3, uint16_t c) {
  float x0, y0, x1, y1, x2, y2, x3, y3;
  snow_rot_pt(ox, oy, cs, sn, hs, a0, b0, &x0, &y0);
  snow_rot_pt(ox, oy, cs, sn, hs, a1, b1, &x1, &y1);
  snow_rot_pt(ox, oy, cs, sn, hs, a2, b2, &x2, &y2);
  snow_rot_pt(ox, oy, cs, sn, hs, a3, b3, &x3, &y3);
  snow_tri_d(v, x0, y0, x1, y1, x2, y2, c);
  snow_tri_d(v, x0, y0, x2, y2, x3, y3, c);
}

/* ------------------------------------------------------------------ */
/* 雪人表情（4 种 mood）：大眼双高光 / 眨眼 / 眉毛 / 腮红雀斑 / 歪胡萝卜    */
/* ------------------------------------------------------------------ */

static void snow_eye_open(const snow_view_t &v, float ex, float ey, float r,
                          float hx1, float hy1, float hx2, float hy2) {
  if (r <= 0.3f) return;
  snow_ell_d(v, ex, ey, r * 1.05f, r * 0.95f, snow_rgb(v, 9, 12, 18, 1.0f));
  if (r * v.sc >= 2.0f) {
    snow_ell_d(v, ex + r * 0.30f, ey + r * 0.20f, r * 0.72f, r * 0.66f, snow_rgb(v, 9, 12, 18, 1.0f));
  }
  float g1 = r * 0.30f, g2 = r * 0.15f;
  if (g1 * v.sc < 0.60f) g1 = 0.60f / v.sc;
  if (g2 * v.sc < 0.45f) g2 = 0.45f / v.sc;
  snow_ell_d(v, ex + r * hx1, ey + r * hy1, g1, g1 * 0.92f, snow_rgb(v, 210, 231, 250, 0.97f));
  snow_ell_d(v, ex + r * hx2, ey + r * hy2, g2, g2, snow_rgb(v, 250, 253, 255, 0.95f));
}

/* 闭眼 / 眨眼 / wink 的 ⌒ 弧线（3 段折线） */
static void snow_eye_arc(const snow_view_t &v, float ex, float ey, float w, float up) {
  uint16_t c = snow_rgb(v, 14, 19, 28, 1.0f);
  snow_ln_d(v, ex - w, ey + up * 0.25f, ex - w * 0.55f, ey - up * 0.55f, c);
  snow_ln_d(v, ex - w * 0.55f, ey - up * 0.55f, ex + w * 0.55f, ey - up * 0.55f, c);
  snow_ln_d(v, ex + w * 0.55f, ey - up * 0.55f, ex + w, ey + up * 0.25f, c);
}

static void snow_brow3(const snow_view_t &v, float x0, float y0, float xm, float ym,
                       float x1, float y1) {
  uint16_t c = snow_rgb(v, 28, 34, 48, 1.0f);
  snow_ln_d(v, x0, y0, xm, ym, c);
  snow_ln_d(v, xm, ym, x1, y1, c);
}

static void snow_cheek(const snow_view_t &v, float cx, float cy, float ms, float st, int side) {
  snow_ell_d(v, cx, cy, 6.3f * ms, 3.8f * ms,
             snow_rgbmix(v, 190, 212, 234, 238, 124, 146, 0.22f * st, 1.0f));
  snow_ell_d(v, cx, cy, 4.2f * ms, 2.5f * ms,
             snow_rgbmix(v, 194, 215, 236, 240, 108, 134, 0.36f * st, 1.0f));
  static const float fr[3][2] = { { -2.4f, -1.1f }, { -0.1f, 1.0f }, { 2.5f, -0.9f } };
  uint16_t fc = snow_rgbmix(v, 196, 214, 234, 168, 92, 86, 0.58f, 1.0f);
  for (int i = 0; i < 3; i++) {
    snow_ell_d(v, cx + fr[i][0] * ms * (float)side, cy + fr[i][1] * ms,
               0.78f * ms, 0.68f * ms, fc);
  }
}

/* 胡萝卜鼻：随 mood 改变角度/长度/基准粗度；锥形分面 + 上缘高光 + 圈纹 + 鼻根影 */
static void snow_draw_nose(const snow_view_t &v, float hx, float hy, float ms, float tNose,
                           float ang, float len0, float hb0) {
  float en = snow_ease_out_back(snow_sat(tNose));
  if (en > 1.12f) en = 1.12f;
  float nbx = hx + 0.5f * ms, nby = hy + 2.2f * ms;
  float axn = cosf(ang), ayn = sinf(ang);
  float nxn = -ayn, nyn = axn;
  float L = len0 * ms * en;
  float hb = hb0 * ms * (0.50f + 0.50f * snow_sat(tNose));
  float btx = nbx - nxn * hb, bty = nby - nyn * hb;
  float bbx = nbx + nxn * hb, bby = nby + nyn * hb;
  float tx = nbx + axn * L, ty = nby + ayn * L;
  snow_ell_d(v, nbx + 2.6f * ms, nby + 3.2f * ms, 5.8f * ms, 4.4f * ms,
             snow_rgbmix(v, 190, 214, 236, 34, 58, 88, 0.30f, 1.0f));
  snow_ell_d(v, nbx, nby, 4.3f * ms, 6.7f * ms, snow_rgb(v, 166, 64, 16, 1.0f));
  snow_tri_d(v, btx, bty, bbx, bby, tx, ty, snow_rgb(v, 204, 86, 22, 1.0f));
  snow_tri_d(v, btx, bty, nbx - nxn * hb * 0.25f, nby - nyn * hb * 0.25f, tx, ty,
             snow_rgb(v, 248, 140, 40, 1.0f));
  snow_tri_d(v, bbx, bby, nbx + nxn * hb * 0.42f, nby + nyn * hb * 0.42f, tx, ty,
             snow_rgb(v, 178, 70, 16, 1.0f));
  snow_ln_d(v, btx - nxn * 0.9f * ms, bty - nyn * 0.9f * ms,
            nbx + axn * L * 0.78f - nxn * 0.7f * ms, nby + ayn * L * 0.78f - nyn * 0.7f * ms,
            snow_rgb(v, 255, 196, 104, 1.0f));
  if (tNose > 0.45f) {
    for (int j = 0; j < 2; j++) {
      float u = j == 0 ? 0.38f : 0.62f;
      float cx0 = nbx + axn * L * u, cy0 = nby + ayn * L * u;
      float hh = hb * (1.0f - u) + 0.4f * ms;
      snow_ln_d(v, cx0 - nxn * hh * 0.50f, cy0 - nyn * hh * 0.50f,
                cx0 + nxn * hh * 0.52f, cy0 + nyn * hh * 0.52f,
                snow_rgb(v, 164, 62, 14, 1.0f));
    }
  }
}

/* 嘴：mood 0 七点微笑 / 1 张嘴吐舌+门牙 / 2 歪嘴笑+舌尖 / 3 小 O 嘴 */
static void snow_draw_mouth(const snow_view_t &v, float hx, float hy, float ms, int mood,
                            float tMouth) {
  if (tMouth <= 0.001f) return;
  if (mood == 1) {
    float e = snow_ease_out_back(snow_sat(tMouth));
    if (e <= 0.02f) return;
    float mx = hx + 1.2f * ms, my = hy + 8.2f * ms;
    snow_ell_d(v, mx, my, 8.9f * ms * e, 5.5f * ms * e, snow_rgb(v, 44, 17, 27, 1.0f));
    snow_ell_d(v, mx + 1.2f * ms, my + 1.6f * ms, 6.3f * ms * e, 3.4f * ms * e,
               snow_rgb(v, 90, 30, 42, 1.0f));
    snow_ell_d(v, hx - 1.3f * ms, hy + 4.4f * ms, 2.1f * ms * e, 1.8f * ms * e,
               snow_rgb(v, 250, 252, 252, 1.0f));
    snow_ell_d(v, hx + 2.4f * ms, hy + 4.4f * ms, 2.1f * ms * e, 1.8f * ms * e,
               snow_rgb(v, 250, 252, 252, 1.0f));
    snow_ell_d(v, hx + 4.0f * ms, hy + 11.6f * ms, 4.3f * ms * e, 3.5f * ms * e,
               snow_rgb(v, 240, 120, 140, 1.0f));
    snow_ell_d(v, hx + 4.5f * ms, hy + 10.8f * ms, 2.3f * ms * e, 1.5f * ms * e,
               snow_rgb(v, 255, 174, 186, 1.0f));
    snow_ln_d(v, hx + 4.2f * ms, hy + 9.4f * ms, hx + 4.1f * ms, hy + 12.8f * ms,
              snow_rgb(v, 196, 80, 104, 0.9f));
    return;
  }
  if (mood == 3) {
    float e = snow_ease_out_back(snow_sat(tMouth));
    if (e <= 0.02f) return;
    snow_ell_d(v, hx + 1.4f * ms, hy + 9.8f * ms, 3.5f * ms * e, 4.3f * ms * e,
               snow_rgb(v, 22, 16, 24, 1.0f));
    snow_ell_d(v, hx + 1.4f * ms, hy + 10.5f * ms, 2.0f * ms * e, 2.5f * ms * e,
               snow_rgb(v, 96, 34, 44, 1.0f));
    return;
  }
  if (mood == 2) {
    static const float sm[5][3] = {
      { -9.4f, 10.4f, 1.75f }, { -5.0f, 12.2f, 1.90f }, { -0.2f, 12.5f, 1.95f },
      { 4.4f, 11.3f, 1.85f }, { 8.6f, 8.8f, 1.80f }
    };
    for (int i = 0; i < 5; i++) {
      float local = snow_sat((tMouth - (float)i * 0.09f) / 0.55f);
      if (local <= 0.001f) continue;
      snow_coal(v, hx + sm[i][0] * ms, hy + sm[i][1] * ms,
                sm[i][2] * ms * snow_ease_out_back(local));
    }
    float te = snow_ease_out_back(snow_sat((tMouth - 0.35f) / 0.50f));
    if (te > 0.02f) {
      snow_ell_d(v, hx + 10.4f * ms, hy + 10.8f * ms, 2.8f * ms * te, 2.5f * ms * te,
                 snow_rgb(v, 240, 122, 142, 0.96f));
      snow_ell_d(v, hx + 10.5f * ms, hy + 10.2f * ms, 1.3f * ms * te, 1.0f * ms * te,
                 snow_rgb(v, 255, 178, 188, 0.95f));
    }
    return;
  }
  /* mood 0：7 颗煤点温和上弯微笑 */
  for (int i = 0; i < 7; i++) {
    float u = (float)i / 6.0f;
    float a = 0.44f + u * 2.26f;
    float mx = hx + 1.0f * ms + cosf(a) * 13.2f * ms;
    float my = hy + 5.6f * ms + sinf(a) * 7.6f * ms;
    float local = snow_sat((tMouth - (float)i * 0.075f) / 0.55f);
    if (local <= 0.001f) continue;
    snow_coal(v, mx, my, 1.82f * ms * snow_ease_out_back(local));
  }
}

static void snow_draw_face(const snow_view_t &v, float hx, float hy, float ms, int mood,
                           float cheekA, float tEyes, float tNose, float tMouth) {
  float t = v.time;
  /* ---- 腮红 + 雀斑 ---- */
  if (cheekA > 0.01f) {
    float st = (mood == 1 ? 1.14f : (mood == 3 ? 1.02f : 0.96f)) * cheekA;
    snow_cheek(v, hx - 15.6f * ms, hy + 5.4f * ms, ms, st, -1);
    snow_cheek(v, hx + 16.4f * ms, hy + 4.6f * ms, ms, st, 1);
  }
  /* ---- 眼睛（大眼 + 双高光；约 4.2s 一次 0.11s 短暂眨眼；mood2 固定右眼 wink）---- */
  float bp = fmodf(t + 0.85f, 4.2f);
  if (bp < 0.0f) bp += 4.2f;
  int blink = (bp < 0.11f && tEyes > 0.9f) ? 1 : 0;
  if (tEyes > 0.001f) {
    float se = snow_ease_out_back(snow_sat(tEyes));
    if (se > 0.05f) {
      float elx = hx - 8.8f * ms, ely = hy - 4.0f * ms;
      float erx = hx + 9.2f * ms, ery = hy - 4.9f * ms;
      if (mood == 3) {
        if (blink) {
          snow_eye_arc(v, elx, ely, 4.0f * ms, 1.7f * ms);
          snow_eye_arc(v, erx, ery, 4.2f * ms, 1.8f * ms);
        } else {
          for (int k = 0; k < 2; k++) {
            float ex = k == 0 ? elx : erx, ey = k == 0 ? ely : ery;
            float ew = (k == 0 ? 4.8f : 4.95f) * ms * se;
            float eh = (k == 0 ? 4.7f : 4.85f) * ms * se;
            snow_ell_d(v, ex, ey, ew, eh, snow_rgb(v, 240, 245, 250, 1.0f));
            snow_ell_d(v, ex + 0.35f * ms, ey + 0.45f * ms, ew * 0.58f, eh * 0.60f,
                       snow_rgb(v, 12, 16, 23, 1.0f));
            snow_ell_d(v, ex + 1.25f * ms, ey - 0.85f * ms, 1.05f * ms * se, 0.95f * ms * se,
                       snow_rgb(v, 250, 253, 255, 1.0f));
            snow_ell_d(v, ex - 0.7f * ms, ey + 1.5f * ms, 0.60f * ms * se, 0.55f * ms * se,
                       snow_rgb(v, 182, 208, 236, 0.9f));
          }
        }
      } else if (mood == 2) {
        if (blink) snow_eye_arc(v, elx, ely, 4.0f * ms, 1.6f * ms);
        else snow_eye_open(v, elx, ely, 3.45f * ms * se, 0.32f, -0.40f, -0.30f, 0.26f);
        snow_eye_arc(v, erx, ery + 0.8f * ms, 4.3f * ms, 1.7f * ms);
      } else if (mood == 1) {
        if (blink) {
          snow_eye_arc(v, elx, ely, 3.8f * ms, 1.5f * ms);
          snow_eye_arc(v, erx, ery, 4.0f * ms, 1.6f * ms);
        } else {
          snow_eye_open(v, elx, ely, 3.55f * ms * se, 0.34f, -0.28f, -0.30f, 0.24f);
          snow_eye_open(v, erx, ery, 3.80f * ms * se, -0.30f, -0.34f, 0.28f, 0.24f);
        }
      } else {
        if (blink) {
          snow_eye_arc(v, elx, ely, 3.7f * ms, 1.5f * ms);
          snow_eye_arc(v, erx, ery, 3.9f * ms, 1.55f * ms);
        } else {
          snow_eye_open(v, elx, ely, 3.30f * ms * se, 0.32f, -0.40f, -0.30f, 0.26f);
          snow_eye_open(v, erx, ery, 3.55f * ms * se, 0.32f, -0.40f, -0.30f, 0.26f);
        }
      }
      /* 眉毛（与眼睛一起出现） */
      if (tEyes > 0.35f) {
        if (mood == 1) {
          snow_brow3(v, hx - 12.6f * ms, hy - 10.7f * ms, hx - 8.8f * ms, hy - 11.8f * ms,
                     hx - 5.2f * ms, hy - 10.9f * ms);
          snow_brow3(v, hx + 5.8f * ms, hy - 8.6f * ms, hx + 9.6f * ms, hy - 8.9f * ms,
                     hx + 12.8f * ms, hy - 8.2f * ms);
        } else if (mood == 2) {
          snow_brow3(v, hx - 12.4f * ms, hy - 9.0f * ms, hx - 8.8f * ms, hy - 9.7f * ms,
                     hx - 5.4f * ms, hy - 9.1f * ms);
          snow_brow3(v, hx + 5.4f * ms, hy - 10.3f * ms, hx + 9.4f * ms, hy - 11.9f * ms,
                     hx + 12.9f * ms, hy - 10.6f * ms);
        } else if (mood == 3) {
          snow_brow3(v, hx - 12.4f * ms, hy - 10.5f * ms, hx - 8.8f * ms, hy - 11.8f * ms,
                     hx - 5.4f * ms, hy - 10.8f * ms);
          snow_brow3(v, hx + 5.6f * ms, hy - 10.9f * ms, hx + 9.2f * ms, hy - 12.0f * ms,
                     hx + 12.8f * ms, hy - 10.8f * ms);
        } else {
          snow_brow3(v, hx - 12.6f * ms, hy - 9.4f * ms, hx - 8.8f * ms, hy - 10.6f * ms,
                     hx - 5.2f * ms, hy - 9.8f * ms);
          snow_brow3(v, hx + 5.6f * ms, hy - 10.1f * ms, hx + 9.4f * ms, hy - 11.0f * ms,
                     hx + 12.7f * ms, hy - 9.8f * ms);
        }
      }
    }
  }
  /* ---- 胡萝卜鼻（角度/长度随 mood 略变）---- */
  if (tNose > 0.001f) {
    float na = 0.135f, nl = 29.0f, nh = 6.8f;
    if (mood == 1) { na = 0.235f; nl = 30.0f; nh = 7.2f; }
    else if (mood == 2) { na = 0.030f; nl = 29.0f; nh = 6.8f; }
    else if (mood == 3) { na = 0.115f; nl = 27.5f; nh = 6.5f; }
    snow_draw_nose(v, hx, hy, ms, tNose, na, nl, nh);
  }
  /* ---- 嘴 ---- */
  snow_draw_mouth(v, hx, hy, ms, mood, tMouth);
}

/* ------------------------------------------------------------------ */
/* 6 款帽子：主色 snHatColor + 固定配件（奶油毛边/金饰/灰提手/深色帽带）     */
/* ------------------------------------------------------------------ */

typedef struct {
  float ox, oy, cs, sn, hs;
  float r, g, b;
} snow_hat_ctx_t;

static void snow_hat_ell(const snow_view_t &v, const snow_hat_ctx_t &h, float u, float w,
                         float rx, float ry, uint16_t c) {
  float px, py;
  snow_rot_pt(h.ox, h.oy, h.cs, h.sn, h.hs, u, w, &px, &py);
  snow_ell_d(v, px, py, rx * h.hs, ry * h.hs, c);
}

static void snow_hat_line(const snow_view_t &v, const snow_hat_ctx_t &h, float u0, float w0,
                          float u1, float w1, uint16_t c) {
  float x0, y0, x1, y1;
  snow_rot_pt(h.ox, h.oy, h.cs, h.sn, h.hs, u0, w0, &x0, &y0);
  snow_rot_pt(h.ox, h.oy, h.cs, h.sn, h.hs, u1, w1, &x1, &y1);
  snow_ln_d(v, x0, y0, x1, y1, c);
}

/* 0 经典礼帽：主色帽筒/帽檐 + 深色帽带 + 金色小扣 + 帽顶/帽檐落雪 */
static void snow_hat_tophat(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float ox = h.ox, oy = h.oy, cs = h.cs, sn = h.sn, hs = h.hs;
  float r = h.r, g = h.g, b = h.b;
  uint16_t colD = snow_rgbmix(v, r, g, b, 8, 12, 20, 0.55f, 1.0f);
  uint16_t colM = snow_rgbmix(v, r, g, b, 255, 255, 255, 0.10f, 0.92f);
  uint16_t colL = snow_rgbmix(v, r, g, b, 255, 255, 255, 0.28f, 0.96f);
  uint16_t colH = snow_rgbmix(v, r, g, b, 255, 255, 255, 0.46f, 0.92f);
  snow_hat_ell(v, h, 0.0f, 2.3f, 43.5f, 8.8f, colD);
  snow_hat_ell(v, h, 2.0f, 1.2f, 37.0f, 5.8f, colM);
  snow_hat_ell(v, h, 4.0f, 0.2f, 26.0f, 3.0f, colL);
  snow_hat_line(v, h, 12.0f, -6.4f, 35.0f, -2.8f, colH);
  snow_hat_quad(v, ox, oy, cs, sn, hs, -27.5f, 0.0f, 27.5f, 0.0f, 29.5f, -38.0f, -29.5f, -38.0f,
                snow_rgbmix(v, r, g, b, 8, 12, 20, 0.36f, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 9.0f, 0.0f, 27.5f, 0.0f, 29.5f, -38.0f, 11.5f, -38.0f,
                snow_rgbmix(v, r, g, b, 255, 255, 255, 0.14f, 0.94f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 19.0f, 0.0f, 26.5f, 0.0f, 28.4f, -38.0f, 21.0f, -38.0f, colL);
  snow_hat_line(v, h, 28.6f, -10.2f, 29.4f, -36.0f, colH);
  snow_hat_quad(v, ox, oy, cs, sn, hs, -29.0f, -16.0f, 29.0f, -16.0f, 29.5f, -25.0f, -29.5f, -25.0f,
                snow_rgb(v, 18, 22, 32, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 8.0f, -16.0f, 29.0f, -16.0f, 29.5f, -25.0f, 10.0f, -25.0f,
                snow_rgb(v, 42, 50, 68, 1.0f));
  snow_hat_line(v, h, -6.0f, -23.8f, 26.0f, -23.0f,
                snow_rgbmix(v, 232, 192, 110, 255, 240, 200, 0.30f, 0.9f));
  snow_hat_ell(v, h, 20.5f, -20.5f, 3.3f, 3.8f, snow_rgb(v, 244, 196, 98, 1.0f));
  snow_hat_ell(v, h, 21.2f, -21.4f, 1.4f, 1.5f, snow_rgb(v, 255, 238, 184, 1.0f));
  snow_hat_ell(v, h, 0.0f, -38.0f, 29.0f, 7.8f, snow_rgbmix(v, r, g, b, 8, 12, 20, 0.42f, 1.0f));
  snow_hat_ell(v, h, 2.0f, -38.8f, 20.0f, 4.6f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.16f, 0.95f));
  snow_hat_ell(v, h, -1.0f, -42.0f, 25.0f, 6.0f, snow_rgb(v, 218, 235, 249, 1.0f));
  snow_hat_ell(v, h, -4.0f, -43.8f, 17.0f, 3.2f, snow_rgb(v, 249, 252, 255, 1.0f));
  snow_hat_ell(v, h, 10.0f, -42.5f, 8.0f, 2.6f, snow_rgb(v, 238, 247, 255, 1.0f));
  snow_hat_ell(v, h, -31.0f, 0.6f, 10.0f, 3.0f, snow_rgb(v, 238, 248, 255, 1.0f));
  snow_hat_ell(v, h, 31.0f, -1.7f, 8.4f, 2.5f, snow_rgb(v, 240, 249, 255, 1.0f));
  snow_hat_ell(v, h, 39.0f, 2.7f, 3.4f, 2.6f, snow_rgb(v, 230, 243, 254, 1.0f));
  snow_hat_ell(v, h, -32.0f, 1.9f, 8.0f, 1.5f, snow_rgb(v, 184, 211, 236, 1.0f));
}

/* 1 针织毛线帽（默认）：松软圆顶 + 竖罗纹 + 粗翻边奶油罗纹帽檐 + 大绒球 + 落雪 */
static void snow_hat_beanie(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float r = h.r, g = h.g, b = h.b;
  float cr = 240.0f + (r - 240.0f) * 0.12f;
  float cg = 235.0f + (g - 235.0f) * 0.12f;
  float cb = 224.0f + (b - 224.0f) * 0.12f;
  snow_hat_ell(v, h, 0.0f, -3.6f, 28.2f, 17.0f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.50f, 1.0f));
  snow_hat_ell(v, h, 0.0f, -4.8f, 26.8f, 15.8f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 5.5f, -10.6f, 17.2f, 8.8f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.22f, 1.0f));
  snow_hat_ell(v, h, 10.5f, -13.5f, 7.0f, 3.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.44f, 1.0f));
  for (int i = 0; i < 6; i++) {
    float xi = -17.5f + (float)i * 7.0f;
    snow_hat_line(v, h, xi, -1.0f, xi * 0.55f, -16.6f,
                  snow_rgbmix(v, r, g, b, 8, 12, 22, 0.26f, 1.0f));
  }
  for (int i = 0; i < 3; i++) {
    float xi = -5.0f + (float)i * 7.0f;
    snow_hat_line(v, h, xi + 3.0f, -6.0f, xi * 0.55f + 2.6f, -16.0f,
                  snow_rgbmix(v, r, g, b, 255, 255, 255, 0.30f, 1.0f));
  }
  snow_hat_ell(v, h, 0.0f, 3.4f, 30.4f, 7.6f, snow_rgb(v, cr, cg, cb, 0.78f));
  snow_hat_ell(v, h, 0.0f, 1.8f, 29.2f, 7.2f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 2.0f, 0.2f, 22.0f, 3.1f, snow_rgbmix(v, cr, cg, cb, 255, 252, 244, 0.55f, 1.0f));
  for (int i = 0; i < 7; i++) {
    float xi = -22.5f + (float)i * 7.5f;
    snow_hat_line(v, h, xi, -2.8f, xi + 0.8f, 7.8f,
                  snow_rgbmix(v, cr, cg, cb, r, g, b, 0.28f, 0.82f));
  }
  float pr = r + (242.0f - r) * 0.72f, pg = g + (236.0f - g) * 0.72f, pb = b + (228.0f - b) * 0.72f;
  snow_hat_ell(v, h, -0.6f, -26.6f, 12.1f, 11.8f, snow_rgbmix(v, pr, pg, pb, 40, 56, 78, 0.42f, 1.0f));
  snow_hat_ell(v, h, -1.0f, -27.6f, 11.2f, 11.0f, snow_rgb(v, pr, pg, pb, 1.0f));
  snow_hat_ell(v, h, 2.6f, -30.8f, 5.4f, 4.4f, snow_rgbmix(v, pr, pg, pb, 255, 255, 255, 0.35f, 1.0f));
  snow_hat_ell(v, h, 4.0f, -32.2f, 2.4f, 1.9f, snow_rgb(v, 255, 253, 249, 0.96f));
  snow_hat_line(v, h, -10.0f, -24.0f, -12.4f, -22.6f, snow_rgb(v, pr, pg, pb, 0.82f));
  snow_hat_line(v, h, 8.4f, -22.2f, 11.0f, -20.8f, snow_rgb(v, pr, pg, pb, 0.86f));
  snow_hat_line(v, h, -5.6f, -36.2f, -6.4f, -38.6f, snow_rgb(v, pr, pg, pb, 0.86f));
  snow_hat_line(v, h, 5.6f, -37.2f, 7.6f, -39.0f, snow_rgb(v, pr, pg, pb, 0.92f));
  snow_hat_ell(v, h, -3.0f, -36.6f, 7.2f, 2.6f, snow_rgb(v, 248, 252, 255, 1.0f));
  snow_hat_ell(v, h, -13.0f, -15.6f, 7.0f, 2.2f, snow_rgb(v, 220, 236, 250, 1.0f));
  snow_hat_ell(v, h, 16.0f, -8.6f, 3.8f, 2.8f, snow_rgb(v, 208, 230, 248, 1.0f));
}

/* 2 圣诞帽：软锥帽身向右侧弯垂 + 奶油毛绒帽檐 + 末端白绒球 + 冬青叶红果 + 雪 */
static void snow_hat_santa(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float r = h.r, g = h.g, b = h.b;
  float cr = 242.0f + (r - 242.0f) * 0.06f;
  float cg = 236.0f + (g - 236.0f) * 0.06f;
  float cb = 226.0f + (b - 226.0f) * 0.06f;
  snow_hat_ell(v, h, -0.5f, -6.2f, 25.6f, 13.2f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.42f, 1.0f));
  snow_hat_ell(v, h, 0.0f, -6.0f, 24.0f, 12.0f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 1.0f, -16.0f, 20.0f, 10.8f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 6.0f, -25.6f, 15.0f, 9.0f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 14.0f, -32.4f, 10.0f, 7.2f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 23.0f, -35.4f, 6.8f, 5.4f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 30.5f, -33.5f, 5.0f, 4.0f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 5.5f, -14.5f, 11.0f, 4.4f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.20f, 1.0f));
  snow_hat_ell(v, h, 12.5f, -26.0f, 6.2f, 3.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.24f, 1.0f));
  snow_hat_ell(v, h, 20.0f, -34.0f, 3.6f, 2.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.28f, 1.0f));
  snow_hat_line(v, h, -8.0f, -10.0f, -3.6f, -23.0f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.26f, 1.0f));
  snow_hat_line(v, h, 1.0f, -19.0f, 7.6f, -28.0f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.22f, 1.0f));
  snow_hat_ell(v, h, 34.8f, -30.6f, 7.8f, 7.4f, snow_rgb(v, 198, 196, 188, 1.0f));
  snow_hat_ell(v, h, 34.2f, -31.4f, 7.0f, 6.6f, snow_rgb(v, 246, 244, 236, 1.0f));
  snow_hat_ell(v, h, 36.2f, -33.4f, 2.8f, 2.3f, snow_rgb(v, 255, 254, 250, 1.0f));
  snow_hat_ell(v, h, 0.0f, 2.6f, 27.2f, 6.2f, snow_rgb(v, cr, cg, cb, 0.76f));
  snow_hat_ell(v, h, -22.0f, 2.4f, 6.4f, 5.8f, snow_rgb(v, cr, cg, cb, 0.94f));
  snow_hat_ell(v, h, -11.2f, 1.8f, 6.8f, 6.2f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 0.0f, 1.4f, 7.0f, 6.4f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 11.2f, 1.8f, 6.8f, 6.2f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 22.0f, 2.4f, 6.4f, 5.8f, snow_rgb(v, cr, cg, cb, 0.94f));
  snow_hat_ell(v, h, 3.0f, -0.2f, 19.0f, 2.6f, snow_rgb(v, 255, 251, 242, 0.95f));
  snow_hat_ell(v, h, -19.0f, -5.0f, 5.2f, 2.3f, snow_rgb(v, 38, 94, 66, 1.0f));
  snow_hat_ell(v, h, -14.0f, -8.6f, 4.8f, 2.1f, snow_rgb(v, 62, 124, 88, 1.0f));
  snow_hat_ell(v, h, -15.8f, -5.8f, 1.9f, 1.9f, snow_rgb(v, 216, 46, 44, 1.0f));
  snow_hat_ell(v, h, -12.4f, -4.6f, 1.6f, 1.6f, snow_rgb(v, 238, 82, 68, 1.0f));
  snow_hat_ell(v, h, -15.3f, -6.3f, 0.6f, 0.6f, snow_rgb(v, 255, 220, 196, 0.9f));
  snow_hat_ell(v, h, 8.0f, -27.0f, 6.0f, 2.2f, snow_rgb(v, 232, 245, 254, 1.0f));
  snow_hat_ell(v, h, 26.0f, -37.2f, 4.4f, 2.0f, snow_rgb(v, 240, 249, 255, 1.0f));
  snow_hat_ell(v, h, 16.0f, 4.6f, 6.0f, 2.0f, snow_rgb(v, 249, 252, 255, 1.0f));
}

/* 3 毛绒护耳帽（雷锋帽）：圆顶 + 奶油厚毛绒前额翻边 + 两侧护耳片/系带绒球 + 顶绒球 */
static void snow_hat_ushanka(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float r = h.r, g = h.g, b = h.b;
  float cr = 240.0f + (r - 240.0f) * 0.10f;
  float cg = 233.0f + (g - 233.0f) * 0.10f;
  float cb = 222.0f + (b - 222.0f) * 0.10f;
  snow_hat_ell(v, h, 0.0f, -4.4f, 26.8f, 16.8f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.46f, 1.0f));
  snow_hat_ell(v, h, 0.0f, -5.4f, 25.4f, 15.6f, snow_rgb(v, r, g, b, 1.0f));
  snow_hat_ell(v, h, 5.5f, -12.6f, 15.0f, 7.6f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.20f, 1.0f));
  snow_hat_ell(v, h, 9.6f, -16.2f, 5.8f, 2.6f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.38f, 1.0f));
  snow_hat_line(v, h, -12.0f, -3.0f, -9.0f, -13.0f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.22f, 1.0f));
  snow_hat_line(v, h, 15.5f, -8.0f, 12.0f, -16.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.24f, 1.0f));
  for (int side = -1; side <= 1; side += 2) {
    float sd = (float)side;
    float sx = 25.6f * sd;
    snow_hat_ell(v, h, sx * 0.97f, 3.8f, 7.7f, 9.8f, snow_rgbmix(v, r, g, b, 8, 12, 22, 0.48f, 1.0f));
    snow_hat_ell(v, h, sx, 2.8f, 6.9f, 9.2f, snow_rgb(v, r, g, b, 0.92f));
    snow_hat_ell(v, h, sx * 0.92f, -0.6f, 3.4f, 3.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.22f, 1.0f));
    snow_hat_ell(v, h, sx, 9.8f, 6.8f, 3.4f, snow_rgb(v, cr, cg, cb, 0.88f));
    snow_hat_ell(v, h, sx + 1.2f * sd, 8.8f, 4.0f, 1.8f, snow_rgb(v, 250, 250, 244, 0.96f));
    snow_hat_line(v, h, sx * 1.02f, 12.6f, sx * 0.98f + 1.6f * sd, 17.4f, snow_rgb(v, cr, cg, cb, 0.8f));
    snow_hat_line(v, h, sx * 0.98f + 1.6f * sd, 17.4f, sx * 0.92f + 2.4f * sd, 20.0f,
                  snow_rgb(v, cr, cg, cb, 0.76f));
    snow_hat_ell(v, h, sx * 0.92f + 2.6f * sd, 21.2f, 2.6f, 2.5f, snow_rgb(v, 246, 240, 226, 1.0f));
  }
  snow_hat_ell(v, h, 0.0f, 1.8f, 27.2f, 5.8f, snow_rgb(v, cr, cg, cb, 0.78f));
  snow_hat_ell(v, h, -20.8f, 1.8f, 6.6f, 5.6f, snow_rgb(v, cr, cg, cb, 0.95f));
  snow_hat_ell(v, h, -10.4f, 1.4f, 7.0f, 6.0f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 0.0f, 1.0f, 7.0f, 6.0f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 10.4f, 1.4f, 7.0f, 6.0f, snow_rgb(v, cr, cg, cb, 1.0f));
  snow_hat_ell(v, h, 20.8f, 1.8f, 6.6f, 5.6f, snow_rgb(v, cr, cg, cb, 0.95f));
  snow_hat_ell(v, h, 2.6f, -0.8f, 18.6f, 2.3f, snow_rgb(v, 255, 251, 242, 0.94f));
  snow_hat_ell(v, h, 0.0f, -26.6f, 7.2f, 6.6f, snow_rgb(v, 196, 190, 180, 1.0f));
  snow_hat_ell(v, h, -0.4f, -27.4f, 6.4f, 5.8f, snow_rgbmix(v, cr, cg, cb, 255, 255, 251, 0.35f, 1.0f));
  snow_hat_ell(v, h, 1.6f, -29.0f, 2.4f, 1.8f, snow_rgb(v, 255, 253, 247, 0.95f));
  snow_hat_line(v, h, -3.2f, -15.2f, 3.2f, -15.2f, snow_rgb(v, 244, 202, 104, 0.95f));
  snow_hat_line(v, h, 0.0f, -18.2f, 0.0f, -12.2f, snow_rgb(v, 244, 202, 104, 0.95f));
  snow_hat_ell(v, h, -8.0f, -25.2f, 5.4f, 2.0f, snow_rgb(v, 242, 250, 255, 1.0f));
  snow_hat_ell(v, h, 16.4f, 3.4f, 4.6f, 1.6f, snow_rgb(v, 246, 251, 255, 0.95f));
}

/* 4 小水桶：倒扣桶身（微斜）+ 加厚口沿 + 灰色金属提手 + 桶顶积雪 + 铆钉/凹痕 */
static void snow_hat_bucket(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float ox = h.ox, oy = h.oy, cs = h.cs, sn = h.sn, hs = h.hs;
  float r = h.r, g = h.g, b = h.b;
  snow_ell_d(v, ox, oy + 9.4f * hs, 22.0f * hs, 2.6f * hs, snow_rgbmix(v, r, g, b, 10, 16, 26, 0.55f, 0.72f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -25.2f, 4.0f, 25.2f, 4.0f, 19.6f, -21.6f, -19.6f, -21.6f,
                snow_rgbmix(v, r, g, b, 8, 12, 20, 0.50f, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -23.2f, 2.6f, 23.2f, 2.6f, 18.2f, -22.0f, -18.2f, -22.0f,
                snow_rgb(v, r, g, b, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 3.6f, 2.6f, 23.2f, 2.6f, 18.2f, -22.0f, 4.2f, -22.0f,
                snow_rgbmix(v, r, g, b, 255, 255, 255, 0.14f, 1.0f));
  snow_hat_line(v, h, 14.6f, 1.0f, 12.2f, -20.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.40f, 1.0f));
  snow_hat_line(v, h, -12.0f, -6.0f, -11.0f, -11.0f, snow_rgbmix(v, r, g, b, 8, 12, 20, 0.24f, 1.0f));
  snow_hat_line(v, h, -6.0f, -1.0f, -5.6f, -4.8f, snow_rgbmix(v, r, g, b, 8, 12, 20, 0.24f, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -26.0f, 2.2f, 26.0f, 2.2f, 26.5f, 6.8f, -26.5f, 6.8f,
                snow_rgbmix(v, r, g, b, 8, 12, 20, 0.34f, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -25.4f, 3.0f, 25.4f, 3.0f, 25.6f, 6.3f, -25.6f, 6.3f,
                snow_rgbmix(v, r, g, b, 255, 255, 255, 0.16f, 0.96f));
  snow_hat_line(v, h, -24.0f, 6.7f, 24.0f, 6.7f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.42f, 0.9f));
  snow_hat_ell(v, h, -22.4f, 4.6f, 1.2f, 1.2f, snow_rgb(v, 208, 216, 224, 1.0f));
  snow_hat_ell(v, h, 22.4f, 4.6f, 1.2f, 1.2f, snow_rgb(v, 208, 216, 224, 1.0f));
  snow_hat_ell(v, h, 0.0f, -22.0f, 19.2f, 5.4f, snow_rgbmix(v, r, g, b, 8, 12, 20, 0.42f, 1.0f));
  snow_hat_ell(v, h, 1.0f, -22.4f, 15.8f, 3.8f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.18f, 0.95f));
  {
    float prevx = 0.0f, prevy = 0.0f;
    for (int i = 0; i <= 6; i++) {
      float t = (float)i / 6.0f;
      float uu = -23.0f + 46.0f * t;
      float ww = 2.6f - 35.0f * sinf(t * SNOW_PI);
      float px, py;
      snow_rot_pt(ox, oy, cs, sn, hs, uu, ww, &px, &py);
      if (i > 0) snow_ln_d(v, prevx, prevy, px, py, snow_rgb(v, 152, 162, 176, 1.0f));
      prevx = px; prevy = py;
    }
    for (int i = 2; i < 5; i++) {
      float t = ((float)i + 0.2f) / 6.0f;
      float uu = -22.0f + 44.0f * t;
      float ww = 1.4f - 34.0f * sinf(t * SNOW_PI);
      float px, py;
      snow_rot_pt(ox, oy, cs, sn, hs, uu, ww, &px, &py);
      if (i == 2) { prevx = px; prevy = py; }
      else snow_ln_d(v, prevx, prevy, px, py, snow_rgb(v, 206, 214, 224, 0.95f));
      prevx = px; prevy = py;
    }
  }
  snow_hat_ell(v, h, 0.0f, -23.6f, 17.0f, 4.4f, snow_rgb(v, 226, 242, 254, 1.0f));
  snow_hat_ell(v, h, -3.0f, -24.8f, 9.5f, 2.3f, snow_rgb(v, 250, 253, 255, 1.0f));
  snow_hat_ell(v, h, 10.2f, -22.2f, 4.6f, 2.0f, snow_rgb(v, 214, 233, 249, 1.0f));
  snow_hat_ell(v, h, -13.0f, 2.0f, 5.6f, 1.8f, snow_rgb(v, 247, 251, 255, 0.95f));
  snow_hat_ell(v, h, 11.0f, 1.6f, 4.4f, 1.5f, snow_rgb(v, 238, 248, 255, 0.92f));
}

/* 5 巫师尖帽：宽帽檐 + 高尖帽筒（尖端右弯）+ 深色帽带金扣 + 金星/月牙 + 雪 */
static void snow_hat_wizard(const snow_view_t &v, const snow_hat_ctx_t &h) {
  float ox = h.ox, oy = h.oy, cs = h.cs, sn = h.sn, hs = h.hs;
  float r = h.r, g = h.g, b = h.b;
  uint16_t gold = snow_rgb(v, 248, 206, 104, 1.0f);
  uint16_t goldHi = snow_rgb(v, 255, 238, 178, 1.0f);
  snow_hat_ell(v, h, 0.0f, 2.4f, 37.4f, 8.4f, snow_rgbmix(v, r, g, b, 8, 12, 21, 0.50f, 1.0f));
  snow_hat_ell(v, h, 1.6f, 1.6f, 35.4f, 7.2f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.04f, 0.90f));
  snow_hat_ell(v, h, 4.0f, 0.5f, 25.0f, 3.4f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.22f, 0.96f));
  snow_hat_line(v, h, 10.0f, -4.4f, 29.0f, -1.4f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.42f, 0.9f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -22.0f, 1.8f, 22.0f, 1.8f, 12.5f, -27.0f, -10.5f, -27.0f,
                snow_rgbmix(v, r, g, b, 8, 12, 22, 0.42f, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 4.0f, 1.8f, 22.0f, 1.8f, 12.5f, -27.0f, 4.5f, -27.0f,
                snow_rgbmix(v, r, g, b, 255, 255, 255, 0.12f, 0.94f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -22.0f, 1.8f, -10.5f, -27.0f, -5.2f, -27.0f, -13.4f, 1.8f,
                snow_rgbmix(v, r, g, b, 8, 12, 22, 0.28f, 0.96f));
  snow_hat_line(v, h, 16.2f, -1.0f, 10.0f, -26.0f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.34f, 0.9f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, -10.5f, -27.0f, 12.5f, -27.0f, 15.5f, -41.0f, 1.5f, -41.0f,
                snow_rgbmix(v, r, g, b, 255, 255, 255, 0.06f, 0.94f));
  {
    float ax0, ay0, bx0, by0, cx0, cy0;
    snow_rot_pt(ox, oy, cs, sn, hs, 1.5f, -41.0f, &ax0, &ay0);
    snow_rot_pt(ox, oy, cs, sn, hs, 15.5f, -41.0f, &bx0, &by0);
    snow_rot_pt(ox, oy, cs, sn, hs, 19.8f, -55.0f, &cx0, &cy0);
    snow_tri_d(v, ax0, ay0, bx0, by0, cx0, cy0, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.10f, 0.95f));
  }
  snow_hat_quad(v, ox, oy, cs, sn, hs, -22.0f, -3.4f, 22.0f, -3.4f, 20.8f, -10.8f, -20.8f, -10.8f,
                snow_rgb(v, 24, 22, 48, 1.0f));
  snow_hat_quad(v, ox, oy, cs, sn, hs, 4.0f, -3.4f, 22.0f, -3.4f, 20.8f, -10.8f, 6.0f, -10.8f,
                snow_rgb(v, 44, 40, 78, 1.0f));
  snow_hat_line(v, h, -19.0f, -10.2f, 19.0f, -10.2f, snow_rgb(v, 70, 62, 110, 0.85f));
  snow_hat_ell(v, h, 0.0f, -7.0f, 2.8f, 2.8f, gold);
  snow_hat_ell(v, h, 0.8f, -7.7f, 1.0f, 1.0f, goldHi);
  snow_hat_line(v, h, -8.0f, -16.0f, -3.0f, -16.0f, gold);
  snow_hat_line(v, h, -5.5f, -18.5f, -5.5f, -13.5f, gold);
  snow_hat_line(v, h, 4.5f, -22.0f, 8.5f, -22.0f, gold);
  snow_hat_line(v, h, 6.5f, -24.0f, 6.5f, -20.0f, gold);
  snow_hat_line(v, h, 3.0f, -33.0f, 6.2f, -33.0f, goldHi);
  snow_hat_line(v, h, 4.6f, -34.6f, 4.6f, -31.4f, goldHi);
  snow_hat_ell(v, h, -5.4f, -25.4f, 3.0f, 3.0f, gold);
  snow_hat_ell(v, h, -4.4f, -24.7f, 2.4f, 2.4f, snow_rgbmix(v, r, g, b, 255, 255, 255, 0.05f, 0.9f));
  snow_hat_ell(v, h, 19.4f, -54.2f, 2.8f, 2.0f, snow_rgb(v, 240, 249, 255, 1.0f));
  snow_hat_ell(v, h, -20.0f, 1.2f, 8.0f, 2.4f, snow_rgb(v, 236, 247, 255, 1.0f));
  snow_hat_ell(v, h, 24.0f, 0.2f, 6.0f, 2.0f, snow_rgb(v, 238, 248, 255, 1.0f));
  snow_hat_ell(v, h, 2.0f, -36.0f, 5.0f, 2.0f, snow_rgb(v, 230, 244, 254, 1.0f));
}

/* 任一款帽子都在 tHat（0.92..1.0）掉落弹入；主色 snHatColor，固定配件见各款。 */
static void snow_draw_hat(const snow_view_t &v, float hx, float hy, float ms, float eHat,
                          int type, float hr, float hg, float hb) {
  float hh = snow_sat(eHat);
  if (hh <= 0.001f) return;
  float e = snow_ease_out_cubic(hh);
  float hs = ms * (0.60f + 0.40f * e
                   + (hh > 0.7f ? 0.025f * sinf((hh - 0.7f) / 0.3f * SNOW_PI) : 0.0f));
  float baseTilt = 0.085f;
  if (type == 1) baseTilt = 0.045f;
  else if (type == 2) baseTilt = 0.035f;
  else if (type == 3) baseTilt = 0.0f;
  else if (type == 4) baseTilt = 0.10f;
  else if (type == 5) baseTilt = 0.05f;
  float rot = baseTilt + (1.0f - e) * -0.14f;
  snow_hat_ctx_t h;
  h.ox = hx;
  h.oy = hy - (1.0f - e) * 28.0f * ms;
  h.cs = cosf(rot);
  h.sn = sinf(rot);
  h.hs = hs;
  h.r = hr;
  h.g = hg;
  h.b = hb;
  if (type == 0) snow_hat_tophat(v, h);
  else if (type == 2) snow_hat_santa(v, h);
  else if (type == 3) snow_hat_ushanka(v, h);
  else if (type == 4) snow_hat_bucket(v, h);
  else if (type == 5) snow_hat_wizard(v, h);
  else snow_hat_beanie(v, h);
}

/* 右臂招手：把整条手臂（含分叉）绕肩根旋转一个小角度（SNOW_ARM_R 的静态点不动）。 */
static void snow_arm_rotate(float *dst, const float *src, int npts, float ang) {
  float ca = cosf(ang), sa = sinf(ang);
  const float rx = 369.0f, ry = -113.0f;
  for (int i = 0; i < npts; i++) {
    float dx = src[i * 2] - rx, dy = src[i * 2 + 1] - ry;
    dst[i * 2] = rx + dx * ca - dy * sa;
    dst[i * 2 + 1] = ry + dx * sa + dy * ca;
  }
}

/* 围巾色阶：k>0 向暖白提亮（亮面/高光），k<0 向深冷阴影压暗（暗部/折缝/罗纹/流苏）。
   默认 #B8272E 时各阶与原红色围巾的明暗观感接近；黑/白/黄/蓝/绿/粉也能读出层次。 */
static inline uint16_t snow_scarf_tone(const snow_view_t &v, float r, float g, float b, float k) {
  if (k >= 0.0f) return snow_rgbmix(v, r, g, b, 255.0f, 241.0f, 228.0f, k, 1.0f);
  return snow_rgbmix(v, r, g, b, 14.0f, 9.0f, 16.0f, -k, 1.0f);
}

static void snow_draw_scarf(const snow_view_t &v, float nx, float ny, float ms, float eWrap,
                            float eTail, float time, float wind, float lift,
                            float sr, float sg, float sb) {
  const uint16_t cMain = snow_rgb(v, sr, sg, sb, 1.0f);
  const uint16_t cDark = snow_scarf_tone(v, sr, sg, sb, -0.52f);
  const uint16_t cLight = snow_scarf_tone(v, sr, sg, sb, 0.22f);
  const uint16_t cHi = snow_scarf_tone(v, sr, sg, sb, 0.42f);
  const uint16_t cRib = snow_scarf_tone(v, sr, sg, sb, -0.38f);
  const uint16_t cKnotD = snow_scarf_tone(v, sr, sg, sb, -0.45f);
  const uint16_t cKnotHi = snow_scarf_tone(v, sr, sg, sb, 0.32f);
  const uint16_t cOut = snow_scarf_tone(v, sr, sg, sb, -0.60f);
  const uint16_t cStripe = snow_scarf_tone(v, sr, sg, sb, 0.22f);
  const uint16_t cFold = snow_scarf_tone(v, sr, sg, sb, -0.34f);
  const uint16_t cFringeD = snow_scarf_tone(v, sr, sg, sb, -0.26f);
  const uint16_t cFringeL = snow_scarf_tone(v, sr, sg, sb, 0.16f);
  float tw = snow_ease_out_cubic(snow_sat(eWrap));
  float kx = nx - 19.0f * ms, ky = ny + 3.0f * ms;
  if (tw > 0.01f) {
    float wf = 0.45f + 0.55f * tw;
    /* 绕颈一圈：暗底 → 红体 → 亮面 → 细高光 */
    snow_ell_d(v, nx - 0.5f * ms, ny + 2.2f * ms, 30.5f * ms * wf, 9.0f * ms,
               cDark);
    snow_ell_d(v, nx, ny, 29.3f * ms * wf, 8.2f * ms, cMain);
    snow_ell_d(v, nx + 1.4f * ms, ny - 2.2f * ms, 23.5f * ms * wf, 4.2f * ms,
               cLight);
    snow_ell_d(v, nx + 4.0f * ms, ny - 3.6f * ms, 12.0f * ms * wf, 1.6f * ms,
               cHi);
    /* 针织纹：几道斜向暗红短线 */
    if (tw > 0.70f) {
      for (int i = 0; i < 5; i++) {
        float u = (-19.0f + (float)i * 9.5f) * ms;
        snow_ln_d(v, nx + u, ny - 3.8f * ms, nx + u - 2.6f * ms, ny + 5.2f * ms,
                  cRib);
      }
    }
    /* 围巾结 */
    snow_ell_d(v, kx, ky, 8.6f * ms, 7.6f * ms, cKnotD);
    snow_ell_d(v, kx + 0.6f * ms, ky - 0.6f * ms, 6.6f * ms, 5.6f * ms,
               cMain);
    snow_ell_d(v, kx + 2.0f * ms, ky - 1.8f * ms, 3.2f * ms, 1.8f * ms,
               cKnotHi);
  }

  float tt = snow_ease_out_cubic(snow_sat(eTail));
  if (tt <= 0.02f) return;

  /* 飘带中心线：5 个点，随风轻微摆动（JS 同款双正弦）；tt 控制从围巾结向下生长 */
  float swayK = 0.7f + (fabsf(wind) < 100.0f ? fabsf(wind) : 100.0f) / 120.0f;
  float sw = (1.7f * sinf(time * 1.5f + 0.5f) + 0.85f * sinf(time * 2.3f + 1.2f)) * swayK
             + wind * 0.010f + lift;
  float px[5], py[5];
  float bx = kx, by = ky + 3.0f * ms;
  static const float ux[5] = { 0.0f, 2.0f, -2.5f, -0.5f, -4.5f };
  static const float uy[5] = { 0.0f, 13.0f, 27.0f, 42.0f, 56.0f };
  static const float sway[5] = { 0.0f, 0.08f, 0.35f, 0.75f, 1.10f };
  static const float hw[5] = { 7.2f, 7.2f, 7.0f, 6.6f, 6.0f };
  float lx[5], ly[5], rx[5], ry[5], nvx[5], nvy[5];
  for (int i = 0; i < 5; i++) {
    float wave = sinf((float)i / 4.0f * 3.4f + 0.4f) * 2.2f;
    px[i] = bx + (ux[i] + wave * 0.5f + sw * sway[i]) * ms * tt;
    py[i] = by + uy[i] * ms * tt;
  }
  for (int i = 0; i < 5; i++) {
    int ia = i > 0 ? i - 1 : i;
    int ib = i < 4 ? i + 1 : i;
    float tx = px[ib] - px[ia], ty = py[ib] - py[ia];
    float ln = sqrtf(tx * tx + ty * ty);
    if (ln < 0.0001f) { ln = 1.0f; tx = 0.0f; ty = 1.0f; }
    float anx = -ty / ln, any = tx / ln;
    if (anx < 0.0f) { anx = -anx; any = -any; }
    nvx[i] = anx; nvy[i] = any;
    float w = hw[i] * ms;
    lx[i] = px[i] - anx * w; ly[i] = py[i] - any * w;
    rx[i] = px[i] + anx * w; ry[i] = py[i] + any * w;
  }
  /* 主体：4 段四边形（暗底稍宽 1px 当描边） */
  for (int i = 0; i < 4; i++) {
    float ow = 1.1f * ms;
    snow_tri_d(v, lx[i] - nvx[i] * ow, ly[i] - nvy[i] * ow,
               rx[i] + nvx[i] * ow, ry[i] + nvy[i] * ow,
               rx[i + 1] + nvx[i + 1] * ow, ry[i + 1] + nvy[i + 1] * ow,
               cOut);
    snow_tri_d(v, lx[i] - nvx[i] * ow, ly[i] - nvy[i] * ow,
               rx[i + 1] + nvx[i + 1] * ow, ry[i + 1] + nvy[i + 1] * ow,
               lx[i + 1] - nvx[i + 1] * ow, ly[i + 1] - nvy[i + 1] * ow,
               cOut);
    snow_tri_d(v, lx[i], ly[i], rx[i], ry[i], rx[i + 1], ry[i + 1], cMain);
    snow_tri_d(v, lx[i], ly[i], rx[i + 1], ry[i + 1], lx[i + 1], ly[i + 1],
               cMain);
    /* 受光高光条（靠右半，随褶皱弯曲） */
    float hx0 = px[i] + nvx[i] * hw[i] * ms * 0.10f, hy0 = py[i] + nvy[i] * hw[i] * ms * 0.10f;
    float hx1 = px[i] + nvx[i] * hw[i] * ms * 0.66f, hy1 = py[i] + nvy[i] * hw[i] * ms * 0.66f;
    float hx2 = px[i + 1] + nvx[i + 1] * hw[i + 1] * ms * 0.66f;
    float hy2 = py[i + 1] + nvy[i + 1] * hw[i + 1] * ms * 0.66f;
    float hx3 = px[i + 1] + nvx[i + 1] * hw[i + 1] * ms * 0.10f;
    float hy3 = py[i + 1] + nvy[i + 1] * hw[i + 1] * ms * 0.10f;
    snow_tri_d(v, hx0, hy0, hx1, hy1, hx2, hy2, cStripe);
    snow_tri_d(v, hx0, hy0, hx2, hy2, hx3, hy3, cStripe);
  }
  /* 褶皱暗线（每个段交界一条斜线） */
  if (tt > 0.55f) {
    for (int i = 1; i < 4; i++) {
      snow_ln_d(v, lx[i] + nvx[i] * hw[i] * ms * 0.08f, ly[i] + nvy[i] * hw[i] * ms * 0.08f,
                rx[i] - nvx[i] * hw[i] * ms * 0.05f, ry[i] - nvy[i] * hw[i] * ms * 0.05f,
                cFold);
    }
  }
  /* 末端流苏：4 根短须 */
  if (tt > 0.82f) {
    for (int j = 0; j < 4; j++) {
      float off = (-0.72f + 0.48f * (float)j) * hw[4] * ms;
      float fx = px[4] + nvx[4] * off, fy = py[4] + nvy[4] * off;
      float fdx = nvx[4] * off * 0.16f + sw * 0.25f * ms;
      snow_ln_d(v, fx, fy - 1.5f * ms, fx + fdx, fy + 6.4f * ms,
                ((j & 1) ? cFringeD : cFringeL));
    }
  }
}

/* ------------------------------------------------------------------ */
/* 雪人：树枝手臂（JS 同款 5 点折线 + 三根分叉）                           */
/* ------------------------------------------------------------------ */

static const float SNOW_ARM_L[10] = { 309, -115, 293, -118, 276, -127, 260, -143, 251, -158 };
static const float SNOW_ARM_R[10] = { 369, -113, 386, -116, 403, -126, 418, -142, 427, -157 };
static const float SNOW_ARM_L1[4] = { 276, -127, 268, -146 };
static const float SNOW_ARM_L2[4] = { 293, -118, 296, -102 };
static const float SNOW_ARM_L3[4] = { 260, -143, 245, -141 };
static const float SNOW_ARM_R1[4] = { 403, -126, 410, -146 };
static const float SNOW_ARM_R2[4] = { 386, -116, 382, -100 };
static const float SNOW_ARM_R3[4] = { 418, -142, 433, -140 };

/* 沿折线生长一段树枝：mode=1 主枝（暗底+棕干+上缘雪线），mode=0 分叉（暗底+亮棕）。 */
static void snow_arm_poly(const snow_view_t &v, const float *pts, int npts, float frac,
                          float baseY, float ms, float thick, int mode, float anchorX) {
  if (frac <= 0.005f) return;
  float segLen[4];
  float total = 0.0f;
  for (int i = 1; i < npts; i++) {
    float dx = (pts[i * 2] - pts[i * 2 - 2]) * ms;
    float dy = (pts[i * 2 + 1] - pts[i * 2 - 1]) * ms;
    segLen[i - 1] = sqrtf(dx * dx + dy * dy);
    total += segLen[i - 1];
  }
  if (total < 0.5f) return;
  float remain = total * snow_sat(frac);
  for (int i = 1; i < npts && remain > 0.01f; i++) {
    float x0 = pts[i * 2 - 2], y0 = pts[i * 2 - 1];
    float x1 = pts[i * 2], y1 = pts[i * 2 + 1];
    float dx = (x1 - x0) * ms, dy = (y1 - y0) * ms, len = segLen[i - 1];
    if (len < 0.01f) continue;
    float part = len < remain ? len : remain;
    float X0 = anchorX + (x0 - SNOW_MAN_X) * ms, Y0 = baseY + y0 * ms;
    float X1 = X0 + dx * (part / len), Y1 = Y0 + dy * (part / len);
    float nx = -dy / len, ny = dx / len;
    if (ny > 0.0f) { nx = -nx; ny = -ny; }
    float th = thick * 0.85f * ms;
    snow_ln_d(v, X0, Y0 + th, X1, Y1 + th, snow_rgb(v, 40, 27, 20, 1.0f));
    if (mode == 1) {
      snow_ln_d(v, X0, Y0, X1, Y1, snow_rgb(v, 94, 66, 45, 1.0f));
      snow_ln_d(v, X0 + nx * th * 1.8f, Y0 + ny * th * 1.8f,
                X1 + nx * th * 1.8f, Y1 + ny * th * 1.8f, snow_rgb(v, 228, 242, 255, 1.0f));
    } else {
      snow_ln_d(v, X0 + nx * th * 0.7f, Y0 + ny * th * 0.7f,
                X1 + nx * th * 0.7f, Y1 + ny * th * 0.7f, snow_rgb(v, 126, 92, 64, 0.9f));
    }
    remain -= part;
  }
}

/* ------------------------------------------------------------------ */
/* 雪人：分阶段合成（锚点 / 半径 / 阶段阈值与 JS 对齐）                    */
/* ------------------------------------------------------------------ */

static void snow_draw_man(const snow_view_t &v, float accum, const snow_fx_t &fx,
                          const snow_cfg_t &k) {
  const float p = snow_sat(fx.liveBuild * 0.01f);
  const float ms = k.manSize;
  const float time = v.time;
  const float ax = SNOW_MAN_X + fx.manDx;   /* 互动：倾斜位移 + 抖动 + 阵风轻晃 */
  const float baseY = snow_ground_y(SNOW_MAN_X, accum) + 3.0f;  /* 地面锚点（阴影/雪堆/脚底） */
  const float bodyY = baseY + fx.manBounce; /* 欢呼小跳（身体/五官/围巾/礼帽一起） */

  /* JS 同款阶段划分：底 0-0.20 / 中 0.18-0.42 / 头 0.40-0.62 / 臂 0.60-0.75 / 脸 0.72-0.86
     / 围巾 0.84-0.93 / 礼帽 0.92-1.00 */
  const float pB = snow_sat(p / 0.20f);
  const float pM = snow_sat((p - 0.18f) / 0.24f);
  const float pH = snow_sat((p - 0.40f) / 0.22f);
  const float tArm = snow_sat((p - 0.60f) / 0.15f);
  const float tFace = snow_sat((p - 0.72f) / 0.14f);
  const float tScarf = snow_sat((p - 0.84f) / 0.09f);
  const float tHat = snow_sat((p - 0.92f) / 0.08f);
  const float eB = snow_ease_out_cubic(pB);

  /* 三球几何（与 JS 一致）：底 (338,baseY-43,r51x46) 中 (340,baseY-108,35,35)
     头 (341,baseY-155,25,24.5) */
  const float bx = ax, by = bodyY - 43.0f * ms;
  const float mx = ax + 2.0f * ms + fx.manLean * 0.30f, my = bodyY - 108.0f * ms;
  const float hx = ax + 3.0f * ms + fx.manLean, hy = bodyY - 155.0f * ms;

  /* ---- 投影：月亮在右上 → 影子偏左下 ---- */
  if (pB > 0.001f) {
    float shR = 34.0f + 44.0f * eB;
    float scx = ax + (-30.0f - 9.0f * eB) * ms, scy = baseY + 4.5f * ms;
    snow_ell_d(v, scx, scy, shR * 0.74f * ms, shR * 0.150f * ms,
               snow_rgbmix(v, 120, 150, 182, 20, 42, 68, 0.34f, 1.0f));
    snow_ell_d(v, scx - 2.0f * ms, scy + 0.8f * ms, shR * 0.52f * ms, shR * 0.100f * ms,
               snow_rgbmix(v, 112, 140, 170, 20, 38, 62, 0.52f, 1.0f));
  }

  /* ---- 底球：滚进来 + 长大（sc 0.32→1，xOff -82→0）---- */
  if (pB > 0.001f) {
    float scB = 0.32f + 0.68f * eB;
    float xOff = -(1.0f - eB) * 82.0f * ms;
    snow_ball(v, bx + xOff, by, 51.0f * ms * scB, 46.0f * ms * scB, 0);
  }

  /* ---- 雪堆底座（兜住底球下缘；build=0 时只留一小堆雪）---- */
  {
    float rx = (25.0f + 37.0f * eB) * ms;
    float hh = (6.0f + 4.8f * eB) * ms;
    snow_ell_d(v, ax - rx * 0.04f, baseY + 5.0f * ms, rx * 1.0f, hh * 0.72f + 2.8f * ms,
               snow_rgbmix(v, 110, 140, 170, 148, 177, 205, 0.62f, 1.0f));
    snow_ell_d(v, ax - rx * 0.03f, baseY + 0.2f * ms, rx * 0.90f, hh * 0.74f,
               snow_rgbmix(v, 160, 188, 214, 238, 247, 255, 0.64f, 1.0f));
    snow_ell_d(v, ax - rx * 0.10f, baseY - hh * 0.46f, rx * 0.56f, hh * 0.40f + 1.4f * ms,
               snow_rgbmix(v, 214, 231, 246, 252, 253, 255, 0.62f, 1.0f));
    snow_ell_d(v, ax - rx * 0.52f, baseY + 1.0f * ms, rx * 0.34f, hh * 0.42f,
               snow_rgbmix(v, 140, 168, 196, 44, 76, 108, 0.30f, 1.0f));
  }

  /* ---- 底球上的 2 颗纽扣（底球成型后才出现）---- */
  if (pB > 0.9f) {
    static const float bb[2][2] = { { 0.5f, -23.0f }, { 0.5f, -1.0f } };
    static const float br[2] = { 3.0f, 3.2f };
    for (int k = 0; k < 2; k++) {
      float bt = snow_sat((p - (0.79f + (float)k * 0.02f)) / 0.035f);
      if (bt <= 0.001f) continue;
      snow_coal(v, bx + bb[k][0] * ms, by + bb[k][1] * ms,
                br[k] * ms * snow_ease_out_back(bt));
    }
  }

  /* ---- 中球：落下 + 弹入（drop 68→0, bounce -4.2, sc 0.60→1）---- */
  if (pM > 0.001f) {
    float e = snow_ease_out_cubic(pM);
    float drop = (1.0f - e) * 68.0f;
    float bounce = pM > 0.72f ? -sinf((pM - 0.72f) / 0.28f * SNOW_PI) * 4.2f : 0.0f;
    float sc = 0.60f + 0.40f * e;
    float cs = snow_sat((pM - 0.5f) / 0.5f);
    if (cs > 0.01f) {
      snow_ell_d(v, mx - 5.0f * ms, my + 28.0f * ms, 27.0f * ms * cs, 7.0f * ms * cs,
                 snow_rgbmix(v, 142, 170, 196, 80, 108, 138, 0.62f, 1.0f));
    }
    snow_ball(v, mx, my + (drop + bounce) * ms, 35.0f * ms * sc, 35.0f * ms * sc, 1);
  }

  /* ---- 中球上的 3 颗纽扣（逐颗弹出）---- */
  if (pM > 0.9f) {
    static const float mb[3][2] = { { 0.0f, -11.0f }, { 0.0f, 4.5f }, { 0.0f, 19.0f } };
    static const float mr[3] = { 3.2f, 2.8f, 3.1f };
    for (int k = 0; k < 3; k++) {
      float bt = snow_sat((p - (0.73f + (float)k * 0.02f)) / 0.035f);
      if (bt <= 0.001f) continue;
      snow_coal(v, mx + mb[k][0] * ms, my + mb[k][1] * ms,
                mr[k] * ms * snow_ease_out_back(bt));
    }
  }

  /* ---- 头球：落下 + 弹入（drop 50→0, bounce -3.2, sc 0.55→1）---- */
  if (pH > 0.001f) {
    float e = snow_ease_out_cubic(pH);
    float drop = (1.0f - e) * 50.0f;
    float bounce = pH > 0.74f ? -sinf((pH - 0.74f) / 0.26f * SNOW_PI) * 3.2f : 0.0f;
    float sc = 0.55f + 0.45f * e;
    float cs = snow_sat((pH - 0.5f) / 0.5f);
    if (cs > 0.01f) {
      snow_ell_d(v, hx - 5.0f * ms, hy + 19.5f * ms, 21.0f * ms * cs, 5.4f * ms * cs,
                 snow_rgbmix(v, 144, 172, 198, 82, 110, 140, 0.60f, 1.0f));
    }
    snow_ball(v, hx, hy + (drop + bounce) * ms, 25.0f * ms * sc, 24.5f * ms * sc, 2);

    /* 头顶积雪（礼帽戴上后自然被宽帽檐遮住；snHat=0 时就是它的雪帽） */
    if (pH > 0.82f) {
      float a = snow_sat((pH - 0.82f) / 0.18f);
      float yoff = (1.0f - a) * 4.0f * ms;
      snow_ell_d(v, hx - 2.5f * ms, hy - 20.0f * ms - yoff, 14.6f * ms, 5.4f * ms,
                 snow_rgb(v, 224, 239, 252, 1.0f));
      snow_ell_d(v, hx - 4.5f * ms, hy - 21.8f * ms - yoff, 9.4f * ms, 2.7f * ms,
                 snow_rgb(v, 251, 253, 255, 1.0f));
      snow_ell_d(v, hx + 10.0f * ms, hy - 16.0f * ms - yoff, 4.8f * ms, 3.5f * ms,
                 snow_rgb(v, 210, 231, 248, 1.0f));
    }
  }

  /* ---- 五官（全部在头球完成之后；时间窗与 JS 一致）---- */
  if (tFace > 0.001f && pH > 0.72f) {
    float cheekA = snow_sat((tFace - 0.15f) / 0.30f);
    float tEyes = snow_sat((p - 0.72f) / 0.06f);
    float tNose = snow_sat((p - 0.76f) / 0.055f);
    float tMouth = snow_sat((p - 0.79f) / 0.055f);
    snow_draw_face(v, hx, hy, ms, k.mood, cheekA, tEyes, tNose, tMouth);
  }

  /* ---- 树枝手臂：随 snBuild 生长，雪线沿主枝长出来 ---- */
  if (tArm > 0.001f) {
    float fm = snow_ease_out_cubic(snow_sat(tArm / 0.68f));
    float f1 = snow_ease_out_cubic(snow_sat((tArm - 0.25f) / 0.57f));
    float f2 = snow_ease_out_cubic(snow_sat((tArm - 0.16f) / 0.56f));
    float f3 = snow_ease_out_cubic(snow_sat((tArm - 0.55f) / 0.45f));
    float armAx = ax + fx.manLean * 0.30f;
    snow_arm_poly(v, SNOW_ARM_L, 5, fm, bodyY, ms, 3.6f, 1, armAx);
    snow_arm_poly(v, SNOW_ARM_L1, 2, f1, bodyY, ms, 2.1f, 0, armAx);
    snow_arm_poly(v, SNOW_ARM_L2, 2, f2, bodyY, ms, 2.0f, 0, armAx);
    snow_arm_poly(v, SNOW_ARM_L3, 2, f3, bodyY, ms, 2.2f, 0, armAx);
    /* 右臂更上扬并轻轻招手（绕肩根小角度旋转，随 time；生长/倾斜/抖动逻辑不变） */
    float wav = -(0.12f + 0.10f * sinf(time * 2.7f + 0.4f));
    float awR[10], ab1[4], ab2[4], ab3[4];
    snow_arm_rotate(awR, SNOW_ARM_R, 5, wav);
    snow_arm_rotate(ab1, SNOW_ARM_R1, 2, wav);
    snow_arm_rotate(ab2, SNOW_ARM_R2, 2, wav);
    snow_arm_rotate(ab3, SNOW_ARM_R3, 2, wav);
    snow_arm_poly(v, awR, 5, fm, bodyY, ms, 3.6f, 1, armAx);
    snow_arm_poly(v, ab1, 2, f1, bodyY, ms, 2.1f, 0, armAx);
    snow_arm_poly(v, ab2, 2, f2, bodyY, ms, 2.0f, 0, armAx);
    snow_arm_poly(v, ab3, 2, f3, bodyY, ms, 2.2f, 0, armAx);
  }

  /* ---- 围巾（绕颈 + 飘带；颜色由 snScarfColor 推导；压住手臂根部）---- */
  if (k.scarf && tScarf > 0.001f) {
    float eWrap = snow_sat(tScarf / 0.42f);
    float eTail = snow_sat((tScarf - 0.28f) / 0.72f);
    /* 围巾风偏：基础风 + 阵风/摇一摇 + 倾斜 roll（design 方向，mirror 时由 snow_lx 自动翻转） */
    float scarfWind = k.wind + fx.windBoost + fx.roll * 55.0f;
    snow_draw_scarf(v, hx, bodyY - 129.5f * ms, ms, eWrap, eTail, time,
                    scarfWind, (fx.windBoost + fx.roll * 55.0f) * 0.16f,
                    k.scarfR, k.scarfG, k.scarfB);
  }

  /* ---- 6 款帽子（tHat 0.92..1.0 掉落弹入；snHat=0 时露出头顶雪帽）---- */
  if (k.hat && tHat > 0.001f) {
    snow_draw_hat(v, hx, bodyY - 179.0f * ms, ms, tHat, k.hatType,
                  k.hatR, k.hatG, k.hatB);
  }
}

/* ------------------------------------------------------------------ */
/* 飘雪：hash + time 解析式 4 层（远 45% / 中 30% / 近 18% / 焦外 7%）      */
/* ------------------------------------------------------------------ */

static void snow_draw_flakes(const snow_view_t &v, int total, float flakeSize, float flakeSpeed,
                             float wind, float roll, float pitch, float windBoost, float shake,
                             uint32_t seed) {
  /* 与 JS SN_FLAKE_LAYERS 对齐：远点 / 中晶体 / 近晶体+拖尾 / 焦外 bokeh */
  static const float SPD_LO[4] = { 22.0f, 44.0f, 68.0f, 13.0f };
  static const float SPD_HI[4] = { 40.0f, 64.0f, 96.0f, 23.0f };
  static const float WF_LO[4] = { 0.26f, 0.48f, 0.78f, 0.32f };
  static const float WF_HI[4] = { 0.40f, 0.64f, 1.00f, 0.50f };
  static const float AMP_LO[4] = { 3.0f, 6.0f, 8.0f, 4.0f };
  static const float AMP_HI[4] = { 7.0f, 12.0f, 15.0f, 8.0f };
  static const float FRQ_LO[4] = { 0.35f, 0.40f, 0.45f, 0.22f };
  static const float FRQ_HI[4] = { 0.75f, 0.90f, 1.00f, 0.45f };
  static const float SZ_LO[4] = { 0.85f, 4.4f, 7.2f, 8.5f };
  static const float SZ_HI[4] = { 1.55f, 6.5f, 10.0f, 14.5f };
  static const float MARGIN[4] = { 18.0f, 28.0f, 36.0f, 38.0f };
  static const float VMARGIN[4] = { 12.0f, 18.0f, 24.0f, 32.0f };
  static const float DEPTH[4] = { 0.15f, 0.38f, 0.75f, 1.0f };
  const float windV = wind * 0.62f;

  int nFar = snow_ri((float)total * 0.45f);
  int nMid = snow_ri((float)total * 0.30f);
  int nNear = snow_ri((float)total * 0.18f);
  int nBokeh = total - nFar - nMid - nNear;
  if (nBokeh < 0) nBokeh = 0;

  for (int k = 0; k < total; k++) {
    int layer;
    if (k < nFar) layer = 0;
    else if (k < nFar + nMid) layer = 1;
    else if (k < nFar + nMid + nNear) layer = 2;
    else layer = 3;

    uint32_t id = (uint32_t)k + seed;
    float h1 = snow_h01(id, 11u), h2 = snow_h01(id, 12u), h3 = snow_h01(id, 13u);
    float h4 = snow_h01(id, 14u), h5 = snow_h01(id, 15u), h6 = snow_h01(id, 16u);
    float h7 = snow_h01(id, 17u), h8 = snow_h01(id, 18u);
    float ph = h4 * SNOW_TAU;
    float amp = AMP_LO[layer] + (AMP_HI[layer] - AMP_LO[layer]) * h6;
    float fq = FRQ_LO[layer] + (FRQ_HI[layer] - FRQ_LO[layer]) * h5;
    float windK = WF_LO[layer] + (WF_HI[layer] - WF_LO[layer]) * h4;
    float mx = MARGIN[layer], mv = VMARGIN[layer];
    float spanX = 480.0f + 2.0f * mx, spanY = 480.0f + 2.0f * mv;
    float fall = (SPD_LO[layer] + (SPD_HI[layer] - SPD_LO[layer]) * h3) * flakeSpeed;
    float t = v.time;
    float gust = sinf(t * 0.19f + 1.1f + (float)layer) * (1.2f + fabsf(wind) * 0.03f) * windK;
    float sway = amp * (sinf(t * fq + ph) + 0.4f * sinf(t * fq * 0.43f + ph * 1.7f));
    /* 互动：IMU 倾斜风偏（分层）+ 阵风/摇一摇的位移型阵风（不乘 time，避免位置跳变）+ 高频抖动 */
    float tiltX = (roll * 42.0f + pitch * 16.0f) * DEPTH[layer];
    float boostX = windBoost * 0.34f * windK
                   + shake * 7.0f * DEPTH[layer] * sinf(t * 23.0f + ph);
    float tiltY = pitch * 10.0f * DEPTH[layer];
    float x = snow_wrap(h1 * spanX + windV * windK * t + sway + gust + tiltX + boostX, spanX) - mx;
    float y = snow_wrap(h2 * spanY + fall * t + tiltY, spanY) - mv;
    float rr = (SZ_LO[layer] + (SZ_HI[layer] - SZ_LO[layer]) * h7) * flakeSize;
    float tw = 0.5f + 0.5f * sinf(t * (0.8f + h8) + ph);

    if (layer == 0) {
      /* 远层：小、慢、暗的柔光雪点（部分带一圈淡晕） */
      float glow = 0.30f + 0.26f * tw;
      if (h8 > 0.68f && rr * v.sc > 0.72f) {
        snow_cir_d(v, x, y, rr * 2.25f, snow_rgbmix(v, 96, 124, 154, 214, 232, 250, glow, 1.0f));
      }
      uint16_t c = snow_rgbmix(v, 150, 180, 210, 242, 250, 255, 0.42f + 0.42f * tw, 1.0f);
      if (rr * v.sc < 0.80f) snow_px_d(v, x, y, c);
      else snow_cir_d(v, x, y, rr * 0.88f, c);
    } else if (layer == 1) {
      /* 中层：6 臂小晶体（3 根贯穿直径），缓慢自转 */
      float rl = rr * v.sc;
      uint16_t c = snow_rgbmix(v, 176, 200, 226, 244, 250, 255, 0.50f + 0.42f * tw, 1.0f);
      if (rl < 1.2f) { snow_px_d(v, x, y, c); continue; }
      float rot = ph + t * (h6 - 0.5f) * 1.0f;
      for (int a = 0; a < 3; a++) {
        float ang = rot + (float)a * (SNOW_PI / 3.0f);
        float dx = cosf(ang) * rr, dy = sinf(ang) * rr;
        snow_ln_d(v, x - dx, y - dy, x + dx, y + dy, c);
      }
      if (h8 > 0.60f) {
        snow_px_d(v, x, y, snow_rgbmix(v, 208, 226, 244, 255, 255, 255, 0.72f, 1.0f));
      }
    } else if (layer == 2) {
      /* 近层：大 6 臂晶体 + 3 根主臂分叉 + 顺速度方向拖尾 + 亮核 */
      float rl = rr * v.sc;
      uint16_t c = snow_rgbmix(v, 190, 212, 236, 250, 253, 255, 0.62f + 0.36f * tw, 1.0f);
      if (rl < 1.6f) { snow_px_d(v, x, y, c); continue; }
      float rot = ph + t * (h6 - 0.5f) * 1.5f;
      float tx = x - windV * windK * 0.05f;
      float ty = y - fall * 0.05f;
      if (fabsf(tx - x) < 30.0f && fabsf(ty - y) < 30.0f) {
        snow_ln_d(v, tx, ty, x, y, snow_rgbmix(v, 166, 192, 220, 238, 248, 255, 0.36f, 1.0f));
      }
      for (int a = 0; a < 3; a++) {
        float ang = rot + (float)a * (SNOW_PI / 3.0f);
        float dx = cosf(ang) * rr, dy = sinf(ang) * rr;
        snow_ln_d(v, x - dx, y - dy, x + dx, y + dy, c);
      }
      for (int a = 0; a < 3; a++) {
        float ang = rot + (float)a * (SNOW_PI * 2.0f / 3.0f);
        float ca = cosf(ang), sa = sinf(ang);
        float bx = x + ca * rr * 0.58f, by = y + sa * rr * 0.58f;
        float br = rr * 0.36f;
        float a1 = ang + 0.95f, a2 = ang - 0.95f;
        snow_ln_d(v, bx, by, bx + cosf(a1) * br, by + sinf(a1) * br, c);
        snow_ln_d(v, bx, by, bx + cosf(a2) * br, by + sinf(a2) * br, c);
      }
      snow_px_d(v, x, y, snow_rgbmix(v, 216, 232, 246, 255, 255, 255, 0.80f, 1.0f));
    } else {
      /* 最前景：大而虚焦的 bokeh（5 层同心软斑，最慢最低对比） */
      float pulse = 0.92f + 0.12f * sinf(t * 0.6f + ph);
      float R = rr * pulse;
      float baseT = 0.16f + 0.16f * tw;
      snow_cir_d(v, x, y, R, snow_rgbmix(v, 86, 111, 138, 152, 177, 204, baseT + 0.02f, 1.0f));
      snow_cir_d(v, x, y, R * 0.82f, snow_rgbmix(v, 92, 118, 145, 166, 190, 216, baseT + 0.16f, 1.0f));
      snow_cir_d(v, x, y, R * 0.64f, snow_rgbmix(v, 100, 126, 153, 184, 206, 230, baseT + 0.32f, 1.0f));
      snow_cir_d(v, x, y, R * 0.46f, snow_rgbmix(v, 112, 138, 164, 208, 227, 245, baseT + 0.50f, 1.0f));
      snow_cir_d(v, x, y, R * 0.28f, snow_rgbmix(v, 132, 157, 182, 230, 242, 253, baseT + 0.68f, 1.0f));
    }
  }
}

/* ------------------------------------------------------------------ */
/* 互动雪粒 / 雪雾 / 欢呼星点（解析式：只用 age + hash，不保存粒子）        */
/* ------------------------------------------------------------------ */

/* 12 个可抖雪的起点：0..3 为四棵松树尖，4/5 为大松两处枝梢，6 头球顶，
   7/8 左右肩，9/10 雪堆两侧，11 围巾结。 */
static void snow_fx_origin(const snow_fx_t &fx, float accum, float ms,
                           float ax, float baseY, float bodyY, float hx, float hy, int idx,
                           float *ox, float *oy) {
  float dxp = fx.roll * 5.0f;   /* 与 snow_draw_pines 的视差位移一致 */
  switch (idx) {
    case 0: *ox = 448.0f + dxp; *oy = snow_ground_y(448.0f, accum) + 3.0f - 77.0f * 0.93f; break;
    case 1: *ox = 126.0f + dxp; *oy = snow_ground_y(126.0f, accum) + 3.0f - 94.0f * 0.93f; break;
    case 2: *ox = 151.0f + dxp; *oy = snow_ground_y(151.0f, accum) + 3.0f - 58.0f * 0.93f; break;
    case 3: *ox = 56.0f + dxp; *oy = snow_ground_y(56.0f, accum) + 3.0f - 182.0f * 0.93f; break;
    case 4: *ox = 26.0f + dxp; *oy = snow_ground_y(56.0f, accum) + 3.0f - 182.0f * 0.52f; break;
    case 5: *ox = 87.0f + dxp; *oy = snow_ground_y(56.0f, accum) + 3.0f - 182.0f * 0.40f; break;
    case 6: *ox = hx; *oy = hy - 22.0f * ms; break;
    case 7: *ox = ax - 30.0f * ms; *oy = bodyY - 100.0f * ms; break;
    case 8: *ox = ax + 31.0f * ms; *oy = bodyY - 94.0f * ms; break;
    case 9: *ox = ax - 34.0f * ms; *oy = baseY - 4.0f * ms; break;
    case 10: *ox = ax + 28.0f * ms; *oy = baseY - 2.0f * ms; break;
    default: *ox = hx; *oy = hy + 22.0f * ms; break;
  }
}

static void snow_draw_fx_particles(const snow_view_t &v, const snow_fx_t &fx, float accum,
                                   float ms, int backdrop) {
  const float baseY = snow_ground_y(SNOW_MAN_X, accum) + 3.0f;
  const float bodyY = baseY + fx.manBounce;
  const float ax = SNOW_MAN_X + fx.manDx;
  const float hx = ax + 3.0f * ms + fx.manLean;
  const float hy = bodyY - 155.0f * ms;

  /* ---- 阵风（gust）/ 摇一摇（burst）：松枝与雪顶抖落的雪粒 + 低对比雪雾 ---- */
  for (int pass = 0; pass < 2; pass++) {
    float age = pass == 0 ? fx.gustAge : fx.shakeAge;
    float power = pass == 0 ? fx.gustAmp : fx.shake;
    float tmax = pass == 0 ? 1.15f : 1.00f;
    if (!(power > 0.015f) || age < 0.0f || age >= tmax) continue;
    float u = age / tmax;
    float fade = 1.0f - u;
    int count = pass == 0 ? (fx.gustPow > 0.8f ? 20 : 12) : 10;
    uint32_t salt = pass == 0 ? 200u : 260u;
    float spPow = pass == 0 ? (0.60f + 0.40f * fx.gustPow) : 1.0f;
    for (int i = 0; i < count; i++) {
      int oi = i % 12;
      if (!backdrop && oi < 6) oi += 6;                       /* 无背景时只用雪人/雪堆起点 */
      if (fx.liveBuild < 12.0f && oi >= 6 && oi <= 8) oi = 9 + (i & 1);
      float ox, oy;
      snow_fx_origin(fx, accum, ms, ax, baseY, bodyY, hx, hy, oi, &ox, &oy);
      uint32_t id = (uint32_t)i * 7u + salt;
      float h1 = snow_h01(id, 1u), h2 = snow_h01(id, 2u);
      float h3 = snow_h01(id, 3u), h4 = snow_h01(id, 4u);
      float ang = -SNOW_PI * 0.5f + (h1 - 0.5f) * 2.5f;
      float sp = (26.0f + 52.0f * h2) * spPow;
      float wx = (14.0f + fx.windBoost * 0.16f) * (0.35f + 0.65f * h3);
      float px = ox + cosf(ang) * sp * age + wx * age;
      float py = oy + sinf(ang) * sp * age + 92.0f * age * age;
      float r = (1.35f + 2.3f * h4) * (0.70f + 0.30f * power) * (0.82f + 0.18f * ms);
      if (r < 0.9f) r = 0.9f;
      uint16_t c = snow_rgbmix(v, 166, 192, 220, 250, 253, 255, 0.26f + 0.70f * fade, 1.0f);
      snow_ell_d(v, px, py, r * 1.25f, r, c);
    }
    /* 雪雾：3 团逐渐外扩并变淡的大椭圆 */
    for (int i = 0; i < 3; i++) {
      int oi = (backdrop && i < 2) ? (i == 0 ? 5 : 4) : ((i & 1) ? 10 : 9);
      float ox, oy;
      snow_fx_origin(fx, accum, ms, ax, baseY, bodyY, hx, hy, oi, &ox, &oy);
      uint32_t id = (uint32_t)i * 5u + salt + 77u;
      float h1 = snow_h01(id, 11u), h2 = snow_h01(id, 12u);
      float dir = (i == 1) ? 1.0f : ((i == 2) ? -1.0f : (h1 >= 0.5f ? 1.0f : -1.0f));
      float px = ox + dir * (8.0f + 20.0f * h2) * (0.4f + age * 1.6f) + fx.windBoost * 0.05f * age;
      float py = oy + (h1 - 0.6f) * 12.0f * age + 10.0f * age;
      float rr = (4.5f + 9.0f * u) * (0.70f + 0.30f * ms);
      uint16_t c = snow_rgbmix(v, 176, 200, 226, 242, 249, 255, 0.20f + 0.34f * fade, 1.0f);
      snow_ell_d(v, px, py, rr * 1.35f, rr * 0.80f, c);
    }
  }

  /* ---- cheer：从头顶/肩部散开的 10 颗四角小星点 ---- */
  if (fx.cheer > 0.0f) {
    float age = fx.cheerAge, u = age / 1.3f;
    if (u < 1.0f) {
      float fade = 1.0f - u;
      for (int i = 0; i < 10; i++) {
        uint32_t id = (uint32_t)i * 11u + 400u;
        float h1 = snow_h01(id, 1u), h2 = snow_h01(id, 2u), h3 = snow_h01(id, 3u);
        float ang = -SNOW_PI * 0.5f + (h1 - 0.5f) * 2.8f;
        float sp = 34.0f + 46.0f * h2;
        float ox = hx + (h3 - 0.5f) * 20.0f * ms;
        float oy = hy - 18.0f * ms + (h2 - 0.5f) * 8.0f * ms;
        if (i % 4 == 0) { ox = ax - 27.0f * ms; oy = bodyY - 100.0f * ms; }
        else if (i % 4 == 1) { ox = ax + 29.0f * ms; oy = bodyY - 94.0f * ms; }
        float px = ox + cosf(ang) * sp * age * ms;
        float py = oy + sinf(ang) * sp * age * ms + 30.0f * age * age;
        float len = (2.2f + 2.4f * h3) * fade * (0.8f + 0.2f * ms);
        if (len < 0.6f) continue;
        uint16_t c = snow_rgbmix(v, 206, 226, 246, 255, 255, 255, 0.42f + 0.56f * fade, 1.0f);
        snow_ln_d(v, px - len, py, px + len, py, c);
        snow_ln_d(v, px, py - len, px, py + len, c);
        snow_px_d(v, px, py, snow_rgb(v, 255, 255, 255, 0.75f + 0.25f * fade));
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* 背景 + 地形合成                                                      */
/* ------------------------------------------------------------------ */

static void snow_draw_background(const snow_view_t &v, float accum, float wind, float roll) {
  (void)accum;
  /* 夜空渐变：6px 条带（y=0..312，更下方会被远山/雪原覆盖） */
  for (float y = 0.0f; y < 312.0f; y += 10.0f) {
    snow_rect_d(v, 0.0f, y, 480.0f, 10.3f, snow_sky_col(v, y + 5.0f));
  }
  snow_draw_haze(v, wind);
  snow_draw_stars(v);
  snow_draw_moon(v);
  snow_draw_mountains(v, roll * 2.0f);
  /* 地平线前的冷雾带（两层扁椭圆） */
  snow_ell_d(v, 252.0f, 296.0f, 338.0f, 15.0f,
             snow_rgbmix(v, 34, 64, 90, 150, 182, 214, 0.38f, 1.0f));
  snow_ell_d(v, 150.0f, 300.0f, 200.0f, 10.0f,
             snow_rgbmix(v, 34, 64, 90, 150, 182, 214, 0.24f, 1.0f));
}

static void snow_draw_terrain(const snow_view_t &v, float accum, int backdrop, float roll) {
  snow_draw_plain_field(v);
  if (backdrop) {
    snow_ell_d(v, 310.0f, 320.0f, 238.0f, 12.0f,
               snow_rgbmix(v, 128, 164, 196, 163, 195, 223, 0.28f, 1.0f));
    snow_ell_d(v, 388.0f, 318.0f, 160.0f, 9.0f,
               snow_rgbmix(v, 128, 164, 196, 196, 220, 244, 0.32f, 1.0f));
    snow_draw_distant_trees(v);
  }
  snow_draw_bank(v, accum);
  if (backdrop) snow_draw_pines(v, accum, roll * 5.0f);
}

/* ------------------------------------------------------------------ */
/* 对外入口（签名见合同）                                                */
/*   x,y  : 元素中心（320 逻辑坐标）                                    */
/*   size : 元素尺寸，sc = size / 240 把 480 设计空间放入 320 逻辑画布      */
/*   tt   : 已乘场景速度的秒数；time = tt * speed                       */
/*   speed: 元素通用速度（不要与 snSpeed 混淆）                          */
/*   phase: 相位/种子（改变雪花起始分布）                                */
/*   cfg  : 21 项 float 数组；nullptr 用 SNOW_DEFAULT_CFG；首页覆盖优先    */
/* ------------------------------------------------------------------ */

static void elSnowfall(int x, int y, int size, float tt, float speed, float phase,
                       const float *cfg) {
  const float *ov = elemCfgGet(ELEM_CFG_SNOW);
  if (ov) cfg = ov;
  if (!cfg) cfg = SNOW_DEFAULT_CFG;

  if (size <= 0) return;
  float sc = (float)size / 240.0f;
  if (sc > 8.0f) sc = 8.0f;   /* 极端 size 保护：半径不溢出 int */

  float time = tt * speed;
  if (!(time > -1.0e8f && time < 1.0e8f)) time = 0.0f;   /* NaN / Inf 保护 */

  snow_cfg_t k = snow_cfg_parse(cfg);
  snow_view_t v;
  v.x = x;
  v.y = y;
  v.sc = sc;
  v.mirror = k.mirror;
  v.bright = k.bright;
  v.time = time;

  uint32_t seed = 0x51ED270Bu;
  if (phase == phase && phase > -1.0e6f && phase < 1.0e6f && phase != 0.0f) {
    float pp = phase * 37.0f;
    pp -= floorf(pp);
    if (pp < 0.0f) pp += 1.0f;
    seed ^= (uint32_t)(pp * 16777215.0f);
  }

  /* ---------------- 按键 / epoch / live build 状态机 ---------------- */
  const uint32_t epoch = bflyLiveSceneEpoch();
  const uint32_t nShort = bflyLiveShortPressCount();
  const uint32_t nLong = bflyLiveLongPressCount();
  const uint32_t nDouble = bflyLiveDoublePressCount();
  snow_live_state_t &st = s_snowLive;
  const float cfgBuild = k.build;
  if (!st.seen || epoch != st.epoch) {
    /* 首次调用 / sceneEnter 世代变化：只同步计数（不补触发），live build 回到 cfg.build */
    st.seen = 1;
    st.epoch = epoch;
    st.lastShort = nShort;
    st.lastLong = nLong;
    st.lastDouble = nDouble;
    st.liveBuild = cfgBuild;
    st.lastCfgBuild = cfgBuild;
    st.cheer = 0.0f;
    st.gust = 0.0f;
    st.gustPow = 0.55f;
    st.lastTime = time;
  } else {
    float dt = time - st.lastTime;
    st.lastTime = time;
    if (dt < 0.0f) dt = 0.0f;                /* 时间回退（重置/循环）→ 不耗计时 */
    else if (dt > 2.0f) dt = 2.0f;           /* 长时间无帧后恢复 → 计时最多走 2s（cheer/gust 自然过期） */
    if (st.cheer > 0.0f) {
      st.cheer -= dt;
      if (st.cheer < 0.0f) st.cheer = 0.0f;
    }
    if (st.gust > 0.0f) {
      st.gust -= dt;
      if (st.gust < 0.0f) st.gust = 0.0f;
    }
    if (cfgBuild != st.lastCfgBuild) {
      /* 配置 snBuild 变化（滑杆 / 首页覆盖）→ live build 重置，并清 cheer/gust */
      st.lastCfgBuild = cfgBuild;
      st.liveBuild = cfgBuild;
      st.cheer = 0.0f;
      st.gust = 0.0f;
      st.gustPow = 0.55f;
    }
    /* 短按：每次 +20（封顶 100）；到 100 或已满 → cheer；每次都来一发小 gust */
    uint32_t ns = nShort - st.lastShort;
    if (ns > 0u) {
      if (ns > 32u) ns = 32u;
      for (uint32_t i = 0; i < ns; i++) {
        if (st.liveBuild < 99.5f) {
          st.liveBuild += 20.0f;
          if (st.liveBuild > 100.0f) st.liveBuild = 100.0f;
          if (st.liveBuild >= 99.5f) st.cheer = 1.3f;
        } else {
          st.cheer = 1.3f;
        }
        st.gust = 1.2f;
        st.gustPow = 0.55f;
      }
      st.lastShort = nShort;
    }
    /* 长按：live build 清空、cheer 清零、强 gust */
    uint32_t nl = nLong - st.lastLong;
    if (nl > 0u) {
      st.liveBuild = 0.0f;
      st.cheer = 0.0f;
      st.gust = 1.2f;
      st.gustPow = 1.0f;
      st.lastLong = nLong;
    }
    st.lastDouble = nDouble;   /* 双击计数同步消费；暂不加额外效果（不干扰两次短按的 +40） */
  }

  /* ---------------- IMU 倾斜 / 摇一摇 → 本帧只读互动量 ---------------- */
  float roll = 0.0f, pitch = 0.0f;
  bflyLiveGetTilt(&roll, &pitch);
  if (roll != roll) roll = 0.0f;
  if (pitch != pitch) pitch = 0.0f;
  float burst = bflyLiveBurst();
  if (burst != burst) burst = 0.0f;

  snow_fx_t fx;
  fx.liveBuild = st.liveBuild;
  fx.cheer = st.cheer;
  fx.cheerAge = st.cheer > 0.0f ? 1.3f - st.cheer : 0.0f;
  fx.gust = st.gust;
  fx.gustAge = st.gust > 0.0f ? 1.2f - st.gust : 0.0f;
  fx.gustPow = st.gustPow;
  fx.gustAmp = st.gust > 0.0f ? st.gustPow * (st.gust / 1.2f) : 0.0f;
  fx.shake = snow_sat(burst);
  fx.shakeAge = (1.0f - fx.shake) * 1.2f;
  fx.roll = snow_clampf(roll, -0.7f, 0.7f);
  fx.pitch = snow_clampf(pitch, -0.6f, 0.6f);
  const float ms = k.manSize;
  fx.windBoost = fx.gustAmp * (80.0f + 30.0f * sinf(time * 7.3f))
                 + fx.shake * 70.0f * sinf(time * 5.2f + 0.3f);
  /* 雪人水平位移：tilt*20*manSize（钳到 ±13 design px）+ 摇一摇 wobble + 阵风轻晃。
     全部在 design 坐标里加，snMirror=1 时方向自动跟着镜像。 */
  fx.manDx = snow_clampf(fx.roll * 20.0f * ms, -13.0f, 13.0f)
             + fx.shake * (5.5f * sinf(time * 29.0f) + 3.0f * sinf(time * 43.0f + 0.8f)) * ms
             + fx.gustAmp * 2.0f * sinf(time * 17.0f) * ms;
  fx.manLean = snow_clampf(fx.roll * 6.0f * ms, -7.0f, 7.0f)
               + fx.shake * 2.0f * sinf(time * 29.0f + 0.6f) * ms
               + fx.gustAmp * 1.2f * sinf(time * 13.0f) * ms;
  fx.manBounce = fx.cheer > 0.0f
                 ? -(9.0f * (fx.cheer / 1.3f) * fabsf(sinf(fx.cheerAge * 15.0f)) * ms)
                 : 0.0f;

  /* ---------------- 绘制 ---------------- */
  if (k.backdrop) {
    snow_draw_background(v, k.accum, k.wind, fx.roll);
  }
  snow_draw_terrain(v, k.accum, k.backdrop, fx.roll);

  snow_draw_grain(v, k.accum);
  if (k.sparkle) snow_draw_sparkles(v, k.accum);
  if (fx.liveBuild > 2.5f) snow_draw_footprints(v, k.accum, fx.liveBuild);

  /* 用 live build 绘制雪人/脚印/阶段（cfg.build 只负责初始值/滑杆重置） */
  snow_draw_man(v, k.accum, fx, k);
  snow_draw_fx_particles(v, fx, k.accum, k.manSize, k.backdrop);

  /* snSpeed 只缩放雪花下落速度（不乘到 time 上）；阵风/倾斜只叠有界位移 */
  snow_draw_flakes(v, k.flakes, k.size, k.speed, k.wind, fx.roll, fx.pitch,
                   fx.windBoost, fx.shake, seed);
}
