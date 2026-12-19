/**
 * CyberPrism 元素库入口。
 *
 * 按分类组织目录：
 *   basic/      基础图形（圆点 / 圆环 / 横线 / 十字）
 *   nature/     自然（气泡 / 水草 / 星星 / 月亮 / 雪花 / 数据雨 / 山脊 / 松树）
 *   effects/    特效（光晕 / 光绘 / 粒子环 / 刻度环）
 *   creatures/  生物（各种鱼 / 水母 / 蝴蝶）
 *   architecture/ 建筑（小屋）
 */
import { BASIC_PACKS } from './basic/index.js';
import { NATURE_PACKS } from './nature/index.js';
import { EFFECT_PACKS } from './effects/index.js';
import { ARCHITECTURE_PACKS } from './architecture/index.js';
import { CREATURE_PACKS, JELLYFISH_PACK, BUTTERFLY_PACK, CLAY_FISH_PACK } from './creatures/index.js';
import { FISH_PACKS, fishPackFor, drawFishPack } from './creatures/fish/index.js';

const CORE_PACKS = [...BASIC_PACKS, ...NATURE_PACKS, ...EFFECT_PACKS, JELLYFISH_PACK, BUTTERFLY_PACK, CLAY_FISH_PACK, ...ARCHITECTURE_PACKS];
const CORE_BY_KIND = new Map(CORE_PACKS.map((pack) => [pack.kind, pack]));

export {
  BASIC_PACKS,
  NATURE_PACKS,
  EFFECT_PACKS,
  ARCHITECTURE_PACKS,
  CREATURE_PACKS,
  CORE_PACKS,
  CORE_BY_KIND,
  FISH_PACKS,
  fishPackFor,
  drawFishPack,
};

export const ELEMENT_PACKS = {
  basic: BASIC_PACKS,
  nature: NATURE_PACKS,
  effects: EFFECT_PACKS,
  creatures: CREATURE_PACKS,
  architecture: ARCHITECTURE_PACKS,
};

/** 按元素 kind 查找非鱼元素包。 */
export const ELEMENT_BY_KIND = CORE_BY_KIND;

/** 元素 UID → 元素包，便于按唯一 ID 查找。 */
export const ELEMENT_BY_UID = new Map([...CORE_PACKS, ...FISH_PACKS].map((pack) => [pack.uid, pack]));

const fishPaletteItems = FISH_PACKS.map((pack) => ({
  kind: 5,
  id: pack.id,
  style: pack.style,
  species: pack.species,
  name: pack.label,
  hint: pack.hint,
  uid: pack.uid,
}));

/** DIY 元素库分组顺序。 */
export const PALETTE_GROUPS = [
  { label: '基础图形', items: BASIC_PACKS },
  { label: '自然', items: NATURE_PACKS },
  { label: '特效', items: EFFECT_PACKS },
  { label: '生物', items: [...fishPaletteItems, JELLYFISH_PACK, BUTTERFLY_PACK, CLAY_FISH_PACK] },
  { label: '建筑', items: ARCHITECTURE_PACKS },
];
