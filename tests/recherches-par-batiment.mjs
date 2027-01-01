import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { command } from '../lib/match.mjs';
import { startNearbyConstruction } from './support/construction.mjs';

const team = 1;

function bricABrac(count, ...ids) {
  const state = Sim.create();
  state.monsters = [];
  state.camps = [];
  state.bases[team].niveau = 3;
  state.rubies[team] = 1000 + count * 150;
  const building = Sim.buildingsFor(state, team).find(({ research }) => research);
  assert.equal(building.name, 'Bric-à-Brac');
  for (const slot of state.slots[team].slice(0, count)) {
    startNearbyConstruction(state, team, { kind: 'construct', type: building.id, slotId: slot.id });
  }
  state.units = [];
  Sim.tick(state, 30);
  assert.equal(state.rubies[team], 1000);
  for (const id of ids) {
    command(state, team, { kind: 'research', id });
  }
  return state;
}

function destroyFirst(state) {
  const slot = state.slots[team][0];
  Sim.spawn(state, 'knight', 0, slot);
  const attacker = state.units.at(-1);
  Object.assign(attacker, { x: slot.x, y: slot.y + 25, cool: 0 });
  slot.batiment.hp = 1;
  state.visible[0].fill(1);
  Sim.order(state, [attacker.id], slot.x, slot.y, slot.batiment);
  Sim.tick(state, 0.01);
  assert.equal(slot.batiment, null);
}

{
  const state = bricABrac(1, 'attaque1', 'defense1', 'defense2');
  const levels = state.upgrades[team];
  assert.equal(state.rubies[team], 350);
  assert.equal(Sim.research(state, team, 'defense2'), 'Recherche déjà en cours');
  assert.deepEqual(levels.recherches.map(job => job.readyAt), [75, null, null]);
  Sim.tick(state, 45);
  assert.equal(levels.attaque, 1);
  assert.equal(levels.defense, 0);
  assert.deepEqual(levels.recherches.map(job => job.readyAt), [120, null]);
  Sim.tick(state, 45);
  assert.equal(levels.defense, 1);
  assert.equal(levels.recherches[0].readyAt, 180);
  Sim.tick(state, 60);
  assert.equal(levels.defense, 2);
}

{
  const state = bricABrac(2, 'attaque1', 'defense1');
  const levels = state.upgrades[team];
  assert.deepEqual(levels.recherches.map(job => job.readyAt), [75, 75]);
  Sim.tick(state, 45);
  assert.equal(levels.attaque, 1);
  assert.equal(levels.defense, 1);
}

{
  const state = bricABrac(2, 'attaque1', 'attaque2');
  const [first, second] = state.upgrades[team].recherches;
  assert.notEqual(first.producerId, second.producerId);
  Sim.tick(state, 44);
  assert.equal(second.readyAt, null);
  assert.equal(state.rubies[team], 500);
  const saved = Sim.restore(Sim.serialize(state));
  assert.deepEqual(saved.upgrades, state.upgrades);
  Sim.tick(saved, 1);
  assert.equal(saved.upgrades[team].attaque, 1);
  assert.equal(saved.upgrades[team].recherches[0].readyAt, 135);
  Sim.tick(saved, 60);
  assert.equal(saved.upgrades[team].attaque, 2);
  command(state, team, { kind: 'cancelResearch', id: 'attaque1' });
  assert.deepEqual(state.upgrades[team].recherches, []);
  assert.equal(state.rubies[team], 1000);
}

{
  const state = bricABrac(1, 'attaque1', 'defense1', 'attaque2');
  destroyFirst(state);
  assert.deepEqual(state.upgrades[team].recherches, []);
  assert.equal(state.rubies[team], 350);
}

{
  const state = bricABrac(2, 'attaque1', 'attaque2');
  destroyFirst(state);
  assert.deepEqual(state.upgrades[team].recherches, []);
  assert.equal(state.rubies[team], 850);
}

{
  const legacy = bricABrac(1);
  legacy.upgrades[team].recherches = [
    { id: 'attaque1', readyAt: 50, cout: 150 },
    { id: 'defense1', readyAt: 60, cout: 150 },
  ];
  const state = Sim.restore(Sim.serialize(legacy));
  const levels = state.upgrades[team];
  assert.deepEqual(levels.recherches.map(job => job.readyAt), [50, null]);
  Sim.tick(state, 20);
  assert.equal(levels.attaque, 1);
  assert.equal(levels.recherches[0].readyAt, 80);
  Sim.tick(state, 30);
  assert.equal(levels.defense, 1);
}

{
  const state = bricABrac(1, 'attaque1', 'defense1', 'defense2');
  command(state, team, { kind: 'cancelResearch', id: 'attaque1' });
  assert.equal(state.upgrades[team].recherches[0].readyAt, 75);
  Sim.tick(state, 105);
  assert.equal(state.upgrades[team].defense, 2);
  assert.deepEqual(state.upgrades[team].recherches, []);
}

{
  const state = bricABrac(2, 'attaque1');
  Sim.tick(state, 45);
  // Deux files de même longueur, mais la seconde finira plus tôt.
  command(state, team, { kind: 'research', id: 'attaque2' });
  command(state, team, { kind: 'research', id: 'defense1' });
  command(state, team, { kind: 'research', id: 'defense2' });
  const [attack, defense, queued] = state.upgrades[team].recherches;
  assert.notEqual(attack.producerId, defense.producerId);
  assert.equal(queued.producerId, defense.producerId);
}
