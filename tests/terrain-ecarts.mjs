import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CendreSim as sim } from '../public/game/sim.js';
import { paintObstacles } from '../public/game/terrain.js';

// Empreinte des 22 000 cases de main avant la correction graphique #505.
const empreinte = createHash('sha256').update(Buffer.from(sim.walk)).digest('hex');
assert.equal(empreinte, '3889bf40ae6e58f8679a5f72344a2109d760da7060ff6588b2245c31ead12471');

// Contrôler le masque sur toute la carte, même sans navigateur.
const { CELL, COLS, walk } = sim;
const masque = new Uint8Array(walk.length);
const finDuMasque = new Error('Découpage terminé');
const contexte = {
  save() {},
  beginPath() {
    masque.fill(0);
  },
  roundRect(x, y, largeur, hauteur, rayons) {
    assert.equal(largeur, CELL);
    assert.equal(hauteur, CELL);
    const ligne = y / CELL;
    const colonne = x / CELL;
    masque[ligne * COLS + colonne] = 1;
    const libre = (dx, dy) => colonne + dx >= 0 && colonne + dx < COLS &&
      walk[(ligne + dy) * COLS + colonne + dx] === 1;
    const coins = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [index, [dx, dy]] of coins.entries()) {
      if (libre(dx, 0) && libre(0, dy)) assert.ok(rayons[index] >= 8);
    }
  },
  moveTo() {},
  lineTo() {},
  arcTo() {},
  quadraticCurveTo() {},
  closePath() {},
  clip() {
    throw finDuMasque;
  },
};
assert.throws(() => paintObstacles(contexte, null, {}, sim), erreur => erreur === finDuMasque);
for (const [index, libre] of walk.entries()) {
  assert.equal(masque[index], libre ? 0 : 1, `Masque de la case ${index}`);
}

if (process.env.PLAYWRIGHT_MODULE) {
  const script = fileURLToPath(new URL('../scripts/terrain-ecarts.mjs', import.meta.url));
  const sortie = execFileSync(process.execPath, [script, '--sans-images'], { encoding: 'utf8' });
  const mesure = JSON.parse(sortie);
  assert.equal(mesure.cases, walk.length);
  assert.equal(mesure.bord, 3554);
  assert.ok(mesure.rouges / mesure.bord <= 0.02);
  assert.ok(mesure.bleues / mesure.bord <= 0.02);
}
