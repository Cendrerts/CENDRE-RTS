import { startNearbyConstruction } from './support/construction.mjs';
import assert from 'node:assert/strict';
import { command, pack, unpack, view } from '../lib/match.mjs';
import { panelModel } from '../public/game/panel.js';
import { constructionBarBounds, resolveTap } from '../public/game/tap.js';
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
const duration = Sim.RULES.depotConstructionTime;
const initialRubies = state.rubies[0];
startNearbyConstruction(state, 0, { kind: 'build', index: 2 });
assert.equal(mine.site.hp, 400);
assert.equal(mine.site.readyAt, state.time + duration);
assert.equal(state.rubies[0], initialRubies - Sim.RULES.mineCost);
assert.equal(view(state, 0).mines[2].site.readyAt, mine.site.readyAt);
assert(Sim.isDepotUnderConstruction(unpack(pack(state)).mines[2]));
assert(!Sim.build(state, 0, 2));
assert(!Sim.cancelConstruction(state, 1, 'mine_2'));
assert(!Sim.gather(state, 0, [builder.id], 2));
assert(!Sim.recruit(state, 'commis', 0, 'mine_2'));
assert(!state.slots[0].some((slot) => slot.baseId === 'mine_2'));

const scale = 0.25;
const bar = constructionBarBounds(mine.site, scale, 'depot', 0);
const tap = resolveTap(state, 0, new Set(), { x: mine.site.x, y: bar.y }, scale);
assert.equal(tap.kind, 'radial');
const panel = panelModel(state, 0, new Set(), tap.context);
assert.equal(panel.mode, 'construction');
assert.equal(panel.slotId, 'mine_2');

Sim.tick(state, duration / 2);
command(state, 0, { kind: 'cancelConstruction', slotId: panel.slotId });
assert.equal(state.rubies[0], initialRubies);
assert.equal(mine.owner, null);
assert(!mine.depot);
assert(!Sim.cancelConstruction(state, 0, panel.slotId));

Object.assign(builder, { x: mine.x, y: mine.y });
assert(Sim.build(state, 0, 2));
Sim.tick(state, duration - 0.05);
assert(Sim.isDepotUnderConstruction(mine));
assert(!Sim.gather(state, 0, [builder.id], 2));
Sim.tick(state, 0.05);
assert(!Sim.isDepotUnderConstruction(mine));
assert(Sim.gather(state, 0, [builder.id], 2));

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

assert(Sim.isDepotUnderConstruction(mine));
assert.equal(mine.site.readyAt, state.time + duration);
assert.equal(mine.site.hp, 400);
assert(!state.slots[1].some((slot) => slot.baseId === 'mine_2'));

const chantier = mine.site;
attacker.x = mine.x + 200;
const remainingRubies = state.rubies[1];
chantier.hp = 1;
Sim.spawn(state, 'knight', 0);
const raider = state.units.at(-1);
Object.assign(raider, { x: chantier.x, y: chantier.y, cool: 0 });
state.visible[0].fill(1);
Sim.order(state, [raider.id], chantier.x, chantier.y, chantier);
Sim.tick(state, 0.05);
assert(chantier.hp <= 0);
assert.equal(mine.owner, null);
assert(!mine.depot);
assert.equal(state.rubies[1], remainingRubies);
Sim.tick(state, duration);
assert(!mine.depot);
assert(!state.slots[1].some((slot) => slot.baseId === 'mine_2'));

console.log('PASS : chantier inactif, annulation intégrale, reprise temporisée et destruction sans remboursement.');
