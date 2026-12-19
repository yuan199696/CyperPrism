/*
 * helix_memory.c — CyberPrism heap hooks for the vendored Helix MP3 decoder.
 *
 * The original Helix tree ships `utils/helix_memory.cpp` backed by a C++
 * allocator that is not part of the minimal MP3 decoder.  The decoder only
 * needs these two C entry points (declared in utils/helix_memory.h and called
 * from buffers.c), so we implement them directly:
 *   - on the ESP32 target: PSRAM first, internal heap as a fallback;
 *   - in host unit tests: plain malloc/free.
 *
 * This file is compiled as C (it lives in scenes/helix/utils and ends in .c).
 */
#include "helix_memory.h"

#if defined(ESP32) || defined(ESP_PLATFORM) || defined(ARDUINO)
#include "esp_heap_caps.h"

void *helix_malloc(int size)
{
    if (size <= 0) {
        return 0;
    }
    void *p = heap_caps_malloc((size_t)size, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (p == 0) {
        p = heap_caps_malloc((size_t)size, MALLOC_CAP_8BIT);
    }
    return p;
}

void helix_free(void *ptr)
{
    if (ptr != 0) {
        heap_caps_free(ptr);
    }
}

#else
#include <stdlib.h>

void *helix_malloc(int size)
{
    return (size > 0) ? malloc((size_t)size) : 0;
}

void helix_free(void *ptr)
{
    free(ptr);
}
#endif
