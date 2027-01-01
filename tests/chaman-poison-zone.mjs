import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';
import { CAPACITES } from '../public/game/equilibrage.js';

const poison = CAPACITES.find(def => def.id === 'poison');
assert.equal(poison.rayon, 60);
assert.equal(poison.preavis, 2);
assert.equal(poison.cible, 'point');
assert.equal(poison.famille, 'zone');

function advance(state, ticks) {
  for (let i = 0; i < ticks; i++) Sim.tick(state, 0.05);
}

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.upgrades[1].poison = 1;
  function spawn(type, team, x, y) {
    Sim.spawn(state, type, team);
    return Object.assign(state.units.at(-1), { x, y, hold: true, path: [], cool: 100 });
  }
  const caster = spawn('mage', 1, 2110, 1110);
  const cast = (x = 2010, y = 1110) => {
    Sim.visibility(state);
    command(state, 1, { kind: 'castAbility', ability: 'poison', ids: [caster.id], x, y });
  };
  return { state, spawn, cast, caster };
}

function groupTrial(type, count, dodge) {
  const { state, spawn, cast, caster } = arena();
  const group = Array.from({ length: count }, (_, i) => spawn(type, 0, 1700, 1000 + i * 26));
  const ids = group.map(unit => unit.id);
  caster.x = 2400;
  // Rassembler les cibles en formation de combat compacte avant le signal.
  Sim.order(state, ids, 2010, 1110, null, false);
  advance(state, 140);
  Sim.hold(state, 0, ids);
  const center = axis => group.reduce((sum, unit) => sum + unit[axis], 0) / count;
  const x = center('x');
  const y = center('y');
  caster.x = x + 95;
  caster.y = y;
  cast(x, y);
  for (const team of [0, 1]) {
    const [signal] = view(state, team).abilitySignals;
    assert.equal(signal.shape.radius, 60);
    assert.equal(signal.end, signal.start + 2);
  }
  advance(state, 16);
  if (dodge) Sim.order(state, ids, x - 300, y);
  advance(state, 23);
  assert(group.every(unit => !unit.poisonUntil));
  assert.equal(caster.x, x + 95);
  advance(state, 1);
  return group.filter(unit => unit.poisonUntil).length;
}

for (const [type, count, limit] of [['archer', 8, 2], ['knight', 10, 3]]) {
  const stationary = groupTrial(type, count, false);
  const moved = groupTrial(type, count, true);
  console.log(type, { stationary, moved });
  assert(stationary >= 8);
  assert(moved <= limit);
}

{
  const { state, spawn, cast, caster } = arena();
  const victim = spawn('knight', 0, 2010, 1110);
  cast();
  advance(state, 39);
  caster.hp = 0;
  advance(state, 2);
  assert.equal(victim.poisonUntil, undefined);
  assert.deepEqual(Sim.abilitySignals(state), []);
}

{
  const { state, spawn, cast } = arena();
  const victim = spawn('knight', 0, 2010, 1110);
  const ally = spawn('knight', 1, 2050, 1110);
  const outside = spawn('archer', 0, 1949, 1110);
  const base = state.bases[0];
  Object.assign(base, { x: 2010, y: 1110 });
  victim.poisonUntil = 5;
  victim.poisonFrom = 0;
  const hp = victim.hp;
  cast();
  advance(state, 60);
  assert.equal(victim.poisonUntil, 8);
  assert(Math.abs(hp - victim.hp - 30) < 1e-8);
  for (const unit of [ally, outside, base]) assert.equal(unit.poisonUntil, undefined);
}
