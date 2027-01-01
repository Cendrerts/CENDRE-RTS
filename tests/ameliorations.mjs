import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { EMBER_BURN_DAMAGE_PER_SECOND, UPGRADES } from '../public/game/equilibrage.js';
import { command, view } from '../lib/match.mjs';
import { resolveTap } from '../public/game/tap.js';
import { startNearbyConstruction } from './support/construction.mjs';

const near = (value, expected) => assert.ok(
  Math.abs(value - expected) <= expected * 0.01,
  `Dégâts mesurés : ${value}, attendus : ${expected}`,
);

function arena() {
  const state = Sim.create();
  state.monsters = [];
  state.camps = [];
  return state;
}

function finish(state, team, id, seconds) {
  const balance = state.rubies[team];
  command(state, team, { kind: 'research', id });
  assert.deepEqual(state.upgrades[team].recherches, [{ id, producerId: state.slots[team][0].id, readyAt: state.time + seconds, cout: UPGRADES[id].cost }]);
  assert.equal(state.rubies[team], balance - (seconds === 45 ? 150 : 350));
  Sim.tick(state, seconds - 0.01);
  assert.equal(state.upgrades[team].recherches[0]?.id, id);
  Sim.tick(state, 0.01);
  assert.deepEqual(state.upgrades[team].recherches, []);
  const { stat, level } = UPGRADES[id];
  assert.equal(state.upgrades[team][stat], level);
}

function measure(state, team, expected, {
  attackerType = 'knight',
  targetType = 'knight',
  dish,
  incoming = false,
} = {}) {
  const fight = structuredClone(state);
  fight.units = [];
  const from = incoming ? 1 - team : team;
  const to = 1 - from;
  const point = fight.bases[from];
  Sim.spawn(fight, attackerType, from, point);
  Sim.spawn(fight, targetType, to, point);
  const [attacker, target] = fight.units;
  Object.assign(attacker, { x: point.x, y: point.y + 55, cool: 0, hold: true });
  Object.assign(target, { x: point.x + 20, y: attacker.y, hp: 1000, max: 1000, cool: 10, hold: true });
  if (dish === 'banquet') attacker.banquetUntil = fight.time + 10;
  if (dish === 'ragout' || dish === 'gouteur') attacker.ragoutUntil = fight.time + 10;
  if (dish === 'gouteur') {
    Sim.spawn(fight, 'hero', from, point);
    Object.assign(fight.units.at(-1), { x: point.x - 60, y: attacker.y, hold: true, cool: 10 });
  }
  Sim.visibility(fight);
  Sim.order(fight, [attacker.id], target.x, target.y, target);
  Sim.tick(fight, 0.01);
  near(1000 - target.hp, Sim.stats(attackerType, from, fight).damage * expected);
}

function measureBoarHit(state, team, targetType, multiplier) {
  const fight = structuredClone(state);
  fight.units = [];
  Sim.spawn(fight, targetType, team);
  const [defender] = fight.units;
  const camp = { name: 'camp-test', x: defender.x, y: defender.y };
  fight.camps = [camp];
  fight.monsters = [{
    id: 'boar-test', type: 'sanglier', team: -1, x: camp.x + 15, y: camp.y,
    hp: 220, max: 220, camp: camp.name, cool: 0, path: [], returning: false,
  }];
  defender.cool = 10;
  const hp = defender.hp;
  Sim.tick(fight, 0.01);
  near(hp - defender.hp, Sim.stats('sanglier', -1).damage * multiplier);
}

for (const team of [0, 1]) {
  const state = arena();
  const config = Sim.buildingsFor(state, team).find(({ research }) => research);
  const [slot, otherSlot] = state.slots[team];
  const construction = { kind: 'construct', type: config.id, slotId: slot.id };
  assert.equal(config.name, team === 0 ? 'Coutellerie' : 'Bric-à-Brac');
  assert.equal(config.rank, 2);
  state.rubies[team] = 150;
  assert.throws(() => startNearbyConstruction(state, team, construction), /Tour principale de niveau 2/);
  assert.equal(state.rubies[team], 150);
  assert.match(Sim.researchBlockReason(state, team, 'attaque2'), /Bâtiment de recherche terminé/);
  state.bases[team].niveau = 2;
  startNearbyConstruction(state, team, construction);
  assert.equal(state.rubies[team], 0);
  assert.equal(slot.batiment.readyAt, state.time + 30);
  assert.equal(slot.batiment.hp, 600);
  assert.match(Sim.researchBlockReason(state, team, 'attaque1'), /Bâtiment de recherche terminé/);
  assert(Sim.cancelConstruction(state, team, slot.id));
  assert.equal(state.rubies[team], 150);
  startNearbyConstruction(state, team, construction);
  state.rubies[team] = 150;
  startNearbyConstruction(state, team, { ...construction, slotId: otherSlot.id });
  assert.equal(otherSlot.batiment.type, config.id);
  assert.equal(state.rubies[team], 0);
  assert(Sim.cancelConstruction(state, team, otherSlot.id));
  assert.equal(state.rubies[team], 150);
  state.units = [];
  Sim.tick(state, 30);
  const action = resolveTap(state, team, new Set(), slot, 1);
  assert.equal(action.kind, 'production');
  assert.equal(action.id, slot.id);

  // D12 affiche le niveau de tour avant le prérequis de recherche.
  assert.match(Sim.researchBlockReason(state, team, 'attaque2'), /niveau 3/);
  state.bases[team].niveau = 3;
  assert.match(Sim.researchBlockReason(state, team, 'attaque2'), /Attaque 1 requise/);
  assert.match(Sim.researchBlockReason(state, team, 'defense2'), /Défense 1 requise/);
  state.bases[team].niveau = 2;
  state.rubies[team] = 149;
  assert.throws(() => command(state, team, { kind: 'research', id: 'attaque1' }), /150 rubis/);
  assert.equal(state.rubies[team], 149);
  state.rubies[team] = 150;
  command(state, team, { kind: 'research', id: 'attaque1' });
  assert.equal(state.rubies[team], 0);
  assert.throws(() => command(state, team, { kind: 'research', id: 'attaque1' }), /Recherche déjà en cours/);
  assert.throws(() => command(state, team, { kind: 'research', id: 'defense1' }), /150 rubis/);
  command(state, team, { kind: 'cancelResearch', id: 'attaque1' });
  assert.equal(state.rubies[team], 150);
  assert.deepEqual(state.upgrades[team].recherches, []);
  assert.throws(() => command(state, team, { kind: 'cancelResearch' }), /indisponible/);
  assert.equal(state.rubies[team], 150);

  state.rubies[team] = 1000;
  measure(state, team, 1);
  measure(state, team, 1, { incoming: true });
  if (team === 0) measure(state, team, 1.15, { dish: 'ragout' });
  finish(state, team, 'attaque1', 45);
  measure(state, team, 1.10);
  if (team === 0) measure(state, team, 1.265, { dish: 'ragout' });
  assert.match(Sim.researchBlockReason(state, team, 'attaque2'), /niveau 3/);
  finish(state, team, 'defense1', 45);
  measure(state, team, 0.90, { incoming: true });
  measureBoarHit(state, team, 'knight', 0.90);
  state.bases[team].niveau = 3;
  finish(state, team, 'attaque2', 60);
  measure(state, team, 1.20);
  measure(state, team, 1.20, { attackerType: 'hero' });
  measure(state, team, 1, { attackerType: 'commis' });
  if (team === 0) {
    measure(state, team, 1.38, { dish: 'ragout' });
    measure(state, team, 1.50, { dish: 'banquet' });
    measure(state, team, 1.50, { dish: 'gouteur' });
  }
  command(state, team, { kind: 'research', id: 'defense2' });
  assert.equal(state.rubies[team], 0);
  const saved = Sim.restore(Sim.serialize(state));
  assert.deepEqual(saved.upgrades, state.upgrades);
  assert.deepEqual(view(saved, team).upgrades[team], state.upgrades[team]);
  assert.equal(view(saved, 1 - team).upgrades[team], null);
  assert.equal(saved.upgrades[team].recherches[0].readyAt, state.time + 60);
  Sim.tick(saved, 60);
  measure(saved, team, 0.80, { incoming: true });
  measure(saved, team, 0.80, { incoming: true, targetType: 'hero' });
  measure(saved, team, 1, { incoming: true, targetType: 'commis' });

  measureBoarHit(saved, team, 'knight', 0.80);
  measureBoarHit(saved, team, 'commis', 1);

  if (team === 1) {
    Sim.spawn(saved, 'knight', team);
    const defender = saved.units.at(-1);
    saved.time = 240;
    const foyer = saved.braises[0];
    foyer.lit = true;
    saved.braisesNextAt = 300;
    Object.assign(defender, { x: foyer.x, y: foyer.y, hold: true });
    const beforeBurn = defender.hp;
    Sim.tick(saved, 1);
    near(beforeBurn - defender.hp, EMBER_BURN_DAMAGE_PER_SECOND);
  }

  const legacy = structuredClone(state);
  delete legacy.upgrades;
  assert.deepEqual(Sim.restore(Sim.serialize(legacy)).upgrades, Sim.create().upgrades);

  const enemy = 1 - team;
  Sim.spawn(state, 'knight', enemy, slot);
  const attacker = state.units.at(-1);
  Object.assign(attacker, { x: slot.x, y: slot.y + 25, cool: 0 });
  slot.batiment.hp = 1;
  state.visible[enemy].fill(1);
  Sim.order(state, [attacker.id], slot.x, slot.y, slot.batiment);
  Sim.tick(state, 0.01);
  assert.equal(slot.batiment, null);
  assert.deepEqual(state.upgrades[team], { ...Sim.create().upgrades[team], attaque: 2, defense: 1, recherches: [] });
  assert.equal(state.rubies[team], 0);
  measure(state, team, 1.20);
}

console.log('PASS : bâtiments, prérequis, annulation, sauvegardes et dégâts des deux factions.');
