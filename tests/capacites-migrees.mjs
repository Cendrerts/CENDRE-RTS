import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { restorePrivateAbilities } from '../public/game/snapshot-units.js';
import { view } from '../lib/match.mjs';

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function spawn(state, team, x, type = 'mage') {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y: 850, hold: true, cool: 100 });
  return unit;
}

{
  const state = arena();
  const chefs = [spawn(state, 0, 850), spawn(state, 0, 900)];
  const guard = spawn(state, 0, 1050, 'knight');
  const outside = spawn(state, 0, 1051, 'knight');
  const ids = state.units.map(unit => unit.id);
  assert.equal(Sim.castAbility(state, 0, { ability: 'groupHeal', ids }), null);
  assert.deepEqual(chefs.map(unit => unit.groupHealReadyAt), [20, 20]);
  assert.equal(guard.healUntil, 4);
  assert.equal(guard.healRate, 20);
  assert.equal(outside.healUntil, undefined);
  const shield = { ability: 'shield', ids };
  assert.equal(Sim.castAbility(state, 0, shield), 'Recherche Bouclier requise.');
  state.upgrades[0].bouclier = 1;
  assert.equal(Sim.castAbility(state, 0, shield), null);
  for (const unit of [guard, outside]) {
    assert.equal(unit.shieldUntil, 5);
    assert.equal(unit.shieldReadyAt, 25);
  }
}

{
  const state = arena();
  const shamans = [850, 865, 880, 895, 910].map(x => spawn(state, 1, x));
  const target = spawn(state, 0, 945, 'knight');
  const neighbour = spawn(state, 0, 945, 'knight');
  Sim.visibility(state);
  const ids = shamans.map(unit => unit.id);
  const command = { ability: 'ralentissement', ids, targetId: target.id };
  assert.equal(Sim.castAbility(state, 1, command), null);
  assert.deepEqual(shamans.filter(unit => unit.target === target), [shamans.at(-1)]);
  assert.equal(target.slowUntil, 4);
  assert.equal(neighbour.slowUntil, undefined);
  const previous = view(state, 1);
  assert.equal(previous.teamAbilityReadyAt[1].ralentissement, 6);
  assert.equal(view(state, 0).teamAbilityReadyAt, undefined);
  const snapshot = view(state, 1);
  delete snapshot.teamAbilityReadyAt;
  restorePrivateAbilities(snapshot, previous);
  assert.equal(Sim.spellStatus(snapshot, 1, command.ability, ids).readyAt, 6);
  state.time = 5.99;
  assert.match(Sim.castAbility(state, 1, command), /Recharge/);
  state.time = 6;
  assert.equal(Sim.castAbility(state, 1, command), null);
  assert.equal(target.slowUntil, 10);
}

{
  const state = arena();
  const first = spawn(state, 1, 850);
  const second = spawn(state, 1, 810);
  const target = spawn(state, 0, 980, 'knight');
  Sim.visibility(state);
  const command = { ability: 'ralentissement', ids: [first.id], targetId: target.id };
  assert.equal(Sim.castAbility(state, 1, command), null);
  assert.equal(first.pendingSpell, command.ability);
  assert.equal(state.teamAbilityReadyAt, undefined);
  assert.match(Sim.castAbility(state, 1, { ...command, ids: [second.id] }), /en cours/);
  for (let tick = 0; tick < 40 && !target.slowUntil; tick++) Sim.tick(state, 0.05);
  assert.equal(target.slowUntil, state.time + 4);
  assert.equal(state.teamAbilityReadyAt[1].ralentissement, state.time + 6);
}

{
  const state = arena();
  const ai = createAI(1);
  state.rubies = [0, 0];
  const shamans = Array.from({ length: 6 }, (_, index) => spawn(state, 1, 850 + index * 10));
  const targets = shamans.map(unit => spawn(state, 0, unit.x + 60, 'knight'));
  for (const [index, shaman] of shamans.entries()) {
    shaman.y += index * 60;
    targets[index].y = shaman.y;
    shaman.target = targets[index];
    targets[index].hp = 10000;
    targets[index].max = 10000;
    shaman.cool = 0;
  }
  Sim.visibility(state);
  let last = -Infinity;
  let casts = 0;
  for (let tick = 0; tick < 1200; tick++) {
    ai.update(state);
    for (const target of targets) {
      if (target.slowUntil !== state.time + 4) continue;
      assert.ok(state.time - last >= 6 - 1e-9);
      last = state.time;
      casts++;
    }
    Sim.tick(state, 0.05);
  }
  assert.ok(casts >= 2 && casts <= 10, String(casts));
}
