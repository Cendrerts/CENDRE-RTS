import { selectedProducers, unitLabel } from './selection.js';
import { CendreSim as Sim } from './sim.js';
import { dishOptions } from './action-cards.js';

export function paginateActions(items, capacity = 6) {
  const pages = [];
  for (let index = 0; index < items.length; index += capacity) {
    pages.push(items.slice(index, index + capacity));
  }
  return pages;
}

export function depotOptions(state, player) {
  return state.mines.flatMap((mine, index) => {
    if (index < 2) return [];
    const cell = Math.floor(mine.y / Sim.CELL) * Sim.COLS + Math.floor(mine.x / Sim.CELL);
    if (!Sim.visibleAt(state, player, mine.x, mine.y) && !state.explored[player]?.[cell]) return [];
    if (mine.depot && mine.owner != null) return [];
    const nearby = state.units.filter((unit) => Math.hypot(unit.x - mine.x, unit.y - mine.y) < 95);
    const cost = Sim.RULES.mineCost;
    let reason = null;
    if (state.winner !== null) reason = 'La partie est terminée.';
    else if (state.rubies[player] < cost) reason = `${cost} rubis nécessaires.`;
    else if (!nearby.some((unit) => unit.team === player)) reason = 'Approchez une unité de la mine.';
    else if (nearby.some((unit) => unit.team !== player)) reason = 'Mine contestée.';
    return [{ index, name: mine.name, cost, reason }];
  });
}

export function panelModel(state, player, selection, context = {}) {
  const faction = Sim.factionIndex(state, player);
  const units = state.units.filter((unit) => unit.team === player && unit.hp > 0 && selection.has(unit.id));
  const baseId = context.baseId || context.producerId || context.producerIds?.[0];
  const producerIds = context.producerIds || [baseId];
  const slots = state.slots[player];
  const slot = slots.find((item) => item.id === (context.slotId || baseId));
  const mineIndex = context.mine ?? (baseId?.startsWith('mine_') ? Number(baseId.slice(5)) : null);
  const mine = state.mines[mineIndex];
  const depot = mine?.depot && mine.owner === player ? mine.site : null;
  const main = !context.slotId && baseId === 'main_' + player && state.bases[player].hp > 0;
  const counts = [...new Set(units.map((unit) => unit.type))].map((type) => ({
    type,
    count: units.filter((unit) => unit.type === type).length,
  }));
  counts.sort((first, second) => second.count - first.count);
  const kitchen = state.fieldKitchens?.[player];
  const producers = context.slotId ? [] : selectedProducers(state, player, producerIds);
  const queue = state.queues[player].filter((job) => producers.some((producer) => producer.id === job.producerId));
  const model = { mode: 'empty', units, counts, producers, queue, recruits: [], dishes: [] };
  if (Sim.isUnderConstruction(state, slot) || (depot && Sim.isDepotUnderConstruction(mine))) {
    model.mode = 'construction';
    model.slotId = depot ? 'mine_' + mineIndex : slot.id;
    model.art = depot ? 'depot' : slot.batiment.type;
    model.structure = depot || slot.batiment;
    model.name = depot ? `Dépôt · ${mine.name}` : unitLabel(model.art, 1, faction);
  } else if (kitchen && kitchen.structureId === context.fieldKitchenId) {
    model.mode = 'fieldKitchen';
    model.structure = kitchen;
    model.art = 'fieldKitchen';
    model.name = 'Cuisine de campagne';
    model.dishes = dishOptions[faction];
  } else if (producers.length) {
    model.mode = 'producer';
    const productionSlots = slots.filter((item) => producers.some((producer) => producer.id === item.id));
    model.structure = main ? state.bases[player] : depot;
    if (productionSlots.length) {
      model.structure = productionSlots.reduce((total, { batiment }) => ({
        hp: total.hp + batiment.hp,
        max: total.max + batiment.max,
      }), { hp: 0, max: 0 });
    }
    model.art = main ? 'base' : depot ? 'depot' : productionSlots[0]?.batiment.type;
    model.name = producers.length > 1 && model.art
      ? `${producers.length} ${unitLabel(model.art, producers.length, faction)}` : producers[0].name;
    model.recruits = [...new Set(producers.map((producer) => producer.unit))];
    if (model.recruits.includes('commis')) model.recruits.push('hero');
    if (main) {
      model.dishes = dishOptions[faction];
      const next = Sim.nextMainLevel(state, player);
      if (next) {
        model.upgrade = {
          name: next.names[faction],
          cost: next.cost,
          duration: next.constructionTime,
          rank: (state.bases[player].niveau ?? 1) + 2,
          readyAt: state.bases[player].readyAt,
          reason: Sim.upgradeMainBlockReason(state, player),
        };
      }
    }
  } else if (units.length) {
    model.mode = 'units';
    model.name = counts.length > 1 ? `${units.length} unités` : unitLabel(counts[0].type, units.length, faction);
    model.type = counts[0].type;
  }
  return model;
}
