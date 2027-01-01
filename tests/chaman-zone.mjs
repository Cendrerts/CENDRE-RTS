import assert from 'node:assert/strict';
import { view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

const state = Sim.create();
state.units = [];
state.monsters = [];
state.camps = [];

function place(type, team, dx, dy) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x: 2010 + dx, y: 1110 + dy, hold: true, cool: 99 });
  return unit;
}

const shaman = place('mage', 1, -90, 0);
const target = place('knight', 0, 0, 0);
const ally = place('knight', 1, 5, 5);
// Les deux plus éloignés sont créés avant les quatre plus proches.
const spared = [place('knight', 0, 34, 0), place('knight', 0, -33, 0)];
const outside = place('knight', 0, 0, 40);
const nearest = [
  place('knight', 0, 0, 20),
  place('knight', 0, 0, -21),
  place('knight', 0, 22, 0),
  place('knight', 0, -23, 0),
];
shaman.target = target;
shaman.cool = 0;
Sim.visibility(state);
Sim.tick(state, 0.05);
assert.equal(target.hp, target.max - 18);
for (const unit of nearest) assert.equal(unit.hp, unit.max - 10.8);
for (const unit of [...spared, outside, ally, shaman]) assert.equal(unit.hp, unit.max);
assert.equal(state.shots.length, 1);
assert.deepEqual(state.splashImpacts, [{ x: 2010, y: 1110, radius: 35, expiresAt: 0.3 }]);
for (const team of [0, 1]) {
  assert.deepEqual(view(state, team, { compactShots: true }).splashImpacts, state.splashImpacts);
}
state.visible[0].fill(0);
assert.deepEqual(view(state, 0).splashImpacts, []);
Sim.visibility(state);
for (let step = 0; step < 4; step++) Sim.tick(state, 0.05);
assert.equal(state.splashImpacts.length, 1);
Sim.tick(state, 0.05);
assert.equal(state.splashImpacts.length, 0);

// Sans concurrence pour les quatre places, le rayon seul exclut la cible à 40 px.
state.units = [shaman, target, outside];
Object.assign(target, { x: 2010, y: 1110 });
Object.assign(outside, { x: 2010, y: 1150 });
shaman.cool = 0;
Sim.tick(state, 0.05);
assert.equal(target.hp, target.max - 36);
assert.equal(outside.hp, outside.max);
assert.equal(state.splashImpacts.length, 1);
