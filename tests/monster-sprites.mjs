import assert from 'node:assert/strict';
import { monsterSpriteFacing, monsterSpriteSize } from '../public/game/monster-sprites.js';

for (const [width, imageWidth, imageHeight] of [
  [48, 231, 147],
  [54, 231, 123],
  [80, 399, 226],
]) {
  const size = monsterSpriteSize(width, imageWidth, imageHeight);
  assert.equal(size.width, width);
  assert.ok(Math.abs(size.height / size.width - imageHeight / imageWidth) < 1e-10);
}

assert.equal(monsterSpriteFacing(1, -2), -1);
assert.equal(monsterSpriteFacing(-1, 2), 1);
assert.equal(monsterSpriteFacing(1, 0, -20), -1);
assert.equal(monsterSpriteFacing(-1, 0, 20), 1);
assert.equal(monsterSpriteFacing(-1, 0, 0), -1);
assert.equal(monsterSpriteFacing(1, 0), 1);
assert.equal(monsterSpriteFacing(1, -2, 20), -1);
