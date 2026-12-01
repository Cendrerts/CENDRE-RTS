import assert from 'node:assert/strict';
import { command } from '../lib/match.mjs';
import { byHealthRatio } from '../public/game/individual-selection.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const units = [
  { id: 1, hp: 40, max: 80 },
  { id: 2, hp: 41, max: 200 },
  { id: 3, hp: 20, max: 40 },
];
assert.deepEqual(byHealthRatio(units).map(({ id }) => id), [2, 1, 3]);
assert.deepEqual(units.map(({ id }) => id), [1, 2, 3]);

for (const team of [0, 1]) {
  for (const server of [false, true]) {
    const state = Sim.create();
    state.units = [];
    state.monsters = [];
    state.camps = [];
    state.rubies[team] = 1000;
    const main = 'main_' + team;
    const secondary = 'mine_2';
    const mine = state.mines[2];
    const apply = (order) => {
      if (server) {
        command(state, team, order);
        return true;
      }
      if (order.kind === 'recruit') return Sim.recruit(state, order.type, team, order.producerId);
      if (order.kind === 'setRally') return Sim.setRally(state, team, order);
      if (order.kind === 'stop') return Sim.stop(state, team, order.ids);
      return Sim.cancelProduction(state, team, order.producerId, order.jobId);
    };
    const recruit = (producerId, type = 'hero') => apply({ kind: 'recruit', type, producerId });
    const refuse = (producerId) => {
      if (server) assert.throws(() => recruit(producerId), /Recrutement impossible/);
      else assert.equal(recruit(producerId), false);
    };

    Sim.spawn(state, 'commis', team, mine);
    state.explored[team].fill(1);
    const build = { kind: 'build', index: 2, workerId: state.units.at(-1).id };
    if (server) command(state, team, build);
    else assert.equal(Sim.issueBuildOrder(state, team, build), null);
    refuse(secondary);
    Sim.tick(state, 0.05);
    Sim.tick(state, Sim.RULES.depotConstructionTime + 0.1);
    state.units = [];
    const { cost, production, hp } = Sim.stats('hero', team, state);
    assert(recruit(main));
    assert.equal(Sim.recruitBlockReason(state, team, 'hero', secondary), 'heroQueued');
    refuse(secondary);
    const initialJob = state.queues[team][0];
    const balance = state.rubies[team];
    assert(apply({ kind: 'cancelProduction', producerId: main, jobId: initialJob.id }));
    assert.equal(state.rubies[team], balance + cost);
    assert(recruit(main, 'commis'));
    Sim.spawn(state, 'knight', team, mine.site);
    const rally = { kind: 'setRally', buildingId: secondary, unitId: state.units.at(-1).id };
    assert(apply(rally));
    assert(recruit(secondary));
    assert.equal(state.queues[team][1].remaining, production);
    assert.equal(Sim.populationUsed(state, team), 5);
    refuse(main);
    const secondaryJob = state.queues[team][1];
    const beforeCancel = state.rubies[team];
    assert(apply({ kind: 'cancelProduction', producerId: secondary, jobId: secondaryJob.id }));
    assert.equal(state.rubies[team], beforeCancel + cost);
    assert.equal(Sim.populationUsed(state, team), 2);
    assert(recruit(secondary));
    Sim.tick(state, production);
    const hero = state.units.find((unit) => unit.type === 'hero');
    assert.equal(hero.team, team);
    assert.equal(hero.max, hp);
    assert(Math.hypot(hero.x - mine.site.x, hero.y - mine.site.y) < 120);
    assert.equal(hero.followId, rally.unitId);
    assert.equal(Sim.recruitBlockReason(state, team, 'hero', main), 'heroAlive');
    refuse(main);
    apply({ kind: 'stop', ids: [hero.id] });
    assert.deepEqual(hero.path, []);
    assert.deepEqual(hero.orderQueue, []);
    assert.equal(hero.followId, null);
    assert.equal(hero.hold, false);

    state.units = [];
    assert(recruit(main, 'commis'));
    assert(recruit(secondary));
    assert(recruit(secondary, 'commis'));
    refuse(main);
    const mainJobs = state.queues[team].filter(({ producerId }) => producerId === main);
    const balanceBeforeDestruction = state.rubies[team];
    const workerCost = Sim.stats('commis', team, state).cost;
    const target = mine.site;
    target.hp = 1;
    const attackerTeam = 1 - team;
    Sim.spawn(state, 'knight', attackerTeam, { x: target.x + 10, y: target.y });
    const attacker = state.units.at(-1);
    Object.assign(attacker, { x: target.x + 10, y: target.y });
    Sim.visibility(state);
    const ids = [attacker.id];
    if (server) {
      command(state, attackerTeam, {
        kind: 'attack', ids, x: target.x, y: target.y, target: Sim.targetReference(target),
      });
      assert.equal(attacker.target, target);
    } else {
      Sim.order(state, ids, target.x, target.y, target);
    }
    Sim.tick(state, 0.05);
    assert.equal(mine.depot, false);
    assert.equal(state.rubies[team], balanceBeforeDestruction + cost + workerCost);
    assert.deepEqual(state.queues[team], mainJobs);
    assert(Sim.canRecruit(state, team, 'hero', main));
    Sim.tick(state, 0.05);
    assert.equal(state.rubies[team], balanceBeforeDestruction + cost + workerCost);
    assert(recruit(main));
  }
}
