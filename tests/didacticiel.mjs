import assert from 'node:assert/strict';
import { writeSoloSave } from '../public/game/solo-save.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { createSoloOpponent, createTutorial, tutorialAvailable } from '../public/game/tutorial.js';

const initialMenu = { duel: false, invitation: false, running: false, connecting: false };
assert(tutorialAvailable(initialMenu));
for (const flag of Object.keys(initialMenu)) {
  assert.equal(tutorialAvailable({ ...initialMenu, [flag]: true }), false, flag);
}

for (const faction of ['cuistots', 'rats']) {
  const actions = [];
  globalThis.localStorage = {
    getItem: (key) => actions.push(['read', key]),
    setItem: (key) => actions.push(['write', key]),
    removeItem: (key) => actions.push(['remove', key]),
  };

  const state = Sim.createTutorial([faction, 'rats']);
  assert.equal(Sim.factionOf(state, 0), faction);
  assert.equal(createSoloOpponent(state, 0, 'normal', () => assert.fail('IA créée')), null);
  assert(state.bases[1].hp > 0);
  assert(!state.units.some(({ team }) => team === 1));
  writeSoloSave({ state, player: 0, difficulty: 'normal', cameraX: 450, cameraY: 1750, zoom: 2.6 });
  assert.deepEqual(actions, []);

  const lesson = createTutorial(state);
  const worker = state.units[0];
  const ui = { cameraMoved: false, selected: new Set(), context: {} };
  const expectStep = (id) => {
    assert.equal(lesson.step.id, id);
    assert.equal(lesson.step.terminee(state, ui), false, id);
    assert.equal(lesson.advance(state, ui), false, id);
  };
  const advance = () => {
    assert.equal(lesson.step.terminee(state, ui), true, lesson.step.id);
    assert.equal(lesson.advance(state, ui), true);
  };
  const tickUntil = (condition, seconds) => {
    for (let i = 0; i < seconds * 20 && !condition(); i++) Sim.tick(state, 0.05);
    assert(condition(), lesson.step.id);
  };

  expectStep('camera');
  Sim.tick(state, 0.05);
  expectStep('camera');
  ui.cameraMoved = true;
  advance();

  expectStep('worker');
  ui.selected.add(worker.id);
  advance();

  expectStep('mine');
  assert.equal(worker.harvest, null, 'L’ouvrier attend l’ordre du joueur.');
  Sim.order(state, [worker.id], state.mines[0].x, state.mines[0].y);
  Sim.tick(state, 0.05);
  expectStep('mine');
  assert(Sim.gather(state, 0, [worker.id], 0));
  expectStep('mine');
  tickUntil(() => worker.harvest?.phase === 'MINAGE', 10);
  advance();

  expectStep('workers');
  ui.context = { baseId: 'main_0' };
  assert.equal(lesson.step.cible(state, ui).id, 'recruit-commis');
  assert(Sim.recruit(state, 'commis', 0, 'main_0'));
  tickUntil(() => state.units.filter(({ type }) => type === 'commis').length === 2, 15);
  expectStep('workers');
  assert(Sim.recruit(state, 'commis', 0, 'main_0'));
  expectStep('workers');
  tickUntil(() => lesson.step.terminee(state, ui), 15);
  const beforeBuildGift = state.rubies[0];
  advance();
  assert.equal(state.rubies[0] - beforeBuildGift, 100);

  expectStep('construction');
  const building = Sim.buildingsFor(state, 0)[0];
  const builder = state.units.find((unit) => unit !== worker && unit.type === 'commis');
  ui.selected = new Set([builder.id]);
  ui.placement = building.id;
  const slot = lesson.step.cible(state, ui).point;
  assert.equal(slot.occupe, false);
  assert.equal(Sim.issueBuildOrder(state, 0, {
    kind: 'construct', type: building.id, workerId: builder.id, slotId: slot.id, baseId: slot.baseId,
  }), null);
  expectStep('construction');
  tickUntil(() => Sim.isUnderConstruction(state, slot), 15);
  advance();
  assert.equal(Sim.isUnderConstruction(state, slot), false);

  expectStep('rally');
  assert(Sim.setRally(state, 0, { buildingId: slot.id, x: slot.x - 40, y: slot.y }));
  const beforeMilitaryGift = state.rubies[0];
  advance();
  assert.equal(state.rubies[0] - beforeMilitaryGift, 200);

  expectStep('fighters');
  for (let i = 0; i < 2; i++) assert(Sim.recruit(state, building.unit, 0, slot.id));
  tickUntil(() => state.units.filter(({ type }) => type === building.unit).length === 2, 30);
  expectStep('fighters');
  assert(Sim.recruit(state, building.unit, 0, slot.id));
  expectStep('fighters');
  tickUntil(() => lesson.step.terminee(state, ui), 30);
  const beforeUpgradeGift = state.rubies[0];
  advance();
  assert.equal(state.rubies[0] - beforeUpgradeGift, 250);

  expectStep('upgrade');
  assert(Sim.upgradeMain(state, 0));
  advance();
  assert.equal(state.bases[0].niveau, 2);
  expectStep('end');
  assert.equal(lesson.count, '9/9');
  assert(state.bases[1].hp > 0);
  assert(!state.units.some(({ team }) => team === 1));
  assert.equal(state.winner, null);

  const enemyTower = state.bases[1];
  const towerHp = enemyTower.hp;
  Sim.spawn(state, building.unit, 0, enemyTower);
  const attacker = state.units.at(-1);
  Sim.order(state, [attacker.id], enemyTower.x, enemyTower.y, enemyTower);
  tickUntil(() => state.shots.some((shot) => shot.team === 0), 5);
  assert.equal(enemyTower.hp, towerHp);
  assert.equal(state.winner, null);

  const standard = Sim.create({ factions: [faction, 'rats'] });
  assert(standard.units.some(({ team }) => team === 1));
  const opponent = {};
  assert.equal(createSoloOpponent(standard, 0, 'normal', (team, difficulty, current) => {
    assert.equal(team, 1);
    assert.equal(difficulty, 'normal');
    assert.equal(current, standard);
    return opponent;
  }), opponent);
  writeSoloSave({ state: standard, player: 0, difficulty: 'normal', cameraX: 450, cameraY: 1750, zoom: 2.6 });
  assert.deepEqual(actions, [['write', 'cendre-solo-v1']]);
}
delete globalThis.localStorage;
console.log('Didacticiel : les huit étapes et l’isolation du solo sont vérifiées pour les deux factions.');
