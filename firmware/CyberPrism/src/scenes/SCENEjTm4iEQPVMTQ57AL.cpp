/**
 * @scene-id: starfield
 * @scene-uid: SCENEjTm4iEQPVMTQ57AL
 */
#define SCENE_UID "SCENEjTm4iEQPVMTQ57AL"

/**
 * 场景：曲速星场
 * 极坐标星点向外扩散成光迹
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define MAX_STARS 110

struct Star {
  float angle;
  float dist;
  float speed;
  uint8_t tint;
  int16_t px1, py1, px2, py2;
  bool drawn;
  bool hadPixel;
};

static Star stars[MAX_STARS];

void enterStars() {
  int n = constrain(app.stars, 30, MAX_STARS);
  for (int i = 0; i < MAX_STARS; i++) {
    stars[i].angle = sceneRndf() * 6.2831f;
    stars[i].dist  = i < n ? sceneRndf() : 0;
    stars[i].speed = 0.18f + sceneRndf() * 0.75f;
    stars[i].tint  = sceneRnd32() % 3;
    stars[i].drawn = false;
    stars[i].hadPixel = false;
  }
  sceneClear(sceneRGB(0, 0, 2));
}

void renderStars(uint32_t now, uint32_t dt) {
  // 不整屏清空：先擦掉上一帧每颗星的线段，再画新位置
  const uint16_t bg = sceneRGB(0, 0, 2);
  float k = dt / 1000.0f;
  int cx = SCR_W / 2, cy = SCR_H / 2;
  float maxR = (SCR_W < SCR_H ? SCR_W : SCR_H) * 0.73f;
  int n = constrain(app.stars, 30, MAX_STARS);

  for (int i = 0; i < n; i++) {
    Star &s = stars[i];
    if (s.drawn) {
      sceneLine(s.px1, s.py1, s.px2, s.py2, bg);
      if (s.hadPixel) scenePixel(s.px2, s.py2, bg);
      s.drawn = false;
      s.hadPixel = false;
    }
  }

  for (int i = 0; i < n; i++) {
    Star &s = stars[i];
    float prev = s.dist;
    s.dist += (0.08f + s.dist * 0.55f) * s.speed * app.speed * k;
    if (s.dist > 1.0f) {
      s.dist = 0.015f;
      s.angle = sceneRndf() * 6.2831f;
      s.speed = 0.18f + sceneRndf() * 0.75f;
      continue;
    }
    int x1 = cx + (int)(cosf(s.angle) * prev * maxR);
    int y1 = cy + (int)(sinf(s.angle) * prev * maxR);
    int x2 = cx + (int)(cosf(s.angle) * s.dist * maxR);
    int y2 = cy + (int)(sinf(s.angle) * s.dist * maxR);

    uint16_t c;
    if (s.tint == 0)      c = sceneMix(sceneRGB(120, 220, 255), sceneRGB(255, 255, 255), s.dist);
    else if (s.tint == 1) c = sceneMix(sceneRGB(30, 80, 140), sceneRGB(0, 220, 255), s.dist);
    else                  c = sceneMix(sceneRGB(100, 30, 120), sceneRGB(255, 60, 200), s.dist);

    if (s.dist < 0.06f) c = sceneRGB(255, 255, 255);
    sceneLine(x1, y1, x2, y2, c);
    s.px1 = x1; s.py1 = y1; s.px2 = x2; s.py2 = y2;
    s.drawn = true;
    if (s.dist > 0.55f) {
      scenePixel(x2, y2, sceneRGB(255, 255, 255));
      s.hadPixel = true;
    }
  }

  // 中心微光
  sceneCircle(cx, cy, 2, sceneRGB(60, 120, 140));
}
