import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';

const state = Sim.create();
state.units = [];
state.monsters = [];
state.camps = [];
state.rubies = [1000, 1000];

const mine = state.mines[2];
Sim.spawn(state, 'commis', 0);
const builder = state.units.at(-1);
Object.assign(builder, { x: mine.x, y: mine.y });
assert.equal(Sim.build(state, 0, 2), true);

const slot = state.slots[0].find((entry) => entry.baseId === 'mine_2');
const config = Sim.BUILDINGS[0][0];
assert.equal(Sim.construct(state, 0, config.id, slot.baseId, slot.id), true);
const building = slot.batiment;
state.time = building.readyAt;
assert.equal(Sim.recruit(state, config.unit, 0, slot.id), true);
const [job] = state.queues[0];

builder.x = mine.x + 150;
Sim.spawn(state, 'knight', 1);
const attacker = state.units.at(-1);
Object.assign(attacker, { x: mine.x, y: mine.y });
const rubies = state.rubies[1];

assert.equal(Sim.build(state, 1, 2), false);
assert.equal(state.rubies[1], rubies);
assert.equal(mine.owner, 0);
assert(state.slots[0].includes(slot));
assert.equal(slot.batiment, building);
assert(!slot.detached);
assert(state.queues[0].includes(job));

const depot = mine.site;
depot.hp = 1;
Object.assign(attacker, { x: depot.x, y: depot.y, cool: 0 });
state.visible[1].fill(1);
Sim.order(state, [attacker.id], depot.x, depot.y, depot);
Sim.tick(state, 0.05);
assert(depot.hp <= 0);
assert.equal(mine.owner, null);
assert.equal(mine.depot, false);

assert.equal(Sim.build(state, 1, 2), true);
assert.equal(mine.owner, 1);
assert.equal(mine.depot, true);
assert(state.slots[0].includes(slot));
assert.equal(slot.batiment, building);
assert.equal(slot.detached, true);
assert(state.queues[0].includes(job));

console.log('PASS : prise refusée avant destruction, bâtiment et production conservés après reprise.');
