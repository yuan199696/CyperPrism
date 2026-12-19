# Vendored Helix MP3 decoder (fixed-point, MPEG-1/2/2.5 Layer III)

Used by `../music_audio.cpp` for real MP3 playback on the Waveshare ESP32-S3
2.16" AMOLED board (SD card → Helix → PCM16 → I2S → ES8311).

## Provenance

Copied from `D:\Temp\libhelix-src\codec-helix-main\src\libhelix-mp3\` and
`...\src\utils\helix_memory.h` (the Helix MP3 fixed-point decoder, originally
RealNetworks / Jon Recker & Ken Cooke, `codec-helix-main` mirror).  The
license files are kept verbatim in this directory:

- `LICENSE.txt` — top-level Helix license notice
- `RPSL.txt` — RealNetworks Public Source License 1.0
- `RCSL.txt` — RealNetworks Community Source License 1.0
- `readme.txt` — original Helix README

Only the MP3 decoder is vendored (no AAC, no C++ wrappers, no examples).
`helix_memory.cpp` from the original `utils/` is **not** used; see below.

## Files

All `*.c` from `libhelix-mp3/` are compiled as C by Arduino:

`mp3dec.c` `mp3tabs.c` `bitstream.c` `buffers.c` `dct32.c` `dequant.c`
`dqchan.c` `huffman.c` `hufftabs.c` `imdct.c` `polyphase.c` `scalfact.c`
`stproc.c` `subband.c` `trigtabs.c`

Headers: `mp3dec.h` (public API: `MP3InitDecoder`, `MP3Decode`,
`MP3FindSyncWord`, `MP3GetLastFrameInfo`, `MP3FreeDecoder`), `mp3common.h`,
`coder.h`, `assembly.h`, `statname.h`, plus the original `mpadecobjfixpt.h`
(unused, kept for completeness).

Added by CyberPrism:

- `utils/helix_memory.h` — verbatim from the upstream `utils/` directory.
- `utils/helix_memory.c` — C implementation of `helix_malloc` / `helix_free`.
  On target: `heap_caps_malloc(MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT)` with an
  internal-heap fallback. On host: `malloc` / `free`.

## Local modifications (small, documented)

1. `statname.h`: `STAT_PREFIX` changed from `xmp3` to `cp_xmp3`.
   Arduino-ESP32 3.3.12 links a prebuilt `chmorgan__esp-libhelix-mp3`
   archive which already exports `xmp3_*` symbols.  Our decoder defines the
   public API (`MP3Decode`, …) in our own object files, so that archive is not
   pulled in; the unique internal prefix guarantees no collision even if it is.
2. `assembly.h`: a `HELIX_PORTABLE_C` switch was added before the MSVC-only
   inline-asm branch so host unit tests can compile the exact same source with
   a portable C compiler.  On Arduino/ESP32 targets the existing portable-C
   branch is selected exactly as upstream (`ARDUINO` / `ESP32` defined), so
   device code generation is unchanged.

Everything else is byte-for-byte upstream.

## Usage notes

- One `HMP3Decoder` per decode stream (`MP3InitDecoder()`), freed with
  `MP3FreeDecoder()`.
- Decoder allocations happen through `helix_malloc` at `MP3InitDecoder()`
  time; failures return `NULL` / `ERR_MP3_OUT_OF_MEMORY`.
- `MP3Decode()` expects `*inbuf` / `*bytesLeft` to describe the remaining
  input; on success it advances `*inbuf` and decreases `*bytesLeft` by the
  consumed frame.  The caller owns buffering and sync recovery.
- `outbuf` must hold at least `MAX_NCHAN * MAX_NSAMP` = 1152 `short`s.
- `useSize` is 0 (normal MP3 stream, not RTP reformatted frames).

License: RPSL 1.0 / RCSL 1.0 — see `LICENSE.txt`, `RPSL.txt`, `RCSL.txt`.
