import { CendreSim as Sim } from './sim.js';
import { buildingSpriteBounds } from './building-sprites.js';

export function neutralInfoText(monster) {
  const { name } = Sim.stats(monster.type, monster.team);
  const { viande, epices, conserves } = Sim.neutralReward(monster.type);
  const ingredients = [];
  if (viande) ingredients.push(`+${viande} Viande`);
  if (epices) ingredients.push(`+${epices} Épices`);
  if (conserves) ingredients.push(`+${conserves} Conserves`);
  return `${name} · ${Math.round(monster.hp)}/${monster.max} PV · ${ingredients.join(', ')}`;
}

// Include the ownership mark in the painted building's touch target.
function buildingHitbox(target, type, scale, faction = target.team) {
  const bounds = buildingSpriteBounds(target, type, faction);
  bounds.height += 10;
  if (type === 'base') {
    // Keep the tower's established upper touch area, including room for its bar.
    const top = Math.min(bounds.y, target.y - 117);
    bounds.height += bounds.y - top;
    bounds.y = top;
  }
  const minimum = 44 / scale;
  bounds.x -= Math.max(0, minimum - bounds.width) / 2;
  bounds.y -= Math.max(0, minimum - bounds.height) / 2;
  bounds.width = Math.max(bounds.width, minimum);
  bounds.height = Math.max(bounds.height, minimum);
  return bounds;
}

export function constructionBarBounds(slot, scale, type = slot.batiment?.type, faction = slot.team) {
  const { y } = buildingSpriteBounds(slot, type, faction);
  return { x: slot.x - 24 / scale, y: y - 13 / scale, width: 48 / scale, height: 9 / scale };
}

// Bounds match the sprite dimensions in drawCook and the crystals in drawMine.
export function unitHitbox(unit) {
  if (unit.type === 'goinfre') return { x: unit.x - 40, y: unit.y - 53, width: 81, height: 62 };
  if (unit.type === 'lezard') return { x: unit.x - 29, y: unit.y - 23, width: 58, height: 29 };
  const size = unit.type === 'commis' ? 34 : unit.type === 'archer' ? 52 : unit.type === 'mage' ? 49 : 46;
  return { x: unit.x - size / 2, y: unit.y - size + 5, width: size, height: size * 1.125 };
}

export function mineHitbox(mine) {
  const size = mine.boost ? 2.8 : 2;
  return { x: mine.x - 6.5 * size, y: mine.y - 15 * size, width: 13 * size, height: 17 * size };
}

// Resolves input intent only; commands and UI effects remain with the caller.
export function resolveTap(state, player, selection, point, scale = 1, onTarget = null, { rally = false } = {}) {
  const selected = state.units.filter(
    (unit) => unit.team === player && unit.hp > 0 && selection.has(unit.id),
  );
  const workers = selected.filter((unit) => unit.type === 'commis');
  const combat = selected.some((unit) => unit.type !== 'commis');
  const ratMilitary = Sim.isRats(state, player) && combat;
  const candidates = [];
  const priorities = workers.length || rally
    ? ['mine', 'unit', 'enemy', 'building', 'slot']
    : combat ? ['enemy', 'unit', 'building', 'mine', 'slot'] : ['unit', 'enemy', 'building', 'slot', 'mine'];
  if (ratMilitary) priorities.splice(priorities.indexOf('enemy') + 1, 0, 'corpse');
  priorities.splice(priorities.indexOf('building') + 1, 0, 'fieldKitchen');
  priorities.push('pantry');
  const kitchens = (state.fieldKitchens || []).filter((kitchen) => kitchen && Sim.canSee(state, player, kitchen));
  const pantry = state.pantries?.[1 - player];
  let pantryHit = false;
  if (pantry && Sim.visibleAt(state, player, pantry.x, pantry.y)) {
    const action = selected.length
      ? { kind: 'attackMove', x: pantry.x, y: pantry.y }
      : { kind: 'enemyPantry' };
    const bounds = buildingHitbox(pantry, 'pantry', scale);
    add(pantry, 'pantry', 22, action, bounds);
    pantryHit = candidates.length > 0;
  }
  const ownPantry = state.pantries?.[player];
  if (!selected.length && ownPantry && Sim.visibleAt(state, player, ownPantry.x, ownPantry.y)) {
    add(ownPantry, 'pantry', 22, { kind: 'pantry' }, buildingHitbox(ownPantry, 'pantry', scale));
  }
  const pantryCandidates = candidates.length;
  for (const kitchen of kitchens) {
    const bounds = buildingHitbox(kitchen, 'fieldKitchen', scale);
    const action = kitchen.team === player
      ? { kind: 'fieldKitchen', id: kitchen.structureId }
      : selected.length ? { kind: 'attack', target: kitchen } : { kind: 'none' };
    add(kitchen, 'fieldKitchen', 22, action, bounds);
  }
  const kitchenHit = candidates.length > pantryCandidates;
  const ownKitchen = candidates.find((candidate) =>
    candidate.action.kind === 'fieldKitchen' && candidate.distance <= 22);
  function add(target, category, radius, action, bounds = null, sprite = false) {
    const center = sprite
      ? { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
      : target;
    let distance = Math.hypot(point.x - center.x, point.y - center.y) * scale;
    if (sprite && action.kind === 'attack' && target.type && !target.structure && (pantryHit || kitchenHit)) {
      const groundDistance = Math.hypot(point.x - target.x, point.y - target.y) * scale;
      if (groundDistance <= 6) distance = Math.min(distance, groundDistance);
    }
    const margin = sprite ? 0 : 10 / scale;
    const insideBounds = bounds
      ? point.x >= bounds.x - margin && point.x <= bounds.x + bounds.width + margin &&
        point.y >= bounds.y - margin && point.y <= bounds.y + bounds.height + margin
      : distance <= radius;
    const hit = insideBounds || ((sprite || category === 'pantry' || category === 'fieldKitchen') && distance <= radius);
    if (hit) candidates.push({ target, category, distance, action, bounds, radius, center, sprite });
  }
  for (const unit of [...state.units, ...(state.monsters || [])]) {
    if (unit.hp <= 0 || (unit.team !== player && !Sim.canSee(state, player, unit))) continue;
    if (unit.team === player) {
      // Laisser le Chef sélectionné ouvrir la cuisine qu’il vient de poser sous lui.
      if (ownKitchen && unit.type === 'hero' && selection.has(unit.id) &&
          Math.hypot(unit.x - ownKitchen.target.x, unit.y - ownKitchen.target.y) <= Sim.CELL) continue;
      add(unit, 'unit', 26, { kind: 'select', id: unit.id }, unitHitbox(unit), true);
    } else {
      const action = selected.length
        ? { kind: 'attack', target: unit }
        : unit.team === -1 ? { kind: 'neutral', id: unit.id } : { kind: 'inspectUnit', id: unit.id };
      add(unit, combat && !workers.length ? 'enemy' : 'unit', 26, action, unitHitbox(unit), true);
    }
  }
  for (const corpse of state.corpses || []) {
    if (!ratMilitary) continue;
    if (corpse.expiresAt <= state.time || !Sim.visibleAt(state, player, corpse.x, corpse.y)) continue;
    add(corpse, 'corpse', 22, {
      kind: 'devour',
      ids: selected.map((unit) => unit.id),
      corpseId: corpse.id,
    });
  }
  for (const base of state.bases) {
    if (base.hp <= 0 || !Sim.canSee(state, player, base)) continue;
    const action = base.team === player
      ? { kind: 'radial', context: { baseId: 'main_' + player } }
      : selected.length ? { kind: 'attack', target: base } : { kind: 'none' };
    add(base, combat && !workers.length && base.team !== player ? 'enemy' : 'building', 0, action, buildingHitbox(base, 'base', scale, Sim.factionIndex(state, base.team)));
  }
  for (const slot of state.slots?.[player] || []) {
    const action = slot.occupe
      ? { kind: 'production', id: slot.id }
      : { kind: 'radial', context: { baseId: slot.baseId, slotId: slot.id } };
    const bounds = slot.occupe ? buildingHitbox(slot, slot.batiment?.type ?? 'depot', scale, Sim.factionIndex(state, player)) : null;
    if (Sim.isUnderConstruction(state, slot)) {
      const bar = constructionBarBounds(slot, scale, slot.batiment.type, Sim.factionIndex(state, player));
      const width = Math.max(bounds.width, bar.width);
      const top = bar.y;
      bounds.x = slot.x - width / 2;
      bounds.width = width;
      bounds.height = Math.max(bounds.y + bounds.height - top, 44 / scale);
      bounds.y = top;
      add(slot, 'building', 0, action, bounds, true);
    } else {
      add(slot, slot.occupe ? 'building' : 'slot', 28, action, bounds);
    }
  }
  const enemy = 1 - player;
  for (const slot of state.slots?.[enemy] || []) {
    if (!slot.occupe || !slot.batiment || !Sim.visibleAt(state, player, slot.x, slot.y)) continue;
    const action = selected.length ? { kind: 'attack', target: slot.batiment } : { kind: 'none' };
    const bounds = buildingHitbox(slot, slot.batiment.type, scale, Sim.factionIndex(state, enemy));
    add(slot, 'building', 22, action, bounds, true);
  }
  state.mines.forEach((mine, index) => {
    const action = workers.length && mine.owner === player && !Sim.isDepotUnderConstruction(mine)
      ? { kind: 'gather', ids: workers.map((unit) => unit.id), index }
      : { kind: selected.length ? 'move' : 'mine', index };
    if (Sim.visibleAt(state, player, mine.x, mine.y)) {
      add(mine, 'mine', 34, action, mineHitbox(mine), true);
    }
    if (index < 2 || !mine.site || !Sim.visibleAt(state, player, mine.site.x, mine.site.y)) return;
    const siteAction = mine.owner !== player && mine.depot
      ? selected.length
        ? { kind: 'attack', target: mine.site }
        : { kind: 'enemyBase', index }
      : { kind: 'radial', context: { baseId: mine.depot ? 'mine_' + index : null, mine: index } };
    const bounds = mine.depot ? buildingHitbox(mine.site, 'depot', scale, Sim.factionIndex(state, mine.owner)) : null;
    if (Sim.isDepotUnderConstruction(mine)) {
      const bar = constructionBarBounds(mine.site, scale, 'depot', Sim.factionIndex(state, mine.owner));
      const width = Math.max(bounds.width, bar.width);
      add(mine.site, 'building', 0, siteAction, {
        x: mine.site.x - width / 2,
        y: bar.y,
        width,
        height: Math.max(bounds.y + bounds.height - bar.y, 44 / scale),
      }, true);
    } else {
      add(mine.site, mine.depot ? 'building' : 'slot', 28, siteAction, bounds);
    }
  });
  if (!candidates.length) {
    const plan = !rally && Sim.dodgePlan(state, player, point, selection.size ? selection : null);
    if (plan) {
      const ids = plan.units.map(unit => unit.id);
      if (!ids.length) return { kind: 'none', signal: plan.signal };
      return { kind: 'dodgeAbility', ids, x: point.x, y: point.y, signal: plan.signal };
    }
    return { kind: selected.length ? 'move' : 'none' };
  }
  // Ralliement : une mine visible reste accessible à côté d'un ouvrier.
  const ownUnits = selected.length || rally ? [] : candidates.filter((candidate) => candidate.action.kind === 'select');
  const eligible = ownUnits.length ? ownUnits : candidates;
  const nearest = Math.min(...eligible.map((candidate) => candidate.distance));
  const tied = eligible.filter((candidate) => candidate.distance <= nearest + 6);
  tied.sort((a, b) => priorities.indexOf(a.category) - priorities.indexOf(b.category) || a.distance - b.distance);
  const winner = tied[0];
  if (winner.action.kind !== 'move') onTarget?.(winner);
  return winner.action;
}

export function isEmptyTap(state, player, point, scale = 1) {
  let hit = false;
  resolveTap(state, player, new Set(), point, scale, () => { hit = true; });
  return !hit;
}
