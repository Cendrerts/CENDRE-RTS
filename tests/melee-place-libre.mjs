import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';

const dt = 0.05;

function battlefield() {
  const state = Sim.create({ factions: ['cuistots', 'cuistots'] });
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function spawn(state, type, team, x, y) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y });
  return unit;
}

// #432 mesure les pas physiques dès 0,1 px, y compris la fraction que
// #500 conserve pour le prochain tick avant de rendre le déplacement visible.
function combatPosition(unit) {
  return {
    x: unit.x + (unit.meleeRemainder?.x ?? 0),
    y: unit.y + (unit.meleeRemainder?.y ?? 0),
    cool: unit.cool,
  };
}

function battle(mixed) {
  const state = battlefield();
  for (const team of [0, 1]) {
    const ids = [];
    const center = team ? 1650 : 850;
    for (let index = 0; index < 20; index++) {
      const type = !mixed || index < 10 ? 'knight' : index < 18 ? 'archer' : 'mage';
      const x = center + (index % 5 - 2) * 30;
      const y = 440 + (Math.floor(index / 5) - 1.5) * 30;
      ids.push(spawn(state, type, team, x, y).id);
    }
    Sim.order(state, ids, 2500 - center, 440, null, false);
  }
  Sim.visibility(state);
  const idle = new Map();
  const blocked = new Set();
  let combat = 0;
  let attacking = 0;
  let start;
  // Chaque remise à zéro de cool couvre un cycle de frappe, borné par la mort ou la fin du combat.
  const activeUntil = new Map();
  while (state.units.some(unit => unit.team !== state.units[0].team)) {
    assert(state.time < 180);
    const before = state.units.map(combatPosition);
    const units = state.units.slice();
    Sim.tick(state, dt);
    if (!start && units.some((unit, index) => unit.cool > before[index].cool)) start = state.time;
    for (const [index, unit] of units.entries()) {
      const previous = before[index];
      const hit = unit.cool > previous.cool;
      if (hit) activeUntil.set(unit, state.time + unit.cool);
      if (!start || unit.hp <= 0 || (mixed && unit.type !== 'archer')) continue;
      combat++;
      if (state.time + 1e-9 < activeUntil.get(unit)) attacking++;
      const near = state.units.some(enemy => enemy.team !== unit.team &&
        Math.hypot(enemy.x - unit.x, enemy.y - unit.y) < 300);
      const current = combatPosition(unit);
      const still = Math.hypot(previous.x - current.x, previous.y - current.y) < 0.1;
      const ticks = near && still && !hit ? (idle.get(unit) ?? 0) + 1 : 0;
      idle.set(unit, ticks);
      if (ticks * dt > 2) blocked.add(unit);
    }
  }
  const rate = attacking / combat;
  const label = mixed ? 'Boucher-Tireurs' : 'Garde-Manger';
  console.log(`${label} — ${(rate * 100).toFixed(1)} % de frappe, ${blocked.size} en attente, ${(state.time - start).toFixed(2)} s`);
  return { rate, blocked: blocked.size };
}

const melee = battle(false);
assert(melee.blocked <= 4, 'Au plus quatre unités immobiles sans frapper pendant plus de deux secondes');
assert(melee.rate >= 0.75, 'Les Garde-Manger frappent au moins 75 % du temps');
assert(battle(true).rate >= 0.90, 'Les Boucher-Tireurs frappent au moins 90 % du temps');

function fullRing(explicit, distance) {
  const state = battlefield();
  const target = spawn(state, 'knight', 1, 1250, 440);
  target.hold = true;
  const firstRank = [];
  for (let index = 0; index < 6; index++) {
    const angle = (index + 0.5) * Math.PI / 3;
    firstRank.push(spawn(state, 'knight', 0, target.x + 30 * Math.cos(angle), target.y + 30 * Math.sin(angle)));
  }
  const attacker = spawn(state, 'knight', 0, 1294, 440);
  const alternative = spawn(state, 'knight', 1, attacker.x + distance, 440);
  // Éclairer aussi les cibles au-delà de la vision du Garde-Manger.
  spawn(state, 'knight', 0, 1450, 500).hold = true;
  alternative.hold = true;
  Sim.visibility(state);
  Sim.order(state, firstRank.map(unit => unit.id), target.x, target.y, target);
  if (explicit) Sim.order(state, [attacker.id], target.x, target.y, target);
  else attacker.autoTargetId = target.id;
  Sim.tick(state, dt);
  assert(firstRank.every(unit => unit.lastAttackTargetId === target.id));
  if (explicit) {
    assert.equal(attacker.target, target);
    assert.equal(attacker.lastAttackTargetId, undefined);
  } else if (distance > 200) {
    assert.equal(attacker.autoTargetId, target.id);
    assert.equal(attacker.lastAttackTargetId, undefined);
  } else {
    assert.equal(attacker.autoTargetId, alternative.id);
    if (distance <= 32) assert.equal(attacker.lastAttackTargetId, alternative.id);
  }
}

fullRing(true, 30);
fullRing(false, 30);
fullRing(false, 200);
fullRing(false, 201);
