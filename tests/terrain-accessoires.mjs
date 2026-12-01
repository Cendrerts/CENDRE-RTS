import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CendreSim as Sim } from '../public/game/sim.js';
import { terrainAccessories } from '../public/game/terrain.js';

function distanceToSegment({ x, y }, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const dot = (x - ax) * dx + (y - ay) * dy;
  if (dot <= 0) return Math.hypot(x - ax, y - ay);
  if (dot >= dx ** 2 + dy ** 2) return Math.hypot(x - bx, y - by);
  return Math.abs(dx * (y - ay) - dy * (x - ax)) / Math.hypot(dx, dy);
}

const walkBefore = Sim.walk.slice();
const state = Sim.create();
const accessories = terrainAccessories(Sim, state);
assert.deepEqual(accessories, terrainAccessories(Sim, Sim.create()));

const campDecor = accessories.filter(({ camp }) => camp);
assert.deepEqual(
  campDecor.map(({ camp, x, y, sprite }) => [camp, x, y, sprite]).sort(),
  state.camps.map(({ name, x, y }) => [name, x, y, 'camp-bete']).sort(),
);

const cuistots = accessories.filter(({ team }) => team === 0);
const rats = accessories.filter(({ team }) => team === 1);
assert(cuistots.length >= 4 && cuistots.length <= 6);
assert.equal(rats.length, cuistots.length);
assert.deepEqual(new Set(cuistots.map(({ sprite }) => sprite)),
  new Set(['marmite', 'lanterne', 'caisse-1', 'caisse-2', 'tonneau-1', 'tonneau-2']));
assert.deepEqual(new Set(rats.map(({ sprite }) => sprite)),
  new Set(['tuyau-coude', 'tuyau-droit', 'caisse-1', 'caisse-2', 'tonneau-1', 'tonneau-2']));

const placements = accessories.map(({ x, y, size, team }) => [x, y, size, team].join(',')).sort();
const rotated = accessories.map(({ x, y, size, team }) => [
  4000 - x, 2200 - y, size, team === undefined ? undefined : 1 - team,
].join(',')).sort();
assert.deepEqual(placements, rotated);

const sites = [
  ...state.slots.flat(),
  ...state.mines.flatMap((mine) => mine.site ? [mine, mine.site] : [mine]),
  ...state.pantries,
  ...state.caches,
];
// These existing camp centers lie exactly on lane segments. The rich vein
// camp also shares its center with the mine, so its centered ground decal overlaps both.
const campsOnLanes = new Set([
  'camp-chemin-centre-ouest', 'camp-chemin-centre-est',
  'camp-chemin-nord', 'camp-chemin-sud',
  'camp-chemin-nord-est', 'camp-chemin-sud-ouest', 'camp-veine',
]);
const seenOnLanes = new Set();
for (const accessory of accessories) {
  const { x, y, size, sprite, camp } = accessory;
  const label = `${camp ?? sprite} (${x}, ${y})`;
  assert(size > 0 && size <= 40, label);
  const clearance = 40 + Math.SQRT2 * size / 2;

  for (const site of sites) {
    const distance = Math.hypot(x - site.x, y - site.y);
    if (camp === 'camp-veine' && site.name === 'Veine riche') {
      assert.equal(distance, 0, label);
    } else {
      assert(distance >= clearance, `Site trop proche de ${label}`);
    }
  }
  const laneDistance = Math.min(...Sim.lanes.flatMap(({ points }) =>
    points.slice(1).map((end, index) => distanceToSegment(accessory, points[index], end)),
  ));
  if (campsOnLanes.has(camp)) {
    assert.equal(laneDistance, 0, label);
    seenOnLanes.add(camp);
  } else {
    assert(laneDistance >= clearance, `Voie trop proche de ${label}`);
  }

  for (let row = Math.floor((y - size / 2) / Sim.CELL); row < Math.ceil((y + size / 2) / Sim.CELL); row++) {
    for (let col = Math.floor((x - size / 2) / Sim.CELL); col < Math.ceil((x + size / 2) / Sim.CELL); col++) {
      assert(row >= 0 && row < Sim.ROWS && col >= 0 && col < Sim.COLS, label);
      assert.equal(Sim.walk[row * Sim.COLS + col], 1, `Case bloquée sous ${label}`);
    }
  }
}

assert.deepEqual(seenOnLanes, campsOnLanes);
assert.deepEqual(Sim.walk, walkBefore);
// Fingerprint of the grid on main before adding terrain accessories.
assert.equal(
  createHash('sha256').update(Sim.walk).digest('hex'),
  '3889bf40ae6e58f8679a5f72344a2109d760da7060ff6588b2245c31ead12471',
);
