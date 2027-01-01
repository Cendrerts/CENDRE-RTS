import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { SPELLS } from '../public/game/equilibrage.js';
import { panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const rats = 1;
const cooks = 0;
const step = 0.05;

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function addUnit(state, type, team, x, y) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, hold: true, harvest: null, path: [], cool: 100 });
  return unit;
}

function advance(state, seconds) {
  for (let tick = 0; tick < Math.round(seconds / step); tick++) Sim.tick(state, step);
}

function near(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual}, attendu ${expected} ± ${tolerance}`);
}

function volley(state, shamans, targets, spells = []) {
  for (const [index, shaman] of shamans.entries()) {
    const target = targets[index];
    if (!target) continue;
    shaman.target = target;
    shaman.cool = 0;
  }
  Sim.visibility(state);
  Sim.tick(state, step);
  for (const [index, shaman] of shamans.entries()) {
    shaman.cool = 100;
    if (!targets[index]) continue;
    for (const spell of spells) {
      if (spell === 'poison') {
        const { x, y } = targets[index];
        command(state, rats, { kind: 'castAbility', ability: spell, ids: [shaman.id], x, y });
        continue;
      }
      const cast = () => command(state, rats, {
        kind: 'castSpell', spell, casterIds: [shaman.id], targetId: targets[index].id,
      });
      if (spell === 'ralentissement' && index > 0) assert.throws(cast, /Recharge/);
      else cast();
    }
  }
}

const research = arena();
const buy = (id, team = rats) => command(research, team, { kind: 'research', id });
assert.throws(() => buy('poison'), /Autel de la Peste/);
assert.throws(() => buy('ralentissement', cooks), /Autel de la Peste/);
research.bases[rats].niveau = 3;
research.rubies[rats] = 1000;
const [altar, workshop] = research.slots[rats];
assert(Sim.construct(research, rats, 'bric_a_brac', workshop.baseId, workshop.id));
assert.throws(() => buy('ralentissement'), /Autel de la Peste/);
assert(Sim.construct(research, rats, 'autel_peste', altar.baseId, altar.id));
assert.throws(() => buy('poison'), /Autel de la Peste/);
research.time = altar.batiment.readyAt;
const panel = panelModel(research, rats, new Set(), { producerId: altar.id });
assert.deepEqual(panel.recruits, ['mage']);
assert.equal(panel.spellResearch, true);
research.bases[rats].niveau = 2;
research.rubies[rats] = 0;
assert.throws(() => buy('poison'), /niveau 3/);
research.bases[rats].niveau = 3;
research.rubies[rats] = 150;
buy('attaque1');
assert.throws(() => buy('poison'), /250 rubis/);
assert.throws(() => buy('ralentissement'), /déjà acquise/);
command(research, rats, { kind: 'cancelResearch', id: 'attaque1' });
assert.equal(research.rubies[rats], 150);
assert.throws(() => buy('poison'), /250 rubis/);
research.rubies[rats] = 250;
buy('poison');
assert.throws(() => buy('attaque1'), /150 rubis/);
command(research, rats, { kind: 'cancelResearch', id: 'poison' });
assert.equal(research.rubies[rats], 250);
buy('poison');
assert.deepEqual(Sim.restore(Sim.serialize(research)).upgrades, research.upgrades);
advance(research, 49.95);
assert.equal(research.upgrades[rats].poison, undefined);
advance(research, step);
assert.equal(research.upgrades[rats].poison, 1);

const fight = arena();
const shaman = addUnit(fight, 'mage', rats, 850, 850);
const otherShaman = addUnit(fight, 'mage', rats, 865, 900);
const guard = addUnit(fight, 'knight', cooks, 950, 850);
const neighbour = addUnit(fight, 'commis', cooks, 950, 880);
const neighbourHp = neighbour.hp;
volley(fight, [shaman], [guard]);
assert.equal(guard.slowUntil, undefined);
assert.equal(guard.poisonUntil, undefined);
near(neighbourHp - neighbour.hp, Sim.stats('mage', rats, fight).damage * 0.6, 0.0001);
assert.equal(fight.upgrades[rats].ralentissement, SPELLS.ralentissement.level);
volley(fight, [shaman], [guard], ['ralentissement']);
near(guard.slowUntil - fight.time, 4, 0.0001);
assert.equal(neighbour.slowUntil, undefined);
const initialSlow = guard.slowUntil;
advance(fight, 0.2);
assert.throws(() => volley(fight, [otherShaman], [guard], ['ralentissement']), /Recharge/);
assert.equal(guard.slowUntil, initialSlow);
assert.equal(guard.poisonUntil, undefined);

const moving = arena();
moving.time = fight.time;
const movingGuard = addUnit(moving, 'knight', cooks, 950, 850);
movingGuard.slowUntil = guard.slowUntil;
const normal = Sim.restore(Sim.serialize(moving));
delete normal.units[0].slowUntil;
for (const state of [moving, normal]) {
  const [unit] = state.units;
  Sim.order(state, [unit.id], 1450, 850, null, true);
  advance(state, 3);
}
const distance = (unit) => Math.hypot(unit.x - 950, unit.y - 850);
assert(distance(normal.units[0]) > 0);
near(distance(movingGuard) / distance(normal.units[0]), 0.7, 0.02);
const expiresAt = movingGuard.slowUntil;
while (movingGuard.slowUntil !== undefined && moving.time - expiresAt < 0.15) advance(moving, step);
assert.equal(movingGuard.slowUntil, undefined);
near(moving.time, expiresAt, 0.1);
const beforeMove = movingGuard.x;
advance(moving, step);
near(movingGuard.x - beforeMove, Sim.stats('knight', cooks, moving).speed * step, 0.01);

const venom = arena();
venom.upgrades[rats] = { ...research.upgrades[rats] };
venom.upgrades[cooks].defense = 2;
const victim = addUnit(venom, 'knight', cooks, 950, 850);
const casters = [800, 850, 900].map((y) => addUnit(venom, 'mage', rats, 870, y));
const splashVictim = addUnit(venom, 'commis', cooks, 950, 880);
volley(venom, casters, casters.map(() => victim));
assert.equal(victim.slowUntil, undefined);
assert.equal(victim.poisonUntil, undefined);
volley(venom, casters, [victim], ['ralentissement', 'poison']);
const slowStart = venom.time;
advance(venom, 2);
const firstPoison = victim.poisonUntil;
assert.equal(firstPoison, venom.time + SPELLS.poison.effectDuration);
assert.equal(victim.slowUntil, slowStart + SPELLS.ralentissement.effectDuration);
assert.equal(splashVictim.poisonUntil, firstPoison);
assert.equal(splashVictim.slowUntil, undefined);
assert.throws(() => command(venom, rats, {
  kind: 'castAbility', ability: 'poison', ids: [casters[1].id], x: victim.x, y: victim.y,
}), /recharge/);
const afterVolley = victim.hp;
const restored = Sim.restore(Sim.serialize(venom));
const restoredVictim = restored.units.find(({ id }) => id === victim.id);
assert.deepEqual(restored.upgrades, venom.upgrades);
assert.equal(restoredVictim.slowUntil, victim.slowUntil);
assert.equal(restoredVictim.poisonUntil, victim.poisonUntil);
assert.deepEqual(restoredVictim.poisonSource, victim.poisonSource);
assert.deepEqual(restored.teamAbilityReadyAt, venom.teamAbilityReadyAt);
for (const team of [rats, cooks]) {
  const snapshot = view(restored, team);
  assert.equal(snapshot.upgrades[1 - team], null);
  const publicVictim = snapshot.units.find(({ id }) => id === victim.id);
  near(publicVictim.poisonUntil, victim.poisonUntil, 1e-9);
  assert.equal(publicVictim.slowUntil, victim.slowUntil);
  assert(!Object.hasOwn(publicVictim, 'poisonSource'));
  const visibleCaster = snapshot.units.find(({ id }) => id === casters[0].id);
  assert.equal(visibleCaster.slowReadyAt, undefined);
  assert.equal(snapshot.teamAbilityReadyAt?.[rats]?.ralentissement, team === rats ? venom.teamAbilityReadyAt[rats].ralentissement : undefined);
  assert.equal(visibleCaster.poisonReadyAt, undefined);
  assert.equal(Object.hasOwn(snapshot, 'teamAbilityReadyAt'), team === rats);
}
advance(restored, 3);
near(afterVolley - restoredVictim.hp, 30, 0.01);
advance(restored, 3);
near(afterVolley - restoredVictim.hp, 60, 0.01);
near(restoredVictim.lastDamageAt, victim.poisonUntil, 0.0001);
assert.equal(restoredVictim.poisonUntil, undefined);
victim.hp = 1;
venom.units = [victim];
const kills = venom.matchCounters[rats].unitsKilled;
advance(venom, 0.2);
assert(victim.hp <= 0);
assert.equal(venom.matchCounters[rats].unitsKilled, kills + 1, 'Le Chaman est crédité même après sa disparition.');

const parallel = arena();
parallel.upgrades[rats] = { ...research.upgrades[rats] };
const shamans = [800, 900, 1000, 1100].map((y) => addUnit(parallel, 'mage', rats, 870, y));
const targets = shamans.map(({ y }) => addUnit(parallel, 'commis', cooks, 950, y));
volley(parallel, shamans, targets, ['ralentissement']);
command(parallel, rats, { kind: 'castAbility', ability: 'poison', ids: shamans.map(unit => unit.id), x: 950, y: 850 });
advance(parallel, 2);
for (const target of targets) {
  assert.equal(target.slowUntil > parallel.time, target === targets[0]);
  assert.equal(target.poisonUntil > parallel.time, target.y <= 900);
}
const freshTarget = addUnit(parallel, 'knight', cooks, 950, 750);
volley(parallel, shamans, [freshTarget]);
assert.equal(freshTarget.slowUntil, undefined);
assert.equal(freshTarget.poisonUntil, undefined);
advance(parallel, SPELLS.ralentissement.cooldown - 2 - 2 * step);
volley(parallel, shamans, [freshTarget], ['ralentissement']);
assert(freshTarget.slowUntil > parallel.time);
assert.equal(freshTarget.poisonUntil, undefined);
const freshSlow = freshTarget.slowUntil;
advance(parallel, SPELLS.poison.cooldown - SPELLS.ralentissement.cooldown - step);
volley(parallel, shamans, [freshTarget], ['poison']);
assert.equal(freshTarget.slowUntil, freshSlow);
advance(parallel, 2);
assert.equal(freshTarget.slowUntil, undefined);
assert(freshTarget.poisonUntil > parallel.time);

const excluded = arena();
excluded.upgrades[rats] = { ...research.upgrades[rats] };
const base = excluded.bases[cooks];
const siegeCaster = addUnit(excluded, 'mage', rats, base.x + 70, base.y);
const baseHp = base.hp;
volley(excluded, [siegeCaster], [base]);
assert(base.hp < baseHp);
assert.equal(base.slowUntil, undefined);
assert.equal(base.poisonUntil, undefined);
assert.equal(siegeCaster.poisonReadyAt, undefined);

const neutralFight = arena();
neutralFight.upgrades[rats] = { ...research.upgrades[rats] };
const neutralCaster = addUnit(neutralFight, 'mage', rats, 870, 850);
const camp = { name: 'test', x: 950, y: 850, respawnAt: null };
const boar = {
  id: 'sanglier-test',
  team: -1,
  type: 'sanglier',
  camp: camp.name,
  x: camp.x,
  y: camp.y,
  hp: 220,
  max: 220,
  cool: 100,
  path: [],
};
neutralFight.camps = [camp];
neutralFight.monsters = [boar];
volley(neutralFight, [neutralCaster], [boar]);
assert(boar.hp < 220);
assert.equal(boar.slowUntil, undefined);
assert.equal(boar.poisonUntil, undefined);
assert.equal(neutralCaster.slowReadyAt, undefined);

const legacy = arena();
delete legacy.upgrades;
const migrated = Sim.restore(Sim.serialize(legacy));
assert.equal(migrated.upgrades[rats].ralentissement, SPELLS.ralentissement.level);
assert.equal(migrated.upgrades[rats].poison ?? 0, 0);

console.log('Sorts du Chaman : recherches partagées, ralentissement, poison, commandes et restauration.');
