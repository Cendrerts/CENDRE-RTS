import assert from 'node:assert/strict';
import { command, pack, unpack, view } from '../lib/match.mjs';
import { panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';

function scenario(team, total) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  for (let index = 0; index < total; index++) Sim.spawn(state, 'commis', team);
  return state;
}

function completeDepot(state, team, index) {
  const mine = state.mines[index];
  Object.assign(mine, { owner: team, depot: true });
  Sim.migrateState(state);
  return mine;
}

function gather(state, team, index, workers = state.units) {
  command(state, team, { kind: 'gather', index, ids: workers.map(({ id }) => id) });
}

function advance(state, seconds) {
  for (let step = 0; step < seconds * 20; step++) Sim.tick(state, 0.05);
}

{
  const state = scenario(0, 8);
  state.mines[2].owner = 0;
  const incumbents = state.units.slice(0, 5);
  const trips = incumbents.map(({ harvest }) => harvest);
  gather(state, 0, 0);
  assert.deepEqual(Sim.mineWorkerCounts(state, 0), { 0: 5, 2: 0 });
  assert.equal(Sim.idleWorkers(state, 0).length, 3);
  assert.equal(state.harvestFeedback[0].redirected, false);
  incumbents.forEach((unit, index) => assert.equal(unit.harvest, trips[index]));

  const mine = completeDepot(state, 0, 2);
  mine.site.readyAt = state.time + 10;
  gather(state, 0, 0);
  assert.equal(Sim.idleWorkers(state, 0).length, 3, 'Un chantier ne reçoit aucun récolteur');
  delete mine.site.readyAt;
  gather(state, 0, 0);
  assert.deepEqual(Sim.mineWorkerCounts(state, 0), { 0: 5, 2: 3 });
  assert.deepEqual(Sim.idleWorkers(state, 0), []);
  assert.equal(state.harvestFeedback[0].redirected, true);
  assert.equal(panelModel(state, 0, new Set(), { mine: 2 }).harvesters, 'Récolteurs 3/5');

  state.visible[1].fill(1);
  assert.deepEqual(view(state, 0).mineWorkerCounts, { 0: 5, 2: 3 });
  const opponent = view(state, 1, { compactUnits: false });
  assert.deepEqual(opponent.mineWorkerCounts, { 1: 0 });
  assert.equal(opponent.harvestFeedback, null);
  assert(opponent.units.length >= 5);
  assert(opponent.units.every(({ harvest }) => harvest === null));
}

{
  const state = scenario(1, 10);
  completeDepot(state, 1, 3);
  gather(state, 1, 1);
  assert.deepEqual(Sim.mineWorkerCounts(state, 1), { 1: 7, 3: 3 });
}

for (const [mineIndex, bag] of [[1, 7], [4, 14]]) {
  const state = scenario(1, 1);
  if (mineIndex === 4) {
    const mine = completeDepot(state, 1, mineIndex);
    Object.assign(state.units[0], { x: mine.x, y: mine.y });
    gather(state, 1, mineIndex);
  }
  for (let step = 0; step < 400 && state.rubies[1] === 100; step++) Sim.tick(state, 0.05);
  assert.equal(state.rubies[1] - 100, bag);
}

function income(team, count) {
  const state = scenario(team, count);
  gather(state, team, team);
  advance(state, 120);
  return Sim.matchStats(state).teams[team].rubiesCollected;
}

{
  const state = scenario(0, 6);
  completeDepot(state, 0, 2);
  completeDepot(state, 0, 6);
  const worker = state.units.at(-1);
  const nearby = state.mines[6];
  const cell = Sim.nearest(nearby.x, nearby.y);
  Object.assign(worker, {
    x: (cell % Sim.COLS) * Sim.CELL + 10,
    y: Math.floor(cell / Sim.COLS) * Sim.CELL + 10,
  });
  gather(state, 0, 0, [worker]);
  assert.equal(worker.harvest?.mine, 6, 'Le trajet part de la position de l’ouvrier');
  nearby.remaining = 0;
  Sim.tick(state, 0.05);
  assert.equal(worker.harvest?.mine, 2);
}

for (const hasExtension of [false, true]) {
  const state = scenario(0, 6);
  if (hasExtension) completeDepot(state, 0, 2);
  const worker = state.units.at(-1);
  const slot = state.slots[0][0];
  Object.assign(worker, { x: slot.x, y: slot.y });
  command(state, 0, {
    kind: 'construct', workerId: worker.id, slotId: slot.id, baseId: slot.baseId,
    type: Sim.buildingsFor(state, 0)[0].id,
  });
  Sim.tick(state, 0.05);
  assert(slot.occupe);
  assert.equal(Sim.mineWorkerCounts(state, 0)[0], 5);
  assert.equal(worker.harvest?.mine ?? null, hasExtension ? 2 : null);
  assert.equal(Sim.idleWorkers(state, 0).includes(worker), !hasExtension);
}

const cooks = income(0, 5);
const rats = income(1, 7);
assert(cooks > 0);
assert(rats >= cooks * 0.96 && rats <= cooks, `Revenus en 120 s : Rats ${rats}, Cuistots ${cooks}`);
assert(Math.abs(income(0, 8) - cooks) <= cooks * 0.02);

for (const mainWorkers of [4, 5]) {
  const state = scenario(0, mainWorkers + 2);
  const extension = completeDepot(state, 0, 2);
  const workers = state.units.slice(-2);
  gather(state, 0, 2, workers);
  gather(state, 0, 0, state.units.slice(0, mainWorkers));
  Sim.spawn(state, 'knight', 1);
  const attacker = state.units.at(-1);
  Object.assign(attacker, { x: extension.site.x, y: extension.site.y + 10 });
  extension.site.hp = 1;
  state.visible[1].fill(1);
  Sim.order(state, [attacker.id], extension.site.x, extension.site.y, extension.site);
  Sim.tick(state, 0.05);
  assert.equal(extension.owner, null);
  assert.equal(workers.filter((unit) => unit.harvest?.mine === 0).length, 5 - mainWorkers);
  assert.equal(Sim.idleWorkers(state, 0).length, mainWorkers - 3);
}

{
  const state = scenario(0, 8);
  completeDepot(state, 0, 2);
  for (const unit of state.units.slice(5)) unit.harvest = { ...state.units[0].harvest };
  const restored = unpack(pack(state));
  assert.deepEqual(Sim.mineWorkerCounts(restored, 0), { 0: 5, 2: 3 });
  assert.deepEqual(restored.units.slice(0, 5).map(({ harvest }) => harvest),
    state.units.slice(0, 5).map(({ harvest }) => harvest));
  const migrated = pack(restored);
  Sim.migrateState(restored);
  assert.equal(pack(restored), migrated);
}
console.log(`Mines plafonnées, redirection, migration et données privées. Revenus sur 120 s : ${cooks} Cuistots, ${rats} Rats.`);
