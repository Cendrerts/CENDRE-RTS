import { CendreSim as Sim } from './sim.js';
import { BrigadeCuisine } from './cooks-config.js';
import { RatsGout } from './rats-config.js';

const buildingPlurals = [
  {
    garde_manger: 'Garde-manger',
    boucherie: 'Boucheries',
    ecole_brigade: 'Écoles de brigade',
  },
  {
    niche_ordures: 'Niches à Ordures',
    atelier_ferraille: 'Ateliers de Ferraille',
    autel_peste: 'Autels de la Peste',
  },
];

export function unitLabel(type, count, faction = 0) {
  if (type === 'unit') return count === 1 ? 'unité' : 'unités';
  const units = faction === 1 ? RatsGout.unites : BrigadeCuisine.unites;
  const singular = units[type]?.name || Sim.BUILDINGS[faction].find((building) => building.id === type)?.name;
  return count === 1 ? singular : units[type]?.pluriel ?? buildingPlurals[faction][type] ?? singular;
}

// This 2D engine uses world (x,y), equivalent to ground-plane (x,z).
export function cameraBounds(ox, oy, scale, width, height) {
  return {
    minX: -ox / scale,
    maxX: (width - ox) / scale,
    minY: -oy / scale,
    maxY: (height - oy) / scale,
  };
}
export function unitsOfType(units, team, type, bounds) {
  const total = units.filter((u) => u.team === team && u.type === type && u.hp > 0);
  const visible = total.filter(
    (u) => u.x >= bounds.minX && u.x <= bounds.maxX && u.y >= bounds.minY && u.y <= bounds.maxY,
  );
  return { total, visible };
}
export function createFieldDoubleTap() {
  let previous = null;
  return {
    reset() {
      previous = null;
    },
    tap(unitType, screenX, screenY, now) {
      const double = previous?.unitType === unitType &&
        now >= previous.time && now - previous.time < 350 &&
        Math.hypot(screenX - previous.x, screenY - previous.y) < 40;
      previous = double ? null : { unitType, x: screenX, y: screenY, time: now };
      return double ? 'double' : 'single';
    },
  };
}

export function createPortraitTap() {
  let previous = null;
  return {
    reset() {
      previous = null;
    },
    tap(type, now) {
      const double = previous?.type === type && now >= previous.time && now - previous.time < 350;
      previous = double ? null : { type, time: now };
      return double ? 'all' : 'visible';
    },
  };
}

export function unitsInBox(units, team, start, end, adding = false) {
  const inside = units.filter((unit) =>
    unit.team === team && unit.hp > 0 &&
    unit.x >= Math.min(start.x, end.x) && unit.x <= Math.max(start.x, end.x) &&
    unit.y >= Math.min(start.y, end.y) && unit.y <= Math.max(start.y, end.y),
  );
  if (adding) return inside;
  const combat = inside.filter((unit) => unit.type !== 'commis');
  return combat.length ? combat : inside;
}

export function boxSelection(current, units, adding = false) {
  if (!units.length) return current;
  return new Set([...(adding ? current : []), ...units.map((unit) => unit.id)]);
}

export function toggleUnitSelection(current, id) {
  const selection = new Set(current);
  if (!selection.delete(id)) selection.add(id);
  return selection;
}

export function filterSelection(selection, units, type, remove = false) {
  return new Set(units.filter((unit) =>
    selection.has(unit.id) && unit.hp > 0 && (remove ? unit.type !== type : unit.type === type),
  ).map((unit) => unit.id));
}

export function restorePortraitSelection(previous, selection, units, now) {
  if (!previous || now < previous.time || now - previous.time >= 350
    || selection.size !== 1 || !selection.has(previous.id)) return null;
  return filterSelection(previous.origin, units, previous.type);
}

export function armyUnits(units, team) {
  return units.filter((unit) => unit.team === team && unit.hp > 0 && unit.type !== 'commis');
}

export function armyToastText(count) {
  return `${count} ${unitLabel('unit', count)} · Toute l'armée`;
}

export function groupToastText(index, count) {
  return `Groupe ${index + 1} assigné · ${count} ${unitLabel('unit', count)}`;
}

export function buildingsOfType(state, player, type, bounds) {
  const first = Sim.buildingProfile(state, player, type)?.recruits?.[0];
  if (!first) return [];
  return Sim.producers(state, player, first).filter((building) =>
    building.x >= bounds.minX && building.x <= bounds.maxX &&
    building.y >= bounds.minY && building.y <= bounds.maxY,
  );
}

export function selectedProducers(state, player, ids) {
  if (!ids.some(Boolean)) return [];
  const selected = [];
  const add = (recruits) => {
    if (!recruits.length) return;
    for (const producer of Sim.producers(state, player, recruits[0])) {
      if (ids.includes(producer.id)) selected.push({ ...producer, recruits });
    }
  };
  add(Sim.buildingProfile(state, player, 'base').recruits);
  for (const building of Sim.buildingsFor(state, player)) {
    add(Sim.buildingProfile(state, player, building.id).recruits);
  }
  return selected;
}

export function buildingSelectionVisuals(state, player, panelContext) {
  const ids = panelContext.producerIds || [panelContext.producerId ||
    (!panelContext.slotId && panelContext.baseId)].filter(Boolean);
  const buildings = selectedProducers(state, player, ids);
  const rallyLines = [];
  const rallyFlags = [];
  for (const building of buildings) {
    const structure = Sim.rallyBuilding(state, player, building.id);
    const point = Sim.rallyPoint(state, structure?.rally);
    if (!point) continue;
    rallyLines.push({ building, point });
    if (!rallyFlags.some((flag) => flag.x === point.x && flag.y === point.y)) {
      rallyFlags.push(point);
    }
  }
  return { buildings, rallyLines, rallyFlags };
}

export function selectedRecruitCommand(state, player, type, ids) {
  const producers = Sim.producers(state, player, type).filter((producer) => ids.includes(producer.id));
  const producer = Sim.leastLoadedProducer(state, player, producers);
  return { kind: 'recruit', type, producerId: producer?.id || ids[0] };
}

export function selectedRallyCommand(state, player, ids, target) {
  return {
    ...target,
    kind: 'setRally',
    buildingIds: selectedProducers(state, player, ids).map((producer) => producer.id),
  };
}

// Conserver l'ordre de sélection, notamment pour les formations.
export function orderIds(units, player, selected, activeType, requiredType = null) {
  if (!selected.size) return [];
  if (requiredType && activeType && requiredType !== activeType) return [];
  const type = requiredType ?? activeType;
  const eligible = new Set(units.filter((unit) =>
    unit.team === player && unit.hp > 0 && (!type || unit.type === type)
  ).map((unit) => unit.id));
  return [...selected].filter((id) => eligible.has(id));
}
