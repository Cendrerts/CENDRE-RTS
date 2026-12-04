import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const team = 0;

function spawn(state, type, side, x, y) {
  Sim.spawn(state, type, side);
  Object.assign(state.units.at(-1), { x, y, hold: true });
}

function fixture({ difficulty = 'normal', troopCount = 6, enemy = false, nearTower = false } = {}) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.watchtowers = [];
  state.rubies = [300, 0];
  state.ingredients[team].viande = 40;
  const base = state.bases[team];
  const x = base.x + (nearTower ? 500 : 1100);
  const y = base.y;
  spawn(state, 'hero', team, x, y);
  for (const offset of [-90, -60, -30, 30, 60, 90].slice(0, troopCount)) {
    spawn(state, 'knight', team, x, y + offset);
  }
  if (enemy) {
    spawn(state, 'knight', 1 - team, x + 300, y);
  }
  Sim.visibility(state);
  return { state, ai: createAI(team, difficulty) };
}

const originalFieldKitchen = Sim.fieldKitchen;
const calls = [];
const costs = [];
Sim.fieldKitchen = (state, side) => {
  calls.push(state.time);
  const rubiesBefore = state.rubies[side];
  const result = originalFieldKitchen(state, side);
  costs.push(rubiesBefore - state.rubies[side]);
  return result;
};

try {
  const { state, ai } = fixture();
  const kitchen = Sim.abilityState(state, team);
  ai.update(state);
  assert.deepEqual(calls, [0], 'La cuisine doit être posée dans la première seconde.');
  assert.ok(state.fieldKitchens[team]);
  assert.ok(kitchen.ragout.readyAt > state.time);
  assert.equal(kitchen.ragout.at, 'campagne');
  assert.deepEqual(costs, [60]);
  assert.equal(state.ingredients[team].viande, 0);
  assert.equal(kitchen.fieldKitchenReadyAt, 60);

  // La première cuisson est terminée et le bonus ne couvre plus le groupe.
  // Le groupe dispose à nouveau de viande pendant la recharge.
  for (let second = 20; second < 60; second++) {
    kitchen.ragout.readyAt = null;
    state.ingredients[team].viande = 40;
    state.time = second;
    ai.update(state);
  }
  assert.deepEqual(calls, [0], 'Aucun nouvel appel de pose pendant la recharge.');
  kitchen.ragout.readyAt = null;
  state.ingredients[team].viande = 40;
  state.time = 60;
  ai.update(state);
  assert.deepEqual(calls, [0, 60], 'Une nouvelle pose est possible à la fin de la recharge.');

  for (const options of [{ enemy: true }, { troopCount: 5 }, { nearTower: true }, { difficulty: 'facile' }]) {
    calls.length = 0;
    const blocked = fixture(options);
    // Avancer l’horloge de décision en gardant les unités à leurs positions.
    for (let second = 0; second <= 3; second++) {
      blocked.state.time = second;
      blocked.ai.update(blocked.state);
      assert.equal(blocked.state.fieldKitchens[team], null);
    }
    assert.deepEqual(calls, [], `Pose inattendue (${JSON.stringify(options)}).`);
    if (options.nearTower) {
      const ragout = Sim.abilityState(blocked.state, team).ragout;
      assert.ok(ragout.readyAt > blocked.state.time);
      assert.equal(ragout.at, 'tour');
    }
  }
} finally {
  Sim.fieldKitchen = originalFieldKitchen;
}

console.log('PASS : cuisine de campagne de l’IA Cuistots et recharge.');
