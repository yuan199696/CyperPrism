/** 自然分类：气泡 / 水草 / 星星 / 月亮 / 雪花 / 山脊 / 松树。 */
import * as bubble from './bubble.js';
import * as plant from './plant.js';
import * as star from './star.js';
import * as moon from './moon.js';
import * as snow from './snow.js';
import * as mountain from './mountain.js';
import * as pine from './pine.js';

const MODULES = [bubble, plant, star, moon, snow, mountain, pine];
export const NATURE_PACKS = MODULES.map((mod) => ({ ...mod.meta, draw: mod.draw }));
