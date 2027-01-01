import assert from 'node:assert/strict';
import { mesurerBudget } from '../scripts/duel-budget.mjs';

const options = { budgets: [300] };
const resultats = mesurerBudget(options);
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

const references = mesurerBudget({ budgets: [600] });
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
