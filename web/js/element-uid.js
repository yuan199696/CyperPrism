/**
 * Element UID 规则：
 *   CP_<分类路径 MD5>_<16 位随机串>
 *
 * 分类路径使用 / 归一化后计算 MD5，最终 UID 全部为 ASCII。
 */

const SUFFIX_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const UID_PATTERN = /^CP_([0-9a-f]{32})_([A-Za-z0-9]{16})$/;
const LEGACY_UID_PATTERN = /^(.+)&([A-Za-z0-9]{16})$/;

const MD5_SHIFT = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = Array.from({ length: 64 }, (_, index) =>
  Math.floor(Math.abs(Math.sin(index + 1)) * 0x100000000) >>> 0);

export function randomSuffix(length = 16) {
  let value = '';
  for (let i = 0; i < length; i += 1) value += SUFFIX_ALPHABET[Math.floor(Math.random() * SUFFIX_ALPHABET.length)];
  return value;
}

export function normalizeCategoryPath(categoryPath) {
  return (Array.isArray(categoryPath) ? categoryPath : [])
    .map((part) => String(part || '').trim())
    .filter(Boolean);
}

/** 标准 MD5（UTF-8 输入，小写 32 位 hex）。 */
export function md5Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
  const buffer = new Uint8Array(paddedLength);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  view.setUint32(paddedLength - 8, bitLength >>> 0, true);
  view.setUint32(paddedLength - 4, Math.floor(bitLength / 0x100000000), true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let offset = 0; offset < paddedLength; offset += 64) {
    const words = new Array(16);
    for (let i = 0; i < 16; i += 1) words[i] = view.getUint32(offset + i * 4, true);
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + MD5_K[i] + words[g]) | 0;
      A = D;
      D = C;
      C = B;
      const rotate = MD5_SHIFT[i];
      B = (B + ((F << rotate) | (F >>> (32 - rotate)))) | 0;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const digest = new Uint8Array(16);
  const digestView = new DataView(digest.buffer);
  [a0, b0, c0, d0].forEach((word, index) => digestView.setUint32(index * 4, word >>> 0, true));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function categoryHash(categoryPath) {
  return md5Hex(normalizeCategoryPath(categoryPath).join('/'));
}

export function categoryUidPrefix(categoryPath) {
  return `CP_${categoryHash(categoryPath)}_`;
}

export function createElementUid(categoryPath, suffix = randomSuffix()) {
  return `${categoryUidPrefix(categoryPath)}${suffix}`;
}

export function isElementUid(uid) {
  return UID_PATTERN.test(String(uid || ''));
}

export function validElementUidForCategory(uid, categoryPath) {
  const text = String(uid || '');
  const prefix = categoryUidPrefix(categoryPath);
  if (!text.startsWith(prefix)) return false;
  return /^[A-Za-z0-9]{16}$/.test(text.slice(prefix.length));
}

/** 旧格式：分类路径用 & 连接，最后一段为 16 位随机串。 */
export function parseLegacyElementUid(uid) {
  const match = String(uid || '').match(LEGACY_UID_PATTERN);
  if (!match) return null;
  const parts = match[1].split('&').map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  return { categoryPath: parts, suffix: match[2] };
}

/** 旧 UID → 新 UID，保留原随机后缀，方便确定性迁移。 */
export function migrateLegacyElementUid(uid) {
  const parsed = parseLegacyElementUid(uid);
  if (!parsed) return '';
  return createElementUid(parsed.categoryPath, parsed.suffix);
}
