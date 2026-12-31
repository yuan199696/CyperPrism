/**
 * 浏览器 → 设备实时打字状态的固定数组实现（见 typing_live.h）。
 */
#include "typing_live.h"

#if defined(ARDUINO)
#include <Arduino.h>
#else
extern uint32_t millis(void);
#endif

static uint16_t s_cp[TYPING_LIVE_MAX];
static uint32_t s_birth[TYPING_LIVE_MAX];
static int s_count = 0;
static uint32_t s_last_change_ms = 0;
static uint32_t s_revision = 0;

uint32_t typingLiveNowMs() { return (uint32_t)millis(); }

/* 解 UTF-8 到 BMP 码点；非法序列跳过，超出 BMP 的码点用 U+FFFD 占位。 */
static int decodeUtf8(const char *s, uint16_t *out, int maxOut) {
  int n = 0;
  if (!s) return 0;
  const unsigned char *p = (const unsigned char *)s;
  while (*p && n < maxOut) {
    unsigned char c = *p++;
    uint32_t cp = 0xFFFD;
    if (c < 0x80u) {
      cp = c;
    } else if ((c & 0xE0u) == 0xC0u) {
      if ((p[0] & 0xC0u) != 0x80u) continue;
      cp = ((uint32_t)(c & 0x1Fu) << 6) | (uint32_t)(p[0] & 0x3Fu);
      p += 1;
      if (cp < 0x80u) cp = 0xFFFD;
    } else if ((c & 0xF0u) == 0xE0u) {
      if ((p[0] & 0xC0u) != 0x80u || (p[1] & 0xC0u) != 0x80u) continue;
      cp = ((uint32_t)(c & 0x0Fu) << 12) |
           ((uint32_t)(p[0] & 0x3Fu) << 6) | (uint32_t)(p[1] & 0x3Fu);
      p += 2;
      if (cp < 0x800u) cp = 0xFFFD;
    } else if ((c & 0xF8u) == 0xF0u) {
      if ((p[0] & 0xC0u) != 0x80u || (p[1] & 0xC0u) != 0x80u ||
          (p[2] & 0xC0u) != 0x80u) continue;
      cp = 0xFFFD; /* 不存 emoji 等非 BMP 码点，避免超出 uint16_t */
      p += 3;
    } else {
      continue;
    }
    out[n++] = (uint16_t)cp;
  }
  return n;
}

void typingLiveSetUtf8(const char *text) {
  uint16_t next[TYPING_LIVE_MAX];
  const int nNew = decodeUtf8(text, next, TYPING_LIVE_MAX);

  int common = 0;
  while (common < s_count && common < nNew && s_cp[common] == next[common]) common += 1;

  const bool sameLength = (nNew == s_count);
  if (sameLength && common == s_count) return; /* 文本未变化：不重置闲置计时 */

  const uint32_t now = typingLiveNowMs();
  uint32_t nextBirth[TYPING_LIVE_MAX];

  for (int i = 0; i < common; i++) nextBirth[i] = s_birth[i];
  for (int i = common; i < nNew; i++) nextBirth[i] = now;

  for (int i = 0; i < nNew; i++) {
    s_cp[i] = next[i];
    s_birth[i] = nextBirth[i];
  }
  s_count = nNew;
  s_last_change_ms = now;
  s_revision += 1;
}

void typingLiveClear() { typingLiveSetUtf8(""); }

int typingLiveCount() { return s_count; }

uint16_t typingLiveCodepoint(int index) {
  if (index < 0 || index >= s_count) return 0;
  return s_cp[index];
}

uint32_t typingLiveBirthMs(int index) {
  if (index < 0 || index >= s_count) return 0;
  return s_birth[index];
}

uint32_t typingLiveLastChangeMs() { return s_last_change_ms; }

uint32_t typingLiveRevision() { return s_revision; }
