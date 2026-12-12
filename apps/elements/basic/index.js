/** 基础图形分类：圆点 / 圆环 / 横线 / 十字。 */
import * as dot from './dot.js';
import * as ring from './ring.js';
import * as bar from './bar.js';
import * as cross from './cross.js';

const MODULES = [dot, ring, bar, cross];
export const BASIC_PACKS = MODULES.map((mod) => ({ ...mod.meta, draw: mod.draw }));
