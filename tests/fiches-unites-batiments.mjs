import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';
import { buildingCard, unitCard } from '../public/game/fiches.js';
import { costText, dishOptions } from '../public/game/action-cards.js';
import { panelModel } from '../public/game/panel.js';
import { resolveTap } from '../public/game/tap.js';
import { BrigadeCuisine } from '../public/game/cooks-config.js';
import { RatsGout } from '../public/game/rats-config.js';
import { NEUTRAL_STATS, UPGRADES } from '../public/game/equilibrage.js';

for (const factions of [['cuistots', 'rats'], ['rats', 'cuistots']]) {
  const state = Sim.create({ factions });
  for (const team of [0, 1]) {
    const faction = factions[team] === 'rats' ? 1 : 0;
    const config = faction ? RatsGout : BrigadeCuisine;
    const types = Object.keys(config.unites);
    state.rubies[team] = 9999;
    state.bases[team].niveau = 3;
    for (const type of types) {
      const stats = config.unites[type];
      const card = unitCard(state, team, type);
      assert.equal(card.name, stats.name);
      assert.deepEqual(card.cost, { rubies: stats.cost });
      assert.equal(card.hp, stats.hp);
      assert.ok(card.effect);
      const speed = new Intl.NumberFormat('fr', { maximumFractionDigits: 2 }).format(stats.speed);
      assert.ok(card.lines[0].endsWith(`vitesse ${speed}\u00a0px/s`));
      assert.equal(card.lines.includes('Tire sur les unités aériennes'), type === 'archer');
      assert.equal(card.lines.some((line) => line.startsWith('Charognard')), faction === 1 && type !== 'commis');
    }
    assert.deepEqual(Sim.buildingsFor(state, team), Sim.BUILDINGS[faction]);
    for (const building of Sim.BUILDINGS[faction]) {
      assert(Sim.construct(state, team, building.id));
      const slot = state.slots[team].find(({ batiment }) => batiment?.type === building.id);
      state.time = slot.batiment.readyAt;
      const card = buildingCard(state, team, building.id);
      assert.equal(card.name, building.name);
      assert.deepEqual(card.cost, { rubies: building.cost });
      assert.equal(card.hp, slot.batiment.max);
      assert.equal(card.duration, `${building.constructionTime} s de construction`);
      const recruitedTypes = types.filter((type) => Sim.producers(state, team, type).some(({ id }) => id === slot.id));
      if (building.research) {
        assert.equal(building.id, faction ? 'bric_a_brac' : 'coutellerie');
        assert.ok(card.effect);
        assert.deepEqual(card.lines, ['Vision 150 px · tour de niv. 2 requise']);
        assert.deepEqual(recruitedTypes, []);
        assert.equal(card.production, undefined);
        const effects = ['+10 % de dégâts', '+20 % de dégâts', '-10 % de dégâts reçus', '-20 % de dégâts reçus'];
        assert.equal(card.researches.length, 4);
        assert.deepEqual(card.researches, Object.values(UPGRADES).map(({ name, cost, duration }, index) =>
          `${name} · ${costText({ rubies: cost })} · ${duration} s · ${effects[index]}`));
        continue;
      }
      assert.deepEqual(recruitedTypes, [building.unit]);
      const unit = unitCard(state, team, building.unit);
      assert.deepEqual(card.production, [`${unit.name} · ${costText(unit.cost)} · ${Sim.unitPopulation(state, team, building.unit)} pop.`]);
      assert.ok(unit.lines.includes(`${building.name} · tour de niv. ${building.rank - 1} requise`));
    }
    const depot = buildingCard(state, team, 'depot');
    assert.equal(depot.cost.rubies, Sim.RULES.mineCost);
    assert.equal(depot.duration, `${Sim.RULES.depotConstructionTime} s de construction`);
    const base = buildingCard(state, team, 'base');
    assert.equal(base.hp, state.bases[team].max);
    assert.deepEqual(depot.production, base.production.slice(0, 2));
    assert.deepEqual(base.production.slice(2), dishOptions[faction].map(({ name }) => name));
    if (!faction) {
      const kitchen = buildingCard(state, team, 'fieldKitchen');
      assert.equal(kitchen.cost.rubies, Sim.FIELD_KITCHEN_COST);
      assert.deepEqual(kitchen.production, base.production.slice(2));
    }
    state.bases[team].niveau = 1;
    const initialBase = buildingCard(state, team, 'base');
    assert.ok(initialBase.production.some((line) => line.includes(Sim.nextMainLevel(state, team).names[faction])));
    assert.equal(initialBase.production.at(-1), dishOptions[faction][0].name);
  }
}

const state = Sim.create();
for (const [type, stats] of Object.entries(NEUTRAL_STATS)) {
  const card = unitCard(state, -1, type);
  assert.equal(card.name, stats.name);
  assert.equal(card.hp, stats.hp);
  assert.equal(card.cost, null);
  assert.ok(!card.lines.includes('Tire sur les unités aériennes'));
}

state.visible[0].fill(1);
const pantry = state.pantries[0];
assert.deepEqual(resolveTap(state, 0, new Set(), pantry), { kind: 'pantry' });
assert.equal(panelModel(state, 0, new Set(), { pantryTeam: 0 }).art, 'pantry');
const pantryCard = buildingCard(state, 0, 'pantry');
assert.equal(pantryCard.name, 'Garde-manger');
assert.match(pantryCard.production[0], new RegExp(String(Sim.PANTRY_CAPACITY)));

const enemy = state.units.find((unit) => unit.team === 1);
const point = { x: enemy.x, y: enemy.y - 10 };
assert.deepEqual(resolveTap(state, 0, new Set(), point), { kind: 'inspectUnit', id: enemy.id });
const context = { inspectedUnitId: enemy.id };
assert.equal(panelModel(state, 0, new Set(), context).inspectedUnit, enemy);
assert.deepEqual(panelModel(state, 0, new Set(), context).recruits, []);
state.visible[0].fill(0);
assert.equal(panelModel(state, 0, new Set(), context).mode, 'empty');

console.log('PASS : fiches des deux factions, production, anti-aérien et inspection sous le brouillard.');
