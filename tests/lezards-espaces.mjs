import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIZARD_SPRITE_WIDTH } from '../public/game/monster-sprites.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { cellAt } from './helpers/map-path.mjs';

const campNames = ['camp-chemin-nord-est', 'camp-chemin-sud-ouest'];
const leash = 260;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function assertSpacing(camp, lizards) {
  assert.equal(lizards.length, 3, camp.name);
  for (const [index, lizard] of lizards.entries()) {
    assert(Sim.walk[cellAt(lizard.x, lizard.y)], `${camp.name} : case du lézard ${lizard.id} praticable`);
    assert(distance(lizard, camp) < leash, `${camp.name} : lézard ${lizard.id} dans la laisse`);
    for (const other of lizards.slice(index + 1)) {
      assert(distance(lizard, other) >= LIZARD_SPRITE_WIDTH, `${camp.name} : écart entre ${lizard.id} et ${other.id}`);
    }
  }
}

for (const [index, campName] of campNames.entries()) {
  const state = Sim.create();
  const camp = state.camps.find(({ name }) => name === campName);
  const lizards = state.monsters.filter((monster) => monster.camp === campName && monster.type === 'lezard');
  assertSpacing(camp, lizards);
  const homes = lizards.map(({ x, y }) => ({ x, y }));
  for (const [lizardIndex, lizard] of lizards.entries()) {
    state.units = [];
    Sim.spawn(state, 'knight', 0);
    const bait = state.units.at(-1);
    Object.assign(bait, { x: camp.x + (index === 0 ? 320 : -320), y: camp.y, retreat: true });
    assert(Sim.walk[cellAt(bait.x, bait.y)]);
    // Reproduire la cible acquise après un coup, hors du rayon d’aggro des deux autres.
    lizard.targetId = bait.id;
    for (let tick = 0; tick < 240 && !lizard.returning; tick++) {
      Sim.tick(state, 0.05);
    }
    assert(lizard.returning && distance(lizard, camp) > leash, `${campName} : sortie de la laisse`);
    state.units = [];
    for (let tick = 0; tick < 240 && lizard.returning; tick++) {
      Sim.tick(state, 0.05);
    }
    assert.equal(lizard.returning, false, `${campName} : retour terminé`);
    assert(distance(lizard, homes[lizardIndex]) <= 4, `${campName} : retour à son emplacement`);
    assertSpacing(camp, lizards);
  }
}

function lizardBalance(simulation) {
  const lizard = simulation.create().monsters.find(({ type }) => type === 'lezard');
  const { damage, rate } = simulation.stats(lizard.type, lizard.team);
  return { hp: lizard.hp, damage, rate, reward: simulation.neutralReward(lizard.type) };
}

// Comparer l'équilibrage à la base de la branche, avant les changements propres à main.
const referenceRevision = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], {
  encoding: 'utf8',
}).trim();
const referenceDirectory = await mkdtemp(join(tmpdir(), 'cendre-lezards-'));
try {
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', referenceRevision, 'public/game/'], {
    encoding: 'utf8',
  }).trim().split('\n');
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    const content = execFileSync('git', ['show', `${referenceRevision}:${file}`]);
    await writeFile(join(referenceDirectory, file.slice('public/game/'.length)), content);
  }
  await writeFile(join(referenceDirectory, 'package.json'), '{"type":"module"}');
  const { CendreSim: Reference } = await import(pathToFileURL(join(referenceDirectory, 'sim.js')));
  assert.deepEqual(lizardBalance(Sim), lizardBalance(Reference));
} finally {
  await rm(referenceDirectory, { recursive: true, force: true });
}
console.log('PASS : trois Lézards-Piment espacés, retour individuel et équilibre identique à la base de la branche.');
