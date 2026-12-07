import assert from 'node:assert/strict';
import { view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

function scenario(time = 0) {
  const state = Sim.create();
  state.time = time;
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function addUnit(state, type, team, x = 950, y = 850) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, hold: true, harvest: null, path: [] });
  return unit;
}

function advance(state, seconds) {
  for (let step = 0; step < Math.round(seconds * 20); step++) {
    Sim.tick(state, 0.05);
  }
}

function near(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) <= 0.3, `${label} : ${actual} PV, attendu ${expected}`);
}

const idle = scenario(40);
const guard = addUnit(idle, 'knight', 0);
const worker = addUnit(idle, 'commis', 1, 1350);
const hero = addUnit(idle, 'hero', 1, 1550);
for (const unit of idle.units) {
  unit.hp = unit.max / 2;
}
advance(idle, 5);
assert.equal(guard.hp, guard.max / 2);
for (let second = 1; second <= 10; second++) {
  advance(idle, 1);
  for (const unit of [guard, worker, hero]) {
    near(unit.hp, unit.max * (0.5 + second * 0.02), `Repos depuis ${5 + second} s`);
  }
}
advance(idle, 15);
near(guard.hp, guard.max, 'Plein à 30 s');
advance(idle, 0.05);
assert.equal(guard.hp, guard.max);

guard.hp = guard.max - 1.4;
assert.equal(view(idle, 0).units.find(({ id }) => id === guard.id).hp, guard.max - 1);
assert.equal(guard.hp, guard.max - 1.4, 'Le snapshot préserve les PV de la simulation');

const battle = scenario(40);
const attacker = addUnit(battle, 'knight', 0);
const target = addUnit(battle, 'knight', 1, 980);
attacker.hp = attacker.max / 2;
attacker.target = target;
target.cool = 100;
Sim.visibility(battle);
for (let step = 0; step < 160 && !(attacker.lastAttackAt > 45); step++) {
  Sim.tick(battle, 0.05);
}
assert.equal(attacker.lastAttackAt, battle.time);
assert.ok(attacker.lastAttackAt > 45);
assert.equal(attacker.hp, attacker.max / 2, 'Les attaques répétées empêchent le soin');
assert.equal(target.lastDamageAt, attacker.lastAttackAt);
const hitAt = attacker.lastAttackAt;
const targetHp = target.hp;
attacker.target = null;
attacker.x -= 400;
for (const unit of battle.units) {
  unit.autoTargetId = null;
}
advance(battle, 4);
assert.equal(attacker.hp, attacker.max / 2, 'Un coup porté relance le délai');
assert.equal(target.hp, targetHp, 'Un coup reçu relance le délai');
advance(battle, 6);
const healingSeconds = battle.time - hitAt - 5;
near(attacker.hp, attacker.max * (0.5 + healingSeconds * 0.02), 'Soin après le repli de 400 px');
near(attacker.hp, attacker.max * 0.6, 'Environ 10 % récupérés après 10 s de repli');
near(target.hp, targetHp + target.max * healingSeconds * 0.02, 'Soin après le dernier dégât');

const embers = scenario(250);
const burned = addUnit(embers, 'commis', 1);
burned.hp = burned.max / 2;
advance(embers, 6);
assert.equal(burned.lastDamageAt, embers.time, 'Le foyer relance le délai même pour un ouvrier');
const burnedHp = burned.hp;
burned.x += 400;
advance(embers, 5);
assert.equal(burned.hp, burnedHp);
advance(embers, 1);
near(burned.hp, burnedHp + burned.max * 0.02, 'Soin après la dernière brûlure');

const excluded = Sim.create();
excluded.units = [];
const neutral = excluded.monsters[0];
const base = excluded.bases[0];
const slot = excluded.slots[0][0];
const building = Sim.BUILDINGS[0][0];
excluded.rubies[0] = building.cost;
assert.ok(Sim.construct(excluded, 0, building.id, slot.baseId, slot.id));
for (const entity of [neutral, base, slot.batiment]) {
  entity.hp = entity.max / 2;
}
advance(excluded, 10);
for (const entity of [neutral, base, slot.batiment]) {
  assert.equal(entity.hp, entity.max / 2);
}
neutral.x += 500;
advance(excluded, 0.05);
assert.equal(neutral.hp, neutral.max, 'La laisse restaure toujours les PV du neutre');

console.log('PASS : délai, cadence, plafond, combat, repli, braises, exclusions et snapshot.');
