/** 生物分类：各种鱼 + 水母。 */
import * as jellyfish from './jellyfish.js';
import { FISH_PACKS } from './fish/index.js';

export const JELLYFISH_PACK = { ...jellyfish.meta, draw: jellyfish.draw };
export const CREATURE_PACKS = [...FISH_PACKS, JELLYFISH_PACK];
