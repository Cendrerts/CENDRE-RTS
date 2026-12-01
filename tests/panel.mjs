import assert from 'node:assert/strict';
import { depotOptions, paginateActions, panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { command } from '../lib/match.mjs';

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
    command(state, player, { kind: 'construct', type: building.id, baseId: slot.baseId, slotId: slot.id });
    const context = { slotId: slot.id };
    const chantier = panelModel(state, player, empty, context);
    assert.equal(chantier.mode, 'construction');
    assert.deepEqual(chantier.recruits, []);
    state.time = slot.batiment.readyAt;
    const specialized = panelModel(state, player, empty, { producerId: slot.id });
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
  const options = depotOptions(state, player);
  assert.ok(options.length > 6);
  assert.deepEqual(paginateActions(options).flat(), options);
  assert.ok(options.find(({ index }) => index === 2).reason);
  Object.assign(worker, { x: state.mines[2].x, y: state.mines[2].y });
  assert.equal(depotOptions(state, player).find(({ index }) => index === 2).reason, null);
  command(state, player, { kind: 'build', index: 2 });
  const depot = { baseId: 'mine_2', mine: 2 };
  assert.equal(panelModel(state, player, empty, depot).mode, 'construction');
  Sim.tick(state, Sim.RULES.depotConstructionTime + 1);
  const completed = panelModel(state, player, empty, depot);
  assert.deepEqual(completed.recruits, ['commis', 'hero']);
  assert.deepEqual(completed.dishes, []);
}
console.log('HUD contextuel : producteurs exclusifs, chantiers, dépôts, prérequis et accès à toute la file.');
