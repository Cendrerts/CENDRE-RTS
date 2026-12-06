import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function setup(difficulty = 'normal') {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.watchtowers = [];
  state.rubies = [0, 0];
  state.time = 60;
  const controller = createAI(0, difficulty);
  // L'éclaireur est déjà parti avant l'arrivée des quatre militaires.
  Sim.spawn(state, 'knight', 0);
  controller.update(state);
  state.units = [];
  state.time = 180;
  const base = state.bases[0];
  const rally = { x: base.x + 110, y: base.y - 65 };
  const [cache, otherCache] = state.caches;
  otherCache.readyAt = Infinity;
  for (let index = 0; index < 4; index++) {
    Sim.spawn(state, 'knight', 0);
    Object.assign(state.units.at(-1), { x: rally.x + index * 20, y: rally.y });
  }
  function advance(seconds) {
    const stopAt = state.time + seconds;
    while (state.time < stopAt) {
      controller.update(state);
      Sim.tick(state, 0.125);
    }
  }
  return { state, controller, rally, cache, advance };
}

const originalOrder = Sim.order;
let orders = [];
const ordersTo = (point) => orders.filter(({ x, y }) => x === point.x && y === point.y);
Sim.order = (state, ids, x, y, target, retreat, queued) => {
  orders.push({ ids, x, y, retreat, time: state.time });
  return originalOrder(state, ids, x, y, target, retreat, queued);
};

try {
  {
    const { state, cache, rally, advance } = setup();
    const closest = [...state.units].sort((a, b) => distance(a, cache) - distance(b, cache))[0];
    advance(1);
    assert.deepEqual(ordersTo(cache), [{ ids: [closest.id], x: cache.x, y: cache.y, retreat: false, time: 180 }]);
    while (state.time < 240 && cache.readyAt <= state.time) advance(0.125);
    assert.equal(state.ingredients[0].conserves, 10);
    assert(state.cacheCollectedAt[0] <= 240);
    assert(ordersTo(cache).every(({ ids }) => ids.length === 1 && ids[0] === closest.id));
    assert(state.units.filter((unit) => unit !== closest).every((unit) => distance(unit, rally) <= 150));
    const returnDeadline = state.cacheCollectedAt[0] + 60;
    while (state.time < returnDeadline && distance(closest, rally) > 150) advance(0.125);
    assert(distance(closest, rally) <= 150, 'Retour au ralliement en 60 s');
  }
  {
    orders = [];
    const { state, cache, advance } = setup();
    Sim.spawn(state, 'knight', 1);
    const enemy = state.units.at(-1);
    Object.assign(enemy, { x: cache.x + 200, y: cache.y, hold: true, cool: 999 });
    assert(!Sim.canSee(state, 0, enemy));
    advance(10);
    assert.deepEqual(ordersTo(cache), []);
  }
  {
    orders = [];
    const { state, cache, advance } = setup();
    advance(1);
    const [id] = ordersTo(cache)[0].ids;
    state.units.find((unit) => unit.id === id).hp = 0;
    orders = [];
    advance(30);
    assert.deepEqual(ordersTo(cache), []);
    advance(1);
    const [retry] = ordersTo(cache);
    assert.equal(ordersTo(cache).length, 1);
    assert.equal(retry.time, 211);
    assert.equal(retry.ids.length, 1);
    assert.notEqual(retry.ids[0], id);
  }
  {
    orders = [];
    const { cache, advance } = setup('facile');
    advance(30);
    assert.deepEqual(ordersTo(cache), []);
  }
  {
    orders = [];
    const { state, cache, rally, advance } = setup();
    advance(1);
    const [id] = ordersTo(cache)[0].ids;
    Sim.spawn(state, 'knight', 1);
    const enemy = state.units.at(-1);
    Object.assign(enemy, { x: cache.x + 200, y: cache.y, hold: true, cool: 999 });
    orders = [];
    advance(1);
    assert(ordersTo(rally).some((order) => order.ids.length === 1 && order.ids[0] === id && order.retreat));
    enemy.hp = 0;
    advance(29);
    assert.deepEqual(ordersTo(cache), []);
    advance(1);
    assert.equal(ordersTo(cache).length, 1);
  }
  {
    orders = [];
    const { state, controller, cache, advance } = setup();
    advance(1);
    const [id] = ordersTo(cache)[0].ids;
    state.rubies[0] = 800;
    orders = [];
    advance(1);
    assert.equal(controller.metrics.waves, 1);
    assert(orders.some(({ ids }) => ids.length === 4 && ids.includes(id)));
    assert.deepEqual(ordersTo(cache), []);
  }
} finally {
  Sim.order = originalOrder;
}

console.log('PASS : collecte, retour, cache menacée, délais de reprise, priorité à la vague et IA Facile.');
