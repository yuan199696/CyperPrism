#include "../../scenes.h"
#include <stdlib.h>
#include <string.h>

/*
 * 运行时自定义图元兼容层。
 *
 * 新版 DIY 场景会生成独立的场景 UID 和 C++ 实现，不再依赖运行时 custom type；
 * 但 HTTP API 仍保留 `custom` spec 字段以兼容旧客户端。这里只负责解析并缓存
 * 旧格式，避免链接时缺少 setCustomScene() 定义。
 *
 * spec 格式：
 *   @bg,<top>,<bottom>;shape,motion,x,y,size,color,speed,phase[,count,trail];...
 */
void setCustomScene(const String &spec) {
  const size_t maxLen = sizeof(app.custom) - 1;
  strncpy(app.custom, spec.c_str(), maxLen);
  app.custom[maxLen] = 0;

  app.customCount = 0;
  app.customBgTop = 255;
  app.customBgBottom = 255;

  char buf[sizeof(app.custom) + 1];
  strncpy(buf, app.custom, sizeof(buf) - 1);
  buf[sizeof(buf) - 1] = 0;

  char *save = nullptr;
  for (char *part = strtok_r(buf, ";", &save); part; part = strtok_r(nullptr, ";", &save)) {
    while (*part == ' ') part++;
    if (strncmp(part, "@bg,", 4) == 0) {
      char *p = part + 4;
      char *comma = strchr(p, ',');
      if (comma) {
        *comma = 0;
        app.customBgTop = (uint8_t)strtoul(p, nullptr, 16);
        app.customBgBottom = (uint8_t)strtoul(comma + 1, nullptr, 16);
      }
      continue;
    }
    if (app.customCount >= MAX_CUSTOM_ELEMENTS) continue;
    int values[10] = {0};
    float floats[3] = {0};
    int vi = 0;
    int fi = 0;
    char *fieldSave = nullptr;
    for (char *field = strtok_r(part, ",", &fieldSave); field && vi < 10; field = strtok_r(nullptr, ",", &fieldSave)) {
      if (vi == 6 || vi == 7) {
        floats[fi++] = strtof(field, nullptr);
      } else {
        values[vi] = (int)strtol(field, nullptr, 10);
      }
      vi++;
    }
    if (vi < 8) continue;
    CustomElement &el = app.customEls[app.customCount++];
    el.shape = (uint8_t)values[0];
    el.motion = (uint8_t)values[1];
    el.x = (uint8_t)values[2];
    el.y = (uint8_t)values[3];
    el.size = (uint8_t)values[4];
    el.color = (uint8_t)values[5];
    el.speed = floats[0];
    el.phase = floats[1];
    el.count = vi > 8 ? (uint8_t)values[8] : 1;
    el.trail = vi > 9 ? (uint8_t)values[9] : 0;
  }
}
