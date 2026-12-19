/*
 * music_audio.cpp — CyberPrism real music playback service (Waveshare ESP32-S3
 *                   2.16" AMOLED: TF card + ES8311 + I2S0 + Helix MP3 + WAV + FLAC + LRC/TXT + FFT)
 *
 * Public API: see music_audio.h.  Enabled only when the build defines
 * CO5300_WAVESHARE (plus ESP32); every other board gets safe no-op stubs.
 *
 * Data flow (audio task, pinned to core 0):
 *   SD (/sdcard/music/ 下的 .mp3 / .wav / .flac，VFS FAT over SPI3)
 *     -> 8 KB input buffer -> Helix fixed-point MP3 decoder (PSRAM)  ─┐
 *     -> hand-written RIFF/WAVE PCM16 reader (mono/stereo)            ├─> int16 PCM
 *                                                                    │
 *   I2S0 std TX (MCLK 42 / BCLK 9 / LRCK 45 / DOUT 8, 16-bit stereo) ─┘
 *     -> ES8311 (I2C 0x18 on shared Wire 15/14) -> speaker (PA GPIO46)
 *
 *   The same PCM is pushed into a 1024-point Hann FFT -> 64 log-spaced
 *   normalised bins + RMS level, published as a lock-protected snapshot
 *   that the ring renderer reads from core 1.
 *
 * Task model (no STL, no exceptions, no dynamic containers):
 *   - musicAudioInit() runs on the main/loop task, is idempotent and does NOT
 *     start playback.  It mounts SD, starts I2S, configures ES8311, scans the
 *     library and spawns the audio task.
 *   - elMusicRing calls musicAudioMarkActive() each frame.  With heartbeat and
 *     library ready and no user pause, the audio task plays the current/first
 *     track.  Without heartbeat for ~1.5 s it stops feeding I2S (state and the
 *     open stream are kept, so re-entering the scene resumes seamlessly).
 *   - musicAudioUploadBegin(): sets a stop request, the audio task closes its
 *     SD file/decoder, zeroes the spectrum and acknowledges `quiescent`;
 *     UploadEnd rescans while the task waits, then (if heartbeat is still
 *     alive and the user did not pause) resumes the current/first track.
 *   - BOOT GPIO0 is polled independently by the audio task (active scene only,
 *     debounced): click = play/pause, double click = next, hold >=600 ms = prev.
 *   - KEY3 GPIO18 (top-edge user key) is a volume key (active music scene):
 *     click = volume +10 %, double click = volume -10 % (0..100, default 80,
 *     persisted in NVS). PWR key is deliberately not used.
 *
 * Memory: the ~95 KB working set (FFT tables/history, MP3 in/out, LRC table,
 * text buffer) is allocated from PSRAM first (internal heap fallback); Helix
 * decoder buffers (~24 KB) use helix_malloc -> PSRAM first.  The track table
 * (~20 KB) is the only notable static DRAM addition.
 *
 * Host testing: compile this file with -DMUSIC_AUDIO_HOST_TEST and include it
 * in a test TU to reach the portable helpers below (WAV header parse, FFT,
 * ID3 size, MP3 duration estimate, UTF-8 copy) without any Arduino/IDF deps.
 */

#include "../../config.h"
#include "music_audio.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#if defined(ESP32) && defined(CO5300_WAVESHARE)
#define MUSIC_AUDIO_ENABLED 1
#else
#define MUSIC_AUDIO_ENABLED 0
#endif

#if MUSIC_AUDIO_ENABLED
/* Vendored microFLAC decoder (Apache-2.0, see src/scenes/micro_flac/LICENSE).
   Only the native-FLAC decoder is compiled; Ogg and Xtensa asm are disabled. */
#include "micro_flac/flac_decoder.h"
using namespace micro_flac;
#endif

/* ======================================================================== */
/* Portable helpers — no Arduino / ESP-IDF dependencies.                    */
/* Shared by the ESP32 implementation and host unit tests.                  */
/* ======================================================================== */
#if MUSIC_AUDIO_ENABLED || defined(MUSIC_AUDIO_HOST_TEST)

#define MA_FFT_N          1024
#define MA_FFT_BINS       64
#define MA_FFT_F0         45.0f
#define MA_FFT_F1         16000.0f

typedef struct {
    uint32_t sampleRate;
    uint16_t channels;
    uint16_t bitsPerSample;
    uint32_t dataOffset;
    uint32_t dataBytes;
} MusicWavInfo;

static uint16_t maRdU16(const unsigned char *p)
{
    return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static uint32_t maRdU32(const unsigned char *p)
{
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

/* ID3v2 header size in bytes (including the 10-byte header and optional
   footer); 0 when the buffer does not start with a valid ID3v2 tag. */
static uint32_t musicId3v2Size(const unsigned char *h, int n)
{
    uint32_t sz;
    if (h == NULL || n < 10) {
        return 0;
    }
    if (h[0] != 'I' || h[1] != 'D' || h[2] != '3') {
        return 0;
    }
    if (((h[6] | h[7] | h[8] | h[9]) & 0x80u) != 0) {
        return 0; /* not a valid sync-safe integer */
    }
    sz = ((uint32_t)(h[6] & 0x7Fu) << 21) |
         ((uint32_t)(h[7] & 0x7Fu) << 14) |
         ((uint32_t)(h[8] & 0x7Fu) << 7) |
         (uint32_t)(h[9] & 0x7Fu);
    sz += 10u;
    if ((h[5] & 0x10u) != 0) {
        sz += 10u; /* footer present */
    }
    return sz;
}

/* Rough MP3 duration from the first frame bitrate (CBR accurate); audioBytes
   should exclude ID3 tags.  Returns 0 when unknown. */
static float musicMp3EstimateTotal(uint32_t audioBytes, int bitrateBps)
{
    if (audioBytes == 0 || bitrateBps <= 0) {
        return 0.0f;
    }
    return (float)((double)audioBytes * 8.0 / (double)bitrateBps);
}

static int musicRateSupported(int rate)
{
    switch (rate) {
    case 8000:
    case 11025:
    case 12000:
    case 16000:
    case 22050:
    case 24000:
    case 32000:
    case 44100:
    case 48000:
        return 1;
    default:
        return 0;
    }
}

/* Copy up to cap-1 bytes, trimming on a UTF-8 code point boundary.
   Always NUL-terminates; returns bytes written. */
static size_t musicCopyUtf8(char *dst, size_t cap, const char *src, size_t srcLen)
{
    size_t n;
    if (dst == NULL || cap == 0) {
        return 0;
    }
    if (src == NULL) {
        dst[0] = 0;
        return 0;
    }
    n = srcLen;
    if (n > cap - 1) {
        n = cap - 1;
        while (n > 0 && (((unsigned char)src[n]) & 0xC0u) == 0x80u) {
            n--;
        }
    }
    if (n > 0) {
        memcpy(dst, src, n);
    }
    dst[n] = 0;
    return n;
}

/*
 * Parse a RIFF/WAVE header, accepting PCM16 mono/stereo (and
 * WAVE_FORMAT_EXTENSIBLE with PCM sub-format).  Walks chunks (LIST/JUNK/...
 * allowed, odd sizes are word padded), handles data-before-fmt, and clamps
 * zero/0xFFFFFFFF streaming data sizes to the real file size.
 * On success returns 0, fills *out and leaves f positioned at dataOffset.
 */
static int musicWavParseHeader(FILE *f, uint32_t fileSize, MusicWavInfo *out)
{
    unsigned char hdr[12];
    unsigned char ch[8];
    int haveFmt = 0;
    int haveData = 0;
    int guard = 0;
    uint32_t dataOff = 0;
    uint32_t dataBytes = 0;
    uint16_t fmtTag = 0;
    uint16_t channels = 0;
    uint16_t bits = 0;
    uint32_t rate = 0;

    if (f == NULL || out == NULL) {
        return -1;
    }
    memset(out, 0, sizeof(*out));
    if (fseek(f, 0, SEEK_SET) != 0) {
        return -1;
    }
    if (fread(hdr, 1, 12, f) != 12) {
        return -1;
    }
    if (memcmp(hdr, "RIFF", 4) != 0 || memcmp(hdr + 8, "WAVE", 4) != 0) {
        return -1;
    }

    while (guard++ < 64) {
        long pos = ftell(f);
        uint32_t sz;

        if (pos < 0 || (uint64_t)pos + 8u > (uint64_t)fileSize) {
            break;
        }
        if (fread(ch, 1, 8, f) != 8) {
            break;
        }
        sz = maRdU32(ch + 4);

        if (memcmp(ch, "fmt ", 4) == 0) {
            unsigned char fmt[40];
            size_t need = (sz < (uint32_t)sizeof(fmt)) ? (size_t)sz : sizeof(fmt);
            memset(fmt, 0, sizeof(fmt));
            if (need < 16u || fread(fmt, 1, need, f) != need) {
                return -1;
            }
            fmtTag = maRdU16(fmt);
            channels = maRdU16(fmt + 2);
            rate = maRdU32(fmt + 4);
            bits = maRdU16(fmt + 14);
            if (fmtTag == 0xFFFEu && need >= 40u && maRdU16(fmt + 24) == 1u) {
                fmtTag = 1u; /* WAVE_FORMAT_EXTENSIBLE with PCM sub-format */
            }
            {
                long rest = (long)sz - (long)need;
                if (rest < 0) {
                    return -1;
                }
                if (rest > 0 && fseek(f, rest, SEEK_CUR) != 0) {
                    return -1;
                }
                if ((sz & 1u) != 0 && fseek(f, 1, SEEK_CUR) != 0) {
                    return -1;
                }
            }
            haveFmt = 1;
            if (haveData) {
                break;
            }
        } else if (memcmp(ch, "data", 4) == 0) {
            dataOff = (uint32_t)(pos + 8);
            dataBytes = sz;
            if ((uint64_t)dataOff > (uint64_t)fileSize) {
                return -1;
            }
            if (dataBytes == 0u || dataBytes == 0xFFFFFFFFu) {
                dataBytes = (uint32_t)((uint64_t)fileSize - (uint64_t)dataOff);
            } else if ((uint64_t)dataOff + (uint64_t)dataBytes > (uint64_t)fileSize) {
                dataBytes = (uint32_t)((uint64_t)fileSize - (uint64_t)dataOff);
            }
            haveData = 1;
            if (haveFmt) {
                break;
            }
            /* data before fmt: skip its body and keep looking for fmt */
            if (sz == 0u || sz == 0xFFFFFFFFu) {
                break;
            }
            {
                uint64_t next = (uint64_t)dataOff + (uint64_t)sz + (uint64_t)(sz & 1u);
                if (next >= (uint64_t)fileSize) {
                    break;
                }
                if (fseek(f, (long)next, SEEK_SET) != 0) {
                    break;
                }
            }
        } else {
            uint64_t next = (uint64_t)pos + 8u + (uint64_t)sz + (uint64_t)(sz & 1u);
            if (next > (uint64_t)fileSize) {
                break;
            }
            if (fseek(f, (long)(sz + (sz & 1u)), SEEK_CUR) != 0) {
                break;
            }
        }
    }

    if (!haveFmt || !haveData) {
        return -1;
    }
    if (fmtTag != 1u || bits != 16u || (channels != 1u && channels != 2u) || rate == 0u) {
        return -1;
    }
    if (dataBytes < (uint32_t)channels * 2u) {
        return -1;
    }
    out->sampleRate = rate;
    out->channels = channels;
    out->bitsPerSample = bits;
    out->dataOffset = dataOff;
    out->dataBytes = dataBytes;
    if (fseek(f, (long)dataOff, SEEK_SET) != 0) {
        return -1;
    }
    return 0;
}

/* -------------------------------- FFT ---------------------------------- */

typedef struct {
    float win[MA_FFT_N];
    float cosT[MA_FFT_N / 2];
    float sinT[MA_FFT_N / 2];
    float re[MA_FFT_N];
    float im[MA_FFT_N];
    float hist[MA_FFT_N];
    float spec[MA_FFT_BINS];
    float level;
    int histN;
} MusicFft;

static float maClamp01(float v)
{
    if (!(v > 0.0f)) {
        return 0.0f; /* also maps NaN to 0 */
    }
    if (v > 1.0f) {
        return 1.0f;
    }
    return v;
}

static void musicFftInit(MusicFft *fft)
{
    int i;
    if (fft == NULL) {
        return;
    }
    memset(fft, 0, sizeof(*fft));
    for (i = 0; i < MA_FFT_N / 2; i++) {
        float a = 2.0f * 3.14159265358979f * (float)i / (float)MA_FFT_N;
        fft->cosT[i] = cosf(a);
        fft->sinT[i] = sinf(a);
    }
    for (i = 0; i < MA_FFT_N; i++) {
        fft->win[i] = 0.5f - 0.5f * cosf(2.0f * 3.14159265358979f * (float)i / (float)(MA_FFT_N - 1));
    }
    fft->histN = 0;
    fft->level = 0.0f;
}

static void musicFftReset(MusicFft *fft)
{
    if (fft == NULL) {
        return;
    }
    fft->histN = 0;
    fft->level = 0.0f;
    memset(fft->spec, 0, sizeof(fft->spec));
}

/* In-place radix-2 FFT (same formulation as the reference ring.c). */
static void musicFftRun(MusicFft *fft)
{
    const int n = MA_FFT_N;
    float *re = fft->re;
    float *im = fft->im;
    int i, len;

    for (i = 1; i < n; i++) {
        int j = 0;
        int bit = n >> 1;
        int k;
        for (k = 1; k < n; k <<= 1) {
            /* compute bit-reversed index without a lookup table */
            if (i & k) {
                j |= bit;
            }
            bit >>= 1;
        }
        if (i < j) {
            float tr = re[i];
            float ti = im[i];
            re[i] = re[j];
            im[i] = im[j];
            re[j] = tr;
            im[j] = ti;
        }
    }
    for (len = 2; len <= n; len <<= 1) {
        int half = len >> 1;
        int step = n / len;
        int base;
        for (base = 0; base < n; base += len) {
            int j;
            for (j = 0; j < half; j++) {
                float wr = fft->cosT[j * step];
                float wi = -fft->sinT[j * step];
                float ar = re[base + j + half];
                float ai = im[base + j + half];
                float vr = ar * wr - ai * wi;
                float vi = ar * wi + ai * wr;
                re[base + j + half] = re[base + j] - vr;
                im[base + j + half] = im[base + j] - vi;
                re[base + j] += vr;
                im[base + j] += vi;
            }
        }
    }
}

/* Analyze the 1024-sample history: Hann window -> FFT -> 64 log bins. */
static void musicFftAnalyze(MusicFft *fft, int sampleRate)
{
    float sr = (sampleRate >= 8000) ? (float)sampleRate : 44100.0f;
    float ratio = MA_FFT_F1 / MA_FFT_F0;
    double sum = 0.0;
    float rms;
    int i;
    int b;

    for (i = 0; i < MA_FFT_N; i++) {
        float s = fft->hist[i];
        sum += (double)s * (double)s;
        fft->re[i] = s * fft->win[i];
        fft->im[i] = 0.0f;
    }
    rms = (float)sqrt(sum / (double)MA_FFT_N);
    fft->level = maClamp01(rms * 4.2f);

    musicFftRun(fft);

    for (b = 0; b < MA_FFT_BINS; b++) {
        float lo = MA_FFT_F0 * powf(ratio, (float)b / (float)MA_FFT_BINS);
        float hi = MA_FFT_F0 * powf(ratio, (float)(b + 1) / (float)MA_FFT_BINS);
        int k0 = (int)(lo * (float)MA_FFT_N / sr);
        int k1 = (int)(hi * (float)MA_FFT_N / sr);
        float m = 0.0f;
        float db;
        float n;
        int k;
        if (k0 < 1) {
            k0 = 1;
        }
        if (k1 <= k0) {
            k1 = k0 + 1;
        }
        if (k1 > MA_FFT_N / 2) {
            k1 = MA_FFT_N / 2;
        }
        for (k = k0; k < k1 && k < MA_FFT_N / 2; k++) {
            float v = sqrtf(fft->re[k] * fft->re[k] + fft->im[k] * fft->im[k]);
            if (v > m) {
                m = v;
            }
        }
        db = 20.0f * log10f(m * 2.0f / (float)MA_FFT_N + 1e-7f);
        n = (db + 56.0f) / 56.0f;                          /* below -56 dB -> 0 */
        n *= 1.0f + 0.30f * (float)b / (float)MA_FFT_BINS; /* high-frequency lift */
        fft->spec[b] = maClamp01(n);
    }
}

/* Feed decoded PCM (signed 16-bit interleaved).  Left/right are averaged.
   Returns 1 when a new 1024-sample spectrum was produced, else 0. */
static int musicFftPush(MusicFft *fft, const int16_t *pcm, int frames, int channels, int sampleRate)
{
    int analyzed = 0;
    int i;
    if (fft == NULL || pcm == NULL || frames <= 0 || channels <= 0) {
        return 0;
    }
    for (i = 0; i < frames; i++) {
        int32_t acc = 0;
        int c;
        for (c = 0; c < channels; c++) {
            acc += (int32_t)pcm[i * channels + c];
        }
        fft->hist[fft->histN++] = (float)acc / (float)channels / 32768.0f;
        if (fft->histN >= MA_FFT_N) {
            musicFftAnalyze(fft, sampleRate);
            fft->histN = 0;
            analyzed = 1;
        }
    }
    return analyzed;
}

#endif /* MUSIC_AUDIO_ENABLED || MUSIC_AUDIO_HOST_TEST */

/* ======================================================================== */
/* Non-Waveshare / non-ESP32 builds: safe no-op stubs.                      */
/* ======================================================================== */
#if !MUSIC_AUDIO_ENABLED

void musicAudioInit() {}
void musicAudioMarkActive() {}
bool musicAudioReady() { return false; }
bool musicAudioSdMounted() { return false; }
bool musicAudioSdSpace(uint64_t *total_bytes, uint64_t *free_bytes)
{
    if (total_bytes) *total_bytes = 0;
    if (free_bytes) *free_bytes = 0;
    return false;
}
bool musicAudioRemount() { return false; }
int  musicAudioTrackCount() { return 0; }
int  musicAudioIndex() { return 0; }
const char *musicAudioTitle() { return ""; }
const char *musicAudioTitleAt(int idx) { (void)idx; return ""; }
const char *musicAudioFileNameAt(int idx) { (void)idx; return ""; }
bool musicAudioPlaying() { return false; }
bool musicAudioPaused() { return false; }
float musicAudioPositionSec() { return 0.0f; }
float musicAudioTotalSec() { return 0.0f; }
int musicAudioSpectrum(float *out, int n)
{
    if (out != NULL && n > 0) {
        int k = (n > MUSIC_AUDIO_SPECTRUM_BINS) ? MUSIC_AUDIO_SPECTRUM_BINS : n;
        int i;
        for (i = 0; i < k; i++) {
            out[i] = 0.0f;
        }
    }
    return 0;
}
float musicAudioLevel() { return 0.0f; }
const char *musicAudioLyricCur() { return ""; }
const char *musicAudioLyricNext() { return ""; }
float musicAudioLyricAge() { return 0.0f; }
float musicAudioLyricPhase() { return 0.0f; }
void musicAudioUploadBegin() {}
void musicAudioUploadEnd() {}
void musicAudioTogglePlay() {}
void musicAudioSetPaused(bool paused) { (void)paused; }
int musicAudioVolume() { return 0; }
void musicAudioSetVolume(int percent) { (void)percent; }
void musicAudioNext() {}
void musicAudioPrev() {}
void musicAudioPlayIndex(int idx) { (void)idx; }
const char *musicAudioPath() { return ""; }

#else /* MUSIC_AUDIO_ENABLED */

/* ======================================================================== */
/* Waveshare ESP32-S3 implementation                                          */
/* ======================================================================== */

#include <Arduino.h>
#include <Preferences.h>
#include <Wire.h>
#include <stddef.h>
#include <strings.h>
#include <dirent.h>
#include <sys/stat.h>
#include <errno.h>

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "driver/gpio.h"
#include "driver/i2s_std.h"
#include "driver/spi_master.h"
#include "driver/sdspi_host.h"
#include "sdmmc_cmd.h"
#include "esp_vfs_fat.h"
#include "esp_heap_caps.h"
#include "esp_err.h"
#include "esp_log.h"

#include "music_lrc.h"
#include "helix/mp3dec.h"

static const char *TAG = "music";

/* ---- board pins (Waveshare ESP32-S3-Touch-AMOLED-2.16, same as reference) ---- */
#define MA_I2C_SDA        15
#define MA_I2C_SCL        14
#define MA_ES8311_ADDR    0x18
#define MA_PA_PIN         46

#define MA_I2S_MCLK       42
#define MA_I2S_BCLK       9
#define MA_I2S_LRCK       45
#define MA_I2S_DOUT       8

#define MA_SD_SCLK        2
#define MA_SD_MOSI        1
#define MA_SD_MISO        3
#define MA_SD_CS          41

#define MA_BTN_PIN        0
#define MA_VOL_BTN_PIN    18

#define MA_VOL_DEFAULT    80
#define MA_VOL_STEP       10
#define MA_VOL_LONG_MS    800u
#define MA_VOL_DOUBLE_MS  320u
#define MA_VOL_DEBOUNCE_MS 20u

#define MA_SD_MOUNT       "/sdcard"
#define MA_LIB_DIR        "/sdcard/music"

/* ---- library / limits ---- */
#define MA_MAX_TRACKS     64
#define MA_TITLE_MAX      96
#define MA_PATH_MAX       224
#define MA_IN_BUF         8192
#define MA_MP3_PAD        64
#define MA_LRC_FILE_MAX   (24 * 1024)
#define MA_FFT_BINS_PUB   MUSIC_AUDIO_SPECTRUM_BINS

#define MA_KIND_NONE      0
#define MA_KIND_MP3       1
#define MA_KIND_WAV       2
#define MA_KIND_FLAC      3

/* ---- timing ---- */
#define MA_HEARTBEAT_MS   1500u
#define MA_BTN_LONG_MS    600u
#define MA_BTN_DOUBLE_MS  320u
#define MA_BTN_DEBOUNCE_MS 20u

/* ---- commands from main task / button ---- */
enum {
    MA_CMD_NONE = 0,
    MA_CMD_TOGGLE,
    MA_CMD_PAUSE,
    MA_CMD_RESUME,
    MA_CMD_NEXT,
    MA_CMD_PREV,
    MA_CMD_PLAY_IDX
};

/* ---- track table (main task writes during scan; audio task reads when not busy) ---- */
typedef struct {
    char title[MA_TITLE_MAX];   /* UTF-8, extension stripped */
    char path[MA_PATH_MAX];     /* absolute VFS path */
    uint8_t isMp3;
    uint8_t isFlac;
} MusicTrack;

static MusicTrack s_tracks[MA_MAX_TRACKS];
static volatile int s_trackCount = 0;

/* ---- shared flags ---- */
static volatile bool s_initStarted = false;
static volatile bool s_uploading = false;
static volatile bool s_taskQuiescent = false;
static volatile bool s_sdMounted = false;
static volatile bool s_libBusy = false;
static volatile uint32_t s_libGen = 0;
static volatile uint32_t s_lastActiveMs = 0;
static volatile int s_rescanIdx = -1;
static volatile int s_volumePct = MA_VOL_DEFAULT; /* 0..100, applied in writePcm */
static Preferences s_volumePrefs;
static bool s_volumePrefsReady = false;

static TaskHandle_t s_task = NULL;
static i2s_chan_handle_t s_tx = NULL;
static sdmmc_card_t *s_card = NULL;
static bool s_sdBusInited = false;
static bool s_i2sOk = false;
static int  s_i2sRate = 0;

/* ---- lock-protected snapshot read by getters on any task ---- */
typedef struct {
    int index;                       /* 1-based, 0 = none */
    bool playing;
    bool paused;
    float pos;
    float total;
    float lyricAge;
    float lyricPhase;
    float level;
    float spectrum[MA_FFT_BINS_PUB];
    char title[MA_TITLE_MAX];
    char lyricCur[MUSIC_LRC_TEXT_MAX];
    char lyricNext[MUSIC_LRC_TEXT_MAX];
    char path[MA_PATH_MAX];
} MusicSnapshot;

static MusicSnapshot s_snap;
static MusicSnapshot s_pubTmp;       /* audio task only, keeps publishAll off the stack */
static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED;

/* ---- audio-task owned engine state ---- */
typedef struct {
    int cur;                 /* 0-based current/desired track, -1 = none */
    bool prepared;           /* session open + metadata/lyrics loaded for cur */
    bool playing;            /* actively feeding I2S */
    bool userPaused;
    int pendingSelect;       /* -1 none; set by commands */
    uint32_t libSeen;
    uint32_t retryAt;        /* backoff when all tracks fail to open */
    int kind;
    FILE *f;
    HMP3Decoder dec;
    int mp3Left;
    int mp3Off;
    int mp3Eof;
    int mp3ErrSkip;
    MusicWavInfo wav;
    uint32_t wavLeft;
    int32_t *flacOut;        /* microFLAC int32 left-justified output (PSRAM) */
    int16_t *flacPcm;        /* converted 16-bit PCM for writePcm (PSRAM) */
    uint32_t flacOutCap;     /* capacity in interleaved samples */
    int flacChannels;
    int flacBits;
    int flacInLen;           /* unread bytes in B->mp3In */
    int flacInOff;
    bool flacEof;
    int rate;
    double posSec;
    float totalSec;
    int i2sErrLogs;
} MusicEngine;

static MusicEngine s_eng;
static FLACDecoder s_flacDec;

/* ---- audio-task working buffers (PSRAM first) ---- */
typedef struct {
    int16_t mp3Out[MAX_NCHAN * MAX_NSAMP];      /* 2304 samples = 4608 B */
    int16_t stereo[1152 * 2];                   /* mono->stereo chunk = 4608 B */
    int16_t wavIn[1024 * 2];                    /* 1024 stereo frames = 4096 B */
    uint8_t mp3In[MA_IN_BUF + MA_MP3_PAD];      /* 8256 B (pad for truncated final frame) */
    MusicFft fft;                               /* ~21 KB */
    MusicLrcTable lrc;                          /* ~26 KB */
    char lrcText[MA_LRC_FILE_MAX + 1];          /* 24.6 KB */
} MusicBuffers;

static MusicBuffers *s_buf = NULL;

/* ---- command hand-off (spinlock protected) ---- */
static volatile int s_cmd = MA_CMD_NONE;
static volatile int s_cmdArg = 0;

/* ---- getters' static return buffers (main-loop callers) ---- */
static char s_apiTitle[MA_TITLE_MAX];
static char s_apiCur[MUSIC_LRC_TEXT_MAX];
static char s_apiNext[MUSIC_LRC_TEXT_MAX];
static char s_apiPath[MA_PATH_MAX];

/* ------------------------------------------------------------------------ */
/* small helpers                                                             */
/* ------------------------------------------------------------------------ */

static void *maAllocPsram(size_t n)
{
    void *p = heap_caps_malloc(n, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (p == NULL) {
        p = heap_caps_malloc(n, MALLOC_CAP_8BIT);
    }
    return p;
}

static bool maActiveNow(uint32_t nowMs)
{
    uint32_t last = s_lastActiveMs;
    if (last == 0) {
        return false;
    }
    return (uint32_t)(nowMs - last) < MA_HEARTBEAT_MS;
}

static void postCommand(int cmd, int arg)
{
    portENTER_CRITICAL(&s_mux);
    s_cmd = cmd;
    s_cmdArg = arg;
    portEXIT_CRITICAL(&s_mux);
}

static bool takeCommand(int *outCmd, int *outArg)
{
    int c;
    int a;
    portENTER_CRITICAL(&s_mux);
    c = s_cmd;
    a = s_cmdArg;
    if (c != MA_CMD_NONE) {
        s_cmd = MA_CMD_NONE;
        s_cmdArg = 0;
    }
    portEXIT_CRITICAL(&s_mux);
    if (outCmd != NULL) {
        *outCmd = c;
    }
    if (outArg != NULL) {
        *outArg = a;
    }
    return c != MA_CMD_NONE;
}

static bool maCmdPending(void)
{
    return s_cmd != MA_CMD_NONE;
}

static void maResetFft(void)
{
    if (s_buf != NULL) {
        musicFftReset(&s_buf->fft);
    }
}

/* Copy the complete engine view into the shared snapshot.  Audio task only.
   Must not run while the main task is rewriting the track table. */
static void publishAll(void)
{
    MusicSnapshot *s = &s_pubTmp;
    int count;
    int cur;

    if (s_buf == NULL || s_libBusy) {
        return;
    }
    memset(s, 0, sizeof(*s));
    count = s_trackCount;
    cur = s_eng.cur;
    if (cur >= 0 && cur < count) {
        const MusicTrack *t = &s_tracks[cur];
        s->index = cur + 1;
        musicCopyUtf8(s->title, sizeof(s->title), t->title, strlen(t->title));
        musicCopyUtf8(s->path, sizeof(s->path), t->path, strlen(t->path));
    }
    s->playing = s_eng.playing;
    s->paused = (s->index > 0 && !s->playing);
    if (s_eng.prepared && s->index > 0) {
        const char *c = NULL;
        const char *n = NULL;
        float cStart = 0.0f;
        float nStart = 0.0f;
        int i;
        s->pos = (float)s_eng.posSec;
        s->total = (s_eng.totalSec > 0.0f) ? s_eng.totalSec : 0.0f;
        musicLrcSeekWindow(&s_buf->lrc, (float)s_eng.posSec, &c, &n, &cStart, &nStart);
        if (c != NULL) {
            musicCopyUtf8(s->lyricCur, sizeof(s->lyricCur), c, strlen(c));
            float end = (nStart > cStart) ? nStart : s->total;
            float age = s->pos - cStart;
            if (!(age > 0.0f)) age = 0.0f;
            s->lyricAge = age;
            s->lyricPhase = (end > cStart) ? (age / (end - cStart)) : 0.0f;
            if (!(s->lyricPhase > 0.0f)) s->lyricPhase = 0.0f;
            if (s->lyricPhase > 1.0f) s->lyricPhase = 1.0f;
        }
        if (n != NULL) {
            musicCopyUtf8(s->lyricNext, sizeof(s->lyricNext), n, strlen(n));
        }
        for (i = 0; i < MA_FFT_BINS_PUB; i++) {
            s->spectrum[i] = s_buf->fft.spec[i];
        }
        s->level = s_buf->fft.level;
    }

    portENTER_CRITICAL(&s_mux);
    s_snap = *s;
    portEXIT_CRITICAL(&s_mux);
}

/* ------------------------------------------------------------------------ */
/* ES8311 (shared Wire, 0x18)                                                */
/* ------------------------------------------------------------------------ */

static bool esWrite(uint8_t reg, uint8_t val)
{
    Wire.beginTransmission((uint8_t)MA_ES8311_ADDR);
    Wire.write(reg);
    Wire.write(val);
    return Wire.endTransmission(true) == 0;
}

static int esRead(uint8_t reg)
{
    int v = -1;
    Wire.beginTransmission((uint8_t)MA_ES8311_ADDR);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0) {
        return -1;
    }
    if (Wire.requestFrom((uint8_t)MA_ES8311_ADDR, (size_t)1) != 1) {
        return -1;
    }
    v = (int)(Wire.read() & 0xFF);
    return v;
}

/*
 * ES8311 bring-up for this board: slave mode, MCLK = 256*fs from the ESP32,
 * 16-bit Philips I2S, DAC only (ADC muted; ES7210 is not used).
 *
 * Sequence follows the vendor/esp_codec_dev init (as in the reference
 * music-ring audio.c) plus the registers really needed for playback:
 *   0x16 ADC OSR, 0x13 headphone driver, 0x1B/0x1C ADC filters,
 *   0x09/0x0A = 16-bit I2S word length, DAC unmute + analog/DAC power-up.
 * For 8k..48k @ 256fs the clock-coefficient registers are identical
 * (pre_div=1, pre_multi=1, adc/dac_div=1, fs_mode=0, lrck=0xff, bclk_div=4,
 *  osr=0x10), so no reconfiguration is needed on sample-rate change.
 */
static void es8311Init(void)
{
    int fails = 0;
    int id1;
    int id2;
    bool touched = false;

    /* amoledBegin() already called Wire.begin(15,14); bflyLiveBegin() set
       400 kHz.  begin() is idempotent in Arduino-ESP32 3.x; run the codec
       init at 100 kHz and restore 400 kHz for the IMU afterwards. */
    Wire.begin(MA_I2C_SDA, MA_I2C_SCL);
    Wire.setClock(100000);

    id1 = esRead(0xFD);
    id2 = esRead(0xFE);

#define MA_ESW(reg, val) do { \
        if (!esWrite((uint8_t)(reg), (uint8_t)(val))) { fails++; } else { touched = true; } \
    } while (0)

    MA_ESW(0x44, 0x08);                 /* I2C noise immunity (vendor writes twice) */
    delay(1);
    MA_ESW(0x44, 0x08);
    MA_ESW(0x01, 0x30);                 /* clock manager: MCLK/BCLK on */
    MA_ESW(0x02, 0x00);                 /* pre-divider / multiplier */
    MA_ESW(0x03, 0x10);                 /* ADC OSR 16 (unused, standard value) */
    MA_ESW(0x16, 0x24);                 /* ADC standard audio mode + 24 dB */
    MA_ESW(0x04, 0x10);                 /* DAC OSR 16 = 64*fs */
    MA_ESW(0x05, 0x00);                 /* ADC/DAC clock divider = 1 */
    MA_ESW(0x0B, 0x00);                 /* power-up phase A */
    MA_ESW(0x0C, 0x00);                 /* power-up phases B/C */
    MA_ESW(0x10, 0x1F);                 /* analog bias */
    MA_ESW(0x11, 0x7F);
    MA_ESW(0x00, 0x80);                 /* power up state machine; bit6=0 slave */
    MA_ESW(0x01, 0x3F);                 /* all clocks on, MCLK from MCLK pin */
    /* clock coefficients for 256*fs (identical for 8k..48k) */
    MA_ESW(0x02, 0x00);
    MA_ESW(0x05, 0x00);
    MA_ESW(0x03, 0x10);
    MA_ESW(0x04, 0x10);
    MA_ESW(0x07, 0x00);
    MA_ESW(0x08, 0xFF);
    MA_ESW(0x06, 0x03);
    /* serial audio ports: standard Philips I2S, 16-bit word length */
    MA_ESW(0x09, 0x0C);                 /* DAC SDP in: 16-bit I2S, unmuted */
    MA_ESW(0x0A, 0x4C);                 /* ADC SDP out: 16-bit I2S, muted (unused) */
    MA_ESW(0x13, 0x10);                 /* headphone driver */
    MA_ESW(0x1B, 0x0A);                 /* ADC high-pass filter */
    MA_ESW(0x1C, 0x6A);
    MA_ESW(0x17, 0xBF);                 /* ADC volume (unused) */
    MA_ESW(0x0E, 0x02);                 /* analog PGA + ADC modulator */
    MA_ESW(0x12, 0x00);                 /* DAC power up */
    MA_ESW(0x14, 0x1A);                 /* analog output */
    MA_ESW(0x0D, 0x01);                 /* analog blocks power up */
    MA_ESW(0x31, 0x00);                 /* DAC unmute */
    MA_ESW(0x32, 0xBF);                 /* DAC volume 0 dB */
    MA_ESW(0x37, 0x08);                 /* bypass DAC EQ */
#undef MA_ESW
    (void)touched;

    Wire.setClock(400000);

    if (fails > 0) {
        log_w(TAG, "ES8311 init: %d/%d writes NAK (id regs %02X %02X) - check codec/pins",
              fails, 34, id1 < 0 ? 0 : id1, id2 < 0 ? 0 : id2);
    } else {
        log_i(TAG, "ES8311 ready (id %02X %02X)", id1 < 0 ? 0 : id1, id2 < 0 ? 0 : id2);
    }
}

/* ------------------------------------------------------------------------ */
/* I2S0 std TX, 16-bit stereo, MCLK = 256*fs                                 */
/* ------------------------------------------------------------------------ */

static bool i2sInit(void)
{
    i2s_chan_config_t chanCfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
    i2s_std_clk_config_t clkCfg = I2S_STD_CLK_DEFAULT_CONFIG(44100);
    i2s_std_slot_config_t slotCfg =
        I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO);
    i2s_std_config_t stdCfg;
    esp_err_t err;

    chanCfg.auto_clear = true;      /* send silence on underrun (no repeated last buffer) */
    chanCfg.dma_desc_num = 6;
    chanCfg.dma_frame_num = 256;    /* 6*256 stereo frames ~= 35 ms @ 44.1k */

    err = i2s_new_channel(&chanCfg, &s_tx, NULL);
    if (err != ESP_OK) {
        log_e(TAG, "i2s_new_channel failed: %d", (int)err);
        s_tx = NULL;
        return false;
    }

    memset(&stdCfg, 0, sizeof(stdCfg));
    clkCfg.mclk_multiple = I2S_MCLK_MULTIPLE_256;
    stdCfg.clk_cfg = clkCfg;
    stdCfg.slot_cfg = slotCfg;
    stdCfg.gpio_cfg.mclk = (gpio_num_t)MA_I2S_MCLK;
    stdCfg.gpio_cfg.bclk = (gpio_num_t)MA_I2S_BCLK;
    stdCfg.gpio_cfg.ws = (gpio_num_t)MA_I2S_LRCK;
    stdCfg.gpio_cfg.dout = (gpio_num_t)MA_I2S_DOUT;
    stdCfg.gpio_cfg.din = I2S_GPIO_UNUSED;

    err = i2s_channel_init_std_mode(s_tx, &stdCfg);
    if (err != ESP_OK) {
        log_e(TAG, "i2s_channel_init_std_mode failed: %d", (int)err);
        i2s_del_channel(s_tx);
        s_tx = NULL;
        return false;
    }
    err = i2s_channel_enable(s_tx);
    if (err != ESP_OK) {
        log_e(TAG, "i2s_channel_enable failed: %d", (int)err);
        i2s_del_channel(s_tx);
        s_tx = NULL;
        return false;
    }
    s_i2sRate = 44100;
    s_i2sOk = true;
    return true;
}

static bool i2sSetRate(int rate)
{
    i2s_std_clk_config_t clkCfg = I2S_STD_CLK_DEFAULT_CONFIG(rate);
    esp_err_t err;
    if (!s_i2sOk || s_tx == NULL) {
        return false;
    }
    if (rate <= 0 || rate == s_i2sRate) {
        return true;
    }
    i2s_channel_disable(s_tx);
    clkCfg.mclk_multiple = I2S_MCLK_MULTIPLE_256;
    err = i2s_channel_reconfig_std_clock(s_tx, &clkCfg);
    if (err == ESP_OK) {
        s_i2sRate = rate;
    } else {
        log_w(TAG, "i2s rate %d reconfig failed: %d", rate, (int)err);
    }
    i2s_channel_enable(s_tx);
    return err == ESP_OK;
}

/* ------------------------------------------------------------------------ */
/* SD card (SPI3) + library scan                                             */
/* ------------------------------------------------------------------------ */

static bool sdTryMount(void)
{
    spi_bus_config_t buscfg;
    sdmmc_host_t host;
    sdspi_device_config_t slot;
    esp_vfs_fat_mount_config_t mcfg;
    sdmmc_card_t *card = NULL;
    esp_err_t err;

    if (!s_sdBusInited) {
        memset(&buscfg, 0, sizeof(buscfg));
        buscfg.mosi_io_num = MA_SD_MOSI;
        buscfg.miso_io_num = MA_SD_MISO;
        buscfg.sclk_io_num = MA_SD_SCLK;
        buscfg.quadwp_io_num = -1;
        buscfg.quadhd_io_num = -1;
        buscfg.max_transfer_sz = 4096;
        err = spi_bus_initialize(SPI3_HOST, &buscfg, SPI_DMA_CH_AUTO);
        if (err == ESP_OK || err == ESP_ERR_INVALID_STATE) {
            s_sdBusInited = true;
        } else {
            log_w(TAG, "SD SPI bus init failed: %d", (int)err);
            return false;
        }
    }

    host = SDSPI_HOST_DEFAULT();
    host.slot = SPI3_HOST;
    slot = SDSPI_DEVICE_CONFIG_DEFAULT();
    slot.host_id = SPI3_HOST;
    slot.gpio_cs = (gpio_num_t)MA_SD_CS;

    memset(&mcfg, 0, sizeof(mcfg));
    mcfg.format_if_mount_failed = false;
    mcfg.max_files = 8;
    mcfg.allocation_unit_size = 16 * 1024;

    err = esp_vfs_fat_sdspi_mount(MA_SD_MOUNT, &host, &slot, &mcfg, &card);
    if (err != ESP_OK) {
        log_w(TAG, "SD mount failed: %s (%d)", esp_err_to_name(err), (int)err);
        s_card = NULL;
        /* On a failed mount the SDSPI device is deinitialised internally but
           the SPI bus may stay allocated.  Free it so a later remount starts
           clean; if it cannot be freed we keep the bus and retry mount. */
        if (spi_bus_free(SPI3_HOST) == ESP_OK) {
            s_sdBusInited = false;
        }
        return false;
    }
    s_card = card;
    mkdir(MA_LIB_DIR, 0755); /* create /sdcard/music; EEXIST is fine */
    return true;
}

static int maTrackCmp(const char *a, const char *b)
{
    return strcmp(a, b);
}

/* Insert sorted by path; keeps at most MA_MAX_TRACKS (lexicographically
   smallest 64 when the card holds more). */
static void addTrack(const char *path, const char *name)
{
    const char *dot = strrchr(name, '.');
    int isMp3;
    int isFlac;
    int count;
    int pos;
    MusicTrack *t;

    if (dot == NULL || dot == name) {
        return;
    }
    isMp3 = (strcasecmp(dot, ".mp3") == 0);
    isFlac = (strcasecmp(dot, ".flac") == 0);
    if (!isMp3 && !isFlac && strcasecmp(dot, ".wav") != 0) {
        return;
    }
    if (strlen(path) >= MA_PATH_MAX) {
        return;
    }
    count = s_trackCount;
    if (count >= MA_MAX_TRACKS) {
        if (maTrackCmp(path, s_tracks[MA_MAX_TRACKS - 1].path) >= 0) {
            return;
        }
    } else {
        count++;
        s_trackCount = count;
    }
    pos = count - 1;
    while (pos > 0 && maTrackCmp(s_tracks[pos - 1].path, path) > 0) {
        s_tracks[pos] = s_tracks[pos - 1];
        pos--;
    }
    t = &s_tracks[pos];
    memset(t, 0, sizeof(*t));
    musicCopyUtf8(t->title, sizeof(t->title), name, (size_t)(dot - name));
    strncpy(t->path, path, sizeof(t->path) - 1);
    t->isMp3 = (uint8_t)isMp3;
    t->isFlac = (uint8_t)isFlac;
}

static void scanDir(const char *dir)
{
    DIR *d = opendir(dir);
    struct dirent *e;
    if (d == NULL) {
        return;
    }
    while ((e = readdir(d)) != NULL) {
        char path[MA_PATH_MAX];
        struct stat st;
        int n;
        if (e->d_name[0] == '.') {
            continue;
        }
        n = snprintf(path, sizeof(path), "%s/%s", dir, e->d_name);
        if (n <= 0 || n >= (int)sizeof(path)) {
            continue;
        }
        if (stat(path, &st) != 0) {
            continue;
        }
        if ((st.st_mode & S_IFDIR) != 0) {
            continue; /* do not recurse */
        }
        if (s_trackCount >= MA_MAX_TRACKS) {
            /* addTrack still accepts a path that sorts before the last slot */
        }
        addTrack(path, e->d_name);
    }
    closedir(d);
}

/*
 * Rebuild the track table.  Main task only.
 * Sets libBusy while the table is inconsistent so the audio task will not
 * touch it.  Callers must guarantee the audio task is not in openTrack():
 * init (no task yet), remount (no SD => no tracks/playing), uploadEnd (the
 * audio task waits on s_uploading).
 */
static void scanLibrary(void)
{
    s_libBusy = true;
    s_trackCount = 0;
    if (s_sdMounted) {
        mkdir(MA_LIB_DIR, 0755);
        scanDir(MA_LIB_DIR);
        scanDir(MA_SD_MOUNT); /* also allow files in the card root */
    }
    portENTER_CRITICAL(&s_mux);
    s_libGen = s_libGen + 1u;
    portEXIT_CRITICAL(&s_mux);
    s_libBusy = false;
}

/* ------------------------------------------------------------------------ */
/* Lyrics                                                                    */
/* ------------------------------------------------------------------------ */

static void loadLyric(const char *audioPath)
{
    char lrcPath[MA_PATH_MAX];
    char txtPath[MA_PATH_MAX];
    char *dot;
    size_t n;
    struct stat stLrc;
    struct stat stTxt;
    bool hasLrc = false;
    bool hasTxt = false;
    const char *pick = NULL;
    const char *other = NULL;
    int lines = 0;

    musicLrcReset(&s_buf->lrc);
    n = strlen(audioPath);
    if (n == 0 || n >= sizeof(lrcPath)) {
        return;
    }
    memcpy(lrcPath, audioPath, n + 1);
    memcpy(txtPath, audioPath, n + 1);
    dot = strrchr(lrcPath, '.');
    if (dot == NULL) {
        return;
    }
    if ((size_t)(dot - lrcPath) + 5u > sizeof(lrcPath)) {
        return;
    }
    memcpy(dot, ".lrc", 5); /* includes NUL */
    memcpy(strrchr(txtPath, '.'), ".txt", 5);

    hasLrc = (stat(lrcPath, &stLrc) == 0);
    hasTxt = (stat(txtPath, &stTxt) == 0);
    if (hasLrc && hasTxt) {
        /* Both formats exist: use the newer one. This makes replacing a song's
           .lrc lyric with a new .txt (or vice versa) pick up the new lyric
           without needing to delete the old file. Ties prefer .lrc. */
        if (stTxt.st_mtime > stLrc.st_mtime) {
            pick = txtPath;
            other = lrcPath;
        } else {
            pick = lrcPath;
            other = txtPath;
        }
    } else if (hasLrc) {
        pick = lrcPath;
        other = txtPath;
    } else if (hasTxt) {
        pick = txtPath;
        other = lrcPath;
    } else {
        return;
    }

    for (int attempt = 0; attempt < 2; attempt++) {
        const char *path = attempt == 0 ? pick : other;
        FILE *f;
        size_t got;
        if (path == NULL) {
            break;
        }
        f = fopen(path, "rb");
        if (f == NULL) {
            continue;
        }
        got = fread(s_buf->lrcText, 1, MA_LRC_FILE_MAX, f);
        fclose(f);
        s_buf->lrcText[got] = 0;
        lines = musicLrcParse(&s_buf->lrc, s_buf->lrcText);
        if (lines == 0) {
            /* .txt (or a timestamp-less .lrc) may be plain lyrics; spread the
               lines across the track duration so they auto-advance. */
            lines = musicLrcParsePlain(&s_buf->lrc, s_buf->lrcText, s_eng.totalSec);
        }
        if (lines > 0) {
            log_i(TAG, "lyric: %d lines (%s) for %s", lines,
                  strrchr(path, '.') ? strrchr(path, '.') : "", s_tracks[s_eng.cur].title);
            return;
        }
    }
}

/* ------------------------------------------------------------------------ */
/* Track open / close                                                        */
/* ------------------------------------------------------------------------ */

static void closeSession(void)
{
    if (s_eng.f != NULL) {
        fclose(s_eng.f);
        s_eng.f = NULL;
    }
    if (s_eng.dec != NULL) {
        MP3FreeDecoder(s_eng.dec);
        s_eng.dec = NULL;
    }
    if (s_eng.flacOut != NULL) {
        free(s_eng.flacOut);
        s_eng.flacOut = NULL;
    }
    if (s_eng.flacPcm != NULL) {
        free(s_eng.flacPcm);
        s_eng.flacPcm = NULL;
    }
    s_eng.flacOutCap = 0;
    s_eng.flacChannels = 0;
    s_eng.flacBits = 0;
    s_eng.flacInLen = 0;
    s_eng.flacInOff = 0;
    s_eng.flacEof = true;
    s_flacDec.reset();
    s_eng.kind = MA_KIND_NONE;
    s_eng.prepared = false;
    s_eng.wavLeft = 0;
    s_eng.mp3Left = 0;
    s_eng.mp3Off = 0;
    s_eng.mp3Eof = 1;
    s_eng.mp3ErrSkip = 0;
}

static void mp3Refill(void)
{
    MusicBuffers *B = s_buf;
    size_t got;

    if (s_eng.f == NULL || s_eng.mp3Eof || s_eng.mp3Left >= MA_IN_BUF) {
        return;
    }
    if (s_eng.mp3Off > 0) {
        memmove(B->mp3In, B->mp3In + s_eng.mp3Off, (size_t)s_eng.mp3Left);
        s_eng.mp3Off = 0;
    }
    got = fread(B->mp3In + s_eng.mp3Left, 1, (size_t)(MA_IN_BUF - s_eng.mp3Left), s_eng.f);
    if (got == 0) {
        s_eng.mp3Eof = 1;
        return;
    }
    s_eng.mp3Left += (int)got;
}

static bool openMp3Track(int idx, FILE *f, uint32_t fsz)
{
    MusicBuffers *B = s_buf;
    unsigned char h10[10];
    unsigned char tag[3];
    uint32_t id3 = 0;
    uint32_t id3v1 = 0;
    uint32_t audioBytes;
    uint32_t skipped = 0;
    bool found = false;
    HMP3Decoder dec;

    dec = MP3InitDecoder();
    if (dec == NULL) {
        log_w(TAG, "MP3InitDecoder failed");
        return false;
    }
    s_eng.dec = dec;
    s_eng.mp3Left = 0;
    s_eng.mp3Off = 0;
    s_eng.mp3Eof = 0;
    s_eng.mp3ErrSkip = 0;

    if (fread(h10, 1, 10, f) == 10) {
        id3 = musicId3v2Size(h10, 10);
        if (id3 >= fsz) {
            id3 = 0;
        }
    }
    if (fsz >= 128u) {
        if (fseek(f, (long)(fsz - 128u), SEEK_SET) == 0) {
            if (fread(tag, 1, 3, f) == 3 && memcmp(tag, "TAG", 3) == 0) {
                id3v1 = 128u;
            }
        }
    }
    if (id3 + id3v1 + 32u >= fsz) {
        id3 = 0;
        id3v1 = 0;
    }
    audioBytes = fsz - id3 - id3v1;

    if (fseek(f, (long)id3, SEEK_SET) != 0) {
        return false;
    }
    mp3Refill();
    for (;;) {
        MP3FrameInfo info;
        int so;
        if (!s_eng.mp3Eof && s_eng.mp3Left < 4096) {
            mp3Refill();
        }
        if (s_eng.mp3Left <= 0) {
            break;
        }
        so = MP3FindSyncWord(B->mp3In + s_eng.mp3Off, s_eng.mp3Left);
        if (so < 0) {
            int keep = s_eng.mp3Left < 3 ? s_eng.mp3Left : 3;
            if (keep > 0) {
                memmove(B->mp3In, B->mp3In + s_eng.mp3Off + s_eng.mp3Left - keep, (size_t)keep);
            }
            s_eng.mp3Off = 0;
            s_eng.mp3Left = keep;
            if (s_eng.mp3Eof) {
                break;
            }
            continue;
        }
        s_eng.mp3Off += so;
        s_eng.mp3Left -= so;
        if (s_eng.mp3Left < 4) {
            if (s_eng.mp3Eof) {
                break;
            }
            continue; /* refill at the top; at EOF too little for a header */
        }
        memset(&info, 0, sizeof(info));
        if (MP3GetNextFrameInfo(dec, &info, B->mp3In + s_eng.mp3Off) == ERR_MP3_NONE &&
            info.layer == 3 && info.samprate > 0 && musicRateSupported(info.samprate)) {
            s_eng.rate = info.samprate;
            s_eng.totalSec = musicMp3EstimateTotal(audioBytes, info.bitrate);
            i2sSetRate(s_eng.rate);
            found = true;
            break;
        }
        s_eng.mp3Off++;
        s_eng.mp3Left--;
        skipped++;
        if (skipped > 512u * 1024u) {
            break;
        }
    }
    if (!found) {
        log_w(TAG, "MP3: no decodable layer-III frame in %s", s_tracks[idx].path);
        return false;
    }
    return true;
}

static bool openWavTrack(int idx, FILE *f, uint32_t fsz)
{
    MusicWavInfo wi;
    if (musicWavParseHeader(f, fsz, &wi) != 0) {
        log_w(TAG, "WAV: unsupported/bad header (need PCM16 mono/stereo): %s", s_tracks[idx].path);
        return false;
    }
    if (!musicRateSupported((int)wi.sampleRate)) {
        log_w(TAG, "WAV: sample rate %u not supported (8k..48k only)", (unsigned)wi.sampleRate);
        return false;
    }
    s_eng.wav = wi;
    s_eng.wavLeft = wi.dataBytes;
    s_eng.rate = (int)wi.sampleRate;
    s_eng.totalSec = (float)((double)wi.dataBytes /
                             ((double)wi.sampleRate * (double)wi.channels * 2.0));
    i2sSetRate(s_eng.rate);
    return true;
}

/* ------------------------------------------------------------------------ */
/* FLAC (microFLAC streaming decoder)                                        */
/* ------------------------------------------------------------------------ */

/* Read the next input chunk into B->mp3In (shared with MP3; FLAC and MP3 are
   never active together). Unread bytes from the previous decode() call are
   compacted to the front first. */
static void flacRefill(void)
{
    MusicBuffers *B = s_buf;
    const size_t cap = sizeof(B->mp3In);
    size_t got;

    if (s_eng.f == NULL || s_eng.flacEof) {
        return;
    }
    if (s_eng.flacInOff > 0) {
        if (s_eng.flacInLen > 0) {
            memmove(B->mp3In, B->mp3In + s_eng.flacInOff, (size_t)s_eng.flacInLen);
        }
        s_eng.flacInOff = 0;
    }
    if ((size_t)s_eng.flacInLen >= cap) {
        return;
    }
    got = fread(B->mp3In + s_eng.flacInLen, 1, cap - (size_t)s_eng.flacInLen, s_eng.f);
    if (got == 0) {
        s_eng.flacEof = true;
        return;
    }
    s_eng.flacInLen += (int)got;
}

static bool openFlacTrack(int idx, FILE *f, uint32_t fsz)
{
    MusicBuffers *B = s_buf;
    const FLACStreamInfo *info;
    uint32_t rate;
    uint32_t channels;
    uint32_t bits;
    uint32_t cap;
    uint64_t totalSamples;
    int guard = 0;

    (void)fsz;
    s_flacDec.reset();
    s_flacDec.set_crc_check_enabled(true);
    s_eng.flacInLen = 0;
    s_eng.flacInOff = 0;
    s_eng.flacEof = false;

    /* Feed chunks until microFLAC reports the stream header is parsed. */
    for (;;) {
        size_t consumed = 0;
        size_t samples = 0;
        FLACDecoderResult r;
        if (s_eng.flacInLen <= 0 && !s_eng.flacEof) {
            flacRefill();
        }
        if (s_eng.flacInLen <= 0 && s_eng.flacEof) {
            log_w(TAG, "FLAC: no header in %s", s_tracks[idx].path);
            return false;
        }
        r = s_flacDec.decode(
            s_eng.flacInLen > 0 ? B->mp3In + s_eng.flacInOff : NULL,
            (size_t)s_eng.flacInLen, static_cast<uint8_t *>(nullptr), 0, consumed, samples);
        s_eng.flacInOff += (int)consumed;
        s_eng.flacInLen -= (int)consumed;
        if (r == FLAC_DECODER_HEADER_READY) {
            break;
        }
        if (r == FLAC_DECODER_NEED_MORE_DATA) {
            if (s_eng.flacEof || ++guard > 200000) {
                log_w(TAG, "FLAC: header incomplete in %s", s_tracks[idx].path);
                return false;
            }
            if (consumed == 0 && s_eng.flacInLen == 0) {
                flacRefill();
            }
            continue;
        }
        log_w(TAG, "FLAC: header error %d in %s", (int)r, s_tracks[idx].path);
        return false;
    }

    info = &s_flacDec.get_stream_info();
    rate = info->sample_rate();
    channels = info->num_channels();
    bits = info->bits_per_sample();
    totalSamples = info->total_samples_per_channel();
    if (!musicRateSupported((int)rate) || channels < 1 || channels > 2 || bits < 4 || bits > 32) {
        log_w(TAG, "FLAC: unsupported format rate=%u ch=%u bits=%u in %s",
              (unsigned)rate, (unsigned)channels, (unsigned)bits, s_tracks[idx].path);
        return false;
    }
    cap = s_flacDec.get_output_buffer_size_samples();
    if (cap < channels || cap > 262144u) {
        log_w(TAG, "FLAC: bad block size (cap=%u) in %s", (unsigned)cap, s_tracks[idx].path);
        return false;
    }
    s_eng.flacOut = (int32_t *)maAllocPsram((size_t)cap * sizeof(int32_t));
    s_eng.flacPcm = (int16_t *)maAllocPsram((size_t)cap * sizeof(int16_t));
    if (s_eng.flacOut == NULL || s_eng.flacPcm == NULL) {
        log_w(TAG, "FLAC: out buffer allocation failed (%u samples)", (unsigned)cap);
        return false;
    }
    s_eng.flacOutCap = cap;
    s_eng.flacChannels = (int)channels;
    s_eng.flacBits = (int)bits;
    s_eng.rate = (int)rate;
    s_eng.totalSec = totalSamples > 0
        ? (float)((double)totalSamples / (double)rate) : 0.0f;
    i2sSetRate(s_eng.rate);
    log_i(TAG, "FLAC: %u Hz %u ch %u-bit %.1fs -> %s",
          (unsigned)rate, (unsigned)channels, (unsigned)bits,
          (double)s_eng.totalSec, s_tracks[idx].title);
    return true;
}

/* Open a track and leave it ready to stream (FILE* positioned at the first
   audio sample, decoder state initialised for MP3).  Does not start writing
   PCM; the outer loop decides when to play. */
static bool openTrack(int idx)
{
    const char *path;
    FILE *f;
    long fszl;
    uint32_t fsz;
    bool ok;

    closeSession();
    if (idx < 0 || idx >= s_trackCount) {
        return false;
    }
    path = s_tracks[idx].path;
    f = fopen(path, "rb");
    if (f == NULL) {
        log_w(TAG, "open failed: %s", path);
        return false;
    }
    if (fseek(f, 0, SEEK_END) != 0) {
        fclose(f);
        return false;
    }
    fszl = ftell(f);
    if (fszl <= 0 || fszl > 0x7FFFFFFFL) {
        fclose(f);
        return false;
    }
    fsz = (uint32_t)fszl;
    if (fseek(f, 0, SEEK_SET) != 0) {
        fclose(f);
        return false;
    }

    s_eng.f = f;
    s_eng.cur = idx;
    s_eng.kind = s_tracks[idx].isMp3 ? MA_KIND_MP3
               : (s_tracks[idx].isFlac ? MA_KIND_FLAC : MA_KIND_WAV);
    s_eng.posSec = 0.0;
    s_eng.totalSec = 0.0f;
    s_eng.rate = 0;
    musicFftReset(&s_buf->fft);
    musicLrcReset(&s_buf->lrc);

    if (s_eng.kind == MA_KIND_MP3) {
        ok = openMp3Track(idx, f, fsz);
    } else if (s_eng.kind == MA_KIND_FLAC) {
        ok = openFlacTrack(idx, f, fsz);
    } else {
        ok = openWavTrack(idx, f, fsz);
    }
    if (!ok) {
        closeSession();
        return false;
    }
    s_eng.prepared = true;
    loadLyric(path);
    return true;
}

/* Force the engine to (re)select index idx; closes the current session.
   The outer loop will open/validate the track and start playing if allowed. */
static void resetToIndex(int idx)
{
    closeSession();
    s_eng.playing = false;
    s_eng.cur = (idx >= 0 && idx < s_trackCount) ? idx : -1;
    s_eng.posSec = 0.0;
    s_eng.totalSec = 0.0f;
    s_eng.retryAt = 0;
    musicLrcReset(&s_buf->lrc);
    maResetFft();
    publishAll();
}

/* Try to open start, start+1, ... wrapping around.  On success the engine is
   prepared and cur is the opened index.  On failure cur=start, unprepared. */
static bool selectBest(int start)
{
    int count = s_trackCount;
    int k;
    if (count <= 0) {
        return false;
    }
    if (start < 0 || start >= count) {
        start = 0;
    }
    for (k = 0; k < count; k++) {
        int idx = (start + k) % count;
        if (openTrack(idx)) {
            s_eng.retryAt = 0;
            return true;
        }
    }
    closeSession();
    s_eng.playing = false;
    s_eng.cur = start;
    s_eng.prepared = false;
    s_eng.posSec = 0.0;
    s_eng.totalSec = 0.0f;
    musicLrcReset(&s_buf->lrc);
    maResetFft();
    return false;
}

/* ------------------------------------------------------------------------ */
/* Decode step: WAV                                                          */
/* ------------------------------------------------------------------------ */

static bool serviceCheck(void); /* fwd */
static void pollButton(uint32_t now); /* fwd */
static void pollVolumeButton(uint32_t now); /* fwd */
static bool writePcm(const int16_t *src, int frames, int channels, int *outWritten); /* fwd */

static int stepWav(void)
{
    MusicBuffers *B = s_buf;
    int channels = (int)s_eng.wav.channels;
    uint32_t frameBytes = (uint32_t)channels * 2u;
    uint32_t left = s_eng.wavLeft;
    uint32_t want;
    size_t got;
    int frames;
    int written = 0;

    if (left == 0) {
        return 1;
    }
    want = 1024u * frameBytes;
    if (want > left) {
        want = left;
    }
    want -= want % frameBytes;
    if (want == 0) {
        return 1;
    }
    got = fread(B->wavIn, 1, (size_t)want, s_eng.f);
    if (got < frameBytes) {
        return 1; /* EOF / read error -> advance to next track */
    }
    frames = (int)(got / frameBytes);
    (void)writePcm(B->wavIn, frames, channels, &written);
    if (written > 0) {
        s_eng.wavLeft -= (uint32_t)written * frameBytes;
    }
    if (written < frames) {
        /* interrupted (pause / next / upload): the unwritten audio is dropped;
           seek the file back so a later resume continues from the right spot.
           (fseek on a small local file is cheap; at most ~23 ms of audio.) */
        long back = (long)((size_t)(frames - written) * (size_t)frameBytes);
        if (fseek(s_eng.f, -back, SEEK_CUR) != 0) {
            s_eng.wavLeft -= (uint32_t)(frames - written) * frameBytes;
        }
        return 0;
    }
    return (s_eng.wavLeft == 0) ? 1 : 0;
}

/* ------------------------------------------------------------------------ */
/* Decode step: MP3                                                          */
/* ------------------------------------------------------------------------ */

static int stepMp3(void)
{
    MusicBuffers *B = s_buf;
    int tries;

    for (tries = 0; tries < 8; tries++) {
        int so;
        int left;
        int off;

        if (!s_eng.mp3Eof && s_eng.mp3Left < 4096) {
            mp3Refill();
        }
        left = s_eng.mp3Left;
        off = s_eng.mp3Off;
        if (left <= 0) {
            return 1;
        }
        so = MP3FindSyncWord(B->mp3In + off, left);
        if (so < 0) {
            int keep = left < 3 ? left : 3;
            if (keep > 0) {
                memmove(B->mp3In, B->mp3In + off + left - keep, (size_t)keep);
            }
            s_eng.mp3Off = 0;
            s_eng.mp3Left = keep;
            if (s_eng.mp3Eof) {
                return 1;
            }
            continue;
        }
        off += so;
        left -= so;
        s_eng.mp3Off = off;
        s_eng.mp3Left = left;
        if (!s_eng.mp3Eof && left < 2048) {
            continue; /* refill at the top */
        }
        {
            unsigned char *p = B->mp3In + off;
            int nl = left;
            int err = MP3Decode(s_eng.dec, &p, &nl, B->mp3Out, 0);
            if (err == 0) {
                int consumed = (int)(p - (B->mp3In + off));
                MP3FrameInfo info;
                int nch;
                int frames;
                int rate;
                s_eng.mp3Off = off + consumed;
                s_eng.mp3Left = nl;
                s_eng.mp3ErrSkip = 0;
                MP3GetLastFrameInfo(s_eng.dec, &info);
                nch = info.nChans;
                if (nch < 1 || nch > 2) {
                    nch = 1;
                }
                frames = info.outputSamps / nch;
                if (frames <= 0) {
                    continue;
                }
                rate = (info.samprate > 0) ? info.samprate : s_eng.rate;
                if (rate != s_eng.rate && musicRateSupported(rate)) {
                    s_eng.rate = rate;
                    musicFftReset(&B->fft);
                    i2sSetRate(rate);
                }
                (void)writePcm(B->mp3Out, frames, nch, NULL);
                return 0;
            } else if (err == ERR_MP3_INDATA_UNDERFLOW) {
                if (s_eng.mp3Eof) {
                    return 1; /* truncated last frame */
                }
                if (left >= 4096) {
                    s_eng.mp3Off = off + 1;
                    s_eng.mp3Left = left - 1;
                }
                /* else: loop top refills and retries from the same offset */
            } else {
                s_eng.mp3Off = off + 1;
                s_eng.mp3Left = left - 1;
                s_eng.mp3ErrSkip++;
                if (s_eng.mp3ErrSkip > 65536) {
                    log_w(TAG, "MP3: too much garbage, end track");
                    return 1;
                }
                if (s_eng.mp3Left <= 0 && s_eng.mp3Eof) {
                    return 1;
                }
            }
        }
    }
    return 0;
}

/* ------------------------------------------------------------------------ */
/* Decode step: FLAC (microFLAC streaming decoder)                           */
/* ------------------------------------------------------------------------ */

static int stepFlac(void)
{
    MusicBuffers *B = s_buf;

    for (int tries = 0; tries < 24; tries++) {
        size_t consumed = 0;
        size_t samples = 0;
        FLACDecoderResult r;
        if (s_eng.flacInLen <= 0 && !s_eng.flacEof) {
            flacRefill();
        }
        r = s_flacDec.decode(
            s_eng.flacInLen > 0 ? B->mp3In + s_eng.flacInOff : NULL,
            (size_t)s_eng.flacInLen,
            s_eng.flacOut, (size_t)s_eng.flacOutCap,
            consumed, samples);
        s_eng.flacInOff += (int)consumed;
        s_eng.flacInLen -= (int)consumed;
        if (r == FLAC_DECODER_SUCCESS) {
            if (samples > 0) {
                int ch = s_eng.flacChannels;
                int frames = (int)(samples / (size_t)ch);
                int16_t *pcm = s_eng.flacPcm;
                for (size_t i = 0; i < samples; i++) {
                    int32_t v = s_eng.flacOut[i] >> 16; /* left-justified int32 */
                    if (v > 32767) v = 32767;
                    else if (v < -32768) v = -32768;
                    pcm[i] = (int16_t)v;
                }
                if (frames > 0) {
                    (void)writePcm(pcm, frames, ch, NULL);
                }
            }
            return 0;
        }
        if (r == FLAC_DECODER_NEED_MORE_DATA) {
            int before;
            if (s_eng.flacEof) {
                return 1;
            }
            before = s_eng.flacInLen;
            flacRefill();
            if (s_eng.flacInLen == before) {
                if (s_eng.flacEof) return 1;
                log_w(TAG, "FLAC: decoder made no progress (in=%d)", before);
                return 1;
            }
            continue;
        }
        if (r == FLAC_DECODER_END_OF_STREAM) {
            return 1;
        }
        log_w(TAG, "FLAC: decode error %d", (int)r);
        return 1;
    }
    return 0;
}

static int stepStream(void)
{
    if (s_eng.kind == MA_KIND_MP3) {
        return stepMp3();
    }
    if (s_eng.kind == MA_KIND_WAV) {
        return stepWav();
    }
    if (s_eng.kind == MA_KIND_FLAC) {
        return stepFlac();
    }
    return 1;
}

/* ------------------------------------------------------------------------ */
/* I2S writer + FFT feed                                                     */
/* ------------------------------------------------------------------------ */

static bool serviceCheck(void)
{
    uint32_t now = millis();
    pollButton(now);
    if (s_uploading || s_libBusy) {
        return false;
    }
    if (!maActiveNow(now)) {
        return false;
    }
    if (s_eng.userPaused) {
        return false;
    }
    if (maCmdPending()) {
        return false;
    }
    if (s_eng.libSeen != s_libGen) {
        return false;
    }
    return true;
}

/*
 * Write PCM to I2S in <=512-frame chunks, converting mono to stereo, advancing
 * the real playback position and feeding the FFT for exactly the frames
 * accepted by I2S.  Returns true if all frames were written; *outWritten gets
 * the number of frames actually accepted.  Stops early when the heartbeat is
 * lost, the user pauses, the library changes, an upload begins or a command is
 * pending.
 */
static bool writePcm(const int16_t *src, int frames, int channels, int *outWritten)
{
    int done = 0;
    int stalls = 0;

    if (outWritten != NULL) {
        *outWritten = 0;
    }
    if (s_tx == NULL || src == NULL || frames <= 0 || (channels != 1 && channels != 2)) {
        return false;
    }
    while (done < frames) {
        int n;
        const int16_t *pcm;
        size_t bytes;
        size_t written = 0;
        esp_err_t err;
        int wf;
        int rate = (s_eng.rate > 0) ? s_eng.rate : 44100;

        if (!serviceCheck()) {
            break;
        }
        n = frames - done;
        if (n > 512) {
            n = 512;
        }
        {
            int vol = s_volumePct;
            if (vol < 0) vol = 0;
            if (vol > 100) vol = 100;
            if (channels == 2 && vol >= 100) {
                pcm = src + (size_t)done * 2u;
            } else if (channels == 2) {
                /* KEY3 音量：在送入 I2S 前做软件增益（0..100%）；FFT 仍用原始 PCM。 */
                int16_t *dst = s_buf->stereo;
                int i;
                for (i = 0; i < n * 2; i++) {
                    dst[i] = (int16_t)(((int32_t)src[(size_t)done * 2u + i] * vol) / 100);
                }
                pcm = dst;
            } else {
                int16_t *dst = s_buf->stereo;
                int i;
                for (i = 0; i < n; i++) {
                    int16_t v = (int16_t)(((int32_t)src[done + i] * vol) / 100);
                    dst[i * 2] = v;
                    dst[i * 2 + 1] = v;
                }
                pcm = dst;
            }
        }
        bytes = (size_t)n * 4u;
        err = i2s_channel_write(s_tx, pcm, bytes, &written, 100);
        wf = (int)(written / 4u);
        if (wf > n) {
            wf = n;
        }
        if (wf > 0) {
            stalls = 0;
            (void)musicFftPush(&s_buf->fft, src + (size_t)done * (size_t)channels,
                               wf, channels, rate);
            s_eng.posSec += (double)wf / (double)rate;
            done += wf;
            publishAll();
        } else {
            if (err != ESP_ERR_TIMEOUT && s_eng.i2sErrLogs < 4) {
                s_eng.i2sErrLogs++;
                log_w(TAG, "i2s write failed: %d (0 bytes)", (int)err);
            }
            if (++stalls > 100) {
                log_w(TAG, "i2s stalled, dropping this chunk");
                break;
            }
            vTaskDelay(pdMS_TO_TICKS(2));
        }
    }
    if (outWritten != NULL) {
        *outWritten = done;
    }
    return done == frames;
}

/* ------------------------------------------------------------------------ */
/* BOOT button (GPIO0) — independent of butterfly_live                       */
/* ------------------------------------------------------------------------ */

static void pollButton(uint32_t now)
{
    pollVolumeButton(now);
    static bool raw = true;       /* last raw level (1 = released) */
    static bool stable = true;    /* debounced level */
    static uint32_t rawChangeMs = 0;
    static uint32_t downMs = 0;
    static uint32_t pendingClickMs = 0;
    static bool longFired = false;
    static bool secondClick = false;
    static bool clickPending = false;

    int level = digitalRead(MA_BTN_PIN) ? 1 : 0;
    bool allowed = s_initStarted && !s_uploading && !s_libBusy && s_sdMounted &&
                   s_trackCount > 0 && maActiveNow(now);

    if (!allowed) {
        raw = stable = (level != 0);
        clickPending = false;
        secondClick = false;
        longFired = false;
        rawChangeMs = now;
        return;
    }

    if ((level != 0) != raw) {
        raw = (level != 0);
        rawChangeMs = now;
    }
    if (raw != stable && (uint32_t)(now - rawChangeMs) >= MA_BTN_DEBOUNCE_MS) {
        stable = raw;
        if (!stable) { /* pressed */
            downMs = now;
            longFired = false;
            if (clickPending && (uint32_t)(now - pendingClickMs) <= MA_BTN_DOUBLE_MS) {
                clickPending = false;
                secondClick = true;
            } else {
                clickPending = false;
                secondClick = false;
            }
        } else { /* released */
            if (longFired) {
                longFired = false;
                secondClick = false;
            } else if (secondClick) {
                secondClick = false;
                postCommand(MA_CMD_NEXT, 0);
            } else {
                clickPending = true;
                pendingClickMs = now;
            }
        }
    }

    if (!stable && !longFired && (uint32_t)(now - downMs) >= MA_BTN_LONG_MS) {
        longFired = true;
        clickPending = false;
        secondClick = false;
        postCommand(MA_CMD_PREV, 0);
    }
    if (clickPending && (uint32_t)(now - pendingClickMs) >= MA_BTN_DOUBLE_MS) {
        clickPending = false;
        postCommand(MA_CMD_TOGGLE, 0);
    }
}

/* ------------------------------------------------------------------------ */
/* KEY3 GPIO18 — 音量键（active low）                                        */
/*   单击 +10%，双击 −10%；长按不动作，避免误触。PWR 键不参与。                */
/* ------------------------------------------------------------------------ */

static void pollVolumeButton(uint32_t now)
{
    static bool raw = true;
    static bool stable = true;
    static uint32_t rawChangeMs = 0;
    static uint32_t downMs = 0;
    static uint32_t pendingClickMs = 0;
    static bool clickPending = false;
    static bool secondClick = false;
    static bool longFired = false;

    int level = digitalRead(MA_VOL_BTN_PIN) ? 1 : 0;
    bool allowed = s_initStarted && !s_uploading && !s_libBusy && s_sdMounted &&
                   s_trackCount > 0 && maActiveNow(now);
    if (!allowed) {
        raw = stable = (level != 0);
        clickPending = false;
        secondClick = false;
        longFired = false;
        rawChangeMs = now;
        return;
    }

    if ((level != 0) != raw) {
        raw = (level != 0);
        rawChangeMs = now;
    }
    if (raw != stable && (uint32_t)(now - rawChangeMs) >= MA_VOL_DEBOUNCE_MS) {
        stable = raw;
        if (!stable) { /* pressed */
            downMs = now;
            longFired = false;
            if (clickPending && (uint32_t)(now - pendingClickMs) <= MA_VOL_DOUBLE_MS) {
                clickPending = false;
                secondClick = true;
            } else {
                clickPending = false;
                secondClick = false;
            }
        } else { /* released */
            if (longFired) {
                longFired = false;
                secondClick = false;
            } else if (secondClick) {
                secondClick = false;
                musicAudioSetVolume(musicAudioVolume() - MA_VOL_STEP);
            } else {
                clickPending = true;
                pendingClickMs = now;
            }
        }
    }
    if (!stable && !longFired && (uint32_t)(now - downMs) >= MA_VOL_LONG_MS) {
        longFired = true;
        clickPending = false;
        secondClick = false;
    }
    if (clickPending && (uint32_t)(now - pendingClickMs) >= MA_VOL_DOUBLE_MS) {
        clickPending = false;
        musicAudioSetVolume(musicAudioVolume() + MA_VOL_STEP);
    }
}

/* ------------------------------------------------------------------------ */
/* Command handling + library change                                         */
/* ------------------------------------------------------------------------ */

static void handleCommand(int cmd, int arg)
{
    int count = s_trackCount;

    switch (cmd) {
    case MA_CMD_TOGGLE:
        if (s_eng.playing) {
            s_eng.userPaused = true;
        } else {
            s_eng.userPaused = false;
            s_eng.retryAt = 0;
        }
        break;
    case MA_CMD_PAUSE:
        s_eng.userPaused = true;
        break;
    case MA_CMD_RESUME:
        s_eng.userPaused = false;
        s_eng.retryAt = 0;
        break;
    case MA_CMD_NEXT:
    case MA_CMD_PREV: {
        int cur;
        int idx;
        if (count <= 0) {
            break;
        }
        cur = (s_eng.cur >= 0 && s_eng.cur < count) ? s_eng.cur : 0;
        if (cmd == MA_CMD_NEXT) {
            idx = (s_eng.cur >= 0 && s_eng.cur < count) ? ((cur + 1) % count) : 0;
        } else {
            idx = (cur - 1 + count) % count;
        }
        s_eng.userPaused = false;
        s_eng.pendingSelect = idx;
        s_eng.retryAt = 0;
        break;
    }
    case MA_CMD_PLAY_IDX:
        if (count <= 0) {
            break;
        }
        {
            int idx = arg % count;
            if (idx < 0) {
                idx += count;
            }
            s_eng.userPaused = false;
            s_eng.pendingSelect = idx;
            s_eng.retryAt = 0;
        }
        break;
    default:
        break;
    }
}

static void handleNewLibrary(uint32_t gen)
{
    int count;
    int want;

    closeSession();
    s_eng.playing = false;
    s_eng.prepared = false;
    s_eng.libSeen = gen;
    s_eng.posSec = 0.0;
    s_eng.totalSec = 0.0f;
    s_eng.retryAt = 0;
    s_eng.pendingSelect = -1;

    count = s_trackCount;
    portENTER_CRITICAL(&s_mux);
    want = s_rescanIdx;
    s_rescanIdx = -1;
    portEXIT_CRITICAL(&s_mux);

    if (count <= 0) {
        s_eng.cur = -1;
    } else {
        if (want < 0 || want >= count) {
            want = (s_eng.cur >= 0 && s_eng.cur < count) ? s_eng.cur : 0;
        }
        s_eng.cur = want;
    }
    musicLrcReset(&s_buf->lrc);
    maResetFft();
    publishAll();
}

/* ------------------------------------------------------------------------ */
/* Audio task (core 0)                                                       */
/* ------------------------------------------------------------------------ */

static void audioTask(void *arg)
{
    (void)arg;
    for (;;) {
        uint32_t now = millis();
        int cmd = MA_CMD_NONE;
        int arg = 0;

        pollButton(now);

        while (takeCommand(&cmd, &arg)) {
            handleCommand(cmd, arg);
        }

        /* ---- SD upload in progress: close file, signal safe point, wait ---- */
        if (s_uploading) {
            if (s_eng.playing || s_eng.prepared || s_eng.f != NULL) {
                closeSession();
                s_eng.playing = false;
                s_eng.posSec = 0.0;
                s_eng.totalSec = 0.0f;
                maResetFft();
                publishAll();
            }
            s_taskQuiescent = true;
            while (s_uploading) {
                vTaskDelay(pdMS_TO_TICKS(10));
            }
            s_taskQuiescent = false;
            continue;
        }

        /* ---- library table is being rebuilt by the main task ---- */
        if (s_libBusy) {
            if (s_eng.playing) {
                s_eng.playing = false;
                maResetFft();
                publishAll();
            }
            vTaskDelay(pdMS_TO_TICKS(5));
            continue;
        }

        /* ---- new scan (init / remount / uploadEnd) ---- */
        {
            uint32_t gen;
            portENTER_CRITICAL(&s_mux);
            gen = s_libGen;
            portEXIT_CRITICAL(&s_mux);
            if (gen != s_eng.libSeen) {
                handleNewLibrary(gen);
                continue;
            }
        }

        if (!s_sdMounted || s_trackCount <= 0) {
            if (s_eng.cur >= 0 || s_eng.prepared || s_eng.playing) {
                closeSession();
                s_eng.cur = -1;
                s_eng.prepared = false;
                s_eng.playing = false;
                s_eng.posSec = 0.0;
                s_eng.totalSec = 0.0f;
                s_eng.retryAt = 0;
                s_eng.pendingSelect = -1;
                musicLrcReset(&s_buf->lrc);
                maResetFft();
                publishAll();
            }
            vTaskDelay(pdMS_TO_TICKS(20));
            continue;
        }

        /* ---- pending track selection from a command ---- */
        if (s_eng.pendingSelect >= 0) {
            int idx = s_eng.pendingSelect;
            s_eng.pendingSelect = -1;
            if (idx >= s_trackCount) {
                idx = 0;
            }
            resetToIndex(idx);
            continue;
        }

        /* ---- heartbeat / user pause gate ---- */
        if (s_eng.userPaused || !maActiveNow(millis()) || !s_i2sOk) {
            if (s_eng.playing) {
                s_eng.playing = false;
                maResetFft();
                publishAll();
            }
            vTaskDelay(pdMS_TO_TICKS(10));
            continue;
        }

        /* ---- open the selected track if needed (retry with 1 s backoff) ---- */
        if (!s_eng.prepared) {
            uint32_t now2 = millis();
            if ((int32_t)(now2 - s_eng.retryAt) >= 0) {
                int start = (s_eng.cur >= 0 && s_eng.cur < s_trackCount) ? s_eng.cur : 0;
                bool ok = selectBest(start);
                if (ok) {
                    s_eng.retryAt = 0;
                    if (!s_eng.userPaused && maActiveNow(millis())) {
                        s_eng.playing = true;
                    }
                } else {
                    s_eng.retryAt = now2 + 1000u;
                }
                publishAll();
                if (ok) {
                    continue;
                }
            }
            vTaskDelay(pdMS_TO_TICKS(10));
            continue;
        }

        /* ---- play one decode step ---- */
        if (!s_eng.playing) {
            s_eng.playing = true;
            publishAll();
        }
        {
            int r = stepStream();
            if (r == 1) {
                int next = ((s_eng.cur + 1) % s_trackCount);
                /* Natural end: switch without publishing an intermediate paused
                   frame, so the ring does not flicker between tracks. */
                closeSession();
                s_eng.playing = false;
                s_eng.prepared = false;
                s_eng.cur = next;
                s_eng.posSec = 0.0;
                s_eng.totalSec = 0.0f;
                s_eng.retryAt = 0;
                musicLrcReset(&s_buf->lrc);
                maResetFft();
                if (!s_eng.userPaused && maActiveNow(millis())) {
                    bool ok = selectBest(next);
                    if (ok && maActiveNow(millis())) {
                        s_eng.playing = true;
                    }
                    publishAll();
                    if (ok) {
                        continue;
                    }
                    s_eng.retryAt = millis() + 1000u;
                } else {
                    publishAll();
                }
            } else {
                /* If a step made no progress (e.g. I2S stalled) avoid a hot spin. */
                vTaskDelay(1);
            }
        }
    }
}

/* ======================================================================== */
/* Public API                                                                */
/* ======================================================================== */

void musicAudioInit()
{
    bool mounted;
    BaseType_t ok;

    if (s_initStarted) {
        return;
    }
    s_initStarted = true;

    memset(&s_eng, 0, sizeof(s_eng));
    s_eng.cur = -1;
    s_eng.pendingSelect = -1;
    s_eng.kind = MA_KIND_NONE;
    s_eng.mp3Eof = 1;

    s_buf = (MusicBuffers *)maAllocPsram(sizeof(MusicBuffers));
    if (s_buf == NULL) {
        log_e(TAG, "buffer allocation failed (%u bytes)", (unsigned)sizeof(MusicBuffers));
        return;
    }
    memset(s_buf, 0, sizeof(MusicBuffers));
    musicFftInit(&s_buf->fft);

    pinMode(MA_PA_PIN, OUTPUT);
    digitalWrite(MA_PA_PIN, LOW); /* keep the PA muted until clocks + codec are up */
    pinMode(MA_BTN_PIN, INPUT_PULLUP);
    pinMode(MA_VOL_BTN_PIN, INPUT_PULLUP);
    if (s_volumePrefs.begin("cp_music", false)) {
        s_volumePrefsReady = true;
        int vol = s_volumePrefs.getInt("vol", MA_VOL_DEFAULT);
        if (vol < 0) vol = 0;
        if (vol > 100) vol = 100;
        s_volumePct = vol;
    }

    if (!i2sInit()) {
        log_w(TAG, "I2S init failed; library listing will work but playback is disabled");
    }
    es8311Init();

    mounted = sdTryMount();
    s_sdMounted = mounted;
    scanLibrary();
    digitalWrite(MA_PA_PIN, HIGH);

    ok = xTaskCreatePinnedToCore(audioTask, "music-audio", 8192, NULL, 5, &s_task, 0);
    if (ok != pdPASS) {
        s_task = NULL;
        log_e(TAG, "audio task create failed");
    }

    log_i(TAG, "init: io=%s sd=%d tracks=%d i2s=%d vol=%d internal=%u psram=%u",
          ok == pdPASS ? "task" : "notask", mounted ? 1 : 0, (int)s_trackCount, s_i2sOk ? 1 : 0,
          (int)s_volumePct,
          (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL),
          (unsigned)heap_caps_get_free_size(MALLOC_CAP_SPIRAM));
}

void musicAudioMarkActive()
{
    if (!s_initStarted) {
        return;
    }
    s_lastActiveMs = millis();
}

bool musicAudioReady()
{
    return s_initStarted && s_sdMounted && s_trackCount > 0;
}

bool musicAudioSdMounted()
{
    return s_sdMounted;
}

bool musicAudioSdSpace(uint64_t *total_bytes, uint64_t *free_bytes)
{
    uint64_t total = 0;
    uint64_t freeb = 0;
    if (total_bytes) *total_bytes = 0;
    if (free_bytes) *free_bytes = 0;
    if (!s_sdMounted) {
        return false;
    }
    if (esp_vfs_fat_info(MA_SD_MOUNT, &total, &freeb) != ESP_OK) {
        return false;
    }
    if (total_bytes) *total_bytes = total;
    if (free_bytes) *free_bytes = freeb;
    return true;
}

bool musicAudioRemount()
{
    bool ok;
    if (s_sdMounted) {
        return true;
    }
    if (!s_initStarted || s_buf == NULL || s_uploading) {
        return false;
    }
    ok = sdTryMount();
    if (!ok) {
        return false;
    }
    s_sdMounted = true;
    scanLibrary();
    log_i(TAG, "remount ok: %d tracks", (int)s_trackCount);
    return true;
}

int musicAudioTrackCount()
{
    int c = s_trackCount;
    return (c < 0) ? 0 : c;
}

int musicAudioIndex()
{
    int v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.index;
    portEXIT_CRITICAL(&s_mux);
    return v;
}

const char *musicAudioTitle()
{
    portENTER_CRITICAL(&s_mux);
    memcpy(s_apiTitle, s_snap.title, sizeof(s_apiTitle));
    portEXIT_CRITICAL(&s_mux);
    s_apiTitle[sizeof(s_apiTitle) - 1] = 0;
    return s_apiTitle;
}

const char *musicAudioTitleAt(int idx)
{
    if (idx < 0 || idx >= s_trackCount) {
        return "";
    }
    return s_tracks[idx].title;
}

const char *musicAudioFileNameAt(int idx)
{
    const char *slash;
    if (idx < 0 || idx >= s_trackCount) {
        return "";
    }
    slash = strrchr(s_tracks[idx].path, '/');
    return (slash != NULL) ? slash + 1 : s_tracks[idx].path;
}

bool musicAudioPlaying()
{
    bool v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.playing;
    portEXIT_CRITICAL(&s_mux);
    return v;
}

bool musicAudioPaused()
{
    bool v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.paused;
    portEXIT_CRITICAL(&s_mux);
    return v;
}

int musicAudioVolume()
{
    return (int)s_volumePct;
}

void musicAudioSetVolume(int percent)
{
    int v = percent;
    if (v < 0) v = 0;
    if (v > 100) v = 100;
    if (v == (int)s_volumePct) {
        return;
    }
    s_volumePct = v;
    if (s_volumePrefsReady) {
        s_volumePrefs.putInt("vol", v);
    }
}

float musicAudioPositionSec()
{
    float v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.pos;
    portEXIT_CRITICAL(&s_mux);
    return v;
}

float musicAudioTotalSec()
{
    float v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.total;
    portEXIT_CRITICAL(&s_mux);
    return v;
}

int musicAudioSpectrum(float *out, int n)
{
    int idx;
    int k;
    if (out == NULL || n <= 0) {
        return 0;
    }
    k = (n > MA_FFT_BINS_PUB) ? MA_FFT_BINS_PUB : n;
    portENTER_CRITICAL(&s_mux);
    idx = s_snap.index;
    if (idx > 0) {
        int i;
        for (i = 0; i < k; i++) {
            out[i] = s_snap.spectrum[i];
        }
    }
    portEXIT_CRITICAL(&s_mux);
    if (idx <= 0) {
        int i;
        for (i = 0; i < k; i++) {
            out[i] = 0.0f;
        }
        return 0;
    }
    return k;
}

float musicAudioLevel()
{
    float v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.level;
    portEXIT_CRITICAL(&s_mux);
    return (v > 0.0f) ? ((v > 1.0f) ? 1.0f : v) : 0.0f;
}

const char *musicAudioLyricCur()
{
    portENTER_CRITICAL(&s_mux);
    memcpy(s_apiCur, s_snap.lyricCur, sizeof(s_apiCur));
    portEXIT_CRITICAL(&s_mux);
    s_apiCur[sizeof(s_apiCur) - 1] = 0;
    return s_apiCur;
}

const char *musicAudioLyricNext()
{
    portENTER_CRITICAL(&s_mux);
    memcpy(s_apiNext, s_snap.lyricNext, sizeof(s_apiNext));
    portEXIT_CRITICAL(&s_mux);
    s_apiNext[sizeof(s_apiNext) - 1] = 0;
    return s_apiNext;
}

float musicAudioLyricAge()
{
    float v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.lyricAge;
    portEXIT_CRITICAL(&s_mux);
    return (v > 0.0f) ? v : 0.0f;
}

float musicAudioLyricPhase()
{
    float v;
    portENTER_CRITICAL(&s_mux);
    v = s_snap.lyricPhase;
    portEXIT_CRITICAL(&s_mux);
    if (!(v > 0.0f)) return 0.0f;
    return (v > 1.0f) ? 1.0f : v;
}

const char *musicAudioPath()
{
    portENTER_CRITICAL(&s_mux);
    memcpy(s_apiPath, s_snap.path, sizeof(s_apiPath));
    portEXIT_CRITICAL(&s_mux);
    s_apiPath[sizeof(s_apiPath) - 1] = 0;
    return s_apiPath;
}

void musicAudioUploadBegin()
{
    uint32_t t0;
    if (!s_initStarted) {
        return;
    }
    s_uploading = true;
    if (s_task == NULL) {
        return;
    }
    t0 = millis();
    while (!s_taskQuiescent) {
        if ((uint32_t)(millis() - t0) > 3000u) {
            log_w(TAG, "upload begin: audio task did not reach safe point in 3 s");
            break;
        }
        vTaskDelay(pdMS_TO_TICKS(2));
    }
}

void musicAudioUploadEnd()
{
    char oldPath[MA_PATH_MAX];
    int oldIdx = -1;
    int want = -1;
    int i;

    if (!s_initStarted) {
        s_uploading = false;
        return;
    }

    portENTER_CRITICAL(&s_mux);
    oldIdx = s_snap.index - 1;
    memcpy(oldPath, s_snap.path, sizeof(oldPath));
    portEXIT_CRITICAL(&s_mux);
    oldPath[sizeof(oldPath) - 1] = 0;

    /* The audio task is waiting on s_uploading (or is idle): rebuild the table. */
    scanLibrary();

    if (oldPath[0] != 0 && s_sdMounted) {
        for (i = 0; i < s_trackCount; i++) {
            if (strcmp(s_tracks[i].path, oldPath) == 0) {
                want = i;
                break;
            }
        }
    }
    if (want < 0 && oldIdx >= 0 && oldIdx < s_trackCount) {
        want = oldIdx;
    }
    if (want < 0 && s_trackCount > 0) {
        want = 0;
    }
    portENTER_CRITICAL(&s_mux);
    s_rescanIdx = want;
    portEXIT_CRITICAL(&s_mux);
    s_uploading = false; /* release the audio task; it will pick up the new gen */
}

void musicAudioTogglePlay()
{
    if (s_initStarted) {
        postCommand(MA_CMD_TOGGLE, 0);
    }
}

void musicAudioSetPaused(bool paused)
{
    if (s_initStarted) {
        postCommand(paused ? MA_CMD_PAUSE : MA_CMD_RESUME, 0);
    }
}

void musicAudioNext()
{
    if (s_initStarted) {
        postCommand(MA_CMD_NEXT, 0);
    }
}

void musicAudioPrev()
{
    if (s_initStarted) {
        postCommand(MA_CMD_PREV, 0);
    }
}

void musicAudioPlayIndex(int idx)
{
    if (s_initStarted && idx >= 0) {
        postCommand(MA_CMD_PLAY_IDX, idx);
    }
}

#endif /* MUSIC_AUDIO_ENABLED */
