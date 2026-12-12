/**
 * Scene factory shim.
 *
 * Scene implementations now live in `apps/<id>/app.js` (default export with
 * `createScene`). This keeps the old call signature used by previews and the
 * device simulator.
 */

import { appForType } from './catalog.js';

const EMPTY = { draw() {}, setParams() {} };

export function createScene(canvas, type, params, appOverride) {
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return EMPTY;
  const app = appOverride || appForType(type);
  if (!app || typeof app.createScene !== 'function') return EMPTY;
  try {
    return app.createScene(ctx, params);
  } catch (err) {
    console.error(`[scene] ${type} 渲染失败`, err);
    return EMPTY;
  }
}
