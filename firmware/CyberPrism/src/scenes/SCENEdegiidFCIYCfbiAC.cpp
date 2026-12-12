/**
 * @scene-id: rain
 * @scene-uid: SCENEdegiidFCIYCfbiAC
 */
#define SCENE_UID "SCENEdegiidFCIYCfbiAC"

/**
 * 场景：数据雨
 * 网格 + 下坠的数据块 + 偶发横向撕裂
 */

#include "../../scenes.h"
#include "scene_gfx.h"

#define RAIN_COLS 20

struct Drop {
  float y;
  float speed;
  uint8_t len;
};

static Drop drops[RAIN_COLS];
static int16_t gTearY = -1;

static void rainGrid() {
  uint16_t grid = sceneRGB(4, 20, 24);
  for (int x = 0; x < SCR_W; x += 32) sceneRect(x, 0, 1, SCR_H, grid);
  for (int y = 0; y < SCR_H; y += 32) sceneRect(0, y, SCR_W, 1, grid);
}

void enterRain() {
  for (int i = 0; i < RAIN_COLS; i++) {
    drops[i].y     = sceneRndi(-60, SCR_H);
    drops[i].speed = 45 + sceneRndf() * 110;
    drops[i].len   = sceneRndi(3, 11);
  }
  sceneClear(sceneRGB(0, 2, 4));
  gTearY = -1;
}

void renderRain(uint32_t now, uint32_t dt) {
  const uint16_t bg = sceneRGB(0, 2, 4);
  const int colW = SCR_W / RAIN_COLS;
  int blockW = colW - 2;
  if (blockW > 7) blockW = 7;
  if (blockW < 3) blockW = 3;

  // 擦掉上一帧的撕裂线
  if (gTearY >= 0) sceneRect(0, gTearY, SCR_W, 1, bg);

  // 只擦掉上一帧的数据块，再补回网格（不再整屏清空）
  for (int i = 0; i < RAIN_COLS; i++) {
    Drop &d = drops[i];
    int x = i * colW + (colW - blockW) / 2;
    for (int s = 0; s < d.len; s++) {
      int y = (int)d.y - s * 9;
      if (y < -8 || y > SCR_H) continue;
      sceneRect(x, y, blockW, 6, bg);
    }
  }
  rainGrid();

  float k = dt / 1000.0f;
  for (int i = 0; i < RAIN_COLS; i++) {
    Drop &d = drops[i];
    d.y += d.speed * k * app.speed;
    if (d.y - d.len * 9 > SCR_H) {
      d.y = -sceneRndi(0, 90);
      d.speed = 45 + sceneRndf() * 110;
      d.len = sceneRndi(3, 11);
    }
    int x = i * colW + (colW - blockW) / 2;
    for (int s = 0; s < d.len; s++) {
      int y = (int)d.y - s * 9;
      if (y < -8 || y > SCR_H) continue;
      uint16_t c;
      if (s == 0) c = sceneRGB(210, 255, 245);
      else if (s < 3) c = sceneRGB(40, 255, 210);
      else c = sceneMix(sceneRGB(0, 120, 100), sceneRGB(0, 45, 40), s / (float)d.len);
      sceneRect(x, y, blockW, 6, c);
    }
  }

  // 偶发横向撕裂
  gTearY = -1;
  if ((now / 90) % 37 == 0) {
    gTearY = sceneRndi(10, SCR_H - 10);
    sceneRect(0, gTearY, SCR_W, 1, sceneRGB(70, 255, 220));
  }
}
