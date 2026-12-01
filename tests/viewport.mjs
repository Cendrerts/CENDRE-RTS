import assert from 'node:assert/strict';
import { syncVisibleViewport } from '../public/game/mobile-display.js';

const properties = new Map();
const style = {
  setProperty(name, value) {
    properties.set(name, value);
  },
  removeProperty(name) {
    properties.delete(name);
  },
};

syncVisibleViewport(style, { width: 844, height: 390, scale: 1 });
assert.deepEqual([...properties.values()], ['844px', '390px']);

syncVisibleViewport(style, { width: 390, height: 844, scale: 1 });
assert.deepEqual([...properties.values()], ['390px', '844px']);

syncVisibleViewport(style, { width: 844, height: 345.5, scale: 1 });
assert.deepEqual([...properties.values()], ['844px', '345.5px']);

syncVisibleViewport(style, { width: 422, height: 172.75, scale: 2 });
assert.equal(properties.size, 0);

syncVisibleViewport(style, { width: 667, height: 375, scale: 1 });
syncVisibleViewport(style, { width: 667, height: 0, scale: 1 });
assert.equal(properties.size, 0);

syncVisibleViewport(style, { width: 667, height: 375, scale: 1 });
syncVisibleViewport(style, undefined);
assert.equal(properties.size, 0);
