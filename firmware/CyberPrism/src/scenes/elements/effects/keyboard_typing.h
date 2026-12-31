/**
 * 特效 · 键盘打字（keyboard-typing，固件元素包，与 apps/elements/effects/keyboard-typing.js 对应）
 *
 * 设备端没有实体键盘 / 音频主机能力，文字来自浏览器 bridge（src/scenes/typing_live.h：
 * POST /api/typing → 最多 128 个码点 + 每字出生时间 + 最近变化时间）：
 *   - 有 live 文本：逐字显示，每字按 birthMs 做入场；空闲 kbLife 秒后按 kbFade 淡出，
 *     继续输入（lastChangeMs 刷新）即恢复；淡出完成后若 kbDemo=1 自动回到内置演示。
 *   - 无 live 文本且 kbDemo=1：4 句内置中英短句循环（逐字 ~110ms；打完停 kbLife，
 *     按 kbFade 淡出，再换下一句）；kbDemo=0：空屏 + 闪烁光标 + 淡提示。
 *   - kbSound / kbVolume 仍保留在 cfg 里但设备端忽略（音效只在网页端合成）。
 *   - 不使用真实音频 / typingLiveSet / framebuffer / tft；无堆、无 STL；无静态可变状态。
 *
 * 配置（CSV 16 项，与 JS configValues() 一致；入口先读 elemCfgGet(ELEM_CFG_TYPING)）：
 *   0 size, 1..3 text RGB, 4..6 accent RGB, 7 fade(0 柔和/1 粒子消散/2 余烬上浮/3 故障溶解),
 *   8 fadeDur(0.3..3.0s), 9 life(2..20s), 10 glow(0..100),
 *   11 sound(忽略), 12 volume(忽略), 13 backdrop, 14 mirror, 15 demo
 *   cfg == nullptr 回退 KB_DEFAULT_CFG（与 DEFAULTS 一致）。NaN 逐项回退默认，越界夹取。
 *
 * 渲染：
 *   - 480×480 设计空间（sc = size/240），320 逻辑坐标；kbMirror=1 整幅按设计中心 x=240 翻转。
 *   - 满字库 music_ring_font.h（7542 字：ASCII + GB2312 汉字 + 符号）：码点二分查找，
 *     base64 位图按字懒解 16 行（32B），不展开整表。
 *   - 点阵字采样：按逻辑像素 3×3 采样，边缘像素用「背景色混合」的抗锯齿色
 *     （不再被阈值直接丢弃，细笔画不会断/出现小间隙）；正文与边缘两档各自做
 *     行内 run + 相邻行同色纵向合并成 sceneRect；字多时切半分辨率 LOD，
 *     可见行按可用高度（最小 3 行）再按字符预算裁剪为最近行。
 *   - 不可见 alpha：淡入淡出用颜色向背景色混合模拟；粒子 / 余烬 / RGB 错位全部由
 *     hash + 淡出进度解析式生成（无粒子池 / 无静态数组），每帧总量有 cap。
 *   - 背景（backdrop=1）：深海军蓝渐变、角落青/紫/洋红柔光、玻璃面板细边 + 角落括线、
 *     淡点阵、浮尘、顶部 CYBERPRISM · LIVE TYPING 状态栏（LIVE/AUTO/IDLE 指示灯）、
 *     底部分隔线 + 中文提示 + 当前淡出风格名。backdrop=0 只画文字 / 辉光 / 粒子 / 光标。
 *   - 光标：最新行末尾 accent 竖条，按毫秒闪烁（带柔光），空文本时在文字起点。
 *
 * 时间：tt*speed 只驱动背景氛围（浮尘 / 呼吸）；live 出生 / 淡出与 demo 节奏用
 * typingLiveNowMs()（与 typing_live 的 birthMs/lastChangeMs 同一时钟，处理 32 位回绕）。
 */
#pragma once

#include "../../scene_gfx.h"
#include "../../butterfly_live.h"
#include "../../element_scene_cfg.h"
#include "../../typing_live.h"
#include <math.h>
#include <string.h>

#include "music_ring_font.h"

/* ------------------------------------------------------------------ */
/* 配置索引 / 默认值（与 JS DEFAULTS + configValues() 的 16 项 CSV 一致）  */
/* ------------------------------------------------------------------ */

#define KB_CFG_SIZE     0
#define KB_CFG_FR       1
#define KB_CFG_FG       2
#define KB_CFG_FB       3
#define KB_CFG_AR       4
#define KB_CFG_AG       5
#define KB_CFG_AB       6
#define KB_CFG_FADE     7
#define KB_CFG_FADEDUR  8
#define KB_CFG_LIFE     9
#define KB_CFG_GLOW     10
#define KB_CFG_SOUND    11   /* 设备端忽略（音效只在网页 WebAudio） */
#define KB_CFG_VOLUME   12   /* 设备端忽略 */
#define KB_CFG_BACKDROP 13
#define KB_CFG_MIRROR   14
#define KB_CFG_DEMO     15
#define KB_CFG_LEN      16

static const float KB_DEFAULT_CFG[KB_CFG_LEN] = {
  34.0f,                  /* kbSize */
  234.0f, 246.0f, 255.0f, /* kbColor  #EAF6FF */
  66.0f, 245.0f, 255.0f,  /* kbAccent #42F5FF */
  0.0f,                   /* kbFade: 0 柔和 */
  1.4f,                   /* kbFadeDur */
  7.0f,                   /* kbLife */
  55.0f,                  /* kbGlow */
  1.0f, 55.0f,            /* kbSound / kbVolume（忽略） */
  1.0f,                   /* kbBackdrop */
  0.0f,                   /* kbMirror */
  1.0f                    /* kbDemo */
};

/* ------------------------------------------------------------------ */
/* 布局 / 节奏常量（480 设计坐标）                                       */
/* ------------------------------------------------------------------ */

#define KB_TEXT_X0        44.0f
#define KB_TEXT_X1        436.0f
#define KB_TEXT_Y0        92.0f
#define KB_TEXT_Y1        404.0f
#define KB_LINE_RATIO     1.44f
#define KB_MAX_LINES      16     /* >= 字号最小时可用高度能放下的行数（13） */
#define KB_MAX_CPS        128    /* 与 TYPING_LIVE_MAX 一致 */
#define KB_DEMO_COUNT     4
#define KB_DEMO_MAX_CHARS 64
#define KB_VISIBLE_GLYPH_CAP 96  /* 可视最近行再按字符数收紧，防图元爆炸 */
#define KB_LOD_FULL_MAX   40     /* 超过该字符数用半分辨率 LOD */
#define KB_PARTICLE_CAP   380
#define KB_EMBER_CAP      180
#define KB_LIVE_END_HOLD_MS 1200.0f
#define KB_DEMO_DELAY_MS  800.0f
#define KB_DEMO_STEP_MS   110.0f
#define KB_DEMO_PAUSE_MS  900.0f
#define KB_CURSOR_PERIOD_MS 1060u
#define KB_CURSOR_ON_MS     560u
#define KB_RUN_MAX        16

/* 内置演示短句（与网页相同；全部字形已核对在满字库里）。 */
static const char *const KB_DEMO_TEXTS[KB_DEMO_COUNT] = {
  "你好，CyberPrism。",
  "Type something beautiful...",
  "敲下键盘，让文字像星尘一样消散。",
  "Every key becomes a little light."
};

/* 淡出风格名（底部右侧小字；ASCII）。 */
static const char *const KB_FADE_NAMES[4] = {
  "SOFT FADE", "PARTICLE DISSOLVE", "EMBER RISE", "GLITCH DISSOLVE"
};

/* ------------------------------------------------------------------ */
/* 基础类型 / 配置解析                                                   */
/* ------------------------------------------------------------------ */

typedef struct { float r, g, b; } kb_rgb_t;

static inline kb_rgb_t kb_rgb(float r, float g, float b) {
  kb_rgb_t c;
  c.r = r;
  c.g = g;
  c.b = b;
  return c;
}

static inline float kb_sat(float v) {
  if (!(v > 0.0f)) return 0.0f;
  if (v > 1.0f) return 1.0f;
  return v;
}

static inline float kb_clampf(float v, float lo, float hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static inline float kb_lerpf(float a, float b, float t) {
  return a + (b - a) * t;
}

static inline kb_rgb_t kb_mix(kb_rgb_t a, kb_rgb_t b, float t) {
  t = kb_sat(t);
  return kb_rgb(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

static inline kb_rgb_t kb_scale_rgb(kb_rgb_t a, float k) {
  return kb_rgb(a.r * k, a.g * k, a.b * k);
}

static inline int kb_roundi(float v) {
  return (int)floorf(v + 0.5f);
}

static inline int kb_clampi(int v, int lo, int hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static inline uint16_t kb_col(kb_rgb_t c) {
  int r = kb_roundi(c.r);
  int g = kb_roundi(c.g);
  int b = kb_roundi(c.b);
  if (r < 0) r = 0; else if (r > 255) r = 255;
  if (g < 0) g = 0; else if (g > 255) g = 255;
  if (b < 0) b = 0; else if (b > 255) b = 255;
  return sceneRGB((uint8_t)r, (uint8_t)g, (uint8_t)b);
}

typedef struct {
  float size;      /* 16..72  设计像素字号 */
  kb_rgb_t fg;     /* 文字色 0..255 */
  kb_rgb_t accent; /* 强调色 0..255 */
  int fade;        /* 0..3 */
  float fadeDur;   /* 0.3..3.0 秒 */
  float life;      /* 2..20 秒 */
  float glow;      /* 0..1（kbGlow / 100） */
  int backdrop;    /* 0 / 1 */
  int mirror;      /* 0 / 1 */
  int demo;        /* 0 / 1 */
} kb_cfg_t;

/** 单字段取值：NaN → 默认；其余夹到 [lo, hi]。 */
static float kb_cfg_num(const float *c, int i, float lo, float hi, float def) {
  float v = c[i];
  if (!(v == v)) return def;
  if (v < lo) v = lo;
  if (v > hi) v = hi;
  return v;
}

static int kb_cfg_flag(const float *c, int i, int def) {
  float v = c[i];
  if (!(v == v)) return def;
  return v >= 0.5f ? 1 : 0;
}

static kb_cfg_t kb_cfg_parse(const float *c) {
  kb_cfg_t k;
  k.size = kb_cfg_num(c, KB_CFG_SIZE, 16.0f, 72.0f, 34.0f);
  k.fg = kb_rgb(kb_cfg_num(c, KB_CFG_FR, 0.0f, 255.0f, 234.0f),
                kb_cfg_num(c, KB_CFG_FG, 0.0f, 255.0f, 246.0f),
                kb_cfg_num(c, KB_CFG_FB, 0.0f, 255.0f, 255.0f));
  k.accent = kb_rgb(kb_cfg_num(c, KB_CFG_AR, 0.0f, 255.0f, 66.0f),
                    kb_cfg_num(c, KB_CFG_AG, 0.0f, 255.0f, 245.0f),
                    kb_cfg_num(c, KB_CFG_AB, 0.0f, 255.0f, 255.0f));
  k.fade = (int)floorf(kb_cfg_num(c, KB_CFG_FADE, 0.0f, 3.0f, 0.0f) + 0.5f);
  k.fadeDur = kb_cfg_num(c, KB_CFG_FADEDUR, 0.3f, 3.0f, 1.4f);
  k.life = kb_cfg_num(c, KB_CFG_LIFE, 2.0f, 20.0f, 7.0f);
  k.glow = kb_cfg_num(c, KB_CFG_GLOW, 0.0f, 100.0f, 55.0f) / 100.0f;
  /* kbSound / kbVolume（11/12）在设备端忽略，不参与渲染。 */
  k.backdrop = kb_cfg_flag(c, KB_CFG_BACKDROP, 1);
  k.mirror = kb_cfg_flag(c, KB_CFG_MIRROR, 0);
  k.demo = kb_cfg_flag(c, KB_CFG_DEMO, 1);
  return k;
}

/* ------------------------------------------------------------------ */
/* hash / 时间辅助                                                       */
/* ------------------------------------------------------------------ */

static inline uint32_t kb_hash(uint32_t a, uint32_t b) {
  uint32_t h = a * 374761393u + b * 668265263u + 0x9E3779B9u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h ^= h >> 16;
  return h;
}

static inline float kb_h01(uint32_t a, uint32_t b) {
  return (float)(kb_hash(a, b) & 0x00FFFFFFu) * (1.0f / 16777216.0f);
}

/** now - then 的毫秒差；32 位回绕正常，时钟倒退/过大时夹到安全范围内。 */
static float kb_since_ms(uint32_t now, uint32_t then) {
  uint32_t d = now - then;
  if (d > 0x7FFFFFFFu) return 0.0f;
  if (d > 3600000u) d = 3600000u;
  return (float)d;
}

/* ------------------------------------------------------------------ */
/* 视图 / 设计坐标 → 逻辑坐标（含元素内镜像）                             */
/* ------------------------------------------------------------------ */

typedef struct {
  int x, y;
  float sc;
  int mirror;
} kb_view_t;

static inline float kb_lxf(const kb_view_t &v, float dx) {
  float rx = v.mirror ? (480.0f - dx) : dx;
  return (float)v.x + (rx - 240.0f) * v.sc;
}

static inline float kb_lyf(const kb_view_t &v, float dy) {
  return (float)v.y + (dy - 240.0f) * v.sc;
}

/** 设计矩形 → sceneRect（端点独立四舍五入，细线至少 1 逻辑像素；自带画布裁剪）。 */
static void kb_rect_d(const kb_view_t &v, float dx, float dy, float dw, float dh, kb_rgb_t c) {
  if (!(dw > 0.0f) || !(dh > 0.0f)) return;
  float xa = kb_lxf(v, dx), xb = kb_lxf(v, dx + dw);
  if (xa > xb) { float t = xa; xa = xb; xb = t; }
  float ya = kb_lyf(v, dy), yb = kb_lyf(v, dy + dh);
  if (ya > yb) { float t = ya; ya = yb; yb = t; }
  int x0 = kb_roundi(xa), x1 = kb_roundi(xb);
  int y0 = kb_roundi(ya), y1 = kb_roundi(yb);
  if (x1 <= x0) x1 = x0 + 1;
  if (y1 <= y0) y1 = y0 + 1;
  if (x1 <= 0 || y1 <= 0 || x0 >= 320 || y0 >= 320) return;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > 320) x1 = 320;
  if (y1 > 320) y1 = 320;
  if (x1 <= x0 || y1 <= y0) return;
  sceneRect(x0, y0, x1 - x0, y1 - y0, kb_col(c));
}

static void kb_circle_d(const kb_view_t &v, float dx, float dy, float r, kb_rgb_t c) {
  if (!(r > 0.05f)) return;
  int R = kb_roundi(r * v.sc);
  if (R < 1) R = 1;
  int px = kb_roundi(kb_lxf(v, dx));
  int py = kb_roundi(kb_lyf(v, dy));
  if (px + R < 0 || px - R >= 320 || py + R < 0 || py - R >= 320) return;
  if (R > 400) R = 400;
  sceneCircle(px, py, R, kb_col(c));
}

static void kb_ellipse_d(const kb_view_t &v, float dx, float dy, float rx, float ry, kb_rgb_t c) {
  if (!(rx > 0.05f) || !(ry > 0.05f)) return;
  int RX = kb_roundi(rx * v.sc);
  int RY = kb_roundi(ry * v.sc);
  if (RX < 1) RX = 1;
  if (RY < 1) RY = 1;
  int px = kb_roundi(kb_lxf(v, dx));
  int py = kb_roundi(kb_lyf(v, dy));
  if (px + RX < 0 || px - RX >= 320 || py + RY < 0 || py - RY >= 320) return;
  sceneEllipse(px, py, RX, RY, kb_col(c));
}

/* ------------------------------------------------------------------ */
/* 满字库解码（music_ring_font.h：码点升序表 + base64 16×16 位图）        */
/* ------------------------------------------------------------------ */

static int kb_glyph_index(uint16_t cp) {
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

static inline int kb_b64v(unsigned char c) {
  if (c >= 'A' && c <= 'Z') return (int)(c - 'A');
  if (c >= 'a' && c <= 'z') return (int)(c - 'a') + 26;
  if (c >= '0' && c <= '9') return (int)(c - '0') + 52;
  if (c == '+') return 62;
  if (c == '/') return 63;
  return 0;
}

/** 第 bo 个位图字节：每 3 个 base64 字符 → 18 bit → 6bit 窗口取 8bit（同 music_ring.h）。 */
static uint8_t kb_font_byte(size_t bo) {
  size_t bit = bo * 8u;
  size_t ci = bit / 6u;
  int sh = (int)(bit % 6u);
  int a = kb_b64v((unsigned char)MR_RING_FONT_B64[ci]);
  int b = kb_b64v((unsigned char)MR_RING_FONT_B64[ci + 1]);
  int c = kb_b64v((unsigned char)MR_RING_FONT_B64[ci + 2]);
  uint32_t v = ((uint32_t)a << 12) | ((uint32_t)b << 6) | (uint32_t)c;
  return (uint8_t)((v >> (10 - sh)) & 0xFFu);
}

/** 解出第 gi 个字形：16 行 × 16 bit，bit15 为最左像素（ASCII 8 宽也放在高 8 bit）。 */
static void kb_glyph_rows16(int gi, uint16_t *out) {
  for (int r = 0; r < 16; r++) {
    size_t bo = (size_t)gi * 32u + (size_t)r * 2u;
    out[r] = (uint16_t)(((uint16_t)kb_font_byte(bo) << 8) |
                        (uint16_t)kb_font_byte(bo + 1u));
  }
}

/** UTF-8 → 下一个码点（BMP；非法序列用 U+FFFD 占位，与参考一致）。 */
static int kb_utf8_next(const char *s, int *i) {
  const unsigned char *p = (const unsigned char *)s + *i;
  unsigned c = p[0];
  if (c == 0) return -1;
  if (c < 0x80) { *i += 1; return (int)c; }
  if ((c & 0xE0) == 0xC0) {
    if (p[1] == 0 || (p[1] & 0xC0) != 0x80) { *i += 1; return 0xFFFD; }
    *i += 2;
    return (int)(((c & 0x1Fu) << 6) | (p[1] & 0x3Fu));
  }
  if ((c & 0xF0) == 0xE0) {
    if (p[1] == 0 || p[2] == 0 || (p[1] & 0xC0) != 0x80 || (p[2] & 0xC0) != 0x80) {
      *i += 1;
      return 0xFFFD;
    }
    *i += 3;
    return (int)(((c & 0x0Fu) << 12) | ((p[1] & 0x3Fu) << 6) | (p[2] & 0x3Fu));
  }
  if ((c & 0xF8) == 0xF0) { *i += 4; return 0xFFFD; }
  *i += 1;
  return 0xFFFD;
}

static int kb_utf8_len(const char *s) {
  int i = 0, n = 0;
  while (s && s[i]) {
    int cp = kb_utf8_next(s, &i);
    if (cp < 0) break;
    n++;
  }
  return n;
}

/** 码点前进宽度（设计像素单位 = 1/16 字号）；缺字按 16 个单元占位，控制符为 0。 */
static float kb_cp_advance(uint16_t cp, float unit) {
  if (cp == '\t') return 4.0f * 8.0f * unit;
  if (cp < 0x20) return 0.0f;
  int gi = kb_glyph_index(cp);
  int gw = gi >= 0 ? (int)MR_RING_FONT_W[gi] : 16;
  return (float)gw * unit;
}

/* ------------------------------------------------------------------ */
/* 点阵字采样：3×3 覆盖阈值 → 行内 run → 纵向合并 → sceneRect            */
/* ------------------------------------------------------------------ */

/**
 * 将 gh×gw 位图（bit15 = 第 0 列）画到逻辑画布上：
 *   dx/dy/wD/hD 为设计坐标的字形包围盒（可缩放 / 偏移）。
 *   rowFrom..rowTo 只画部分源行（故障风格的横向切片）。
 *   每逻辑像素用 3×3 采样，>=4 个采样命中才点亮（下采样时保住细笔画，上采样时平滑）。
 * 返回本次实际发出的 sceneRect 数量。
 */
static int kb_blit_mask(const kb_view_t &v, const uint16_t *rows, int gw, int gh,
                        float dx, float dy, float wD, float hD,
                        int rowFrom, int rowTo, kb_rgb_t rgb,
                        const kb_rgb_t *aaBg = nullptr) {
  if (!rows || gw <= 0 || gh <= 0) return 0;
  if (rowFrom < 0) rowFrom = 0;
  if (rowTo > gh) rowTo = gh;
  if (rowTo <= rowFrom) return 0;
  float xa = kb_lxf(v, dx), xb = kb_lxf(v, dx + wD);
  if (xa > xb) { float t = xa; xa = xb; xb = t; }
  float ya = kb_lyf(v, dy), yb = kb_lyf(v, dy + hD);
  if (ya > yb) { float t = ya; ya = yb; yb = t; }
  if (!(xb > xa + 0.001f) || !(yb > ya + 0.001f)) return 0;
  int x0 = (int)floorf(xa);
  int x1 = (int)ceilf(xb);
  int y0 = (int)floorf(ya);
  int y1 = (int)ceilf(yb);
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > 320) x1 = 320;
  if (y1 > 320) y1 = 320;
  if (x0 >= x1 || y0 >= y1) return 0;

  const uint16_t color = kb_col(rgb);
  const float invW = (float)gw / (xb - xa);
  const float invH = (float)gh / (yb - ya);
  /* 小字（逻辑高度很小）降采样时用更宽松的覆盖阈值，避免 1px 细笔画被采样漏掉。 */
  const float logicalH = yb - ya;
  int minHits = 4;
  if (logicalH < 8.0f) minHits = 1;
  else if (logicalH < 14.0f) minHits = 2;
  else if (logicalH < 19.0f) minHits = 3;

  /* 覆盖度抗锯齿：3×3 采样命中的边缘像素不再被阈值直接丢弃。
     命中 1..minHits-1 的像素用与背景混合的柔和边缘色，达到 minHits 才是正文色；
     同一行相邻同色像素合并为 run，纵向同色合并。这样细笔画不会被采样漏掉，
     斜线/曲线边缘也更顺。只保留「边缘 / 正文」两档，避免图元数成倍增加。
     小字（logicalH<8、minHits=1）仍按原二值阈值。 */
  const bool useAA = (aaBg != nullptr && minHits >= 2);
  uint16_t palette[5];
  palette[0] = 0;
  palette[1] = color;
  palette[2] = color;
  palette[3] = color;
  palette[4] = color;
  if (useAA) {
    palette[1] = kb_col(kb_mix(*aaBg, rgb, 0.55f));
    palette[minHits] = color;
  }

  short pX[KB_RUN_MAX], pW[KB_RUN_MAX], pY[KB_RUN_MAX], pH[KB_RUN_MAX];
  unsigned char pL[KB_RUN_MAX];
  int pn = 0;
  int drawn = 0;

  for (int ly = y0; ly < y1; ly++) {
    /* 该逻辑行对应的 3 个源行采样序号 */
    int rs[3];
    for (int s = 0; s < 3; s++) {
      float yy = (float)ly + ((float)s + 0.5f) * (1.0f / 3.0f);
      int r = (int)floorf((yy - ya) * invH);
      rs[s] = r;
    }
    int rowsUseful = 0;
    for (int s = 0; s < 3; s++) {
      if (rs[s] >= rowFrom && rs[s] < rowTo && rs[s] >= 0 && rs[s] < gh) rowsUseful = 1;
    }
    if (!rowsUseful) continue;

    short cX[KB_RUN_MAX], cW[KB_RUN_MAX];
    unsigned char cL[KB_RUN_MAX];
    int cn = 0;
    int runStart = -1;
    int runLevel = 0;
    for (int lx = x0; lx <= x1; lx++) {
      int level = 0;
      if (lx < x1) {
        int hits = 0;
        for (int sx = 0; sx < 3; sx++) {
          float xx = (float)lx + ((float)sx + 0.5f) * (1.0f / 3.0f);
          int c = (int)floorf((xx - xa) * invW);
          if (c < 0 || c >= gw) continue;
          if (v.mirror) c = gw - 1 - c;
          uint16_t bit = (uint16_t)(1u << (15 - c));
          for (int sy = 0; sy < 3; sy++) {
            int r = rs[sy];
            if (r >= rowFrom && r < rowTo && r >= 0 && r < gh && (rows[r] & bit)) hits++;
          }
        }
        if (useAA) {
          if (hits >= minHits) level = minHits;
          else if (hits > 0) level = 1;
        } else if (hits >= minHits) level = 1;
      }
      if (level > 0) {
        if (runStart < 0) {
          runStart = lx;
          runLevel = level;
        } else if (level != runLevel) {
          if (cn < KB_RUN_MAX) {
            cX[cn] = (short)runStart;
            cW[cn] = (short)(lx - runStart);
            cL[cn] = (unsigned char)runLevel;
            cn++;
          } else {
            sceneRect(runStart, ly, lx - runStart, 1, palette[runLevel]);
            drawn++;
          }
          runStart = lx;
          runLevel = level;
        }
      } else if (runStart >= 0) {
        if (cn < KB_RUN_MAX) {
          cX[cn] = (short)runStart;
          cW[cn] = (short)(lx - runStart);
          cL[cn] = (unsigned char)runLevel;
          cn++;
        } else {
          sceneRect(runStart, ly, lx - runStart, 1, palette[runLevel]);
          drawn++;
        }
        runStart = -1;
      }
    }

    /* 把本行的 run 与上一行同 x/w/档位的 pending 合并（纵向拉长），不匹配的 flush。 */
    uint32_t keep = 0;
    for (int c = 0; c < cn; c++) {
      int found = -1;
      for (int p = 0; p < pn; p++) {
        if (!(keep & (1u << p)) && pX[p] == cX[c] && pW[p] == cW[c] && pL[p] == cL[c]) { found = p; break; }
      }
      if (found >= 0) {
        pH[found] = (short)(pH[found] + 1);
        keep |= (1u << found);
      } else if (pn < KB_RUN_MAX) {
        pX[pn] = cX[c];
        pW[pn] = cW[c];
        pY[pn] = (short)ly;
        pH[pn] = 1;
        pL[pn] = cL[c];
        keep |= (1u << pn);
        pn++;
      } else {
        sceneRect(cX[c], ly, cW[c], 1, palette[cL[c]]);
        drawn++;
      }
    }
    int nn = 0;
    for (int p = 0; p < pn; p++) {
      if (keep & (1u << p)) {
        if (nn != p) {
          pX[nn] = pX[p];
          pW[nn] = pW[p];
          pY[nn] = pY[p];
          pH[nn] = pH[p];
          pL[nn] = pL[p];
        }
        nn++;
      } else {
        sceneRect(pX[p], pY[p], pW[p], pH[p], palette[pL[p]]);
        drawn++;
      }
    }
    pn = nn;
  }
  for (int p = 0; p < pn; p++) {
    sceneRect(pX[p], pY[p], pW[p], pH[p], palette[pL[p]]);
    drawn++;
  }
  return drawn;
}

/** 2×2（lod=1）/ 4×4（lod=2）OR 降采样；输出沿用 bit15 = 第 0 列的布局。 */
static void kb_mask_lod(const uint16_t *src, int gw, int gh, int lod,
                        uint16_t *out, int *gwOut, int *ghOut) {
  if (lod <= 0) {
    for (int r = 0; r < gh && r < 16; r++) out[r] = src[r];
    *gwOut = gw;
    *ghOut = gh;
    return;
  }
  int step = (lod == 1) ? 2 : 4;
  int w = gw / step;
  int h = gh / step;
  if (w < 1) w = 1;
  if (h < 1) h = 1;
  for (int r = 0; r < h; r++) {
    uint16_t m = 0;
    for (int c = 0; c < w; c++) {
      int hit = 0;
      for (int dy = 0; dy < step && !hit; dy++) {
        int sr = r * step + dy;
        if (sr >= gh) break;
        for (int dx = 0; dx < step; dx++) {
          int sc = c * step + dx;
          if (sc >= gw) break;
          if ((src[sr] >> (15 - sc)) & 1u) { hit = 1; break; }
        }
      }
      if (hit) m |= (uint16_t)(1u << (15 - c));
    }
    out[r] = m;
  }
  *gwOut = w;
  *ghOut = h;
}

/* ------------------------------------------------------------------ */
/* 背景 / 状态栏 / 提示（仅 backdrop=1）                                  */
/* ------------------------------------------------------------------ */

static kb_rgb_t kb_panel_bg() { return kb_rgb(9.0f, 17.0f, 33.0f); }
static kb_rgb_t kb_warm_col() { return kb_rgb(255.0f, 186.0f, 96.0f); }

/** 纵向背景色：深海军蓝 → 近黑。 */
static kb_rgb_t kb_bg_col(float y) {
  y = kb_clampf(y, 0.0f, 480.0f);
  if (y < 160.0f) return kb_mix(kb_rgb(8.0f, 16.0f, 36.0f), kb_rgb(6.0f, 12.0f, 27.0f), y / 160.0f);
  if (y < 330.0f) return kb_mix(kb_rgb(6.0f, 12.0f, 27.0f), kb_rgb(4.0f, 8.0f, 19.0f), (y - 160.0f) / 170.0f);
  return kb_mix(kb_rgb(4.0f, 8.0f, 19.0f), kb_rgb(2.0f, 4.0f, 10.0f), (y - 330.0f) / 150.0f);
}

/** 圆角矩形填充：中央十字矩形 + 4 个角圆（sceneRect / sceneCircle 组合）。 */
static void kb_round_fill(const kb_view_t &v, float x, float y, float w, float h, float r, kb_rgb_t c) {
  if (r > w * 0.5f) r = w * 0.5f;
  if (r > h * 0.5f) r = h * 0.5f;
  kb_rect_d(v, x + r, y, w - 2.0f * r, h, c);
  kb_rect_d(v, x, y + r, w, h - 2.0f * r, c);
  kb_circle_d(v, x + r, y + r, r, c);
  kb_circle_d(v, x + w - r, y + r, r, c);
  kb_circle_d(v, x + r, y + h - r, r, c);
  kb_circle_d(v, x + w - r, y + h - r, r, c);
}

/** 角落柔光：由外到内画若干层圆，颜色向 tint 递进（用混色模拟透明度）。 */
static void kb_corner_glow(const kb_view_t &v, float cx, float cy, float rMax,
                           kb_rgb_t tint, float strength, int rings) {
  kb_rgb_t base = kb_bg_col(cy);
  for (int i = 0; i < rings; i++) {
    float u = (rings > 1) ? (float)i / (float)(rings - 1) : 1.0f;
    float r = rMax * (1.0f - 0.68f * u);
    float k = strength * (0.16f + 0.84f * u * u);
    kb_circle_d(v, cx, cy, r, kb_mix(base, tint, k));
  }
}

/** 纯文本定宽（设计像素）。 */
static float kb_text_width(const char *s, float fontPx) {
  float unit = fontPx / 16.0f;
  int i = 0;
  float w = 0.0f;
  if (!s) return 0.0f;
  while (s[i]) {
    int cp = kb_utf8_next(s, &i);
    if (cp < 0) break;
    int gi = (cp <= 0xFFFF) ? kb_glyph_index((uint16_t)cp) : -1;
    int gw = gi >= 0 ? (int)MR_RING_FONT_W[gi] : 8;
    w += (float)gw * unit;
  }
  return w;
}

/** 小号 UI 文本（状态栏 / 提示）：不做镜像重排，由 kb_lxf 直接翻转整幅。 */
static float kb_draw_ui_text(const kb_view_t &v, const char *s, float xD, float yD,
                             float fontPx, kb_rgb_t color) {
  float unit = fontPx / 16.0f;
  float pen = xD;
  int i = 0;
  if (!s) return pen;
  while (s[i]) {
    int cp = kb_utf8_next(s, &i);
    if (cp < 0) break;
    int gi = (cp <= 0xFFFF && cp > 0x20) ? kb_glyph_index((uint16_t)cp) : -1;
    int gw = 8;
    if (cp <= 0xFFFF) {
      int raw = kb_glyph_index((uint16_t)cp);
      gw = raw >= 0 ? (int)MR_RING_FONT_W[raw] : 8;
    }
    float adv = (float)gw * unit;
    if (gi >= 0) {
      uint16_t rows[16];
      kb_glyph_rows16(gi, rows);
      kb_blit_mask(v, rows, gw, 16, pen, yD, adv, fontPx, 0, 16, color);
    }
    pen += adv;
  }
  return pen;
}

/**
 * 深色全息打字机场景：渐变 / 角落柔光 / 玻璃面板 / 点阵 / 浮尘 / 状态栏 / 提示。
 * state: 0 IDLE, 1 LIVE, 2 AUTO(demo)。
 */
static void kb_draw_backdrop(const kb_view_t &v, const kb_cfg_t &k, kb_rgb_t fg, kb_rgb_t accent,
                             float amb, int state, uint32_t seed) {
  const float glowK = k.glow;

  /* 1) 纵向渐变：16 条略重叠的横带（sceneRect ×16） */
  for (int i = 0; i < 16; i++) {
    float y0 = (float)i * 30.0f;
    kb_rect_d(v, 0.0f, y0, 480.0f, 31.0f, kb_bg_col(y0 + 15.0f));
  }

  /* 2) 背景角落柔光（压在面板下面，只在四周透出） */
  kb_corner_glow(v, 22.0f, 18.0f, 188.0f, kb_rgb(50.0f, 196.0f, 255.0f), 0.42f, 5);
  kb_corner_glow(v, 464.0f, 40.0f, 176.0f, kb_rgb(128.0f, 96.0f, 255.0f), 0.36f, 5);
  kb_corner_glow(v, 462.0f, 474.0f, 192.0f, kb_rgb(255.0f, 78.0f, 168.0f), 0.34f, 5);
  kb_corner_glow(v, 8.0f, 470.0f, 160.0f, kb_rgb(58.0f, 108.0f, 255.0f), 0.28f, 4);

  /* 3) 玻璃面板：外沿细亮边（稍大一圈）+ 内层深色玻璃 + 顶部高光线 */
  kb_rgb_t panelBg = kb_panel_bg();
  kb_rgb_t edge = kb_mix(kb_rgb(6.0f, 12.0f, 24.0f), accent, 0.32f + 0.18f * glowK);
  kb_round_fill(v, 26.0f, 50.0f, 428.0f, 384.0f, 26.0f, edge);
  kb_round_fill(v, 27.5f, 51.5f, 425.0f, 381.0f, 24.5f, panelBg);

  /* 顶部玻璃高光：一条 1px 亮线 + 轻薄的玻璃渐变带（都在圆角直边区域内） */
  kb_rect_d(v, 56.0f, 54.0f, 368.0f, 1.15f, kb_mix(panelBg, kb_rgb(210.0f, 235.0f, 255.0f), 0.26f));
  kb_rect_d(v, 52.0f, 55.2f, 376.0f, 14.0f, kb_mix(panelBg, accent, 0.032f + 0.02f * glowK));
  kb_rect_d(v, 52.0f, 69.2f, 376.0f, 8.0f, kb_mix(panelBg, accent, 0.015f + 0.01f * glowK));

  /* 4) 淡点阵（面板内部，11×9=99 个 1 逻辑像素点） */
  kb_rgb_t dotC = kb_mix(panelBg, accent, 0.10f + 0.05f * glowK);
  for (int j = 0; j < 9; j++) {
    float dy = 110.0f + (float)j * 34.0f;
    for (int i = 0; i < 11; i++) {
      float dx = 57.0f + (float)i * 35.0f;
      kb_rect_d(v, dx, dy, 2.0f, 2.0f, dotC);
    }
  }

  /* 5) 分隔线 + 面板角落括线 */
  kb_rgb_t sepC = kb_mix(panelBg, accent, 0.24f + 0.10f * glowK);
  kb_rect_d(v, 44.0f, 86.0f, 392.0f, 1.3f, sepC);
  kb_rect_d(v, 44.0f, 406.0f, 392.0f, 1.3f, kb_mix(panelBg, accent, 0.18f + 0.08f * glowK));
  kb_rgb_t brC = kb_mix(kb_bg_col(48.0f), accent, 0.62f);
  kb_rect_d(v, 16.0f, 42.0f, 24.0f, 2.4f, brC);
  kb_rect_d(v, 16.0f, 42.0f, 2.4f, 24.0f, brC);
  kb_rect_d(v, 440.0f, 42.0f, 24.0f, 2.4f, brC);
  kb_rect_d(v, 461.6f, 42.0f, 2.4f, 24.0f, brC);
  kb_rect_d(v, 16.0f, 437.6f, 24.0f, 2.4f, brC);
  kb_rect_d(v, 16.0f, 415.6f, 2.4f, 24.0f, brC);
  kb_rect_d(v, 440.0f, 437.6f, 24.0f, 2.4f, brC);
  kb_rect_d(v, 461.6f, 415.6f, 2.4f, 24.0f, brC);

  /* 6) 状态栏：左标题 + 左竖条；右指示点 + LIVE/AUTO/IDLE */
  kb_rgb_t titleC = kb_mix(panelBg, fg, 0.78f);
  kb_rgb_t subC = kb_mix(panelBg, accent, 0.72f);
  kb_rect_d(v, 44.0f, 62.0f, 3.0f, 14.0f, accent);
  float tx = kb_draw_ui_text(v, "CYBERPRISM", 52.0f, 60.5f, 13.5f, titleC);
  kb_draw_ui_text(v, " · LIVE TYPING", tx, 60.5f, 13.5f, subC);

  const char *stText = "IDLE";
  if (state == 1) stText = "LIVE";
  else if (state == 2) stText = "AUTO";
  float sw = kb_text_width(stText, 12.5f);
  float stX = 436.0f - sw;
  kb_rgb_t indicator = accent;
  float pulse = 1.0f;
  if (state == 0) {
    indicator = kb_mix(panelBg, accent, 0.36f);
    pulse = 1.0f;
  } else if (state == 2) {
    pulse = 0.55f + 0.45f * sinf(amb * 2.1f);
    indicator = kb_mix(panelBg, accent, 0.5f + 0.5f * pulse);
  } else {
    /* LIVE：常亮 + 轻微呼吸（不依赖闪烁，保持"正在录入"的稳定） */
    pulse = 0.85f + 0.15f * sinf(amb * 5.0f);
    indicator = kb_mix(panelBg, accent, 0.55f + 0.45f * pulse);
  }
  kb_circle_d(v, stX - 10.5f, 67.6f, 3.2f, indicator);
  if (state != 0) kb_circle_d(v, stX - 10.5f, 67.6f, 1.4f, kb_mix(indicator, kb_rgb(255.0f, 255.0f, 255.0f), 0.55f));
  kb_draw_ui_text(v, stText, stX, 61.2f, 12.5f, kb_mix(panelBg, fg, state == 0 ? 0.42f : 0.72f));

  /* 7) 底部提示 + 当前淡出风格名（右对齐） */
  kb_draw_ui_text(v, "点击画面输入 · 支持中文输入法", 44.0f, 407.5f, 16.5f,
                  kb_mix(panelBg, fg, 0.40f));
  const char *fadeName = KB_FADE_NAMES[k.fade & 3];
  float fw = kb_text_width(fadeName, 10.5f);
  kb_draw_ui_text(v, fadeName, 436.0f - fw, 412.5f, 10.5f, kb_mix(panelBg, accent, 0.62f));

  /* 8) 浮尘（解析式，随 amb 缓慢上浮 + 闪烁；20 颗） */
  for (int i = 0; i < 20; i++) {
    uint32_t hi = kb_hash((uint32_t)i * 2654435761u + 0x51ED270Bu, seed);
    float hx = (float)(hi & 0xFFu) * (1.0f / 255.0f);
    float hs = (float)((hi >> 8) & 0xFFu) * (1.0f / 255.0f);
    float hy = (float)((hi >> 16) & 0xFFu) * (1.0f / 255.0f);
    float sp = 7.0f + 15.0f * hx;
    float yy = 480.0f - fmodf(hy * 480.0f + amb * sp, 480.0f);
    float xx = 12.0f + hx * 456.0f + sinf(amb * 0.33f + (float)i * 1.7f) * 10.0f;
    float tw = 0.5f + 0.5f * sinf(amb * (0.7f + hs) + (float)i * 2.1f);
    float kk = (0.10f + 0.22f * hs) * (0.35f + 0.65f * tw) * (0.35f + 0.65f * glowK);
    kb_rgb_t dc = kb_mix(kb_bg_col(yy), accent, 0.75f);
    kb_circle_d(v, xx, yy, 1.0f + 0.8f * hx, kb_mix(kb_bg_col(yy), dc, kk));
  }
}

/* ------------------------------------------------------------------ */
/* 文字布局（自动换行 / 最近行窗口）                                      */
/* ------------------------------------------------------------------ */

typedef struct { int start, end; } kb_line_t;

typedef struct {
  float cursorX;    /* 最新行末尾（设计坐标） */
  float cursorTop;
  float cursorH;
} kb_text_out_t;

static void kb_push_line(kb_line_t *lines, int *pn, int maxLines, int s, int e) {
  if (*pn >= maxLines) {
    for (int i = 1; i < maxLines; i++) lines[i - 1] = lines[i];
    *pn = maxLines - 1;
  }
  lines[*pn].start = s;
  lines[*pn].end = e;
  (*pn)++;
}

/**
 * 贪心换行：按码点前进宽度（ASCII 8 格 / 其它 16 格 × 字号/16）换行；
 * 显式 '\n' 换行；行首空格丢弃；超长单词按字符硬折。
 * 只保留最近 maxLines 行（超出时丢最旧行）。
 */
static int kb_wrap(const uint16_t *cps, int count, float size, kb_line_t *lines, int maxLines) {
  const float width = KB_TEXT_X1 - KB_TEXT_X0;
  const float unit = size / 16.0f;
  int n = 0;
  int lineStart = 0;
  int lastSpace = -1;      /* 当前行最近的空格位置（英文优先在词边界换行） */
  float pen = 0.0f;
  bool has = false;
  for (int i = 0; i <= count; i++) {
    if (i == count) {
      kb_push_line(lines, &n, maxLines, lineStart, count);
      break;
    }
    uint16_t cp = cps[i];
    if (cp == '\r') { if (!has) lineStart = i + 1; continue; }
    if (cp == '\n') {
      kb_push_line(lines, &n, maxLines, lineStart, i);
      lineStart = i + 1;
      pen = 0.0f;
      has = false;
      lastSpace = -1;
      continue;
    }
    if (cp < 0x20 && cp != '\t') { if (!has) lineStart = i + 1; continue; }
    if (cp == ' ' || cp == '\t') {
      if (!has) { lineStart = i + 1; continue; }
      float w = kb_cp_advance(cp, unit);
      if (pen + w > width + 0.01f) {
        kb_push_line(lines, &n, maxLines, lineStart, i);
        lineStart = i + 1;
        pen = 0.0f;
        has = false;
        lastSpace = -1;
        continue;
      }
      pen += w;
      lastSpace = i;
      continue;
    }
    float w = kb_cp_advance(cp, unit);
    if (has && pen + w > width + 0.01f) {
      if (lastSpace >= lineStart) {
        /* 英文单词：回退到最近空格后换行（空格本身不进入下一行行首）。 */
        int brk = lastSpace;
        kb_push_line(lines, &n, maxLines, lineStart, brk);
        lineStart = brk + 1;
        pen = 0.0f;
        for (int k = lineStart; k < i; k++) pen += kb_cp_advance(cps[k], unit);
        has = (i > lineStart);
        lastSpace = -1;
      }
      if (has && pen + w > width + 0.01f) {
        /* 没有空格可断（或单个长单词比一行还长）：按字符硬折。 */
        kb_push_line(lines, &n, maxLines, lineStart, i);
        lineStart = i;
        pen = 0.0f;
        has = false;
        lastSpace = -1;
      }
    }
    pen += w;
    has = true;
  }
  return n;
}

static float kb_line_width(const uint16_t *cps, const kb_line_t &ln, float unit) {
  float w = 0.0f;
  for (int i = ln.start; i < ln.end; i++) w += kb_cp_advance(cps[i], unit);
  return w;
}

static int kb_line_glyphs(const uint16_t *cps, const kb_line_t &ln) {
  int n = 0;
  for (int i = ln.start; i < ln.end; i++) {
    if (cps[i] > 0x20) n++;
  }
  return n;
}

/* ------------------------------------------------------------------ */
/* 粒子 / 余烬（解析式，无状态；从字形亮格出发）                          */
/* ------------------------------------------------------------------ */

static inline int kb_pop16(uint16_t x) {
  return __builtin_popcount((unsigned)x);
}

/** 取第 target 个亮格（按行优先），返回列/行（0..15）。 */
static int kb_pick_set_bit(const uint16_t *rows, uint16_t mask, int target, int *col, int *row) {
  for (int r = 0; r < 16; r++) {
    uint16_t bits = (uint16_t)(rows[r] & mask);
    int pc = kb_pop16(bits);
    if (target >= pc) { target -= pc; continue; }
    for (int c = 0; c < 16; c++) {
      if ((bits >> (15 - c)) & 1u) {
        if (target == 0) { *col = c; *row = r; return 1; }
        target--;
      }
    }
  }
  return 0;
}

typedef struct {
  kb_view_t v;
  float fontPx;
  float inDur;
  int fade;
  float fadeP;
  float fadeDur;
  float glowK;
  kb_rgb_t fg, accent, bg;
  int lod;
  int particles;
  int embers;
  uint32_t glitchStep;
  uint32_t seed;
  int glyphs;
} kb_ctx_t;

/** kbFade=1 粒子消散：每字按 hash 从亮格取 ~2..16 个原点，向外/向上/旋涡散开并变暗。 */
static void kb_emit_particles(const kb_ctx_t &c, const uint16_t *full, int gw,
                              float gx, float gy, float boxW, uint32_t gseed) {
  if (c.particles <= 0 || c.fadeP <= 0.02f) return;
  uint16_t mask = (gw >= 16) ? 0xFFFFu : (uint16_t)(0xFFFFu << (16 - gw));
  int bits = 0;
  for (int r = 0; r < 16; r++) bits += kb_pop16((uint16_t)(full[r] & mask));
  if (bits <= 0) return;
  const float p = c.fadeP;
  const float t = p * c.fadeDur;
  const float cxg = gx + boxW * 0.5f;
  const float cyg = gy + c.fontPx * 0.5f;
  const float glowK = c.glowK;
  for (int j = 0; j < c.particles; j++) {
    uint32_t h1 = kb_hash(gseed ^ 0xA341316Cu, (uint32_t)j * 0x9E3779B1u + 0x85EBCA6Bu);
    uint32_t h2 = kb_hash(h1, 0xC2B2AE35u);
    int target = (int)((h1 & 0xFFFFFFu) % (uint32_t)bits);
    int col = 0, row = 0;
    if (!kb_pick_set_bit(full, mask, target, &col, &row)) continue;
    float ox = gx + ((float)col + 0.5f) * c.fontPx * (1.0f / 16.0f);
    float oy = gy + ((float)row + 0.5f) * c.fontPx * (1.0f / 16.0f);
    float r1 = kb_h01(h1, 11u), r2 = kb_h01(h1, 23u);
    float r3 = kb_h01(h2, 37u), r4 = kb_h01(h2, 53u), r5 = kb_h01(h2, 71u);
    float ang = r1 * 6.2831853f;
    float sp = 10.0f + 44.0f * r2;
    float vx = cosf(ang) * sp + (ox - cxg) * 1.4f;
    float vy = sinf(ang) * sp * 0.6f - 20.0f - 24.0f * r3 + (oy - cyg) * 0.9f;
    float px = ox + vx * t + sinf(t * 2.9f + r4 * 6.2831853f) * (5.0f + 5.0f * r5) * t;
    float py = oy + vy * t - 6.0f * t * t + cosf(t * 2.1f + r5 * 6.2831853f) * 4.0f * t;
    if (px < -24.0f || px > 504.0f || py < -24.0f || py > 504.0f) continue;
    float fadeK = 1.0f - p;
    float a = powf(fadeK, 1.15f) * (0.55f + 0.45f * r4);
    a *= (0.35f + 0.65f * glowK);
    if (a < 0.04f) continue;
    kb_rgb_t pc = kb_mix(c.fg, c.accent, r5);
    if (r3 > 0.82f) pc = kb_mix(pc, kb_rgb(255.0f, 238.0f, 206.0f), 0.55f);
    if (r2 < 0.18f) pc = kb_mix(pc, c.accent, 0.5f);
    pc = kb_mix(c.bg, pc, a);
    kb_circle_d(c.v, px, py, 1.0f + 1.7f * r5, pc);
  }
}

/** kbFade=2 余烬上浮：每字少量暖色火星向上飘、闪烁、熄灭。 */
static void kb_emit_embers(const kb_ctx_t &c, const uint16_t *full, int gw,
                           float gx, float gy, float boxW, uint32_t gseed) {
  if (c.embers <= 0 || c.fadeP <= 0.02f) return;
  (void)boxW;
  uint16_t mask = (gw >= 16) ? 0xFFFFu : (uint16_t)(0xFFFFu << (16 - gw));
  int bits = 0;
  for (int r = 0; r < 16; r++) bits += kb_pop16((uint16_t)(full[r] & mask));
  if (bits <= 0) return;
  const float p = c.fadeP;
  const float t = p * c.fadeDur;
  const float glowK = c.glowK;
  for (int j = 0; j < c.embers; j++) {
    uint32_t h1 = kb_hash(gseed ^ 0x2545F491u, (uint32_t)j * 0x9E3779B1u + 0xC2B2AE35u);
    uint32_t h2 = kb_hash(h1, 0x27D4EB2Du);
    int target = (int)((h1 & 0xFFFFFFu) % (uint32_t)bits);
    int col = 0, row = 0;
    if (!kb_pick_set_bit(full, mask, target, &col, &row)) continue;
    float r1 = kb_h01(h1, 13u), r2 = kb_h01(h1, 29u);
    float r3 = kb_h01(h2, 41u), r4 = kb_h01(h2, 59u), r5 = kb_h01(h2, 83u);
    float ox = gx + ((float)col + 0.5f) * c.fontPx * (1.0f / 16.0f);
    float oy = gy + ((float)row + 0.5f) * c.fontPx * (1.0f / 16.0f);
    float px = ox + sinf(t * 3.1f + r1 * 6.2831853f) * (3.0f + 5.0f * r3) + (r2 - 0.5f) * 8.0f * t;
    float py = oy - (16.0f + 34.0f * r2) * t - 4.0f * t * t;
    if (px < -24.0f || px > 504.0f || py < -24.0f || py > 504.0f) continue;
    float flick = 0.55f + 0.45f * sinf(t * 17.0f + r5 * 6.2831853f);
    float a = powf(1.0f - p, 1.15f) * (0.55f + 0.45f * r4) * (0.6f + 0.4f * flick);
    a *= (0.35f + 0.65f * glowK);
    if (a < 0.04f) continue;
    kb_rgb_t pc = kb_mix(kb_rgb(255.0f, 172.0f, 86.0f), c.accent, r5 * 0.35f);
    if (flick > 0.8f) pc = kb_mix(pc, kb_rgb(255.0f, 240.0f, 196.0f), 0.45f);
    pc = kb_mix(c.bg, pc, a);
    kb_circle_d(c.v, px, py, 0.9f + 1.4f * r5, pc);
  }
}

/* ------------------------------------------------------------------ */
/* 单字绘制：入场 / 淡出四种风格                                          */
/* ------------------------------------------------------------------ */

/** 故障溶解的局部绘制：4 条横向切片各自抖动 / 消失 + RGB 错位重影 + 闪烁。 */
static void kb_draw_glyph_glitch(const kb_ctx_t &c, const uint16_t *rows, int gw, int gh,
                                 float xD, float yD, float wD, float hD, kb_rgb_t col,
                                 float gAmt, uint32_t gseed) {
  if (gAmt < 0.02f) {
    kb_blit_mask(c.v, rows, gw, gh, xD, yD, wD, hD, 0, gh, col);
    return;
  }
  const uint32_t step = c.glitchStep;
  if (kb_h01(gseed, step + 0x101u) < gAmt * 0.30f) return;   /* 整个字符偶发消失 */
  const int bands = 4;
  const int bandRows = (gh + bands - 1) / bands;
  const float jit = gAmt * 9.5f;                             /* 设计像素抖动幅度 */
  const float splitAmp = 0.8f + gAmt * 3.8f;
  for (int b = 0; b < bands; b++) {
    int r0 = b * bandRows;
    if (r0 >= gh) break;
    int r1 = r0 + bandRows;
    if (r1 > gh) r1 = gh;
    uint32_t hb = kb_hash(gseed + (uint32_t)(b + 1) * 0x9E3779B1u, step);
    float hf1 = (float)(hb & 0xFFFFFFu) * (1.0f / 16777216.0f);
    float hf2 = kb_h01(hb, 0x51ED270Bu);
    if (hf1 < gAmt * 0.60f) continue;                        /* 横向切片被抹掉 */
    float dx = (hf2 * 2.0f - 1.0f) * jit;
    float bright = 0.55f + 0.45f * hf2;
    kb_rgb_t mainC = kb_mix(c.bg, col, bright);
    uint32_t hg = kb_hash(hb, 0x27D4EB2Du);
    if ((hg & 0xFFu) < (uint32_t)(70.0f + 130.0f * gAmt)) {
      float sp = splitAmp * (0.6f + 0.4f * hf2);
      kb_rgb_t rc = kb_mix(c.bg, kb_rgb(255.0f, 64.0f, 84.0f), 0.55f + 0.30f * bright);
      kb_rgb_t cc = kb_mix(c.bg, c.accent, 0.55f + 0.30f * bright);
      kb_blit_mask(c.v, rows, gw, gh, xD + dx - sp, yD, wD, hD, r0, r1, rc);
      kb_blit_mask(c.v, rows, gw, gh, xD + dx + sp, yD, wD, hD, r0, r1, cc);
    }
    kb_blit_mask(c.v, rows, gw, gh, xD + dx, yD, wD, hD, r0, r1, mainC);
  }
}

static void kb_draw_glyph(kb_ctx_t &c, int gi, float xD, float yD, float boxW,
                          float ageMs, uint32_t gseed) {
  int gw0 = (int)MR_RING_FONT_W[gi];
  uint16_t full[16];
  kb_glyph_rows16(gi, full);
  uint16_t rows[16];
  int gw = gw0, gh = 16;
  if (c.lod > 0) {
    kb_mask_lod(full, gw0, 16, c.lod, rows, &gw, &gh);
  } else {
    for (int r = 0; r < 16; r++) rows[r] = full[r];
  }

  float tIn = 1.0f;
  if (c.inDur > 0.001f) tIn = kb_sat(ageMs * 0.001f / c.inDur);
  float eIn = 1.0f - (1.0f - tIn) * (1.0f - tIn);
  float introK = 1.0f - eIn;

  kb_rgb_t col = c.fg;
  float dy = 0.0f;
  float scale = 1.0f;
  bool glitch = false;
  float gAmt = 0.0f;

  if (tIn < 1.0f) {
    if (c.fade == 0) {
      col = kb_mix(c.bg, col, eIn);
      dy -= introK * 3.5f;
    } else if (c.fade == 1) {
      kb_rgb_t flash = kb_mix(c.accent, kb_rgb(255.0f, 255.0f, 255.0f), 0.35f);
      col = kb_mix(flash, col, eIn);
      scale = 0.78f + 0.22f * eIn;
      dy -= introK * 1.5f;
    } else if (c.fade == 2) {
      col = kb_mix(kb_warm_col(), col, eIn);
      dy -= introK * 4.5f;
    } else {
      col = kb_mix(c.accent, col, eIn);
      glitch = true;
      gAmt = introK * 0.85f;
    }
  }

  float fp = c.fadeP;
  if (fp > 0.0f) {
    if (c.fade == 0) {
      col = kb_mix(col, c.bg, kb_sat(fp * 1.06f));
      dy -= fp * 6.5f;
    } else if (c.fade == 1) {
      col = kb_mix(col, c.bg, kb_sat(fp * 1.18f));
      dy -= fp * 1.5f;
    } else if (c.fade == 2) {
      col = kb_mix(col, kb_warm_col(), kb_sat(fp * 1.5f) * 0.85f);
      col = kb_mix(col, c.bg, kb_sat(fp * fp * 1.05f));
      dy -= fp * 13.0f;
    } else {
      col = kb_mix(col, c.bg, kb_sat(fp * 0.62f));
      if (fp > gAmt) gAmt = fp;
      glitch = true;
    }
  }

  float gx = xD, gy = yD + dy;
  float wD = boxW, hD = c.fontPx;
  if (scale < 0.999f) {
    gx = xD + boxW * (1.0f - scale) * 0.5f;
    gy = yD + dy + c.fontPx * (1.0f - scale) * 0.5f;
    wD = boxW * scale;
    hD = c.fontPx * scale;
  }
  if (glitch) {
    kb_draw_glyph_glitch(c, rows, gw, gh, gx, gy, wD, hD, col, gAmt, gseed);
  } else {
    /* 长文字的半分辨率 LOD 不再叠两档抗锯齿，控制最坏帧图元数。 */
    kb_blit_mask(c.v, rows, gw, gh, gx, gy, wD, hD, 0, gh, col,
                 c.lod == 0 ? &c.bg : nullptr);
  }

  if (fp > 0.02f) {
    if (c.fade == 1 && c.particles > 0) kb_emit_particles(c, full, gw0, gx, gy, wD, gseed);
    else if (c.fade == 2 && c.embers > 0) kb_emit_embers(c, full, gw0, gx, gy, wD, gseed);
  }
}

/* ------------------------------------------------------------------ */
/* 文字块：排版窗口 + 辉光垫层 + 逐字绘制 + 光标位置                       */
/* ------------------------------------------------------------------ */

static void kb_draw_text(const kb_view_t &v, const kb_cfg_t &k,
                         const uint16_t *cps, const float *ages, int count,
                         float fadeP, float inDur, uint32_t glitchStep, uint32_t seed,
                         kb_rgb_t fg, kb_rgb_t accent, kb_rgb_t bg, kb_text_out_t *out) {
  const float size = k.size;
  const float lineH = size * KB_LINE_RATIO;
  const float unit = size / 16.0f;

  kb_line_t lines[KB_MAX_LINES];
  int nLines = kb_wrap(cps, count, size, lines, KB_MAX_LINES);

  int maxByHeight = (int)floorf((KB_TEXT_Y1 - KB_TEXT_Y0) / lineH);
  if (maxByHeight < 3) maxByHeight = 3;
  if (maxByHeight > KB_MAX_LINES) maxByHeight = KB_MAX_LINES;

  int vis = nLines < maxByHeight ? nLines : maxByHeight;
  int glyphs = 0;
  for (int i = nLines - vis; i < nLines; i++) glyphs += kb_line_glyphs(cps, lines[i]);
  while (vis > 3 && glyphs > KB_VISIBLE_GLYPH_CAP) {
    glyphs -= kb_line_glyphs(cps, lines[nLines - vis]);
    vis--;
  }

  const int first = nLines - vis;
  float lastW = kb_line_width(cps, lines[nLines - 1], unit);
  out->cursorX = KB_TEXT_X0 + lastW;
  out->cursorTop = KB_TEXT_Y0 + (float)(vis - 1) * lineH + (lineH - size) * 0.5f;
  out->cursorH = size;

  if (count <= 0 || fadeP >= 1.0f) return;

  const int lod = (glyphs > KB_LOD_FULL_MAX) ? 1 : 0;

  /* 文字后的柔光垫层：每行 2 个宽椭圆（仅在 glow>0 时） */
  if (k.glow > 0.001f) {
    float bedK = 1.0f;
    float warmMix = 0.0f;
    float dyS = 0.0f;
    if (fadeP > 0.0f) {
      if (k.fade == 0) { bedK = powf(1.0f - fadeP, 1.4f); dyS = -fadeP * 6.5f; }
      else if (k.fade == 1) { bedK = powf(1.0f - fadeP, 1.4f); dyS = -fadeP * 1.5f; }
      else if (k.fade == 2) {
        bedK = powf(1.0f - fadeP, 0.9f) * (1.0f + 0.35f * sinf(fadeP * 3.14159f));
        warmMix = kb_sat(fadeP * 1.3f);
        dyS = -fadeP * 13.0f;
      } else {
        bedK = (1.0f - fadeP * 0.55f) * (0.65f + 0.35f * kb_h01(glitchStep, 0x13572468u));
      }
    }
    kb_rgb_t tint = (k.fade == 2) ? kb_mix(accent, kb_warm_col(), warmMix) : accent;
    float gk = k.glow * bedK;
    for (int li = 0; li < vis; li++) {
      float w = kb_line_width(cps, lines[first + li], unit);
      if (w <= 0.01f) continue;
      float yc = KB_TEXT_Y0 + (float)li * lineH + lineH * 0.5f + dyS;
      float xc = KB_TEXT_X0 + w * 0.5f;
      kb_ellipse_d(v, xc, yc, w * 0.5f + 22.0f, size * 0.80f, kb_mix(bg, tint, 0.055f * gk));
      kb_ellipse_d(v, xc, yc, w * 0.5f + 5.0f, size * 0.54f, kb_mix(bg, tint, 0.125f * gk));
    }
  }

  kb_ctx_t c;
  c.v = v;
  c.fontPx = size;
  c.inDur = inDur;
  c.fade = k.fade;
  c.fadeP = fadeP;
  c.fadeDur = k.fadeDur;
  c.glowK = k.glow;
  c.fg = fg;
  c.accent = accent;
  c.bg = bg;
  c.lod = lod;
  c.particles = kb_clampi(KB_PARTICLE_CAP / (glyphs > 0 ? glyphs : 1), 2, 16);
  c.embers = kb_clampi(KB_EMBER_CAP / (glyphs > 0 ? glyphs : 1), 1, 6);
  c.glitchStep = glitchStep;
  c.seed = seed;
  c.glyphs = glyphs;

  const int qmark = kb_glyph_index((uint16_t)'?');
  int ordinal = 0;
  for (int li = 0; li < vis; li++) {
    const kb_line_t &ln = lines[first + li];
    float top = KB_TEXT_Y0 + (float)li * lineH + (lineH - size) * 0.5f;
    float pen = KB_TEXT_X0;
    for (int i = ln.start; i < ln.end; i++) {
      uint16_t cp = cps[i];
      float adv = kb_cp_advance(cp, unit);
      if (cp <= 0x20) { pen += adv; continue; }
      int gi = kb_glyph_index(cp);
      if (gi < 0) gi = qmark;
      if (gi >= 0) {
        float boxW = (float)MR_RING_FONT_W[gi] * unit;
        uint32_t gseed = kb_hash((uint32_t)ordinal * 0x9E3779B1u + (uint32_t)gi * 40503u + 0x85EBCA6Bu,
                                 seed);
        kb_draw_glyph(c, gi, pen, top, boxW, ages[i], gseed);
        ordinal++;
      }
      pen += adv;
    }
  }
}

/* ------------------------------------------------------------------ */
/* 对外入口                                                            */
/*   x,y  : 元素中心（320 逻辑坐标）                                     */
/*   size : 元素尺寸（sc = size / 240 把 480 设计空间放进逻辑画布）        */
/*   tt   : time = tt * speed（只驱动背景氛围）                          */
/*   phase: 相位 / 种子                                                 */
/*   cfg  : 16 项 float 数组；nullptr 用 KB_DEFAULT_CFG；首页覆盖优先     */
/* ------------------------------------------------------------------ */

static void elKeyboardTyping(int x, int y, int size, float tt, float speed, float phase,
                             const float *cfg) {
  const float *ov = elemCfgGet(ELEM_CFG_TYPING);
  if (ov) cfg = ov;
  if (!cfg) cfg = KB_DEFAULT_CFG;
  if (size <= 0) return;

  const kb_cfg_t k = kb_cfg_parse(cfg);
  float sc = (float)size / 240.0f;
  if (!(sc > 0.0f)) return;
  if (sc > 8.0f) sc = 8.0f;     /* 极端 size 保护 */

  float time = tt * speed;
  if (!(time > -1.0e8f && time < 1.0e8f)) time = 0.0f;   /* NaN / Inf 保护 */
  float ph = phase;
  if (!(ph > -1.0e6f && ph < 1.0e6f)) ph = 0.0f;
  float amb = time + ph * 3.1f;
  float pf = ph * 0.37f;
  pf -= floorf(pf);
  const uint32_t seed = 0x4B425459u ^ (uint32_t)(kb_sat(pf) * 16777215.0f);

  kb_view_t v;
  v.x = x;
  v.y = y;
  v.sc = sc;
  v.mirror = k.mirror;

  kb_rgb_t fg = k.fg;
  kb_rgb_t accent = k.accent;
  kb_rgb_t bg = k.backdrop ? kb_panel_bg() : kb_rgb(0.0f, 0.0f, 0.0f);

  /* ---------------- live 文本 / 演示 状态（全部无静态状态） ---------------- */
  uint32_t nowMs = typingLiveNowMs();
  int liveCount = typingLiveCount();
  if (liveCount < 0) liveCount = 0;
  if (liveCount > KB_MAX_CPS) liveCount = KB_MAX_CPS;
  float idleMs = kb_since_ms(nowMs, typingLiveLastChangeMs());
  const float lifeMs = k.life * 1000.0f;
  const float fadeMs = k.fadeDur * 1000.0f;

  uint16_t cps[KB_MAX_CPS];
  float ages[KB_MAX_CPS];
  int count = 0;
  float fadeP = 0.0f;
  int state = 0;           /* 0 IDLE / 1 LIVE / 2 AUTO */
  bool demoActive = false;
  float demoMs = 0.0f;

  if (liveCount > 0) {
    if (idleMs >= lifeMs + fadeMs) {
      /* live 文字已完全淡出：短暂留白后可回自动演示（外部 POST 没清空也能恢复） */
      float liveEnd = lifeMs + fadeMs + KB_LIVE_END_HOLD_MS;
      fadeP = 1.0f;
      if (k.demo && idleMs >= liveEnd) {
        demoActive = true;
        demoMs = idleMs - liveEnd;
        state = 2;
      } else {
        state = 0;
      }
    } else {
      state = 1;
      count = liveCount;
      for (int i = 0; i < count; i++) {
        cps[i] = typingLiveCodepoint(i);
        ages[i] = kb_since_ms(nowMs, typingLiveBirthMs(i));
      }
      fadeP = kb_sat((idleMs - lifeMs) / fadeMs);
    }
  } else if (k.demo) {
    if (idleMs > KB_DEMO_DELAY_MS) {
      demoActive = true;
      demoMs = idleMs - KB_DEMO_DELAY_MS;
      state = 2;
    }
  }

  if (demoActive) {
    int lens[KB_DEMO_COUNT];
    float cyc[KB_DEMO_COUNT];
    float total = 0.0f;
    for (int s = 0; s < KB_DEMO_COUNT; s++) {
      lens[s] = kb_utf8_len(KB_DEMO_TEXTS[s]);
      cyc[s] = (float)lens[s] * KB_DEMO_STEP_MS + lifeMs + fadeMs + KB_DEMO_PAUSE_MS;
      total += cyc[s];
    }
    float t = demoMs;
    if (total > 0.0f) {
      t = fmodf(demoMs, total);
      if (t < 0.0f) t += total;
    }
    int si = 0;
    while (si < KB_DEMO_COUNT - 1 && t >= cyc[si]) {
      t -= cyc[si];
      si++;
    }
    int n = lens[si];
    float typeMs = (float)n * KB_DEMO_STEP_MS;
    int typed = (t < typeMs) ? ((int)floorf(t / KB_DEMO_STEP_MS) + 1) : n;
    if (typed > n) typed = n;
    if (typed < 0) typed = 0;
    if (typed > KB_DEMO_MAX_CHARS) typed = KB_DEMO_MAX_CHARS;
    int ci = 0;
    int pos = 0;
    const char *str = KB_DEMO_TEXTS[si];
    while (ci < typed && str[pos]) {
      int cp = kb_utf8_next(str, &pos);
      if (cp < 0) break;
      cps[ci] = (uint16_t)cp;
      ages[ci] = t - (float)ci * KB_DEMO_STEP_MS;
      if (ages[ci] < 0.0f) ages[ci] = 0.0f;
      ci++;
    }
    count = ci;
    float holdStart = typeMs + lifeMs;
    fadeP = kb_sat((t - holdStart) / fadeMs);
    if (t >= holdStart + fadeMs) {
      count = 0;
      fadeP = 1.0f;
    }
    state = 2;
  }

  /* ---------------- 背景（backdrop=1 才有面板 / 状态栏 / 提示） ---------------- */
  if (k.backdrop) kb_draw_backdrop(v, k, fg, accent, amb, state, seed);

  /* ---------------- 主体文字块 ---------------- */
  float inDur = k.fadeDur < 0.55f ? k.fadeDur : 0.55f;
  if (inDur < 0.05f) inDur = 0.05f;
  uint32_t glitchStep = nowMs / 42u;
  kb_text_out_t tout;
  kb_draw_text(v, k, cps, ages, count, fadeP, inDur, glitchStep, seed, fg, accent, bg, &tout);

  /* ---------------- 空屏提示（仅 backdrop=1；demo 期间不显示） ---------------- */
  if (k.backdrop && count == 0 && !demoActive && (liveCount == 0 || !k.demo)) {
    const char *prompt = "点击画面输入 · 支持中文输入法";
    float pfs = k.size * 0.62f;
    if (pfs > 20.0f) pfs = 20.0f;
    if (pfs < 13.0f) pfs = 13.0f;
    float pw = kb_text_width(prompt, pfs);
    kb_draw_ui_text(v, prompt, 240.0f - pw * 0.5f, 240.0f - pfs * 0.5f, pfs,
                    kb_mix(bg, fg, 0.34f));
  }

  /* ---------------- 光标：最新行末尾 accent 竖条，毫秒闪烁 ---------------- */
  float curFade = 1.0f - 0.72f * kb_sat(fadeP);
  uint32_t bphase = nowMs % KB_CURSOR_PERIOD_MS;
  bool blinkOn = bphase < KB_CURSOR_ON_MS;
  float curA = (blinkOn ? 1.0f : 0.30f) * curFade;
  float curW = k.size * 0.085f;
  if (curW < 2.2f) curW = 2.2f;
  float cx = tout.cursorX;
  float cy = tout.cursorTop;
  float ch = tout.cursorH - 1.0f;
  if (k.glow > 0.01f) {
    kb_rect_d(v, cx - curW * 0.7f, cy - 1.0f, curW * 2.4f, ch + 2.0f,
              kb_mix(bg, accent, 0.13f * k.glow * curA));
    kb_rect_d(v, cx - curW * 1.4f, cy + ch * 0.15f, curW * 3.8f, ch * 0.7f,
              kb_mix(bg, accent, 0.07f * k.glow * curA));
  }
  kb_rect_d(v, cx, cy, curW, ch, kb_mix(bg, accent, 0.92f * curA));
  if (blinkOn) {
    kb_rect_d(v, cx, cy + 1.0f, curW * 0.42f, ch - 2.0f,
              kb_mix(accent, kb_rgb(255.0f, 255.0f, 255.0f), 0.55f * curFade));
  }
}
