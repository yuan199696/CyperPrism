import { W, H, TAU, clamp } from '../_kit.js';
import { FISH_PACKS } from '../elements/index.js';

/* ==========================================================================
   深海鱼缸 · Deep Reef
   --------------------------------------------------------------------------
   分层：深水渐变 + 水面光带 + 斜射光柱 → 沙床 / 岩石 / 珊瑚 → 摇摆海草 →
   游鱼、水母、气泡、浮游微粒；偶尔有一条鲸鲨从远水缓缓掠过。
   全部用与固件相同的图元（椭圆 / 三角 / 折线 / 像素）绘制，浏览器预览就是
   真实屏幕的近似效果。
   ========================================================================== */

const SAND_Y = 290;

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

const WHITE = [244, 252, 255];
const INK = [5, 12, 20];

const WATER_STOPS = [
  [0, rgb('#15596e')],
  [54, rgb('#0d4157')],
  [136, rgb('#072e44')],
  [228, rgb('#041b2d')],
  [320, rgb('#020d18')],
];
const SAND = [rgb('#a3945f'), rgb('#6e6642'), rgb('#454232')];
const ROCK = [rgb('#0d1e26'), rgb('#2c4852'), rgb('#5c7f88')];
const CORAL = [rgb('#ff4f9a'), rgb('#ff8a4c')];
const KELP = [rgb('#0a6a50'), rgb('#1e9a6a'), rgb('#8affcc')];
const BUBBLE = rgb('#a9ecff');

const SPECIES = [0, 1, 2, 3, 2, 0, 2, 1, 2, 3]; // 0 小丑鱼 1 蓝倒吊 2 霓虹灯 3 神仙鱼

export default {
  id: 'aquarium',
  order: 1,
  type: 'SCENEEeMxo8uE5y2P4hBG',
  sceneId: 'aquarium',
  sceneUid: 'SCENEEeMxo8uE5y2P4hBG',
  name: '深海鱼缸',
  en: 'Deep Reef',
  category: 'motion',
  boards: ['esp32', 'esp32s3'],
  badge: 'LIVE',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16.5c2-6.5 4.6-9.5 8-9.5s6 3 8 9.5"></path><path d="M8.5 16.5c1-3.6 2.2-5.4 3.5-5.4s2.5 1.8 3.5 5.4"></path></svg>`,
  tagline: '鲸鲨 · 水母 · 珊瑚 · 霓虹鱼群',
  defaults: {
    fps: 30,
    brightness: 100,
    fg: '#26F7FF',
    accent: '#FF2D95',
    fish: 7,
    plants: 6,
    speed: 1,
    stars: 90,
  },
  controls: [
    { key: 'fish', label: '鱼群数量', min: 2, max: 10, step: 1, suffix: ' 条' },
    { key: 'plants', label: '海草密度', min: 2, max: 8, step: 1, suffix: ' 株' },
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
    const ellipse = (x, y, rx, ry, c) => {
      if (rx < 0.4 || ry < 0.4) return;
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    };
    const tri = (x1, y1, x2, y2, x3, y3, c) => {
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.closePath();
      ctx.fill();
    };
    /** 带深色描边的三角形（鱼鳍 / 尾鳍），内缩比例 0.68 */
    const fin = (pts, fill, outline) => {
      tri(pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], outline);
      const cx = (pts[0] + pts[2] + pts[4]) / 3;
      const cy = (pts[1] + pts[3] + pts[5]) / 3;
      const s = 0.68;
      tri(
        cx + (pts[0] - cx) * s, cy + (pts[1] - cy) * s,
        cx + (pts[2] - cx) * s, cy + (pts[3] - cy) * s,
        cx + (pts[4] - cx) * s, cy + (pts[5] - cy) * s,
        fill,
      );
    };
    const line = (x1, y1, x2, y2, c, w = 1) => {
      ctx.strokeStyle = css(c);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    const ring = (x, y, r, c) => {
      ctx.strokeStyle = css(c);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
    };

    /* ------------------------------- 状态 ------------------------------- */

    const fish = [];
    const plants = [];
    const bubbles = [];
    const dust = [];
    const jelly = [];
    const shark = { active: false, x: 0, y: 130, dir: -1, next: 8, phase: 0 };
    const sandTop = new Array(W);
    for (let x = 0; x < W; x++) {
      sandTop[x] = SAND_Y + Math.sin(x * 0.021) * 4 + Math.sin(x * 0.063 + 1.7) * 2;
    }

    function rebuild() {
      fish.length = 0;
      plants.length = 0;
      bubbles.length = 0;
      dust.length = 0;
      jelly.length = 0;

      const n = clamp(Math.round(p.fish), 2, 10);
      const lanes = [86, 122, 158, 194, 228];
      let lane = 0;
      let tetra = 0;
      for (let i = 0; i < n; i++) {
        const sp = SPECIES[i % SPECIES.length];
        const isTetra = sp === 2;
        const size = isTetra ? rnd(4.4, 5.2) : sp === 3 ? rnd(9.5, 11) : rnd(8.5, 10.5);
        const baseY = isTetra ? 148 + tetra * 9 : lanes[lane % lanes.length] + rnd(-7, 7);
        if (!isTetra) lane++;
        fish.push({
          species: sp,
          size,
          x: isTetra ? -24 + tetra * 30 : rnd(24, 296),
          baseY,
          dir: isTetra ? 1 : Math.random() > 0.5 ? 1 : -1,
          phase: rnd(0, TAU),
          vx: (7.5 + (17 - size) * 1.5) * (isTetra ? 1.15 : 1),
        });
        if (isTetra) tetra++;
      }

      const m = clamp(Math.round(p.plants), 2, 8);
      const xs = [];
      for (let i = 0; i < m; i++) {
        let x = rnd(20, W - 20);
        for (let tries = 0; tries < 24 && xs.some((v) => Math.abs(v - x) < 26); tries++) {
          x = rnd(20, W - 20);
        }
        xs.push(x);
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i++) {
        plants.push({
          x: xs[i],
          h: rnd(58, 118),
          blades: Math.round(rnd(2.6, 4.4)),
          phase: rnd(0, TAU),
          tint: i % 3 === 1 ? 1 : 0,
        });
      }

      for (let i = 0; i < 13; i++) {
        const vent = i >= 8 ? (i % 2 === 0 ? { x: 284, y: 292 } : { x: 38, y: 296 }) : null;
        bubbles.push({
          x: vent ? vent.x + rnd(-6, 6) : rnd(14, W - 14),
          y: vent ? rnd(250, 288) : rnd(30, 286),
          r: rnd(1, 2.6),
          v: rnd(9, 22),
          phase: rnd(0, TAU),
          ventX: vent ? vent.x : 0,
          ventY: vent ? vent.y : 0,
        });
      }
      for (let i = 0; i < 22; i++) {
        dust.push({ x: rnd(0, W), y: rnd(44, 286), vx: rnd(-3, 3), vy: rnd(1.2, 4), phase: rnd(0, TAU) });
      }
      for (let i = 0; i < 2; i++) {
        jelly.push({ x: rnd(50, 270), y: rnd(70, 220), r: rnd(8, 12), phase: rnd(0, TAU) });
      }
    }

    rebuild();

    /* ------------------------------ 背景水 ------------------------------ */

    function drawWater(t) {
      for (let y = 0; y < H; y += 2) rect(0, y, W, 2, waterAt(y + 1));

      // 水面亮带与荡漾的光纹
      rect(0, 0, W, 2, mix(waterAt(0), WHITE, 0.4));
      rect(0, 2, W, 5, mix(waterAt(4), WHITE, 0.18));
      for (let i = 0; i < 4; i++) {
        const base = 9 + i * 8;
        ctx.strokeStyle = css(mix(waterAt(base), WHITE, 0.3 - i * 0.055));
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 8) {
          const yy = base + Math.sin(x * 0.062 + t * 1.1 + i * 1.7) * 1.6 + Math.sin(x * 0.023 - t * 0.8) * 1.2;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }

      // 斜射入水的光柱：沿深度分段，与当地水色混合后填成梯形，边缘干净
      for (let i = 0; i < 3; i++) {
        const x0 = 22 + i * 106 + Math.sin(t * 0.15 + i * 2.1) * 11;
        const lean = 20 + i * 8;
        const len = 196 + i * 18;
        for (let s = 0; s < 3; s++) {
          const f0 = s / 3;
          const f1 = (s + 1) / 3;
          const y0 = len * f0;
          const y1 = len * f1;
          const xa = x0 + lean * f0;
          const xb = x0 + lean * f1;
          const wa = (4 + f0 * 14) / 2;
          const wb = (4 + f1 * 14) / 2;
          const c = mix(waterAt((y0 + y1) / 2), [120, 220, 238], 0.09 * (1 - f1 * 0.9));
          tri(xa - wa, y0, xa + wa, y0, xb + wb, y1, c);
          tri(xa - wa, y0, xb + wb, y1, xb - wb, y1, c);
        }
      }
    }

    /* --------------------------- 沙床 / 岩石 --------------------------- */

    function drawReef() {
      // 沙床：先铺三段横向沙体，再用逐列小矩形做出起伏的沙丘边缘
      const baseTop = SAND_Y + 6;
      rect(0, baseTop, W, 6, SAND[0]);
      rect(0, baseTop + 6, W, 10, SAND[1]);
      rect(0, baseTop + 16, W, H - baseTop - 16, SAND[2]);
      for (let x = 0; x < W; x += 4) {
        const top = sandTop[x];
        if (top < baseTop) rect(x, top, 4, baseTop - top, SAND[0]);
      }
      // 沙粒微光与暗斑
      for (let k = 0; k < 30; k++) {
        const x = (k * 97 + 13) % W;
        const y = sandTop[x] + 4 + ((k * 43) % 26);
        pixel(x, y, k % 3 ? mix(SAND[0], WHITE, 0.35) : mix(SAND[1], INK, 0.3));
      }
      // 沙面水光波纹
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = css(mix(SAND[0], WHITE, 0.2 - i * 0.05));
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x <= W; x += 16) {
          const xi = Math.min(x, W - 1);
          const yy = sandTop[xi] + 5 + i * 6 + Math.sin(x * 0.09 + i * 1.9) * 1.2;
          if (x === 0) ctx.moveTo(x, yy);
          else ctx.lineTo(x, yy);
        }
        ctx.stroke();
      }
      // 海星与贝壳
      starfish(112, sandTop[112] + 13, 5, CORAL[1]);
      starfish(238, sandTop[238] + 11, 4, CORAL[0]);
      shell(66, sandTop[66] + 9);
      shell(196, sandTop[196] + 15);

      // 岩石（叠圆剪影 + 顶缘受光）
      rockCluster(44, 318, 46, 26);
      rockCluster(270, 320, 52, 30);
      rockCluster(158, 322, 32, 18);

      // 珊瑚
      coralFan(16, sandTop[16] + 3, 1, 0);
      coralFan(W - 18, sandTop[W - 18] + 5, -1, 1);
      coralFan(W - 58, sandTop[W - 58] + 2, -0.6, 0);
    }

    function rockCluster(cx, baseY, w, h) {
      const bumps = [
        [0, 0, 0.62, 0.6],
        [-0.28, -0.3, 0.38, 0.42],
        [0.26, -0.16, 0.34, 0.44],
      ];
      for (const [ox, oy, rw, rh] of bumps) {
        ellipse(cx + ox * w, baseY - h * 0.5 + oy * h, w * rw, h * rh, ROCK[0]);
      }
      // 顶缘弧光
      for (const [ox, oy, rw, rh] of bumps) {
        const bx = cx + ox * w;
        const by = baseY - h * 0.5 + oy * h;
        for (let i = 0; i < 4; i++) {
          const a0 = Math.PI + (i / 4) * Math.PI * 0.7 - 0.15;
          const a1 = Math.PI + ((i + 1) / 4) * Math.PI * 0.7 - 0.15;
          line(
            bx + Math.cos(a0) * w * rw, by + Math.sin(a0) * h * rh,
            bx + Math.cos(a1) * w * rw, by + Math.sin(a1) * h * rh,
            i < 2 ? ROCK[2] : ROCK[1],
          );
        }
      }
    }

    function coralFan(x, y, dir, tone) {
      const c = CORAL[tone];
      for (let i = 0; i < 5; i++) {
        const a = -0.25 - i * 0.2;
        const len = 13 + ((i * 7) % 13);
        const x1 = x + Math.sin(a) * len * dir;
        const y1 = y - Math.cos(a) * len;
        line(x, y, x1, y1, c, 2);
        line(x1, y1, x1 + Math.sin(a + 0.45) * 5 * dir, y1 - 6, mix(c, WHITE, 0.2), 1);
        pixel(x1, y1, mix(c, WHITE, 0.65));
      }
    }

    function starfish(x, y, r, c) {
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * TAU) / 5;
        const x1 = x + Math.cos(a) * r;
        const y1 = y + Math.sin(a) * r * 0.6;
        line(x, y, x1, y1, c, 2);
        pixel(x1, y1, mix(c, WHITE, 0.4));
      }
      pixel(x, y, mix(c, WHITE, 0.6));
    }

    function shell(x, y) {
      const c = [236, 206, 214];
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI / 2 + (i - 1.5) * 0.28;
        line(x, y, x + Math.cos(a) * 6, y + Math.sin(a) * 6, c, 1);
      }
      line(x - 5, y + 1, x + 5, y + 1, mix(c, INK, 0.35), 1);
    }

    /* ------------------------------- 海草 ------------------------------- */

    function drawKelp(t) {
      const tt = t * speed();
      for (const pl of plants) {
        for (let b = 0; b < pl.blades; b++) {
          const baseX = pl.x + (b - (pl.blades - 1) / 2) * 5;
          const baseY = sandTop[clamp(Math.round(baseX), 0, W - 1)] + 3;
          const h = pl.h * (b === 0 ? 1 : 0.74);
          const phase = pl.phase + b * 1.6;
          const lean = (b - (pl.blades - 1) / 2) * 17;
          const segs = 9;
          let px = baseX;
          let py = baseY;
          for (let s = 1; s <= segs; s++) {
            const k = s / segs;
            const xx = baseX + Math.sin(tt * 0.7 + phase + k * 2.3) * (1.4 + k * k * 9.5) + lean * k * k;
            const yy = baseY - h * k;
            const c = mix(KELP[pl.tint ? 1 : 0], KELP[2], k * 0.8);
            line(px, py, xx, yy, c, k < 0.45 ? 2 : 1);
            px = xx;
            py = yy;
          }
          // 发光尖端
          pixel(px, py, KELP[2]);
          pixel(px + 1, py, mix(KELP[2], WHITE, 0.45));
        }
      }
    }

    /* ------------------------------- 鲸鲨 ------------------------------- */

    function drawShark(t, k) {
      const s = shark;
      if (!s.active) {
        if (t > s.next) {
          s.active = true;
          s.dir = Math.random() > 0.5 ? 1 : -1;
          s.x = s.dir > 0 ? -80 : W + 80;
          s.y = rnd(96, 150);
          s.phase = rnd(0, TAU);
        }
        return;
      }
      s.x += s.dir * 12 * speed() * k;
      if ((s.dir > 0 && s.x > W + 90) || (s.dir < 0 && s.x < -90)) {
        s.active = false;
        s.next = t + rnd(16, 30);
        return;
      }
      const d = s.dir;
      const x = s.x;
      const y = s.y + Math.sin(t * 0.5 + s.phase) * 3;
      const span = 46;
      const ry = 13;
      const body = [7, 32, 42];
      const bump = [10, 44, 54];
      // 尾鳍
      tri(x - d * span * 0.82, y, x - d * span * 1.34, y - 10, x - d * span * 0.98, y, body);
      tri(x - d * span * 0.82, y, x - d * span * 0.98, y, x - d * span * 1.34, y + 10, body);
      // 背鳍 / 胸鳍
      tri(x - d * span * 0.18, y - ry * 0.72, x + d * span * 0.1, y - ry * 1.85, x + d * span * 0.34, y - ry * 0.62, body);
      tri(x + d * span * 0.02, y + ry * 0.5, x - d * span * 0.3, y + ry * 1.45, x + d * span * 0.3, y + ry * 0.55, body);
      // 身体
      ellipse(x, y, span * 0.88, ry, body);
      ellipse(x + d * span * 0.06, y + ry * 0.42, span * 0.6, ry * 0.38, bump);
      line(x - d * span * 0.5, y - ry * 0.8, x + d * span * 0.55, y - ry * 0.6, bump, 1);
      // 斑点
      const spots = [[-0.5, -0.15], [-0.32, 0.28], [-0.12, -0.36], [0.1, 0.08], [0.26, -0.2], [0.42, 0.3], [-0.62, 0.1], [0.02, 0.4]];
      for (const [sx, sy] of spots) pixel(x + sx * span, y + sy * ry, [74, 158, 164]);
      pixel(x + d * span * 0.8, y - ry * 0.18, [3, 12, 18]);
    }

    /* ------------------------------ 水母 ------------------------------ */

    function drawJelly(t, k, accent) {
      for (const j of jelly) {
        j.y -= 5.5 * speed() * k;
        j.x += Math.sin(t * 0.5 + j.phase) * 0.12;
        if (j.y < 44) {
          j.y = 286;
          j.x = rnd(30, 290);
          j.r = rnd(8, 12);
        }
        const R = j.r;
        const pulse = 0.92 + 0.08 * Math.sin(t * 2.1 + j.phase);
        const x = j.x;
        const y = j.y;
        const bg = waterAt(y);
        // 呼吸光晕（比水体更亮，边缘逐层变淡）
        ellipse(x, y, R * 2.2, R * 1.3, mix(bg, accent, 0.1));
        ellipse(x, y, R * 1.55, R * 0.95, mix(bg, accent, 0.2));
        // 触须
        for (let kk = 0; kk < 4; kk++) {
          let px = x - R * 0.6 + kk * R * 0.4;
          let py = y + 1;
          for (let s = 1; s <= 7; s++) {
            const nx = px + Math.sin(t * 2.2 + j.phase + kk * 1.4 + s * 0.9) * 1.1;
            const ny = py + 4 + s * 0.5;
            line(px, py, nx, ny, mix(bg, accent, 0.55 - s * 0.05), 1);
            px = nx;
            py = ny;
          }
        }
        // 伞盖（上半椭圆，逐行填充）
        const ry = R * 0.92;
        for (let dy = -Math.round(ry); dy <= 0; dy++) {
          const hw = R * pulse * Math.sqrt(Math.max(0, 1 - (dy / ry) * (dy / ry)));
          if (hw > 0.4) rect(x - hw, y + dy, hw * 2, 1, mix(accent, WHITE, 0.45));
        }
        // 内芯与伞沿高光
        ellipse(x, y - ry * 0.45, R * 0.46 * pulse, ry * 0.45, mix(accent, WHITE, 0.8));
        rect(x - R * pulse, y, R * 2 * pulse, 1, mix(accent, WHITE, 0.3));
      }
    }

    /* ------------------------------- 鱼 ------------------------------- */

    function drawFish(t, k) {
      for (const f of fish) {
        f.x += f.dir * f.vx * speed() * k;
        if (f.dir > 0 && f.x > W + 26) f.x = -26;
        else if (f.dir < 0 && f.x < -26) f.x = W + 26;
        const sp = f.species;
        const x = f.x;
        const y = f.baseY + Math.sin(t * 0.9 + f.phase) * 3.5 + Math.sin(t * 0.37 + f.phase * 1.7) * 2;
        const d = f.dir;
        const s = f.size;
        const wag = Math.sin(t * (6.5 + s * 0.4) + f.phase) * (s * 0.4);
        const pack = FISH_PACKS[sp] || FISH_PACKS[0];
        pack.draw(ctx, { x, y, dir: d, size: s, wag });
      }
    }

    /* ---------------------------- 气泡 / 微粒 ---------------------------- */

    function drawBubbles(k) {
      for (const b of bubbles) {
        b.y -= b.v * speed() * k;
        b.x += Math.sin(b.y * 0.05 + b.phase) * 0.5;
        if (b.y < 24) {
          const vent = b.ventX > 0;
          b.y = vent ? b.ventY - rnd(0, 12) : 288;
          b.x = vent ? b.ventX + rnd(-8, 8) : rnd(16, W - 16);
          b.r = rnd(1, 2.6);
          b.v = rnd(9, 22);
        }
        ring(b.x, b.y, b.r, mix(waterAt(b.y), BUBBLE, 0.62));
        if (b.r > 1.6) pixel(b.x - 1, b.y - 1, mix(BUBBLE, WHITE, 0.7));
      }
    }

    function drawDust(t, k, fg) {
      for (const d of dust) {
        d.x += d.vx * k;
        d.y += d.vy * k * 0.35;
        if (d.y > 288) d.y = 44;
        if (d.x < 0) d.x = W;
        if (d.x > W) d.x = 0;
        const tw = 0.5 + 0.5 * Math.sin(t * 1.6 + d.phase);
        pixel(d.x, d.y, mix(waterAt(d.y), fg, 0.2 + tw * 0.4));
      }
    }

    /* -------------------------------- 帧 -------------------------------- */

    function draw(now, dt) {
      const t = now / 1000;
      const k = clamp(dt, 0, 60) / 1000;
      const accent = rgb(p.accent || '#FF2D95');
      const fg = rgb(p.fg || '#26F7FF');

      drawWater(t);
      drawShark(t, k);
      drawReef();
      drawKelp(t);
      drawBubbles(k);
      drawDust(t, k, fg);
      drawJelly(t, k, accent);
      drawFish(t, k);
    }

    return {
      setParams(next) {
        const before = `${p.fish}|${p.plants}`;
        p = { ...p, ...next };
        if (`${p.fish}|${p.plants}` !== before) rebuild();
      },
      draw,
    };
  },
};
