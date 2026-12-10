import { selectedProducers, unitLabel } from './selection.js';
import { CendreSim as Sim } from './sim.js';
import { dishOptions, towerBoostCards } from './action-cards.js';

export function paginateActions(items, capacity = 6) {
  const pages = [];
  for (let index = 0; index < items.length; index += capacity) {
    pages.push(items.slice(index, index + capacity));
  }
  return pages;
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
  if (mine?.owner === player) {
    const count = Sim.mineWorkerCounts(state, player)[mineIndex] ?? 0;
    model.harvesters = `Récolteurs ${count}/${Sim.mineWorkerLimit(state, player)}`;
  }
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
  } else if (slot?.batiment && Sim.buildingsFor(state, player).some(
    (building) => building.research && building.id === slot.batiment.type,
  )) {
    model.mode = 'research';
    model.structure = slot.batiment;
    model.art = slot.batiment.type;
    model.name = unitLabel(model.art, 1, faction);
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
    model.spellResearch = productionSlots.length === producers.length && Sim.isRats(state, player) &&
      productionSlots.every(({ batiment }) => batiment.type === 'autel_peste');
    model.shieldResearch = productionSlots.length === producers.length && Sim.isCooks(state, player) &&
      productionSlots.every(({ batiment }) => batiment.type === 'garde_manger');
    model.recruits = [...new Set(producers.map((producer) => producer.unit))];
    if (model.recruits.includes('commis')) model.recruits.push('hero');
    if (main) {
      model.dishes = dishOptions[faction];
      const boost = state.towerBoost?.[player];
      const card = towerBoostCards[Sim.factionOf(state, player)];
      const readyAt = boost?.readyAt ?? 0;
      const active = Sim.towerBoostActive(state, player);
      const remaining = Math.ceil((active ? boost.until : readyAt) - state.time - 1e-9);
      const caption = active ? 'Actif' : card.shortName;
      model.towerBoost = {
        card,
        readyAt,
        until: boost?.until,
        active,
        label: remaining > 0 ? `${caption} · ${remaining} s` : caption,
        reason: Sim.towerBoostBlockReason(state, player),
      };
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
  } else if (mine?.owner === player) {
    model.mode = 'mine';
    model.name = mine.name;
    model.art = 'mine';
  } else if (units.length) {
    model.mode = 'units';
    model.name = counts.length > 1 ? `${units.length} unités` : unitLabel(counts[0].type, units.length, faction);
    model.type = counts[0].type;
  } else if (context.pantryTeam != null) {
    const pantry = state.pantries?.[context.pantryTeam];
    if (pantry && Sim.visibleAt(state, player, pantry.x, pantry.y)) {
      model.mode = 'pantry';
      model.art = 'pantry';
      model.name = Sim.buildingProfile(state, context.pantryTeam, 'pantry').name;
    }
  } else if (context.inspectedUnitId != null) {
    const inspected = [...state.units, ...(state.monsters || [])].find((unit) =>
      unit.id === context.inspectedUnitId && unit.hp > 0 && Sim.canSee(state, player, unit));
    if (inspected) {
      model.mode = 'inspection';
      model.inspectedUnit = inspected;
      model.name = Sim.stats(inspected.type, inspected.team, state).name;
    }
  }
  return model;
}
