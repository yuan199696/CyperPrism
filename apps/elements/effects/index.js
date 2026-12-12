/** 特效分类：光晕 / 光绘 / 数据雨 / 粒子环 / 刻度环。 */
import * as glow from './glow.js';
import * as curve from './curve.js';
import * as rain from './rain.js';
import * as particles from './particles.js';
import * as tickring from './tickring.js';

const MODULES = [glow, curve, rain, particles, tickring];
export const EFFECT_PACKS = MODULES.map((mod) => ({ ...mod.meta, draw: mod.draw }));
