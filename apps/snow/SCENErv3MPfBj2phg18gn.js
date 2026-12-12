import { W, H, TAU, clamp } from '../_kit.js';

/* ==========================================================================
   冬雪 · Silent Pines
   --------------------------------------------------------------------------
   雪山、松林、被月光照亮的雪坡，远处一间亮着暖窗的小木屋，雪片分三层飘落。
   配色是冷蓝夜色 + 一扇暖窗，构图安静，没有多余元素。
   与固件使用同一套图元与参数（fg/accent 会参与调色），浏览器预览即屏幕近似。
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

/* 夜空渐变（y → 颜色） */
const SKY_STOPS = [
  [0, [3, 6, 13]],
  [110, [7, 20, 34]],
  [205, [11, 32, 49]],
  [320, [8, 19, 30]],
];

const MOON = { x: 250, y: 52, r: 11 };

/* 远山 / 近山：用三角形拼出山脊，再在山尖盖一层雪 */
const FAR_PEAKS = [
  [-14, 210], [34, 168], [82, 202], [134, 160],
  [182, 198], [232, 170], [282, 201], [330, 176],
];
const NEAR_PEAKS = [
  [-18, 238], [26, 218], [70, 240], [114, 221],
  [162, 242], [208, 223], [254, 243], [300, 227], [338, 241],
];

/* 松树：x / 高度 / 层次（0 远景 1 中景 2 前景） */
const PINES = [
  [10, 34, 0], [38, 30, 0], [118, 38, 0], [146, 32, 0], [176, 37, 0],
  [206, 31, 0], [236, 38, 0], [266, 33, 0], [296, 35, 0], [318, 29, 0],
  [126, 58, 1], [156, 50, 1], [190, 62, 1], [222, 54, 1], [252, 66, 1], [282, 58, 1],
  [26, 112, 2], [298, 96, 2], [14, 66, 2], [314, 74, 2],
];

/* 雪坡上的闪光点（相对位置） */
const SPARKS = [
  [24, 8, 0.0], [64, 3, 2.1], [118, 12, 4.3], [186, 6, 1.2],
  [236, 14, 3.4], [286, 5, 5.1], [152, 18, 0.8],
];

const CABIN = { x: 78, w: 34, h: 20 };

function skyAt(y) {
  y = clamp(y, 0, H - 1);
  for (let i = 1; i < SKY_STOPS.length; i++) {
    if (y <= SKY_STOPS[i][0]) {
      const [y0, c0] = SKY_STOPS[i - 1];
      const [y1, c1] = SKY_STOPS[i];
      return mix(c0, c1, (y - y0) / (y1 - y0));
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1];
}

function groundBase(x) {
  return 236 + Math.sin(x * 0.017 + 0.9) * 16 + Math.sin(x * 0.043 + 2.0) * 6;
}

export default {
  id: 'snow',
  order: 8,
  type: 'SCENErv3MPfBj2phg18gn',
  sceneId: 'snow',
  sceneUid: 'SCENErv3MPfBj2phg18gn',
  name: '冬雪',
  en: 'Silent Pines',
  category: 'motion',
  boards: ['esp8266', 'esp32', 'esp32s3'],
  badge: 'SNOW',
  glyph: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"></path><path d="M12 6l-2-2M12 6l2-2M12 18l-2 2M12 18l2 2M7.6 9.5L5 9M7.6 9.5L7 6.7M16.4 14.5L19 15M16.4 14.5L17 17.3M7.6 14.5L5 15M7.6 14.5L7 17.3M16.4 9.5L19 9M16.4 9.5L17 6.7"></path></svg>`,
  tagline: '雪夜松林 · 月光雪坡 · 暖窗小屋',
  defaults: {
    fps: 30,
    brightness: 100,
    fg: '#EAF7FF',
    accent: '#8FD8FF',
    stars: 46,
    snowAccum: 55,
    snowClear: 0,
    snowman: 1,
    snowflakes: 64,
    speed: 1,
  },
  controls: [
    { key: 'fps', label: '渲染帧率', min: 10, max: 60, step: 1, suffix: ' fps' },
    { key: 'snowflakes', label: '雪花数量', min: 20, max: 140, step: 2 },
    { key: 'speed', label: '飘落速度', min: 0.3, max: 2.4, step: 0.1, suffix: '×' },
    { key: 'snowAccum', label: '积雪厚度', min: 0, max: 100, step: 1, suffix: '%' },
    { key: 'snowClear', label: '积满自动清除', type: 'toggle' },
    { key: 'snowman', label: '林间小屋', type: 'toggle' },
  ],

  createScene(ctx, initial) {
    let p = { ...initial };
    const speed = () => clamp(Number(p.speed) || 1, 0.3, 2.4);
    const rnd = (a, b) => a + Math.random() * (b - a);

    /* ------------------------------ 图元 ------------------------------ */

    const rect = (x, y, w, h, c) => {
      if (w <= 0 || h <= 0) return;
      ctx.fillStyle = css(c);
      ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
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
    const tri = (x1, y1, x2, y2, x3, y3, c) => {
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.moveTo(Math.round(x1), Math.round(y1));
      ctx.lineTo(Math.round(x2), Math.round(y2));
      ctx.lineTo(Math.round(x3), Math.round(y3));
      ctx.closePath();
      ctx.fill();
    };
    const circle = (x, y, r, c) => {
      if (r <= 0) return;
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    };
    const ellipse = (x, y, rx, ry, c) => {
      if (rx <= 0 || ry <= 0) return;
      ctx.fillStyle = css(c);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
      ctx.fill();
    };

    /* ------------------------------ 状态 ------------------------------ */

    let maxAccum = 34;
    const accum = new Float32Array(W);
    let flakes = [];
    let stars = [];
    let snowmanShown = false;

    const accumPx = () => Math.round((clamp(Number(p.snowAccum) || 0, 0, 100) / 100) * 34);

    function groundTop(x) {
      x = clamp(Math.round(x), 0, W - 1);
      const t = groundBase(x) - accum[x];
      return Math.max(150, Math.min(H - 6, Math.round(t)));
    }

    function rebuildStars() {
      stars = [];
      const count = clamp(Math.round(Number(p.stars) || 46), 20, 110);
      for (let i = 0; i < count; i++) {
        const x = rnd(4, W - 4);
        const y = rnd(6, 176);
        const dx = x - MOON.x;
        const dy = y - MOON.y;
        if (dx * dx + dy * dy < 42 * 42) { i--; continue; }
        stars.push({ x, y, b: rnd(0.18, 0.85), s: Math.random() > 0.9 ? 2 : 1 });
      }
    }

    function respawn(f, topOnly) {
      f.x = rnd(0, W - 1);
      f.y = topOnly ? rnd(-14, 0) : rnd(-8, H * 0.7);
      f.z = rnd(0.1, 0.62);
      f.phase = rnd(0, TAU);
      f.base = 1 + Math.floor(Math.random() * 3);
    }

    function rebuildFlakes() {
      flakes = [];
      const count = clamp(Math.round(Number(p.snowflakes) || 64), 10, 140);
      for (let i = 0; i < count; i++) {
        const f = {};
        respawn(f, false);
        flakes.push(f);
      }
    }

    function resetSnow() {
      accum.fill(0);
      maxAccum = accumPx();
      snowmanShown = false;
    }

    function deposit(f) {
      if (maxAccum <= 0) return;
      const xi = clamp(Math.round(f.x), 0, W - 1);
      const rad = 2 + (f.base >> 1);
      const amt = 1 + f.base;
      for (let d = -rad; d <= rad; d++) {
        const idx = xi + d;
        if (idx < 0 || idx >= W) continue;
        const w = 1 - Math.abs(d) / (rad + 0.7);
        accum[idx] = Math.min(maxAccum, accum[idx] + Math.max(1, Math.round(amt * w)));
      }
    }

    /* ------------------------------ 背景 ------------------------------ */

    function drawSky() {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      for (const [y, c] of SKY_STOPS) g.addColorStop(y / H, css(c));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    function drawStars() {
      for (const s of stars) {
        const c = mix(skyAt(s.y), [236, 246, 255], 0.25 + s.b * 0.7);
        pixel(s.x, s.y, c);
        if (s.s > 1) {
          pixel(s.x - 1, s.y, mix(c, skyAt(s.y), 0.45));
          pixel(s.x + 1, s.y, mix(c, skyAt(s.y), 0.45));
        }
      }
    }

    function drawMoon() {
      const pale = [214, 230, 248];
      circle(MOON.x, MOON.y, 32, mix(skyAt(MOON.y), pale, 0.035));
      circle(MOON.x, MOON.y, 24, mix(skyAt(MOON.y), pale, 0.06));
      circle(MOON.x, MOON.y, 17, mix(skyAt(MOON.y), pale, 0.10));
      circle(MOON.x, MOON.y, 12, mix(skyAt(MOON.y), pale, 0.34));
      circle(MOON.x, MOON.y, 10, mix(pale, [255, 255, 255], 0.3));
      // 月面阴影细节
      circle(MOON.x - 3, MOON.y + 2, 2, mix(pale, skyAt(MOON.y), 0.22));
      circle(MOON.x + 4, MOON.y - 3, 1, mix(pale, skyAt(MOON.y), 0.2));
      circle(MOON.x + 2, MOON.y + 4, 1, mix(pale, skyAt(MOON.y), 0.16));
    }

    function drawRidge(peaks, baseY, col, capCol, capH) {
      for (const [px, py] of peaks) tri(px - 40, baseY, px, py, px + 40, baseY, col);
      for (const [px, py] of peaks) {
        tri(px - capH * 0.62, py + capH, px, py, px + capH * 0.62, py + capH, capCol);
        tri(px - capH * 0.26, py + capH, px, py, px + capH * 0.26, py + capH,
          mix(capCol, [255, 255, 255], 0.45));
      }
    }

    function drawMountains() {
      drawRidge(FAR_PEAKS, 228, [26, 46, 68], [172, 199, 224], 15);
      drawRidge(NEAR_PEAKS, 252, [18, 36, 56], [206, 225, 242], 13);
    }

    /* ------------------------------ 松树 ------------------------------ */

    function toneColors(tone) {
      if (tone === 0) {
        return {
          trunk: mix([12, 26, 38], [26, 48, 64], 0.2),
          needle: mix([10, 30, 42], [16, 46, 60], 0.35),
          cap: [132, 162, 188],
          lit: [24, 58, 74],
        };
      }
      if (tone === 1) {
        return {
          trunk: [22, 18, 18],
          needle: [11, 38, 52],
          cap: [186, 210, 230],
          lit: [28, 66, 84],
        };
      }
      return {
        trunk: [26, 20, 18],
        needle: [8, 30, 44],
        cap: [226, 240, 252],
        lit: [30, 74, 92],
      };
    }

    function drawPine(x, h, tone) {
      const c = toneColors(tone);
      const baseY = groundBase(x) + 8;
      const trunkH = h * 0.16;
      rect(x - 1, baseY - trunkH, 2, trunkH + 3, c.trunk);
      const tiers = 3;
      for (let i = 0; i < tiers; i++) {
        const topY = baseY - h + i * h * 0.23;
        const th = h * (0.4 - i * 0.05);
        const tw = h * (0.31 - i * 0.055);
        tri(x, topY, x + tw, topY + th, x - tw, topY + th, c.needle);
        // 受光侧
        tri(x, topY, x - tw * 0.62, topY + th * 0.78, x - tw * 0.18, topY + th, c.lit);
        // 枝头积雪
        tri(x, topY - 1, x + tw * 0.54, topY + th * 0.40, x - tw * 0.54, topY + th * 0.40, c.cap);
        tri(x, topY - 1, x + tw * 0.24, topY + th * 0.22, x - tw * 0.24, topY + th * 0.22,
          mix(c.cap, [255, 255, 255], 0.45));
      }
    }

    function drawPines() {
      for (const [x, h, tone] of PINES) {
        if (tone === 0) drawPine(x, h, tone);
      }
      for (const [x, h, tone] of PINES) {
        if (tone === 1) drawPine(x, h, tone);
      }
      for (const [x, h, tone] of PINES) {
        if (tone === 2) drawPine(x, h, tone);
      }
      // 前景树在雪坡上的影子
      ellipse(26, groundTop(26) + 3, 22, 4, mix([90, 118, 146], [36, 58, 82], 0.35));
      ellipse(296, groundTop(296) + 3, 18, 4, mix([90, 118, 146], [36, 58, 82], 0.35));
    }

    /* ------------------------------ 雪地 ------------------------------ */

    function drawGround() {
      const body = [236, 246, 254];
      const low = [208, 226, 242];
      const deep = [162, 189, 214];
      const seam = 258;

      // 雪坡主体：每一列从雪面填到纵深带起点
      for (let x = 0; x < W; x++) {
        const top = groundTop(x);
        const refl = Math.max(0, 1 - Math.abs(x - MOON.x) / 34) * 0.30;
        const c = mix(body, [218, 235, 251], refl);
        pixel(x, top, [250, 253, 255]);
        if (top + 1 < seam) rect(x, top + 1, 1, seam - top - 1, c);
        if ((x * 7 + 3) % 23 === 0 && top + 4 < seam) pixel(x, top + 4, mix(c, low, 0.55));
        if ((x * 5 + 1) % 17 === 0 && top + 2 < seam) pixel(x, top + 2, mix([255, 255, 255], c, 0.35));
      }

      // 由近到远的纵深渐变（1px 行，避免一条生硬的分界）
      for (let y = seam; y < H; y++) {
        const k = (y - seam) / (H - seam);
        const c = k < 0.55 ? mix(body, low, k / 0.55) : mix(low, deep, (k - 0.55) / 0.45);
        rect(0, y, W, 1, c);
      }
    }

    /* ------------------------------ 小屋 ------------------------------ */

    function drawCabin(now) {
      const cx = CABIN.x;
      const gy = groundTop(cx) + 1;
      const bw = CABIN.w;
      const bh = CABIN.h;
      const bx = cx - bw / 2;

      ellipse(cx, gy + 2, 28, 5, mix([120, 146, 172], [46, 70, 96], 0.45));
      rect(bx, gy - bh, bw, bh, [46, 34, 30]);
      rect(bx, gy - bh, 2, bh, [30, 22, 20]);
      // 屋顶 + 积雪
      tri(bx - 6, gy - bh + 1, cx, gy - bh - 16, bx + bw + 6, gy - bh + 1, [38, 32, 34]);
      tri(bx - 5, gy - bh, cx, gy - bh - 14, bx + bw + 5, gy - bh, [226, 240, 252]);
      tri(bx - 3, gy - bh - 1, cx, gy - bh - 12, bx + bw + 3, gy - bh - 1, [246, 251, 255]);
      // 烟囱
      rect(bx + bw - 7, gy - bh - 22, 5, 10, [56, 42, 36]);
      rect(bx + bw - 8, gy - bh - 23, 7, 2, [232, 242, 252]);
      // 暖窗
      rect(cx - 10, gy - bh + 6, 9, 8, [72, 48, 32]);
      rect(cx - 9, gy - bh + 7, 7, 6, [255, 196, 108]);
      rect(cx - 7, gy - bh + 8, 3, 3, [255, 232, 170]);
      rect(cx - 9, gy - bh + 9, 1, 3, [180, 116, 56]);
      // 门
      rect(cx + 5, gy - bh + 9, 7, bh - 9, [52, 36, 30]);
      // 窗口投在雪上的暖光
      rect(cx - 15, gy, 30, 3, mix([232, 243, 252], [224, 170, 96], 0.32));
      rect(cx - 9, gy + 2, 18, 2, mix([232, 243, 252], [224, 170, 96], 0.18));
      // 炊烟
      for (let i = 0; i < 3; i++) {
        const ph = now * 0.0007 + i * 1.9;
        const sx = bx + bw - 5 + Math.sin(ph) * 3;
        const sy = gy - bh - 26 - i * 6;
        circle(sx, sy, 2 + i * 0.7, mix([150, 172, 196], [226, 238, 250], 0.15 + i * 0.12));
      }
      snowmanShown = true;
    }

    /* ------------------------------ 飘雪 ------------------------------ */

    function updateFlakes(now, dt) {
      const k = clamp(dt, 0, 60) / 1000;
      const sp = speed();
      for (const f of flakes) {
        const fall = (9 + 25 * f.z) * sp;
        f.y += fall * k;
        f.x += Math.sin(now * 0.0011 + f.phase) * (6 + 15 * f.z) * sp * k;
        f.z += 0.05 * sp * k;
        if (f.z > 1.25 || f.x < -10 || f.x > W + 10) {
          respawn(f, true);
          continue;
        }
        if (f.y >= groundTop(f.x)) {
          deposit(f);
          respawn(f, true);
        }
      }
    }

    function drawFlake(f) {
      const r = clamp(Math.round(1 + f.z * 2.0), 1, 3);
      const c = mix([128, 162, 194], [246, 252, 255], 0.32 + f.z * 0.68);
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      if (r <= 1) {
        pixel(x, y, c);
      } else if (r === 2) {
        line(x - 1, y, x + 1, y, c);
        line(x, y - 1, x, y + 1, c);
      } else {
        const arm = r + 1;
        line(x - arm, y, x + arm, y, c);
        line(x - arm * 0.7, y - arm * 0.7, x + arm * 0.7, y + arm * 0.7, mix(c, [200, 226, 248], 0.35));
        line(x - arm * 0.7, y + arm * 0.7, x + arm * 0.7, y - arm * 0.7, mix(c, [200, 226, 248], 0.35));
        pixel(x, y, [255, 255, 255]);
        if (r >= 4) {
          line(x - 1, y - arm - 1, x + 1, y - arm - 1, mix(c, [128, 162, 194], 0.4));
        }
      }
    }


    function drawFlakes() {
      flakes.sort((a, b) => a.z - b.z);
      for (const f of flakes) drawFlake(f);
    }

    /* ------------------------------ 闪光 ------------------------------ */

    function drawSparks(now) {
      for (const [dx, dy, ph] of SPARKS) {
        const x = dx;
        const y = groundTop(x) + dy;
        if (y > H - 2) continue;
        const b = 0.25 + 0.75 * Math.max(0, Math.sin(now * 0.0022 + ph));
        const c = mix([226, 240, 252], [255, 255, 255], b);
        pixel(x, y, c);
        if (b > 0.62) {
          pixel(x - 1, y, mix(c, [226, 240, 252], 0.6));
          pixel(x + 1, y, mix(c, [226, 240, 252], 0.6));
          pixel(x, y - 1, mix(c, [226, 240, 252], 0.6));
        }
      }
    }

    /* -------------------------------- 帧 -------------------------------- */

    function draw(now, dt) {
      if (Number(p.snowAccum) !== p._accumPrev) {
        p._accumPrev = Number(p.snowAccum);
        resetSnow();
      }
      if (Number(p.snowClear) && maxAccum > 0) {
        let sum = 0;
        for (let x = 0; x < W; x++) sum += accum[x];
        if (sum / W >= maxAccum * 0.85) resetSnow();
      }

      updateFlakes(now, dt);
      maxAccum = accumPx();

      drawSky();
      drawStars();
      drawMoon();
      drawMountains();
      drawPines();
      drawGround();
      if (Number(p.snowman)) drawCabin(now);
      drawFlakes();
      drawSparks(now);
    }

    function rebuildAll() {
      p._accumPrev = Number(p.snowAccum);
      resetSnow();
      rebuildStars();
      rebuildFlakes();
    }

    rebuildAll();

    return {
      setParams(next) {
        const before = `${p.stars}|${p.snowflakes}|${p.snowAccum}|${p.snowman}`;
        p = { ...p, ...next };
        const after = `${p.stars}|${p.snowflakes}|${p.snowAccum}|${p.snowman}`;
        if (before !== after) {
          if (`${p.stars}|${p.snowflakes}` !== before.split('|').slice(0, 2).join('|')) {
            rebuildStars();
            rebuildFlakes();
          }
          if (Number(p.snowAccum) !== p._accumPrev) {
            p._accumPrev = Number(p.snowAccum);
            resetSnow();
          }
          if (!Number(p.snowman) && snowmanShown) snowmanShown = false;
        }
      },
      draw,
    };
  },
};
