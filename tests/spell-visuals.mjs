import assert from 'node:assert/strict';
import { animatedElementCount, drawSpellGround, drawSpellHighlights, resetSpellVisuals, spellVisuals } from '../public/game/spell-visuals.js';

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

const fed = { id: 9, hp: 100, ragoutUntil: 38, rotiUntil: 40 };
const meal = spellVisuals(fed, 10);
assert.equal(meal.length, 1);
assert.equal(meal[0].dish, 'roti');
assert.equal(meal[0].level, 2);
assert.ok(Math.abs(meal[0].remaining - 0.75) < 0.02);
assert.equal(spellVisuals(fed, 11), meal);
assert.equal(spellVisuals({ id: fed.id }, 40.31).length, 0);

const tie = { id: 10, rotiUntil: 18, bouillonUntil: 20 };
assert.equal(spellVisuals(tie, 1)[0].dish, 'bouillon');
assert.equal(spellVisuals({ ...tie, rotiUntil: 22 }, 2)[0].dish, 'roti');
assert.equal(spellVisuals({ ...tie, banquetUntil: 12 }, 3)[0].dish, 'banquet');

const feast = { ...guard, id: 11, banquetUntil: 30 };
for (const time of [0.1, 0.7, 1, 1.8]) {
  drawEffects(feast, time, 0);
  assert.equal(animatedElementCount(feast), 4);
}
const guest = { id: 12, banquetUntil: 30 };
assert.equal(spellVisuals(guest, 0.2)[0].color, '#ff6fb5');
drawEffects(guest, 0.2, 0);
assert.equal(animatedElementCount(guest), 2);
drawEffects(guest, 0.5, 0);
assert.equal(animatedElementCount(guest), 1);

labels.length = 0;
const rat = { id: 13, targetId: 1, hp: 50, pesteUntil: 30 };
drawEffects(rat, 0, 0);
drawEffects({ ...rat, hp: 54 }, 0.2, 0);
drawEffects({ ...rat, hp: 59 }, 0.7, 0);
assert.deepEqual(labels, []);
drawEffects({ ...rat, hp: 59 }, 1, 0);
assert.deepEqual(labels, ['+9']);
drawEffects({ ...rat, hp: 59 }, 2, 0);
assert.deepEqual(labels, ['+9']);

const networkRat = { id: 15, hp: 50, pesteUntil: 30 };
spellVisuals(networkRat, 0);
for (let second = 1; second <= 3; second++) {
  networkRat.hp += 4;
  assert.equal(spellVisuals(networkRat, second)[0].amount, 0);
}
networkRat.targetId = 1;
networkRat.hp += 6;
assert.equal(spellVisuals(networkRat, 4)[0].amount, 6);
networkRat.bouillonUntil = 24;
networkRat.hp += 9;
assert.equal(spellVisuals(networkRat, 5)[0].amount, 6);

const runner = { id: 14, rotiUntil: 40, banquetUntil: 30 };
function drawRunner(x, time) {
  const effects = spellVisuals(runner, time);
  drawSpellGround(context, effects, runner, x, 0, 1, 46, time);
  drawSpellHighlights(context, [runner], 1, { time }, 0);
}
drawRunner(10, 1);
assert.equal(animatedElementCount(runner), 1);
drawRunner(14, 1.1);
assert.equal(animatedElementCount(runner), 2);
drawRunner(14, 1.4);
assert.equal(animatedElementCount(runner), 1);
