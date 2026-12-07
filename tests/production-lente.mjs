import assert from 'node:assert/strict';
import { command } from '../lib/match.mjs';
import { BrigadeCuisine } from '../public/game/cooks-config.js';
import { RatsGout } from '../public/game/rats-config.js';
import { selectedProducers, selectedRallyCommand, selectedRecruitCommand } from '../public/game/selection.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const expected = [
  [BrigadeCuisine, {
    hero: [52.5, 150],
    commis: [7.5, 40],
    knight: [30, 60],
    archer: [36, 75],
    mage: [67.5, 100],
  }],
  [RatsGout, {
    hero: [52.5, 150],
    commis: [7.5, 40],
    knight: [15, 36],
    archer: [18, 45],
    mage: [33, 60],
  }],
];
for (const [faction, units] of expected) {
  assert.deepEqual(Object.keys(faction.unites).sort(), Object.keys(units).sort());
  for (const [type, [production, cost]] of Object.entries(units)) {
    assert.equal(faction.unites[type].production, production, `${faction.nomFaction} · ${type} · durée`);
    assert.equal(faction.unites[type].cost, cost, `${faction.nomFaction} · ${type} · coût`);
  }
}

function fixture(simulation) {
  const state = simulation.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.rubies[0] = 1000;
  const config = simulation.BUILDINGS[0][0];
  for (let index = 0; index < 2; index++) {
    assert(simulation.construct(state, 0, config.id));
  }
  const slots = state.slots[0].filter((slot) => slot.occupe);
  state.time = Math.max(...slots.map((slot) => slot.batiment.readyAt));
  return { state, slots };
}

function rebuildDuration(simulation) {
  const { state } = fixture(simulation);
  const producers = simulation.producers(state, 0, 'knight');
  assert.equal(producers.length, 2);
  for (let index = 0; index < 10; index++) {
    assert(simulation.recruit(state, 'knight', 0));
  }
  for (const producer of producers) {
    assert.equal(state.queues[0].filter((job) => job.producerId === producer.id).length, 5);
  }
  const start = state.time;
  while (state.queues[0].length && state.time - start < 200) {
    simulation.tick(state, 0.125);
  }
  assert.equal(state.queues[0].length, 0);
  assert.equal(state.units.filter((unit) => unit.team === 0 && unit.type === 'knight').length, 10);
  return state.time - start;
}

const mainDuration = 100; // Mesuré avec origin/main 7654802 et le même scénario.
const duration = rebuildDuration(Sim);
assert(Math.abs(duration / (1.5 * mainDuration) - 1) <= 0.02, `Reconstruction en ${duration} s`);

{
  const { state, slots } = fixture(Sim);
  state.bases[0].niveau = 2;
  assert(Sim.construct(state, 0, Sim.BUILDINGS[0][1].id));
  const butcher = state.slots[0].find((slot) => slot.occupe && !slots.includes(slot));
  state.time = butcher.batiment.readyAt;
  slots.push(butcher);
  Object.assign(slots[0], { x: 710, y: 430 });
  Object.assign(slots[1], { x: 710, y: 490 });
  const point = { x: 2210, y: 430 };
  assert.equal(Math.hypot(point.x - slots[0].x, point.y - slots[0].y), 1500);
  const pointCell = Math.floor(point.y / Sim.CELL) * Sim.COLS + Math.floor(point.x / Sim.CELL);
  state.explored[0][pointCell] = 1;
  assert.equal(state.visible[0][pointCell], 0);

  // Comme le bouton Production, sélectionner les bâtiments terminés de tous les types.
  const slotIds = state.slots[0].map((slot) => slot.id);
  const ids = selectedProducers(state, 0, slotIds).map((building) => building.id);
  assert.deepEqual(ids, slots.map((slot) => slot.id));
  command(state, 0, selectedRallyCommand(state, 0, ids, point));
  for (const slot of slots) {
    assert.deepEqual(slot.rally, point);
  }

  command(state, 0, selectedRecruitCommand(state, 0, 'knight', ids));
  const training = Sim.stats('knight', 0).production;
  Sim.tick(state, 1);
  command(state, 0, selectedRecruitCommand(state, 0, 'knight', ids));
  assert.equal(new Set(state.queues[0].map((job) => job.producerId)).size, 2);
  for (let tick = 0; tick < (training - 1) * 8; tick++) {
    Sim.tick(state, 0.125);
  }
  assert.equal(state.units.length, 1);
  const guard = state.units[0];
  assert.equal(guard.retreat, false);
  assert.equal(guard.attackDestination.x, point.x);
  assert.equal(guard.attackDestination.y, point.y);
  assert(guard.path.length > 0);

  const encounter = guard.path[Math.floor(guard.path.length / 3)];
  Sim.spawn(state, 'commis', 1);
  const enemy = state.units.at(-1);
  Object.assign(enemy, { ...encounter, hp: 1, harvest: null, hold: true, path: [] });
  for (let tick = 0; tick < 8; tick++) {
    Sim.tick(state, 0.125);
  }
  const guards = state.units.filter((unit) => unit.team === 0);
  assert.equal(guards.length, 2);
  assert.equal(guards[1].retreat, false);
  assert.equal(guards[1].attackDestination.x, point.x);
  assert.equal(guards[1].attackDestination.y, point.y);
  for (let tick = 0; tick < 240; tick++) {
    Sim.tick(state, 0.125);
  }
  assert.equal(guard.lastAttackTargetId, enemy.id, 'Le Garde-Manger attaque en route');
  for (const unit of guards) {
    assert(Math.hypot(unit.x - point.x, unit.y - point.y) < 35, 'Le Garde-Manger atteint le ralliement');
  }
}

console.log(`Production lente · 10 Garde-Manger en ${duration} s (origin/main : ${mainDuration} s), ralliement commun à 1 500 px et combat en route.`);
