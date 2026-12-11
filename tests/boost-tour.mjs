import assert from 'node:assert/strict';
import { command, pack, unpack, view } from '../lib/match.mjs';
import { TOWER_BOOSTS } from '../public/game/equilibrage.js';
import { panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const boostOrder = { kind: 'towerBoost' };

function advance(state, seconds) {
  const steps = Math.round(seconds / 0.05);
  for (let step = 0; step < steps; step++) Sim.tick(state, seconds / steps);
}

function emptyMatch(factions) {
  const state = Sim.create({ factions });
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function closeTo(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} attendu à ${expected} ± ${tolerance}`);
}

for (const [team, faction, seconds] of [[0, 'cuistots', 20], [1, 'rats', 15], [0, 'rats', 15]]) {
  const factions = team === 0 && faction === 'rats' ? ['rats', 'cuistots'] : undefined;
  const { cost } = TOWER_BOOSTS[faction];
  const state = emptyMatch(factions);
  state.time = 7;
  state.rubies[team] = cost - 1;
  const tower = state.bases[team];
  const panel = (context) => panelModel(state, team, new Set(), context);
  assert.equal(panel({ baseId: 'main_' + team }).towerBoost.card.cost.rubies, cost);
  assert.equal(panel({ mine: team }).towerBoost, undefined);

  function refused(reason) {
    const before = pack(state);
    assert.throws(() => command(state, team, boostOrder), reason);
    assert.equal(pack(state), before);
  }

  const hp = tower.hp;
  tower.hp = 0;
  refused(/Tour principale détruite/);
  tower.hp = hp;
  refused(/niveau 2/);
  tower.niveau = 2;
  refused(/Rubis insuffisants/);
  state.rubies[team] = cost;
  command(state, team, boostOrder);
  assert.equal(state.rubies[team], 0);
  assert.equal(state.resourceSpent[team].rubies, cost);
  assert.deepEqual(state.towerBoost[team], { until: 7 + seconds, readyAt: 67 });
  refused(/déjà actif/);

  const restored = unpack(pack(state));
  assert.deepEqual(restored.towerBoost, state.towerBoost);
  assert(Sim.towerBoostActive(restored, team));
  advance(restored, seconds - 0.05);
  assert(Sim.towerBoostActive(restored, team));
  advance(restored, 0.05);
  assert(!Sim.towerBoostActive(restored, team));
  assert.match(Sim.towerBoostBlockReason(restored, team), new RegExp(`${60 - seconds} s`));

  state.visible[1 - team].fill(1);
  const owner = view(state, team);
  assert.deepEqual(owner.towerBoost[team], state.towerBoost[team]);
  assert.equal(owner.towerBoost[1 - team], null);
  const opponent = view(state, 1 - team);
  assert.equal(opponent.towerBoost, undefined);
  assert.equal(opponent.bases[team].towerBoosted, true);
  assert.equal(view(restored, team).bases[team].towerBoosted, undefined);

  const captions = faction === 'rats'
    ? [[5, true, 'Actif · 10 s'], [5.5, true, 'Actif · 10 s'], [16, false, 'Ruée · 44 s'], [61, false, 'Ruée']]
    : [[5, true, 'Actif · 15 s'], [5.5, true, 'Actif · 15 s'], [21, false, 'Rush · 39 s'], [61, false, 'Rush']];
  for (const [elapsed, active, label] of captions) {
    const snapshot = { ...state, time: state.time + elapsed };
    for (const panelState of [snapshot, view(snapshot, team, { compactUnits: false })]) {
      const boost = panelModel(panelState, team, new Set(), { baseId: 'main_' + team }).towerBoost;
      assert.equal(boost.label, label);
      assert.equal(boost.active, active);
    }
  }

  advance(state, seconds);
  refused(new RegExp(`${60 - seconds} s`));
  state.rubies[team] = cost;
  advance(state, 60 - seconds - 0.05);
  refused(/dans 1 s/);
  advance(state, 0.05);
  command(state, team, boostOrder);
  assert.equal(state.rubies[team], 0);

  delete state.towerBoost;
  assert.deepEqual(unpack(pack(state)).towerBoost, [{ until: 0, readyAt: 0 }, { until: 0, readyAt: 0 }]);
}

function harvestScenario(indices, workersPerMine) {
  const state = emptyMatch();
  state.bases[0].niveau = 2;
  state.rubies[0] = 1000;
  for (const index of indices) {
    const mine = state.mines[index];
    if (index !== 0) {
      Object.assign(mine, { owner: 0, depot: true });
      Sim.migrateState(state);
    }
    const ids = [];
    for (let workerIndex = 0; workerIndex < workersPerMine; workerIndex++) {
      Sim.spawn(state, 'commis', 0);
      const worker = state.units.at(-1);
      if (index !== 0) Object.assign(worker, { x: mine.site.x, y: mine.site.y, harvest: null });
      ids.push(worker.id);
    }
    assert(Sim.gather(state, 0, ids, index));
    assert.equal(Sim.mineWorkerCounts(state, 0)[index], workersPerMine);
  }
  // Mesurer des ouvriers déjà affectés après quatre secondes de trajet et de minage.
  advance(state, 4);
  return state;
}

function harvestComparison(indices, workersPerMine, duration) {
  const normal = harvestScenario(indices, workersPerMine);
  const boosted = structuredClone(normal);
  const collected = (state) => state.matchCounters[0].rubiesCollected;
  const before = collected(normal);
  command(boosted, 0, boostOrder);

  boosted.visible[1].fill(1);
  const worker = view(boosted, 1, { compactUnits: false }).units.find(({ team }) => team === 0);
  assert.equal(worker.towerBoosted, true);
  assert.equal(worker.harvest, null);

  advance(normal, duration);
  advance(boosted, duration);
  assert(!Sim.towerBoostActive(boosted, 0));
  const expired = structuredClone(boosted);
  expired.towerBoost[0] = { until: 0, readyAt: 0 };
  const continuation = structuredClone(boosted);
  advance(expired, 5);
  advance(continuation, 5);
  assert.deepEqual(continuation.units, expired.units);
  assert.equal(collected(continuation), collected(expired));
  return [collected(normal) - before, collected(boosted) - before];
}

const [workerNormal, workerBoosted] = harvestComparison([0], 1, 20);
closeTo(workerBoosted / workerNormal, 1.5, 1.5 * 0.05);
const [oneNormal, oneBoosted] = harvestComparison([0], 5, 60);
const [threeNormal, threeBoosted] = harvestComparison([0, 2, 5], 5, 60);
assert(TOWER_BOOSTS.cuistots.cost > oneBoosted - oneNormal);
assert(TOWER_BOOSTS.cuistots.cost < threeBoosted - threeNormal);

function ratProduction(count) {
  const state = emptyMatch();
  state.bases[1].niveau = 2;
  state.rubies[1] = 5000;
  const { id } = Sim.BUILDINGS[1][0];
  for (let index = 0; index < count; index++) assert(Sim.construct(state, 1, id));
  state.time = state.slots[1][0].batiment.readyAt;
  return state;
}

{
  const normal = ratProduction(5);
  const start = normal.time;
  for (let index = 0; index < 5; index++) assert(Sim.recruit(normal, 'knight', 1));
  assert.equal(new Set(normal.queues[1].map(({ producerId }) => producerId)).size, 5);
  assert(normal.queues[1].every(({ total }) => total === 15));
  const boosted = structuredClone(normal);
  command(boosted, 1, boostOrder);
  boosted.visible[0].fill(1);
  assert.equal(view(boosted, 0).slots[1].filter(({ batiment }) => batiment?.towerBoosted).length, 5);

  advance(normal, 14.95);
  assert.equal(normal.matchCounters[1].unitsProduced, 0);
  advance(normal, 0.05);
  assert.equal(normal.matchCounters[1].unitsProduced, 5);

  advance(boosted, 9.70);
  assert.equal(boosted.matchCounters[1].unitsProduced, 0);
  advance(boosted, 0.05);
  assert.equal(boosted.matchCounters[1].unitsProduced, 5);
  closeTo((boosted.time - start) / (normal.time - start), 0.65, 0.02);
}

{
  const state = ratProduction(1);
  const start = state.time;
  for (let index = 0; index < 5; index++) assert(Sim.recruit(state, 'knight', 1));
  advance(state, 7.5);
  closeTo(state.queues[1][0].remaining, 7.5);

  const building = Sim.BUILDINGS[1][0];
  assert(Sim.construct(state, 1, building.id));
  const worksite = state.slots[1][1];
  assert(Sim.upgradeMain(state, 1));
  const upgradeReadyAt = state.bases[1].readyAt;
  const buildingReadyAt = worksite.batiment.readyAt;
  const normal = structuredClone(state);
  command(state, 1, boostOrder);
  state.visible[0].fill(1);
  assert.equal(view(state, 0).slots[1][1].batiment.towerBoosted, undefined);
  advance(state, 4.85);
  assert.equal(state.matchCounters[1].unitsProduced, 0);
  advance(state, 0.05);
  assert.equal(state.matchCounters[1].unitsProduced, 1);
  advance(state, 10.1);
  assert.equal(state.matchCounters[1].unitsProduced, 2);
  const expectedRemaining = 45 - (15 / 0.65 - 22.5);
  closeTo(state.queues[1].reduce((total, job) => total + job.remaining, 0), expectedRemaining);
  assert.equal(state.bases[1].readyAt, upgradeReadyAt);
  assert.equal(worksite.batiment.readyAt, buildingReadyAt);
  assert(Sim.isUnderConstruction(state, worksite));
  advance(state, 5.05);
  advance(normal, 20.05);
  assert(!Sim.isUnderConstruction(state, worksite));
  assert(!Sim.isUnderConstruction(normal, normal.slots[1][1]));
  closeTo(state.queues[1].reduce((total, job) => total + job.remaining, 0), expectedRemaining - 5.05);

  const finish = 75 - 15 * (1 / 0.65 - 1);
  const beforeFinish = Math.floor(finish * 20) / 20;
  advance(state, beforeFinish - (state.time - start));
  assert.equal(state.matchCounters[1].unitsProduced, 4);
  advance(state, 0.05);
  assert.equal(state.matchCounters[1].unitsProduced, 5);
  advance(normal, 75 - (normal.time - start));
  assert.equal(normal.matchCounters[1].unitsProduced, 5);
}

{
  const state = ratProduction(1);
  const researchBuilding = Sim.BUILDINGS[1].find(({ research }) => research);
  assert(Sim.construct(state, 1, researchBuilding.id));
  state.time = state.slots[1][1].batiment.readyAt;
  assert.equal(Sim.research(state, 1, 'attaque1'), null);
  state.ingredients[1].viande = 100;
  assert(Sim.cookDish(state, 1, 'festin').ok);
  const normal = structuredClone(state);
  command(state, 1, boostOrder);
  advance(normal, 10);
  advance(state, 10);
  assert(Sim.towerBoostActive(state, 1));
  assert.deepEqual(state.upgrades[1], normal.upgrades[1]);
  assert.deepEqual(Sim.abilityState(state, 1).festin, Sim.abilityState(normal, 1).festin);
  assert.equal(state.units.length, normal.units.length);
  advance(normal, 35);
  advance(state, 35);
  assert.equal(state.upgrades[1].attaque, 1);
  assert.deepEqual(state.upgrades[1], normal.upgrades[1]);
  assert.equal(state.units.length, normal.units.length);

  // Une trame qui chevauche la fin ne bonifie que sa partie active.
  const until = state.towerBoost[1].until;
  closeTo(Sim.productionWork(state, 1, until - 0.04, 0.1), 0.06 + 0.04 / 0.65);
}

console.log(`Boost tour : récolteur ${workerNormal} → ${workerBoosted} rubis en 20 s.
Une minute : 1 mine ${oneNormal} → ${oneBoosted} (+${oneBoosted - oneNormal}), 3 mines ${threeNormal} → ${threeBoosted} (+${threeBoosted - threeNormal}).`);
