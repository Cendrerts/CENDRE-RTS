import assert from 'node:assert/strict';
import { mesurerDuelComplet } from '../scripts/duel-complet.mjs';
import { command, pack, unpack, view } from '../lib/match.mjs';
import { SPELLS } from '../public/game/equilibrage.js';
import { panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const step = 0.05;

function arena() {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  return state;
}

function unit(state, type, team, x, y = 850) {
  Sim.spawn(state, type, team);
  const added = state.units.at(-1);
  Object.assign(added, { x, y, hold: true, harvest: null, path: [], cool: 100 });
  return added;
}

function advance(state, seconds) {
  for (let tick = 0; tick < Math.round(seconds / step); tick++) Sim.tick(state, step);
}

function near(actual, expected, tolerance = 0.001) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual}, attendu ${expected} ± ${tolerance}`);
}

function volley(state, attacker, target) {
  attacker.target = target;
  attacker.cool = 0;
  Sim.visibility(state);
  advance(state, step);
  attacker.cool = 100;
}

function cast(state, ability, ...units) {
  command(state, 0, { kind: 'unitAbility', ability, ids: units.map(({ id }) => id) });
}

const fight = arena();
const chef = unit(fight, 'mage', 0, 850);
const target = unit(fight, 'knight', 1, 950);
const splash = unit(fight, 'knight', 1, 995);
const outsideSplash = unit(fight, 'commis', 1, 996);
assert.equal(Sim.stats('mage', 0, fight).splash, undefined);
volley(fight, chef, target);
near(target.max - target.hp, 50, 0.5);
assert.equal(splash.hp, splash.max);
assert.equal(outsideSplash.hp, outsideSplash.max);

for (const count of [1, 5]) {
  const state = arena();
  const chefs = Array.from({ length: count }, (_, index) => unit(state, 'mage', 0, 850 - index * 30));
  const allies = [0, 36, 72, 108, 150].map((offset) => unit(state, 'knight', 0, 850 + offset));
  const capped = unit(state, 'knight', 0, 910, 790);
  const outside = unit(state, 'knight', 0, 1001);
  const enemy = unit(state, 'knight', 1, 850, 935);
  const base = state.bases[0];
  Object.assign(base, { x: 845, y: 950, hp: base.max - 95 });
  const neutral = { id: 'neutral', team: -1, type: 'sanglier', x: 800, y: 915, hp: 130, max: 220 };
  state.monsters.push(neutral);
  for (const ally of [...allies, ...chefs, outside, enemy]) ally.hp -= 100;
  capped.hp -= 10;
  cast(state, 'groupHeal', ...chefs);
  assert.equal(neutral.healUntil, undefined);
  state.monsters = [];
  assert.throws(() => cast(state, 'groupHeal', ...chefs), /Soin de groupe dans 20 s/);
  assert.equal(Sim.unitAbility(state, 0, 'groupHeal', [chefs[0].id], { preview: true }).remaining, 20);
  advance(state, 1);
  near(chefs[0].max - chefs[0].hp, 80);
  const saved = Sim.restore(Sim.serialize(state));
  assert.equal(saved.units.find(({ id }) => id === allies[0].id).healRate, 20);
  for (const caster of chefs) caster.hp = 0;
  advance(state, 3);
  for (const ally of allies) near(ally.max - ally.hp, 20, 1);
  near(outside.max - outside.hp, 100);
  near(enemy.max - enemy.hp, 100);
  assert.equal(base.hp, base.max - 95);
  assert.equal(capped.hp, capped.max);
  advance(saved, 3);
  near(saved.units.find(({ id }) => id === allies[0].id).hp, allies[0].hp);
  advance(saved, 15.95);
  const savedChefs = saved.units.filter(({ type, team }) => type === 'mage' && team === 0);
  assert.throws(() => cast(saved, 'groupHeal', ...savedChefs), /Soin de groupe dans 1 s/);
  advance(saved, step);
  cast(saved, 'groupHeal', ...savedChefs);
}

const staggered = arena();
const firstChef = unit(staggered, 'mage', 0, 850);
const secondChef = unit(staggered, 'mage', 0, 880);
const patient = unit(staggered, 'knight', 0, 920);
patient.hp -= 130;
cast(staggered, 'groupHeal', firstChef);
advance(staggered, 1);
cast(staggered, 'groupHeal', firstChef, secondChef);
near(firstChef.groupHealReadyAt, 20);
near(secondChef.groupHealReadyAt, 21);
advance(staggered, 3);
near(patient.max - patient.hp, 50);
advance(staggered, 1);
near(patient.max - patient.hp, 30);

const state = arena();
const buy = () => command(state, 0, { kind: 'research', id: 'bouclier' });
const guards = Array.from({ length: 6 }, (_, index) => unit(state, 'knight', 0, 950, 850 + index * 34));
assert.throws(() => cast(state, 'shield', ...guards), /Recherche Bouclier requise/);
assert.throws(buy, /Garde-manger/);
assert.throws(() => command(state, 1, { kind: 'research', id: 'bouclier' }), /Garde-manger/);
state.bases[0].niveau = 2;
state.rubies[0] = 1000;
const [pantry, workshop] = state.slots[0];
assert(Sim.construct(state, 0, 'garde_manger', pantry.baseId, pantry.id));
assert(Sim.construct(state, 0, 'coutellerie', workshop.baseId, workshop.id));
assert.throws(buy, /Garde-manger/);
advance(state, 30);
assert.equal(panelModel(state, 0, new Set(), { producerId: pantry.id }).shieldResearch, true);
state.bases[0].niveau = 1;
state.rubies[0] = 0;
assert.throws(buy, /niveau 2/);
state.bases[0].niveau = 2;
state.rubies[0] = 150;
command(state, 0, { kind: 'research', id: 'attaque1' });
assert.throws(buy, /200 rubis/);
command(state, 0, { kind: 'cancelResearch', id: 'attaque1' });
assert.throws(buy, /200 rubis/);
state.rubies[0] = 200;
buy();
assert.throws(buy, /Recherche déjà en cours/);
assert.equal(state.rubies[0], 0);
assert.deepEqual(unpack(pack(state)).upgrades, state.upgrades);
advance(state, 39.95);
assert.throws(() => cast(state, 'shield', ...guards), /Recherche Bouclier requise/);
advance(state, step);

const enemy = unit(state, 'archer', 1, 870);
const guard = guards[0];
cast(state, 'shield', ...guards);
for (const unit of guards) near(unit.shieldUntil - state.time, 5);
assert.throws(() => cast(state, 'shield', ...guards), /Bouclier dans 25 s/);
assert.throws(() => command(state, 1, { kind: 'unitAbility', ability: 'shield', ids: [guard.id] }), /Cuistots/);
Sim.visibility(state);
const own = view(state, 0);
const opposing = view(state, 1);
assert.equal(own.upgrades[0].bouclier, 1);
assert.equal(opposing.upgrades[0], null);
const enemyGuard = opposing.units.find(({ id }) => id === guard.id);
near(enemyGuard.shieldUntil, guard.shieldUntil);
assert.equal(enemyGuard.shieldReadyAt, undefined);
const saved = unpack(pack(state));
near(saved.units.find(({ id }) => id === guard.id).shieldReadyAt, guard.shieldReadyAt);

const archer = Sim.stats('archer', 1, state);
const directDamage = archer.damage * archer.bonusLourd;
let before = guard.hp;
volley(state, enemy, guard);
near(before - guard.hp, directDamage * 0.40);
state.upgrades[0].defense = 2;
before = guard.hp;
volley(state, enemy, guard);
near(before - guard.hp, directDamage * 0.32);
state.upgrades[0].defense = 0;
const shaman = unit(state, 'mage', 1, 870, 870);
state.upgrades[1].poison = 1;
volley(state, shaman, guard);
command(state, 1, { kind: 'castAbility', ability: 'poison', ids: [shaman.id], x: guard.x, y: guard.y });
advance(state, 2);
before = guard.hp;
advance(state, 1);
near(before - guard.hp, SPELLS.poison.damagePerSecond);
delete guard.poisonUntil;
delete guard.poisonSource;
advance(state, 1.75);
before = guard.hp;
volley(state, enemy, guard);
near(before - guard.hp, directDamage * 0.40);
before = guard.hp;
volley(state, enemy, guard);
near(before - guard.hp, directDamage);
advance(state, 19.95);
assert.throws(() => cast(state, 'shield', ...guards), /Bouclier dans 1 s/);
advance(state, step);
cast(state, 'shield', ...guards);
for (const unit of guards) near(unit.shieldUntil - state.time, 5);

// Les Cuistots sont immunisés aux braises. Comparer deux cibles vulnérables
// pour vérifier que le multiplicateur du Bouclier ne touche pas la brûlure.
const fire = arena();
fire.time = 240;
const protectedRat = unit(fire, 'knight', 1, 930);
const unprotectedRat = unit(fire, 'knight', 1, 970);
protectedRat.shieldUntil = fire.time + 5;
advance(fire, 1);
near(unprotectedRat.max - unprotectedRat.hp, 4);
near(protectedRat.max - protectedRat.hp, 4);

const legacy = arena();
delete legacy.upgrades;
const oldGuard = unit(legacy, 'knight', 0, 950);
assert.throws(() => cast(unpack(pack(legacy)), 'shield', oldGuard), /Recherche Bouclier requise/);
console.log('Soin de groupe et Bouclier : dégâts, groupe, recharge, recherche, restauration et visibilité.');

let chefId;
let guardId;
let researchStarted = false;
let researchAcquired = false;
const witnessed = [new Set(), new Set()];
const duel = await mesurerDuelComplet(3, {
  pointDeCombat: { x: 1900, y: 1000 },
  scenario: {
    preparer(initial) {
      initial.monsters = [];
      initial.camps = [];
      initial.bases[0].niveau = 2;
      initial.rubies[0] = 500;
      const slot = initial.slots[0][0];
      assert(Sim.construct(initial, 0, 'garde_manger', slot.baseId, slot.id));
      delete slot.batiment.readyAt;
      const chef = unit(initial, 'mage', 0, 850, 850);
      chef.cool = 1000;
      chefId = chef.id;
      const guard = unit(initial, 'knight', 0, 850, 890);
      guard.cool = 1000;
      guardId = guard.id;
      unit(initial, 'archer', 1, 955, 870).cool = 1000;
      Sim.visibility(initial);
    },
    ordre(_snapshot, team, instant) {
      if (team !== 0) return null;
      if (instant === 5000) return { kind: 'research', id: 'bouclier' };
      if (instant === 10000) return { kind: 'unitAbility', ability: 'groupHeal', ids: [chefId] };
      if (instant === 50000) return { kind: 'unitAbility', ability: 'shield', ids: [guardId] };
      return null;
    },
    observer({ state: snapshot, team }) {
      if (team === 0) {
        researchStarted ||= snapshot.upgrades[0].recherches.some(({ id }) => id === 'bouclier');
        researchAcquired ||= snapshot.upgrades[0].bouclier === 1;
      } else {
        assert.equal(snapshot.upgrades[0], null);
      }
      for (const unit of snapshot.units) {
        if (unit.id === guardId && unit.shieldUntil > snapshot.time) witnessed[team].add('bouclier');
        if (unit.id === chefId && unit.healUntil > snapshot.time) witnessed[team].add('soin');
        if (team === 1 && unit.team === 0) {
          assert.equal(unit.shieldReadyAt, undefined);
          assert.equal(unit.groupHealReadyAt, undefined);
        }
      }
    },
  },
});
assert.equal(duel.resume.secondesJeu, 180);
assert.ok(researchStarted && researchAcquired);
for (const client of duel.resume.clients) {
  assert.deepEqual(witnessed[client.equipe], new Set(['bouclier', 'soin']));
  assert.equal(client.ecarts, 0, JSON.stringify(client.premierEcart));
}
console.log('Duel de trois minutes : aucun écart client/serveur, recherche privée et effets visibles des deux équipes.');
