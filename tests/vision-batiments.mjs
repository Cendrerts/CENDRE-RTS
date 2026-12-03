import assert from 'node:assert/strict';
import { CendreSim as Sim } from '../public/game/sim.js';

const position = { x: 2010, y: 1110 };

function scenario(options) {
  const state = Sim.create(options);
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.rubies = [1000, 1000];
  return state;
}

function placeUnit(state, type, team, point) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, point);
  return unit;
}

function checkVision(state, team, source, inside, outside, label) {
  Sim.visibility(state);
  assert(Sim.visibleAt(state, team, source.x + inside, source.y), label + ' : portée intérieure');
  assert(!Sim.visibleAt(state, team, source.x + outside, source.y), label + ' : portée extérieure');
  assert(!Sim.visibleAt(state, 1 - team, source.x, source.y), label + ' : vision réservée au propriétaire');
}

function visibilityOnMain(state, team) {
  const sources = [
    { ...state.bases[team], vision: 180 },
    ...state.mines
      .filter((mine) => mine.owner === team && mine.depot && mine.site.readyAt == null)
      .map((mine) => ({ ...mine.site, vision: 180 })),
    ...state.units
      .filter((unit) => unit.team === team)
      .map((unit) => ({ ...unit, vision: Sim.stats(unit.type, team, state).vision })),
    ...state.mines.filter((mine) => mine.owner === team).map((mine) => ({ ...mine, vision: 105 })),
    ...state.watchtowers.filter((tower) => tower.owner === team).map((tower) => ({ ...tower, vision: Sim.RULES.towerVision })),
    { ...state.pantries[team], vision: 80 },
  ];
  return Uint8Array.from(state.visible[team], (_, index) => {
    const x = (index % Sim.COLS) * Sim.CELL + 10;
    const y = Math.floor(index / Sim.COLS) * Sim.CELL + 10;
    return sources.some((source) => (x - source.x) ** 2 + (y - source.y) ** 2 < source.vision ** 2);
  });
}

const stateWithoutProduction = scenario();
for (const team of [0, 1]) {
  const mineIndex = 4 + team;
  const mine = stateWithoutProduction.mines[mineIndex];
  placeUnit(stateWithoutProduction, 'commis', team, { x: mine.x, y: mine.y });
  assert(Sim.build(stateWithoutProduction, team, mineIndex));
  stateWithoutProduction.watchtowers[team].owner = team;
}
Sim.tick(stateWithoutProduction, Sim.RULES.depotConstructionTime);
Sim.visibility(stateWithoutProduction);
for (const team of [0, 1]) {
  assert(!Sim.isDepotUnderConstruction(stateWithoutProduction.mines[4 + team]));
  assert.deepEqual(stateWithoutProduction.visible[team], visibilityOnMain(stateWithoutProduction, team));
}

for (const team of [0, 1]) {
  for (const pending of [false, true]) {
    const state = scenario();
    const slot = state.slots[team][0];
    Object.assign(slot, position);
    assert(Sim.construct(state, team, Sim.buildingsFor(state, team)[0].id, slot.baseId, slot.id));
    const building = slot.batiment;
    if (!pending) state.time = building.readyAt;
    assert.equal(Sim.isUnderConstruction(state, slot), pending);
    checkVision(state, team, building, 140, 170, 'Production');

    const attacker = placeUnit(state, 'knight', 1 - team, { x: position.x + 20, y: position.y });
    Sim.visibility(state);
    Sim.tick(state, 0.05);
    assert(building.hp < building.max, 'L’ennemi doit frapper le bâtiment isolé');
    assert(Sim.canSee(state, team, attacker));

    // Un coup létal déclenche la vraie destruction entre deux rafraîchissements périodiques.
    Sim.spawn(state, 'knight', team);
    const ally = state.units.at(-1);
    Object.assign(ally, { x: position.x - 140, y: position.y });
    Sim.hold(state, team, [ally.id]);
    Sim.visibility(state);
    building.hp = 1;
    attacker.cool = 0;
    Sim.tick(state, 0.05);
    assert.equal(state.fogClock, 0.1);
    assert(building.hp <= 0);
    assert.equal(slot.batiment, null);
    assert.equal(state.winner, null);
    const x = position.x + 140;
    const y = position.y;
    const cell = Math.floor(y / Sim.CELL) * Sim.COLS + Math.floor(x / Sim.CELL);
    assert(!Sim.visibleAt(state, team, x, y));
    assert(Sim.visibleAt(state, team, position.x - 140, y), 'La vision recouverte par une unité reste visible');
    Sim.tick(state, 0.05);
    assert(!Sim.visibleAt(state, team, x, y));
    assert.equal(state.explored[team][cell], 1);
  }

  for (const pending of [false, true]) {
    const state = scenario();
    const mine = state.mines[4];
    Object.assign(mine, { x: position.x - 180, y: position.y });
    // À 170 et 190 px du dépôt terminé, les abscisses visées sont des centres de cellule.
    Object.assign(mine.site, { x: position.x - (pending ? 0 : 10), y: position.y });
    placeUnit(state, 'commis', team, { x: mine.x, y: mine.y });
    assert(Sim.build(state, team, 4));
    state.units = [];
    if (!pending) Sim.tick(state, Sim.RULES.depotConstructionTime);
    assert.equal(Sim.isDepotUnderConstruction(mine), pending);
    if (pending) {
      checkVision(state, team, mine.site, 120, 150, 'Dépôt en chantier');
    } else {
      checkVision(state, team, mine.site, 170, 190, 'Dépôt terminé');
    }
    assert(Sim.visibleAt(state, team, mine.x - 100, mine.y), 'La mine conserve sa vision');
    if (!pending) {
      const depot = mine.site;
      placeUnit(state, 'knight', 1 - team, { x: depot.x + 20, y: depot.y });
      Sim.visibility(state);
      depot.hp = 1;
      Sim.tick(state, 0.05);
      assert.equal(state.fogClock, 0.05);
      assert.equal(mine.depot, false);
      const x = depot.x + 170;
      const cell = Math.floor(depot.y / Sim.CELL) * Sim.COLS + Math.floor(x / Sim.CELL);
      assert(!Sim.visibleAt(state, team, x, depot.y), 'La destruction efface la vision à 170 px');
      assert.equal(state.explored[team][cell], 1);
    }
  }

  const state = scenario({ factions: ['cuistots', 'cuistots'] });
  placeUnit(state, 'hero', team, position);
  assert(Sim.fieldKitchen(state, team).ok);
  state.units = [];
  checkVision(state, team, state.fieldKitchens[team], -110, -140, 'Cuisine de campagne');
}

console.log('Vision des bâtiments, des chantiers et de leur destruction vérifiée pour les deux équipes.');
