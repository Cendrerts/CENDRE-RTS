import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { arena, arrivals, battlefield, melee, mixedTypes, rendezvous, spawn } from './helpers/collision-scenarios.mjs';

const dt = 1 / 60;
const movingRadius = (unit) => Sim.MOVING_RADII[unit.type];
const restingRadius = (unit) => Sim.RESTING_RADII[unit.type];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function assertSpacing(units, radius) {
  for (const [index, unit] of units.entries()) {
    for (const other of units.slice(index + 1)) {
      const minimum = 0.8 * (radius(unit) + radius(other));
      assert(distance(unit, other) >= minimum, `Unités ${unit.id} et ${other.id} à ${distance(unit, other).toFixed(2)} px (< ${minimum})`);
    }
  }
}

const radii = mixedTypes.map((type) => Sim.MOVING_RADII[type]);
assert(radii.every((radius, index) => index === 0 || radius > radii[index - 1]));

const gathering = arrivals(Sim);
for (let step = 0; step < 15 / dt; step++) Sim.tick(gathering, dt);
assert.equal(gathering.units.length, 30);
assert(gathering.units.every((unit) => !unit.path.length), 'Arrivée des 30 unités');
assertSpacing(gathering.units, restingRadius);
const meanRadius = gathering.units.reduce((sum, unit) => sum + movingRadius(unit), 0) / gathering.units.length;
const maximumRadius = 1.6 * Math.sqrt(30) * meanRadius * 1.2;
const center = {
  x: gathering.units.reduce((sum, unit) => sum + unit.x, 0) / gathering.units.length,
  y: gathering.units.reduce((sum, unit) => sum + unit.y, 0) / gathering.units.length,
};
assert(distance(center, rendezvous) <= 2 * meanRadius + Sim.CELL);
const groupRadius = Math.max(...gathering.units.map((unit) => distance(unit, center)));
assert(groupRadius <= maximumRadius, `Rayon du paquet : ${groupRadius.toFixed(2)} px (> ${maximumRadius.toFixed(2)})`);

const passage = battlefield(Sim);
const exit = { x: 950, y: 1750 };
// Seule la porte de la base ouest relie cette formation à la sortie.
const walkable = (x, y) => Sim.walk[Math.floor(y / Sim.CELL) * Sim.COLS + Math.floor(x / Sim.CELL)];
assert(walkable(730, 1750) && !walkable(730, 1650) && !walkable(730, 1850));
for (let index = 0; index < 30; index++) {
  const unit = spawn(Sim, passage, mixedTypes[index % mixedTypes.length], 0,
    630 - 32 * (index % 5), 1670 + Math.floor(index / 5) * 32);
  Sim.order(passage, [unit.id], exit.x, exit.y);
}
const previousDistances = new Map(passage.units.map((unit) => [unit.id, distance(unit, exit)]));
const slowSeconds = new Map();
const crossed = new Set();
for (let second = 1; second <= 15; second++) {
  for (let step = 0; step < 1 / dt; step++) Sim.tick(passage, dt);
  for (const unit of passage.units) {
    assert(walkable(unit.x, unit.y));
    if (unit.x >= 820) crossed.add(unit.id);
    if (!unit.path.length) continue;
    const remaining = distance(unit, exit);
    const progress = previousDistances.get(unit.id) - remaining;
    previousDistances.set(unit.id, remaining);
    const slow = progress >= 20 ? 0 : (slowSeconds.get(unit.id) ?? 0) + 1;
    assert(slow < 2, `Unité ${unit.id} bloquée à la seconde ${second} (${progress.toFixed(1)} px)`);
    slowSeconds.set(unit.id, slow);
  }
}
assert.equal(crossed.size, 30, 'Les 30 unités ont franchi le goulet');
assert(passage.units.every((unit) => !unit.path.length));

for (const moving of [false, true]) {
  const overtaking = battlefield(Sim);
  const runner = spawn(Sim, overtaking, 'commis', 0, 520, 1750);
  const obstacle = spawn(Sim, overtaking, 'mage', 0, 580, 1750);
  Sim.order(overtaking, [runner.id], 950, 1750);
  if (moving) Sim.order(overtaking, [obstacle.id], 990, 1750);
  for (let step = 0; step < 3 / dt; step++) {
    Sim.tick(overtaking, dt);
    assertSpacing(overtaking.units, movingRadius);
  }
  assert(runner.x > obstacle.x + movingRadius(obstacle), 'Le Commis contourne le Chaman');
}

const { state, target, attackers } = melee(Sim);
target.hp = target.max = 3000;
const radius = movingRadius(attackers[0]);
const limit = Math.floor(2 * Math.PI * (movingRadius(target) + radius + 2) / (2 * radius));
let peak = 0;
let firstWave = [];
for (let step = 0; step < 3 / dt; step++) {
  Sim.tick(state, dt);
  const hitting = attackers.filter((unit) => unit.lastAttackAt === state.time && unit.lastAttackTargetId === target.id);
  if (hitting.length > peak) {
    peak = hitting.length;
    firstWave = hitting;
  }
  assert(hitting.length <= limit);
}
assert.equal(peak, limit, 'Le premier rang occupe toutes les places');
const waiting = attackers.filter((unit) => !firstWave.includes(unit));
assert(waiting.every((unit) => unit.lastAttackAt === undefined), 'Le second rang attend');
assertSpacing(state.units, movingRadius);

// Un attaquant mort libère une place sans qu'un nouvel ordre soit nécessaire.
firstWave[0].hp = 0;
for (let step = 0; step < 2 / dt; step++) Sim.tick(state, dt);
assert(waiting.some((unit) => unit.lastAttackTargetId === target.id), 'Une place libérée est reprise');

const next = spawn(Sim, state, 'hero', 1, arena.x + 18, arena.y);
next.retreat = true;
next.hp = next.max = 3000;
target.hp = 1;
for (let step = 0; step < 3 / dt; step++) Sim.tick(state, dt);
assert(!state.units.includes(target));
assert(attackers.filter((unit) => unit.hp > 0).every((unit) => unit.lastAttackTargetId === next.id));
assertSpacing(state.units, movingRadius);

const shooting = battlefield(Sim);
const dummy = spawn(Sim, shooting, 'commis', 1, arena.x, arena.y);
dummy.retreat = true;
dummy.hp = dummy.max = 3000;
const archers = [];
for (let index = 0; index < 10; index++) {
  const angle = index * 2 * Math.PI / 10;
  archers.push(spawn(Sim, shooting, 'archer', 0, arena.x + 90 * Math.cos(angle), arena.y + 90 * Math.sin(angle)));
}
Sim.visibility(shooting);
Sim.order(shooting, archers.map(({ id }) => id), dummy.x, dummy.y, dummy);
Sim.tick(shooting, dt);
assert(archers.every((unit) => unit.lastAttackAt === shooting.time && unit.lastAttackTargetId === dummy.id));
console.log(`Collisions : rayon du paquet ${groupRadius.toFixed(1)} px, 30 passages, ${limit}/8 places de mêlée, 10 tirs simultanés`);
