import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { mesurerDuelComplet } from '../scripts/duel-complet.mjs';

const debut = performance.now();
// Laisser une minute de combat de plus avec les renforts plus espacés.
const { tableau, resume } = await mesurerDuelComplet(4, { pointDeCombat: { x: 1900, y: 1000 } });
const duree = (performance.now() - debut) / 1000;

assert.equal(resume.secondesJeu, 240);
assert.equal(tableau.length, 4);
assert.ok(resume.unitesProduites >= 20, `${resume.unitesProduites} unités produites, 20 attendues`);
assert.ok(resume.unitesMortes >= 5, `${resume.unitesMortes} unités mortes, 5 attendues`);
assert.deepEqual(resume.clients.map(({ equipe }) => equipe), [0, 1]);
for (const client of resume.clients) {
  assert.ok(client.snapshots >= 2400, `Snapshots manquants pour l’équipe ${client.equipe}`);
  assert.equal(client.ecarts, 0, JSON.stringify(client.premierEcart));
}
assert.ok(duree < 60, `Duel de quatre minutes exécuté en ${duree.toFixed(2)} s`);
console.log(`PASS : ${resume.unitesProduites} unités produites, ${resume.unitesMortes} mortes, aucun écart (${duree.toFixed(2)} s).`);

const { resume: duelAvecBoosts } = await mesurerDuelComplet(3, { boosts: true });
assert.equal(duelAvecBoosts.secondesJeu, 180);
for (const client of duelAvecBoosts.clients) {
  assert.ok(client.snapshots >= 1800);
  assert.equal(client.ecarts, 0, JSON.stringify(client.premierEcart));
  assert.equal(client.envoisBoost, 1, 'Un seul envoi du boost de son équipe');
  assert.equal(client.fuitesBoost, 0, 'Aucun envoi du boost de l’adversaire');
}
console.log('PASS : duel de trois minutes avec les deux boosts, aucun écart ni fuite de recharge.');
