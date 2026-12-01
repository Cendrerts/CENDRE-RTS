import { command } from '../../lib/match.mjs';
import { CendreSim as Sim } from '../../public/game/sim.js';

// Place the worker beside the target when the test concerns the chantier itself.
export function startNearbyConstruction(state, team, order) {
  const worker = state.units.find((unit) => unit.team === team && unit.type === 'commis' && unit.hp > 0);
  const target = order.kind === 'build'
    ? state.mines[order.index]
    : state.slots[team].find((slot) => order.slotId ? slot.id === order.slotId
      : !slot.occupe && (!order.baseId || slot.baseId === order.baseId));
  if (target) {
    Object.assign(worker, { x: target.x, y: target.y });
    if (order.kind === 'build') Sim.visibility(state);
  }
  command(state, team, { ...order, workerId: worker.id,
    ...(order.kind === 'construct' ? { slotId: order.slotId ?? target?.id } : {}) });
  Sim.tick(state, 0);
}
