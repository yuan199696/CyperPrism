/**
 * 生物 · 蝴蝶（固件元素包）。
 *
 * 参考 cyper-prism-scene/butterfly 的「呼吸蝴蝶」：
 * 四片半透明全息翼膜、青色翼缘辉光、沿翼展渐变、放射翅脉、翼缘白斑、
 * 分段腹部 / 胸节 / 复眼、贝塞尔触角，以及随下扑洒落的发光星点。
 * 翼型控制点来自参考工程的 UP0/DN0/UP1/DN1（采样为 17 点查表），
 * 与 apps/elements/creatures/butterfly.js 使用同一套几何、配色与动画参数。
 *
 * 可配置项对齐参考工程：振翅频率 / 呼吸周期 / 翅膀透明 / 亮度 /
 * 翼缘辉光 / 发光粒子（开关、密度、寿命、尺寸、初速、辉光），以及
 * 前翅 / 后翅 / 翅脉 / 暗边 / 翼缘光 / 白斑 / 身体 / 触角 八个部件的
 * 单色 / 三停渐变配色与渐变轴。
 *
 * elButterfly 的第 8 个参数是 99 个 float 的扁平配置数组（由 DIY 场景
 * 生成器写入）；传 nullptr 时使用参考工程的默认配置。索引见 BFLY_CFG_*。
 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&ButterflyHolo001 */
#define EL_UID_BUTTERFLY "creatures&ButterflyHolo001"
#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include <math.h>

#define BFLY_N 16
#define BFLY_TAU 6.28318530717959f
#define BFLY_CFG_LEN 99

/* ---- 扁平配置索引（与 web/js/diy.js 的 butterflyConfigValues 完全一致） ---- */
#define BFLY_CFG_FLAP_HZ 0
#define BFLY_CFG_BREATH_S 1
#define BFLY_CFG_ALPHA 2
#define BFLY_CFG_BRIGHT 3
#define BFLY_CFG_HALO 4
#define BFLY_CFG_PARTICLES 5
#define BFLY_CFG_RATE 6
#define BFLY_CFG_LIFE 7
#define BFLY_CFG_SIZE 8
#define BFLY_CFG_SPEED 9
#define BFLY_CFG_GLOW 10
#define BFLY_CFG_PART0 11
#define BFLY_PART_STRIDE 11

/* 部件顺序：前翅、后翅、翅脉、暗边、翼缘光、白斑、身体、触角。 */
enum {
  BFLY_PART_FORE = 0,
  BFLY_PART_HIND = 1,
  BFLY_PART_VEIN = 2,
  BFLY_PART_BAND = 3,
  BFLY_PART_GLOW = 4,
  BFLY_PART_SPOT = 5,
  BFLY_PART_BODY = 6,
  BFLY_PART_ANT = 7,
  BFLY_PART_COUNT = 8,
};

static const float BFLY_DEFAULT_CFG[BFLY_CFG_LEN] = {
  1.050f, 4.600f, 0.550f, 235.000f, 1.000f, 1.000f, 26.000f, 1.800f, 3.200f, 95.000f, 1.100f,
  1.000f, 0.000f, 5.000f, 6.000f, 31.000f, 46.000f, 128.000f, 254.000f, 57.000f, 201.000f, 254.000f,
  1.000f, 0.000f, 5.000f, 6.000f, 31.000f, 38.000f, 112.000f, 250.000f, 55.000f, 193.000f, 254.000f,
  0.000f, 0.000f, 8.000f, 15.000f, 36.000f, 8.000f, 15.000f, 36.000f, 8.000f, 15.000f, 36.000f,
  0.000f, 0.000f, 4.000f, 11.000f, 38.000f, 4.000f, 11.000f, 38.000f, 4.000f, 11.000f, 38.000f,
  0.000f, 0.000f, 66.000f, 200.000f, 255.000f, 66.000f, 200.000f, 255.000f, 66.000f, 200.000f, 255.000f,
  0.000f, 0.000f, 108.000f, 208.000f, 246.000f, 108.000f, 208.000f, 246.000f, 108.000f, 208.000f, 246.000f,
  1.000f, 0.000f, 8.000f, 12.000f, 20.000f, 8.000f, 13.000f, 22.000f, 10.000f, 16.000f, 27.000f,
  0.000f, 0.000f, 110.000f, 222.000f, 255.000f, 110.000f, 222.000f, 255.000f, 110.000f, 222.000f, 255.000f,
};

typedef struct { float x, y; } bfly_pt_t;
typedef struct {
  int kind;
  float side, hx, hy;
} bfly_wing_t;
typedef struct {
  float span, chord, dir;
  const float *up;
  const float *dn;
  const float *veins;
  int nveins;
  const float *spots;
  float spotR, dot;
} bfly_kind_t;
typedef struct { int mode, axis; uint16_t c[3]; } bfly_part_t;
typedef struct {
  float flapHz, breathS, alpha, bright;
  int halo, particles;
  float partRate, partLife, partSize, partSpeed, partGlow;
  bfly_part_t parts[BFLY_PART_COUNT];
} bfly_cfg_t;
typedef struct {
  int x, y, size;
  float k;
  float br;
  float light;
  float cosR, sinR, cosP, bob;   /* IMU 倾斜 / 合成摆动 + 上下浮动 */
  int mirror;                    /* +1 / -1：BOOT 长按 */
  uint16_t c;
  bfly_cfg_t cfg;
} bfly_ctx_t;

/* 前翅：前缘长而直，翼尖在 u≈0.9 折出后斜收；后翅：后缘最圆的扇形。 */
static const float BFLY_FORE_UP[BFLY_N + 1] = {
  0.05f, 0.3707f, 0.5837f, 0.7262f, 0.8102f, 0.8664f, 0.9092f, 0.9373f, 0.955f,
  0.9703f, 0.9788f, 0.9795f, 0.9732f, 0.9538f, 0.9113f, 0.7779f, 0.04f,
};
static const float BFLY_FORE_DN[BFLY_N + 1] = {
  0.02f, 0.1241f, 0.2241f, 0.3206f, 0.4044f, 0.4858f, 0.5573f, 0.6206f, 0.67f,
  0.7048f, 0.7214f, 0.7054f, 0.6537f, 0.561f, 0.4213f, 0.2311f, 0.03f,
};
static const float BFLY_HIND_UP[BFLY_N + 1] = {
  0.04f, 0.1888f, 0.3697f, 0.4921f, 0.609f, 0.712f, 0.8039f, 0.8776f, 0.9281f,
  0.9592f, 0.9748f, 0.9719f, 0.9424f, 0.8735f, 0.7612f, 0.5514f, 0.06f,
};
static const float BFLY_HIND_DN[BFLY_N + 1] = {
  0.02f, 0.1268f, 0.2685f, 0.3854f, 0.5066f, 0.6139f, 0.7112f, 0.7969f, 0.8711f,
  0.9324f, 0.9767f, 1.0035f, 0.9951f, 0.9341f, 0.8194f, 0.5922f, 0.07f,
};

static const float BFLY_FORE_VEINS[5] = { -0.62f, -0.30f, 0.02f, 0.36f, 0.70f };
static const float BFLY_HIND_VEINS[4] = { -0.55f, -0.16f, 0.22f, 0.60f };
static const float BFLY_FORE_SPOTS[4] = { 0.52f, 0.62f, 0.72f, 0.80f };
static const float BFLY_HIND_SPOTS[4] = { 0.46f, 0.57f, 0.68f, 0.78f };

static const bfly_kind_t BFLY_KINDS[2] = {
  { 212.0f, 80.0f, -0.66f, BFLY_FORE_UP, BFLY_FORE_DN, BFLY_FORE_VEINS, 5, BFLY_FORE_SPOTS, 2.9f, 0.84f },
  { 156.0f, 76.0f, 0.36f, BFLY_HIND_UP, BFLY_HIND_DN, BFLY_HIND_VEINS, 4, BFLY_HIND_SPOTS, 2.7f, 0.86f },
};

/* 后翅先画、前翅后画；hx/hy 是翼根铰点（参考工程坐标）。 */
static const bfly_wing_t BFLY_WINGS[4] = {
  { 1, 1.0f, 13.0f, -20.0f },
  { 1, -1.0f, -13.0f, -20.0f },
  { 0, 1.0f, 16.0f, -74.0f },
  { 0, -1.0f, -16.0f, -74.0f },
};

static inline float bfly_fclamp(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static float bfly_hash01(float n) {
  double v = sin((double)n * 127.1 + 311.7) * 43758.5453;
  return (float)(v - floor(v));
}

/* 运行期粒子随机（xorshift，与参考工程的 p_rand 同一个 32 位发生器）。 */
static uint32_t s_bfly_rng = 0x9E3779B1u;
static float bfly_rand01() {
  uint32_t x = s_bfly_rng;
  x ^= x << 13;
  x ^= x >> 17;
  x ^= x << 5;
  s_bfly_rng = x;
  return (float)((x >> 8) & 0xFFFFu) / 65536.0f;
}

static inline int bfly_ix(float v) { return (int)lroundf(v); }
static inline uint8_t bfly_u8(float v) {
  int n = (int)lroundf(v);
  return (uint8_t)(n < 0 ? 0 : (n > 255 ? 255 : n));
}
static inline uint16_t bfly_rgb(float r, float g, float b) {
  return sceneRGB(bfly_u8(r), bfly_u8(g), bfly_u8(b));
}
static inline uint16_t bfly_shade(uint16_t c, float f) {
  return sceneMix(c, sceneRGB(0, 0, 0), 1.0f - bfly_fclamp(f, 0.0f, 1.0f));
}

/* ---- 配置解析与配色计算 ---- */
static bfly_cfg_t bfly_cfg_parse(const float *src) {
  const float *cfg = src ? src : BFLY_DEFAULT_CFG;
  bfly_cfg_t c;
  c.flapHz = bfly_fclamp(cfg[BFLY_CFG_FLAP_HZ], 0.2f, 3.0f);
  c.breathS = bfly_fclamp(cfg[BFLY_CFG_BREATH_S], 0.8f, 12.0f);
  c.alpha = bfly_fclamp(cfg[BFLY_CFG_ALPHA], 0.05f, 1.0f);
  c.bright = bfly_fclamp(cfg[BFLY_CFG_BRIGHT], 40.0f, 255.0f);
  c.halo = cfg[BFLY_CFG_HALO] > 0.5f;
  c.particles = cfg[BFLY_CFG_PARTICLES] > 0.5f;
  c.partRate = bfly_fclamp(cfg[BFLY_CFG_RATE], 0.0f, 80.0f);
  c.partLife = bfly_fclamp(cfg[BFLY_CFG_LIFE], 0.2f, 6.0f);
  c.partSize = bfly_fclamp(cfg[BFLY_CFG_SIZE], 0.4f, 8.0f);
  c.partSpeed = bfly_fclamp(cfg[BFLY_CFG_SPEED], 0.0f, 260.0f);
  c.partGlow = bfly_fclamp(cfg[BFLY_CFG_GLOW], 0.0f, 2.0f);
  for (int p = 0; p < BFLY_PART_COUNT; p++) {
    int o = BFLY_CFG_PART0 + p * BFLY_PART_STRIDE;
    c.parts[p].mode = cfg[o] > 0.5f ? 1 : 0;
    c.parts[p].axis = (int)bfly_fclamp(cfg[o + 1], 0.0f, 2.0f);
    for (int j = 0; j < 3; j++) {
      int ci = o + 2 + j * 3;
      c.parts[p].c[j] = bfly_rgb(cfg[ci], cfg[ci + 1], cfg[ci + 2]);
    }
  }
  return c;
}

static uint16_t bfly_part_color(const bfly_part_t *p, float t) {
  if (p->mode != 1) return p->c[0];
  t = bfly_fclamp(t, 0.0f, 1.0f);
  if (t < 0.5f) return sceneMix(p->c[0], p->c[1], t * 2.0f);
  return sceneMix(p->c[1], p->c[2], (t - 0.5f) * 2.0f);
}

/* 翼面渐变坐标：0 沿翼展 u、1 弦向 tv、2 对角；与参考 pal_wt 一致。 */
static uint16_t bfly_wing_color(const bfly_part_t *p, float u, float tv) {
  if (p->mode != 1) return p->c[0];
  float t = p->axis == 0 ? u : (p->axis == 1 ? tv : 0.5f * (u + tv));
  return bfly_part_color(p, t);
}

/* 身体渐变坐标：0 头→尾、1 左右、2 对角；ly 向下为尾。 */
static float bfly_body_weight(const bfly_part_t *p, float lx, float ly) {
  if (p->mode != 1) return 0.0f;
  float t;
  if (p->axis == 1) {
    t = 0.5f + lx / 60.0f;
  } else {
    t = (ly + 132.0f) / 266.0f;
    if (p->axis == 2) {
      float tt = bfly_fclamp(0.5f + lx / 60.0f, 0.0f, 1.0f);
      t = 0.5f * (t + tt);
    }
  }
  return bfly_fclamp(t, 0.0f, 1.0f);
}

static uint16_t bfly_body_color(const bfly_part_t *p, float lx, float ly) {
  return bfly_part_color(p, bfly_body_weight(p, lx, ly));
}

/* ---- 几何辅助 ---- */
static inline float bfly_rx(const bfly_ctx_t *ctx, float lx) { return (float)ctx->x + lx * ctx->k; }
static inline float bfly_ry(const bfly_ctx_t *ctx, float ly) { return (float)ctx->y + (ly + 52.0f) * ctx->k; }

/* 以元素中心为轴做与参考工程一致的变换：
   输出端水平镜像 → 滚转 roll → 俯仰压缩 cos(pitch) → 上下浮动 bob。 */
static bfly_pt_t bfly_apply_tilt(const bfly_ctx_t *ctx, float rawX, float rawY) {
  float dx = rawX - (float)ctx->x;
  float dy = rawY - (float)ctx->y;
  float rx = dx * ctx->cosR - dy * ctx->sinR;
  float ry = dx * ctx->sinR + dy * ctx->cosR;
  ry *= ctx->cosP;
  float ox = (float)ctx->x + rx;
  float oy = (float)ctx->y + ry + ctx->bob;
  if (ctx->mirror < 0) ox = 2.0f * (float)ctx->x - ox;
  bfly_pt_t p;
  p.x = ox;
  p.y = oy;
  return p;
}

static inline bfly_pt_t bfly_local_pt(const bfly_ctx_t *ctx, float lx, float ly) {
  return bfly_apply_tilt(ctx, bfly_rx(ctx, lx), bfly_ry(ctx, ly));
}

/* (u,v) 经翼面矩阵 → 屏幕浮点坐标。翼面随 flap 沿展向压缩，并叠加 lift。 */
static bfly_pt_t bfly_wing_pt(int kindIndex, const bfly_wing_t *wing, float flap, float lift,
                              float u, float v, const bfly_ctx_t *ctx) {
  const bfly_kind_t *m = &BFLY_KINDS[kindIndex];
  float cf = cosf(flap);
  float s0 = sinf(m->dir);
  float c0 = cosf(m->dir);
  float lx = wing->side * m->span * c0 * cf * u + wing->side * m->chord * s0 * v + wing->hx;
  float ly = m->span * s0 * u - m->chord * c0 * v + wing->hy + lift;
  return bfly_apply_tilt(ctx, bfly_rx(ctx, lx), bfly_ry(ctx, ly));
}

static bfly_pt_t bfly_lerp_pt(bfly_pt_t a, bfly_pt_t b, float t) {
  bfly_pt_t p;
  p.x = a.x + (b.x - a.x) * t;
  p.y = a.y + (b.y - a.y) * t;
  return p;
}

static void bfly_fill_fan(const bfly_pt_t *pts, int n, uint16_t color) {
  if (n < 3) return;
  for (int i = 1; i < n - 1; i++) {
    sceneTri(bfly_ix(pts[0].x), bfly_ix(pts[0].y),
             bfly_ix(pts[i].x), bfly_ix(pts[i].y),
             bfly_ix(pts[i + 1].x), bfly_ix(pts[i + 1].y), color);
  }
}

/* 绕三角形重心放大一小圈，用作轻量的外发光膜。 */
static void bfly_fill_scaled_fan(const bfly_pt_t *pts, int n, float factor, uint16_t color) {
  if (n < 3) return;
  float cx = 0.0f, cy = 0.0f;
  for (int i = 0; i < n; i++) { cx += pts[i].x; cy += pts[i].y; }
  cx /= (float)n;
  cy /= (float)n;
  for (int i = 1; i < n - 1; i++) {
    float ax = cx + (pts[0].x - cx) * factor;
    float ay = cy + (pts[0].y - cy) * factor;
    float bx = cx + (pts[i].x - cx) * factor;
    float by = cy + (pts[i].y - cy) * factor;
    float dx = cx + (pts[i + 1].x - cx) * factor;
    float dy = cy + (pts[i + 1].y - cy) * factor;
    sceneTri(bfly_ix(ax), bfly_ix(ay), bfly_ix(bx), bfly_ix(by), bfly_ix(dx), bfly_ix(dy), color);
  }
}

/* 宽线：用于触角；sceneLine 只有 1px，这里用两个三角形组成细长四边形。 */
static void bfly_thick_line(float x1, float y1, float x2, float y2, float halfW, uint16_t c) {
  if (halfW < 0.65f) {
    sceneLine(bfly_ix(x1), bfly_ix(y1), bfly_ix(x2), bfly_ix(y2), c);
    return;
  }
  float dx = x2 - x1, dy = y2 - y1;
  float len = sqrtf(dx * dx + dy * dy);
  if (len < 0.01f) return;
  float nx = -dy / len * halfW;
  float ny = dx / len * halfW;
  sceneTri(bfly_ix(x1 + nx), bfly_ix(y1 + ny), bfly_ix(x2 + nx), bfly_ix(y2 + ny),
           bfly_ix(x2 - nx), bfly_ix(y2 - ny), c);
  sceneTri(bfly_ix(x1 + nx), bfly_ix(y1 + ny), bfly_ix(x2 - nx), bfly_ix(y2 - ny),
           bfly_ix(x1 - nx), bfly_ix(y1 - ny), c);
}

/* ---- 四片翼膜 ---- */
static void bfly_draw_wing(const bfly_ctx_t *ctx, const bfly_wing_t *wing,
                           float flap, float lift) {
  const bfly_kind_t *m = &BFLY_KINDS[wing->kind];
  const bfly_cfg_t *cfg = &ctx->cfg;
  const bfly_part_t *membrane = &cfg->parts[wing->kind == 0 ? BFLY_PART_FORE : BFLY_PART_HIND];
  const bfly_part_t *band = &cfg->parts[BFLY_PART_BAND];
  const bfly_part_t *vein = &cfg->parts[BFLY_PART_VEIN];
  const bfly_part_t *glow = &cfg->parts[BFLY_PART_GLOW];
  const bfly_part_t *spot = &cfg->parts[BFLY_PART_SPOT];
  float wingA = cfg->alpha;
  float light = ctx->light;
  float br = ctx->br;

  bfly_pt_t outer[2 * (BFLY_N + 1)];
  float ou[2 * (BFLY_N + 1)];
  float otv[2 * (BFLY_N + 1)];
  bfly_pt_t iu[BFLY_N];
  bfly_pt_t id[BFLY_N];
  int on = 0;
  for (int i = 0; i <= BFLY_N; i++) {
    float u = (float)i / BFLY_N;
    outer[on] = bfly_wing_pt(wing->kind, wing, flap, lift, u, m->up[i], ctx);
    ou[on] = u; otv[on] = 1.0f;
    on++;
  }
  for (int i = BFLY_N; i >= 0; i--) {
    float u = (float)i / BFLY_N;
    outer[on] = bfly_wing_pt(wing->kind, wing, flap, lift, u, -m->dn[i], ctx);
    ou[on] = u; otv[on] = 0.0f;
    on++;
  }
  for (int i = 0; i < BFLY_N; i++) {
    float u = (float)i / BFLY_N;
    iu[i] = bfly_wing_pt(wing->kind, wing, flap, lift, u, m->up[i] * 0.80f, ctx);
    id[i] = bfly_wing_pt(wing->kind, wing, flap, lift, u, -m->dn[i] * 0.80f, ctx);
  }

  // 翼缘外发光：两层略大的低亮膜，替代像素级的加色辉光。
  if (cfg->halo) {
    uint16_t glowMid = bfly_part_color(glow, 0.5f);
    float breathGlow = 0.82f + 0.26f * br;
    bfly_fill_scaled_fan(outer, on, 1.125f, bfly_shade(glowMid, light * 0.075f * breathGlow));
    bfly_fill_scaled_fan(outer, on, 1.065f, bfly_shade(glowMid, light * 0.13f * breathGlow));
  }

  // 深色翼缘带（暗边部件）＋ 内侧渐变膜；翅膀透明只作用在翼膜上。
  uint16_t bandCol = band->mode == 1 ? bfly_part_color(band, 0.5f) : band->c[0];
  bfly_fill_fan(outer, on, bfly_shade(bandCol, light * wingA));

  if (membrane->mode != 1 || membrane->axis == 0) {
    // 沿翼展渐变（或单色）：16 段径向带，与参考的沿展轴向一致。
    for (int i = 0; i < BFLY_N - 1; i++) {
      float u = ((float)i + 0.5f) / (float)BFLY_N;
      uint16_t col = bfly_shade(bfly_wing_color(membrane, u, 0.5f), light * wingA);
      sceneTri(bfly_ix(iu[i].x), bfly_ix(iu[i].y), bfly_ix(iu[i + 1].x), bfly_ix(iu[i + 1].y),
               bfly_ix(id[i + 1].x), bfly_ix(id[i + 1].y), col);
      sceneTri(bfly_ix(iu[i].x), bfly_ix(iu[i].y), bfly_ix(id[i + 1].x), bfly_ix(id[i + 1].y),
               bfly_ix(id[i].x), bfly_ix(id[i].y), col);
    }
  } else {
    // 弦向 / 对角渐变：把每条径向带再沿弦向细分 3 层，逐格取色。
    for (int i = 0; i < BFLY_N - 1; i++) {
      for (int j = 0; j < 3; j++) {
        float f0 = (float)j / 3.0f;
        float f1 = (float)(j + 1) / 3.0f;
        bfly_pt_t a = bfly_lerp_pt(id[i], iu[i], f0);
        bfly_pt_t b = bfly_lerp_pt(id[i], iu[i], f1);
        bfly_pt_t c = bfly_lerp_pt(id[i + 1], iu[i + 1], f1);
        bfly_pt_t d = bfly_lerp_pt(id[i + 1], iu[i + 1], f0);
        float u = ((float)i + 0.5f) / (float)BFLY_N;
        float tv = 0.5f * (f0 + f1);
        uint16_t col = bfly_shade(bfly_wing_color(membrane, u, tv), light * wingA);
        sceneTri(bfly_ix(a.x), bfly_ix(a.y), bfly_ix(b.x), bfly_ix(b.y),
                 bfly_ix(c.x), bfly_ix(c.y), col);
        sceneTri(bfly_ix(a.x), bfly_ix(a.y), bfly_ix(c.x), bfly_ix(c.y),
                 bfly_ix(d.x), bfly_ix(d.y), col);
      }
    }
  }

  // 放射翅脉：从翼根向外，越靠翼根越明显；支持按部件渐变轴取色。
  for (int n = 0; n < m->nveins; n++) {
    float v0 = m->veins[n];
    bfly_pt_t prev = { 0, 0 };
    float prevU = 0.0f, prevV = 0.0f;
    for (int i = 0; i <= 8; i++) {
      float u = 0.10f + (float)i / 8.0f * 0.84f;
      float v = v0 * u * (0.85f + 0.30f * u);
      bfly_pt_t p = bfly_wing_pt(wing->kind, wing, flap, lift, u, v, ctx);
      if (i > 0) {
        float mu = 0.5f * (prevU + u);
        float mv = 0.5f * (prevV + v);
        int idx = (int)lroundf(mu * BFLY_N);
        if (idx < 0) idx = 0;
        if (idx > BFLY_N) idx = BFLY_N;
        float tv = bfly_fclamp((mv + m->dn[idx]) / (m->up[idx] + m->dn[idx]), 0.0f, 1.0f);
        uint16_t vc = bfly_shade(bfly_wing_color(vein, mu, tv), light * 0.88f);
        sceneLine(bfly_ix(prev.x), bfly_ix(prev.y), bfly_ix(p.x), bfly_ix(p.y), vc);
      }
      prev = p; prevU = u; prevV = v;
    }
  }

  // 翼缘白斑：上、下翼缘各四颗，靠近外缘；外层柔光 + 芯部亮点。
  for (int s = 0; s < 4; s++) {
    float u0 = m->spots[s];
    int idx = (int)lroundf(u0 * BFLY_N);
    if (idx < 0) idx = 0;
    if (idx > BFLY_N) idx = BFLY_N;
    float us[2] = { u0 - 0.012f, u0 + 0.012f };
    float vs[2] = { m->up[idx] * m->dot, -m->dn[idx] * m->dot };
    for (int k = 0; k < 2; k++) {
      bfly_pt_t p = bfly_wing_pt(wing->kind, wing, flap, lift, us[k], vs[k], ctx);
      float tv = bfly_fclamp((vs[k] + m->dn[idx]) / (m->up[idx] + m->dn[idx]), 0.0f, 1.0f);
      uint16_t sc = bfly_wing_color(spot, us[k], tv);
      float rf = m->spotR * ctx->k;
      if (rf < 0.8f) rf = 0.8f;
      int rad = (int)lroundf(rf);
      int rg = (int)lroundf(rf * 2.4f);
      if (rg < 2) rg = 2;
      if (rad < 1) rad = 1;
      sceneCircle(bfly_ix(p.x), bfly_ix(p.y), rg, bfly_shade(sc, light * 0.26f));
      sceneCircle(bfly_ix(p.x), bfly_ix(p.y), rad, bfly_shade(sc, light * 0.92f));
    }
  }

  // 翼缘高光：沿外缘一圈发光描边；关闭翼缘辉光时改为一圈暗而细的边。
  float rimK = cfg->halo ? (0.68f + 0.30f * br) : 0.34f;
  for (int i = 0; i < on; i++) {
    int j = (i + 1) % on;
    float um = 0.5f * (ou[i] + ou[j]);
    float tvm = 0.5f * (otv[i] + otv[j]);
    uint16_t rc = bfly_shade(bfly_wing_color(glow, um, tvm), light * rimK);
    sceneLine(bfly_ix(outer[i].x), bfly_ix(outer[i].y), bfly_ix(outer[j].x), bfly_ix(outer[j].y), rc);
  }
}

/* ---- 身体：分段腹部 / 胸节 / 头节 / 复眼 / 触角 ---- */
static void bfly_draw_body(const bfly_ctx_t *ctx) {
  const bfly_cfg_t *cfg = &ctx->cfg;
  const bfly_part_t *body = &cfg->parts[BFLY_PART_BODY];
  const bfly_part_t *glow = &cfg->parts[BFLY_PART_GLOW];
  const bfly_part_t *ant = &cfg->parts[BFLY_PART_ANT];
  float light = ctx->light;
  float k = ctx->k;

  bfly_pt_t ab[26];
  float alx[26], aly[26];
  int an = 0;
  for (int i = 0; i <= 12; i++) {
    float s = (float)i / 12.0f;
    float ly = -26.0f + s * 160.0f;
    float hw = 19.0f * powf(1.0f - s, 0.58f);
    alx[an] = -hw; aly[an] = ly;
    ab[an] = bfly_local_pt(ctx, alx[an], aly[an]);
    an++;
  }
  for (int i = 12; i >= 0; i--) {
    float s = (float)i / 12.0f;
    float ly = -26.0f + s * 160.0f;
    float hw = 19.0f * powf(1.0f - s, 0.58f);
    alx[an] = hw; aly[an] = ly;
    ab[an] = bfly_local_pt(ctx, alx[an], aly[an]);
    an++;
  }

  uint16_t bodyBase = bfly_body_color(body, 0.0f, 0.0f);
  uint16_t bodyHi = sceneMix(bodyBase, sceneRGB(104, 146, 184), 0.55f);
  bfly_pt_t abCenter = bfly_local_pt(ctx, 0.0f, -26.0f);
  float tiltY = ctx->cosP > 0.35f ? ctx->cosP : 0.35f;

  // 腹部逐三角取色，让「头→尾 / 左右 / 对角」渐变在固件上也能读出来。
  for (int i = 0; i < an; i++) {
    int j = (i + 1) % an;
    float clx = (alx[0] * 0 + alx[i] + alx[j]) / 3.0f;
    float cly = (-26.0f + aly[i] + aly[j]) / 3.0f;
    uint16_t col = bfly_shade(bfly_body_color(body, clx, cly), light);
    sceneTri(bfly_ix(abCenter.x), bfly_ix(abCenter.y), bfly_ix(ab[i].x), bfly_ix(ab[i].y),
             bfly_ix(ab[j].x), bfly_ix(ab[j].y), col);
  }

  // 腹部边缘冷光与节间暗沟。
  uint16_t edgeCol = bfly_shade(sceneMix(bodyBase, bodyHi, 0.30f), light);
  for (int i = 0; i < an; i++) {
    const bfly_pt_t *a = &ab[i];
    const bfly_pt_t *b = &ab[(i + 1) % an];
    sceneLine(bfly_ix(a->x), bfly_ix(a->y), bfly_ix(b->x), bfly_ix(b->y), edgeCol);
  }
  for (int i = 1; i <= 8; i++) {
    float ly = -24.0f + (float)i * 17.5f;
    float s = (ly + 26.0f) / 160.0f;
    float hw = 19.0f * powf(1.0f - s > 0.02f ? 1.0f - s : 0.02f, 0.58f) * 0.92f;
    bfly_pt_t l = bfly_local_pt(ctx, -hw, ly);
    bfly_pt_t c = bfly_local_pt(ctx, 0.0f, ly + 3.0f);
    bfly_pt_t r = bfly_local_pt(ctx, hw, ly);
    uint16_t grooveSrc = bfly_body_color(body, 0.0f, ly);
    uint16_t groove = bfly_shade(sceneMix(grooveSrc, sceneRGB(0, 0, 0), 0.60f), light);
    uint16_t glint = bfly_shade(sceneMix(grooveSrc, bodyHi, 0.18f), light);
    sceneLine(bfly_ix(l.x), bfly_ix(l.y), bfly_ix(c.x), bfly_ix(c.y), groove);
    sceneLine(bfly_ix(c.x), bfly_ix(c.y), bfly_ix(r.x), bfly_ix(r.y), groove);
    sceneLine(bfly_ix(l.x), bfly_ix(l.y + 1), bfly_ix(r.x), bfly_ix(r.y + 1), glint);
  }

  // 胸节 + 左侧柔和高光。
  uint16_t thoraxCol = bfly_body_color(body, 0.0f, -68.0f);
  bfly_pt_t thoraxPt = bfly_local_pt(ctx, 0.0f, -68.0f);
  sceneEllipse(bfly_ix(thoraxPt.x), bfly_ix(thoraxPt.y),
               (int)lroundf(26.0f * k), (int)lroundf(42.0f * k * tiltY), bfly_shade(thoraxCol, light));
  bfly_pt_t thoraxHiPt = bfly_local_pt(ctx, -6.0f, -74.0f);
  sceneEllipse(bfly_ix(thoraxHiPt.x), bfly_ix(thoraxHiPt.y),
               (int)lroundf(9.0f * k), (int)lroundf(25.0f * k * tiltY),
               bfly_shade(sceneMix(thoraxCol, bodyHi, 0.34f), light));

  // 头节 + 复眼 + 高光。
  uint16_t headCol = bfly_body_color(body, 0.0f, -116.0f);
  bfly_pt_t headPt = bfly_local_pt(ctx, 0.0f, -116.0f);
  sceneEllipse(bfly_ix(headPt.x), bfly_ix(headPt.y),
               (int)lroundf(16.5f * k), (int)lroundf(16.5f * k * tiltY), bfly_shade(headCol, light));
  uint16_t eyeCol = bfly_shade(sceneMix(bfly_body_color(body, 8.6f, -113.0f), sceneRGB(0, 0, 0), 0.58f), light);
  uint16_t antTip = bfly_part_color(ant, 1.0f);
  uint16_t eyeGlint = bfly_shade(sceneMix(antTip, sceneRGB(255, 255, 255), 0.45f), light * 0.92f);
  for (int side = -1; side <= 1; side += 2) {
    bfly_pt_t eyePt = bfly_local_pt(ctx, (float)side * 8.6f, -113.0f);
    sceneEllipse(bfly_ix(eyePt.x), bfly_ix(eyePt.y),
                 (int)lroundf(6.6f * k), (int)lroundf(7.0f * k * tiltY), eyeCol);
    int hr = (int)lroundf(2.0f * k);
    if (hr < 1) hr = 1;
    bfly_pt_t glintPt = bfly_local_pt(ctx, (float)side * 7.6f, -115.6f);
    sceneCircle(bfly_ix(glintPt.x), bfly_ix(glintPt.y), hr, eyeGlint);
  }

  // 触角：宽而暗的底描边 + 细亮线，叠加一圈微光；支持根→尖渐变。
  uint16_t antDarkCol = bfly_shade(sceneMix(bfly_part_color(ant, 0.0f), sceneRGB(0, 0, 0), 0.68f), light * 0.60f);
  uint16_t glowEdge = bfly_shade(bfly_part_color(glow, 0.5f), light * 0.44f);
  for (int side = -1; side <= 1; side += 2) {
    float p0x = (float)side * 4.0f, p0y = -126.0f;
    float p1x = (float)side * 9.0f, p1y = -153.0f;
    float p2x = (float)side * 27.0f, p2y = -178.0f;
    bfly_pt_t prev = { 0, 0 };
    for (int i = 0; i <= 10; i++) {
      float s = (float)i / 10.0f;
      float m = 1.0f - s;
      float lx = m * m * p0x + 2.0f * m * s * p1x + s * s * p2x;
      float ly = m * m * p0y + 2.0f * m * s * p1y + s * s * p2y;
      bfly_pt_t p = bfly_local_pt(ctx, lx, ly);
      if (i > 0) {
        uint16_t ac = bfly_shade(bfly_part_color(ant, s), light * 0.96f);
        bfly_thick_line(prev.x, prev.y, p.x, p.y, (float)ctx->size * 0.015f, glowEdge);
        bfly_thick_line(prev.x, prev.y, p.x, p.y, (float)ctx->size * 0.0095f, antDarkCol);
        bfly_thick_line(prev.x, prev.y, p.x, p.y, (float)ctx->size * 0.0065f, ac);
      }
      prev = p;
    }
    int gr = (int)lroundf(3.6f * k);
    int cr = (int)lroundf(3.1f * k);
    if (gr < 2) gr = 2;
    if (cr < 1) cr = 1;
    sceneCircle(bfly_ix(prev.x), bfly_ix(prev.y), gr, glowEdge);
    sceneCircle(bfly_ix(prev.x), bfly_ix(prev.y), cr,
                bfly_shade(sceneMix(antTip, sceneRGB(255, 255, 255), 0.45f), light * 0.96f));
  }
}

/* ---- 96 颗共享粒子池：下扑时从翼缘洒落，随后按屏幕坐标积分、淡出 ---- */
static void bfly_spawn_mote(const bfly_ctx_t *ctx, int owner, int wingIndex,
                            float flap, float lift) {
  const bfly_wing_t *w = &BFLY_WINGS[wingIndex & 3];
  const bfly_kind_t *meta = &BFLY_KINDS[w->kind];
  const bfly_part_t *part = &ctx->cfg.parts[w->kind == 0 ? BFLY_PART_FORE : BFLY_PART_HIND];
  float u = 0.55f + 0.45f * bfly_rand01();
  int idx = (int)lroundf(u * BFLY_N);
  if (idx < 0) idx = 0;
  if (idx > BFLY_N) idx = BFLY_N;
  int upper = bfly_rand01() < 0.5f;
  float env = upper ? meta->up[idx] : meta->dn[idx];
  float v = (upper ? 1.0f : -1.0f) * env * 0.93f;
  float tv = bfly_fclamp((v + meta->dn[idx]) / (meta->up[idx] + meta->dn[idx]), 0.0f, 1.0f);
  bfly_pt_t p = bfly_wing_pt(w->kind, w, flap, lift, u, v, ctx);
  uint16_t pc = bfly_wing_color(part, u, tv);
  float cr = (float)((pc >> 11) & 31) / 31.0f;
  float cg = (float)((pc >> 5) & 63) / 63.0f;
  float cb = (float)(pc & 31) / 31.0f;
  cr = bfly_fclamp(cr * 1.15f + 0.04f, 0.0f, 1.0f);
  cg = bfly_fclamp(cg * 1.15f + 0.04f, 0.0f, 1.0f);
  cb = bfly_fclamp(cb * 1.15f + 0.04f, 0.0f, 1.0f);
  float dx = p.x - (float)ctx->x;
  float dy = p.y - (float)ctx->y;
  float dl = sqrtf(dx * dx + dy * dy);
  if (dl < 0.001f) dl = 0.001f;
  float spd = ctx->cfg.partSpeed * ctx->k * (0.55f + 0.55f * bfly_rand01());
  float vx = dx / dl * spd * 0.85f + (bfly_rand01() - 0.5f) * spd * 0.45f;
  float vy = dy / dl * spd * 0.85f - spd * 0.30f + (bfly_rand01() - 0.5f) * spd * 0.45f;
  float life = ctx->cfg.partLife * (0.75f + 0.5f * bfly_rand01());
  float sz = ctx->cfg.partSize * ctx->k * (0.7f + 0.6f * bfly_rand01());
  float ph = bfly_rand01() * 6.2832f;
  bflyPoolSpawn(owner, p.x, p.y, vx, vy, life, sz, 10.0f * ctx->k, cr, cg, cb, ph);
}

static void elButterfly(int x, int y, int size, uint16_t c, float tt, float speed, float phase,
                        const float *cfg, int owner = 0) {
  (void)c;
  // 首页「蝴蝶大小」全局覆盖（内置呼吸蝴蝶 / 单蝴蝶 DIY 场景）；0 = 不覆盖。
  const int liveSize = bflyLiveSizeOverride();
  if (liveSize > 0) size = liveSize;
  if (size < 4) return;
  // 首页调参（内置呼吸蝴蝶 / 单蝴蝶 DIY 场景）通过 AppState.bflyCfg 全局覆盖；
  // 没有下发覆盖时使用调用方传入的配置（元素默认 / DIY 生成的 bflyCfg）。
  const float *liveCfg = bflyLiveConfigOverride();
  if (liveCfg) cfg = liveCfg;
  float k = (float)size / 180.0f;
  if (k < 0.02f) return;

  bfly_ctx_t ctx;
  ctx.x = x;
  ctx.y = y;
  ctx.size = size;
  ctx.k = k;
  ctx.c = c;
  ctx.cfg = bfly_cfg_parse(cfg);

  // 设备支持时 IMU 倾斜 / BOOT 覆盖自动生效；否则 live 模块给合成慢摆。
  int haloOverride = bflyLiveHaloOverride();
  if (haloOverride >= 0) ctx.cfg.halo = haloOverride > 0 ? 1 : 0;
  bflyLiveReportHalo(ctx.cfg.halo);
  ctx.mirror = bflyLiveMirror();
  float roll = 0.0f, pitch = 0.0f;
  bflyLiveGetTilt(&roll, &pitch);
  ctx.cosR = cosf(roll);
  ctx.sinR = sinf(roll);
  ctx.cosP = cosf(pitch);

  float t = tt * (speed > 0.05f ? speed : 0.05f) + phase * 0.35f;
  float br = 0.5f - 0.5f * cosf(BFLY_TAU * t / ctx.cfg.breathS);
  ctx.br = br;
  ctx.light = bfly_fclamp((ctx.cfg.bright / 255.0f) * (0.78f + 0.34f * br), 0.0f, 1.0f);

  // 受惊快扇：用 burst 积分连续推进振翅相位，不产生相位跳变。
  float flapTime = t + 1.6f * bflyLiveBurstIntegral();
  float flapAngle = BFLY_TAU * ctx.cfg.flapHz * flapTime;
  float flap = 0.55f + 0.42f * sinf(flapAngle) + 0.10f * (br - 0.5f);
  float flapH = flap - 0.16f;
  float lift = 13.0f * sinf(flap);
  ctx.bob = (sinf(flapAngle + 1.1f) * 3.0f + sinf(t * 0.43f) * 5.0f) * k;

  // 粒子池：共享 96 颗；只推进一次 / 帧，同帧多个蝴蝶各自生成 / 绘制自己的 owner。
  float pdt = bflyPoolUseFrame(tt);
  if (!ctx.cfg.particles) {
    bflyPoolClearOwner(owner);
  } else {
    bool down = cosf(flapAngle) < -0.05f;
    int nspawn = bflyPoolEmit(owner, ctx.cfg.partRate, pdt, down);
    for (int e = 0; e < nspawn; e++) {
      int wi = bflyPoolNextWing(owner);
      float wf = BFLY_WINGS[wi & 3].kind == 0 ? flap : flapH;
      bfly_spawn_mote(&ctx, owner, wi, wf, lift);
    }
  }

  for (int i = 0; i < 4; i++) {
    const bfly_wing_t *w = &BFLY_WINGS[i];
    bfly_draw_wing(&ctx, w, w->kind == 0 ? flap : flapH, lift);
  }
  bfly_draw_body(&ctx);
  // 粒子存屏幕坐标、不再跟随倾斜（与参考一致），在身体之后绘制。
  bflyPoolDrawOwner(owner, ctx.cfg.partGlow);
}
