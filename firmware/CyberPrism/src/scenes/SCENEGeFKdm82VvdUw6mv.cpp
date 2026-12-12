/**
 * @scene-id: clock
 * @scene-uid: SCENEGeFKdm82VvdUw6mv
 */
#define SCENE_UID "SCENEGeFKdm82VvdUw6mv"

/**
 * 场景：轨道时钟
 * NTP 校时 + 七段数字 + 秒进度条
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>
#include <time.h>

static bool gClockOk = false;

bool clockSynced() { return gClockOk; }

void enterClock() {
  sceneClear(sceneRGB(0, 2, 5));
}

static void segBar(int x, int y, int w, int h, bool on, uint16_t color, uint16_t off) {
  sceneRect(x, y, w, h, on ? color : off);
}

static void segDigit(int x, int y, int w, int h, int d, uint16_t color, uint16_t off) {
  //        a
  //      f   b
  //        g
  //      e   c
  //        d
  bool a = false, b = false, c = false, dd = false, e = false, f = false, g = false;
  switch (d) {
    case 0: a = b = c = dd = e = f = true; break;
    case 1: b = c = true; break;
    case 2: a = b = g = e = dd = true; break;
    case 3: a = b = g = c = dd = true; break;
    case 4: f = g = b = c = true; break;
    case 5: a = f = g = c = dd = true; break;
    case 6: a = f = g = e = c = dd = true; break;
    case 7: a = b = c = true; break;
    case 8: a = b = c = dd = e = f = g = true; break;
    case 9: a = b = c = dd = f = g = true; break;
  }
  int t = w / 5;
  if (t < 4) t = 4;
  int half = (h - 3 * t) / 2;   // 竖段长度，给中间的 g 段留出空间

  segBar(x + t, y, w - 2 * t, t, a, color, off);                          // a
  segBar(x + w - t, y + t, t, half, b, color, off);                       // b
  segBar(x + w - t, y + t + half + t, t, half, c, color, off);            // c
  segBar(x + t, y + h - t, w - 2 * t, t, dd, color, off);                 // d
  segBar(x, y + t + half + t, t, half, e, color, off);                    // e
  segBar(x, y + t, t, half, f, color, off);                               // f
  segBar(x + t, y + h / 2 - t / 2, w - 2 * t, t, g, color, off);          // g
}

void renderClock(uint32_t now) {
  // 不整屏清空：数码管每帧都会覆盖自身（含熄灭段），避免画面一闪一闪

  // 时间
  time_t raw = time(nullptr);
  struct tm lt;
  localtime_r(&raw, &lt);
  gClockOk = raw > 1600000000;

  int hh = gClockOk ? lt.tm_hour : 0;
  int mm = gClockOk ? lt.tm_min : 0;
  int ss = gClockOk ? lt.tm_sec : 0;

  float scale = (SCR_W < SCR_H ? SCR_W : SCR_H) / 320.0f;
  if (scale <= 0) scale = 1.0f;
  int w = (int)(56 * scale), h = (int)(100 * scale);
  if (w < 16) w = 16;
  if (h < 28) h = 28;
  int y = (SCR_H - h) / 2;
  int xs[4] = {
    (int)(21 * scale), (int)(87 * scale), (int)(187 * scale), (int)(253 * scale)
  };
  uint16_t off = sceneRGB(4, 14, 18);

  segDigit(xs[0], y, w, h, hh / 10, app.fg, off);
  segDigit(xs[1], y, w, h, hh % 10, app.fg, off);
  segDigit(xs[2], y, w, h, mm / 10, app.fg, off);
  segDigit(xs[3], y, w, h, mm % 10, app.fg, off);

  bool colonOn = (now / 500) % 2 == 0;
  uint16_t colonColor = colonOn ? app.accent : sceneRGB(6, 20, 24);
  int colonSize = (int)(10 * scale);
  if (colonSize < 5) colonSize = 5;
  sceneRect((int)(155 * scale), y + (int)(32 * scale), colonSize, colonSize, colonColor);
  sceneRect((int)(155 * scale), y + (int)(68 * scale), colonSize, colonSize, colonColor);

  // 秒进度条
  int barX = (int)(40 * scale);
  int barW = SCR_W - barX * 2;
  int barY = y + (int)(136 * scale);
  int barH = (int)(3 * scale);
  if (barH < 2) barH = 2;
  sceneRect(barX, barY, barW, barH, sceneRGB(5, 18, 22));
  sceneRect(barX, barY, (int)(barW * (ss / 60.0f)), barH, app.accent);

  // 四角 HUD
  uint16_t hud = sceneMix(app.bg, app.fg, 0.35f);
  int c = 10, len = 18;
  sceneRect(c, c, len, 1, hud);            sceneRect(c, c, 1, len, hud);
  sceneRect(SCR_W - c - len, c, len, 1, hud); sceneRect(SCR_W - c - 1, c, 1, len, hud);
  sceneRect(c, SCR_H - c - 1, len, 1, hud); sceneRect(c, SCR_H - c - len, 1, len, hud);
  sceneRect(SCR_W - c - len, SCR_H - c - 1, len, 1, hud);
  sceneRect(SCR_W - c - 1, SCR_H - c - len, 1, len, hud);

  if (!gClockOk) {
    // 未同步 NTP：让冒号慢闪，提示正在等待网络时间
    sceneRect((int)(154 * scale), y + (int)(98 * scale), (int)(12 * scale), 2, (now / 700) % 2 ? app.fg : off);
  }
}
