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
