import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
  rect(x, y, largeur, hauteur) {
    assert.equal(x % CELL, 0);
    assert.equal(y % CELL, 0);
    assert.equal(largeur % CELL, 0);
    assert.equal(hauteur, CELL);
    const debut = y / CELL * COLS + x / CELL;
    masque.fill(1, debut, debut + largeur / CELL);
  },
  clip() {
    throw finDuMasque;
  },
};
assert.throws(() => paintObstacles(contexte, null, {}, sim), erreur => erreur === finDuMasque);
for (const [index, libre] of walk.entries()) {
  assert.equal(masque[index], libre ? 0 : 1, `Masque de la case ${index}`);
}

async function navigateurDisponible() {
  if (process.env.PLAYWRIGHT_MODULE) return true;
  try {
    import.meta.resolve('playwright');
  } catch (erreur) {
    if (erreur.code === 'ERR_MODULE_NOT_FOUND') return false;
    throw erreur;
  }
  const { chromium } = await import('playwright');
  return Boolean(process.env.CHROME_PATH || existsSync('/usr/bin/chromium') || existsSync(chromium.executablePath()));
}

if (await navigateurDisponible()) {
  const script = fileURLToPath(new URL('../scripts/terrain-ecarts.mjs', import.meta.url));
  const sortie = execFileSync(process.execPath, [script, '--rapide'], { encoding: 'utf8' });
  const mesure = JSON.parse(sortie);
  assert.equal(mesure.cases, 400);
  assert.ok(Number.isInteger(mesure.bord) && mesure.bord > 0);
  assert.equal(mesure.rouges, 0);
  assert.equal(mesure.bleues, 0);
}
