/*
 * music_lrc.h — portable LRC lyric parser for the CyberPrism music service.
 *
 * Pure C99 (no platform dependencies), so the exact same code is used on the
 * ESP32-S3 target and in the host unit tests.
 *
 * Supported:
 *   - timestamps [mm:ss], [mm:ss.x], [mm:ss.xx], [mm:ss.xxx], and the
 *     colon-fraction variant [mm:ss:xx] (as in the reference ring lrc.c)
 *   - several timestamps on one line, e.g. [00:10.00][01:20.50]text
 *     (any number of stamps, not capped at 4)
 *   - unsorted input (lines are inserted in time order, stable for equal times)
 *   - UTF-8 BOM, CRLF / LF line endings
 *   - metadata tags [ti:...], [ar:...], [al:...], [by:...], [offset:...] are
 *     ignored (only lines that start with a numeric timestamp are lyrics)
 *   - UTF-8 lyric text, trimmed of leading/trailing spaces and tabs; text is
 *     truncated at a UTF-8 code point boundary if longer than the buffer
 *   - plain-text lyrics (for .txt or timestamp-less .lrc): musicLrcParsePlain()
 *     accepts non-empty lines without timestamps and spreads them over the
 *     track duration so they can still be shown as current/next lyrics
 *
 * Not supported: word-level <mm:ss.xx> tags (shown as plain text), karaoke
 * timing, GBK text (LRC files are expected to be UTF-8).
 */
#ifndef CYBERPRISM_MUSIC_LRC_H
#define CYBERPRISM_MUSIC_LRC_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define MUSIC_LRC_MAX_LINES 160
#define MUSIC_LRC_TEXT_MAX  160

typedef struct {
    int  t_ms;
    char text[MUSIC_LRC_TEXT_MAX];
} MusicLrcLine;

typedef struct {
    MusicLrcLine lines[MUSIC_LRC_MAX_LINES];
    int count;
} MusicLrcTable;

/* Reset a table (count=0). Safe on NULL. */
void musicLrcReset(MusicLrcTable *t);

/* Parse a whole NUL-terminated LRC text. Resets the table first.
   Returns the number of lyric lines loaded. Safe on NULL text. */
int musicLrcParse(MusicLrcTable *t, const char *text);

/* Parse a timestamp-less plain-text lyric (one line per lyric). Lines that
   are empty or lone [tag:value] metadata are skipped. Timestamps are spread
   evenly over total_sec (0/unknown => 4.5 s per line); line order is kept.
   Returns the number of lines loaded. Safe on NULL. */
int musicLrcParsePlain(MusicLrcTable *t, const char *text, float total_sec);

/* Add one line (trimmed, inserted in time order). Returns 0 on success,
   -1 if the table is full / text is empty / arguments are NULL. */
int musicLrcAdd(MusicLrcTable *t, int t_ms, const char *text);

/* Find current and next line for a playback position in seconds.
   *cur = last line with t_ms <= sec*1000; *next = the line after it.
   Before the first stamp *cur is NULL and *next is the first line.
   Pointers reference table storage and stay valid until the table is reset,
   re-parsed or modified. Either output pointer may be NULL. */
void musicLrcSeek(const MusicLrcTable *t, float sec, const char **cur, const char **next);

/* Same as musicLrcSeek, plus the timing window of the current line:
   curStartSec = current line timestamp, nextStartSec = next line timestamp
   (0 when there is no next line). Useful for lyric transition effects. */
void musicLrcSeekWindow(const MusicLrcTable *t, float sec,
                        const char **cur, const char **next,
                        float *curStartSec, float *nextStartSec);

int musicLrcCount(const MusicLrcTable *t);

#ifdef __cplusplus
}
#endif

#endif /* CYBERPRISM_MUSIC_LRC_H */
