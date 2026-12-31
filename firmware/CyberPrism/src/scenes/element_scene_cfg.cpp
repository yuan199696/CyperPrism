/**
 * 首页「元素场景」参数覆盖的存储与 CSV 解析。
 * 见 element_scene_cfg.h 的字段顺序说明。
 */
#include "element_scene_cfg.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

static float s_values[64];
static int s_kind = 0;
static int s_count = 0;

static int expected_len(int kind) {
  switch (kind) {
    case ELEM_CFG_FISH: return 41;
    case ELEM_CFG_CLOCK: return 5;
    case ELEM_CFG_RING: return 18;
    case ELEM_CFG_SNOW: return 21;
    case ELEM_CFG_TREE: return 11;
    case ELEM_CFG_TYPING: return 16;
    default: return 0;
  }
}

void elemCfgClear() {
  s_kind = 0;
  s_count = 0;
}

void elemCfgSet(int kind, const char *csv) {
  const int want = expected_len(kind);
  s_kind = 0;
  s_count = 0;
  if (!want || !csv || !csv[0]) return;

  float tmp[64];
  int n = 0;
  const char *p = csv;
  while (n < want) {
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    if (!*p) break;
    char *end = nullptr;
    const float v = strtof(p, &end);
    if (end == p || !isfinite(v)) return;
    tmp[n++] = v;
    p = end;
    while (*p == ' ' || *p == '\t' || *p == '\r' || *p == '\n') p++;
    if (*p == ',') {
      p++;
      continue;
    }
    if (*p) return;  // 非法尾字符
    break;
  }
  /* 音乐频谱环：兼容旧 10 项（无 title/state/count 与歌词效果）和 13 项
     （无歌词效果/渐变）CSV，按对应默认值补齐，保证升级固件后旧配置不丢失。 */
  if (kind == ELEM_CFG_RING && want == 18) {
    if (n == 10) {
      tmp[10] = 0.0f;   /* showTitle */
      tmp[11] = 0.0f;   /* showState */
      tmp[12] = 0.0f;   /* showCount */
      n = 13;
    }
    if (n == 13) {
      tmp[13] = 0.0f;   /* lyricFx: 通用 */
      tmp[14] = 0.0f;   /* lyricGrad: off */
      tmp[15] = 255.0f; /* lyricColor2: #FF8FB8 */
      tmp[16] = 143.0f;
      tmp[17] = 184.0f;
      n = 18;
    }
  }
  /* 雪夜堆雪人：兼容旧 13 项（无帽型/帽色/表情/围巾色）与 18 项（无围巾色）
     CSV，按新默认值补齐；升级固件后旧场景不必重新生成。新场景为 21 项。 */
  if (kind == ELEM_CFG_SNOW && want == 21) {
    if (n == 13) {
      tmp[13] = 1.0f;    /* hatType: 针织毛线帽 */
      tmp[14] = 217.0f;  /* hatColor #D9434E */
      tmp[15] = 67.0f;
      tmp[16] = 78.0f;
      tmp[17] = 1.0f;    /* mood: 憨憨吐舌 */
      n = 18;
    }
    if (n == 18) {
      tmp[18] = 184.0f;  /* scarfColor #B8272E */
      tmp[19] = 39.0f;
      tmp[20] = 46.0f;
      n = 21;
    }
  }
  if (n != want) return;
  memcpy(s_values, tmp, sizeof(float) * (size_t)n);
  s_count = n;
  s_kind = kind;
}

const float *elemCfgGet(int kind) {
  if (!kind || s_kind != kind || s_count <= 0) return nullptr;
  return s_values;
}

int elemCfgGetCount(int kind) {
  if (!kind || s_kind != kind || s_count <= 0) return 0;
  return s_count;
}
