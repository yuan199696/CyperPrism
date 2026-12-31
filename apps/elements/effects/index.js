/** 特效分类：光晕 / 光绘 / 数据雨 / 粒子环 / 刻度环 / 粒子时钟 / 音乐频谱环 / 雪夜堆雪人 / 秋日落叶树 / 键盘打字。 */
import * as glow from './glow.js';
import * as curve from './curve.js';
import * as rain from './rain.js';
import * as particles from './particles.js';
import * as tickring from './tickring.js';
import * as particleClock from './particle-clock.js';
import * as musicRing from './music-ring.js';
import * as snowfall from './snowfall.js';
import * as autumnTree from './autumn-tree.js';
import * as keyboardTyping from './keyboard-typing.js';

const MODULES = [glow, curve, rain, particles, tickring, particleClock, musicRing, snowfall, autumnTree, keyboardTyping];
export const EFFECT_PACKS = MODULES.map((mod) => ({ ...mod.meta, draw: mod.draw }));
