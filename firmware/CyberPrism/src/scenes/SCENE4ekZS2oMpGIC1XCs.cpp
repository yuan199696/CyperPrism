/**
 * @scene-id: ginkgo-cats
 * @scene-name: 银杏小猫
 * @scene-category: 自然
 * @scene-type: custom
 * @scene-uid: SCENE4ekZS2oMpGIC1XCs
 *
 * 秋日百年银杏：枝条随风轻摆，金色叶片偶尔飘落；几只小猫从金叶上经过，
 * 会随机停下来抬爪扑金叶。小猫数量读取 app.fish，品种模式读取 app.plants，
 * 银杏叶密度读取 app.stars。
 */

#include "../../scenes.h"
#include "scene_gfx.h"
#include <math.h>

#define SCENE_UID "SCENE4ekZS2oMpGIC1XCs"
#define MAX_CLUSTERS 460
#define MAX_PETALS 64
#define MAX_CATS 6
#define MAX_GRASS 70
#define TAU_F 6.28318530718f

struct Branch {
  int x[4];
  int y[4];
  int n;
  int width;
  float phase;
};

struct Cluster {
  float x;
  float y;
  uint8_t r;
  float phase;
  bool leaf;
};

struct Petal {
  float x;
  float y;
  float vx;
  float vy;
  float phase;
  uint8_t size;
};

struct Cat {
  float x;
  float y;
  float phase;
  float speed;
  float pause;
  float paw;
  float nextEvent;
  int8_t dir;
  int8_t breed;
  uint8_t scale;
};

struct Grass {
  uint8_t x;
  uint8_t y;
  uint8_t h;
  int8_t lean;
};

static const Branch kBranches[] = {
  {{160, 154, 161, 159}, {320, 260, 204, 150}, 4, 24, 0.10f},
  {{159, 156, 161, 158}, {184, 140, 98, 62}, 4, 13, 0.35f},
  {{158, 118, 76, 34}, {225, 214, 198, 188}, 4, 10, 0.55f},
  {{34, 18, 4, 0}, {188, 200, 198, 0}, 3, 3, 0.90f},
  {{157, 118, 82, 44}, {205, 178, 150, 134}, 4, 9, 1.25f},
  {{44, 24, 8, 0}, {134, 128, 120, 0}, 3, 3, 1.50f},
  {{159, 128, 98, 74}, {178, 150, 120, 88}, 4, 8, 1.90f},
  {{74, 52, 32, 0}, {88, 80, 74, 0}, 3, 3, 2.20f},
  {{159, 132, 110, 92}, {150, 124, 94, 60}, 4, 7, 2.60f},
  {{92, 70, 50, 0}, {60, 50, 42, 0}, 3, 3, 2.90f},
  {{159, 140, 122, 108}, {120, 92, 62, 30}, 4, 6, 3.30f},
  {{108, 86, 66, 0}, {30, 24, 20, 0}, 3, 3, 3.60f},
  {{161, 204, 246, 288}, {235, 214, 202, 190}, 4, 11, 0.75f},
  {{288, 304, 318, 0}, {190, 200, 198, 0}, 3, 3, 1.10f},
  {{160, 202, 244, 284}, {210, 188, 170, 156}, 4, 9, 1.45f},
  {{284, 302, 318, 0}, {156, 148, 142, 0}, 3, 3, 1.75f},
  {{160, 198, 236, 270}, {185, 158, 132, 104}, 4, 8, 2.10f},
  {{270, 292, 312, 0}, {104, 96, 88, 0}, 3, 3, 2.40f},
  {{160, 194, 224, 248}, {155, 130, 102, 70}, 4, 7, 2.75f},
  {{248, 270, 292, 0}, {70, 58, 48, 0}, 3, 3, 3.10f},
  {{160, 182, 202, 220}, {125, 96, 68, 36}, 4, 6, 3.45f},
  {{220, 242, 264, 0}, {36, 26, 20, 0}, 3, 3, 3.80f},
  {{158, 140, 120, 0}, {195, 182, 170, 0}, 3, 4, 1.15f},
  {{158, 138, 116, 0}, {160, 148, 138, 0}, 3, 4, 1.70f},
  {{98, 78, 60, 0}, {120, 116, 104, 0}, 3, 3, 2.05f},
  {{76, 60, 44, 0}, {198, 210, 216, 0}, 3, 3, 2.45f},
  {{118, 104, 86, 0}, {178, 190, 194, 0}, 3, 3, 2.85f},
  {{128, 114, 96, 0}, {150, 156, 154, 0}, 3, 2, 3.20f},
  {{132, 120, 106, 0}, {124, 112, 104, 0}, 3, 2, 3.55f},
  {{140, 128, 114, 0}, {92, 80, 72, 0}, 3, 2, 3.90f},
  {{161, 184, 206, 0}, {200, 188, 178, 0}, 3, 4, 1.35f},
  {{161, 184, 206, 0}, {168, 154, 144, 0}, 3, 4, 1.85f},
  {{236, 258, 280, 0}, {132, 124, 114, 0}, 3, 3, 2.35f},
  {{246, 264, 282, 0}, {202, 214, 218, 0}, 3, 3, 2.65f},
  {{202, 218, 238, 0}, {188, 198, 204, 0}, 3, 3, 2.95f},
  {{198, 214, 236, 0}, {158, 166, 166, 0}, 3, 2, 3.35f},
  {{194, 208, 226, 0}, {130, 118, 110, 0}, 3, 2, 3.70f},
  {{182, 196, 212, 0}, {96, 84, 76, 0}, 3, 2, 4.00f},
  {{160, 176, 190, 0}, {108, 76, 48, 0}, 3, 4, 4.20f},
  {{159, 146, 136, 0}, {102, 72, 44, 0}, 3, 4, 4.40f},
  {{159, 158, 161, 0}, {90, 56, 22, 0}, 3, 5, 4.60f},
};

static Cluster clusters[MAX_CLUSTERS];
static int clusterCount = 0;
static Petal petals[MAX_PETALS];
static Cat cats[MAX_CATS];
static Grass grass[MAX_GRASS];
static int grassCount = 0;

static uint16_t cSky[212];
static uint16_t cGrass[120];
static uint16_t cSun, cHillFar, cHillNear, cBark, cBarkLight, cBarkDark;
static uint16_t cBlossomWhite, cBlossomPink, cBlossomDeep, cBlossomCenter, cPetal, cPetalLight;
static uint16_t cGrassDark, cGrassLight;
static uint16_t catBase[5], catBelly[5], catStripe[5], catEye[5], catNose[5], catPatchA[5], catPatchB[5];

static inline float frnd(float lo, float hi) {
  return lo + sceneRndf() * (hi - lo);
}

static inline int clampInt(int value, int lo, int hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

static uint16_t catColorFor(int breed, uint16_t *palette) {
  return palette[clampInt(breed, 0, 4)];
}

static void resetCat(Cat &cat, int breedMode) {
  cat.x = cat.dir > 0 ? -52.0f : (float)SCR_W + 52.0f;
  cat.y = 286.0f + frnd(0.0f, 16.0f);
  cat.dir = sceneRndf() > 0.5f ? 1 : -1;
  cat.speed = frnd(12.0f, 22.0f);
  cat.breed = (int8_t)((breedMode >= 1 && breedMode <= 5) ? breedMode - 1 : sceneRndi(0, 4));
  cat.pause = 0.0f;
  cat.paw = 0.0f;
  cat.nextEvent = frnd(2.0f, 6.5f);
  cat.phase = frnd(0.0f, TAU_F);
}

static uint32_t sVisualStep = 0xFFFFFFFFu;
static uint32_t sVisualMs = 0;

void enterSceneSCENE4ekZS2oMpGIC1XCs() {
  sVisualStep = 0xFFFFFFFFu;
  sVisualMs = 0;
  sceneSeedRandom();

  cSun = sceneRGB(255, 228, 162);
  cHillFar = sceneRGB(182, 173, 134);
  cHillNear = sceneRGB(151, 139, 96);
  cBark = sceneRGB(107, 74, 50);
  cBarkLight = sceneRGB(154, 112, 75);
  cBarkDark = sceneRGB(65, 44, 31);
  cBlossomWhite = sceneRGB(255, 233, 168);
  cBlossomPink = sceneRGB(244, 198, 79);
  cBlossomDeep = sceneRGB(215, 154, 42);
  cBlossomCenter = sceneRGB(255, 235, 168);
  cPetal = sceneRGB(245, 196, 79);
  cPetalLight = sceneRGB(255, 235, 168);
  cGrassDark = sceneRGB(102, 82, 46);
  cGrassLight = sceneRGB(201, 167, 90);

  const uint16_t skyTop = sceneRGB(159, 196, 223);
  const uint16_t skyMid = sceneRGB(231, 225, 207);
  const uint16_t skyLow = sceneRGB(243, 213, 162);
  for (int y = 0; y < 212; y += 1) {
    float t = (float)y / 212.0f;
    if (t < 0.56f) cSky[y] = sceneMix(skyTop, skyMid, t / 0.56f);
    else cSky[y] = sceneMix(skyMid, skyLow, (t - 0.56f) / 0.44f);
  }
  cGrassDark = sceneRGB(102, 82, 46);

  const uint16_t grassTop = sceneRGB(201, 167, 90);
  const uint16_t grassMid = sceneRGB(154, 123, 63);
  const uint16_t grassBottom = sceneRGB(102, 82, 46);
  for (int y = 210; y < SCR_H; y += 1) {
    float t = (float)(y - 210) / (float)(SCR_H - 210);
    if (t < 0.55f) cGrass[y - 210] = sceneMix(grassTop, grassMid, t / 0.55f);
    else cGrass[y - 210] = sceneMix(grassMid, grassBottom, (t - 0.55f) / 0.45f);
  }

  catBase[0] = sceneRGB(155, 123, 93);
  catBelly[0] = sceneRGB(216, 196, 170);
  catStripe[0] = sceneRGB(92, 68, 50);
  catEye[0] = sceneRGB(200, 214, 90);
  catNose[0] = sceneRGB(216, 141, 139);
  catPatchA[0] = catStripe[0];
  catPatchB[0] = catStripe[0];

  catBase[1] = sceneRGB(217, 138, 74);
  catBelly[1] = sceneRGB(242, 213, 173);
  catStripe[1] = sceneRGB(181, 102, 50);
  catEye[1] = sceneRGB(185, 213, 86);
  catNose[1] = sceneRGB(224, 161, 142);
  catPatchA[1] = catStripe[1];
  catPatchB[1] = catStripe[1];

  catBase[2] = sceneRGB(244, 238, 230);
  catBelly[2] = sceneRGB(255, 250, 243);
  catStripe[2] = sceneRGB(217, 144, 88);
  catEye[2] = sceneRGB(142, 174, 88);
  catNose[2] = sceneRGB(229, 154, 157);
  catPatchA[2] = sceneRGB(215, 122, 54);
  catPatchB[2] = sceneRGB(68, 59, 56);

  catBase[3] = sceneRGB(248, 246, 240);
  catBelly[3] = sceneRGB(255, 255, 255);
  catStripe[3] = sceneRGB(47, 43, 43);
  catEye[3] = sceneRGB(168, 184, 90);
  catNose[3] = sceneRGB(223, 154, 154);
  catPatchA[3] = sceneRGB(45, 41, 40);
  catPatchB[3] = sceneRGB(75, 69, 66);

  catBase[4] = sceneRGB(52, 49, 54);
  catBelly[4] = sceneRGB(74, 70, 75);
  catStripe[4] = sceneRGB(32, 30, 34);
  catEye[4] = sceneRGB(229, 202, 84);
  catNose[4] = sceneRGB(184, 134, 134);
  catPatchA[4] = catStripe[4];
  catPatchB[4] = catStripe[4];

  // 沿枝条生成花簇
  clusterCount = 0;
  const int branchTotal = (int)(sizeof(kBranches) / sizeof(kBranches[0]));
  for (int b = 0; b < branchTotal && clusterCount < MAX_CLUSTERS; b += 1) {
    const Branch &branch = kBranches[b];
    if (branch.width >= 8) continue;
    for (int p = 0; p < branch.n - 1 && clusterCount < MAX_CLUSTERS; p += 1) {
      int dx = branch.x[p + 1] - branch.x[p];
      int dy = branch.y[p + 1] - branch.y[p];
      float length = sqrtf((float)(dx * dx + dy * dy));
      int samples = (int)(length / 7.0f);
      if (samples < 3) samples = 3;
      if (samples > 12) samples = 12;
      for (int s = 0; s < samples && clusterCount < MAX_CLUSTERS; s += 1) {
        float u = (s + 0.5f) / (float)samples;
        float nx = length > 0.0f ? -(float)dy / length : 0.0f;
        float ny = length > 0.0f ? (float)dx / length : 0.0f;
        float bx = branch.x[p] + (branch.x[p + 1] - branch.x[p]) * u;
        float by = branch.y[p] + (branch.y[p + 1] - branch.y[p]) * u;
        float spread = frnd(-8.0f, 8.0f);
        clusters[clusterCount].x = bx + nx * spread + frnd(-4.0f, 4.0f);
        clusters[clusterCount].y = by + ny * spread + frnd(-4.0f, 4.0f);
        clusters[clusterCount].r = (uint8_t)sceneRndi(6, 10);
        clusters[clusterCount].phase = frnd(0.0f, TAU_F);
        clusters[clusterCount].leaf = sceneRndf() > 0.3f;
        clusterCount += 1;
        if (sceneRndf() > 0.28f && clusterCount < MAX_CLUSTERS) {
          clusters[clusterCount].x = bx - nx * spread + frnd(-4.0f, 4.0f);
          clusters[clusterCount].y = by - ny * spread + frnd(-4.0f, 4.0f);
          clusters[clusterCount].r = (uint8_t)sceneRndi(5, 9);
          clusters[clusterCount].phase = frnd(0.0f, TAU_F);
          clusters[clusterCount].leaf = true;
          clusterCount += 1;
        }
      }
    }
  }

  // 枝梢再补一簇金叶，避免枝条末端光秃
  for (int b = 0; b < branchTotal && clusterCount < MAX_CLUSTERS; b += 1) {
    const Branch &branch = kBranches[b];
    if (branch.width >= 8) continue;
    int tip = branch.n - 1;
    clusters[clusterCount].x = branch.x[tip] + frnd(-3.0f, 3.0f);
    clusters[clusterCount].y = branch.y[tip] + frnd(-3.0f, 3.0f);
    clusters[clusterCount].r = (uint8_t)sceneRndi(5, 8);
    clusters[clusterCount].phase = frnd(0.0f, TAU_F);
    clusters[clusterCount].leaf = true;
    clusterCount += 1;
  }

  for (int i = 0; i < MAX_PETALS; i += 1) {
    petals[i].x = frnd(0.0f, SCR_W);
    petals[i].y = frnd(40.0f, 300.0f);
    petals[i].vx = frnd(-10.0f, 10.0f);
    petals[i].vy = frnd(8.0f, 18.0f);
    petals[i].phase = frnd(0.0f, TAU_F);
    petals[i].size = (uint8_t)sceneRndi(2, 4);
  }

  for (int i = 0; i < MAX_CATS; i += 1) {
    cats[i].x = 42.0f + i * 54.0f + frnd(-10.0f, 10.0f);
    cats[i].y = 286.0f + frnd(0.0f, 14.0f);
    cats[i].phase = frnd(0.0f, TAU_F);
    cats[i].speed = frnd(12.0f, 20.0f);
    cats[i].pause = 0.0f;
    cats[i].paw = 0.0f;
    cats[i].nextEvent = frnd(2.0f, 6.0f);
    cats[i].dir = sceneRndf() > 0.5f ? 1 : -1;
    cats[i].breed = (int8_t)sceneRndi(0, 4);
    cats[i].scale = (uint8_t)sceneRndi(9, 11);
  }

  grassCount = 0;
  for (int i = 0; i < MAX_GRASS; i += 1) {
    grass[grassCount].x = (uint8_t)sceneRndi(0, SCR_W - 1);
    grass[grassCount].y = (uint8_t)sceneRndi(246, SCR_H - 1);
    grass[grassCount].h = (uint8_t)sceneRndi(2, 9);
    grass[grassCount].lean = (int8_t)sceneRndi(-2, 2);
    grassCount += 1;
  }

  sceneClear(cSky[0]);
}

static void drawSkyAndGround(float t) {
  for (int y = 0; y < 210; y += 3) {
    sceneRect(0, y, SCR_W, 3, cSky[y]);
  }

  // 太阳光晕
  sceneCircle(238, 55, 42, sceneMix(cSky[55], cSun, 0.12f));
  sceneCircle(238, 55, 26, sceneMix(cSky[55], cSun, 0.26f));
  sceneCircle(238, 55, 12, cSun);

  // 远山
  sceneTri(-20, 210, 78, 166, 188, 210, sceneMix(cHillFar, cSky[190], 0.25f));
  sceneTri(92, 210, 210, 156, 338, 210, sceneMix(cHillFar, cSky[193], 0.2f));
  sceneTri(-10, 218, 116, 184, 250, 218, sceneMix(cHillNear, cSky[200], 0.18f));
  sceneTri(150, 218, 245, 188, 336, 218, sceneMix(cHillNear, cSky[204], 0.14f));

  for (int y = 210; y < SCR_H; y += 3) {
    sceneRect(0, y, SCR_W, 3, cGrass[y - 210]);
  }

  // 树影
  sceneEllipse(160, 302, 132, 14, sceneMix(cGrass[88], cBarkDark, 0.18f));

  for (int i = 0; i < grassCount; i += 1) {
    int x = grass[i].x;
    int y = grass[i].y;
    int h = grass[i].h;
    int lean = grass[i].lean;
    sceneLine(x, y, x + lean, y - h, sceneMix(cGrass[100], cGrassLight, 0.35f));
    if ((i & 1) == 0) sceneLine(x + 1, y, x + lean + 1, y - h + 1, sceneMix(cGrass[100], cGrassLight, 0.2f));
  }

  // 草地上的小花
  for (int i = 0; i < 12; i += 1) {
    int x = 20 + (i * 37) % 286;
    int y = 250 + (i * 17) % 62;
    sceneCircle(x, y, 1, i % 2 ? cPetal : cBlossomCenter);
  }
}

static void branchSway(const Branch &branch, int index, float t, float wind, int &ox, int &oy) {
  int x = branch.x[index];
  int y = branch.y[index];
  float upper = 1.0f - (float)y / (float)SCR_H;
  if (upper < 0.0f) upper = 0.0f;
  float depth = (float)branch.width / 15.0f;
  ox = (int)(wind * (0.7f + depth * 2.8f) * upper + sinf(t * 1.1f + branch.phase + y * 0.02f) * depth * 2.2f);
  oy = (int)(sinf(t * 0.9f + branch.phase + x * 0.02f) * depth * 1.6f);
}

static void drawGinkgoLeaf(int x, int y, int r, uint16_t color) {
  if (r < 1) r = 1;
  // 两片扇形叶瓣，顶部留出银杏特征缺口
  sceneTri(x, y, x - r, y - r * 3 / 4, x - r / 4, y - r, color);
  sceneTri(x, y, x + r, y - r * 3 / 4, x + r / 4, y - r, color);
  sceneLine(x, y, x, y - r * 2 / 3, sceneMix(color, cBarkDark, 0.35f));
}

static void drawTree(float t, float wind) {
  // 百年银杏的树根
  sceneEllipse(160, 311, 30, 10, cBarkDark);
  sceneLine(160, 304, 132, 321, cBarkDark);
  sceneLine(160, 304, 188, 321, cBarkDark);
  sceneLine(160, 306, 118, 314, cBarkDark);
  sceneLine(160, 306, 202, 314, cBarkDark);

  const int branchTotal = (int)(sizeof(kBranches) / sizeof(kBranches[0]));
  for (int b = 0; b < branchTotal; b += 1) {
    const Branch &branch = kBranches[b];
    int sx = branch.x[0];
    int sy = branch.y[0];
    int sox = 0;
    int soy = 0;
    branchSway(branch, 0, t, wind, sox, soy);
    sx += sox;
    sy += soy;
    for (int p = 1; p < branch.n; p += 1) {
      int ex = branch.x[p];
      int ey = branch.y[p];
      int eox = 0;
      int eoy = 0;
      branchSway(branch, p, t, wind, eox, eoy);
      ex += eox;
      ey += eoy;

      int thickness = branch.width;
      if (thickness < 2) thickness = 2;
      for (int k = -thickness / 2; k <= thickness / 2; k += 1) {
        uint16_t color = k < -thickness / 4 ? cBarkLight : (k > thickness / 4 ? cBarkDark : cBark);
        sceneLine(sx + k, sy, ex + k, ey, color);
      }
      sx = ex;
      sy = ey;
    }

    // 主枝干纹理
    if (branch.width >= 8) {
      for (int k = 0; k < 4; k += 1) {
        int x1 = branch.x[0] + k * 2;
        int y1 = branch.y[0];
        int x2 = branch.x[branch.n - 1] + k * 2;
        int y2 = branch.y[branch.n - 1];
        sceneLine(x1, y1 - 8, x2, y2, sceneMix(cBark, cBarkLight, 0.3f));
      }
    }
  }

  for (int i = 0; i < clusterCount; i += 1) {
    const Cluster &cluster = clusters[i];
    float upper = 1.0f - cluster.y / (float)SCR_H;
    if (upper < 0.0f) upper = 0.0f;
    int cx = (int)(cluster.x + wind * (0.7f + upper * 1.5f) + sinf(t * 1.1f + cluster.phase) * 1.1f);
    int cy = (int)(cluster.y + sinf(t * 0.9f + cluster.phase) * 1.2f);
    int r = cluster.r;

    sceneEllipse(cx + 1, cy + 2, r, r / 2, sceneMix(cBlossomDeep, cBarkDark, 0.25f));
    for (int k = 0; k < 4; k += 1) {
      float angle = cluster.phase + k * TAU_F / 4.0f;
      int px = cx + (int)(cosf(angle) * r * 0.52f);
      int py = cy + (int)(sinf(angle) * r * 0.4f);
      uint16_t color = (k & 1) ? cBlossomPink : cBlossomWhite;
      if (k == 2) color = cBlossomDeep;
      drawGinkgoLeaf(px, py, r, color);
    }
  }
}

static void drawGround() {
  // 满地金黄银杏叶
  for (int i = 0; i < 18; i += 1) {
    int x = 10 + (i * 53) % 300;
    int y = 248 + (i * 23) % 68;
    sceneEllipse(x, y, 7 + (i % 5), 3 + (i % 3), sceneMix(cBlossomDeep, cGrassDark, 0.45f));
  }
  for (int i = 0; i < 120; i += 1) {
    int x = 6 + (i * 61) % 310;
    int y = 236 + (i * 37) % 82;
    uint16_t color = (i % 4 == 0) ? cBlossomDeep : ((i % 3 == 0) ? cBlossomCenter : cBlossomPink);
    drawGinkgoLeaf(x, y, 2 + i % 3, color);
  }
}

static void updateAndDrawPetals(float t, float dt, int density) {
  int active = density;
  if (active < 8) active = 8;
  if (active > MAX_PETALS) active = MAX_PETALS;
  for (int i = 0; i < active; i += 1) {
    Petal &petal = petals[i];
    petal.y += petal.vy * dt * 0.55f;
    petal.x += (petal.vx + sinf(t * 1.8f + petal.phase) * 8.0f) * dt * 0.55f;
    if (petal.x < -6) petal.x = SCR_W + 6;
    if (petal.x > SCR_W + 6) petal.x = -6;
    if (petal.y > 307) {
      petal.y = 30 + sceneRndf() * 60;
      petal.x = 20 + sceneRndf() * 280;
    }
    int px = (int)petal.x;
    int py = (int)petal.y;
    int r = petal.size;
    uint16_t color = (i % 3 == 0) ? cBlossomCenter : ((i % 3 == 1) ? cBlossomPink : cBlossomDeep);
    drawGinkgoLeaf(px, py, r + 1, color);
  }
}

static void drawCat(const Cat &cat, float t) {
  int breed = clampInt(cat.breed, 0, 4);
  uint16_t base = catBase[breed];
  uint16_t belly = catBelly[breed];
  uint16_t stripe = catStripe[breed];
  uint16_t eye = catEye[breed];
  uint16_t nose = catNose[breed];
  uint16_t patchA = catPatchA[breed];
  uint16_t patchB = catPatchB[breed];

  int s = cat.scale;
  int x = (int)cat.x;
  int groundY = (int)cat.y;
  int dir = cat.dir;
  bool walking = cat.pause <= 0.01f;
  int bob = walking ? (int)(sinf(t * 5.0f + cat.phase) * 0.8f) : 0;
  int y = groundY + bob;

  sceneEllipse(x - dir * 2, groundY + 2, s * 2, 3, sceneMix(cGrass[90], cBarkDark, 0.22f));

  // 尾巴
  int tailSway = (int)(sinf(t * 2.1f + cat.phase) * (walking ? 4 : 7));
  sceneLine(x - dir * s * 2, y - s, x - dir * s * 3, y - s * 2, base);
  sceneLine(x - dir * s * 3, y - s * 2, x - dir * s * 4, y - s * 2 - tailSway, base);
  sceneCircle(x - dir * s * 4, y - s * 2 - tailSway, 2, stripe);

  // 四条腿
  int legPhase = walking ? (int)(sinf(t * 7.0f + cat.phase) * 2) : 0;
  for (int k = 0; k < 4; k += 1) {
    int lx = x + dir * (-s + k * s * 2 / 3);
    int ly = y - s / 2;
    int lx2 = lx + dir * (k % 2 ? 1 : -1) * legPhase;
    sceneLine(lx, ly, lx2, groundY, base);
  }

  // 身体
  sceneEllipse(x, y - s, s * 2, s, base);
  sceneEllipse(x + dir * 2, y - s / 2, s * 3 / 2, s / 2, belly);

  if (breed == 0 || breed == 1) {
    for (int k = 0; k < 3; k += 1) {
      sceneLine(x - s + k * s, y - s * 2, x - s / 2 + k * s, y - s / 2, stripe);
    }
  } else if (breed == 2 || breed == 3) {
    sceneEllipse(x - dir * s, y - s * 3 / 2, s * 2 / 3, s / 2, patchA);
    sceneEllipse(x + dir * s, y - s / 2, s / 2, s / 2, patchB);
  }

  // 头
  int headX = x + dir * s * 2;
  int headY = y - s * 2;
  sceneCircle(headX, headY, s * 3 / 4 + 1, base);
  // 耳朵
  sceneTri(headX - s / 3, headY - s / 2, headX - s / 2, headY - s, headX, headY - s / 2, base);
  sceneTri(headX + s / 3, headY - s / 2, headX + s / 2, headY - s, headX, headY - s / 2, base);
  sceneTri(headX - s / 3, headY - s / 2, headX - s / 2 + 1, headY - s * 3 / 4, headX - s / 8, headY - s / 2, sceneRGB(229, 154, 159));
  sceneTri(headX + s / 3, headY - s / 2, headX + s / 2 - 1, headY - s * 3 / 4, headX + s / 8, headY - s / 2, sceneRGB(229, 154, 159));

  // 眼睛
  sceneCircle(headX - s / 3, headY - 2, 2, eye);
  sceneCircle(headX + s / 3, headY - 2, 2, eye);
  scenePixel(headX - s / 3, headY - 2, sceneRGB(24, 20, 18));
  scenePixel(headX + s / 3, headY - 2, sceneRGB(24, 20, 18));
  sceneCircle(headX, headY + 2, 1, nose);
  // 胡须
  sceneLine(headX + dir * 3, headY + 1, headX + dir * 8, headY - 1, sceneRGB(240, 238, 228));
  sceneLine(headX + dir * 3, headY + 2, headX + dir * 8, headY + 3, sceneRGB(240, 238, 228));

  // 抬爪扑金叶
  if (cat.pause > 0.01f) {
    int pawX = headX + dir * 3;
    int pawY = headY - s;
    sceneLine(x + dir * s, y - s / 2, pawX, pawY, base);
    sceneCircle(pawX, pawY, 2, belly);
    drawGinkgoLeaf(pawX + dir * 2, pawY - 3, 4, cPetal);
  }
}

static void updateCats(float t, float dt, int count, int breedMode) {
  static int lastCount = -1;
  if (count != lastCount) {
    lastCount = count;
    for (int i = 0; i < count && i < MAX_CATS; i += 1) {
      cats[i].x = 30.0f + ((float)i + 0.5f) * (float)(SCR_W - 60) / (float)(count > 0 ? count : 1);
      cats[i].dir = (i < count / 2) ? -1 : 1;
      cats[i].nextEvent = 1.2f + i * 1.3f;
    }
  }
  for (int i = 0; i < count && i < MAX_CATS; i += 1) {
    Cat &cat = cats[i];
    if (breedMode >= 1 && breedMode <= 5) cat.breed = (int8_t)(breedMode - 1);
    if (cat.pause > 0.0f) {
      cat.pause -= dt;
      if (cat.pause < 0.0f) cat.pause = 0.0f;
      continue;
    }
    cat.x += (float)cat.dir * cat.speed * dt;
    if (cat.x > SCR_W + 58 || cat.x < -58) resetCat(cat, breedMode);
    cat.nextEvent -= dt;
    if (cat.nextEvent <= 0.0f) {
      cat.pause = 1.4f;
      cat.nextEvent = 3.0f + sceneRndf() * 5.0f;
    }
  }
}

void renderSceneSCENE4ekZS2oMpGIC1XCs(uint32_t now, uint32_t dt) {
  // 屏幕帧缓冲刷新上限 20fps：避免高帧率下重复推屏造成快速闪烁
  uint32_t visualStep = now / 50u;
  if (visualStep == sVisualStep) return;
  uint32_t visualNow = visualStep * 50u;
  float visualDt = (sVisualMs == 0) ? 0.05f : (float)(visualNow - sVisualMs) / 1000.0f;
  sVisualStep = visualStep;
  sVisualMs = visualNow;
  float t = (visualNow / 1000.0f) * app.speed;
  float dtSec = visualDt;
  if (dtSec < 0.001f) dtSec = 0.001f;
  if (dtSec > 0.1f) dtSec = 0.1f;

  float wind = sinf(t * 0.75f) * 2.4f + sinf(t * 1.7f + 1.1f) * 1.1f;
  int catCount = clampInt((int)app.fish, 0, MAX_CATS);
  int breedMode = clampInt((int)app.plants, 0, 5);
  int density = clampInt((int)app.stars, 20, 100);
  int activePetals = 6 + (density * 28) / 100;
  int catBreed = 0;
  (void)catBreed;

  updateCats(t, dtSec, catCount, breedMode);

  drawSkyAndGround(t);
  drawGround();
  drawTree(t, wind);
  updateAndDrawPetals(t, dtSec, activePetals);
  for (int i = 0; i < catCount && i < MAX_CATS; i += 1) {
    drawCat(cats[i], t);
  }
}
