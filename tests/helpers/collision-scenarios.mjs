export const rendezvous = { x: 430, y: 1870 };
export const arena = { x: 2010, y: 1110 };
export const mixedTypes = ['commis', 'archer', 'mage', 'knight', 'hero'];

export function battlefield(Sim) {
  const state = Sim.create();
  state.units = [];
  state.camps = [];
  state.monsters = [];
  return state;
}

export function spawn(Sim, state, type, team, x, y) {
  Sim.spawn(state, type, team);
  const unit = state.units.at(-1);
  Object.assign(unit, { x, y, harvest: null, path: [] });
  return unit;
}

export function arrivals(Sim) {
  const state = battlefield(Sim);
  const { x, y } = rendezvous;
  // Les cinq types arrivent de tous les côtés au même point exact.
  for (let index = 0; index < 30; index++) {
    const angle = index * 2 * Math.PI / 30;
    const unit = spawn(Sim, state, mixedTypes[index % mixedTypes.length], 0,
      x + 155 * Math.cos(angle), y + 155 * Math.sin(angle));
    Sim.order(state, [unit.id], x, y);
  }
  return state;
}

export function melee(Sim) {
  const state = battlefield(Sim);
  const { x, y } = arena;
  const target = spawn(Sim, state, 'commis', 1, x, y);
  // La cible reste immobile pendant que les huit Garde-Manger prennent position.
  target.retreat = true;
  const attackers = [];
  for (let index = 0; index < 8; index++) {
    const angle = index * 2 * Math.PI / 8;
    attackers.push(spawn(Sim, state, 'knight', 0, x + 66 * Math.cos(angle), y + 66 * Math.sin(angle)));
  }
  Sim.visibility(state);
  Sim.order(state, attackers.map(({ id }) => id), x, y, target);
  return { state, target, attackers };
}
