/**
 * 生物 · 橡皮泥鱼群（固件元素包）。
 *
 * 参考 cyper-prism-scene/clay-fish 的「分件橡皮泥胖鱼」：
 *   - 每条鱼由头 / 胖身体 / 口鼻 / 尾柄 / 上下两瓣扇尾 / 背鳍 / 胸鳍拼成，
 *     腮、肚皮、脸颊、小嘴、舌头、黑豆瞳孔与两颗高光都是单独的一层；
 *   - 四槽配色：每槽可单色 / 双色渐变（头→尾 / 背→腹），身体按序号轮槽，
 *     头与口鼻、尾与鱼鳍从另外三槽里固定种子抽取（与参考 fish.c 相同）；
 *   - 轨迹与摆尾沿用参考 fish.c 的固定种子 0x51F15EED 与四条正弦参数，
 *     三条 IMU 开关分别控制分层视差 / 倾斜重力 / 晃动惊散；
 *   - 每 8 秒自动撒一把鱼食（cfFoodNum 粒），鱼会各自认领最近的一粒、
 *     转头追食并吃掉；不依赖不存在的 BOOT 按键 API；
 *   - 全部使用 scene_gfx 的椭圆 / 三角 / 线段图元：每条鱼约 57 个椭圆 +
 *     60 个叶形三角鳍片 + 18 条线（5 条约 675 个图元，10 条约 1350 个），
 *     尾 / 背鳍 / 胸鳍是旋转后的 15 点叶形三角扇，不逐像素绘制。
 *
 * 配置数组：41 个 float，索引见 CF_CFG_*，顺序与 clay-fish.js 的
 * configValues() / element_scene_cfg.h 完全一致。cfg 可为 nullptr（回退默认）。
 * 首页覆盖通过 elemCfgGet(ELEM_CFG_FISH) 生效。
 * 动画时间：time = tt * speed * cfg[CF_CFG_SPEED]（tt 已乘场景速度，
 * speed 为元素通用速度；按约定 cfSpeed 是鱼群游速唯一配置，通用 speed 保持 1.0）。
 */
#pragma once

/** 元素唯一 ID（JS/C++ 共用）：creatures&ClayFishHolo001 */
#define EL_UID_CLAY_FISH "creatures&ClayFishHolo001"

#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include <math.h>
#include <stdint.h>

#define CF_CFG_LEN 41
#define CF_CFG_COUNT 0
#define CF_CFG_SIZE 1
#define CF_CFG_SPEED 2
#define CF_CFG_BRIGHT 3
#define CF_CFG_FOOD 4
#define CF_CFG_IMU_PAR 5
#define CF_CFG_IMU_GRAV 6
#define CF_CFG_IMU_SCARE 7
#define CF_CFG_MIRROR 8
#define CF_CFG_SLOT0 9
#define CF_CFG_SLOT_STRIDE 8

#define CF_MAX_FISH 10
#define CF_MAX_FOOD 8
#define CF_TAU 6.283185307f

/* 与 clay-fish.js 的 DEFAULTS 完全一致的默认配置（cfg == nullptr 时使用）。 */
static const float CF_DEFAULT_CFG[CF_CFG_LEN] = {
  5.0f, 1.0f, 1.0f, 255.0f, 4.0f, 1.0f, 1.0f, 1.0f, 0.0f,
  0.0f, 0.0f, 255.0f, 92.0f, 138.0f, 217.0f, 42.0f, 106.0f,
  0.0f, 0.0f, 255.0f, 210.0f, 63.0f, 240.0f, 140.0f, 26.0f,
  0.0f, 0.0f, 47.0f, 220.0f, 192.0f, 15.0f, 158.0f, 138.0f,
  0.0f, 0.0f, 168.0f, 107.0f, 255.0f, 108.0f, 60.0f, 224.0f,
};

/* 参考 fish.c 的固定种子（0x51F15EED 的 xorshift32）预生成；顺序 / 数值与
   clay-fish.js 的 SEEDS 一一对应：z, ax, ay, w1..w4, p1..p4, wf, ls, fs, ox, oy,
   ci, ch, ct。放 flash 常量，不占运行期 RAM。 */
typedef struct {
  float z, ax, ay, w1, w2, w3, w4, p1, p2, p3, p4, wf, ls, fs, ox, oy;
  uint8_t ci, ch, ct;
} cf_seed_t;

static const cf_seed_t CF_SEEDS[CF_MAX_FISH] = {
  { 0.5868683f, 0.2442272f, 0.2116636f, 0.1155090f, 0.0881608f, 0.0341445f, 0.0286189f, 4.1739422f, 0.7905686f, 0.8754087f, 2.7471914f, 1.1474612f, 0.9126114f, 0.8001331f, -0.1506224f, -0.0491175f, 0, 1, 1 },
  { 0.6756393f, 0.2562113f, 0.2220498f, 0.1322214f, 0.0888119f, 0.0507443f, 0.0445548f, 4.8269144f, 1.0994923f, 1.7912255f, 3.6475494f, 1.2513978f, 0.9880806f, 0.9742802f, -0.1158582f, 0.0691358f, 1, 2, 3 },
  { 0.9952423f, 0.2993577f, 0.2594433f, 0.0890227f, 0.1013192f, 0.0338268f, 0.0449602f, 4.3283901f, 0.4857742f, 0.3332686f, 1.7620664f, 1.2069829f, 1.0350416f, 0.9613845f, 0.0682357f, -0.0479634f, 2, 0, 1 },
  { 0.5141293f, 0.2344075f, 0.2031531f, 0.0859964f, 0.0847252f, 0.0473163f, 0.0444673f, 2.8011246f, 0.1401667f, 6.0592556f, 2.7874959f, 1.1207968f, 1.0923803f, 0.8872802f, 0.0757135f, -0.0466945f, 3, 1, 0 },
  { 0.9067524f, 0.2874116f, 0.2490900f, 0.1075573f, 0.1029598f, 0.0332761f, 0.0413968f, 2.5266911f, 3.5958517f, 5.5862169f, 4.4746995f, 1.0049342f, 1.0279341f, 0.9636913f, 0.0552427f, -0.0558983f, 0, 3, 2 },
  { 0.9439799f, 0.2924373f, 0.2534456f, 0.1130682f, 0.1142724f, 0.0480629f, 0.0348628f, 6.0025043f, 6.1162454f, 3.1778270f, 2.0107810f, 0.9014067f, 1.1154808f, 0.9872246f, -0.0561496f, -0.1647794f, 1, 0, 3 },
  { 0.4775610f, 0.2294707f, 0.1988746f, 0.0961113f, 0.1013427f, 0.0333584f, 0.0444194f, 5.1330334f, 2.9137021f, 2.0584543f, 1.2121755f, 1.1855285f, 1.1185145f, 0.8179708f, -0.0727235f, 0.1527484f, 2, 3, 1 },
  { 0.4980635f, 0.2322386f, 0.2012734f, 0.1027860f, 0.0646628f, 0.0340035f, 0.0294555f, 0.8625597f, 3.6119664f, 0.1473460f, 2.2176984f, 1.1885432f, 1.0252540f, 0.9773519f, -0.0214662f, -0.1465053f, 3, 1, 0 },
  { 0.9297379f, 0.2905146f, 0.2517793f, 0.0758897f, 0.0725907f, 0.0368304f, 0.0455058f, 1.6968262f, 3.7410331f, 3.3967462f, 0.2358368f, 0.9498712f, 0.8913743f, 0.8899925f, -0.1505400f, 0.1399229f, 0, 1, 3 },
  { 0.6204033f, 0.2487544f, 0.2155872f, 0.0828909f, 0.0918621f, 0.0328352f, 0.0398381f, 5.3444172f, 4.8114311f, 2.0932760f, 2.7041943f, 0.8599165f, 1.1162204f, 0.9658787f, 0.0766409f, -0.1418261f, 1, 3, 3 },
};

/* ------------------------------------------------------------------ */
/* 配置解析与配色                                                      */
/* ------------------------------------------------------------------ */

typedef struct {
  int mode, axis;
  float a[3], b[3];
} cf_pal_t;

typedef struct {
  int count, foodNum, imuPar, imuGrav, imuScare, mirror;
  float fishSize, speed, bright;
  cf_pal_t pal[4];
} cf_cfg_t;

static inline float cf_clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static inline int cf_roundi(float v) {
  return (int)floorf(v + 0.5f);
}

static inline uint8_t cf_u8(float v) {
  int n = (int)floorf(v + 0.5f);
  if (n < 0) n = 0;
  if (n > 255) n = 255;
  return (uint8_t)n;
}

static inline uint16_t cf_rgb(float r, float g, float b) {
  return sceneRGB(cf_u8(r), cf_u8(g), cf_u8(b));
}

static inline uint16_t cf_mix_white(uint16_t c, float t) {
  return sceneMix(c, sceneRGB(255, 246, 234), cf_clampf(t, 0.0f, 1.0f));
}

static inline uint16_t cf_mix_dark(uint16_t c, float t) {
  return sceneMix(c, sceneRGB(26, 6, 34), cf_clampf(t, 0.0f, 1.0f));
}

static cf_cfg_t cf_parse_cfg(const float *src) {
  const float *s = src ? src : CF_DEFAULT_CFG;
  cf_cfg_t c;
  int n = cf_roundi(s[CF_CFG_COUNT]);
  if (n < 1) n = 1;
  if (n > CF_MAX_FISH) n = CF_MAX_FISH;
  c.count = n;
  c.fishSize = cf_clampf(s[CF_CFG_SIZE], 0.5f, 1.8f);
  c.speed = cf_clampf(s[CF_CFG_SPEED], 0.2f, 2.0f);
  c.bright = cf_clampf(s[CF_CFG_BRIGHT], 40.0f, 255.0f);
  n = cf_roundi(s[CF_CFG_FOOD]);
  if (n < 1) n = 1;
  if (n > CF_MAX_FOOD) n = CF_MAX_FOOD;
  c.foodNum = n;
  c.imuPar = s[CF_CFG_IMU_PAR] > 0.5f ? 1 : 0;
  c.imuGrav = s[CF_CFG_IMU_GRAV] > 0.5f ? 1 : 0;
  c.imuScare = s[CF_CFG_IMU_SCARE] > 0.5f ? 1 : 0;
  c.mirror = s[CF_CFG_MIRROR] > 0.5f ? 1 : 0;
  for (int i = 0; i < 4; i++) {
    const int o = CF_CFG_SLOT0 + i * CF_CFG_SLOT_STRIDE;
    c.pal[i].mode = s[o] > 0.5f ? 1 : 0;
    c.pal[i].axis = s[o + 1] > 0.5f ? 1 : 0;
    for (int k = 0; k < 3; k++) {
      c.pal[i].a[k] = cf_clampf(s[o + 2 + k], 0.0f, 255.0f);
      c.pal[i].b[k] = cf_clampf(s[o + 5 + k], 0.0f, 255.0f);
    }
  }
  return c;
}

/* 单槽基础色：单色 / 双色渐变（按鱼身局部 u/v 插值），再整体乘亮度 gain。 */
static uint16_t cf_pal_at(const cf_pal_t *p, float u, float v, float gain) {
  float r = p->a[0];
  float g = p->a[1];
  float b = p->a[2];
  if (p->mode) {
    float t = p->axis == 0 ? (0.452f - u) / 0.847f : v * 2.94f + 0.5f;
    t = cf_clampf(t, 0.0f, 1.0f);
    t = t * t * (3.0f - 2.0f * t);
    r += (p->b[0] - r) * t;
    g += (p->b[1] - g) * t;
    b += (p->b[2] - b) * t;
  }
  return cf_rgb(r * gain, g * gain, b * gain);
}

/* ------------------------------------------------------------------ */
/* 坐标 / 视图 / 姿态                                                   */
/* ------------------------------------------------------------------ */

typedef struct {
  int x, y;      /* 元素中心（320 逻辑坐标） */
  float k;       /* size / 240：480 设计坐标 → 320 逻辑 */
  int mirror;    /* 元素内镜像（额外翻转；全局 MIRROR_X 由 scene_gfx 处理） */
} cf_view_t;

typedef struct {
  int idx;
  float x, y, ang, S, wph, z, chase;
} cf_fish_t;

typedef struct {
  const cf_seed_t *sd;
  int idx;
  float x, y, ang, S, fsc, ca, sa, wph;
  float gain, chase, scare;
  float tailA, pecA, dorA, headBob, headBreath;
} cf_pose_t;

static inline float cf_dev_x(const cf_view_t *v, float rx) {
  if (v->mirror) rx = 480.0f - rx;
  return (float)v->x + (rx - 240.0f) * v->k;
}

static inline float cf_dev_y(const cf_view_t *v, float ry) {
  return (float)v->y + (ry - 240.0f) * v->k;
}

static inline int cf_ix(float v) {
  return (int)floorf(v + 0.5f);
}

static inline void cf_ell(const cf_view_t *v, float dx, float dy, float rx, float ry, uint16_t col) {
  int irx = (int)(rx * v->k + 0.5f);
  int iry = (int)(ry * v->k + 0.5f);
  if (irx < 1) irx = 1;
  if (iry < 1) iry = 1;
  sceneEllipse(cf_ix(cf_dev_x(v, dx)), cf_ix(cf_dev_y(v, dy)), irx, iry, col);
}

static inline void cf_line_d(const cf_view_t *v, float ax, float ay, float bx, float by, uint16_t col) {
  sceneLine(cf_ix(cf_dev_x(v, ax)), cf_ix(cf_dev_y(v, ay)),
            cf_ix(cf_dev_x(v, bx)), cf_ix(cf_dev_y(v, by)), col);
}

/* 鱼身局部 (u: 头方向, v: 腹方向) → 480 设计坐标（随鱼身位置 / 朝向 / fsc 摆动）。 */
static inline void cf_map(const cf_pose_t *p, float u, float v, float *dx, float *dy) {
  float lx = u * p->S;
  float ly = v * p->S * p->fsc;
  *dx = p->x + lx * p->ca - ly * p->sa;
  *dy = p->y + lx * p->sa + ly * p->ca;
}

static inline void cf_rot(float ang, float x, float y, float *ox, float *oy) {
  float c = cosf(ang), s = sinf(ang);
  *ox = x * c - y * s;
  *oy = x * s + y * c;
}

/* 整数 hash（与 JS ihash 同一套常数，用来给鱼食撒点）。 */
static float cf_hash(uint32_t ix, uint32_t iy) {
  uint32_t h = ix * 374761393u + iy * 668265263u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return (float)h / 4294967296.0f;
}

/* ------------------------------------------------------------------ */
/* 分件画笔                                                             */
/* ------------------------------------------------------------------ */

/*
 * 一团圆泥：右下暗边 + 本体 +（渐变时）朝 A 侧偏移的小亮团 + 左上高光。
 * 鳍片由 2~3 颗这样的圆泥团沿旋转后的轴线叠出来，尾巴 / 背鳍 / 胸鳍都靠它。
 */
static void cf_blob(const cf_view_t *v, const cf_pose_t *p, const cf_pal_t *pal,
                    float u, float vv, float r, int layers) {
  float dx, dy;
  cf_map(p, u, vv, &dx, &dy);
  const float S = p->S;
  const float rx = r * S;
  const float ry = r * S * p->fsc;
  uint16_t c = cf_pal_at(pal, u, vv, p->gain);
  if (layers >= 2) {
    cf_ell(v, dx + rx * 0.10f, dy + ry * 0.18f, rx * 1.02f, ry * 1.02f, cf_mix_dark(c, 0.52f));
  }
  cf_ell(v, dx, dy, rx, ry, c);
  if (pal->mode == 1) {
    float ax, ay;
    float pu = u, pv = vv;
    if (pal->axis == 0) {
      ax = p->ca * rx * 0.30f;
      ay = p->sa * rx * 0.30f;
      pu = u + r * 0.30f;
    } else {
      ax = p->sa * ry * 0.32f;
      ay = -p->ca * ry * 0.32f;
      pv = vv - r * 0.32f;
    }
    cf_ell(v, dx + ax, dy + ay, rx * 0.70f, ry * 0.72f, cf_pal_at(pal, pu, pv, p->gain));
  }
  cf_ell(v, dx - rx * 0.34f, dy - ry * 0.38f, rx * 0.44f, ry * 0.27f, cf_mix_white(c, 0.25f));
  if (layers >= 3) {
    cf_ell(v, dx - rx * 0.42f, dy - ry * 0.44f, rx * 0.19f, ry * 0.10f, cf_mix_white(c, 0.50f));
  }
}

/*
 * 软陶鳍片：根窄梢宽、末端包成圆头的叶形。用 480 设计坐标的 15 点轮廓做三角扇，
 * 每个三角按质心取渐变 + 屏幕左上光方向的明暗，边缘形状与 JS 的 leafPath 对齐；
 * 比几颗圆泥团的「葡萄串」更像参考里的扇尾 / 锥形背鳍 / 扁胸鳍。
 */
typedef struct {
  float rootX, rootY, ux, uy, nx, ny, L, rRoot, rTip, cap;
} cf_leaf_t;

static void cf_leaf_init(cf_leaf_t *lf, float rootX, float rootY, float dx, float dy,
                         float rRoot, float rTip, float cap) {
  float L = sqrtf(dx * dx + dy * dy);
  if (L < 0.0001f) L = 0.0001f;
  lf->rootX = rootX;
  lf->rootY = rootY;
  lf->ux = dx / L;
  lf->uy = dy / L;
  lf->nx = -lf->uy;
  lf->ny = lf->ux;
  lf->L = L;
  lf->rRoot = rRoot;
  lf->rTip = rTip;
  lf->cap = cap;
}

static int cf_leaf_outline(const cf_leaf_t *lf, float *pu, float *pv) {
  int n = 0;
  const float back = lf->rRoot * 0.55f;
  pu[n] = lf->rootX - lf->ux * back;
  pv[n] = lf->rootY - lf->uy * back;
  n++;
  for (int k = 0; k <= 4; k++) {
    const float t = (float)k / 4.0f;
    const float s = t * t * (3.0f - 2.0f * t);
    const float w = lf->rRoot + (lf->rTip - lf->rRoot) * s;
    pu[n] = lf->rootX + lf->ux * lf->L * t + lf->nx * w;
    pv[n] = lf->rootY + lf->uy * lf->L * t + lf->ny * w;
    n++;
  }
  for (int k = 1; k <= 4; k++) {
    const float a = 3.14159265358979f * (float)k / 5.0f;
    const float w = lf->rTip * cosf(a);
    const float ext = lf->rTip * lf->cap * sinf(a);
    pu[n] = lf->rootX + lf->ux * (lf->L + ext) + lf->nx * w;
    pv[n] = lf->rootY + lf->uy * (lf->L + ext) + lf->ny * w;
    n++;
  }
  for (int k = 4; k >= 0; k--) {
    const float t = (float)k / 4.0f;
    const float s = t * t * (3.0f - 2.0f * t);
    const float w = lf->rRoot + (lf->rTip - lf->rRoot) * s;
    pu[n] = lf->rootX + lf->ux * lf->L * t - lf->nx * w;
    pv[n] = lf->rootY + lf->uy * lf->L * t - lf->ny * w;
    n++;
  }
  return n;
}

static void cf_leaf_fin(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal,
                        float rootU, float rootV, float dx, float dy,
                        float rRoot, float rTip, float cap, int nrays) {
  cf_leaf_t lf;
  cf_leaf_init(&lf, rootU, rootV, dx, dy, rRoot, rTip, cap);
  float lu[20], lv[20];
  const int n = cf_leaf_outline(&lf, lu, lv);
  const float cLu = lf.rootX + lf.ux * lf.L * 0.60f;
  const float cLv = lf.rootY + lf.uy * lf.L * 0.60f;
  float cdx, cdy;
  cf_map(p, cLu, cLv, &cdx, &cdy);
  const float leafRx = (lf.L * 0.62f + lf.rTip) * p->S;
  const float leafRy = lf.rTip * 1.12f * p->S * p->fsc;

  for (int i = 0; i < n; i++) {
    const int j = (i + 1) % n;
    float ax, ay, bx, by;
    cf_map(p, lu[i], lv[i], &ax, &ay);
    cf_map(p, lu[j], lv[j], &bx, &by);
    const float cu = (cLu + lu[i] + lu[j]) / 3.0f;
    const float cv = (cLv + lv[i] + lv[j]) / 3.0f;
    const float tx = (cdx + ax + bx) / 3.0f;
    const float ty = (cdy + ay + by) / 3.0f;
    const float qx = (tx - cdx) / (leafRx > 0.01f ? leafRx : 0.01f);
    const float qy = (ty - cdy) / (leafRy > 0.01f ? leafRy : 0.01f);
    const float light = cf_clampf(-(qx * 0.42f + qy * 0.60f), -1.0f, 1.0f);
    uint16_t col = cf_pal_at(pal, cu, cv, p->gain);
    if (light > 0.0f) col = cf_mix_white(col, 0.30f * light);
    else col = cf_mix_dark(col, 0.42f * (-light));
    sceneTri(cf_ix(cf_dev_x(view, cdx)), cf_ix(cf_dev_y(view, cdy)),
             cf_ix(cf_dev_x(view, ax)), cf_ix(cf_dev_y(view, ay)),
             cf_ix(cf_dev_x(view, bx)), cf_ix(cf_dev_y(view, by)), col);
  }

  // 叶面上的两粒软高光，收在轮廓内部。
  const uint16_t hc = cf_pal_at(pal, cLu, cLv, p->gain);
  const float hx = cdx - leafRx * 0.22f;
  const float hy = cdy - leafRy * 0.30f;
  cf_ell(view, hx, hy, leafRx * 0.30f, leafRy * 0.28f, cf_mix_white(hc, 0.20f));
  cf_ell(view, hx - leafRx * 0.05f, hy - leafRy * 0.06f, leafRx * 0.16f, leafRy * 0.14f, cf_mix_white(hc, 0.42f));

  // 牙签划出的鳍面细纹
  for (int k = 0; k < nrays; k++) {
    const float f = nrays > 1 ? ((float)k / (float)(nrays - 1)) * 2.0f - 1.0f : 0.0f;
    const float t0 = 0.16f, t1 = 0.82f;
    const float w0 = (lf.rRoot + (lf.rTip - lf.rRoot) * t0) * 0.36f * f;
    const float w1 = (lf.rRoot + (lf.rTip - lf.rRoot) * t1) * 0.56f * f;
    const float r0u = lf.rootX + lf.ux * lf.L * t0 + lf.nx * w0;
    const float r0v = lf.rootY + lf.uy * lf.L * t0 + lf.ny * w0;
    const float r1u = lf.rootX + lf.ux * lf.L * t1 + lf.nx * w1;
    const float r1v = lf.rootY + lf.uy * lf.L * t1 + lf.ny * w1;
    float x0, y0, x1, y1;
    cf_map(p, r0u, r0v, &x0, &y0);
    cf_map(p, r1u, r1v, &x1, &y1);
    cf_line_d(view, x0, y0, x1, y1, cf_mix_dark(cf_pal_at(pal, r1u, r1v, p->gain), 0.40f));
  }
}

/* 大块分件（身体 / 头 / 口鼻）在局部 (u,vv) 处叠渐变；暗边 / 高光由各分件自己补，
   这样肚皮 / 脸颊 / 腮可以夹在中间层。 */
static void cf_clay_overlays(const cf_view_t *v, const cf_pose_t *p, const cf_pal_t *pal,
                             float u, float vv, float ru, float rv, float dx, float dy,
                             float rx, float ry, uint16_t c) {
  (void)c;
  if (pal->mode == 1) {
    if (pal->axis == 0) {
      float s1 = rx * 0.30f;
      float s2 = rx * 0.58f;
      cf_ell(v, dx + p->ca * s1, dy + p->sa * s1, rx * 0.82f, ry * 0.85f,
             cf_pal_at(pal, u + ru * 0.30f, vv, p->gain));
      cf_ell(v, dx + p->ca * s2, dy + p->sa * s2, rx * 0.56f, ry * 0.60f,
             cf_pal_at(pal, u + ru * 0.58f, vv, p->gain));
    } else {
      float s1 = ry * 0.32f;
      float s2 = ry * 0.62f;
      cf_ell(v, dx + p->sa * s1, dy - p->ca * s1, rx * 0.84f, ry * 0.80f,
             cf_pal_at(pal, u, vv - rv * 0.32f, p->gain));
      cf_ell(v, dx + p->sa * s2, dy - p->ca * s2, rx * 0.60f, ry * 0.54f,
             cf_pal_at(pal, u, vv - rv * 0.62f, p->gain));
    }
  }
}

/* 三步叠出来的软高光：从很浅的大光晕收拢到一颗小釉光，代替 alpha 渐变。 */
static void cf_highlights(const cf_view_t *v, float dx, float dy, float rx, float ry, uint16_t c) {
  cf_ell(v, dx - rx * 0.30f, dy - ry * 0.32f, rx * 0.64f, ry * 0.44f, cf_mix_white(c, 0.10f));
  cf_ell(v, dx - rx * 0.35f, dy - ry * 0.37f, rx * 0.44f, ry * 0.27f, cf_mix_white(c, 0.20f));
  cf_ell(v, dx - rx * 0.42f, dy - ry * 0.44f, rx * 0.20f, ry * 0.10f, cf_mix_white(c, 0.50f));
}

/* ---- 轻辉光：几层压暗的同色椭圆，在黑色空气里读作一圈柔和光晕 ----
   所有鱼的光晕先在 elClayFish 里统一铺一遍，再画鱼身；这样后面的光晕
   不会用不透明暗椭圆盖住前面已经画好的鱼。 */
static void cf_draw_halo(const cf_view_t *view, const cf_pose_t *p, const cf_cfg_t *cfg) {
  const cf_pal_t *bp = &cfg->pal[p->sd->ci];
  const cf_pal_t *hp = &cfg->pal[p->sd->ch];
  const cf_pal_t *tp = &cfg->pal[p->sd->ct];
  float dx, dy;
  cf_map(p, -0.05f, 0.01f, &dx, &dy);
  uint16_t c1 = sceneMix(cf_pal_at(bp, -0.08f, 0.02f, 1.0f), cf_pal_at(hp, 0.25f, 0.0f, 1.0f), 0.34f);
  uint16_t g1 = sceneMix(c1, 0, 1.0f - 0.06f * p->gain);
  uint16_t g2 = sceneMix(c1, 0, 1.0f - 0.11f * p->gain);
  uint16_t g3 = sceneMix(c1, 0, 1.0f - 0.17f * p->gain);
  cf_ell(view, dx, dy, 0.76f * p->S, 0.52f * p->S * p->fsc, g1);
  cf_ell(view, dx, dy, 0.67f * p->S, 0.45f * p->S * p->fsc, g2);
  cf_ell(view, dx, dy, 0.58f * p->S, 0.38f * p->S * p->fsc, g3);
  float tx, ty;
  cf_map(p, -0.46f, 0.02f, &tx, &ty);
  uint16_t c2 = sceneMix(cf_pal_at(tp, -0.47f, 0.01f, 1.0f), 0, 1.0f - 0.11f * p->gain);
  cf_ell(view, tx, ty, 0.36f * p->S, 0.29f * p->S * p->fsc, c2);
}

/* ---- 尾柄 + 上下两瓣扇尾 ---- */
static void cf_draw_tail(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  const float rootX = -0.398f;
  const float rootY = 0.012f;
  float ux, uy;

  cf_blob(view, p, pal, -0.392f, rootY, 0.090f, 3);

  // 下瓣（先画），再上瓣；叶形尾扇用旋转后的尾轴做三角扇。
  cf_rot(p->tailA, -0.185f, 0.115f, &ux, &uy);
  cf_leaf_fin(view, p, pal, rootX, rootY + 0.004f, ux, uy, 0.078f, 0.094f, 0.86f, 3);
  cf_rot(p->tailA, -0.185f, -0.115f, &ux, &uy);
  cf_leaf_fin(view, p, pal, rootX, rootY - 0.004f, ux, uy, 0.078f, 0.094f, 0.86f, 3);

  // 两瓣之间的折痕。
  float ax, ay, bx, by, dx0, dy0, dx1, dy1;
  cf_rot(p->tailA, -0.10f, 0.0f, &ax, &ay);
  cf_rot(p->tailA, -0.175f, 0.0f, &bx, &by);
  cf_map(p, rootX + ax, rootY + ay, &dx0, &dy0);
  cf_map(p, rootX + bx, rootY + by, &dx1, &dy1);
  cf_line_d(view, dx0, dy0, dx1, dy1, cf_mix_dark(cf_pal_at(pal, -0.49f, 0.012f, p->gain), 0.55f));
}

/* ---- 背鳍：从背脊立起来、向后掠的锥形鳍 ---- */
static void cf_draw_dorsal(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  float ux, uy;
  cf_rot(p->dorA, -0.085f, -0.130f, &ux, &uy);
  cf_leaf_fin(view, p, pal, -0.150f, -0.148f, ux, uy, 0.076f, 0.040f, 0.82f, 2);
}

/* ---- 胸鳍：腮后下方斜贴出去的一片，压在肚皮上 ---- */
static void cf_draw_pectoral(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  float ux, uy;
  cf_rot(p->pecA, 0.140f, 0.092f, &ux, &uy);
  // 根部压出的软阴影
  float sx, sy;
  cf_map(p, -0.004f, 0.136f, &sx, &sy);
  cf_ell(view, sx, sy, 0.064f * p->S, 0.050f * p->S * p->fsc,
         cf_mix_dark(cf_pal_at(pal, 0.05f, 0.17f, p->gain), 0.52f));
  cf_leaf_fin(view, p, pal, -0.010f, 0.130f, ux, uy, 0.050f, 0.028f, 0.82f, 2);
}

/* ---- 身体：胖陶豆 + 浅色肚皮贴片 + 拼接暗沟 + 细颗粒 ---- */
static void cf_draw_body(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  const float bcx = -0.095f;
  const float bcy = 0.014f;
  float dx, dy;
  cf_map(p, bcx, bcy, &dx, &dy);
  const float rx = 0.283f * p->S;
  const float ry = 0.215f * p->S * p->fsc;
  uint16_t c = cf_pal_at(pal, bcx, bcy, p->gain);

  cf_ell(view, dx + rx * 0.04f, dy + ry * 0.055f, rx * 1.025f, ry * 1.025f, cf_mix_dark(c, 0.55f));
  cf_ell(view, dx, dy, rx, ry, c);
  cf_clay_overlays(view, p, pal, bcx, bcy, 0.280f, 0.212f, dx, dy, rx, ry, c);

  // 肚皮：浅一档的暖奶油泥，外圈柔边 + 芯部更亮。
  float bdx, bdy;
  cf_map(p, -0.020f, 0.112f, &bdx, &bdy);
  const float brx = 0.200f * p->S;
  const float bry = 0.060f * p->S * p->fsc;
  cf_ell(view, bdx, bdy, brx * 1.06f, bry * 1.20f, cf_mix_white(c, 0.14f));
  cf_ell(view, bdx, bdy, brx, bry, cf_mix_white(c, 0.26f));
  cf_ell(view, bdx, bdy, brx * 0.70f, bry * 0.62f, cf_mix_white(c, 0.36f));

  // 右下暗部：一层偏向右下的半暗椭圆，让单色泥也有体积（没有 alpha，用叠色近似）。
  cf_ell(view, dx + rx * 0.12f, dy + ry * 0.16f, rx * 0.80f, ry * 0.80f, cf_mix_dark(c, 0.15f));

  // 肚皮上缘的细沟（用三段短折线近似弧线）
  float qx[4], qy[4];
  cf_map(p, -0.185f, 0.083f, &qx[0], &qy[0]);
  cf_map(p, -0.060f, 0.055f, &qx[1], &qy[1]);
  cf_map(p, 0.070f, 0.060f, &qx[2], &qy[2]);
  cf_map(p, 0.170f, 0.090f, &qx[3], &qy[3]);
  uint16_t crease = cf_mix_dark(c, 0.34f);
  cf_line_d(view, qx[0], qy[0], qx[1], qy[1], crease);
  cf_line_d(view, qx[1], qy[1], qx[2], qy[2], crease);
  cf_line_d(view, qx[2], qy[2], qx[3], qy[3], crease);

  // 身体高光（在肚皮与暗部之上叠回来，让肚皮显得是压在泥里的）。
  cf_highlights(view, dx, dy, rx, ry, c);

  // 两三颗手捏陶土颗粒（位置由鱼序号决定）。
  float hx = cf_hash((uint32_t)(p->idx * 13 + 3), 17u);
  float hy = cf_hash((uint32_t)(p->idx * 7 + 5), 29u);
  float sd0x, sd0y;
  cf_map(p, -0.215f + 0.27f * hx, -0.075f + 0.17f * hy, &sd0x, &sd0y);
  cf_ell(view, sd0x, sd0y, 0.011f * p->S, 0.008f * p->S * p->fsc, cf_mix_white(c, 0.35f));
  cf_map(p, -0.19f + 0.24f * hy, 0.075f - 0.12f * hx, &sd0x, &sd0y);
  cf_ell(view, sd0x, sd0y, 0.009f * p->S, 0.007f * p->S * p->fsc, cf_mix_dark(c, 0.35f));

  // 头与身体之间的拼接暗沟（头画上去之后只露出一弯）。
  float hdx, hdy;
  cf_map(p, 0.102f, 0.000f, &hdx, &hdy);
  cf_ell(view, hdx, hdy, 0.080f * p->S, 0.186f * p->S * p->fsc, cf_mix_dark(c, 0.70f));
}

/* ---- 头：圆陶球 + 脸颊 + 雀斑 + 腮 + 高光 ---- */
static void cf_draw_head(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  const float hcx = 0.258f;
  const float hcy = -0.008f + p->headBob;
  const float hrx = 0.200f;
  const float hry = 0.186f * p->headBreath;
  float dx, dy;
  cf_map(p, hcx, hcy, &dx, &dy);
  const float rx = hrx * p->S;
  const float ry = hry * p->S * p->fsc;
  uint16_t c = cf_pal_at(pal, hcx, hcy, p->gain);

  cf_ell(view, dx + rx * 0.035f, dy + ry * 0.045f, rx * 1.022f, ry * 1.022f, cf_mix_dark(c, 0.55f));
  cf_ell(view, dx, dy, rx, ry, c);
  cf_clay_overlays(view, p, pal, hcx, hcy, hrx, hry, dx, dy, rx, ry, c);

  // 脸颊暖粉 + 小雀斑
  float cdx, cdy;
  cf_map(p, 0.366f, 0.100f, &cdx, &cdy);
  uint16_t cheek = sceneMix(c, cf_rgb(255, 112, 136), 0.50f);
  cf_ell(view, cdx, cdy, 0.058f * p->S, 0.045f * p->S * p->fsc, cheek);
  cf_ell(view, cdx, cdy, 0.036f * p->S, 0.028f * p->S * p->fsc, sceneMix(cheek, cf_rgb(255, 156, 166), 0.35f));
  const cf_seed_t *sd = p->sd;
  float f1x = 0.350f + 0.005f * sinf(sd->p1 * 1.7f);
  float f1y = 0.120f + 0.004f * cosf(sd->p2 * 1.3f);
  float f2x = 0.380f + 0.004f * cosf(sd->p1 * 1.1f);
  float f2y = 0.132f + 0.003f * sinf(sd->p2 * 2.1f);
  float fx, fy;
  cf_map(p, f1x, f1y, &fx, &fy);
  cf_ell(view, fx, fy, 0.0062f * p->S, 0.0054f * p->S * p->fsc, cf_mix_dark(c, 0.36f));
  cf_map(p, f2x, f2y, &fx, &fy);
  cf_ell(view, fx, fy, 0.0052f * p->S, 0.0046f * p->S * p->fsc, cf_mix_dark(c, 0.36f));

  // 腮：两道贴着后颊的短弧（三段折线近似），再补一条浅亮线。
  float gx0, gy0, gx1, gy1, gx2, gy2;
  cf_map(p, 0.158f, -0.104f, &gx0, &gy0);
  cf_map(p, 0.102f, -0.036f, &gx1, &gy1);
  cf_map(p, 0.100f, 0.034f, &gx2, &gy2);
  float gx3, gy3;
  cf_map(p, 0.116f, 0.096f, &gx3, &gy3);
  uint16_t gill = cf_mix_dark(c, 0.42f);
  cf_line_d(view, gx0, gy0, gx1, gy1, gill);
  cf_line_d(view, gx1, gy1, gx2, gy2, gill);
  cf_line_d(view, gx2, gy2, gx3, gy3, gill);
  uint16_t gillHi = cf_mix_white(c, 0.28f);
  cf_line_d(view, gx0 + 0.012f * p->S, gy0 + 0.008f * p->S, gx2 + 0.016f * p->S, gy2 - 0.008f * p->S, gillHi);

  // 右下暗部 + 额头三步软高光
  cf_ell(view, dx + rx * 0.12f, dy + ry * 0.16f, rx * 0.80f, ry * 0.80f, cf_mix_dark(c, 0.15f));
  cf_highlights(view, dx, dy, rx, ry, c);
}

/* ---- 口鼻 + 小圆嘴 + 舌头 + 鼻孔 + 眼睛 ---- */
static void cf_draw_face(const cf_view_t *view, const cf_pose_t *p, const cf_pal_t *pal) {
  const cf_seed_t *sd = p->sd;
  const float bob = p->headBob;

  // 口鼻球：顶在脸最前面，下缘留一圈按上去的阴影。
  const float scx = 0.420f;
  const float scy = 0.048f + bob * 0.55f;
  const float srx = 0.078f;
  const float sry = 0.088f;
  float dx, dy;
  cf_map(p, scx, scy, &dx, &dy);
  const float rx = srx * p->S;
  const float ry = sry * p->S * p->fsc;
  uint16_t c = cf_pal_at(pal, 0.42f, 0.05f, p->gain);

  cf_ell(view, dx + rx * 0.14f, dy + ry * 0.16f, rx * 1.07f, ry * 1.07f, cf_mix_dark(c, 0.55f));
  cf_ell(view, dx, dy, rx, ry, c);
  cf_clay_overlays(view, p, pal, scx, scy, srx, sry, dx, dy, rx, ry, c);
  cf_ell(view, dx + rx * 0.12f, dy + ry * 0.16f, rx * 0.80f, ry * 0.80f, cf_mix_dark(c, 0.15f));
  cf_highlights(view, dx, dy, rx, ry, c);

  // 鼻孔：小凹点
  float nx, ny;
  cf_map(p, 0.437f, 0.022f + bob * 0.55f, &nx, &ny);
  cf_ell(view, nx, ny, 0.0072f * p->S, 0.0072f * p->S * p->fsc, cf_mix_dark(c, 0.72f));
  cf_ell(view, nx - 0.002f * p->S, ny - 0.002f * p->S, 0.0028f * p->S, 0.0028f * p->S * p->fsc,
         cf_mix_white(c, 0.40f));

  // 嘴：深色小圆嘴 + 一点珊瑚色舌头 + 上唇高光
  const float mcx = 0.466f;
  const float mcy = 0.074f + bob * 0.55f;
  const float mouthS = 0.90f + 0.22f * sinf(sd->p2 * 1.3f) + 0.12f * sinf(p->wph * 0.8f + sd->p2 * 1.3f)
                     + 0.55f * p->scare + 0.10f * p->chase;
  float mx, my;
  cf_map(p, mcx, mcy, &mx, &my);
  const float mrx = 0.036f * p->S;
  const float mry = 0.0406f * mouthS * p->S * p->fsc;
  cf_ell(view, mx, my, mrx, mry, sceneMix(c, cf_rgb(120, 34, 54), 0.55f));
  cf_ell(view, mx, my, mrx * 0.84f, mry * 0.84f, cf_rgb(34, 10, 22));
  float tx, ty;
  cf_map(p, mcx + 0.002f, mcy + 0.013f * mouthS, &tx, &ty);
  cf_ell(view, tx, ty, 0.019f * p->S, 0.013f * mouthS * p->S * p->fsc, cf_rgb(238, 112, 126));
  cf_ell(view, tx - 0.005f * p->S, ty - 0.004f * p->S, 0.006f * p->S, 0.004f * mouthS * p->S * p->fsc,
         cf_rgb(255, 184, 190));
  cf_ell(view, mx - 0.010f * p->S, my - mry * 0.86f, 0.009f * p->S, 0.0045f * p->S * p->fsc,
         cf_mix_white(c, 0.45f));

  // 眼睛：白陶眼珠 + 黑豆瞳孔 + 两颗高光；按 blink 压扁，闭眼时画一道弧线。
  const float eyeS = (0.94f + 0.14f * sinf(sd->p1 * 2.7f)) * (1.0f + 0.10f * p->scare);
  const float eyeU = 0.330f + 0.004f * sinf(sd->p2 * 3.3f);
  const float eyeV = -0.068f + 0.005f * cosf(sd->p1 * 1.9f);
  const float pupX = 0.010f + 0.006f * sinf(p->wph * 0.37f + sd->p1 * 2.1f);
  const float pupY = -0.004f + 0.004f * sinf(p->wph * 0.23f + sd->p2 * 1.9f);
  float bv = sinf(p->wph * 0.31f + sd->p2 * 1.7f);
  float blink = 0.0f;
  if (bv > 0.0f) {
    float b2 = bv * bv;
    float b4 = b2 * b2;
    blink = b4 * b4;
  }
  float ex, ey;
  cf_map(p, eyeU, eyeV, &ex, &ey);
  const float erx = 0.060f * eyeS * p->S;
  const float eryLocal = 0.066f * eyeS * (1.0f - 0.86f * blink) + 0.0018f;
  const float ery = eryLocal * p->S * p->fsc;

  // 眼窝暗边 + 眼白
  float sockery = eryLocal;
  if (sockery < 0.014f) sockery = 0.014f;
  cf_ell(view, ex + 0.005f * p->S, ey + 0.007f * p->S, erx * 1.24f, sockery * 1.26f * p->S * p->fsc,
         cf_mix_dark(c, 0.68f));
  cf_ell(view, ex, ey, erx, ery, cf_rgb(250, 243, 231));

  if (blink > 0.55f) {
    // 闭眼：压扁的眼白上画一道向下弯的深色睫毛弧。
    cf_ell(view, ex, ey + 0.003f * p->S, erx * 1.02f, 0.012f * p->S * p->fsc, cf_rgb(62, 22, 46));
    cf_ell(view, ex - erx * 0.25f, ey - 0.002f * p->S, erx * 0.34f, 0.004f * p->S * p->fsc,
           cf_mix_white(c, 0.25f));
    return;
  }

  const float pr = 0.033f * eyeS * (1.0f - 0.16f * p->scare) * (1.0f - 0.55f * blink) * p->S;
  float px, py;
  cf_map(p, eyeU + pupX, eyeV + pupY, &px, &py);
  cf_ell(view, px, py, pr, pr * p->fsc, cf_rgb(20, 13, 23));
  float hx, hy;
  cf_map(p, eyeU + pupX - 0.0128f * eyeS, eyeV + pupY - 0.0152f * eyeS, &hx, &hy);
  cf_ell(view, hx, hy, 0.0115f * eyeS * p->S, 0.0115f * eyeS * p->S * p->fsc, cf_rgb(255, 255, 250));
  cf_map(p, eyeU + pupX + 0.0112f * eyeS, eyeV + pupY + 0.0108f * eyeS, &hx, &hy);
  cf_ell(view, hx, hy, 0.0052f * eyeS * p->S, 0.0052f * eyeS * p->S * p->fsc, cf_rgb(255, 250, 244));
}

/* 每条鱼的姿态 / 摆尾相位（光晕与鱼身共用，保证同一帧完全对齐）。 */
static void cf_pose_init(cf_pose_t *pp, const cf_cfg_t *cfg, const cf_fish_t *f,
                         float scare, float time) {
  cf_pose_t p;
  const cf_seed_t *sd = &CF_SEEDS[f->idx];
  p.sd = sd;
  p.idx = f->idx;
  p.x = f->x;
  p.y = f->y;
  p.ang = f->ang;
  p.S = f->S;
  p.wph = f->wph;
  p.ca = cosf(f->ang);
  p.sa = sinf(f->ang);
  p.fsc = sd->fs * (0.97f + 0.03f * sinf(time * 0.9f + sd->p2));
  p.gain = (0.32f + 0.68f * (cfg->bright / 255.0f)) * (0.76f + 0.24f * f->z);
  p.chase = f->chase;
  p.scare = scare;
  p.tailA = 0.30f * sinf(p.wph - 0.7f) * (1.0f + 0.26f * p.chase + 0.32f * p.scare);
  p.pecA = 0.58f + 0.30f * sinf(p.wph * 1.35f + 0.8f);
  p.dorA = 0.05f + 0.09f * sinf(p.wph * 1.1f + 1.3f);
  p.headBob = 0.004f * sinf(p.wph * 0.8f + 0.6f);
  p.headBreath = 1.0f + 0.016f * sinf(p.wph * 0.8f + 0.6f);
  *pp = p;
}

/* ---- 单条鱼：按 z 由远到近调用（轻辉光由 elClayFish 先统一铺好） ---- */
static void cf_draw_fish(const cf_view_t *view, const cf_cfg_t *cfg,
                         const cf_fish_t *f, float scare, float time) {
  cf_pose_t p;
  cf_pose_init(&p, cfg, f, scare, time);
  const cf_seed_t *sd = p.sd;
  const cf_pal_t *body = &cfg->pal[sd->ci];
  const cf_pal_t *head = &cfg->pal[sd->ch];
  const cf_pal_t *tail = &cfg->pal[sd->ct];

  cf_draw_tail(view, &p, tail);
  cf_draw_dorsal(view, &p, tail);
  cf_draw_body(view, &p, body);
  cf_draw_pectoral(view, &p, tail);
  cf_draw_head(view, &p, head);
  cf_draw_face(view, &p, head);
}

/* ---- 一粒彩色鱼食：糖果质感的小球 + 小高光 ---- */
static void cf_draw_candy(const cf_view_t *view, const cf_cfg_t *cfg,
                          float dx, float dy, float r, int slot) {
  const cf_pal_t *pal = &cfg->pal[slot & 3];
  const float gainF = 0.42f + 0.58f * (cfg->bright / 255.0f);
  float br = pal->a[0] + (pal->b[0] - pal->a[0]) * 0.22f;
  float bg = pal->a[1] + (pal->b[1] - pal->a[1]) * 0.22f;
  float bb = pal->a[2] + (pal->b[2] - pal->a[2]) * 0.22f;
  uint16_t c = cf_rgb(br * gainF, bg * gainF, bb * gainF);

  // 糖果周围的一圈淡辉光（两层压暗椭圆）
  cf_ell(view, dx, dy, r * 2.6f, r * 2.6f, sceneMix(c, 0, 0.86f));
  cf_ell(view, dx, dy, r * 1.75f, r * 1.75f, sceneMix(c, 0, 0.74f));
  // 右下暗边 + 本体
  cf_ell(view, dx + r * 0.10f, dy + r * 0.16f, r * 1.02f, r * 1.02f, cf_mix_dark(c, 0.50f));
  cf_ell(view, dx, dy, r, r, c);
  // 两粒高光 + 右下透光边
  cf_ell(view, dx - r * 0.34f, dy - r * 0.38f, r * 0.30f, r * 0.24f, cf_mix_white(c, 0.62f));
  cf_ell(view, dx - r * 0.40f, dy - r * 0.44f, r * 0.13f, r * 0.10f, cf_rgb(255, 255, 248));
  cf_ell(view, dx + r * 0.28f, dy + r * 0.42f, r * 0.30f, r * 0.18f, cf_mix_white(c, 0.32f));
}

/* ------------------------------------------------------------------ */
/* 追食 / 惊散的跨帧平滑（只属于本元素的 static 状态，约 130 字节）      */
/* ------------------------------------------------------------------ */

static float s_cf_lx[CF_MAX_FISH];
static float s_cf_ly[CF_MAX_FISH];
static float s_cf_dir[CF_MAX_FISH];
static float s_cf_last_time = -1000000.0f;
static int s_cf_cycle = -999999;
static uint16_t s_cf_eaten = 0;

/* ------------------------------------------------------------------ */
/* 入口                                                                 */
/* ------------------------------------------------------------------ */

static void elClayFish(int x, int y, int size, float tt, float speed, float phase, const float *cfg) {
  (void)phase;
  const float *ov = elemCfgGet(ELEM_CFG_FISH);
  if (ov) cfg = ov;
  const cf_cfg_t c = cf_parse_cfg(cfg);
  if (size < 4) return;

  const float k = (float)size / 240.0f;
  const float elSpeed = speed > 0.02f ? speed : 0.02f;
  float time = tt * elSpeed * c.speed;
  if (time < 0.0f) time = 0.0f;

  // IMU：真实设备读 QMI8658；没有 IMU 时 butterfly_live 自动给同源合成慢摆。
  float roll = 0.0f, pitch = 0.0f;
  bflyLiveGetTilt(&roll, &pitch);
  roll = cf_clampf(roll, -0.6f, 0.6f);
  pitch = cf_clampf(pitch, -0.6f, 0.6f);
  float scare = c.imuScare ? cf_clampf(bflyLiveBurst(), 0.0f, 1.0f) : 0.0f;

  /* ---- 解析鱼食：每 8 秒撒一把，位置 / 半径 / 槽位全部由整数 hash 决定 ---- */
  const float ph = time + 1.0f;
  const int cycle = (int)floorf(ph / 8.0f);
  const float cycT = ph - (float)cycle * 8.0f;
  uint8_t fact[CF_MAX_FOOD] = {0};
  float fdx[CF_MAX_FOOD];
  float fdy[CF_MAX_FOOD];
  float fdr[CF_MAX_FOOD];
  int fds[CF_MAX_FOOD];
  for (int j = 0; j < c.foodNum; j++) {
    const int32_t sd = (int32_t)((uint32_t)cycle * 977u + (uint32_t)j * 131u + 7u);
    const float h1 = cf_hash((uint32_t)sd, 101u);
    const float h2 = cf_hash((uint32_t)sd, 211u);
    const float h3 = cf_hash((uint32_t)sd, 307u);
    const float h4 = cf_hash((uint32_t)sd, 401u);
    const float h5 = cf_hash((uint32_t)sd, 503u);
    const float h6 = cf_hash((uint32_t)sd, 601u);
    const float h7 = cf_hash((uint32_t)sd, 701u);
    const float age = cycT - (0.35f + 0.22f * (float)j);
    const float life = 5.2f + 0.6f * h6;
    if (age < 0.0f || age > life) continue;
    const float x0 = 480.0f * (0.15f + 0.70f * h1);
    const float y0 = -26.0f - 42.0f * h2;
    const float vx0 = (h3 - 0.5f) * 16.0f;
    const float vy0 = 78.0f * (0.86f + 0.28f * h4);
    float fx = x0 + vx0 * age;
    float fy = y0 + vy0 * age;
    if (c.imuGrav) {
      const float vx1 = cf_clampf(vx0 + sinf(roll) * 95.0f * age, -55.0f, 55.0f);
      const float vy1 = cf_clampf(vy0 + sinf(pitch) * 95.0f * age, 30.0f, 190.0f);
      fx = x0 + 0.5f * (cf_clampf(vx0, -55.0f, 55.0f) + vx1) * age;
      fy = y0 + 0.5f * (cf_clampf(vy0, 30.0f, 190.0f) + vy1) * age;
    }
    if (fx < -34.0f || fx > 514.0f || fy > 505.0f) continue;
    fact[j] = 1;
    fdx[j] = fx;
    fdy[j] = fy;
    fdr[j] = 8.0f + 2.6f * h5;
    fds[j] = (int)(h7 * 4.0f) & 3;
  }

  if (cycle != s_cf_cycle) {
    s_cf_cycle = cycle;
    s_cf_eaten = 0;
  }
  s_cf_eaten &= (uint16_t)((1u << c.foodNum) - 1u);

  /* ---- 跨帧平滑状态：时间跳变 / 回到开头时清零，避免残留追食偏移 ---- */
  float dtRaw = time - s_cf_last_time;
  if (s_cf_last_time < -100000.0f || dtRaw < -0.002f || dtRaw > 0.5f) {
    for (int i = 0; i < CF_MAX_FISH; i++) {
      s_cf_lx[i] = 0.0f;
      s_cf_ly[i] = 0.0f;
      s_cf_dir[i] = 0.0f;
    }
    s_cf_eaten = 0;
    s_cf_last_time = time;
    dtRaw = 0.0f;
  } else if (dtRaw > 0.0f) {
    s_cf_last_time = time;
  }
  float dt = dtRaw;
  if (dt < 0.0f) dt = 0.0f;
  if (dt > 0.1f) dt = 0.1f;
  const float kk = dt > 0.0f ? 1.0f - expf(-dt / 0.26f) : 0.0f;

  cf_fish_t fish[CF_MAX_FISH];
  uint16_t claimed = 0;

  for (int i = 0; i < c.count; i++) {
    const cf_seed_t *sd = &CF_SEEDS[i];
    const float a1 = sd->w1 * time + sd->p1;
    const float a2 = sd->w2 * time + sd->p2;
    const float a3 = sd->w3 * time + sd->p3;
    const float a4 = sd->w4 * time + sd->p4;
    float fx = 240.0f + sd->ox * 480.0f + sd->ax * 480.0f * sinf(a1) + 10.0f * sinf(a3);
    float fy = 240.0f + sd->oy * 480.0f + sd->ay * 480.0f * sinf(a2) + 8.0f * sinf(a4);
    const float vx = sd->ax * 480.0f * sd->w1 * cosf(a1) + 10.0f * sd->w3 * cosf(a3);
    const float vy = sd->ay * 480.0f * sd->w2 * cosf(a2) + 8.0f * sd->w4 * cosf(a4);

    float bvx = vx;
    float bvy = vy;
    if (c.imuGrav) {
      bvx -= sinf(roll) * 40.0f;
      bvy -= sinf(pitch) * 40.0f;
    }
    float dir = s_cf_dir[i];
    if (bvx * bvx + bvy * bvy > 0.04f) {
      dir = atan2f(bvy, bvx);
      s_cf_dir[i] = dir;
    }

    const float zn = (sd->z - 0.45f) / 0.55f;
    const float pd = 0.30f + 0.70f * zn;
    if (c.imuPar) {
      fx += roll * pd * 44.0f;
      fy += pitch * pd * 44.0f;
    }

    float tx = 0.0f;
    float ty = 0.0f;
    if (c.imuScare && scare > 0.02f) {
      const float ea = sd->p1 + (float)i * 2.399f;
      const float mag = 120.0f * scare;
      tx = cosf(ea) * mag;
      ty = sinf(ea) * mag;
    } else {
      int pick = -1;
      float best = 1e30f;
      float bx = 0.0f, by = 0.0f;
      for (int pass = 0; pass < 2 && pick < 0; pass++) {
        for (int j = 0; j < c.foodNum; j++) {
          if (!fact[j] || (s_cf_eaten & (uint16_t)(1u << j))) continue;
          if (pass == 0 && (claimed & (uint16_t)(1u << j))) continue;
          const float ddx = fdx[j] - fx;
          const float ddy = fdy[j] - fy;
          const float d2 = ddx * ddx + ddy * ddy;
          if (d2 < best) {
            best = d2;
            pick = j;
            bx = fdx[j];
            by = fdy[j];
          }
        }
      }
      if (pick >= 0) {
        claimed |= (uint16_t)(1u << pick);
        tx = (bx - fx) * 0.55f;
        ty = (by - fy) * 0.55f;
        const float lm = sqrtf(tx * tx + ty * ty);
        if (lm > 140.0f) {
          tx *= 140.0f / lm;
          ty *= 140.0f / lm;
        }
      }
    }

    s_cf_lx[i] += (tx - s_cf_lx[i]) * kk;
    s_cf_ly[i] += (ty - s_cf_ly[i]) * kk;
    fx += s_cf_lx[i];
    fy += s_cf_ly[i];

    float eff = dir;
    const float lm2 = sqrtf(s_cf_lx[i] * s_cf_lx[i] + s_cf_ly[i] * s_cf_ly[i]);
    if (lm2 > 8.0f) {
      const float la = atan2f(s_cf_ly[i], s_cf_lx[i]);
      float da = la - dir;
      while (da > 3.14159265f) da -= CF_TAU;
      while (da < -3.14159265f) da += CF_TAU;
      const float look = cf_clampf((lm2 - 8.0f) / 36.0f, 0.0f, 1.0f);
      eff = dir + da * look;
    }
    const float ang = eff + (c.imuPar ? roll * (0.16f + 0.22f * pd) : 0.0f);
    const float S = 118.0f * c.fishSize * (0.62f + 0.38f * sd->z) * sd->ls;
    const float wph = CF_TAU * sd->wf * time * 1.9f + sd->p1 * 2.0f;

    fish[i].idx = i;
    fish[i].x = fx;
    fish[i].y = fy;
    fish[i].ang = ang;
    fish[i].S = S;
    fish[i].wph = wph;
    fish[i].z = sd->z;
    fish[i].chase = cf_clampf(lm2 / 70.0f, 0.0f, 1.0f);

    // 鱼嘴碰到鱼食：吃掉它（当前喂食周期内不再出现）。
    if (s_cf_eaten != 0xFFFFu) {
      const float mx = fx + cosf(ang) * 0.40f * S;
      const float my = fy + sinf(ang) * 0.40f * S;
      for (int j = 0; j < c.foodNum; j++) {
        if (!fact[j] || (s_cf_eaten & (uint16_t)(1u << j))) continue;
        const float ddx = fdx[j] - mx;
        const float ddy = fdy[j] - my;
        const float reach = fdr[j] + 0.08f * S;
        if (ddx * ddx + ddy * ddy < reach * reach) s_cf_eaten |= (uint16_t)(1u << j);
      }
    }
  }
  for (int i = c.count; i < CF_MAX_FISH; i++) {
    s_cf_lx[i] = 0.0f;
    s_cf_ly[i] = 0.0f;
    s_cf_dir[i] = 0.0f;
  }

  cf_view_t view;
  view.x = x;
  view.y = y;
  view.k = k;
  view.mirror = c.mirror;

  // 远处的鱼先画，近处的盖上去（参考的画家算法遮挡）。
  int order[CF_MAX_FISH];
  for (int i = 0; i < c.count; i++) order[i] = i;
  for (int i = 1; i < c.count; i++) {
    const int cur = order[i];
    int j = i - 1;
    while (j >= 0 && fish[order[j]].z > fish[cur].z) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = cur;
  }
  // 轻辉光先统一铺在所有鱼后面：后面的光晕不会盖住已画好的鱼。
  for (int n = 0; n < c.count; n++) {
    cf_pose_t hp;
    cf_pose_init(&hp, &c, &fish[order[n]], scare, time);
    cf_draw_halo(&view, &hp, &c);
  }
  for (int n = 0; n < c.count; n++) {
    cf_draw_fish(&view, &c, &fish[order[n]], scare, time);
  }

  // 鱼食画在鱼群前面，抢食时不会被鱼身盖住；已被吃掉的隐藏。
  for (int j = 0; j < c.foodNum; j++) {
    if (!fact[j] || (s_cf_eaten & (uint16_t)(1u << j))) continue;
    cf_draw_candy(&view, &c, fdx[j], fdy[j], fdr[j], fds[j]);
  }
}
