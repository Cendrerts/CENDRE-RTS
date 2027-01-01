import assert from 'node:assert/strict';
import { mesurerDuelComplet } from '../scripts/duel-complet.mjs';
import { command, view } from '../lib/match.mjs';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const rats = 1;
const step = 0.05;

function spawn(state, type, team, x, y = 850) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, path: [], harvest: null, hold: true, cool: 100 });
  return unit;
}

function arena(distance = 80) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  Object.assign(state.upgrades[rats], { poison: 1, ralentissement: 1 });
  const caster = spawn(state, 'mage', rats, 850);
  const target = spawn(state, 'knight', 0, 850 + distance);
  Sim.visibility(state);
  const cast = (spell = 'poison', casterIds = [caster.id], targetId = target.id) =>
    command(state, rats, spell === 'poison'
      ? { kind: 'castAbility', ability: spell, ids: casterIds, x: target.x, y: target.y }
      : { kind: 'castSpell', spell, casterIds, targetId });
  return { state, caster, target, cast };
}

function advance(state, seconds) {
  for (let i = 0; i < Math.round(seconds / step); i++) Sim.tick(state, step);
}

{
  const { state, caster, target } = arena();
  caster.cool = 0;
  caster.target = target;
  target.max = 1000;
  target.hp = target.max;
  for (let i = 0; i < 600; i++) {
    Sim.tick(state, step);
    assert.equal(target.slowUntil, undefined);
    assert.equal(target.poisonUntil, undefined);
  }
  assert(target.hp < 1000);
  assert.throws(() => command(state, rats, { kind: 'setSpells' }), /inconnu/);
}

{
  const { state, caster, target, cast } = arena();
  const hp = target.hp;
  target.shieldUntil = 20;
  cast();
  assert.equal(state.teamAbilityReadyAt[rats].poison, 8);
  assert.throws(() => cast(), /recharge/);
  caster.spellsDisabled = true;
  const saved = Sim.restore(Sim.serialize(state));
  assert.equal(saved.teamAbilityReadyAt[rats].poison, 8);
  advance(saved, 2);
  assert(!Object.hasOwn(saved.units[0], 'spellsDisabled'));
  assert.equal(saved.units[1].poisonUntil, 8);
  assert.equal(view(saved, 0).teamAbilityReadyAt, undefined);
  const enemyView = view(saved, 0).units.find((unit) => unit.id === caster.id);
  assert(!Object.hasOwn(enemyView, 'poisonReadyAt'));
  advance(saved, 6);
  assert(Math.abs(hp - saved.units[1].hp - 60) <= 1);
}

{
  const { state, caster, cast } = arena();
  const nearest = spawn(state, 'mage', rats, 900);
  const second = spawn(state, 'mage', rats, 880);
  const group = [caster.id, second.id, nearest.id];
  cast('poison', group);
  assert.equal(nearest.casting.end, 2);
  assert.equal(second.casting, undefined);
  assert.equal(caster.casting, undefined);
  assert.throws(() => cast('poison', group), /recharge/);
  advance(state, 7.95);
  assert.throws(() => cast('poison', [second.id]), /recharge/);
  advance(state, step);
  cast('poison', [second.id]);
  assert.equal(second.casting.end, state.time + 2);
}

for (const interruption of ['aucune', 'mort', 'brouillard', 'ordre']) {
  const { state, caster, target, cast } = arena(200);
  spawn(state, 'commis', rats, 1000, 920);
  Sim.visibility(state);
  cast();
  advance(state, 0.5);
  assert(caster.x > 850);
  assert.equal(state.teamAbilityReadyAt, undefined);
  if (interruption === 'mort') target.hp = 0;
  if (interruption === 'brouillard') {
    target.x = 1500;
    Sim.visibility(state);
  }
  if (interruption === 'ordre') Sim.order(state, [caster.id], 800, 850);
  advance(state, 3);
  assert.equal(caster.pendingPoint, undefined);
  if (interruption === 'aucune') {
    assert(target.poisonUntil > state.time);
    assert(state.teamAbilityReadyAt[rats].poison > state.time);
  } else if (interruption !== 'ordre') {
    assert(state.teamAbilityReadyAt[rats].poison > state.time);
    assert.equal(target.poisonUntil, undefined);
  } else {
    assert.equal(state.teamAbilityReadyAt, undefined);
  }
}

{
  const { state, caster, target, cast } = arena();
  const ally = spawn(state, 'knight', rats, 900);
  const neutral = Sim.create().monsters[0];
  state.monsters.push(neutral);
  const hidden = spawn(state, 'commis', 0, 1600);
  for (const id of [ally.id, "base0", neutral.id, hidden.id]) {
    assert.throws(() => cast('ralentissement', [caster.id], id), /Cible invalide/);
  }
  assert.throws(() => cast('poison', [ally.id, target.id]), /lanceur/);
  delete state.upgrades[rats].poison;
  assert.throws(() => cast(), /Recherche/);
  assert.equal(state.teamAbilityReadyAt, undefined);
}

{
  const { state, target, cast } = arena();
  const second = spawn(state, 'mage', rats, 880);
  cast('ralentissement');
  assert.throws(() => cast('ralentissement', [second.id]), /Recharge/);
  assert.equal(target.slowUntil, 4);
  const start = target.x;
  Sim.order(state, [target.id], 1450, 850);
  advance(state, 4);
  const ratio = (target.x - start) / (4 * Sim.stats('knight', 0, state).speed);
  assert(Math.abs(ratio - 0.7) <= 0.02, String(ratio));
  assert.equal(target.slowUntil, undefined);
}
console.log('Chaman : tirs sans sorts, ordres manuels, poursuite, refus, effets et sauvegarde vérifiés.');

{
  const { state, caster, target } = arena();
  caster.target = target;
  spawn(state, 'archer', 0, 930, 820);
  spawn(state, 'archer', 0, 930, 880);
  Sim.visibility(state);
  createAI(rats).update(state);
  advance(state, 2);
  assert.equal(target.poisonSource.id, caster.id);
}

{
  const { state, caster, target } = arena();
  caster.target = target;
  spawn(state, 'archer', 0, 930, 820);
  Sim.visibility(state);
  createAI(rats).update(state);
  assert.equal(caster.casting, undefined);
  assert(target.slowUntil > state.time);
}

let casterId;
let victimId;
const observed = [new Set(), new Set()];
const { resume } = await mesurerDuelComplet(3, {
  factions: ['cuistots', 'rats'],
  pointDeCombat: { x: 1900, y: 1000 },
  scenario: {
    preparer(initial) {
      initial.monsters = [];
      initial.camps = [];
      Object.assign(initial.upgrades[rats], { poison: 1, ralentissement: 1 });
      casterId = spawn(initial, 'mage', rats, 850).id;
      victimId = spawn(initial, 'knight', 0, 930).id;
      Sim.visibility(initial);
    },
    ordre(_snapshot, team, instant) {
      if (team !== rats || ![5000, 10000].includes(instant)) return null;
      if (instant === 5000) return { kind: 'castAbility', ability: 'poison', ids: [casterId], x: 930, y: 850 };
      const spell = 'ralentissement';
      return { kind: 'castSpell', spell, casterIds: [casterId], targetId: victimId };
    },
    observer({ state, team }) {
      if (team !== rats) assert.equal(state.teamAbilityReadyAt, undefined);
      if (state.abilitySignals?.some(signal => signal.shape.radius === 60)) observed[team].add('préavis');
      for (const unit of state.units) {
        if (unit.id === victimId) {
          if (unit.poisonUntil > state.time) observed[team].add('poison');
          if (unit.slowUntil > state.time) observed[team].add('ralentissement');
        }
        if (unit.id === casterId && team !== rats) {
          assert.equal(unit.poisonReadyAt, undefined);
          assert.equal(unit.slowReadyAt, undefined);
        }
      }
    },
  },
});
assert.equal(resume.secondesJeu, 180);
for (const client of resume.clients) {
  assert.equal(client.ecarts, 0, JSON.stringify(client.premierEcart));
  assert.deepEqual(observed[client.equipe], new Set(['préavis', 'poison', 'ralentissement']));
}
console.log('Duel de trois minutes sans écart, effets visibles et recharges privées.');
