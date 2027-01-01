import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { diagnose, setup } from '../scripts/mouvement-diag.mjs';

const result = diagnose(3, 6);
assert.equal(result.total, 6);
assert.equal(result.arrived, 6);
assert.ok(result.first > 0);
assert.ok(Number.isFinite(result.ratio) && result.ratio >= 1);
assert.equal(Object.keys(result.table).length, 5);
for (const [name, row] of Object.entries(result.table)) {
  for (const key of ['moyenne', 'p95', 'max']) {
    assert.ok(Number.isFinite(row[key]) && row[key] >= 0, `${name} — ${key}`);
  }
  assert.ok(row.p95 <= row.max);
}

const melee = setup(4);
for (const unit of melee.units) {
  const expected = unit.team === 1 ? 'rat_eboueur' : 'garde_manger';
  assert.equal(Sim.stats(unit.type, unit.team, melee).id, expected);
}

function walkable({ x, y }) {
  assert.ok(Sim.walk[Math.floor(y / Sim.CELL) * Sim.COLS + Math.floor(x / Sim.CELL)]);
}

const corridor = setup(5);
assert.equal(corridor.units.length, 9);
walkable({ x: 1070, y: 450 });
for (const unit of corridor.units) {
  walkable(unit);
  walkable(unit.path.at(-1));
}
for (let column = 37; column <= 55; column++) {
  assert.ok(!Sim.walk[17 * Sim.COLS + column]);
  assert.ok(!Sim.walk[27 * Sim.COLS + column]);
  for (let row = 18; row < 27; row++) {
    assert.ok(Sim.walk[row * Sim.COLS + column]);
  }
}
const crossing = diagnose(5);
assert.equal(crossing.arrived, 9);
assert.equal(crossing.gaps.length, 9);
for (const gap of crossing.gaps) {
  assert.ok([gap.moyenne, gap.p95, gap.max].every(Number.isFinite));
}
assert.ok(Number.isFinite(crossing.widthRatio));
