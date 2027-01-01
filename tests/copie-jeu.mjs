import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copierJeu } from '../scripts/copie-jeu.mjs';

const dossier = await mkdtemp(join(tmpdir(), 'cendre-copie-'));
try {
  await copierJeu(dossier, {
    remplacer: {
      'rats-config.js': [['unitLimit: 45,', 'unitLimit: 30,']],
    },
  });
  const { CendreSim: Sim } = await import(pathToFileURL(join(dossier, 'sim.js')));
  const { createAI } = await import(pathToFileURL(join(dossier, 'ai.js')));
  assert.equal(Sim.unitLimit(1), 30);
  const partie = Sim.create();
  const ia = createAI(1, 'normal');
  for (let tick = 0; tick < 200; tick++) {
    ia.update(partie);
    Sim.tick(partie, 0.1);
  }
  assert.equal(Math.round(partie.time * 10), 200);

  await assert.rejects(
    copierJeu(dossier, {
      remplacer: { 'sim.js': [['texte absent du simulateur', 'autre texte']] },
    }),
    /sim\.js.*introuvable.*texte absent du simulateur/,
  );
} finally {
  await rm(dossier, { recursive: true, force: true });
}
