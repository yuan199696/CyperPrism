/**
 * @scene-id: summer-beach
 * @scene-name: 盛夏海滩
 * @scene-category: 自然, 海滩
 * @scene-type: custom
 * @scene-uid: SCENE3W1IxR3yO3tf86O2
 *
 * 盛夏正午的海滩：高饱和蓝天、发白海平线、青绿色浅海、湿沙反光与细沙。
 * 螃蟹在海滩上横向移动，贝壳散布在潮线附近；每隔约 11.5 秒有一道潮水冲上沙滩，
 * 潮水覆盖期间螃蟹会明显加速。螃蟹数量读取 app.fish，贝壳数量读取 app.plants。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define SCENE_UID "SCENE3W1IxR3yO3tf86O2"
#define MAX_CRABS 10
#define MAX_SHELLS 8
#define HORIZON 118
#define SHORE 212
#define WAVE_PERIOD 11.5f
#define WASH_TIME 2.8f
#define TAU_F 6.28318530718f

struct Crab {
  float x;
  float y;
  float phase;
  float speed;
  int8_t dir;
  uint8_t size;
};

struct Shell {
  float x;
  float y;
  uint8_t type;
  uint8_t size;
  int8_t angle;
  uint8_t tint;
};

struct Speck {
  uint8_t x;
  uint8_t y;
  uint16_t color;
};

static Crab crabs[MAX_CRABS];
static Shell shells[MAX_SHELLS];
static Speck specks[120];
static uint16_t cSky[HORIZON + 1];
static uint16_t cSea[SHORE - HORIZON + 2];
static uint16_t cSand[SCR_H - SHORE + 2];

static uint16_t cSun, cCloud, cHaze, cFoam, cSandDark, cSandLight;
static uint16_t cCrab, cCrabLight, cCrabDark, cShellCream, cShellPink, cShellPeach, cShellBrown;
static uint16_t cShadow, cWet, cWetLight, cDry, cDryLight;

static inline float frnd(float lo, float hi) {
  return lo + sceneRndf() * (hi - lo);
}

static inline int clampInt(int value, int lo, int hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

static uint16_t sandColorAt(int y) {
  int index = y - SHORE;
  if (index < 0) index = 0;
  if (index >= (SCR_H - SHORE + 2)) index = SCR_H - SHORE + 1;
  return cSand[index];
}

static uint32_t sVisualStep = 0xFFFFFFFFu;
static uint32_t sVisualMs = 0;

void enterSceneSCENE3W1IxR3yO3tf86O2() {
  sVisualStep = 0xFFFFFFFFu;
  sVisualMs = 0;
  sceneSeedRandom();

  cSun = sceneRGB(255, 247, 204);
  cCloud = sceneRGB(255, 241, 218);
  cHaze = sceneRGB(252, 220, 174);
  cFoam = sceneRGB(247, 252, 242);
  cSandDark = sceneRGB(132, 103, 76);
  cSandLight = sceneRGB(242, 210, 160);
  cCrab = sceneRGB(220, 96, 53);
  cCrabLight = sceneRGB(246, 158, 98);
  cCrabDark = sceneRGB(144, 53, 34);
  cShellCream = sceneRGB(255, 235, 201);
  cShellPink = sceneRGB(239, 170, 164);
  cShellPeach = sceneRGB(247, 201, 155);
  cShellBrown = sceneRGB(173, 119, 83);
  cShadow = sceneRGB(102, 79, 59);
  cWet = sceneRGB(158, 128, 96);
  cWetLight = sceneRGB(193, 160, 118);
  cDry = sceneRGB(222, 185, 132);
  cDryLight = sceneRGB(241, 208, 156);

  const uint16_t skyTop = sceneRGB(67, 151, 211);
  const uint16_t skyMid = sceneRGB(139, 207, 234);
  const uint16_t skyHorizon = sceneRGB(247, 211, 159);
  for (int y = 0; y <= HORIZON; y += 1) {
    float t = (float)y / (float)HORIZON;
    if (t < 0.58f) cSky[y] = sceneMix(skyTop, skyMid, t / 0.58f);
    else cSky[y] = sceneMix(skyMid, skyHorizon, (t - 0.58f) / 0.42f);
  }

  const uint16_t seaFar = sceneRGB(27, 124, 158);
  const uint16_t seaMid = sceneRGB(56, 179, 185);
  const uint16_t seaNear = sceneRGB(125, 223, 207);
  for (int y = HORIZON; y <= SHORE; y += 1) {
    float t = (float)(y - HORIZON) / (float)(SHORE - HORIZON);
    if (t < 0.52f) cSea[y - HORIZON] = sceneMix(seaFar, seaMid, t / 0.52f);
    else cSea[y - HORIZON] = sceneMix(seaMid, seaNear, (t - 0.52f) / 0.48f);
  }

  for (int y = SHORE; y <= SCR_H; y += 1) {
    int index = y - SHORE;
    float t = (float)index / (float)(SCR_H - SHORE);
    if (t < 0.22f) cSand[index] = sceneMix(cWet, cWetLight, t / 0.22f);
    else if (t < 0.55f) cSand[index] = sceneMix(cWetLight, cDry, (t - 0.22f) / 0.33f);
    else cSand[index] = sceneMix(cDry, cDryLight, (t - 0.55f) / 0.45f);
  }

  for (int i = 0; i < MAX_CRABS; i += 1) {
    crabs[i].x = frnd(30.0f, 290.0f);
    crabs[i].y = frnd(246.0f, 302.0f);
    crabs[i].phase = frnd(0.0f, TAU_F);
    crabs[i].speed = frnd(7.0f, 16.0f);
    crabs[i].dir = sceneRndf() < 0.5f ? -1 : 1;
    crabs[i].size = (uint8_t)sceneRndi(6, 9);
  }

  for (int i = 0; i < MAX_SHELLS; i += 1) {
    shells[i].x = 24.0f + (i + 0.5f) * (272.0f / MAX_SHELLS) + frnd(-7.0f, 7.0f);
    shells[i].y = frnd(222.0f, 306.0f);
    shells[i].type = (uint8_t)sceneRndi(0, 2);
    shells[i].size = (uint8_t)sceneRndi(6, 10);
    shells[i].angle = (int8_t)sceneRndi(-35, 35);
    shells[i].tint = (uint8_t)sceneRndi(0, 2);
  }

  for (int i = 0; i < 120; i += 1) {
    specks[i].x = (uint8_t)sceneRndi(0, SCR_W - 1);
    specks[i].y = (uint8_t)sceneRndi(SHORE + 20, SCR_H - 1);
    specks[i].color = sceneRndf() < 0.5f ? cWetLight : cDryLight;
  }

  sceneClear(cSky[0]);
}

static void drawSky(float t) {
  for (int y = 0; y < HORIZON; y += 4) {
    sceneRect(0, y, SCR_W, 4, cSky[y]);
  }

  // 薄云：暖白色低对比，避免盖过太阳
  uint16_t cloudSoft = sceneMix(cSky[52], cCloud, 0.25f);
  uint16_t cloudBright = sceneMix(cSky[52], cCloud, 0.4f);
  sceneEllipse(62, 53, 30, 6, cloudSoft);
  sceneEllipse(75, 51, 19, 5, cloudBright);
  sceneEllipse(49, 55, 17, 4, cloudSoft);
  sceneEllipse(111, 73, 21, 4, sceneMix(cSky[73], cCloud, 0.28f));
  sceneEllipse(123, 71, 13, 3, sceneMix(cSky[71], cCloud, 0.18f));
  sceneEllipse(39, 93, 15, 3, sceneMix(cSky[93], cCloud, 0.2f));
  sceneEllipse(51, 91, 10, 2, sceneMix(cSky[91], cCloud, 0.14f));
  sceneEllipse(275, 92, 22, 3, sceneMix(cSky[92], cCloud, 0.22f));
  sceneEllipse(286, 90, 12, 3, sceneMix(cSky[90], cCloud, 0.16f));

  // 太阳光晕，分层用混色模拟半透明
  const int sunX = 249;
  const int sunY = 54;
  sceneCircle(sunX, sunY, 43, sceneMix(cSky[sunY], cSun, 0.13f));
  sceneCircle(sunX, sunY, 30, sceneMix(cSky[sunY], cSun, 0.23f));
  sceneCircle(sunX, sunY, 19, sceneMix(cSky[sunY], cSun, 0.46f));
  sceneCircle(sunX, sunY, 11, cSun);
  sceneCircle(sunX - 3, sunY - 3, 5, sceneMix(cSun, sceneRGB(255, 255, 238), 0.7f));

  // 地平线暖雾
  sceneRect(0, HORIZON - 3, SCR_W, 3, sceneMix(cSky[HORIZON - 2], cHaze, 0.35f));
  (void)t;
}

static void drawSea(float t) {
  for (int y = HORIZON; y < SHORE; y += 4) {
    sceneRect(0, y, SCR_W, 4, cSea[y - HORIZON]);
  }
  sceneRect(0, HORIZON, SCR_W, 1, sceneMix(cSea[0], cFoam, 0.28f));

  // 海面波纹：三层不同频率和速度
  for (int layer = 0; layer < 3; layer += 1) {
    int baseY = 130 + layer * 25;
    uint16_t waveColor = sceneMix(cSea[baseY - HORIZON], cFoam, 0.12f + layer * 0.055f);
    int lastX = 0;
    int lastY = baseY;
    for (int x = 0; x <= SCR_W; x += 4) {
      float yy = (float)baseY
        + sinf(x * 0.045f + t * (1.05f + layer * 0.3f) + layer * 1.7f) * (3.2f + layer * 1.2f)
        + sinf(x * 0.11f - t * 0.8f) * 0.9f;
      int iy = (int)yy;
      if (x > 0) sceneLine(lastX, lastY, x, iy, waveColor);
      lastX = x;
      lastY = iy;
    }
  }

  // 阳光在海面的碎金反射
  for (int i = 0; i < 7; i += 1) {
    int yy = 127 + i * 11;
    int xx = 247 + (int)(sinf(t * 1.6f + i * 1.3f) * (4.0f + i * 1.4f));
    uint16_t glint = sceneMix(cSea[yy - HORIZON], cSun, 0.55f - i * 0.035f);
    sceneLine(xx - 2, yy, xx + 2, yy, glint);
  }
}

static void drawSand(float t, float washK) {
  for (int y = SHORE; y < SCR_H; y += 4) {
    sceneRect(0, y, SCR_W, 4, sandColorAt(y));
  }

  // 潮线附近湿沙颜色更深
  for (int y = SHORE; y < SHORE + 24; y += 2) {
    sceneRect(0, y, SCR_W, 2, sceneMix(sandColorAt(y), cWet, 0.2f));
  }

  // 沙粒
  for (int i = 0; i < 120; i += 1) {
    int x = specks[i].x;
    int y = specks[i].y;
    if (x < 0 || x >= SCR_W || y < 0 || y >= SCR_H) continue;
    sceneRect(x, y, 1, 1, specks[i].color);
  }

  int shoreY = SHORE + (int)(sinf(t * 0.8f) * 2.4f);

  // 水面与湿沙交界的泡沫
  for (int pass = 0; pass < 2; pass += 1) {
    uint16_t foamColor = sceneMix(cWetLight, cFoam, pass ? 0.68f : 0.32f);
    int lastX = 0;
    int lastY = shoreY;
    for (int x = 0; x <= SCR_W; x += 5) {
      float yy = (float)shoreY
        + sinf(x * 0.075f + t * 2.1f) * 2.3f
        + sinf(x * 0.031f - t * 1.2f) * 1.4f
        + pass * 1.1f;
      int iy = (int)yy;
      if (x > 0) {
        sceneLine(lastX, lastY, x, iy, foamColor);
        sceneLine(lastX, lastY + 1, x, iy + 1, foamColor);
      }
      lastX = x;
      lastY = iy;
    }
  }

  // 潮水冲上沙滩：覆盖湿沙、留下泡沫边
  if (washK > 0.01f) {
    int top = shoreY - 9 - (int)(washK * 38.0f);
    int bottom = shoreY + 7;
    for (int y = top; y < bottom; y += 2) {
      int index = y - SHORE;
      if (index < 0) index = 0;
      if (index >= (SCR_H - SHORE + 2)) index = SCR_H - SHORE + 1;
      float depth = (bottom - y) / (float)(bottom - top + 1);
      uint16_t color = sceneMix(cSea[clampInt(y - HORIZON, 0, SHORE - HORIZON)], cFoam, 0.38f * washK + depth * 0.2f);
      sceneRect(0, y, SCR_W, 2, color);
    }

    int foamY = top;
    uint16_t foamColor = sceneMix(cFoam, cWetLight, 0.18f);
    int lastX = 0;
    int lastY = foamY;
    for (int x = 0; x <= SCR_W; x += 5) {
      float yy = (float)foamY + sinf(x * 0.055f + t * 2.4f) * 3.2f + sinf(x * 0.12f - t) * 1.2f;
      int iy = (int)yy;
      if (x > 0) {
        sceneLine(lastX, lastY, x, iy, foamColor);
        sceneLine(lastX, lastY + 1, x, iy + 1, foamColor);
      }
      lastX = x;
      lastY = iy;
    }

    for (int i = 0; i < 16; i += 1) {
      int bx = (int)(frnd(4.0f, SCR_W - 4.0f));
      int by = top + (int)(frnd(5.0f, (float)(bottom - top - 4)));
      sceneCircle(bx, by, 1 + (i % 2), sceneMix(cFoam, cWetLight, 0.25f));
    }

    // 湿沙反光
    for (int i = 0; i < 6; i += 1) {
      int yy = 218 + i * 5;
      int x0 = 10 + i * 9;
      int x1 = 80 + i * 21 + (int)(sinf(t + i) * 2.0f);
      sceneLine(x0, yy, x1, yy, sceneMix(sandColorAt(yy), cFoam, 0.11f));
    }
  }

  // 干燥区的细沙反光
  for (int i = 0; i < 5; i += 1) {
    int yy = 254 + i * 12;
    sceneLine(20 + i * 22, yy, 130 + i * 18, yy, sceneMix(cDry, cDryLight, 0.25f));
  }
}

static void drawShells() {
  int count = clampInt((int)app.plants, 0, MAX_SHELLS);
  for (int i = 0; i < count; i += 1) {
    Shell &shell = shells[i];
    int x = (int)shell.x;
    int y = (int)shell.y;
    int s = shell.size;
    uint16_t tint = shell.tint == 0 ? cShellCream : (shell.tint == 1 ? cShellPink : cShellPeach);

    sceneEllipse(x, y + s, s + 2, 2, sceneMix(sandColorAt(y + s), cSandDark, 0.22f));

    if (shell.type == 0) {
      // 扇贝：椭圆壳面 + 放射脊 + 铰合部
      sceneEllipse(x, y, s, (int)(s * 0.72f), tint);
      sceneRing(x, y, s, sceneMix(tint, cShellBrown, 0.55f));
      sceneTri(x, y - s, x - s, y + s / 2, x + s, y + s / 2, sceneMix(tint, cShellBrown, 0.12f));
      for (int k = -3; k <= 3; k += 1) {
        int bx = x + k * s / 4;
        sceneLine(x, y + s * 3 / 5, bx, y - s * 3 / 4, sceneMix(tint, cShellBrown, 0.58f));
      }
      sceneEllipse(x, y + s * 2 / 3, s / 4, s / 7, sceneMix(cShellCream, cFoam, 0.35f));
    } else if (shell.type == 1) {
      // 锥螺：三角壳身 + 环纹 + 白色壳口
      sceneTri(x, y - s, x - s * 3 / 4, y + s, x + s * 3 / 4, y + s, tint);
      sceneLine(x, y - s, x - s * 3 / 4, y + s, sceneMix(tint, cShellBrown, 0.55f));
      sceneLine(x, y - s, x + s * 3 / 4, y + s, sceneMix(tint, cShellBrown, 0.55f));
      for (int k = 0; k < 4; k += 1) {
        int yy = y - s * 2 / 3 + k * s / 3;
        sceneLine(x - s * 2 / 3 + k * 2, yy, x + s * 2 / 3 - k * 2, yy, sceneMix(tint, cShellBrown, 0.55f));
      }
      sceneEllipse(x, y + s * 2 / 3, s / 3, s / 6, sceneMix(cShellCream, cFoam, 0.32f));
    } else {
      // 螺旋贝壳：错位圆环叠成螺层
      sceneEllipse(x, y, s, (int)(s * 0.8f), sceneMix(tint, cShellBrown, 0.3f));
      sceneRing(x, y, s, sceneMix(tint, cShellBrown, 0.5f));
      for (int k = 1; k <= 4; k += 1) {
        int r = s * k / 5;
        sceneRing(x - s / 6 + k * 2, y + s / 8 - k, r, sceneMix(tint, cShellCream, 0.18f * k));
      }
      sceneCircle(x + s / 2, y - s / 2, s / 7, cShellCream);
    }

    // 贝壳上的高光
    sceneRect(x - 1, y - s / 2, 1, 3, sceneMix(tint, cFoam, 0.48f));
  }
}

static void drawCrab(const Crab &crab, float t) {
  int s = crab.size;
  int x = (int)crab.x;
  int y = (int)(crab.y + sinf(t * 1.8f + crab.phase) * 1.2f);
  int dir = crab.dir;

  sceneEllipse(x, y + s, s + 3, 3, sceneMix(sandColorAt(y + s), cShadow, 0.28f));

  // 四条腿，左右镜像；步行动作由相位驱动
  for (int side = -1; side <= 1; side += 2) {
    for (int k = 0; k < 4; k += 1) {
      float bend = sinf(t * 10.0f + crab.phase + k * 0.8f) * (k % 2 ? -1.4f : 1.4f);
      int x0 = x + side * s * 3 / 5;
      int y0 = y - s / 4 + k * s / 4;
      int x1 = x + side * (s + k / 2);
      int y1 = y + s / 3 + (int)bend;
      int x2 = x + side * (s * 2 / 3 + s + k / 3);
      int y2 = y + s / 2 - (int)(bend * 0.6f);
      sceneLine(x0, y0, x1, y1, cCrabDark);
      sceneLine(x0, y0 + 1, x1, y1 + 1, cCrabDark);
      sceneLine(x1, y1, x2, y2, cCrabDark);
      sceneLine(x1, y1 + 1, x2, y2 + 1, cCrabDark);
    }
  }

  // 前方蟹钳
  for (int side = -1; side <= 1; side += 2) {
    int cx = x + side * s * 2 / 3;
    int cy = y - s / 3 + side * s / 8;
    sceneEllipse(cx, cy, s / 3, s / 5, cCrab);
    sceneCircle(cx + side * s / 3, cy - s / 5, s / 5, cCrabLight);
    sceneLine(cx, cy, cx + side * s / 2, cy - s / 3, cCrabDark);
  }

  // 蟹壳
  sceneEllipse(x, y, s, (int)(s * 0.7f), cCrab);
  sceneEllipse(x - s / 4, y - s / 4, (int)(s * 0.55f), (int)(s * 0.28f), cCrabLight);
  sceneLine(x + dir * s / 3, y - s / 2, x + dir * s / 3, y + s / 2, sceneMix(cCrab, cCrabDark, 0.45f));

  // 眼柄和眼睛
  for (int side = -1; side <= 1; side += 2) {
    int ex = x + side * s / 3;
    int ey = y - s * 3 / 4;
    sceneLine(ex, y - s / 2, ex, ey - s / 6, cCrabDark);
    sceneCircle(ex, ey - s / 5, s / 7, cFoam);
    sceneCircle(ex, ey - s / 5, s / 14, cShadow);
  }

  // 嘴
  sceneLine(x - s / 5, y + s / 6, x, y + s / 3, cCrabDark);
  sceneLine(x, y + s / 3, x + s / 5, y + s / 6, cCrabDark);
}

void renderSceneSCENE3W1IxR3yO3tf86O2(uint32_t now, uint32_t dt) {
  // 屏幕帧缓冲刷新上限 20fps：避免高帧率下重复推屏造成快速闪烁
  uint32_t visualStep = now / 50u;
  if (visualStep == sVisualStep) return;
  uint32_t visualNow = visualStep * 50u;
  float visualDt = (sVisualMs == 0) ? 0.05f : (float)(visualNow - sVisualMs) / 1000.0f;
  sVisualStep = visualStep;
  sVisualMs = visualNow;
  float t = (visualNow / 1000.0f) * app.speed;
  float phase = fmodf(t + 4.0f, WAVE_PERIOD);
  float washK = phase < WASH_TIME ? (1.0f - phase / WASH_TIME) : 0.0f;
  float boost = 1.0f + 2.2f * washK;

  float dtSec = visualDt;
  if (dtSec < 0.001f) dtSec = 0.001f;
  if (dtSec > 0.1f) dtSec = 0.1f;

  int crabCount = clampInt((int)app.fish, 0, MAX_CRABS);
  for (int i = 0; i < crabCount; i += 1) {
    crabs[i].x += crabs[i].dir * crabs[i].speed * boost * dtSec * app.speed;
    if (crabs[i].x < 18.0f) {
      crabs[i].x = 18.0f;
      crabs[i].dir = 1;
    } else if (crabs[i].x > SCR_W - 18) {
      crabs[i].x = SCR_W - 18;
      crabs[i].dir = -1;
    }
  }

  drawSky(t);
  drawSea(t);
  drawSand(t, washK);
  drawShells();
  for (int i = 0; i < crabCount; i += 1) {
    drawCrab(crabs[i], t);
  }

  // 远处海面薄雾，最后盖一层极淡的暖色，避免画面过冷
  sceneRect(0, HORIZON - 2, SCR_W, 2, sceneMix(cHaze, cFoam, 0.18f));
}
