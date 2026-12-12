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

const SKY_TOP = rgb('#4b9bd8');
const SKY_MID = rgb('#8fd2ee');
const SKY_HORIZON = rgb('#f5d09a');
const SUN = rgb('#fff4c8');
const SEA_FAR = rgb('#1a7f9f');
const SEA_MID = rgb('#47b8bd');
const SEA_NEAR = rgb('#8de3d3');
const FOAM = rgb('#f6fbf1');
const WET_SAND = rgb('#a78a67');
const WET_LIGHT = rgb('#c7a97c');
const DRY_SAND = rgb('#dfbb86');
const DRY_LIGHT = rgb('#f0d39c');
const CRAB_BODY = rgb('#d95f35');
const CRAB_LIGHT = rgb('#f59b62');
const CRAB_DARK = rgb('#9b3f27');
const SHELL_CREAM = rgb('#ffe9c5');
const SHELL_PINK = rgb('#f2b2a6');
const SHELL_PEACH = rgb('#f7c99d');
const SHELL_BROWN = rgb('#bd8965');
const SHADOW = rgb('#7f654c');

const SHELL_TYPE_COUNT = 3;
const CRAB_MAX = 10;
const SHELL_MAX = 8;
const WAVE_PERIOD = 11.5;
const WASH_TIME = 2.8;

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function makeCrabs() {
  return Array.from({ length: CRAB_MAX }, (_, i) => ({
    x: 34 + hash(i + 1.3) * 252,
    y: 248 + hash(i + 7.1) * 54,
    dir: hash(i + 13.7) > 0.5 ? 1 : -1,
    size: 6.4 + hash(i + 29.1) * 3.0,
    speed: 7 + hash(i + 31.9) * 8,
    phase: hash(i + 41.3) * TAU,
  }));
}

function makeShells() {
  return Array.from({ length: SHELL_MAX }, (_, i) => ({
    x: 24 + ((i + 0.5) / SHELL_MAX) * 272 + (hash(i + 101.3) - 0.5) * 18,
    y: 225 + hash(i + 107.1) * 76,
    type: Math.floor(hash(i + 113.7) * SHELL_TYPE_COUNT) % SHELL_TYPE_COUNT,
    size: 7.2 + hash(i + 127.9) * 4.2,
    angle: (hash(i + 131.9) - 0.5) * 1.1,
  }));
}

function makeSpecks() {
  return Array.from({ length: 110 }, (_, i) => ({
    x: hash(i + 211.3) * W,
    y: 216 + hash(i + 223.7) * 104,
    r: hash(i + 233.1) > 0.78 ? 1 : 0,
    light: hash(i + 239.3) > 0.5,
  }));
}

function drawShell(ctx, shell) {
  const { x, y, type, size, angle } = shell;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = css(SHADOW, 0.22);
  ctx.beginPath();
  ctx.ellipse(0, size * 0.9, size * 1.1, size * 0.38, 0, 0, TAU);
  ctx.fill();

  if (type === 0) {
    // 扇贝
    const grad = ctx.createLinearGradient(-size, -size, size, size);
    grad.addColorStop(0, css(SHELL_CREAM));
    grad.addColorStop(0.55, css(SHELL_PEACH));
    grad.addColorStop(1, css(SHELL_BROWN));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.82);
    ctx.bezierCurveTo(-size * 1.45, size * 0.15, -size * 1.15, -size * 0.95, 0, -size * 0.86);
    ctx.bezierCurveTo(size * 1.15, -size * 0.95, size * 1.45, size * 0.15, 0, size * 0.82);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(SHELL_BROWN, 0.58);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = css(SHELL_BROWN, 0.7);
    ctx.lineWidth = 0.8;
    for (let k = -4; k <= 4; k += 1) {
      ctx.beginPath();
      ctx.moveTo(0, size * 0.7);
      ctx.lineTo(k * size * 0.3, -size * 0.72);
      ctx.stroke();
    }
    ctx.fillStyle = css(SHELL_CREAM, 0.8);
    ctx.beginPath();
    ctx.ellipse(0, size * 0.63, size * 0.28, size * 0.16, 0, 0, TAU);
    ctx.fill();
  } else if (type === 1) {
    // 海螺 / 锥螺
    const grad = ctx.createLinearGradient(-size, -size, size, size);
    grad.addColorStop(0, css(SHELL_PINK));
    grad.addColorStop(0.65, css(SHELL_CREAM));
    grad.addColorStop(1, css(SHELL_BROWN));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -size * 1.08);
    ctx.bezierCurveTo(-size * 0.58, -size * 0.4, -size * 0.72, size * 0.55, 0, size * 0.82);
    ctx.bezierCurveTo(size * 0.72, size * 0.55, size * 0.58, -size * 0.4, 0, -size * 1.08);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = css(SHELL_BROWN, 0.6);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = css(SHELL_BROWN, 0.8);
    ctx.lineWidth = 0.8;
    for (let k = 0; k < 4; k += 1) {
      const yy = -size * 0.58 + k * size * 0.35;
      ctx.beginPath();
      ctx.arc(0, yy, size * (0.3 + k * 0.12), 0.25, Math.PI - 0.25);
      ctx.stroke();
    }
    ctx.fillStyle = css(SHELL_CREAM, 0.8);
    ctx.beginPath();
    ctx.ellipse(0, size * 0.61, size * 0.3, size * 0.18, 0, 0, TAU);
    ctx.fill();
  } else {
    // 螺旋贝壳
    const grad = ctx.createRadialGradient(-size * 0.35, -size * 0.4, 1, 0, 0, size * 1.25);
    grad.addColorStop(0, css(SHELL_CREAM));
    grad.addColorStop(0.65, css(SHELL_PEACH));
    grad.addColorStop(1, css(SHELL_PINK));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 1.05, size * 0.82, 0.15, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = css(SHELL_BROWN, 0.62);
    ctx.lineWidth = 0.9;
    for (let k = 1; k <= 4; k += 1) {
      ctx.beginPath();
      ctx.arc(-size * 0.08, size * 0.02, size * (0.15 + k * 0.17), TAU * 0.18, TAU * 0.98);
      ctx.stroke();
    }
    ctx.fillStyle = css(SHELL_CREAM, 0.7);
    ctx.beginPath();
    ctx.arc(size * 0.63, -size * 0.45, size * 0.13, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawCrab(ctx, crab, t, boost) {
  const bob = Math.sin(t * 1.8 + crab.phase) * 1.1;
  const x = crab.x;
  const y = crab.y + bob;
  const s = crab.size;
  const dir = crab.dir;
  const legPhase = Math.sin(t * 10 + crab.phase) * 1.6;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);

  ctx.fillStyle = css(SHADOW, 0.28);
  ctx.beginPath();
  ctx.ellipse(0, s * 0.95, s * 1.2, s * 0.4, 0, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = css(CRAB_DARK);
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 4; k += 1) {
      const yy = -s * 0.25 + k * s * 0.24;
      const bend = legPhase * (k % 2 ? -1 : 1) * 0.8;
      ctx.beginPath();
      ctx.moveTo(side * s * 0.55, yy);
      ctx.lineTo(side * (s * 1.12 + k * 0.5), yy + s * 0.32 + bend);
      ctx.lineTo(side * (s * 1.42 + k * 0.3), yy + s * 0.55 - bend * 0.6);
      ctx.stroke();
    }
  }

  // 前方两只蟹钳
  ctx.fillStyle = css(CRAB_BODY);
  ctx.strokeStyle = css(CRAB_DARK, 0.8);
  ctx.lineWidth = 0.8;
  for (let side = -1; side <= 1; side += 2) {
    ctx.beginPath();
    ctx.ellipse(s * 0.92, -s * 0.3 + side * s * 0.12, s * 0.35, s * 0.2, side * 0.4, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s * 0.95, -s * 0.24);
    ctx.lineTo(s * 1.3, -s * 0.38);
    ctx.stroke();
  }

  const bodyGrad = ctx.createRadialGradient(-s * 0.25, -s * 0.28, 0.5, 0, 0, s * 1.1);
  bodyGrad.addColorStop(0, css(CRAB_LIGHT));
  bodyGrad.addColorStop(0.58, css(CRAB_BODY));
  bodyGrad.addColorStop(1, css(CRAB_DARK));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 0.68, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = css(CRAB_DARK, 0.85);
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.fillStyle = css(CRAB_LIGHT, 0.65);
  ctx.beginPath();
  ctx.ellipse(-s * 0.2, -s * 0.18, s * 0.46, s * 0.22, -0.2, 0, TAU);
  ctx.fill();

  // 眼睛
  for (let side = -1; side <= 1; side += 2) {
    ctx.strokeStyle = css(CRAB_DARK);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(side * s * 0.28, -s * 0.55);
    ctx.lineTo(side * s * 0.32, -s * 0.84);
    ctx.stroke();
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.arc(side * s * 0.32, -s * 0.87, s * 0.13, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#20160f';
    ctx.beginPath();
    ctx.arc(side * s * 0.32, -s * 0.87, s * 0.065, 0, TAU);
    ctx.fill();
  }

  // 小嘴
  ctx.strokeStyle = css(CRAB_DARK, 0.8);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-s * 0.18, s * 0.16);
  ctx.quadraticCurveTo(0, s * 0.24, s * 0.16, s * 0.12);
  ctx.stroke();
  ctx.restore();
}

export default {
  id: 'summer-beach',
  order: 50,
  type: 'SCENE3W1IxR3yO3tf86O2',
  sceneType: 'custom',
  sceneUid: 'SCENE3W1IxR3yO3tf86O2',
  sceneId: 'summer-beach',
  name: '盛夏海滩',
  en: 'Summer Beach',
  category: '自然 / 海滩',
  boards: ['esp32s3', 'esp32'],
  badge: 'BEACH',
  glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="17" cy="7" r="3"></circle><path d="M2 17c2-1.4 3.6-1.4 5.6 0 2 1.4 3.6 1.4 5.6 0 2-1.4 3.6-1.4 5.6 0"></path><path d="M2 21c2-1.4 3.6-1.4 5.6 0 2 1.4 3.6 1.4 5.6 0 2-1.4 3.6-1.4 5.6 0"></path><path d="M2 13h20"></path></svg>',
  tagline: '夏日沙滩 · 归潮 · 蟹群与贝壳',

  defaults: {
    fps: 20,
    brightness: 100,
    fg: '#E98255',
    accent: '#FFD7A8',
    bg: '#000000',
    fish: 6,
    plants: 7,
    stars: 0,
    speed: 1,
  },

  controls: [
    { key: 'fish', label: '螃蟹数量', min: 0, max: 10, step: 1, suffix: ' 只' },
    { key: 'plants', label: '贝壳数量', min: 0, max: 8, step: 1, suffix: ' 枚' },
    { key: 'speed', label: '动画速度', min: 0.4, max: 2.2, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    let last = 0;
    const crabs = makeCrabs();
    const shells = makeShells();
    const specks = makeSpecks();

    const skyGrad = ctx.createLinearGradient(0, 0, 0, 145);
    skyGrad.addColorStop(0, css(SKY_TOP));
    skyGrad.addColorStop(0.58, css(SKY_MID));
    skyGrad.addColorStop(1, css(SKY_HORIZON));

    const seaGrad = ctx.createLinearGradient(0, 116, 0, 218);
    seaGrad.addColorStop(0, css(SEA_FAR));
    seaGrad.addColorStop(0.55, css(SEA_MID));
    seaGrad.addColorStop(1, css(SEA_NEAR));

    const wetGrad = ctx.createLinearGradient(0, 196, 0, 246);
    wetGrad.addColorStop(0, css(WET_SAND));
    wetGrad.addColorStop(0.45, css(WET_LIGHT));
    wetGrad.addColorStop(1, css(DRY_SAND));

    const dryGrad = ctx.createLinearGradient(0, 232, 0, H);
    dryGrad.addColorStop(0, css(DRY_SAND));
    dryGrad.addColorStop(0.65, css(DRY_LIGHT));
    dryGrad.addColorStop(1, css(DRY_SAND));

    function drawBackground(t, washK) {
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, 148);

      // 太阳光晕
      const sunX = 249;
      const sunY = 54;
      const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 48);
      glow.addColorStop(0, css(SUN, 0.95));
      glow.addColorStop(0.25, css(SUN, 0.38));
      glow.addColorStop(0.62, css(SKY_HORIZON, 0.18));
      glow.addColorStop(1, css(SKY_HORIZON, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sunX, sunY, 48, 0, TAU);
      ctx.fill();
      ctx.fillStyle = css(SUN, 0.96);
      ctx.beginPath();
      ctx.arc(sunX, sunY, 11, 0, TAU);
      ctx.fill();

      // 远处薄云
      const cloudPuffs = [
        [62, 52, 30, 6], [75, 50, 19, 5], [49, 54, 17, 4],
        [112, 74, 21, 5], [124, 72, 14, 4],
        [39, 93, 15, 3.5], [52, 91, 11, 3],
        [274, 91, 22, 4.5], [286, 89, 13, 3.5],
      ];
      for (let i = 0; i < cloudPuffs.length; i += 1) {
        const [cx, cy, rx, ry] = cloudPuffs[i];
        ctx.fillStyle = css([255, 248, 231], 0.17);
        ctx.beginPath();
        ctx.ellipse(cx + 1, cy + 1, rx * 1.08, ry * 1.2, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = css([255, 250, 239], 0.34);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
        ctx.fill();
      }

      // 海面
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, 116, W, 104);
      ctx.strokeStyle = css(SKY_HORIZON, 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 117.5);
      ctx.lineTo(W, 117.5);
      ctx.stroke();

      // 海面波纹
      for (let layer = 0; layer < 3; layer += 1) {
        ctx.strokeStyle = css(FOAM, 0.12 + layer * 0.06);
        ctx.lineWidth = layer === 2 ? 1.4 : 0.8;
        ctx.beginPath();
        for (let x = -8; x <= W + 8; x += 8) {
          const yy = 128 + layer * 24 + Math.sin(x * 0.045 + t * (1.1 + layer * 0.35) + layer * 1.7) * (3.2 + layer * 1.4);
          if (x === -8) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // 海面阳光反射
      for (let i = 0; i < 7; i += 1) {
        const yy = 126 + i * 10;
        const xx = 246 + Math.sin(t * 1.6 + i * 1.3) * (4 + i * 1.5);
        ctx.strokeStyle = css(SUN, 0.22 - i * 0.02);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xx - 2, yy);
        ctx.lineTo(xx + 2, yy);
        ctx.stroke();
      }

      // 沙滩
      ctx.fillStyle = wetGrad;
      ctx.fillRect(0, 196, W, 52);
      ctx.fillStyle = dryGrad;
      ctx.fillRect(0, 232, W, H - 232);

      const shoreY = 211 + Math.sin(t * 0.8) * 2.4;
      ctx.fillStyle = css(WET_SAND, 0.35);
      ctx.fillRect(0, shoreY, W, 25);

      // 水面泡沫线
      for (let pass = 0; pass < 2; pass += 1) {
        ctx.strokeStyle = css(FOAM, pass ? 0.55 : 0.22);
        ctx.lineWidth = pass ? 1.6 : 4;
        ctx.beginPath();
        for (let x = -6; x <= W + 6; x += 6) {
          const yy = shoreY + Math.sin(x * 0.075 + t * 2.1) * 2.4 + Math.sin(x * 0.031 - t * 1.2) * 1.4 + pass * 1.1;
          if (x === -6) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // 冲上沙滩的潮水
      if (washK > 0) {
        const top = shoreY - 9 - washK * 38;
        const washGrad = ctx.createLinearGradient(0, top, 0, shoreY + 8);
        washGrad.addColorStop(0, css(FOAM, 0.58 * washK));
        washGrad.addColorStop(0.4, css(SEA_NEAR, 0.42 * washK));
        washGrad.addColorStop(1, css(FOAM, 0.18 * washK));
        ctx.fillStyle = washGrad;
        ctx.fillRect(0, top, W, shoreY + 8 - top);
        ctx.strokeStyle = css(FOAM, 0.72 * washK);
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) {
          const yy = top + Math.sin(x * 0.055 + t * 2.4) * 3.2 + Math.sin(x * 0.12 - t) * 1.2;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
        for (let i = 0; i < 18; i += 1) {
          const bx = hash(i + Math.floor(t * 6) * 0.13) * W;
          const by = top + 5 + hash(i + 5.7) * (shoreY - top - 4);
          ctx.fillStyle = css(FOAM, 0.4 * washK);
          ctx.beginPath();
          ctx.arc(bx, by, hash(i + 2.1) * 1.7 + 0.4, 0, TAU);
          ctx.fill();
        }
      }

      // 湿沙反光
      ctx.strokeStyle = css(FOAM, 0.12);
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i += 1) {
        const yy = 217 + i * 5;
        ctx.beginPath();
        ctx.moveTo(12 + i * 8, yy);
        ctx.lineTo(82 + i * 22, yy + Math.sin(t + i) * 1.2);
        ctx.stroke();
      }

      // 沙粒
      for (const speck of specks) {
        ctx.fillStyle = css(speck.light ? DRY_LIGHT : WET_SAND, speck.light ? 0.65 : 0.35);
        ctx.fillRect(speck.x, speck.y, speck.r ? 2 : 1, 1);
      }
    }

    function draw(frameNow, frameDt) {
      const now = Number.isFinite(frameNow) ? frameNow : performance.now();
      const dt = Number.isFinite(frameDt) && frameDt > 0
        ? Math.min(0.05, frameDt / 1000)
        : last
          ? Math.min(0.05, (now - last) / 1000)
          : 0.016;
      last = now;
      const speed = clamp(Number(p.speed) || 1, 0.4, 2.2);
      const t = (now / 1000) * speed;
      const wavePhase = (t + 4) % WAVE_PERIOD;
      const washK = wavePhase < WASH_TIME ? 1 - wavePhase / WASH_TIME : 0;
      const boost = 1 + 2.2 * washK;
      const crabCount = clamp(Math.round(Number(p.fish) || 0), 0, CRAB_MAX);
      const shellCount = clamp(Math.round(Number(p.plants) || 0), 0, SHELL_MAX);

      ctx.clearRect(0, 0, W, H);
      drawBackground(t, washK);

      for (let i = 0; i < shellCount; i += 1) drawShell(ctx, shells[i]);

      for (let i = 0; i < crabCount; i += 1) {
        const crab = crabs[i];
        crab.x += crab.dir * crab.speed * boost * dt * speed;
        if (crab.x < 20) {
          crab.x = 20;
          crab.dir = 1;
        } else if (crab.x > 300) {
          crab.x = 300;
          crab.dir = -1;
        }
        drawCrab(ctx, crab, t, boost);
      }
    }

    draw();

    return {
      draw,
      setParams(next) {
        p = { ...p, ...next };
      },
    };
  },
};

/* __CYBERPRISM_SCENE_PACKAGE_BEGIN__ */
export const CYBERPRISM_SCENE_PACKAGE = {
  "format": "CyberPrism Scene Package",
  "version": 1,
  "exportedAt": "2026-12-12T12:51:01.015Z",
  "generator": "CyberPrism manual scene",
  "sceneUid": "SCENE3W1IxR3yO3tf86O2",
  "sceneId": "summer-beach",
  "name": "盛夏海滩",
  "categories": [
    "自然",
    "海滩"
  ],
  "tags": [
    "夏天",
    "海滩",
    "写实",
    "螃蟹",
    "贝壳",
    "海浪"
  ],
  "order": 0,
  "appId": "summer-beach",
  "jsFile": "scenes/SCENE3W1IxR3yO3tf86O2/SCENE3W1IxR3yO3tf86O2.js",
  "cppFile": "scenes/SCENE3W1IxR3yO3tf86O2/SCENE3W1IxR3yO3tf86O2.cpp"
};
/* __CYBERPRISM_SCENE_PACKAGE_END__ */
