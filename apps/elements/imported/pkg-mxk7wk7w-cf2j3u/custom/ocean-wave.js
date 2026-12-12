/**
 * 海浪元素包（独立 .CPE 源码）。
 *
 * 为了兼容当前 CyberPrism 元素库，这个包使用 kind = 12、style = 1
 * 作为“导入式海浪”的载体；不会出现在内置元素库调色板中，导入后才会
 * 出现在自定义分类里。
 *
 * 可配置：
 * - 单色 / 渐变浪色
 * - 拍打频率 speed
 * - 浪高 size
 * - 浪层数 count
 * - 海平面 y / 相位 phase
 */
export const meta = {
  kind: 12,
  style: 1,
  species: 0,
  id: 'ocean-wave',
  uid: 'CP_e7eaf88759cedec20ef09ee35f3ae65b_OceanWave9c4T2mQ',
  label: '海浪',
  group: '共创',
  hint: '逼真海浪 · 单色/渐变 · 拍打频率 · 浪高',
};

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hash32 = (n) => {
  let h = Math.imul(n | 0, 2654435761);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
};
const rgba = (rgb, alpha) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;

export function draw(ctx, {
  x = 160,
  y = 300,
  size = 95,
  count = 4,
  speed = 1,
  phase = 0,
  colorA = [53, 240, 208],
  colorB = [11, 79, 158],
  t = 0,
  alpha = 1,
  width = 320,
  height = 320,
} = {}) {
  const layers = clamp(Math.round(Number(count) || 4), 1, 8);
  const amp = Math.max(4, clamp(Number(size) || 95, 10, 200) * 0.26);
  const beat = Number(t) * Number(speed || 1) * 1.35 + Number(phase || 0);
  const waterAlpha = clamp(Number(alpha) || 1, 0.15, 1);
  const waveAt = (u, layer, phaseShift) => {
    const theta = u * TAU;
    const a = amp * (0.55 + 0.45 * (1 - layer / Math.max(1, layers - 1)));
    return y
      + (layer - (layers - 1) * 0.5) * size * 0.13
      + Math.sin(theta * 3 + phaseShift) * a
      + Math.sin(theta * 7 - phaseShift * 1.35 + layer * 1.7) * a * 0.28
      + Math.sin(theta * 11 + phaseShift * 0.7 - layer * 0.9) * a * 0.12;
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  for (let layer = layers - 1; layer >= 0; layer -= 1) {
    const mix = layers > 1 ? layer / (layers - 1) : 0;
    const rgb = [
      Math.round(colorB[0] + (colorA[0] - colorB[0]) * mix),
      Math.round(colorB[1] + (colorA[1] - colorB[1]) * mix),
      Math.round(colorB[2] + (colorA[2] - colorB[2]) * mix),
    ];
    const phaseShift = beat + layer * 1.55;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let px = 0; px <= width; px += 2) {
      ctx.lineTo(px, waveAt(px / width, layer, phaseShift));
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = rgba(rgb, waterAlpha * (0.58 + 0.34 * (1 - mix)));
    ctx.fill();

    const crest = [
      Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * 0.62)),
      Math.min(255, Math.round(rgb[1] + (255 - rgb[1]) * 0.62)),
      Math.min(255, Math.round(rgb[2] + (255 - rgb[2]) * 0.62)),
    ];
    ctx.beginPath();
    for (let px = 0; px <= width; px += 2) {
      const py = waveAt(px / width, layer, phaseShift);
      if (px === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = rgba(crest, waterAlpha * (0.18 + 0.28 * mix));
    ctx.lineWidth = layer === 0 ? 1.8 : 1;
    ctx.stroke();

    for (let k = 0; k < 7 + Math.round(mix * 9); k += 1) {
      const u = ((k * 0.618033 + layer * 0.137 + Math.sin(beat * 0.17 + k) * 0.02) % 1 + 1) % 1;
      const h = hash32(layer * 97 + k * 31 + Math.floor(t * 7));
      const py = waveAt(u, layer, phaseShift);
      const fx = u * width + ((h % 11) - 5) * 1.2;
      const fy = py - 1 + ((h >>> 8) % 4) + Math.sin(beat * 1.7 + k * 2.1) * 1.8;
      ctx.fillStyle = `rgba(245,250,255,${(waterAlpha * 0.42 * (0.35 + 0.65 * ((h >>> 16) % 100) / 100)).toFixed(3)})`;
      ctx.fillRect(Math.round(fx), Math.round(fy), 1 + (h % 2), 1);
    }
  }
  for (let i = 0; i < 22; i += 1) {
    const u = ((i * 0.381966 + Math.sin(beat * 0.23 + i) * 0.04) % 1 + 1) % 1;
    const h = hash32(i * 131 + Math.floor(t * 9));
    const life = ((h >>> 8) % 100) / 100;
    if (life < 0.35) continue;
    const sy = waveAt(u, 0, beat) - 2 - ((h >>> 12) % 12) * (0.4 + life * 0.8);
    ctx.fillStyle = `rgba(235,250,255,${(waterAlpha * 0.22 * life).toFixed(3)})`;
    ctx.fillRect(Math.round(u * width + ((h % 13) - 6) * 1.3), Math.round(sy), 1, 1);
  }
  ctx.restore();
}

/* __CYBERPRISM_RUNTIME_BEGIN__ */
export const CYBERPRISM_RUNTIME = {"version":1,"dynamic":true,"jsEntry":"draw","cppEntry":"elOceanWave","cppArgs":[{"param":"y"},{"param":"size","cast":"int"},{"param":"count","cast":"int"},{"param":"lineColorA","color":true},{"param":"lineColorB","color":true},{"builtin":"tt"},{"param":"speed","cast":"float"},{"param":"phase","cast":"float"}],"display":{"icon":"🌊","accent":"#35F0D0","summary":"浪高 {size}px · {count} 层"},"params":[{"key":"lineMode","label":"浪色模式","type":"select","default":"gradient","ui":{"control":"select","width":"full"},"options":[{"value":"solid","label":"单色"},{"value":"gradient","label":"渐变"}]},{"key":"lineColorA","label":"近处浪色","type":"color","default":"#35F0D0","ui":{"width":"half"}},{"key":"lineColorB","label":"远处浪色","type":"color","default":"#0B4F9E","ui":{"width":"half"}},{"key":"size","label":"浪高","type":"number","min":10,"max":200,"step":1,"default":95,"ui":{"control":"slider","width":"full","unit":"px","accent":"#35F0D0"}},{"key":"speed","label":"拍打频率","type":"number","min":0.2,"max":3,"step":0.1,"default":1,"ui":{"control":"slider","width":"full","unit":"x"}},{"key":"count","label":"浪层数","type":"number","min":1,"max":8,"step":1,"default":4,"ui":{"control":"slider","width":"full","unit":"层"}},{"key":"y","label":"海平面 Y","type":"number","min":0,"max":319,"step":1,"default":300,"ui":{"control":"slider","width":"full","unit":"px"}},{"key":"phase","label":"相位","type":"number","min":0,"max":6.3,"step":0.1,"default":0,"ui":{"control":"slider","width":"full"}}]};
/* __CYBERPRISM_RUNTIME_END__ */
