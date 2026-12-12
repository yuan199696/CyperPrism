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
  tagline: '深海霓虹线稿 · 摆尾游鱼 · 可选水母',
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

    /* ------------------------------- 状态 ------------------------------- */

    const fishes = [];
    const school = { x: 0, y: 150, dir: 1, phase: 0, members: [] };
    const bubbles = [];
    const dust = [];
    const jellies = [];
    const giant = { active: false, x: 0, y: 120, dir: -1, size: 13, len: 58, next: 6, phase: 0 };

    function rebuild() {
      fishes.length = 0;
      bubbles.length = 0;
      dust.length = 0;

      const n = clamp(Math.round(p.fish), 2, 10);
      let bigN = Math.min(n, Math.max(1, Math.round(n * 0.55)));
      let schoolN = n - bigN;
      if (schoolN === 1) {
        bigN = n;
        schoolN = 0;
      }

      for (let i = 0; i < bigN; i++) {
        const size = rnd(6.2, 10.0);
        fishes.push({
          size,
          len: size * rnd(3.8, 4.4),
          x: rnd(-30, W + 10),
          baseY: rnd(50, H - 56),
          y: 0,
          phase: rnd(0, TAU),
          dir: Math.random() > 0.5 ? 1 : -1,
          vx: (10.5 + (15 - size) * 1.35) * (Math.random() > 0.5 ? 1 : 0.9),
          ci: i,
        });
      }

      school.members = [];
      if (schoolN > 0) {
        school.dir = 1;
        school.x = -40;
        school.y = rnd(90, H - 90);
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

    function drawBigFish(t) {
      for (const f of fishes) {
        f.y = f.baseY + Math.sin(t * 1.1 + f.phase) * 5 + Math.sin(t * 0.43 + f.phase * 1.6) * 2.5;
        const [a, b] = fishPair(f.ci);
        drawLineFish(f.x, f.y, f.size, f.len, f.dir, f.phase, a, b, t);
      }
    }

    function drawSchool(t, k) {
      if (!school.members.length) return;
      school.x += school.dir * 22 * speed() * k;
      if (school.x > W + 70) {
        school.x = -70;
        school.y = 90 + Math.random() * (H - 180);
      }
      school.y += Math.sin(t * 0.9 + school.phase) * 0.06;
      for (const m of school.members) {
        const [a, b] = fishPair(m.ci);
        drawLineFish(
          school.x + m.dx, school.y + m.dy, m.size, m.size * 3.3,
          school.dir, m.phase, a, b, t, true,
        );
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
      for (const f of fishes) {
        f.x += f.dir * f.vx * speed() * k;
        if (f.dir > 0 && f.x > W + 46) f.x = -46;
        else if (f.dir < 0 && f.x < -46) f.x = W + 46;
      }
      drawSchool(t, k);
      drawBubbles(k);
      drawDust(t, k);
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
      draw,
    };
  },
};
