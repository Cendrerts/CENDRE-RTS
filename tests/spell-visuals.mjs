import assert from 'node:assert/strict';
import { resetSpellVisuals, spellVisuals } from '../public/game/spell-visuals.js';

for (const [id, field, duration, color] of [
  [1, 'poisonUntil', 6, '#b2f64d'],
  [2, 'slowUntil', 4, '#91d5ff'],
]) {
  const unit = { id, [field]: duration };
  const effects = spellVisuals(unit, 0);
  const effect = effects[0];
  assert.equal(spellVisuals(unit, duration / 2), effects);
  assert.equal(effects[0], effect);
  assert.equal(effect.remaining, 0.5);
  assert.equal(effect.color, color);
  assert.equal(spellVisuals({ id }, duration + 0.15), effects);
  assert.ok(Math.abs(effect.alpha - 0.5) < 0.001);
  assert.equal(spellVisuals({ id }, duration + 0.31).length, 0);
}

const both = { id: 3, poisonUntil: 6, slowUntil: 4 };
const simultaneous = spellVisuals(both, 1);
assert.equal(simultaneous.length, 2);
const poison = simultaneous[0];
const slow = simultaneous[1];
assert.equal(spellVisuals({ ...both, poisonUntil: 8 }, 2), simultaneous);
assert.equal(simultaneous[0], poison);
assert.equal(poison.remaining, 1);
assert.equal(simultaneous[1], slow);
assert.equal(slow.remaining, 0.5);
assert.equal(spellVisuals({ id: 3, poisonUntil: 8 }, 4.31).length, 1);
assert.equal(simultaneous[0], poison);
resetSpellVisuals();
assert.equal(spellVisuals({ id: 3 }, 0).length, 0);
