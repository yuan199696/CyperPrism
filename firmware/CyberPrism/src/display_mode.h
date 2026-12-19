#pragma once

/* Common runtime display-mode facade. The active framebuffer backend decides
 * how to render the 320x320 source and how to push the configured panel size. */
void displaySetScaleFill(bool on);
