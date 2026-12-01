import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';

const teams = [0, 1];
const cooksDishes = ['ragout', 'roti', 'banquet'];
const ratsDishes = ['festin', 'bouillon', 'peste'];

function fresh(factions) {
  const state = Sim.create({ factions });
  state.monsters = [];
  state.camps = [];
  return state;
}

for (const [faction, defaultTeam, building] of [
  ['cuistots', 0, 'garde_manger'],
  ['rats', 1, 'niche_ordures'],
]) {
  const cooks = faction === 'cuistots';
  let state = fresh([faction, faction]);
  for (const team of teams) {
    assert.equal(Sim.factionOf(state, team), faction);
    assert.equal(Sim.populationCap(state, team), cooks ? 30 : 45);
    const worker = state.units.find((unit) => unit.team === team);
    assert.equal(worker.hp, Sim.stats('commis', defaultTeam).hp);
    assert.equal(Math.sign(worker.x - state.bases[team].x), team === 0 ? 1 : -1);
    state.bases[team].niveau = 3;
    state.rubies[team] = 1000;
    assert(Sim.construct(state, team, building, 'main_' + team));
    assert(Sim.recruit(state, 'commis', team));
    assert(Sim.recruit(state, 'hero', team));
  }
  Sim.tick(state, 120);
  for (const team of teams) {
    assert(Sim.recruit(state, 'knight', team));
  }
  Sim.tick(state, 30);

  for (const team of teams) {
    const units = state.units.filter((unit) => unit.team === team);
    assert.equal(units.filter((unit) => unit.type === 'commis').length, 2);
    const soldier = units.find((unit) => unit.type === 'knight');
    const hero = units.find((unit) => unit.type === 'hero');
    assert.equal(soldier.max, Sim.stats('knight', defaultTeam).hp);
    assert.equal(hero.max, Sim.stats('hero', defaultTeam).hp);
    assert.match(Sim.stats('hero', team, state).name, cooks ? /Grand Chef/ : /Roi-Rat/);

    const { x, y } = state.bases[team];
    Object.assign(hero, { x: x + 30, y: y + 30, hold: true });
    Object.assign(soldier, { x: x + 70, y: y + 30, hold: true });
    state.ingredients[team] = { viande: 200, epices: 100, conserves: 100 };
    const corpse = { id: 1000 + team, x: soldier.x + 10, y: soldier.y, expiresAt: state.time + 60 };
    state.corpses.push(corpse);
    state.visible[team].fill(1);

    assert.equal(Sim.fieldKitchen(state, team).ok, cooks);
    assert.equal(Sim.kingFeast(state, team).ok, !cooks);
    if (!cooks) {
      assert.match(Sim.kingFeastBlockReason(state, team), /30 s/);
      Sim.cancelDevour(soldier);
    }
    assert.equal(Sim.devour(state, team, [soldier.id], corpse.id), !cooks);
    Sim.cancelDevour(soldier);
    Sim.setScavenge(state, team, [soldier.id], false);
    assert.equal(Boolean(soldier.scavengeDisabled), !cooks);
    const enemy = state.units.find((unit) => unit.team !== team && unit.type === 'knight');
    const enemyScavengeDisabled = enemy.scavengeDisabled;
    Sim.setScavenge(state, team, [soldier.id, enemy.id], false);
    assert.equal(enemy.scavengeDisabled, enemyScavengeDisabled);
    Sim.setScavenge(state, team, [soldier.id, enemy.id], true);
    assert.equal(soldier.scavengeDisabled, undefined);
    assert.equal(enemy.scavengeDisabled, enemyScavengeDisabled);
    Sim.setScavenge(state, team, [soldier.id], false);

    for (const dish of cooksDishes) {
      assert.equal(Sim.cookDish(state, team, dish, { at: 'campagne' }).ok, cooks);
    }
    for (const dish of ratsDishes) {
      assert.equal(Sim.cookDish(state, team, dish).ok, !cooks);
    }
  }
  assert.deepEqual(Sim.fumets(state).map(({ team }) => team), teams);
  state = Sim.restore(Sim.serialize(state));
  assert.deepEqual(state.factions, [faction, faction]);
  Sim.tick(state, 30);
  for (const team of teams) {
    const units = state.units.filter((unit) => unit.team === team);
    const soldier = units.find((unit) => unit.type === 'knight');
    assert.deepEqual(Sim.activeDishEffects(state, soldier), cooks ? cooksDishes : ratsDishes.slice(1));
    assert.equal(units.filter((unit) => unit.type === 'knight').length, cooks ? 1 : 5);
  }
}

for (const factions of [['cuistots', 'cuistots'], ['rats', 'rats'], ['rats', 'cuistots']]) {
  const state = fresh(factions);
  state.time = state.braisesNextAt;
  Sim.tick(state, 0.1);
  const units = teams.map((team) => {
    Sim.spawn(state, 'knight', team);
    const soldier = state.units.at(-1);
    const { x, y } = state.braises[team];
    Object.assign(soldier, { x, y, hold: true, cool: 2 });
    return soldier;
  });
  Sim.tick(state, 1);
  for (const soldier of units) {
    assert.equal(soldier.hp, soldier.max - (Sim.isCooks(state, soldier.team) ? 0 : 2));
  }
}

const legacy = Sim.create();
delete legacy.factions;
assert.deepEqual(Sim.restore(Sim.serialize(legacy)).factions, ['cuistots', 'rats']);
console.log('PASS : factions miroirs, production, plats, capacités, braises et sauvegardes.');
