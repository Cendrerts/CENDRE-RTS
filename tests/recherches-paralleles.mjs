import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { command, view } from '../lib/match.mjs';
import { startNearbyConstruction } from './support/construction.mjs';

function coutellerie() {
  const state = Sim.create();
  state.monsters = [];
  state.camps = [];
  state.bases[0].niveau = 3;
  state.rubies[0] = 900;
  const building = Sim.buildingsFor(state, 0).find(({ research }) => research);
  assert.equal(building.name, 'Coutellerie');
  for (const slot of state.slots[0].slice(0, 2)) {
    startNearbyConstruction(state, 0, {
      kind: 'construct',
      type: building.id,
      slotId: slot.id,
    });
  }
  state.units = [];
  Sim.tick(state, 30);
  assert.equal(state.rubies[0], 600);
  return state;
}

function startBoth(state, delay = 0) {
  command(state, 0, { kind: 'research', id: 'attaque1' });
  assert.equal(state.rubies[0], 450);
  if (delay) Sim.tick(state, delay);
  command(state, 0, { kind: 'research', id: 'defense1' });
  assert.equal(state.rubies[0], 300);
  assert.deepEqual(state.upgrades[0].recherches, [
    { id: 'attaque1', producerId: state.slots[0][0].id, readyAt: 75, cout: 150 },
    { id: 'defense1', producerId: state.slots[0][1].id, readyAt: 75 + delay, cout: 150 },
  ]);
}

const state = coutellerie();
assert.equal(Sim.research(state, 0, 'attaque2'), 'Attaque 1 requise.');
startBoth(state, 0.5);
const levels = state.upgrades[0];
assert.deepEqual(view(state, 0).upgrades[0], levels);
assert.equal(view(state, 1).upgrades[0], null);
assert.deepEqual(Sim.restore(Sim.serialize(state)).upgrades[0], levels);
assert.equal(Sim.research(state, 0, 'attaque1'), 'Recherche déjà en cours');
assert.equal(Sim.research(state, 0, 'attaque2'), '350 rubis nécessaires.');
assert.equal(state.rubies[0], 300);
Sim.tick(state, 44.25);
assert.equal(levels.recherches.length, 2);
assert.equal(levels.attaque, 0);
Sim.tick(state, 0.25);
assert.equal(levels.attaque, 1);
assert.equal(levels.defense, 0);
assert.deepEqual(levels.recherches, [{ id: 'defense1', producerId: state.slots[0][1].id, readyAt: 75.5, cout: 150 }]);
Sim.tick(state, 0.5);
assert.equal(levels.defense, 1);
assert.deepEqual(levels.recherches, []);

const simultaneous = coutellerie();
startBoth(simultaneous);
Sim.tick(simultaneous, 45);
assert.deepEqual(simultaneous.upgrades[0], { attaque: 1, defense: 1, recherches: [] });

const cancelled = coutellerie();
startBoth(cancelled);
Sim.tick(cancelled, 15);
command(cancelled, 0, { kind: 'cancelResearch', id: 'defense1' });
assert.equal(cancelled.rubies[0], 450);
assert.deepEqual(cancelled.upgrades[0].recherches, [{ id: 'attaque1', producerId: cancelled.slots[0][0].id, readyAt: 75, cout: 150 }]);
assert.throws(() => command(cancelled, 0, { kind: 'cancelResearch', id: 'defense1' }), /indisponible/);
Sim.tick(cancelled, 30);
assert.deepEqual(cancelled.upgrades[0], { attaque: 1, defense: 0, recherches: [] });

const destroyed = coutellerie();
startBoth(destroyed);
const slot = destroyed.slots[0][0];
Sim.spawn(destroyed, 'knight', 1, slot);
const attacker = destroyed.units.at(-1);
Object.assign(attacker, { x: slot.x, y: slot.y + 25, cool: 0 });
slot.batiment.hp = 1;
destroyed.visible[1].fill(1);
Sim.order(destroyed, [attacker.id], slot.x, slot.y, slot.batiment);
Sim.tick(destroyed, 0.01);
assert.equal(slot.batiment, null);
assert.deepEqual(destroyed.upgrades[0].recherches, [
  { id: 'defense1', producerId: destroyed.slots[0][1].id, readyAt: 75, cout: 150 },
]);
assert.equal(destroyed.rubies[0], 300);

const legacy = coutellerie();
const recherche = { id: 'attaque1', readyAt: 50, cout: 150 };
legacy.upgrades = [
  { attaque: 0, defense: 0, recherche },
  { attaque: 0, defense: 0, recherche: null },
];
const restored = Sim.restore(Sim.serialize(legacy));
assert.deepEqual(restored.upgrades, [
  { attaque: 0, defense: 0, recherches: [{ ...recherche, producerId: legacy.slots[0][0].id }] },
  { attaque: 0, defense: 0, ralentissement: 1, recherches: [] },
]);
Sim.tick(restored, 20);
assert.equal(restored.upgrades[0].attaque, 1);
