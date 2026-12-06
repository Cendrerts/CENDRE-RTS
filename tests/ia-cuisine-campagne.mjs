import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const team = 0;

function spawn(state, type, side, x, y) {
  Sim.spawn(state, type, side);
  Object.assign(state.units.at(-1), { x, y, hold: true });
}

function fixture({
  difficulty = 'normal', troopCount = 6, enemy = false, nearTower = false,
  level = 1, viande = 40, epices = 0, conserves = 0,
} = {}) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.watchtowers = [];
  state.rubies = [300, 0];
  Object.assign(state.ingredients[team], { viande, epices, conserves });
  const base = state.bases[team];
  base.niveau = level;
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
const originalRecruit = Sim.recruit;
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

  // Isoler le coût de la cuisine du recrutement automatique de commis.
  Sim.recruit = () => false;
  const dishCases = [
    { level: 3, viande: 30, epices: 20, conserves: 15, expected: 'banquet' },
    { level: 3, viande: 30, epices: 20, expected: 'roti' },
    { level: 2, viande: 40, epices: 20, expected: 'roti' },
    { level: 3, viande: 30, epices: 20, conserves: 15, activeBanquet: true, expected: 'roti' },
    { level: 1, viande: 30, expected: null },
  ];
  for (const options of dishCases) {
    calls.length = 0;
    costs.length = 0;
    const { state, ai } = fixture(options);
    if (options.activeBanquet) {
      state.units.find((unit) => unit.type === 'knight').banquetUntil = 30;
    }
    ai.update(state);
    const cooking = Sim.abilityState(state, team);
    const dishes = ['banquet', 'roti', 'ragout'].filter((dish) => cooking[dish].readyAt > state.time);
    if (options.expected === null) {
      assert.deepEqual(dishes, []);
      assert.deepEqual(calls, []);
      assert.equal(state.fieldKitchens[team], null);
      assert.equal(state.rubies[team], 300);
      continue;
    }
    assert.deepEqual(calls, [0]);
    assert.deepEqual(costs, [60]);
    assert.ok(state.fieldKitchens[team]);
    assert.deepEqual(dishes, [options.expected]);
    assert.equal(cooking[options.expected].at, 'campagne');
    if (options.expected === 'banquet') {
      assert.equal(state.rubies[team], 240);
      assert.deepEqual(state.ingredients[team], { viande: 0, epices: 0, conserves: 0 });
    }
  }
} finally {
  Sim.fieldKitchen = originalFieldKitchen;
  Sim.recruit = originalRecruit;
}

console.log('PASS : cuisine de campagne de l’IA Cuistots, choix du plat et recharge.');
