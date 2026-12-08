import assert from 'node:assert/strict';
import { BrigadeCuisine } from '../public/game/cooks-config.js';
import { RatsGout } from '../public/game/rats-config.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const airType = 'test-air';
const configs = [BrigadeCuisine, RatsGout];
for (const config of configs) {
  config.unites[airType] = { ...config.unites.knight, air: true, hp: 10000, damage: 0, range: 0 };
}

function addUnit(state, type, team, x, y = 530) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, hold: true });
  Sim.visibility(state);
  return unit;
}

function fixture(team = 0) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  const air = addUnit(state, airType, 1 - team, 815);
  return { state, air };
}

function advance(state, ticks) {
  for (let tick = 0; tick < ticks; tick++) {
    Sim.tick(state, 0.05);
  }
}

try {
  {
    const { state, air } = fixture();
    const guard = addUnit(state, 'knight', 0, 790);
    assert.equal(Sim.canHit(state, guard, air), false);
    assert.equal(Sim.canHit(state, guard, state.bases[1]), true);
    assert.equal(Sim.canHit(state, state.bases[0], air), false);
    advance(state, 200);
    assert.equal(guard.autoTargetId, null);
    assert.equal(guard.lastAttackAt, undefined);
    assert.equal(air.hp, air.max);
  }

  for (const team of [0, 1]) {
    const { state, air } = fixture(team);
    const archer = addUnit(state, 'archer', team, 755);
    assert.equal(Sim.canHit(state, archer, air), true);
    advance(state, 1);
    assert.equal(archer.autoTargetId, air.id);
    assert(air.hp < air.max);
  }

  for (const queue of [false, true]) {
    const { state, air } = fixture();
    const guard = addUnit(state, 'knight', 0, 710);
    const archer = addUnit(state, 'archer', 0, 750);
    Sim.order(state, [guard.id, archer.id], air.x, air.y, air, false, queue);
    assert.equal(guard.target, null);
    assert.equal(guard.retreat, true);
    assert.equal(guard.attackDestination, null);
    assert.equal(archer.target, air);
    advance(state, 1);
    assert(Math.hypot(guard.x - 710, guard.y - 530) > 0);
    assert.equal(guard.lastAttackAt, undefined);
    assert.equal(archer.lastAttackTargetId, air.id);
    assert.equal(air.hp, air.max - Sim.stats('archer', 0, state).damage);
  }

  {
    const { state, air } = fixture();
    const guard = addUnit(state, 'knight', 0, 755);
    Sim.order(state, [guard.id], 850, 530, null, false);
    // Une cible automatique déjà mémorisée doit aussi être revalidée.
    guard.autoTargetId = air.id;
    advance(state, 1);
    assert.equal(guard.autoTargetId, null);
    assert.equal(guard.chasing, false);
    assert(guard.x > 755);
  }

  {
    const { state, air } = fixture();
    const mage = addUnit(state, 'mage', 0, 755);
    const ground = addUnit(state, 'knight', 1, 795);
    assert.equal(Sim.canHit(state, mage, ground), true);
    advance(state, 1);
    assert.equal(mage.lastAttackTargetId, ground.id);
    assert(ground.hp < ground.max);
    assert.equal(air.hp, air.max, 'Les dégâts de zone au sol épargnent la cible aérienne.');
  }

  {
    const state = Sim.create();
    state.units = [];
    const monster = state.monsters[0];
    const air = addUnit(state, airType, 0, monster.x, monster.y);
    assert.equal(Sim.canHit(state, monster, air), false);
    monster.targetId = air.id;
    advance(state, 1);
    assert.equal(monster.targetId, null);
    assert.equal(air.hp, air.max);
  }
} finally {
  for (const config of configs) {
    delete config.unites[airType];
  }
}

console.log('Ciblage et dégâts anti-aériens vérifiés pour les deux factions.');
