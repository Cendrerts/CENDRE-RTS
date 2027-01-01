import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { unitCard } from '../public/game/fiches.js';

function verifierTir(faction, adversaire, type, degats) {
  const etat = Sim.create({ factions: [faction, adversaire] });
  etat.units = [];
  const sanglier = etat.monsters.find(monstre => monstre.type === 'sanglier');
  Sim.spawn(etat, 'archer', 0);
  const tireur = etat.units.at(-1);
  let cible = sanglier;
  if (type !== 'sanglier') {
    Sim.spawn(etat, type, 1);
    cible = etat.units.at(-1);
    Object.assign(cible, { x: 2010, y: 1110, hold: true, cool: 99 });
  }
  Object.assign(tireur, { x: cible.x - 60, y: cible.y, target: cible, hold: true, cool: 0 });
  Sim.visibility(etat);
  Sim.tick(etat, 0.05);
  assert.equal(cible.hp, cible.max - degats, `${faction} contre ${type}`);
}

verifierTir('rats', 'cuistots', 'knight', 17.6);
verifierTir('rats', 'cuistots', 'mage', 17.6);
verifierTir('rats', 'cuistots', 'hero', 17.6);
verifierTir('rats', 'rats', 'hero', 17.6);
verifierTir('rats', 'cuistots', 'commis', 11);
verifierTir('cuistots', 'rats', 'knight', 28.6);
verifierTir('cuistots', 'cuistots', 'knight', 22);
verifierTir('cuistots', 'rats', 'sanglier', 22);

const etat = Sim.create();
assert.ok(unitCard(etat, 0, 'archer').lines.includes('+30 % contre les unités légères'));
assert.ok(unitCard(etat, 1, 'archer').lines.includes('+60 % contre les unités lourdes'));
