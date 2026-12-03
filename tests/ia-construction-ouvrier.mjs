import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const step = 0.1;

for (const team of [0, 1]) {
  const state = Sim.create();
  const controller = createAI(team, 'normal', state);
  state.units = state.units.filter((unit) => unit.team === team);
  state.monsters = [];
  state.camps = [];
  const faction = Sim.factionOf(state, team);
  const buildings = Sim.buildingsFor(state, team);
  const starts = [];
  const spend = () => state.resourceSpent?.[team]?.rubies ?? 0;
  const pendingBuilders = () => state.units.filter((unit) =>
    unit.team === team && unit.buildOrder?.kind === 'construct');

  function tick() {
    const occupied = new Set(state.slots[team].filter((slot) => slot.occupe).map((slot) => slot.batiment));
    const spentBefore = spend();
    controller.update(state);
    assert.equal(spend(), spentBefore, faction + ' : aucun débit de construction au départ');
    assert(state.slots[team].every((slot) => !slot.occupe || occupied.has(slot.batiment)),
      faction + ' : aucun chantier créé par la mise à jour de l’IA');

    const pending = pendingBuilders();
    assert(pending.length <= 1, faction + ' : un seul ordre de construction en attente');
    const [worker] = pending;
    const order = worker?.buildOrder;
    const cost = order ? buildings.find((building) => building.id === order.type).cost : 0;
    const rubiesBefore = state.rubies[team];
    assert(rubiesBefore >= cost, faction + ' : le coût du chantier reste disponible pendant le trajet');
    const collectedBefore = state.matchCounters[team].rubiesCollected;
    Sim.tick(state, step);
    const newSlots = state.slots[team].filter((slot) => slot.occupe && !occupied.has(slot.batiment));
    assert(newSlots.length <= 1, faction + ' : un seul chantier par tick');
    const [slot] = newSlots;
    const income = state.matchCounters[team].rubiesCollected - collectedBefore;
    if (slot) {
      assert.equal(order?.slotId, slot.id);
      assert.equal(order.type, slot.batiment.type);
      assert.equal(worker.type, 'commis');
      assert(worker.hp > 0 && Math.hypot(worker.x - slot.x, worker.y - slot.y) <= 24,
        faction + ' : le bâtisseur est à portée au démarrage du chantier');
      assert.equal(spend() - spentBefore, cost, faction + ' : débit intégral à l’arrivée');
      assert.equal(state.rubies[team], rubiesBefore + income - cost);
      assert(!worker.buildOrder);
      starts.push({ slot, worker, time: state.time, checked: false });
    } else {
      assert.equal(spend(), spentBefore, faction + ' : aucun débit pendant le trajet');
      assert.equal(state.rubies[team], rubiesBefore + income);
    }

    for (const start of starts) {
      if (start.checked || state.time < start.time + 30) continue;
      assert(start.worker.harvest, faction + ' : le bâtisseur mine de nouveau après 30 s');
      start.checked = true;
    }
  }

  while (state.time < 240) tick();
  assert(starts.filter(({ time }) => time <= 240 + 1e-8).length >= 2,
    faction + ' : au moins deux chantiers dans les quatre premières minutes');

  const original = starts[0].slot;
  const type = original.batiment.type;
  original.batiment.hp = 0;
  // Reproduire la libération d’un emplacement détruit, sans introduire d’attaquant.
  original.occupe = false;
  original.batiment = null;
  state.queues[team] = state.queues[team].filter((job) => job.producerId !== original.id);
  const firstReconstruction = starts.length;
  const deadline = state.time + 60;
  while (state.time < deadline) tick();
  assert(starts.slice(firstReconstruction).some(({ slot, time }) =>
    slot.id === original.id && slot.batiment?.type === type && time < deadline),
  faction + ' : reconstruction du même bâtiment au même emplacement');
  const lastStart = starts.at(-1).time;
  while (state.time < lastStart + 30) tick();
}

{
  const team = 0;
  const state = Sim.create();
  const controller = createAI(team, 'normal', state);
  state.rubies[team] = 500;
  controller.update(state);
  const worker = state.units.find((unit) => unit.team === team && unit.buildOrder?.kind === 'construct');
  assert(worker?.path.length, 'le premier chantier nécessite un trajet');
  const { slotId } = worker.buildOrder;
  worker.path = [];
  Sim.tick(state, 0.1);
  assert(!worker.buildOrder);
  assert.match(state.buildFailures.at(-1).reason, /Trajet impossible/);
  assert.equal(state.resourceSpent?.[team]?.rubies ?? 0, 0);
  Sim.tick(state, 0.9);
  controller.update(state);
  assert(state.units.some((unit) => unit.team === team && unit.buildOrder?.slotId === slotId),
    'l’IA peut relancer sa construction dès la réaction suivante');
}
