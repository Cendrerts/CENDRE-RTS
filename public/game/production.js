import { unitLabel } from './selection.js';
import { CendreSim as Sim, canRecruit } from './sim.js';

export function productionModel(state, player) {
  const queue = state.queues[player];
  const units = Sim.unitsFor(state, player);
  return Object.keys(units).filter((type) => type !== 'hero').map((type) => {
    const stats = units[type];
    const queued = queue.filter((job) => job.type === type).length;
    return {
      type,
      name: unitLabel(type, 1, Sim.factionIndex(state, player)),
      cost: stats.cost,
      queued,
      disabled: !canRecruit(state, player, type),
    };
  });
}
