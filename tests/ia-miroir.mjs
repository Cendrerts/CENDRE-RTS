import assert from 'node:assert/strict';
import { view } from '../lib/match.mjs';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { createMatch } from '../scripts/ia-diagnostic.mjs';

for (const [faction, dish] of [
  ['cuistots', 'ragout'],
  ['rats', 'festin'],
]) {
  const factions = [faction, faction];
  const { state, delays } = createMatch(18, false, factions);
  // Fournir les ingrédients d’un plat de base pour tester la cuisine indépendamment de la chasse.
  for (const stock of state.ingredients) {
    stock.viande = 40;
  }
  const controllers = [0, 1].map((team) => createAI(team, 'brutal', state));
  const readyAt = [null, null];
  const cooked = [false, false];
  for (let step = 0; step < 2400; step++) {
    for (const team of [0, 1]) {
      if (state.time >= delays[team]) {
        controllers[team].update(state);
      }
      const cooking = Sim.abilityState(state, team)[dish];
      if (readyAt[team] === null && cooking.readyAt !== null) {
        readyAt[team] = cooking.readyAt;
        const snapshot = view(state, team);
        assert.deepEqual(snapshot.factions, factions);
        assert.equal(snapshot[dish].readyAt, readyAt[team]);
        const opponent = 1 - team;
        assert.equal(view(state, opponent)[dish].readyAt, Sim.abilityState(state, opponent)[dish].readyAt);
      }
      if (readyAt[team] !== null && cooking.readyAt === null) {
        cooked[team] = true;
      }
    }
    Sim.tick(state, 0.1);
  }
  assert(state.time >= 240 - 1e-8);
  assert.deepEqual(cooked, [true, true], `Chaque IA ${faction} doit cuisiner ${dish} avant la quatrième minute`);
  for (const team of [0, 1]) {
    const [production] = Sim.buildingsFor(state, team);
    assert(state.slots[team].some((slot) => slot.batiment?.type === production.id));
  }
}
console.log('ia-miroir : chaque IA a construit un bâtiment et terminé un plat de sa faction.');
