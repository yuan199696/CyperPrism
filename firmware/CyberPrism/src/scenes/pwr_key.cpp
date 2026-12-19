/*
 * pwr_key.cpp — read the Waveshare ESP32-S3-Touch-AMOLED-2.16 middle (PWR) key
 * through the AXP2101 PMU. See pwr_key.h for wiring / limitations.
 *
 * AXP2101 IRQ status 1 (0x49) / enable 1 (0x41), PWRON bits:
 *   bit0 positive edge (release), bit1 negative edge (press),
 *   bit2 long press, bit3 short press.  Status bits are write-1-to-clear.
 */

#include "pwr_key.h"
#include <Arduino.h>
#include <Wire.h>

#define PWR_AXP_ADDR        0x34
#define PWR_AXP_CHIP_ID_REG 0x03
#define PWR_AXP_IRQ_EN1_REG 0x41
#define PWR_AXP_IRQ_ST1_REG 0x49

#define PWR_BIT_RELEASE     0x01
#define PWR_BIT_PRESS       0x02
#define PWR_BIT_LONG        0x04
#define PWR_BIT_SHORT       0x08

#define PWR_SHORT_MIN_MS    30u
#define PWR_SHORT_MAX_MS    1200u

static bool s_ready = false;
static bool s_pressed = false;
static uint32_t s_downMs = 0;

static bool axpRead(uint8_t reg, uint8_t *value) {
  if (value == NULL) return false;
  Wire.beginTransmission((uint8_t)PWR_AXP_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((uint8_t)PWR_AXP_ADDR, (size_t)1) != 1) return false;
  *value = (uint8_t)Wire.read();
  return true;
}

static bool axpWrite(uint8_t reg, uint8_t value) {
  Wire.beginTransmission((uint8_t)PWR_AXP_ADDR);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission(true) == 0;
}

bool pwrKeyBegin() {
  uint8_t id = 0;
  uint8_t st = 0;
  uint8_t en = 0;
  s_ready = false;
  s_pressed = false;
  if (!axpRead(PWR_AXP_CHIP_ID_REG, &id) || id != 0x4A) {
    Serial.printf("[pwrkey] AXP2101 not found (id=0x%02X)\n", (unsigned)id);
    return false;
  }
  // Clear any PWRON bits left over from boot / the power-on press.
  if (!axpRead(PWR_AXP_IRQ_ST1_REG, &st)) return false;
  axpWrite(PWR_AXP_IRQ_ST1_REG, (uint8_t)(st & 0x0Fu));
  // Make sure PWRON press / release / long / short IRQ bits are enabled.
  if (!axpRead(PWR_AXP_IRQ_EN1_REG, &en)) return false;
  if (!axpWrite(PWR_AXP_IRQ_EN1_REG, (uint8_t)(en | 0x0Fu))) return false;
  s_ready = true;
  Serial.println("[pwrkey] AXP2101 ready: middle PWR key -> next saved scene");
  return true;
}

bool pwrKeyReady() {
  return s_ready;
}

uint8_t pwrKeyPoll() {
  uint8_t st = 0;
  uint8_t key;
  uint8_t event = 0;
  uint32_t now;
  if (!s_ready) return 0;
  if (!axpRead(PWR_AXP_IRQ_ST1_REG, &st)) return 0;
  key = (uint8_t)(st & 0x0Fu);
  if (!key) return 0;
  // Write-1-to-clear only the key bits we consumed.
  axpWrite(PWR_AXP_IRQ_ST1_REG, key);
  now = millis();
  if (key & PWR_BIT_LONG) {
    // Long press belongs to the PMU (power off); never treat it as a click.
    s_pressed = false;
    return 0;
  }
  if (key & PWR_BIT_PRESS) {
    s_pressed = true;
    s_downMs = now;
  }
  if (key & PWR_BIT_SHORT) {
    event |= PWR_KEY_EVENT_SHORT;
    s_pressed = false;
  } else if (key & PWR_BIT_RELEASE) {
    if (s_pressed) {
      uint32_t dur = now - s_downMs;
      if (dur >= PWR_SHORT_MIN_MS && dur < PWR_SHORT_MAX_MS) {
        event |= PWR_KEY_EVENT_SHORT;
      }
    }
    s_pressed = false;
  }
  return event;
}
