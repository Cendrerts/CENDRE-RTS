import assert from 'node:assert/strict';
import { command, pack, unpack, view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

for (const mode of ['solo', 'serveur']) {
  for (const kind of ['construct', 'build']) {
    function scenario() {
      const team = 0;
      const state = Sim.create({ factions: ['rats', 'rats'] });
      state.monsters = [];
      state.camps = [];
      state.explored[team].fill(1);
      state.rubies[team] = 500;
      state.rubies[1] = 500;
      const worker = state.units.find((unit) => unit.team === team);
      const config = Sim.buildingsFor(state, team)[0];
      const slot = state.slots[team].find((site) => Math.hypot(site.x - worker.x, site.y - worker.y) > 100);
      const target = kind === 'construct' ? slot : state.mines[2];
      const order = kind === 'construct'
        ? { kind, workerId: worker.id, slotId: slot.id, baseId: slot.baseId, type: config.id }
        : { kind, workerId: worker.id, index: 2 };
      const cost = kind === 'construct' ? config.cost : Sim.RULES.mineCost;
      const duration = kind === 'construct' ? config.constructionTime : Sim.RULES.depotConstructionTime;
      const send = (input, player = team, simulation = state) => {
        if (mode === 'serveur') return command(simulation, player, input);
        const reason = input.kind === 'cancelBuildOrder'
          ? Sim.cancelBuildOrder(simulation, player, input.workerId)
          : Sim.issueBuildOrder(simulation, player, input);
        if (reason) throw new Error(reason);
      };
      const advance = (simulation = state) => {
        for (let step = 0; step < 1200 && simulation.units.some((unit) => unit.buildOrder); step++) {
          Sim.tick(simulation, 0.05);
        }
        assert(simulation.units.every((unit) => !unit.buildOrder), 'ordre consommé');
      };
      const checkFailure = (reason, rubies = 500) => {
        advance();
        assert.match(state.buildFailures.at(-1).reason, reason);
        assert.equal(state.rubies[team], rubies);
        assert.equal(state.resourceSpent?.[team]?.rubies, undefined);
        assert.equal(view(state, team).buildFailures.length, 1);
        assert.equal(view(state, 1).buildFailures.length, 0);
      };
      return { state, team, worker, order, target, cost, duration, send, advance, checkFailure };
    }

    {
      const { state, team, worker, order, target, cost, duration, send, advance } = scenario();
      const departure = { x: worker.x, y: worker.y };
      assert.throws(() => send({ ...order, workerId: undefined }), /ouvrier/);
      assert.throws(() => send(order, 1), /ouvrier/);
      Sim.spawn(state, 'knight', team);
      assert.throws(() => send({ ...order, workerId: state.units.at(-1).id }), /ouvrier/);
      assert.throws(() => send(kind === 'build' ? { ...order, index: 0 } : { ...order, slotId: 'invalid' }),
        /indisponible/);
      send(order);
      assert(worker.buildOrder);
      assert.equal(state.rubies[team], 500);
      assert(!target.occupe && !target.depot);
      Sim.tick(state, 0.1);
      assert.notDeepEqual({ x: worker.x, y: worker.y }, departure);
      assert.equal(state.rubies[team], 500);
      assert(!Sim.idleWorkers(state, team).includes(worker));
      assert(view(state, team).units.find((unit) => unit.id === worker.id).buildOrder);
      state.visible[1].fill(1);
      assert.equal(view(state, 1).units.find((unit) => unit.id === worker.id).buildOrder, undefined);

      // A save/poll between departure and arrival must preserve the order.
      const resumed = mode === 'serveur' ? unpack(pack(state)) : Sim.restore(Sim.serialize(state));
      advance(resumed);
      const chantier = kind === 'build' ? resumed.mines[order.index].site
        : resumed.slots[team].find((slot) => slot.id === order.slotId).batiment;
      assert(Math.abs(chantier.readyAt - resumed.time - duration) < 1e-9);
      assert.equal(resumed.rubies[team], 500 - cost);
      assert.equal(resumed.resourceSpent[team].rubies, cost);
      Sim.tick(resumed, 0.5);
      assert.equal(resumed.rubies[team], 500 - cost);
      assert.equal(resumed.resourceSpent[team].rubies, cost);
    }

    {
      const { state, worker, order, send, checkFailure } = scenario();
      send(order);
      Sim.tick(state, 0.1);
      worker.hp = 0;
      checkFailure(/mort en route/);
    }
    {
      const { state, team, order, send, checkFailure } = scenario();
      send(order);
      state.rubies[team] = 1;
      checkFailure(/rubis nécessaires/, 1);
    }
    {
      const { state, team, target, order, send, checkFailure } = scenario();
      send(order);
      if (kind === 'construct') {
        assert(Sim.construct(state, team, order.type, order.baseId, order.slotId));
        state.rubies[team] = 500;
      } else {
        const rival = state.units.find((unit) => unit.team === 1);
        Object.assign(rival, { x: target.x, y: target.y });
        assert(Sim.build(state, 1, order.index));
        rival.hp = 0;
      }
      checkFailure(/occupé/);
    }
    {
      const { state, team, target, order, send, checkFailure } = scenario();
      if (kind === 'construct') {
        state.bases[team].niveau = 2;
        const upgraded = { ...order, type: Sim.buildingsFor(state, team)[1].id };
        send(upgraded);
        state.bases[team].niveau = 1;
        checkFailure(/niveau 2 requise/);
      } else {
        send(order);
        const rival = state.units.find((unit) => unit.team === 1);
        Object.assign(rival, { x: target.x, y: target.y });
        Sim.hold(state, 1, [rival.id]);
        checkFailure(/contestée/);
      }
    }
    {
      const { state, team, worker, order, send, advance } = scenario();
      Sim.order(state, [worker.id], worker.x + 80, worker.y, null, true, true);
      assert(worker.orderQueue.length);
      send(order);
      assert.equal(worker.orderQueue.length, 0);
      const move = { kind: 'move', ids: [worker.id], x: worker.x + 100, y: worker.y, queue: true };
      if (mode === 'serveur') command(state, team, move);
      else Sim.order(state, move.ids, move.x, move.y, null, true, move.queue);
      assert(!worker.buildOrder);
      assert(worker.queueActive);
      assert.equal(worker.orderQueue.length, 1);
      send(order);
      assert.throws(() => send({ kind: 'cancelBuildOrder', workerId: worker.id }, 1), /annuler/);
      send({ kind: 'cancelBuildOrder', workerId: worker.id });
      assert.equal(worker.path.length, 0);
      advance();
      assert.equal(state.rubies[team], 500);
    }
    {
      const { state, team, worker, order, cost, send, advance } = scenario();
      Sim.spawn(state, 'commis', team);
      const secondWorker = state.units.at(-1);
      Object.assign(secondWorker, { x: worker.x, y: worker.y });
      send(order);
      send({ ...order, workerId: secondWorker.id });
      advance();
      assert.equal(state.resourceSpent[team].rubies, cost);
      assert.equal(state.rubies[team], 500 - cost);
      assert.match(state.buildFailures.at(-1).reason, /occupé/);
    }
    {
      const { state, worker, target, order, send, checkFailure } = scenario();
      send(order);
      worker.path = [];
      assert(Math.hypot(worker.x - target.x, worker.y - target.y) > 95);
      checkFailure(/Trajet impossible/);
    }
  }
}
