import assert from 'node:assert/strict';
import { assignGroup, createControlGroups, groupUnits } from '../public/game/control-groups.js';
import { boxSelection, filterSelection, restorePortraitSelection, toggleUnitSelection, unitsInBox } from '../public/game/selection.js';

const units = [
  { id: 1, type: 'knight', team: 0, hp: 10, x: 3, y: 6 },
  { id: 2, type: 'archer', team: 0, hp: 10, x: 20, y: 20 },
  { id: 3, type: 'commis', team: 0, hp: 10, x: 4, y: 4 },
  { id: 4, type: 'commis', team: 0, hp: 10, x: 5, y: 5 },
  { id: 5, type: 'commis', team: 0, hp: 10, x: 6, y: 6 },
  { id: 6, type: 'commis', team: 1, hp: 10, x: 7, y: 7 },
  { id: 7, type: 'commis', team: 0, hp: 0, x: 8, y: 8 },
];
const start = { x: 0, y: 0 };
const end = { x: 10, y: 10 };
const army = new Set([1, 2]);
assert.deepEqual([...boxSelection(army, unitsInBox(units, 0, start, end))], [1]);
const mixed = boxSelection(army, unitsInBox(units, 0, start, end, true), true);
assert.deepEqual([...mixed], [1, 2, 3, 4, 5]);
const groups = createControlGroups();
assignGroup(groups, 0, mixed, units, 0);
assert.deepEqual(groupUnits(groups, 0, units, 0).map(({ id }) => id), [...mixed]);
assert.deepEqual([...toggleUnitSelection(mixed, 3)], [1, 2, 4, 5]);
assert.deepEqual([...filterSelection(mixed, units, 'commis')], [3, 4, 5]);
assert.deepEqual([...toggleUnitSelection(army, 3)], [1, 2, 3]);

const firstTap = { origin: new Set([1, 3, 4, 7]), id: 3, type: 'commis', time: 100 };
const isolated = new Set([3]);
assert.deepEqual(restorePortraitSelection(firstTap, isolated, units, 449), new Set([3, 4]));
assert.equal(restorePortraitSelection(firstTap, isolated, units, 450), null);
assert.equal(restorePortraitSelection(firstTap, new Set([4]), units, 200), null);
assert.equal(restorePortraitSelection(firstTap, mixed, units, 200), null);

// Les clics et commandes réels sont vérifiés dans scripts/hud-358-captures.mjs.
