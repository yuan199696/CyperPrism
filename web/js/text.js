/**
 * Text → 320×320 monochrome frame.
 * The browser is the typesetter: the ESP8266 only stores and blits the
 * resulting 1bpp bitmap, so Chinese, logos and any web font work.
 */

export const W = 320;
export const H = 320;

const FALLBACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

/** Render a text composition onto a fresh 320×320 canvas (black background). */
export function renderTextCanvas(params) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  const text = String(params.text ?? '').replace(/\r/g, '');
  const family = params.font || 'Orbitron';
  const color = params.fg || '#26F7FF';
  const tracking = Number(params.tracking) || 0;
  const glow = Math.max(0, Number(params.glow) || 0);

  let size = Math.max(16, Number(params.size) || 64);

  const applyFont = (s) => {
    ctx.font = `600 ${s}px "${family}", ${FALLBACK}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${(tracking * s).toFixed(2)}px`;
  };

  const lines = text.length ? text.split('\n') : [' '];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  applyFont(size);
  let widest = 0;
  for (const line of lines) {
    widest = Math.max(widest, ctx.measureText(line || ' ').width);
  }
  const maxW = W - 28;
  if (widest > maxW) {
    size = Math.max(16, Math.floor(size * (maxW / widest)));
    applyFont(size);
  }

  let lineHeight = size * 1.18;
  let total = lineHeight * lines.length;
  if (total > H - 34) {
    const k = (H - 34) / total;
    size = Math.max(14, Math.floor(size * k));
    lineHeight = size * 1.18;
    total = lineHeight * lines.length;
    applyFont(size);
  }

  const y0 = H / 2 - total / 2 + lineHeight / 2;

  // Glow pass
  if (glow > 0) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    lines.forEach((line, i) => {
      if (!line) return;
      const y = y0 + i * lineHeight;
      ctx.fillText(line, W / 2, y);
      ctx.fillText(line, W / 2, y);
    });
    ctx.restore();
  }

  // Crisp core
  ctx.fillStyle = color;
  lines.forEach((line, i) => {
    if (!line) return;
    ctx.fillText(line, W / 2, y0 + i * lineHeight);
  });

  return canvas;
}

/**
 * Pack a canvas into 1bpp, MSB-first, 40 bytes per row.
 * `mirror` pre-flips the artwork so that the beam-splitter reflection reads
 * correctly to the viewer.
 */
export function packCanvas(source, { mirror = true, threshold = 52 } = {}) {
  const ctx = source.getContext('2d', { willReadFrequently: true });
  const data = ctx.getImageData(0, 0, W, H).data;
  const rowBytes = W / 8;
  const bytes = new Uint8Array(rowBytes * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = mirror ? W - 1 - x : x;
      const i = (y * W + sx) * 4;
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      if (lum > threshold) {
        bytes[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return bytes;
}

export function countInk(bytes) {
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    let v = bytes[i];
    while (v) {
      n += v & 1;
      v >>= 1;
    }
  }
  return n;
}

/** Small helper used by the firmware mock / previews. */
export function hexToRgb(hex) {
  const s = String(hex || '').replace('#', '');
  if (s.length !== 6) return [38, 247, 255];
  return [
    parseInt(s.slice(0, 2), 16),
    parseInt(s.slice(2, 4), 16),
    parseInt(s.slice(4, 6), 16),
  ];
}
