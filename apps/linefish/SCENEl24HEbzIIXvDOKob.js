import { W, H, TAU, clamp } from '../_kit.js';
import { FISH_PACKS } from '../elements/index.js';

/* ==========================================================================
   线条鱼 · Neon Drift
   --------------------------------------------------------------------------
   黑色深水里只有线条：鱼身是一根随波摆动的脊线，轮廓用两条镜像折线勾出来，
   尾鳍、背鳍、鳃线全是线稿；颜色沿身体从头部色渐变到尾部色，外面再罩一层
   暗色描边当作霓虹光晕。偶尔有一尾巨大的线稿蝠鲼从远水滑过。
   与固件使用同一套图元（折线 / 圆 / 像素），浏览器预览即真实屏幕的近似。
   ========================================================================== */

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
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

const INK = [1, 4, 9];
const WHITE = [236, 250, 255];
const CYAN = [60, 220, 240];
const FOOD_GOLD = [255, 209, 102];
const FOOD_AMBER = [255, 179, 71];
const FOOD_CORE = [255, 233, 168];
const MAX_FOODS = 18;

/* 羽绒服配色：主色 / 暗色轮廓 / 蓬松高光 / 奶油色领口。与固件逐项一致。 */
const JACKET_PALETTES = [
  { main: [239, 101, 96], dark: [114, 40, 55], light: [255, 184, 150], trim: [255, 236, 220] },
  { main: [248, 191, 72], dark: [122, 76, 28], light: [255, 234, 160], trim: [255, 247, 220] },
  { main: [83, 190, 231], dark: [25, 70, 105], light: [182, 238, 255], trim: [232, 250, 255] },
  { main: [92, 207, 164], dark: [25, 82, 70], light: [191, 250, 224], trim: [234, 255, 244] },
  { main: [170, 136, 238], dark: [64, 42, 104], light: [225, 204, 255], trim: [244, 237, 255] },
  { main: [240, 136, 180], dark: [105, 46, 76], light: [255, 208, 230], trim: [255, 240, 248] },
];
const MAX_BURSTS = 12;

const WATER_STOPS = [
  [0, rgb('#05161f')],
  [96, rgb('#031019')],
  [210, rgb('#020a12')],
  [320, rgb('#010409')],
];

export default {
  id: 'linefish',
  order: 9,
  type: 'SCENEl24HEbzIIXvDOKob',
  sceneId: 'linefish',
  sceneUid: 'SCENEl24HEbzIIXvDOKob',
  name: '线条鱼',
  en: 'Line Fish',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'LINES',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13.2c2.4 3.4 5.2 5 8.4 5 3.6 0 6.6-1.7 8.6-5"></path><path d="M4 13.2c1.1-2.6 1.4-5.2 3-7.2 2 2.2 2.2 4.7 2.2 7.2M13.9 7.6c2.1-.9 4.1-1.2 6.2-1.2-1.4 2-1.6 4.5-2.6 6.8"></path><circle cx="8.2" cy="10.4" r="0.9" fill="currentColor" stroke="none"></circle></svg>`,
  tagline: '深海霓虹线稿 · 摆尾游鱼 · 按键喂食 · 一键羽绒服',
  defaults: {
    fps: 45,
    brightness: 100,
    fg: '#26F7FF',
    accent: '#FF2D95',
    fish: 7,
    bubbles: 20,
    jelly: 0,
    jellyType: 0,
    jellyColorMode: 0,
    jellyColorA: '#C9A7FF',
    jellyColorB: '#7FE8FF',
    jellySizeMin: 10,
    jellySizeMax: 22,
    speed: 1,
  },
  controls: [
    { key: 'fps', label: '渲染帧率', min: 10, max: 60, step: 1, suffix: ' fps' },
    {
      type: 'action',
      key: 'feedAction',
      action: 'feed',
      label: '喂食',
      hint: '设备 BOOT / IO18 短按喂食，BOOT 长按大把；网页 F（Shift 大把）',
      hotkey: 'f',
    },
    {
      type: 'action',
      key: 'jacketAction',
      action: 'toggle-jackets',
      label: '一键羽绒服',
      buttonLabel: '一键穿羽绒服',
      hint: '设备 IO18 长按 / 网页 J 或点击（再按脱下）',
      hotkey: 'j',
      doneLabel: '已换装',
    },
    { key: 'fish', label: '鱼群数量', min: 2, max: 10, step: 1 },
    { key: 'bubbles', label: '气泡数量', min: 0, max: 40, step: 1 },
    {
      type: 'group',
      group: 'jelly',
      key: 'jellyGroup',
      label: '水母',
      collapsed: true,
      badgeKey: 'jelly',
      badgeSuffix: ' 只',
    },
    { key: 'jelly', label: '水母数量', min: 0, max: 8, step: 1, group: 'jelly' },
    {
      key: 'jellyType',
      label: '水母类型',
      type: 'select',
      group: 'jelly',
      options: [
        { value: 0, label: '普通水母' },
        { value: 1, label: '发光水母' },
        { value: 2, label: '随机' },
      ],
    },
    {
      key: 'jellyColorMode',
      label: '水母颜色',
      type: 'select',
      group: 'jelly',
      options: [
        { value: 0, label: '单色' },
        { value: 1, label: '渐变' },
        { value: 2, label: '随机颜色' },
      ],
    },
    { key: 'jellyColorA', label: '颜色 1（单色 / 渐变起）', type: 'color', group: 'jelly' },
    { key: 'jellyColorB', label: '颜色 2（渐变止）', type: 'color', group: 'jelly' },
    { key: 'jellySizeMin', label: '水母最小体积', min: 6, max: 44, step: 1, suffix: ' px', group: 'jelly' },
    { key: 'jellySizeMax', label: '水母最大体积', min: 6, max: 44, step: 1, suffix: ' px', group: 'jelly' },
    { key: 'speed', label: '游动速度', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    const speed = () => clamp(Number(p.speed) || 1, 0.3, 2.4);
    const rnd = (a, b) => a + Math.random() * (b - a);

    /* ----------------------------- 绘制图元 ----------------------------- */

    function waterAt(y) {
      y = clamp(y, 0, H - 1);
      for (let i = 1; i < WATER_STOPS.length; i++) {
        if (y <= WATER_STOPS[i][0]) {
          const [y0, c0] = WATER_STOPS[i - 1];
          const [y1, c1] = WATER_STOPS[i];
          return mix(c0, c1, (y - y0) / (y1 - y0));
        }
      }
      return WATER_STOPS[WATER_STOPS.length - 1][1];
    }

    const rect = (x, y, w, h, c) => {
      ctx.fillStyle = css(c);
      ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    const pixel = (x, y, c) => rect(x, y, 1, 1, c);
    const line = (x1, y1, x2, y2, c, w = 1) => {
      ctx.strokeStyle = css(c);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(Math.round(x1), Math.round(y1));
      ctx.lineTo(Math.round(x2), Math.round(y2));
      ctx.stroke();
    };
    const ring = (x, y, r, c) => {
      if (r < 0.6) return;
      ctx.strokeStyle = css(c);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
    };
    const ovalRing = (x, y, rx, ry, c) => {
      if (rx < 0.6 || ry < 0.3) return;
      ctx.strokeStyle = css(c);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.stroke();
    };
    const circle = (x, y, r, c) => {
      if (r < 0.6) return;
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    };
    const ellipse = (x, y, rx, ry, c) => {
      if (rx < 0.6 || ry < 0.6) return;
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    };

    /* HSV → RGB（水母「随机颜色」用，和固件算法保持一致） */
    function hsvRgb(h, s, v) {
      const i = Math.floor(h * 6) % 6;
      const f = h * 6 - Math.floor(h * 6);
      const p = v * (1 - s);
      const q = v * (1 - f * s);
      const t = v * (1 - (1 - f) * s);
      const table = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]];
      const c = table[i];
      return [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)];
    }

    /** 两人色：头部色 → 尾部色（跟随主色 / 辅色） */
    function fishPair(i) {
      const base = [p.fg || '#26F7FF', p.accent || '#FF2D95', '#8CFF5A', '#FFC14D', '#9B7BFF', '#EAF7FF'];
      const a = rgb(base[i % 6]);
      const b = rgb(base[(i + 1) % 6]);
      return [a, b];
    }

    /** drawBigFish 的 y 计算（保持原有加法顺序，未喂食时逐位沿用旧轨迹）。 */
    const fishY = (f, t) => f.baseY + Math.sin(t * 1.1 + f.phase) * 5
      + Math.sin(t * 0.43 + f.phase * 1.6) * 2.5;

    /* ------------------------------- 状态 ------------------------------- */

    const fishes = [];
    const school = { x: 0, y: 150, homeY: 150, dir: 1, phase: 0, members: [], target: null };
    const bubbles = [];
    const dust = [];
    const jellies = [];
    const foods = [];
    const bursts = [];
    let jacketsOn = false;   // 一键羽绒服：只影响本场景的外观，不进入 params / 固件配置
    const giant = { active: false, x: 0, y: 120, dir: -1, size: 13, len: 58, next: 6, phase: 0 };

    function rebuild() {
      fishes.length = 0;
      bubbles.length = 0;
      dust.length = 0;
      foods.length = 0;
      bursts.length = 0;
      school.target = null;

      const n = clamp(Math.round(p.fish), 2, 10);
      let bigN = Math.min(n, Math.max(1, Math.round(n * 0.55)));
      let schoolN = n - bigN;
      if (schoolN === 1) {
        bigN = n;
        schoolN = 0;
      }

      for (let i = 0; i < bigN; i++) {
        const size = rnd(6.2, 10.0);
        const homeY = rnd(50, H - 56);
        fishes.push({
          size,
          len: size * rnd(3.8, 4.4),
          x: rnd(-30, W + 10),
          baseY: homeY,
          homeY,
          y: 0,
          phase: rnd(0, TAU),
          dir: Math.random() > 0.5 ? 1 : -1,
          vx: (10.5 + (15 - size) * 1.35) * (Math.random() > 0.5 ? 1 : 0.9),
          ci: i,
          boost: 0,
          target: null,
        });
      }

      school.members = [];
      if (schoolN > 0) {
        school.dir = 1;
        school.x = -40;
        school.y = rnd(90, H - 90);
        school.homeY = school.y;
        school.phase = rnd(0, TAU);
        for (let i = 0; i < schoolN; i++) {
          school.members.push({
            dx: -i * 17 - rnd(0, 5),
            dy: (i % 3 - 1) * 8 + rnd(-2, 2),
            phase: rnd(0, TAU),
            size: rnd(3.0, 3.6),
            ci: 2 + (i % 3),
          });
        }
      }

      const nb = clamp(Math.round(p.bubbles), 0, 40);
      for (let i = 0; i < nb; i++) {
        bubbles.push({
          x: rnd(8, W - 8),
          y: rnd(8, H - 12),
          v: rnd(9, 30),
          phase: rnd(0, TAU),
          r: Math.round(rnd(1, 3)),
        });
      }
      for (let i = 0; i < 32; i++) {
        dust.push({
          x: rnd(0, W),
          y: rnd(26, H - 12),
          vx: rnd(-3, 3),
          vy: rnd(-2.5, 1.2),
          phase: rnd(0, TAU),
        });
      }

      // 水母：数量、类型、颜色、体积都在参数里定义
      jellies.length = 0;
      const jn = clamp(Math.round(Number(p.jelly) || 0), 0, 8);
      let rMin = clamp(Math.round(Number(p.jellySizeMin) || 10), 6, 44);
      let rMax = clamp(Math.round(Number(p.jellySizeMax) || 22), 6, 44);
      if (rMin > rMax) [rMin, rMax] = [rMax, rMin];
      const typeMode = clamp(Math.round(Number(p.jellyType) || 0), 0, 2);
      const colorMode = clamp(Math.round(Number(p.jellyColorMode) || 0), 0, 2);
      const colorA = rgb(p.jellyColorA || '#C9A7FF');
      const colorB = rgb(p.jellyColorB || '#7FE8FF');
      for (let i = 0; i < jn; i++) {
        const glow = typeMode === 2 ? Math.random() > 0.5 : typeMode === 1;
        let top = colorA;
        let bottom = colorB;
        if (colorMode === 2) {
          top = hsvRgb(Math.random(), rnd(0.5, 0.95), 1);
          bottom = hsvRgb(Math.random(), rnd(0.45, 0.9), 1);
        } else if (colorMode === 0) {
          bottom = colorA;
        }
        jellies.push({
          x: rnd(24, W - 24),
          baseY: rnd(56, H - 72),
          y: 0,
          r: rnd(rMin, rMax),
          glow: glow ? 1 : 0,
          top,
          bottom,
          phase: rnd(0, TAU),
          pulse: rnd(0, TAU),
          vx: (Math.random() > 0.5 ? 1 : -1) * rnd(2.5, 6.5),
        });
      }
    }
    rebuild();

    /* ------------------------------- 背景 ------------------------------- */

    function drawBackground(t) {
      for (let y = 0; y < H; y += 4) rect(0, y, W, 4, waterAt(y + 2));

      // 水面亮带与波纹
      rect(0, 0, W, 1, mix(waterAt(0), CYAN, 0.32));
      for (let i = 0; i < 3; i++) {
        const base = 6 + i * 7;
        ctx.strokeStyle = css(mix(waterAt(base), CYAN, 0.22 - i * 0.05));
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 10) {
          const yy = base + Math.sin(x * 0.055 + t * 0.9 + i * 1.8) * 1.5;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // 斜射光柱：分段与水体混合，保持线条场景的干净底色
      for (let i = 0; i < 3; i++) {
        const x0 = 18 + i * 108 + Math.sin(t * 0.13 + i * 2.1) * 10;
        const lean = 26 + i * 7;
        const len = 200 + i * 16;
        for (let s = 0; s < 3; s++) {
          const f0 = s / 3;
          const f1 = (s + 1) / 3;
          const y0 = len * f0;
          const y1 = len * f1;
          const xa = x0 + lean * f0;
          const xb = x0 + lean * f1;
          const wa = (3 + f0 * 12) / 2;
          const wb = (3 + f1 * 12) / 2;
          const c = mix(waterAt((y0 + y1) / 2), CYAN, 0.055 * (1 - f1 * 0.9));
          tri(xa - wa, y0, xa + wa, y0, xb + wb, y1, c);
          tri(xa - wa, y0, xb + wb, y1, xb - wb, y1, c);
        }
      }

      // 深处的暗流线
      for (let i = 0; i < 2; i++) {
        ctx.strokeStyle = css(mix(waterAt(300), CYAN, 0.1 - i * 0.035));
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 16) {
          const yy = 300 + i * 9 + Math.sin(x * 0.026 + t * 0.5 + i * 2.4) * 3;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
    }

    /* ------------------------------- 鱼 ------------------------------- */

    function tri(x1, y1, x2, y2, x3, y3, c) {
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.moveTo(Math.round(x1), Math.round(y1));
      ctx.lineTo(Math.round(x2), Math.round(y2));
      ctx.lineTo(Math.round(x3), Math.round(y3));
      ctx.closePath();
      ctx.fill();
    }

    function strokePath(pts, colorAt) {
      for (let i = 1; i < pts.length; i++) {
        line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1],
          colorAt((pts[i - 1][2] + pts[i][2]) * 0.5));
      }
    }

    /** 线条鱼元素包：与 app 预览 / DIY / 固件共用同一套线稿几何。 */
    const linefishPack = FISH_PACKS.find((pack) => pack.id === 'linefish');
    function drawLineFish(x, y, size, len, dir, phase, colorA, colorB, t, small = false) {
      linefishPack.draw(ctx, { x, y, size, len, dir, phase, colorA, colorB, t, small });
    }

    /**
     * 给线稿鱼穿一件连帽羽绒服：带暗色包边的蓬松鼓包、可见的连帽和毛领、
     * 短袖袖筒 / 罗纹袖口、下摆束带、口袋与抽绳；小鱼也戴迷你帽领。
     * 和固件 drawJacket 用同一套坐标、配色与层序。
     */
    function drawJacket(x, y, size, len, dir, phase, t, palIdx, small = false) {
      const pal = JACKET_PALETTES[((palIdx % JACKET_PALETTES.length) + JACKET_PALETTES.length) % JACKET_PALETTES.length];
      const d = dir < 0 ? -1 : 1;
      const beat = t * (small ? 7.5 : size > 11 ? 2.1 : 5.0) + phase;
      const amp = size * 0.42;
      const us = small ? [0.38, 0.56, 0.73] : [0.34, 0.46, 0.58, 0.70];
      const n = us.length;
      const rx = len * (small ? 0.118 : 0.083);
      const ry = size * (small ? 1.20 : 1.28);
      const pad = size > 11 ? 2 : 1;
      const at = (u) => [x - d * len * u, y + Math.sin(beat - u * 2.6) * amp * Math.pow(u, 1.35)];
      const pts = us.map(at);

      // 鼓包本体：暗色包边 → 主色填充 → 蓬松高光。
      for (const [cx, cy] of pts) ellipse(cx, cy, rx + pad, ry + pad, pal.dark);
      for (let i = 0; i < n; i++) {
        const swell = 1 + 0.025 * Math.sin(t * 2.1 + phase + i * 0.62);
        ellipse(pts[i][0], pts[i][1], rx, ry * swell, pal.main);
      }
      for (let i = 0; i < n; i++) {
        if (small && i !== 1) continue;
        ellipse(pts[i][0] - d * rx * 0.18, pts[i][1] - ry * 0.42,
          Math.max(0.8, rx * 0.42), Math.max(1, ry * 0.15), pal.light);
      }

      // 下摆的奶油色罗纹束口。
      const [hemX, hemY] = at(small ? 0.80 : 0.78);
      ellipse(hemX, hemY, rx * 0.36 + pad, ry * 0.88 + pad, pal.dark);
      ellipse(hemX, hemY, rx * 0.30, ry * 0.80, pal.trim);

      // 绗缝线：每两个鼓包之间收一道弧线。
      for (let i = 0; i < n - 1; i++) {
        const [cx, cy] = at((us[i] + us[i + 1]) * 0.5);
        line(cx, cy - ry * 0.68, cx - d * rx * 0.32, cy, pal.dark);
        line(cx - d * rx * 0.32, cy, cx, cy + ry * 0.68, pal.dark);
      }

      if (!small) {
        // 近侧短袖：鼓包袖筒 + 罗纹袖口 + 从袖口探出的鱼鳍。
        const [scx, scy] = at(0.40);
        const sx = scx - d * rx * 0.10;
        const sy = scy + ry * 0.62;
        const srx = rx * 0.84;
        const sry = ry * 0.68;
        ellipse(sx, sy, srx + pad, sry + pad, pal.dark);
        ellipse(sx, sy, srx, sry, pal.main);
        ellipse(sx - d * srx * 0.18, sy - sry * 0.35,
          Math.max(0.8, srx * 0.42), Math.max(1, sry * 0.16), pal.light);
        const cfx = sx - d * srx * 0.08;
        const cfy = sy + sry * 0.80;
        const crx2 = srx * 0.62;
        const cry2 = sry * 0.26;
        ellipse(cfx, cfy, crx2 + pad, cry2 + pad, pal.dark);
        ellipse(cfx, cfy, crx2, cry2, pal.trim);
        for (const side of [-1, 1]) {
          line(cfx + d * crx2 * 0.30 * side, cfy - cry2 * 0.5,
            cfx + d * crx2 * 0.30 * side, cfy + cry2 * 0.5, pal.dark);
        }
        const rootX = cfx - d * size * 0.08;
        const rootY = cfy + cry2 * 0.82;
        line(rootX, rootY, rootX - d * size * 0.58, rootY + size * 0.55, pal.light);
        line(rootX, rootY, rootX - d * size * 0.28, rootY + size * 0.68, pal.trim);
        line(rootX, rootY, rootX - d * size * 0.02, rootY + size * 0.56, pal.light);

        // 斜插口袋：一道深色袋口 + 浅色包边。
        const [px, py] = at(0.565);
        line(px - d * rx * 0.44, py + ry * 0.24, px + d * rx * 0.18, py + ry * 0.44, pal.dark);
        line(px - d * rx * 0.40, py + ry * 0.19, px + d * rx * 0.18, py + ry * 0.36, pal.light);
      }

      // 奶油色毛领和白色高光。
      const [colX, colY] = at(us[0] - (small ? 0.06 : 0.045));
      const crx = rx * (small ? 0.58 : 0.56);
      const cry = ry * 0.98;
      ellipse(colX, colY, crx + pad, cry + pad, pal.dark);
      ellipse(colX, colY, crx, cry, pal.trim);
      ellipse(colX - d * crx * 0.16, colY - cry * 0.34,
        Math.max(0.8, crx * 0.42), Math.max(1, cry * 0.14), [255, 255, 255]);
      // 戴在脸上的连帽：一圈蓬松鼓包 + 奶油色毛边围住鱼脸，前方留出脸孔。
      const [hhx, hhy] = at(small ? 0.16 : 0.18);
      const hrx = len * (small ? 0.095 : 0.10);
      const hry = ry * (small ? 1.08 : 1.06);
      const hprx = rx * (small ? 0.86 : 0.70);
      const hpry = ry * (small ? 0.40 : 0.36);
      const hoodN = small ? 5 : 7;
      const hoodAt = (i) => {
        const a = (Math.PI * (small ? 70 + i * 55 : 60 + i * 40)) / 180;
        return [hhx + d * Math.cos(a) * hrx, hhy + Math.sin(a) * hry];
      };
      for (let i = 0; i < hoodN; i++) {
        const [hx, hy] = hoodAt(i);
        ellipse(hx, hy, hprx + pad, hpry + pad, pal.dark);
      }
      for (let i = 0; i < hoodN; i++) {
        const [hx, hy] = hoodAt(i);
        ellipse(hx, hy, hprx, hpry, pal.trim);
      }
      for (let i = 0; i < hoodN; i++) {
        const [hx, hy] = hoodAt(i);
        ellipse(hhx + (hx - hhx) * 0.64, hhy + (hy - hhy) * 0.64,
          Math.max(0.8, hprx * 0.48), Math.max(1, hpry * 0.46), pal.main);
      }

      if (!small) {
        const s1x = colX - d * rx * 0.15;
        const s1y = colY + cry * 0.54;
        line(s1x, s1y, s1x - d * rx * 0.10, s1y + size * 0.55, pal.trim);
        circle(s1x - d * rx * 0.10, s1y + size * 0.55, Math.max(0.8, size * 0.11), pal.trim);
        const s2x = colX + d * rx * 0.46;
        const s2y = colY - cry * 0.05;
        line(s2x, s2y, s2x - d * rx * 0.10, s2y + size * 0.48, pal.trim);
        circle(s2x - d * rx * 0.10, s2y + size * 0.48, Math.max(0.8, size * 0.11), pal.trim);
      }
    }
    function drawBigFish(t) {
      for (const f of fishes) {
        f.y = fishY(f, t);
        const [a, b] = fishPair(f.ci);
        drawLineFish(f.x, f.y, f.size, f.len, f.dir, f.phase, a, b, t);
        if (jacketsOn) drawJacket(f.x, f.y, f.size, f.len, f.dir, f.phase, t, f.ci);
      }
    }

    function drawSchool(t) {
      if (!school.members.length) return;
      for (const m of school.members) {
        const [a, b] = fishPair(m.ci);
        const mx = school.x + m.dx;
        const my = school.y + m.dy;
        drawLineFish(
          mx, my, m.size, m.size * 3.3,
          school.dir, m.phase, a, b, t, true,
        );
        if (jacketsOn) drawJacket(mx, my, m.size, m.size * 3.3, school.dir, m.phase, t, m.ci + 3, true);
      }
    }

    /* ------------------------------- 喂食 ------------------------------- */

    function foodX(food, t) {
      return food.x + Math.sin(t * 1.35 + food.phase) * food.sway;
    }

    function pushBurst(burst) {
      if (bursts.length >= MAX_BURSTS) bursts.shift();
      bursts.push(burst);
    }

    function addEatBurst(x, y) {
      pushBurst({
        kind: 'eat',
        x,
        y,
        age: 0,
        life: rnd(0.55, 0.72),
        seed: rnd(0, TAU),
      });
    }

    function feedNow(count) {
      const room = MAX_FOODS - foods.length;
      const want = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
      const add = Math.min(want, room);
      if (add <= 0) return;
      const span = W - 48;
      const offset = rnd(0, span);
      for (let i = 0; i < add; i++) {
        const x = clamp(24 + ((offset + ((i + 0.5) * span) / add + rnd(-5, 5)) % span), 24, W - 24);
        foods.push({
          x,
          y: rnd(4, 12),
          vy: rnd(14, 26),
          sway: rnd(2, 4.5),
          phase: rnd(0, TAU),
          size: rnd(2.0, 2.7),
          age: 0,
          life: rnd(9, 11.8),
          seed: rnd(0, TAU),
          twinkle: rnd(3.5, 6.2),
        });
        pushBurst({
          kind: 'splash',
          x,
          y: rnd(5, 8),
          age: 0,
          life: rnd(0.45, 0.68),
          seed: rnd(0, TAU),
        });
      }
    }

    function nearestFood(x, y, t, claimed) {
      let best = null;
      let bestD = Infinity;
      for (const food of foods) {
        if (claimed && claimed.has(food)) continue;
        const dx = foodX(food, t) - x;
        const dy = food.y - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          best = food;
          bestD = d;
        }
      }
      return best;
    }

    function cruiseBigFish(f, k, spd) {
      f.x += f.dir * f.vx * spd * k;
      if (f.dir > 0 && f.x > W + 46) f.x = -46;
      else if (f.dir < 0 && f.x < -46) f.x = W + 46;
      // 不再追食后平滑回到自己的巡游水深；未喂食时深度不变（基线轨迹保持）。
      const depth = (f.homeY ?? f.baseY) - f.baseY;
      if (depth !== 0) f.baseY += depth * 1.25 * spd * k;
    }

    function cruiseSchool(t, k, spd) {
      school.x += school.dir * 22 * spd * k;
      if (school.x > W + 70) {
        school.x = -70;
        school.y = 90 + Math.random() * (H - 180);
        school.homeY = school.y;
      } else if (school.x < -70) {
        school.x = W + 70;
        school.y = 90 + Math.random() * (H - 180);
        school.homeY = school.y;
      }
      // 被鱼食带到水面附近后，整群缓慢回到原来的巡游水层。
      const depth = (school.homeY ?? school.y) - school.y;
      if (Math.abs(depth) > 4) school.y += depth * 1.2 * spd * k;
      school.y += Math.sin(t * 0.9 + school.phase) * 0.06;
    }

    function chaseBigFish(f, food, t, k, spd) {
      const fx = foodX(food, t);
      if (fx < f.x - 1.5) f.dir = -1;
      else if (fx > f.x + 1.5) f.dir = 1;

      // 嘴部对准食物：停在让头部中心恰好压在颗粒上的位置，避免在目标附近来回甩头。
      const wantX = fx - f.dir * f.len * 0.30;
      const rush = f.boost > 0 ? 1.35 : 1;
      const maxDx = f.vx * 1.55 * rush * spd * k;
      f.x += clamp(wantX - f.x, -maxDx, maxDx);

      const ey = food.y - fishY(f, t);
      const maxDy = 32 * spd * k;
      f.baseY += clamp(ey * 3.4 * spd, -maxDy, maxDy);
      f.baseY = clamp(f.baseY, 5, H - 5);
      f.y = fishY(f, t);

      const hx = f.x + f.dir * f.len * 0.30;
      if (Math.abs(fx - hx) < 10 + f.size * 0.35 && Math.abs(food.y - f.y) < f.size + 6) {
        const index = foods.indexOf(food);
        if (index >= 0) {
          const eaten = foods.splice(index, 1)[0];
          addEatBurst(foodX(eaten, t), eaten.y);
          f.boost = 0.45;
          f.target = null;
        }
      }
    }

    function feedSchool(t, k, spd, target) {
      const fx = foodX(target, t);
      if (fx < school.x - 2) school.dir = -1;
      else if (fx > school.x + 2) school.dir = 1;

      school.x += clamp(fx - school.x, -30 * spd * k, 30 * spd * k);
      const dy = target.y - school.y;
      school.y += clamp(dy * 3.6 * spd, -25 * spd * k, 25 * spd * k);
      school.y = clamp(school.y, 20, H - 20);

      // 整群下潜，但只有真正游到嘴边的带头小鱼能吃到颗粒。
      for (const m of school.members) {
        const mouthX = school.x + m.dx + school.dir * m.size * 3.3 * 0.30;
        const mouthY = school.y + m.dy;
        if (Math.abs(fx - mouthX) < 8 && Math.abs(target.y - mouthY) < m.size + 5.5) {
          const index = foods.indexOf(target);
          if (index >= 0) {
            const eaten = foods.splice(index, 1)[0];
            addEatBurst(foodX(eaten, t), eaten.y);
          }
          school.target = null;
          return;
        }
      }
    }

    function updateFeeding(t, k) {
      const spd = speed();
      for (let i = foods.length - 1; i >= 0; i--) {
        const food = foods[i];
        food.age += k;
        food.y += food.vy * spd * k;
        if (food.age >= food.life || food.y > H + 4) foods.splice(i, 1);
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        bursts[i].age += k;
        if (bursts[i].age >= bursts[i].life) bursts.splice(i, 1);
      }

      // 一条鱼认领一颗最近的空闲鱼食（已有目标则保持，避免追食中反复掉头）；
      // 食物比鱼少时，没领到目标的鱼继续巡游，避免整群叠在最后一颗上。
      for (const f of fishes) f.y = fishY(f, t);
      const claimed = new Set();
      for (const f of fishes) {
        if (f.target && foods.indexOf(f.target) >= 0 && !claimed.has(f.target)) claimed.add(f.target);
        else f.target = null;
      }
      if (school.members.length && school.target
        && foods.indexOf(school.target) >= 0 && !claimed.has(school.target)) {
        claimed.add(school.target);
      } else {
        school.target = null;
      }
      const waiting = [];
      for (const f of fishes) {
        if (f.target) continue;
        const mouthX = f.x + f.dir * f.len * 0.30;
        const near = nearestFood(mouthX, f.y, t, claimed);
        if (near) waiting.push({ f, d: (foodX(near, t) - mouthX) ** 2 + (near.y - f.y) ** 2 });
      }
      waiting.sort((a, b) => a.d - b.d);
      for (const { f } of waiting) {
        const near = nearestFood(f.x + f.dir * f.len * 0.30, f.y, t, claimed);
        if (near) {
          f.target = near;
          claimed.add(near);
        }
      }
      if (school.members.length && !school.target) {
        const near = nearestFood(school.x, school.y, t, claimed);
        if (near) {
          school.target = near;
          claimed.add(near);
        }
      }
      if (school.members.length) {
        if (school.target) feedSchool(t, k, spd, school.target);
        else cruiseSchool(t, k, spd);
      }
      for (const f of fishes) {
        if (f.boost > 0) f.boost = Math.max(0, f.boost - k);
        f.y = fishY(f, t);
        if (f.target && foods.indexOf(f.target) >= 0) chaseBigFish(f, f.target, t, k, spd);
        else {
          f.target = null;
          cruiseBigFish(f, k, spd);
        }
      }
    }

    function drawFoods(t) {
      for (const food of foods) {
        const fade = clamp(Math.min(0.45 + food.age / 0.12, (food.life - food.age) / 1.25, 1), 0, 1);
        if (fade <= 0) continue;
        const x = foodX(food, t);
        const y = food.y;
        const water = waterAt(y);
        const tw = 0.5 + 0.5 * Math.sin(t * food.twinkle + food.seed);
        const r = food.size * (0.82 + tw * 0.18) * (0.75 + fade * 0.25);
        circle(x, y, r * 3.3, mix(water, FOOD_AMBER, 0.16 * fade));
        circle(x, y, r * 1.85, mix(water, FOOD_GOLD, 0.45 * fade));
        circle(x, y, r, mix(water, FOOD_CORE, 0.95 * fade));
        if (tw > 0.35) {
          const a = t * 1.7 + food.seed;
          pixel(x + Math.cos(a) * r * 2.2, y + Math.sin(a) * r * 1.6,
            mix(water, [255, 250, 224], 0.9 * fade));
          pixel(x - Math.cos(a) * r * 1.8, y - Math.sin(a) * r * 1.3,
            mix(water, FOOD_CORE, 0.8 * fade));
        }
      }
    }

    function drawBursts() {
      for (const b of bursts) {
        const p = clamp(b.age / b.life, 0, 1);
        const water = waterAt(b.y);
        const fade = 1 - p;
        if (b.kind === 'splash') {
          ovalRing(b.x, b.y, 2 + p * 9, 0.6 + p * 2.4, mix(water, FOOD_AMBER, 0.8 * fade));
          if (p > 0.18) {
            const p2 = (p - 0.18) / 0.82;
            ovalRing(b.x, b.y + 1, 1 + p2 * 5.5, 0.35 + p2 * 1.5,
              mix(waterAt(b.y + 1), FOOD_CORE, 0.65 * (1 - p2)));
          }
          const drop = Math.sin(Math.min(1, p * 2.2) * Math.PI * 0.5) * 4;
          pixel(b.x - 3 - p * 3, b.y - 2 - drop, mix(water, FOOD_CORE, 0.9 * fade));
          pixel(b.x + 2 + p * 3, b.y - 1 - drop * 0.7, mix(water, FOOD_GOLD, 0.9 * fade));
          continue;
        }

        ring(b.x, b.y, 2.5 + p * 10, mix(water, FOOD_CORE, 0.9 * fade));
        if (p > 0.12) {
          const p2 = (p - 0.12) / 0.88;
          ring(b.x, b.y, 1 + p2 * 7, mix(water, FOOD_GOLD, 0.75 * (1 - p2)));
        }
        if (p < 0.45) {
          const arm = 3 + p * 9;
          line(b.x - arm, b.y, b.x + arm, b.y, mix(water, FOOD_CORE, 0.85 * fade));
          line(b.x, b.y - arm, b.x, b.y + arm, mix(water, FOOD_CORE, 0.8 * fade));
        }
        for (let i = 0; i < 6; i++) {
          const a = b.seed + (i * TAU) / 6 + p * 0.5;
          const dist = 4 + (1 - (1 - p) * (1 - p)) * (15 + (i % 3) * 4);
          const x = b.x + Math.cos(a) * dist;
          const y = b.y + Math.sin(a) * dist * 0.72 + p * p * 4;
          const c = i % 2
            ? mix(waterAt(y), FOOD_CORE, 0.95 * fade)
            : mix(waterAt(y), [255, 255, 255], 0.72 * fade);
          circle(x, y, Math.max(0.8, 2.2 * fade), c);
        }
      }
    }

    /* ---------------------------- 远景巨鱼 ---------------------------- */

    function drawGiant(t, k) {
      const g = giant;
      if (!g.active) {
        if (t > g.next) {
          g.active = true;
          g.dir = Math.random() > 0.5 ? 1 : -1;
          g.x = g.dir > 0 ? -g.len - 30 : W + g.len + 30;
          g.y = rnd(90, 200);
          g.size = rnd(11.5, 15);
          g.len = g.size * rnd(4.2, 4.8);
          g.phase = rnd(0, TAU);
        }
        return;
      }
      g.x += g.dir * 9 * speed() * k;
      if ((g.dir > 0 && g.x > W + g.len + 40) || (g.dir < 0 && g.x < -g.len - 40)) {
        g.active = false;
        g.next = t + rnd(18, 34);
        return;
      }
      const y = g.y + Math.sin(t * 0.4 + g.phase) * 5;
      const bg = waterAt(y);
      const a = mix(mix([140, 235, 250], bg, 0.5), INK, 0.15);
      const b = mix(mix([255, 130, 190], bg, 0.55), INK, 0.15);
      drawLineFish(g.x, y, g.size, g.len, g.dir, g.phase, a, b, t);
      if (jacketsOn) drawJacket(g.x, y, g.size, g.len, g.dir, g.phase, t, 0);
    }

    /* ---------------------------- 气泡 / 微粒 ---------------------------- */

    function drawBubbles(k) {
      const spd = speed();
      for (const b of bubbles) {
        b.y -= b.v * spd * k;
        b.x += Math.sin(b.y * 0.045 + b.phase) * 0.4;
        if (b.y < 6) {
          b.y = H - 8;
          b.x = rnd(8, W - 8);
          b.v = rnd(9, 30);
          b.r = Math.round(rnd(1, 3));
        }
        ring(b.x, b.y, b.r, mix(waterAt(b.y), CYAN, 0.7));
        if (b.r >= 2) pixel(b.x - 1, b.y - 1, mix(CYAN, WHITE, 0.65));
      }
    }

    function drawDust(t, k) {
      for (const d of dust) {
        d.x += d.vx * k;
        d.y += d.vy * k;
        if (d.y < 20) d.y = H - 14;
        if (d.y > H - 8) d.y = 22;
        if (d.x < 0) d.x = W;
        if (d.x > W) d.x = 0;
        const tw = 0.5 + 0.5 * Math.sin(t * 1.7 + d.phase);
        pixel(d.x, d.y, mix(waterAt(d.y), mix(CYAN, WHITE, 0.2), 0.18 + tw * 0.4));
      }
    }

    /* ------------------------------- 水母 ------------------------------- */

    function drawJelly(j, t) {
      const scale = 1 + 0.07 * Math.sin(t * 2.4 + j.pulse);
      const rx = Math.max(4, Math.round(j.r * scale));
      const ry = Math.max(3, Math.round(j.r * 0.62 * scale));
      const cx = Math.round(j.x);
      const cy = Math.round(j.y);
      const water = waterAt(cy);
      const top = mix(water, j.top, 0.82);
      const mid = mix(water, mix(j.top, j.bottom, 0.5), 0.72);
      const rim = mix(water, j.bottom, 0.9);
      const hi = mix(mid, [255, 255, 255], 0.4);

      if (j.glow) {
        ellipse(cx, cy, rx + 7, ry + 7, mix(water, j.top, 0.12));
        ellipse(cx, cy, rx + 3, ry + 3, mix(water, j.top, 0.22));
      }

      // 伞盖：主椭圆 + 内层高光 + 放射状内肋
      ellipse(cx, cy - Math.round(ry / 3), rx, ry, top);
      ellipse(cx, cy - Math.round(ry / 2), Math.round(rx * 0.62), Math.round(ry * 0.62), mid);
      line(cx, cy - ry + 1, cx, cy + Math.round(ry * 0.2), hi);
      line(cx - Math.round(rx * 0.45), cy - Math.round(ry * 0.5),
        cx - Math.round(rx * 0.2), cy + Math.round(ry * 0.1), mix(hi, water, 0.3));
      line(cx + Math.round(rx * 0.45), cy - Math.round(ry * 0.5),
        cx + Math.round(rx * 0.2), cy + Math.round(ry * 0.1), mix(hi, water, 0.3));

      // 伞缘 + 扇贝状边
      ellipse(cx, cy + Math.round(ry * 0.42), Math.round(rx * 0.9),
        Math.max(1, Math.round(ry * 0.22)), rim);
      for (let k = -3; k <= 3; k++) {
        circle(cx + Math.round((k * rx) / 3.6), cy + Math.round(ry * 0.48),
          Math.max(1, Math.round(j.r / 8)), mix(rim, [235, 250, 255], 0.35));
      }

      // 触手：五条缓慢摆动的细线，发光水母在触手末端加光点
      const tn = 5;
      const tc = mix(water, j.bottom, 0.82);
      for (let i = 0; i < tn; i++) {
        const tx0 = cx + (i - (tn - 1) / 2) * rx * 0.34;
        const ty0 = cy + ry * 0.5;
        const len = j.r * (1.7 + (i % 3) * 0.18);
        let px = tx0;
        let py = ty0;
        for (let s = 1; s <= 6; s++) {
          const f = s / 6;
          const nx = tx0 + Math.sin(t * 2 + j.phase + i * 1.3 + f * 2.6) * (1.5 + j.r * 0.14) * f;
          const ny = ty0 + len * f;
          line(px, py, nx, ny, tc);
          px = nx;
          py = ny;
        }
        if (j.glow) {
          circle(px, py, 1, mix([255, 255, 255], j.bottom, 0.35));
          if (i % 2 === 0) {
            pixel(tx0 + Math.sin(t * 2 + j.phase) * 2, ty0 + len * 0.5,
              mix(rim, [255, 255, 255], 0.5));
          }
        }
      }
    }

    function drawJellies(t, k) {
      for (const j of jellies) {
        j.x += j.vx * speed() * k;
        if (j.x < -j.r * 2) j.x = W + j.r * 2;
        else if (j.x > W + j.r * 2) j.x = -j.r * 2;
        j.y = j.baseY + Math.sin(t * 0.55 + j.phase) * 6
          + Math.sin(t * 0.23 + j.phase * 1.7) * 3;
        drawJelly(j, t);
      }
    }

    /* -------------------------------- 帧 -------------------------------- */

    function draw(now, dt) {
      const t = now / 1000;
      const k = clamp(dt, 0, 60) / 1000;

      drawBackground(t);
      drawGiant(t, k);
      drawJellies(t, k);
      updateFeeding(t, k);
      drawSchool(t);
      drawBubbles(k);
      drawDust(t, k);
      drawFoods(t);
      drawBursts();
      drawBigFish(t);
    }

    return {
      setParams(next) {
        const before = `${p.fish}|${p.bubbles}|${p.jelly}|${p.jellyType}|${p.jellyColorMode}` +
          `|${p.jellyColorA}|${p.jellyColorB}|${p.jellySizeMin}|${p.jellySizeMax}`;
        p = { ...p, ...next };
        const after = `${p.fish}|${p.bubbles}|${p.jelly}|${p.jellyType}|${p.jellyColorMode}` +
          `|${p.jellyColorA}|${p.jellyColorB}|${p.jellySizeMin}|${p.jellySizeMax}`;
        if (after !== before) rebuild();
      },
      action(name, payload) {
        if (name === 'feed') {
          feedNow(payload && payload.big ? 12 : 7);
          return true;
        }
        if (name === 'toggle-jackets') {
          jacketsOn = !jacketsOn;
          return true;
        }
        return false;
      },
      draw,
    };
  },
};
