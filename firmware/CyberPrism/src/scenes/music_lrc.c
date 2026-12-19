/*
 * music_lrc.c — portable LRC parser (see music_lrc.h).
 *
 * Pure C99: only <string.h> and <stdint.h>, no malloc, no platform headers.
 */
#include "music_lrc.h"

#include <string.h>

#define LRC_MS_PER_MIN 60000

static int lrc_is_digit(char c)
{
    return c >= '0' && c <= '9';
}

void musicLrcReset(MusicLrcTable *t)
{
    if (t != NULL) {
        t->count = 0;
    }
}

int musicLrcCount(const MusicLrcTable *t)
{
    return (t != NULL) ? t->count : 0;
}

/*
 * Parse one leading timestamp at *pp. Supported forms:
 *   [mm:ss]  [mm:ss.x]  [mm:ss.xx]  [mm:ss.xxx]  [mm:ss:xx]
 * mm may be any number of digits (can exceed 59); seconds are read as digits
 * too (normally 0..59; not validated so slightly malformed files still work).
 * On success advances *pp past ']', writes milliseconds and returns 0.
 * On failure leaves *pp untouched and returns -1.
 */
static int lrc_parse_stamp(const char **pp, int *t_ms)
{
    const char *p = *pp;
    const char *q;
    int mm = 0;
    int ss = 0;
    int frac = 0;
    int digits = 0;

    if (p == NULL || *p != '[') {
        return -1;
    }
    q = p + 1;
    if (!lrc_is_digit(*q)) {
        return -1; /* [ti:] [ar:] [offset:] ... tags */
    }
    while (lrc_is_digit(*q)) {
        if (mm < 100000) { /* clamp: avoid int overflow on absurd input */
            mm = mm * 10 + (*q - '0');
        }
        q++;
    }
    if (*q != ':') {
        return -1;
    }
    q++;
    while (lrc_is_digit(*q)) {
        if (ss < 100000) {
            ss = ss * 10 + (*q - '0');
        }
        q++;
    }
    if (*q == '.' || *q == ':') {
        q++;
        while (lrc_is_digit(*q)) {
            if (digits < 3) {
                frac = frac * 10 + (*q - '0');
            }
            digits++;
            q++;
        }
        if (digits == 0) {
            return -1; /* "00:01." without fraction digits */
        }
        if (digits == 1) {
            frac *= 100;
        } else if (digits == 2) {
            frac *= 10;
        }
        /* >= 3 digits: first three are milliseconds, extra digits ignored */
    } else if (*q == ']') {
        frac = 0;
    } else {
        return -1;
    }
    if (*q != ']') {
        return -1;
    }
    if (mm > 100000 || ss > 100000 || frac < 0 || frac > 999) {
        return -1;
    }
    *t_ms = (mm * 60 + ss) * 1000 + frac;
    *pp = q + 1;
    return 0;
}

/* Copy a [start, end) text range, trimming spaces/tabs, truncating on a
   UTF-8 code point boundary. Returns the number of bytes written (not
   including NUL); the output buffer must hold at least MUSIC_LRC_TEXT_MAX. */
static size_t lrc_copy_text(char *dst, const char *start, const char *end)
{
    const char *a = start;
    const char *b = end;
    size_t n;
    size_t cut;

    while (a < b && (*a == ' ' || *a == '\t')) {
        a++;
    }
    while (b > a && (b[-1] == ' ' || b[-1] == '\t' || b[-1] == '\r' || b[-1] == '\n')) {
        b--;
    }
    n = (size_t)(b - a);
    if (n > MUSIC_LRC_TEXT_MAX - 1) {
        n = MUSIC_LRC_TEXT_MAX - 1;
        /* Do not cut in the middle of a multi-byte UTF-8 sequence: back off
           while the first excluded byte is a continuation byte (10xxxxxx). */
        cut = n;
        while (cut > 0 && ((unsigned char)a[cut] & 0xC0u) == 0x80u) {
            cut--;
        }
        n = cut;
    }
    if (n > 0) {
        memcpy(dst, a, n);
    }
    dst[n] = '\0';
    return n;
}

int musicLrcAdd(MusicLrcTable *t, int t_ms, const char *text)
{
    char buf[MUSIC_LRC_TEXT_MAX];
    size_t n;
    int pos;

    if (t == NULL || text == NULL) {
        return -1;
    }
    n = lrc_copy_text(buf, text, text + strlen(text));
    if (n == 0) {
        return -1; /* empty lyric line (e.g. instrumental break) is skipped */
    }
    if (t->count >= MUSIC_LRC_MAX_LINES) {
        return -1;
    }
    pos = t->count;
    /* Stable insertion: equal timestamps keep file order. */
    while (pos > 0 && t->lines[pos - 1].t_ms > t_ms) {
        t->lines[pos] = t->lines[pos - 1];
        pos--;
    }
    t->lines[pos].t_ms = t_ms;
    memcpy(t->lines[pos].text, buf, n + 1);
    t->count++;
    return 0;
}

int musicLrcParse(MusicLrcTable *t, const char *text)
{
    const char *p;

    if (t == NULL) {
        return 0;
    }
    t->count = 0;
    if (text == NULL) {
        return 0;
    }
    p = text;
    /* Skip a UTF-8 BOM if present. */
    if ((unsigned char)p[0] == 0xEF && (unsigned char)p[1] == 0xBB && (unsigned char)p[2] == 0xBF) {
        p += 3;
    }

    while (*p) {
        const char *eol = p;
        const char *q;
        const char *scan;
        char buf[MUSIC_LRC_TEXT_MAX];
        size_t n;
        int any = 0;

        while (*eol && *eol != '\n' && *eol != '\r') {
            eol++;
        }

        /* First pass: walk over all leading timestamps to find the text. */
        q = p;
        for (;;) {
            int tstamp = 0;
            const char *save = q;
            if (lrc_parse_stamp(&q, &tstamp) != 0) {
                q = save;
                break;
            }
            any = 1;
        }
        if (any) {
            n = lrc_copy_text(buf, q, eol);
            if (n > 0) {
                /* Second pass: add one line per timestamp (no arbitrary cap). */
                scan = p;
                while (scan < q) {
                    int tstamp = 0;
                    const char *before = scan;
                    if (lrc_parse_stamp(&scan, &tstamp) != 0) {
                        scan = before;
                        break;
                    }
                    musicLrcAdd(t, tstamp, buf);
                }
            }
        }

        /* Advance to the next line (handles \r\n, \n and lone \r). */
        if (*eol == '\r') {
            eol++;
            if (*eol == '\n') {
                eol++;
            }
        } else if (*eol == '\n') {
            eol++;
        }
        p = eol;
    }
    return t->count;
}

/*
 * Plain-text lyric fallback (e.g. song.txt or a timestamp-less .lrc).
 * Two lightweight passes are not needed: add all non-empty lines at t=0
 * (musicLrcAdd is stable for equal timestamps, preserving file order), then
 * distribute them across the track duration in place. This lets .txt lyrics
 * auto-advance line by line without requiring timestamps in the file.
 */
int musicLrcParsePlain(MusicLrcTable *t, const char *text, float total_sec)
{
    const char *p;
    int n;
    int i;

    if (t == NULL) {
        return 0;
    }
    t->count = 0;
    if (text == NULL) {
        return 0;
    }
    p = text;
    if ((unsigned char)p[0] == 0xEF && (unsigned char)p[1] == 0xBB && (unsigned char)p[2] == 0xBF) {
        p += 3;
    }
    while (*p) {
        const char *eol = p;
        while (*eol && *eol != '\n' && *eol != '\r') {
            eol++;
        }
        {
            size_t a = 0;
            size_t b = (size_t)(eol - p);
            int meta = 0;
            while (a < b && (p[a] == ' ' || p[a] == '\t')) {
                a++;
            }
            while (b > a && (p[b - 1] == ' ' || p[b - 1] == '\t')) {
                b--;
            }
            if (a < b) {
                if (p[a] == '[' && p[b - 1] == ']') {
                    size_t k;
                    for (k = a + 1; k + 1 < b; k++) {
                        if (p[k] == ':') {
                            meta = 1;
                            break;
                        }
                    }
                }
                if (!meta) {
                    char buf[MUSIC_LRC_TEXT_MAX];
                    size_t len = b - a;
                    if (len > MUSIC_LRC_TEXT_MAX - 1) {
                        len = MUSIC_LRC_TEXT_MAX - 1;
                    }
                    memcpy(buf, p + a, len);
                    buf[len] = '\0';
                    musicLrcAdd(t, 0, buf);
                }
            }
        }
        if (*eol == '\r') {
            eol++;
            if (*eol == '\n') {
                eol++;
            }
        } else if (*eol == '\n') {
            eol++;
        }
        p = eol;
    }

    n = t->count;
    if (n > 0) {
        if (total_sec > 0.0f && total_sec < 1.0e8f) {
            const float span_ms = total_sec * 1000.0f;
            for (i = 0; i < n; i++) {
                float v = span_ms * (float)i / (float)n;
                if (!(v > 0.0f)) v = 0.0f;
                t->lines[i].t_ms = (int)v;
            }
        } else {
            for (i = 0; i < n; i++) {
                t->lines[i].t_ms = i * 4500;
            }
        }
    }
    return n;
}

void musicLrcSeek(const MusicLrcTable *t, float sec, const char **cur, const char **next)
{
    int t_ms;
    int i;
    int j;

    if (cur != NULL) {
        *cur = NULL;
    }
    if (next != NULL) {
        *next = NULL;
    }
    if (t == NULL || t->count <= 0) {
        return;
    }
    if (!(sec > 0.0f)) {
        sec = 0.0f; /* also turns NaN into 0 */
    }
    if (sec > 2000000000.0f / 1000.0f) {
        sec = 2000000000.0f / 1000.0f;
    }
    t_ms = (int)(sec * 1000.0f);
    i = t->count - 1;
    while (i >= 0 && t->lines[i].t_ms > t_ms) {
        i--;
    }
    if (i >= 0 && cur != NULL) {
        *cur = t->lines[i].text;
    }
    j = (i < 0) ? 0 : i + 1;
  if (j < t->count && next != NULL) {
    *next = t->lines[j].text;
  }
}

void musicLrcSeekWindow(const MusicLrcTable *t, float sec,
                        const char **cur, const char **next,
                        float *curStartSec, float *nextStartSec)
{
    int t_ms;
    int i;
    int j;

    if (cur != NULL) *cur = NULL;
    if (next != NULL) *next = NULL;
    if (curStartSec != NULL) *curStartSec = 0.0f;
    if (nextStartSec != NULL) *nextStartSec = 0.0f;
    if (t == NULL || t->count <= 0) return;
    if (!(sec > 0.0f)) sec = 0.0f;
    if (sec > 2000000000.0f / 1000.0f) sec = 2000000000.0f / 1000.0f;
    t_ms = (int)(sec * 1000.0f);
    i = t->count - 1;
    while (i >= 0 && t->lines[i].t_ms > t_ms) i--;
    if (i >= 0) {
        if (cur != NULL) *cur = t->lines[i].text;
        if (curStartSec != NULL) *curStartSec = (float)t->lines[i].t_ms / 1000.0f;
    }
    j = (i < 0) ? 0 : i + 1;
    if (j < t->count) {
        if (next != NULL) *next = t->lines[j].text;
        if (nextStartSec != NULL) *nextStartSec = (float)t->lines[j].t_ms / 1000.0f;
    }
}
