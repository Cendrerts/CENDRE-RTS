// The same sustained 30 vs 30 combat is used in Node and Chromium.
export function combatScenario(sim) {
  const state = sim.create();
  state.units = [];
  for (let team = 0; team < 2; team++) {
    for (let index = 0; index < 30; index++) {
      sim.spawn(state, index % 2 ? 'archer' : 'knight', team);
      const unit = state.units.at(-1);
      unit.x = sim.W / 2 - 54 + team * 60 + (index % 5) * 4;
      unit.y = sim.H / 2 - 15 + Math.floor(index / 5) * 3;
      unit.hp = 1e9;
      unit.max = 1e9;
      unit.path = [];
      unit.harvest = null;
      unit.hold = true;
    }
  }
  sim.visibility(state);
  return state;
}

// Sustained combat, centered on the enlarged map, within a landscape phone view.
// 45 rats + 30 cooks + 8 workers per team = 91 units.
export function hordeScenario(sim) {
  const state = sim.create();
  state.units = [];
  const combatTypes = ['knight', 'archer', 'mage'];
  const rows = 7;
  const columnSpacing = 42;
  const rowSpacing = 27;
  const workerCount = 8;
  for (let team = 0; team < 2; team++) {
    const combatCount = team === 1 ? 45 : 30;
    const unitCount = combatCount + workerCount;
    const columns = Math.ceil(unitCount / rows);
    for (let index = 0; index < unitCount; index++) {
      const type = index < combatCount ? combatTypes[index % combatTypes.length] : 'commis';
      sim.spawn(state, type, team);
      const unit = state.units.at(-1);
      // Stagger the two grids so the armies start in contact with room to separate.
      const column = Math.floor(index / rows) - (columns - 1) / 2;
      const row = index % rows - (rows - 1) / 2;
      const teamOffset = (team - 0.5) / 2;
      unit.x = sim.W / 2 + (column + teamOffset) * columnSpacing;
      unit.y = sim.H / 2 + (row + teamOffset) * rowSpacing;
      // Keep the full workload alive throughout warmup and measurement.
      unit.hp = 1e9;
      unit.max = 1e9;
      unit.path = [];
      unit.harvest = null;
      unit.hold = true;
    }
  }
  sim.visibility(state);
  return state;
}

// Sustain all late-game effects inside the combat camera for the 20-second run.
export function loadedScenario(sim) {
  const state = hordeScenario(sim);
  for (let team = 0; team < 2; team++) {
    sim.spawn(state, 'hero', team);
    const hero = state.units.at(-1);
    hero.x = sim.W / 2 - 20 + team * 40;
    hero.y = sim.H / 2 + 35;
    hero.hp = 1e9;
    hero.max = 1e9;
    hero.path = [];
    hero.harvest = null;
    hero.hold = true;
  }
  for (let index = 0; index < 12; index++) {
    state.corpses.push({
      id: ++state.id,
      x: sim.W / 2 - 90 + (index % 6) * 36,
      y: sim.H / 2 - 50 + Math.floor(index / 6) * 100,
      type: index % 2 ? 'archer' : 'knight',
      team: index % 2,
      expiresAt: state.time + 30,
    });
  }
  state.monsters = state.monsters.slice(0, 4);
  for (const [index, monster] of state.monsters.entries()) {
    monster.x = sim.W / 2 - 60 + index * 40;
    monster.y = sim.H / 2 + 60;
    monster.hp = 1e9;
    monster.max = 1e9;
    const camp = state.camps.find((camp) => camp.name === monster.camp);
    camp.x = sim.W / 2;
    camp.y = sim.H / 2 + 60;
  }
  for (const [index, foyer] of state.braises.entries()) {
    foyer.x = sim.W / 2 - 65 + index * 130;
    foyer.y = sim.H / 2;
    foyer.lit = true;
  }
  for (const [index, tower] of state.watchtowers.entries()) {
    tower.x = sim.W / 2 - 180 + index * 360;
    tower.y = sim.H / 2 - 70;
    tower.owner = index;
  }
  for (let team = 0; team < 2; team++) {
    const x = sim.W / 2 + (team === 0 ? -150 : 150);
    const y = sim.H / 2 + 80;
    Object.assign(state.bases[team], { x, y });
    Object.assign(state.pantries[team], { x, y: y - 95 });
    const definitions = sim.BUILDINGS[team];
    for (const [index, definition] of definitions.entries()) {
      const slot = state.slots[team][index];
      Object.assign(slot, { x: x + (index - 1) * 58, y: y + 66, occupe: true });
      slot.batiment = { type: definition.id, team, x: slot.x, y: slot.y, hp: 600, max: 600 };
    }
  }
  state.ragout.expiresAt = state.time + 45;
  for (const unit of state.units) {
    if (unit.team === 0 && unit.type !== 'commis') {
      unit.ragoutUntil = state.ragout.expiresAt;
    }
  }
  sim.visibility(state);
  return state;
}
