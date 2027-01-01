import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';
import { resolveTap } from '../public/game/tap.js';

const center = { x: 2010, y: 1110 };
const ground = { x: center.x, y: center.y + 52 };
function advance(state, ticks) {
  for (let i = 0; i < ticks; i++) Sim.tick(state, 0.05);
}

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.upgrades[1].poison = 1;
  function spawn(team, dx, dy) {
    Sim.spawn(state, team ? 'mage' : 'archer', team);
    return Object.assign(state.units.at(-1), {
      x: center.x + dx, y: center.y + dy, cool: 100, path: [],
    });
  }
  const caster = spawn(1, 45, -20);
  const group = [[-35, -25], [0, -30], [-32, 8], [0, 4], [35, 14],
    [92, -40], [95, 0], [90, 40]].map(([x, y]) => spawn(0, x, y));
  const ids = group.map(unit => unit.id);
  Sim.visibility(state);
  command(state, 0, { kind: 'attackMove', ids, x: 2450, y: 1110 });
  command(state, 1, { kind: 'castAbility', ability: 'poison', ids: [caster.id], ...center });
  advance(state, 16);
  return { state, caster, group, ids };
}

{
  const { state, caster, group, ids } = arena();
  const destinations = structuredClone(group.map(unit => unit.attackDestination));
  const outside = structuredClone(group.slice(5));
  const action = resolveTap(state, 0, new Set(), ground);
  assert.equal(action.kind, 'dodgeAbility');
  assert.deepEqual(action.ids, ids.slice(0, 5));
  assert.equal(Sim.dodgeAbility(state, 0, action), 5);
  assert.deepEqual(group.slice(5), outside);
  for (const unit of group.slice(0, 5)) {
    const radius = Math.hypot(unit.dodge.x - center.x, unit.dodge.y - center.y);
    assert(Math.abs(radius - 80) < 1e-6);
  }
  advance(state, 23);
  assert(group.every(unit => Math.hypot(unit.x - center.x, unit.y - center.y) > 60));
  advance(state, 1);
  assert(group.every(unit => !unit.poisonUntil));
  // Sans ennemi à portée, vérifier aussi le déplacement effectif.
  caster.x += 600;
  const positions = group.map(unit => unit.x);
  advance(state, 40);
  assert(group.every((unit, index) => unit.x > positions[index]));
  assert(group.every(unit => !unit.dodge && unit.attackDestination && !unit.retreat));
  assert.deepEqual(group.map(unit => unit.attackDestination), destinations);
}

{
  const { state, caster, group, ids } = arena();
  const selection = new Set(ids);
  const attack = resolveTap(state, 0, selection, caster);
  assert.equal(attack.kind, 'attack');
  assert.equal(attack.target, caster);
  const partial = resolveTap(state, 0, new Set([ids[0], ids[7]]), ground);
  assert.deepEqual(partial.ids, [ids[0]]);
  for (const unit of group) unit.x += 150;
  const empty = resolveTap(state, 0, selection, ground);
  assert.equal(empty.kind, 'none');
  assert.deepEqual([...selection], ids);
}

{
  const { state, caster, group, ids } = arena();
  const action = resolveTap(view(state, 0), 0, new Set(), ground);
  assert.equal(action.kind, 'dodgeAbility');
  command(state, 0, { ...action, ids: [caster.id] });
  assert(state.units.every(unit => !unit.dodge));
  command(state, 0, { ...action, ids: [caster.id, ids[0], ids[7]] });
  assert.deepEqual(state.units.filter(unit => unit.dodge), [group[0]]);
}

{
  const { state, caster, group, ids } = arena();
  Sim.hold(state, 0, [ids[0]]);
  Sim.patrol(state, [ids[1]], 2450, 1110);
  Sim.order(state, [ids[2]], caster.x, caster.y, caster);
  const patrol = structuredClone(group[1].patrol);
  const action = resolveTap(state, 0, new Set(ids.slice(0, 3)), ground);
  command(state, 0, action);
  advance(state, 25);
  assert(group[0].hold);
  assert.deepEqual(group[1].patrol, patrol);
  assert.equal(group[2].target, caster);
  assert.equal(Sim.dodgeAbility(state, 0, action), 0);
}

{
  const { state, ids } = arena();
  Sim.spawn(state, 'commis', 0);
  const worker = Object.assign(state.units.at(-1), center);
  assert.deepEqual(resolveTap(state, 0, new Set(), ground).ids, ids.slice(0, 5));
  assert.deepEqual(resolveTap(state, 0, new Set([worker.id]), ground).ids, [worker.id]);
  assert.equal(Sim.dodgePlan(state, 1, ground), null);
  state.visible[0].fill(0);
  assert.equal(Sim.dodgeAbility(state, 0, { ids, ...ground }), 0);
}
