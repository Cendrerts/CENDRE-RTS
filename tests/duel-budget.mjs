import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SPELLS } from '../public/game/equilibrage.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { mesurerBudget } from '../scripts/duel-budget.mjs';

const options = { budgets: [300] };
const banc = mesurerBudget({ budgets: [300, 600, 1200], plafond: true });
assert.equal(banc.length, 52);
// Empreinte des 52 lignes JSON sans compétences sur main avant #460.
const empreinte = createHash('sha256');
for (const duel of banc) {
  empreinte.update(JSON.stringify(duel) + '\n');
}
assert.equal(empreinte.digest('hex'), 'deb6339cfcc05fecedc7e8ac565f0f8f83efc2cb2c9f4455044de2cea3432ee7');
const resultats = banc.filter(duel => duel.budget === 300);
assert.equal(resultats.length, 13);
assert.deepEqual(mesurerBudget(options), resultats);

const compositions = ['knight', 'archer', 'mage', 'mur+tireur', 'mix3'];
const paires = new Set();
for (const duel of resultats) {
  assert.equal(duel.budget, 300);
  assert.ok(compositions.includes(duel.cuistots));
  assert.ok(compositions.includes(duel.rats));
  assert.equal(compositions.indexOf(duel.cuistots) < 3, compositions.indexOf(duel.rats) < 3);
  paires.add([duel.cuistots, duel.rats].join('/'));
  assert.ok(['cuistots', 'rats', 'aucun'].includes(duel.vainqueur));
  assert.ok(duel.duree > 0 && duel.duree <= 180);
  assert.ok(Number.isInteger(duel.rubisGardes) && duel.rubisGardes >= 0 && duel.rubisGardes <= 300);
  assert.equal(duel.effectifs.length, 2);
  assert.equal(duel.survivants.length, 2);
  for (const equipe of [0, 1]) {
    assert.ok(duel.effectifs[equipe] > 0);
    assert.ok(duel.survivants[equipe] >= 0 && duel.survivants[equipe] <= duel.effectifs[equipe]);
  }
}
assert.equal(paires.size, 13);
const tireurs = resultats.find(duel => duel.cuistots === 'archer' && duel.rats === 'archer');
assert.deepEqual(tireurs.effectifs, [4, 6]);

const references = banc.filter(duel => duel.budget === 600);
const murChaman = references.find(duel => duel.cuistots === 'knight' && duel.rats === 'mage');
assert.equal(murChaman.vainqueur, 'cuistots');
assert.ok(Math.abs(murChaman.rubisGardes - 35) <= 1);
const tireurs600 = references.find(duel => duel.cuistots === 'archer' && duel.rats === 'archer');
assert.equal(tireurs600.vainqueur, 'cuistots');
assert.ok(Math.abs(tireurs600.rubisGardes - 323) <= 1);

for (const combats of [resultats, references]) {
  const chefChaman = combats.find(duel => duel.cuistots === 'mage' && duel.rats === 'mage');
  assert.equal(chefChaman.vainqueur, 'cuistots');
}
const tireurChaman = references.find(duel => duel.cuistots === 'archer' && duel.rats === 'mage');
assert.ok(tireurChaman.vainqueur === 'cuistots' ||
  (tireurChaman.vainqueur === 'rats' && tireurChaman.rubisGardes <= 600 * 0.4));

const formations = mesurerBudget({ budgets: [600, 1200], paquet: true });
assert.equal(formations.length, 4);
for (const duel of formations) {
  assert.deepEqual(duel.effectifs, [duel.budget / 75, duel.budget / 60]);
  if (duel.formation === 'micro') {
    assert.equal(duel.vainqueur, 'cuistots');
  } else {
    assert.equal(duel.formation, 'paquet');
    assert.ok(duel.vainqueur === 'cuistots' ||
      (duel.vainqueur === 'rats' && duel.rubisGardes <= duel.budget / 4));
  }
}

function mesurerAvecCompetences() {
  const creer = Sim.create;
  const lancer = Sim.castAbility;
  const compteurs = [];
  Sim.create = (...argumentsCreation) => {
    compteurs.push({ shield: 0, groupHeal: 0 });
    return creer(...argumentsCreation);
  };
  Sim.castAbility = (etat, equipe, commande) => {
    const erreur = lancer(etat, equipe, commande);
    if (erreur || equipe !== 0) return erreur;
    const compte = compteurs.at(-1);
    if (!Object.hasOwn(compte, commande.ability)) return erreur;
    compte[commande.ability]++;
    assert.equal(commande.ids.length, 1);
    const lanceur = etat.units.find(unite => unite.id === commande.ids[0]);
    const rayon = commande.ability === 'shield' ? 150 : SPELLS.groupHeal.radius;
    assert.ok(etat.units.some(unite => {
      if (unite.hp <= 0 || Math.hypot(unite.x - lanceur.x, unite.y - lanceur.y) > rayon) return false;
      if (commande.ability === 'shield') return unite.team !== equipe;
      return unite.team === equipe && unite.hp < unite.max;
    }));
    return erreur;
  };
  try {
    const duels = mesurerBudget({ budgets: [300, 600, 1200], plafond: true, competences: true });
    assert.equal(compteurs.length, duels.length);
    return duels.map((duel, index) => ({ ...duel, lancements: compteurs[index] }));
  } finally {
    Sim.create = creer;
    Sim.castAbility = lancer;
  }
}

const avecCompetences = mesurerAvecCompetences();
assert.deepEqual(mesurerAvecCompetences(), avecCompetences);
const contreEboueurs = avecCompetences.filter(duel => duel.rats === 'knight' && duel.budget === 600);
assert.ok(contreEboueurs.find(duel => duel.cuistots === 'knight').lancements.shield > 0);
assert.ok(contreEboueurs.find(duel => duel.cuistots === 'mage').lancements.groupHeal > 0);

assert.equal(avecCompetences.length, 52);
const purs = avecCompetences.filter(duel => duel.rats === 'knight');
assert.equal(purs.length, 12);
assert.ok(purs.filter(duel => duel.vainqueur === 'cuistots').length >= 7);
const melanges = avecCompetences.filter(duel => ['mur+tireur', 'mix3'].includes(duel.rats));
assert.equal(melanges.length, 16);
assert.ok(melanges.filter(duel => duel.vainqueur === 'cuistots').length <= 15);

const murs = purs.filter(duel => duel.cuistots === 'knight');
assert.deepEqual(murs.map(duel => [duel.budget, duel.vainqueur, duel.rubisGardes, duel.duree, duel.survivants]), [
  [300, 'cuistots', 5, 52.3, [1, 0]],
  [600, 'cuistots', 161, 40.05, [5, 0]],
  [1200, 'rats', 233, 49.75, [0, 11]],
  ['plafond', 'cuistots', 294, 55.15, [9, 0]],
]);
for (const [budget, minimum] of [[600, 110], [1200, 360]]) {
  const duel = purs.find(duel => duel.cuistots === 'archer' && duel.budget === budget);
  assert.equal(duel.vainqueur, 'rats');
  assert.ok(duel.rubisGardes >= minimum);
}
const chefs = purs.find(duel => duel.cuistots === 'mage' && duel.budget === 1200);
assert.ok(chefs.vainqueur !== 'cuistots' || chefs.rubisGardes <= 400);
const [paquet, micro] = mesurerBudget({
  budgets: [1200], paquet: true, paquetUnites: 'mage,knight', competences: true,
});
assert.ok(paquet.vainqueur !== 'cuistots' || paquet.rubisGardes <= 250);
assert.equal(micro.vainqueur, 'cuistots');
