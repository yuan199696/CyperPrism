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

#if defined(ESP32)
  #include <WiFi.h>
  #include <WebServer.h>
  #include <ESPmDNS.h>
  #include "esp_ota_ops.h"
  // TFT_eSPI 在包含 FS.h 前定义了 FS_NO_GLOBALS，导致全局 File 不可见；这里补回来
  using fs::File;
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
  j.reserve(1100);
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
  j += ",\"custom\":\"" + jsonEscape(String(app.custom)) + "\"";
  j += "}";
  return j;
}

static void saveConfig(const String &json) {
  File f = LittleFS.open("/app.json", "w");
  if (!f) return;
  f.print(json);
  f.close();
}

static bool knownType(const String &t) {
  return sceneKnown(t.c_str());
}

static bool applyAppJson(const String &body, bool persist) {
  if (body.length() == 0 || body.length() > 2048) return false;

  String type = jsonStr(body, "type", "");
  type.trim();
  if (!knownType(type)) return false;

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

  // 自定义场景：解析 "shape,motion,x,y,size,color,speed,phase;..."
  setCustomScene(jsonStr(body, "custom", ""));

  frameInterval = 1000 / app.fps;
  lastFrameMs = millis();

  // 参数变化后重新初始化场景
  sceneEnter();
#if USE_FRAMEBUFFER
  displayS3ForceFull();   // 场景切换后整屏刷新一次
#endif

  if (persist) saveConfig(body);

  Serial.printf("[app] %s (%s) fps=%u bright=%u\n",
                app.name, app.type, app.fps, app.brightness);
  return true;
}

static void loadStored() {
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
      if (applyAppJson(body, false)) {
        Serial.println("[fs] app.json restored");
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
  sceneEnter();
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

static void handleStatus() {
  addCors();
  int rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;
  String j;
  j.reserve(680);
  j += "{\"ok\":true,\"device\":\"CyberPrism\",\"version\":\"" + String(FW_VERSION) + "\"";
  j += ",\"ip\":\"" + (WiFi.getMode() == WIFI_AP ? WiFi.softAPIP().toString() : WiFi.localIP().toString()) + "\"";
  j += ",\"app\":\"" + jsonEscape(String(app.name)) + "\"";
  j += ",\"type\":\"" + String(app.type) + "\"";
  j += ",\"fps\":" + String(app.fps);
  j += ",\"brightness\":" + String(app.brightness);
  j += ",\"rssi\":" + String(rssi);
  j += ",\"uptime\":" + String((uint32_t)(millis() / 1000));
  j += ",\"clock\":" + String(time(nullptr) > 1600000000 ? "true" : "false");

  // 资源占用（网页首页「设备空间」面板用）
  j += ",\"chip\":\"" + String(CHIP_NAME) + "\"";
  j += ",\"cpu\":" + String(ESP.getCpuFreqMHz());
  j += ",\"heap\":" + String(ESP.getFreeHeap());
#if defined(ESP32)
  j += ",\"heapTotal\":" + String(ESP.getHeapSize());
  j += ",\"psram\":" + String(ESP.getFreePsram());
  j += ",\"psramTotal\":" + String(ESP.getPsramSize());
#else
  j += ",\"heapTotal\":" + String((uint32_t)(0x3FFFC000UL - (uint32_t)_heap_start));
  j += ",\"psram\":0,\"psramTotal\":0";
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
  j += ",\"perf\":" + String(perfSerial ? "true" : "false");
  j += "}";
  server.send(200, "application/json; charset=utf-8", j);
}

/* 帧性能监视：开启后 loop 里逐帧打印 [frame] 日志；默认关闭。 */
static void handlePerf() {
  perfSerial = server.arg("on") == "1";
  sendJson(200, String("{\"ok\":true,\"perf\":") + (perfSerial ? "true" : "false") + "}");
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

static void handleBrightness() {
  int v = constrain(server.arg("value").toInt(), 10, 100);
  if (server.arg("value").length() == 0) {
    sendError(400, "Missing value");
    return;
  }
  app.brightness = (uint8_t)v;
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
#ifdef TFT_INVERSION_ON
  tft.writecommand(0x21);
  delay(10);
#endif
#ifdef TFT_INVERSION_OFF
  tft.writecommand(0x20);
  delay(10);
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
  splash("Booting...", "", "");

#if USE_FRAMEBUFFER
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
#if defined(ESP32)
  // 让 WebServer 保存 Content-Length（默认不保存；ESP8266 的 collectHeaders 签名不同，省略）
  static const char *collectedHeaders[] = {"Content-Length"};
  server.collectHeaders(collectedHeaders, 1);
#endif

  server.on("/api/frame", HTTP_POST, handleFrame);
  server.on("/api/brightness", HTTP_POST, handleBrightness);
  server.on("/api/panel/invert", HTTP_GET, []() {
#if USE_FRAMEBUFFER
    if (displayS3Active()) {
      sendError(400, "Framebuffer mode, restart board to re-init panel");
      return;
    }
#endif
    bool on = server.arg("on") == "1";
    tft.writecommand(on ? 0x21 : 0x20);
    sendJson(200, String("{\"ok\":true,\"invert\":") + (on ? "true" : "false") + "}");
  });
  server.on("/api/panel/init", HTTP_GET, []() {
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

  delay(1200);
  tft.fillScreen(TFT_BLACK);
#if USE_FRAMEBUFFER
  // 启动画面与 Wi-Fi 提示都完成后，再把像素写入交给 IDF SPI + DMA
  if (!displayS3Begin()) {
    Serial.println("[fb] spi takeover failed, screen may stay blank");
  }
#endif
  // 清掉启动画面后重建场景背景
  sceneEnter();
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
  if (now - lastFrameMs >= frameInterval) {
    uint32_t dt = now - lastFrameMs;
    lastFrameMs = now;
    uint32_t tRender = 0;
    uint32_t tPush = 0;
#if USE_FRAMEBUFFER
    tRender = micros();
    sceneTick(now, dt);
    tRender = micros() - tRender;
    tPush = micros();
    displayS3Present();
    tPush = micros() - tPush;
    static uint32_t dbgFrames = 0, dbgRenderUs = 0, dbgPushUs = 0, dbgStart = 0;
    dbgFrames++;
    dbgRenderUs += tRender;
    dbgPushUs += tPush;
    if (!dbgStart) dbgStart = now;
    if (now - dbgStart > 4000) {
      if (perfSerial) {
        Serial.printf("[perf] fps=%.1f render=%ums push=%ums heap=%u\n",
                      dbgFrames * 1000.0f / (now - dbgStart),
                      dbgRenderUs / dbgFrames / 1000,
                      dbgPushUs / dbgFrames / 1000,
                      (unsigned)ESP.getFreeHeap());
      }
      dbgFrames = 0; dbgRenderUs = 0; dbgPushUs = 0; dbgStart = now;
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

  if (now - lastStatusLog > 15000) {
    lastStatusLog = now;
    Serial.printf("[stats] heap=%u rssi=%d app=%s\n",
                  ESP.getFreeHeap(), WiFi.RSSI(), app.type);
  }

  yield();
}
