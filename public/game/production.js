import { unitLabel } from './selection.js';
import { CendreSim as Sim, canRecruit } from './sim.js';

export function productionModel(state, player) {
  const queue = state.queues[player];
  return ['commis', 'knight', 'archer', 'mage'].map((type) => {
    const stats = Sim.stats(type, player);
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
