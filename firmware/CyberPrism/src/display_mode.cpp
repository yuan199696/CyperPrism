#include "display_mode.h"
#include "display_amoled.h"
#include "display_s3.h"

void displaySetScaleFill(bool on) {
#if defined(CO5300_DRIVER) && USE_FRAMEBUFFER
  amoledSetScaleFill(on);
#elif defined(USE_FRAMEBUFFER) && USE_FRAMEBUFFER
  displayS3SetScaleFill(on);
#else
  (void)on;
#endif
}
