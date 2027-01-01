import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  function spawn(type, team, x, y) {
    Sim.spawn(state, type, team);
    return Object.assign(state.units.at(-1), { x, y, hold: team === 0, path: [], cool: 100 });
  }
  function advance(ticks) {
    for (let tick = 0; tick < ticks; tick++) Sim.tick(state, 0.05);
  }
  function rush(units, x = 2110, y = 1110) {
    return Sim.castAbility(state, 1, { ability: 'ruee', ids: units.map(unit => unit.id), x, y });
  }
  return { state, spawn, advance, rush };
}

{
  const { state, spawn, rush } = arena();
  const rats = [spawn('knight', 1, 1810, 1090), spawn('knight', 1, 1810, 1130)];
  state.visible[0].fill(0);
  assert.equal(rush(rats, 2121), null);
  assert.equal(Sim.abilitySignals(state, 0).length, 0);
  assert.equal(Sim.abilitySignals(state, 1).length, 1);
  assert.equal(Sim.abilitySignals(state).length, 1);

  const row = Math.floor(1110 / Sim.CELL) * Sim.COLS;
  for (const x of [2121, 1950, 1810]) {
    state.visible[0].fill(0);
    state.visible[0][row + Math.floor(x / Sim.CELL)] = 1;
    assert.equal(Sim.abilitySignals(state, 0).length, 1);
  }
}

{
  const { state, spawn, advance, rush } = arena();
  const rats = [];
  for (let i = 0; i < 6; i++) {
    const y = 1035 + 30 * i;
    rats.push(spawn('knight', 1, 1810, y));
    spawn('archer', 0, 2110, y);
  }
  Sim.visibility(state);
  const reserve = spawn('knight', 1, 1770, 1050);
  const positions = () => rats.map(({ x, y }) => [x, y]);
  const start = positions();
  command(state, 1, { kind: 'castAbility', ability: 'ruee', ids: rats.map(rat => rat.id), x: 2110, y: 1110 });
  for (let tick = 0; tick < 20; tick++) {
    const signals = Sim.abilitySignals(state, 0);
    assert.equal(signals.length, 1);
    assert.deepEqual(signals[0].shape, { x: 1810, y: 1110, arrow: { x: 2110, y: 1110 } });
    assert.ok(rats.every(rat => rat.casting));
    advance(1);
    assert.deepEqual(positions(), start);
  }
  assert.equal(Sim.abilitySignals(state).length, 0);
  advance(13);
  for (const rat of rats) {
    assert.ok(rat.x >= 1960);
    assert.ok(!rat.leap);
    for (const other of rats) {
      if (rat !== other) assert.ok(Math.hypot(rat.x - other.x, rat.y - other.y) >= 10);
    }
  }
  assert.equal(state.teamAbilityReadyAt[1].ruee, 20);
  assert.ok(rush([reserve]));
  state.time = 20;
  assert.equal(rush([reserve]), null);
  assert.equal(view(state, 0).abilitySignals.length, 1);
}

for (const [type, radius] of [['knight', 50], ['archer', 30]]) {
  const { state, spawn, advance, rush } = arena();
  const rat = spawn('knight', 1, 1810, 1110);
  const enemy = spawn(type, 0, 1950, 1134);
  assert.equal(rush([rat]), null);
  advance(20);
  while (rat.leap && state.time < 2) advance(1);
  assert.ok(!rat.leap);
  assert.ok(rat.x < enemy.x);
  assert.ok(Math.abs(Math.hypot(rat.x - enemy.x, rat.y - enemy.y) - radius) < 1e-8);
  assert.equal(rat.target, enemy);
}

{
  const { state, spawn, advance, rush } = arena();
  const first = spawn('knight', 1, 1810, 1110);
  const second = spawn('knight', 1, 1810, 1150);
  const third = spawn('knight', 1, 1810, 1190);
  const mage = spawn('mage', 1, 1770, 1050);
  Sim.order(state, [mage.id], 1910, 1050);
  Sim.order(state, [second.id], 1710, 1150, null, false);
  const destination = second.attackDestination;
  assert.equal(rush([first, second, third, mage], Sim.W + 300), null);
  assert.ok(!mage.casting);
  advance(10);
  Sim.order(state, [first.id], 1610, 1110);
  third.hp = 0;
  const [signal] = Sim.abilitySignals(state);
  assert.equal(signal.shape.y, second.y);
  assert.ok(signal.shape.arrow.x < Sim.W);
  advance(23);
  assert.ok(first.x < 1810 && mage.x > 1770);
  assert.ok(second.x > 1960);
  assert.equal(second.attackDestination, destination);
  assert.equal(third.x, 1810);
  assert.ok(rush([first]));
  const x = second.x;
  advance(10);
  assert.ok(second.x < x);
}

{
  const { state, spawn, advance, rush } = arena();
  const rat = spawn('knight', 1, 2090, 410);
  assert.equal(Sim.walk[20 * Sim.COLS + 112], 0);
  assert.equal(rush([rat], 2350, 410), null);
  advance(33);
  assert.ok(rat.x > 2090 && rat.x <= 2240 - Sim.MOVING_RADII.knight);
  assert.ok(Sim.walk[Math.floor(rat.y / Sim.CELL) * Sim.COLS + Math.floor(rat.x / Sim.CELL)]);
  const x = rat.x;
  Sim.order(state, [rat.id], 2090, 410);
  advance(10);
  assert.ok(rat.x < x);
}

{
  const { spawn, advance, rush } = arena();
  const rat = spawn('knight', 1, 1810, 1110);
  const pursuer = spawn('archer', 0, 1760, 1110);
  rat.cool = 0;
  assert.equal(rush([rat], 2210, 1110), null);
  advance(20);
  for (let tick = 1; tick <= 13; tick++) {
    advance(1);
    assert.equal(rat.x, 1810 + tick * 20);
    assert.equal(rat.y, 1110);
    assert.equal(pursuer.hp, pursuer.max);
  }
  assert.ok(!rat.leap);
}
