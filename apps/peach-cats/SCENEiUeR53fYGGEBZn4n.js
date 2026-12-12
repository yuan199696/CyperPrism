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

const SKY_TOP = rgb('#b9d9ef');
const SKY_MID = rgb('#e7eef0');
const SKY_LOW = rgb('#f9e4d9');
const SUN = rgb('#fff0c8');
const HILL_FAR = rgb('#b8cdb0');
const HILL_NEAR = rgb('#8faf83');
const GRASS_DARK = rgb('#587d47');
const GRASS = rgb('#789d59');
const GRASS_LIGHT = rgb('#a7c47a');
const BARK = rgb('#72513d');
const BARK_LIGHT = rgb('#9b7050');
const BARK_DARK = rgb('#4d3529');
const BLOSSOM_WHITE = rgb('#fff4f4');
const BLOSSOM_PINK = rgb('#f9c6d8');
const BLOSSOM_DEEP = rgb('#eb9bbb');
const BLOSSOM_CORE = rgb('#d98aa9');
const FLOWER_CENTER = rgb('#f4d466');
const PETAL = rgb('#f8bbcf');
const PETAL_LIGHT = rgb('#ffe4ec');

const CAT_BREEDS = [
  {
    id: "peach-cats",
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
  { points: [[72, 318], [60, 262], [70, 206], [92, 155]], width: 15, phase: 0.1, depth: 0 },
  { points: [[70, 256], [30, 214], [10, 172]], width: 7, phase: 0.7, depth: 0.55 },
  { points: [[63, 240], [88, 199], [116, 168]], width: 6, phase: 1.2, depth: 0.45 },
  { points: [[73, 208], [119, 176], [144, 130]], width: 6, phase: 1.7, depth: 0.7 },
  { points: [[92, 157], [126, 128], [167, 91], [198, 53]], width: 5, phase: 2.2, depth: 0.85 },
  { points: [[104, 178], [151, 159], [201, 132], [245, 119]], width: 4, phase: 2.8, depth: 0.75 },
  { points: [[167, 92], [211, 78], [252, 55], [292, 43]], width: 4, phase: 3.1, depth: 0.95 },
  { points: [[203, 131], [250, 154], [292, 156]], width: 4, phase: 3.8, depth: 0.75 },
  { points: [[165, 158], [187, 187], [219, 196]], width: 3, phase: 4.3, depth: 0.55 },
  { points: [[115, 202], [97, 174], [82, 139]], width: 3, phase: 4.9, depth: 0.6 },
  { points: [[28, 216], [43, 191], [61, 173]], width: 3, phase: 5.3, depth: 0.55 },
  { points: [[92, 156], [65, 128], [41, 104]], width: 3, phase: 5.9, depth: 0.8 },
  { points: [[128, 129], [152, 103], [180, 81]], width: 2.5, phase: 6.4, depth: 0.85 },
  { points: [[70, 240], [51, 222], [37, 198]], width: 3, phase: 0.4, depth: 0.5 },
  { points: [[92, 157], [78, 131], [61, 107]], width: 2.5, phase: 1.1, depth: 0.78 },
  { points: [[119, 176], [143, 151], [170, 143]], width: 2.5, phase: 1.8, depth: 0.65 },
  { points: [[150, 130], [171, 108], [196, 94]], width: 2.5, phase: 2.4, depth: 0.8 },
  { points: [[201, 132], [227, 123], [254, 109]], width: 2.5, phase: 2.9, depth: 0.72 },
  { points: [[245, 119], [270, 101], [296, 88]], width: 2.2, phase: 3.3, depth: 0.87 },
  { points: [[203, 131], [228, 157], [257, 169]], width: 2.5, phase: 3.9, depth: 0.64 },
  { points: [[167, 91], [190, 74], [213, 61]], width: 2.2, phase: 4.1, depth: 0.9 },
  { points: [[252, 55], [272, 34], [298, 26]], width: 2.2, phase: 4.6, depth: 0.95 },
  { points: [[41, 104], [25, 82], [13, 63]], width: 2, phase: 5.1, depth: 0.88 },
  { points: [[10, 172], [19, 152], [32, 132]], width: 2, phase: 5.6, depth: 0.65 },
  { points: [[219, 196], [240, 202], [264, 207]], width: 2, phase: 6.1, depth: 0.42 },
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
  ctx.ellipse(12, -19, 2.1, 2.4, 0, 0, TAU);
  ctx.ellipse(19, -19, 2.1, 2.4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1b1512';
  ctx.beginPath();
  ctx.ellipse(12.3, -19, 0.75, 2.1, 0, 0, TAU);
  ctx.ellipse(19.3, -19, 0.75, 2.1, 0, 0, TAU);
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

  // 互动时抬起前爪拍打花瓣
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
    ctx.fillStyle = css(PETAL, 0.92);
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.2, 2.4, 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = css(PETAL_LIGHT, 0.8);
    ctx.beginPath();
    ctx.ellipse(-1, -0.8, 2.4, 1.1, 0.3, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export default {
  id: 'peach-cats',
  order: 50,
  type: 'SCENEiUeR53fYGGEBZn4n',
  sceneType: 'custom',
  sceneUid: 'SCENEiUeR53fYGGEBZn4n',
  sceneId: 'peach-cats',
  name: '桃树小猫',
  en: 'Peach Blossom Cats',
  category: "自然",
  boards: ['esp32s3', 'esp32'],
  badge: 'SPRING',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22V9"></path><path d="M12 14 5 8M12 12l7-6M12 17l-5-4"></path><circle cx="12" cy="5" r="2.3"></circle><circle cx="4.5" cy="7.5" r="1.8"></circle><circle cx="19.5" cy="6" r="1.8"></circle><circle cx="7" cy="16" r="1.5"></circle><circle cx="17.5" cy="14.5" r="1.5"></circle></svg>',
  tagline: '春日桃树 · 落花 · 猫咪经过',

  defaults: {
    fps: 20,
    brightness: 100,
    fg: '#F3B6CB',
    accent: '#8FAF69',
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
    { key: 'stars', label: '桃花密度', min: 20, max: 100, step: 5, suffix: '%' },
    { key: 'speed', label: '飘落速度', min: 0.4, max: 2, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    let last = 0;
    let wind = 0;

    const blossomClusters = [];
    BRANCHES.forEach((branch, branchIndex) => {
      if (branch.width >= 8) return;
      for (let segment = 0; segment < branch.points.length - 1; segment += 1) {
        const [x1, y1] = branch.points[segment];
        const [x2, y2] = branch.points[segment + 1];
        const samples = branch.width >= 5 ? 4 : 3;
        for (let s = 0; s < samples; s += 1) {
          const u = (s + 0.55) / (samples + 0.2);
          const seed = branchIndex * 97 + segment * 17 + s * 7;
          blossomClusters.push({
            x: x1 + (x2 - x1) * u + (hash(seed + 1) - 0.5) * 11,
            y: y1 + (y2 - y1) * u + (hash(seed + 2) - 0.5) * 9,
            r: 4.8 + hash(seed + 3) * 3.8,
            phase: hash(seed + 4) * TAU,
            leaf: hash(seed + 5) > 0.3,
          });
        }
      }
    });
    const groundGrass = Array.from({ length: 80 }, (_, i) => ({
      x: hash(i + 300) * W,
      y: 246 + hash(i + 311) * 70,
      h: 2 + hash(i + 320) * 7,
      lean: (hash(i + 331) - 0.5) * 1.2,
    }));
    const groundPetals = Array.from({ length: 28 }, (_, i) => ({
      x: hash(i + 400) * W,
      y: 248 + hash(i + 411) * 70,
      a: hash(i + 421) * TAU,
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
      x: 26 + i * 76 + (hash(i + 600) - 0.5) * 12,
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
      ctx.ellipse(72, 300, 80, 13, -0.06, 0, TAU);
      ctx.fill();

      for (const petal of groundPetals) {
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.a);
        ctx.fillStyle = css(PETAL, 0.7);
        ctx.beginPath();
        ctx.ellipse(0, 0, 2.3, 1.1, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawTree(t) {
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
      for (let k = 0; k < 5; k += 1) {
        ctx.beginPath();
        ctx.moveTo(66 + k * 2, 306);
        ctx.quadraticCurveTo(58 + k * 3, 250, 80 + k * 2, 190);
        ctx.stroke();
      }

      // 花簇沿枝条分布，随风与枝条一起轻微摆动
      for (const cluster of blossomClusters) {
        const swayX = wind * (1 - cluster.y / H) * 1.5 + Math.sin(t * 1.1 + cluster.phase) * 1.1;
        const swayY = Math.sin(t * 0.9 + cluster.phase) * 1.2;
        const cx = cluster.x + swayX;
        const cy = cluster.y + swayY;
        const r = cluster.r;

        if (cluster.leaf) {
          ctx.fillStyle = css(rgb('#8baa67'), 0.85);
          ctx.save();
          ctx.translate(cx + r * 0.8, cy + r * 0.7);
          ctx.rotate(-0.65 + Math.sin(t + cluster.phase) * 0.1);
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.72, r * 0.25, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }

        ctx.fillStyle = css(BLOSSOM_DEEP, 0.24);
        ctx.beginPath();
        ctx.arc(cx + 1, cy + 2, r * 0.9, 0, TAU);
        ctx.fill();
        for (let k = 0; k < 5; k += 1) {
          const a = k * TAU / 5 + cluster.phase * 0.25;
          const px = cx + Math.cos(a) * r * 0.42;
          const py = cy + Math.sin(a) * r * 0.31;
          ctx.fillStyle = k % 2 ? css(BLOSSOM_PINK) : css(BLOSSOM_WHITE);
          ctx.beginPath();
          ctx.ellipse(px, py, r * 0.42, r * 0.27, a, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = css(FLOWER_CENTER, 0.9);
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(1, r * 0.12), 0, TAU);
        ctx.fill();
      }

      // 枝梢上的小花
      for (let i = 0; i < 20; i += 1) {
        const x = 24 + hash(i + 800) * 278;
        const y = 40 + hash(i + 811) * 120;
        const x2 = x + wind * 1.2 + Math.sin(t + i) * 0.8;
        const y2 = y + Math.sin(t * 1.3 + i) * 0.8;
        ctx.fillStyle = css(BLOSSOM_WHITE, 0.7);
        ctx.beginPath();
        ctx.arc(x2, y2, 1.4, 0, TAU);
        ctx.fill();
      }
    }

    function drawPetals(t, dt) {
      const density = clamp(Math.round(Number(p.stars) || 55), 20, 100);
      const active = Math.max(8, Math.round(density * 0.82));
      for (let i = 0; i < petals.length; i += 1) {
        const petal = petals[i];
        if (i >= active) continue;
        if (!petal.active) {
          petal.active = true;
          petal.y = 40 + Math.random() * 120;
        }
        petal.y += petal.vy * dt * 0.55;
        petal.x += (petal.vx + Math.sin(t * 1.8 + petal.phase) * 8) * dt * 0.55;
        if (petal.x < -6) petal.x = W + 6;
        if (petal.x > W + 6) petal.x = -6;
        if (petal.y > 308) {
          petal.y = 30 + Math.random() * 60;
          petal.x = 20 + Math.random() * 280;
        }
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(Math.sin(t * 2 + petal.phase) * 1.1 + petal.phase);
        ctx.fillStyle = css(PETAL, 0.9);
        ctx.beginPath();
        ctx.ellipse(0, 0, petal.size, petal.size * 0.55, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = css(PETAL_LIGHT, 0.9);
        ctx.beginPath();
        ctx.ellipse(-petal.size * 0.25, -petal.size * 0.15, petal.size * 0.42, petal.size * 0.24, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    function updateCats(t, dt) {
      const count = clamp(Math.round(Number(p.fish) || 0), 0, 6);
      const mode = Math.round(Number(p.plants) || 0);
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
  "exportedAt": "2026-12-12T14:05:55.548Z",
  "generator": "CyberPrism manual scene",
  "sceneUid": "SCENEiUeR53fYGGEBZn4n",
  "sceneId": "peach-cats",
  "name": "桃树小猫",
  "categories": [
    "自然",
    "春季"
  ],
  "tags": [
    "春天",
    "桃花",
    "猫咪",
    "狸花猫",
    "橘猫",
    "三花猫",
    "奶牛猫",
    "黑猫",
    "写实"
  ],
  "order": 0,
  "appId": "peach-cats",
  "jsFile": "scenes/SCENEiUeR53fYGGEBZn4n/SCENEiUeR53fYGGEBZn4n.js",
  "cppFile": "scenes/SCENEiUeR53fYGGEBZn4n/SCENEiUeR53fYGGEBZn4n.cpp"
};
/* __CYBERPRISM_SCENE_PACKAGE_END__ */
