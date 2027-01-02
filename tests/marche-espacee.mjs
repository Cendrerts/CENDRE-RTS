import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { spriteSize } from '../public/game/equilibrage.js';

const hz = 20;
const diameter = spriteSize('knight', Sim.stats('knight', 0));

function march(count, x, y, targetX, targetY, retreat = true) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  const columns = Math.ceil(count / 3);
  for (let index = 0; index < count; index++) {
    Sim.spawn(state, 'knight', 0);
    const unit = state.units.at(-1);
    unit.x = x + (index % columns - (columns - 1) / 2) * 28;
    unit.y = y + (count === 1 ? 0 : Math.floor(index / columns) - 1) * 28;
  }
  Sim.order(state, state.units.map(unit => unit.id), targetX, targetY, null, retreat);
  if (!retreat) return state;
  const slots = state.units.map(unit => unit.path.at(-1));
  for (const a of slots) {
    for (const b of slots) {
      if (a !== b) assert(Math.hypot(a.x - b.x, a.y - b.y) >= diameter);
    }
  }
  return state;
}

function checkCrossing(retreat) {
  const crossing = march(6, 710, 850, 3290, 1350, retreat);
  const history = [];
  let overlaps = 0;
  for (let frame = 0; frame < 10 * hz; frame++) {
    history.push(crossing.units.map(({ x, y }) => ({ x, y })));
    Sim.tick(crossing, 1 / hz);
    const origin = history.length >= 2 * hz ? history.shift() : null;
    for (const [index, unit] of crossing.units.entries()) {
      assert(unit.path.length);
      if (origin) {
        assert(Math.hypot(unit.x - origin[index].x, unit.y - origin[index].y) >= 10, 'Unité bloquée');
      }
      if (crossing.units.some(other => other !== unit &&
          Math.hypot(unit.x - other.x, unit.y - other.y) < 0.75 * diameter)) overlaps++;
    }
  }
  const average = overlaps / crossing.units.length;
  assert(average < 10 * hz * 190 / (34.65 * hz), 'Recouvrement excessif sur dix secondes');
  return average;
}

const average = checkCrossing(true);
const attackMoveAverage = checkCrossing(false);

{
  const state = march(6, 710, 850, 3290, 1350, false);
  const allies = state.units.slice();
  const enemies = [830, 870].map(y => {
    Sim.spawn(state, 'knight', 1);
    return Object.assign(state.units.at(-1), { x: 1510, y });
  });
  Sim.order(state, enemies.map(unit => unit.id), 710, 850, null, false);
  Sim.visibility(state);
  let contact;
  const attackers = new Set();
  for (let frame = 0; frame < 10 * hz; frame++) {
    Sim.tick(state, 1 / hz);
    if (allies.some(unit => unit.target || unit.autoTargetId || unit.chasing)) contact ??= frame;
    if (contact === undefined) continue;
    if (frame - contact >= 3 * hz) break;
    for (const unit of allies) {
      if (enemies.some(enemy => enemy.id === unit.lastAttackTargetId)) attackers.add(unit.id);
    }
  }
  assert(attackers.size >= 4, `${attackers.size} combattants sur 6 en moins de 3 s`);
}

// Rétrécir le couloir nord à quatre cases entre les deux haies.
function traversalTime(count) {
  const state = march(count, 670, 450, 1290, 450);
  for (let frame = 1; frame <= 20 * hz; frame++) {
    Sim.tick(state, 1 / hz);
    if (state.units.every(unit => !unit.path.length && unit.x > 1120)) return frame / hz;
  }
  assert.fail('Goulet non franchi');
}

const ground = Sim.walk.slice();
try {
  for (let row = 18; row < 27; row++) {
    if (row >= 20 && row < 24) continue;
    Sim.walk.fill(0, row * Sim.COLS + 37, row * Sim.COLS + 56);
  }
  const solo = traversalTime(1);
  const group = traversalTime(9);
  console.log({ average, attackMoveAverage, solo, group });
  assert(group < 1.5 * solo);
} finally {
  Sim.walk.set(ground);
}
