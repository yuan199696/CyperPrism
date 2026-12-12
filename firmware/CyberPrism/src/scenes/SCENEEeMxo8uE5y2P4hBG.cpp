/**
 * @scene-id: aquarium
 * @scene-uid: SCENEEeMxo8uE5y2P4hBG
 */
#define SCENE_UID "SCENEEeMxo8uE5y2P4hBG"

/**
 * 场景：深海鱼缸
 *
 * 目标板：ESP32（40MHz SPI，320×320 IPS）。
 * 画面分五层：深水渐变 + 水面光带 + 斜射光柱 → 沙床 / 岩石 / 珊瑚 / 海星 →
 * 摇摆海草 → 气泡 / 浮游微粒 / 水母 → 游鱼；偶尔有一条鲸鲨从远水掠过。
 *
 * 渲染策略：整帧重绘（不做擦除状态机），代码简单、画面元素之间可以自由重叠。
 * 320×320×RGB565 一帧约 200KB，40MHz SPI 约 45ms；默认 12fps 下仍有余量，
 * 因此把帧率上限交给 app.fps，亮度变化也自然生效。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define MAX_FISH      10
#define MAX_PLANTS     8
#define MAX_BUBBLES   13
#define MAX_DUST      22
#define MAX_JELLY      2
#define SAND_Y       290
#define TAU_F         6.28318530718f

struct Fish {
  float   x, baseY, phase, vx;
  uint8_t size;      // 身体半高（像素）
  uint8_t species;   // 0 小丑鱼 · 1 蓝倒吊 · 2 霓虹灯 · 3 神仙鱼
  int8_t  dir;
};

struct Plant {
  float   x, phase;
  uint8_t h;         // 高度
  uint8_t blades;    // 叶片数 3..4
  uint8_t tint;
};

struct Bubble {
  float   x, y, v, phase;
  int16_t ventX, ventY;   // 0 = 随机位置；否则从固定“气泡口”冒出
  uint8_t r;
};

struct Dust {
  float x, y, vx, vy, phase;
};

struct Jelly {
  float   x, y, phase;
  uint8_t r;
};

struct Shark {
  bool    active;
  float   x, y, dir, next, phase;
};

static Fish   fishes[MAX_FISH];
static Plant  plants[MAX_PLANTS];
static Bubble bubbles[MAX_BUBBLES];
static Dust   dust[MAX_DUST];
static Jelly  jellies[MAX_JELLY];
static Shark  shark;

static uint8_t fishCount, plantCount, bubbleCount, dustCount, jellyCount;
static uint16_t cWater[SCR_H];
static int16_t  cSandTop[SCR_W];
static bool     gSceneReady = false;

/* 调色板（进入场景时按 RGB565 固化，避免每帧重复换算） */
static uint16_t cWhite, cInk, cBubble, cFg, cAccent, cBeamTint;
static uint16_t cSand[3], cRock[3], cCoral[2], cKelp[3];
static uint16_t cFish[4], cFishFin[4], cFishBelly[4], cFishOutline[4];
static uint16_t cYellow, cBand, cTetraStripe, cTetraRed, cShell;
static uint16_t cSharkBody, cSharkBump, cSharkSpot;

/* ------------------------------- 小工具 ------------------------------- */

static inline float frnd(float lo, float hi) {
  return lo + sceneRndf() * (hi - lo);
}

static uint16_t waterAt(float y) {
  int i = (int)y;
  if (i < 0) i = 0;
  if (i >= SCR_H) i = SCR_H - 1;
  return cWater[i];
}

/** 椭圆填充：TFT_eSPI 的 fillEllipse 要求 rx、ry ≥ 2，太细的椭圆退化成矩形 */
static void ellipseFill(float x, float y, float rx, float ry, uint16_t c) {
  int ix = (int)(x + 0.5f);
  int iy = (int)(y + 0.5f);
  int irx = (int)(rx + 0.5f);
  int iry = (int)(ry + 0.5f);
  if (irx < 1 || iry < 1) return;
  if (irx >= 2 && iry >= 2) {
    sceneEllipse(ix, iy, irx, iry, c);
  } else {
    sceneRect(ix - irx, iy - iry, irx * 2 + 1, iry * 2 + 1, c);
  }
}

/** 带深色描边的三角形：先画外圈描边色，再画内缩 0.68 的填充，鱼鳍更立体 */
static void finTri(float x1, float y1, float x2, float y2, float x3, float y3,
                   uint16_t fill, uint16_t outline) {
  sceneTri((int)x1, (int)y1, (int)x2, (int)y2, (int)x3, (int)y3, outline);
  float cx = (x1 + x2 + x3) / 3.0f;
  float cy = (y1 + y2 + y3) / 3.0f;
  const float k = 0.68f;
  sceneTri((int)(cx + (x1 - cx) * k), (int)(cy + (y1 - cy) * k),
           (int)(cx + (x2 - cx) * k), (int)(cy + (y2 - cy) * k),
           (int)(cx + (x3 - cx) * k), (int)(cy + (y3 - cy) * k), fill);
}

/* 取沙丘曲线上的高度，x 越界时夹紧 */
static inline int sandTopAt(int x) {
  if (x < 0) x = 0;
  if (x >= SCR_W) x = SCR_W - 1;
  return cSandTop[x];
}

/* ------------------------------- 初始化 ------------------------------- */

static void initPalette() {
  cWhite   = sceneRGB(244, 252, 255);
  cInk     = sceneRGB(5, 12, 20);
  cBubble  = sceneRGB(169, 236, 255);
  cFg      = sceneRGB(38, 247, 255);
  cAccent  = sceneRGB(255, 45, 149);
  cBeamTint = sceneRGB(120, 220, 238);

  cSand[0] = sceneRGB(163, 148, 95);
  cSand[1] = sceneRGB(110, 102, 66);
  cSand[2] = sceneRGB(69, 66, 50);
  cRock[0] = sceneRGB(13, 30, 38);
  cRock[1] = sceneRGB(44, 72, 82);
  cRock[2] = sceneRGB(92, 127, 136);
  cCoral[0] = sceneRGB(255, 79, 154);
  cCoral[1] = sceneRGB(255, 138, 76);
  cKelp[0] = sceneRGB(10, 106, 80);
  cKelp[1] = sceneRGB(30, 154, 106);
  cKelp[2] = sceneRGB(138, 255, 204);

  static const uint8_t base[4][3] = {
    {255, 122, 40},   // 小丑鱼
    {40, 92, 255},    // 蓝倒吊
    {150, 214, 255},  // 霓虹灯
    {222, 230, 238},  // 神仙鱼
  };
  for (int i = 0; i < 4; i++) {
    cFish[i]    = sceneRGB(base[i][0], base[i][1], base[i][2]);
    cFishFin[i] = sceneMix(cFish[i], cWhite, i == 2 ? 0.55f : 0.34f);
    cFishBelly[i] = sceneMix(cFish[i], cWhite, i == 2 ? 0.5f : 0.66f);
    cFishOutline[i] = sceneMix(cFish[i], cInk, i == 2 ? 0.6f : 0.7f);
  }

  cYellow      = sceneRGB(255, 206, 70);
  cBand        = sceneRGB(252, 247, 234);
  cTetraStripe = sceneRGB(70, 244, 255);
  cTetraRed    = sceneRGB(255, 88, 108);
  cShell       = sceneRGB(236, 206, 214);
  cSharkBody   = sceneRGB(7, 32, 42);
  cSharkBump   = sceneRGB(10, 44, 54);
  cSharkSpot   = sceneRGB(74, 158, 164);
}

static void initWater() {
  static const int16_t ys[5] = {0, 54, 136, 228, 320};
  static const uint8_t stops[5][3] = {
    {21, 89, 110}, {13, 65, 87}, {7, 46, 68}, {4, 27, 45}, {2, 13, 24},
  };
  uint16_t cols[5];
  for (int i = 0; i < 5; i++) cols[i] = sceneRGB(stops[i][0], stops[i][1], stops[i][2]);

  int seg = 0;
  for (int y = 0; y < SCR_H; y++) {
    while (seg < 3 && y > ys[seg + 1]) seg++;
    float t = (y - ys[seg]) / (float)(ys[seg + 1] - ys[seg]);
    cWater[y] = sceneMix(cols[seg], cols[seg + 1], t);
  }

  for (int x = 0; x < SCR_W; x++) {
    cSandTop[x] = (int16_t)(SAND_Y + sinf(x * 0.021f) * 4.0f + sinf(x * 0.063f + 1.7f) * 2.0f);
  }
}

/* ------------------------------- 背景水 ------------------------------- */

static void drawWater(uint32_t now) {
  // 背景固定不随时间变化：帧缓冲只推发生变化的瓦片
  (void)now;
  float t = 0;

  // 垂直渐变：按 4 像素一条填，RGB565 的色阶本来就比这更粗，看不出分带
  for (int y = 0; y < SCR_H; y += 4) sceneRect(0, y, SCR_W, 4, waterAt(y + 1.5f));

  // 水面亮带
  sceneRect(0, 0, SCR_W, 2, sceneMix(cWater[0], cWhite, 0.4f));
  sceneRect(0, 2, SCR_W, 5, sceneMix(cWater[4], cWhite, 0.18f));

  // 水面荡漾的光纹
  for (int i = 0; i < 4; i++) {
    float base = 9 + i * 8;
    uint16_t c = sceneMix(cWater[(int)base], cWhite, 0.3f - i * 0.055f);
    int py = 0;
    for (int x = 0; x <= SCR_W; x += 8) {
      float yy = base + sinf(x * 0.062f + t * 1.1f + i * 1.7f) * 1.6f
                      + sinf(x * 0.023f - t * 0.8f) * 1.2f;
      if (x > 0) sceneLine(x - 8, py, x, (int)yy, c);
      py = (int)yy;
    }
  }

  // 斜射入水的光柱：沿深度分段，和当地水色混合后填成梯形，边缘干净
  for (int i = 0; i < 3; i++) {
    float x0 = 22 + i * 106 + sinf(t * 0.15f + i * 2.1f) * 11.0f;
    float lean = 20 + i * 8;
    float len = 196 + i * 18;
    for (int s = 0; s < 3; s++) {
      float f0 = s / 3.0f;
      float f1 = (s + 1) / 3.0f;
      float y0 = len * f0;
      float y1 = len * f1;
      float xa = x0 + lean * f0;
      float xb = x0 + lean * f1;
      float wa = (4 + f0 * 14) / 2.0f;
      float wb = (4 + f1 * 14) / 2.0f;
      uint16_t c = sceneMix(waterAt((y0 + y1) * 0.5f), cBeamTint, 0.09f * (1 - f1 * 0.9f));
      sceneTri((int)(xa - wa), (int)y0, (int)(xa + wa), (int)y0, (int)(xb + wb), (int)y1, c);
      sceneTri((int)(xa - wa), (int)y0, (int)(xb + wb), (int)y1, (int)(xb - wb), (int)y1, c);
    }
  }
}

/* ---------------------------- 沙床 / 岩石 / 珊瑚 ---------------------------- */

static void rockCluster(int cx, int baseY, int w, int h) {
  static const float bumps[3][4] = {
    {0.0f, 0.0f, 0.62f, 0.60f},
    {-0.28f, -0.3f, 0.38f, 0.42f},
    {0.26f, -0.16f, 0.34f, 0.44f},
  };
  for (int i = 0; i < 3; i++) {
    int bx = (int)(cx + bumps[i][0] * w);
    int by = (int)(baseY - h * 0.5f + bumps[i][1] * h);
    ellipseFill((float)bx, (float)by, w * bumps[i][2], h * bumps[i][3], cRock[0]);
  }
  for (int i = 0; i < 3; i++) {
    int bx = (int)(cx + bumps[i][0] * w);
    int by = (int)(baseY - h * 0.5f + bumps[i][1] * h);
    float rw = w * bumps[i][2];
    float rh = h * bumps[i][3];
    for (int s = 0; s < 4; s++) {
      float a0 = 3.14159265f + (s / 4.0f) * 3.14159265f * 0.7f - 0.15f;
      float a1 = 3.14159265f + ((s + 1) / 4.0f) * 3.14159265f * 0.7f - 0.15f;
      sceneLine((int)(bx + cosf(a0) * rw), (int)(by + sinf(a0) * rh),
                (int)(bx + cosf(a1) * rw), (int)(by + sinf(a1) * rh),
                s < 2 ? cRock[2] : cRock[1]);
    }
  }
}

static void coralFan(float x, float y, float dir, uint8_t tone) {
  uint16_t c = cCoral[tone];
  for (int i = 0; i < 5; i++) {
    float a = -0.25f - i * 0.2f;
    float len = 13 + ((i * 7) % 13);
    float x1 = x + sinf(a) * len * dir;
    float y1 = y - cosf(a) * len;
    sceneLine((int)x, (int)y, (int)x1, (int)y1, c);
    sceneLine((int)x, (int)y + 1, (int)x1, (int)y1 + 1, c);
    sceneLine((int)x1, (int)y1,
              (int)(x1 + sinf(a + 0.45f) * 5 * dir), (int)(y1 - 6), sceneMix(c, cWhite, 0.2f));
    scenePixel((int)x1, (int)y1, sceneMix(c, cWhite, 0.65f));
  }
}

static void starfish(float x, float y, int r, uint16_t c) {
  for (int k = 0; k < 5; k++) {
    float a = -1.5707963f + (k * TAU_F) / 5.0f;
    float x1 = x + cosf(a) * r;
    float y1 = y + sinf(a) * r * 0.6f;
    sceneLine((int)x, (int)y, (int)x1, (int)y1, c);
    sceneLine((int)x + 1, (int)y, (int)x1 + 1, (int)y1, c);
    scenePixel((int)x1, (int)y1, sceneMix(c, cWhite, 0.4f));
  }
  scenePixel((int)x, (int)y, sceneMix(c, cWhite, 0.6f));
}

static void shell(float x, float y) {
  for (int i = 0; i < 4; i++) {
    float a = -1.5707963f + (i - 1.5f) * 0.28f;
    sceneLine((int)x, (int)y, (int)(x + cosf(a) * 6), (int)(y + sinf(a) * 6), cShell);
  }
  sceneLine((int)x - 5, (int)y + 1, (int)x + 5, (int)y + 1, sceneMix(cShell, cInk, 0.35f));
}

static void drawReef(uint32_t now) {
  float t = now * 0.001f;
  (void)t;

  // 沙床：先铺三段横向沙体，再用逐列小矩形做出起伏的沙丘边缘
  const int baseTop = SAND_Y + 6;
  sceneRect(0, baseTop, SCR_W, 6, cSand[0]);
  sceneRect(0, baseTop + 6, SCR_W, 10, cSand[1]);
  sceneRect(0, baseTop + 16, SCR_W, SCR_H - baseTop - 16, cSand[2]);
  for (int x = 0; x < SCR_W; x += 4) {
    int top = cSandTop[x];
    if (top < baseTop) sceneRect(x, top, 4, baseTop - top, cSand[0]);
  }
  // 沙粒微光与暗斑
  for (int k = 0; k < 30; k++) {
    int x = (k * 97 + 13) % SCR_W;
    int y = cSandTop[x] + 4 + ((k * 43) % 26);
    scenePixel(x, y, (k % 3) ? sceneMix(cSand[0], cWhite, 0.35f)
                             : sceneMix(cSand[1], cInk, 0.3f));
  }
  // 沙面水光波纹
  for (int i = 0; i < 3; i++) {
    uint16_t c = sceneMix(cSand[0], cWhite, 0.2f - i * 0.05f);
    int py = 0;
    for (int x = 0; x <= SCR_W; x += 16) {
      float yy = sandTopAt(x) + 5 + i * 6 + sinf(x * 0.09f + i * 1.9f) * 1.2f;
      if (x > 0) sceneLine(x - 16, py, x, (int)yy, c);
      py = (int)yy;
    }
  }
  // 海星与贝壳
  starfish(112, cSandTop[112] + 13, 5, cCoral[1]);
  starfish(238, cSandTop[238] + 11, 4, cCoral[0]);
  shell(66, cSandTop[66] + 9);
  shell(196, cSandTop[196] + 15);

  // 岩石（叠圆剪影 + 顶缘受光）
  rockCluster(44, 318, 46, 26);
  rockCluster(270, 320, 52, 30);
  rockCluster(158, 322, 32, 18);

  // 珊瑚
  coralFan(16, cSandTop[16] + 3, 1.0f, 0);
  coralFan(SCR_W - 18, cSandTop[SCR_W - 18] + 5, -1.0f, 1);
  coralFan(SCR_W - 58, cSandTop[SCR_W - 58] + 2, -0.6f, 0);
}

/* ------------------------------- 海草 ------------------------------- */

static void drawKelp(uint32_t now) {
  float t = now * 0.001f;
  float spd = app.speed;
  for (int i = 0; i < plantCount; i++) {
    Plant &pl = plants[i];
    for (int b = 0; b < pl.blades; b++) {
      float baseX = pl.x + (b - (pl.blades - 1) * 0.5f) * 5;
      int sx = (int)baseX;
      if (sx < 0) sx = 0;
      if (sx >= SCR_W) sx = SCR_W - 1;
      float baseY = cSandTop[sx] + 3;
      float h = pl.h * (b == 0 ? 1.0f : 0.74f);
      float phase = pl.phase + b * 1.6f;
      float lean = (b - (pl.blades - 1) * 0.5f) * 17;
      float px = baseX;
      float py = baseY;
      for (int s = 1; s <= 9; s++) {
        float k = s / 9.0f;
        float xx = baseX + sinf(t * 0.7f * spd + phase + k * 2.3f) * (1.4f + k * k * 9.5f)
                 + lean * k * k;
        float yy = baseY - h * k;
        uint16_t c = sceneMix(cKelp[pl.tint ? 1 : 0], cKelp[2], k * 0.8f);
        sceneLine((int)px, (int)py, (int)xx, (int)yy, c);
        if (k < 0.45f) sceneLine((int)px + 1, (int)py, (int)xx + 1, (int)yy, c);
        px = xx;
        py = yy;
      }
      scenePixel((int)px, (int)py, cKelp[2]);
      scenePixel((int)px + 1, (int)py, sceneMix(cKelp[2], cWhite, 0.45f));
    }
  }
}

/* ------------------------------- 鲸鲨 ------------------------------- */

static void drawShark(uint32_t now, float k) {
  float t = now * 0.001f;
  float spd = app.speed;
  if (!shark.active) {
    if (t > shark.next) {
      shark.active = true;
      shark.dir = (sceneRnd32() & 1) ? 1.0f : -1.0f;
      shark.x = shark.dir > 0 ? -80 : SCR_W + 80;
      shark.y = frnd(96, 150);
      shark.phase = frnd(0, TAU_F);
    }
    return;
  }
  shark.x += shark.dir * 12.0f * spd * k;
  if ((shark.dir > 0 && shark.x > SCR_W + 90) || (shark.dir < 0 && shark.x < -90)) {
    shark.active = false;
    shark.next = t + frnd(16, 30);
    return;
  }
  float d = shark.dir;
  float x = shark.x;
  float y = shark.y + sinf(t * 0.5f + shark.phase) * 3.0f;
  const float span = 46;
  const float ry = 13;

  sceneTri((int)(x - d * span * 0.82f), (int)y, (int)(x - d * span * 1.34f), (int)(y - 10),
           (int)(x - d * span * 0.98f), (int)y, cSharkBody);
  sceneTri((int)(x - d * span * 0.82f), (int)y, (int)(x - d * span * 0.98f), (int)y,
           (int)(x - d * span * 1.34f), (int)(y + 10), cSharkBody);
  sceneTri((int)(x - d * span * 0.18f), (int)(y - ry * 0.72f),
           (int)(x + d * span * 0.1f), (int)(y - ry * 1.85f),
           (int)(x + d * span * 0.34f), (int)(y - ry * 0.62f), cSharkBody);
  sceneTri((int)(x + d * span * 0.02f), (int)(y + ry * 0.5f),
           (int)(x - d * span * 0.3f), (int)(y + ry * 1.45f),
           (int)(x + d * span * 0.3f), (int)(y + ry * 0.55f), cSharkBody);

  ellipseFill(x, y, span * 0.88f, ry, cSharkBody);
  ellipseFill(x + d * span * 0.06f, y + ry * 0.42f, span * 0.6f, ry * 0.38f, cSharkBump);
  sceneLine((int)(x - d * span * 0.5f), (int)(y - ry * 0.8f),
            (int)(x + d * span * 0.55f), (int)(y - ry * 0.6f), cSharkBump);

  static const float spots[8][2] = {
    {-0.5f, -0.15f}, {-0.32f, 0.28f}, {-0.12f, -0.36f}, {0.1f, 0.08f},
    {0.26f, -0.2f}, {0.42f, 0.3f}, {-0.62f, 0.1f}, {0.02f, 0.4f},
  };
  for (int i = 0; i < 8; i++) {
    scenePixel((int)(x + spots[i][0] * span), (int)(y + spots[i][1] * ry), cSharkSpot);
  }
  scenePixel((int)(x + d * span * 0.8f), (int)(y - ry * 0.18f), cInk);
}

/* ------------------------------ 水母 ------------------------------ */

static void drawEye(float x, float y, float s) {
  int r = (int)(s * 0.32f + 0.5f);
  if (r < 1) r = 1;
  sceneCircle((int)x, (int)y, r, sceneRGB(250, 252, 255));
  sceneCircle((int)x, (int)y, (r >= 3) ? 2 : 1, cInk);
  scenePixel((int)x + 1, (int)y - 1, cWhite);
}

static void drawJelly(uint32_t now, float k) {
  float t = now * 0.001f;
  float spd = app.speed;
  for (int i = 0; i < jellyCount; i++) {
    Jelly &j = jellies[i];
    j.y -= 5.5f * spd * k;
    j.x += sinf(t * 0.5f + j.phase) * 0.12f;
    if (j.y < 44) {
      j.y = 286;
      j.x = frnd(30, 290);
      j.r = (uint8_t)frnd(8, 12.99f);
    }
    float R = j.r;
    float pulse = 0.92f + 0.08f * sinf(t * 2.1f + j.phase);
    float x = j.x;
    float y = j.y;
    uint16_t bg = waterAt(y);

    // 呼吸光晕：比水体更亮的同心椭圆
    ellipseFill(x, y, R * 2.2f, R * 1.3f, sceneMix(bg, cAccent, 0.1f));
    ellipseFill(x, y, R * 1.55f, R * 0.95f, sceneMix(bg, cAccent, 0.2f));

    // 触须
    for (int kk = 0; kk < 4; kk++) {
      float px = x - R * 0.6f + kk * R * 0.4f;
      float py = y + 1;
      for (int s = 1; s <= 7; s++) {
        float nx = px + sinf(t * 2.2f + j.phase + kk * 1.4f + s * 0.9f) * 1.1f;
        float ny = py + 4 + s * 0.5f;
        sceneLine((int)px, (int)py, (int)nx, (int)ny,
                  sceneMix(bg, cAccent, 0.55f - s * 0.05f));
        px = nx;
        py = ny;
      }
    }

    // 伞盖（只填充上半椭圆，逐行画）
    float ry = R * 0.92f;
    for (int dy = -(int)ry; dy <= 0; dy++) {
      float q = (float)dy / ry;
      float hw = R * pulse * sqrtf(fmaxf(0.0f, 1.0f - q * q));
      if (hw > 0.4f) {
        sceneRect((int)(x - hw), (int)(y + dy), (int)(hw * 2), 1, sceneMix(cAccent, cWhite, 0.45f));
      }
    }
    // 内芯与伞沿高光
    ellipseFill(x, y - ry * 0.45f, R * 0.46f * pulse, ry * 0.45f, sceneMix(cAccent, cWhite, 0.8f));
    sceneRect((int)(x - R * pulse), (int)y, (int)(R * 2 * pulse), 1, sceneMix(cAccent, cWhite, 0.3f));
  }
}

/* ------------------------------- 鱼 ------------------------------- */

static void drawClown(float x, float y, float d, float s, float wag) {
  float rx = s * 1.58f;
  float ry = s * 1.04f;
  uint16_t c1 = cFish[0], c2 = cFishFin[0], belly = cFishBelly[0], outline = cFishOutline[0];

  finTri(x - d * rx * 0.72f, y - s * 0.42f, x - d * (rx + s * 1.5f), y - s * 1.05f + wag,
         x - d * (rx + s * 1.5f), y + s * 1.05f + wag, c1, outline);
  finTri(x - d * rx * 0.72f, y + s * 0.42f, x - d * (rx + s * 1.5f), y + s * 1.05f + wag,
         x - d * rx * 0.72f, y, c1, outline);
  finTri(x - d * s * 0.55f, y - ry * 0.7f, x + d * s * 0.2f, y - ry * 1.62f,
         x + d * s * 0.72f, y - ry * 0.55f, c2, outline);

  ellipseFill(x, y, rx + 1.4f, ry + 1.4f, outline);
  ellipseFill(x, y, rx, ry, c1);
  ellipseFill(x + d * 1.2f, y + ry * 0.38f, rx * 0.66f, ry * 0.46f, belly);

  static const float bands[2] = {-0.42f, 0.62f};
  for (int i = 0; i < 2; i++) {
    float bx = bands[i];
    ellipseFill(x + d * s * bx - 1.6f, y, s * 0.3f, ry * 0.96f, outline);
    ellipseFill(x + d * s * bx + 1.6f, y, s * 0.18f, ry * 0.99f, outline);
    ellipseFill(x + d * s * bx, y, s * 0.24f, ry * 0.93f, cBand);
  }
  ellipseFill(x - d * s * 0.08f, y + ry * 0.16f, s * 0.46f, s * 0.27f, c2);
  drawEye(x + d * rx * 0.6f, y - ry * 0.22f, s);
  scenePixel((int)(x + d * (rx - 1)), (int)(y + ry * 0.24f), outline);
}

static void drawTang(float x, float y, float d, float s, float wag) {
  float rx = s * 1.5f;
  float ry = s;
  uint16_t c1 = cFish[1], belly = cFishBelly[1], outline = cFishOutline[1];

  finTri(x - d * rx * 0.72f, y - s * 0.42f, x - d * (rx + s * 1.2f), y - s * 0.95f + wag,
         x - d * (rx + s * 1.2f), y + s * 0.95f + wag, cYellow, outline);
  finTri(x - d * rx * 0.72f, y + s * 0.42f, x - d * (rx + s * 1.2f), y + s * 0.95f + wag,
         x - d * rx * 0.72f, y, cYellow, outline);
  finTri(x - d * rx * 0.35f, y - ry * 0.78f, x + d * rx * 0.3f, y - ry * 1.4f,
         x + d * rx * 0.75f, y - ry * 0.5f, c1, outline);

  ellipseFill(x, y, rx + 1.4f, ry + 1.4f, outline);
  ellipseFill(x, y, rx, ry, c1);
  ellipseFill(x + d * 1.4f, y + ry * 0.32f, rx * 0.66f, ry * 0.48f, belly);

  uint16_t mark = sceneMix(c1, cInk, 0.8f);
  sceneLine((int)(x + d * s * 0.02f), (int)(y - ry * 0.72f),
            (int)(x + d * s * 0.4f), (int)(y - ry * 0.18f), mark);
  sceneLine((int)(x + d * s * 0.02f) + 1, (int)(y - ry * 0.72f),
            (int)(x + d * s * 0.4f) + 1, (int)(y - ry * 0.18f), mark);
  sceneLine((int)(x + d * s * 0.4f), (int)(y - ry * 0.18f),
            (int)(x + d * s * 0.82f), (int)(y - ry * 0.04f), mark);
  sceneLine((int)(x + d * s * 0.4f) + 1, (int)(y - ry * 0.18f),
            (int)(x + d * s * 0.82f) + 1, (int)(y - ry * 0.04f), mark);

  ellipseFill(x - d * s * 0.1f, y + ry * 0.2f, s * 0.44f, s * 0.26f, cYellow);
  drawEye(x + d * rx * 0.58f, y - ry * 0.3f, s);
}

static void drawTetra(float x, float y, float d, float s, float wag) {
  float rx = s * 2.4f;
  float ry = s * 0.8f;
  uint16_t c1 = cFish[2], c2 = cFishFin[2], outline = cFishOutline[2];

  finTri(x - d * rx * 0.68f, y - s * 0.3f, x - d * (rx + s * 1.0f), y - s * 0.5f + wag,
         x - d * (rx + s * 1.0f), y + s * 0.5f + wag, c2, outline);
  ellipseFill(x, y, rx + 1, ry + 1, outline);
  ellipseFill(x, y, rx, ry, c1);
  ellipseFill(x + d * s * 0.35f, y - ry * 0.06f, rx * 0.72f, s * 0.34f, cTetraStripe);
  ellipseFill(x - d * s * 0.95f, y + ry * 0.36f, s * 0.66f, s * 0.34f, cTetraRed);
  drawEye(x + d * rx * 0.52f, y - ry * 0.18f, s * 1.2f);
}

static void drawAngel(float x, float y, float d, float s, float wag) {
  float rx = s * 0.72f;
  float ry = s * 1.4f;
  uint16_t c1 = cFish[3], c2 = cFishFin[3], belly = cFishBelly[3], outline = cFishOutline[3];

  finTri(x + d * rx * 0.7f, y - ry * 0.45f, x - d * rx * 0.25f, y - ry * 2.0f,
         x - d * rx * 1.5f, y - ry * 0.75f, c2, outline);
  finTri(x + d * rx * 0.7f, y + ry * 0.45f, x - d * rx * 0.25f, y + ry * 2.0f,
         x - d * rx * 1.5f, y + ry * 0.75f, c2, outline);
  finTri(x - d * rx * 0.7f, y, x - d * (rx + s * 0.85f), y - s * 0.7f + wag,
         x - d * (rx + s * 0.85f), y + s * 0.7f + wag, c2, outline);

  ellipseFill(x, y, rx + 1.2f, ry + 1.2f, outline);
  ellipseFill(x, y, rx, ry, c1);
  ellipseFill(x + d * 1, y + ry * 0.1f, rx * 0.56f, ry * 0.62f, belly);
  ellipseFill(x - d * s * 0.34f, y, s * 0.14f, ry * 0.86f, sceneMix(c1, cInk, 0.7f));
  ellipseFill(x + d * s * 0.34f, y, s * 0.14f, ry * 0.86f, sceneMix(c1, cInk, 0.7f));
  sceneTri((int)(x + d * rx * 0.6f), (int)(y - 1.6f), (int)(x + d * (rx + 3.2f)), (int)y,
           (int)(x + d * rx * 0.6f), (int)(y + 1.6f), c1);
  drawEye(x + d * rx * 0.34f, y - ry * 0.24f, s * 0.9f);
}

static void drawFish(uint32_t now, float k) {
  float t = now * 0.001f;
  float spd = app.speed;
  for (int i = 0; i < fishCount; i++) {
    Fish &f = fishes[i];
    f.x += f.dir * f.vx * spd * k;
    if (f.dir > 0 && f.x > SCR_W + 26) f.x = -26;
    else if (f.dir < 0 && f.x < -26) f.x = SCR_W + 26;

    float x = f.x;
    float y = f.baseY + sinf(t * 0.9f + f.phase) * 3.5f + sinf(t * 0.37f + f.phase * 1.7f) * 2.0f;
    float d = f.dir;
    float s = f.size;
    float wag = sinf(t * (6.5f + s * 0.4f) + f.phase) * (s * 0.4f);

    switch (f.species) {
      case 0: drawClown(x, y, d, s, wag); break;
      case 1: drawTang(x, y, d, s, wag); break;
      case 2: drawTetra(x, y, d, s, wag); break;
      default: drawAngel(x, y, d, s, wag); break;
    }
  }
}

/* ---------------------------- 气泡 / 微粒 ---------------------------- */

static void drawBubbles(float k) {
  float spd = app.speed;
  for (int i = 0; i < bubbleCount; i++) {
    Bubble &b = bubbles[i];
    b.y -= b.v * spd * k;
    b.x += sinf(b.y * 0.05f + b.phase) * 0.5f;
    if (b.y < 24) {
      bool vent = b.ventX > 0;
      b.y = vent ? b.ventY - frnd(0, 12) : 288;
      b.x = vent ? b.ventX + frnd(-8, 8) : frnd(16, SCR_W - 16);
      b.r = (uint8_t)frnd(1, 3.0f);
      b.v = frnd(9, 22);
    }
    sceneRing((int)b.x, (int)b.y, b.r, sceneMix(waterAt(b.y), cBubble, 0.62f));
    if (b.r > 1) scenePixel((int)b.x - 1, (int)b.y - 1, sceneMix(cBubble, cWhite, 0.7f));
  }
}

static void drawDust(uint32_t now, float k) {
  // 帧缓冲模式下浮游微粒保持静止，减少每帧变化的行数
  (void)now; (void)k;
  for (int i = 0; i < dustCount; i++) {
    Dust &d = dust[i];
    scenePixel((int)d.x, (int)d.y, sceneMix(waterAt(d.y), cFg, 0.38f));
  }
}

/* ------------------------------- 入口 ------------------------------- */

void enterAquarium() {
  if (!gSceneReady) {
    initPalette();
    initWater();
    gSceneReady = true;
  }
  // 主 / 辅色跟随网页参数（水母、浮游微粒）
  cAccent = app.accent;
  cFg = app.fg;

  fishCount = (uint8_t)constrain((int)app.fish, 2, MAX_FISH);
  plantCount = (uint8_t)constrain((int)app.plants, 2, MAX_PLANTS);
  bubbleCount = MAX_BUBBLES;
  dustCount = MAX_DUST;
  jellyCount = MAX_JELLY;

  static const uint8_t species[10] = {0, 1, 2, 3, 2, 0, 2, 1, 2, 3};
  static const uint8_t lanes[5] = {86, 122, 158, 194, 228};
  int lane = 0;
  int tetra = 0;
  for (int i = 0; i < fishCount; i++) {
    Fish &f = fishes[i];
    uint8_t sp = species[i % 10];
    bool isTetra = (sp == 2);
    float size = isTetra ? frnd(4.4f, 5.2f) : (sp == 3 ? frnd(9.5f, 11) : frnd(8.5f, 10.5f));
    f.species = sp;
    f.size = (uint8_t)(size + 0.5f);
    f.x = isTetra ? -24.0f + tetra * 30.0f : frnd(24, SCR_W - 24);
    f.baseY = isTetra ? 148.0f + tetra * 9.0f : lanes[lane++ % 5] + frnd(-7, 7);
    f.dir = isTetra ? 1 : ((sceneRnd32() & 1) ? 1 : -1);
    f.phase = frnd(0, TAU_F);
    f.vx = (7.5f + (17.0f - size) * 1.5f) * (isTetra ? 1.15f : 1.0f);
    if (isTetra) tetra++;
  }

  // 海草位置：随机分布但保持最小间距，避免排成整齐的一排
  float xs[MAX_PLANTS];
  for (int i = 0; i < plantCount; i++) {
    float x = frnd(20, SCR_W - 20);
    for (int tries = 0; tries < 24; tries++) {
      bool clash = false;
      for (int j = 0; j < i; j++) {
        if (fabsf(xs[j] - x) < 26) { clash = true; break; }
      }
      if (!clash) break;
      x = frnd(20, SCR_W - 20);
    }
    xs[i] = x;
  }
  for (int i = 0; i < plantCount; i++) {
    for (int j = i + 1; j < plantCount; j++) {
      if (xs[j] < xs[i]) { float tmp = xs[i]; xs[i] = xs[j]; xs[j] = tmp; }
    }
    Plant &pl = plants[i];
    pl.x = xs[i];
    pl.h = (uint8_t)frnd(58, 118);
    pl.blades = (uint8_t)(3 + ((sceneRnd32() & 1) ? 1 : 0));
    pl.phase = frnd(0, TAU_F);
    pl.tint = (i % 3 == 1) ? 1 : 0;
  }

  for (int i = 0; i < bubbleCount; i++) {
    Bubble &b = bubbles[i];
    bool hasVent = (i >= 8);
    b.ventX = hasVent ? (int16_t)((i % 2 == 0) ? 284 : 38) : 0;
    b.ventY = hasVent ? (int16_t)((i % 2 == 0) ? 292 : 296) : 0;
    b.x = hasVent ? b.ventX + frnd(-6, 6) : frnd(14, SCR_W - 14);
    b.y = hasVent ? frnd(250, 288) : frnd(30, 286);
    b.r = (uint8_t)frnd(1, 3.0f);
    b.v = frnd(9, 22);
    b.phase = frnd(0, TAU_F);
  }

  for (int i = 0; i < dustCount; i++) {
    Dust &d = dust[i];
    d.x = frnd(0, SCR_W);
    d.y = frnd(44, 286);
    d.vx = frnd(-3, 3);
    d.vy = frnd(1.2f, 4);
    d.phase = frnd(0, TAU_F);
  }

  for (int i = 0; i < jellyCount; i++) {
    Jelly &j = jellies[i];
    j.x = frnd(50, 270);
    j.y = frnd(70, 220);
    j.r = (uint8_t)frnd(8, 12.99f);
    j.phase = frnd(0, TAU_F);
  }

  shark.active = false;
  shark.x = 0;
  shark.y = 130;
  shark.dir = -1;
  shark.next = 8;
  shark.phase = 0;
}

void renderAquarium(uint32_t now, uint32_t dt) {
  float k = (float)dt / 1000.0f;
  if (k > 0.06f) k = 0.06f;

  drawWater(now);
  drawShark(now, k);
  drawReef(now);
  drawKelp(now);
  drawBubbles(k);
  drawDust(now, k);
  drawJelly(now, k);
  drawFish(now, k);
}
