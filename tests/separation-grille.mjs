import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Comparer la grille à un parcours quadratique qui applique exactement les
// mêmes corrections de collision, dans l'ordre de résolution d'origine.
const directory = await mkdtemp(join(tmpdir(), 'cendre-separation-grille-'));
try {
  await cp(new URL('../public/game/', import.meta.url), directory, { recursive: true });
  await writeFile(join(directory, 'package.json'), '{"type":"module"}');
  const source = await readFile(join(directory, 'sim.js'), 'utf8');
  const separateSource = source.match(/^function separate\([^\n]*\n[\s\S]+?^}/m)?.[0];
  assert(separateSource, 'La simulation contient la passe de séparation');
  const gridLookup = /    const x = cache\.cellX\[i\];[\s\S]+?    candidates\.sort\(byIndex\);/;
  assert.match(separateSource, gridLookup);
  const reference = separateSource.replaceAll('separate', 'referenceSeparate').replace(gridLookup, `
    for (let j = i + 1; j < units.length; j++) {
      candidates.push(j);
    }`);
  await writeFile(join(directory, 'sim.js'), `${source}\n${reference}\nexport { separate, referenceSeparate };\n`);
  const { CendreSim: Sim, separate, referenceSeparate } = await import(pathToFileURL(join(directory, 'sim.js')));
  const state = Sim.create();
  for (const dt of [1 / 60, 0.1, 0.005, 0.5, 0]) {
    const maximumRestingPush = 1.2 * (30 * dt);
    const cellSize = 42 + 2 * 10 * maximumRestingPush;
    const units = Array.from({ length: 200 }, (_, index) => {
      // Interleave distant groups in array order; straddle grid boundaries.
      const group = index % 4;
      const pair = Math.floor(index / 2);
      const x = group < 2 ? cellSize * Math.max(1, Math.floor(850 / cellSize)) + (pair % 7 - 3) * 6 : 390 + pair % 9 * 19;
      const y = group < 2 ? 1750 + (Math.floor(pair / 7) % 5 - 2) * 7 : 450 + Math.floor(pair / 9) * 19;
      return {
        id: 1000 - index,
        type: ['knight', 'mage', 'commis', 'archer', 'hero'][index % 5],
        team: Math.floor(index / 3) % 2,
        hp: index % 23 === 0 ? 0 : 100,
        x: Math.min(Sim.W - 1, x),
        y,
        path: index % 3 === 0 ? [{ x: 950, y: 1750 }] : [],
        harvest: index % 7 === 0 ? { mine: 0 } : null,
        retreat: index % 3 === 0,
      };
    });
    // Exact overlaps, including mobile units, fighters and harvesters.
    for (let index = 0; index < 40; index++) {
      units[index].x = 850;
      units[index].y = 1750;
    }
    const fighting = new Set(units.filter((_, index) => index % 6 === 0).map((unit) => unit.id));
    const expected = structuredClone(units);
    const initial = structuredClone(units);
    for (let pass = 0; pass < 100; pass++) {
      referenceSeparate(expected, fighting, dt, state);
      separate(units, fighting, dt, state);
      assert.deepEqual(units, expected, `dt=${dt}, passe ${pass + 1}`);
    }
    if (dt > 0) assert.notDeepEqual(units, initial, 'La foule doit effectivement bouger');
  }
  console.log('Séparation par grille : 200 unités, combat, récolte, superpositions, cinq dt, 100 passes identiques');
} finally {
  await rm(directory, { recursive: true, force: true });
}
