/**
 * 场景注册表
 *
 * 每个场景在 src/scenes/<id>.cpp 中实现 enterXxx() / renderXxx()，
 * 在这里登记一行即可被固件、HTTP API 和网页端识别。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <string.h>

// @build-scenes-decl-start
void enterAquarium();
void renderAquarium(uint32_t now, uint32_t dt);
void enterRain();
void renderRain(uint32_t now, uint32_t dt);
void enterStars();
void renderStars(uint32_t now, uint32_t dt);
void enterRings();
void renderRings(uint32_t now);
void enterClock();
void renderClock(uint32_t now);
void enterBitmap();
void renderBitmap(uint32_t now);
void renderCustom(uint32_t now);
void enterLissajous();
void renderLissajous(uint32_t now, uint32_t dt);
void enterSnow();
void renderSnow(uint32_t now, uint32_t dt);
void enterLineFish();
void renderLineFish(uint32_t now, uint32_t dt);

static void tickRings(uint32_t now, uint32_t) { renderRings(now); }
static void tickClock(uint32_t now, uint32_t) { renderClock(now); }
static void tickBitmap(uint32_t now, uint32_t) { renderBitmap(now); }
// @build-scenes-decl-end

// 自动生成的场景声明（DIY 发布时由服务端维护，请勿手动删掉标记）
// @auto-scenes-decl-start
void enterSceneSCENE3W1IxR3yO3tf86O2();
void renderSceneSCENE3W1IxR3yO3tf86O2(uint32_t now, uint32_t dt);
void enterSceneSCENE4ekZS2oMpGIC1XCs();
void renderSceneSCENE4ekZS2oMpGIC1XCs(uint32_t now, uint32_t dt);
void enterSceneSCENEaUf8aECrFacCiAl7();
void renderSceneSCENEaUf8aECrFacCiAl7(uint32_t now, uint32_t dt);
void enterSceneSCENEiUeR53fYGGEBZn4n();
void renderSceneSCENEiUeR53fYGGEBZn4n(uint32_t now, uint32_t dt);
void enterSceneSCENEZuBXsTdE83rRVGuX();
void renderSceneSCENEZuBXsTdE83rRVGuX(uint32_t now, uint32_t dt);
// @auto-scenes-decl-end

struct SceneEntry {
  const char *id;
  void (*enter)();
  void (*tick)(uint32_t, uint32_t);
};

static const SceneEntry kScenes[] = {
  // @build-scenes-table-start
  { "SCENEEeMxo8uE5y2P4hBG",  enterAquarium,  renderAquarium },
  { "SCENEdegiidFCIYCfbiAC",      enterRain,      renderRain },
  { "SCENEjTm4iEQPVMTQ57AL", enterStars,     renderStars },
  { "SCENEScLpaeMPzXljojqD",     enterRings,     tickRings },
  { "SCENEGeFKdm82VvdUw6mv",     enterClock,     tickClock },
  { "SCENE6C51xGadLFrGw9uM",    enterBitmap,    tickBitmap },
  { "SCENEVAKL0sWuPHNaMN3V", enterLissajous, renderLissajous },
  { "SCENErv3MPfBj2phg18gn",      enterSnow,      renderSnow },
  { "SCENEl24HEbzIIXvDOKob",  enterLineFish,  renderLineFish },
  // @build-scenes-table-end
  // @auto-scenes-table-start
  { "SCENE3W1IxR3yO3tf86O2", enterSceneSCENE3W1IxR3yO3tf86O2, renderSceneSCENE3W1IxR3yO3tf86O2 },
  { "SCENE4ekZS2oMpGIC1XCs", enterSceneSCENE4ekZS2oMpGIC1XCs, renderSceneSCENE4ekZS2oMpGIC1XCs },
  { "SCENEaUf8aECrFacCiAl7", enterSceneSCENEaUf8aECrFacCiAl7, renderSceneSCENEaUf8aECrFacCiAl7 },
  { "SCENEiUeR53fYGGEBZn4n", enterSceneSCENEiUeR53fYGGEBZn4n, renderSceneSCENEiUeR53fYGGEBZn4n },
  { "SCENEZuBXsTdE83rRVGuX", enterSceneSCENEZuBXsTdE83rRVGuX, renderSceneSCENEZuBXsTdE83rRVGuX },
  // @auto-scenes-table-end
};

static const SceneEntry *findScene(const char *id) {
  for (size_t i = 0; i < sizeof(kScenes) / sizeof(kScenes[0]); i++) {
    if (id && !strcmp(kScenes[i].id, id)) return &kScenes[i];
  }
  return nullptr;
}

bool sceneKnown(const char *type) {
  return findScene(type) != nullptr;
}

void sceneEnter() {
  sceneSetBreath(1.0f);
  sceneSeedRandom();

  const SceneEntry *scene = findScene(app.type);
  if (!scene && sizeof(kScenes) / sizeof(kScenes[0]) > 0) {
    // 只编译了部分场景时，回退到第一个已编译场景，避免黑屏
    scene = &kScenes[0];
    strncpy(app.type, scene->id, sizeof(app.type) - 1);
    app.type[sizeof(app.type) - 1] = 0;
  }
  if (scene) scene->enter();
}

void sceneTick(uint32_t now, uint32_t dt) {
  if (dt == 0 || dt > 500) dt = 33;
  const SceneEntry *scene = findScene(app.type);
  if (scene) scene->tick(now, dt);
}





