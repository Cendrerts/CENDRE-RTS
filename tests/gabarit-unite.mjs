import assert from 'node:assert/strict';
import { command, view } from '../lib/match.mjs';
import { BrigadeCuisine } from '../public/game/cooks-config.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { panelModel } from '../public/game/panel.js';
import { selectedRecruitCommand } from '../public/game/selection.js';
import { unitAppearance } from '../public/game/render-cache.js';
import { unitCard } from '../public/game/fiches.js';

const type = 'eclaireur_test';
const building = Sim.BUILDINGS[0].find((item) => item.id === 'garde_manger');
const scout = {
  id: type,
  name: 'Éclaireur',
  tier: 2,
  batiment: building.id,
  hp: 80,
  speed: 140,
  cost: 50,
  production: 1,
  damage: 7,
  rate: 1,
  range: 32,
  vision: 155,
};
BrigadeCuisine.unites[type] = scout;
try {
  let state = Sim.create();
  state.rubies[0] = 150;
  Sim.construct(state, 0, building.id);
  const slot = state.slots[0][0];
  const producerId = slot.id;
  assert.equal(Sim.recruitBlockReason(state, 0, type, producerId), 'construction');
  state.time = slot.batiment.readyAt;
  const panel = () => panelModel(state, 0, new Set(), { producerId });
  assert.deepEqual(panel().recruits, ['knight', type]);
  assert.equal(panel().producers.length, 1);
  assert.equal(Sim.canRecruit(state, 1, type), false);
  assert.deepEqual(unitAppearance(type, scout), { sprite: 'knight', taille: 46 });
  assert.match(JSON.stringify(unitCard(state, 0, type)), /Garde-manger/);
  const order = selectedRecruitCommand(state, 0, type, [producerId]);
  command(state, 0, order);
  assert.equal(state.rubies[0], 0);
  assert.equal(Sim.recruitBlockReason(state, 0, type, producerId), 'rubies');
  for (let tick = 0; tick < 20; tick++) Sim.tick(state, 0.05);
  const recruited = state.units.find((unit) => unit.type === type);
  assert.equal(recruited.hp, 80);
  state = Sim.restore(Sim.serialize(state));
  const unit = state.units.find((item) => item.id === recruited.id);
  assert.deepEqual(unit, recruited);
  assert.equal(view(state, 0).units.find((item) => item.id === unit.id).type, type);

  const startX = unit.x;
  Sim.order(state, [unit.id], startX + 160, unit.y);
  for (let tick = 0; tick < 10; tick++) Sim.tick(state, 0.05);
  assert.ok(unit.x > startX + 50);
  Sim.spawn(state, 'knight', 1);
  const enemy = state.units.at(-1);
  Object.assign(enemy, { x: unit.x + 28, y: unit.y });
  Sim.order(state, [unit.id], enemy.x, enemy.y, enemy);
  Sim.order(state, [enemy.id], unit.x, unit.y, unit);
  for (let tick = 0; tick < 300 && unit.hp > 0; tick++) Sim.tick(state, 0.05);
  assert.ok(enemy.hp < enemy.max);
  assert.ok(unit.hp <= 0);
  assert.ok(state.corpses.some((corpse) => corpse.id === unit.id && corpse.type === type));

  function spacing(hold) {
    const arena = Sim.create();
    arena.units = [];
    for (const x of [850, 870]) {
      Sim.spawn(arena, type, 0);
      Object.assign(arena.units.at(-1), { x, y: 1750, hold });
    }
    for (let tick = 0; tick < 40; tick++) Sim.tick(arena, 0.05);
    return arena.units[1].x - arena.units[0].x;
  }
  assert.equal(Math.round(spacing(false)), 32);
  assert.equal(Math.round(spacing(true)), 26);
  scout.rayonRepos = 25;
  scout.rayonMouvement = 19;
  assert.equal(Math.round(spacing(false)), 50);
  assert.equal(Math.round(spacing(true)), 38);

  delete scout.batiment;
  assert.equal(Sim.unitBuilding(state, 0, type), building);
  building.units = [type, 'knight'];
  assert.deepEqual(panel().recruits, building.units);
  assert.deepEqual(unitAppearance(type, { ...scout, sprite: 'mage', taille: 60 }),
    { sprite: 'mage', taille: 60 });
} finally {
  delete building.units;
  delete BrigadeCuisine.unites[type];
}
console.log('Gabarit d’unité : recrutement, déplacement, combat, cadavre, sauvegarde et vue réseau.');
