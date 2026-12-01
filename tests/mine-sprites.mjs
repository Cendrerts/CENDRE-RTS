import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRenderCache } from '../public/game/render-cache.js';
import { drawMineSprite, MINE_SPRITE_URL } from '../public/game/unit-overlays.js';

const png = readFileSync(new URL(MINE_SPRITE_URL));
const image = {
  complete: true,
  naturalWidth: png.readUInt32BE(16),
  naturalHeight: png.readUInt32BE(20),
};
const rasterizations = [];
const cache = createRenderCache(() => ({
  getContext: () => ({
    filter: 'none',
    drawImage() {
      rasterizations.push(this.filter);
    },
  }),
}));
const draws = [];
const context = { drawImage: (...args) => draws.push(args) };
const shadow = {};
const mine = { x: 120, y: 160, remaining: 450 };
const pixelScale = 2;

assert.equal(drawMineSprite(context, cache, { ...image, complete: false }, shadow, mine, pixelScale), false);
assert.deepEqual(draws, []);

const sprites = new Set();
for (const [boost, remaining, width, filter] of [
  [false, 450, 26, 'none'],
  [true, 450, 26 * 1.3, 'none'],
  [false, 0, 26, 'brightness(0.55)'],
  [true, -1, 26 * 1.3, 'brightness(0.55)'],
]) {
  const variant = { ...mine, boost, remaining };
  const height = width * 109 / 167;
  const count = rasterizations.length;
  assert.equal(drawMineSprite(context, cache, image, shadow, variant, pixelScale), true);
  assert.equal(drawMineSprite(context, cache, image, shadow, variant, pixelScale), true);
  assert.deepEqual(rasterizations.slice(count), [filter]);

  const [firstShadow, firstSprite, secondShadow, secondSprite] = draws.splice(0);
  assert.equal(firstShadow[0], shadow);
  assert.deepEqual(firstShadow, secondShadow);
  assert.equal(firstSprite[0], secondSprite[0]);
  assert.deepEqual(firstSprite.slice(1), [mine.x - width / 2, mine.y - height, width, height]);
  assert.equal(firstSprite[0].width, Math.ceil(width * pixelScale));
  assert.equal(firstSprite[0].height, Math.ceil(height * pixelScale));
  sprites.add(firstSprite[0]);
}
assert.equal(sprites.size, 4);
console.log('Mines peintes, proportions, ancrage et variantes mises en cache : OK.');
