import assert from 'node:assert/strict';
import { resolveTap } from '../public/game/tap.js';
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
  assert.equal(lesson.step.cible(state, ui).point, slot);
  ui.context = { producerId: slot.id };
  assert.equal(lesson.step.cible(state, ui).id, 'rallyAction');
  ui.rallyArmed = true;
  assert.equal(lesson.step.cible(state, ui), null);
  ui.rallyArmed = false;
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

const cooking = Sim.createTutorial(['cuistots', 'rats'], 2);
const cuisine = createTutorial(cooking);
const cookingUI = { ingredientsRead: false, selected: new Set(), context: {} };
const army = cooking.units.filter(({ type }) => type !== 'commis');
const armyIds = army.map(({ id }) => id);
const stock = cooking.ingredients[0];
const tower = cooking.bases[0];
const cookingStep = () => cuisine.step.id;
const notDone = (id) => {
  assert.equal(cookingStep(), id);
  assert.equal(cuisine.advance(cooking, cookingUI), false, id);
};
const complete = () => assert(cuisine.advance(cooking, cookingUI), cookingStep());
const advanceTime = (seconds, condition = () => false) => {
  for (let i = 0; i < seconds * 20 && !condition(); i++) Sim.tick(cooking, 0.05);
};
const ready = () => cuisine.step.terminee(cooking, cookingUI);
const goTo = (ids, point) => Sim.order(cooking, ids, point.x, point.y);

notDone('ingredients');
cookingUI.ingredientsRead = true;
complete();

notDone('boars');
const camp = cuisine.step.cible(cooking, cookingUI).point;
assert.equal(camp.name, 'camp-nord-ouest');
advanceTime(2);
notDone('boars');
cookingUI.selected = new Set(armyIds);
Sim.order(cooking, armyIds, camp.x, camp.y, null, false);
notDone('boars');
advanceTime(35, ready);
assert(stock.viande > 0);
complete();

notDone('ragout');
cookingUI.context = { baseId: 'main_0' };
assert.equal(cuisine.step.cible(cooking, cookingUI).id, 'ragoutAction');
goTo(armyIds, { x: tower.x + 100, y: tower.y });
assert(Sim.cookDish(cooking, 0, 'ragout').ok);
notDone('ragout');
advanceTime(19);
notDone('ragout');
advanceTime(2, ready);
assert(army.some((unit) => unit.hp > 0 && Sim.ragoutActive(cooking, unit)));
complete();

notDone('braises');
const foyer = cuisine.step.cible(cooking, cookingUI).point;
assert(foyer.lit);
advanceTime(6);
notDone('braises');
goTo(armyIds, foyer);
advanceTime(45, ready);
assert.equal(foyer.holder, 0);
assert(stock.epices > 0);
complete();

notDone('roti');
assert.equal(tower.niveau, 2);
goTo(armyIds, { x: tower.x + 100, y: tower.y });
advanceTime(30, () => army.some((unit) => unit.hp > 0 && Math.hypot(unit.x - tower.x, unit.y - tower.y) < 300));
assert(Sim.cookDish(cooking, 0, 'roti').ok);
notDone('roti');
advanceTime(19);
notDone('roti');
advanceTime(2, ready);
const buffed = army.find((unit) => unit.hp > 0 && unit.rotiUntil > cooking.time);
assert(buffed);
assert(Sim.activeDishEffects(cooking, buffed).includes('roti'));
complete();

notDone('cache');
const cache = cuisine.step.cible(cooking, cookingUI).point;
assert.equal(cache.readyAt, cooking.time);
goTo(armyIds, cache);
notDone('cache');
const beforeCache = stock.conserves;
advanceTime(50, ready);
assert(stock.conserves > beforeCache);
complete();

notDone('banquet');
assert.equal(tower.niveau, 3);
goTo(armyIds, { x: tower.x + 100, y: tower.y });
advanceTime(50, () => army.some((unit) => unit.hp > 0 && Math.hypot(unit.x - tower.x, unit.y - tower.y) < 300));
assert(Sim.cookDish(cooking, 0, 'banquet').ok);
notDone('banquet');
advanceTime(29);
notDone('banquet');
advanceTime(2, ready);
assert(army.some((unit) => unit.hp > 0 && unit.banquetUntil > cooking.time));
complete();

notDone('campaign');
assert(Sim.recruit(cooking, 'hero', 0, 'main_0'));
notDone('campaign');
const getChef = () => cooking.units.find(({ type }) => type === 'hero');
advanceTime(30, getChef);
const chef = getChef();
assert(chef);
notDone('campaign');
assert(!Sim.fieldKitchen(cooking, 0, { preview: true }).ok);
assert(!Sim.fieldKitchen(cooking, 0).ok);
cookingUI.selected = new Set([chef.id]);
const expedition = cuisine.step.cible(cooking, cookingUI).point;
goTo([chef.id], expedition);
advanceTime(25, () => !chef.path.length);
assert(Sim.tutorialCampFarEnough(cooking, chef));
notDone('campaign');
assert(Sim.fieldKitchen(cooking, 0).ok);
const kitchen = cooking.fieldKitchens[0];
assert(Sim.tutorialCampFarEnough(cooking, kitchen));
notDone('campaign');
const kitchenMarker = cuisine.step.cible(cooking, cookingUI);
const tap = resolveTap(cooking, 0, cookingUI.selected, {
  x: kitchenMarker.point.x,
  y: kitchenMarker.point.y - kitchenMarker.lift,
}, 1.31);
assert.deepEqual(tap, { kind: 'fieldKitchen', id: kitchen.structureId });
cookingUI.context = { fieldKitchenId: kitchen.structureId };
assert.equal(cuisine.step.cible(cooking, cookingUI).id, 'ragoutAction');
assert(Sim.cookDish(cooking, 0, 'ragout', { at: 'campagne' }).ok);
assert(Sim.fumets(cooking).some(({ at }) => at === 'campagne'));
notDone('campaign');
advanceTime(19);
notDone('campaign');
advanceTime(2, ready);
complete();
notDone('end');
assert.equal(cuisine.count, '9/9');
console.log('Didacticiel : le chapitre 2 Cuistots est validé dans l’ordre par les actions de la simulation.');

const rats = Sim.createTutorial(['rats', 'cuistots'], 2);
const raid = createTutorial(rats);
const ratUI = { ingredientsRead: false, selected: new Set(), context: {} };
const horde = () => rats.units.filter((unit) => unit.team === 0 && unit.type !== 'commis');
const selectHorde = () => {
  ratUI.selected = new Set(horde().map(({ id }) => id));
  ratUI.context = {};
  return [...ratUI.selected];
};
const waiting = (id) => {
  assert.equal(raid.step.id, id);
  assert.equal(raid.advance(rats, ratUI), false, id);
};
const done = () => assert(raid.advance(rats, ratUI), raid.step.id);
const run = (seconds, until = () => raid.step.terminee(rats, ratUI)) => {
  for (let tick = 0; tick < seconds * 20 && !until(); tick++) Sim.tick(rats, 0.05);
};
const marker = () => raid.step.cible(rats, ratUI);
const tapMarker = () => {
  const { point, lift } = marker();
  return resolveTap(rats, 0, ratUI.selected, { x: point.x, y: point.y - lift }, 1.31);
};
const sendHorde = (point) => Sim.order(rats, selectHorde(), point.x, point.y);
const serve = (id, level, duration) => {
  waiting(id);
  assert.equal(rats.bases[0].niveau, level);
  if (id === 'bouillon') {
    sendHorde(marker().point);
    run(10);
    waiting(id);
  }
  ratUI.context = { baseId: 'main_0' };
  ratUI.submenu = 'Plats';
  assert.equal(marker().id, id + 'Action');
  assert(Sim.cookDish(rats, 0, id).ok);
  run(duration - 1);
  waiting(id);
  run(2);
  done();
};

waiting('ingredients');
ratUI.ingredientsRead = true;
done();
waiting('devour');
run(6);
assert.equal(rats.units.filter(({ team }) => team === 1).length, 2);
const target = marker().point;
Sim.order(rats, selectHorde(), target.x, target.y, null, false);
run(15, () => !rats.units.some(({ team }) => team === 1));
assert.equal(rats.corpses.length, 2);
run(35);
waiting('devour');
assert.equal(rats.ingredients[0].viande, 0);
Sim.setScavenge(rats, 0, selectHorde(), true);
run(6);
waiting('devour');
assert.equal(rats.corpses.length, 2);
const devour = tapMarker();
assert.equal(devour.kind, 'devour');
assert(Sim.devour(rats, 0, devour.ids, devour.corpseId));
waiting('devour');
run(12);
assert(rats.ingredients[0].viande > 0);
done();

waiting('scavenge');
assert.equal(marker().id, 'contextNext');
ratUI.submenu = 'Suite';
assert.equal(marker().id, 'scavengeAction');
assert(horde().every((unit) => unit.scavengeDisabled));
Sim.setScavenge(rats, 0, selectHorde(), true);
done();
const initialSize = horde().length;
serve('festin', 1, 15);
assert.equal(horde().length, initialSize + 4);
assert.equal(rats.corpses.length, 0, 'Le mode Charognard a dévoré le second cadavre.');
waiting('braises');
const fire = marker().point;
assert(fire.lit);
sendHorde(fire);
waiting('braises');
run(25);
assert.equal(fire.holder, 0);
assert(rats.ingredients[0].epices > 0);
done();
serve('bouillon', 2, 15);
assert(horde().some((unit) => unit.bouillonUntil > rats.time));

waiting('pantry');
selectHorde();
assert.equal(marker().point, rats.pantries[1]);
run(3);
waiting('pantry');
const pillage = tapMarker();
assert.equal(pillage.kind, 'attackMove');
const beforeRaid = rats.ingredients[0].conserves;
Sim.order(rats, selectHorde(), pillage.x, pillage.y, null, false);
waiting('pantry');
run(65);
assert(rats.ingredients[0].conserves > beforeRaid);
done();

waiting('king');
ratUI.context = { baseId: 'main_0' };
assert.equal(marker().id, 'heroAction');
assert(Sim.recruit(rats, 'hero', 0, 'main_0'));
waiting('king');
run(45);
waiting('king');
const king = horde().find((unit) => unit.type === 'hero');
assert(king);
assert.equal(marker().id, 'closeSelection');
ratUI.context = {};
ratUI.selected = new Set();
assert.equal(tapMarker().id, king.id);
ratUI.selected = new Set([king.id]);
assert.equal(marker().id, 'kingFeastAction');
assert(Sim.kingFeast(rats, 0).ok);
done();
serve('peste', 3, 25);
assert(king.pesteUntil > rats.time);
waiting('end');
assert.equal(raid.count, '10/10');
console.log('Didacticiel : les Rats-Goût ont dévoré, pillé et servi les trois plats dans l’ordre.');
