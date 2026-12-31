/**
 * 场景注册表
 *
 * 每个场景在 src/scenes/<id>.cpp 中实现 enterXxx() / renderXxx()，
 * 在这里登记一行即可被固件、HTTP API 和网页端识别。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include "butterfly_live.h"
#include <string.h>

// @build-scenes-decl-start
void enterAquarium();
void renderAquarium(uint32_t now, uint32_t dt);
void enterStars();
void renderStars(uint32_t now, uint32_t dt);
void renderRings(uint32_t now);
void enterClock();
void renderClock(uint32_t now);
void enterBitmap();
void renderBitmap(uint32_t now);
void renderCustom(uint32_t now);
void enterSnow();
void renderSnow(uint32_t now, uint32_t dt);
void enterLineFish();
void renderLineFish(uint32_t now, uint32_t dt);

static void tickClock(uint32_t now, uint32_t) { renderClock(now); }
static void tickBitmap(uint32_t now, uint32_t) { renderBitmap(now); }
// @build-scenes-decl-end

// 自动生成的场景声明（DIY 发布时由服务端维护，请勿手动删掉标记）
// @auto-scenes-decl-start
void enterSceneSCENE3W1IxR3yO3tf86O2();
void renderSceneSCENE3W1IxR3yO3tf86O2(uint32_t now, uint32_t dt);
void enterSceneSCENEaUf8aECrFacCiAl7();
void renderSceneSCENEaUf8aECrFacCiAl7(uint32_t now, uint32_t dt);
void enterSceneSCENEBMiPI6dgIiKvi4bG();
void renderSceneSCENEBMiPI6dgIiKvi4bG(uint32_t now, uint32_t dt);
void enterSceneSCENECYb2T1XdI3GVJtTM();
void renderSceneSCENECYb2T1XdI3GVJtTM(uint32_t now, uint32_t dt);
void enterSceneSCENEi26DwQDLD4KmcDkq();
void renderSceneSCENEi26DwQDLD4KmcDkq(uint32_t now, uint32_t dt);
void enterSceneSCENEi2D6ffxmiHFAZFg1();
void renderSceneSCENEi2D6ffxmiHFAZFg1(uint32_t now, uint32_t dt);
void enterSceneSCENEJOetiCF1veNwK81F();
void renderSceneSCENEJOetiCF1veNwK81F(uint32_t now, uint32_t dt);
void enterSceneSCENEqn5NQzASkSCxkPLo();
void renderSceneSCENEqn5NQzASkSCxkPLo(uint32_t now, uint32_t dt);
void enterSceneSCENEsBKfsfyCGTMeBtGh();
void renderSceneSCENEsBKfsfyCGTMeBtGh(uint32_t now, uint32_t dt);
void enterSceneSCENEVK3rklfQqcU2upC5();
void renderSceneSCENEVK3rklfQqcU2upC5(uint32_t now, uint32_t dt);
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
  { "SCENEjTm4iEQPVMTQ57AL", enterStars,     renderStars },
  { "SCENEGeFKdm82VvdUw6mv",     enterClock,     tickClock },
  { "SCENE6C51xGadLFrGw9uM",    enterBitmap,    tickBitmap },
  { "SCENErv3MPfBj2phg18gn",      enterSnow,      renderSnow },
  { "SCENEl24HEbzIIXvDOKob",  enterLineFish,  renderLineFish },
  // @build-scenes-table-end
  // @auto-scenes-table-start
  { "SCENE3W1IxR3yO3tf86O2", enterSceneSCENE3W1IxR3yO3tf86O2, renderSceneSCENE3W1IxR3yO3tf86O2 },
  { "SCENEaUf8aECrFacCiAl7", enterSceneSCENEaUf8aECrFacCiAl7, renderSceneSCENEaUf8aECrFacCiAl7 },
  { "SCENEBMiPI6dgIiKvi4bG", enterSceneSCENEBMiPI6dgIiKvi4bG, renderSceneSCENEBMiPI6dgIiKvi4bG },
  { "SCENECYb2T1XdI3GVJtTM", enterSceneSCENECYb2T1XdI3GVJtTM, renderSceneSCENECYb2T1XdI3GVJtTM },
  { "SCENEi26DwQDLD4KmcDkq", enterSceneSCENEi26DwQDLD4KmcDkq, renderSceneSCENEi26DwQDLD4KmcDkq },
  { "SCENEi2D6ffxmiHFAZFg1", enterSceneSCENEi2D6ffxmiHFAZFg1, renderSceneSCENEi2D6ffxmiHFAZFg1 },
  { "SCENEJOetiCF1veNwK81F", enterSceneSCENEJOetiCF1veNwK81F, renderSceneSCENEJOetiCF1veNwK81F },
  { "SCENEqn5NQzASkSCxkPLo", enterSceneSCENEqn5NQzASkSCxkPLo, renderSceneSCENEqn5NQzASkSCxkPLo },
  { "SCENEsBKfsfyCGTMeBtGh", enterSceneSCENEsBKfsfyCGTMeBtGh, renderSceneSCENEsBKfsfyCGTMeBtGh },
  { "SCENEVK3rklfQqcU2upC5", enterSceneSCENEVK3rklfQqcU2upC5, renderSceneSCENEVK3rklfQqcU2upC5 },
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

int sceneCount() {
  return (int)(sizeof(kScenes) / sizeof(kScenes[0]));
}

const char *sceneIdAt(int index) {
  if (index < 0 || index >= sceneCount()) return nullptr;
  return kScenes[index].id;
}

void sceneEnter() {
  sceneSetBreath(1.0f);
  sceneSeedRandom();
  // 清空 96 粒子共享池 / 受惊快扇计时；IMU 与 BOOT 的硬件状态保留。
  bflyLiveResetScene();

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




