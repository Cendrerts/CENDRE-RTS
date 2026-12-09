import { startNearbyConstruction } from './support/construction.mjs';
import assert from 'node:assert/strict';
import { paginateActions, panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { command, view } from '../lib/match.mjs';

for (const player of [0, 1]) {
  const state = Sim.create();
  const empty = new Set();
  const mainId = 'main_' + player;
  const worker = state.units.find((unit) => unit.team === player);
  assert.equal(panelModel(state, player, empty).mode, 'empty');
  assert.equal(panelModel(state, player, new Set([worker.id])).mode, 'units');
  const original = JSON.stringify(state);
  const base = panelModel(state, player, empty, { baseId: mainId });
  assert.deepEqual(base.recruits, ['commis', 'hero']);
  assert.equal(base.dishes.length, 3);
  assert.ok(base.upgrade);
  assert.equal(JSON.stringify(state), original);

  state.bases[player].niveau = 3;
  state.rubies[player] = 9999;
  for (const [index, building] of Sim.BUILDINGS[player].entries()) {
    const slot = state.slots[player][index];
    startNearbyConstruction(state, player, { kind: 'construct', type: building.id, baseId: slot.baseId, slotId: slot.id });
    const context = { slotId: slot.id };
    const chantier = panelModel(state, player, empty, context);
    assert.equal(chantier.mode, 'construction');
    assert.deepEqual(chantier.recruits, []);
    state.time = slot.batiment.readyAt;
    const specialized = panelModel(state, player, empty, { producerId: slot.id });
    if (building.research) {
      assert.equal(specialized.mode, 'research');
      assert.equal(specialized.name, building.name);
      assert.deepEqual(specialized.recruits, []);
      assert.deepEqual(specialized.dishes, []);
      assert.equal(specialized.upgrade, undefined);
      assert.throws(() => command(state, player, { kind: 'recruit', type: 'knight', producerId: slot.id }));
      assert.equal(state.queues[player].length, 0);
      continue;
    }
    assert.deepEqual(specialized.recruits, [building.unit]);
    assert.deepEqual(specialized.dishes, []);
    assert.equal(specialized.upgrade, undefined);
    for (let position = 0; position < 8; position++) {
      command(state, player, { kind: 'recruit', type: building.unit, producerId: slot.id });
    }
    const jobs = panelModel(state, player, empty, { producerId: slot.id }).queue;
    assert.deepEqual(paginateActions(jobs).map((batch) => batch.length), [6, 2]);
    for (const job of jobs) {
      command(state, player, { kind: 'cancelProduction', producerId: slot.id, jobId: job.id });
    }
    assert.equal(state.queues[player].length, 0);
  }

  state.explored[player].fill(1);
  const mineOrder = { kind: 'build', workerId: worker.id, index: 2 };
  assert.equal(Sim.buildOrderBlockReason(state, player, mineOrder), null);
  startNearbyConstruction(state, player, { kind: 'build', index: 2 });
  const depot = { baseId: 'mine_2', mine: 2 };
  assert.equal(panelModel(state, player, empty, depot).mode, 'construction');
  Sim.tick(state, Sim.RULES.depotConstructionTime + 1);
  const completed = panelModel(state, player, empty, depot);
  assert.deepEqual(completed.recruits, ['commis', 'hero']);
  assert.deepEqual(completed.dishes, []);
}
console.log('HUD contextuel : producteurs exclusifs, chantiers, dépôts, prérequis et accès à toute la file.');

for (const [faction, expectedDishes] of [
  ['cuistots', ['ragout', 'roti', 'banquet']],
  ['rats', ['festin', 'bouillon', 'peste']],
]) {
  const state = Sim.create({ factions: [faction, faction] });
  for (const team of [0, 1]) {
    state.ingredients[team].viande = 100;
    command(state, team, { kind: 'cookDish', dish: expectedDishes[0] });
    const snapshot = view(state, team);
    const model = panelModel(snapshot, team, new Set(), { baseId: 'main_' + team });
    assert.deepEqual(model.recruits, ['commis', 'hero']);
    assert.deepEqual(model.dishes.map(({ dish }) => dish), expectedDishes);
    assert.equal(snapshot.ingredients[team].viande, 60);
    assert.equal(snapshot.ingredients[1 - team].viande, 0);
    assert.match(Sim.cookDishBlockReason(snapshot, team, expectedDishes[0]), /déjà/);
    assert.equal(model.upgrade.name, Sim.nextMainLevel(state, team).names[Sim.factionIndex(state, team)]);
  }
}

// Le parcours tactile et les captures utilisent Chromium avec Playwright.
if (process.argv.includes('--hud-mobile')) {
  await import('../scripts/hud-400-captures.mjs');
}
