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
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define MAX_LFISH     10
#define MAX_LSCHOOL    5
#define MAX_LBUBBLE   40
#define MAX_LDUST     32
#define MAX_LJELLY     8
#define TAU_F         6.2831853f
#define INK_R          1
#define INK_G          4
#define INK_B          9

struct LFish {
  float   x, baseY, y, phase, vx;
  float   len;
  uint8_t size;
  int8_t  dir;
  uint8_t ci;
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

static LFish       fishes[MAX_LFISH];
static LSchoolFish schoolFishes[MAX_LSCHOOL];
static LBubble     bubbles[MAX_LBUBBLE];
static LDust       dust[MAX_LDUST];
static LJelly      jellies[MAX_LJELLY];

static uint8_t fishCount, schoolCount, bubbleCount, dustCount, jellyCount;
static float   schoolX, schoolY, schoolPhase;
static int8_t  schoolDir;
static LGiant  giant;

static uint16_t cWater[SCR_H];
static uint16_t cWhite, cInk, cCyan, cFg, cAccent;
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

/* ------------------------------- 入口 ------------------------------- */

void enterLineFish() {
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
    f.y = f.baseY;
    f.phase = frnd(0, TAU_F);
    f.dir = (sceneRnd32() & 1) ? 1 : -1;
    f.vx = (10.5f + (15 - f.size) * 1.35f) * ((sceneRnd32() & 1) ? 1.0f : 0.9f);
    f.ci = (uint8_t)(i % 6);
  }

  schoolX = -40;
  schoolY = frnd(90, SCR_H - 90);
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

  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    f.x += f.dir * f.vx * spd * k;
    if (f.dir > 0 && f.x > SCR_W + 46) f.x = -46;
    else if (f.dir < 0 && f.x < -46) f.x = SCR_W + 46;
  }

  // 小鱼群
  if (schoolCount > 0) {
    schoolX += schoolDir * 22.0f * spd * k;
    if (schoolX > SCR_W + 70) {
      schoolX = -70;
      schoolY = frnd(90, SCR_H - 90);
    }
    schoolY += sinf(t * 0.9f + schoolPhase) * 0.06f;
    for (int i = 0; i < schoolCount; i++) {
      LSchoolFish &m = schoolFishes[i];
      const uint8_t ci = m.ci % 6;
      drawLineFish(schoolX + m.dx, schoolY + m.dy, m.size, m.size * 3.3f,
                   schoolDir, m.phase, cPalette[ci], cPalette[(ci + 1) % 6], now, true);
    }
  }

  drawBubbles(now, k);
  drawDust(now, k);

  for (int i = 0; i < fishCount; i++) {
    LFish &f = fishes[i];
    f.y = f.baseY + sinf(t * 1.1f + f.phase) * 5.0f + sinf(t * 0.43f + f.phase * 1.6f) * 2.5f;
    const uint8_t ci = f.ci % 6;
    drawLineFish(f.x, f.y, f.size, f.len, f.dir, f.phase,
                 cPalette[ci], cPalette[(ci + 1) % 6], now, false);
  }
}
