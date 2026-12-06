import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const step = 0.1;

for (const [team, difficulty] of [[0, 'normal'], [1, 'normal'], [0, 'difficile'], [1, 'difficile']]) {
  const state = Sim.create();
  const controller = createAI(team, difficulty, state);
  state.units = state.units.filter((unit) => unit.team === team);
  state.monsters = [];
  state.camps = [];
  const faction = Sim.factionOf(state, team);
  const buildings = Sim.buildingsFor(state, team);
  const starts = [];
  const captures = [];
  const returning = new Map();
  const spend = () => state.resourceSpent?.[team]?.rubies ?? 0;
  const pendingBuilders = () => state.units.filter((unit) =>
    unit.team === team && unit.buildOrder);

  function tick() {
    const occupied = new Set(state.slots[team].filter((slot) => slot.occupe).map((slot) => slot.batiment));
    const previousOwners = state.mines.map((mine) => mine.owner);
    const spentBefore = spend();
    controller.update(state);
    assert.equal(spend(), spentBefore, faction + ' : aucun débit de construction au départ');
    assert(state.slots[team].every((slot) => !slot.occupe || occupied.has(slot.batiment)),
      faction + ' : aucun chantier créé par la mise à jour de l’IA');

    assert.deepEqual(state.mines.map((mine) => mine.owner), previousOwners,
      faction + ' : aucun dépôt créé par la mise à jour de l’IA');
    const pending = pendingBuilders();
    assert(pending.length <= 1, faction + ' : un seul ordre de construction en attente');
    const [worker] = pending;
    const order = worker?.buildOrder;
    const cost = order?.kind === 'build'
      ? Sim.RULES.mineCost
      : buildings.find((building) => building.id === order?.type)?.cost ?? 0;
    const rubiesBefore = state.rubies[team];
    assert(rubiesBefore >= cost, faction + ' : le coût du chantier reste disponible pendant le trajet');
    const collectedBefore = state.matchCounters[team].rubiesCollected;
    Sim.tick(state, step);
    const newSlots = state.slots[team].filter((slot) => slot.occupe && !occupied.has(slot.batiment));
    const newMines = state.mines.filter((mine, index) => mine.owner === team && previousOwners[index] !== team);
    assert(newSlots.length + newMines.length <= 1, faction + ' : un seul chantier par tick');
    const [slot] = newSlots;
    const [mine] = newMines;
    if (slot) {
      assert.equal(order?.kind, 'construct');
      assert.equal(order.slotId, slot.id);
      assert.equal(order.type, slot.batiment.type);
      starts.push({ slot, worker, time: state.time, resumed: false, checked: false });
    }
    if (mine) {
      assert.equal(order?.kind, 'build');
      assert.equal(state.mines[order.index], mine);
      captures.push(order.index);
      returning.set(worker, state.time + 30);
    }
    const target = slot ?? mine;
    if (target) {
      assert.equal(worker.type, 'commis');
      const range = slot ? 24 : 95;
      assert(worker.hp > 0 && Math.hypot(worker.x - target.x, worker.y - target.y) < range,
        faction + ' : le Commis est à portée au démarrage du chantier');
      assert.equal(spend() - spentBefore, cost, faction + ' : débit intégral à l’arrivée');
      assert(!worker.buildOrder);
    } else {
      assert.equal(spend(), spentBefore, faction + ' : aucun débit pendant le trajet');
    }
    const income = state.matchCounters[team].rubiesCollected - collectedBefore;
    assert.equal(state.rubies[team], rubiesBefore + income - (target ? cost : 0));

    for (const [builder, deadline] of returning) {
      if (builder.harvest) returning.delete(builder);
      else assert(state.time < deadline, faction + ' : le Commis reprend la récolte après le dépôt');
    }

    for (const start of starts) {
      if (start.checked) continue;
      if (start.worker.harvest) start.resumed = true;
      if (state.time < start.time + 30) continue;
      assert(start.resumed, faction + ' : le bâtisseur reprend la récolte dans les 30 s');
      start.checked = true;
    }
  }

  if (difficulty === 'difficile') {
    while (state.time + step <= 300 + 1e-8) tick();
    assert(captures.length >= 1, faction + ' : au moins une extension dans les cinq premières minutes');

    const index = captures[0];
    const mine = state.mines[index];
    const defenders = [...state.units];
    Sim.spawn(state, 'knight', 1 - team);
    const attacker = state.units.at(-1);
    // Isoler le coup qui détruit le dépôt pour éviter que l’attaquant ne riposte.
    state.units = [attacker];
    Object.assign(attacker, { x: mine.site.x, y: mine.site.y });
    mine.site.hp = 1;
    state.visible[1 - team].fill(1);
    Sim.order(state, [attacker.id], mine.site.x, mine.site.y, mine.site);
    Sim.tick(state, 0.05);
    assert.equal(mine.owner, null, faction + ' : le dépôt a été détruit');
    state.units = defenders;
    Sim.visibility(state);

    const previousCaptures = captures.length;
    const deadline = state.time + 60;
    while (state.time < deadline && !captures.slice(previousCaptures).includes(index)) tick();
    assert(captures.slice(previousCaptures).includes(index), faction + ' : le Commis reprend la mine perdue');
    while (returning.size) tick();
    continue;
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
