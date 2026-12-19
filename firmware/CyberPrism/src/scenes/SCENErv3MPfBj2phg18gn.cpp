/**
 * @scene-id: snow
 * @scene-uid: SCENErv3MPfBj2phg18gn
 */
#define SCENE_UID "SCENErv3MPfBj2phg18gn"

/**
 * 场景：冬雪 · Silent Pines
 *
 * 雪山、松林、月光下的雪坡，远处一间亮着暖窗的小木屋，雪片分三层飘落。
 * 冷蓝夜色 + 一扇暖窗，构图安静。雪落到地面会慢慢积厚，也可以开启「积满自动清除」。
 *
 * 渲染策略：整帧重画。S3（USE_FRAMEBUFFER）下画面先进 PSRAM 帧缓冲，
 * 只把变化的瓦片推给屏幕，静态背景不会重复占用 SPI 带宽。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define MAX_SNOWFLAKES 140
#define MAX_STARS      110
#define GROUND_MAX_PX   34
#define TAU_F          6.2831853f

/* ------------------------------ 场景数据 ------------------------------ */

struct SnowFlake {
  float x, y;
  float z;       // 0 远 → 1 近
  float phase;
  uint8_t base;  // 基础尺寸 1..3
};

struct Star {
  uint8_t x, y;
  uint8_t b;     // 亮度 0..100
  uint8_t s;     // 1 普通 / 2 亮星
};

struct Pine {
  int16_t x;
  uint8_t h;
  uint8_t tone;  // 0 远景 / 1 中景 / 2 前景
};

static SnowFlake flakes[MAX_SNOWFLAKES];
static uint8_t   gFlakeCount = 80;

static uint8_t accum[SCR_W];       // 每列积雪像素
static uint8_t gMaxAccum = 19;     // 当前积雪厚度上限（像素）
static uint8_t gPrevAccum = 255;

static Star stars[MAX_STARS];
static uint8_t gStarCount = 46;

#if USE_FRAMEBUFFER
#include <string.h>
#define SNOW_CACHE_ROWS 258
struct SnowBox {
  int16_t x;
  int16_t y;
};
static uint16_t *sCache = nullptr;
static int sCacheW = 0;
static int sCacheRows = 0;
static bool sCacheValid = false;
static uint16_t sCacheBg = 0, sCacheFg = 0, sCacheAccent = 0;
static uint8_t sCacheBrightness = 0, sCacheStars = 0, sCacheAccum = 0;
static SnowBox sOldBoxes[MAX_SNOWFLAKES];
static uint8_t sOldCount = 0;

static void snowCacheRestore(int lx, int ly, int lw, int lh) {
  if (!sCacheValid || !sCache || !gfxSprite) return;
  uint16_t *fb = (uint16_t *)gfxSprite->getPointer();
  if (!fb) return;
#if MIRROR_X
  lx = SCR_W - lx - lw;
#endif
  const int tw = gfxSprite->width();
  const int th = gfxSprite->height();
  int x0 = (int)((long)lx * tw / SCR_W);
  int x1 = (int)((long)(lx + lw) * tw / SCR_W);
  int y0 = (int)((long)ly * th / SCR_H);
  int y1 = (int)((long)(ly + lh) * th / SCR_H);
  if (x0 < 0) x0 = 0;
  if (x1 > tw) x1 = tw;
  if (y0 < 0) y0 = 0;
  if (y1 > sCacheRows) y1 = sCacheRows;
  if (x1 <= x0 || y1 <= y0) return;
  const size_t bytes = (size_t)(x1 - x0) * 2;
  for (int y = y0; y < y1; y++) {
    memcpy(fb + (uint32_t)y * tw + x0,
           sCache + (uint32_t)y * tw + x0, bytes);
  }
}

static void snowCacheInvalidate() {
  sCacheValid = false;
  sOldCount = 0;
}
#endif

/* 远山 / 近山：用三角形拼山脊，再给山尖加雪 */
static const int16_t peaksFar[][2] = {
  {-14, 210}, {34, 168}, {82, 202}, {134, 160},
  {182, 198}, {232, 170}, {282, 201}, {330, 176},
};
static const int16_t peaksNear[][2] = {
  {-18, 238}, {26, 218}, {70, 240}, {114, 221},
  {162, 242}, {208, 223}, {254, 243}, {300, 227}, {338, 241},
};

/* 松树：x / 高度 / 层次 */
static const Pine pines[] = {
  {10, 34, 0}, {38, 30, 0}, {118, 38, 0}, {146, 32, 0}, {176, 37, 0},
  {206, 31, 0}, {236, 38, 0}, {266, 33, 0}, {296, 35, 0}, {318, 29, 0},
  {126, 58, 1}, {156, 50, 1}, {190, 62, 1}, {222, 54, 1}, {252, 66, 1}, {282, 58, 1},
  {26, 112, 2}, {298, 96, 2}, {14, 66, 2}, {314, 74, 2},
};
static const int pineCount = (int)(sizeof(pines) / sizeof(pines[0]));

/* 雪坡上的闪光点：x / 距雪面偏移 / 相位（0..6） */
static const int16_t sparks[][3] = {
  {24, 8, 0}, {64, 3, 2}, {118, 12, 4}, {186, 6, 1},
  {236, 14, 3}, {286, 5, 5}, {152, 18, 1},
};
static const int sparkCount = (int)(sizeof(sparks) / sizeof(sparks[0]));

#define CABIN_X 78
#define CABIN_W 34
#define CABIN_H 20

/* ------------------------------ 颜色工具 ------------------------------ */

static uint16_t skyAt(int y) {
  static const int16_t ys[4] = {0, 110, 205, 320};
  static const uint8_t stops[4][3] = {
    {3, 6, 13}, {7, 20, 34}, {11, 32, 49}, {8, 19, 30},
  };
  if (y < 0) y = 0;
  if (y > SCR_H - 1) y = SCR_H - 1;
  for (int i = 1; i < 4; i++) {
    if (y <= ys[i]) {
      float t = (float)(y - ys[i - 1]) / (float)(ys[i] - ys[i - 1]);
      return sceneMix(sceneRGB(stops[i - 1][0], stops[i - 1][1], stops[i - 1][2]),
                      sceneRGB(stops[i][0], stops[i][1], stops[i][2]), t);
    }
  }
  return sceneRGB(8, 19, 30);
}


/* ------------------------------ 地形 ------------------------------ */

static int baseGround(int x) {
  return 236 + (int)(sinf(x * 0.017f + 0.9f) * 16.0f)
             + (int)(sinf(x * 0.043f + 2.0f) * 6.0f);
}

static int groundTop(int x) {
  if (x < 0) x = 0;
  if (x >= SCR_W) x = SCR_W - 1;
  int t = baseGround(x) - accum[x];
  if (t < 150) t = 150;
  if (t > SCR_H - 6) t = SCR_H - 6;
  return t;
}

/* ------------------------------ 初始化 ------------------------------ */

static void respawnFlake(SnowFlake &f, bool topOnly) {
  f.x = (float)sceneRndi(0, SCR_W - 1);
  f.y = topOnly ? -(float)sceneRndi(0, 14) : (float)sceneRndi(-8, (int)(SCR_H * 0.7f));
  f.z = 0.1f + sceneRndf() * 0.52f;
  f.phase = sceneRndf() * TAU_F;
  f.base = (uint8_t)sceneRndi(1, 3);
}

static void rebuildFlakes(int count) {
  if (count < 20) count = 20;
  if (count > MAX_SNOWFLAKES) count = MAX_SNOWFLAKES;
  gFlakeCount = (uint8_t)count;
  for (int i = 0; i < gFlakeCount; i++) respawnFlake(flakes[i], false);
}

static void rebuildStars(int count) {
  if (count < 20) count = 20;
  if (count > MAX_STARS) count = MAX_STARS;
  gStarCount = (uint8_t)count;
  int i = 0;
  while (i < gStarCount) {
    int x = sceneRndi(4, SCR_W - 4);
    int y = sceneRndi(6, 176);
    int dx = x - 250;
    int dy = y - 52;
    if (dx * dx + dy * dy < 42 * 42) continue;
    stars[i].x = (uint8_t)x;
    stars[i].y = (uint8_t)y;
    stars[i].b = (uint8_t)sceneRndi(18, 85);
    stars[i].s = sceneRndi(0, 9) > 8 ? 2 : 1;
    i++;
  }
}

void enterSnow() {
  memset(accum, 0, sizeof(accum));
  gPrevAccum = app.snowAccum;
  gMaxAccum = (uint8_t)((uint32_t)app.snowAccum * GROUND_MAX_PX / 100);
  rebuildStars(app.stars);
  rebuildFlakes(app.snowflakes);
#if USE_FRAMEBUFFER
  snowCacheInvalidate();
#endif
  sceneClear(sceneRGB(3, 6, 13));
}

/* ------------------------------ 背景绘制 ------------------------------ */

static void drawSky() {
  const int band = 8;
  for (int y = 0; y < SCR_H; y += band) {
    sceneRect(0, y, SCR_W, band, skyAt(y + band / 2));
  }
}

static void drawStars() {
  for (int i = 0; i < gStarCount; i++) {
    const Star &s = stars[i];
    uint16_t base = skyAt(s.y);
    uint16_t c = sceneMix(base, sceneRGB(236, 246, 255), (0.25f + s.b / 100.0f * 0.7f));
    scenePixel(s.x, s.y, c);
    if (s.s > 1) {
      scenePixel(s.x - 1, s.y, sceneMix(c, base, 0.45f));
      scenePixel(s.x + 1, s.y, sceneMix(c, base, 0.45f));
    }
  }
}

static void drawMoon() {
  uint16_t pale = sceneMix(sceneRGB(214, 230, 248), app.accent, 0.30f);
  uint16_t sky = skyAt(52);
  sceneCircle(250, 52, 32, sceneMix(sky, pale, 0.035f));
  sceneCircle(250, 52, 24, sceneMix(sky, pale, 0.06f));
  sceneCircle(250, 52, 17, sceneMix(sky, pale, 0.10f));
  sceneCircle(250, 52, 12, sceneMix(sky, pale, 0.34f));
  sceneCircle(250, 52, 10, sceneMix(pale, sceneRGB(255, 255, 255), 0.30f));
  sceneCircle(247, 54, 2, sceneMix(pale, sky, 0.22f));
  scenePixel(254, 49, sceneMix(pale, sky, 0.2f));
  scenePixel(252, 56, sceneMix(pale, sky, 0.16f));
}

static void drawRidge(const int16_t *peaks, int count, int baseY,
                      uint16_t col, uint16_t capCol, int capH) {
  for (int i = 0; i < count; i++) {
    int px = peaks[i * 2], py = peaks[i * 2 + 1];
    sceneTri(px - 40, baseY, px, py, px + 40, baseY, col);
  }
  for (int i = 0; i < count; i++) {
    int px = peaks[i * 2], py = peaks[i * 2 + 1];
    int hw = (int)(capH * 0.62f);
    uint16_t capHi = sceneMix(capCol, sceneRGB(255, 255, 255), 0.35f);
    sceneTri(px - hw, py + capH, px, py, px + hw, py + capH, capHi);
  }
}

static void drawMountains() {
  drawRidge(&peaksFar[0][0], (int)(sizeof(peaksFar) / sizeof(peaksFar[0])), 228,
            sceneRGB(26, 46, 68), sceneRGB(172, 199, 224), 15);
  drawRidge(&peaksNear[0][0], (int)(sizeof(peaksNear) / sizeof(peaksNear[0])), 252,
            sceneRGB(18, 36, 56), sceneRGB(206, 225, 242), 13);
}

/* ------------------------------ 松树 ------------------------------ */

struct PineColors {
  uint16_t trunk, needle, cap, lit;
};

static PineColors pineColors(uint8_t tone) {
  PineColors c;
  if (tone == 0) {
    c.trunk = sceneMix(sceneRGB(12, 26, 38), sceneRGB(26, 48, 64), 0.2f);
    c.needle = sceneMix(sceneRGB(10, 30, 42), sceneRGB(16, 46, 60), 0.35f);
    c.cap = sceneRGB(132, 162, 188);
    c.lit = sceneRGB(24, 58, 74);
  } else if (tone == 1) {
    c.trunk = sceneRGB(22, 18, 18);
    c.needle = sceneRGB(11, 38, 52);
    c.cap = sceneRGB(186, 210, 230);
    c.lit = sceneRGB(28, 66, 84);
  } else {
    c.trunk = sceneRGB(26, 20, 18);
    c.needle = sceneRGB(8, 30, 44);
    c.cap = sceneRGB(226, 240, 252);
    c.lit = sceneRGB(30, 74, 92);
  }
  c.cap = sceneMix(c.cap, app.fg, 0.18f);
  return c;
}

static void drawPine(int x, int h, uint8_t tone) {
  PineColors c = pineColors(tone);
  int baseY = baseGround(x) + 8;
  int trunkH = (int)(h * 0.16f);
  sceneRect(x - 1, baseY - trunkH, 2, trunkH + 3, c.trunk);

  const int tiers = (tone == 2) ? 3 : 2;
  for (int i = 0; i < tiers; i++) {
    int topY = baseY - h + (int)(i * h * 0.26f);
    int th = (int)(h * (0.44f - i * 0.06f));
    int tw = (int)(h * (0.31f - i * 0.055f));
    if (tw < 2) tw = 2;
    sceneTri(x, topY, x + tw, topY + th, x - tw, topY + th, c.needle);
    sceneTri(x, topY, x - (int)(tw * 0.62f), topY + (int)(th * 0.78f),
             x - (int)(tw * 0.18f), topY + th, c.lit);
    sceneTri(x, topY - 1, x + (int)(tw * 0.54f), topY + (int)(th * 0.40f),
             x - (int)(tw * 0.54f), topY + (int)(th * 0.40f), c.cap);
  }
}

static void drawPines() {
  for (int tone = 0; tone <= 2; tone++) {
    for (int i = 0; i < pineCount; i++) {
      if (pines[i].tone == tone) drawPine(pines[i].x, pines[i].h, tone);
    }
  }
  uint16_t shadow = sceneMix(sceneRGB(90, 118, 146), sceneRGB(36, 58, 82), 0.35f);
  sceneEllipse(26, groundTop(26) + 3, 22, 4, shadow);
  sceneEllipse(296, groundTop(296) + 3, 18, 4, shadow);
}

/* ------------------------------ 雪地 ------------------------------ */

static void drawGround() {
  uint16_t body = sceneRGB(236, 246, 254);
  uint16_t low = sceneRGB(208, 226, 242);
  uint16_t deep = sceneRGB(162, 189, 214);
  const int seam = 258;

  // 每 4 像素一列：从雪面填到纵深带起点
  for (int x = 0; x < SCR_W; x += 4) {
    int top = groundTop(x);
    for (int d = 1; d < 4 && x + d < SCR_W; d++) {
      int t2 = groundTop(x + d);
      if (t2 < top) top = t2;
    }
    float refl = 1.0f - fabsf((float)(x - 250)) / 34.0f;
    if (refl < 0) refl = 0;
    uint16_t c = sceneMix(body, sceneRGB(218, 235, 251), refl * 0.30f);
    int h = seam - top;
    if (h > 0) sceneRect(x, top, 4, h, c);
    sceneRect(x, top, 4, 1, sceneRGB(250, 253, 255));
    if (((x * 7 + 3) % 23) == 0 && top + 4 < seam) {
      scenePixel(x, top + 4, sceneMix(c, low, 0.55f));
    }
  }

  // 由近到远的纵深渐变（1px 行，避免一条生硬的分界）
  for (int y = seam; y < SCR_H; y++) {
    float k = (float)(y - seam) / (float)(SCR_H - seam);
    uint16_t c = (k < 0.55f)
                 ? sceneMix(body, low, k / 0.55f)
                 : sceneMix(low, deep, (k - 0.55f) / 0.45f);
    sceneRect(0, y, SCR_W, 1, c);
  }
}

/* ------------------------------ 林间小屋 ------------------------------ */

static void drawCabin(uint32_t now) {
  const int cx = CABIN_X;
  const int gy = groundTop(cx) + 1;
  const int bw = CABIN_W;
  const int bh = CABIN_H;
  const int bx = cx - bw / 2;

  sceneEllipse(cx, gy + 2, 28, 5, sceneMix(sceneRGB(120, 146, 172), sceneRGB(46, 70, 96), 0.45f));
  sceneRect(bx, gy - bh, bw, bh, sceneRGB(46, 34, 30));
  sceneRect(bx, gy - bh, 2, bh, sceneRGB(30, 22, 20));

  // 屋顶 + 积雪
  sceneTri(bx - 6, gy - bh + 1, cx, gy - bh - 16, bx + bw + 6, gy - bh + 1, sceneRGB(38, 32, 34));
  sceneTri(bx - 5, gy - bh, cx, gy - bh - 14, bx + bw + 5, gy - bh, sceneRGB(226, 240, 252));
  sceneTri(bx - 3, gy - bh - 1, cx, gy - bh - 12, bx + bw + 3, gy - bh - 1, sceneRGB(246, 251, 255));

  // 烟囱 + 炊烟
  sceneRect(bx + bw - 7, gy - bh - 22, 5, 10, sceneRGB(56, 42, 36));
  sceneRect(bx + bw - 8, gy - bh - 23, 7, 2, sceneRGB(232, 242, 252));
  for (int i = 0; i < 3; i++) {
    float ph = now * 0.0007f + i * 1.9f;
    int sx = bx + bw - 5 + (int)(sinf(ph) * 3.0f);
    int sy = gy - bh - 26 - i * 6;
    sceneCircle(sx, sy, (int)(2 + i * 0.7f),
                sceneMix(sceneRGB(150, 172, 196), sceneRGB(226, 238, 250), 0.15f + i * 0.12f));
  }

  // 暖窗
  sceneRect(cx - 10, gy - bh + 6, 9, 8, sceneRGB(72, 48, 32));
  sceneRect(cx - 9, gy - bh + 7, 7, 6, sceneRGB(255, 196, 108));
  sceneRect(cx - 7, gy - bh + 8, 3, 3, sceneRGB(255, 232, 170));
  sceneRect(cx - 9, gy - bh + 9, 1, 3, sceneRGB(180, 116, 56));
  // 门
  sceneRect(cx + 5, gy - bh + 9, 7, bh - 9, sceneRGB(52, 36, 30));
  // 窗口投在雪上的暖光
  sceneRect(cx - 15, gy, 30, 3, sceneMix(sceneRGB(232, 243, 252), sceneRGB(224, 170, 96), 0.32f));
  sceneRect(cx - 9, gy + 2, 18, 2, sceneMix(sceneRGB(232, 243, 252), sceneRGB(224, 170, 96), 0.18f));
}

/* ------------------------------ 积雪 ------------------------------ */

static void deposit(SnowFlake &f) {
  if (gMaxAccum == 0) return;
  int xi = (int)f.x;
  if (xi < 0) xi = 0;
  if (xi >= SCR_W) xi = SCR_W - 1;
  int rad = 2 + (f.base >> 1);
  int amt = 1 + f.base;
  for (int d = -rad; d <= rad; d++) {
    int idx = xi + d;
    if (idx < 0 || idx >= SCR_W) continue;
    float w = 1.0f - fabsf((float)d) / (rad + 0.7f);
    int add = (int)(amt * w);
    if (add < 1) add = 1;
    int nh = accum[idx] + add;
    if (nh > gMaxAccum) nh = gMaxAccum;
    accum[idx] = (uint8_t)nh;
  }
}

static uint32_t snowAverage() {
  uint32_t sum = 0;
  for (int x = 0; x < SCR_W; x++) sum += accum[x];
  return sum / SCR_W;
}

/* ------------------------------ 飘雪 ------------------------------ */

static void updateFlakes(uint32_t now, uint32_t dt) {
  float k = dt / 1000.0f;
  if (k > 0.06f) k = 0.06f;
  float t = now * 0.001f;
  float sp = app.speed;
  if (sp < 0.2f) sp = 0.2f;

  for (int i = 0; i < gFlakeCount; i++) {
    SnowFlake &f = flakes[i];
    float fall = (9.0f + 25.0f * f.z) * sp;
    f.y += fall * k;
    f.x += sinf(t * 1.1f + f.phase) * (6.0f + 15.0f * f.z) * sp * k;
    f.z += 0.05f * sp * k;

    if (f.z > 1.25f || f.x < -10 || f.x > SCR_W + 10) {
      respawnFlake(f, true);
      continue;
    }
    int gx = (int)f.x;
    if (gx < 0) gx = 0;
    if (gx >= SCR_W) gx = SCR_W - 1;
    if (f.y >= groundTop(gx)) {
      deposit(f);
      respawnFlake(f, true);
    }
  }
}

static void drawFlakes() {
  // 深度排序（插入排序，数量最大 140，开销很小）
  int order[MAX_SNOWFLAKES];
  for (int i = 0; i < gFlakeCount; i++) order[i] = i;
  for (int i = 1; i < gFlakeCount; i++) {
    int key = order[i];
    float kz = flakes[key].z;
    int j = i - 1;
    while (j >= 0 && flakes[order[j]].z > kz) {
      order[j + 1] = order[j];
      j--;
    }
    order[j + 1] = key;
  }

  for (int n = 0; n < gFlakeCount; n++) {
    SnowFlake &f = flakes[order[n]];
    int r = (int)(1.0f + f.z * 2.0f);
    if (r < 1) r = 1;
    if (r > 3) r = 3;
    int x = (int)f.x;
    int y = (int)f.y;
    uint16_t c = sceneMix(sceneRGB(128, 162, 194), sceneRGB(246, 252, 255), 0.32f + f.z * 0.68f);
    if (r <= 1) {
      scenePixel(x, y, c);
    } else if (r == 2) {
      sceneLine(x - 1, y, x + 1, y, c);
      sceneLine(x, y - 1, x, y + 1, c);
    } else {
      int arm = r + 1;
      sceneLine(x - arm, y, x + arm, y, c);
      sceneLine(x - (int)(arm * 0.7f), y - (int)(arm * 0.7f),
                x + (int)(arm * 0.7f), y + (int)(arm * 0.7f),
                sceneMix(c, sceneRGB(200, 226, 248), 0.35f));
      sceneLine(x - (int)(arm * 0.7f), y + (int)(arm * 0.7f),
                x + (int)(arm * 0.7f), y - (int)(arm * 0.7f),
                sceneMix(c, sceneRGB(200, 226, 248), 0.35f));
      scenePixel(x, y, sceneRGB(255, 255, 255));
      if (r >= 4) sceneLine(x - 1, y - arm - 1, x + 1, y - arm - 1,
                            sceneMix(c, sceneRGB(128, 162, 194), 0.4f));
    }
  }
#if USE_FRAMEBUFFER
  sOldCount = gFlakeCount;
  for (int i = 0; i < gFlakeCount; i++) {
    sOldBoxes[i].x = (int16_t)flakes[i].x;
    sOldBoxes[i].y = (int16_t)flakes[i].y;
  }
#endif
}

/* ------------------------------ 雪地闪光 ------------------------------ */

static void drawSparks(uint32_t now) {
  float t = now * 0.001f;
  for (int i = 0; i < sparkCount; i++) {
    int x = sparks[i][0];
    int y = groundTop(x) + sparks[i][1];
    if (y > SCR_H - 2) continue;
    float b = sinf(t * 2.2f + sparks[i][2]) * 0.5f + 0.5f;
    if (b < 0.25f) b = 0.25f;
    uint16_t c = sceneMix(sceneRGB(226, 240, 252), sceneRGB(255, 255, 255), b);
    scenePixel(x, y, c);
    if (b > 0.62f) {
      uint16_t dim = sceneMix(c, sceneRGB(226, 240, 252), 0.6f);
      scenePixel(x - 1, y, dim);
      scenePixel(x + 1, y, dim);
      scenePixel(x, y - 1, dim);
    }
  }
}

#if USE_FRAMEBUFFER
static bool snowCacheEnsure() {
  if (!gfxSprite) return false;
  uint16_t *fb = (uint16_t *)gfxSprite->getPointer();
  if (!fb) return false;
  const int tw = gfxSprite->width();
  const int th = gfxSprite->height();
  const int rows = (SNOW_CACHE_ROWS * th) / SCR_H;
  if (!sCache || sCacheW != tw || sCacheRows != rows) {
    if (sCache) free(sCache);
    sCache = (uint16_t *)ps_malloc((size_t)tw * rows * 2);
    sCacheW = sCache ? tw : 0;
    sCacheRows = sCache ? rows : 0;
    sCacheValid = false;
    sOldCount = 0;
  }
  if (!sCache) return false;
  const bool changed = !sCacheValid ||
                       sCacheBg != app.bg || sCacheFg != app.fg ||
                       sCacheAccent != app.accent || sCacheBrightness != app.brightness ||
                       sCacheStars != app.stars || sCacheAccum != app.snowAccum;
  if (changed) {
    drawSky();
    drawStars();
    drawMoon();
    drawMountains();
    drawPines();
    memcpy(sCache, fb, (size_t)tw * rows * 2);
    sCacheBg = app.bg;
    sCacheFg = app.fg;
    sCacheAccent = app.accent;
    sCacheBrightness = app.brightness;
    sCacheStars = app.stars;
    sCacheAccum = app.snowAccum;
    sCacheValid = true;
    sOldCount = 0;
  }
  return true;
}
#endif

/* Main loop. */
void renderSnow(uint32_t now, uint32_t dt) {
  if (app.snowflakes != gFlakeCount) rebuildFlakes(app.snowflakes);
  if (app.stars != gStarCount) rebuildStars(app.stars);
  if (app.snowAccum != gPrevAccum) {
    gPrevAccum = app.snowAccum;
    gMaxAccum = (uint8_t)((uint32_t)app.snowAccum * GROUND_MAX_PX / 100);
    memset(accum, 0, sizeof(accum));
  }

  updateFlakes(now, dt);

  if (app.snowClear && gMaxAccum > 0 && snowAverage() >= (uint32_t)(gMaxAccum * 85 / 100)) {
    memset(accum, 0, sizeof(accum));
  }

#if USE_FRAMEBUFFER
  if (snowCacheEnsure()) {
    // Restore only pixels occupied by the previous frame particles and cabin smoke.
    for (int i = 0; i < sOldCount; i++) {
      snowCacheRestore(sOldBoxes[i].x - 6, sOldBoxes[i].y - 6, 13, 13);
    }
    const int gy = groundTop(CABIN_X) + 1;
    snowCacheRestore(CABIN_X - 25, gy - CABIN_H - 45, 50, 55);
    drawGround();
    if (app.snowman) drawCabin(now);
    drawFlakes();
    drawSparks(now);
    return;
  }
#endif
  drawSky();
  drawStars();
  drawMoon();
  drawMountains();
  drawPines();
  drawGround();
  if (app.snowman) drawCabin(now);
  drawFlakes();
  drawSparks(now);
}
