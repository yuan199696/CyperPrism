/** 生物分类：各种鱼 + 水母 + 蝴蝶。 */
import * as jellyfish from './jellyfish.js';
import * as butterfly from './butterfly.js';
import * as clayFish from './clay-fish.js';
import { FISH_PACKS } from './fish/index.js';

export const JELLYFISH_PACK = { ...jellyfish.meta, draw: jellyfish.draw };
export const BUTTERFLY_PACK = { ...butterfly.meta, draw: butterfly.draw };
export const CLAY_FISH_PACK = { ...clayFish.meta, draw: clayFish.draw };
export const CREATURE_PACKS = [...FISH_PACKS, JELLYFISH_PACK, BUTTERFLY_PACK, CLAY_FISH_PACK];
