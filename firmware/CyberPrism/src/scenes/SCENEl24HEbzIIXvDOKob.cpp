/**
 * @scene-id: linefish
 * @scene-uid: SCENEl24HEbzIIXvDOKob
 */
#define SCENE_UID "SCENEl24HEbzIIXvDOKob"

/**
 * 场景：线条鱼
 *
 * 目标板：ESP32（40MHz SPI，320×320 IPS）。
 * 黑色深水里只有霓虹线条：鱼身是一根随波摆动的脊线，轮廓由上下两条镜像折线
 * 勾出，尾鳍、背鳍、鳃线、侧线全是线稿；颜色沿身体由头部色渐变到尾部色，
 * 外面再罩一层暗色描边当作光晕。小鱼成群掠过，偶尔有一尾巨大的暗色线鱼
 * 从远水缓缓滑过。
 *
 * 渲染策略：整帧重绘。线条场景每帧像素量远小于鱼缸，40MHz SPI 下可以稳定
 * 跑满设置帧率；背景用逐行渐变 + 斜射光柱 + 水面波纹保持深海的层次感。
 *
 * 喂食互动：BOOT 短按 / 长按的释放事件（butterfly_live 的通用计数器）分别
 * 撒一把 7 颗 / 大把 12 颗暖金色鱼食，同时最多 18 颗；大鱼转向追食并有短暂
 * 冲刺，小鱼群下潜跟食，吃掉时溅起环纹与星光；鱼食 9–11.8s 后消散。进入
 * 场景时只同步已见计数，不补触发切场景前留下的按键。全部状态为静态数组，
 * 无堆分配、无逐像素循环，也不新增 AppState / HTTP 字段。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include "butterfly_live.h"
#include <math.h>

#define MAX_LFISH     10
#define MAX_LSCHOOL    5
#define MAX_LBUBBLE   40
#define MAX_LDUST     32
#define MAX_LJELLY     8
#define MAX_LFOOD     18
#define MAX_LFEEDFX   12
#define LF_FX_SPLASH   0
#define LF_FX_EAT      1
#define TAU_F         6.2831853f
#define INK_R          1
#define INK_G          4
#define INK_B          9

struct LFish {
  float   x, baseY, homeY, y, phase, vx;
  float   len;
  float   boost;     // 吃到鱼食后的短暂冲刺剩余时间（秒）
  uint8_t size;
  int8_t  dir;
  uint8_t ci;
  int8_t  target;    // 认领的鱼食下标；-1 = 无目标
};

struct LSchoolFish {
  float   dx, dy, phase;
  uint8_t size;
  uint8_t ci;
};

struct LBubble {
  float   x, y, v, phase;
  uint8_t r;
};

struct LDust {
  float x, y, vx, vy, phase;
};

struct LGiant {
  bool    active;
  float   x, y, dir, size, len, next, phase;
};

struct LJelly {
  float    x, baseY, y, phase, pulse, vx;
  uint8_t  r;        // 伞盖半径（px）
  uint8_t  glow;     // 1 = 发光水母
  uint16_t cTop;     // 伞盖颜色（渐变起点）
  uint16_t cBottom;  // 伞缘 / 触手颜色（渐变终点）
};

/* 鱼食：暖金色小颗粒，从水面上方随机位置落下、轻微左右摆动。 */
struct LFood {
  float x, y, vy, sway, phase, size, age, life, seed, twinkle;
};

/* 喂食反馈：水花（顶部环纹）或吃掉时的环纹 + 十字 + 星光。 */
struct LFeedFx {
  float   x, y, age, life, seed;
  uint8_t kind;
};

static LFish       fishes[MAX_LFISH];
static LSchoolFish schoolFishes[MAX_LSCHOOL];
static LBubble     bubbles[MAX_LBUBBLE];
static LDust       dust[MAX_LDUST];
static LJelly      jellies[MAX_LJELLY];
static LFood       foods[MAX_LFOOD];
static LFeedFx     feedFx[MAX_LFEEDFX];

static uint8_t fishCount, schoolCount, bubbleCount, dustCount, jellyCount;
static uint8_t foodCount, feedFxCount;
static float   schoolX, schoolY, schoolHomeY, schoolPhase;
static int8_t  schoolDir;
static int8_t  schoolTarget;
static LGiant  giant;
static uint32_t lfSeenShort, lfSeenLong, lfSeenKey3Long;
static bool     lfJacketsOn = false;   // 一键羽绒服：只影响外观；改参数 / 重进场景时保留

static uint16_t cWater[SCR_H];
static uint16_t cWhite, cInk, cCyan, cFg, cAccent;
static uint16_t cFoodGold, cFoodAmber, cFoodCore, cFoodBright;
static uint16_t cJacketMain[6], cJacketDark[6], cJacketLight[6], cJacketTrim[6];
static uint16_t cPalette[6];
static bool     gSceneReady = false;

/* ------------------------------- 小工具 ------------------------------- */

static inline float frnd(float lo, float hi) {
  return lo + sceneRndf() * (hi - lo);
}

static inline float clamp01(float v) {
  if (v < 0.0f) return 0.0f;
  if (v > 1.0f) return 1.0f;
  return v;
}

static inline int clampInt(int v, int lo, int hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

static uint16_t waterAt(float y) {
  int i = (int)y;
  if (i < 0) i = 0;
  if (i >= SCR_H) i = SCR_H - 1;
  return cWater[i];
}

static void initPalette() {
  cWhite  = sceneRGB(236, 250, 255);
  cInk    = sceneRGB(INK_R, INK_G, INK_B);
  cCyan   = sceneRGB(60, 220, 240);
  cFoodGold   = sceneRGB(255, 209, 102);
  cFoodAmber  = sceneRGB(255, 179, 71);
  cFoodCore   = sceneRGB(255, 233, 168);
  cFoodBright = sceneRGB(255, 250, 224);
  // 羽绒服配色：与 apps/linefish 的 JACKET_PALETTES 逐项一致。
  static const uint8_t jMain[6][3] = {
    {239, 101, 96}, {248, 191, 72}, {83, 190, 231},
    {92, 207, 164}, {170, 136, 238}, {240, 136, 180},
  };
  static const uint8_t jDark[6][3] = {
    {114, 40, 55}, {122, 76, 28}, {25, 70, 105},
    {25, 82, 70}, {64, 42, 104}, {105, 46, 76},
  };
  static const uint8_t jLight[6][3] = {
    {255, 184, 150}, {255, 234, 160}, {182, 238, 255},
    {191, 250, 224}, {225, 204, 255}, {255, 208, 230},
  };
  static const uint8_t jTrim[6][3] = {
    {255, 236, 220}, {255, 247, 220}, {232, 250, 255},
    {234, 255, 244}, {244, 237, 255}, {255, 240, 248},
  };
  for (int i = 0; i < 6; i++) {
    cJacketMain[i] = sceneRGB(jMain[i][0], jMain[i][1], jMain[i][2]);
    cJacketDark[i] = sceneRGB(jDark[i][0], jDark[i][1], jDark[i][2]);
    cJacketLight[i] = sceneRGB(jLight[i][0], jLight[i][1], jLight[i][2]);
    cJacketTrim[i] = sceneRGB(jTrim[i][0], jTrim[i][1], jTrim[i][2]);
  }
  cFg     = app.fg;
  cAccent = app.accent;
  cPalette[0] = cFg;
  cPalette[1] = cAccent;
  cPalette[2] = sceneRGB(140, 255, 90);
  cPalette[3] = sceneRGB(255, 193, 77);
  cPalette[4] = sceneRGB(155, 123, 255);
  cPalette[5] = sceneRGB(234, 247, 255);
}

static void initWater() {
  static const int16_t ys[4] = {0, 96, 210, 320};
  static const uint8_t stops[4][3] = {
    {5, 22, 31}, {3, 16, 25}, {2, 10, 18}, {1, 4, 9},
  };
  uint16_t cols[4];
  for (int i = 0; i < 4; i++) cols[i] = sceneRGB(stops[i][0], stops[i][1], stops[i][2]);

  int seg = 0;
  for (int y = 0; y < SCR_H; y++) {
    while (seg < 2 && y > ys[seg + 1]) seg++;
    float t = (y - ys[seg]) / (float)(ys[seg + 1] - ys[seg]);
    cWater[y] = sceneMix(cols[seg], cols[seg + 1], t);
  }
}

/* ------------------------------- 水母 ------------------------------- */

/* HSV → RGB565：给「随机颜色」用 */
static uint16_t hsv565(float h, float s, float v) {
  h = h - floorf(h);
  float hh = h * 6.0f;
  int i = (int)hh;
  if (i >= 6) i = 5;
  float f = hh - i;
  float p = v * (1 - s);
  float q = v * (1 - f * s);
  float t = v * (1 - (1 - f) * s);
  float r, g, b;
  switch (i) {
    case 0:  r = v; g = t; b = p; break;
    case 1:  r = q; g = v; b = p; break;
    case 2:  r = p; g = v; b = t; break;
    case 3:  r = p; g = q; b = v; break;
    case 4:  r = t; g = p; b = v; break;
    default: r = v; g = p; b = q; break;
  }
  return sceneRGB((uint8_t)(r * 255 + 0.5f), (uint8_t)(g * 255 + 0.5f), (uint8_t)(b * 255 + 0.5f));
}

static void initJellies() {
  int jn = clampInt((int)app.jelly, 0, MAX_LJELLY);
  int rMin = clampInt((int)app.jellySizeMin, 6, 44);
  int rMax = clampInt((int)app.jellySizeMax, 6, 44);
  if (rMin > rMax) {
    int tmp = rMin;
    rMin = rMax;
    rMax = tmp;
  }
  jellyCount = (uint8_t)jn;
  for (int i = 0; i < jellyCount; i++) {
    LJelly &j = jellies[i];
    j.r = (uint8_t)clampInt((int)(frnd((float)rMin, (float)rMax + 0.999f)), 6, 44);
    j.x = frnd(24.0f, SCR_W - 24.0f);
    j.baseY = frnd(56.0f, SCR_H - 72.0f);
    j.y = j.baseY;
    j.phase = frnd(0, TAU_F);
    j.pulse = frnd(0, TAU_F);
    float sp = frnd(2.5f, 6.5f);
    j.vx = (sceneRnd32() & 1) ? sp : -sp;

    uint8_t type = app.jellyType;
    if (type == 2) type = (sceneRnd32() & 1) ? 1 : 0;
    j.glow = (type == 1) ? 1 : 0;

    if (app.jellyColorMode == 2) {
      j.cTop = hsv565(sceneRndf(), frnd(0.5f, 0.95f), 1.0f);
      j.cBottom = hsv565(sceneRndf(), frnd(0.45f, 0.9f), 1.0f);
    } else if (app.jellyColorMode == 1) {
      j.cTop = app.jellyColorA;
      j.cBottom = app.jellyColorB;
    } else {
      j.cTop = app.jellyColorA;
      j.cBottom = app.jellyColorA;
    }
  }
}

static void drawJelly(const LJelly &j, float t) {
  float scale = 1.0f + 0.07f * sinf(t * 2.4f + j.pulse);
  int rx = (int)(j.r * scale);
  int ry = (int)(j.r * 0.62f * scale);
  if (rx < 4) rx = 4;
  if (ry < 3) ry = 3;
  int cx = (int)j.x;
  int cy = (int)j.y;

  uint16_t water = waterAt((float)cy);
  uint16_t top = sceneMix(water, j.cTop, 0.82f);
  uint16_t mid = sceneMix(water, sceneMix(j.cTop, j.cBottom, 0.5f), 0.72f);
  uint16_t rim = sceneMix(water, j.cBottom, 0.9f);
  uint16_t hi = sceneMix(mid, cWhite, 0.4f);

  if (j.glow) {
    sceneEllipse(cx, cy, rx + 7, ry + 7, sceneMix(water, j.cTop, 0.12f));
    sceneEllipse(cx, cy, rx + 3, ry + 3, sceneMix(water, j.cTop, 0.22f));
  }

  // 伞盖 + 内层高光 + 放射状内肋
  sceneEllipse(cx, cy - ry / 3, rx, ry, top);
  sceneEllipse(cx, cy - ry / 2, rx * 62 / 100, ry * 62 / 100, mid);
  sceneLine(cx, cy - ry + 1, cx, cy + ry / 5, hi);
  sceneLine(cx - rx * 45 / 100, cy - ry / 2, cx - rx * 20 / 100, cy + ry / 10,
            sceneMix(hi, water, 0.3f));
  sceneLine(cx + rx * 45 / 100, cy - ry / 2, cx + rx * 20 / 100, cy + ry / 10,
            sceneMix(hi, water, 0.3f));

  // 伞缘 + 扇贝状边
  sceneEllipse(cx, cy + ry * 42 / 100, rx * 90 / 100, (ry * 22 / 100 < 1) ? 1 : ry * 22 / 100, rim);
  for (int k = -3; k <= 3; k++) {
    sceneCircle(cx + k * rx / 4, cy + ry / 2, (j.r / 8 < 1) ? 1 : j.r / 8,
                sceneMix(rim, cWhite, 0.35f));
  }

  // 触手
  const int tn = 5;
  uint16_t tc = sceneMix(water, j.cBottom, 0.82f);
  for (int i = 0; i < tn; i++) {
    float tx0 = cx + (i - (tn - 1) * 0.5f) * rx * 0.34f;
    float ty0 = cy + ry * 0.5f;
    float len = j.r * (1.7f + (i % 3) * 0.18f);
    int px = (int)tx0;
    int py = (int)ty0;
    for (int s = 1; s <= 6; s++) {
      float f = s / 6.0f;
      int nx = (int)(tx0 + sinf(t * 2.0f + j.phase + i * 1.3f + f * 2.6f) *
                             (1.5f + j.r * 0.14f) * f);
      int ny = (int)(ty0 + len * f);
      sceneLine(px, py, nx, ny, tc);
      px = nx;
      py = ny;
    }
    if (j.glow) {
      sceneCircle(px, py, 1, sceneMix(cWhite, j.cBottom, 0.35f));
      if ((i & 1) == 0) {
        scenePixel((int)(tx0 + sinf(t * 2.0f + j.phase) * 2.0f), (int)(ty0 + len * 0.5f),
                   sceneMix(rim, cWhite, 0.5f));
      }
    }
  }
}

/* ------------------------------- 背景 ------------------------------- */

static void drawBackground(uint32_t now) {
  // 背景固定不随时间变化：帧缓冲只推发生变化的瓦片
  (void)now;
  float t = 0;

  for (int y = 0; y < SCR_H; y += 4) sceneRect(0, y, SCR_W, 4, waterAt(y + 2));

  // 水面亮带
  sceneRect(0, 0, SCR_W, 1, sceneMix(waterAt(0), cCyan, 0.32f));

  // 水面波纹
  for (int i = 0; i < 3; i++) {
    float base = 6 + i * 7;
    uint16_t c = sceneMix(waterAt(base), cCyan, 0.22f - i * 0.05f);
    float prev = 0;
    for (int x = 0; x <= SCR_W; x += 10) {
      float yy = base + sinf(x * 0.055f + t * 0.9f + i * 1.8f) * 1.5f;
      if (x > 0) sceneLine(x - 10, (int)prev, x, (int)yy, c);
      prev = yy;
    }
  }

  // 斜射光柱
  for (int i = 0; i < 3; i++) {
    float x0 = 18 + i * 108 + sinf(t * 0.13f + i * 2.1f) * 10;
    float lean = 26 + i * 7;
    float len = 200 + i * 16;
    for (int s = 0; s < 3; s++) {
      float f0 = s / 3.0f;
      float f1 = (s + 1) / 3.0f;
      float y0 = len * f0;
      float y1 = len * f1;
      float xa = x0 + lean * f0;
      float xb = x0 + lean * f1;
      float wa = (3 + f0 * 12) / 2.0f;
      float wb = (3 + f1 * 12) / 2.0f;
      uint16_t c = sceneMix(waterAt((y0 + y1) * 0.5f), cCyan, 0.055f * (1 - f1 * 0.9f));
      sceneTri((int)(xa - wa), (int)y0, (int)(xa + wa), (int)y0, (int)(xb + wb), (int)y1, c);
      sceneTri((int)(xa - wa), (int)y0, (int)(xb + wb), (int)y1, (int)(xb - wb), (int)y1, c);
    }
  }

  // 深处的暗流线
  for (int i = 0; i < 2; i++) {
    uint16_t c = sceneMix(waterAt(300), cCyan, 0.1f - i * 0.035f);
    int prev = 0;
    for (int x = 0; x <= SCR_W; x += 16) {
      int yy = 300 + i * 9 + (int)(sinf(x * 0.026f + t * 0.5f + i * 2.4f) * 3.0f);
      if (x > 0) sceneLine(x - 16, prev, x, yy, c);
      prev = yy;
    }
  }
}

/* ------------------------------- 线稿鱼 ------------------------------- */

static int atIdx(float u, int n) {
  return clampInt((int)(u * n + 0.5f), 0, n);
}

/**
 * 一条线稿鱼。
 * 身体用「按角度采样」的方式勾出：头部圆润、尾部收成一点，轮廓是一条闭合
 * 的折线；灰暗的错位描边当作霓虹光晕。
 */
static void drawLineFish(float x, float y, float size, float len, int8_t dir, float phase,
                         uint16_t cA, uint16_t cB, uint32_t now, bool small) {
  const int n = small ? 6 : (size > 11.0f ? 16 : 10);
  const float t = now * 0.001f;
  const float beat = t * (small ? 7.5f : (size > 11.0f ? 2.1f : 5.0f)) + phase;
  const float wave = 2.6f;
  const float amp = size * 0.42f;

  float cx[17], cy[17], cu[17], cr[17];
  for (int i = 0; i <= n; i++) {
    float th = 3.14159265f * i / n;
    float u = (1.0f - cosf(th)) * 0.5f;
    cx[i] = x - dir * len * u;
    cy[i] = y + sinf(beat - u * wave) * amp * powf(u, 1.35f);
    cu[i] = u;
    cr[i] = size * powf(sinf(th), 0.65f) * (1.0f - 0.2f * u);
  }

  float ox[40], oy[40], ou[40];
  int m = 0;
  ox[m] = cx[0]; oy[m] = cy[0]; ou[m] = 0; m++;
  for (int i = 1; i < n; i++) { ox[m] = cx[i]; oy[m] = cy[i] - cr[i]; ou[m] = cu[i]; m++; }
  ox[m] = cx[n]; oy[m] = cy[n]; ou[m] = 1; m++;
  for (int i = n - 1; i > 0; i--) { ox[m] = cx[i]; oy[m] = cy[i] + cr[i]; ou[m] = cu[i]; m++; }
  ox[m] = ox[0]; oy[m] = oy[0]; ou[m] = 0; m++;

  // 霓虹光晕：暗色的错位描边（小鱼、远景巨鱼省略）
  if (!small && size <= 11.0f) {
    for (int i = 1; i < m; i++) {
      float u = (ou[i - 1] + ou[i]) * 0.5f;
      sceneLine((int)ox[i - 1], (int)oy[i - 1] + 1, (int)ox[i], (int)oy[i] + 1,
                sceneMix(sceneMix(cA, cB, clamp01(u)), cInk, 0.52f));
    }
  }
  for (int i = 1; i < m; i++) {
    float u = (ou[i - 1] + ou[i]) * 0.5f;
    sceneLine((int)ox[i - 1], (int)oy[i - 1], (int)ox[i], (int)oy[i],
              sceneMix(cA, cB, clamp01(u)));
  }

  // 尾鳍：两片带弧度的分叉尾
  const float tbX = cx[n], tbY = cy[n];
  const float wag = sinf(beat - wave - 0.7f) * amp * 1.6f;
  const float tailLen = size * (small ? 1.1f : 1.45f);
  const float spread = size * (small ? 0.62f : 0.85f);
  const float tx = tbX - dir * tailLen;
  const float upY = tbY - spread + wag;
  const float loY = tbY + spread + wag;
  const float notchX = tx + dir * tailLen * 0.42f;
  const float notchY = tbY + wag * 0.5f;
  const float midX = tbX - dir * tailLen * 0.62f;
  sceneLine(tbX, tbY, midX, tbY - spread * 0.55f + wag * 0.85f, cB);
  sceneLine(midX, tbY - spread * 0.55f + wag * 0.85f, tx, upY, cB);
  sceneLine(tbX, tbY, midX, tbY + spread * 0.55f + wag * 0.85f, cB);
  sceneLine(midX, tbY + spread * 0.55f + wag * 0.85f, tx, loY, cB);
  sceneLine(tx, upY, notchX, notchY, cB);
  sceneLine(notchX, notchY, tx, loY, cB);

  if (small) {
    scenePixel((int)(x + dir * size * 0.3f), (int)(y - size * 0.25f), cWhite);
    return;
  }

  // 侧线
  for (int i = 1; i < n - 1; i++) {
    sceneLine((int)cx[i], (int)cy[i], (int)cx[i + 1], (int)cy[i + 1],
              sceneMix(sceneMix(cA, cB, cu[i]), cWhite, 0.16f));
  }

  const uint16_t finC = sceneMix(cB, cWhite, 0.3f);
  const int i1 = atIdx(0.34f, n), i2 = atIdx(0.58f, n);
  const float d1x = cx[i1], d1y = cy[i1] - cr[i1];
  const float d2x = cx[i2], d2y = cy[i2] - cr[i2];
  const float peakX = (d1x + d2x) * 0.5f - dir * size * 0.32f;
  const float peakY = fminf(d1y, d2y) - size * 0.52f;
  sceneLine(d1x, d1y, peakX, peakY, finC);
  sceneLine(peakX, peakY, d2x, d2y, finC);

  const int i3 = atIdx(0.36f, n), i4 = atIdx(0.5f, n);
  const float v1x = cx[i3], v1y = cy[i3] + cr[i3];
  const float v2x = cx[i4], v2y = cy[i4] + cr[i4];
  const float vpX = (v1x + v2x) * 0.5f - dir * size * 0.3f;
  const float vpY = fmaxf(v1y, v2y) + size * 0.4f;
  sceneLine(v1x, v1y, vpX, vpY, finC);
  sceneLine(vpX, vpY, v2x, v2y, finC);

  const int i5 = atIdx(0.26f, n);
  const float p1x = cx[i5], p1y = cy[i5] + cr[i5] * 0.35f;
  sceneLine(p1x, p1y, p1x - dir * size * 0.48f, p1y + size * 0.4f, finC);
  sceneLine(p1x, p1y, p1x - dir * size * 0.16f, p1y + size * 0.52f, finC);

  // 鳃线
  const int i6 = atIdx(0.18f, n);
  const float gx = cx[i6], gy = cy[i6] - cr[i6];
  sceneLine(gx, gy, gx - dir * size * 0.16f, gy + size * 0.72f, sceneMix(cA, cB, 0.2f));

  // 眼睛
  const float ex = x - dir * len * 0.1f;
  const float ey = y - size * 0.28f;
  int er = (int)(size * 0.14f + 0.5f);
  if (er < 1) er = 1;
  sceneRing((int)ex, (int)ey, er, sceneMix(cA, cWhite, 0.4f));
  scenePixel((int)(ex + 0.5f), (int)(ey - 0.5f), cWhite);

  // 尾后的余辉
  const uint16_t streak = sceneMix(cB, cInk, 0.5f);
  sceneLine(tx, loY, tx - dir * 7, tbY + spread * 1.1f + wag * 0.8f, streak);
  sceneLine(tx, upY, tx - dir * 5, tbY - spread * 1.1f + wag * 0.8f, streak);
}

/* 羽绒服的身体中线采样（与 drawLineFish 的摆动公式一致）。 */
static inline void lfJacketPoint(float x, float y, float len, float size, int d,
                                 float beat, float u, float &ox, float &oy) {
  ox = x - (float)d * len * u;
  oy = y + sinf(beat - u * 2.6f) * (size * 0.42f) * powf(u, 1.35f);
}

/* 连帽羽绒服：鼓包 + 暗色包边 + 高光 + 下摆束带 + 短袖/罗纹袖口 + 口袋 +
 * 奶油色毛领 + 围住鱼脸的连帽（奶油色毛边） + 抽绳。
 * 与 apps/linefish 的 drawJacket 用同一套坐标、配色与层序。 */
static void drawJacket(float x, float y, float size, float len, int8_t dir,
                       float phase, uint32_t now, uint8_t pal, bool small) {
  const float t = now * 0.001f;
  const int d = dir < 0 ? -1 : 1;
  pal = (uint8_t)(pal % 6);
  const float beat = t * (small ? 7.5f : (size > 11.0f ? 2.1f : 5.0f)) + phase;
  float us[4];
  int n;
  if (small) {
    us[0] = 0.38f; us[1] = 0.56f; us[2] = 0.73f; n = 3;
  } else {
    us[0] = 0.34f; us[1] = 0.46f; us[2] = 0.58f; us[3] = 0.70f; n = 4;
  }
  const float rx = len * (small ? 0.118f : 0.083f);
  const float ry = size * (small ? 1.20f : 1.28f);
  const int pad = size > 11.0f ? 2 : 1;
  float ptsX[4], ptsY[4];
  for (int i = 0; i < n; i++) {
    lfJacketPoint(x, y, len, size, d, beat, us[i], ptsX[i], ptsY[i]);
  }
  int irx = (int)(rx + 0.5f);
  int iry = (int)(ry + 0.5f);

  // 鼓包本体：暗色包边 → 主色填充 → 蓬松高光。
  for (int i = 0; i < n; i++) {
    sceneEllipse((int)(ptsX[i] + 0.5f), (int)(ptsY[i] + 0.5f), irx + pad, iry + pad, cJacketDark[pal]);
  }
  for (int i = 0; i < n; i++) {
    float swell = 1.0f + 0.025f * sinf(t * 2.1f + phase + i * 0.62f);
    sceneEllipse((int)(ptsX[i] + 0.5f), (int)(ptsY[i] + 0.5f), irx,
                 (int)(ry * swell + 0.5f), cJacketMain[pal]);
  }
  for (int i = 0; i < n; i++) {
    if (small && i != 1) continue;
    int hrx = (int)(rx * 0.42f + 0.5f);
    int hry = (int)(ry * 0.15f + 0.5f);
    if (hrx < 1) hrx = 1;
    if (hry < 1) hry = 1;
    sceneEllipse((int)(ptsX[i] - d * rx * 0.18f + 0.5f),
                 (int)(ptsY[i] - ry * 0.42f + 0.5f), hrx, hry, cJacketLight[pal]);
  }

  // 下摆的奶油色罗纹束口。
  {
    float hx, hy;
    lfJacketPoint(x, y, len, size, d, beat, small ? 0.80f : 0.78f, hx, hy);
    int rx1 = (int)(rx * 0.36f + 0.5f), ry1 = (int)(ry * 0.88f + 0.5f);
    int rx2 = (int)(rx * 0.30f + 0.5f), ry2 = (int)(ry * 0.80f + 0.5f);
    if (rx1 < 1) rx1 = 1;
    if (rx2 < 1) rx2 = 1;
    sceneEllipse((int)(hx + 0.5f), (int)(hy + 0.5f), rx1 + pad, ry1 + pad, cJacketDark[pal]);
    sceneEllipse((int)(hx + 0.5f), (int)(hy + 0.5f), rx2, ry2, cJacketTrim[pal]);
  }

  // 绗缝线：每两个鼓包之间收一道弧线。
  for (int i = 0; i < n - 1; i++) {
    float cx, cy;
    lfJacketPoint(x, y, len, size, d, beat, (us[i] + us[i + 1]) * 0.5f, cx, cy);
    int cxi = (int)(cx + 0.5f);
    int bow = (int)(rx * 0.32f + 0.5f);
    if (bow < 1) bow = 1;
    sceneLine(cxi, (int)(cy - ry * 0.68f + 0.5f), cxi - d * bow, (int)(cy + 0.5f), cJacketDark[pal]);
    sceneLine(cxi - d * bow, (int)(cy + 0.5f), cxi, (int)(cy + ry * 0.68f + 0.5f), cJacketDark[pal]);
  }

  if (!small) {
    // 近侧短袖：鼓包袖筒 + 罗纹袖口 + 探出的鱼鳍。
    float scx, scy;
    lfJacketPoint(x, y, len, size, d, beat, 0.40f, scx, scy);
    const float sx = scx - d * rx * 0.10f;
    const float sy = scy + ry * 0.62f;
    const float srx = rx * 0.84f;
    const float sry = ry * 0.68f;
    sceneEllipse((int)(sx + 0.5f), (int)(sy + 0.5f), (int)(srx + 0.5f) + pad, (int)(sry + 0.5f) + pad, cJacketDark[pal]);
    sceneEllipse((int)(sx + 0.5f), (int)(sy + 0.5f), (int)(srx + 0.5f), (int)(sry + 0.5f), cJacketMain[pal]);
    {
      int hrx = (int)(srx * 0.42f + 0.5f), hry = (int)(sry * 0.16f + 0.5f);
      if (hrx < 1) hrx = 1;
      if (hry < 1) hry = 1;
      sceneEllipse((int)(sx - d * srx * 0.18f + 0.5f), (int)(sy - sry * 0.35f + 0.5f),
                   hrx, hry, cJacketLight[pal]);
    }
    const float cfx = sx - d * srx * 0.08f;
    const float cfy = sy + sry * 0.80f;
    const float crx2 = srx * 0.62f;
    const float cry2 = sry * 0.26f;
    sceneEllipse((int)(cfx + 0.5f), (int)(cfy + 0.5f), (int)(crx2 + 0.5f) + pad, (int)(cry2 + 0.5f) + pad, cJacketDark[pal]);
    sceneEllipse((int)(cfx + 0.5f), (int)(cfy + 0.5f), (int)(crx2 + 0.5f), (int)(cry2 + 0.5f), cJacketTrim[pal]);
    for (int side = -1; side <= 1; side += 2) {
      int xx = (int)(cfx + d * crx2 * 0.30f * side + 0.5f);
      sceneLine(xx, (int)(cfy - cry2 * 0.5f + 0.5f), xx, (int)(cfy + cry2 * 0.5f + 0.5f), cJacketDark[pal]);
    }
    const float rootX = cfx - d * size * 0.08f;
    const float rootY = cfy + cry2 * 0.82f;
    sceneLine((int)(rootX + 0.5f), (int)(rootY + 0.5f),
              (int)(rootX - d * size * 0.58f + 0.5f), (int)(rootY + size * 0.55f + 0.5f), cJacketLight[pal]);
    sceneLine((int)(rootX + 0.5f), (int)(rootY + 0.5f),
              (int)(rootX - d * size * 0.28f + 0.5f), (int)(rootY + size * 0.68f + 0.5f), cJacketTrim[pal]);
    sceneLine((int)(rootX + 0.5f), (int)(rootY + 0.5f),
              (int)(rootX - d * size * 0.02f + 0.5f), (int)(rootY + size * 0.56f + 0.5f), cJacketLight[pal]);

    // 斜插口袋：深色袋口 + 浅色包边。
    float px, py;
    lfJacketPoint(x, y, len, size, d, beat, 0.565f, px, py);
    sceneLine((int)(px - d * rx * 0.44f + 0.5f), (int)(py + ry * 0.24f + 0.5f),
              (int)(px + d * rx * 0.18f + 0.5f), (int)(py + ry * 0.44f + 0.5f), cJacketDark[pal]);
    sceneLine((int)(px - d * rx * 0.40f + 0.5f), (int)(py + ry * 0.19f + 0.5f),
              (int)(px + d * rx * 0.18f + 0.5f), (int)(py + ry * 0.36f + 0.5f), cJacketLight[pal]);
  }

  // 奶油色毛领 + 白色高光。
  float colX, colY;
  lfJacketPoint(x, y, len, size, d, beat, us[0] - (small ? 0.06f : 0.045f), colX, colY);
  const float crx = rx * (small ? 0.58f : 0.56f);
  const float cry = ry * 0.98f;
  sceneEllipse((int)(colX + 0.5f), (int)(colY + 0.5f), (int)(crx + 0.5f) + pad, (int)(cry + 0.5f) + pad, cJacketDark[pal]);
  sceneEllipse((int)(colX + 0.5f), (int)(colY + 0.5f), (int)(crx + 0.5f), (int)(cry + 0.5f), cJacketTrim[pal]);
  {
    int hrx = (int)(crx * 0.42f + 0.5f), hry = (int)(cry * 0.14f + 0.5f);
    if (hrx < 1) hrx = 1;
    if (hry < 1) hry = 1;
    sceneEllipse((int)(colX - d * crx * 0.16f + 0.5f), (int)(colY - cry * 0.34f + 0.5f),
                 hrx, hry, cWhite);
  }

  // 戴在脸上的连帽：一圈蓬松鼓包 + 奶油色毛边围住鱼脸，前方留出脸孔。
  {
    float hhx, hhy;
    lfJacketPoint(x, y, len, size, d, beat, small ? 0.16f : 0.18f, hhx, hhy);
    const float hrx = len * (small ? 0.095f : 0.10f);
    const float hry = ry * (small ? 1.08f : 1.06f);
    const float hprx = rx * (small ? 0.86f : 0.70f);
    const float hpry = ry * (small ? 0.40f : 0.36f);
    const int hoodN = small ? 5 : 7;
    float hxs[7], hys[7];
    for (int i = 0; i < hoodN; i++) {
      float a = (float)(small ? 70 + i * 55 : 60 + i * 40) * 3.14159265f / 180.0f;
      hxs[i] = hhx + d * cosf(a) * hrx;
      hys[i] = hhy + sinf(a) * hry;
    }
    for (int i = 0; i < hoodN; i++) {
      sceneEllipse((int)(hxs[i] + 0.5f), (int)(hys[i] + 0.5f),
                   (int)(hprx + 0.5f) + pad, (int)(hpry + 0.5f) + pad, cJacketDark[pal]);
    }
    for (int i = 0; i < hoodN; i++) {
      sceneEllipse((int)(hxs[i] + 0.5f), (int)(hys[i] + 0.5f),
                   (int)(hprx + 0.5f), (int)(hpry + 0.5f), cJacketTrim[pal]);
    }
    for (int i = 0; i < hoodN; i++) {
      int ix = (int)(hhx + (hxs[i] - hhx) * 0.64f + 0.5f);
      int iy = (int)(hhy + (hys[i] - hhy) * 0.64f + 0.5f);
      int prx = (int)(hprx * 0.48f + 0.5f), pry = (int)(hpry * 0.46f + 0.5f);
      if (prx < 1) prx = 1;
      if (pry < 1) pry = 1;
      sceneEllipse(ix, iy, prx, pry, cJacketMain[pal]);
    }
  }

  if (small) return;

  // 两根小抽绳和绒球。
  int s1x = (int)(colX - d * rx * 0.15f + 0.5f);
  int s1y = (int)(colY + cry * 0.54f + 0.5f);
  int e1x = s1x - d * (int)(rx * 0.10f + 0.5f);
  int e1y = s1y + (int)(size * 0.55f + 0.5f);
  sceneLine(s1x, s1y, e1x, e1y, cJacketTrim[pal]);
  sceneCircle(e1x, e1y, 1, cJacketTrim[pal]);
  int s2x = (int)(colX + d * rx * 0.46f + 0.5f);
  int s2y = (int)(colY - cry * 0.05f + 0.5f);
  int e2x = s2x - d * (int)(rx * 0.10f + 0.5f);
  int e2y = s2y + (int)(size * 0.48f + 0.5f);
  sceneLine(s2x, s2y, e2x, e2y, cJacketTrim[pal]);
  sceneCircle(e2x, e2y, 1, cJacketTrim[pal]);
}

/* ---------------------------- 远景巨鱼 ---------------------------- */

static void drawGiant(uint32_t now, float k) {
  float t = now * 0.001f;
  float spd = app.speed;
  if (!giant.active) {
    if (t > giant.next) {
      giant.active = true;
      giant.dir = (sceneRnd32() & 1) ? 1.0f : -1.0f;
      giant.size = frnd(11.5f, 15.0f);
      giant.len = giant.size * frnd(4.2f, 4.8f);
      giant.x = giant.dir > 0 ? -giant.len - 30 : SCR_W + giant.len + 30;
      giant.y = frnd(90, 200);
      giant.phase = frnd(0, TAU_F);
    }
    return;
  }
  giant.x += giant.dir * 9.0f * spd * k;
  if ((giant.dir > 0 && giant.x > SCR_W + giant.len + 40) ||
      (giant.dir < 0 && giant.x < -giant.len - 40)) {
    giant.active = false;
    giant.next = t + frnd(18, 34);
    return;
  }
  float y = giant.y + sinf(t * 0.4f + giant.phase) * 5.0f;
  uint16_t cA = sceneMix(sceneMix(sceneRGB(140, 235, 250), waterAt(y), 0.5f), cInk, 0.15f);
  uint16_t cB = sceneMix(sceneMix(sceneRGB(255, 130, 190), waterAt(y), 0.55f), cInk, 0.15f);
  drawLineFish(giant.x, y, giant.size, giant.len, (int8_t)giant.dir, giant.phase, cA, cB, now, false);
  if (lfJacketsOn) drawJacket(giant.x, y, giant.size, giant.len, (int8_t)giant.dir, giant.phase, now, 0, false);
}

/* ---------------------------- 气泡 / 微粒 ---------------------------- */

static void drawBubbles(uint32_t now, float k) {
  (void)now;
  float spd = app.speed;
  for (int i = 0; i < bubbleCount; i++) {
    LBubble &b = bubbles[i];
    b.y -= b.v * spd * k;
    b.x += sinf(b.y * 0.045f + b.phase) * 0.4f;
    if (b.y < 6) {
      b.y = SCR_H - 8;
      b.x = frnd(8, SCR_W - 8);
      b.v = frnd(9, 30);
      b.r = (uint8_t)frnd(1, 3.99f);
    }
    sceneRing((int)b.x, (int)b.y, b.r, sceneMix(waterAt(b.y), cCyan, 0.7f));
    if (b.r >= 2) scenePixel((int)b.x - 1, (int)b.y - 1, sceneMix(cCyan, cWhite, 0.65f));
  }
}

static void drawDust(uint32_t now, float k) {
  // 帧缓冲模式下浮游微粒保持静止，否则每帧的小位移都会让多条行变化、增加推屏量
  (void)now; (void)k;
  for (int i = 0; i < dustCount; i++) {
    LDust &d = dust[i];
    scenePixel((int)d.x, (int)d.y,
               sceneMix(waterAt(d.y), sceneMix(cCyan, cWhite, 0.2f), 0.38f));
  }
}

/* ------------------------------- 喂食 ------------------------------- */

static inline float lfFoodX(const LFood &f, float t) {
  return f.x + sinf(t * 1.35f + f.phase) * f.sway;
}

static void lfRemoveFood(int i) {
  int last = (int)foodCount - 1;
  if (i < 0 || i > last) return;
  if (i != last) foods[i] = foods[last];
  foodCount = (uint8_t)last;
  // 维持认领下标：被移除的目标失效，末位换到 i 的目标随食物一起改到 i。
  for (int k = 0; k < fishCount; k++) {
    int8_t &t = fishes[k].target;
    if (t == i) t = -1;
    else if (t == last) t = (int8_t)i;
  }
  if (schoolTarget == i) schoolTarget = -1;
  else if (schoolTarget == last) schoolTarget = (int8_t)i;
}

/* 水花 / 吃掉反馈共用 12 条环形缓冲；满了丢最旧的一条，和网页预览一致。 */
static void lfAddBurst(uint8_t kind, float x, float y, float life, float seed) {
  if (feedFxCount >= MAX_LFEEDFX) {
    for (int i = 1; i < MAX_LFEEDFX; i++) feedFx[i - 1] = feedFx[i];
    feedFxCount = MAX_LFEEDFX - 1;
  }
  LFeedFx &b = feedFx[feedFxCount++];
  b.x = x;
  b.y = y;
  b.age = 0.0f;
  b.life = life;
  b.seed = seed;
  b.kind = kind;
}

/* 撒一把鱼食：x 在整幅水面分层随机分布；每颗配一圈顶部水花。 */
static void lfFeedNow(int count) {
  int room = MAX_LFOOD - (int)foodCount;
  if (room <= 0 || count <= 0) return;
  int add = count < room ? count : room;
  float span = (float)(SCR_W - 48);
  float offset = frnd(0.0f, span);
  for (int i = 0; i < add; i++) {
    float x = 24.0f + fmodf(offset + ((i + 0.5f) * span) / (float)add + frnd(-5.0f, 5.0f), span);
    if (x < 24.0f) x = 24.0f;
    else if (x > SCR_W - 24.0f) x = SCR_W - 24.0f;
    LFood &f = foods[foodCount++];
    f.x = x;
    f.y = frnd(4.0f, 12.0f);
    f.vy = frnd(14.0f, 26.0f);
    f.sway = frnd(2.0f, 4.5f);
    f.phase = frnd(0.0f, TAU_F);
    f.size = frnd(2.0f, 2.7f);
    f.age = 0.0f;
    f.life = frnd(9.0f, 11.8f);
    f.seed = frnd(0.0f, TAU_F);
    f.twinkle = frnd(3.5f, 6.2f);
    lfAddBurst(LF_FX_SPLASH, x, frnd(5.0f, 8.0f), frnd(0.45f, 0.68f), frnd(0.0f, TAU_F));
  }
}

static int lfNearestFood(float x, float y, float t, uint32_t claimed) {
  int best = -1;
  float bestD = 0.0f;
  for (int i = 0; i < foodCount; i++) {
    if (claimed & (1u << i)) continue;
    float dx = lfFoodX(foods[i], t) - x;
    float dy = foods[i].y - y;
    float d = dx * dx + dy * dy;
    if (best < 0 || d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return best;
}

static void lfCruiseBigFish(LFish &f, float k, float spd) {
  f.x += f.dir * f.vx * spd * k;
  if (f.dir > 0 && f.x > SCR_W + 46) f.x = -46;
  else if (f.dir < 0 && f.x < -46) f.x = SCR_W + 46;
  // 吃完后平滑回到自己的巡游水深；未喂食时 homeY == baseY，轨迹保持不变。
  float depth = f.homeY - f.baseY;
  if (depth != 0.0f) f.baseY += depth * 1.25f * spd * k;
}

static void lfCruiseSchool(float t, float k, float spd) {
  schoolX += schoolDir * 22.0f * spd * k;
  if (schoolX > SCR_W + 70) {
    schoolX = -70;
    schoolY = frnd(90, SCR_H - 90);
    schoolHomeY = schoolY;
  } else if (schoolX < -70) {
    schoolX = SCR_W + 70;
    schoolY = frnd(90, SCR_H - 90);
    schoolHomeY = schoolY;
  }
  // 被鱼食带到水面附近后，整群缓慢回到原来的巡游水层。
  float depth = schoolHomeY - schoolY;
  if (depth > 4.0f || depth < -4.0f) schoolY += depth * 1.2f * spd * k;
  schoolY += sinf(t * 0.9f + schoolPhase) * 0.06f;
}

/* 大鱼追食：朝食物转向、嘴部对准颗粒平滑靠近；吃到后给 0.45s 冲刺。 */
static void lfChaseBigFish(LFish &f, int target, float t, float k, float spd) {
  if (spd < 0.0f) spd = 0.0f;
  LFood &food = foods[target];
  float fx = lfFoodX(food, t);
  if (fx < f.x - 1.5f) f.dir = -1;
  else if (fx > f.x + 1.5f) f.dir = 1;

  // 停在「嘴恰好压在颗粒上」的位置，避免在目标附近来回甩头。
  float wantX = fx - f.dir * f.len * 0.30f;
  float rush = f.boost > 0.0f ? 1.35f : 1.0f;
  float maxDx = f.vx * 1.55f * rush * spd * k;
  float mdx = wantX - f.x;
  if (mdx > maxDx) mdx = maxDx;
  else if (mdx < -maxDx) mdx = -maxDx;
  f.x += mdx;

  float bob = f.y - f.baseY;
  float ey = food.y - f.y;
  float maxDy = 32.0f * spd * k;
  float mdy = ey * 3.4f * spd;
  if (mdy > maxDy) mdy = maxDy;
  else if (mdy < -maxDy) mdy = -maxDy;
  f.baseY += mdy;
  if (f.baseY < 5.0f) f.baseY = 5.0f;
  else if (f.baseY > SCR_H - 5.0f) f.baseY = SCR_H - 5.0f;
  f.y = f.baseY + bob;

  float hx = f.x + f.dir * f.len * 0.30f;
  if (fabsf(fx - hx) < 10.0f + f.size * 0.35f &&
      fabsf(food.y - f.y) < (float)f.size + 6.0f) {
    float eatenY = food.y;
    lfRemoveFood(target);
    lfAddBurst(LF_FX_EAT, fx, eatenY, frnd(0.55f, 0.72f), frnd(0.0f, TAU_F));
    f.boost = 0.45f;
  }
}

/* 小鱼群：整群追认领的颗粒下潜 / 转向；只有游到嘴边的成员能吃到。 */
static void lfFeedSchool(float t, float k, float spd, int target) {
  if (target < 0 || target >= (int)foodCount) return;
  if (spd < 0.0f) spd = 0.0f;
  float fx = lfFoodX(foods[target], t);
  if (fx < schoolX - 2.0f) schoolDir = -1;
  else if (fx > schoolX + 2.0f) schoolDir = 1;

  float maxSx = 30.0f * spd * k;
  float sx = fx - schoolX;
  if (sx > maxSx) sx = maxSx;
  else if (sx < -maxSx) sx = -maxSx;
  schoolX += sx;

  float dy = foods[target].y - schoolY;
  float maxSy = 25.0f * spd * k;
  float sy = dy * 3.6f * spd;
  if (sy > maxSy) sy = maxSy;
  else if (sy < -maxSy) sy = -maxSy;
  schoolY += sy;
  if (schoolY < 20.0f) schoolY = 20.0f;
  else if (schoolY > SCR_H - 20.0f) schoolY = SCR_H - 20.0f;

  for (int mi = 0; mi < schoolCount; mi++) {
    LSchoolFish &m = schoolFishes[mi];
    float mouthX = schoolX + m.dx + schoolDir * (float)m.size * 3.3f * 0.30f;
    float mouthY = schoolY + m.dy;
    if (fabsf(fx - mouthX) < 8.0f && fabsf(foods[target].y - mouthY) < (float)m.size + 5.5f) {
      float eatenY = foods[target].y;
      lfRemoveFood(target);
      lfAddBurst(LF_FX_EAT, fx, eatenY, frnd(0.55f, 0.72f), frnd(0.0f, TAU_F));
      return;
    }
  }
}

static void lfAgeFoods(float k, float spd) {
  for (int i = (int)foodCount - 1; i >= 0; i--) {
    LFood &f = foods[i];
    f.age += k;
    f.y += f.vy * spd * k;
    if (f.age >= f.life || f.y > SCR_H + 4.0f) lfRemoveFood(i);
  }
}

static void lfAgeBursts(float k) {
  for (int i = (int)feedFxCount - 1; i >= 0; i--) {
    LFeedFx &b = feedFx[i];
    b.age += k;
    if (b.age >= b.life) {
      feedFxCount--;
      if (i != (int)feedFxCount) feedFx[i] = feedFx[feedFxCount];
    }
  }
}

/* 每帧消费 BOOT 短按 / 长按计数器。计数可能跳变多次：一把最少 7 颗、上限
   18 颗，短按最多 3 把 / 长按最多 2 把就能装满；余下的计数直接视为已消费，
   不排队到食物清空后再补发。 */
static void lfPollFeeding() {
  uint32_t curShort = bflyLiveShortPressCount() + bflyLiveKey3ShortPressCount();
  uint32_t curLong = bflyLiveLongPressCount();              // BOOT 长按 = 大把鱼食
  uint32_t curKey3Long = bflyLiveKey3LongPressCount();      // IO18 长按 = 穿/脱羽绒服
  uint32_t ds = curShort - lfSeenShort;
  uint32_t dl = curLong - lfSeenLong;
  uint32_t dj = curKey3Long - lfSeenKey3Long;
  lfSeenShort = curShort;
  lfSeenLong = curLong;
  lfSeenKey3Long = curKey3Long;
  if (ds == 0 && dl == 0 && dj == 0) return;

  if (dj > 0) lfJacketsOn = !lfJacketsOn;
  if (ds == 0 && dl == 0) return;

  if (ds > 3) ds = 3;
  if (dl > 2) dl = 2;
  while (ds > 0 || dl > 0) {
    if (ds > 0) { lfFeedNow(7); ds--; }
    if (dl > 0) { lfFeedNow(12); dl--; }
  }
}

/* 大鱼 / 小鱼群认领鱼食并移动。每条鱼保留已有目标，没目标的按距离由近到远
   各认领一颗空闲鱼食；食物不够时其余鱼继续巡游，避免整群叠在最后一颗上。
   这和网页版是同一套规则。 */
static void lfUpdateFish(float t, float k, float spd) {
  uint32_t claimed = 0;
  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    f.y = f.baseY + sinf(t * 1.1f + f.phase) * 5.0f + sinf(t * 0.43f + f.phase * 1.6f) * 2.5f;
    int tgt = f.target;
    if (tgt >= 0 && tgt < (int)foodCount && !(claimed & (1u << tgt))) claimed |= 1u << tgt;
    else f.target = -1;
  }
  if (schoolCount > 0 && schoolTarget >= 0 && schoolTarget < (int)foodCount &&
      !(claimed & (1u << schoolTarget))) {
    claimed |= 1u << schoolTarget;
  } else {
    schoolTarget = -1;
  }

  int order[MAX_LFISH];
  float best[MAX_LFISH];
  int wn = 0;
  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    if (f.target >= 0) continue;
    float mx = f.x + f.dir * f.len * 0.30f;
    int near = lfNearestFood(mx, f.y, t, claimed);
    if (near < 0) continue;
    float dx = lfFoodX(foods[near], t) - mx;
    float dy = foods[near].y - f.y;
    float d = dx * dx + dy * dy;
    int p = wn;
    while (p > 0 && best[p - 1] > d) {
      order[p] = order[p - 1];
      best[p] = best[p - 1];
      p--;
    }
    order[p] = i;
    best[p] = d;
    wn++;
  }
  for (int j = 0; j < wn; j++) {
    LFish &f = fishes[order[j]];
    int near = lfNearestFood(f.x + f.dir * f.len * 0.30f, f.y, t, claimed);
    if (near >= 0) {
      f.target = (int8_t)near;
      claimed |= 1u << near;
    }
  }
  if (schoolCount > 0 && schoolTarget < 0) {
    int near = lfNearestFood(schoolX, schoolY, t, claimed);
    if (near >= 0) {
      schoolTarget = (int8_t)near;
      claimed |= 1u << near;
    }
  }

  if (schoolCount > 0) {
    if (schoolTarget >= 0) lfFeedSchool(t, k, spd, schoolTarget);
    else lfCruiseSchool(t, k, spd);
  }
  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    if (f.boost > 0.0f) {
      f.boost -= k;
      if (f.boost < 0.0f) f.boost = 0.0f;
    }
    if (f.target >= 0) lfChaseBigFish(f, f.target, t, k, spd);
    else lfCruiseBigFish(f, k, spd);
  }
}

static void lfDrawFoods(float t) {
  for (int i = 0; i < foodCount; i++) {
    const LFood &f = foods[i];
    float fade = 0.45f + f.age / 0.12f;
    if (fade > 1.0f) fade = 1.0f;
    float tail = (f.life - f.age) / 1.25f;
    if (tail < fade) fade = tail;
    if (fade <= 0.0f) continue;

    float x = lfFoodX(f, t);
    float y = f.y;
    uint16_t water = waterAt(y);
    float tw = 0.5f + 0.5f * sinf(t * f.twinkle + f.seed);
    float r = f.size * (0.82f + tw * 0.18f) * (0.75f + fade * 0.25f);
    int cx = (int)x;
    int cy = (int)y;

    int ro = (int)(r * 3.3f + 0.5f);
    int rm = (int)(r * 1.85f + 0.5f);
    int rc = (int)(r + 0.5f);
    if (ro > 0) sceneCircle(cx, cy, ro, sceneMix(water, cFoodAmber, 0.16f * fade));
    if (rm > 0) sceneCircle(cx, cy, rm, sceneMix(water, cFoodGold, 0.45f * fade));
    if (rc > 0) sceneCircle(cx, cy, rc, sceneMix(water, cFoodCore, 0.95f * fade));

    if (tw > 0.35f) {
      float a = t * 1.7f + f.seed;
      scenePixel((int)(x + cosf(a) * r * 2.2f), (int)(y + sinf(a) * r * 1.6f),
                 sceneMix(water, cFoodBright, 0.9f * fade));
      scenePixel((int)(x - cosf(a) * r * 1.8f), (int)(y - sinf(a) * r * 1.3f),
                 sceneMix(water, cFoodCore, 0.8f * fade));
    }
  }
}

/* scene_gfx 没有描边椭圆：用「外椭圆 + 内椭圆」近似扁水纹。 */
static void lfOvalRing(int cx, int cy, float rx, float ry, uint16_t ringCol, uint16_t innerCol) {
  int orx = (int)(rx + 0.5f);
  int ory = (int)(ry + 0.5f);
  if (orx < 1) orx = 1;
  if (ory < 1) ory = 1;
  sceneEllipse(cx, cy, orx, ory, ringCol);
  if (orx > 1 && ory > 1) sceneEllipse(cx, cy, orx - 1, ory - 1, innerCol);
}

static void lfDrawBursts() {
  for (int i = 0; i < feedFxCount; i++) {
    const LFeedFx &b = feedFx[i];
    float p = b.age / b.life;
    if (p < 0.0f) p = 0.0f;
    else if (p > 1.0f) p = 1.0f;
    float fade = 1.0f - p;
    uint16_t water = waterAt(b.y);

    if (b.kind == LF_FX_SPLASH) {
      lfOvalRing((int)b.x, (int)b.y, 2.0f + p * 9.0f, 0.6f + p * 2.4f,
                 sceneMix(water, cFoodAmber, 0.8f * fade), water);
      if (p > 0.18f) {
        float p2 = (p - 0.18f) / 0.82f;
        lfOvalRing((int)b.x, (int)b.y + 1, 1.0f + p2 * 5.5f, 0.35f + p2 * 1.5f,
                   sceneMix(waterAt(b.y + 1.0f), cFoodCore, 0.65f * (1.0f - p2)),
                   waterAt(b.y + 1.0f));
      }
      float drop = sinf((p * 2.2f < 1.0f ? p * 2.2f : 1.0f) * 3.14159265f * 0.5f) * 4.0f;
      scenePixel((int)(b.x - 3.0f - p * 3.0f), (int)(b.y - 2.0f - drop),
                 sceneMix(water, cFoodCore, 0.9f * fade));
      scenePixel((int)(b.x + 2.0f + p * 3.0f), (int)(b.y - 1.0f - drop * 0.7f),
                 sceneMix(water, cFoodGold, 0.9f * fade));
      continue;
    }

    // 吃掉反馈：两圈环纹 + 十字星芒 + 六颗亮点。
    sceneRing((int)b.x, (int)b.y, (int)(2.5f + p * 10.0f + 0.5f),
              sceneMix(water, cFoodCore, 0.9f * fade));
    if (p > 0.12f) {
      float p2 = (p - 0.12f) / 0.88f;
      sceneRing((int)b.x, (int)b.y, (int)(1.0f + p2 * 7.0f + 0.5f),
                sceneMix(water, cFoodGold, 0.75f * (1.0f - p2)));
    }
    if (p < 0.45f) {
      float arm = 3.0f + p * 9.0f;
      sceneLine((int)(b.x - arm), (int)b.y, (int)(b.x + arm), (int)b.y,
                sceneMix(water, cFoodCore, 0.85f * fade));
      sceneLine((int)b.x, (int)(b.y - arm), (int)b.x, (int)(b.y + arm),
                sceneMix(water, cFoodCore, 0.8f * fade));
    }
    for (int s = 0; s < 6; s++) {
      float a = b.seed + (s * TAU_F) / 6.0f + p * 0.5f;
      float dist = 4.0f + (1.0f - (1.0f - p) * (1.0f - p)) * (15.0f + (s % 3) * 4.0f);
      float sx = b.x + cosf(a) * dist;
      float sy = b.y + sinf(a) * dist * 0.72f + p * p * 4.0f;
      int sr = (int)(2.2f * fade + 0.5f);
      if (sr < 1) sr = 1;
      uint16_t sc = (s & 1) ? sceneMix(waterAt(sy), cFoodCore, 0.95f * fade)
                            : sceneMix(waterAt(sy), cWhite, 0.72f * fade);
      sceneCircle((int)sx, (int)sy, sr, sc);
    }
  }
}

/* ------------------------------- 入口 ------------------------------- */

void enterLineFish() {
  // 按键计数是单调递增的全局值：进入 / 重进 / 改参数时同步当前值，切场景前或
  // 调参数前的按键不补触发；同时清空鱼食与水花。
  lfSeenShort = bflyLiveShortPressCount() + bflyLiveKey3ShortPressCount();
  lfSeenLong = bflyLiveLongPressCount();
  lfSeenKey3Long = bflyLiveKey3LongPressCount();
  foodCount = 0;
  feedFxCount = 0;
  schoolTarget = -1;

  if (!gSceneReady) {
    cWhite = sceneRGB(236, 250, 255);
    cInk = sceneRGB(INK_R, INK_G, INK_B);
    cCyan = sceneRGB(60, 220, 240);
    initWater();
    gSceneReady = true;
  }
  initPalette();
  initJellies();

  int n = constrain((int)app.fish, 2, MAX_LFISH);
  int bigN = (int)(n * 0.55f + 0.5f);
  if (bigN < 1) bigN = 1;
  if (bigN > n) bigN = n;
  int schoolN = n - bigN;
  if (schoolN == 1) {
    bigN = n;
    schoolN = 0;
  }
  fishCount = (uint8_t)bigN;
  schoolCount = (uint8_t)(schoolN > MAX_LSCHOOL ? MAX_LSCHOOL : schoolN);

  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    f.size = (uint8_t)(frnd(6.2f, 10.0f) + 0.5f);
    f.len = f.size * frnd(3.8f, 4.4f);
    f.x = frnd(-30, SCR_W + 10);
    f.baseY = frnd(50, SCR_H - 56);
    f.homeY = f.baseY;
    f.y = f.baseY;
    f.phase = frnd(0, TAU_F);
    f.dir = (sceneRnd32() & 1) ? 1 : -1;
    f.vx = (10.5f + (15 - f.size) * 1.35f) * ((sceneRnd32() & 1) ? 1.0f : 0.9f);
    f.boost = 0.0f;
    f.ci = (uint8_t)(i % 6);
    f.target = -1;
  }

  schoolX = -40;
  schoolY = frnd(90, SCR_H - 90);
  schoolHomeY = schoolY;
  schoolDir = 1;
  schoolPhase = frnd(0, TAU_F);
  for (int i = 0; i < schoolCount; i++) {
    LSchoolFish &m = schoolFishes[i];
    m.dx = -i * 17.0f - frnd(0, 5);
    m.dy = (i % 3 - 1) * 8.0f + frnd(-2, 2);
    m.phase = frnd(0, TAU_F);
    m.size = (uint8_t)(frnd(3.0f, 3.6f) + 0.5f);
    m.ci = (uint8_t)(2 + (i % 3));
  }

  int nb = constrain((int)app.bubbles, 0, MAX_LBUBBLE);
  bubbleCount = (uint8_t)nb;
  for (int i = 0; i < bubbleCount; i++) {
    LBubble &b = bubbles[i];
    b.x = frnd(8, SCR_W - 8);
    b.y = frnd(8, SCR_H - 12);
    b.v = frnd(9, 30);
    b.phase = frnd(0, TAU_F);
    b.r = (uint8_t)(frnd(1, 3.99f));
  }

  dustCount = MAX_LDUST;
  for (int i = 0; i < dustCount; i++) {
    LDust &d = dust[i];
    d.x = frnd(0, SCR_W);
    d.y = frnd(26, SCR_H - 12);
    d.vx = frnd(-3, 3);
    d.vy = frnd(-2.5f, 1.2f);
    d.phase = frnd(0, TAU_F);
  }

  giant.active = false;
  giant.x = 0;
  giant.y = 120;
  giant.dir = -1;
  giant.size = 13;
  giant.len = 58;
  giant.next = 6;
  giant.phase = 0;
}

void renderLineFish(uint32_t now, uint32_t dt) {
  float k = (float)dt / 1000.0f;
  if (k > 0.06f) k = 0.06f;
  float t = now * 0.001f;
  float spd = app.speed;

  lfPollFeeding();

  drawBackground(now);
  drawGiant(now, k);

  // 水母慢慢漂过，伞盖一收一放
  for (int i = 0; i < jellyCount; i++) {
    LJelly &j = jellies[i];
    j.x += j.vx * spd * k;
    if (j.x < -j.r * 2) j.x = SCR_W + j.r * 2;
    else if (j.x > SCR_W + j.r * 2) j.x = -j.r * 2;
    j.y = j.baseY + sinf(t * 0.55f + j.phase) * 6.0f
                     + sinf(t * 0.23f + j.phase * 1.7f) * 3.0f;
    drawJelly(j, t);
  }

  // 喂食：先推进鱼食与水花，再认领目标、让小鱼群与大鱼追食（都在绘制鱼之前完成）。
  lfAgeFoods(k, spd);
  lfAgeBursts(k);
  lfUpdateFish(t, k, spd);

  // 小鱼群（位置已在上面的喂食更新里推进）
  if (schoolCount > 0) {
    for (int i = 0; i < schoolCount; i++) {
      LSchoolFish &m = schoolFishes[i];
      const uint8_t ci = m.ci % 6;
      drawLineFish(schoolX + m.dx, schoolY + m.dy, m.size, m.size * 3.3f,
                   schoolDir, m.phase, cPalette[ci], cPalette[(ci + 1) % 6], now, true);
      if (lfJacketsOn) {
        drawJacket(schoolX + m.dx, schoolY + m.dy, m.size, m.size * 3.3f,
                   schoolDir, m.phase, now, (uint8_t)((ci + 3) % 6), true);
      }
    }
  }

  drawBubbles(now, k);
  drawDust(now, k);
  lfDrawFoods(t);
  lfDrawBursts();

  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    const uint8_t ci = f.ci % 6;
    drawLineFish(f.x, f.y, f.size, f.len, f.dir, f.phase,
                 cPalette[ci], cPalette[(ci + 1) % 6], now, false);
    if (lfJacketsOn) {
      drawJacket(f.x, f.y, f.size, f.len, f.dir, f.phase, now, ci, false);
    }
  }
}
