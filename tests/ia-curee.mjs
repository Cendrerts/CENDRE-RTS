import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const team = 1;

function spawn(state, type, side, x, y = 1100) {
  Sim.spawn(state, type, side);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, hold: true });
  return unit;
}

function addCorpses(state, king, count, firstId = 1000) {
  const corpses = Array.from({ length: count }, (_, index) => ({
    id: firstId + index,
    x: king.x + index * 30,
    y: king.y,
    team: 0,
    type: 'knight',
    expiresAt: state.time + 60,
  }));
  state.corpses.push(...corpses);
  return corpses;
}

function fixture({ difficulty = 'normal', corpseCount = 4, enemy = false } = {}) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.watchtowers = [];
  state.rubies = [0, 0];
  const king = spawn(state, 'hero', team, 2000);
  for (const offset of [-60, -30, 30, 60, 90, 120]) {
    spawn(state, 'knight', team, king.x + offset);
  }
  Sim.setScavenge(state, team, state.units.map((unit) => unit.id), false);
  const corpses = addCorpses(state, king, corpseCount);
  if (enemy) spawn(state, 'knight', 0, king.x - 120);
  Sim.visibility(state);
  return { state, king, corpses, ai: createAI(team, difficulty) };
}

function advance({ state, ai }, end, afterUpdate = () => {}) {
  while (true) {
    ai.update(state);
    afterUpdate();
    if (state.time >= end) return;
    Sim.tick(state, Math.min(0.125, end - state.time));
  }
}

const originalFeast = Sim.kingFeast;
const calls = [];
Sim.kingFeast = (state, side) => {
  calls.push(state.time);
  return originalFeast(state, side);
};

try {
  const setup = fixture();
  const { state, king, corpses } = setup;
  // Le Roi est assez blessé et éloigné pour que l’IA cherche normalement à le rappeler.
  king.hp = king.max * 0.25;
  let assignedMeals;
  advance(setup, 1, () => {
    if (!calls.length) return;
    const meals = state.units.flatMap((unit) => unit.devour ? [unit.devour] : []);
    assert.equal(meals.length, 4);
    assert(king.devour, 'Le rappel du Roi-Rat doit attendre la fin de son repas.');
    assignedMeals ??= meals;
    assert(meals.every((meal, index) => meal === assignedMeals[index]));
  });
  assert.equal(calls.length, 1);
  assert(calls[0] <= 1, 'La Curée doit partir dans la première seconde.');
  const readyAt = calls[0] + 30;
  assert.equal(Sim.abilityState(state, team).kingFeastReadyAt, readyAt);

  const meat = state.ingredients[team].viande;
  advance(setup, calls[0] + 5);
  const eaten = corpses.filter((corpse) => !state.corpses.includes(corpse));
  assert(eaten.length >= 3, 'Au moins trois cadavres doivent être mangés en cinq secondes.');
  assert(state.ingredients[team].viande >= meat + 3 * 6);

  advance(setup, readyAt - 2);
  addCorpses(state, king, 5, 2000);
  advance(setup, readyAt - 0.125);
  assert.equal(calls.length, 1, 'Aucun nouvel appel à la Curée pendant la recharge.');

  // Garantit trois cadavres disponibles à la fin de la recharge.
  addCorpses(state, king, 4, 3000);
  advance(setup, readyAt);
  assert.deepEqual(calls, [readyAt - 30, readyAt]);

  for (const options of [{ enemy: true }, { corpseCount: 2 }, { difficulty: 'facile' }]) {
    calls.length = 0;
    const blocked = fixture(options);
    advance(blocked, 3);
    assert.deepEqual(calls, [], `Curée inattendue (${JSON.stringify(options)}).`);
    if (options.corpseCount === 2) {
      assert(blocked.state.ingredients[team].viande > 0 || blocked.king.devour,
        'Le repas individuel du Roi-Rat reste disponible.');
    }
  }

  const reserved = fixture();
  const reservedCorpse = reserved.corpses[1];
  assert(Sim.devour(reserved.state, team, [reserved.state.units[3].id], reservedCorpse.id));
  reserved.corpses[2].expiresAt = reserved.state.time;
  calls.length = 0;
  reserved.ai.update(reserved.state);
  assert.deepEqual(calls, [], 'Les cadavres expirés et réservés ne comptent pas.');

  const boundary = fixture({ corpseCount: 3 });
  boundary.corpses[2].x = boundary.king.x + 200;
  boundary.ai.update(boundary.state);
  assert.deepEqual(calls, [0], 'Un cadavre à exactement 200 px compte.');
} finally {
  Sim.kingFeast = originalFeast;
}

console.log('PASS : Curée de l’IA Rats-Goût, repas et recharge.');
