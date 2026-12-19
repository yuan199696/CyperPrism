/**
 * 特效 · 秋日落叶树（autumn-tree）— 固件元素头文件（与 apps/elements/effects/autumn-tree.js 同名同源）。
 *
 * 480x480 金色时刻秋景：冷蓝灰天空 → 暖杏金橙渐变、低角度暖阳 + 多层柔光晕、
 * 薄云、三层山脊（远山 / 中丘 / 近岭 + 山脊小树 + 山脚雾带）、远处秋色林带、
 * 金绿原野 + 弯曲土路 + 草叶 / 小石子 + 飞鸟 / 光尘；主体一棵成年树，树根锚点
 * 与 JS 一致 (246, 422)。四种树各有独立骨架 / 树皮 / 叶形 / 调色：
 *   0 枫树  ：宽展花瓶形树冠，暗灰褐主干、多主枝，掌状五裂枫叶（红 / 朱红 / 橙 / 金），
 *             地面红橙落叶；1 银杏：挺拔卵形树冠、纵裂深灰褐干、扇形金叶（金 / 柠檬 / 橙金），
 *             枝向上伸展；2 梧桐：最宽大伞形树冠、粗壮主干、斑驳浅色树皮、宽大掌状叶
 *             （橄榄 / 金棕 / 古铜）+ 球形梧桐果；3 白桦：纤细银白主干 + 细副干、黑色皮孔 /
 *             横纹、上扬细枝、小菱形 / 水滴形金叶，树冠较窄且轻盈。
 * 树冠不是实心圆：后层暗色叶团 + 按叶簇分布的叶片，有透光空隙与前后明暗层次。
 *
 * 配置 11 项（与 JS DEFAULTS / configValues() 顺序一致）：
 *   [species, size, leaves, leafSize, fallSpeed, wind, ground, bright, backdrop, imu, mirror]
 *   入口先读 elemCfgGet(ELEM_CFG_TREE) 首页覆盖；cfg==nullptr 回退 AT_DEFAULT_CFG；
 *   NaN / 越界一律夹取或回退默认。time = tt * speed；sc = size / 240。
 *
 * 落叶（hash + time，解析式，无粒子池）：基础 atLeaves 槽（4.2~8.8s 寿命），每个槽
 * hash 决定叶簇起点 / 相位 / 周期 / 横摆 / 旋转 / 翻面 / 调色 / 远中近景；另有阵风
 * gust 爆发叶（1.15×atLeaves）与摇一摇 burst 爆发叶（0.35~1.0×atLeaves）、地面卷叶
 * swirl，以及 atGround 控制的地面落叶层。全部用图元绘制（sceneTri / sceneLine /
 * sceneEllipse / sceneRect / sceneCircle / scenePixel），无逐像素整屏、无堆分配。
 *
 * 交互（复用 butterfly_live API，不新增共享 API）：
 *   - bflyLiveShortPressCount 增长 → 1.2s 强 gust（树冠 / 枝干摇摆、大量额外落叶、
 *     地面落叶卷起）；bflyLiveLongPressCount 增长 → runtimeSpecies 切到下一树种
 *     （枫→银杏→梧桐→白桦→枫）并附带余风；bflyLiveBurst 0..1（1.2s 衰减）→ 摇一摇：
 *     树冠更强摆动、新增一批爆发落叶、落叶更快更乱、地面叶卷起（atImu=0 时忽略）。
 *   - bflyLiveGetTilt：roll 使树冠 / 主干侧摆倾斜、落叶横向风偏 / 分层视差、背景与远树
 *     轻微视差；pitch 产生上下视差与叶片竖向扰动（atImu=0 时忽略 tilt / burst）。
 *   - 首次调用或 bflyLiveSceneEpoch 变化：只同步 lastShort / lastLong = 当前计数（不补触发），
 *     runtimeSpecies = cfg.species，gust 清零；cfg.species 变化同样重置 runtimeSpecies。
 *   - BOOT 交互在 atImu=0 时仍然可用（只忽略 tilt / shake）。
 * 静态状态只有 s_atLive（约 28B，仅本元素）；无堆 / STL / vector。
 */

#pragma once

#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include <math.h>

#define AT_CFG_SPECIES   0
#define AT_CFG_SIZE      1
#define AT_CFG_LEAVES    2
#define AT_CFG_LEAFSIZE  3
#define AT_CFG_FALLSPEED 4
#define AT_CFG_WIND      5
#define AT_CFG_GROUND    6
#define AT_CFG_BRIGHT    7
#define AT_CFG_BACKDROP  8
#define AT_CFG_IMU       9
#define AT_CFG_MIRROR    10
#define AT_CFG_LEN       11

/* 与 JS DEFAULTS 逐项一致。 */
static const float AT_DEFAULT_CFG[AT_CFG_LEN] = {
  0.0f, 1.0f, 70.0f, 1.0f, 1.0f, 18.0f, 55.0f, 255.0f, 1.0f, 1.0f, 0.0f
};

static const float AT_PI = 3.14159265358979f;
static const float AT_TAU = 6.28318530717959f;
static const float AT_BASE_X = 246.0f;   /* 树根锚点（design 坐标，与 JS BASE_X / BASE_Y 一致） */
static const float AT_BASE_Y = 422.0f;

/* ------------------------------------------------------------------ */
/* 配置解析：NaN / 非法回退默认，再钳到合同区间                          */
/* ------------------------------------------------------------------ */

typedef struct {
  int species;
  float size;
  int leaves;
  float leafSize;
  float fallSpeed;
  float wind;
  float ground;
  float bright;
  int backdrop;
  int imu;
  int mirror;
} at_cfg_t;

static inline float at_clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static inline float at_sat(float v) {
  return v < 0.0f ? 0.0f : (v > 1.0f ? 1.0f : v);
}

static inline int at_ri(float v) {
  return (int)floorf(v + 0.5f);
}

static inline float at_cfg_num(const float *c, int i, float lo, float hi, float def) {
  float v = c[i];
  if (v != v) return def;               /* NaN */
  if (v < lo) v = lo;
  if (v > hi) v = hi;
  return v;
}

static inline int at_cfg_flag(const float *c, int i, int def) {
  float v = c[i];
  if (v != v) return def;
  return v >= 0.5f ? 1 : 0;
}

static at_cfg_t at_cfg_parse(const float *c) {
  at_cfg_t k;
  k.species = at_ri(at_cfg_num(c, AT_CFG_SPECIES, 0.0f, 3.0f, 0.0f));
  if (k.species < 0) k.species = 0;
  if (k.species > 3) k.species = 3;
  k.size = at_cfg_num(c, AT_CFG_SIZE, 0.55f, 1.4f, 1.0f);
  k.leaves = at_ri(at_cfg_num(c, AT_CFG_LEAVES, 20.0f, 160.0f, 70.0f));
  k.leafSize = at_cfg_num(c, AT_CFG_LEAFSIZE, 0.65f, 1.6f, 1.0f);
  k.fallSpeed = at_cfg_num(c, AT_CFG_FALLSPEED, 0.5f, 2.0f, 1.0f);
  k.wind = at_cfg_num(c, AT_CFG_WIND, -100.0f, 100.0f, 18.0f);
  k.ground = at_cfg_num(c, AT_CFG_GROUND, 0.0f, 100.0f, 55.0f);
  k.bright = at_cfg_num(c, AT_CFG_BRIGHT, 40.0f, 255.0f, 255.0f) / 255.0f;
  k.backdrop = at_cfg_flag(c, AT_CFG_BACKDROP, 1);
  k.imu = at_cfg_flag(c, AT_CFG_IMU, 1);
  k.mirror = at_cfg_flag(c, AT_CFG_MIRROR, 0);
  return k;
}

/* ------------------------------------------------------------------ */
/* 按键 / IMU 互动状态（仅属于 autumn-tree；约 28 字节；无堆分配）        */
/* ------------------------------------------------------------------ */

typedef struct {
  uint32_t epoch;
  uint32_t lastShort;
  uint32_t lastLong;
  float gustAge;          /* BOOT 短按阵风年龄（秒，0..99；>=1.2 已衰减完） */
  float gustPow;          /* 阵风强度 0..1（短按 1、长按 0.7 余风） */
  float lastTime;         /* 上一帧 time，用于按动画时间衰减 */
  uint8_t seen;           /* 首次调用标记 */
  uint8_t runtimeSpecies; /* 当前展示树种 0..3（BOOT 长按可切换） */
  uint8_t cfgSpecies;     /* 上一帧 cfg.species，用于检测滑杆 / 首页覆盖变化 */
} at_live_t;

static at_live_t s_atLive;

/* ------------------------------------------------------------------ */
/* hash / 视图 / 坐标与图元辅助（全部 480 设计坐标，内部映射到逻辑坐标）  */
/* ------------------------------------------------------------------ */

static inline uint32_t at_hash(uint32_t a, uint32_t b) {
  uint32_t h = a * 374761393u + b * 668265263u + 0x9E3779B9u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline float at_h01(uint32_t a, uint32_t b) {
  return (float)(at_hash(a, b) & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

static inline float at_wrap(float val, float span) {
  float r = fmodf(val, span);
  return r < 0.0f ? r + span : r;
}

typedef struct { float r, g, b; } at_col_t;

static inline at_col_t at_col(float r, float g, float b) {
  at_col_t c;
  c.r = r; c.g = g; c.b = b;
  return c;
}

static inline at_col_t at_cmix(at_col_t a, at_col_t b, float t) {
  t = at_sat(t);
  return at_col(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

typedef struct {
  int x, y;
  float sc;
  int mirror;
  float bright;
  float time;
  float ts;             /* 树大小倍率 atSize */
  float leafSize;
  float fallSpeed;
  float wind;
  float roll, pitch;
  float gustAmp, gustAge, gustPow;
  float burst, burstAge;
  float swayShift, lean, liftY;
  float leanCs, leanSn;
  float gd;
  int imu;
  int leaves;
  int species;
  uint32_t seed;
} at_view_t;

static inline float at_lx(const at_view_t &v, float dx) {
  float rx = v.mirror ? (480.0f - dx) : dx;
  return (float)v.x + (rx - 240.0f) * v.sc;
}

static inline float at_ly(const at_view_t &v, float dy) {
  return (float)v.y + (dy - 240.0f) * v.sc;
}

static inline int at_px(const at_view_t &v, float dx) { return at_ri(at_lx(v, dx)); }
static inline int at_py(const at_view_t &v, float dy) { return at_ri(at_ly(v, dy)); }

static inline int at_rad(float r, const at_view_t &v) {
  int R = at_ri(r * v.sc);
  return R < 1 ? 1 : R;
}

static inline uint8_t at_u8(float v) {
  int i = (int)(v + 0.5f);
  if (i < 0) i = 0;
  if (i > 255) i = 255;
  return (uint8_t)i;
}

/** 颜色按 atBright 缩放后转 RGB565；gain 只影响这一笔的相对明暗（淡出 / 远近）。 */
static inline uint16_t at_c(const at_view_t &v, at_col_t c, float gain) {
  float k = v.bright * gain;
  if (k < 0.0f) k = 0.0f;
  return sceneRGB(at_u8(c.r * k), at_u8(c.g * k), at_u8(c.b * k));
}

static inline void at_rect_d(const at_view_t &v, float dx, float dy, float dw, float dh,
                             uint16_t c) {
  if (dw <= 0.0f || dh <= 0.0f) return;
  int xa = at_px(v, dx), xb = at_px(v, dx + dw);
  int ya = at_py(v, dy), yb = at_py(v, dy + dh);
  if (xb < xa) { int t = xa; xa = xb; xb = t; }
  if (yb < ya) { int t = ya; ya = yb; yb = t; }
  int w = xb - xa; if (w < 1) w = 1;
  int h = yb - ya; if (h < 1) h = 1;
  sceneRect(xa, ya, w, h, c);
}

static inline void at_ell_d(const at_view_t &v, float dx, float dy, float rx, float ry,
                            uint16_t c) {
  if (rx <= 0.05f || ry <= 0.05f) return;
  sceneEllipse(at_px(v, dx), at_py(v, dy), at_rad(rx, v), at_rad(ry, v), c);
}

static inline void at_cir_d(const at_view_t &v, float dx, float dy, float r, uint16_t c) {
  if (r <= 0.05f) return;
  sceneCircle(at_px(v, dx), at_py(v, dy), at_rad(r, v), c);
}

static inline void at_ln_d(const at_view_t &v, float ax, float ay, float bx, float by,
                           uint16_t c) {
  sceneLine(at_px(v, ax), at_py(v, ay), at_px(v, bx), at_py(v, by), c);
}

static inline void at_tri_d(const at_view_t &v, float ax, float ay, float bx, float by,
                            float cx, float cy, uint16_t c) {
  sceneTri(at_px(v, ax), at_py(v, ay), at_px(v, bx), at_py(v, by),
           at_px(v, cx), at_py(v, cy), c);
}

static inline void at_px_d(const at_view_t &v, float dx, float dy, uint16_t c) {
  scenePixel(at_px(v, dx), at_py(v, dy), c);
}

/* ------------------------------------------------------------------ */
/* 天空 / 原野 颜色梯度                                                 */
/* ------------------------------------------------------------------ */

static at_col_t at_sky_col(float y) {
  static const float ys[8] = { 0.0f, 50.0f, 107.0f, 160.0f, 210.0f, 260.0f, 307.0f, 336.0f };
  static const float cr[8] = { 86.0f, 113.0f, 150.0f, 192.0f, 225.0f, 243.0f, 249.0f, 244.0f };
  static const float cg[8] = { 122.0f, 144.0f, 168.0f, 185.0f, 198.0f, 209.0f, 212.0f, 196.0f };
  static const float cb[8] = { 158.0f, 172.0f, 180.0f, 170.0f, 162.0f, 160.0f, 154.0f, 130.0f };
  if (y <= ys[0]) return at_col(cr[0], cg[0], cb[0]);
  int i = 0;
  while (i < 6 && y > ys[i + 1]) i++;
  float k = at_sat((y - ys[i]) / (ys[i + 1] - ys[i]));
  return at_col(cr[i] + (cr[i + 1] - cr[i]) * k, cg[i] + (cg[i + 1] - cg[i]) * k,
                cb[i] + (cb[i + 1] - cb[i]) * k);
}

static at_col_t at_field_col(float y) {
  static const float ys[6] = { 318.0f, 340.0f, 372.0f, 417.0f, 458.0f, 492.0f };
  static const float cr[6] = { 202.0f, 180.0f, 153.0f, 123.0f, 98.0f, 70.0f };
  static const float cg[6] = { 176.0f, 157.0f, 139.0f, 122.0f, 104.0f, 80.0f };
  static const float cb[6] = { 112.0f, 90.0f, 74.0f, 62.0f, 55.0f, 43.0f };
  if (y <= ys[0]) return at_col(cr[0], cg[0], cb[0]);
  int i = 0;
  while (i < 4 && y > ys[i + 1]) i++;
  float k = at_sat((y - ys[i]) / (ys[i + 1] - ys[i]));
  return at_col(cr[i] + (cr[i + 1] - cr[i]) * k, cg[i] + (cg[i + 1] - cg[i]) * k,
                cb[i] + (cb[i + 1] - cb[i]) * k);
}

static inline float at_field_top(float x) {
  return 322.0f + 2.2f * sinf(x * 0.019f + 0.7f) + 1.1f * sinf(x * 0.047f + 2.1f);
}

/* 与 JS atRidgeFar / atRidgeMid / atRidgeNear 同形（山脊 y）： */
static float at_ridge_y(int which, float x) {
  if (which == 0) {
    float a = (x - 70.0f) / 66.0f, b = (x - 212.0f) / 86.0f, c = (x - 432.0f) / 62.0f;
    return 266.0f - 22.0f * expf(-a * a) - 15.0f * expf(-b * b) - 19.0f * expf(-c * c)
           - 7.0f * sinf(x * 0.021f + 0.6f) - 3.2f * sinf(x * 0.055f + 1.9f);
  }
  if (which == 1) {
    float a = (x - 14.0f) / 82.0f, b = (x - 164.0f) / 72.0f, c = (x - 314.0f) / 74.0f, d = (x - 462.0f) / 56.0f;
    return 291.0f - 25.0f * expf(-a * a) - 18.0f * expf(-b * b) - 13.0f * expf(-c * c)
           - 20.0f * expf(-d * d) - 5.0f * sinf(x * 0.03f + 1.2f) - 2.2f * sinf(x * 0.07f + 0.3f);
  }
  float a = (x - 92.0f) / 112.0f, b = (x - 386.0f) / 104.0f;
  return 313.0f - 10.0f * expf(-a * a) - 7.0f * expf(-b * b)
         - 4.0f * sinf(x * 0.028f + 0.4f) - 2.0f * sinf(x * 0.07f + 1.3f);
}

/* 山脊：采样折线拼三角（每段 2 个三角） */
static void at_draw_ridge(const at_view_t &v, int which, float dx, float dy, at_col_t col) {
  const float x0 = -22.0f, x1 = 502.0f;
  const int n = 16;
  const float step = (x1 - x0) / (float)n;
  float px = x0, py = at_ridge_y(which, x0);
  uint16_t c = at_c(v, col, 1.0f);
  for (int i = 1; i <= n; i++) {
    float nx = x0 + (float)i * step;
    float ny = at_ridge_y(which, nx);
    float ax = px + dx, ay = py + dy, bx = nx + dx, by = ny + dy;
    at_tri_d(v, ax, ay, bx, by, bx, 372.0f + dy, c);
    at_tri_d(v, ax, ay, bx, 372.0f + dy, ax, 372.0f + dy, c);
    px = nx; py = ny;
  }
}

/* 山脊上的小树剪影（三角） */
static void at_draw_ridge_trees(const at_view_t &v, int which, float dx, float dy,
                                at_col_t col, int n, uint32_t salt) {
  uint16_t c = at_c(v, col, 1.0f);
  for (int i = 0; i < n; i++) {
    float x = -8.0f + ((float)i + 0.25f + 0.5f * at_h01(salt, (uint32_t)i * 3u + 1u)) * (496.0f / (float)n);
    float h = 3.6f + 5.2f * at_h01(salt + 17u, (uint32_t)i * 3u + 2u);
    float y = at_ridge_y(which, x) + 1.4f;
    at_tri_d(v, x + dx, y - h + dy, x + dx + h * 0.30f, y + 1.0f + dy,
             x + dx - h * 0.30f, y + 1.0f + dy, c);
  }
}

/* 宽而扁的柔光 / 雾带（两三层椭圆叠出柔和边） */
static void at_soft_ell(const at_view_t &v, float cx, float cy, float rx, float ry,
                        at_col_t base, at_col_t tint, float amt) {
  at_ell_d(v, cx, cy, rx, ry, at_c(v, at_cmix(base, tint, amt * 0.55f), 1.0f));
  at_ell_d(v, cx, cy, rx * 0.74f, ry * 0.74f, at_c(v, at_cmix(base, tint, amt * 0.9f), 1.0f));
}

static const float AT_CLOUDS[8][5] = {
  { 76.0f, 60.0f, 196.0f, 13.0f, -0.045f },
  { 272.0f, 48.0f, 152.0f, 9.0f, 0.035f },
  { 414.0f, 76.0f, 154.0f, 11.0f, 0.05f },
  { 164.0f, 108.0f, 250.0f, 14.0f, 0.018f },
  { 342.0f, 146.0f, 176.0f, 8.0f, 0.025f },
  { 48.0f, 150.0f, 176.0f, 12.0f, -0.03f },
  { 232.0f, 190.0f, 204.0f, 9.0f, 0.02f },
  { 470.0f, 174.0f, 132.0f, 9.0f, -0.02f }
};

/* 远处秋色林带：椭圆冠 / 两层三角松 */
static const unsigned char AT_FAR_TREE_COLS[8][3] = {
  { 104, 106, 78 }, { 128, 114, 72 }, { 148, 116, 68 }, { 164, 132, 74 },
  { 96, 104, 80 }, { 138, 104, 66 }, { 122, 120, 84 }, { 174, 142, 86 }
};

static void at_draw_far_trees(const at_view_t &v, float dx, float dy) {
  for (int i = 0; i < 15; i++) {
    uint32_t id = 41u + (uint32_t)i * 7u;
    float x = -8.0f + (float)i * 35.2f + (at_h01(id, 1u) - 0.5f) * 16.0f;
    float by = at_field_top(x) - 0.5f + (at_h01(id, 2u) - 0.5f) * 2.4f;
    float h = 8.0f + at_h01(id, 3u) * 15.0f + ((i % 5 == 3) ? 8.0f : 0.0f);
    int ci = (int)(at_h01(id, 4u) * 8.0f) % 8;
    at_col_t col = at_col(AT_FAR_TREE_COLS[ci][0], AT_FAR_TREE_COLS[ci][1], AT_FAR_TREE_COLS[ci][2]);
    uint16_t c = at_c(v, col, 1.0f);
    float kind = at_h01(id, 5u);
    if (kind < 0.24f) {
      at_tri_d(v, x + dx, by - h + dy, x + dx + h * 0.27f, by - h * 0.28f + dy,
               x + dx - h * 0.27f, by - h * 0.28f + dy, c);
      at_tri_d(v, x + dx, by - h * 0.62f + dy, x + dx + h * 0.34f, by + dy,
               x + dx - h * 0.34f, by + dy, c);
    } else {
      at_ell_d(v, x + dx, by - h * 0.62f + dy, h * 0.33f, h * 0.30f, c);
      at_ell_d(v, x + dx + h * 0.2f, by - h * 0.55f + dy, h * 0.23f, h * 0.22f, c);
      at_ln_d(v, x + dx, by - h * 0.4f + dy, x + dx, by + dy, c);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 远景 + 原野                                                         */
/* ------------------------------------------------------------------ */

static void at_draw_backdrop(const at_view_t &v) {
  float farX = -v.roll * 9.0f, farY = v.pitch * 5.5f;
  float nearX = -v.roll * 3.2f, nearY = v.pitch * 2.0f;

  /* 天空 14px 条带（冷蓝灰 → 暖杏 → 金橙） */
  for (float y = 0.0f; y < 338.0f; y += 14.0f) {
    at_rect_d(v, 0.0f, y, 480.0f, 14.4f, at_c(v, at_sky_col(y + 7.0f), 1.0f));
  }

  /* 低角度暖阳：多层柔光晕 */
  at_col_t sky130 = at_sky_col(130.0f);
  at_col_t warm = at_col(255.0f, 216.0f, 150.0f);
  at_col_t warm2 = at_col(255.0f, 236.0f, 192.0f);
  for (int gi = 0; gi < 8; gi++) {
    static const float gr[8] = { 278.0f, 238.0f, 200.0f, 166.0f, 134.0f, 104.0f, 78.0f, 56.0f };
    static const float ga[8] = { 0.030f, 0.060f, 0.100f, 0.150f, 0.220f, 0.310f, 0.440f, 0.600f };
    float par = 0.3f + 0.04f * (float)gi;
    at_ell_d(v, 368.0f + farX * par, 130.0f + farY * par, gr[gi], gr[gi] * 0.75f,
             at_c(v, at_cmix(sky130, warm, ga[gi]), 1.0f));
  }
  at_ell_d(v, 368.0f + farX * 0.64f, 130.0f + farY * 0.64f, 38.0f, 36.0f,
           at_c(v, at_cmix(sky130, warm2, 0.78f), 1.0f));

  /* 薄云（暖亮边 + 冷下沿） */
  for (int i = 0; i < 8; i++) {
    float cx = AT_CLOUDS[i][0] + sinf(v.time * 0.05f + (float)i * 1.7f) * 4.0f;
    float cy = AT_CLOUDS[i][1];
    float len = AT_CLOUDS[i][2], th = AT_CLOUDS[i][3];
    at_col_t sc = at_sky_col(cy);
    at_ell_d(v, cx, cy + th * 0.30f, len * 0.30f, th * 0.46f,
             at_c(v, at_cmix(sc, at_col(119.0f, 136.0f, 152.0f), 0.18f), 1.0f));
    at_ell_d(v, cx - len * 0.06f, cy - th * 0.16f, len * 0.25f, th * 0.40f,
             at_c(v, at_cmix(sc, at_col(253.0f, 231.0f, 202.0f), 0.58f), 1.0f));
    at_ell_d(v, cx + len * 0.20f, cy + th * 0.02f, len * 0.14f, th * 0.26f,
             at_c(v, at_cmix(sc, at_col(253.0f, 231.0f, 202.0f), 0.34f), 1.0f));
  }

  /* 日轮 */
  at_ell_d(v, 368.0f + farX * 0.65f, 130.0f + farY * 0.65f, 23.0f, 23.0f,
           at_c(v, at_col(255.0f, 234.0f, 170.0f), 1.0f));
  at_ell_d(v, 368.0f + farX * 0.7f, 130.0f + farY * 0.7f, 17.0f, 17.0f,
           at_c(v, at_col(255.0f, 246.0f, 208.0f), 1.0f));
  at_ell_d(v, 366.0f + farX * 0.75f, 128.0f + farY * 0.75f, 9.0f, 9.0f,
           at_c(v, at_col(255.0f, 252.0f, 236.0f), 1.0f));

  /* 远山（灰紫暖褐） */
  at_draw_ridge(v, 0, farX, farY, at_col(172.0f, 154.0f, 135.0f));
  at_draw_ridge_trees(v, 0, farX, farY, at_col(132.0f, 124.0f, 112.0f), 11, 811u);
  at_soft_ell(v, 244.0f, 286.0f + farY, 316.0f, 20.0f,
              at_col(174.0f, 155.0f, 132.0f), at_col(250.0f, 216.0f, 164.0f), 0.45f);

  /* 中景山丘（灰橄榄） */
  at_draw_ridge(v, 1, farX * 0.72f, farY * 0.72f, at_col(143.0f, 136.0f, 107.0f));
  at_draw_ridge_trees(v, 1, farX * 0.72f, farY * 0.72f, at_col(114.0f, 114.0f, 88.0f), 10, 827u);
  at_soft_ell(v, 250.0f, 302.0f + farY * 0.72f, 316.0f, 18.0f,
              at_col(150.0f, 139.0f, 108.0f), at_col(250.0f, 215.0f, 160.0f), 0.42f);

  /* 近处山脊（深橄榄） */
  at_draw_ridge(v, 2, farX * 0.5f, farY * 0.5f, at_col(112.0f, 113.0f, 78.0f));
  at_draw_ridge_trees(v, 2, farX * 0.5f, farY * 0.5f, at_col(92.0f, 98.0f, 68.0f), 9, 839u);
  at_soft_ell(v, 250.0f, 315.0f + farY * 0.5f, 318.0f, 14.0f,
              at_col(122.0f, 118.0f, 80.0f), at_col(250.0f, 214.0f, 156.0f), 0.36f);

  /* 远处秋色林带（下半被后面的原野渐变自然盖住） */
  at_draw_far_trees(v, nearX * 0.5f, nearY * 0.4f);
}

static const float AT_PATH[8][3] = {
  /* y, 中心 x, 半宽 */
  { 338.0f, 322.0f, 2.2f }, { 343.0f, 338.0f, 4.8f }, { 354.0f, 356.0f, 8.6f },
  { 372.0f, 378.0f, 14.6f }, { 397.0f, 404.0f, 22.5f }, { 424.0f, 432.0f, 33.0f },
  { 448.0f, 458.0f, 46.0f }, { 474.0f, 496.0f, 66.0f }
};

static inline float at_path_halfw(float y) {
  if (y <= AT_PATH[0][0]) return AT_PATH[0][2];
  for (int i = 1; i < 8; i++) {
    if (y <= AT_PATH[i][0]) {
      float a = AT_PATH[i - 1][0], b = AT_PATH[i][0];
      float t = (y - a) / (b - a);
      return AT_PATH[i - 1][2] + (AT_PATH[i][2] - AT_PATH[i - 1][2]) * t;
    }
  }
  return AT_PATH[7][2];
}

static inline float at_path_cx(float y) {
  if (y <= AT_PATH[0][0]) return AT_PATH[0][1];
  for (int i = 1; i < 8; i++) {
    if (y <= AT_PATH[i][0]) {
      float a = AT_PATH[i - 1][0], b = AT_PATH[i][0];
      float t = (y - a) / (b - a);
      float s = t * t * (3.0f - 2.0f * t);
      return AT_PATH[i - 1][1] + (AT_PATH[i][1] - AT_PATH[i - 1][1]) * s;
    }
  }
  return AT_PATH[7][1];
}

static void at_draw_meadow(const at_view_t &v, const at_cfg_t &k) {
  float nx = -v.roll * 3.2f, ny = v.pitch * 2.0f;
  /* 原野渐变：12px 条带（金绿 → 深橄榄） */
  for (float y = 316.0f; y < 480.0f; y += 12.0f) {
    at_rect_d(v, 0.0f, y, 480.0f, 12.4f, at_c(v, at_field_col(y + 6.0f), 1.0f));
  }
  /* 微微起伏的地平线（同色椭圆盖出缓坡） */
  at_col_t topc = at_field_col(324.0f);
  at_ell_d(v, 70.0f, 322.0f, 120.0f, 7.0f, at_c(v, topc, 1.0f));
  at_ell_d(v, 250.0f, 322.0f, 150.0f, 6.5f, at_c(v, topc, 1.0f));
  at_ell_d(v, 425.0f, 323.0f, 110.0f, 7.0f, at_c(v, topc, 0.98f));

  /* 受光 / 凉影 大色斑 */
  at_ell_d(v, 352.0f, 370.0f, 196.0f, 44.0f,
           at_c(v, at_cmix(at_field_col(370.0f), at_col(248.0f, 206.0f, 128.0f), 0.30f), 1.0f));
  at_ell_d(v, 286.0f, 338.0f, 230.0f, 20.0f,
           at_c(v, at_cmix(at_field_col(340.0f), at_col(246.0f, 212.0f, 148.0f), 0.26f), 1.0f));
  at_ell_d(v, 62.0f, 438.0f, 150.0f, 42.0f,
           at_c(v, at_cmix(at_field_col(438.0f), at_col(38.0f, 50.0f, 30.0f), 0.32f), 1.0f));
  at_ell_d(v, 430.0f, 462.0f, 118.0f, 28.0f,
           at_c(v, at_cmix(at_field_col(462.0f), at_col(44.0f, 52.0f, 30.0f), 0.24f), 1.0f));
  at_ell_d(v, 190.0f, 404.0f, 110.0f, 18.0f,
           at_c(v, at_cmix(at_field_col(404.0f), at_col(176.0f, 154.0f, 78.0f), 0.24f), 1.0f));
  at_ell_d(v, 320.0f, 430.0f, 104.0f, 20.0f,
           at_c(v, at_cmix(at_field_col(430.0f), at_col(218.0f, 180.0f, 100.0f), 0.22f), 1.0f));
  /* 草场缓弧线（细长椭圆，交错受光 / 微暗，打破大片平色） */
  at_ell_d(v, 250.0f, 356.0f, 290.0f, 6.0f,
           at_c(v, at_cmix(at_field_col(356.0f), at_col(248.0f, 216.0f, 144.0f), 0.16f), 1.0f));
  at_ell_d(v, 236.0f, 392.0f, 310.0f, 7.0f,
           at_c(v, at_cmix(at_field_col(392.0f), at_col(70.0f, 82.0f, 42.0f), 0.16f), 1.0f));
  at_ell_d(v, 244.0f, 430.0f, 300.0f, 8.0f,
           at_c(v, at_cmix(at_field_col(430.0f), at_col(218.0f, 186.0f, 104.0f), 0.12f), 1.0f));
  at_ell_d(v, 238.0f, 468.0f, 310.0f, 8.0f,
           at_c(v, at_cmix(at_field_col(466.0f), at_col(42.0f, 54.0f, 30.0f), 0.16f), 1.0f));

  /* 弯曲土路：相邻采样点拼四边形（2 三角 / 段） */
  for (int i = 0; i < 7; i++) {
    float y0 = AT_PATH[i][0], y1 = AT_PATH[i + 1][0];
    float xl0 = AT_PATH[i][1] - AT_PATH[i][2], xr0 = AT_PATH[i][1] + AT_PATH[i][2];
    float xl1 = AT_PATH[i + 1][1] - AT_PATH[i + 1][2], xr1 = AT_PATH[i + 1][1] + AT_PATH[i + 1][2];
    if (xl0 < -24.0f) xl0 = -24.0f;
    if (xl1 < -24.0f) xl1 = -24.0f;
    if (xr0 > 504.0f) xr0 = 504.0f;
    if (xr1 > 504.0f) xr1 = 504.0f;
    float t = (y0 - 330.0f) / 150.0f;
    at_col_t pc = at_cmix(at_col(216.0f, 185.0f, 136.0f), at_col(148.0f, 116.0f, 82.0f), t);
    uint16_t c = at_c(v, pc, 1.0f);
    at_tri_d(v, xl0 + nx, y0 + ny, xr0 + nx, y0 + ny, xr1 + nx, y1 + ny, c);
    at_tri_d(v, xl0 + nx, y0 + ny, xr1 + nx, y1 + ny, xl1 + nx, y1 + ny, c);
  }
  /* 路面石子 / 土斑 */
  for (int i = 0; i < 5; i++) {
    uint32_t id = 710u + (uint32_t)i * 5u;
    float y = 350.0f + at_h01(id, 1u) * 118.0f;
    float x = at_path_cx(y) + (at_h01(id, 2u) * 2.0f - 1.0f) * at_path_halfw(y) * 0.62f;
    float rr = 1.0f + at_h01(id, 3u) * 2.2f;
    at_ell_d(v, x, y, rr * 1.5f, rr * 0.62f,
             at_c(v, at_h01(id, 4u) < 0.5f ? at_col(188.0f, 164.0f, 122.0f) : at_col(230.0f, 204.0f, 162.0f), 0.9f));
  }

  /* 草叶：近大远小、颜色交错（每簇 2 笔） */
  static const unsigned char gc[6][3] = {
    { 142, 136, 64 }, { 176, 156, 82 }, { 108, 114, 56 },
    { 206, 180, 96 }, { 84, 98, 48 }, { 158, 130, 68 }
  };
  for (int i = 0; i < 20; i++) {
    uint32_t id = 530u + (uint32_t)i * 7u;
    float x = -10.0f + at_h01(id, 1u) * 498.0f;
    float ty = at_h01(id, 2u);
    float y = 330.0f + ty * ty * 0.85f * 136.0f;
    if (fabsf(x - at_path_cx(y)) < at_path_halfw(y) * 0.85f) x += 60.0f;
    if (x > 492.0f) x -= 60.0f;
    float kk = at_clampf((y - 322.0f) / 158.0f, 0.04f, 1.1f);
    float len = (2.4f + at_h01(id, 3u) * 5.0f) * (0.45f + kk * 1.4f);
    float lean = (at_h01(id, 4u) - 0.5f) * 1.1f;
    int ci = (int)(at_h01(id, 5u) * 6.0f) % 6;
    uint16_t c = at_c(v, at_col(gc[ci][0], gc[ci][1], gc[ci][2]), 0.9f);
    float bx = x + nx * 0.4f;
    at_ln_d(v, bx, y, bx + lean * len, y - len, c);
    at_ln_d(v, bx + 0.8f, y, bx + 0.8f + lean * len * 0.55f + len * 0.25f, y - len * 0.72f, c);
  }

  /* 前景底边高草（暗金 / 深橄榄，随风轻摆） */
  for (int i = 0; i < 14; i++) {
    uint32_t id = 670u + (uint32_t)i * 5u;
    float x = -6.0f + at_h01(id, 1u) * 492.0f;
    float y = 476.0f + at_h01(id, 2u) * 10.0f;
    float len = 9.0f + at_h01(id, 3u) * 15.0f;
    float lean = (at_h01(id, 4u) - 0.5f) * 1.0f + v.swayShift * 0.012f;
    bool lit = at_h01(id, 5u) > 0.55f;
    at_col_t gc2 = lit ? at_col(190.0f, 160.0f, 84.0f) : at_col(70.0f, 84.0f, 42.0f);
    float gx = x + nx - v.roll * 2.5f;
    at_ln_d(v, gx, y + ny, gx + lean * len * 0.7f, y - len + ny, at_c(v, gc2, 1.0f));
    at_ln_d(v, gx + 2.0f, y + ny, gx + 2.0f + lean * len * 0.45f + 2.5f, y - len * 0.72f + ny,
            at_c(v, gc2, 0.85f));
  }

  /* 几朵小野花 / 亮点 */
  for (int i = 0; i < 6; i++) {
    uint32_t id = 770u + (uint32_t)i * 3u;
    float x = 30.0f + at_h01(id, 1u) * 420.0f;
    float y = 360.0f + at_h01(id, 2u) * 94.0f;
    at_ell_d(v, x + nx, y + ny, 1.8f, 1.3f,
             at_c(v, at_col(248.0f, 228.0f, 164.0f), 0.85f));
  }

  (void)k;
}

/* 飞鸟：3 只小 V 形，缓慢横移 */
static void at_draw_birds(const at_view_t &v) {
  uint16_t c = at_c(v, at_col(76.0f, 60.0f, 46.0f), 0.9f);
  for (int i = 0; i < 3; i++) {
    float bx = 170.0f + at_wrap(v.time * 5.5f + (float)i * 47.0f, 300.0f);
    float by = 88.0f + (float)i * 13.0f + sinf(v.time * 0.22f + (float)i * 1.7f) * 5.0f;
    float flap = sinf(v.time * 5.4f + (float)i * 1.9f);
    float w = 3.6f + (float)i * 0.9f;
    float yy = by + flap * 1.6f;
    at_ln_d(v, bx - w, yy + flap * 1.2f, bx, by, c);
    at_ln_d(v, bx, by, bx + w, yy + flap * 1.2f, c);
  }
}

/* 漂浮光尘（14 颗；每颗 1 圆点 + 少量柔光） */
static void at_draw_motes(const at_view_t &v) {
  for (int i = 0; i < 14; i++) {
    uint32_t id = 930u + (uint32_t)i * 11u;
    float bx = 24.0f + at_h01(id, 1u) * 432.0f;
    float by = 104.0f + at_h01(id, 2u) * 300.0f;
    float ph = at_h01(id, 3u) * AT_TAU;
    float x = bx + sinf(v.time * 0.17f + ph * 0.7f) * 16.0f;
    float y = by + cosf(v.time * 0.13f + ph) * 10.0f + sinf(v.time * 0.21f + ph * 2.0f) * 4.0f;
    float tw = 0.5f + 0.5f * sinf(v.time * (0.55f + at_h01(id, 5u) * 0.9f) + ph * 3.0f);
    float r = 0.8f + at_h01(id, 7u) * at_h01(id, 7u) * 1.8f;
    if (at_h01(id, 8u) > 0.68f) {
      at_cir_d(v, x, y, r * 3.6f, at_c(v, at_col(255.0f, 230.0f, 170.0f), 0.10f + 0.14f * tw));
    }
    at_cir_d(v, x, y, r, at_c(v, at_col(255.0f, 238.0f, 198.0f), 0.35f + 0.55f * tw));
  }
}

/* ------------------------------------------------------------------ */
/* 树种常量表：叶簇 / 枝干 / 细枝 / 木色 / 叶色                          */
/* ------------------------------------------------------------------ */

typedef struct { float x, y, r; int n; } at_tip_t;
typedef struct { float x0, y0, cx1, cy1, cx2, cy2, x1, y1, w0, w1; } at_limb_t;
typedef struct { float x0, y0, x1, y1; } at_twig_t;
typedef struct { at_col_t shade, mid, lit, hi, dark, light; } at_wpal_t;

/* 木色（与 JS AT_WOOD_PAL 一致）：0 枫 / 1 银杏 / 2 梧桐 / 3 白桦 */
static const at_wpal_t AT_WPAL[4] = {
  { { 48.0f, 30.0f, 22.0f }, { 92.0f, 58.0f, 40.0f }, { 142.0f, 98.0f, 66.0f },
    { 200.0f, 150.0f, 98.0f }, { 26.0f, 16.0f, 11.0f }, { 182.0f, 134.0f, 90.0f } },
  { { 40.0f, 31.0f, 25.0f }, { 80.0f, 62.0f, 47.0f }, { 124.0f, 100.0f, 76.0f },
    { 178.0f, 148.0f, 112.0f }, { 23.0f, 17.0f, 13.0f }, { 156.0f, 132.0f, 104.0f } },
  { { 128.0f, 116.0f, 92.0f }, { 178.0f, 164.0f, 134.0f }, { 218.0f, 204.0f, 172.0f },
    { 246.0f, 233.0f, 202.0f }, { 82.0f, 70.0f, 50.0f }, { 238.0f, 224.0f, 194.0f } },
  { { 120.0f, 118.0f, 108.0f }, { 196.0f, 194.0f, 178.0f }, { 236.0f, 231.0f, 214.0f },
    { 255.0f, 247.0f, 229.0f }, { 40.0f, 36.0f, 31.0f }, { 255.0f, 250.0f, 238.0f } }
};

/* 叶色： [树种][色系 0..2][0 深 / 1 中 / 2 亮 / 3 叶脉][RGB]（与 JS AT_LEAF_COLORS 一致） */
static const unsigned char AT_LEAF_RGB[4][3][4][3] = {
  { /* 0 枫：绯红 / 朱橙 / 琥珀金 */
    { { 76, 12, 24 }, { 152, 24, 30 }, { 226, 58, 32 }, { 255, 178, 112 } },
    { { 104, 28, 16 }, { 216, 58, 26 }, { 255, 128, 38 }, { 255, 214, 144 } },
    { { 130, 74, 12 }, { 238, 148, 30 }, { 255, 214, 86 }, { 255, 244, 190 } } },
  { /* 1 银杏：金 / 柠檬 / 橙金 */
    { { 164, 100, 14 }, { 238, 176, 34 }, { 255, 226, 94 }, { 255, 244, 190 } },
    { { 176, 134, 22 }, { 250, 206, 60 }, { 255, 242, 148 }, { 255, 250, 210 } },
    { { 150, 82, 14 }, { 228, 136, 24 }, { 255, 188, 62 }, { 255, 232, 160 } } },
  { /* 2 梧桐：橄榄黄 / 金棕 / 古铜 */
    { { 82, 78, 24 }, { 146, 138, 46 }, { 208, 186, 86 }, { 246, 230, 170 } },
    { { 116, 80, 22 }, { 204, 154, 50 }, { 246, 206, 100 }, { 250, 234, 170 } },
    { { 82, 42, 18 }, { 156, 86, 36 }, { 208, 136, 60 }, { 246, 216, 160 } } },
  { /* 3 白桦：柠檬金 / 橙 / 暖浅金 */
    { { 134, 94, 16 }, { 232, 178, 40 }, { 255, 222, 90 }, { 255, 244, 180 } },
    { { 132, 62, 12 }, { 226, 122, 28 }, { 255, 174, 56 }, { 255, 226, 150 } },
    { { 150, 112, 26 }, { 242, 200, 68 }, { 255, 236, 128 }, { 255, 248, 196 } } }
};

static const float AT_LEAF_BASE[4] = { 14.5f, 13.2f, 18.2f, 11.2f };   /* 树冠叶片基础尺寸 */
static const float AT_FALL_SIZE[4] = { 15.5f, 14.2f, 19.2f, 12.0f };   /* 飘落叶基础尺寸 */
static const float AT_GROUND_SIZE[4] = { 12.6f, 11.4f, 15.8f, 10.0f }; /* 地面落叶基础尺寸 */
static const float AT_LITTER_N[4] = { 185.0f, 180.0f, 155.0f, 220.0f };

static at_col_t at_leaf_col(int sp, int fam, int lvl) {
  if (sp < 0) sp = 0;
  if (sp > 3) sp = 3;
  fam %= 3;
  if (fam < 0) fam += 3;
  const unsigned char *d = AT_LEAF_RGB[sp][fam][0];
  const unsigned char *m = AT_LEAF_RGB[sp][fam][1];
  const unsigned char *b = AT_LEAF_RGB[sp][fam][2];
  const unsigned char *v = AT_LEAF_RGB[sp][fam][3];
  at_col_t cd = at_col(d[0], d[1], d[2]);
  at_col_t cm = at_col(m[0], m[1], m[2]);
  at_col_t cb = at_col(b[0], b[1], b[2]);
  at_col_t cv = at_col(v[0], v[1], v[2]);
  if (lvl <= 0) return at_cmix(cd, cm, 0.42f);
  if (lvl == 1) return cm;
  if (lvl == 2) return at_cmix(cm, cb, 0.85f);
  return at_cmix(cb, cv, 0.32f);
}

/* 色系分布（让每个树种的观感更像 JS 主色：枫偏红、银杏偏金、梧桐橄榄古铜、白桦金橙） */
static int at_pick_fam(int sp, float h) {
  if (sp == 0) return h < 0.46f ? 0 : (h < 0.80f ? 1 : 2);
  if (sp == 1) return h < 0.42f ? 0 : (h < 0.76f ? 1 : 2);
  if (sp == 2) return h < 0.36f ? 0 : (h < 0.66f ? 1 : 2);
  return h < 0.46f ? 0 : (h < 0.72f ? 1 : 2);
}

/* ---- 0 枫树：宽展花瓶形树冠 ---- */
static const at_tip_t AT_MAPLE_TIPS[] = {
  { -124.0f, -236.0f, 43.0f, 6 }, { -52.0f, -290.0f, 44.0f, 6 }, { 30.0f, -304.0f, 45.0f, 6 },
  { 108.0f, -280.0f, 45.0f, 6 }, { 148.0f, -224.0f, 43.0f, 6 }, { -18.0f, -238.0f, 43.0f, 6 },
  { 70.0f, -238.0f, 43.0f, 6 }, { -106.0f, -198.0f, 42.0f, 6 }, { -144.0f, -178.0f, 36.0f, 5 },
  { 140.0f, -174.0f, 37.0f, 5 }, { -76.0f, -248.0f, 42.0f, 6 }, { -12.0f, -282.0f, 42.0f, 6 },
  { 56.0f, -290.0f, 40.0f, 6 }, { 106.0f, -240.0f, 42.0f, 6 }, { 20.0f, -208.0f, 39.0f, 5 },
  { -46.0f, -194.0f, 37.0f, 5 }, { 158.0f, -212.0f, 32.0f, 4 }, { -158.0f, -208.0f, 30.0f, 4 },
  { 0.0f, -256.0f, 40.0f, 5 }
};
static const at_limb_t AT_MAPLE_TRUNK = {
  -2.0f, 6.0f, -6.0f, -38.0f, 2.0f, -95.0f, 0.0f, -144.0f, 22.0f, 11.5f
};
static const at_limb_t AT_MAPLE_LIMBS[] = {
  { -3.0f, -112.0f, -26.0f, -152.0f, -72.0f, -178.0f, -122.0f, -204.0f, 8.2f, 2.1f },
  { 0.0f, -114.0f, 30.0f, -150.0f, 78.0f, -177.0f, 130.0f, -196.0f, 8.2f, 2.1f },
  { -1.0f, -130.0f, -14.0f, -196.0f, -40.0f, -252.0f, -72.0f, -292.0f, 7.6f, 2.0f },
  { 2.0f, -134.0f, 20.0f, -200.0f, 44.0f, -252.0f, 74.0f, -288.0f, 7.6f, 2.0f },
  { -1.0f, -136.0f, -12.0f, -190.0f, -12.0f, -262.0f, -16.0f, -314.0f, 7.2f, 1.8f },
  { 2.0f, -122.0f, 32.0f, -162.0f, 72.0f, -202.0f, 114.0f, -232.0f, 6.6f, 1.8f },
  { -3.0f, -120.0f, -30.0f, -148.0f, -72.0f, -176.0f, -112.0f, -180.0f, 6.6f, 1.8f }
};
static const at_twig_t AT_MAPLE_TWIGS[] = {
  { -122.0f, -204.0f, -136.0f, -226.0f }, { -122.0f, -204.0f, -104.0f, -232.0f },
  { 130.0f, -196.0f, 148.0f, -212.0f }, { 130.0f, -196.0f, 138.0f, -176.0f },
  { -72.0f, -292.0f, -84.0f, -308.0f }, { 74.0f, -288.0f, 86.0f, -304.0f },
  { -16.0f, -314.0f, -28.0f, -326.0f }, { -16.0f, -314.0f, 4.0f, -322.0f },
  { 114.0f, -232.0f, 132.0f, -244.0f }, { -112.0f, -180.0f, -134.0f, -192.0f }
};

/* ---- 1 银杏：挺拔卵形 / 柱形树冠 ---- */
static const at_tip_t AT_GINKGO_TIPS[] = {
  { -54.0f, -192.0f, 39.0f, 5 }, { 58.0f, -204.0f, 39.0f, 5 }, { -68.0f, -250.0f, 42.0f, 5 },
  { 66.0f, -262.0f, 42.0f, 5 }, { -36.0f, -300.0f, 39.0f, 5 }, { 38.0f, -310.0f, 39.0f, 5 },
  { 0.0f, -324.0f, 34.0f, 4 }, { -4.0f, -230.0f, 40.0f, 5 }, { 8.0f, -276.0f, 40.0f, 5 },
  { -72.0f, -172.0f, 32.0f, 4 }, { 74.0f, -186.0f, 34.0f, 4 }, { -82.0f, -222.0f, 37.0f, 4 },
  { 82.0f, -236.0f, 37.0f, 4 }, { -58.0f, -276.0f, 38.0f, 5 }, { 56.0f, -292.0f, 38.0f, 5 },
  { -18.0f, -318.0f, 34.0f, 4 }, { 24.0f, -332.0f, 32.0f, 4 }, { -2.0f, -200.0f, 35.0f, 4 },
  { 30.0f, -248.0f, 35.0f, 4 }, { -32.0f, -266.0f, 35.0f, 4 }, { 62.0f, -310.0f, 32.0f, 4 },
  { -32.0f, -170.0f, 28.0f, 3 }, { 36.0f, -176.0f, 29.0f, 3 }, { -42.0f, -222.0f, 34.0f, 4 },
  { 44.0f, -226.0f, 34.0f, 4 }
};
static const at_limb_t AT_GINKGO_TRUNK = {
  0.0f, 6.0f, 6.0f, -70.0f, -8.0f, -190.0f, -2.0f, -336.0f, 20.0f, 1.3f
};
static const at_limb_t AT_GINKGO_LIMBS[] = {
  { -1.0f, -112.0f, -26.0f, -130.0f, -52.0f, -148.0f, -74.0f, -178.0f, 6.6f, 1.8f },
  { 1.0f, -122.0f, 28.0f, -142.0f, 52.0f, -162.0f, 72.0f, -194.0f, 6.6f, 1.8f },
  { 0.0f, -150.0f, -28.0f, -170.0f, -54.0f, -194.0f, -82.0f, -226.0f, 6.0f, 1.7f },
  { 1.0f, -164.0f, 28.0f, -186.0f, 56.0f, -208.0f, 80.0f, -242.0f, 6.0f, 1.7f },
  { 0.0f, -192.0f, -20.0f, -222.0f, -42.0f, -252.0f, -64.0f, -282.0f, 5.4f, 1.5f },
  { 1.0f, -208.0f, 22.0f, -236.0f, 42.0f, -266.0f, 62.0f, -296.0f, 5.4f, 1.5f },
  { -1.0f, -240.0f, -12.0f, -266.0f, -26.0f, -292.0f, -40.0f, -316.0f, 4.6f, 1.2f },
  { 0.0f, -246.0f, 12.0f, -272.0f, 24.0f, -298.0f, 36.0f, -324.0f, 4.6f, 1.2f }
};
static const at_twig_t AT_GINKGO_TWIGS[] = {
  { -74.0f, -178.0f, -86.0f, -196.0f }, { 72.0f, -194.0f, 88.0f, -210.0f },
  { -82.0f, -226.0f, -96.0f, -236.0f }, { 80.0f, -242.0f, 94.0f, -254.0f },
  { -64.0f, -282.0f, -76.0f, -296.0f }, { 62.0f, -296.0f, 74.0f, -310.0f },
  { -2.0f, -336.0f, -6.0f, -344.0f }, { 36.0f, -324.0f, 42.0f, -338.0f }
};

/* ---- 2 梧桐：最宽伞形树冠 / 粗壮主干 / 球果 ---- */
static const at_tip_t AT_PLANE_TIPS[] = {
  { -146.0f, -220.0f, 50.0f, 4 }, { -88.0f, -258.0f, 46.0f, 4 }, { -24.0f, -286.0f, 47.0f, 4 },
  { 46.0f, -288.0f, 47.0f, 4 }, { 112.0f, -266.0f, 47.0f, 4 }, { 160.0f, -222.0f, 47.0f, 4 },
  { -162.0f, -184.0f, 38.0f, 3 }, { 168.0f, -186.0f, 38.0f, 3 }, { -48.0f, -216.0f, 43.0f, 3 },
  { 30.0f, -224.0f, 43.0f, 3 }, { 92.0f, -214.0f, 41.0f, 3 }, { -120.0f, -180.0f, 40.0f, 3 },
  { 128.0f, -180.0f, 39.0f, 3 }, { -108.0f, -248.0f, 45.0f, 4 }, { -38.0f, -262.0f, 45.0f, 4 },
  { 22.0f, -256.0f, 43.0f, 4 }, { 80.0f, -252.0f, 44.0f, 4 }, { 138.0f, -208.0f, 42.0f, 3 },
  { -146.0f, -198.0f, 40.0f, 3 }, { 0.0f, -302.0f, 39.0f, 3 }, { -66.0f, -292.0f, 37.0f, 3 },
  { 94.0f, -290.0f, 37.0f, 3 }, { -18.0f, -198.0f, 37.0f, 2 }, { 56.0f, -206.0f, 36.0f, 2 },
  { 150.0f, -254.0f, 35.0f, 2 }, { -160.0f, -236.0f, 35.0f, 2 }, { -8.0f, -232.0f, 40.0f, 3 }
};
static const at_limb_t AT_PLANE_TRUNK = {
  0.0f, 7.0f, -3.0f, -36.0f, 2.0f, -70.0f, 0.0f, -104.0f, 31.0f, 17.0f
};
static const at_limb_t AT_PLANE_LIMBS[] = {
  { -2.0f, -86.0f, -40.0f, -128.0f, -100.0f, -166.0f, -156.0f, -206.0f, 15.0f, 4.2f },
  { 2.0f, -88.0f, 44.0f, -130.0f, 104.0f, -168.0f, 164.0f, -208.0f, 15.0f, 4.2f },
  { -3.0f, -96.0f, -22.0f, -166.0f, -46.0f, -232.0f, -76.0f, -286.0f, 12.0f, 3.0f },
  { 3.0f, -98.0f, 22.0f, -166.0f, 50.0f, -236.0f, 82.0f, -288.0f, 12.0f, 3.0f },
  { 0.0f, -100.0f, -6.0f, -170.0f, 2.0f, -246.0f, 4.0f, -310.0f, 13.0f, 2.8f },
  { -3.0f, -90.0f, -34.0f, -120.0f, -76.0f, -150.0f, -124.0f, -174.0f, 10.0f, 2.6f },
  { 3.0f, -92.0f, 36.0f, -120.0f, 80.0f, -150.0f, 128.0f, -178.0f, 10.0f, 2.6f }
};
static const at_twig_t AT_PLANE_TWIGS[] = {
  { -156.0f, -206.0f, -166.0f, -228.0f }, { 164.0f, -208.0f, 178.0f, -228.0f },
  { -124.0f, -174.0f, -142.0f, -184.0f }, { 128.0f, -178.0f, 148.0f, -188.0f },
  { -76.0f, -286.0f, -88.0f, -304.0f }, { 82.0f, -288.0f, 92.0f, -306.0f },
  { 4.0f, -310.0f, -4.0f, -326.0f }, { -78.0f, -232.0f, -92.0f, -246.0f }
};
/* 梧桐果：x, y, r, seed（局部坐标，与 JS AT_PLANE_FRUITS 一致） */
static const float AT_PLANE_FRUITS[3][4] = {
  { 108.0f, -214.0f, 8.2f, 11.0f }, { 122.0f, -196.0f, 6.4f, 23.0f }, { -118.0f, -224.0f, 7.4f, 37.0f }
};
static const unsigned char AT_PLANE_MOTTLE[9][3] = {
  { 214, 203, 176 }, { 188, 178, 150 }, { 160, 148, 118 }, { 130, 116, 90 }, { 104, 92, 70 },
  { 228, 216, 190 }, { 148, 138, 108 }, { 172, 152, 116 }, { 118, 110, 86 }
};

/* ---- 3 白桦：银白主干 + 细副干 / 小菱形金叶 ---- */
static const at_tip_t AT_BIRCH_TIPS[] = {
  { -56.0f, -222.0f, 31.0f, 4 }, { 58.0f, -242.0f, 31.0f, 4 }, { -48.0f, -278.0f, 30.0f, 4 },
  { 40.0f, -294.0f, 30.0f, 4 }, { -8.0f, -318.0f, 27.0f, 4 }, { 2.0f, -252.0f, 30.0f, 4 },
  { 80.0f, -200.0f, 25.0f, 3 }, { 62.0f, -268.0f, 27.0f, 4 }, { -16.0f, -194.0f, 26.0f, 3 },
  { 26.0f, -220.0f, 25.0f, 3 }, { -76.0f, -196.0f, 26.0f, 3 }, { -40.0f, -252.0f, 27.0f, 4 },
  { -22.0f, -300.0f, 25.0f, 3 }, { 20.0f, -324.0f, 25.0f, 3 }, { 50.0f, -312.0f, 25.0f, 3 },
  { 74.0f, -264.0f, 25.0f, 3 }, { 38.0f, -238.0f, 26.0f, 3 }, { -12.0f, -232.0f, 26.0f, 3 },
  { 94.0f, -238.0f, 23.0f, 3 }, { 72.0f, -180.0f, 23.0f, 3 }, { 28.0f, -188.0f, 23.0f, 3 },
  { -58.0f, -198.0f, 23.0f, 3 }, { -30.0f, -178.0f, 22.0f, 3 }, { 8.0f, -280.0f, 26.0f, 3 },
  { 106.0f, -212.0f, 21.0f, 2 }, { -68.0f, -236.0f, 25.0f, 3 }, { 52.0f, -278.0f, 25.0f, 3 }
};
static const at_limb_t AT_BIRCH_TRUNK = {
  0.0f, 6.0f, 6.0f, -80.0f, -6.0f, -220.0f, -8.0f, -342.0f, 12.2f, 1.3f
};
static const at_limb_t AT_BIRCH_TRUNK2 = {
  20.0f, 6.0f, 30.0f, -70.0f, 50.0f, -170.0f, 64.0f, -258.0f, 5.4f, 0.85f
};
static const at_limb_t AT_BIRCH_LIMBS[] = {
  { -2.0f, -126.0f, -22.0f, -150.0f, -44.0f, -176.0f, -70.0f, -200.0f, 3.8f, 1.0f },
  { 4.0f, -140.0f, 24.0f, -160.0f, 48.0f, -186.0f, 74.0f, -214.0f, 3.8f, 1.0f },
  { -5.0f, -180.0f, -24.0f, -204.0f, -48.0f, -232.0f, -72.0f, -256.0f, 3.4f, 0.9f },
  { -1.0f, -200.0f, 18.0f, -224.0f, 38.0f, -252.0f, 58.0f, -278.0f, 3.2f, 0.9f },
  { -8.0f, -236.0f, -20.0f, -258.0f, -32.0f, -280.0f, -46.0f, -300.0f, 2.8f, 0.8f },
  { -8.0f, -256.0f, 4.0f, -278.0f, 16.0f, -300.0f, 30.0f, -316.0f, 2.6f, 0.8f },
  { 36.0f, -108.0f, 52.0f, -132.0f, 72.0f, -156.0f, 88.0f, -184.0f, 2.2f, 0.6f },
  { 48.0f, -162.0f, 64.0f, -186.0f, 80.0f, -212.0f, 96.0f, -240.0f, 2.0f, 0.6f },
  { 54.0f, -206.0f, 66.0f, -232.0f, 78.0f, -254.0f, 92.0f, -270.0f, 1.8f, 0.55f }
};
static const at_twig_t AT_BIRCH_TWIGS[] = {
  { -70.0f, -200.0f, -82.0f, -216.0f }, { 74.0f, -214.0f, 86.0f, -228.0f },
  { -72.0f, -256.0f, -82.0f, -268.0f }, { 58.0f, -278.0f, 68.0f, -290.0f },
  { -46.0f, -300.0f, -54.0f, -310.0f }, { 30.0f, -316.0f, 38.0f, -326.0f },
  { 88.0f, -184.0f, 98.0f, -196.0f }, { 96.0f, -240.0f, 104.0f, -252.0f }
};

static const at_tip_t *at_tips_of(int sp) {
  return sp == 0 ? AT_MAPLE_TIPS : (sp == 1 ? AT_GINKGO_TIPS : (sp == 2 ? AT_PLANE_TIPS : AT_BIRCH_TIPS));
}
static int at_tips_n(int sp) {
  if (sp == 0) return (int)(sizeof(AT_MAPLE_TIPS) / sizeof(AT_MAPLE_TIPS[0]));
  if (sp == 1) return (int)(sizeof(AT_GINKGO_TIPS) / sizeof(AT_GINKGO_TIPS[0]));
  if (sp == 2) return (int)(sizeof(AT_PLANE_TIPS) / sizeof(AT_PLANE_TIPS[0]));
  return (int)(sizeof(AT_BIRCH_TIPS) / sizeof(AT_BIRCH_TIPS[0]));
}

/* ------------------------------------------------------------------ */
/* 树体坐标变换（scale → 绕树根旋转 lean）                               */
/* ------------------------------------------------------------------ */

static inline void at_tree_tf(const at_view_t &v, float lx, float ly, float &dx, float &dy) {
  float sx = lx * v.ts, sy = ly * v.ts;
  dx = AT_BASE_X + v.leanCs * sx - v.leanSn * sy;
  dy = AT_BASE_Y + v.leanSn * sx + v.leanCs * sy;
}

static inline void at_bez(const at_limb_t &L, float t, float &x, float &y) {
  float u = 1.0f - t;
  float a = u * u * u, b = 3.0f * u * u * t, c = 3.0f * u * t * t, d = t * t * t;
  x = a * L.x0 + b * L.cx1 + c * L.cx2 + d * L.x1;
  y = a * L.y0 + b * L.cy1 + c * L.cy2 + d * L.y1;
}

static inline void at_bez_tan(const at_limb_t &L, float t, float &x, float &y) {
  float u = 1.0f - t;
  float a = 3.0f * u * u, b = 6.0f * u * t, c = 3.0f * t * t;
  x = a * (L.cx1 - L.x0) + b * (L.cx2 - L.cx1) + c * (L.x1 - L.cx2);
  y = a * (L.cy1 - L.y0) + b * (L.cy2 - L.cy1) + c * (L.y1 - L.cy2);
}

static inline float at_limb_hw(const at_limb_t &L, float t, float taper) {
  float v = L.w1 + (L.w0 - L.w1) * powf(1.0f - t, taper);
  return v < 0.35f ? 0.35f : v;
}

/* 在枝干局部坐标里取 t 处、法向偏移 off（单位=半宽）的点，再映射到设计坐标 */
static void at_limb_point(const at_view_t &v, const at_limb_t &L, float taper, float t,
                          float off, float &dx, float &dy) {
  float x, y, tx, ty;
  at_bez(L, t, x, y);
  at_bez_tan(L, t, tx, ty);
  float l = sqrtf(tx * tx + ty * ty);
  if (l < 1.0e-4f) l = 1.0f;
  float w = at_limb_hw(L, t, taper) * off;
  float lx = x - ty / l * w, ly = y + tx / l * w;
  at_tree_tf(v, lx, ly, dx, dy);
}

/* 一根枝干：每段 = 2 个填充三角（+ 受光边 / 暗边线） */
static void at_limb_draw(const at_view_t &v, const at_limb_t &L, float taper, int segs,
                         at_col_t mid, at_col_t shade, at_col_t hi, int hl) {
  uint16_t cmid = at_c(v, mid, 1.0f);
  uint16_t csh = at_c(v, shade, 0.92f);
  uint16_t chi = at_c(v, hi, 0.92f);
  for (int s = 0; s < segs; s++) {
    float t0 = (float)s / (float)segs, t1 = (float)(s + 1) / (float)segs;
    float lx0, ly0, lx1, ly1;
    at_bez(L, t0, lx0, ly0);
    at_bez(L, t1, lx1, ly1);
    float w0 = at_limb_hw(L, t0, taper) * v.ts;
    float w1 = at_limb_hw(L, t1, taper) * v.ts;
    if (w0 < 0.55f) w0 = 0.55f;
    if (w1 < 0.55f) w1 = 0.55f;
    float ax, ay, bx, by;
    at_tree_tf(v, lx0, ly0, ax, ay);
    at_tree_tf(v, lx1, ly1, bx, by);
    float dx = bx - ax, dy = by - ay;
    float len = sqrtf(dx * dx + dy * dy);
    if (len < 0.3f) continue;
    float nx = -dy / len, ny = dx / len;
    at_tri_d(v, ax + nx * w0, ay + ny * w0, ax - nx * w0, ay - ny * w0,
             bx - nx * w1, by - ny * w1, cmid);
    at_tri_d(v, ax + nx * w0, ay + ny * w0, bx - nx * w1, by - ny * w1,
             bx + nx * w1, by + ny * w1, cmid);
    if (hl) {
      float sgn = (nx * 0.7f - ny * 0.7f) >= 0.0f ? 1.0f : -1.0f;
      at_ln_d(v, ax + nx * sgn * w0 * 0.60f, ay + ny * sgn * w0 * 0.60f,
              bx + nx * sgn * w1 * 0.60f, by + ny * sgn * w1 * 0.60f, chi);
      at_ln_d(v, ax - nx * sgn * w0 * 0.80f, ay - ny * sgn * w0 * 0.80f,
              bx - nx * sgn * w1 * 0.80f, by - ny * sgn * w1 * 0.80f, csh);
    }
  }
}

static void at_bark_stroke(const at_view_t &v, const at_limb_t &L, float taper,
                           float t0, float t1, float o0, float o1, uint16_t c) {
  float ax, ay, bx, by;
  at_limb_point(v, L, taper, t0, o0, ax, ay);
  at_limb_point(v, L, taper, t1, o1, bx, by);
  at_ln_d(v, ax, ay, bx, by, c);
}

/* ------------------------------------------------------------------ */
/* 木层：四种树各画各的干 / 枝 / 皮 / 细枝                               */
/* ------------------------------------------------------------------ */

static void at_root_blobs(const at_view_t &v, int sp) {
  at_wpal_t wp = AT_WPAL[sp];
  float spread = sp == 2 ? 34.0f : (sp == 3 ? 16.0f : 25.0f);
  float rx = spread * v.ts;
  at_col_t c0 = at_cmix(wp.mid, wp.shade, 0.45f);
  at_col_t c1 = at_cmix(wp.mid, wp.lit, 0.25f);
  at_ell_d(v, AT_BASE_X - rx * 0.72f, AT_BASE_Y + 2.0f * v.ts, rx * 0.62f, 5.0f * v.ts, at_c(v, c0, 1.0f));
  at_ell_d(v, AT_BASE_X + rx * 0.68f, AT_BASE_Y + 2.0f * v.ts, rx * 0.58f, 4.6f * v.ts, at_c(v, c1, 1.0f));
  at_ell_d(v, AT_BASE_X + rx * 0.05f, AT_BASE_Y + 4.4f * v.ts, rx * 0.92f, 5.6f * v.ts, at_c(v, c0, 1.0f));
}

static void at_draw_wood(const at_view_t &v, int sp) {
  at_wpal_t wp = AT_WPAL[sp];
  at_root_blobs(v, sp);

  if (sp == 0) {
    /* 枫树：7 主枝（先画），主干（后画盖住接缝），再树皮 / 细枝 */
    const int nl = (int)(sizeof(AT_MAPLE_LIMBS) / sizeof(AT_MAPLE_LIMBS[0]));
    for (int i = 0; i < nl; i++) {
      int segs = AT_MAPLE_LIMBS[i].w0 >= 6.0f ? 3 : 2;
      at_limb_draw(v, AT_MAPLE_LIMBS[i], 1.45f, segs, wp.mid, wp.shade, wp.hi, 1);
    }
    at_limb_draw(v, AT_MAPLE_TRUNK, 1.9f, 5, wp.mid, wp.shade, wp.hi, 1);
    for (int i = 0; i < 10; i++) {
      uint32_t id = 71u + (uint32_t)i * 11u;
      float t0 = 0.06f + at_h01(id, 1u) * 0.78f;
      float t1 = t0 + 0.05f + at_h01(id, 2u) * 0.16f;
      float o0 = (at_h01(id, 3u) * 2.0f - 1.0f) * 0.7f;
      float o1 = o0 + (at_h01(id, 4u) * 2.0f - 1.0f) * 0.16f;
      at_col_t bc = at_h01(id, 5u) < 0.2f ? at_cmix(wp.light, wp.mid, 0.4f) : at_cmix(wp.dark, wp.shade, 0.4f);
      at_bark_stroke(v, AT_MAPLE_TRUNK, 1.9f, t0, t1, o0, o1, at_c(v, bc, 1.0f));
    }
    uint16_t tc = at_c(v, at_cmix(wp.mid, wp.shade, 0.28f), 1.0f);
    for (int i = 0; i < (int)(sizeof(AT_MAPLE_TWIGS) / sizeof(AT_MAPLE_TWIGS[0])); i++) {
      float ax, ay, bx, by;
      at_tree_tf(v, AT_MAPLE_TWIGS[i].x0, AT_MAPLE_TWIGS[i].y0, ax, ay);
      at_tree_tf(v, AT_MAPLE_TWIGS[i].x1, AT_MAPLE_TWIGS[i].y1, bx, by);
      at_ln_d(v, ax, ay, bx, by, tc);
    }
  } else if (sp == 1) {
    const int nl = (int)(sizeof(AT_GINKGO_LIMBS) / sizeof(AT_GINKGO_LIMBS[0]));
    for (int i = 0; i < nl; i++) {
      at_limb_draw(v, AT_GINKGO_LIMBS[i], 1.45f, 3, wp.mid, wp.shade, wp.hi, 1);
    }
    at_limb_draw(v, AT_GINKGO_TRUNK, 1.65f, 5, wp.mid, wp.shade, wp.hi, 1);
    for (int i = 0; i < 12; i++) {
      uint32_t id = 131u + (uint32_t)i * 11u;
      float t0 = 0.04f + at_h01(id, 1u) * 0.76f;
      float t1 = t0 + 0.07f + at_h01(id, 2u) * 0.14f;
      float o0 = (at_h01(id, 3u) * 2.0f - 1.0f) * 0.64f;
      float o1 = o0 + (at_h01(id, 4u) * 2.0f - 1.0f) * 0.12f;
      at_bark_stroke(v, AT_GINKGO_TRUNK, 1.65f, t0, t1, o0, o1,
                     at_c(v, at_cmix(wp.dark, wp.shade, 0.35f), 1.0f));
    }
    uint16_t tc = at_c(v, at_cmix(wp.mid, wp.shade, 0.28f), 1.0f);
    for (int i = 0; i < (int)(sizeof(AT_GINKGO_TWIGS) / sizeof(AT_GINKGO_TWIGS[0])); i++) {
      float ax, ay, bx, by;
      at_tree_tf(v, AT_GINKGO_TWIGS[i].x0, AT_GINKGO_TWIGS[i].y0, ax, ay);
      at_tree_tf(v, AT_GINKGO_TWIGS[i].x1, AT_GINKGO_TWIGS[i].y1, bx, by);
      at_ln_d(v, ax, ay, bx, by, tc);
    }
  } else if (sp == 2) {
    const int nl = (int)(sizeof(AT_PLANE_LIMBS) / sizeof(AT_PLANE_LIMBS[0]));
    at_col_t p_mid = at_cmix(wp.mid, wp.shade, 0.22f);
    at_col_t p_sh = at_cmix(wp.shade, at_col(92.0f, 78.0f, 54.0f), 0.22f);
    for (int i = 0; i < nl; i++) {
      at_limb_draw(v, AT_PLANE_LIMBS[i], 1.6f, 3, at_cmix(p_mid, wp.shade, 0.15f), p_sh, wp.hi, 1);
    }
    at_limb_draw(v, AT_PLANE_TRUNK, 2.0f, 4, p_mid, p_sh, wp.hi, 1);
    /* 斑驳树皮：奶白 / 橄榄 / 浅褐块斑 */
    for (int i = 0; i < 13; i++) {
      uint32_t id = 211u + (uint32_t)i * 13u;
      float t = 0.04f + at_h01(id, 1u) * 0.88f;
      float o = (at_h01(id, 2u) * 2.0f - 1.0f) * 0.58f;
      float px, py;
      at_limb_point(v, AT_PLANE_TRUNK, 2.0f, t, o, px, py);
      float w = at_limb_hw(AT_PLANE_TRUNK, t, 2.0f) * v.ts;
      float rx = w * (0.25f + 0.36f * at_h01(id, 3u));
      float ry = rx * (0.46f + 0.62f * at_h01(id, 4u));
      int ci = (int)(at_h01(id, 5u) * 9.0f) % 9;
      at_col_t mc = at_col(AT_PLANE_MOTTLE[ci][0], AT_PLANE_MOTTLE[ci][1], AT_PLANE_MOTTLE[ci][2]);
      at_ell_d(v, px, py, rx, ry, at_c(v, mc, 0.92f));
    }
    for (int i = 0; i < 4; i++) {
      uint32_t id = 271u + (uint32_t)i * 7u;
      float t = 0.04f + at_h01(id, 1u) * 0.30f;
      float o = (at_h01(id, 2u) * 2.0f - 1.0f) * 0.55f;
      float px, py;
      at_limb_point(v, AT_PLANE_TRUNK, 2.0f, t, o, px, py);
      float w = at_limb_hw(AT_PLANE_TRUNK, t, 2.0f) * v.ts;
      at_ell_d(v, px, py, w * 0.34f, w * 0.16f,
               at_c(v, at_cmix(wp.shade, at_col(74.0f, 58.0f, 36.0f), 0.4f), 1.0f));
    }
    uint16_t tc = at_c(v, at_cmix(wp.mid, wp.shade, 0.25f), 1.0f);
    for (int i = 0; i < (int)(sizeof(AT_PLANE_TWIGS) / sizeof(AT_PLANE_TWIGS[0])); i++) {
      float ax, ay, bx, by;
      at_tree_tf(v, AT_PLANE_TWIGS[i].x0, AT_PLANE_TWIGS[i].y0, ax, ay);
      at_tree_tf(v, AT_PLANE_TWIGS[i].x1, AT_PLANE_TWIGS[i].y1, bx, by);
      at_ln_d(v, ax, ay, bx, by, tc);
    }
  } else {
    /* 白桦：先细副干，再主白干，再黑皮孔 / 横纹 / 大黑斑 */
    at_col_t dk = at_cmix(wp.shade, at_col(80.0f, 66.0f, 46.0f), 0.45f);
    at_col_t dm = at_cmix(wp.mid, at_col(142.0f, 132.0f, 110.0f), 0.42f);
    at_col_t dl = at_cmix(wp.lit, at_col(176.0f, 160.0f, 130.0f), 0.40f);
    at_limb_draw(v, AT_BIRCH_TRUNK2, 1.6f, 4, dm, dk, dl, 1);
    const int nl = (int)(sizeof(AT_BIRCH_LIMBS) / sizeof(AT_BIRCH_LIMBS[0]));
    for (int i = 0; i < nl; i++) {
      at_limb_draw(v, AT_BIRCH_LIMBS[i], 1.4f, 2,
                   at_cmix(wp.mid, at_col(88.0f, 74.0f, 52.0f), 0.42f),
                   at_cmix(wp.shade, at_col(70.0f, 56.0f, 38.0f), 0.34f),
                   at_cmix(wp.hi, at_col(196.0f, 176.0f, 138.0f), 0.35f), 1);
    }
    at_limb_draw(v, AT_BIRCH_TRUNK, 2.25f, 6, wp.lit, wp.shade, wp.hi, 1);
    /* 黑色皮孔 / 横纹（主副干） */
    for (int i = 0; i < 15; i++) {
      uint32_t id = 311u + (uint32_t)i * 11u;
      float t = 0.03f + at_h01(id, 1u) * 0.9f;
      float o = (at_h01(id, 2u) * 2.0f - 1.0f) * 0.5f;
      float half = 0.16f + at_h01(id, 3u) * 0.42f;
      at_bark_stroke(v, AT_BIRCH_TRUNK, 2.25f, t, t, o - half, o + half,
                     at_c(v, at_cmix(at_col(38.0f, 34.0f, 30.0f), wp.dark, 0.3f), 1.0f));
    }
    for (int i = 0; i < 6; i++) {
      uint32_t id = 371u + (uint32_t)i * 7u;
      float t = 0.05f + at_h01(id, 1u) * 0.85f;
      float o = (at_h01(id, 2u) * 2.0f - 1.0f) * 0.45f;
      float half = 0.18f + at_h01(id, 3u) * 0.34f;
      at_bark_stroke(v, AT_BIRCH_TRUNK2, 1.6f, t, t, o - half, o + half,
                     at_c(v, at_col(40.0f, 36.0f, 31.0f), 1.0f));
    }
    for (int i = 0; i < 4; i++) {
      uint32_t id = 411u + (uint32_t)i * 5u;
      float t = 0.10f + at_h01(id, 1u) * 0.72f;
      float o = (at_h01(id, 2u) * 2.0f - 1.0f) * 0.34f;
      float px, py;
      at_limb_point(v, AT_BIRCH_TRUNK, 2.25f, t, o, px, py);
      float w = at_limb_hw(AT_BIRCH_TRUNK, t, 2.25f) * v.ts;
      at_ell_d(v, px, py, w * (0.36f + 0.28f * at_h01(id, 3u)), w * (0.15f + 0.13f * at_h01(id, 4u)),
               at_c(v, at_col(40.0f, 36.0f, 31.0f), 1.0f));
    }
    /* 主干基部深色粗糙带 */
    {
      float px, py;
      at_limb_point(v, AT_BIRCH_TRUNK, 2.25f, 0.025f, 0.0f, px, py);
      float w = at_limb_hw(AT_BIRCH_TRUNK, 0.025f, 2.25f) * v.ts;
      at_ell_d(v, px, py, w * 1.02f, w * 0.42f, at_c(v, at_col(54.0f, 44.0f, 34.0f), 1.0f));
    }
    uint16_t tc = at_c(v, at_cmix(wp.mid, at_col(90.0f, 76.0f, 54.0f), 0.45f), 1.0f);
    for (int i = 0; i < (int)(sizeof(AT_BIRCH_TWIGS) / sizeof(AT_BIRCH_TWIGS[0])); i++) {
      float ax, ay, bx, by;
      at_tree_tf(v, AT_BIRCH_TWIGS[i].x0, AT_BIRCH_TWIGS[i].y0, ax, ay);
      at_tree_tf(v, AT_BIRCH_TWIGS[i].x1, AT_BIRCH_TWIGS[i].y1, bx, by);
      at_ln_d(v, ax, ay, bx, by, tc);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 树冠：叶簇暗团 + 各树种叶形（无实心圆；后层暗、前层亮、有透光空隙）    */
/* ------------------------------------------------------------------ */

static inline float at_tip_lev(float cy) {
  float t = (-cy + 40.0f) / 330.0f;
  return t < 0.32f ? 0.32f : (t > 1.16f ? 1.16f : t);
}

/* 簇级摆动量（与 JS atClusterSway 同形） */
static void at_cluster_sway(const at_view_t &v, float cy, float ph, float ph2,
                            float &dx, float &dy) {
  float lev = at_tip_lev(cy);
  dx = v.swayShift * (0.36f + 0.64f * lev)
       + sinf(v.time * 1.05f + ph) * 1.1f + sinf(v.time * 1.7f + ph2) * 0.5f
       + v.gustAmp * v.gd * 4.0f * sinf(v.gustAge * 16.0f + ph)
       + v.burst * 2.6f * sinf(v.burstAge * 17.0f + ph);
  dy = v.liftY * lev * 0.5f + sinf(v.time * 1.25f + ph2) * 0.7f
       - v.gustAmp * 1.2f * sinf(v.gustAge * 13.0f + ph)
       + v.burst * 0.8f * sinf(v.burstAge * 15.0f + ph2);
}

/* 叶形绘制接口（定义在下面“落叶”段之前先声明） */
typedef struct { float x, y, r, cs, sn, fx, sq; } at_leaf_t;
static inline int at_leaf_detail(const at_view_t &v, float r);
static void at_leaf_draw(const at_view_t &v, int sp, const at_leaf_t &lf, at_col_t col, int detail, float gain);

static void at_crown(const at_view_t &v, int sp) {
  const at_tip_t *tips = at_tips_of(sp);
  int nt = at_tips_n(sp);
  float t = v.time;

  /* pass 1：底色叶（每簇 1.5×n 个 1 图元简化叶形；暗一档、略小）
     它们不是圆团：每一枚仍是树种叶形的剪影（单三角），叠出茂密叶量。 */
  for (int i = 0; i < nt; i++) {
    const at_tip_t &cl = tips[i];
    uint32_t cid = 100u + (uint32_t)i * 7u + (uint32_t)sp * 977u;
    float ph = at_h01(cid, 1u) * AT_TAU, ph2 = at_h01(cid, 2u) * AT_TAU;
    float cdx, cdy;
    at_cluster_sway(v, cl.y, ph, ph2, cdx, cdy);
    int mn = (sp == 2 ? cl.n * 2 : cl.n * 3) + ((i + sp) & 1);
    for (int j = 0; j < mn; j++) {
      uint32_t id = 5000u + (uint32_t)sp * 911u + (uint32_t)i * 37u + (uint32_t)j * 13u;
      float h1 = at_h01(id, 1u), h2 = at_h01(id, 2u), h3 = at_h01(id, 3u);
      float h4 = at_h01(id, 4u), h5 = at_h01(id, 5u), h6 = at_h01(id, 6u);
      float a = h1 * AT_TAU;
      float rad = sqrtf(h2) * cl.r * 0.96f;
      float lx = cl.x + cosf(a) * rad;
      float ly = cl.y + sinf(a) * rad * 0.84f;
      float dx, dy;
      at_tree_tf(v, lx, ly, dx, dy);
      float lph = h3 * AT_TAU;
      dx += cdx + sinf(t * 1.5f + lph) * 1.0f;
      dy += cdy + cosf(t * 1.25f + lph) * 0.8f;
      float r = AT_LEAF_BASE[sp] * 0.5f * (0.74f + 0.40f * h4) * v.leafSize * v.ts;
      if (r < 0.9f) continue;
      int fam = at_pick_fam(sp, h5);
      int lvl = h6 < 0.62f ? 0 : 1;
      at_leaf_t lf;
      lf.x = dx; lf.y = dy; lf.r = r;
      float rot = h3 * AT_TAU + 0.28f * sinf(t * 0.9f + lph * 1.3f);
      lf.cs = cosf(rot); lf.sn = sinf(rot);
      lf.fx = (h6 < 0.42f) ? -1.0f : 1.0f;
      lf.sq = 0.84f + 0.26f * h4;
      at_leaf_draw(v, sp, lf, at_leaf_col(sp, fam, lvl), 0, 0.96f);
    }
  }

  /* pass 2：各树种细叶（按簇内椭圆散布；逐叶 hash：位置 / 朝向 / 大小 / 色系 / 明暗） */
  for (int i = 0; i < nt; i++) {
    const at_tip_t &cl = tips[i];
    uint32_t cid = 100u + (uint32_t)i * 7u + (uint32_t)sp * 977u;
    float ph = at_h01(cid, 1u) * AT_TAU, ph2 = at_h01(cid, 2u) * AT_TAU;
    float cdx, cdy;
    at_cluster_sway(v, cl.y, ph, ph2, cdx, cdy);
    int ln = cl.n;
    for (int j = 0; j < ln; j++) {
      uint32_t id = 7000u + (uint32_t)sp * 977u + (uint32_t)i * 53u + (uint32_t)j * 7u;
      float h1 = at_h01(id, 1u), h2 = at_h01(id, 2u), h3 = at_h01(id, 3u);
      float h4 = at_h01(id, 4u), h5 = at_h01(id, 5u), h6 = at_h01(id, 6u);
      float h7 = at_h01(id, 7u), h8 = at_h01(id, 8u);
      float ang = h1 * AT_TAU;
      float rad = sqrtf(h2) * cl.r * 0.94f;
      float lx = cl.x + cosf(ang) * rad;
      float ly = cl.y + sinf(ang) * rad * 0.82f;
      float lph = h3 * AT_TAU;
      float dx, dy;
      at_tree_tf(v, lx, ly, dx, dy);
      dx += cdx + sinf(t * 1.6f + lph) * 1.2f;
      dy += cdy + cosf(t * 1.3f + lph * 1.2f) * 0.9f;
      float r = AT_LEAF_BASE[sp] * 0.5f * (0.76f + 0.46f * h4) * v.leafSize * v.ts;
      if (r < 1.0f) continue;
      int fam = at_pick_fam(sp, h5);
      float lf = h6 + 0.18f * (lx / 160.0f) + 0.10f * (-ly / 300.0f);
      int lvl = lf < 0.30f ? 0 : (lf < 0.62f ? 1 : (lf < 0.92f ? 2 : 3));
      at_leaf_t leaf;
      leaf.x = dx; leaf.y = dy; leaf.r = r;
      float rot = h7 * AT_TAU + 0.20f * sinf(t * (0.7f + h8 * 0.8f) + lph);
      leaf.cs = cosf(rot); leaf.sn = sinf(rot);
      leaf.fx = (h8 < 0.5f) ? -1.0f : 1.0f;
      leaf.sq = 1.0f;
      int detail = at_leaf_detail(v, r);
      at_col_t col = at_leaf_col(sp, fam, lvl);
      at_leaf_draw(v, sp, leaf, col, detail, 1.0f);
    }
  }
}

/* 梧桐果：3 颗球形果（绕果柄顶点轻摆；果柄线 + 暗圆 + 亮圆 + 高光） */
static void at_draw_fruits(const at_view_t &v) {
  for (int i = 0; i < 3; i++) {
    float fx = AT_PLANE_FRUITS[i][0], fy = AT_PLANE_FRUITS[i][1];
    float fr = AT_PLANE_FRUITS[i][2];
    float seed = AT_PLANE_FRUITS[i][3];
    float sw = sinf(v.time * 1.35f + seed) * 0.055f
               + v.gustAmp * 0.10f * sinf(v.time * 16.0f + seed)
               + v.burst * 0.12f * sinf(v.time * 18.0f + seed);
    float cs = cosf(sw), sn = sinf(sw);
    float px = fx, py = fy - 26.0f;
    float dx0 = fx - px, dy0 = fy - py;
    float rx = px + cs * dx0 - sn * dy0;
    float ry = py + sn * dx0 + cs * dy0;
    float ex, ey, gx, gy;
    at_tree_tf(v, px, py, ex, ey);
    at_tree_tf(v, rx, ry, gx, gy);
    at_ln_d(v, ex, ey, gx, gy, at_c(v, at_col(80.0f, 62.0f, 40.0f), 0.95f));
    float rr = fr * v.ts;
    at_cir_d(v, gx, gy, rr, at_c(v, at_col(70.0f, 48.0f, 26.0f), 1.0f));
    at_cir_d(v, gx - rr * 0.10f, gy - rr * 0.10f, rr * 0.78f,
             at_c(v, at_col(132.0f, 96.0f, 52.0f), 1.0f));
    at_cir_d(v, gx - rr * 0.32f, gy - rr * 0.34f, rr * 0.36f,
             at_c(v, at_col(190.0f, 152.0f, 88.0f), 1.0f));
  }
}

/* ------------------------------------------------------------------ */
/* 落叶叶形：掌状五裂（枫 / 梧桐）/ 扇形（银杏）/ 菱形水滴（白桦）         */
/* ------------------------------------------------------------------ */

static inline void at_leaf_local(const at_leaf_t &lf, float u, float w, float &dx, float &dy) {
  float uu = u * lf.fx, ww = w * lf.sq;
  dx = lf.x + (uu * lf.cs - ww * lf.sn) * lf.r;
  dy = lf.y + (uu * lf.sn + ww * lf.cs) * lf.r;
}

static inline void at_lftri(const at_view_t &v, const at_leaf_t &lf,
                            float u0, float w0, float u1, float w1, float u2, float w2,
                            uint16_t c) {
  float ax, ay, bx, by, cx, cy;
  at_leaf_local(lf, u0, w0, ax, ay);
  at_leaf_local(lf, u1, w1, bx, by);
  at_leaf_local(lf, u2, w2, cx, cy);
  at_tri_d(v, ax, ay, bx, by, cx, cy, c);
}

static inline void at_lfline(const at_view_t &v, const at_leaf_t &lf,
                             float u0, float w0, float u1, float w1, uint16_t c) {
  float ax, ay, bx, by;
  at_leaf_local(lf, u0, w0, ax, ay);
  at_leaf_local(lf, u1, w1, bx, by);
  at_ln_d(v, ax, ay, bx, by, c);
}

/* 屏幕上的叶半径（逻辑 px）越小越简化：0=一个三角 1=常规 2=完整（带下裂片 / 叶脉） */
static inline int at_leaf_detail(const at_view_t &v, float r) {
  float rl = r * v.sc;
  if (rl < 1.7f) return 0;
  if (rl < 9.0f) return 1;
  return 2;
}

static void at_leaf_draw(const at_view_t &v, int sp, const at_leaf_t &lf, at_col_t col,
                         int detail, float gain) {
  at_col_t hi = at_cmix(col, at_col(255.0f, 236.0f, 182.0f), 0.32f);
  at_col_t dk = at_cmix(col, at_col(52.0f, 30.0f, 16.0f), 0.46f);
  uint16_t c = at_c(v, col, gain);
  uint16_t ch = at_c(v, hi, gain);
  uint16_t cd = at_c(v, dk, gain);
  if (sp == 0) {
    /* 枫：掌状五裂（上中裂 + 左右大裂 + 两枚下小裂 + 叶柄） */
    if (detail == 0) {
      at_lftri(v, lf, 0.0f, -1.02f, -0.30f, 0.10f, 0.30f, 0.10f, c);
      return;
    }
    at_lftri(v, lf, 0.0f, -1.02f, -0.27f, 0.06f, 0.27f, 0.06f, ch);
    at_lftri(v, lf, -0.98f, -0.26f, -0.17f, -0.05f, -0.28f, 0.33f, c);
    at_lftri(v, lf, 0.98f, -0.26f, 0.28f, 0.33f, 0.17f, -0.05f, c);
    if (detail >= 2) {
      at_lftri(v, lf, -0.60f, 0.52f, -0.20f, 0.14f, -0.08f, 0.38f, cd);
      at_lftri(v, lf, 0.60f, 0.52f, 0.08f, 0.38f, 0.20f, 0.14f, cd);
      at_lfline(v, lf, 0.0f, 0.10f, 0.0f, -0.68f, ch);
      at_lfline(v, lf, 0.0f, 0.20f, 0.0f, 0.95f, cd);
    }
  } else if (sp == 1) {
    /* 银杏：扇形三楔 + 中央浅裂 + 短柄（放射叶脉在 detail2） */
    if (detail == 0) {
      at_lftri(v, lf, 0.0f, 0.52f, -0.94f, -0.46f, 0.94f, -0.46f, c);
      return;
    }
    at_lftri(v, lf, 0.0f, 0.52f, -0.96f, -0.46f, -0.31f, -0.84f, c);
    at_lftri(v, lf, 0.0f, 0.52f, -0.31f, -0.84f, 0.31f, -0.84f, ch);
    at_lftri(v, lf, 0.0f, 0.52f, 0.31f, -0.84f, 0.96f, -0.46f, c);
    if (detail >= 2) {
      at_lfline(v, lf, 0.0f, 0.50f, 0.0f, 0.95f, cd);
      at_lfline(v, lf, 0.0f, 0.30f, 0.0f, -0.55f, ch);
    }
  } else if (sp == 2) {
    /* 梧桐：更宽大的掌状叶 */
    if (detail == 0) {
      at_lftri(v, lf, 0.0f, -1.04f, -0.34f, 0.10f, 0.34f, 0.10f, c);
      return;
    }
    at_lftri(v, lf, 0.0f, -1.04f, -0.31f, 0.05f, 0.31f, 0.05f, ch);
    at_lftri(v, lf, -1.08f, -0.24f, -0.20f, -0.06f, -0.34f, 0.32f, c);
    at_lftri(v, lf, 1.08f, -0.24f, 0.34f, 0.32f, 0.20f, -0.06f, c);
    if (detail >= 2) {
      at_lftri(v, lf, -0.72f, 0.52f, -0.24f, 0.12f, -0.10f, 0.40f, cd);
      at_lftri(v, lf, 0.72f, 0.52f, 0.10f, 0.40f, 0.24f, 0.12f, cd);
      at_lfline(v, lf, 0.0f, 0.10f, 0.0f, -0.70f, ch);
      at_lfline(v, lf, 0.0f, 0.22f, 0.0f, 0.95f, cd);
    }
  } else {
    /* 白桦：小菱形 / 水滴形叶 */
    if (detail == 0) {
      at_lftri(v, lf, 0.0f, -1.0f, -0.62f, -0.06f, 0.62f, -0.06f, c);
      return;
    }
    at_lftri(v, lf, 0.0f, -1.0f, -0.62f, -0.08f, 0.62f, -0.08f, c);
    at_lftri(v, lf, 0.0f, 0.72f, 0.62f, -0.08f, -0.62f, -0.08f, cd);
    if (detail >= 2) {
      at_lfline(v, lf, 0.0f, 0.52f, 0.0f, 0.98f, cd);
      at_lfline(v, lf, 0.0f, -0.72f, 0.0f, 0.45f, ch);
    }
  }
}

/* ------------------------------------------------------------------ */
/* 基础落叶：atLeaves 槽 × (hash + time) 解析式（与 JS atDrawFallBase 同形）  */
/* ------------------------------------------------------------------ */

static void at_draw_fall_base(const at_view_t &v, int backPass) {
  const at_tip_t *tips = at_tips_of(v.species);
  int nt = at_tips_n(v.species);
  int sp = v.species;
  float S = v.ts;
  float csL = v.leanCs, snL = v.leanSn;
  for (int i = 0; i < v.leaves; i++) {
    uint32_t id = v.seed ^ ((uint32_t)(i + 1) * 2654435761u) ^ ((uint32_t)sp * 0x9E3779B1u);
    float rl = at_h01(id, 1u);
    int far = rl < 0.16f;
    int near = rl > 0.90f;
    if ((far ? 1 : 0) != backPass) continue;

    uint32_t tid = (uint32_t)((int)(at_h01(id, 2u) * (float)nt)) % (uint32_t)nt;
    const at_tip_t &cl = tips[tid];
    float ang = at_h01(id, 3u) * AT_TAU;
    float rad = sqrtf(at_h01(id, 4u)) * cl.r * 0.86f;
    float lx = (cl.x + cosf(ang) * rad) * S;
    float ly = (cl.y + sinf(ang) * rad * 0.84f) * S;
    float lev = at_tip_lev(cl.y);
    float x0 = AT_BASE_X + csL * lx - snL * ly + v.swayShift * lev * 0.6f;
    float y0 = AT_BASE_Y + snL * lx + csL * ly;

    float life = 4.2f + at_h01(id, 5u) * 4.6f;
    float period = life / powf(v.fallSpeed, 0.9f);
    float u = v.time / period + at_h01(id, 6u);
    u -= floorf(u);
    if (u >= 0.94f) continue;
    float p = u / 0.94f;
    float ta = p * life;

    float sizeK = far ? (0.68f + at_h01(id, 7u) * 0.16f)
                      : (near ? (1.22f + at_h01(id, 7u) * 0.22f)
                              : (0.88f + at_h01(id, 7u) * 0.26f));
    float size = AT_FALL_SIZE[sp] * v.leafSize * sizeK;
    float landY = far ? (362.0f + at_h01(id, 8u) * 32.0f)
                      : (near ? (405.0f + at_h01(id, 8u) * 68.0f)
                              : (392.0f + at_h01(id, 8u) * 70.0f));
    float swPh = at_h01(id, 15u) * AT_TAU;
    float flAmp = (2.5f + at_h01(id, 9u) * 4.5f) * (far ? 0.6f : 1.0f);
    float flFreq = 1.7f + at_h01(id, 10u) * 1.8f;
    float y = y0 + (landY - y0) * powf(p, 1.04f)
              + sinf(ta * flFreq + swPh) * flAmp * (0.3f + 0.7f * p)
              + v.pitch * (p * 13.0f - 4.0f);
    float windV = v.wind * 0.5f * (0.55f + at_h01(id, 12u) * 0.95f) * (far ? 0.55f : 1.0f);
    float amp = (7.0f + at_h01(id, 13u) * 16.0f) * (far ? 0.6f : (near ? 1.25f : 1.0f));
    float swFreq = 0.85f + at_h01(id, 14u) * 1.0f;
    float x = x0 + (windV + v.roll * 42.0f) * ta
              + amp * (sinf(ta * swFreq + swPh) - sinf(swPh)) * (0.55f + 0.45f * p)
              + sinf(ta * 0.62f + swPh * 2.3f) * 6.0f * p;
    if (v.gustPow > 0.002f && v.gustAge < 1.25f) {
      float a = v.gustAge < 1.2f ? v.gustAge : 1.2f;
      float s0 = a - ta; if (s0 < 0.0f) s0 = 0.0f;
      float dd = (a - a * a / 2.4f) - (s0 - s0 * s0 / 2.4f);
      x += v.gd * v.gustPow * 150.0f * dd;
    }
    if (v.burst > 0.002f) {
      x += sinf(v.burstAge * 11.0f + swPh * 3.0f) * v.burst * 9.0f * (0.3f + 0.7f * p);
    }
    if (x < -42.0f || x > 522.0f || y < -30.0f || y > 486.0f) continue;

    float alpha = at_sat(p / 0.055f) * at_sat((1.0f - p) / 0.13f)
                  * (far ? 0.78f : (near ? 0.96f : 0.90f));
    if (alpha < 0.04f) continue;

    float rot = swPh + (at_h01(id, 16u) - 0.5f) * 2.2f * ta
                + sinf(ta * swFreq * 1.6f + swPh) * 0.85f + (at_h01(id, 17u) - 0.5f) * 0.8f;
    float fc = cosf(ta * (1.3f + at_h01(id, 18u) * 2.8f) + swPh * 1.9f);
    float sx = (fc >= 0.0f ? 1.0f : -1.0f) * (0.28f + 0.72f * fabsf(fc));
    int fam = at_pick_fam(sp, at_h01(id, 19u));
    int lvl = far ? (1 + (int)(at_h01(id, 21u) * 2.0f))
                  : (near ? (2 + (int)(at_h01(id, 22u) * 2.0f))
                          : (1 + (int)(at_h01(id, 23u) * 3.0f)));
    if (lvl > 3) lvl = 3;
    at_col_t col = at_leaf_col(sp, fam, lvl);
    at_leaf_t lf;
    lf.x = x; lf.y = y; lf.r = size * 0.5f;
    lf.cs = cosf(rot); lf.sn = sinf(rot); lf.fx = sx; lf.sq = 1.0f;
    int detail = at_leaf_detail(v, lf.r);
    at_leaf_draw(v, sp, lf, col, detail, alpha);
  }
}

/* ------------------------------------------------------------------ */
/* 阵风 gust / 摇一摇 burst 的爆发落叶（time 周期解析式；立即出现、连续）    */
/* ------------------------------------------------------------------ */

static void at_draw_fall_extra(const at_view_t &v, int isGust) {
  int sp = v.species;
  int count;
  if (isGust) {
    if (!(v.gustAge < 1.2f) || v.leaves <= 0) return;
    count = (int)((float)v.leaves * 1.15f + 0.5f);
  } else {
    if (!(v.burst > 0.02f) || v.leaves <= 0) return;
    count = (int)((float)v.leaves * (0.35f + 0.65f * v.burst) + 0.5f);
  }
  if (count < 1) return;
  const at_tip_t *tips = at_tips_of(sp);
  int nt = at_tips_n(sp);
  float S = v.ts;
  float csL = v.leanCs, snL = v.leanSn;
  uint32_t baseSeq = (isGust ? 5101u : 6101u) + (uint32_t)sp * 131u;

  for (int k = 0; k < count; k++) {
    uint32_t id = v.seed ^ (baseSeq + (uint32_t)k * 17u);
    float h1 = at_h01(id, 1u), h2 = at_h01(id, 2u), h3 = at_h01(id, 3u);
    float h4 = at_h01(id, 4u), h5 = at_h01(id, 5u), h6 = at_h01(id, 6u);
    float h7 = at_h01(id, 7u), h8 = at_h01(id, 8u), h9 = at_h01(id, 9u);
    float h10 = at_h01(id, 10u), h11 = at_h01(id, 11u), h12 = at_h01(id, 12u);
    float h13 = at_h01(id, 13u), h14 = at_h01(id, 14u), h15 = at_h01(id, 15u);
    float h16 = at_h01(id, 16u), h17 = at_h01(id, 17u), h18 = at_h01(id, 18u);

    float T = isGust ? (1.15f + 0.85f * h2) : (1.05f + 0.8f * h2);
    float uu = v.time / T + h1;
    uu -= floorf(uu);
    float ta = uu * T;                    /* 0..T */
    float delay = isGust ? 0.16f : 0.12f;
    if (ta < delay) continue;
    float ta2 = ta - delay;
    float life = T - delay;
    float p = ta2 / life;

    uint32_t tid = (uint32_t)((int)(h3 * (float)nt)) % (uint32_t)nt;
    const at_tip_t &cl = tips[tid];
    float ang = h4 * AT_TAU;
    float rad = sqrtf(h5) * cl.r * 0.72f;
    float ox = cl.x + cosf(ang) * rad;
    float oy = cl.y + sinf(ang) * rad * 0.8f - 10.0f;
    if (isGust) ox -= v.gd * (8.0f + h6 * 14.0f);
    float lx = ox * S, ly = oy * S;
    float x0 = AT_BASE_X + csL * lx - snL * ly + v.swayShift * 0.5f;
    float y0 = AT_BASE_Y + snL * lx + csL * ly;
    float side = h7 < 0.5f ? -1.0f : 1.0f;
    float vx0 = isGust ? v.gd * (34.0f + h8 * 68.0f) : side * (22.0f + h8 * 62.0f);
    float wv = v.wind * 0.42f * (0.5f + h9 * 0.9f);
    float swF = 2.4f + h10 * 2.3f;
    float swP = h11 * AT_TAU;
    float x = x0 + (vx0 + wv + v.roll * 30.0f) * ta2
              + sinf(ta2 * swF + swP) * 11.0f * (0.35f + 0.65f * p);
    float vy0 = -(20.0f + h12 * 46.0f) * (isGust ? 1.0f : 1.18f);
    float gr = (118.0f + h13 * 84.0f) * (v.fallSpeed < 1.5f ? v.fallSpeed : 1.5f);
    float y = y0 + vy0 * ta2 + 0.5f * gr * ta2 * ta2 + v.pitch * p * 10.0f;
    float landY = 398.0f + h14 * 68.0f;
    if (y > landY || x < -42.0f || x > 522.0f || y > 486.0f) continue;

    float size = AT_FALL_SIZE[sp] * v.leafSize * (0.82f + h15 * 0.38f) * (isGust ? 1.0f : 0.94f);
    float alpha = at_sat(ta2 / 0.07f) * at_sat((life - ta2) / 0.30f)
                  * at_sat((landY - y) / 26.0f) * 0.94f;
    if (alpha < 0.05f) continue;

    float rot = swP + side * ta2 * (2.0f + h16 * 2.6f) + sinf(ta2 * swF + swP) * 0.9f;
    float fc = cosf(ta2 * (2.2f + h17 * 3.4f) + swP * 2.0f);
    float fxs = (fc >= 0.0f ? 1.0f : -1.0f) * (0.30f + 0.70f * fabsf(fc));
    int fam = at_pick_fam(sp, at_h01(id, 19u));
    int lvl = 2 + (int)(h18 * 2.0f);
    if (lvl > 3) lvl = 3;
    at_col_t col = at_leaf_col(sp, fam, lvl);
    at_leaf_t lf;
    lf.x = x; lf.y = y; lf.r = size * 0.5f;
    lf.cs = cosf(rot); lf.sn = sinf(rot); lf.fx = fxs; lf.sq = 1.0f;
    at_leaf_draw(v, sp, lf, col, at_leaf_detail(v, lf.r), alpha);
  }
}

/* ------------------------------------------------------------------ */
/* 地面卷叶 swirl（gust / burst 时从地面卷起打旋再落回）                  */
/* ------------------------------------------------------------------ */

static void at_swirl_pass(const at_view_t &v, int n, int isGust) {
  int sp = v.species;
  float age = (isGust ? v.gustAge : v.burstAge) + 0.12f;
  if (age < 0.0f || age > 2.6f) return;
  uint32_t baseId = (isGust ? 7101u : 7201u) + (uint32_t)sp * 67u;
  float S = v.ts;
  for (int k = 0; k < n; k++) {
    uint32_t id = v.seed ^ (baseId + (uint32_t)k * 11u);
    float h1 = at_h01(id, 1u), h2 = at_h01(id, 2u), h3 = at_h01(id, 3u);
    float h4 = at_h01(id, 4u), h5 = at_h01(id, 5u), h6 = at_h01(id, 6u);
    float h7 = at_h01(id, 7u), h8 = at_h01(id, 8u), h9 = at_h01(id, 9u);
    float h10 = at_h01(id, 10u), h11 = at_h01(id, 11u), h12 = at_h01(id, 12u);
    float h13 = at_h01(id, 13u), h14 = at_h01(id, 14u), h15 = at_h01(id, 15u);
    float h16 = at_h01(id, 16u);
    float delay = h1 * 0.34f;
    float ta = age - delay;
    if (ta < 0.0f) continue;
    float life = 0.85f + h2 * 0.75f;
    if (ta >= life) continue;
    float side = isGust ? v.gd : (h3 < 0.5f ? -1.0f : 1.0f);
    float x0 = AT_BASE_X + side * (18.0f + h4 * 116.0f) * S + (h5 - 0.5f) * 30.0f;
    float y0 = 398.0f + h6 * 58.0f;
    float vx = side * (22.0f + h7 * 48.0f) + v.gd * (isGust ? 24.0f : 6.0f) + v.wind * 0.15f;
    float vy = -(44.0f + h8 * 66.0f);
    float gr = 100.0f + h9 * 54.0f;
    float x = x0 + vx * ta + sinf(ta * 5.4f + (float)k * 1.3f) * 11.0f;
    float y = y0 + vy * ta + 0.5f * gr * ta * ta;
    if (y > y0 + 5.0f) continue;
    float size = AT_GROUND_SIZE[sp] * v.leafSize * (0.88f + h10 * 0.42f);
    float alpha = at_sat(ta / 0.06f) * at_sat((life - ta) / 0.32f) * 0.95f;
    if (alpha < 0.05f) continue;
    float rot = h11 * AT_TAU + ta * (3.4f + h12 * 4.6f) * side;
    float fc = cosf(ta * (4.0f + h13 * 4.0f) + h14 * 6.0f);
    float fxs = (fc >= 0.0f ? 1.0f : -1.0f) * (0.30f + 0.70f * fabsf(fc));
    int fam = at_pick_fam(sp, h15);
    int lvl = 1 + (int)(h16 * 2.0f);
    if (lvl > 3) lvl = 3;
    at_col_t col = at_leaf_col(sp, fam, lvl);
    at_leaf_t lf;
    lf.x = x; lf.y = y; lf.r = size * 0.5f;
    lf.cs = cosf(rot); lf.sn = sinf(rot); lf.fx = fxs; lf.sq = 0.82f;
    at_leaf_draw(v, sp, lf, col, at_leaf_detail(v, lf.r), alpha);
  }
}

static void at_draw_swirl(const at_view_t &v, const at_cfg_t &k) {
  float g = k.ground * 0.01f;
  if (g <= 0.01f) return;
  int n = (int)(6.0f + g * 26.0f + 0.5f);
  if (n > 12) n = 12;
  if (v.gustAge < 1.2f) at_swirl_pass(v, n, 1);
  if (v.burst > 0.02f) at_swirl_pass(v, n, 0);
}

/* ------------------------------------------------------------------ */
/* 树影 / 地面落叶层                                                    */
/* ------------------------------------------------------------------ */

static void at_shadow_ell(const at_view_t &v, float cx, float cy, float rx, float ry,
                          at_col_t base, at_col_t dk, float amt) {
  at_ell_d(v, cx, cy, rx, ry, at_c(v, at_cmix(base, dk, amt * 0.55f), 1.0f));
  at_ell_d(v, cx, cy, rx * 0.74f, ry * 0.74f, at_c(v, at_cmix(base, dk, amt), 1.0f));
}

static void at_draw_shadow(const at_view_t &v, const at_cfg_t &k) {
  float S = v.ts;
  float bx = AT_BASE_X - v.swayShift * 0.6f;
  float kk = k.backdrop ? 1.0f : 0.86f;
  at_col_t fld = at_field_col(438.0f);
  at_col_t dk = at_col(30.0f, 22.0f, 12.0f);
  at_shadow_ell(v, bx - 42.0f * S, AT_BASE_Y + 16.0f, 160.0f * S, 24.0f * S, fld, dk, 0.36f * kk);
  at_shadow_ell(v, bx - 106.0f * S, AT_BASE_Y + 8.0f, 64.0f * S, 16.0f * S, fld, dk, 0.22f * kk);
  at_shadow_ell(v, bx + 8.0f * S, AT_BASE_Y + 4.0f, 88.0f * S, 16.0f * S, fld, dk, 0.30f * kk);
  at_shadow_ell(v, bx - 4.0f * S, AT_BASE_Y + 5.0f, 36.0f * S, 9.0f * S, fld, dk, 0.42f * kk);
  at_shadow_ell(v, bx - 60.0f * S, AT_BASE_Y + 25.0f, 76.0f * S, 5.0f * S, fld, dk, 0.30f * kk);
}

static void at_draw_litter(const at_view_t &v, const at_cfg_t &k) {
  int sp = v.species;
  float g = k.ground * 0.01f;
  if (g <= 0.005f) return;
  float S = v.ts;

  /* 树根下落叶堆（三团渐深色斑） */
  float cx = AT_BASE_X + 2.0f, cy = AT_BASE_Y + 13.0f;
  float rx = 38.0f * S + 48.0f * g, ry = 5.4f * S + 9.5f * g;
  at_col_t pd = at_leaf_col(sp, 1, 0), pm = at_leaf_col(sp, 1, 1), pb = at_leaf_col(sp, 0, 2);
  at_col_t gbase = at_field_col(438.0f);
  at_ell_d(v, cx - 5.0f, cy + 3.0f, rx * 1.04f, ry * 1.12f,
           at_c(v, at_cmix(at_cmix(pd, at_col(54.0f, 36.0f, 20.0f), 0.42f), gbase, 0.52f), 1.0f));
  at_ell_d(v, cx + rx * 0.14f, cy - 1.0f, rx * 0.72f, ry * 0.82f,
           at_c(v, at_cmix(at_cmix(pm, at_col(90.0f, 62.0f, 26.0f), 0.42f), gbase, 0.48f), 1.0f));
  at_ell_d(v, cx + rx * 0.34f, cy - 2.0f, rx * 0.42f, ry * 0.54f,
           at_c(v, at_cmix(at_cmix(pb, pm, 0.45f), gbase, 0.55f), 0.96f));

  int n = (int)(AT_LITTER_N[sp] * 0.40f * powf(g, 1.08f) + 0.5f);
  if (n > 96) n = 96;
  for (int i = 0; i < n; i++) {
    uint32_t id = 7001u + (uint32_t)sp * 131u + (uint32_t)i * 17u;
    float h1 = at_h01(id, 1u), h2 = at_h01(id, 2u), h3 = at_h01(id, 3u);
    float h4 = at_h01(id, 4u), h5 = at_h01(id, 5u), h6 = at_h01(id, 6u);
    float h7 = at_h01(id, 7u), h8 = at_h01(id, 8u), h9 = at_h01(id, 9u);
    float h10 = at_h01(id, 10u), h11 = at_h01(id, 11u), h12 = at_h01(id, 12u);
    float x, y;
    int far = 0;
    if (h1 < 0.13f) {
      x = -12.0f + h2 * 504.0f; y = 342.0f + h3 * 42.0f; far = 1;
    } else if (h1 < 0.66f) {
      float a = h2 * AT_TAU;
      float d = powf(h3, 0.7f);
      x = AT_BASE_X + cosf(a) * d * (96.0f * S + 26.0f) + (h4 - 0.5f) * 12.0f;
      y = AT_BASE_Y + 10.0f + sinf(a) * d * (15.0f * S + 9.0f) + (h5 - 0.5f) * 10.0f;
    } else {
      x = -8.0f + h2 * 496.0f; y = 388.0f + powf(h3, 0.8f) * 88.0f;
    }
    if (y < 340.0f) y = 340.0f + h2 * 8.0f;
    if (y > 479.0f) y = 479.0f - h3 * 5.0f;
    float depthK = at_clampf((y - 340.0f) / 140.0f, 0.05f, 1.0f);
    float size = AT_GROUND_SIZE[sp] * k.leafSize * (0.68f + depthK * 0.62f)
                 * (0.78f + h6 * 0.46f) * (far ? 0.82f : 1.0f);
    float rot = (h7 * 2.0f - 1.0f) * AT_PI * 0.96f;
    float flip = h8 < 0.5f ? -1.0f : 1.0f;
    float sq = 0.5f + h9 * 0.28f;
    int fam = at_pick_fam(sp, h10);
    int lvl = h11 < 0.30f ? 0 : (h12 < 0.68f ? 1 : 2);
    if (far && lvl > 1) lvl = 1;
    at_col_t col = at_leaf_col(sp, fam, lvl);
    at_leaf_t lf;
    lf.x = x; lf.y = y; lf.r = size * 0.5f;
    lf.cs = cosf(rot); lf.sn = sinf(rot); lf.fx = flip; lf.sq = sq;
    at_leaf_draw(v, sp, lf, col, at_leaf_detail(v, lf.r), 0.96f);
  }
}

/* ------------------------------------------------------------------ */
/* 对外入口（签名见合同）                                                */
/*   x,y  : 元素中心（320 逻辑坐标）                                    */
/*   size : 元素尺寸，sc = size / 240 把 480 设计空间放入 320 逻辑画布      */
/*   tt   : 已乘场景速度的秒数；time = tt * speed                       */
/*   speed: 元素通用速度（不要与 atFallSpeed 混淆）                       */
/*   phase: 相位 / 种子（改变落叶分布）                                  */
/*   cfg  : 11 项 float 数组；nullptr 用 AT_DEFAULT_CFG；首页覆盖优先     */
/* ------------------------------------------------------------------ */

static void elAutumnTree(int x, int y, int size, float tt, float speed, float phase,
                         const float *cfg) {
  const float *ov = elemCfgGet(ELEM_CFG_TREE);
  if (ov) cfg = ov;
  if (!cfg) cfg = AT_DEFAULT_CFG;

  if (size <= 0) return;
  float sc = (float)size / 240.0f;
  if (sc > 8.0f) sc = 8.0f;
  if (!(sc > 0.0f)) return;

  float time = tt * speed;
  if (!(time > -1.0e8f && time < 1.0e8f)) time = 0.0f;

  at_cfg_t k = at_cfg_parse(cfg);

  uint32_t seed = 0x41555455u;
  if (phase == phase && phase > -1.0e6f && phase < 1.0e6f && phase != 0.0f) {
    float pp = phase * 37.0f;
    pp -= floorf(pp);
    if (pp < 0.0f) pp += 1.0f;
    seed ^= (uint32_t)(pp * 16777215.0f);
  }

  /* ---------------- 按键 / epoch / runtimeSpecies 状态机 ---------------- */
  const uint32_t epoch = bflyLiveSceneEpoch();
  const uint32_t nShort = bflyLiveShortPressCount();
  const uint32_t nLong = bflyLiveLongPressCount();
  at_live_t &st = s_atLive;
  if (!st.seen || epoch != st.epoch) {
    /* 首次调用 / sceneEnter 世代变化：只同步计数（不补触发） */
    st.seen = 1;
    st.epoch = epoch;
    st.lastShort = nShort;
    st.lastLong = nLong;
    st.runtimeSpecies = (uint8_t)k.species;
    st.cfgSpecies = (uint8_t)k.species;
    st.gustAge = 99.0f;
    st.gustPow = 0.0f;
    st.lastTime = time;
  } else {
    float dt = time - st.lastTime;
    st.lastTime = time;
    if (!(dt > 0.0f)) dt = 0.0f;
    else if (dt > 2.0f) dt = 2.0f;
    if (st.gustAge < 90.0f) {
      st.gustAge += dt;
      if (st.gustAge > 99.0f) st.gustAge = 99.0f;
    }
    if (st.cfgSpecies != (uint8_t)k.species) {
      /* 滑杆 / 首页覆盖改了树种 → runtimeSpecies 回到配置值 */
      st.cfgSpecies = (uint8_t)k.species;
      st.runtimeSpecies = (uint8_t)k.species;
    }
    uint32_t ns = nShort - st.lastShort;
    if (ns > 0u) {
      /* 每次短按都重新起一阵 1.2s 强 gust（多次落下只保留最新一次） */
      st.gustPow = 1.0f;
      st.gustAge = 0.0f;
      st.lastShort = nShort;
    }
    uint32_t nl = nLong - st.lastLong;
    if (nl > 0u) {
      /* 每次长按切到下一树种（枫→银杏→梧桐→白桦→枫），并带 0.7 的余风 */
      st.runtimeSpecies = (uint8_t)((st.runtimeSpecies + (nl & 3u)) & 3u);
      float remain = st.gustAge < 1.2f ? st.gustPow * (1.0f - st.gustAge / 1.2f) : 0.0f;
      st.gustPow = remain > 0.7f ? remain : 0.7f;
      st.gustAge = 0.0f;
      st.lastLong = nLong;
    }
  }

  /* ---------------- IMU 倾斜 / 摇一摇：atImu=0 时全部忽略 ---------------- */
  float roll = 0.0f, pitch = 0.0f, burst = 0.0f;
  if (k.imu) {
    bflyLiveGetTilt(&roll, &pitch);
    if (roll != roll) roll = 0.0f;
    if (pitch != pitch) pitch = 0.0f;
    roll = at_clampf(roll, -0.7f, 0.7f);
    pitch = at_clampf(pitch, -0.6f, 0.6f);
    burst = bflyLiveBurst();
    if (burst != burst) burst = 0.0f;
    burst = at_sat(burst);
  }
  float burstAge = (1.0f - burst) * 1.2f;
  float gustAmp = 0.0f;
  if (st.gustAge < 1.2f) gustAmp = st.gustPow * (1.0f - st.gustAge / 1.2f);
  if (gustAmp < 0.0f) gustAmp = 0.0f;

  /* ---------------- 树姿：与 JS atTreePose 同形 ---------------- */
  float w = k.wind / 100.0f;
  float gd = w < -0.04f ? -1.0f : 1.0f;
  float lean = roll * 0.05f + w * 0.011f + gustAmp * gd * 0.021f
               + burst * sinf(burstAge * 13.2f) * 0.016f + pitch * 0.004f
               + sinf(time * 0.8f) * 0.0035f;
  float swayShift = w * 5.4f + roll * 9.5f + gustAmp * gd * 10.5f
                    + burst * sinf(burstAge * 14.5f + 0.6f) * 5.2f;
  float liftY = pitch * 5.0f;

  at_view_t v;
  v.x = x; v.y = y; v.sc = sc; v.mirror = k.mirror; v.bright = k.bright; v.time = time;
  v.ts = k.size;
  v.leafSize = k.leafSize;
  v.fallSpeed = k.fallSpeed;
  v.wind = k.wind;
  v.roll = roll; v.pitch = pitch;
  v.gustAmp = gustAmp; v.gustAge = st.gustAge; v.gustPow = st.gustPow;
  v.burst = burst; v.burstAge = burstAge;
  v.swayShift = swayShift; v.lean = lean; v.liftY = liftY;
  v.leanCs = cosf(lean); v.leanSn = sinf(lean);
  v.gd = gd; v.imu = k.imu; v.leaves = k.leaves;
  v.species = (int)st.runtimeSpecies;
  v.seed = seed;

  /* ---------------- 绘制顺序（与 JS atDrawScene 对齐） ---------------- */
  if (k.backdrop) {
    at_draw_backdrop(v);
    at_draw_birds(v);
    at_draw_meadow(v, k);
  }
  at_draw_shadow(v, k);
  at_draw_litter(v, k);
  at_draw_fall_base(v, 1);        /* 远景小叶：在树后 */
  at_draw_wood(v, v.species);
  at_crown(v, v.species);
  if (v.species == 2) at_draw_fruits(v);
  at_draw_fall_base(v, 0);        /* 正常 / 近景大叶：在树前 */
  at_draw_fall_extra(v, 1);       /* BOOT 短按 gust 爆发叶 */
  if (k.imu) at_draw_fall_extra(v, 0);   /* 摇一摇 burst 爆发叶 */
  at_draw_swirl(v, k);
  if (k.backdrop) at_draw_motes(v);
}

