import assert from 'node:assert/strict';
import { drawSpellGround, drawSpellHighlights, resetSpellVisuals, spellVisuals } from '../public/game/spell-visuals.js';

for (const [id, field, duration, color] of [
  [1, 'poisonUntil', 6, '#b2f64d'],
  [2, 'slowUntil', 4, '#91d5ff'],
  [4, 'healUntil', 4, '#9ef2b2'],
  [5, 'shieldUntil', 5, '#a6e6ff'],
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

const protectedUnit = { id: 6, healUntil: 4, shieldUntil: 5, poisonUntil: 6, hp: 93, max: 100 };
const combined = spellVisuals(protectedUnit, 0);
assert.equal(combined.length, 3);
const heal = combined.find(effect => effect.color === '#9ef2b2');
assert.equal(heal.amount, 0);
const full = { ...protectedUnit, hp: 100 };
spellVisuals(full, 0.5);
assert.equal(heal.amount, 0);
spellVisuals(full, 1);
assert.equal(heal.amount, 7);
spellVisuals(full, 2);
assert.equal(heal.amount, 0);

// Trois anneaux ne laissent qu'une place au soin, sans dégâts ni bulles.
const labels = [];
const arcs = [];
const context = new Proxy({
  fillText(label) {
    labels.push(label);
  },
  arc(x, y, radius) {
    arcs.push(radius);
  },
}, {
  get(target, key) {
    return target[key] ?? (() => {});
  },
});
function drawEffects(unit, time, viewer) {
  const effects = spellVisuals(unit, time);
  drawSpellGround(context, effects, unit, 0, 0, 1, 46, time);
  drawSpellHighlights(context, [unit], 1, { time }, viewer);
}

const guard = { ...protectedUnit, id: 7, hp: 50, team: 0 };
drawEffects(guard, 0.6, 0);
arcs.length = 0;
drawEffects({ ...guard, hp: 58 }, 1, 0);
assert.deepEqual(labels, ['+8']);
assert.equal(arcs.length, 1);

const chef = { id: 8, type: 'mage', team: 0, x: 0, y: 0, healUntil: 4 };
arcs.length = 0;
drawEffects(chef, 0.2, 0);
assert.equal(arcs.length, 0);
drawEffects(chef, 0.2, 1);
assert.ok(Math.abs(arcs[0] - 75) < 0.01);
