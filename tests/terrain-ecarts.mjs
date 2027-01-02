import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CendreSim as sim } from '../public/game/sim.js';

// Empreinte des 22 000 cases de main avant la correction graphique #505.
const empreinte = createHash('sha256').update(Buffer.from(sim.walk)).digest('hex');
assert.equal(empreinte, '3889bf40ae6e58f8679a5f72344a2109d760da7060ff6588b2245c31ead12471');

const script = fileURLToPath(new URL('../scripts/terrain-ecarts.mjs', import.meta.url));
const sortie = execFileSync(process.execPath, [script, '--rapide'], { encoding: 'utf8' });
const mesure = JSON.parse(sortie);
assert.equal(mesure.cases, 400);
assert.ok(Number.isInteger(mesure.bord) && mesure.bord > 0);
assert.equal(mesure.rouges, 0);
assert.equal(mesure.bleues, 0);
