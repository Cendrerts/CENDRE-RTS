import { CendreSim as Sim } from './sim.js';
import { FACTION_BUILD_ORDERS, DIFFICULTIES } from './ai-config.js';
import { commandeBond } from './decisions-capacites.js';
import { CAPACITES } from './equilibrage.js';

const RUEE = CAPACITES.find(capacite => capacite.id === 'ruee');
const KING_FEAST_RADIUS_SQUARED = 200 ** 2;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function tryKingFeast(state, team, own) {
  if (Sim.kingFeastBlockReason(state, team) !== null) return [];
  const king = own.find((unit) => unit.type === 'hero');
  const inRange = (item) => (item.x - king.x) ** 2 + (item.y - king.y) ** 2 <= KING_FEAST_RADIUS_SQUARED;
  if (state.units.some((unit) => unit.team === 1 - team && unit.hp > 0 &&
    unit.type !== 'commis' && inRange(unit))) return [];
  const reserved = new Set(state.units.filter((unit) => unit.hp > 0 && unit.devour)
    .map((unit) => unit.devour.corpseId));
  const corpses = state.corpses.filter((corpse) =>
    corpse.expiresAt > state.time && inRange(corpse) && !reserved.has(corpse.id));
  if (corpses.length < 3) return [];
  const available = own.filter((unit) => !unit.devour);
  if (!Sim.kingFeast(state, team).ok) return [];
  return available.filter((unit) => unit.devour);
}

function tryFieldKitchen(state, team, own, kitchen) {
  if (state.time < (kitchen.fieldKitchenReadyAt ?? 0)) return false;
  const chef = own.find((unit) => unit.type === 'hero');
  if (!chef || distance(chef, state.bases[team]) <= 700) return false;
  const nearbyMilitary = own.filter((unit) => unit.type !== 'commis' && unit.type !== 'hero' &&
    distance(unit, chef) <= 250);
  if (nearbyMilitary.length < 6) return false;
  if (state.units.some((unit) => unit.team === 1 - team && unit.hp > 0 &&
      unit.type !== 'commis' && distance(unit, chef) <= 400)) return false;

  const location = { at: 'campagne' };
  for (const dish of ['banquet', 'roti', 'ragout']) {
    const reason = Sim.cookDishBlockReason(state, team, dish, location);
    if (reason === 'Aucune cuisine de campagne.') {
      // L’absence de cuisine masque les vérifications de cuisson et d’ingrédients.
      if (Sim.cookDishBlockReason(state, team, dish) !== null) continue;
    } else if (reason !== null) {
      continue;
    }
    const effectActive = own.some((unit) => dish === 'ragout'
      ? Sim.ragoutActive(state, unit)
      : Sim.activeDishEffects(state, unit).includes(dish));
    if (effectActive) continue;
    return Sim.fieldKitchen(state, team).ok && Sim.cookDish(state, team, dish, location).ok;
  }
  return false;
}

function useSupport(state, team) {
  let actions = 0;
  let wounded;
  for (const unit of state.units) {
    if (unit.team !== team || unit.hp <= 0) continue;
    if (unit.type === 'knight' && state.upgrades[team].bouclier &&
        state.time - unit.lastDamageAt <= 2 && (unit.shieldReadyAt ?? 0) <= state.time) {
      if (!Sim.castAbility(state, team, { ability: 'shield', ids: [unit.id] })) actions++;
    }
    if (unit.type !== 'mage' || unit.groupHealReadyAt > state.time) continue;
    wounded ??= state.units.filter(ally => ally.team === team && ally.type !== 'commis' &&
      ally.hp > 0 && ally.hp < ally.max * 0.7);
    if (wounded.length < 3) continue;
    const command = { ability: 'groupHeal', ids: [unit.id] };
    const { shape } = Sim.abilityStatus(state, team, command);
    if (shape && wounded.filter(ally => Sim.inAbilityShape(shape, ally)).length >= 3 &&
        !Sim.castAbility(state, team, command)) actions++;
  }
  return actions;
}

function escapePoint(shape, unit) {
  const angle = Math.atan2(unit.y - shape.y, unit.x - shape.x);
  let point = {
    x: shape.x + (shape.radius + 20) * Math.cos(angle),
    y: shape.y + (shape.radius + 20) * Math.sin(angle),
  };
  if (shape.halfAngle === Math.PI) return point;

  // Pour un cône, comparer la sortie par l'arc aux deux normales aux côtés.
  for (const side of [-1, 1]) {
    const edge = shape.direction + side * shape.halfAngle;
    const along = Math.max(0, distance(shape, unit) * Math.cos(angle - edge));
    const candidate = {
      x: shape.x + along * Math.cos(edge) - side * 20 * Math.sin(edge),
      y: shape.y + along * Math.sin(edge) + side * 20 * Math.cos(edge),
    };
    if (distance(unit, candidate) < distance(unit, point)) point = candidate;
  }
  return point;
}

function resumeOrder(state, unit, previous) {
  const ids = [unit.id];
  if (previous.buildOrder) {
    Sim.issueBuildOrder(state, unit.team, { ...previous.buildOrder, workerId: unit.id });
  } else if (previous.harvest) {
    Sim.gather(state, unit.team, ids, previous.harvest.mine);
  } else if (previous.hold) {
    Sim.hold(state, unit.team, ids);
  } else {
    const target = previous.target?.hp > 0 ? previous.target : null;
    const goal = target ?? previous.destination;
    if (goal) Sim.order(state, ids, goal.x, goal.y, target, previous.retreat);
    else Sim.stop(state, unit.team, ids);
    for (const point of previous.queue) {
      const enemy = Sim.resolveTarget(state, point.target);
      Sim.order(state, ids, point.x, point.y, enemy, !enemy && !point.attackMove, true);
    }
  }
}

function dodgeSignals(state, team, seen, dodging) {
  let actions = 0;
  for (const { shape, team: source, end } of Sim.abilitySignals(state, team)) {
    if (source === team || seen.has(shape)) continue;
    seen.add(shape);
    for (const unit of state.units) {
      if (unit.team !== team || unit.hp <= 0 || !Sim.inAbilityShape(shape, unit)) continue;
      const previous = dodging.get(unit) ?? {
        end,
        target: unit.target ?? (unit.autoTargetId ? Sim.resolveTarget(state, { id: unit.autoTargetId }) : null),
        destination: unit.attackDestination ?? unit.path.at(-1),
        retreat: unit.retreat,
        hold: unit.hold,
        harvest: unit.harvest,
        buildOrder: unit.buildOrder,
        queue: unit.orderQueue?.slice(unit.queueActive ? 1 : 0) ?? [],
      };
      previous.end = Math.max(previous.end, end);
      dodging.set(unit, previous);
      const point = escapePoint(shape, unit);
      Sim.order(state, [unit.id], point.x, point.y, null, true);
      actions++;
    }
  }
  return actions;
}

function finishDodges(state, dodging) {
  let actions = 0;
  for (const [unit, previous] of dodging) {
    if (state.time + 1e-9 < previous.end) continue;
    dodging.delete(unit);
    if (unit.hp <= 0) continue;
    resumeOrder(state, unit, previous);
    actions++;
  }
  return actions;
}

// A deterministic controller: no DOM, wall clock or randomness.
// All mutations go through the shared simulation's public actions.
export function createAI(team, difficulty = 'normal', state = null) {
  const settings = DIFFICULTIES[difficulty];
  if (!settings || ![0, 1].includes(team)) throw new Error('Invalid AI configuration');
  const brutal = difficulty === 'brutal' || difficulty === 'impitoyable';
  if (state) Sim.configureIncome(state, team, settings.incomeBonus);
  const seenSignals = new WeakSet();
  const dodging = new Map();
  let nextReaction = 0;
  let emergencyUntil = 0;
  let evacuationCoverUntil = 0;
  const evacuated = new Map();
  const knownArmy = new Map();
  let counterUntil = 0;
  let nextMacro = 0;
  let scout = null;
  let scouted = false;
  let lastWave = 0;
  let waveTravelTime = 90;
  let lastRegroup = -1;
  let retreatUntil = 0;
  let defending = false;
  let huntingCamp = null;
  let nextHunt = 0;
  let towerCapture = null;
  let nextTowerCapture = 0;
  let returningFromTower = null;
  let towerAttacker = null;
  let cacheMission = null;
  let nextCacheAttempt = 0;
  const returningFromCache = new Set();
  const onCacheDuty = (id) => id === cacheMission?.unit || returningFromCache.has(id);
  const abandonCache = (time) => {
    if (!cacheMission) return;
    cacheMission = null;
    nextCacheAttempt = time + 30;
  };
  let brazierMission = null;
  let attemptedBrazierCycle = null;
  const brazierUnits = new Set();
  const returningBrazierUnits = new Set();
  const raiders = new Set();
  let pantryRaid = null;
  let nextPantryRaid = 0;
  let knownEnemyPantry = null;
  const pantryDefenders = new Set();
  const returningFromPantry = new Map();
  let lastPantryAlert = -Infinity;
  const onPantryDuty = (id) => pantryRaid?.ids.has(id) ||
    pantryDefenders.has(id) || returningFromPantry.has(id);
  const returnFromPantry = (state, ids, rally) => {
    if (!ids.length) return 0;
    for (const id of ids) {
      returningFromPantry.set(id, state.time);
    }
    Sim.order(state, ids, rally.x, rally.y, null, true);
    return 1;
  };
  const stopPantryRaid = (state, army, rally) => {
    const survivors = army.filter((unit) => pantryRaid.ids.has(unit.id)).map((unit) => unit.id);
    pantryRaid = null;
    nextPantryRaid = state.time + 60;
    return returnFromPantry(state, survivors, rally);
  };
  const returningHeroes = new Set();
  const feastMeals = new Map();
  const intelligence = { bases: [], composition: {}, clustered: false, seenAt: null };
  const metrics = { waves: 0, expansions: [], waveSizes: [], lanes: [] };
  let expedition = null;
  let lastExpansionOrder = null;
  const deployed = new Set();
  const lastDeparture = new Map();
  let waveRoute = null;
  let reducedWorkerTarget = false;
  let nextSurplusWorkers = null;
  const surplusWorkers = new Set();
  const remembered = new Map();
  const established = new Set();
  const productionSites = new Map();
  const buildersReturningToMine = new Set();
  let lastConstruction = null;
  const rememberProduction = (slots) => {
    for (const { x, y, occupe, batiment } of slots) {
      if (occupe) productionSites.set(`${x}:${y}:${batiment.type}`, { x, y, type: batiment.type });
    }
  };
  const launchAttack = (state, units, destination, observedArmy, rebuildingBank) => {
    if (units.some((unit) => state.time - (lastDeparture.get(unit.id) ?? -Infinity) < 10)) return false;
    const ids = units.map((unit) => unit.id);
    if (cacheMission && ids.includes(cacheMission.unit)) abandonCache(state.time);
    for (const id of ids) {
      returningFromCache.delete(id);
      lastDeparture.set(id, state.time);
    }
    const approaches = Sim.lanes.map((lane) => {
      const points = lane.points.map(([x, y]) => ({ x, y }));
      if (team === 1) points.reverse();
      let length = 0;
      for (let index = 1; index < points.length; index++) {
        length += distance(points[index - 1], points[index]);
      }
      const resistance = observedArmy.filter((enemy) => points.some((point) => distance(point, enemy) < 400)).length;
      // Do not repeatedly feed waves into the same choke. Alternating the
      // approach also works when the last enemy army has left our vision.
      const recent = metrics.lanes.slice(-2);
      const repetition = Number(recent.at(-1) === lane.name) * 1800 + Number(recent.includes(lane.name)) * 500;
      return { name: lane.name, points, length, score: length + resistance * 350 + repetition };
    }).sort((a, b) => a.score - b.score ||
      Number(b.name === (team ? 'sud' : 'nord')) - Number(a.name === (team ? 'sud' : 'nord')));
    const approach = approaches[0];
    const points = distance(destination, state.bases[1 - team]) < 320
      ? [...approach.points.slice(1, -1), destination]
      : [destination];
    waveRoute = { ids: new Set(ids), points, index: 0, stageAt: state.time, rebuildingBank: rebuildingBank && units.length >= 10 };
    Sim.order(state, ids, points[0].x, points[0].y, null, false);
    // Queue only the current stage: the next one is released by the AI
    // once seventy percent of the surviving wave has reached this one.
    Sim.order(state, ids, points[0].x, points[0].y, null, false, true);
    const speed = Math.min(...units.map((unit) => Sim.stats(unit.type, team, state).speed));
    waveTravelTime = Math.min(150, Math.max(90, approach.length / speed + 60));
    metrics.lanes.push(approach.name);
    return true;
  };
  return {
    intelligence,
    metrics,
    update(state) {
      if (state.winner !== null) return 0;
      // Le préavis peut commencer entre deux décisions stratégiques.
      const faction = Sim.factionOf(state, team);
      const rats = faction === 'rats';
      let actions = 0;
      if (difficulty !== 'facile') {
        actions += dodgeSignals(state, team, seenSignals, dodging);
        if (!rats) actions += useSupport(state, team);
      }
      if (state.time < nextReaction) return actions + finishDodges(state, dodging);
      nextReaction = state.time + settings.reaction;
      // Protéger aussi l'ordre repris si la décision tombe à la fin du préavis.
      const own = state.units.filter(unit => unit.team === team && unit.hp > 0 &&
        !dodging.has(unit) && !unit.casting?.aim);
      actions += finishDodges(state, dodging);
      const buildOrder = FACTION_BUILD_ORDERS[faction];
      const kitchen = Sim.abilityState(state, team);
      const power = (units) => units.reduce((sum, unit) => {
        const stats = Sim.stats(unit.type, unit.team, state);
        return sum + unit.hp * stats.damage / stats.rate * (unit.type === 'mage' ? 3 : 1);
      }, 0);
      for (const [id, meal] of feastMeals) {
        if (own.find((unit) => unit.id === id)?.devour !== meal) feastMeals.delete(id);
      }
      if (rats && difficulty !== 'facile') {
        const eaters = tryKingFeast(state, team, own);
        for (const unit of eaters) {
          feastMeals.set(unit.id, unit.devour);
        }
        if (eaters.length) actions++;
      }
      let workers = own.filter((unit) => unit.type === 'commis' && !surplusWorkers.has(unit.id));
      const base = state.bases[team];
      const rally = { x: base.x + (team ? -110 : 110), y: base.y + (team ? 65 : -65) };
      for (const id of returningHeroes) {
        const hero = own.find((unit) => unit.id === id);
        if (!hero || distance(hero, rally) < 60) {
          returningHeroes.delete(id);
        }
      }
      for (const hero of own.filter((unit) => unit.type === 'hero')) {
        if (feastMeals.has(hero.id)) continue;
        if (difficulty !== 'facile' && hero.hp < hero.max * 0.3 && distance(hero, base) > 900) {
          returningHeroes.add(hero.id);
          deployed.delete(hero.id);
        }
        if (returningHeroes.has(hero.id) && (!hero.retreat || !hero.path.length)) {
          Sim.order(state, [hero.id], rally.x, rally.y, null, true);
          actions++;
        }
      }
      // A feast assignment keeps its unit out of all military orders until the meal ends.
      const army = own.filter((unit) => unit.type !== 'commis' &&
        !returningHeroes.has(unit.id) && !feastMeals.has(unit.id));
      const ownPantry = state.pantries[team];
      const enemyPantry = state.pantries[1 - team];
      if (difficulty !== 'facile' && !knownEnemyPantry && Sim.visibleAt(state, team, enemyPantry.x, enemyPantry.y)) {
        knownEnemyPantry = { x: enemyPantry.x, y: enemyPantry.y };
      }
      for (const [id, returnedAt] of returningFromPantry) {
        const unit = army.find((candidate) => candidate.id === id);
        if (!unit || distance(unit, rally) < 200 || !unit.path.length || state.time - returnedAt >= 30) {
          returningFromPantry.delete(id);
        }
      }
      if (pantryRaid) {
        const conserves = state.ingredients[team].conserves;
        if (conserves > pantryRaid.lastConserves) {
          pantryRaid.lastGainAt = state.time;
        }
        pantryRaid.lastConserves = conserves;
        if (army.filter((unit) => pantryRaid.ids.has(unit.id)).length < 2 ||
          conserves - pantryRaid.initialConserves >= 15 || state.time - pantryRaid.lastGainAt >= 45) {
          actions += stopPantryRaid(state, army, rally);
        }
      }
      if (brazierMission) {
        const members = army.filter((unit) => brazierUnits.has(unit.id) && !returningBrazierUnits.has(unit.id));
        for (const unit of members) {
          if (rats && unit.hp < unit.max * 0.4) {
            returningBrazierUnits.add(unit.id);
            Sim.order(state, [unit.id], rally.x, rally.y, null, true);
            actions++;
          }
        }
        const holding = members.filter((unit) => !returningBrazierUnits.has(unit.id));
        const nearbyEnemies = state.units.filter((unit) => unit.team === 1 - team &&
          unit.hp > 0 && unit.type !== 'commis' && Sim.canSee(state, team, unit) &&
          distance(unit, brazierMission.foyer) < 300);
        if (!holding.length || !brazierMission.foyer.lit || nearbyEnemies.length >= holding.length + 2) {
          brazierMission = null;
          Sim.order(state, holding.map((unit) => unit.id), rally.x, rally.y, null, true);
          actions++;
        }
      }
      for (const id of brazierUnits) {
        const unit = army.find((candidate) => candidate.id === id);
        if (!unit || (!brazierMission || returningBrazierUnits.has(id)) && distance(unit, rally) < 60) {
          brazierUnits.delete(id);
          returningBrazierUnits.delete(id);
        } else if ((!brazierMission || returningBrazierUnits.has(id)) && !unit.path.length) {
          Sim.order(state, [id], rally.x, rally.y, null, true);
          actions++;
        }
      }
      const readyCaches = difficulty !== 'facile' && (cacheMission || state.time >= nextCacheAttempt)
        ? state.caches.filter((cache) => cache.readyAt <= state.time)
        : [];
      const unsafeCaches = new Set();
      // Cache safety includes enemies outside vision, using the existing unit scan.
      const enemies = state.units.filter((unit) => {
        if (readyCaches.length && unit.team === 1 - team && unit.hp > 0 && unit.type !== 'commis') {
          for (const cache of readyCaches) {
            if (!unsafeCaches.has(cache) && distance(unit, cache) < 300) unsafeCaches.add(cache);
          }
        }
        return unit.team !== team && Sim.canSee(state, team, unit) && unit.hp > 0;
      });
      if (rats && (state.upgrades[team].ralentissement || state.upgrades[team].poison)) {
        const ids = army.filter(unit => unit.type === 'mage' && !unit.pendingSpell && !unit.retreat).map(unit => unit.id);
        let best = null;
        let maximum = 2;
        if (ids.length && state.upgrades[team].poison) {
          for (const { x, y } of enemies) {
            const command = { ability: 'poison', ids, x, y };
            const { shape } = Sim.abilityStatus(state, team, command);
            if (!shape) continue;
            const count = enemies.filter(enemy => Sim.inAbilityShape(shape, enemy)).length;
            if (count > maximum) {
              maximum = count;
              best = command;
            }
          }
        }
        if (best && !Sim.castAbility(state, team, best)) actions++;
        for (const unit of army) {
          if (!ids.includes(unit.id) || unit.casting) continue;
          const targetId = unit.target?.id ?? unit.autoTargetId;
          if (!enemies.some((enemy) => enemy.id === targetId)) continue;
          if (!Sim.castSpell(state, team, { spell: 'ralentissement', casterIds: [unit.id], targetId })) actions++;
        }
      }
      const observedArmy = enemies.filter((enemy) => enemy.type !== 'commis');
      const buildings = Sim.buildingsFor(state, team);
      let pendingBuilder = own.find((unit) => unit.buildOrder);
      const pendingType = () => pendingBuilder?.buildOrder?.type;
      const pendingMine = () => pendingBuilder?.buildOrder?.index;
      const spendableRubies = () => state.rubies[team] - (pendingMine() !== undefined
        ? Sim.RULES.mineCost
        : buildings.find((building) => building.id === pendingType())?.cost ?? 0);
      if (difficulty !== 'facile' && !rats && spendableRubies() >= 60 &&
          tryFieldKitchen(state, team, own, kitchen)) {
        actions++;
      }
      const recruit = (type, producerId) => spendableRubies() >= Sim.stats(type, team, state).cost &&
        Sim.recruit(state, type, team, producerId);
      const closestBuilder = (target) => workers.filter((unit) => !unit.buildOrder && unit.id !== scout &&
        !evacuated.has(unit.id) && !unit.retreat)
        .sort((first, second) => distance(first, target) - distance(second, target))[0];
      const issueConstruction = (type, slot = state.slots[team].find((candidate) => !candidate.occupe), originalSite = null) => {
        if (pendingBuilder || !slot) return false;
        const worker = closestBuilder(slot);
        if (!worker || Sim.issueBuildOrder(state, team, {
          kind: 'construct',
          type,
          baseId: slot.baseId,
          slotId: slot.id,
          workerId: worker.id,
        })) return false;
        pendingBuilder = worker;
        lastConstruction = { type, slotId: slot.id, originalSite };
        buildersReturningToMine.add(worker.id);
        return true;
      };
      const issueExpansion = (mine) => {
        if (pendingBuilder) return false;
        const worker = closestBuilder(mine);
        if (!worker || Sim.issueBuildOrder(state, team, {
          kind: 'build',
          index: mine.index,
          workerId: worker.id,
        })) return false;
        pendingBuilder = worker;
        lastExpansionOrder = mine.index;
        buildersReturningToMine.add(worker.id);
        return true;
      };
      if (lastExpansionOrder !== null && pendingMine() === undefined) {
        const mine = state.mines[lastExpansionOrder];
        if (mine.owner === team && mine.depot) {
          metrics.expansions.push(mine.site.readyAt - Sim.RULES.depotConstructionTime);
        }
        lastExpansionOrder = null;
      }
      const buildingCount = (building) => state.slots[team].filter((slot) =>
        slot.occupe && slot.batiment.type === building.id).length + Number(pendingType() === building.id);
      const structures = [
        ...state.slots[team].filter((slot) => slot.occupe).map((slot) => slot.batiment),
        ...state.mines.filter((mine) => mine.owner === team && mine.depot).map((mine) => mine.site),
      ];
      const attackedStructures = structures.filter((structure) =>
        (state.damageEvents ?? []).some((event) => event.team === team && event.x === structure.x && event.y === structure.y));
      // An attack on a structure has no unit target ID. Confirm the live target
      // as well as the damage event so environmental damage cannot call defenders.
      const buildingAttacks = new Map();
      for (const enemy of state.units) {
        if (enemy.team !== 1 - team || enemy.hp <= 0 || enemy.retreat || enemy.lastAttackTargetId !== null ||
          state.time - enemy.lastAttackAt > Sim.stats(enemy.type, enemy.team, state).rate + settings.reaction) continue;
        const target = attackedStructures.find((structure) => enemy.target === structure ||
          enemy.autoTargetId === `${structure.structure}:${team}:${structure.structureId}`);
        if (target) buildingAttacks.set(enemy, target);
      }
      const buildingAttackers = [...buildingAttacks.keys()];
      // Keep the production plan by position and type. Resolve the placement
      // against the current slots after every loss or change of ownership.
      let retryConstruction = null;
      if (lastConstruction && !pendingType()) {
        const { type, slotId, originalSite } = lastConstruction;
        const slot = state.slots[team].find((candidate) => candidate.id === slotId);
        if (slot?.batiment?.type === type) {
          if (originalSite) productionSites.delete(originalSite);
        } else if (!originalSite && slot && !slot.occupe) {
          retryConstruction = { type, slot };
        }
        lastConstruction = null;
      }
      for (const [site, { x, y, type }] of productionSites) {
        const slots = state.slots[team];
        const original = slots.find((slot) => slot.x === x && slot.y === y);
        if (original?.occupe && original.batiment.type === type) continue;
        const replacement = original && !original.occupe ? original : slots.find((slot) => !slot.occupe);
        if (replacement && issueConstruction(type, replacement, site)) {
          actions++;
          break;
        }
      }
      if (retryConstruction && issueConstruction(retryConstruction.type, retryConstruction.slot)) actions++;
      rememberProduction(state.slots[team]);
      if (observedArmy.length) {
        intelligence.composition = {};
        for (const enemy of observedArmy) {
          intelligence.composition[enemy.type] = (intelligence.composition[enemy.type] || 0) + 1;
        }
        intelligence.clustered = observedArmy.some((enemy) => observedArmy.filter((other) => distance(enemy, other) < 80).length >= 4);
        intelligence.seenAt = state.time;
      }
      if (brutal) {
        let losses = 0;
        for (const [id, position] of knownArmy) {
          if (Sim.visibleAt(state, team, position.x, position.y) && !observedArmy.some((enemy) => enemy.id === id)) {
            knownArmy.delete(id);
            losses++;
          }
        }
        for (const enemy of observedArmy) knownArmy.set(enemy.id, { x: enemy.x, y: enemy.y });
        if (losses >= 3 && !observedArmy.length) counterUntil = state.time + 20;
      }
      const enemyBase = state.bases[1 - team];
      if (Sim.canSee(state, team, enemyBase) && !intelligence.bases.length) {
        intelligence.bases.push({ x: enemyBase.x, y: enemyBase.y });
      }
      const mines = state.mines.map((mine, index) => ({
        boost: mine.boost,
        x: mine.x,
        y: mine.y,
        index,
        owner: mine.owner === team ? team : Sim.visibleAt(state, team, mine.x, mine.y) ? mine.owner : null,
        depot: mine.depot && (mine.owner === team || Sim.visibleAt(state, team, mine.x, mine.y)),
      }));
      const veinGuarded = state.monsters.some((monster) => monster.camp === 'camp-veine' && monster.hp > 0);
      const canExpandTo = (mine) => (!mine.boost || !veinGuarded) && !remembered.get(mine.index)?.depot;
      const owned = mines.filter((mine) => mine.owner === team);
      const operationalMines = owned.filter(({ index }) => Sim.availableMine(state, index, team));
      const populationLimit = Sim.unitLimit?.(team, state) ?? 30;
      const saturated = Sim.populationUsed(state, team) >= populationLimit;
      // Snapshot before macro spending; the wave keeps this commitment after worker losses.
      const rebuildingBank = brutal && saturated && state.rubies[team] >= 800;
      if (brutal && saturated && state.rubies[team] >= 1000) reducedWorkerTarget = true;
      if (state.rubies[team] < 400) {
        reducedWorkerTarget = false;
        nextSurplusWorkers = null;
        surplusWorkers.clear();
        workers = own.filter((unit) => unit.type === 'commis');
      }
      if (reducedWorkerTarget && nextSurplusWorkers === null) {
        nextSurplusWorkers = state.time + 10;
      }
      if (reducedWorkerTarget && saturated && state.time >= nextSurplusWorkers && workers.length > 10 && intelligence.bases.length) {
        const exposedWorkers = workers.filter((worker) =>
          !evacuated.get(worker.id) && !worker.buildOrder && !buildersReturningToMine.has(worker.id)).sort((first, second) => {
          const firstMine = mines[first.harvest?.mine] ?? first;
          const secondMine = mines[second.harvest?.mine] ?? second;
          return distance(secondMine, base) - distance(firstMine, base);
        });
        const departingWorkers = exposedWorkers.slice(0, Math.min(2, workers.length - 10));
        for (const worker of departingWorkers) {
          const destination = [...intelligence.bases].sort((first, second) => distance(worker, first) - distance(worker, second))[0];
          Sim.order(state, [worker.id], destination.x, destination.y, null, false);
          surplusWorkers.add(worker.id);
          evacuated.delete(worker.id);
          if (expedition?.worker === worker.id) expedition = null;
          if (scout === worker.id) scout = null;
          actions++;
        }
        workers = workers.filter((worker) => !surplusWorkers.has(worker.id));
        nextSurplusWorkers = state.time + 10;
      }
      const mineWorkerLimit = Sim.mineWorkerLimit(state, team);
      const scaleWorkers = (count) => Math.round(count * mineWorkerLimit / 5);
      const saturation = (mine) => Math.min(mineWorkerLimit,
        scaleWorkers(settings.workers + Number(brutal && mine.index === team)));
      const threeMineWorkerTarget = 3 * scaleWorkers(settings.workers);
      const workerTarget = reducedWorkerTarget ? 10 : Math.min(
        owned.reduce((sum, mine) => sum + saturation(mine), 0),
        brutal ? scaleWorkers(settings.workers * 3 + 1) : threeMineWorkerTarget);
      const reservedWorkers = brutal
        ? scaleWorkers(1 + settings.workers * Math.min(3, owned.length + 1))
        : threeMineWorkerTarget;
      const economyCapacity = reservedWorkers + Number(workers.some((worker) => worker.id === scout));
      const militaryLimit = populationLimit - (reducedWorkerTarget ? workerTarget : economyCapacity);
      // Hard AI reserves workers for three mines, plus the scout while alive.
      // Heroes cost three population and a pending Rats feast adds four units outside the queue.
      const preservesWorkerCapacity = (populationCost) => {
        if (difficulty !== 'difficile') return true;
        const queuedWorkers = state.queues[team].filter((job) => job.type === 'commis').length;
        const productiveWorkers = workers.filter((worker) => reducedWorkerTarget || worker.id !== scout).length;
        const missingWorkers = Math.max(0, threeMineWorkerTarget - productiveWorkers - queuedWorkers);
        const pendingFeast = rats && kitchen.festin.readyAt !== null ? 4 : 0;
        return Sim.populationUsed(state, team) + populationCost + missingWorkers + pendingFeast <= populationLimit;
      };
      const surplus = state.rubies[team] > 800;
      const reliefWaveDue = state.time - lastWave >= 120 &&
        (state.rubies[team] >= 800 || army.length >= populationLimit * 0.9);
      for (const mine of owned) {
        if (mine.index >= 2 && mine.depot) established.add(mine.index);
      }
      for (const mine of mines) {
        if (!Sim.visibleAt(state, team, mine.x, mine.y)) continue;
        if (mine.index >= 2 && mine.owner === 1 - team) remembered.set(mine.index, mine);
        else remembered.delete(mine.index);
      }
      for (const mine of remembered.values()) {
        if (canExpandTo(mine) && issueExpansion(mine)) {
          if (expedition?.index === mine.index) expedition = null;
          actions++;
        }
      }
      const threats = [...new Set([...buildingAttackers, ...observedArmy.filter((enemy) =>
        distance(enemy, base) < 650 || owned.some((mine) => distance(enemy, mine) < 400))])];
      if (brutal && threats.length) emergencyUntil = state.time + 15;
      const emergency = brutal && state.time < emergencyUntil;
      if (brutal && scout !== null) {
        const explorer = workers.find((worker) => worker.id === scout);
        if (!explorer || intelligence.bases.length || observedArmy.some((enemy) => distance(enemy, explorer) < 260)) {
          if (explorer) Sim.order(state, [explorer.id], state.bases[team].x, state.bases[team].y, null, true);
          scout = null;
        }
      }
      // Reserve the emergency unit budget before investing in the hero.
      const militaryProduction = buildOrder.filter((building) =>
        Sim.producers(state, team, building.unit).length > 0);
      const defenseBudget = threats.length && militaryProduction.length ?
        Math.min(...militaryProduction.map((building) => Sim.stats(building.unit, team, state).cost)) : 0;
      const heroStats = Sim.stats('hero', team, state);
      if (difficulty !== 'facile' && militaryProduction.length &&
        preservesWorkerCapacity(heroStats.population) && spendableRubies() >= heroStats.cost + defenseBudget &&
        recruit('hero', 'main_' + team)) {
        actions++;
      }
      if (state.time >= nextMacro) {
        nextMacro = state.time + settings.macro;
        const queued = state.queues[team].filter((job) => job.type === 'commis').length;
        if (workers.filter((worker) => reducedWorkerTarget || worker.id !== scout).length + queued < workerTarget && recruit('commis')) actions++;
        // Rebalance only surplus or idle workers, preserving harvest trips.
        const assigned = new Map(operationalMines.map((mine) => [mine.index, 0]));
        for (const worker of workers) {
          const index = worker.harvest?.mine;
          if (assigned.has(index)) assigned.set(index, assigned.get(index) + 1);
        }
        for (const id of buildersReturningToMine) {
          if (!workers.some((worker) => worker.id === id && !worker.harvest)) buildersReturningToMine.delete(id);
        }
        for (const worker of workers) {
          if (worker.buildOrder || worker.harvestAfterBuild !== undefined || worker.id === scout || evacuated.has(worker.id)) continue;
          const returningBuilder = buildersReturningToMine.has(worker.id);
          if (worker.id === expedition?.worker) continue;
          const index = worker.harvest?.mine;
          const destination = operationalMines.find((mine) => assigned.get(mine.index) < saturation(mine)) ??
            (returningBuilder && operationalMines.find((mine) => assigned.get(mine.index) < Sim.mineWorkerLimit(state, team)));
          if (destination && (!assigned.has(index) || assigned.get(index) > saturation(operationalMines.find((mine) => mine.index === index)))) {
            if (Sim.gather(state, team, [worker.id], destination.index)) {
              buildersReturningToMine.delete(worker.id);
              actions++;
            }
            assigned.set(destination.index, assigned.get(destination.index) + 1);
            if (assigned.has(index)) assigned.set(index, assigned.get(index) - 1);
          }
        }
        const pendingDepots = Number(pendingMine() !== undefined) +
          state.mines.filter((mine) => mine.owner === team && Sim.isDepotUnderConstruction(mine)).length;
        const needsProductionSite = pendingDepots === 0 && state.rubies[team] >= Sim.RULES.mineCost && state.slots[team].every((slot) => slot.occupe);
        const lostMine = mines.find((mine) => mine.index !== pendingMine() && canExpandTo(mine) && established.has(mine.index) &&
          state.mines[mine.index].owner === null &&
          !enemies.some((enemy) => distance(enemy, mine) < 95));
        const canExpand = (needsProductionSite || !brutal || !emergency && army.length >= (rats ? 12 : 8)) &&
          state.time >= settings.expansion && (needsProductionSite || operationalMines.length + pendingDepots < (state.time >= (brutal ? 240 : 300) ? 3 : 2));
        if ((lostMine || canExpand) && pendingMine() === undefined && !expedition && workers.length) {
          // Mine locations are public terrain; ownership is checked only after scouting.
          const natural = mines.filter((mine) => mine.index >= 2)
            .sort((a, b) => distance(a, state.bases[team]) - distance(b, state.bases[team]))[0];
          const priority = (mine) => mine.index === natural.index ? -1 : distance(mine, state.bases[team]) * (established.has(mine.index) ? 0.1 : 1);
          const destination = lostMine || mines.filter((mine) => mine.index >= 2 && mine.owner !== team && canExpandTo(mine))
            .sort((a, b) => (needsProductionSite ? Number(a.owner === 1 - team) - Number(b.owner === 1 - team) : 0) || priority(a) - priority(b))[0];
          const explorer = destination && closestBuilder(destination);
          if (destination && explorer) {
            expedition = { worker: explorer.id, index: destination.index };
          }
        }
        if (emergency && expedition && !needsProductionSite && expedition.index !== lostMine?.index) {
          expedition = null;
        }
        if (expedition) {
          const worker = workers.find((unit) => unit.id === expedition.worker);
          const mine = mines[expedition.index];
          if (!worker || mine.index === pendingMine() || !canExpandTo(mine) || mine.owner === team && mine.depot) expedition = null;
          else if (issueExpansion(mine)) {
            actions++;
            expedition = null;
          } else if (!worker.buildOrder && (!worker.path.length || worker.harvest)) {
            Sim.order(state, [worker.id], mine.x, mine.y, null, true);
            actions++;
          }
        }
        // Count pending copies for investment, while recruitment uses operational producers.
        const built = new Set(state.slots[team].filter((slot) => slot.occupe).map((slot) => slot.batiment.type));
        if (pendingType()) built.add(pendingType());
        const composition = intelligence.composition;
        const clustered = settings.micro ? intelligence.clustered : enemies.some((enemy) => enemies.filter((other) => distance(enemy, other) < 80).length >= 4);
        const earlyMages = brutal && army.filter((unit) => unit.type === 'archer').length >= 2;
        const massedArchers = (composition.archer || 0) >= 4 && !composition.knight;
        const preferred = clustered || earlyMages ? 'mage' : massedArchers ? 'knight' : 'archer';
        const order = [...buildOrder].sort((a, b) => Number(b.unit === preferred) - Number(a.unit === preferred));
        const saving = !emergency && expedition && state.rubies[team] < Sim.RULES.mineCost;
        if (!saving) {
          const nextBuilding = buildOrder.find((building) => !built.has(building.id));
          const wantsBuilding = nextBuilding && nextBuilding.requires.every((id) => built.has(id)) &&
            (nextBuilding.unit !== 'mage' || army.length >= 3) && (!emergency || army.length >= 5);
          const unlocked = (building) => {
            const config = buildings.find((item) => item.id === building.id);
            return !Sim.constructionTierReason(state, team, config);
          };
          const wantsUpgrade = wantsBuilding && !unlocked(nextBuilding);
          if (wantsUpgrade && spendableRubies() >= Sim.nextMainLevel(state, team)?.cost && Sim.upgradeMain(state, team)) actions++;
          if (wantsBuilding && !wantsUpgrade && issueConstruction(nextBuilding.id)) actions++;
          const savingForUpgrade = wantsUpgrade && state.bases[team].readyAt == null;
          const weights = {
            knight: settings.micro ? 0.3 : 0.6,
            archer: 0.5,
            mage: brutal ? 0.8 : clustered ? 0.5 : 0.2,
          };
          const population = (type) => army.filter((unit) => unit.type === type).length + state.queues[team].filter((job) => job.type === type).length;
          const available = order.filter((building) => Sim.producers(state, team, building.unit).some((producer) => !state.queues[team].some((job) => job.producerId === producer.id)));
          available.sort((a, b) => population(a.unit) / weights[a.unit] - population(b.unit) / weights[b.unit]);
          const unlocking = !emergency && settings.micro && ((!built.has(buildOrder[1].id) && army.length >= (brutal ? 1 : 2)) || (!built.has(buildOrder[2].id) && army.length >= 3));
          if (!unlocking && !savingForUpgrade) {
            for (const building of available) {
              let affordable = true;
              for (const producer of Sim.producers(state, team, building.unit)) {
                // Reserve population for the next mine and the surviving scout.
                const reservedMilitary = army.length + state.queues[team].filter((job) => job.type !== 'commis').length;
                if (reservedMilitary >= militaryLimit) break;
                if (!preservesWorkerCapacity(1)) break;
                if (state.queues[team].some((job) => job.producerId === producer.id)) continue;
                if (recruit(building.unit, producer.id)) actions++;
                else affordable = false;
              }
              // Save for the missing role rather than endlessly buying cheaper infantry.
              if (!affordable) break;
            }
          }
          if (surplus && !savingForUpgrade) {
            // Scale paid production when income outpaces the existing producers,
            // including when population reservations prevent more recruitment.
            const investment = [...order].sort((a, b) => buildingCount(a) - buildingCount(b))
              .find((building) => unlocked(building) && building.requires.every((id) => built.has(id)));
            if (investment && issueConstruction(investment.id)) actions++;
          }
          for (const building of order) {
            if (built.size === 3 && unlocked(building) && building.unit === preferred && buildingCount(building) < settings.copies && state.rubies[team] >= 150 && issueConstruction(building.id)) actions++;
          }
        }
        rememberProduction(state.slots[team]);
      }
      for (const id of returningFromCache) {
        const unit = army.find((candidate) => candidate.id === id);
        if (!unit || distance(unit, rally) < 60) {
          returningFromCache.delete(id);
        } else if (!unit.path.length) {
          Sim.order(state, [id], rally.x, rally.y, null, true);
          actions++;
        }
      }
      if (state.time >= 60 && !scouted && (settings.micro ? workers.length : army.length)) {
        const explorer = settings.micro ? workers.find((worker) => !worker.buildOrder && worker.id !== expedition?.worker && !evacuated.get(worker.id)) :
          army.find((unit) => unit.type !== 'hero' && !onCacheDuty(unit.id) && !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && unit.id !== towerCapture?.unit && unit.id !== returningFromTower);
        if (explorer) {
          scout = explorer.id;
          scouted = true;
          Sim.order(state, [scout], enemyBase.x, enemyBase.y, null, true);
          actions++;
        }
      }
      const returningUnit = army.find((unit) => unit.id === returningFromTower);
      if (towerAttacker && returningUnit &&
        (towerAttacker.hp <= 0 || !Sim.canSee(state, team, towerAttacker))) {
        Sim.order(state, [returningUnit.id], rally.x, rally.y, null, false);
        towerAttacker = null;
        actions++;
      }
      if (!returningUnit || (!towerAttacker && distance(returningUnit, rally) < 60) || deployed.has(returningFromTower)) {
        towerAttacker = null;
        returningFromTower = null;
      }
      const invaders = [...new Set([...buildingAttackers, ...(brutal ? observedArmy : enemies).filter((enemy) =>
        owned.some((mine) => distance(enemy, mine) < (brutal ? 400 : 240)))])];
      // Numerical superiority can commit a wave before the enemy main is scouted.
      // The equal-army bank exception still requires that discovery.
      const committedAssault = brutal && waveRoute &&
        (metrics.waves >= 2 || state.time >= 480) &&
        army.length >= 10 &&
        (army.length >= observedArmy.length * 1.5 || (intelligence.bases.length > 0 && waveRoute.rebuildingBank));
      let threatenedEconomy = false;
      let economyThreat = null;
      let recallingArmy = false;
      let extensionRecall = false;
      // Reserve the deep shelter for opening pushes.
      const concentratedPush = brutal && state.time < 300 && threats.length >= 8;
      if (brutal) {
        // Regroup distant defenders before a superior force reaches the workers.
        const approachingArmy = observedArmy.filter((enemy) => distance(base, enemy) < 2200);
        // D30 : après 12 min, le siège tardif décide
        if (state.time < 720 && approachingArmy.length >= 15 && approachingArmy.length >= army.length * 1.5 && !committedAssault) {
          if (state.time >= evacuationCoverUntil) {
            if (pantryRaid) actions += stopPantryRaid(state, army, rally);
            const coveringArmy = army.filter((unit) => !onPantryDuty(unit.id) && distance(unit, rally) > 240);
            for (const unit of coveringArmy) {
              deployed.delete(unit.id);
            }
            if (coveringArmy.length) {
              Sim.order(state, coveringArmy.map((unit) => unit.id), rally.x, rally.y, null, true);
              actions++;
            }
            huntingCamp = null;
          }
          evacuationCoverUntil = state.time + 15;
        }
        // Keep fleeing workers behind the main, away from the mine and the fight.
        const shelter = { x: base.x + (team ? 350 : -350), y: base.y };
        const mainThreatened = observedArmy.some((enemy) => distance(base, enemy) < 500);
        for (const id of evacuated.keys()) {
          if (!workers.some((worker) => worker.id === id)) evacuated.delete(id);
        }
        for (const worker of workers) {
          const danger = observedArmy.filter((enemy) => distance(worker, enemy) < 260);
          const guards = army.filter((unit) => distance(worker, unit) < 280);
          const mine = evacuated.get(worker.id);
          if (power(danger) > power(guards)) {
            threatenedEconomy = true;
            economyThreat = danger[0];
            if (concentratedPush && !mine) {
              const assignment = worker.buildOrder?.index ??
                (worker.id === expedition?.worker ? expedition.index : worker.harvest?.mine);
              evacuated.set(worker.id, mines[assignment] ?? mines[team]);
              if (worker.id === expedition?.worker) expedition = null;
              if (worker.id === scout) scout = null;
              Sim.order(state, [worker.id], shelter.x, shelter.y, null, true);
            } else if (mine && !worker.path.length) {
              // If the attackers reach the shelter, escape along the back of the base.
              const flanks = [-300, 300].map((offset) => ({ x: shelter.x, y: base.y + offset }));
              const clearance = (point) => Math.min(...observedArmy.map((enemy) => distance(point, enemy)));
              const saferFlank = flanks.sort((a, b) => clearance(b) - clearance(a))[0];
              if (clearance(saferFlank) > clearance(worker) + 100) {
                Sim.order(state, [worker.id], saferFlank.x, saferFlank.y, null, true);
              }
            } else if (!mine) {
              evacuated.set(worker.id, null);
              if (!worker.retreat || worker.harvest) Sim.order(state, [worker.id], base.x, base.y, null, true);
            }
          } else if (!danger.length && (!mine || !mainThreatened &&
            !observedArmy.some((enemy) => distance(mine, enemy) < 400))) {
            evacuated.delete(worker.id);
          }
        }
        // A full population and rebuilding bank also justify committing an equal army.
        // Evacuate exposed workers without recalling that decisive wave.
        // A threat at the main still takes priority over that assault.
        const recallForEconomy = (threatenedEconomy || buildingAttackers.length > 0) && !committedAssault;
        if (recallForEconomy || invaders.some((enemy) => distance(enemy, base) < 220)) {
          if (pantryRaid) actions += stopPantryRaid(state, army, rally);
          recallingArmy = true;
          extensionRecall = recallForEconomy;
          const recalled = army.filter((unit) => deployed.has(unit.id));
          for (const unit of recalled) {
            deployed.delete(unit.id);
          }
          if (recalled.length) {
            const goal = buildingAttacks.get(invaders[0]) || invaders[0] || economyThreat || rally;
            Sim.order(state, recalled.map((unit) => unit.id), goal.x, goal.y, null, false);
            actions++;
          }
        }
      }
      const coveringEvacuation = state.time < evacuationCoverUntil;
      const forceWave = !extensionRecall && !coveringEvacuation && reliefWaveDue;
      if (invaders.length && brazierUnits.size) {
        brazierMission = null;
        brazierUnits.clear();
        returningBrazierUnits.clear();
      }
      const availableForPantry = (unit) => !onCacheDuty(unit.id) && unit.id !== scout && unit.id !== towerCapture?.unit &&
        unit.id !== returningFromTower && !brazierUnits.has(unit.id) && !deployed.has(unit.id) &&
        !raiders.has(unit.id) && !unit.devour && !onPantryDuty(unit.id);
      for (const id of pantryDefenders) {
        if (!army.some((unit) => unit.id === id)) pantryDefenders.delete(id);
      }
      const pantryIntruder = state.units.some((unit) => unit.team === 1 - team && unit.hp > 0 &&
        distance(unit, ownPantry) < 150);
      const pantryAlert = (state.damageEvents ?? []).findLast((event) =>
        event.kind === 'pantryRaid' && event.team === team && event.time > lastPantryAlert);
      if (pantryAlert) lastPantryAlert = pantryAlert.time;
      if (pantryAlert && pantryIntruder) {
        if (pantryRaid) actions += stopPantryRaid(state, army, rally);
        const guards = army.filter((unit) => availableForPantry(unit) && distance(unit, base) < 650)
          .sort((a, b) => distance(a, ownPantry) - distance(b, ownPantry)).slice(0, 4 - pantryDefenders.size);
        for (const unit of guards) {
          pantryDefenders.add(unit.id);
        }
        if (guards.length) {
          Sim.order(state, guards.map((unit) => unit.id), ownPantry.x, ownPantry.y, null, false);
          actions++;
        }
      }
      if (!pantryIntruder && pantryDefenders.size) {
        actions += returnFromPantry(state, [...pantryDefenders].filter((id) => !feastMeals.has(id)), rally);
        pantryDefenders.clear();
      }
      const defenders = army.filter((unit) => !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && (!brutal || !deployed.has(unit.id)));
      if (invaders.length && !defending && defenders.length && (!brutal || state.time >= retreatUntil)) {
        const goal = buildingAttacks.get(invaders[0]) ?? invaders[0];
        Sim.order(state, defenders.map((unit) => unit.id), goal.x, goal.y, null, false);
        actions++;
      }
      defending = invaders.length > 0;
      if (defending) {
        if (pantryRaid) actions += stopPantryRaid(state, army, rally);
        returningFromTower = null;
        towerAttacker = null;
      }
      if (defending || recallingArmy || coveringEvacuation) {
        abandonCache(state.time);
        returningFromCache.clear();
      }
      const tryDevour = (unit) => {
        if (difficulty !== 'facile' && rats && !defending && !brazierUnits.has(unit.id)) {
          const enemyInRange = [...enemies, ...state.monsters.filter((monster) => monster.hp > 0 && monster.targetId != null)]
            .some((enemy) => distance(unit, enemy) <= Sim.stats(unit.type, team, state).range + 75);
          if (!enemyInRange && unit.devour) return true;
          if (!enemyInRange && !unit.retreat && (unit.type === 'hero' || !unit.path.length) &&
            !(unit.target?.hp > 0) && (unit.type === 'hero' || !deployed.has(unit.id)) &&
            !raiders.has(unit.id) && unit.id !== scout) {
            const corpse = state.corpses.filter((item) =>
              item.expiresAt > state.time && distance(unit, item) < (unit.type === 'hero' ? 250 : 200) &&
              Sim.visibleAt(state, team, item.x, item.y) &&
              !own.some((ally) => ally.devour?.corpseId === item.id))
              .sort((a, b) => distance(unit, a) - distance(unit, b))[0];
            if (corpse && Sim.devour(state, team, [unit.id], corpse.id)) {
              return true;
            }
          }
        }
        return false;
      };
      for (const hero of army.filter((unit) => unit.type === 'hero')) {
        if (tryDevour(hero)) {
          actions++;
        }
      }
      if (difficulty !== 'facile') {
        const nearbyMilitary = own.filter((unit) => unit.type !== 'commis' && distance(unit, base) <= 300);
        if (nearbyMilitary.length >= 6) {
          const combinedDishes = rats ? ['peste', 'bouillon'] : ['banquet', 'roti'];
          for (const dish of combinedDishes) {
            if (own.some((unit) => Sim.activeDishEffects(state, unit).includes(dish))) continue;
            if (Sim.cookDish(state, team, dish).ok) {
              actions++;
              break;
            }
          }
        }
        if (rats && preservesWorkerCapacity(4) && Sim.cookDish(state, team, 'festin').ok) actions++;
        if (!rats && state.ingredients[team].viande >= 40 &&
          kitchen.ragout.readyAt === null && kitchen.ragout.expiresAt <= state.time) {
          if (Sim.cookDish(state, team).ok) actions++;
        }
      }
      const fighting = enemies.filter((enemy) => enemy.type !== 'commis' && army.some((unit) => distance(unit, enemy) < 200));
      const engaged = army.filter((unit) => !onCacheDuty(unit.id) && !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && unit.id !== scout && !raiders.has(unit.id) && fighting.some((enemy) => distance(unit, enemy) < 240));
      if (settings.micro && fighting.length && power(engaged) < power(fighting) * 0.6 && (!invaders.length || brutal && !invaders.some((enemy) => distance(enemy, base) < 220)) && state.time >= retreatUntil) {
        const retreating = engaged.filter((unit) => {
          const decisiveWaveMember = waveRoute?.ids.has(unit.id) && waveRoute.rebuildingBank;
          return !decisiveWaveMember || power(engaged) < power(fighting) * 0.25;
        });
        if (retreating.length) {
          retreatUntil = state.time + 12;
          for (const unit of retreating) deployed.delete(unit.id);
          Sim.order(state, retreating.map((unit) => unit.id), rally.x, rally.y, null, true);
          actions++;
        }
      }
      // After the opening raids, finish the game instead of cycling forever
      // between recapturable depots scattered across the enlarged map.
      const decisiveAttack = (metrics.waves >= 2 || state.time >= 480) &&
        (power(army) >= power(observedArmy) || saturated || state.rubies[team] >= 800 || state.time >= 600);
      // A siege launched at the cap keeps receiving reinforcements after losses.
      // A decisive wave with a rebuilding bank can sustain a siege before 12 min.
      // A siege held more than 90 s at an intermediate stage is stalled:
      // drop its route so the army regroups into a massed wave.
      const lastStage = waveRoute ? waveRoute.points.length - 1 : 0;
      const siegeStalled = waveRoute?.siege === true && waveRoute.index < lastStage && state.time - waveRoute.stageAt > 90;
      if (siegeStalled) {
        waveRoute = null;
      }
      if (waveRoute && brutal && (saturated && state.time >= 720 ||
        decisiveAttack && waveRoute.rebuildingBank && waveRoute.points.length > 1)) {
        waveRoute.siege = true;
      }
      const sustainedSiege = brutal && (waveRoute?.siege === true || saturated && state.time >= 720);
      const destination = (!decisiveAttack && [...remembered.values()].sort((a, b) => distance(a, state.bases[team]) - distance(b, state.bases[team]))[0]) || intelligence.bases[0] || { x: enemyBase.x, y: enemyBase.y };
      if (brutal && !(sustainedSiege && decisiveAttack && waveRoute) && !defending && lastWave > 0 && state.time - lastWave > waveTravelTime && lastRegroup < lastWave) {
        deployed.clear();
        Sim.order(state, army.filter((unit) => !onCacheDuty(unit.id) && !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && unit.id !== towerCapture?.unit).map((unit) => unit.id), rally.x, rally.y, null, false);
        lastRegroup = state.time;
      }
      const reinforcing = sustainedSiege && decisiveAttack && waveRoute && !defending && state.time >= retreatUntil &&
        army.some((unit) => waveRoute.ids.has(unit.id) && deployed.has(unit.id) && !unit.retreat);
      if (reinforcing) {
        const reinforcements = army.filter((unit) => !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && !deployed.has(unit.id) && !unit.retreat && unit.id !== scout && !raiders.has(unit.id));
        if (reinforcements.length) {
          const ids = reinforcements.map((unit) => unit.id);
          const point = waveRoute.points[waveRoute.index];
          Sim.order(state, ids, point.x, point.y, null, false);
          Sim.order(state, ids, point.x, point.y, null, false, true);
          for (const id of ids) {
            deployed.add(id);
            waveRoute.ids.add(id);
            if (cacheMission?.unit === id) abandonCache(state.time);
            returningFromCache.delete(id);
          }
          actions++;
        }
      }
      // Keep tower and cache collectors eligible: a ready wave takes priority.
      const reserve = army.filter((unit) => !onPantryDuty(unit.id) && !brazierUnits.has(unit.id) && !unit.devour && !deployed.has(unit.id) && unit.id !== scout && !raiders.has(unit.id) &&
        state.time - (lastDeparture.get(unit.id) ?? -Infinity) >= 10);
      // Assemble reinforcements before launching; wave sizes never grow beyond
      // the population cap. Surviving troops can regroup after a lost fight.
      const attackWindow = !settings.micro || state.time >= (brutal ? owned.length > 1 ? 180 : 220 : 210);
      const garrison = brutal && intelligence.seenAt !== null && state.time - intelligence.seenAt < 90 ? 2 : 0;
      // Keep the opening garrison for normal and relief assaults.
      const garrisonIds = new Set(army.slice(0, garrison).map((unit) => unit.id));
      const attackers = brutal ? reserve.slice(garrison) : reserve;
      // Measure all waves against the same Cuistots health baseline.
      const waveStrength = attackers.reduce((strength, unit) => strength + unit.hp / Sim.TYPES[unit.type].hp, 0);
      const enemyArmyCleared = brutal && state.time < counterUntil;
      const counterattack = brutal && (enemyArmyCleared || threats.length >= Math.max(3, knownArmy.size) && army.length > threats.length * 1.5) && attackers.length >= 5;
      // A visible army wipe lets a smaller wave leave while the garrison stays home.
      const minimumWaveStrength = enemyArmyCleared ? 5 : brutal ? Math.min(12, settings.wave + metrics.waves * 2) : settings.wave;
      const enoughTroops = waveStrength >= minimumWaveStrength && (attackWindow || counterattack);
      const overdue = lastWave > 0 && state.time - lastWave > waveTravelTime;
      const assembly = brutal ? attackers : reserve;
      const assembled = assembly.filter((unit) => distance(unit, rally) < 240).length >= assembly.length * 0.7;
      // Scattered reserves must actually receive a regroup order; waiting for
      // assembled alone can strand defenders at a distant expansion forever.
      if (overdue && !assembled && !defending && state.time >= retreatUntil && state.time - lastRegroup >= 12) {
        Sim.order(state, assembly.filter((unit) => !onCacheDuty(unit.id) && unit.id !== towerCapture?.unit).map((unit) => unit.id), rally.x, rally.y, null, false);
        lastRegroup = state.time;
        actions++;
      }
      if (waveRoute) {
        const members = army.filter((unit) => waveRoute.ids.has(unit.id) && deployed.has(unit.id) && !unit.retreat);
        const point = waveRoute.points[waveRoute.index];
        if (!members.length && ![...waveRoute.ids].some((id) => deployed.has(id) && feastMeals.has(id))) {
          waveRoute = null;
        } else if (members.length && members.filter((unit) => distance(unit, point) < 140).length >= members.length * 0.7 &&
          !(sustainedSiege && decisiveAttack && waveRoute.index === waveRoute.points.length - 1)) {
          waveRoute.index++;
          waveRoute.stageAt = state.time;
          if (waveRoute.index === waveRoute.points.length) {
            waveRoute = null;
          } else {
            const next = waveRoute.points[waveRoute.index];
            Sim.order(state, members.map((unit) => unit.id), next.x, next.y, null, false, true);
            actions++;
          }
        }
      }
      // At the population cap, launch even below the normal strength threshold.
      // Below the cap, elapsed travel time alone cannot launch weak Brutal reserves.
      const waveReady = (!brutal || attackers.length >= 5) && !defending && !recallingArmy &&
        !coveringEvacuation && state.time >= retreatUntil && assembled &&
        (enoughTroops || reserve.length > 0 && (saturated || !brutal && overdue));
      if (waveReady && launchAttack(state, attackers, destination, observedArmy, rebuildingBank)) {
        if (pantryRaid) actions += stopPantryRaid(state, army, rally);
        for (const unit of attackers) deployed.add(unit.id);
        actions++;
        counterUntil = 0;
        metrics.waves++;
        metrics.waveSizes.push(attackers.length);
        lastWave = state.time;
      }
      // Capture orders use retreat mode to reach the tower without chasing targets.
      if (difficulty !== 'facile') {
        const baseThreatened = coveringEvacuation || defending || threats.some((enemy) => distance(enemy, base) < 650);
        const waveHasPriority = forceWave || lastWave === state.time && metrics.waves > 0;
        if (towerCapture) {
          const unit = army.find((candidate) => candidate.id === towerCapture.unit);
          // A recent enemy hit distinguishes combat damage from brazier burns.
          const attacker = unit && unit.hp < towerCapture.previousHp
            ? enemies.filter((enemy) => enemy.lastAttackTargetId === unit.id &&
              enemy.lastAttackAt > towerCapture.checkedAt && distance(enemy, unit) < 200)
              .sort((a, b) => distance(a, unit) - distance(b, unit))[0]
            : null;
          if (unit) towerCapture.previousHp = unit.hp;
          towerCapture.checkedAt = state.time;
          const captured = towerCapture.tower.owner === team;
          const unsafe = observedArmy.some((enemy) => distance(enemy, towerCapture.tower) < 300);
          if (!unit || attacker || captured || baseThreatened || unsafe || waveHasPriority || deployed.has(unit.id)) {
            towerCapture = null;
            nextTowerCapture = captured && !attacker ? nextReaction : state.time + 30;
            if (unit && !deployed.has(unit.id) && !baseThreatened) {
              if (attacker) {
                towerAttacker = attacker;
                returningFromTower = unit.id;
                Sim.order(state, [unit.id], attacker.x, attacker.y, attacker, false);
              } else {
                Sim.order(state, [unit.id], rally.x, rally.y, null, false);
                if (captured) returningFromTower = unit.id;
              }
              actions++;
            }
          }
        }
        if (!towerCapture && !baseThreatened && !waveHasPriority &&
          state.time >= nextTowerCapture && state.time >= retreatUntil) {
          const tower = state.watchtowers.filter((candidate) => candidate.owner !== team)
            .sort((a, b) => distance(a, base) - distance(b, base))[0];
          if (tower && !observedArmy.some((enemy) => distance(enemy, tower) < 300)) {
            const unit = army.filter((candidate) => candidate.type !== 'hero' && !onCacheDuty(candidate.id) && !onPantryDuty(candidate.id) && !brazierUnits.has(candidate.id) && candidate.id !== scout && candidate.id !== returningFromTower &&
              !raiders.has(candidate.id) && !deployed.has(candidate.id) && !candidate.devour)
              .sort((a, b) => distance(a, tower) - distance(b, tower))[0];
            if (unit) {
              towerCapture = { tower, unit: unit.id, previousHp: unit.hp, checkedAt: state.time };
              Sim.order(state, [unit.id], tower.x, tower.y, null, true);
              actions++;
            }
          }
        }
        if (towerCapture) {
          const unit = army.find((candidate) => candidate.id === towerCapture.unit);
          if (distance(unit, towerCapture.tower) >= 60 && !unit.path.length) {
            Sim.order(state, [unit.id], towerCapture.tower.x, towerCapture.tower.y, null, true);
            actions++;
          }
        }
      }
      // One attempt per lighting; a ready wave and tower capture take priority.
      if (difficulty !== 'facile' && !brazierMission && !brazierUnits.size &&
        !defending && !threats.length && !forceWave && lastWave !== state.time &&
        state.time >= retreatUntil) {
        const foyer = state.braises.filter((candidate) => candidate.lit)
          .sort((a, b) => distance(a, base) - distance(b, base))[0];
        if (foyer && attemptedBrazierCycle !== state.braisesNextAt) {
          attemptedBrazierCycle = state.braisesNextAt;
          // Keep half the available soldiers in reserve.
          const available = army.filter((unit) => !onCacheDuty(unit.id) && !onPantryDuty(unit.id) && unit.id !== scout &&
            unit.id !== towerCapture?.unit && unit.id !== returningFromTower &&
            !raiders.has(unit.id) && !deployed.has(unit.id) && !unit.devour)
            .sort((a, b) => distance(a, foyer) - distance(b, foyer));
          const members = available.slice(0, Math.max(1, Math.min(3, Math.floor(available.length / 2))));
          const nearbyEnemies = observedArmy.filter((enemy) => distance(enemy, foyer) < 300);
          if (members.length && nearbyEnemies.length < members.length + 2) {
            brazierMission = { foyer };
            for (const unit of members) {
              brazierUnits.add(unit.id);
            }
            Sim.order(state, members.map((unit) => unit.id), foyer.x, foyer.y, null, false);
            actions++;
          }
        }
      }
      if (brazierMission) {
        const stranded = army.filter((unit) => brazierUnits.has(unit.id) && !returningBrazierUnits.has(unit.id) &&
          distance(unit, brazierMission.foyer) > 100 && !unit.path.length);
        if (stranded.length) {
          Sim.order(state, stranded.map((unit) => unit.id),
            brazierMission.foyer.x, brazierMission.foyer.y, null, false);
          actions++;
        }
      }
      if (difficulty !== 'facile' && !pantryRaid && state.time >= nextPantryRaid &&
        army.length >= 8 && !defending && !recallingArmy && !coveringEvacuation &&
        !pantryDefenders.size && !huntingCamp &&
        !waveReady && !forceWave && !(lastWave === state.time && metrics.waves > 0)) {
        const target = knownEnemyPantry ?? { x: Sim.W - ownPantry.x, y: Sim.H - ownPantry.y };
        const members = army.filter((unit) => unit.type !== 'hero' && availableForPantry(unit))
          .sort((a, b) => distance(a, target) - distance(b, target)).slice(0, 2);
        if (members.length === 2) {
          const ids = members.map((unit) => unit.id);
          const conserves = state.ingredients[team].conserves;
          pantryRaid = {
            ids: new Set(ids),
            initialConserves: conserves,
            lastConserves: conserves,
            lastGainAt: state.time,
          };
          Sim.order(state, ids, target.x, target.y, null, false);
          actions++;
        }
      }
      if (difficulty !== 'facile') {
        const baseThreatened = coveringEvacuation || defending || threats.some((enemy) => distance(enemy, base) < 650);
        const hunters = army.filter((unit) =>
          !onCacheDuty(unit.id) && !onPantryDuty(unit.id) && unit.id !== scout && !raiders.has(unit.id) && !brazierUnits.has(unit.id) &&
          unit.id !== towerCapture?.unit && unit.id !== returningFromTower);
        const enemyNearHunters = observedArmy.some((enemy) =>
          hunters.some((unit) => distance(unit, enemy) < 300));
        const waveHasPriority = forceWave || metrics.waves > 0 && lastWave === state.time;
        if (baseThreatened || enemyNearHunters || waveHasPriority || !hunters.length) {
          if (huntingCamp) {
            huntingCamp = null;
            nextHunt = state.time + 30;
            const interrupted = hunters.filter((unit) => !deployed.has(unit.id));
            for (const unit of interrupted) {
              const enemy = observedArmy.filter((candidate) => distance(unit, candidate) < 300)
                .sort((a, b) => distance(unit, a) - distance(unit, b))[0];
              const goal = enemy || rally;
              Sim.order(state, [unit.id], goal.x, goal.y, enemy || null, false);
              actions++;
            }
          }
        }
        if (huntingCamp && !state.monsters.some((monster) =>
          monster.hp > 0 && monster.camp === huntingCamp.name)) {
          huntingCamp = null;
          nextHunt = state.time + 30;
          for (const unit of hunters) {
            if (tryDevour(unit)) actions++;
          }
          const returning = hunters.filter((unit) => !unit.devour)
            .map((unit) => unit.id);
          Sim.order(state, returning, rally.x, rally.y, null, false);
          actions++;
        }
        const attacking = army.some((unit) => deployed.has(unit.id) || raiders.has(unit.id));
        // The hero replaces several recruits; its strength keeps the opening hunt viable.
        if (!huntingCamp && !baseThreatened && !enemyNearHunters &&
          !waveHasPriority && !attacking &&
          hunters.length + Number(hunters.some((unit) => unit.type === 'hero')) >= 6 &&
          state.time >= nextHunt && state.time >= retreatUntil) {
          huntingCamp = state.camps.filter((camp) =>
            state.monsters.some((monster) =>
              monster.hp > 0 && monster.camp === camp.name))
            .sort((a, b) => distance(a, base) - distance(b, base))[0] || null;
        }
        if (huntingCamp) {
          const prey = state.monsters.find((monster) =>
            monster.hp > 0 && !monster.returning && monster.camp === huntingCamp.name);
          for (const unit of hunters) {
            if (tryDevour(unit)) {
              actions++;
              continue;
            }
            if (prey && Sim.canSee(state, team, prey)) {
              if (unit.target !== prey) {
                Sim.order(state, [unit.id], prey.x, prey.y, prey, false);
                actions++;
              }
            } else if (!unit.path.length || unit.target) {
              Sim.order(state, [unit.id], huntingCamp.x, huntingCamp.y, null, false);
              actions++;
            }
          }
        }
      }
      if (cacheMission) {
        const { cache, unit: id } = cacheMission;
        const unit = army.find((candidate) => candidate.id === id);
        if (!unit || deployed.has(id)) {
          abandonCache(state.time);
        } else if (cache.readyAt > state.time || unsafeCaches.has(cache)) {
          if (cache.readyAt > state.time) {
            cacheMission = null;
          } else {
            abandonCache(state.time);
          }
          returningFromCache.add(id);
          Sim.order(state, [id], rally.x, rally.y, null, true);
          actions++;
        } else if (!unit.path.length && !unit.target && distance(unit, cache) >= 70) {
          Sim.order(state, [id], cache.x, cache.y, null, false);
          actions++;
        }
      }
      if (!cacheMission && readyCaches.length && state.time >= nextCacheAttempt &&
        !defending && !recallingArmy && !coveringEvacuation && !huntingCamp && !forceWave) {
        let cache = null;
        for (const candidate of readyCaches) {
          if (!unsafeCaches.has(candidate) && (!cache || distance(candidate, base) < distance(cache, base))) {
            cache = candidate;
          }
        }
        if (cache) {
          let collector = null;
          for (const unit of army) {
            // Leave retreating and badly wounded troops at the rally, including brazier survivors.
            if (unit.type === 'hero' || unit.retreat || unit.hp < unit.max * 0.5 ||
              !availableForPantry(unit) || waveRoute?.ids.has(unit.id)) continue;
            if (!collector || distance(unit, cache) < distance(collector, cache)) collector = unit;
          }
          if (collector) {
            cacheMission = { cache, unit: collector.id };
            Sim.order(state, [collector.id], cache.x, cache.y, null, false);
            actions++;
          }
        }
      }
      const visibleBase = Sim.canSee(state, team, state.bases[1 - team]) ? state.bases[1 - team] : null;
      if (!huntingCamp && !brutal && settings.micro && state.time > 180 && raiders.size < 3 && army.length >= 10) {
        for (const unit of [...army].sort((a, b) => Sim.stats(b.type, team, state).speed - Sim.stats(a.type, team, state).speed)) {
          if (raiders.size >= 3) break;
          if (onCacheDuty(unit.id) || onPantryDuty(unit.id) || brazierUnits.has(unit.id)) continue;
          if (unit.type !== 'archer' || raiders.has(unit.id) || unit.id === towerCapture?.unit || unit.id === returningFromTower) continue;
          raiders.add(unit.id);
          Sim.order(state, [unit.id], mines[1 - team].x, mines[1 - team].y, null, false);
          actions++;
        }
      }
      for (const id of raiders) {
        if (!army.some((unit) => unit.id === id)) raiders.delete(id);
      }
      const siege = decisiveAttack && visibleBase && army.filter((unit) => distance(unit, visibleBase) < 500).length >= 4;
      for (const unit of huntingCamp ? [] : army) {
        if (onCacheDuty(unit.id) || onPantryDuty(unit.id) || brazierUnits.has(unit.id)) continue;
        if (unit.id === towerCapture?.unit || unit.id === returningFromTower && !defending) continue;
        if (tryDevour(unit)) {
          actions++;
          continue;
        }
        // Once a real wave reaches the main, finish the siege rather than
        // chasing fresh defenders or abandoning every damaged assault.
        if (siege && distance(unit, visibleBase) < 300) {
          if (unit.target !== visibleBase || unit.retreat) {
            Sim.order(state, [unit.id], visibleBase.x, visibleBase.y, visibleBase, false);
            actions++;
          }
          continue;
        }
        const range = Sim.stats(unit.type, team, state).range;
        const guardingMain = garrisonIds.has(unit.id);
        const localInvaders = guardingMain ? invaders.filter((enemy) => distance(enemy, base) < 400) : invaders;
        if (localInvaders.length && (!brutal || !deployed.has(unit.id)) && !unit.retreat && (!brutal || state.time >= retreatUntil) && !enemies.some((enemy) => distance(unit, enemy) <= range)) {
          const invader = [...localInvaders].sort((a, b) => distance(unit, a) - distance(unit, b))[0];
          if (!enemies.includes(invader)) {
            const building = buildingAttacks.get(invader);
            if (!unit.attackDestination || distance(unit.attackDestination, building) > 55) {
              Sim.order(state, [unit.id], building.x, building.y, null, false);
              actions++;
            }
          } else if (unit.target !== invader) {
            Sim.order(state, [unit.id], invader.x, invader.y, invader, false);
            actions++;
          }
          continue;
        }
        const targets = [...enemies, ...(visibleBase ? [visibleBase] : [])]
          .filter((enemy) => distance(unit, enemy) <= range + (enemy.base ? 45 : 0))
          .sort((a, b) => (raiders.has(unit.id) || unit.id === scout ? Number(b.type === 'commis') - Number(a.type === 'commis') : 0) || a.hp - b.hp || a.id - b.id);
        if (brutal && unit.type === 'mage') {
          const splash = Sim.stats(unit.type, team, state).splash;
          const impact = (target) => enemies.reduce((sum, enemy) => sum + Number(distance(target, enemy) <= splash), 0);
          targets.sort((a, b) => impact(b) - impact(a) || a.hp - b.hp);
        }
        const threat = enemies.find((enemy) => distance(unit, enemy) < 180);
        const cover = army.some((ally) => ally.id !== unit.id && ally.hp >= ally.max * 0.25 && threat && distance(ally, threat) <= Sim.stats(ally.type, team, state).range + 75);
        const close = enemies.filter((enemy) => enemy.type !== 'commis' && distance(unit, enemy) < (unit.type === 'mage' ? 65 : brutal ? 100 : 90) && (unit.type === 'mage' || Sim.stats(enemy.type, enemy.team, state).range < range))
          .sort((a, b) => distance(unit, a) - distance(unit, b))[0];
        const wounded = unit.hp < unit.max * 0.25;
        if (settings.micro && range >= 100 && close && unit.cool > settings.reaction && !unit.retreat) {
          const gap = distance(unit, close) || 1;
          const step = brutal ? 30 : 65;
          Sim.order(state, [unit.id], unit.x + (unit.x - close.x) / gap * step, unit.y + (unit.y - close.y) / gap * step, null, true);
          actions++;
        } else if ((settings.micro || difficulty === 'normal') && wounded && threat && cover) {
          if (!unit.retreat) {
            Sim.disengage(state, [unit.id]);
            actions++;
          }
        } else if (targets.length && !unit.retreat) {
          if (unit.target !== targets[0]) {
            Sim.order(state, [unit.id], targets[0].x, targets[0].y, targets[0], false);
            actions++;
          }
        } else if (!unit.path.length && !unit.target && waveRoute?.ids.has(unit.id) && deployed.has(unit.id) && !unit.retreat) {
          const point = waveRoute.points[waveRoute.index];
          if (distance(unit, point) >= 140) {
            Sim.order(state, [unit.id], point.x, point.y, null, false, true);
            actions++;
          }
        } else if (!unit.path.length && !unit.target) {
          const victim = raiders.has(unit.id) ? enemies.filter((enemy) => enemy.type === 'commis').sort((a, b) => distance(unit, a) - distance(unit, b))[0] : null;
          const guardPost = guardingMain ? base : null;
          const goal = localInvaders[0] || guardPost || victim || (raiders.has(unit.id) ? mines[1 - team] : null) || (deployed.has(unit.id) || unit.id === scout ? destination : rally);
          Sim.order(state, [unit.id], goal.x, goal.y, victim || null, false);
          actions++;
        }
      }
      // Last, so defensive micro cannot replace the safety order this update.
      // This includes deployed troops and raiders, leaving only the garrison.
      if (forceWave && state.time - lastWave >= 120) {
        const reliefArmy = army.slice(garrison).filter((unit) =>
          !onPantryDuty(unit.id) && state.time - (lastDeparture.get(unit.id) ?? -Infinity) >= 10);
        if (reliefArmy.length && launchAttack(state, reliefArmy, enemyBase, observedArmy, rebuildingBank)) {
          if (pantryRaid) actions += stopPantryRaid(state, army, rally);
          brazierMission = null;
          brazierUnits.clear();
          returningBrazierUnits.clear();
          const ids = reliefArmy.map((unit) => unit.id);
          for (const id of ids) {
            deployed.add(id);
            raiders.delete(id);
          }
          retreatUntil = 0;
          counterUntil = 0;
          metrics.waves++;
          metrics.waveSizes.push(ids.length);
          lastWave = state.time;
          actions++;
        }
      }
      // Un ordre de déplacement annulerait le préavis de la Ruée.
      if (rats && difficulty !== 'facile' && !dodging.size) {
        const rush = commandeBond(state, team, RUEE, army, enemies);
        if (rush && !Sim.abilitySignals(state, team).some(signal =>
          signal.team !== team && Sim.inAbilityShape(signal.shape, rush))) {
          if (!Sim.castAbility(state, team, rush)) actions++;
        }
      }
      return actions;
    },
  };
}
