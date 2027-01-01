import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { CAPACITES } from '../public/game/equilibrage.js';

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.caches = [];
  state.watchtowers = [];
  state.rubies[0] = 0;
  return state;
}

function spawn(state, team, type, x, y) {
  Sim.spawn(state, type, team);
  return Object.assign(state.units.at(-1), { x, y, path: [] });
}

function battle(difficulty) {
  const state = arena();
  const ai = createAI(0, difficulty);
  state.upgrades[0].bouclier = 1;
  const guards = Array.from({ length: 4 }, (_, i) => spawn(state, 0, 'knight', 2010, 1065 + i * 30));
  const chefs = [1090, 1130].map(y => spawn(state, 0, 'mage', 1960, y));
  for (let i = 0; i < 8; i++) {
    const rat = spawn(state, 1, 'knight', 2040 + 30 * (i % 2), 1065 + Math.floor(i / 2) * 30);
    const target = guards[Math.floor(i / 2)];
    Sim.order(state, [rat.id], target.x, target.y, target);
  }
  Sim.visibility(state);
  const counts = { groupHeal: 0, shield: 0 };
  const ready = new Map();
  for (let tick = 0; tick < 600; tick++) {
    ai.update(state);
    for (const unit of [...guards, ...chefs]) {
      const ability = unit.type === 'knight' ? 'shield' : 'groupHeal';
      const next = unit[ability + 'ReadyAt'];
      if (next === ready.get(unit)) continue;
      assert(state.time + 1e-9 >= (ready.get(unit) ?? 0));
      assert.equal(next, state.time + CAPACITES.find(def => def.id === ability).recharge);
      ready.set(unit, next);
      counts[ability]++;
    }
    Sim.tick(state, 0.1);
  }
  return counts;
}

const casts = battle('normal');
assert(casts.groupHeal > 0 && casts.shield > 0, JSON.stringify(casts));
assert.deepEqual(battle('facile'), { groupHeal: 0, shield: 0 });

// Le troisième militaire doit être strictement sous 70 % et dans le rayon.
{
  const state = arena();
  const ai = createAI(0);
  const chef = spawn(state, 0, 'mage', 2010, 1110);
  const guards = [2040, 2070, 2170].map(x => spawn(state, 0, 'knight', x, 1110));
  for (const guard of guards) guard.hp = guard.max * 0.6;
  guards[0].lastDamageAt = 0;
  ai.update(state);
  assert.equal(chef.groupHealReadyAt, undefined);
  assert.equal(guards[0].shieldReadyAt, undefined);
  state.upgrades[0].bouclier = 1;
  state.time = 2.1;
  guards[2].x = 2100;
  guards[2].hp = guards[2].max * 0.7;
  ai.update(state);
  assert.equal(chef.groupHealReadyAt, undefined);
  assert.equal(guards[0].shieldReadyAt, undefined);
  guards[2].hp--;
  guards[0].lastDamageAt = state.time;
  ai.update(state);
  assert(chef.groupHealReadyAt > state.time);
  assert(guards[0].shieldReadyAt > state.time);
}

function poison(difficulty) {
  const state = arena();
  const ai = difficulty && createAI(0, difficulty);
  ai?.update(state);
  const caster = spawn(state, 1, 'mage', 2105, 1110);
  state.upgrades[1].poison = 1;
  const group = Array.from({ length: 6 }, (_, i) =>
    spawn(state, 0, 'archer', 1980 + i % 3 * 30, i < 3 ? 1095 : 1125));
  // Garder le lanceur en vie jusqu'à l'impact, même sans esquive.
  for (const unit of group) unit.cool = 10;
  const outside = spawn(state, 0, 'archer', 1920, 1110);
  Sim.order(state, [outside.id], 1450, 1110);
  Sim.hold(state, 0, group.map(unit => unit.id));
  Sim.visibility(state);
  Sim.tick(state, 0.05);
  const path = outside.path;
  assert.equal(Sim.castAbility(state, 1, { ability: 'poison', ids: [caster.id], x: 2010, y: 1110 }), null);
  assert.equal(Sim.abilitySignals(state, 0).length, 1);
  Sim.order(state, [group[0].id], caster.x, caster.y, caster);
  for (let tick = 0; tick < 40; tick++) {
    const paths = group.map(unit => unit.path);
    ai?.update(state);
    if (difficulty === 'normal' && tick === 0) {
      assert(group.every(unit => unit.retreat && unit.path.length));
    } else {
      group.forEach((unit, index) => assert.equal(unit.path, paths[index]));
    }
    assert.equal(outside.path, path);
    Sim.tick(state, 0.05);
  }
  ai?.update(state);
  assert.equal(group[0].target, caster);
  assert(group.slice(1).every(unit => unit.hold));
  return group.filter(unit => unit.poisonUntil).length;
}

assert(poison('normal') <= 2);
assert(poison(null) >= 5);
assert(poison('facile') >= 5);
console.log('PASS : soutien des Cuistots et esquive du Poison dès Normal.');
