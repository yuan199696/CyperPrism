/**
 * 呼吸蝴蝶 · 设备能力与 96 粒子共享状态池。
 *
 * 仅在参考工程对应的 Waveshare ESP32-S3-Touch-AMOLED-2.16 上启用 IMU / BOOT：
 * 探测不到 QMI8658 时自动退回慢速合成摆动；GPIO0 在非 Waveshare 配置里可能被
 * 显示总线占用，所以 BOOT 按键只在 CO5300_WAVESHARE 板型启用。
 */
#include "butterfly_live.h"
#include "scene_gfx.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

#if defined(CO5300_WAVESHARE) && defined(ESP32)
  #include <Wire.h>
  #define BFLY_LIVE_IMU_PROBE 1
#else
  #define BFLY_LIVE_IMU_PROBE 0
#endif

#define BFLY_QMI_ADDR   0x6B
#define BFLY_BOOT_PIN   0
#define BFLY_KEY3_PIN   18   /* Waveshare IO18 / KEY3 用户键（active low，10K 上拉） */
#define BFLY_SHAKE_G    1.75f
#define BFLY_SHAKE_COOLDOWN_MS 900u
#define BFLY_BTN_LONG_MS 600u
#define BFLY_BTN_COOLDOWN_MS 300u
#define BFLY_BTN_DOUBLE_MS 650u
#define BFLY_BTN_DEBOUNCE_MS 25u

/* 安装方向不同导致倾斜反向时，可改这两个符号（默认与参考工程一致）。 */
#ifndef BFLY_IMU_PITCH_SIGN
  #define BFLY_IMU_PITCH_SIGN (+1.0f)
#endif
#ifndef BFLY_IMU_ROLL_SIGN
  #define BFLY_IMU_ROLL_SIGN (+1.0f)
#endif

/* ---------------- 交互 / 姿态状态 ---------------- */
static bool s_live_begun = false;
static bool s_imu_ok = false;
static bool s_btn_ok = false;
static float s_roll = 0.0f;
static float s_pitch = 0.0f;
static float s_burst = 0.0f;         /* 0..1.2s 剩余快扇时间 */
static float s_burst_integral = 0.0f;
static int s_mirror = 1;
static int s_halo_override = -1;
static int s_last_halo = 1;
static uint32_t s_btn_prev = 1;
static uint32_t s_btn_down_ms = 0;
static uint32_t s_btn_action_ms = 0;
static uint32_t s_shake_ms = 0;

/* 通用 BOOT 事件计数器（单调递增，不随场景清零；供新元素消费）。 */
static uint32_t s_short_count = 0;
static uint32_t s_long_count = 0;
static uint32_t s_double_count = 0;
static uint32_t s_last_short_ms = 0;
static bool s_have_short = false;
static uint32_t s_scene_epoch = 0;
static bool s_bfly_seen = false;       /* 最近是否渲染过蝴蝶（BOOT 的辉光/镜像只作用于蝴蝶场景） */
static uint32_t s_bfly_seen_ms = 0;

/* BOOT / KEY3 的中断锁存边沿（在帧渲染阻塞期间也不会漏按）。 */
static bool s_boot_down_flag = false;
static uint32_t s_key3_action_ms = 0;
static uint32_t s_key3_down_ms = 0;
static bool s_key3_down_flag = false;
static uint32_t s_key3_short_count = 0;
static uint32_t s_key3_long_count = 0;
#if BFLY_LIVE_IMU_PROBE
static volatile uint8_t  s_boot_down_latch = 0;
static volatile uint8_t  s_boot_up_latch = 0;
static volatile uint32_t s_boot_down_evt_ms = 0;
static volatile uint32_t s_boot_up_evt_ms = 0;
static volatile uint32_t s_boot_isr_last = 0;
static volatile uint8_t  s_key3_down_latch = 0;
static volatile uint8_t  s_key3_up_latch = 0;
static volatile uint32_t s_key3_down_evt_ms = 0;
static volatile uint32_t s_key3_up_evt_ms = 0;
static volatile uint32_t s_key3_isr_last = 0;

static void IRAM_ATTR bflyBootIsr() {
  const uint32_t ms = millis();
  if ((uint32_t)(ms - s_boot_isr_last) < BFLY_BTN_DEBOUNCE_MS) return;
  s_boot_isr_last = ms;
  if (digitalRead(BFLY_BOOT_PIN) == 0) {
    s_boot_down_evt_ms = ms;
    s_boot_down_latch = 1;
  } else {
    s_boot_up_evt_ms = ms;
    s_boot_up_latch = 1;
  }
}

static void IRAM_ATTR bflyKey3Isr() {
  const uint32_t ms = millis();
  if ((uint32_t)(ms - s_key3_isr_last) < BFLY_BTN_DEBOUNCE_MS) return;
  s_key3_isr_last = ms;
  if (digitalRead(BFLY_KEY3_PIN) == 0) {
    s_key3_down_evt_ms = ms;
    s_key3_down_latch = 1;
  } else {
    s_key3_up_evt_ms = ms;
    s_key3_up_latch = 1;
  }
}
#endif

/* ---------------- 96 颗共享粒子池 ---------------- */
typedef struct {
  float x, y, vx, vy;
  float age, life, size, grav;
  float r, g, b, ph;
  int owner;
} bfly_particle_t;

static bfly_particle_t s_pool[BFLY_LIVE_POOL_MAX];
static int s_pool_n = 0;
static float s_pool_last_tt = -1.0f;
static float s_pool_dt = 0.0f;
static float s_pacc[BFLY_LIVE_OWNERS];
static int s_pwing[BFLY_LIVE_OWNERS];

static float s_cfg_override[BFLY_LIVE_CFG_LEN];
static bool s_cfg_override_ok = false;

static inline int bfly_owner_slot(int owner) {
  if (owner < 0) return 0;
  return owner % BFLY_LIVE_OWNERS;
}

void bflyPoolReset() {
  s_pool_n = 0;
  s_pool_last_tt = -1.0f;
  s_pool_dt = 0.0f;
  memset(s_pacc, 0, sizeof(s_pacc));
  memset(s_pwing, 0, sizeof(s_pwing));
}

void bflyPoolClearOwner(int owner) {
  for (int i = 0; i < s_pool_n; i++) {
    if (s_pool[i].owner != owner) continue;
    s_pool[i] = s_pool[s_pool_n - 1];
    s_pool_n--;
    i--;
  }
  s_pacc[bfly_owner_slot(owner)] = 0.0f;
}

int bflyPoolCount() { return s_pool_n; }

void bflyLiveSetCsvConfig(const char *csv) {
  s_cfg_override_ok = false;
  if (!csv || !csv[0]) return;
  int n = bflyParseCsvConfig(csv, s_cfg_override, BFLY_LIVE_CFG_LEN);
  if (n == BFLY_LIVE_CFG_LEN) s_cfg_override_ok = true;
}

const float *bflyLiveConfigOverride() {
  return s_cfg_override_ok ? s_cfg_override : nullptr;
}

static int s_size_override = 0;

void bflyLiveSetSizeOverride(int size) {
  s_size_override = (size >= 16 && size <= 160) ? size : 0;
}

int bflyLiveSizeOverride() {
  return s_size_override;
}

int bflyParseCsvConfig(const char *csv, float *out, int maxValues) {
  if (!csv || !out || maxValues <= 0) return 0;
  int count = 0;
  const char *p = csv;
  while (*p && count < maxValues) {
    while (*p == ' ' || *p == '\t') p++;
    if (!*p) break;
    char *end = nullptr;
    float v = strtof(p, &end);
    if (end == p) break;
    out[count++] = v;
    p = end;
    while (*p == ' ' || *p == '\t') p++;
    if (*p == ',') {
      p++;
    } else {
      break;
    }
  }
  return count;
}

static void bfly_pool_advance(float dt) {
  if (dt <= 0.0f) return;
  if (dt > 0.1f) dt = 0.1f;
  const float drag = expf(-1.1f * dt);
  for (int i = 0; i < s_pool_n; i++) {
    bfly_particle_t *q = &s_pool[i];
    q->age += dt;
    if (q->age >= q->life) {
      s_pool[i] = s_pool[s_pool_n - 1];
      s_pool_n--;
      i--;
      continue;
    }
    q->vx *= drag;
    q->vy = q->vy * drag - q->grav * dt;
    q->x += q->vx * dt;
    q->y += q->vy * dt;
  }
}

float bflyPoolUseFrame(float tt) {
  if (!(tt > -100000.0f)) tt = 0.0f;
  if (s_pool_last_tt < -1000.0f) {
    s_pool_last_tt = tt;
    s_pool_dt = 0.0f;
    return 0.0f;
  }
  float diff = tt - s_pool_last_tt;
  if (diff < -0.001f || diff > 0.5f) {
    /* 场景重启 / 长时间停顿：清池，避免旧粒子在屏幕上瞬移。 */
    bflyPoolReset();
    s_pool_last_tt = tt;
    s_pool_dt = 0.0f;
    return 0.0f;
  }
  if (diff > 0.0001f) {
    s_pool_dt = diff > 0.1f ? 0.1f : diff;
    s_pool_last_tt = tt;
    bfly_pool_advance(s_pool_dt);
  }
  return s_pool_dt;
}

int bflyPoolEmit(int owner, float rate, float dt, bool emitting) {
  int o = bfly_owner_slot(owner);
  if (!emitting || rate <= 0.0f) {
    s_pacc[o] = 0.0f;
    return 0;
  }
  if (dt <= 0.0f) return 0;
  s_pacc[o] += rate * dt;
  int n = 0;
  while (s_pacc[o] >= 1.0f && n < 8) {
    s_pacc[o] -= 1.0f;
    n++;
  }
  if (s_pacc[o] > 8.0f) s_pacc[o] = 8.0f;
  return n;
}

int bflyPoolNextWing(int owner) {
  int o = bfly_owner_slot(owner);
  int w = s_pwing[o] & 3;
  s_pwing[o]++;
  return w;
}

bool bflyPoolSpawn(int owner, float x, float y, float vx, float vy,
                   float life, float size, float grav,
                   float r, float g, float b, float ph) {
  if (s_pool_n >= BFLY_LIVE_POOL_MAX) return false;
  bfly_particle_t *q = &s_pool[s_pool_n++];
  q->x = x; q->y = y; q->vx = vx; q->vy = vy;
  q->age = 0.0f; q->life = life; q->size = size; q->grav = grav;
  q->r = r; q->g = g; q->b = b; q->ph = ph;
  q->owner = owner;
  return true;
}

static inline uint16_t bfly_pcolor(float r, float g, float b, float mult) {
  int ir = (int)(r * 255.0f * mult);
  int ig = (int)(g * 255.0f * mult);
  int ib = (int)(b * 255.0f * mult);
  if (ir < 0) ir = 0; else if (ir > 255) ir = 255;
  if (ig < 0) ig = 0; else if (ig > 255) ig = 255;
  if (ib < 0) ib = 0; else if (ib > 255) ib = 255;
  return sceneRGB((uint8_t)ir, (uint8_t)ig, (uint8_t)ib);
}

/* 用 4 层同心圆近似参考的两段加色衰减：宽光晕 + 高亮核心。 */
void bflyPoolDrawOwner(int owner, float glow) {
  for (int i = 0; i < s_pool_n; i++) {
    const bfly_particle_t *q = &s_pool[i];
    if (q->owner != owner) continue;
    float k = 1.0f - q->age / q->life;
    if (k <= 0.0f) continue;
    float tw = 0.78f + 0.22f * sinf(q->ph + q->age * 16.0f);
    float a = k * k * tw * glow;
    if (a <= 0.003f) continue;
    float rad = q->size * (0.75f + 0.45f * k);
    if (rad < 0.5f) rad = 0.5f;
    float H = rad * 2.6f;
    int x = (int)lroundf(q->x);
    int y = (int)lroundf(q->y);
    int ri = (int)lroundf(rad);
    if (ri < 1) ri = 1;
    int rH = (int)lroundf(H);
    int r2 = (int)lroundf(H * 0.68f);
    int r3 = (int)lroundf(rad * 1.55f);
    if (rH < 2) rH = 2;
    if (r2 < 2) r2 = 2;
    if (r3 < 1) r3 = 1;
    float a1 = a > 1.5f ? 1.5f : a;
    sceneCircle(x, y, rH, bfly_pcolor(q->r, q->g, q->b, a1 * 0.15f));
    sceneCircle(x, y, r2, bfly_pcolor(q->r, q->g, q->b, a1 * 0.28f));
    sceneCircle(x, y, r3, bfly_pcolor(q->r, q->g, q->b, a1 * 0.52f));
    float cr = q->r + (1.0f - q->r) * 0.38f;
    float cg = q->g + (1.0f - q->g) * 0.38f;
    float cb = q->b + (1.0f - q->b) * 0.38f;
    sceneCircle(x, y, ri, bfly_pcolor(cr, cg, cb, a1 * 0.95f));
  }
}

/* ---------------- QMI8658 + BOOT ---------------- */
#if BFLY_LIVE_IMU_PROBE
static void bfly_imu_write(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(BFLY_QMI_ADDR);
  Wire.write(reg);
  Wire.write(val);
  Wire.endTransmission();
}

static void bfly_imu_init() {
  Wire.beginTransmission(BFLY_QMI_ADDR);
  if (Wire.endTransmission() != 0) return;
  bfly_imu_write(0x0A, 0x96);   /* 软复位 */
  delay(20);
  bfly_imu_write(0x02, 0x40);   /* 地址自增 */
  bfly_imu_write(0x03, 0x23);   /* 加速度 ±8g */
  bfly_imu_write(0x08, 0x03);   /* 使能 accel + gyro */
  delay(10);
  s_imu_ok = true;
}

static bool bfly_imu_read(float *ax, float *ay, float *az) {
  if (!s_imu_ok) return false;
  Wire.beginTransmission(BFLY_QMI_ADDR);
  Wire.write(0x35);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)BFLY_QMI_ADDR, (uint8_t)6) != 6) return false;
  uint8_t b[6];
  for (int i = 0; i < 6; i++) b[i] = (uint8_t)Wire.read();
  int16_t ix = (int16_t)((b[1] << 8) | b[0]);
  int16_t iy = (int16_t)((b[3] << 8) | b[2]);
  int16_t iz = (int16_t)((b[5] << 8) | b[4]);
  if (ix == 0 && iy == 0 && iz == 0) return false;
  *ax = (float)ix / 4096.0f;
  *ay = (float)iy / 4096.0f;
  *az = (float)iz / 4096.0f;
  return true;
}
#endif

void bflyLiveBegin() {
  if (s_live_begun) return;
  s_live_begun = true;
#if defined(CO5300_WAVESHARE) && defined(ESP32)
  /* amoledBegin() 已经执行 Wire.begin(15, 14)；这里共享同一条 I2C。 */
  Wire.setClock(400000);
  pinMode(BFLY_BOOT_PIN, INPUT_PULLUP);
  pinMode(BFLY_KEY3_PIN, INPUT_PULLUP);
  s_btn_ok = true;
  bfly_imu_init();
  s_btn_prev = (uint32_t)digitalRead(BFLY_BOOT_PIN);
#if BFLY_LIVE_IMU_PROBE
  attachInterrupt(digitalPinToInterrupt(BFLY_BOOT_PIN), bflyBootIsr, CHANGE);
  attachInterrupt(digitalPinToInterrupt(BFLY_KEY3_PIN), bflyKey3Isr, CHANGE);
#endif
  Serial.printf("[bfly] live: imu=%s booth=%s key3=%s\n",
                s_imu_ok ? "QMI8658" : "none(synthetic sway)",
                s_btn_ok ? "GPIO0" : "off", s_btn_ok ? "GPIO18" : "off");
#endif
}

void bflyLiveResetScene() {
  bflyPoolReset();
  s_burst = 0.0f;
  s_burst_integral = 0.0f;
  s_scene_epoch += 1;
}

/* 处理一次完整按键（按下→释放），duration 取中断锁存的两端毫秒。 */
static void bflyEmitBootEvent(uint32_t upMs, uint32_t downMs) {
  if ((uint32_t)(upMs - s_btn_action_ms) <= BFLY_BTN_COOLDOWN_MS) return;
  s_btn_action_ms = upMs;
  /* 蝴蝶专用 BOOT 行为只在最近 600ms 内渲染过蝴蝶时执行；雪人/鱼群/时钟等
     场景里按键同样产生通用事件计数器，但不再偷偷改掉蝴蝶的镜像/辉光状态。 */
  const bool butterflyActive = s_bfly_seen && (uint32_t)(millis() - s_bfly_seen_ms) < 600u;
  if ((uint32_t)(upMs - downMs) >= BFLY_BTN_LONG_MS) {
    s_long_count += 1;
    s_have_short = false;   /* 长按结束双击判定序列 */
    if (butterflyActive) {
      s_mirror = -s_mirror;
      Serial.printf("[bfly] mirror %s\n", s_mirror > 0 ? "on" : "off");
    }
  } else {
    s_short_count += 1;
    if (s_have_short && (uint32_t)(upMs - s_last_short_ms) <= BFLY_BTN_DOUBLE_MS) {
      s_double_count += 1;
      s_have_short = false;
    } else {
      s_last_short_ms = upMs;
      s_have_short = true;
    }
    if (butterflyActive) {
      s_halo_override = s_last_halo ? 0 : 1;
      Serial.printf("[bfly] halo %s\n", s_halo_override ? "on" : "off");
    }
  }
}

static void bflyEmitKey3Event(uint32_t upMs, uint32_t downMs) {
  if ((uint32_t)(upMs - s_key3_action_ms) <= BFLY_BTN_COOLDOWN_MS) return;
  s_key3_action_ms = upMs;
  if ((uint32_t)(upMs - downMs) >= BFLY_BTN_LONG_MS) {
    s_key3_long_count += 1;
  } else {
    s_key3_short_count += 1;
  }
}

/* 高频按键轮询：主循环每轮调用；边沿由 GPIO 中断锁存，渲染/推屏阻塞期间也
   不会漏掉一次短按。按键事件按“按下→释放”配对；上电时已按住的键不产生事件。 */
void bflyLiveButtonPoll(uint32_t nowMs) {
  (void)nowMs;
#if BFLY_LIVE_IMU_PROBE
  if (!s_btn_ok) return;
  bool bd = false, bu = false, kd = false, ku = false;
  uint32_t bdm = 0, bum = 0, kdm = 0, kum = 0;
  noInterrupts();
  if (s_boot_down_latch) { bdm = s_boot_down_evt_ms; s_boot_down_latch = 0; bd = true; }
  if (s_boot_up_latch) { bum = s_boot_up_evt_ms; s_boot_up_latch = 0; bu = true; }
  if (s_key3_down_latch) { kdm = s_key3_down_evt_ms; s_key3_down_latch = 0; kd = true; }
  if (s_key3_up_latch) { kum = s_key3_up_evt_ms; s_key3_up_latch = 0; ku = true; }
  interrupts();

  if (bd) {
    s_btn_down_ms = bdm;
    s_boot_down_flag = true;
  }
  if (bu && s_boot_down_flag) {
    s_boot_down_flag = false;
    bflyEmitBootEvent(bum, s_btn_down_ms);
  }
  if (kd) {
    s_key3_down_ms = kdm;
    s_key3_down_flag = true;
  }
  if (ku && s_key3_down_flag) {
    s_key3_down_flag = false;
    bflyEmitKey3Event(kum, s_key3_down_ms);
  }
#endif
}

void bflyLiveTick(uint32_t nowMs, uint32_t dtMs) {
  if (!s_live_begun) return;
  float dt = (float)dtMs / 1000.0f;
  if (dt <= 0.0f) dt = 1.0f / 30.0f;
  if (dt > 0.2f) dt = 0.2f;

  float acc_x = 0.0f, acc_y = 0.0f, acc_z = 1.0f;
  float targetRoll;
  float targetPitch;
  bool hasImu = false;
#if BFLY_LIVE_IMU_PROBE
  if (bfly_imu_read(&acc_x, &acc_y, &acc_z)) {
    hasImu = true;
    targetPitch = atan2f(acc_y, acc_z) * BFLY_IMU_PITCH_SIGN;
    targetRoll = atan2f(acc_x, acc_z) * BFLY_IMU_ROLL_SIGN;
    if (targetPitch > 0.6f) targetPitch = 0.6f;
    if (targetPitch < -0.6f) targetPitch = -0.6f;
    if (targetRoll > 0.7f) targetRoll = 0.7f;
    if (targetRoll < -0.7f) targetRoll = -0.7f;
    float mag = sqrtf(acc_x * acc_x + acc_y * acc_y + acc_z * acc_z);
    if (mag > BFLY_SHAKE_G && nowMs - s_shake_ms > BFLY_SHAKE_COOLDOWN_MS) {
      s_shake_ms = nowMs;
      s_burst = 1.2f;
    }
  }
#endif
  if (!hasImu) {
    float t = (float)nowMs / 1000.0f;
    targetPitch = 0.10f * sinf(t * 0.37f);
    targetRoll = 0.12f * sinf(t * 0.23f + 1.0f);
  }
  float k = 1.0f - powf(0.9f, dt * 60.0f);
  s_roll += (targetRoll - s_roll) * k;
  s_pitch += (targetPitch - s_pitch) * k;

  if (s_burst > 0.0f) {
    s_burst_integral += (s_burst / 1.2f) * dt;
    s_burst -= dt;
    if (s_burst < 0.0f) s_burst = 0.0f;
  }

  // BOOT / KEY3 的边沿由中断锁存，主循环高频轮询 bflyLiveButtonPoll() 消费；
  // 这里兜底再处理一次（正常已在 loop 中处理完，不会重复计数）。
  bflyLiveButtonPoll(nowMs);
  (void)acc_x; (void)acc_y; (void)acc_z;
}

bool bflyLiveImuOk() { return s_imu_ok; }
void bflyLiveGetTilt(float *roll, float *pitch) {
  if (roll) *roll = s_roll;
  if (pitch) *pitch = s_pitch;
}
float bflyLiveBurst() { return s_burst > 0.0f ? s_burst / 1.2f : 0.0f; }
float bflyLiveBurstIntegral() { return s_burst_integral; }
int bflyLiveMirror() { return s_mirror; }
int bflyLiveHaloOverride() { return s_halo_override; }
void bflyLiveReportHalo(int halo) {
  s_last_halo = halo ? 1 : 0;
  s_bfly_seen_ms = millis();
  s_bfly_seen = true;
}
uint32_t bflyLiveShortPressCount() { return s_short_count; }
uint32_t bflyLiveLongPressCount() { return s_long_count; }
uint32_t bflyLiveDoublePressCount() { return s_double_count; }
uint32_t bflyLiveKey3ShortPressCount() { return s_key3_short_count; }
uint32_t bflyLiveKey3LongPressCount() { return s_key3_long_count; }
uint32_t bflyLiveSceneEpoch() { return s_scene_epoch; }
