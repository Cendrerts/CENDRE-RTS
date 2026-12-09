import assert from 'node:assert/strict';
import { createDeckActivity, deckPointerZone, finishDeckGesture, startDeckBand, trackDeckMovement } from '../public/game/deck-gesture.js';
import { assignGroup, createControlGroups, groupUnits } from '../public/game/control-groups.js';
import { createGestures } from '../public/game/gestures.js';
import { armyUnits, boxSelection, buildingsOfType, cameraBounds, unitsInBox, unitsOfType } from '../public/game/selection.js';
import { CendreSim as Sim } from '../public/game/sim.js';

for (const top of [346, 294]) {
  const bounds = { left: 0, right: 844, top };
  const x = 422;
  const y = top - 40;
  const start = { x, y, time: 100 };
  assert.equal(deckPointerZone(x, y, bounds), 'band');
  assert.equal(finishDeckGesture({ ...start }, x, y - 24, 499), 'unfold');
  assert.equal(finishDeckGesture({ ...start }, x, y + 24, 499), 'fold');
  assert.equal(deckPointerZone(x, top - 41, bounds), 'field');
  assert.equal(deckPointerZone(x, y, bounds, 'minimap'), 'minimap');
  assert.equal(deckPointerZone(x, y, bounds, 'control'), 'control');
  assert.equal(finishDeckGesture({ ...start }, x + 30, y - 30, 200), 'none');
  assert.equal(finishDeckGesture({ ...start }, x, y - 20, 200), 'none');
  assert.equal(finishDeckGesture({ ...start }, x + 16, y - 24, 200), 'none');
  assert.equal(finishDeckGesture({ ...start }, x, y - 24, 500), 'none');
  assert.equal(finishDeckGesture({ ...start }, x, y, 200), 'tap');
  const returned = { ...start };
  trackDeckMovement(returned, x + 25, y);
  assert.equal(finishDeckGesture(returned, x, y, 200), 'none');

  const bandPointers = new Map();
  const gestures = createGestures();
  gestures.update({ type: 'down', id: 1, pointerType: 'touch', x, y: y - 50, time: 90 });
  assert.equal(startDeckBand(bandPointers, 2, { ...start }, deckPointerZone(x, y, bounds) === 'band', 1), false);
  assert.equal(bandPointers.size, 0);
  gestures.update({ type: 'down', id: 2, pointerType: 'touch', x, y, time: 100 });
  const pinch = gestures.update({ type: 'move', id: 2, pointerType: 'touch', x, y: y + 10, time: 120 });
  assert.equal(pinch.kind, 'camera');
  assert.equal(pinch.from.distance, 50);
  assert.equal(pinch.to.distance, 60);
  assert.equal(gestures.update({ type: 'up', id: 2, x, y: y + 10, time: 130 }), null);

  for (const secondInBand of [false, true]) {
    assert.equal(startDeckBand(bandPointers, 1, { ...start }, true, 0), true);
    assert.equal(startDeckBand(bandPointers, 2, { ...start }, secondInBand, 0), false);
    assert.equal(bandPointers.has(2), false);
    const cancelled = bandPointers.get(1);
    for (const dy of [0, -24, 24]) {
      assert.equal(finishDeckGesture(cancelled, x, y + dy, 200), 'none');
    }
    bandPointers.delete(1);
  }
}

let folded = false;
const activity = createDeckActivity((value) => { folded = value; });
activity.press(100);
activity.tick(5000, { folded });
assert.equal(folded, false);
activity.tick(5100, { folded });
assert.equal(folded, true);

folded = false;
activity.press(5100);
activity.press(7100);
activity.tick(10100, { folded });
assert.equal(folded, false);
for (const condition of [
  { buildGhost: {} },
  { page: 'Construire' },
  { page: 'Plats' },
  { cardOpen: true },
  { paused: true },
  { tutorial: {} },
  { pressing: true },
]) {
  activity.tick(12100, { folded, ...condition });
  assert.equal(folded, false, Object.keys(condition).join());
}
activity.tick(12100, { folded });
assert.equal(folded, true);

const state = Sim.create();
const worker = state.units.find(({ team, type }) => team === 0 && type === 'commis');
state.idleWorkerIds = [worker.id];
const soldier = { ...worker, id: 10000, type: 'knight' };
state.units.push(soldier);
const groups = createControlGroups();
assignGroup(groups, 0, new Set([soldier.id]), state.units, 0);
state.bases[0].niveau = 3;
state.rubies[0] = 1000;
assert.ok(Sim.construct(state, 0, 'boucherie'));
const slot = state.slots[0].find(({ occupe }) => occupe);
state.time = slot.batiment.readyAt;
const viewport = cameraBounds(0, 0, 1, Sim.W, Sim.H);
const start = { x: soldier.x - 1, y: soldier.y - 1 };
const end = { x: soldier.x + 1, y: soldier.y + 1 };
for (const [label, hasTarget] of [
  ['tap unité', new Set([worker.id]).size > 0],
  ['tap bâtiment', state.bases[0].hp > 0],
  ['double-tap unité', unitsOfType(state.units, 0, soldier.type, viewport).visible.length > 0],
  ['double-tap bâtiment', buildingsOfType(state, 0, 'boucherie', viewport).length > 0],
  ['rectangle', boxSelection(new Set(), unitsInBox(state.units, 0, start, end)).size > 0],
  ['groupe', groupUnits(groups, 0, state.units, 0).length > 0],
  ['Armée', armyUnits(state.units, 0).length > 0],
  ['Inactifs', Sim.idleWorkers(state, 0).length > 0],
]) {
  folded = true;
  activity.select(hasTarget);
  assert.equal(folded, false, label);
}
folded = true;
activity.select(false);
assert.equal(folded, true);
