/**
 * 特效 · 彩色粒子时钟（固件元素包）。
 *
 * 与 apps/elements/effects/particle-clock.js 同源：
 *   - 24 小时制；顶部居中放大的「秒」、左下「时」、右下「分」；
 *   - 六位数字都是 5x7 珠子点阵，九色糖果盘逐颗按整数散列取邻色 / 明暗；
 *   - 任一位跳变时，旧数字的每个亮格炸成 1~2 颗粒子：沿格点相对数字中心的
 *     方向初速 + 上抛，受重力下落、碰边界反弹、最后 0.9s 缩小淡出；
 *   - 新数字 0.22s 的 pop 重组（半径 55%->100%、亮度 34%->100%）；
 *   - 时/分两组冒号按秒节拍呼吸，刚跳秒时最亮；
 *   - 420 粒子池 + xorshift32（种子 0x6C6F636B），随机序列与参考 clock.c 一致。
 *
 * 时间：ckRealtime=1 且 time() 已校准（> 2025-01-01）时用本地时间；否则
 * 从 10:24:00 + tt*speed 走时（与 JS 关掉「跟随系统时间」时一致）。
 * 倾斜：bflyLiveGetTilt() 提供真实 IMU 或合成慢摆，倾斜时重力矢量转向。
 *
 * 配置数组（5 项，与 JS configValues() 顺序一致）：
 *   [bright, gravity, lifeMul, realtime, mirror]
 * 支持 element_scene_cfg.h 的 ELEM_CFG_CLOCK 首页覆盖；cfg 可为 nullptr。
 *
 * 绘制只用 scene_gfx 的 sceneCircle / sceneRGB（不碰 framebuffer），
 * 坐标全部是 320 逻辑坐标（size/240 把 480 设计空间缩放进来），
 * 由 scene_gfx 负责 480 原生放大、全局镜像与全局亮度。
 * 本头文件内的 static 状态只属于本元素；420 粒子池约 15KB。
 */
#pragma once

#define EL_UID_PARTICLE_CLOCK "effects&ParticleClock001"
#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include <math.h>
#include <time.h>

/* ---- 配置索引（与 JS configValues 的 CSV 顺序一致） ---- */
#define PCLK_CFG_BRIGHT   0
#define PCLK_CFG_GRAVITY  1
#define PCLK_CFG_LIFE     2
#define PCLK_CFG_REALTIME 3
#define PCLK_CFG_MIRROR   4
#define PCLK_CFG_LEN      5

#define PCLK_MAX_PARTICLES 420

static const float PCLK_DEFAULT_CFG[PCLK_CFG_LEN] = {
    255.0f, 1.0f, 1.0f, 1.0f, 0.0f,
};

/* 5x7 点阵数字，每个字节低 5 位，bit4 是最左一列（与 JS / clock.c 一致） */
static const uint8_t PCLK_FONT[10][7] = {
    {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E}, /* 0 */
    {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E}, /* 1 */
    {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F}, /* 2 */
    {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E}, /* 3 */
    {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02}, /* 4 */
    {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E}, /* 5 */
    {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E}, /* 6 */
    {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08}, /* 7 */
    {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E}, /* 8 */
    {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C}, /* 9 */
};

/* 九色糖果盘，按色相排成一圈（与 JS CK_PAL 一致） */
static const uint8_t PCLK_PAL[9][3] = {
    {255,  64,  96}, /* 草莓红 */
    {255, 138,  48}, /* 橘子橙 */
    {255, 214,  64}, /* 柠檬黄 */
    {168, 240,  72}, /* 青柠绿 */
    { 52, 224, 140}, /* 薄荷绿 */
    { 48, 214, 255}, /* 汽水青 */
    { 72, 148, 255}, /* 天蓝 */
    {158, 120, 255}, /* 葡萄紫 */
    {240,  96, 224}, /* 树莓粉 */
};

/* 六位数字的底色起点：时十/时个/分十/分个/秒十/秒个 */
static const uint8_t PCLK_DIGHUE[6] = {0, 2, 4, 6, 8, 1};

/* 位数越高炸得越猛：时十位 > 时个位 > 分十位 > 分个位 > 秒十位 > 秒个位 */
static const float PCLK_POW[6] = {3.4f, 3.0f, 2.5f, 2.1f, 1.6f, 1.2f};

/* 三角形构图：秒置顶居中放大，时、分缩到 0.72 分列下层左右 */
static const float PCLK_ROWK[3] = {0.72f, 0.72f, 1.24f};
static const float PCLK_COLCX[6] = {0.235f, 0.235f, 0.765f, 0.765f, 0.5f, 0.5f};
static const float PCLK_ROWCY[3] = {0.735f, 0.735f, 0.345f};

/* 时/秒、秒/分之间的两组冒号 */
static const float PCLK_COLONX[2] = {0.235f, 0.765f};
static const int PCLK_COLONHUE[2][2] = {{1, 4}, {5, 2}};

/* ------------------------------------------------------------------ *
 * 每元素静态状态（粒子池 420 x 9 float ≈ 15KB）
 * ------------------------------------------------------------------ */

typedef struct {
    float x, y, vx, vy;
    float life, r;
    float cr, cg, cb;
} PclkParticle;

typedef struct {
    int started;
    int dig[6];
    float pop[6];
    int np;
    PclkParticle p[PCLK_MAX_PARTICLES];
    uint32_t rng;
    float lastTime;
    int haveLast;
    float roll, pitch;
} PclkState;

static PclkState s_pclkState;

typedef struct {
    float bright;   /* 40..255 */
    float gravity;  /* 0..2 */
    float lifeMul;  /* 0.3..2 */
    int realtime;
    int mirror;
} PclkCfg;

static inline float pclk_clampf(float v, float lo, float hi) {
    return v < lo ? lo : (v > hi ? hi : v);
}

static float pclk_cfg_num(const float *cfg, int idx, float def) {
    if (!cfg) return def;
    const float v = cfg[idx];
    return (v == v) ? v : def; /* NaN -> 默认值 */
}

static PclkCfg pclk_cfg_parse(const float *cfg) {
    PclkCfg c;
    c.bright = pclk_clampf(pclk_cfg_num(cfg, PCLK_CFG_BRIGHT, 255.0f), 40.0f, 255.0f);
    c.gravity = pclk_clampf(pclk_cfg_num(cfg, PCLK_CFG_GRAVITY, 1.0f), 0.0f, 2.0f);
    c.lifeMul = pclk_clampf(pclk_cfg_num(cfg, PCLK_CFG_LIFE, 1.0f), 0.3f, 2.0f);
    c.realtime = pclk_cfg_num(cfg, PCLK_CFG_REALTIME, 1.0f) >= 0.5f ? 1 : 0;
    c.mirror = pclk_cfg_num(cfg, PCLK_CFG_MIRROR, 0.0f) >= 0.5f ? 1 : 0;
    return c;
}

/* ---- 随机数：xorshift32，与 JS 每实例 rng / 参考 clock.c 同序列 ---- */
static uint32_t pclk_rand(void) {
    uint32_t x = s_pclkState.rng;
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    s_pclkState.rng = x;
    return x;
}

static float pclk_rndf(void) {
    return (float)(pclk_rand() >> 8) / 16777216.0f;
}

static void pclk_reset_sim(void) {
    s_pclkState.started = 0;
    s_pclkState.np = 0;
    s_pclkState.rng = 0x6C6F636Bu;
    s_pclkState.roll = 0.0f;
    s_pclkState.pitch = 0.0f;
    for (int i = 0; i < 6; i++) s_pclkState.pop[i] = 1.0f;
}

/* ---- 布局 / 字形 / 逐颗配色（480 设计空间） ---- */
static float pclk_row_k(int idx) {
    return PCLK_ROWK[idx >> 1];
}

static void pclk_layout(int idx, float *cx, float *cy) {
    const int col = idx & 1;
    const float k = PCLK_ROWK[idx >> 1];
    *cx = 480.0f * PCLK_COLCX[idx] + (col ? 1.0f : -1.0f) * 480.0f * 0.108f * k;
    *cy = 480.0f * PCLK_ROWCY[idx >> 1];
}

static void pclk_dot_pos(int idx, int c, int r, float *x, float *y) {
    float cx, cy;
    pclk_layout(idx, &cx, &cy);
    const float k = pclk_row_k(idx);
    *x = cx + ((float)c - 2.0f) * 480.0f * 0.0396f * k;
    *y = cy + ((float)r - 3.0f) * 480.0f * 0.0396f * k;
}

static int pclk_font_on(int val, int c, int r) {
    return (PCLK_FONT[val][r] >> (4 - c)) & 1;
}

static uint32_t pclk_hash(int idx, int c, int r, int salt) {
    uint32_t h = (uint32_t)(idx * 131 + r * 41 + c * 17 + salt * 79 + 11);
    h ^= h << 9;
    h ^= h >> 7;
    h ^= h << 3;
    return h;
}

static int pclk_dot_hue(int idx, int c, int r) {
    const int off = (int)((pclk_hash(idx, c, r, 0) >> 4) % 5u) - 2;
    const int n = (int)PCLK_DIGHUE[idx] + off;
    return ((n % 9) + 9) % 9;
}

static void pclk_dot_color(int idx, int c, int r, float *cr, float *cg, float *cb) {
    const uint8_t *a = PCLK_PAL[PCLK_DIGHUE[idx]];
    const uint8_t *b = PCLK_PAL[pclk_dot_hue(idx, c, r)];
    const uint32_t h = pclk_hash(idx, c, r, 1);
    const float mix = 0.34f + 0.46f * (float)((h >> 8) % 256u) / 255.0f;
    const float g = 0.84f + 0.34f * (float)((h >> 16) % 256u) / 255.0f;
    *cr = ((1.0f - mix) * (float)a[0] + mix * (float)b[0]) * g;
    *cg = ((1.0f - mix) * (float)a[1] + mix * (float)b[1]) * g;
    *cb = ((1.0f - mix) * (float)a[2] + mix * (float)b[2]) * g;
}

/* ---- 粒子 ---- */
static void pclk_spawn(float x, float y, float vx, float vy, float r,
                       float cr, float cg, float cb, float life) {
    if (s_pclkState.np >= PCLK_MAX_PARTICLES) return;
    PclkParticle *p = &s_pclkState.p[s_pclkState.np++];
    p->x = x;
    p->y = y;
    p->vx = vx;
    p->vy = vy;
    p->r = r;
    p->life = life;
    p->cr = cr;
    p->cg = cg;
    p->cb = cb;
}

/* 把某一位当前的数字点阵炸成粒子，power 控制初速、上抛与数量 */
static void pclk_explode(int idx, float power, float lifeMul) {
    const int val = s_pclkState.dig[idx];
    float cx, cy;
    pclk_layout(idx, &cx, &cy);
    const float rad = 480.0f * 0.0096f * pclk_row_k(idx);
    const int per = power >= 2.4f ? 2 : 1;

    for (int r = 0; r < 7; r++) {
        for (int c = 0; c < 5; c++) {
            if (!pclk_font_on(val, c, r)) continue;
            float x, y;
            pclk_dot_pos(idx, c, r, &x, &y);
            float cr, cg, cb;
            pclk_dot_color(idx, c, r, &cr, &cg, &cb);
            for (int k = 0; k < per; k++) {
                float dx = x - cx;
                float dy = y - cy;
                float len = sqrtf(dx * dx + dy * dy);
                if (len < 1.0f) {
                    dx = pclk_rndf() - 0.5f;
                    dy = pclk_rndf() - 0.5f;
                    len = sqrtf(dx * dx + dy * dy) + 1e-3f;
                }
                const float sp = (46.0f + 62.0f * power) * (0.55f + 0.90f * pclk_rndf());
                const float vx = dx / len * sp + (pclk_rndf() - 0.5f) * 42.0f;
                const float vy = dy / len * sp + (pclk_rndf() - 0.5f) * 42.0f
                                 - (34.0f + 44.0f * power) * (0.40f + 0.60f * pclk_rndf());
                const float rr = rad * (0.40f + 0.45f * pclk_rndf());
                const float life = (3.0f + 2.6f * pclk_rndf() + 0.4f * power) * lifeMul;
                /* 碎屑在自身色上抖一点明暗；28% 直接换成九色盘里的另一种糖果色 */
                const float jit = 0.82f + 0.36f * pclk_rndf();
                const uint8_t *pc = ((pclk_rand() % 100u) < 28u) ? PCLK_PAL[pclk_rand() % 9u] : nullptr;
                pclk_spawn(x, y, vx, vy, rr,
                           (pc ? (float)pc[0] : cr) * jit,
                           (pc ? (float)pc[1] : cg) * jit,
                           (pc ? (float)pc[2] : cb) * jit, life);
            }
        }
    }
}

/* 24 小时制时间；首次调用只记录不爆炸，之后只炸变化的位 */
static void pclk_set_time(int h, int m, int s, float lifeMul) {
    if (h < 0) h = 0;
    if (h > 23) h = 23;
    if (m < 0) m = 0;
    if (m > 59) m = 59;
    if (s < 0) s = 0;
    if (s > 59) s = 59;

    const int d[6] = {
        h / 10, h % 10,
        m / 10, m % 10,
        s / 10, s % 10,
    };

    if (!s_pclkState.started) {
        for (int i = 0; i < 6; i++) {
            s_pclkState.dig[i] = d[i];
            s_pclkState.pop[i] = 1.0f;
        }
        s_pclkState.started = 1;
        return;
    }

    for (int i = 0; i < 6; i++) {
        if (d[i] == s_pclkState.dig[i]) continue;
        pclk_explode(i, PCLK_POW[i], lifeMul);
        s_pclkState.dig[i] = d[i];
        s_pclkState.pop[i] = 0.0f;
    }
}

/* 粒子物理 + pop 重组；dt 已限幅到 0..0.1 */
static void pclk_update(float dt, const PclkCfg &cfg, float troll, float tpitch) {
    s_pclkState.roll += (troll - s_pclkState.roll) * 0.12f;
    s_pclkState.pitch += (tpitch - s_pclkState.pitch) * 0.12f;

    for (int i = 0; i < 6; i++) {
        s_pclkState.pop[i] += dt / 0.22f;
        if (s_pclkState.pop[i] > 1.0f) s_pclkState.pop[i] = 1.0f;
    }
    if (!(dt > 0.0f)) return;

    /* 倾斜重力：屏幕平面内的重力矢量，倾斜时整片粒子朝低处流 */
    const float gs = cfg.gravity;
    const float gx = sinf(s_pclkState.roll) * 260.0f * gs;
    const float gy = (170.0f + 130.0f * sinf(s_pclkState.pitch)) * gs;
    float drag = 1.0f - 1.1f * dt;
    if (drag < 0.0f) drag = 0.0f;

    for (int i = 0; i < s_pclkState.np;) {
        PclkParticle *p = &s_pclkState.p[i];
        p->vx = (p->vx + gx * dt) * drag;
        p->vy = (p->vy + gy * dt) * drag;

        const float sp2 = p->vx * p->vx + p->vy * p->vy;
        if (sp2 > 480.0f * 480.0f) {
            const float k = 480.0f / sqrtf(sp2);
            p->vx *= k;
            p->vy *= k;
        }

        p->x += p->vx * dt;
        p->y += p->vy * dt;

        if (p->x < p->r) {
            p->x = p->r;
            p->vx = -p->vx * 0.42f;
        } else if (p->x > 480.0f - p->r) {
            p->x = 480.0f - p->r;
            p->vx = -p->vx * 0.42f;
        }
        if (p->y < p->r) {
            p->y = p->r;
            p->vy = -p->vy * 0.38f;
        } else if (p->y > 480.0f - p->r) {
            p->y = 480.0f - p->r;
            p->vy = -p->vy * 0.38f;
            p->vx *= 0.92f;
            if (p->vy > -25.0f && p->vy < 25.0f) p->vy = 0.0f;
        }

        p->life -= dt;
        if (p->life <= 0.0f) {
            s_pclkState.p[i] = s_pclkState.p[s_pclkState.np - 1];
            s_pclkState.np--;
            continue;
        }
        i++;
    }
}

/* 真实时间：time() 已校准（> 2025-01-01 UTC）才用 localtime_r，否则回退。 */
static void pclk_now(int *hh, int *mm, int *ss, bool *wall, float timeNow, int realtime) {
    *hh = 10;
    *mm = 24;
    *ss = 0;
    *wall = false;

    if (realtime) {
        const time_t raw = time(nullptr);
        if (raw > (time_t)1735689600) {
            struct tm lt;
            if (localtime_r(&raw, &lt) != nullptr) {
                const int h = lt.tm_hour;
                const int m = lt.tm_min;
                const int s = lt.tm_sec;
                if (h >= 0 && h < 24 && m >= 0 && m < 60 && s >= 0 && s < 60) {
                    *hh = h;
                    *mm = m;
                    *ss = s;
                    *wall = true;
                    return;
                }
            }
        }
    }

    long total = 10L * 3600L + 24L * 60L + (long)floorf(timeNow);
    total %= 86400L;
    if (total < 0) total += 86400L;
    *hh = (int)(total / 3600L);
    *mm = (int)((total / 60L) % 60L);
    *ss = (int)(total % 60L);
}

/* ------------------------------------------------------------------ *
 * 绘制（320 逻辑坐标；480 设计空间 * sc = size/240）
 * ------------------------------------------------------------------ */

typedef struct {
    int x, y;
    float sc;
    int mirror;
    float bright;      /* 0..1，ckBright 折算 */
    int left, right, top, bottom; /* 元素逻辑包围盒，用于近似裁剪 */
} PclkView;

static inline int pclk_px(const PclkView &v, float dx) {
    float X = (float)v.x + (dx - 240.0f) * v.sc;
    if (v.mirror) X = 2.0f * (float)v.x - X;
    return (int)lroundf(X);
}

static inline int pclk_py(const PclkView &v, float dy) {
    return (int)lroundf((float)v.y + (dy - 240.0f) * v.sc);
}

static inline uint8_t pclk_u8(float val) {
    int i = (int)(val + 0.5f);
    if (i < 0) i = 0;
    if (i > 255) i = 255;
    return (uint8_t)i;
}

/* 按 ckBright * gain 缩放后转 RGB565；scene_gfx 还会再叠全局亮度 */
static inline uint16_t pclk_rgb(const PclkView &v, float r, float g, float b, float gain) {
    const float k = v.bright * gain;
    return sceneRGB(pclk_u8(r * k), pclk_u8(g * k), pclk_u8(b * k));
}

/* 把圆裁进元素逻辑包围盒（scene_gfx 的图元没有 320 逻辑裁剪 API，这里按半径
   收缩近似；默认 size=160 时包围盒就是整块 320 画布，自然与屏幕裁剪一致）。 */
static inline void pclk_circle(const PclkView &v, int X, int Y, int R, uint16_t c) {
    if (R < 1) return;
    int m = R;
    const int dl = X - v.left;
    const int dr = v.right - X;
    const int dt = Y - v.top;
    const int db = v.bottom - Y;
    if (dl < m) m = dl;
    if (dr < m) m = dr;
    if (dt < m) m = dt;
    if (db < m) m = db;
    if (m < 1) return;
    if (R > m) R = m;
    sceneCircle(X, Y, R, c);
}

/* 数字 / 冒号的软边珠子（分层实心圆近似渐变：暗边 + 珠体 + 左上高光） */
static void pclk_draw_dot(const PclkView &v, float dx, float dy, float drad,
                          float cr, float cg, float cb, float gain) {
    const float rf = drad * v.sc;
    if (rf < 0.35f || gain <= 0.004f) return;
    const int X = pclk_px(v, dx);
    const int Y = pclk_py(v, dy);
    int R = (int)(rf + 0.65f);
    if (R < 1) R = 1;

    /* 外圈：亮度 38%，模拟参考软边在半径外侧的衰减 */
    pclk_circle(v, X, Y, R + 1, pclk_rgb(v, cr, cg, cb, 0.38f * gain));
    /* 珠体 */
    pclk_circle(v, X, Y, R, pclk_rgb(v, cr, cg, cb, 0.94f * gain));
    /* 秒位的大珠子加一颗左上高光（小珠子保持两层，控制图元数） */
    if (rf >= 2.7f) {
        int hr = (int)(rf * 0.40f + 0.6f);
        if (hr < 2) hr = 2;
        const int hx = pclk_px(v, dx - drad * 0.30f);
        const int hy = pclk_py(v, dy - drad * 0.30f);
        pclk_circle(v, hx, hy, hr,
                    pclk_rgb(v, cr * 1.06f + 36.0f, cg * 1.06f + 36.0f, cb * 1.06f + 36.0f, gain));
    }
}

/* 爆炸碎屑：暗晕 + 亮核，略大于 1 逻辑像素的再点一颗高光 */
static void pclk_draw_particle(const PclkView &v, const PclkParticle &p) {
    float a = p.life / 0.9f; /* 最后 0.9s 淡出 */
    if (a > 1.0f) a = 1.0f;
    if (a <= 0.0f) return;

    const float rad = p.r * (0.55f + 0.45f * a);
    const float rf = rad * v.sc;
    const int X = pclk_px(v, p.x);
    const int Y = pclk_py(v, p.y);
    int R = (int)(rf + 0.45f);
    if (R < 1) R = 1;

    /* 粒子很多（连爆/整点）时只画亮核，避免极端情况图元数失控；通常还原三层 */
    const bool detail = s_pclkState.np < 240;
    if (detail && R >= 2) pclk_circle(v, X, Y, R + 1, pclk_rgb(v, p.cr, p.cg, p.cb, 0.26f * a));
    pclk_circle(v, X, Y, R, pclk_rgb(v, p.cr, p.cg, p.cb, 0.94f * a));
    if (detail && R >= 2) {
        const int hx = pclk_px(v, p.x - rad * 0.30f);
        const int hy = pclk_py(v, p.y - rad * 0.30f);
        pclk_circle(v, hx, hy, R >= 3 ? 2 : 1,
                    pclk_rgb(v, p.cr * 0.55f + 140.0f, p.cg * 0.55f + 140.0f,
                             p.cb * 0.55f + 140.0f, a));
    }
}

static void pclk_draw_digit(const PclkView &v, int idx) {
    float pop = s_pclkState.pop[idx];
    if (pop > 1.0f) pop = 1.0f;
    if (pop < 0.0f) pop = 0.0f;
    const float gain = 0.34f + 0.66f * pop;
    const float rad = 480.0f * 0.0096f * pclk_row_k(idx) * (0.55f + 0.45f * pop);
    const int val = s_pclkState.dig[idx];

    for (int r = 0; r < 7; r++) {
        for (int c = 0; c < 5; c++) {
            if (!pclk_font_on(val, c, r)) continue;
            float x, y;
            pclk_dot_pos(idx, c, r, &x, &y);
            float cr, cg, cb;
            pclk_dot_color(idx, c, r, &cr, &cg, &cb);
            pclk_draw_dot(v, x, y, rad, cr, cg, cb, gain);
        }
    }
}

/* 两组冒号：颜色取对应两位数字起点色的中间色，按秒节拍呼吸 */
static void pclk_draw_colons(const PclkView &v, float ph) {
    ph -= floorf(ph);
    const float pulse = 0.30f + 0.70f * (1.0f - ph) * (1.0f - ph);
    const float k = PCLK_ROWK[0];
    const float cy = 480.0f * PCLK_ROWCY[0];
    const float rad = 480.0f * 0.0080f * k * 0.8f;
    for (int ci = 0; ci < 2; ci++) {
        const uint8_t *a = PCLK_PAL[PCLK_DIGHUE[PCLK_COLONHUE[ci][0]]];
        const uint8_t *b = PCLK_PAL[PCLK_DIGHUE[PCLK_COLONHUE[ci][1]]];
        const float cr = 0.5f * ((float)a[0] + (float)b[0]);
        const float cg = 0.5f * ((float)a[1] + (float)b[1]);
        const float cb = 0.5f * ((float)a[2] + (float)b[2]);
        for (int j = 0; j < 2; j++) {
            const float cyy = cy + (j ? 1.0f : -1.0f) * 480.0f * 0.050f * k;
            pclk_draw_dot(v, 480.0f * PCLK_COLONX[ci], cyy, rad, cr, cg, cb, pulse);
        }
    }
}

/* ------------------------------------------------------------------ *
 * 对外入口（签名见元素合同）
 * ------------------------------------------------------------------ */
static void elParticleClock(int x, int y, int size, float tt, float speed, float phase, const float *cfg) {
    (void)phase; /* 相位由 bflyLiveGetTilt 的慢摆 / 真实 IMU 提供 */

    const float *ov = elemCfgGet(ELEM_CFG_CLOCK);
    if (ov) cfg = ov;
    const PclkCfg c = pclk_cfg_parse(cfg);

    if (size <= 0) size = 160;
    float timeNow = tt * speed;
    if (timeNow != timeNow) timeNow = 0.0f; /* NaN 保护 */

    /* ---- 时间推进 / 重置 ---- */
    float dt = 0.0f;
    if (!s_pclkState.haveLast) {
        s_pclkState.haveLast = 1;
        s_pclkState.lastTime = timeNow;
        pclk_reset_sim();
    } else {
        const float raw = timeNow - s_pclkState.lastTime;
        if (raw < -0.25f) {
            /* 场景时间重置 / 速度倍率回跳：重新开始，不补爆炸 */
            pclk_reset_sim();
            s_pclkState.lastTime = timeNow;
        } else if (raw > 0.0f) {
            dt = raw > 0.1f ? 0.1f : raw;
            s_pclkState.lastTime = timeNow;
        }
    }

    /* ---- 当前显示时间：实时校准 / 回退 10:24:00 + tt*speed ---- */
    int hh, mm, ss;
    bool wallTime = false;
    pclk_now(&hh, &mm, &ss, &wallTime, timeNow, c.realtime);

    /* 冒号节拍相位：实时对齐系统秒边界，否则对齐模拟秒边界 */
    float ph;
    if (wallTime) {
        ph = (float)((uint32_t)millis() % 1000u) / 1000.0f;
    } else {
        ph = timeNow - floorf(timeNow);
    }

    /* ---- 倾斜：真实 IMU 或合成慢摆（无设备时） ---- */
    float troll = 0.0f, tpitch = 0.0f;
    bflyLiveGetTilt(&troll, &tpitch);
    troll = pclk_clampf(troll, -0.6f, 0.6f);
    tpitch = pclk_clampf(tpitch, -0.6f, 0.6f);

    /* ---- 先更新数字 / 爆炸，再推进物理（与 JS 顺序一致） ---- */
    pclk_set_time(hh, mm, ss, c.lifeMul);
    pclk_update(dt, c, troll, tpitch);

    /* ---- 绘制：480 设计空间 -> 320 逻辑坐标 ---- */
    const float sc = (float)size / 240.0f;
    PclkView v;
    v.x = x;
    v.y = y;
    v.sc = sc;
    v.mirror = c.mirror;
    v.bright = c.bright / 255.0f;
    v.left = (int)lroundf((float)x - 240.0f * sc);
    v.right = (int)lroundf((float)x + 240.0f * sc);
    v.top = (int)lroundf((float)y - 240.0f * sc);
    v.bottom = (int)lroundf((float)y + 240.0f * sc);

    for (int i = 0; i < 6; i++) pclk_draw_digit(v, i);
    pclk_draw_colons(v, ph);
    for (int i = 0; i < s_pclkState.np; i++) pclk_draw_particle(v, s_pclkState.p[i]);
}
