import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const movingTo = (unit, point) => !unit.retreat && unit.attackDestination &&
  distance(unit.attackDestination, point) < 60;
const returningTo = (unit, point) => unit.retreat && unit.path.length &&
  distance(unit.path.at(-1), point) < 60;

function scenario(count, difficulty = 'normal', team = 0) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.watchtowers = [];
  state.rubies[team] = 0;
  const base = state.bases[team];
  const rally = { x: base.x + (team ? -110 : 110), y: base.y + (team ? 65 : -65) };
  const military = Array.from({ length: count }, () => {
    Sim.spawn(state, 'knight', team);
    return state.units.at(-1);
  });
  state.pantries[1 - team].stock = 40;
  const ai = createAI(team, difficulty);
  function update() {
    state.visible[team].fill(1);
    ai.update(state);
  }
  function advance(seconds, until = () => false) {
    const deadline = state.time + seconds;
    while (state.time < deadline && !until()) {
      Sim.tick(state, 0.1);
      update();
    }
  }
  return { state, military, rally, ai, update, advance };
}

for (const team of [0, 1]) {
  const { state, military, rally, update, advance } = scenario(8, 'normal', team);
  const target = state.pantries[1 - team];
  update();
  const raiders = military.filter((unit) => movingTo(unit, target));
  assert.equal(raiders.length, 2, 'Deux militaires partent en attaque-déplacement');
  advance(60, () => state.ingredients[team].conserves > 0);
  assert(state.time < 60 && state.ingredients[team].conserves > 0, 'Pillage en moins de 60 s');
  advance(15, () => raiders.every((unit) => returningTo(unit, rally)));
  assert(state.ingredients[team].conserves >= 15);
  assert(raiders.every((unit) => returningTo(unit, rally)), 'Les deux pilleurs rentrent au ralliement');
  for (let tick = 0; tick < 590; tick++) {
    Sim.tick(state, 0.1);
    update();
    assert(!military.some((unit) => movingTo(unit, target)), 'Pas de nouveau raid avant 60 s');
  }
}

for (const [count, difficulty] of [[7, 'normal'], [8, 'facile']]) {
  const { state, military, update, advance } = scenario(count, difficulty);
  const target = state.pantries[1];
  update();
  advance(60, () => military.some((unit) => movingTo(unit, target)));
  assert(!military.some((unit) => movingTo(unit, target)), `${difficulty} avec ${count} militaires`);
  assert.equal(state.ingredients[0].conserves, 0);
}

{
  const { state, military, rally, ai, advance } = scenario(8);
  const target = state.pantries[1];
  state.visible[0].fill(0);
  ai.update(state);
  const raiders = military.filter((unit) => movingTo(unit, target));
  assert.equal(raiders.length, 2, 'La symétrie donne la cible dans le brouillard');
  raiders[0].hp = 0;
  advance(2, () => returningTo(raiders[1], rally));
  assert(returningTo(raiders[1], rally), 'Le survivant rentre après la perte de son partenaire');
}

{
  const { state, military, rally, ai, update, advance } = scenario(8);
  const target = state.pantries[1];
  update();
  const raiders = military.filter((unit) => movingTo(unit, target));
  assert.equal(raiders.length, 2);
  for (let recruit = 0; recruit < 6; recruit++) {
    Sim.spawn(state, 'knight', 0);
  }
  advance(3, () => ai.metrics.waves > 0);
  assert.equal(ai.metrics.waves, 1, 'Une vague part lorsque douze réservistes sont prêts');
  assert(raiders.every((unit) => returningTo(unit, rally)), 'Le départ de la vague rappelle les deux pilleurs');
}

{
  const { state, military, rally, ai, update, advance } = scenario(8, 'difficile');
  state.time = 209.2;
  update();
  const raiders = military.filter((unit) => movingTo(unit, state.pantries[1]));
  assert.equal(raiders.length, 2);
  const crowd = military.filter((unit) => !raiders.includes(unit));
  while (crowd.length < 20) {
    Sim.spawn(state, 'knight', 0);
    crowd.push(state.units.at(-1));
  }
  for (const [index, unit] of crowd.entries()) {
    unit.x = rally.x + (index % 5 - 2) * 12;
    unit.y = rally.y + (Math.floor(index / 5) - 1.5) * 12;
  }
  for (const [index, unit] of raiders.entries()) {
    unit.x = rally.x + 190;
    unit.y = rally.y + index * 24;
  }
  state.ingredients[0].conserves = 15;
  advance(1, () => raiders.every((unit) => returningTo(unit, rally)));
  assert(raiders.every((unit) => returningTo(unit, rally)), 'Les pilleurs rentrent vers les vingt unités au ralliement');
  const returnStartedAt = state.time;
  advance(30, () => ai.metrics.waves > 0);
  assert(state.time - returnStartedAt < 30, 'Les pilleurs sont disponibles en moins de 30 s');
  assert.equal(ai.metrics.waves, 1);
  assert(raiders.every((unit) => !unit.retreat && unit.attackDestination &&
    !movingTo(unit, state.pantries[1])), 'Les deux pilleurs repartent dans la vague');
}

{
  const { state, military, rally, update, advance } = scenario(8);
  const target = state.pantries[1];
  target.stock = 0;
  state.pantryTimers[1].refillAt = Infinity;
  const raidStartedAt = state.time;
  update();
  const raiders = military.filter((unit) => movingTo(unit, target));
  assert.equal(raiders.length, 2);
  advance(50, () => raiders.every((unit) => returningTo(unit, rally)));
  assert(state.time - raidStartedAt >= 45, 'Le raid dispose de 45 s pour rapporter des Conserves');
  assert(state.time - raidStartedAt < 50, 'Un raid à vide est rappelé en moins de 50 s');
  assert(raiders.every((unit) => returningTo(unit, rally)));
  assert.equal(state.ingredients[0].conserves, 0);
}

const { state, military, rally, update, advance } = scenario(6);
const pantry = state.pantries[0];
pantry.stock = 40;
const intruders = [-15, 15].map((offset) => {
  Sim.spawn(state, 'knight', 1);
  const intruder = state.units.at(-1);
  Object.assign(intruder, { x: pantry.x, y: pantry.y + offset, cool: 100, hold: true });
  return intruder;
});
update();
advance(10, () => military.some((unit) => movingTo(unit, pantry)));
assert(state.ingredients[1].conserves > 0, 'L’alerte provient du pillage simulé');
const defenders = military.filter((unit) => movingTo(unit, pantry));
assert(defenders.length >= 2 && defenders.length <= 4 && state.time < 10);
advance(10, () => intruders.some((intruder) => intruder.hp < intruder.max));
assert(defenders.some((unit) => intruders.some((intruder) => unit.lastAttackTargetId === intruder.id)));
for (const intruder of intruders) {
  intruder.x += 200;
  intruder.y += 200;
}
advance(2, () => defenders.every((unit) => returningTo(unit, rally)));
assert(defenders.every((unit) => returningTo(unit, rally)), 'Les défenseurs rentrent après le départ des pilleurs');

console.log('IA garde-manger : raid, seuil, difficulté, retour, délai et défense validés.');
