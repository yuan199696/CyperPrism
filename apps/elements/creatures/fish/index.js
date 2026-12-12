/**
 * 鱼元素包注册表。
 * 每种鱼一个独立模块，便于继续扩展鱼种，也方便场景 / DIY 共用。
 */
import * as clownfish from './clownfish.js';
import * as tang from './tang.js';
import * as tetra from './tetra.js';
import * as angel from './angel.js';
import * as linefish from './linefish.js';

const MODULES = [clownfish, tang, tetra, angel, linefish];

export const FISH_PACKS = MODULES.map((mod) => ({
  ...mod.meta,
  draw: mod.draw,
}));

/** 根据 DIY 元素参数找到元素包（style=1 为线条鱼，其余按 species）。 */
export function fishPackFor(el) {
  if (Number(el?.style) === 1) {
    return FISH_PACKS.find((pack) => pack.id === 'linefish') || FISH_PACKS[0];
  }
  const species = Math.min(3, Math.max(0, Number(el?.species) || 0));
  return FISH_PACKS[species] || FISH_PACKS[0];
}

export function drawFishPack(ctx, pack, options) {
  if (!pack || typeof pack.draw !== 'function') return;
  pack.draw(ctx, options);
}
