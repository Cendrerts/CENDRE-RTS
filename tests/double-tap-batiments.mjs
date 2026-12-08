import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { buildingSelectionVisuals, buildingsOfType, selectedRecruitCommand, selectedRallyCommand } from '../public/game/selection.js';
import { panelModel } from '../public/game/panel.js';
import { command } from '../lib/match.mjs';

const buildingPlurals = [
  ['Garde-manger', 'Boucheries', 'Écoles de brigade'],
  ['Niches à Ordures', 'Ateliers de Ferraille', 'Autels de la Peste'],
];

for (const player of [0, 1]) {
  for (const config of Sim.BUILDINGS[player].filter(({ unit }) => unit)) {
    const state = Sim.create();
    state.rubies[player] = 9999;
    state.bases[player].niveau = config.rank - 1;
    for (let index = 0; index < 4; index++) {
      assert(Sim.construct(state, player, config.id));
    }
    const slots = state.slots[player].filter((slot) => slot.occupe);
    state.time = slots[0].batiment.readyAt;
    slots.forEach((slot, index) => {
      slot.x = 100 + index * 50;
      slot.y = 100;
    });
    const bounds = { minX: 100, maxX: 200, minY: 100, maxY: 200 };
    const before = structuredClone(state);
    const buildings = buildingsOfType(state, player, config.id, bounds);
    assert.deepEqual(buildings.map((building) => building.id), slots.slice(0, 3).map((slot) => slot.id));
    assert.deepEqual(state, before, 'La sélection est pure');
    assert.deepEqual(buildingsOfType(state, 1 - player, config.id, bounds), []);
    assert.deepEqual(buildingsOfType(state, player, 'commis', bounds), []);
    const ids = buildings.map((building) => building.id);
    for (const id of ids.slice(0, 2)) {
      command(state, player, { kind: 'setRally', buildingId: id, x: 500, y: 500 });
    }
    const visualState = structuredClone(state);
    const context = { producerIds: ids };
    const visuals = buildingSelectionVisuals(state, player, context);
    assert.deepEqual(visuals.buildings.map((building) => building.id), ids);
    assert.deepEqual(visuals.rallyLines.map(({ building, point }) => [building.id, point.x, point.y]), [
      [ids[0], 500, 500],
      [ids[1], 500, 500],
    ]);
    assert.equal(visuals.rallyFlags.length, 1, 'Un drapeau par point identique');
    assert.deepEqual(state, visualState, 'Les marques et ralliements sont purs');
    assert.deepEqual(context, { producerIds: ids });
    assert.equal(buildingSelectionVisuals(state, player, { producerId: ids[0] }).buildings.length, 1);
    assert.equal(buildingSelectionVisuals(state, player, {}).buildings.length, 0);
    command(state, player, { kind: 'setRally', buildingId: ids[1], x: 550, y: 500 });
    assert.equal(buildingSelectionVisuals(state, player, context).rallyFlags.length, 2);
    const model = panelModel(state, player, new Set(), { producerIds: ids });
    assert.equal(model.producers.length, 3);
    assert.equal(model.name, `3 ${buildingPlurals[player][Sim.BUILDINGS[player].indexOf(config)]}`);
    const singular = panelModel(state, player, new Set(), { producerIds: [ids[0]] });
    assert.equal(singular.producers.length, 1);
    assert.equal(singular.name, config.name);
    assert.equal(model.recruits[0], config.unit);
    for (let index = 0; index < 5; index++) {
      command(state, player, selectedRecruitCommand(state, player, config.unit, ids));
    }
    assert.deepEqual(ids.map((id) => state.queues[player].filter((job) => job.producerId === id).length), [2, 2, 1]);
    assert.equal(selectedRecruitCommand(state, player, config.unit, ids).producerId, ids[2]);
    state.queues[player] = [
      { producerId: ids[0], remaining: 1 },
      { producerId: ids[0], remaining: 1 },
      { producerId: ids[1], remaining: 10 },
      { producerId: ids[2], remaining: 20 },
    ];
    assert.equal(selectedRecruitCommand(state, player, config.unit, ids).producerId, ids[0], 'Charge en temps restant');
    const rally = selectedRallyCommand(state, player, ids, { x: 500, y: 500 });
    assert.deepEqual(rally.buildingIds, ids);
    command(state, player, rally);
    for (const slot of slots.slice(0, 3)) assert.deepEqual(slot.rally, { x: 500, y: 500 });
    assert.equal(slots[3].rally, undefined);
    const unitRally = selectedRallyCommand(state, player, ids, { unitId: state.units.find((unit) => unit.team === player).id });
    command(state, player, unitRally);
    for (const slot of slots.slice(0, 3)) assert.equal(slot.rally.unitId, unitRally.unitId);
    state.queues[player] = Array.from({ length: 8 }, () => ({ producerId: ids[0], remaining: 1 }));
    assert.equal(selectedRecruitCommand(state, player, config.unit, ids).producerId, ids[1], 'Ignore les files pleines');
    slots[0].occupe = false;
    assert.equal(buildingsOfType(state, player, config.id, bounds).length, 2);
    slots[1].batiment.type = 'autre';
    assert.equal(buildingsOfType(state, player, config.id, bounds).length, 1);
    assert.equal(selectedRallyCommand(state, player, ids, { x: 500, y: 500 }).buildingIds.length, 1);
    assert.equal(buildingSelectionVisuals(state, player, context).buildings.length, 1, 'Ignore les bâtiments disparus');
    assert.deepEqual(buildingSelectionVisuals(state, player, context).rallyLines.map(({ building }) => building.id), [ids[2]]);
  }
}
console.log('PASS: double-tap bâtiments, sélection pure, charge, cinq commandes de recrutement et ralliements, deux factions.');
