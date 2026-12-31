/*
 * CyberPrism — 1.54" ST7796 + 分光棱镜 悬空显示
 * ESP8266 / NodeMCU 固件
 *
 * 功能：
 *   · 内置动态场景：鱼缸 / 数据雨 / 星场 / 脉冲环 / NTP 时钟
 *   · 接收电脑端生成的 1bpp 文字或图案帧（320x320），带扫描线与故障效果
 *   · HTTP API + CORS，浏览器直连开发板
 *   · 配置与位图保存在 LittleFS，断电不丢
 *
 * 依赖库：TFT_eSPI（Bodmer）
 */

#include "config.h"

#include <TFT_eSPI.h>
#include <LittleFS.h>
#include <time.h>
#include <ctype.h>
#include <stdio.h>
#include <string.h>
#include <strings.h>
#include <dirent.h>
#include <sys/stat.h>

#if defined(ESP32)
  #include <WiFi.h>
  #include <FS.h>
  // TFT_eSPI 在包含 FS.h 前定义了 FS_NO_GLOBALS，导致全局 File/FS 不可见；
  // core 3.x 的 WebServer.h 仍然按全局 FS 声明 ETag 回调，必须在包含它之前补回别名。
  using fs::File;
  using fs::FS;
  #include <WebServer.h>
  #include <ESPmDNS.h>
  #include "esp_ota_ops.h"
  WebServer server(80);
#else
  #include <ESP8266WiFi.h>
  #include <ESP8266WebServer.h>
  #include <ESP8266mDNS.h>
  ESP8266WebServer server(80);
  // ESP8266 没有 getHeapSize()，用 umm 堆区间算总可用堆大小
  extern char _heap_start[];
#endif

#include "scenes.h"
#include "src/display_s3.h"
#include "src/display_amoled.h"
#include "src/display_mode.h"
#include "src/scenes/butterfly_live.h"
#include "src/scenes/element_scene_cfg.h"
#include "src/scenes/typing_live.h"
#include "src/scenes/music_audio.h"
#include "src/scenes/pwr_key.h"

/* ------------------------------- 全局对象 ------------------------------- */

TFT_eSPI tft = TFT_eSPI();

static bool     mdnsReady = false;
static uint32_t lastFrameMs = 0;
static uint32_t frameInterval = 1000 / DEFAULT_FPS;
static uint32_t lastStatusLog = 0;
static bool     perfSerial = false;

static const char *FW_VERSION = "1.0.1";

/* 芯片名：/api/status 里给网页首页展示用 */
#if defined(CONFIG_IDF_TARGET_ESP32S3)
  #define CHIP_NAME "ESP32-S3"
#elif defined(ESP32)
  #define CHIP_NAME "ESP32"
#else
  #define CHIP_NAME "ESP8266"
#endif

/* ------------------------------- 小工具 ------------------------------- */

static String jsonEscape(const String &in) {
  String out;
  out.reserve(in.length() + 8);
  for (size_t i = 0; i < in.length(); i++) {
    char c = in[i];
    if (c == '"' || c == '\\') {
      out += '\\';
      out += c;
    } else if (c == '\n') {
      out += "\\n";
    } else if (c != '\r') {
      out += c;
    }
  }
  return out;
}

static String hexColor(uint16_t c) {
  uint8_t r = (uint8_t)((((c >> 11) & 0x1F) * 255 + 15) / 31);
  uint8_t g = (uint8_t)((((c >> 5) & 0x3F) * 255 + 31) / 63);
  uint8_t b = (uint8_t)(((c & 0x1F) * 255 + 15) / 31);
  char buf[10];
  snprintf(buf, sizeof(buf), "#%02X%02X%02X", r, g, b);
  return String(buf);
}

static uint16_t parseColor(const String &raw, uint16_t fallback) {
  String s = raw;
  s.trim();
  if (s.startsWith("#")) s.remove(0, 1);
  if (s.length() != 6) return fallback;
  long v = strtol(s.c_str(), nullptr, 16);
  uint8_t r = (v >> 16) & 0xFF;
  uint8_t g = (v >> 8) & 0xFF;
  uint8_t b = v & 0xFF;
  return tft.color565(r, g, b);
}

/* 在 JSON 文本中查找 "key": 后面的值起始位置 */
static int valueStart(const String &s, const char *key) {
  String pat = String("\"") + key + "\"";
  int k = s.indexOf(pat);
  if (k < 0) return -1;
  int c = s.indexOf(':', k + pat.length());
  if (c < 0) return -1;
  int i = c + 1;
  while (i < (int)s.length() && isspace((unsigned char)s[i])) i++;
  return i;
}

static float jsonNum(const String &s, const char *key, float def) {
  int i = valueStart(s, key);
  if (i < 0) return def;
  if (i < (int)s.length()) {
    if (s[i] == 't') return 1;
    if (s[i] == 'f') return 0;
  }
  return s.substring(i).toFloat();
}

static String jsonStr(const String &s, const char *key, const char *def) {
  int i = valueStart(s, key);
  if (i < 0 || i >= (int)s.length() || s[i] != '"') return String(def);
  i++;
  String out;
  while (i < (int)s.length()) {
    char ch = s[i++];
    if (ch == '"') break;
    if (ch == '\\' && i < (int)s.length()) {
      char e = s[i++];
      if (e == 'n') out += ' ';
      else if (e == 't') out += ' ';
      else out += e;
    } else {
      out += ch;
    }
  }
  return out;
}

/* 与 jsonStr 相同，但保留 \n / \t（实时打字的换行与缩进需要真实控制字符）。 */
static String jsonStrExact(const String &s, const char *key, const char *def) {
  int i = valueStart(s, key);
  if (i < 0 || i >= (int)s.length() || s[i] != '"') return String(def);
  i++;
  String out;
  while (i < (int)s.length()) {
    char ch = s[i++];
    if (ch == '"') break;
    if (ch == '\\' && i < (int)s.length()) {
      char e = s[i++];
      if (e == 'n') out += '\n';
      else if (e == 't') out += '\t';
      else if (e == 'r') out += '\r';
      else out += e;
    } else {
      out += ch;
    }
  }
  return out;
}

/* 读取 POST 请求体：兼容 text/plain 的 plain 参数与原始 JSON 流 */
static String readBody() {
  if (server.hasArg("plain")) return server.arg("plain");
  int len = server.header("Content-Length").toInt();
  if (len <= 0 || len > 4096) return String();
  String body;
  body.reserve(len + 1);
  uint32_t deadline = millis() + 1500;
  while ((int)body.length() < len && millis() < deadline) {
    int c = server.client().read();
    if (c < 0) {
      delay(1);
      continue;
    }
    body += (char)c;
  }
  return body;
}

/* ------------------------------- HTTP 响应 ------------------------------- */

static void addCors() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "Content-Type");
  server.sendHeader("Access-Control-Max-Age", "86400");
}

static void sendJson(int code, const String &json) {
  addCors();
  server.sendHeader("Cache-Control", "no-store");
  server.send(code, "application/json; charset=utf-8", json);
}

static void sendError(int code, const char *message) {
  String j = String("{\"ok\":false,\"error\":\"") + message + "\"}";
  sendJson(code, j);
}

/* ------------------------------- 应用配置 ------------------------------- */

static String appJson() {
  String j;
  j.reserve(1800);
  j += "{\"ok\":true";
  j += ",\"type\":\"" + String(app.type) + "\"";
  j += ",\"name\":\"" + jsonEscape(String(app.name)) + "\"";
  j += ",\"fps\":" + String(app.fps);
  j += ",\"brightness\":" + String(app.brightness);
  j += ",\"fg\":\"" + hexColor(app.fg) + "\"";
  j += ",\"bg\":\"" + hexColor(app.bg) + "\"";
  j += ",\"accent\":\"" + hexColor(app.accent) + "\"";
  j += ",\"fish\":" + String(app.fish);
  j += ",\"plants\":" + String(app.plants);
  j += ",\"stars\":" + String(app.stars);
  j += ",\"bubbles\":" + String(app.bubbles);
  j += ",\"jelly\":" + String(app.jelly);
  j += ",\"jellyType\":" + String(app.jellyType);
  j += ",\"jellyColorMode\":" + String(app.jellyColorMode);
  j += ",\"jellyColorA\":\"" + hexColor(app.jellyColorA) + "\"";
  j += ",\"jellyColorB\":\"" + hexColor(app.jellyColorB) + "\"";
  j += ",\"jellySizeMin\":" + String(app.jellySizeMin);
  j += ",\"jellySizeMax\":" + String(app.jellySizeMax);
  j += ",\"snowAccum\":" + String(app.snowAccum);
  j += ",\"snowClear\":" + String(app.snowClear);
  j += ",\"snowman\":" + String(app.snowman);
  j += ",\"snowflakes\":" + String(app.snowflakes);
  j += ",\"speed\":" + String(app.speed, 2);
  j += ",\"maskSide\":" + String(app.maskSide);
  j += ",\"maskPercent\":" + String(app.maskPercent);
  j += ",\"scaleFill\":" + String(app.scaleFill ? 1 : 0);
  j += ",\"custom\":\"" + jsonEscape(String(app.custom)) + "\"";
  j += ",\"bflyCfg\":\"" + jsonEscape(String(app.bflyCfg)) + "\"";
  j += ",\"bflySize\":" + String(app.bflySize);
  j += ",\"elemKind\":" + String(app.elemCfgKind);
  j += ",\"elemCfg\":\"" + jsonEscape(String(app.elemCfg)) + "\"";
  j += "}";
  return j;
}

static void refreshStaticStatus();

/* ------------------------- 每个已烧录场景的配置存档 ------------------------- */

static String sceneConfigPath(const String &type) {
  return String("/sc_") + type + ".json";
}

static bool sceneConfigExists(const char *type) {
  if (type == NULL || !type[0]) return false;
  return LittleFS.exists(sceneConfigPath(String(type)));
}

static bool saveSceneConfig(const String &type, const String &body) {
  if (type.length() < 4 || type.length() > 31 || body.length() == 0 || body.length() > 4096) {
    return false;
  }
  File f = LittleFS.open(sceneConfigPath(type), "w");
  if (!f) return false;
  const size_t wrote = f.print(body);
  f.close();
  return wrote == body.length();
}

static bool loadSceneConfig(const char *type, String &body) {
  body = "";
  if (type == NULL || !type[0]) return false;
  String path = sceneConfigPath(String(type));
  if (!LittleFS.exists(path)) return false;
  File f = LittleFS.open(path, "r");
  if (!f) return false;
  body = f.readString();
  f.close();
  return body.length() > 2 && body.length() <= 4096;
}

static void saveConfig(const String &json) {
  File f = LittleFS.open("/app.json", "w");
  if (!f) return;
  f.print(json);
  f.close();
  // 同时保存当前场景的完整配置，供中键轮播时恢复；/app.json 仍是当前场景。
  if (app.type[0]) saveSceneConfig(String(app.type), json);
  refreshStaticStatus();
}

static bool knownType(const String &t) {
  return sceneKnown(t.c_str());
}

static bool applyAppJson(const String &body, bool persist,
                         bool resetMaskOnSceneChange = true) {
  if (body.length() == 0 || body.length() > 4096) return false;

  String type = jsonStr(body, "type", "");
  type.trim();
  if (!knownType(type)) return false;
  const bool sceneChanged = String(app.type) != type;

  strncpy(app.type, type.c_str(), sizeof(app.type) - 1);
  app.type[sizeof(app.type) - 1] = 0;

  String name = jsonStr(body, "name", type.c_str());
  if (name.length() == 0) name = type;
  strncpy(app.name, name.c_str(), sizeof(app.name) - 1);
  app.name[sizeof(app.name) - 1] = 0;

#if USE_FRAMEBUFFER
  app.fps        = (uint16_t)constrain((int)jsonNum(body, "fps", DEFAULT_FPS), 1, 60);
#else
  app.fps        = (uint16_t)constrain((int)jsonNum(body, "fps", DEFAULT_FPS), 1, 30);
#endif
  app.brightness = (uint8_t)constrain((int)jsonNum(body, "brightness", DEFAULT_BRIGHTNESS), 10, 100);
#if defined(CO5300_DRIVER)
  amoledSetBrightness(app.brightness);
#endif
  app.fg         = parseColor(jsonStr(body, "fg", "#26F7FF"), tft.color565(0, 235, 255));
  app.bg         = parseColor(jsonStr(body, "bg", "#000000"), 0x0000);
  app.accent     = parseColor(jsonStr(body, "accent", "#FF2D95"), tft.color565(255, 45, 149));
  app.fish       = (uint8_t)constrain((int)jsonNum(body, "fish", 7), 2, 10);
  app.plants     = (uint8_t)constrain((int)jsonNum(body, "plants", 6), 2, 8);
  app.stars      = (uint8_t)constrain((int)jsonNum(body, "stars", 90), 30, 110);
  app.bubbles    = (uint8_t)constrain((int)jsonNum(body, "bubbles", 20), 0, 40);
  app.jelly      = (uint8_t)constrain((int)jsonNum(body, "jelly", 0), 0, 8);
  app.jellyType  = (uint8_t)constrain((int)jsonNum(body, "jellyType", 0), 0, 2);
  app.jellyColorMode = (uint8_t)constrain((int)jsonNum(body, "jellyColorMode", 0), 0, 2);
  app.jellyColorA = parseColor(jsonStr(body, "jellyColorA", "#C9A7FF"), tft.color565(201, 167, 255));
  app.jellyColorB = parseColor(jsonStr(body, "jellyColorB", "#7FE8FF"), tft.color565(127, 232, 255));
  app.jellySizeMin = (uint8_t)constrain((int)jsonNum(body, "jellySizeMin", 10), 6, 44);
  app.jellySizeMax = (uint8_t)constrain((int)jsonNum(body, "jellySizeMax", 22), 6, 44);
  app.snowAccum  = (uint8_t)constrain((int)jsonNum(body, "snowAccum", 55), 0, 100);
  app.snowClear  = jsonNum(body, "snowClear", 0) > 0.5f ? 1 : 0;
  app.snowman    = jsonNum(body, "snowman", 0) > 0.5f ? 1 : 0;
  app.snowflakes = (uint8_t)constrain((int)jsonNum(body, "snowflakes", 64), 20, 140);
  float sp       = jsonNum(body, "speed", 1.0f);
  app.speed      = constrain(sp, 0.2f, 3.0f);
  app.maskSide    = (uint8_t)constrain((int)jsonNum(body, "maskSide", app.maskSide), 0, 5);
  app.maskPercent = (uint8_t)constrain((int)jsonNum(body, "maskPercent", app.maskPercent), 0, 20);
  if (resetMaskOnSceneChange && sceneChanged) {
    app.maskSide = 0;
    app.maskPercent = 4;
  }
  app.scaleFill   = jsonNum(body, "scaleFill", app.scaleFill) > 0.5f ? 1 : 0;
  displaySetScaleFill(app.scaleFill);

  // 自定义场景：解析 "shape,motion,x,y,size,color,speed,phase;..."
  setCustomScene(jsonStr(body, "custom", ""));

  // 呼吸蝴蝶场景：99 项 float 配置 CSV；其他场景收到空串，自动使用参考默认配置。
  String bf = jsonStr(body, "bflyCfg", "");
  if (bf.length() >= (int)sizeof(app.bflyCfg)) bf = bf.substring(0, sizeof(app.bflyCfg) - 1);
  strncpy(app.bflyCfg, bf.c_str(), sizeof(app.bflyCfg) - 1);
  app.bflyCfg[sizeof(app.bflyCfg) - 1] = 0;
  // 单蝴蝶自定义场景也复用同一套首页调参：全局覆盖，无需改生成好的 C++ 场景。
  bflyLiveSetCsvConfig(app.bflyCfg);

  // 首页「蝴蝶大小」：0 / 缺省 = 沿用场景或元素源码里的默认大小；只有本场景确实
  // 下发了蝴蝶配置时才启用全局 size 覆盖，避免影响多蝴蝶自定义场景的各自尺寸。
  const int bfSize = (int)jsonNum(body, "bflySize", 0);
  app.bflySize = bfSize > 0 ? (uint16_t)constrain(bfSize, 16, 160) : 0;
  if (bf.length() > 0 && app.bflySize > 0) bflyLiveSetSizeOverride((int)app.bflySize);
  else bflyLiveSetSizeOverride(0);

  // 首页「单元素场景」参数（橡皮泥鱼群 / 粒子时钟 / 音乐频谱环 / 雪夜堆雪人 / 秋日落叶树 / 键盘打字）：元素函数通过
  // element_scene_cfg.h 的覆盖表读取；没有对应字段时清空，沿用生成源码里的默认值。
  app.elemCfgKind = (uint8_t)constrain((int)jsonNum(body, "elemKind", 0), 0, 6);
  String ec = jsonStr(body, "elemCfg", "");
  if (ec.length() >= (int)sizeof(app.elemCfg)) ec = ec.substring(0, sizeof(app.elemCfg) - 1);
  strncpy(app.elemCfg, ec.c_str(), sizeof(app.elemCfg) - 1);
  app.elemCfg[sizeof(app.elemCfg) - 1] = 0;
  elemCfgSet((int)app.elemCfgKind, app.elemCfg);

  frameInterval = 1000 / app.fps;
  lastFrameMs = millis();

  // 参数变化后重新初始化场景
  sceneEnter();
#if USE_FRAMEBUFFER
  #if defined(CO5300_DRIVER)
    amoledForceFull();   // 场景切换后整屏刷新一次
  #else
    displayS3ForceFull();   // 场景切换后整屏刷新一次
  #endif
#endif

  if (persist) saveConfig(appJson());

  Serial.printf("[app] %s (%s) fps=%u bright=%u\n",
                app.name, app.type, app.fps, app.brightness);
  return true;
}

static void loadStored() {
  app.maskSide = 0;
  app.maskPercent = 4;
  app.scaleFill = 0;
  if (LittleFS.exists("/frame.bin")) {
    File f = LittleFS.open("/frame.bin", "r");
    if (f) {
      int n = f.read(frameBits, FRAME_BYTES);
      f.close();
      Serial.printf("[fs] frame.bin %d bytes\n", n);
    }
  }

  if (LittleFS.exists("/app.json")) {
    File f = LittleFS.open("/app.json", "r");
    if (f) {
      String body = f.readString();
      f.close();
      if (applyAppJson(body, false, false)) {
        Serial.println("[fs] app.json restored");
        saveSceneConfig(String(app.type), appJson());
        return;
      }
    }
  }

  // 默认应用：深海鱼缸
  strncpy(app.type, "SCENEEeMxo8uE5y2P4hBG", sizeof(app.type) - 1);
  strncpy(app.name, "Deep Reef", sizeof(app.name) - 1);
  app.fps = DEFAULT_FPS;
  app.brightness = DEFAULT_BRIGHTNESS;
  app.fg = tft.color565(0, 235, 255);
  app.bg = 0x0000;
  app.accent = tft.color565(255, 45, 149);
  app.fish = 7;
  app.plants = 6;
  app.stars = 90;
  app.bubbles = 20;
  app.jelly = 0;
  app.jellyType = 0;
  app.jellyColorMode = 0;
  app.jellyColorA = tft.color565(201, 167, 255);
  app.jellyColorB = tft.color565(127, 232, 255);
  app.jellySizeMin = 10;
  app.jellySizeMax = 22;
  app.snowAccum = 55;
  app.snowClear = 0;
  app.snowman = 0;
  app.snowflakes = 64;
  app.speed = 1.0f;
  app.bflyCfg[0] = 0;
  app.bflySize = 0;
  app.elemCfgKind = 0;
  app.elemCfg[0] = 0;
  elemCfgClear();
  bflyLiveSetCsvConfig("");
  bflyLiveSetSizeOverride(0);
  app.maskSide = 0;
  app.maskPercent = 4;
  sceneEnter();
  saveSceneConfig(String(app.type), appJson());
}

/* ------------------------ 已保存配置场景的中键轮播 ------------------------ */

static int savedSceneCount() {
  int n = 0;
  for (int i = 0; i < sceneCount(); i++) {
    if (sceneConfigExists(sceneIdAt(i))) n++;
  }
  return n;
}

/* 按 kScenes[] 注册表顺序，切到下一个「已保存完整配置」的已编译场景。
   跳过当前场景；只使用设备上保存的配置（网页每次推送 / 调亮 / 遮罩 / 缩放时更新）。
   没有其他已保存场景时返回 false，不改变当前场景。 */
static bool switchToNextSavedScene() {
  const int n = sceneCount();
  if (n <= 1) return false;
  int cur = -1;
  for (int i = 0; i < n; i++) {
    const char *id = sceneIdAt(i);
    if (id && !strcmp(id, app.type)) {
      cur = i;
      break;
    }
  }
  for (int step = 1; step <= n; step++) {
    int idx = (cur >= 0) ? (cur + step) % n : (step - 1);
    const char *id = sceneIdAt(idx);
    if (id == NULL || !id[0] || !strcmp(id, app.type)) continue;
    String body;
    if (!loadSceneConfig(id, body)) continue;
    // resetMaskOnSceneChange=false：恢复该场景自己保存的遮罩 / 缩放等完整配置。
    if (applyAppJson(body, true, false)) {
      Serial.printf("[scene] next saved -> %s (%s), saved=%d\n", app.name, app.type, savedSceneCount());
      return true;
    }
    Serial.printf("[scene] saved config for %s could not be applied\n", id);
  }
  return false;
}

/* GET /api/scene/playlist → 当前场景 + 已保存配置的可轮播场景（注册表顺序）。 */
static void handleScenePlaylist() {
  if (server.method() != HTTP_GET) {
    sendError(405, "Use GET");
    return;
  }
  String arr;
  arr.reserve(1200);
  int saved = 0;
  for (int i = 0; i < sceneCount(); i++) {
    const char *id = sceneIdAt(i);
    String body;
    if (!loadSceneConfig(id, body)) continue;
    String name = jsonStr(body, "name", id);
    if (saved) arr += ",";
    arr += "{\"type\":\"" + jsonEscape(String(id)) + "\",\"name\":\"" + jsonEscape(name) + "\"}";
    saved++;
  }
  String j;
  j.reserve(arr.length() + 240);
  j += "{\"ok\":true,\"current\":\"" + jsonEscape(String(app.type)) + "\"";
  j += ",\"compiled\":" + String(sceneCount());
  j += ",\"saved\":" + String(saved);
  j += ",\"currentSaved\":";
  j += sceneConfigExists(app.type) ? "true" : "false";
  j += ",\"pmu\":";
  j += pwrKeyReady() ? "true" : "false";
  j += ",\"scenes\":[" + arr + "]}";
  sendJson(200, j);
}

/* POST /api/scene/next → 与中键短按相同：切到下一个已保存配置的场景。 */
static void handleSceneNext() {
  if (server.method() != HTTP_POST) {
    sendError(405, "Use POST");
    return;
  }
  if (!switchToNextSavedScene()) {
    sendError(409, "No other saved scene; push scenes from the web first");
    return;
  }
  String j;
  j.reserve(200);
  j += "{\"ok\":true,\"type\":\"" + jsonEscape(String(app.type)) + "\"";
  j += ",\"name\":\"" + jsonEscape(String(app.name)) + "\"";
  j += ",\"saved\":" + String(savedSceneCount()) + "}";
  sendJson(200, j);
}

/* POST /api/scene/forget?type=UID → 移除某场景的配置存档（维护 / 从轮播中移除）。
   若删的是当前场景，下次保存或重启会重新写入当前配置。 */
static void handleSceneForget() {
  if (server.method() != HTTP_POST) {
    sendError(405, "Use POST");
    return;
  }
  String type = server.hasArg("type") ? server.arg("type") : "";
  type.trim();
  if (!type.length() || !sceneKnown(type.c_str())) {
    sendError(400, "Unknown scene type");
    return;
  }
  String path = sceneConfigPath(type);
  bool existed = LittleFS.exists(path);
  if (existed) LittleFS.remove(path);
  String j;
  j.reserve(220);
  j += "{\"ok\":true,\"type\":\"" + jsonEscape(type) + "\"";
  j += ",\"removed\":";
  j += existed ? "true" : "false";
  j += ",\"saved\":" + String(savedSceneCount()) + "}";
  sendJson(200, j);
}

/* ------------------------------- HTTP 路由 ------------------------------- */

static void handlePing() {
  addCors();
  String j = "{\"ok\":true,\"device\":\"CyberPrism\",\"version\":\"" + String(FW_VERSION) + "\"";
  j += ",\"ip\":\"" + (WiFi.getMode() == WIFI_AP ? WiFi.softAPIP().toString() : WiFi.localIP().toString()) + "\"";
  j += ",\"resolution\":\"" + String(SCR_W) + "x" + String(SCR_H) + "\"";
  j += ",\"mirror\":" + String(MIRROR_X) + "}";
  server.send(200, "application/json; charset=utf-8", j);
}

/* /api/status 的静态资源字段只需在启动与文件写入后计算一次。
   实测 LittleFS.usedBytes() / ESP.getFreeSketchSpace() 等放在每次 HTTP 请求里
   可能阻塞上百毫秒；首页每几秒轮询一次，会把蝴蝶渲染拖出一次明显掉帧。
   缓存后 /api/status 只做轻量字段 + String 拼接，轮询不再抢占动画帧。 */
static String sStatusStaticJson;

static void refreshStaticStatus() {
  String j;
  j.reserve(260);
  j += ",\"chip\":\"" + String(CHIP_NAME) + "\"";
  j += ",\"cpu\":" + String(ESP.getCpuFreqMHz());
#if defined(ESP32)
  j += ",\"heapTotal\":" + String(ESP.getHeapSize());
  j += ",\"psramTotal\":" + String(ESP.getPsramSize());
#else
  j += ",\"heapTotal\":" + String((uint32_t)(0x3FFFC000UL - (uint32_t)_heap_start));
  j += ",\"psramTotal\":0";
#endif
  j += ",\"flash\":" + String(ESP.getFlashChipSize());
  j += ",\"sketch\":" + String(ESP.getSketchSize());
  uint32_t appTotal = 0;
#if defined(ESP32)
  // 运行分区大小 = 固件可用的程序空间（编译输出的 Maximum 值）
  const esp_partition_t *runningPart = esp_ota_get_running_partition();
  if (runningPart) appTotal = runningPart->size;
#endif
  if (appTotal == 0) appTotal = ESP.getSketchSize() + ESP.getFreeSketchSpace();
  j += ",\"appTotal\":" + String(appTotal);
  j += ",\"sketchFree\":" + String(ESP.getFreeSketchSpace());
#if defined(ESP32)
  j += ",\"fsUsed\":" + String((uint32_t)LittleFS.usedBytes());
  j += ",\"fsTotal\":" + String((uint32_t)LittleFS.totalBytes());
#else
  FSInfo fsInfo;
  bool fsOk = LittleFS.info(fsInfo);
  size_t fsUsed = fsOk ? fsInfo.usedBytes : 0;
  size_t fsTotal = fsOk ? fsInfo.totalBytes : 0;
  j += ",\"fsUsed\":" + String((uint32_t)fsUsed);
  j += ",\"fsTotal\":" + String((uint32_t)fsTotal);
#endif
  sStatusStaticJson = j;
}

/* 最近一个 4 秒窗口的帧率 / 渲染 / 推屏统计（/api/status 里只读暴露，用于诊断掉帧）。 */
static float sStatFps = 0;
static float sStatRenderMs = 0;
static float sStatPushMs = 0;
static float sStatMaxGapMs = 0;

static void handleStatus() {
  addCors();
  int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;
  String j;
  j.reserve(780);
  j += "{\"ok\":true,\"device\":\"CyberPrism\",\"version\":\"" + String(FW_VERSION) + "\"";
  j += ",\"ip\":\"" + (WiFi.getMode() == WIFI_AP ? WiFi.softAPIP().toString() : WiFi.localIP().toString()) + "\"";
  j += ",\"app\":\"" + jsonEscape(String(app.name)) + "\"";
  j += ",\"type\":\"" + String(app.type) + "\"";
  j += ",\"fps\":" + String(app.fps);
  j += ",\"brightness\":" + String(app.brightness);
  j += ",\"maskSide\":" + String(app.maskSide);
  j += ",\"maskPercent\":" + String(app.maskPercent);
  j += ",\"scaleFill\":" + String(app.scaleFill ? "true" : "false");
  j += ",\"rssi\":" + String(rssi);
  j += ",\"uptime\":" + String((uint32_t)(millis() / 1000));
  j += ",\"clock\":" + String(time(nullptr) > 1600000000 ? "true" : "false");

  // 动态字段（堆 / PSRAM 空闲值），其余静态资源统计直接复用缓存。
  j += ",\"heap\":" + String(ESP.getFreeHeap());
#if defined(ESP32)
  j += ",\"psram\":" + String(ESP.getFreePsram());
#else
  j += ",\"psram\":0";
#endif
  if (!sStatusStaticJson.length()) refreshStaticStatus();
  j += sStatusStaticJson;
  j += ",\"fpsActual\":" + String(sStatFps, 1);
  j += ",\"renderMs\":" + String(sStatRenderMs, 1);
  j += ",\"pushMs\":" + String(sStatPushMs, 1);
  j += ",\"maxGapMs\":" + String(sStatMaxGapMs, 1);
  // 按键诊断：即使渲染/推屏较慢，中断锁存的 BOOT / IO18(KEY3) 事件也会在这里累计。
  j += ",\"btnBootShort\":" + String(bflyLiveShortPressCount());
  j += ",\"btnBootLong\":" + String(bflyLiveLongPressCount());
  j += ",\"btnKey3Short\":" + String(bflyLiveKey3ShortPressCount());
  j += ",\"btnKey3Long\":" + String(bflyLiveKey3LongPressCount());
  j += ",\"perf\":" + String(perfSerial ? "true" : "false");
  j += "}";
  server.send(200, "application/json; charset=utf-8", j);
}

/* 帧性能监视：开启后 loop 里逐帧打印 [frame] 日志；默认关闭。 */
static void handlePerf() {
  perfSerial = server.arg("on") == "1";
  sendJson(200, String("{\"ok\":true,\"perf\":") + (perfSerial ? "true" : "false") + "}");
}

/* ---------------------- 音乐到 SD 卡（music-ring 首页场景） ---------------------- */

/*
 * 真机音乐服务在 src/scenes/music_audio.*：曲库固定为 SD 卡的 /music 目录。
 * 本段只负责首页场景的 HTTP 接口：
 *   GET  /api/music/status   SD / 曲库 / 当前播放状态（也用于上传后刷新）
 *   POST /api/music/upload   multipart 单文件（字段 file），流式写 SD；同名直接替换
 *   POST /api/music/reload   重扫曲库（上传队列结束后再调用一次更稳）
 *
 * 上传时先让 musicAudioUploadBegin() 停解码/停读 SD，写完落盘再
 * musicAudioUploadEnd() 重扫并恢复；整个过程在 loop 的 WebServer 上下文里完成。
 */

#define MUSIC_SD_DIR            "/sdcard/music"
#define MUSIC_SD_TMP_FILE       "/sdcard/music/.upload.tmp"
#define MUSIC_MAX_UPLOAD_BYTES  (64UL * 1024UL * 1024UL)
#define MUSIC_MAX_LRC_BYTES     (512UL * 1024UL)

static bool     s_musicUpRequest = false;
static bool     s_musicUpFinished = false;
static bool     s_musicUpOk = false;
static bool     s_musicUpSuspended = false;
static bool     s_musicUpReplaced = false;
static bool     s_musicUpSkipped = false;
static FILE    *s_musicUpFp = nullptr;
static String   s_musicUpName;
static String   s_musicUpTarget;
static uint32_t s_musicUpBytes = 0;
static String   s_musicUpError;

static bool musicSdSupported() {
#if defined(ESP32) && defined(CO5300_WAVESHARE)
  return true;
#else
  return false;
#endif
}

static void musicUploadSuspend() {
  if (!s_musicUpSuspended) {
    s_musicUpSuspended = true;
    musicAudioUploadBegin();
  }
}

static void musicUploadResume() {
  if (s_musicUpSuspended) {
    s_musicUpSuspended = false;
    musicAudioUploadEnd();
  }
}

/** multipart 的文件名可能带路径/控制符；只允许 basename 且扩展名为 mp3/wav/lrc。 */
static String musicCleanFileName(String raw) {
  raw.replace("\\", "/");
  const int slash = raw.lastIndexOf('/');
  if (slash >= 0) raw = raw.substring(slash + 1);
  raw.trim();
  if (raw.length() == 0 || raw.length() > 120) return "";
  if (raw[0] == '.') return "";
  for (size_t i = 0; i < raw.length(); i++) {
    const uint8_t c = (uint8_t)raw[i];
    if (c < 0x20 || c == 0x7F) return "";
    if (strchr("\\/:*?\"<>|", (int)c)) return "";
  }
  const int dot = raw.lastIndexOf('.');
  if (dot <= 0) return "";
  String ext = raw.substring(dot + 1);
  ext.toLowerCase();
  if (ext != "mp3" && ext != "wav" && ext != "flac" && ext != "lrc" && ext != "txt") return "";
  return raw;
}

static void musicUploadCloseTmp() {
  if (s_musicUpFp) {
    fclose(s_musicUpFp);
    s_musicUpFp = nullptr;
  }
  remove(MUSIC_SD_TMP_FILE);
}

static String musicStatusJson() {
  const bool supported = musicSdSupported();
  if (supported && !musicAudioSdMounted()) musicAudioRemount();
  const bool sd = supported && musicAudioSdMounted();
  const bool ready = sd && musicAudioReady();
  const int count = sd ? musicAudioTrackCount() : 0;
  int index = sd ? musicAudioIndex() : 0;
  if (index < 0) index = 0;
  String j;
  j.reserve(4096);
  j += "{\"ok\":true,\"supported\":";
  j += supported ? "true" : "false";
  j += ",\"sd\":";
  j += sd ? "true" : "false";
  {
    uint64_t sdTotal = 0, sdFree = 0;
    char numBuf[32];
    if (sd) musicAudioSdSpace(&sdTotal, &sdFree);
    snprintf(numBuf, sizeof(numBuf), "%llu", (unsigned long long)sdFree);
    j += ",\"sdFreeBytes\":";
    j += numBuf;
    snprintf(numBuf, sizeof(numBuf), "%llu", (unsigned long long)sdTotal);
    j += ",\"sdTotalBytes\":";
    j += numBuf;
  }
  j += ",\"ready\":";
  j += ready ? "true" : "false";
  j += ",\"count\":" + String(count);
  j += ",\"index\":" + String(index);
  j += ",\"title\":\"" + jsonEscape(String(sd ? musicAudioTitle() : "")) + "\"";
  j += ",\"playing\":";
  j += (sd && musicAudioPlaying()) ? "true" : "false";
  j += ",\"paused\":";
  j += (sd && musicAudioPaused()) ? "true" : "false";
  j += ",\"pos\":" + String(sd ? musicAudioPositionSec() : 0.0f, 2);
  j += ",\"total\":" + String(sd ? musicAudioTotalSec() : 0.0f, 2);
  j += ",\"lyric\":\"" + jsonEscape(String(sd ? musicAudioLyricCur() : "")) + "\"";
  j += ",\"lyrics\":";
  j += (sd && musicAudioLyricCur() && musicAudioLyricCur()[0]) ? "true" : "false";
  j += ",\"tracks\":[";
  for (int i = 0; i < count; i++) {
    if (i) j += ",";
    j += "\"" + jsonEscape(String(musicAudioTitleAt(i))) + "\"";
  }
  j += "]";
  j += ",\"files\":[";
  for (int i = 0; i < count; i++) {
    if (i) j += ",";
    j += "\"" + jsonEscape(String(musicAudioFileNameAt(i))) + "\"";
  }
  j += "]";
  j += ",\"volume\":" + String(musicAudioVolume());
  j += ",\"uploading\":";
  j += (s_musicUpRequest && !s_musicUpFinished) ? "true" : "false";
  j += ",\"dir\":\"/music\"}";
  return j;
}

static void handleMusicStatus() {
  sendJson(200, musicStatusJson());
}

static void handleMusicReload() {
  if (musicSdSupported()) {
    if (!musicAudioSdMounted()) musicAudioRemount();
    // 有些客户端上传后不单独调用 reload；这里再给一次“重扫并恢复”的幂等机会。
    musicUploadSuspend();
    musicUploadResume();
  }
  sendJson(200, musicStatusJson());
}

/* 可选远程控制（调试 / 自动化用）：POST /api/music/control?cmd=next|prev|toggle|pause|resume
   或 cmd=play&index=0（0-based）。 */
static void handleMusicControl() {
  if (!musicSdSupported()) {
    sendError(400, "Music playback is not supported on this board");
    return;
  }
  String cmd = server.arg("cmd");
  cmd.trim();
  cmd.toLowerCase();
  if (cmd == "next") {
    musicAudioNext();
  } else if (cmd == "prev") {
    musicAudioPrev();
  } else if (cmd == "toggle") {
    musicAudioTogglePlay();
  } else if (cmd == "pause") {
    musicAudioSetPaused(true);
  } else if (cmd == "resume") {
    musicAudioSetPaused(false);
  } else if (cmd == "play") {
    if (!server.hasArg("index")) {
      sendError(400, "play requires &index=N (0-based)");
      return;
    }
    musicAudioPlayIndex(server.arg("index").toInt());
  } else if (cmd == "volume") {
    if (!server.hasArg("value")) {
      sendError(400, "volume requires &value=0..100");
      return;
    }
    musicAudioSetVolume(server.arg("value").toInt());
  } else {
    sendError(400, "cmd must be next|prev|toggle|pause|resume|play|volume");
    return;
  }
  sendJson(200, "{\"ok\":true}");
}

/* SD 卡音频 / 歌词文件列表：GET /api/music/files
   扫描 /sdcard/music 与 /sdcard 根目录（与曲库扫描范围一致），用于文件管理 UI。 */
static String musicFilesJson() {
  static const char *const scopes[2] = { MUSIC_SD_DIR, "/sdcard" };
  static const char *const scopeNames[2] = { "music", "root" };
  String files;
  files.reserve(4096);
  int count = 0;
  bool truncated = false;
  for (int si = 0; si < 2; si++) {
    DIR *d = opendir(scopes[si]);
    if (d == NULL) continue;
    struct dirent *e;
    while ((e = readdir(d)) != NULL) {
      if (count >= 128) { truncated = true; break; }
      if (e->d_name[0] == '.') continue;
      String name = musicCleanFileName(String(e->d_name));
      if (!name.length()) continue;
      String full = String(scopes[si]) + "/" + name;
      struct stat st;
      if (stat(full.c_str(), &st) != 0) continue;
      if ((st.st_mode & S_IFDIR) != 0) continue;
      String ext = name.substring(name.lastIndexOf('.') + 1);
      ext.toLowerCase();
      String kind = (ext == "lrc" || ext == "txt") ? "lyric" : "audio";
      if (count) files += ",";
      files += "{\"name\":\"" + jsonEscape(name) + "\"";
      files += ",\"size\":" + String((unsigned long)st.st_size);
      files += ",\"kind\":\"" + kind + "\"";
      files += ",\"scope\":\"" + String(scopeNames[si]) + "\"}";
      count++;
    }
    closedir(d);
  }
  String j;
  j.reserve(files.length() + 80);
  j += "{\"ok\":true,\"count\":" + String(count);
  j += ",\"truncated\":" + String(truncated ? "true" : "false");
  j += ",\"files\":[" + files + "]}";
  return j;
}

static void handleMusicFiles() {
  if (!musicSdSupported()) {
    sendError(400, "Music playback is not supported on this board");
    return;
  }
  if (!musicAudioSdMounted() && !musicAudioRemount()) {
    sendError(503, "SD card not mounted");
    return;
  }
  sendJson(200, musicFilesJson());
}

/* 可选清理接口：POST /api/music/delete?name=xxx.flac[&scope=music|root]
   name 仅允许合法 basename；scope 默认 music（/sdcard/music），root 表示 /sdcard 根目录。 */
static void handleMusicDelete() {
  if (server.method() != HTTP_POST) {
    sendError(405, "Use POST");
    return;
  }
  String raw = server.hasArg("name") ? server.arg("name") : server.arg("file");
  String name = musicCleanFileName(raw);
  if (!name.length()) {
    sendError(400, "Invalid filename");
    return;
  }
  if (s_musicUpRequest && !s_musicUpFinished) {
    sendError(409, "Upload in progress");
    return;
  }
  if (!musicAudioSdMounted() && !musicAudioRemount()) {
    sendError(500, "SD card not mounted");
    return;
  }
  String scope = server.hasArg("scope") ? server.arg("scope") : "music";
  scope.trim();
  scope.toLowerCase();
  String dir;
  if (scope == "music") dir = MUSIC_SD_DIR;
  else if (scope == "root") dir = "/sdcard";
  else {
    sendError(400, "Invalid scope");
    return;
  }
  String path = dir + "/" + name;
  FILE *f = fopen(path.c_str(), "rb");
  const bool existed = (f != NULL);
  if (f) fclose(f);
  if (!existed) {
    sendError(404, "File not found");
    return;
  }
  musicUploadSuspend();
  const int rc = remove(path.c_str());
  musicUploadResume();
  if (rc != 0) {
    sendError(500, "Delete failed");
    return;
  }
  sendJson(200, "{\"ok\":true,\"deleted\":\"" + jsonEscape(name) + "\",\"scope\":\"" + scope + "\"}");
}

static void handleMusicUpload() {
  HTTPUpload &up = server.upload();
  if (up.status == UPLOAD_FILE_START) {
    musicUploadCloseTmp();
    musicUploadResume();
    s_musicUpRequest = true;
    s_musicUpFinished = false;
    s_musicUpOk = false;
    s_musicUpReplaced = false;
    s_musicUpSkipped = false;
    s_musicUpBytes = 0;
    s_musicUpName = "";
    s_musicUpTarget = "";
    s_musicUpError = "";

    String rawName = server.arg("name");
    if (!rawName.length()) rawName = up.filename;
    if (rawName == "blob") rawName = "";
    const String name = musicCleanFileName(rawName);
    if (!name.length()) {
      s_musicUpError = "仅支持 mp3 / wav / flac / lrc / txt，文件名需合法且不含路径";
      return;
    }
    if (!musicSdSupported()) {
      s_musicUpError = "当前板型不支持 SD 卡音乐";
      return;
    }
    if (!musicAudioSdMounted() && !musicAudioRemount()) {
      s_musicUpError = "SD 卡未挂载，请插入 FAT32 卡";
      return;
    }
    s_musicUpName = name;
    s_musicUpTarget = String(MUSIC_SD_DIR) + "/" + name;
    FILE *ex = fopen(s_musicUpTarget.c_str(), "rb");
    if (ex) {
      fclose(ex);
      /* 重名文件直接跳过，不覆盖 SD 卡上已有文件（音频 / 歌词一致）。
         不上传临时文件、不暂停当前播放，继续消费完 multipart 后返回 skipped。 */
      s_musicUpSkipped = true;
      return;
    }
    musicUploadSuspend();
    s_musicUpFp = fopen(MUSIC_SD_TMP_FILE, "wb");
    if (!s_musicUpFp) {
      musicUploadResume();
      s_musicUpError = "无法在 SD 卡 /music 创建文件";
    }
    return;
  }
  if (up.status == UPLOAD_FILE_WRITE) {
    if (!s_musicUpFp || !s_musicUpRequest) return;
    if (s_musicUpBytes + up.currentSize > MUSIC_MAX_UPLOAD_BYTES) {
      s_musicUpError = "文件过大（上限 64MB）";
      musicUploadCloseTmp();
      return;
    }
    if (up.currentSize) {
      const size_t wrote = fwrite(up.buf, 1, up.currentSize, s_musicUpFp);
      s_musicUpBytes += (uint32_t)wrote;
      if (wrote != up.currentSize) {
        s_musicUpError = "写入 SD 卡失败（可能已满）";
        musicUploadCloseTmp();
      }
    }
    return;
  }
  if (up.status == UPLOAD_FILE_END) {
    if (!s_musicUpRequest) return;
    s_musicUpFinished = true;
    if (s_musicUpSkipped) {
      remove(MUSIC_SD_TMP_FILE);
      return;
    }
    if (s_musicUpFp) {
      fflush(s_musicUpFp);
      fclose(s_musicUpFp);
      s_musicUpFp = nullptr;
    }
    if (!s_musicUpError.length()) {
      const bool isLrc = s_musicUpName.endsWith(".lrc") || s_musicUpName.endsWith(".LRC")
                      || s_musicUpName.endsWith(".txt") || s_musicUpName.endsWith(".TXT");
      if (s_musicUpBytes == 0) {
        s_musicUpError = "文件为空";
      } else if (isLrc && s_musicUpBytes > MUSIC_MAX_LRC_BYTES) {
        s_musicUpError = "歌词文件过大（上限 512KB）";
      } else {
        FILE *ex2 = fopen(s_musicUpTarget.c_str(), "rb");
        if (ex2) {
          /* 上传期间同名文件被其他操作创建：同样不覆盖，按跳过返回。 */
          fclose(ex2);
          s_musicUpSkipped = true;
        } else if (rename(MUSIC_SD_TMP_FILE, s_musicUpTarget.c_str()) != 0) {
          s_musicUpError = "保存到 SD 卡失败";
        }
      }
    }
    remove(MUSIC_SD_TMP_FILE);
    musicUploadResume();
    if (s_musicUpError.length()) return;
    s_musicUpOk = true;
    return;
  }
  if (up.status == UPLOAD_FILE_ABORTED) {
    if (s_musicUpRequest) {
      if (!s_musicUpError.length()) s_musicUpError = "上传中断";
      s_musicUpFinished = true;
      musicUploadCloseTmp();
      musicUploadResume();
    }
  }
}

static void handleMusicUploadDone() {
  if (!s_musicUpRequest) {
    sendError(400, "Expected multipart upload field 'file'");
    return;
  }
  if (s_musicUpSkipped && !s_musicUpError.length()) {
    const String name = s_musicUpName;
    const uint32_t bytes = s_musicUpBytes;
    s_musicUpRequest = false;
    s_musicUpFinished = false;
    s_musicUpOk = false;
    s_musicUpSkipped = false;
    String j;
    j.reserve(220);
    j += "{\"ok\":true,\"file\":\"" + jsonEscape(name) + "\"";
    j += ",\"bytes\":" + String((unsigned long)bytes);
    j += ",\"skipped\":true,\"reason\":\"exists\",\"replaced\":false";
    j += ",\"count\":" + String(musicAudioSdMounted() ? musicAudioTrackCount() : 0);
    j += "}";
    sendJson(200, j);
    return;
  }
  if (!s_musicUpOk) {
    const String err = s_musicUpError.length() ? s_musicUpError : String("上传失败");
    s_musicUpRequest = false;
    s_musicUpFinished = false;
    s_musicUpSkipped = false;
    musicUploadCloseTmp();
    musicUploadResume();
    sendError(500, err.c_str());
    return;
  }
  const bool replaced = s_musicUpReplaced;
  const uint32_t bytes = s_musicUpBytes;
  const String name = s_musicUpName;
  s_musicUpRequest = false;
  s_musicUpFinished = false;
  s_musicUpOk = false;
  s_musicUpSkipped = false;
  String j;
  j.reserve(220);
  j += "{\"ok\":true,\"file\":\"" + jsonEscape(name) + "\"";
  j += ",\"bytes\":" + String((unsigned long)bytes);
  j += ",\"replaced\":";
  j += replaced ? "true" : "false";
  j += ",\"count\":" + String(musicAudioSdMounted() ? musicAudioTrackCount() : 0);
  j += "}";
  sendJson(200, j);
}

static void handleApp() {
  if (server.method() == HTTP_GET) {
    sendJson(200, appJson());
    return;
  }
  if (server.method() != HTTP_POST) {
    sendError(405, "Use GET or POST");
    return;
  }
  String body = readBody();
  if (!applyAppJson(body, true)) {
    sendError(400, "Invalid app json");
    return;
  }
  sendJson(200, "{\"ok\":true,\"pushed\":\"" + jsonEscape(String(app.name)) + "\"}");
}

static void handleMask() {
  if (server.method() == HTTP_POST) {
    if (server.hasArg("side")) {
      app.maskSide = (uint8_t)constrain(server.arg("side").toInt(), 0, 5);
    }
    if (server.hasArg("percent")) {
      app.maskPercent = (uint8_t)constrain(server.arg("percent").toInt(), 0, 20);
    }
    saveConfig(appJson());
#if USE_FRAMEBUFFER
  #if defined(CO5300_DRIVER)
    amoledForceFull();
  #else
    displayS3ForceFull();
  #endif
#endif
  }
  String j = "{\"ok\":true";
  j += ",\"side\":" + String(app.maskSide);
  j += ",\"percent\":" + String(app.maskPercent);
  j += "}";
  sendJson(200, j);
}

static void handleScaleFill() {
  if (server.method() == HTTP_POST) {
    app.scaleFill = server.arg("on") == "1" ? 1 : 0;
    saveConfig(appJson());
    displaySetScaleFill(app.scaleFill);
    sceneEnter();
#if USE_FRAMEBUFFER
    #if defined(CO5300_DRIVER)
      amoledForceFull();
    #else
      displayS3ForceFull();
    #endif
#endif
  }
  String j = "{\"ok\":true,\"scaleFill\":";
  j += app.scaleFill ? "true" : "false";
  j += "}";
  sendJson(200, j);
}

static int8_t b64Value(char c) {
  if (c >= 'A' && c <= 'Z') return (int8_t)(c - 'A');
  if (c >= 'a' && c <= 'z') return (int8_t)(c - 'a' + 26);
  if (c >= '0' && c <= '9') return (int8_t)(c - '0' + 52);
  if (c == '+') return 62;
  if (c == '/') return 63;
  return -1;
}

/* 把 base64 文本解到 frameBits；返回解出的字节数，失败返回 -1 */
static int base64Decode(const String &src, uint8_t *dst, size_t dstLen) {
  size_t out = 0;
  uint32_t buf = 0;
  int bits = 0;
  for (size_t i = 0; i < src.length(); i++) {
    int8_t v = b64Value(src[i]);
    if (v < 0) continue;   // 跳过 '='、换行、空白
    buf = (buf << 6) | (uint32_t)v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (out >= dstLen) return -1;
      dst[out++] = (uint8_t)((buf >> bits) & 0xFF);
    }
  }
  return (int)out;
}

static void handleFrame() {
  if (server.method() != HTTP_POST) {
    sendError(405, "Use POST");
    return;
  }

  // ESP32 / ESP8266 的 WebServer 会把非表单 POST 的请求体放进 arg("plain")，
  // 但内部按 C 字符串处理，遇到 0x00 会截断，所以位图改用 base64 文本传输。
  String body = server.hasArg("plain") ? server.arg("plain") : readBody();
  const int expected = ((FRAME_BYTES + 2) / 3) * 4;

  if ((int)body.length() < expected) {
    server.sendHeader("Connection", "close");
    sendError(400, "Body must be base64 of a 12800-byte 1bpp 320x320 frame");
    return;
  }

  int got = base64Decode(body, frameBits, FRAME_BYTES);
  if (got != FRAME_BYTES) {
    Serial.printf("[frame] decode failed %d/%u\n", got, (unsigned)FRAME_BYTES);
    sendError(400, "Bad base64 frame");
    return;
  }

  // 保存位图
  File f = LittleFS.open("/frame.bin", "w");
  if (f) {
    f.write(frameBits, FRAME_BYTES);
    f.close();
    refreshStaticStatus();
  }

  // 颜色 / 参数来自 query string
  uint16_t fg = parseColor(server.arg("fg"), tft.color565(0, 235, 255));
  uint16_t bg = parseColor(server.arg("bg"), 0x0000);
  uint16_t accent = parseColor(server.arg("accent"), tft.color565(255, 45, 149));

  int fps = server.arg("fps").toInt();
  if (server.arg("fps").length() == 0) fps = 10;
  fps = constrain(fps, 1, 30);

  int bright = server.arg("brightness").toInt();
  if (server.arg("brightness").length() == 0) bright = app.brightness;
  bright = constrain(bright, 10, 100);

  String name = server.arg("name");
  if (name.length() == 0) name = "Hologram Text";

  String j;
  j.reserve(360);
  j += "{\"type\":\"SCENE6C51xGadLFrGw9uM\",\"name\":\"" + jsonEscape(name) + "\"";
  j += ",\"fps\":" + String(fps);
  j += ",\"brightness\":" + String(bright);
  j += ",\"fg\":\"" + hexColor(fg) + "\"";
  j += ",\"bg\":\"" + hexColor(bg) + "\"";
  j += ",\"accent\":\"" + hexColor(accent) + "\"}";

  if (!applyAppJson(j, true)) {
    sendError(409, "Text scene is not compiled in this firmware");
    return;
  }

  sendJson(200, "{\"ok\":true,\"bytes\":" + String(FRAME_BYTES) + "}");
}

/* 实时打字：浏览器端键盘元素把当前文本 POST 到这里；元素 keyboard_typing.h
   读取 typing_live 的出生时间做逐字淡入 / 闲置淡出 / 粒子消散。不持久化。 */
static void handleTyping() {
  String body = readBody();
  if (!body.length()) {
    sendError(400, "Missing body");
    return;
  }
  String text = jsonStrExact(body, "text", "");
  typingLiveSetUtf8(text.c_str());
  sendJson(200, "{\"ok\":true,\"count\":" + String(typingLiveCount()) +
                    ",\"revision\":" + String(typingLiveRevision()) + "}");
}

static void handleBrightness() {
  int v = constrain(server.arg("value").toInt(), 10, 100);
  if (server.arg("value").length() == 0) {
    sendError(400, "Missing value");
    return;
  }
  app.brightness = (uint8_t)v;
#if defined(CO5300_DRIVER)
  amoledSetBrightness(app.brightness);
#endif
  saveConfig(appJson());
  sendJson(200, "{\"ok\":true,\"brightness\":" + String(app.brightness) + "}");
}

static const char INDEX_HTML[] PROGMEM = R"HTML(
<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CyberPrism</title>
<style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08090c;color:#f5f5f7;
font-family:-apple-system,"Segoe UI","PingFang SC",sans-serif}
main{width:min(560px,88vw);padding:40px;border:1px solid #26262b;border-radius:22px;background:#121216;
box-shadow:0 24px 80px rgba(0,0,0,.6)}
.eyebrow{font:600 11px/1 ui-monospace,monospace;letter-spacing:.18em;color:#5eead4;text-transform:uppercase}
h1{margin:12px 0 8px;font-size:40px;letter-spacing:-.04em}
p{color:#a1a1aa;line-height:1.6;margin:0 0 22px}
.row{display:flex;justify-content:space-between;padding:10px 0;border-top:1px solid #26262b;font-size:14px}
.row b{font-family:ui-monospace,monospace;font-weight:500}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#34d399;margin-right:8px;
box-shadow:0 0 12px #34d399}
code{color:#5eead4}
</style></head><body><main>
<div class="eyebrow"><span class="dot"></span>CyberPrism online</div>
<h1>悬空显示已就绪</h1>
<p>这块屏幕正在运行：<b id="app">—</b><br>请在电脑上运行 <code>npm start</code>，打开管理界面，把应用实时推送到棱镜。</p>
<div class="row"><span>IP 地址</span><b id="ip">—</b></div>
<div class="row"><span>固件版本</span><b>__VERSION__</b></div>
<div class="row"><span>分辨率</span><b>__RES__</b></div>
<div class="row"><span>可用内存</span><b id="heap">—</b></div>
</main><script>
async function tick(){try{const r=await fetch('/api/status');const s=await r.json();
document.getElementById('app').textContent=s.app;
document.getElementById('ip').textContent=s.ip;
document.getElementById('heap').textContent=(s.heap/1024).toFixed(1)+' KB';
}catch(e){}}
tick();setInterval(tick,3000);
</script></body></html>
)HTML";

static void handleRoot() {
#if defined(ESP32)
  String page = String(INDEX_HTML);
#else
  String page = FPSTR(INDEX_HTML);
#endif
  page.replace("__VERSION__", FW_VERSION);
  page.replace("__RES__", String(SCR_W) + " × " + String(SCR_H));
  server.send(200, "text/html; charset=utf-8", page);
}

/* ------------------------------- Wi-Fi / 启动 ------------------------------- */

static void splash(const String &line1, const String &line2, const String &line3) {
#if defined(CO5300_DRIVER)
  if (!gfxSprite) return;
#if defined(CO5300_WAVESHARE)
  auto splashColor = [](uint16_t c) -> uint16_t { return __builtin_bswap16(c); };
#else
  auto splashColor = [](uint16_t c) -> uint16_t { return c; };
#endif
  const int splashW = gfxSprite->width();
  const int splashH = gfxSprite->height();
  const int splashX = (18 * splashW + 160) / 320;
  const int splashTitleY = (40 * splashH + 160) / 320;
  const int splashVersionY = (76 * splashH + 160) / 320;
  const int splashLine1Y = (112 * splashH + 160) / 320;
  const int splashLine2Y = (132 * splashH + 160) / 320;
  const int splashLine3Y = (152 * splashH + 160) / 320;
  const uint8_t splashTitleSize = splashW >= 400 ? 3 : 2;
  const uint8_t splashBodySize = splashW >= 400 ? 2 : 1;
  gfxSprite->fillScreen(TFT_BLACK);
  gfxSprite->setTextColor(splashColor(TFT_WHITE), splashColor(TFT_BLACK));
  gfxSprite->setTextSize(splashTitleSize);
  gfxSprite->setCursor(splashX, splashTitleY);
  gfxSprite->println("CYBER PRISM");
  gfxSprite->setTextSize(splashBodySize);
  gfxSprite->setTextColor(splashColor(TFT_DARKGREY), splashColor(TFT_BLACK));
  gfxSprite->setCursor(splashX, splashVersionY);
  gfxSprite->println("v" + String(FW_VERSION));
  gfxSprite->setTextColor(splashColor(TFT_CYAN), splashColor(TFT_BLACK));
  gfxSprite->setCursor(splashX, splashLine1Y);
  gfxSprite->println(line1);
  gfxSprite->setCursor(splashX, splashLine2Y);
  gfxSprite->println(line2);
  gfxSprite->setCursor(splashX, splashLine3Y);
  gfxSprite->println(line3);
  amoledForceFull();
  amoledPresent();
#else
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextSize(2);
  tft.setCursor(18, 40);
  tft.println("CYBER PRISM");
  tft.setTextSize(1);
  tft.setTextColor(TFT_DARKGREY, TFT_BLACK);
  tft.setCursor(18, 76);
  tft.println("v" + String(FW_VERSION));
  tft.setTextColor(TFT_CYAN, TFT_BLACK);
  tft.setCursor(18, 112);
  tft.println(line1);
  tft.setCursor(18, 132);
  tft.println(line2);
  tft.setCursor(18, 152);
  tft.println(line3);
#endif
}

static bool connectWifi() {
  WiFi.mode(WIFI_STA);
#if defined(ESP32)
  WiFi.setHostname(MDNS_HOST);
#else
  WiFi.hostname(MDNS_HOST);
#endif
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 15000) {
    delay(250);
    Serial.print('.');
    yield();
  }
  Serial.println();
  return WiFi.status() == WL_CONNECTED;
}

static void startAP() {
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS);
  Serial.printf("[wifi] AP mode, IP %s\n", WiFi.softAPIP().toString().c_str());
}

static void startMdns() {
  mdnsReady = MDNS.begin(MDNS_HOST);
  if (mdnsReady) {
    MDNS.addService("http", "tcp", 80);
    Serial.printf("[mdns] http://%s.local\n", MDNS_HOST);
  }
}

/* ------------------------------- Arduino 生命周期 ------------------------------- */

static void applyPanelInversion() {
#if defined(CO5300_DRIVER)
  #ifdef TFT_INVERSION_ON
    amoledSetInvert(true);
    delay(10);
  #endif
#else
  #ifdef TFT_INVERSION_ON
    tft.writecommand(0x21);
    delay(10);
  #endif
  #ifdef TFT_INVERSION_OFF
    tft.writecommand(0x20);
    delay(10);
  #endif
#endif
}

static void panelVendorInit() {
  tft.writecommand(0x11); delay(120);
  tft.writecommand(0x36); tft.writedata(0x48);
  tft.writecommand(0x3A); tft.writedata(0x55);
  tft.writecommand(0xF0); tft.writedata(0xC3);
  tft.writecommand(0xF0); tft.writedata(0x96);
  tft.writecommand(0xB4); tft.writedata(0x01);
  tft.writecommand(0xB7); tft.writedata(0xC6);
  tft.writecommand(0xB9); tft.writedata(0x02);
  tft.writecommand(0xC0); tft.writedata(0xF0); tft.writedata(0x65);
  tft.writecommand(0xC1); tft.writedata(0x15);
  tft.writecommand(0xC2); tft.writedata(0xAF);
  tft.writecommand(0xC5); tft.writedata(0x22);
  tft.writecommand(0xE8);
  tft.writedata(0x40); tft.writedata(0x8A); tft.writedata(0x00); tft.writedata(0x00);
  tft.writedata(0x29); tft.writedata(0x19); tft.writedata(0xA5); tft.writedata(0x33);
  tft.writecommand(0xE0);
  const uint8_t gp[14] = {0xD0, 0x04, 0x08, 0x09, 0x08, 0x15, 0x2F,
                          0x42, 0x46, 0x28, 0x15, 0x16, 0x29, 0x2D};
  for (uint8_t v : gp) tft.writedata(v);
  tft.writecommand(0xE1);
  const uint8_t gn[14] = {0xD0, 0x04, 0x09, 0x09, 0x08, 0x15, 0x2E,
                          0x46, 0x46, 0x28, 0x15, 0x15, 0x29, 0x2D};
  for (uint8_t v : gn) tft.writedata(v);
  tft.writecommand(0xF0); tft.writedata(0x3C);
  tft.writecommand(0xF0); tft.writedata(0x69);
  delay(120);
  tft.writecommand(0x29);
  applyPanelInversion();
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n\n=== CyberPrism ===");

#if defined(CO5300_DRIVER)
  if (!amoledBegin()) {
    Serial.println("[amoled] init failed, screen may stay blank");
  }
  if (!amoledCreateFramebuffer()) {
    Serial.println("[amoled] PSRAM framebuffer allocation failed");
  } else {
    Serial.printf("[amoled] PSRAM framebuffer ok, free psram=%u\n", (unsigned)ESP.getFreePsram());
  }
#else
  tft.init();
#if defined(ESP32)
  // 经典 ESP32 启用 SPI DMA：pushImage/pushSprite 走 DMA，配合高 SPI 频率
  // 让整帧重绘更快，接近无闪烁（ESP8266 无此能力，跳过）。
  //
  // 注意：ESP32-S3 上 TFT_eSPI 2.5.44 的 DMA 会接管 SPI 通道，表现为调用后
  // 所有绘制都发不到屏幕（画面冻结在调用前的内容），所以 S3 暂不启用 DMA。
  // 如后续升级 TFT_eSPI 并确认 S3 DMA 正常，可在这里放开。
  #if !defined(CONFIG_IDF_TARGET_ESP32S3)
    tft.initDMA();
  #endif
#endif
#if PANEL_VENDOR_INIT
  panelVendorInit();
#endif
  tft.setRotation(SCREEN_ROTATION);
  applyPanelInversion();
#if TFT_Y_OFFSET > 0
  // 320×320 面板在 320×480 GRAM 中的显示窗口偏移
  tft.setViewport(0, TFT_Y_OFFSET, SCR_W, SCR_H);
#endif
  tft.fillScreen(TFT_BLACK);
#endif
  // 自动探测 QMI8658 / BOOT：支持的板型启用 IMU 倾斜、摇一摇快扇与按键，
  // 其他板型自动退回合成慢摆（不访问 I2C / GPIO0）。
  bflyLiveBegin();
  splash("Booting...", "", "");

#if USE_FRAMEBUFFER && !defined(CO5300_DRIVER)
  // 先把 320×320 帧缓冲分配好（PSRAM），之后场景绘制都进帧缓冲，不再直接刷屏
  if (displayS3CreateFramebuffer()) {
    Serial.printf("[fb] PSRAM framebuffer ok, free psram=%u\n", (unsigned)ESP.getFreePsram());
  } else {
    Serial.println("[fb] framebuffer allocation failed");
  }
#endif

  if (!LittleFS.begin()) {
    Serial.println("[fs] LittleFS mount failed, formatting...");
    LittleFS.format();
    LittleFS.begin();
  }

  loadStored();
  refreshStaticStatus();
  splash("Connecting Wi-Fi", WIFI_SSID, "Please wait...");

  bool online = connectWifi();
  if (online) {
    Serial.printf("[wifi] connected, IP %s\n", WiFi.localIP().toString().c_str());
    splash("Wi-Fi connected", WiFi.localIP().toString(), "http://" MDNS_HOST ".local");
    configTime(8 * 3600, 0, "ntp.aliyun.com", "cn.pool.ntp.org", "pool.ntp.org");
  } else {
    startAP();
    splash("AP mode", "SSID: " AP_SSID, "http://192.168.4.1");
  }
  startMdns();

  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/ping", HTTP_GET, handlePing);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.on("/api/perf", HTTP_GET, handlePerf);
  server.on("/api/perf", HTTP_POST, handlePerf);
  server.on("/api/app", HTTP_GET, handleApp);
  server.on("/api/app", HTTP_POST, handleApp);
  server.on("/api/mask", HTTP_GET, handleMask);
  server.on("/api/mask", HTTP_POST, handleMask);
  server.on("/api/scale", HTTP_GET, handleScaleFill);
  server.on("/api/scale", HTTP_POST, handleScaleFill);
#if defined(ESP32)
  // 让 WebServer 保存 Content-Length（默认不保存；ESP8266 的 collectHeaders 签名不同，省略）
  static const char *collectedHeaders[] = {"Content-Length"};
  server.collectHeaders(collectedHeaders, 1);
#endif

  server.on("/api/frame", HTTP_POST, handleFrame);
  server.on("/api/brightness", HTTP_POST, handleBrightness);
  server.on("/api/typing", HTTP_POST, handleTyping);
  // music-ring 首页场景：SD 曲库状态 / 本地目录音乐上传 / 重扫
  server.on("/api/music/status", HTTP_GET, handleMusicStatus);
  server.on("/api/music/reload", HTTP_POST, handleMusicReload);
  server.on("/api/music/upload", HTTP_POST, handleMusicUploadDone, handleMusicUpload);
  server.on("/api/music/control", HTTP_POST, handleMusicControl);
  server.on("/api/music/delete", HTTP_POST, handleMusicDelete);
  server.on("/api/music/files", HTTP_GET, handleMusicFiles);
  // 中键轮播：已保存完整配置的已烧录场景；中键短按与 /api/scene/next 等价。
  server.on("/api/scene/playlist", HTTP_GET, handleScenePlaylist);
  server.on("/api/scene/next", HTTP_POST, handleSceneNext);
  server.on("/api/scene/forget", HTTP_POST, handleSceneForget);
  server.on("/api/panel/invert", HTTP_GET, []() {
    bool on = server.arg("on") == "1";
#if defined(CO5300_DRIVER)
    amoledSetInvert(on);
    sendJson(200, String("{\"ok\":true,\"invert\":") + (on ? "true" : "false") + "}");
    return;
#else
#if USE_FRAMEBUFFER
    if (displayS3Active()) {
      sendError(400, "Framebuffer mode, restart board to re-init panel");
      return;
    }
#endif
    tft.writecommand(on ? 0x21 : 0x20);
    sendJson(200, String("{\"ok\":true,\"invert\":") + (on ? "true" : "false") + "}");
#endif
  });
  server.on("/api/panel/init", HTTP_GET, []() {
#if defined(CO5300_DRIVER)
    sendError(400, "CO5300 QSPI panel, restart board to re-init");
    return;
#else
#if USE_FRAMEBUFFER
    if (displayS3Active()) {
      sendError(400, "Framebuffer mode, restart board to re-init panel");
      return;
    }
#endif
    panelVendorInit();
    tft.setRotation(SCREEN_ROTATION);
    applyPanelInversion();
#if TFT_Y_OFFSET > 0
    tft.setViewport(0, TFT_Y_OFFSET, SCR_W, SCR_H);
#endif
    sendJson(200, "{\"ok\":true}");
#endif
  });

  server.onNotFound([]() {
    addCors();
    if (server.method() == HTTP_OPTIONS) {
      server.send(204, "text/plain", "");
    } else {
      server.send(404, "application/json", "{\"ok\":false,\"error\":\"Not found\"}");
    }
  });

  server.begin();
  Serial.println("[http] server started");

  // SD 卡 / ES8311 / I2S / 曲库：Waveshare 板启用，其它板 no-op。初始化时不自动播放，
  // 只有 music-ring 元素每帧 musicAudioMarkActive() 后才会开始出声。
  musicAudioInit();
  // 中间 PWR 键走 AXP2101 PMU（共享 I2C）；只读短按，长按保留 PMU 关机。
  pwrKeyBegin();

  delay(1200);
#if !defined(CO5300_DRIVER)
  tft.fillScreen(TFT_BLACK);
#endif
#if USE_FRAMEBUFFER
  // 启动画面与 Wi-Fi 提示都完成后，再把像素写入交给 IDF SPI + DMA
  #if defined(CO5300_DRIVER)
    // QSPI 面板已在 setup 开头初始化；这里只需清空场景
  #else
    if (!displayS3Begin()) {
      Serial.println("[fb] spi takeover failed, screen may stay blank");
    }
  #endif
#endif
  // 清掉启动画面后重建场景背景
  sceneEnter();
#if defined(CO5300_DRIVER)
  amoledForceFull();
#endif
  lastFrameMs = millis();
  frameInterval = 1000 / app.fps;

  Serial.printf("[app] running %s @ %u fps\n", app.name, app.fps);
}

void loop() {
  server.handleClient();
#if defined(ESP8266)
  if (mdnsReady) MDNS.update();
#endif

  uint32_t now = millis();
  /* BOOT / IO18(KEY3) 键用中断锁存边沿，每轮 loop 都消费一次；不能只在帧节拍里
     轮询——线条鱼等场景一帧渲染+推屏约 60ms，短按可能落在两次帧轮询之间。 */
  bflyLiveButtonPoll(now);
  /* 中间 PWR 键：轮询 AXP2101 的 PWRON 事件（短按 → 下一个已保存配置场景）。 */
  static uint32_t pwrPollMs = 0;
  if ((uint32_t)(now - pwrPollMs) >= 15u) {
    pwrPollMs = now;
    if (pwrKeyPoll() & PWR_KEY_EVENT_SHORT) {
      if (!switchToNextSavedScene()) {
        Serial.println("[pwrkey] short press: no other saved scene");
      }
    }
  }
  if (now - lastFrameMs >= frameInterval) {
    uint32_t dt = now - lastFrameMs;
    lastFrameMs = now;
    uint32_t tRender = 0;
    uint32_t tPush = 0;
    // 呼吸蝴蝶的 IMU / BOOT 状态与受惊快扇计时（所有场景每帧更新一次）。
    bflyLiveTick(now, dt);
#if USE_FRAMEBUFFER
    tRender = micros();
    sceneTick(now, dt);
    tRender = micros() - tRender;
    tPush = micros();
#if defined(CO5300_DRIVER)
  #if defined(CO5300_WAVESHARE)
    // 全屏呼吸蝴蝶场景在 Waveshare 原生 480×480 下自动走 40 行条带推屏；
    // 缩放填充 / 遮罩 / 其他场景自动退回普通 80×80 分块推送。
    if (!amoledPresentButterflyStrips()) amoledPresent();
  #else
    amoledPresent();
  #endif
#else
    displayS3Present();
#endif
    tPush = micros() - tPush;
    static uint32_t dbgFrames = 0, dbgRenderUs = 0, dbgPushUs = 0, dbgStart = 0, dbgMaxDt = 0;
    dbgFrames++;
    dbgRenderUs += tRender;
    dbgPushUs += tPush;
    if (dt > dbgMaxDt) dbgMaxDt = dt;
    if (!dbgStart) dbgStart = now;
    if (now - dbgStart > 4000) {
      const float winSec = (now - dbgStart) / 1000.0f;
      sStatFps = winSec > 0.0f ? (dbgFrames / winSec) : 0.0f;
      sStatRenderMs = dbgRenderUs / 1000.0f / dbgFrames;
      sStatPushMs = dbgPushUs / 1000.0f / dbgFrames;
      sStatMaxGapMs = (float)dbgMaxDt;
      if (perfSerial) {
        Serial.printf("[perf] fps=%.1f render=%ums push=%ums maxgap=%ums heap=%u\n",
                      sStatFps,
                      (unsigned)sStatRenderMs,
                      (unsigned)sStatPushMs,
                      (unsigned)dbgMaxDt,
                      (unsigned)ESP.getFreeHeap());
      }
      dbgFrames = 0; dbgRenderUs = 0; dbgPushUs = 0; dbgMaxDt = 0; dbgStart = now;
    }
#else
    tRender = micros();
    sceneTick(now, dt);
    tRender = micros() - tRender;
#endif
    if (perfSerial) {
      Serial.printf("[frame] fps=%.1f render=%.2f push=%.2f\n",
                    dt ? 1000.0f / (float)dt : 0.0f,
                    tRender / 1000.0f,
                    tPush / 1000.0f);
    }
  }

  if (perfSerial && now - lastStatusLog > 15000) {
    lastStatusLog = now;
    Serial.printf("[stats] heap=%u rssi=%d app=%s\n",
                  ESP.getFreeHeap(), WiFi.RSSI(), app.type);
  }

  yield();
}
