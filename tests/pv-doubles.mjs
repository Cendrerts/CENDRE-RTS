import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { CendreSim as Sim } from '../public/game/sim.js';

// Le Garde-Manger est passé de 400 à 300 PV (#405) : la référence « avant #388 » reste à ×2 de l'ancien jeu.
const CURRENT_HP = [{ knight: 300 }, {}];
const EXPECTED = [
  { hero: 840, commis: 100, knight: 400, archer: 180, mage: 300 },
  { hero: 720, commis: 90, knight: 220, archer: 120, mage: 160 },
];
const STEP = 1 / 20;

function measure(Simulation, state, finished) {
  Simulation.visibility(state);
  for (let step = 1; step <= 180 / STEP; step++) {
    Simulation.tick(state, STEP);
    if (finished()) return step * STEP;
  }
  assert.fail('Le combat doit se terminer en moins de trois minutes simulées');
}

function mirror(Simulation, faction) {
  const state = Simulation.create({ factions: [faction, faction] });
  state.units = [];
  state.monsters = [];
  state.camps = [];
  for (let y = 965; y <= 1235; y += 10) {
    for (let x = 1985; x <= 2015; x += 10) {
      const cell = Math.floor(y / Simulation.CELL) * Simulation.COLS + Math.floor(x / Simulation.CELL);
      assert.ok(Simulation.walk[cell] && !Simulation.forest({ x, y }), 'Le terrain du combat doit être dégagé');
    }
  }
  for (const team of [0, 1]) {
    for (let index = 0; index < 10; index++) {
      Simulation.spawn(state, 'knight', team);
      Object.assign(state.units.at(-1), {
        x: 1985 + team * 30,
        y: 965 + index * 30,
      });
    }
  }
  return measure(Simulation, state, () => !state.units.some((unit) => unit.team === 0) ||
    !state.units.some((unit) => unit.team === 1));
}

function boarCamp(Simulation) {
  const state = Simulation.create();
  const camp = state.camps.find(({ name }) => name === 'camp-chemin-centre-ouest');
  state.units = [];
  state.camps = [camp];
  state.monsters = state.monsters.filter((monster) => monster.camp === camp.name);
  assert.ok(state.monsters.length > 0 && state.monsters.every(({ type }) => type === 'sanglier'));
  for (let index = 0; index < 6; index++) {
    Simulation.spawn(state, 'knight', 0);
    Object.assign(state.units.at(-1), {
      x: camp.x - 45 + (index % 2) * 30,
      y: camp.y - 30 + Math.floor(index / 2) * 30,
    });
  }
  const totalMax = state.units.reduce((total, unit) => total + unit.max, 0);
  measure(Simulation, state, () => state.monsters.length === 0);
  return 1 - state.units.reduce((total, unit) => total + unit.hp, 0) / totalMax;
}

function withinTolerance(actual, expected, label) {
  assert.ok(Math.abs(actual / expected - 1) <= 0.15, `${label} (${actual} mesuré, ${expected} attendu à ±15 %)`);
}

const directory = mkdtempSync(join(tmpdir(), 'cendre-pv-doubles-'));
try {
  // Garder la référence d'avant #388 après sa fusion dans main.
  const before = 'c6699551ecd694c7f1934497a536ec70d7bbd40e';
  const mainConfig = execFileSync('git', ['show', 'origin/main:public/game/cooks-config.js'], { encoding: 'utf8' });
  const ref = /hp: 420,/.test(mainConfig) ? 'origin/main' : before;
  const paths = execFileSync('git', ['ls-tree', '-r', '--name-only', ref, 'public/game/'], { encoding: 'utf8' });
  for (const path of paths.trim().split('\n').filter((file) => file.endsWith('.js'))) {
    writeFileSync(join(directory, path.slice('public/game/'.length)), execFileSync('git', ['show', `${ref}:${path}`]));
  }
  writeFileSync(join(directory, 'package.json'), '{"type":"module"}');
  const { CendreSim: Reference } = await import(pathToFileURL(join(directory, 'sim.js')));
  const oldState = Reference.create({ factions: ['rats', 'cuistots'] });
  oldState.units = [];
  for (const [team, values] of EXPECTED.entries()) {
    for (const [type, hp] of Object.entries(values)) {
      assert.equal(Sim.stats(type, team).hp, CURRENT_HP[team][type] ?? hp);
      Reference.spawn(oldState, type, 1 - team);
      const unit = oldState.units.at(-1);
      assert.equal(unit.max * 2, hp);
      unit.hp -= 7;
    }
  }
  const migrated = Sim.restore(Reference.serialize(oldState));
  assert.ok(migrated);
  assert.equal(migrated.units.length, oldState.units.length);
  for (const [index, unit] of migrated.units.entries()) {
    assert.equal(unit.hp, oldState.units[index].hp);
    const doubled = oldState.units[index].max * 2;
    // Seule exception : le Garde-Manger, passé de 400 à 300 PV (#405).
    assert.equal(unit.max, doubled === 400 && unit.type === 'knight' && unit.max === 300 ? 300 : doubled);
  }
  assert.deepEqual(migrated.bases, oldState.bases);

  for (const faction of ['cuistots', 'rats']) {
    const previous = mirror(Reference, faction);
    const current = mirror(Sim, faction);
    console.log(`${faction} 10 contre 10 : ${previous.toFixed(2)} s → ${current.toFixed(2)} s`);
    // Cuistots : Chef 50 dégâts sans zone et Garde-Manger 300 PV (#405) → durée re-mesurée à 24,05 s au lieu de ×2.
    withinTolerance(current, faction === 'cuistots' ? 24.05 : previous * 2, faction);
  }
  const previousLoss = boarCamp(Reference);
  const currentLoss = boarCamp(Sim);
  console.log(`Camp de Sangliers : ${(previousLoss * 100).toFixed(2)} % → ${(currentLoss * 100).toFixed(2)} % des PV max perdus`);
  // Garde-Manger à 300 PV (#405) : la même perte en PV pèse plus, re-mesuré à 12 % (8 % avant).
  withinTolerance(currentLoss, 0.12, 'Camp de Sangliers');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
