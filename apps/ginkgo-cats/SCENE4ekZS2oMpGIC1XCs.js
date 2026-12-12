const W = 320;
const H = 320;
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const rgb = (hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const mix = (a, b, t) => [
  Math.round(a[0] + (b[0] - a[0]) * t),
  Math.round(a[1] + (b[1] - a[1]) * t),
  Math.round(a[2] + (b[2] - a[2]) * t),
];
const css = (c, alpha = 1) => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

const SKY_TOP = rgb('#9fc4df');
const SKY_MID = rgb('#e7e1cf');
const SKY_LOW = rgb('#f3d5a2');
const SUN = rgb('#ffe4a2');
const HILL_FAR = rgb('#b6ad86');
const HILL_NEAR = rgb('#978b60');
const GRASS_DARK = rgb('#66522e');
const GRASS = rgb('#9a7b3f');
const GRASS_LIGHT = rgb('#c9a75a');
const BARK = rgb('#6b4a32');
const BARK_LIGHT = rgb('#9a704b');
const BARK_DARK = rgb('#412c1f');
const GINKGO_LIGHT = rgb('#ffe9a8');
const GINKGO_GOLD = rgb('#f4c64f');
const GINKGO_DEEP = rgb('#d79a2a');
const GINKGO_AMBER = rgb('#c87d1f');
const GINKGO_SHADOW = rgb('#9d641b');
const PETAL = rgb('#f5c44f');
const PETAL_LIGHT = rgb('#ffeba8');
const GINKGO_COLORS = [GINKGO_LIGHT, GINKGO_GOLD, GINKGO_DEEP, GINKGO_AMBER];

const CAT_BREEDS = [
  {
    id: "ginkgo-cats",
    base: rgb('#9b7b5d'),
    belly: rgb('#d8c4aa'),
    stripe: rgb('#5c4432'),
    eye: rgb('#c8d65a'),
    nose: rgb('#d88d8b'),
  },
  {
    id: 'orange',
    base: rgb('#d98a4a'),
    belly: rgb('#f2d5ad'),
    stripe: rgb('#b56632'),
    eye: rgb('#b9d556'),
    nose: rgb('#e0a18e'),
  },
  {
    id: 'calico',
    base: rgb('#f4eee6'),
    belly: rgb('#fffaf3'),
    stripe: rgb('#d99058'),
    eye: rgb('#8eae58'),
    nose: rgb('#e59a9d'),
    patchA: rgb('#d77a36'),
    patchB: rgb('#443b38'),
  },
  {
    id: 'cow',
    base: rgb('#f8f6f0'),
    belly: rgb('#ffffff'),
    stripe: rgb('#2f2b2b'),
    eye: rgb('#a8b85a'),
    nose: rgb('#df9a9a'),
    patchA: rgb('#2d2928'),
    patchB: rgb('#4b4542'),
  },
  {
    id: 'black',
    base: rgb('#343136'),
    belly: rgb('#4a464b'),
    stripe: rgb('#201e22'),
    eye: rgb('#e5ca54'),
    nose: rgb('#b88686'),
  },
];

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

const BRANCHES = [
  // 略微不规则的主干：整体笔直，但保留百年树的自然弯曲
  { points: [[160, 320], [154, 260], [161, 204], [159, 150]], width: 24, phase: 0.1, depth: 0.02 },
  { points: [[159, 184], [156, 140], [161, 98], [158, 62]], width: 13, phase: 0.35, depth: 0.15 },
  // 左侧主枝：长短、起始高度、角度都不同
  { points: [[158, 225], [118, 214], [76, 198], [34, 188]], width: 10, phase: 0.55, depth: 0.42 },
  { points: [[34, 188], [18, 200], [4, 198]], width: 3, phase: 0.9, depth: 0.55 },
  { points: [[157, 205], [118, 178], [82, 150], [44, 134]], width: 9, phase: 1.25, depth: 0.6 },
  { points: [[44, 134], [24, 128], [8, 120]], width: 3, phase: 1.5, depth: 0.7 },
  { points: [[159, 178], [128, 150], [98, 120], [74, 88]], width: 8, phase: 1.9, depth: 0.72 },
  { points: [[74, 88], [52, 80], [32, 74]], width: 3, phase: 2.2, depth: 0.8 },
  { points: [[159, 150], [132, 124], [110, 94], [92, 60]], width: 7, phase: 2.6, depth: 0.8 },
  { points: [[92, 60], [70, 50], [50, 42]], width: 2.8, phase: 2.9, depth: 0.9 },
  { points: [[159, 120], [140, 92], [122, 62], [108, 30]], width: 6, phase: 3.3, depth: 0.9 },
  { points: [[108, 30], [86, 24], [66, 20]], width: 2.5, phase: 3.6, depth: 0.95 },
  // 右侧主枝：比左侧更开展，枝梢有高有低
  { points: [[161, 235], [204, 214], [246, 202], [288, 190]], width: 11, phase: 0.75, depth: 0.4 },
  { points: [[288, 190], [304, 200], [318, 198]], width: 3, phase: 1.1, depth: 0.55 },
  { points: [[160, 210], [202, 188], [244, 170], [284, 156]], width: 9, phase: 1.45, depth: 0.55 },
  { points: [[284, 156], [302, 148], [318, 142]], width: 3, phase: 1.75, depth: 0.7 },
  { points: [[160, 185], [198, 158], [236, 132], [270, 104]], width: 8, phase: 2.1, depth: 0.7 },
  { points: [[270, 104], [292, 96], [312, 88]], width: 3, phase: 2.4, depth: 0.8 },
  { points: [[160, 155], [194, 130], [224, 102], [248, 70]], width: 7, phase: 2.75, depth: 0.82 },
  { points: [[248, 70], [270, 58], [292, 48]], width: 2.8, phase: 3.1, depth: 0.9 },
  { points: [[160, 125], [182, 96], [202, 68], [220, 36]], width: 6, phase: 3.45, depth: 0.9 },
  { points: [[220, 36], [242, 26], [264, 20]], width: 2.5, phase: 3.8, depth: 0.95 },
  // 冠内小枝与填充枝，打破左右对称
  { points: [[158, 195], [140, 182], [120, 170]], width: 4, phase: 1.15, depth: 0.58 },
  { points: [[158, 160], [138, 148], [116, 138]], width: 3.5, phase: 1.7, depth: 0.65 },
  { points: [[98, 120], [78, 116], [60, 104]], width: 2.5, phase: 2.05, depth: 0.78 },
  { points: [[76, 198], [60, 210], [44, 216]], width: 2.5, phase: 2.45, depth: 0.55 },
  { points: [[118, 178], [104, 190], [86, 194]], width: 2.5, phase: 2.85, depth: 0.65 },
  { points: [[128, 150], [114, 156], [96, 154]], width: 2.2, phase: 3.2, depth: 0.72 },
  { points: [[132, 124], [120, 112], [106, 104]], width: 2.2, phase: 3.55, depth: 0.8 },
  { points: [[140, 92], [128, 80], [114, 72]], width: 2, phase: 3.9, depth: 0.88 },
  { points: [[161, 200], [184, 188], [206, 178]], width: 4, phase: 1.35, depth: 0.58 },
  { points: [[161, 168], [184, 154], [206, 144]], width: 3.5, phase: 1.85, depth: 0.66 },
  { points: [[236, 132], [258, 124], [280, 114]], width: 2.5, phase: 2.35, depth: 0.76 },
  { points: [[246, 202], [264, 214], [282, 218]], width: 2.5, phase: 2.65, depth: 0.55 },
  { points: [[202, 188], [218, 198], [238, 204]], width: 2.5, phase: 2.95, depth: 0.62 },
  { points: [[198, 158], [214, 166], [236, 166]], width: 2.2, phase: 3.35, depth: 0.7 },
  { points: [[194, 130], [208, 118], [226, 110]], width: 2.2, phase: 3.7, depth: 0.8 },
  { points: [[182, 96], [196, 84], [212, 76]], width: 2, phase: 4.0, depth: 0.88 },
  { points: [[160, 108], [176, 76], [190, 48]], width: 4, phase: 4.2, depth: 0.9 },
  { points: [[159, 102], [146, 72], [136, 44]], width: 4, phase: 4.4, depth: 0.9 },
  { points: [[159, 90], [158, 56], [161, 22]], width: 5, phase: 4.6, depth: 0.95 },
];


function windAt(t, phase = 0) {
  return (Math.sin(t * 0.75 + phase) * 2.4 + Math.sin(t * 1.7 + phase * 1.6) * 1.1);
}

function branchPoint(point, t, phase, depth, wind) {
  const [x, y] = point;
  const upper = clamp(1 - y / H, 0, 1);
  const ox = wind * (0.7 + depth * 2.8) * upper + Math.sin(t * 1.1 + phase + y * 0.02) * depth * 2.2;
  const oy = Math.sin(t * 0.9 + phase + x * 0.02) * depth * 1.6;
  return [x + ox, y + oy];
}

function drawGinkgoLeafShape(ctx, r, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  // 左半扇
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-r * 0.46, -r * 0.34, -r * 0.9, -r * 0.62);
  ctx.quadraticCurveTo(-r * 0.58, -r * 1.02, -r * 0.08, -r * 0.8);
  ctx.closePath();
  ctx.fill();
  // 右半扇，顶部自然形成银杏缺口
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(r * 0.46, -r * 0.34, r * 0.9, -r * 0.62);
  ctx.quadraticCurveTo(r * 0.58, -r * 1.02, r * 0.08, -r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = alpha * 0.62;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.45, r * 0.06);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -r * 0.78);
  ctx.moveTo(0, 0);
  ctx.lineTo(-r * 0.45, -r * 0.58);
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.45, -r * 0.58);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCat(ctx, cat, t) {
  const breed = CAT_BREEDS[cat.breed] || CAT_BREEDS[0];
  const walking = cat.interact <= 0;
  const bob = walking ? Math.sin(t * 5.2 + cat.phase) * 0.9 : Math.sin(t * 2 + cat.phase) * 0.5;
  const tailSway = Math.sin(t * 2.1 + cat.phase) * (walking ? 4 : 7);

  ctx.save();
  ctx.translate(cat.x, cat.y + bob);
  ctx.scale(cat.dir * cat.scale, cat.scale);

  ctx.fillStyle = css(GRASS_DARK, 0.25);
  ctx.beginPath();
  ctx.ellipse(-2, 4, 22, 4, 0, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = css(breed.base);
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, -11);
  ctx.quadraticCurveTo(-24, -19 + tailSway * 0.35, -28, -28 + tailSway);
  ctx.stroke();
  ctx.strokeStyle = css(breed.stripe, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-15, -12);
  ctx.quadraticCurveTo(-24, -20 + tailSway * 0.35, -28, -28 + tailSway);
  ctx.stroke();

  const legPhase = walking ? Math.sin(t * 7 + cat.phase) * 3 : 0;
  ctx.strokeStyle = css(breed.base);
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (const [lx, ldir] of [[-9, -1], [-2, 1], [7, -1], [12, 1]]) {
    const swing = walking ? legPhase * ldir : 0;
    ctx.beginPath();
    ctx.moveTo(lx, -2);
    ctx.lineTo(lx + swing, 2);
    ctx.stroke();
  }

  const body = ctx.createLinearGradient(0, -19, 0, 0);
  body.addColorStop(0, css(breed.base));
  body.addColorStop(1, css(breed.belly));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(-2, -10, 15, 9, -0.05, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-2, -10, 15, 9, -0.05, 0, TAU);
  ctx.clip();
  if (breed.id === 'tabby' || breed.id === 'orange') {
    ctx.strokeStyle = css(breed.stripe, 0.72);
    ctx.lineWidth = 2.2;
    for (let k = 0; k < 4; k += 1) {
      ctx.beginPath();
      ctx.moveTo(-12 + k * 6, -20);
      ctx.quadraticCurveTo(-10 + k * 6, -10, -12 + k * 6, -1);
      ctx.stroke();
    }
  } else if (breed.id === 'calico' || breed.id === 'cow') {
    ctx.fillStyle = css(breed.patchA, 0.86);
    ctx.beginPath();
    ctx.ellipse(-9, -12, 7, 5, -0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(breed.patchB, 0.82);
    ctx.beginPath();
    ctx.ellipse(6, -7, 5, 4, 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // 头部
  ctx.fillStyle = css(breed.base);
  ctx.beginPath();
  ctx.ellipse(15, -18 + (cat.interact > 0 ? -2 : 0), 9.5, 8.6, 0.04, 0, TAU);
  ctx.fill();

  // 耳朵
  for (const [ex, ey, turn] of [[10, -26, -1], [20, -26, 1]]) {
    ctx.fillStyle = css(breed.base);
    ctx.beginPath();
    ctx.moveTo(ex, ey + 5);
    ctx.lineTo(ex + turn * 1.2, ey - 4);
    ctx.lineTo(ex + turn * 5, ey + 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = css(rgb('#e59a9f'), 0.65);
    ctx.beginPath();
    ctx.moveTo(ex + turn * 1, ey + 3);
    ctx.lineTo(ex + turn * 1.2, ey - 2);
    ctx.lineTo(ex + turn * 3.4, ey + 1.8);
    ctx.closePath();
    ctx.fill();
  }

  if (breed.id === 'calico' || breed.id === 'cow') {
    ctx.fillStyle = css(breed.patchA, 0.88);
    ctx.beginPath();
    ctx.ellipse(11, -23, 5, 4, -0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(breed.patchB, 0.72);
    ctx.beginPath();
    ctx.ellipse(20, -18, 3.5, 3, 0.3, 0, TAU);
    ctx.fill();
  }

  // 眼睛
  ctx.fillStyle = css(breed.eye);
  ctx.beginPath();
  ctx.ellipse(12, -19, 1.8, 2.1, 0, 0, TAU);
  ctx.ellipse(19, -19, 1.8, 2.1, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b1512';
  ctx.beginPath();
  ctx.ellipse(12.3, -19, 0.65, 1.8, 0, 0, TAU);
  ctx.ellipse(19.3, -19, 0.65, 1.8, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = css(breed.nose);
  ctx.beginPath();
  ctx.moveTo(15.6, -15.2);
  ctx.lineTo(17, -13.6);
  ctx.lineTo(14.2, -13.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = css(breed.stripe, 0.5);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(15.5, -13.2);
  ctx.quadraticCurveTo(13.5, -10.5, 11.5, -11.2);
  ctx.moveTo(15.8, -13.2);
  ctx.quadraticCurveTo(17.8, -10.5, 19.8, -11.2);
  ctx.stroke();

  // 胡须
  ctx.strokeStyle = css(rgb('#ffffff'), 0.65);
  ctx.lineWidth = 0.55;
  for (let k = -1; k <= 1; k += 1) {
    ctx.beginPath();
    ctx.moveTo(20, -15 + k * 1.2);
    ctx.lineTo(29, -17 + k * 3.2);
    ctx.stroke();
  }

  // 互动时抬起前爪扑金叶
  if (cat.interact > 0) {
    ctx.strokeStyle = css(breed.base);
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, -5);
    ctx.quadraticCurveTo(18, -12, 22, -24);
    ctx.stroke();
    ctx.fillStyle = css(breed.belly);
    ctx.beginPath();
    ctx.ellipse(22, -25, 2.8, 2.2, 0.4, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(24, -27);
    ctx.rotate(Math.sin(t * 6) * 0.5);
    drawGinkgoLeafShape(ctx, 5, css(GINKGO_GOLD), 0.96);
    ctx.restore();
  }

  ctx.restore();
}

export default {
  id: 'ginkgo-cats',
  order: 50,
  type: 'SCENE4ekZS2oMpGIC1XCs',
  sceneType: 'custom',
  sceneUid: 'SCENE4ekZS2oMpGIC1XCs',
  sceneId: 'ginkgo-cats',
  name: '银杏小猫',
  en: 'Ginkgo & Cats',
  category: "自然",
  boards: ['esp32s3', 'esp32'],
  badge: 'AUTUMN',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22c-4-4-8-7-8-11 0-3 3.2-5 8-5s8 2 8 5c0 4-4 7-8 11Z"></path><path d="M12 22v-9M12 13 7.5 9.5M12 13l4.5-3.5"></path></svg>',
  tagline: '百年银杏 · 金叶满地 · 猫咪经过',

  defaults: {
    fps: 20,
    brightness: 100,
    fg: '#F1C34F',
    accent: '#8E7444',
    bg: '#000000',
    fish: 3,
    plants: 0,
    stars: 55,
    speed: 1,
  },

  controls: [
    { key: 'fish', label: '小猫数量', min: 0, max: 6, step: 1, suffix: ' 只' },
    {
      key: 'plants',
      label: '猫咪品种',
      type: 'select',
      options: [
        { value: 0, label: '随机混养' },
        { value: 1, label: '狸花猫' },
        { value: 2, label: '橘猫' },
        { value: 3, label: '三花猫' },
        { value: 4, label: '奶牛猫' },
        { value: 5, label: '黑猫' },
      ],
    },
    { key: 'stars', label: '银杏叶密度', min: 20, max: 100, step: 5, suffix: '%' },
    { key: 'speed', label: '飘落速度', min: 0.4, max: 2, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    let last = 0;
    let wind = 0;

    const blossomClusters = [];
    BRANCHES.forEach((branch, branchIndex) => {
      if (branch.width >= 8) return;
      const tip = branch.points[branch.points.length - 1];
      blossomClusters.push({
        x: tip[0] + (hash(branchIndex + 900) - 0.5) * 5,
        y: tip[1] + (hash(branchIndex + 911) - 0.5) * 5,
        r: 5.5 + hash(branchIndex + 922) * 3,
        phase: hash(branchIndex + 933) * TAU,
        leaf: true,
      });
      for (let segment = 0; segment < branch.points.length - 1; segment += 1) {
        const [x1, y1] = branch.points[segment];
        const [x2, y2] = branch.points[segment + 1];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = Math.hypot(dx, dy) || 1;
        const nx = -dy / length;
        const ny = dx / length;
        const samples = Math.max(3, Math.min(12, Math.round(length / 7)));
        for (let s = 0; s < samples; s += 1) {
          const u = (s + 0.5) / samples;
          const seed = branchIndex * 97 + segment * 17 + s * 7;
          const spread = (hash(seed + 6) - 0.5) * (8 + branch.width * 1.8);
          const baseX = x1 + dx * u;
          const baseY = y1 + dy * u;
          blossomClusters.push({
            x: baseX + nx * spread + (hash(seed + 1) - 0.5) * 5,
            y: baseY + ny * spread + (hash(seed + 2) - 0.5) * 5,
            r: 6 + hash(seed + 3) * 4.2,
            phase: hash(seed + 4) * TAU,
            leaf: hash(seed + 5) > 0.3,
          });
          // 同一位置另一侧再补一簇，填补树冠内部空隙
          if (hash(seed + 7) > 0.28) {
            blossomClusters.push({
              x: baseX - nx * spread + (hash(seed + 8) - 0.5) * 6,
              y: baseY - ny * spread + (hash(seed + 9) - 0.5) * 6,
              r: 5.2 + hash(seed + 10) * 4,
              phase: hash(seed + 11) * TAU,
              leaf: true,
            });
          }
        }
      }
    });
    const groundGrass = Array.from({ length: 80 }, (_, i) => ({
      x: hash(i + 300) * W,
      y: 246 + hash(i + 311) * 70,
      h: 2 + hash(i + 320) * 7,
      lean: (hash(i + 331) - 0.5) * 1.2,
    }));
    const groundLeaves = Array.from({ length: 220 }, (_, i) => ({
      x: hash(i + 400) * W,
      y: 236 + hash(i + 411) * 82,
      a: (hash(i + 421) - 0.5) * 1.3,
      size: 2.2 + hash(i + 431) * 3.2,
      color: GINKGO_COLORS[Math.floor(hash(i + 441) * GINKGO_COLORS.length)],
    }));
    const canopyLeaves = Array.from({ length: 320 }, (_, i) => {
      const angle = hash(i + 700) * TAU;
      const radius = Math.sqrt(hash(i + 711));
      return {
        x: 160 + Math.cos(angle) * radius * 158,
        y: 104 + Math.sin(angle) * radius * 86,
        r: 5.8 + hash(i + 722) * 6.5,
        phase: hash(i + 733) * TAU,
        color: GINKGO_COLORS[Math.floor(hash(i + 744) * GINKGO_COLORS.length)],
      };
    });
    const leafPiles = Array.from({ length: 16 }, (_, i) => ({
      x: 18 + hash(i + 760) * 286,
      y: 250 + hash(i + 771) * 62,
      rx: 5 + hash(i + 782) * 10,
      ry: 2 + hash(i + 793) * 4,
    }));
    const petals = Array.from({ length: 100 }, (_, i) => ({
      x: hash(i + 500) * W,
      y: 50 + hash(i + 511) * 220,
      vx: (hash(i + 522) - 0.5) * 13,
      vy: 8 + hash(i + 533) * 12,
      phase: hash(i + 544) * TAU,
      size: 2 + hash(i + 555) * 2.2,
      active: hash(i + 566) > 0.15,
    }));
    const cats = Array.from({ length: 6 }, (_, i) => ({
      x: 30 + i * 96 + (hash(i + 600) - 0.5) * 12,
      y: 288 + hash(i + 611) * 14,
      dir: hash(i + 622) > 0.5 ? 1 : -1,
      speed: 12 + hash(i + 633) * 10,
      phase: hash(i + 644) * TAU,
      breed: Math.floor(hash(i + 655) * CAT_BREEDS.length),
      scale: 0.92 + hash(i + 666) * 0.15,
      interact: 0,
      nextInteract: 1.4 + hash(i + 677) * 4.5,
    }));

    function resetCat(cat) {
      cat.x = cat.dir > 0 ? -50 : W + 50;
      cat.y = 286 + hash(cat.x * 0.1 + cat.phase) * 16;
      cat.dir = Math.random() > 0.5 ? 1 : -1;
      cat.speed = 12 + Math.random() * 10;
      const mode = Math.round(Number(p.plants) || 0);
      cat.breed = mode >= 1 && mode <= 5 ? mode - 1 : Math.floor(Math.random() * CAT_BREEDS.length);
      cat.interact = 0;
      cat.nextInteract = 2 + Math.random() * 5;
    }

    function drawSkyAndGround(t) {
      const sky = ctx.createLinearGradient(0, 0, 0, 205);
      sky.addColorStop(0, css(SKY_TOP));
      sky.addColorStop(0.58, css(SKY_MID));
      sky.addColorStop(1, css(SKY_LOW));
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, 210);

      const sun = ctx.createRadialGradient(238, 55, 2, 238, 55, 45);
      sun.addColorStop(0, css(SUN, 0.85));
      sun.addColorStop(0.45, css(SUN, 0.22));
      sun.addColorStop(1, css(SUN, 0));
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(238, 55, 45, 0, TAU);
      ctx.fill();

      ctx.fillStyle = css(HILL_FAR, 0.42);
      ctx.beginPath();
      ctx.moveTo(0, 195);
      ctx.quadraticCurveTo(60, 170, 128, 188);
      ctx.quadraticCurveTo(220, 158, 320, 190);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = css(HILL_NEAR, 0.48);
      ctx.beginPath();
      ctx.moveTo(0, 210);
      ctx.quadraticCurveTo(78, 190, 160, 205);
      ctx.quadraticCurveTo(246, 190, 320, 207);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();

      const grass = ctx.createLinearGradient(0, 212, 0, H);
      grass.addColorStop(0, css(GRASS_LIGHT));
      grass.addColorStop(0.55, css(GRASS));
      grass.addColorStop(1, css(GRASS_DARK));
      ctx.fillStyle = grass;
      ctx.fillRect(0, 210, W, H - 210);

      ctx.strokeStyle = css(GRASS_LIGHT, 0.28);
      for (const blade of groundGrass) {
        ctx.beginPath();
        ctx.moveTo(blade.x, blade.y);
        ctx.quadraticCurveTo(
          blade.x + blade.lean * 2,
          blade.y - blade.h * 0.55,
          blade.x + blade.lean * 4,
          blade.y - blade.h,
        );
        ctx.stroke();
      }

      ctx.fillStyle = css(GRASS_DARK, 0.2);
      ctx.beginPath();
      ctx.ellipse(160, 302, 132, 14, 0, 0, TAU);
      ctx.fill();

      // 满地银杏落叶：先铺一层暖色叶毯，再散落扇形金叶
      for (const pile of leafPiles) {
        ctx.fillStyle = css(GINKGO_AMBER, 0.22);
        ctx.beginPath();
        ctx.ellipse(pile.x, pile.y, pile.rx, pile.ry, 0, 0, TAU);
        ctx.fill();
      }
      for (const leaf of groundLeaves) {
        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.a);
        drawGinkgoLeafShape(ctx, leaf.size, css(leaf.color), 0.8);
        ctx.restore();
      }

      // 树根附近的金色落叶堆
      for (let i = 0; i < 32; i += 1) {
        const x = 96 + hash(i + 950) * 130;
        const y = 286 + hash(i + 961) * 28;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((hash(i + 971) - 0.5) * 1.8);
        drawGinkgoLeafShape(ctx, 2.2 + hash(i + 981) * 2, css(GINKGO_DEEP), 0.72);
        ctx.restore();
      }
    }

    function drawTree(t) {
      // 秋日金色树冠的柔光
      const canopyGlow = ctx.createRadialGradient(160, 100, 12, 160, 100, 162);
      canopyGlow.addColorStop(0, css(GINKGO_GOLD, 0.22));
      canopyGlow.addColorStop(0.55, css(GINKGO_GOLD, 0.1));
      canopyGlow.addColorStop(1, css(GINKGO_GOLD, 0));
      ctx.fillStyle = canopyGlow;
      ctx.fillRect(0, 0, W, 210);

      // 百年银杏的树根与落叶堆
      ctx.fillStyle = css(BARK_DARK, 0.9);
      ctx.beginPath();
      ctx.ellipse(160, 311, 30, 10, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = css(BARK_DARK);
      ctx.lineCap = 'round';
      for (const [w, ex, ey] of [[8, 132, 321], [7, 188, 321], [5, 118, 314], [5, 202, 314]]) {
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(160, 304);
        ctx.quadraticCurveTo(155, 314, ex, ey);
        ctx.stroke();
      }
      ctx.strokeStyle = css(BARK, 0.55);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(154, 306);
      ctx.quadraticCurveTo(168, 298, 191, 296);
      ctx.stroke();

      // 树冠后层金叶，让百年银杏的冠幅更饱满
      for (const leaf of canopyLeaves) {
        const swayX = wind * (1 - leaf.y / H) * 2.1 + Math.sin(t * 1.05 + leaf.phase) * 1.2;
        const swayY = Math.sin(t * 0.8 + leaf.phase) * 1.3;
        ctx.save();
        ctx.translate(leaf.x + swayX, leaf.y + swayY);
        ctx.rotate(Math.sin(t * 0.9 + leaf.phase) * 0.3 + (leaf.phase - 3) * 0.15);
        drawGinkgoLeafShape(ctx, leaf.r, css(leaf.color), 0.72);
        ctx.restore();
      }

      // 枝干：从树干到枝梢逐级变细，风越大枝梢偏移越明显
      for (const branch of BRANCHES) {
        const points = branch.points.map((point) => branchPoint(point, t, branch.phase, branch.depth, wind));
        ctx.strokeStyle = css(BARK_DARK);
        ctx.lineWidth = branch.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i += 1) {
          const prev = points[i - 1];
          const cur = points[i];
          ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) / 2, (prev[1] + cur[1]) / 2);
        }
        const last = points[points.length - 1];
        ctx.lineTo(last[0], last[1]);
        ctx.stroke();

        if (branch.width > 4) {
          ctx.strokeStyle = css(BARK, 0.8);
          ctx.lineWidth = branch.width * 0.55;
          ctx.beginPath();
          ctx.moveTo(points[0][0] - 2, points[0][1]);
          for (let i = 1; i < points.length; i += 1) {
            const prev = points[i - 1];
            const cur = points[i];
            ctx.quadraticCurveTo(prev[0] - 1, prev[1] - 1, (prev[0] + cur[0]) / 2 - 1, (prev[1] + cur[1]) / 2 - 1);
          }
          ctx.stroke();
        }
      }

      // 树干纹理
      ctx.strokeStyle = css(BARK_LIGHT, 0.36);
      ctx.lineWidth = 1;
      for (let k = 0; k < 6; k += 1) {
        ctx.beginPath();
        ctx.moveTo(150 + k * 3, 306);
        ctx.quadraticCurveTo(145 + k * 4, 246, 158 + k * 3, 180);
        ctx.stroke();
      }

      // 金色银杏叶簇沿枝条分布，风起时与枝条一起轻摆
      for (const cluster of blossomClusters) {
        const swayX = wind * (1 - cluster.y / H) * 1.5 + Math.sin(t * 1.1 + cluster.phase) * 1.1;
        const swayY = Math.sin(t * 0.9 + cluster.phase) * 1.2;
        const cx = cluster.x + swayX;
        const cy = cluster.y + swayY;
        const r = cluster.r;

        ctx.fillStyle = css(GINKGO_SHADOW, 0.2);
        ctx.beginPath();
        ctx.arc(cx + 1, cy + 2, r * 1.3, 0, TAU);
        ctx.fill();
        ctx.fillStyle = css(GINKGO_GOLD, 0.16);
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.05, 0, TAU);
        ctx.fill();

        for (let k = 0; k < 6; k += 1) {
          const a = cluster.phase + k * TAU / 6 + Math.sin(t * 1.4 + k) * 0.08;
          const px = cx + Math.cos(a) * r * 0.52;
          const py = cy + Math.sin(a) * r * 0.4;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(a * 0.75 + Math.sin(t + k) * 0.12);
          drawGinkgoLeafShape(ctx, r * (1.02 + hash(k + cluster.x) * 0.2), css(GINKGO_COLORS[(k + Math.round(cluster.x)) % GINKGO_COLORS.length]), 0.94);
          ctx.restore();
        }
      }
    }

    function drawPetals(t, dt) {
      const density = clamp(Math.round(Number(p.stars) || 55), 20, 100);
      const active = Math.max(4, Math.round(density * 0.32));
      for (let i = 0; i < petals.length; i += 1) {
        const petal = petals[i];
        if (i >= active) continue;
        if (!petal.active) {
          petal.active = true;
          petal.y = 40 + Math.random() * 120;
        }
        petal.y += petal.vy * dt * 0.42;
        petal.x += (petal.vx + Math.sin(t * 1.6 + petal.phase) * 10) * dt * 0.52;
        if (petal.x < -8) petal.x = W + 8;
        if (petal.x > W + 8) petal.x = -8;
        if (petal.y > 310) {
          petal.y = 24 + Math.random() * 80;
          petal.x = 16 + Math.random() * 288;
        }
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(Math.sin(t * 1.8 + petal.phase) * 1.25 + petal.phase);
        drawGinkgoLeafShape(
          ctx,
          petal.size * 1.55,
          css(GINKGO_COLORS[i % GINKGO_COLORS.length]),
          0.95,
        );
        ctx.restore();
      }
    }

    function updateCats(t, dt) {
      const count = clamp(Math.round(Number(p.fish) || 0), 0, 6);
      const mode = Math.round(Number(p.plants) || 0);
      if (count !== updateCats.lastCount) {
        updateCats.lastCount = count;
        for (let i = 0; i < count; i += 1) {
          cats[i].x = 30 + ((i + 0.5) * (W - 60)) / Math.max(1, count);
          cats[i].dir = i < count / 2 ? -1 : 1;
          cats[i].nextInteract = 1.2 + i * 1.3;
        }
      }
      for (let i = 0; i < 6; i += 1) {
        const cat = cats[i];
        if (i >= count) continue;
        if (mode >= 1 && mode <= 5) cat.breed = mode - 1;
        if (cat.interact > 0) {
          cat.interact = Math.max(0, cat.interact - dt);
        } else {
          cat.x += cat.dir * cat.speed * dt;
          if (cat.x > W + 58 || cat.x < -58) resetCat(cat);
          cat.nextInteract -= dt;
          if (cat.nextInteract <= 0) {
            cat.interact = 1.4;
            cat.nextInteract = 3 + Math.random() * 5;
          }
        }
      }
    }

    function drawCats(t) {
      const count = clamp(Math.round(Number(p.fish) || 0), 0, 6);
      for (let i = 0; i < count; i += 1) drawCat(ctx, cats[i], t);
    }

    function draw(frameNow, frameDt) {
      const now = Number.isFinite(frameNow) ? frameNow : performance.now();
      const dt = Number.isFinite(frameDt) && frameDt > 0
        ? Math.min(0.05, frameDt / 1000)
        : last
          ? Math.min(0.05, (now - last) / 1000)
          : 0.016;
      last = now;
      const speed = clamp(Number(p.speed) || 1, 0.4, 2);
      const t = (now / 1000) * speed;
      wind = windAt(t);

      ctx.clearRect(0, 0, W, H);
      drawSkyAndGround(t);
      drawTree(t);
      drawPetals(t, dt);
      updateCats(t, dt);
      drawCats(t);
    }

    draw();
    return {
      draw,
      setParams(next) { p = { ...p, ...next }; },
    };
  },
};

/* __CYBERPRISM_SCENE_PACKAGE_BEGIN__ */
export const CYBERPRISM_SCENE_PACKAGE = {
  "format": "CyberPrism Scene Package",
  "version": 1,
  "exportedAt": "2026-12-12T14:28:09.071Z",
  "generator": "CyberPrism manual scene",
  "sceneUid": "SCENE4ekZS2oMpGIC1XCs",
  "sceneId": "ginkgo-cats",
  "name": "银杏小猫",
  "categories": [
    "自然",
    "秋季"
  ],
  "tags": [
    "秋天",
    "银杏",
    "金色落叶",
    "猫咪",
    "狸花猫",
    "橘猫",
    "三花猫",
    "奶牛猫",
    "黑猫",
    "写实"
  ],
  "order": 0,
  "appId": "ginkgo-cats",
  "jsFile": "scenes/SCENE4ekZS2oMpGIC1XCs/SCENE4ekZS2oMpGIC1XCs.js",
  "cppFile": "scenes/SCENE4ekZS2oMpGIC1XCs/SCENE4ekZS2oMpGIC1XCs.cpp"
};
/* __CYBERPRISM_SCENE_PACKAGE_END__ */
