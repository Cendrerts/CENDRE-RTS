'use strict';
import {
  BUILDINGS,
  MAIN_LEVELS,
  BASE_PRODUCER,
  productionBuilding,
  buildingRecruits,
  baseSites as sideBaseSites,
  isDepotUnderConstruction,
  ensureSlots as syncSlots,
} from './slots.js';
import { createControlGroups } from './control-groups.js';
import { trackResourceSpend } from './resource-feedback.js';
import { BrigadeCuisine } from './cooks-config.js';
import { RatsGout } from './rats-config.js';
import {
  CAPACITES,
  spriteSize,
  unitTemplate,
  MOVING_RADII,
  RESTING_RADII,
  NEUTRAL_STATS,
  NEUTRAL_LEASH,
  EMBER_BURN_DAMAGE_PER_SECOND,
  REGEN,
  TOWER_BOOSTS,
  UPGRADES,
  SPELLS,
} from './equilibrage.js';
import { LIZARD_SPRITE_WIDTH } from './monster-sprites.js';
const W = 4000;
const H = 2200;
const CELL = 20;
// Les centres des camps sont alignés sur la grille, comme les points de route.
const LIZARD_SPACING = Math.ceil(LIZARD_SPRITE_WIDTH / CELL) * CELL;
const COLS = W / CELL;
const ROWS = H / CELL;
const NEUTRAL = -1;
const PRODUCTION_HP = 600;
const DEPOT_HP = 400;
const BASE_SITE_VISION = 180;
const PRODUCTION_VISION = 150;
const DEPOT_CONSTRUCTION_VISION = 130;
const FIELD_KITCHEN_VISION = 120;
const FIELD_KITCHEN_HP = 250;
const MINE_VISION = 105;
const DEFAULT_FACTIONS = ['cuistots', 'rats'];
function validFactions(factions) {
  return Array.isArray(factions) && factions.length === 2 &&
    DEFAULT_FACTIONS.includes(factions[0]) && DEFAULT_FACTIONS.includes(factions[1]);
}
function factionOf(state, team) {
  return (state?.factions ?? DEFAULT_FACTIONS)[team];
}
function isCooks(state, team) {
  return factionOf(state, team) === 'cuistots';
}
function isRats(state, team) {
  return factionOf(state, team) === 'rats';
}
function factionIndex(state, team) {
  return DEFAULT_FACTIONS.indexOf(factionOf(state, team));
}
function factionConfig(state, team) {
  return isRats(state, team) ? RatsGout : BrigadeCuisine;
}
// The optional state keeps existing callers on the default faction assignment.
function unitsFor(state, team) {
  return factionConfig(state, team).unites;
}
function unitBuilding(state, team, type) {
  return productionBuilding(buildingsFor(state, team), unitsFor(state, team), type);
}
function unitLimit(team, state) {
  return factionConfig(state, team).unitLimit;
}
function stats(type, team, state) {
  if (team === NEUTRAL) return NEUTRAL_STATS[type] ?? NEUTRAL_STATS.sanglier;
  return unitsFor(state, team)[type];
}
function unitStats(state, entity) {
  if (!entity || entity.base || entity.structure || !entity.type) return undefined;
  return stats(entity.type, entity.team, state);
}
function canHit(state, attacker, target) {
  if (!target) return false;
  if (!unitStats(state, target)?.air) return true;
  return unitStats(state, attacker)?.antiAir === true;
}
function baseSites(state, team) {
  const sites = sideBaseSites(state, team);
  sites[0].name = MAIN_LEVELS[(state.bases[team].niveau ?? 1) - 1].names[factionIndex(state, team)];
  return sites;
}
function neutralReward(type) {
  switch (type) {
    case 'sanglier':
      return { viande: 15, epices: 0, conserves: 0 };
    case 'lezard':
      return { viande: 0, epices: 8, conserves: 0 };
    case 'goinfre':
      return { viande: 30, epices: 0, conserves: 20 };
    default:
      return { viande: 0, epices: 0, conserves: 0 };
  }
}
const RULES = {
  towerRadius: 90,
  towerCapture: 4,
  towerVision: 420,
  cacheCapture: 5,
  forestDamage: 2,
  forestReveal: 80,
  mineCost: 120,
  depotConstructionTime: 30,
  mineReserve: 30000,
  harvestTime: 3,
  harvestSpeed: 60,
};
// All dimensions are world pixels; the collision grid is shared with the server.
const baseApproach = [[450, 1750], [760, 1750], [960, 1550], [1100, 1550]];
const enemyApproach = baseApproach.map(([x, y]) => [W - x, H - y]).reverse();
const lanes = [
  { name: 'centre', width: 440, points: [...baseApproach, [1420, 750], [1660, 750], [2000, 1100], [2340, 1450], [2580, 1450], ...enemyApproach] },
  { name: 'nord', width: 180, points: [...baseApproach, [1300, 850], [1500, 450], [2000, 450], ...enemyApproach] },
  { name: 'sud', width: 180, points: [...baseApproach, [2000, 1750], [2500, 1750], [2700, 1350], ...enemyApproach] },
];
const passages = [
  { name: 'nord-ouest', width: 140, points: [[650, 850], [1300, 850]] },
  { name: 'nord-est', width: 140, points: [[1800, 450], [1800, 850]] },
  { name: 'sud-est', width: 140, points: [[3350, 1350], [2700, 1350]] },
  { name: 'sud-ouest', width: 140, points: [[2200, 1750], [2200, 1350]] },
];
const reservedSites = [
  { name: 'tour-nord', x: 1800, y: 650 },
  { name: 'tour-sud', x: 2200, y: 1550 },
  { name: 'camp-nord-ouest', x: 450, y: 1300, espece: 'sanglier' },
  { name: 'camp-sud-est', x: 3550, y: 900, espece: 'sanglier' },
  { name: 'camp-nord-est', x: 1600, y: 200, espece: 'sanglier' },
  { name: 'camp-sud-ouest', x: 2400, y: 2000, espece: 'sanglier' },
  { name: 'camp-chemin-centre-ouest', x: 1540, y: 750, espece: 'sanglier' },
  { name: 'camp-chemin-centre-est', x: 2460, y: 1450, espece: 'sanglier' },
  { name: 'camp-chemin-nord', x: 1750, y: 450, espece: 'sanglier' },
  { name: 'camp-chemin-sud', x: 2250, y: 1750, espece: 'sanglier' },
  { name: 'camp-chemin-nord-est', x: 2450, y: 550, espece: 'lezard' },
  { name: 'camp-chemin-sud-ouest', x: 1550, y: 1650, espece: 'lezard' },
  { name: 'braises-ouest', x: 950, y: 850 },
  { name: 'braises-est', x: 3050, y: 1350 },
];
const veinCamp = {
  name: 'camp-veine',
  x: 2000,
  y: 1100,
  respawnDelay: 240,
  members: [
    { type: 'goinfre', dx: 0, dy: -70 },
    { type: 'sanglier', dx: -70, dy: 0 },
    { type: 'sanglier', dx: 70, dy: 0 },
  ],
};
function segmentDistance(x, y, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ratio = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - a[0] - ratio * dx, y - a[1] - ratio * dy);
}
function onRoute(x, y, points, width) {
  return points.slice(1).some((point, index) => segmentDistance(x, y, points[index], point) < width / 2);
}
function homeTerrain(x, y) {
  // The chamber and natural pocket have no other opening through their walls.
  if (x < 820 && y > 1460) {
    return (x >= 120 && x < 680 && y >= 1520 && y < 2100) || (x >= 680 && y >= 1670 && y < 1830);
  }
  if (x >= 800 && x < 1120 && y > 1260) {
    return (x >= 820 && x < 1020 && y >= 1380 && y < 1860) ||
      (x >= 1020 && y >= 1400 && y < 1700);
  }
  return null;
}
// Keep the outer branches serving the four connectors and the side pockets.
const outerBranch = [[1100, 1550], [650, 1100], [650, 450], [2000, 450]];
const centralCorridor = [
  [1100, 1550], [1300, 1550], [1300, 850], [2000, 850],
  [2000, 1350], [2700, 1350], [2700, 650], [2900, 650],
];
const peripheralGroves = [[240, 360, 110, 140], [1100, 120, 140, 70], [2300, 120, 180, 70]];
function traversable(x, y) {
  const home = homeTerrain(x, y);
  if (home !== null) return home;
  const away = homeTerrain(W - x, H - y);
  if (away !== null) return away;
  if (lanes.slice(1).some((lane) => onRoute(x, y, lane.points.slice(3, -3), lane.width))) return true;
  // Broad shared approaches leave 440 px around the offset central entrances.
  if ((x >= 1120 && x < 1680 && y >= 360 && y < 800) ||
      (x > 2320 && x <= 2880 && y > 1400 && y <= 1840)) return true;
  // Offset entrances force the central approach around both forest walls.
  if ((x >= 1520 && x < 1640 && y >= 800 && y < 1900) ||
      (x > 2360 && x <= 2480 && y > 300 && y <= 1400)) return false;
  if (x >= 1640 && x < 2360 && y >= 840 && y < 1360) return true;
  if (onRoute(x, y, outerBranch, 180) ||
      onRoute(W - x, H - y, outerBranch, 180)) return true;
  if (onRoute(x, y, centralCorridor, 440)) return true;
  if (passages.some((passage) => onRoute(x, y, passage.points, passage.width))) return true;
  if (onRoute(x, y, baseApproach.slice(2), 300) || onRoute(x, y, enemyApproach.slice(0, 2), 300)) return true;
  if (peripheralGroves.some(([gx, gy, rx, ry]) =>
    ((x - gx) / rx) ** 2 + ((y - gy) / ry) ** 2 < 1 ||
    ((W - x - gx) / rx) ** 2 + ((H - y - gy) / ry) ** 2 < 1)) return false;
  // Broad side clearings break up the forest. Narrow strips retain the flank
  // corridors; the openings at their ends lead into these optional pockets.
  if ((x < 500 && y < 1260) || (x > 3500 && y > 940)) return true;
  if ((y < 300 && x < 2920) || (y > 1900 && x > 1080)) return true;
  if ((x > 760 && x < 1760 && y > 960 && y < 1240) ||
      (x < 3240 && x > 2240 && y < 1240 && y > 960)) return true;
  if (reservedSites.some((site) => !site.name.startsWith('tour-') &&
    !site.name.startsWith('camp-chemin-') &&
    Math.hypot(x - site.x, y - site.y) < 180)) return true;
  return false;
}
// Concealing groves use the existing artwork and rules.
const groves = [
  { x: 1450, y: 1100, rx: 90, ry: 60 },
  { x: 2550, y: 1100, rx: 90, ry: 60 },
];
const walk = new Uint8Array(COLS * ROWS);
for (let y = 0; y < ROWS; y++) {
  for (let x = 0; x < COLS; x++) {
    walk[y * COLS + x] = traversable(x * CELL + CELL / 2, y * CELL + CELL / 2) ? 1 : 0;
  }
}
const routePrev = new Int32Array(walk.length);
const routeQueue = new Int32Array(walk.length);
const routeStamp = new Uint32Array(walk.length);
const routeDirections = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];
let routeGeneration = 0;

function nearest(x, y) {
  if (x >= 0 && x < W && y >= 0 && y < H && x % CELL !== 0 && y % CELL !== 0) {
    const cell = Math.floor(y / CELL) * COLS + Math.floor(x / CELL);
    if (walk[cell]) return cell;
  }
  let best = -1,
    d = Infinity;
  for (let i = 0; i < walk.length; i++)
    if (walk[i]) {
      let dx = (i % COLS) * CELL + 10 - x,
        dy = Math.floor(i / COLS) * CELL + 10 - y,
        dd = dx * dx + dy * dy;
      if (dd < d) {
        d = dd;
        best = i;
      }
    }
  return best;
}
function route(x, y, tx, ty, search = null) {
  const start = nearest(x, y);
  const end = nearest(tx, ty);
  if (start === end || start === -1 || end === -1) return [];
  // Les places d'une même formation partent toutes du point visé.
  // Reprendre le parcours en largeur là où la place précédente l'a arrêté.
  let head = 0;
  let tail = 1;
  if (search && search.generation === routeGeneration && search.start === start) {
    head = search.head;
    tail = search.tail;
  } else {
    routeGeneration = (routeGeneration + 1) >>> 0;
    if (routeGeneration === 0) {
      routeStamp.fill(0);
      routeGeneration = 1;
    }
    routeQueue[0] = start;
    routeStamp[start] = routeGeneration;
  }
  const generation = routeGeneration;
  while (head < tail && routeStamp[end] !== generation) {
    const i = routeQueue[head++];
    const ix = i % COLS;
    const iy = Math.floor(i / COLS);
    for (let direction = 0; direction < routeDirections.length; direction += 2) {
      const dx = routeDirections[direction];
      const dy = routeDirections[direction + 1];
      const nx = ix + dx;
      const ny = iy + dy;
      const n = ny * COLS + nx;
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS || !walk[n] || routeStamp[n] === generation) continue;
      if (dx && dy && (!walk[i + dx] || !walk[i + dy * COLS])) continue;
      routePrev[n] = i;
      routeStamp[n] = generation;
      routeQueue[tail++] = n;
    }
  }
  if (search) {
    search.start = start;
    search.generation = generation;
    search.head = head;
    search.tail = tail;
  }
  if (routeStamp[end] !== generation) return [];
  const out = [];
  for (let n = end; n !== start; n = routePrev[n]) {
    out.push({ x: (n % COLS) * CELL + 10, y: Math.floor(n / COLS) * CELL + 10 });
  }
  return out.reverse();
}
function forest(u) {
  return groves.some((grove) => ((u.x - grove.x) / grove.rx) ** 2 + ((u.y - grove.y) / grove.ry) ** 2 < 1);
}
function configureIncome(s, team, bonus) {
  if (!s.incomeMultiplier) s.incomeMultiplier = [1, 1];
  s.incomeMultiplier[team] = 1 + bonus;
}
function createBraises() {
  return reservedSites.filter((site) => site.name.startsWith('braises-')).map((site) => ({
    ...site,
    lit: false,
    holder: NEUTRAL,
    nextTickAt: null,
  }));
}
function ingredientStock(viande = 0) {
  return { viande, epices: 0, conserves: 0 };
}
function braisesTick(s, dt) {
  let cursor = s.time - dt;
  while (cursor < s.time - 1e-9) {
    while (cursor + 1e-9 >= s.braisesNextAt) {
      for (const foyer of s.braises) {
        foyer.lit = !foyer.lit;
        foyer.holder = NEUTRAL;
        foyer.nextTickAt = null;
      }
      s.braisesNextAt += s.braises[0].lit ? 60 : 90;
    }
    const end = Math.min(s.time, s.braisesNextAt);
    for (const foyer of s.braises) {
      if (!foyer.lit) continue;
      const nearby = [...s.units, ...s.monsters].filter((unit) => unit.hp > 0 &&
        Math.hypot(unit.x - foyer.x, unit.y - foyer.y) <= 150);
      const military = nearby.filter((unit) => unit.type !== 'commis');
      const first = military.some((unit) => unit.team === 0);
      const second = military.some((unit) => unit.team === 1);
      const holder = first !== second ? (first ? 0 : 1) : NEUTRAL;
      if (holder !== foyer.holder || holder === NEUTRAL) {
        foyer.nextTickAt = holder === NEUTRAL ? null : cursor + 5;
      }
      foyer.holder = holder;
      // A dead defender cannot keep cooking until the end of a long step.
      const survival = military.filter((unit) => unit.team === holder)
        .reduce((longest, unit) => Math.max(longest, isCooks(s, unit.team) ? Infinity : unit.hp / EMBER_BURN_DAMAGE_PER_SECOND), 0);
      while (foyer.nextTickAt !== null && foyer.nextTickAt <= Math.min(end, cursor + survival) + 1e-9) {
        s.ingredients[holder].epices += isCooks(s, holder) ? 3 : 6;
        foyer.nextTickAt += 5;
      }
      for (const unit of nearby) {
        if (!isCooks(s, unit.team)) {
          applyDamage(s, unit, EMBER_BURN_DAMAGE_PER_SECOND * (end - cursor), null, end);
        }
      }
      if (holder !== NEUTRAL && !nearby.some((unit) => unit.team === holder && unit.type !== 'commis' && unit.hp > 0)) {
        foyer.holder = NEUTRAL;
        foyer.nextTickAt = null;
      }
    }
    cursor = end;
  }
  // Apply the visible transition at its exact timestamp, without burning retroactively.
  if (s.time + 1e-9 >= s.braisesNextAt) {
    for (const foyer of s.braises) {
      foyer.lit = !foyer.lit;
      foyer.holder = NEUTRAL;
      foyer.nextTickAt = null;
    }
    s.braisesNextAt += s.braises[0].lit ? 60 : 90;
  }
}
function createWatchtowers() {
  return reservedSites.filter((site) => site.name.startsWith('tour-')).map((site) => ({
    ...site,
    owner: NEUTRAL,
    capturingTeam: NEUTRAL,
    progress: 0,
    losses: [0, 0],
  }));
}
function watchtowersTick(s, dt) {
  for (const tower of s.watchtowers) {
    const nearby = s.units.filter((unit) => unit.hp > 0 && unit.type !== 'commis' &&
      (unit.team === 0 || unit.team === 1) && Math.hypot(unit.x - tower.x, unit.y - tower.y) < RULES.towerRadius);
    const first = nearby.some((unit) => unit.team === 0);
    const second = nearby.some((unit) => unit.team === 1);
    const team = first !== second ? (first ? 0 : 1) : NEUTRAL;
    if (team === NEUTRAL || team === tower.owner) {
      tower.progress = 0;
      tower.capturingTeam = NEUTRAL;
      continue;
    }
    if (tower.capturingTeam !== team) tower.progress = 0;
    tower.capturingTeam = team;
    tower.progress = Math.min(RULES.towerCapture, tower.progress + dt);
    if (tower.progress + 1e-9 >= RULES.towerCapture) {
      if (tower.owner !== NEUTRAL) tower.losses[tower.owner]++;
      tower.owner = team;
      tower.progress = 0;
      tower.capturingTeam = NEUTRAL;
      visibility(s);
    }
  }
}
function createCaches() {
  return [
    { name: 'cache-nord', x: 2000, y: 250 },
    { name: 'cache-sud', x: 2000, y: 1950 },
  ].map((site) => ({ ...site, readyAt: 180, capturingTeam: NEUTRAL, progress: 0 }));
}

function cachesTick(s, dt) {
  for (const cache of s.caches) {
    const elapsed = Math.min(dt, s.time - cache.readyAt);
    if (elapsed <= 0) continue;
    const present = [false, false];
    for (const unit of s.units) {
      if (unit.hp <= 0 || unit.type === 'commis' || (unit.team !== 0 && unit.team !== 1)) continue;
      if (Math.hypot(unit.x - cache.x, unit.y - cache.y) < 70) present[unit.team] = true;
      if (present[0] && present[1]) break;
    }
    let team = NEUTRAL;
    if (present[0] !== present[1]) team = present[0] ? 0 : 1;
    if (team !== cache.capturingTeam || team === NEUTRAL) cache.progress = 0;
    cache.capturingTeam = team;
    if (team === NEUTRAL) continue;
    cache.progress += elapsed;
    if (cache.progress + 1e-9 < RULES.cacheCapture) continue;
    s.ingredients[team].conserves += 10;
    s.cacheCollectedAt[team] = s.time;
    cache.readyAt = s.time + 150;
    cache.capturingTeam = NEUTRAL;
    cache.progress = 0;
  }
}
const PANTRY_CAPACITY = 40;
const PANTRY_REFILL_PERIOD = 6;
const PANTRY_REFILL_AMOUNT = 1;
const PANTRY_RAID_RADIUS = 110;
const PANTRY_RAID_RATE = 2;

function createPantries() {
  const x = 870;
  const y = 1630;
  return [{ x, y, stock: 0 }, { x: W - x, y: H - y, stock: 0 }];
}
function createPantryTimers(time) {
  return [0, 1].map(() => ({
    refillAt: time + PANTRY_REFILL_PERIOD,
    lastAlertAt: null,
    raidTime: {},
  }));
}
function pantryRaiders(s, owner, pantry, fighting) {
  if (pantry.stock <= 0) return [];
  const raiders = [];
  for (const unit of s.units) {
    if (unit.team !== 1 - owner || unit.hp <= 0 || unit.type === 'commis' || unit.type === 'sanglier') continue;
    if (fighting.has(unit.id)) continue;
    if (Math.hypot(unit.x - pantry.x, unit.y - pantry.y) >= PANTRY_RAID_RADIUS) continue;
    raiders.push(unit);
    if (raiders.length === 3) break;
  }
  return raiders;
}
function refillPantries(s) {
  for (const [owner, pantry] of s.pantries.entries()) {
    const timers = s.pantryTimers[owner];
    while (s.time + 1e-9 >= timers.refillAt) {
      pantry.stock = Math.min(PANTRY_CAPACITY, pantry.stock + PANTRY_REFILL_AMOUNT);
      timers.refillAt += PANTRY_REFILL_PERIOD;
    }
  }
}
function pantriesTick(s, dt, fighting) {
  for (const [owner, pantry] of s.pantries.entries()) {
    const timers = s.pantryTimers[owner];
    const previousRaidTime = timers.raidTime;
    timers.raidTime = {};

    let stolen = 0;
    for (const unit of pantryRaiders(s, owner, pantry, fighting)) {
      const elapsed = (previousRaidTime[unit.id] || 0) + dt;
      const seconds = Math.floor(elapsed + 1e-9);
      timers.raidTime[unit.id] = elapsed - seconds;
      const amount = Math.min(pantry.stock, seconds * PANTRY_RAID_RATE);
      pantry.stock -= amount;
      s.ingredients[unit.team].conserves += amount;
      stolen += amount;
    }
    if (stolen > 0 && s.time - (timers.lastAlertAt ?? -Infinity) + 1e-9 >= 10) {
      timers.lastAlertAt = s.time;
      pushDamageEvent(s, { x: pantry.x, y: pantry.y, team: owner, time: s.time, kind: 'pantryRaid' });
    }
  }
}
const tutorialStates = new WeakMap();
const TUTORIAL_CAMP_DISTANCE = 400;

function createTutorial(factions, chapter = 1) {
  const state = create({ factions, tutorial: true });
  if (chapter === 2 && isCooks(state, 0)) {
    tutorialStates.set(state, { served: { tour: {}, campagne: {} } });
    // Keep the objectives on the road out of the base for this chapter.
    const camp = state.camps.find(({ name }) => name === 'camp-nord-ouest');
    state.monsters = state.monsters.filter((monster) => monster.camp !== camp.name);
    Object.assign(camp, { x: 1070, y: 1510 });
    spawnCamp(state, camp);
    Object.assign(state.braises[0], { x: 1130, y: 1190 });
    Object.assign(state.caches[1], { x: 1130, y: 950 });
    for (let index = 0; index < 6; index++) spawn(state, 'knight', 0);
    visibility(state);
  }
  return state;
}

function isCookingTutorial(state) {
  return Boolean(tutorialStates.get(state));
}

function tutorialServings(state, at, dish) {
  return tutorialStates.get(state)?.served[at]?.[dish] ?? 0;
}

function recordTutorialServing(state, team, dish, cooking) {
  const lesson = tutorialStates.get(state);
  if (!lesson || team !== 0) return;
  const served = lesson.served[cooking.at ?? 'tour'];
  served[dish] = (served[dish] ?? 0) + 1;
}

function prepareTutorialCooking(state, { dish, foyer, cache, campaign = false }) {
  if (!isCookingTutorial(state)) return;
  if (foyer && state.braises.includes(foyer)) {
    foyer.lit = true;
    state.braisesNextAt = Infinity;
  }
  if (cache && state.caches.includes(cache)) cache.readyAt = state.time;
  if (!dish) return;

  const recipe = COMBINED_DISHES[dish];
  const cost = recipe ? { ...COMBINED_DISH_COST, conserves: recipe.conserves ?? 0 } : { viande: 40 };
  const stock = state.ingredients[0];
  for (const [resource, amount] of Object.entries(cost)) {
    stock[resource] = Math.max(stock[resource], amount);
  }
  while (recipe && state.bases[0].niveau < recipe.level) finishMainUpgrade(state.bases[0]);
  if (campaign) {
    const needed = stats('hero', 0, state).cost + FIELD_KITCHEN_COST;
    state.rubies[0] = Math.max(state.rubies[0], needed);
  }
}

function tutorialCampFarEnough(state, point) {
  const base = state.bases[0];
  return Math.hypot(point.x - base.x, point.y - base.y) >= TUTORIAL_CAMP_DISTANCE;
}

function isTutorial(state) {
  return tutorialStates.has(state);
}

function grantTutorialRubies(state, amount) {
  if (isTutorial(state)) state.rubies[0] += amount;
}

function finishTutorialConstruction(state, slotId) {
  if (!isTutorial(state)) return;
  const slot = state.slots[0].find(({ id }) => id === slotId);
  if (isUnderConstruction(state, slot)) slot.batiment.readyAt = state.time;
}

function finishTutorialUpgrade(state) {
  if (isTutorial(state) && state.bases[0].readyAt != null) finishMainUpgrade(state.bases[0]);
}

function create({ factions = DEFAULT_FACTIONS, tutorial = false } = {}) {
  if (!validFactions(factions)) throw new TypeError('Deux factions valides sont nécessaires.');
  let s = {
    factions: [...factions],
    matchCounters: [emptyMatchCounters(), emptyMatchCounters()],
    queues: [[], []],
    upgrades: createUpgrades(),
    controlGroups: createControlGroups(),
    time: 0,
    id: 0,
    rubies: [100, 100],
    ingredients: [ingredientStock(), ingredientStock()],
    pantries: createPantries(),
    pantryTimers: createPantryTimers(0),
    ragout: { readyAt: null, expiresAt: 0 },
    towerBoost: [{ until: 0, readyAt: 0 }, { until: 0, readyAt: 0 }],
    fieldKitchens: [null, null],
    fieldKitchenReadyAt: 0,
    festin: { readyAt: null },
    roti: { readyAt: null },
    bouillon: { readyAt: null },
    banquet: { readyAt: null },
    peste: { readyAt: null },
    monsterId: 0,
    monsters: [],
    corpses: [],
    devourEvents: [],
    camps: [...reservedSites.filter((site) => site.name.startsWith('camp-')), structuredClone(veinCamp)]
      .map((camp) => ({ ...camp, respawnAt: null })),
    incomeMultiplier: [1, 1],
    units: [],
    shots: [],
    splashImpacts: [],
    damageEvents: [],
    winner: null,
    aiClock: 0,
    fogClock: 0,
    bases: [
      { x: 450, y: 1750, team: 0, hp: 1500, max: 1500, base: true, niveau: 1 },
      { x: 3550, y: 450, team: 1, hp: 1500, max: 1500, base: true, niveau: 1 },
    ],
    watchtowers: createWatchtowers(),
    caches: createCaches(),
    cacheCollectedAt: [null, null],
    braises: createBraises(),
    braisesNextAt: 240,
    mines: [
      { x: 535, y: 1770, owner: 0, name: 'Mine de la Braise', boost: false },
      { x: 3465, y: 430, owner: 1, name: 'Mine du Voile', boost: false },
      { x: 940, y: 1550, owner: -1, name: 'Naturelle de la Braise', boost: false, site: { x: 860, y: 1550 } },
      { x: 3060, y: 650, owner: -1, name: 'Naturelle du Voile', boost: false, site: { x: 3140, y: 650 } },
      { x: 2000, y: 1100, owner: -1, name: 'Veine riche', boost: true, site: { x: 2052, y: 1224 } },
      { x: 650, y: 410, owner: -1, name: 'Flanc nord — ouest', boost: false, site: { x: 650, y: 490 } },
      { x: 3350, y: 1790, owner: -1, name: 'Flanc sud — est', boost: false, site: { x: 3350, y: 1710 } },
      { x: 1440, y: 450, owner: -1, name: 'Flanc nord — est', boost: false, site: { x: 1360, y: 450 } },
      { x: 2560, y: 1750, owner: -1, name: 'Flanc sud — ouest', boost: false, site: { x: 2640, y: 1750 } },
    ],
    visible: [new Uint8Array(walk.length), new Uint8Array(walk.length)],
    explored: [new Uint8Array(walk.length), new Uint8Array(walk.length)],
  };
  grantSlowSpell(s);
  for (const mine of s.mines) mine.remaining = RULES.mineReserve;
  for (const camp of s.camps) spawnCamp(s, camp);
  if (tutorial) tutorialStates.set(s, null);
  spawn(s, 'commis', 0);
  if (!tutorial) spawn(s, 'commis', 1);
  ensureSlots(s);
  visibility(s);
  return s;
}
// Monsters use IDs, never object references, for targets across saved ticks.
function spawnCamp(s, camp) {
  const offsets = camp.espece === 'lezard' ? [-LIZARD_SPACING, 0, LIZARD_SPACING] : [-24, 24];
  const members = camp.members ?? offsets.map((dx) => ({ type: camp.espece, dx, dy: 0 }));
  for (const { type, dx, dy } of members) {
    const { hp } = stats(type, NEUTRAL);
    const x = camp.x + dx;
    const y = camp.y + dy;
    s.monsters.push({
      // Army IDs also determine collision ties; keep their sequence unchanged.
      id: --s.monsterId,
      type,
      team: NEUTRAL,
      camp: camp.name,
      x,
      y,
      ...(type === 'lezard' ? { home: { x, y } } : {}),
      hp,
      max: hp,
      cool: 0,
      path: [],
      targetId: null,
      returning: false,
    });
  }
  camp.respawnAt = null;
}
function returnMonster(monster, home) {
  monster.returning = true;
  monster.targetId = null;
  monster.lastAttackAt = undefined;
  monster.hp = monster.max;
  monster.path = route(monster.x, monster.y, home.x, home.y);
}
function monstersTick(s, dt) {
  for (const monster of s.monsters) {
    if (monster.hp <= 0) continue;
    const camp = s.camps.find((camp) => camp.name === monster.camp);
    const home = monster.home ?? camp;
    const { speed, range, rate, damage, aggro } = stats(monster.type, NEUTRAL);
    monster.cool -= dt;
    if (Math.hypot(monster.x - camp.x, monster.y - camp.y) > NEUTRAL_LEASH) {
      returnMonster(monster, home);
    }
    if (monster.returning) {
      const burning = s.braises.some((foyer) => foyer.lit &&
        Math.hypot(monster.x - foyer.x, monster.y - foyer.y) <= 150);
      if (!burning) monster.hp = monster.max;
      const point = monster.path[0] || home;
      const distance = Math.hypot(point.x - monster.x, point.y - monster.y);
      const step = Math.min(distance, speed * dt);
      if (distance) moveSafely(monster, (point.x - monster.x) / distance * step, (point.y - monster.y) / distance * step);
      if (distance <= step) monster.path.shift();
      if (Math.hypot(monster.x - home.x, monster.y - home.y) < 2) monster.returning = false;
      continue;
    }
    let target = s.units.find((unit) => unit.id === monster.targetId && unit.hp > 0);
    if (target && !canHit(s, monster, target)) {
      monster.path = [];
      target = null;
    }
    if (!target) {
      target = s.units.find((unit) => unit.hp > 0 &&
        Math.hypot(unit.x - camp.x, unit.y - camp.y) < aggro && canHit(s, monster, unit));
    }
    monster.targetId = target?.id ?? null;
    if (!target) continue;
    const distance = Math.hypot(target.x - monster.x, target.y - monster.y);
    if (distance <= range) {
      if (monster.cool <= 0) {
        monster.cool = rate;
        monster.lastAttackTargetId = target.id;
        monster.lastAttackAt = s.time;
        applyDamage(s, target, damage, monster);
      }
    } else {
      // Route around walls so the leash also works near the clearing edge.
      if (!monster.path.length || monster.repathAt <= s.time) {
        monster.path = route(monster.x, monster.y, target.x, target.y);
        monster.repathAt = s.time + 0.5;
      }
      const point = monster.path[0];
      if (!point) continue;
      const length = Math.hypot(point.x - monster.x, point.y - monster.y);
      const step = Math.min(length, speed * dt);
      if (length) moveSafely(monster, (point.x - monster.x) / length * step, (point.y - monster.y) / length * step);
      if (length <= step) monster.path.shift();
      if (Math.hypot(monster.x - camp.x, monster.y - camp.y) > NEUTRAL_LEASH) returnMonster(monster, home);
    }
  }
  s.monsters = s.monsters.filter((monster) => monster.hp > 0);
  for (const camp of s.camps) {
    if (s.monsters.some((monster) => monster.camp === camp.name)) continue;
    if (camp.respawnAt === null) camp.respawnAt = s.time + (camp.respawnDelay ?? 120);
    if (s.time >= camp.respawnAt) spawnCamp(s, camp);
  }
}
// Resolve the persistent structure, since producers() returns presentation copies.
function rallyBuilding(s, team, buildingId) {
  if (buildingId === 'main_' + team) return s.bases[team];
  const mine = s.mines.find((mine, index) =>
    buildingId === 'mine_' + index && mine.depot && mine.owner === team && !isDepotUnderConstruction(mine));
  if (mine) return mine.site;
  const slot = s.slots?.[team]?.find((slot) => slot.id === buildingId && slot.occupe && !isUnderConstruction(s, slot));
  return slot?.batiment?.type === researchBuilding(s, team)?.id ? null : slot;
}
function setRally(s, team, command) {
  if (s.winner !== null) return false;
  const ids = Array.isArray(command.buildingIds) ? command.buildingIds : [command.buildingId];
  const buildings = [...new Set(ids)].map((id) => rallyBuilding(s, team, id)).filter(Boolean);
  if (!buildings.length) return false;
  let rally;
  if (command.mineIndex !== undefined) {
    if (!Number.isInteger(command.mineIndex) || !availableMine(s, command.mineIndex, team)) return false;
    rally = { mineIndex: command.mineIndex };
  } else if (command.unitId !== undefined) {
    const unit = s.units.find((unit) => unit.id === command.unitId && unit.team === team && unit.hp > 0);
    if (!unit) return false;
    rally = { unitId: unit.id };
  } else {
    if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) return false;
    rally = { x: Math.max(0, Math.min(W, command.x)), y: Math.max(0, Math.min(H, command.y)) };
  }
  for (const building of buildings) {
    building.rally = { ...rally };
  }
  return true;
}
function rallyPoint(s, rally) {
  if (!rally) return null;
  if (rally.mineIndex !== undefined) return s.mines[rally.mineIndex];
  if (rally.unitId !== undefined) return s.units.find((unit) => unit.id === rally.unitId && unit.hp > 0);
  return rally;
}
function applyRally(s, unit, origin) {
  const rally = rallyBuilding(s, unit.team, origin?.id)?.rally;
  const point = rallyPoint(s, rally);
  if (!point) return;
  const workerGroundRally = unit.type === 'commis' &&
    rally.mineIndex === undefined && rally.unitId === undefined;
  order(s, [unit.id], point.x, point.y, null, workerGroundRally);
  if (rally.mineIndex !== undefined && unit.type === 'commis' && availableMine(s, rally.mineIndex, unit.team)) {
    assignHarvest(s, unit, rally.mineIndex);
  } else if (rally.unitId !== undefined && point.team === unit.team) {
    unit.followId = point.id;
    unit.attackDestination = null;
  }
}
function spawn(s, type, team, origin = null) {
  let b = origin || s.bases[team],
    n = s.units.filter((u) => u.team === team).length,
    i = origin
      ? nearest(b.x + ((n % 3) - 1) * 12, b.y + 25)
      : nearest(b.x + (team ? -65 : 70) + (n % 3) * 22, b.y + 45 + Math.floor(n / 3) * 24);
  s.units.push({
    id: ++s.id,
    type,
    team,
    x: (i % COLS) * CELL + 10,
    y: Math.floor(i / COLS) * CELL + 10,
    hp: stats(type, team, s).hp,
    max: stats(type, team, s).hp,
    spawnedAt: s.time,
    cool: 0,
    path: [],
    target: null,
    hold: false,
    repath: 0,
    retreat: false,
    cargo: 0,
    harvest: null,
  });
  if (type === 'commis' && !isTutorial(s)) {
    const mine =
      s.mines
        .map((m, i) => ({ m, i }))
        .filter((v) => availableMine(s, v.i, team))
        .sort(
          (a, c) => Math.hypot(a.m.x - b.x, a.m.y - b.y) - Math.hypot(c.m.x - b.x, c.m.y - b.y),
        )[0]?.i ?? -1;
    if (mine >= 0) assignHarvest(s, s.units.at(-1), mine, false);
  }
  applyRally(s, s.units.at(-1), origin);
}
function emptyMatchCounters() {
  return {
    rubiesCollected: 0,
    unitsProduced: 0,
    unitsLost: 0,
    unitsKilled: 0,
    buildingsDestroyed: 0,
  };
}
function matchStats(s) {
  return {
    teams: [0, 1].map((team) => ({ ...emptyMatchCounters(), ...s.matchCounters?.[team] })),
    duration: s.time,
  };
}
function applyDamage(s, target, damage, attacker = null, damageAt = s.time, kind = 'hit') {
  const isHit = kind === 'hit' || kind === 'ability';
  if (target.base && isTutorial(s)) return;
  if (kind === 'hit' && attacker && !canHit(s, attacker, target)) return;
  const attackerTeam = attacker?.team === NEUTRAL ? null : attacker?.team ?? null;
  const attackerId = attacker?.id ?? null;
  if (target.team === NEUTRAL && target.returning && attackerTeam !== null) return;
  if (isHit && attacker && attackerTeam !== target.team) {
    damage *= militaryUpgradeMultiplier(s, target, 'defense');
    if (target.shieldUntil > damageAt + 1e-9) damage *= SPELLS.shield.damageMultiplier;
  }
  const wasAlive = target.hp > 0;
  if (isHit && wasAlive && damage > 0 && !target.base && !target.structure &&
      attacker?.pesteUntil > s.time + 1e-9) {
    const stolenHp = Math.min(target.hp, damage) * 0.3;
    attacker.hp = Math.min(attacker.max, attacker.hp + stolenHp);
  }
  target.hp -= damage;
  if (damage > 0) {
    if (wasAlive && !target.base && !target.structure && target.team !== NEUTRAL) {
      target.lastDamageAt = Math.max(target.lastDamageAt ?? -Infinity, damageAt);
    }
    if (target.devour?.automatic || target.devour?.startedAt != null) cancelDevour(target);
  }
  if (wasAlive && target.hp <= 0 && !target.base && !target.structure && target.type !== 'commis' && target.type !== 'lezard') {
    s.corpses.push({ id: target.id, x: target.x, y: target.y, type: target.type, team: target.team, expiresAt: s.time + 30 });
  }
  recordDamageEvent(s, target);
  if (target.team === NEUTRAL) {
    if (wasAlive && !target.returning && attackerTeam !== null && canHit(s, target, attacker)) {
      target.targetId = attackerId;
    }
    if (wasAlive && target.hp <= 0 && (attackerTeam === 0 || attackerTeam === 1)) {
      const reward = neutralReward(target.type);
      const stock = s.ingredients[attackerTeam];
      stock.viande += reward.viande;
      stock.epices += reward.epices;
      stock.conserves += reward.conserves;
    }
    return;
  }
  if (!wasAlive || target.hp > 0) return;
  if (target.structure) destroyStructure(s, target);
  else if (!target.base) s.matchCounters[target.team].unitsLost++;
  if (attackerTeam === null || attackerTeam === target.team) return;
  const counter = target.base || target.structure ? 'buildingsDestroyed' : 'unitsKilled';
  s.matchCounters[attackerTeam][counter]++;
}
function initStructure(entity, structure, id, team, max) {
  entity.hp ??= max;
  entity.max ??= max;
  entity.structure = structure;
  entity.structureId = id;
  entity.team = team;
}

function removeFieldKitchen(s, team) {
  const previous = s.fieldKitchens[team];
  s.fieldKitchens[team] = null;
  if (previous) visibility(s, team, visionBounds(previous, FIELD_KITCHEN_VISION));
  const kitchen = abilityState(s, team);
  for (const dish of COOKS_DISHES) {
    if (kitchen[dish].at === 'campagne') kitchen[dish].readyAt = null;
  }
}

function destroyStructure(s, target, refreshVisibility = true) {
  if (target.structure === 'fieldKitchen') {
    removeFieldKitchen(s, target.team);
    return;
  }
  if (target.structure === 'slot') {
    const slot = s.slots[target.team].find((entry) => entry.batiment === target);
    const levels = s.upgrades[target.team];
    const lost = levels.recherches.filter((job) => job.producerId === slot.id);
    if (lost.length) {
      levels.recherches = levels.recherches.filter((job) => job.producerId !== slot.id);
      // Les dépendances devenues impossibles dans les autres bâtiments sont remboursées.
      for (const job of lost) cancelDependents(s, target.team, job.id);
      startResearchHeads(s, target.team);
    }
    releaseSlot(slot);
    visibility(s, target.team, visionBounds(target, PRODUCTION_VISION));
    s.queues[target.team] = s.queues[target.team].filter((job) => job.producerId !== slot.id);
    return;
  }
  const mine = s.mines[target.structureId];
  const producerId = 'mine_' + target.structureId;
  const depotVision = isDepotUnderConstruction(mine) ? DEPOT_CONSTRUCTION_VISION : BASE_SITE_VISION;
  mine.owner = null;
  mine.depot = false;
  mine.site = { x: target.x, y: target.y };
  if (refreshVisibility) {
    const depotBounds = visionBounds(target, depotVision);
    const mineBounds = visionBounds(mine, MINE_VISION);
    visibility(s, target.team, {
      minX: Math.min(depotBounds.minX, mineBounds.minX),
      maxX: Math.max(depotBounds.maxX, mineBounds.maxX),
      minY: Math.min(depotBounds.minY, mineBounds.minY),
      maxY: Math.max(depotBounds.maxY, mineBounds.maxY),
    });
  }
  for (const slot of s.slots[target.team]) {
    if (slot.occupe && slot.baseId === producerId) slot.detached = true;
  }
  for (const unit of s.units) {
    if (unit.harvest?.mine !== target.structureId) continue;
    reassignHarvest(s, unit);
  }
  const queue = s.queues[target.team];
  for (let index = queue.length - 1; index >= 0; index--) {
    if (queue[index].producerId === producerId) refundProductionJob(s, target.team, index);
  }
}

// Shared migration for saved solo states and persisted server matches.
function migrateState(s, repairHarvest = true) {
  s.splashImpacts ??= [];
  s.factions ??= [...DEFAULT_FACTIONS];
  s.upgrades ??= createUpgrades();
  for (const levels of s.upgrades) {
    if (!levels) continue;
    const { recherche } = levels;
    levels.recherches ??= recherche ? [recherche] : [];
    delete levels['recherche'];
  }
  grantSlowSpell(s);
  for (const team of [0, 1]) {
    const jobs = s.upgrades[team]?.recherches;
    if (!jobs?.some((job) => job.producerId == null)) continue;
    for (const job of jobs) {
      if (job.producerId != null) continue;
      const producer = researchProducer(s, team, job.id);
      if (!producer) continue;
      job.producerId = producer.id;
      job.remaining = Math.max(0, job.readyAt - s.time);
      job.readyAt = null;
    }
    startResearchHeads(s, team);
  }
  s.controlGroups ??= createControlGroups();
  if (Array.isArray(s.controlGroups) && s.controlGroups.length === 4) {
    s.controlGroups.push([], []);
  }
  // Ancienne clé de sauvegarde, retirée du schéma courant.
  const legacyProgressKey = 'hero' + 'Progress';
  const hadHeroProgress = Object.hasOwn(s, legacyProgressKey);
  delete s[legacyProgressKey];
  for (const unit of s.units ?? []) {
    if (repairHarvest) delete unit.spellsDisabled;
    const hadProgress = Object.hasOwn(unit, 'level') || Object.hasOwn(unit, 'xp');
    if (hadProgress || hadHeroProgress) {
      delete unit.level;
      delete unit.xp;
    }
    // À la restauration, reprendre le plafond de la faction sans modifier les PV actuels.
    if (repairHarvest) unit.max = stats(unit.type, unit.team, s)?.hp ?? unit.max;
  }
  for (const base of s.bases) base.niveau ??= 1;
  s.watchtowers ??= createWatchtowers();
  s.caches ??= createCaches();
  s.cacheCollectedAt ??= [null, null];
  s.braises ??= createBraises();
  s.braisesNextAt ??= 240;
  delete s.tower;
  s.ingredients ??= [ingredientStock(), ingredientStock()];
  for (const team of [0, 1]) {
    const stock = s.ingredients[team];
    if (typeof stock === 'number') s.ingredients[team] = ingredientStock(stock);
  }
  if (!s.pantries) {
    s.pantries = createPantries();
    s.pantryTimers = createPantryTimers(s.time);
  } else if (s.pantries[0].x === 650 && s.pantries[0].y === 1750) {
    s.pantries = createPantries().map((pantry, team) => ({ ...pantry, stock: s.pantries[team].stock }));
    for (const timers of s.pantryTimers ?? []) timers.raidTime = {};
  }
  s.pantryTimers ??= createPantryTimers(s.time);
  s.towerBoost ??= [{ until: 0, readyAt: 0 }, { until: 0, readyAt: 0 }];
  s.fieldKitchens ??= [null, null];
  const factions = s.factions;
  migrateCooking(s, s.bases[Math.max(0, factions.indexOf('cuistots'))]);
  if (factions[0] === factions[1]) {
    s.mirrorAbilities ??= {};
    migrateCooking(s.mirrorAbilities, s.bases[1]);
  }
  s.monsterId ??= 0;
  s.monsters ??= [];
  s.corpses ??= [];
  s.devourEvents ??= [];
  s.camps ??= [];
  for (const camp of s.camps) {
    if (!camp.members) camp.espece ??= 'sanglier';
  }
  if (!s.incomeMultiplier) s.incomeMultiplier = [1, 1];
  s.matchCounters ??= [emptyMatchCounters(), emptyMatchCounters()];
  if (Object.hasOwn(s, 'gold')) {
    if (!Object.hasOwn(s, 'rubies')) s.rubies = s.gold;
    delete s.gold;
  }
  for (const slots of s.slots || []) {
    for (const slot of slots) {
      if (slot.occupe && slot.batiment) initStructure(slot.batiment, 'slot', slot.id, slot.team, PRODUCTION_HP);
    }
  }
  for (const [index, mine] of (s.mines || []).entries()) {
    if (mine.depot && mine.site) initStructure(mine.site, 'depot', index, mine.owner, DEPOT_HP);
    if (mine.remaining === undefined) mine.remaining = RULES.mineReserve;
    if (mine.boost) mine.name = 'Veine riche';
  }
  if (repairHarvest) migrateHarvestAssignments(s);
  return s;
}
const RAGOUT_REASONS = {
  faction: 'Seuls les Cuistots peuvent préparer le Ragoût.',
  tower: 'Tour principale indisponible.',
  cooking: 'Ragoût déjà en cuisson.',
  ingredients: 'Viande insuffisante : 40 nécessaires.',
  ended: 'La partie est terminée.',
};
// The first team of each faction keeps the historical top-level ability fields.
// Network snapshots also put the receiving team's own abilities at the top level.
function abilityState(s, team) {
  return team === 1 && factionOf(s, 0) === factionOf(s, 1) ? (s.mirrorAbilities ?? s) : s;
}
function migrateCooking(kitchen, base) {
  kitchen.ragout ??= { readyAt: null, expiresAt: 0 };
  kitchen.ragout.at ??= 'tour';
  kitchen.ragout.x ??= base.x;
  kitchen.ragout.y ??= base.y;
  kitchen.fieldKitchenReadyAt ??= 0;
  for (const dish of DISHES_WITHOUT_RAGOUT) {
    kitchen[dish] ??= { readyAt: null };
  }
}
function festinFreePlaces(s, team) {
  return populationCap(s, team) - populationUsed(s, team);
}
const FIELD_KITCHEN_COST = 60;
const FIELD_KITCHEN_COOLDOWN = 60;
const RAGOUT_COOKING_TIME = 20;
const RAGOUT_EFFECT_TIME = 45;
const FESTIN_COOKING_TIME = 15;
const RAGOUT_RADIUS = 350;

function towerBoostActive(s, team) {
  return (s.towerBoost?.[team]?.until ?? 0) - s.time > 1e-9;
}

function towerBoostBlockReason(s, team) {
  if (s.winner !== null) return 'La partie est terminée.';
  const tower = s.bases[team];
  if (!(tower?.hp > 0)) return 'Tour principale détruite.';
  if ((tower.niveau ?? 1) < TOWER_BOOSTS.minLevel) {
    return `Tour principale de niveau ${TOWER_BOOSTS.minLevel} requise.`;
  }
  if (towerBoostActive(s, team)) return 'Boost déjà actif.';
  const remaining = Math.ceil((s.towerBoost?.[team]?.readyAt ?? 0) - s.time - 1e-9);
  if (remaining > 0) return `Boost disponible dans ${remaining} s.`;
  const cost = TOWER_BOOSTS[factionOf(s, team)].cost;
  if (s.rubies[team] < cost) return `Rubis insuffisants · ${cost} rubis nécessaires.`;
  return null;
}

function activateTowerBoost(s, team) {
  const reason = towerBoostBlockReason(s, team);
  if (reason) return { ok: false, reason };
  const boost = TOWER_BOOSTS[factionOf(s, team)];
  s.rubies[team] -= boost.cost;
  s.towerBoost ??= [{ until: 0, readyAt: 0 }, { until: 0, readyAt: 0 }];
  s.towerBoost[team] = { until: s.time + boost.duration, readyAt: s.time + TOWER_BOOSTS.cooldown };
  return { ok: true };
}

function boostedSeconds(boost, duration, start, dt) {
  if (!boost?.until) return 0;
  return Math.max(0, Math.min(start + dt, boost.until) - Math.max(start, boost.until - duration));
}

function productionWork(s, team, start, dt) {
  if (!isRats(s, team)) return dt;
  const { duration, productionTimeFactor } = TOWER_BOOSTS.rats;
  const boosted = boostedSeconds(s.towerBoost?.[team], duration, start, dt);
  return dt + boosted * (1 / productionTimeFactor - 1);
}

function fieldKitchen(s, team, { preview = false } = {}) {
  if (!isCooks(s, team)) return { ok: false, reason: 'Seuls les Cuistots ont un Grand Chef.' };
  if (s.winner !== null) return { ok: false, reason: RAGOUT_REASONS.ended };
  const chef = s.units.find((unit) => unit.team === team && unit.type === 'hero' && unit.hp > 0);
  if (!chef) return { ok: false, reason: 'Aucun Grand Chef vivant.' };
  const cell = nearest(chef.x, chef.y);
  const x = (cell % COLS + 0.5) * CELL;
  const y = (Math.floor(cell / COLS) + 0.5) * CELL;
  if (team === 0 && isCookingTutorial(s) && !tutorialCampFarEnough(s, { x, y })) {
    return { ok: false, reason: 'Éloigne le Grand Chef de ta tour (400 px minimum).' };
  }
  const enemyBase = s.bases[1 - team];
  if (Math.hypot(x - enemyBase.x, y - enemyBase.y) <= 600) {
    return { ok: false, reason: 'Trop près de la base adverse.' };
  }
  const remaining = Math.ceil((abilityState(s, team)?.fieldKitchenReadyAt ?? 0) - s.time - 1e-9);
  if (remaining > 0) {
    return { ok: false, reason: `Cuisine de campagne disponible dans ${remaining} s.` };
  }
  if (s.rubies[team] < FIELD_KITCHEN_COST) {
    return { ok: false, reason: 'Rubis insuffisants : 60 nécessaires.' };
  }
  if (preview) return { ok: true, reason: null };
  migrateState(s, false);
  removeFieldKitchen(s, team);
  const kitchen = {
    x, y, hp: FIELD_KITCHEN_HP, maxHp: FIELD_KITCHEN_HP, placedAt: s.time,
    team, structure: 'fieldKitchen', structureId: s.time,
  };
  s.fieldKitchens[team] = kitchen;
  abilityState(s, team).fieldKitchenReadyAt = s.time + FIELD_KITCHEN_COOLDOWN;
  s.rubies[team] -= FIELD_KITCHEN_COST;
  return { ok: true, reason: null };
}

const COMBINED_DISHES = {
  roti: { faction: 'cuistots', level: 2, duration: 20, effect: 40, name: 'Rôti aux épices' },
  bouillon: { faction: 'rats', level: 2, duration: 15, effect: 20, name: 'Bouillon de la Décharge' },
  banquet: { faction: 'cuistots', level: 3, duration: 30, effect: 30, conserves: 15, name: 'Grand Banquet' },
  peste: { faction: 'rats', level: 3, duration: 25, effect: 30, conserves: 15, name: 'Marmite de la Peste' },
};
const COMBINED_DISH_COST = { viande: 30, epices: 20 };

function cookDishBlockReason(s, team, dish = 'ragout', { at } = {}) {
  if (typeof dish !== 'string') return 'Plat inconnu.';
  const kitchen = abilityState(s, team);
  if (dish === 'festin') {
    if (!isRats(s, team)) return 'Seuls les Rats-Goût peuvent préparer le Festin.';
    if (s.winner !== null) return RAGOUT_REASONS.ended;
    if (!(s.bases[team]?.hp > 0)) return 'Grande Décharge indisponible.';
    if (festinFreePlaces(s, team) < 4) return 'Population insuffisante : 4 places libres nécessaires.';
    if (kitchen?.festin?.readyAt != null) return 'Festin déjà en préparation.';
    if ((s.ingredients?.[team]?.viande || 0) < 40) return RAGOUT_REASONS.ingredients;
    return null;
  }
  if (Object.hasOwn(COMBINED_DISHES, dish)) {
    const recipe = COMBINED_DISHES[dish];
    if (factionOf(s, team) !== recipe.faction) {
      const faction = recipe.faction === 'cuistots' ? 'Cuistots-Furieux' : 'Rats-Goût';
      const article = dish === 'peste' ? 'la' : 'le';
      return `Seuls les ${faction} peuvent préparer ${article} ${recipe.name}.`;
    }
    if (s.winner !== null) return RAGOUT_REASONS.ended;
    const base = s.bases[team];
    if (!(base?.hp > 0)) return isCooks(s, team) ? RAGOUT_REASONS.tower : 'Grande Décharge indisponible.';
    if ((base.niveau ?? 1) < recipe.level) return `Tour de niveau ${recipe.level} nécessaire.`;
    if (recipe.faction === 'cuistots' && at === 'campagne' && !s.fieldKitchens?.[team]) return 'Aucune cuisine de campagne.';
    if (kitchen?.[dish]?.readyAt != null) return `${recipe.name} déjà en préparation.`;
    const ingredients = s.ingredients?.[team];
    if ((ingredients?.viande ?? 0) < COMBINED_DISH_COST.viande) return 'Viande insuffisante : 30 nécessaires.';
    if ((ingredients?.epices ?? 0) < COMBINED_DISH_COST.epices) return 'Épices insuffisantes : 20 nécessaires.';
    if (recipe.conserves && (ingredients?.conserves ?? 0) < recipe.conserves) {
      return `Conserves insuffisantes : ${recipe.conserves} nécessaires.`;
    }
    return null;
  }
  if (dish !== 'ragout') return 'Plat inconnu.';
  if (!isCooks(s, team)) return RAGOUT_REASONS.faction;
  if (s.winner !== null) return RAGOUT_REASONS.ended;
  if (at === 'campagne') {
    if (!s.fieldKitchens?.[team]) return 'Aucune cuisine de campagne.';
  } else if (!(s.bases[team]?.hp > 0)) return RAGOUT_REASONS.tower;
  if (kitchen?.ragout?.readyAt != null) return RAGOUT_REASONS.cooking;
  if ((s.ingredients?.[team]?.viande || 0) < 40) return RAGOUT_REASONS.ingredients;
  return null;
}
function cookDish(s, team, dish = 'ragout', { at = 'tour' } = {}) {
  const reason = cookDishBlockReason(s, team, dish, { at });
  if (reason) return { ok: false, reason };
  migrateState(s, false);
  const kitchen = abilityState(s, team);
  if (Object.hasOwn(COMBINED_DISHES, dish)) {
    const recipe = COMBINED_DISHES[dish];
    const location = recipe.faction === 'cuistots' && at === 'campagne' ? s.fieldKitchens[team] : s.bases[team];
    s.ingredients[team].viande -= COMBINED_DISH_COST.viande;
    s.ingredients[team].epices -= COMBINED_DISH_COST.epices;
    if (recipe.conserves) s.ingredients[team].conserves -= recipe.conserves;
    kitchen[dish] = { readyAt: s.time + recipe.duration, x: location.x, y: location.y };
    if (location === s.fieldKitchens[team]) kitchen[dish].at = 'campagne';
    return { ok: true, reason: null };
  }
  s.ingredients[team].viande -= 40;
  if (dish === 'festin') kitchen.festin.readyAt = s.time + FESTIN_COOKING_TIME;
  else {
    const location = at === 'campagne' ? s.fieldKitchens[team] : s.bases[team];
    Object.assign(kitchen.ragout, {
      readyAt: s.time + RAGOUT_COOKING_TIME,
      at: at === 'campagne' ? 'campagne' : 'tour',
      x: location.x,
      y: location.y,
    });
  }
  return { ok: true, reason: null };
}
const COOKS_DISHES = ['ragout', 'roti', 'banquet'];
const RATS_DISHES = ['festin', 'bouillon', 'peste'];
const DISHES_WITHOUT_RAGOUT = [...COOKS_DISHES.slice(1), ...RATS_DISHES];
function fumets(s) {
  const active = [];
  for (const team of [0, 1]) {
    const kitchen = abilityState(s, team);
    const dishes = isCooks(s, team) ? COOKS_DISHES : RATS_DISHES;
    for (const dish of dishes) {
      const cooking = kitchen?.[dish];
      if (cooking?.readyAt == null) continue;
      const campaign = cooking.at === 'campagne';
      const { x, y } = cooking.x == null ? s.bases[team] : cooking;
      if (active.some((fumet) => fumet.team === team && fumet.x === x && fumet.y === y &&
          fumet.at === (campaign ? 'campagne' : undefined))) continue;
      active.push(campaign ? { team, x, y, at: 'campagne' } : { team, x, y });
    }
  }
  return active.sort((first, second) =>
    first.team - second.team || first.x - second.x || first.y - second.y ||
    Number(Boolean(first.at)) - Number(Boolean(second.at)));
}
function finishCombinedDish(s, team, dish, cooking, dt) {
  if (cooking.readyAt == null || s.time + 1e-9 < cooking.readyAt) return;
  const readyAt = cooking.readyAt;
  cooking.readyAt = null;
  const recipe = COMBINED_DISHES[dish];
  if (!(s.bases[team].hp > 0)) return;
  recordTutorialServing(s, team, dish, cooking);
  for (const unit of s.units) {
    if (unit.team !== team || unit.type === 'commis' || unit.hp <= 0 ||
        Math.hypot(unit.x - cooking.x, unit.y - cooking.y) > RAGOUT_RADIUS) continue;
    if (dish === 'roti') {
      unit.rotiUntil = readyAt + recipe.effect;
    } else if (dish === 'banquet') {
      unit.hp = unit.max;
      unit.banquetUntil = readyAt + recipe.effect;
    } else if (dish === 'peste') {
      unit.pesteUntil = readyAt + recipe.effect;
    } else {
      // Preserve healing earned before a refresh within this tick.
      healFromBouillon(unit, s.time - dt, readyAt);
      unit.bouillonUntil = readyAt + recipe.effect;
    }
  }
}
function healFromBouillon(unit, start, end) {
  if (unit.bouillonUntil == null) return;
  const activeFrom = unit.bouillonUntil - COMBINED_DISHES.bouillon.effect;
  const seconds = Math.min(end, unit.bouillonUntil) - Math.max(start, activeFrom);
  if (seconds > 0) unit.hp = Math.min(unit.max, unit.hp + 3 * seconds);
}
function movementSpeed(s, unit) {
  const speed = stats(unit.type, unit.team, s).speed;
  const speedWithDish = unit.rotiUntil > s.time + 1e-9 ? speed * 1.2 : speed;
  return speedWithDish * slowMultiplier(s, unit);
}
function slowMultiplier(s, unit) {
  return unit.slowUntil > s.time + 1e-9 ? SPELLS.ralentissement.speedMultiplier : 1;
}
function festinTick(s, team, cooking) {
  if (cooking.readyAt === null || s.time + 1e-9 < cooking.readyAt) return;
  cooking.readyAt = null;
  if (!(s.bases[team]?.hp > 0)) return;
  const count = Math.max(0, Math.min(4, festinFreePlaces(s, team)));
  for (let index = 0; index < count; index++) {
    spawn(s, 'knight', team, { ...s.bases[team], id: 'main_' + team });
  }
}
function ragoutActive(s, unit) {
  return isCooks(s, unit.team) && unit.type !== 'commis' && unit.hp > 0 &&
    (unit.ragoutUntil || 0) > s.time + 1e-9;
}
const dishEffectNames = ['ragout', 'roti', 'bouillon', 'banquet', 'peste'];
// Share immutable lists so the renderer can query every visible unit without allocating.
const dishEffectLists = Array.from({ length: 1 << dishEffectNames.length }, (_, mask) =>
  Object.freeze(dishEffectNames.filter((_, index) => mask & (1 << index))),
);
function activeDishEffects(state, unit) {
  if (!(unit.hp > 0)) return dishEffectLists[0];
  const threshold = state.time + 1e-9;
  let mask = 0;
  if (ragoutActive(state, unit)) mask |= 1;
  if (unit.rotiUntil > threshold) mask |= 2;
  if (unit.bouillonUntil > threshold) mask |= 4;
  if (unit.banquetUntil > threshold) mask |= 8;
  if (unit.pesteUntil > threshold) mask |= 16;
  return dishEffectLists[mask];
}
function dishDamageMultiplier(s, unit) {
  if (unit.banquetUntil > s.time + 1e-9) return 1.25;
  if (!ragoutActive(s, unit)) return 1;
  const chefNearby = s.units.some((hero) => hero.type === 'hero' &&
    hero.team === unit.team && hero.hp > 0 && Math.hypot(hero.x - unit.x, hero.y - unit.y) < 250);
  return chefNearby ? 1.25 : 1.15;
}
function ragoutTick(s, team, cooking) {
  if (cooking.readyAt === null || s.time + 1e-9 < cooking.readyAt) return;
  recordTutorialServing(s, team, 'ragout', cooking);
  cooking.expiresAt = cooking.readyAt + RAGOUT_EFFECT_TIME;
  cooking.readyAt = null;
  for (const unit of s.units) {
    if (unit.team === team && unit.type !== 'commis' && unit.hp > 0 &&
        Math.hypot(unit.x - cooking.x, unit.y - cooking.y) <= RAGOUT_RADIUS) {
      unit.ragoutUntil = cooking.expiresAt;
    }
  }
}
function ensureSlots(s) {
  migrateState(s, false);
  return syncSlots(s, (x, y, occupied, base) => {
    for (let halfSide = 100; ; halfSide *= 2) {
      const fullMap = halfSide >= Math.max(W, H);
      const minCol = fullMap ? 0 : Math.max(0, Math.ceil((x - halfSide - 10) / CELL));
      const maxCol = fullMap ? COLS - 1 : Math.min(COLS - 1, Math.floor((x + halfSide - 10) / CELL));
      const minRow = fullMap ? 0 : Math.max(0, Math.ceil((y - halfSide - 10) / CELL));
      const maxRow = fullMap ? ROWS - 1 : Math.min(ROWS - 1, Math.floor((y + halfSide - 10) / CELL));
      let best = null;
      let bestDistanceSquared = Infinity;
      for (let row = minRow; row <= maxRow; row++) {
        const py = row * CELL + 10;
        for (let col = minCol; col <= maxCol; col++) {
          if (!walk[row * COLS + col]) continue;
          const px = col * CELL + 10;
          const distanceSquared = (px - x) ** 2 + (py - y) ** 2;
          if (!(distanceSquared < bestDistanceSquared)) continue;
          if (
            occupied.some((p) => Math.hypot(p.x - px, p.y - py) < 36) ||
            Math.hypot(base.x - px, base.y - py) < 48 ||
            s.mines.some((m) => Math.hypot(m.x - px, m.y - py) < 32)
          ) continue;
          bestDistanceSquared = distanceSquared;
          best = { x: px, y: py };
        }
      }
      // Every cell outside the square is farther away than its half-side.
      if (bestDistanceSquared <= halfSide ** 2 || fullMap) return best || { x, y };
    }
  });
}
function constructionLevel(building) {
  return building.towerLevel ?? building.rank - 1;
}
function constructionTierReason(s, team, building) {
  const requiredLevel = constructionLevel(building);
  if ((s.bases[team].niveau ?? 1) >= requiredLevel) return null;
  return `Tour principale de niveau ${requiredLevel} requise (bâtiment de rang ${building.rank}).`;
}
function availableSlot(s, team, baseId, slotId) {
  return s.slots?.[team]?.find(
    (slot) => !slot.occupe && (!baseId || slot.baseId === baseId) && (!slotId || slot.id === slotId),
  );
}
function buildingsFor(state, team) {
  return BUILDINGS[factionIndex(state, team)];
}
function grantSlowSpell(s) {
  for (const team of [0, 1]) {
    const levels = s.upgrades[team];
    if (!levels || !isRats(s, team)) continue;
    levels.ralentissement = SPELLS.ralentissement.level;
    if (levels.recherches.some(({ id }) => id === 'ralentissement')) {
      cancelResearch(s, team, 'ralentissement');
    }
  }
}
function createUpgrades() {
  return [0, 1].map(() => ({ attaque: 0, defense: 0, recherches: [] }));
}
const RESEARCHES = Object.freeze({
  ...UPGRADES,
  ralentissement: SPELLS.ralentissement,
  poison: SPELLS.poison,
  bouclier: SPELLS.bouclier,
});
function researchBuilding(s, team, id) {
  const buildings = buildingsFor(s, team);
  const required = RESEARCHES[id]?.building;
  if (required) return buildings.find((building) => building.id === required);
  return buildings.find((building) => building.research);
}
function readyResearchBuilding(s, slot, type) {
  return slot.batiment?.type === type && slot.batiment.hp > 0 && !isUnderConstruction(s, slot);
}
function researchProducer(s, team, id) {
  const building = researchBuilding(s, team, id);
  if (!building) return;
  let best;
  let shortest = Infinity;
  for (const slot of s.slots[team]) {
    if (!readyResearchBuilding(s, slot, building.id)) continue;
    const queue = s.upgrades[team].recherches.filter((job) => job.producerId === slot.id);
    if (queue.length >= 5) continue;
    let workload = 0;
    for (const job of queue) {
      workload += job.readyAt == null
        ? job.remaining ?? RESEARCHES[job.id].duration
        : Math.max(0, job.readyAt - s.time);
    }
    if (workload < shortest) {
      best = slot;
      shortest = workload;
    }
  }
  return best;
}
function prerequisiteMet(levels, id) {
  const previous = RESEARCHES[RESEARCHES[id].previous];
  return !previous || (levels[previous.stat] ?? 0) >= previous.level;
}
function startResearchHeads(s, team, startAt = s.time) {
  const levels = s.upgrades[team];
  const occupied = new Set();
  for (const job of levels.recherches) {
    if (job.producerId == null || occupied.has(job.producerId)) continue;
    occupied.add(job.producerId);
    if (job.readyAt != null || !prerequisiteMet(levels, job.id)) continue;
    job.readyAt = startAt + (job.remaining ?? RESEARCHES[job.id].duration);
    delete job.remaining;
  }
}
function researchBlockReason(s, team, id) {
  if (s.winner !== null) return 'La partie est terminée.';
  if (typeof id !== 'string' || !Object.hasOwn(RESEARCHES, id)) return 'Recherche inconnue.';
  const upgrade = RESEARCHES[id];
  const building = researchBuilding(s, team, id);
  if (!building || !s.slots[team].some((slot) => readyResearchBuilding(s, slot, building.id))) {
    const name = building?.name ?? BUILDINGS.flat().find(({ id }) => id === upgrade.building)?.name;
    return `Bâtiment de recherche terminé requis (${name}).`;
  }
  if (s.bases[team].niveau < upgrade.towerLevel) {
    return `Tour principale de niveau ${upgrade.towerLevel} requise.`;
  }
  const levels = s.upgrades[team];
  if (upgrade.previous) {
    const previous = RESEARCHES[upgrade.previous];
    if (!prerequisiteMet(levels, id) && !levels.recherches.some((job) => job.id === upgrade.previous)) {
      return `${previous.name} ${Object.hasOwn(SPELLS, id) ? 'requis' : 'requise'}.`;
    }
  }
  if (levels[upgrade.stat] >= upgrade.level) return 'Amélioration déjà acquise.';
  if (levels.recherches.some((current) => current.id === id)) return 'Recherche déjà en cours';
  if (!researchProducer(s, team, id)) return 'File de recherche pleine.';
  if (!(s.rubies[team] >= upgrade.cost)) return `${upgrade.cost} rubis nécessaires.`;
  return null;
}
function research(s, team, id) {
  const reason = researchBlockReason(s, team, id);
  if (reason) return reason;
  const { cost } = RESEARCHES[id];
  const producerId = researchProducer(s, team, id).id;
  s.rubies[team] -= cost;
  s.upgrades[team].recherches.push({ id, producerId, readyAt: null, cout: cost });
  startResearchHeads(s, team);
  return null;
}
function cancelDependents(s, team, id) {
  const levels = s.upgrades[team];
  for (const job of [...levels.recherches]) {
    if (RESEARCHES[job.id].previous === id && !prerequisiteMet(levels, job.id)) {
      cancelResearch(s, team, job.id);
    }
  }
}
function cancelResearch(s, team, id) {
  if (s.winner !== null) return 'La partie est terminée.';
  const { recherches } = s.upgrades[team];
  const index = recherches.findIndex((current) => current.id === id);
  if (index === -1) return 'Recherche indisponible.';
  const [current] = recherches.splice(index, 1);
  s.rubies[team] += current.cout;
  cancelDependents(s, team, id);
  startResearchHeads(s, team);
  return null;
}
function finishResearch(s, team) {
  const levels = s.upgrades[team];
  // Un grand pas de simulation peut couvrir plusieurs fins de recherche.
  while (levels.recherches.length) {
    let next;
    for (const job of levels.recherches) {
      if (job.readyAt == null || job.readyAt > s.time + 1e-9) continue;
      if (!next || job.readyAt < next.readyAt) next = job;
    }
    if (!next) return;
    const { stat, level } = RESEARCHES[next.id];
    levels[stat] = level;
    levels.recherches.splice(levels.recherches.indexOf(next), 1);
    startResearchHeads(s, team, next.readyAt);
  }
}
function militaryUpgradeMultiplier(s, unit, stat) {
  if (unit.base || unit.structure || unit.type === 'commis') return 1;
  const level = s.upgrades[unit.team]?.[stat];
  return level ? UPGRADES[stat + level].multiplier : 1;
}
function constructBlockReason(s, team, type, baseId, slotId = null) {
  if (s.winner !== null) return 'La partie est terminée.';
  const building = buildingsFor(s, team)?.find((item) => item.id === type);
  if (!building) return 'Type de bâtiment inconnu.';
  const tierReason = constructionTierReason(s, team, building);
  if (tierReason) return tierReason;
  if (!availableSlot(s, team, baseId, slotId)) {
    const occupied = slotId && s.slots?.[team]?.some((slot) =>
      slot.id === slotId && (!baseId || slot.baseId === baseId) && slot.occupe,
    );
    return occupied ? 'Emplacement occupé.' : 'Aucun emplacement libre pour ce bâtiment.';
  }
  if (!Number.isFinite(s.rubies[team]) || s.rubies[team] < building.cost) {
    return `${building.cost} rubis nécessaires.`;
  }
  return null;
}
function nextMainLevel(s, team) {
  return MAIN_LEVELS[s.bases[team].niveau ?? 1];
}
function upgradeMainBlockReason(s, team) {
  if (s.winner !== null) return 'La partie est terminée.';
  const base = s.bases[team];
  if (!(base?.hp > 0)) return 'Tour principale indisponible.';
  const next = nextMainLevel(s, team);
  if (!next) return 'Niveau maximal atteint.';
  if (base.readyAt != null) return 'Montée de niveau déjà en cours.';
  if (!(s.rubies[team] >= next.cost)) return `${next.cost} rubis nécessaires.`;
  return null;
}
function upgradeMain(s, team) {
  if (upgradeMainBlockReason(s, team)) return false;
  const next = nextMainLevel(s, team);
  s.rubies[team] -= next.cost;
  s.bases[team].readyAt = s.time + next.constructionTime;
  return true;
}
function constructionPending(s, building, tolerance = 0) {
  return building?.readyAt > s.time + tolerance;
}
function construct(s, team, type, baseId, slotId = null) {
  ensureSlots(s);
  if (constructBlockReason(s, team, type, baseId, slotId)) return false;
  const cfg = buildingsFor(s, team).find((building) => building.id === type);
  const slot = availableSlot(s, team, baseId, slotId);
  s.rubies[team] -= cfg.cost;
  slot.occupe = true;
  slot.batiment = {
    type,
    x: slot.x,
    y: slot.y,
    niveau: 1,
    readyAt: s.time + cfg.constructionTime,
  };
  initStructure(slot.batiment, 'slot', slot.id, team, PRODUCTION_HP);
  return true;
}
function isUnderConstruction(s, slot) {
  return slot?.occupe === true && constructionPending(s, slot.batiment);
}
function cancelConstruction(s, team, slotId) {
  if (s.winner !== null) return false;
  const mine = s.mines.find((candidate, index) =>
    slotId === 'mine_' + index && candidate.owner === team && isDepotUnderConstruction(candidate));
  if (mine) {
    mine.site.hp = 0;
    destroyStructure(s, mine.site, false);
    s.rubies[team] += RULES.mineCost;
    visibility(s);
    return true;
  }
  const slot = ensureSlots(s)[team]?.find((item) => item.id === slotId);
  if (!isUnderConstruction(s, slot)) return false;
  const building = buildingsFor(s, team).find((item) => item.id === slot.batiment.type);
  if (!building) return false;
  s.rubies[team] += building.cost;
  const bounds = visionBounds(slot.batiment, PRODUCTION_VISION);
  releaseSlot(slot);
  visibility(s, team, bounds);
  return true;
}
function releaseSlot(slot) {
  slot.occupe = false;
  slot.batiment = null;
  delete slot.rally;
}
function buildingProfile(s, team, type) {
  if (type === 'pantry') {
    return {
      name: 'Garde-manger', refillAmount: PANTRY_REFILL_AMOUNT,
      refillPeriod: PANTRY_REFILL_PERIOD, capacity: PANTRY_CAPACITY,
    };
  }
  if (type === 'base') {
    const level = s.bases[team].niveau ?? 1;
    const config = MAIN_LEVELS[level - 1];
    return {
      ...config, name: config.names[factionIndex(s, team)], level,
      hp: s.bases[team].max, vision: BASE_SITE_VISION,
      recruits: buildingRecruits(buildingsFor(s, team), unitsFor(s, team), BASE_PRODUCER),
    };
  }
  if (type === 'depot') {
    return {
      name: 'Dépôt', cost: RULES.mineCost, constructionTime: RULES.depotConstructionTime,
      level: 1, hp: DEPOT_HP, vision: BASE_SITE_VISION,
      recruits: buildingRecruits(buildingsFor(s, team), unitsFor(s, team), BASE_PRODUCER),
    };
  }
  if (type === 'fieldKitchen') {
    return {
      name: 'Cuisine de campagne', cost: FIELD_KITCHEN_COST, constructionTime: 0,
      level: 1, hp: FIELD_KITCHEN_HP, vision: FIELD_KITCHEN_VISION, recruits: [],
    };
  }
  const config = buildingsFor(s, team)?.find((building) => building.id === type);
  if (config) {
    return {
      ...config, level: constructionLevel(config),
      hp: PRODUCTION_HP, vision: PRODUCTION_VISION,
      recruits: buildingRecruits(buildingsFor(s, team), unitsFor(s, team), config),
    };
  }
  return null;
}

function unitPopulation(state, team, type) {
  return stats(type, team, state)?.population ?? 1;
}

function producers(s, team, type) {
  const cfg = unitBuilding(s, team, type);
  if (cfg === BASE_PRODUCER) {
    return baseSites(s, team).map((base) => ({ ...base, unit: type }));
  }
  if (!cfg) return [];
  return (s.slots?.[team] || [])
    .filter((p) => p.occupe && p.batiment.type === cfg.id && !isUnderConstruction(s, p))
    .map((p) => ({ id: p.id, x: p.x, y: p.y, team, baseId: p.baseId, name: cfg.name, unit: type }));
}
export function populationCap(state, team) {
  return unitLimit(team, state);
}
export function populationUsed(state, team) {
  const units = state.units.filter((unit) => unit.team === team);
  const jobs = state.queues?.[team] || [];
  return [...units, ...jobs].reduce((total, unit) => total + unitPopulation(state, team, unit.type), 0);
}
function heroBlockReason(state, team) {
  if (state.units.some((unit) => unit.team === team && unit.type === 'hero' && unit.hp > 0)) return 'heroAlive';
  if (state.queues[team].some((job) => job.type === 'hero')) return 'heroQueued';
  return null;
}
export function canRecruit(s, team, type, producerId = null) {
  s.queues ??= [[], []];
  if (s.winner !== null || !Object.hasOwn(factionConfig(s, team).unites, type)) return false;
  ensureSlots(s);
  const queue = s.queues[team];
  if (type === 'hero' && heroBlockReason(s, team)) return false;
  return s.rubies[team] >= stats(type, team, s).cost &&
    populationUsed(s, team) + unitPopulation(s, team, type) <= populationCap(s, team) &&
    producers(s, team, type).some((producer) =>
      (!producerId || producer.id === producerId) &&
      queue.filter((job) => job.producerId === producer.id).length < 8);
}
// Evaluate on a copy because canRecruit also migrates older states.
export function recruitBlockReason(state, team, type, producerId = null) {
  const snapshot = structuredClone(state);
  if (canRecruit(snapshot, team, type, producerId)) return null;
  const queue = snapshot.queues[team];
  const population = populationUsed(snapshot, team);
  const config = unitBuilding(snapshot, team, type);
  if (config && snapshot.slots?.[team]?.some((slot) =>
    (!producerId || slot.id === producerId) && slot.batiment?.type === config.id &&
    isUnderConstruction(snapshot, slot)) &&
    (producerId || !producers(snapshot, team, type).length)) return 'construction';
  const buildings = producers(snapshot, team, type).filter((producer) =>
    !producerId || producer.id === producerId);
  if (config && config !== BASE_PRODUCER && !buildings.length) return 'producer';
  if (population + unitPopulation(snapshot, team, type) > populationCap(snapshot, team)) return 'population';
  if (type === 'hero' && heroBlockReason(snapshot, team)) return heroBlockReason(snapshot, team);
  if (!buildings.length) return 'producer';
  if (buildings.every((producer) =>
    queue.filter((job) => job.producerId === producer.id).length >= 8)) return 'queues';
  if (Object.hasOwn(factionConfig(snapshot, team).unites, type) &&
      snapshot.rubies[team] < stats(type, team, snapshot).cost) return 'rubies';
  return 'producer';
}
export function leastLoadedProducer(state, team, candidates) {
  const queue = state.queues[team];
  const available = candidates.filter((producer) =>
    queue.filter((job) => job.producerId === producer.id).length < 8);
  const workload = (producer) => queue.filter((job) => job.producerId === producer.id)
    .reduce((total, job) => total + job.remaining, 0);
  available.sort((a, b) => workload(a) - workload(b));
  return available[0];
}

function recruit(s, type, team, producerId = null) {
  if (!canRecruit(s, team, type, producerId)) return false;
  const cfg = stats(type, team, s);
  const q = s.queues[team];
  const options = producers(s, team, type).filter((producer) =>
    (!producerId || producer.id === producerId) &&
    q.filter((job) => job.producerId === producer.id).length < 8);
  const producer = leastLoadedProducer(s, team, options);
  s.rubies[team] -= cfg.cost;
  s.nextProductionJobId = (s.nextProductionJobId || 0) + 1;
  q.push({
    id: s.nextProductionJobId,
    type,
    remaining: cfg.production,
    total: cfg.production,
    producerId: producer.id,
  });
  return true;
}
function refundProductionJob(s, team, index) {
  const [job] = s.queues[team].splice(index, 1);
  s.rubies[team] += stats(job.type, team, s).cost;
}

function cancelProduction(s, team, producerId, jobId) {
  if (!Number.isInteger(jobId)) return false;
  const queue = s.queues?.[team];
  const index = queue?.findIndex((job) => job.id === jobId) ?? -1;
  const job = queue?.[index];
  if (s.winner !== null || !job || job.producerId !== producerId) return false;
  refundProductionJob(s, team, index);
  return true;
}
function productionTick(s, dt) {
  s.queues ??= [[], []];
  ensureSlots(s);
  for (let t = 0; t < 2; t++) {
    const q = s.queues[t],
      available = Object.keys(factionConfig(s, t).unites).flatMap((type) => producers(s, t, type));
    for (let i = q.length - 1; i >= 0; i--) {
      const job = q[i];
      if (!Number.isInteger(job.id)) {
        s.nextProductionJobId = (s.nextProductionJobId || 0) + 1;
        job.id = s.nextProductionJobId;
      }
      if (!job.producerId) {
        const p = available.find((p) => p.unit === job.type);
        if (p) job.producerId = p.id;
      }
      if (!available.some((p) => p.id === job.producerId && p.unit === job.type)) {
        refundProductionJob(s, t, i);
      }
    }
    const uniqueProducers = available.filter((producer, index) =>
      available.findIndex((item) => item.id === producer.id) === index);
    const work = productionWork(s, t, s.time, dt) * (isTutorial(s) ? 5 : 1);
    for (const p of uniqueProducers) {
      let left = work;
      while (left > 0) {
        const index = q.findIndex((j) => j.producerId === p.id);
        if (index < 0) break;
        const j = q[index],
          step = Math.min(left, j.remaining);
        j.remaining -= step;
        left -= step;
        if (j.remaining <= 1e-6) {
          q.splice(index, 1);
          spawn(s, j.type, t, p);
          s.matchCounters[t].unitsProduced++;
        } else break;
      }
    }
  }
}

function targetReference(target) {
  if (!target) return null;
  if (target.structure) {
    return { structure: target.structure, team: target.team, structureId: target.structureId };
  }
  if (target.base) return { base: true, team: target.team };
  return { id: target.id };
}

function resolveTarget(s, reference) {
  if (!reference) return null;
  if (reference.base) return s.bases[reference.team] ?? null;
  if (reference.structure) {
    const { structure, team, structureId } = reference;
    if (team !== 0 && team !== 1) return null;
    if (structure === 'fieldKitchen') {
      const kitchen = s.fieldKitchens?.[team];
      return kitchen && (structureId === undefined || kitchen.structureId === structureId) ? kitchen : null;
    }
    if (structure === 'slot') {
      return s.slots[team].find((slot) => slot.id === structureId)?.batiment ?? null;
    }
    if (structure === 'depot' && Number.isInteger(structureId)) {
      const mine = s.mines[structureId];
      if (mine?.depot && mine.owner === team) return mine.site;
    }
    return null;
  }
  return [...s.units, ...s.monsters].find((unit) => unit.id === reference.id) ?? null;
}

// Le groupe avance immédiatement. Si le premier rang engage dès le départ,
// les suivants le rejoignent sans ouvrir la formation au milieu de la mêlée.
const attackMoveDeploymentDelay = 2;

function startWaypoint(s, unit, point) {
  unit.path = route(unit.x, unit.y, point.x, point.y);
  if (!unit.path.length) unit.path = [{ x: point.x, y: point.y }];
  if (point.marchId) {
    unit.path.at(-1).marchId = point.marchId;
    unit.path.at(-1).formationSlot = true;
  }
  unit.attackDestination = point.attackMove ? point : null;
  if (point.attackMove && point.marchId) point.deployAt = s.time + attackMoveDeploymentDelay;
  unit.retreat = !point.attackMove && !point.target;
  unit.chasing = false;
  unit.target = resolveTarget(s, point.target);
  if (point.target && (!unit.target || unit.target.hp <= 0 || !canSee(s, unit.team, unit.target))) {
    unit.target = null;
    unit.path = [];
    unit.retreat = true;
  }
  if (unit.target && !canHit(s, unit, unit.target)) {
    unit.target = null;
    unit.retreat = true;
  }
  unit.autoTargetId = null;
  unit.lastRetargetAt = null;
  unit.hold = false;
  unit.repath = 0;
  unit.stuck = null;
}

function formationDestinations(units, x, y, spacing = 24) {
  const centerX = units.reduce((sum, unit) => sum + unit.x, 0) / units.length;
  const centerY = units.reduce((sum, unit) => sum + unit.y, 0) / units.length;
  const spreadX = units.reduce((sum, unit) => sum + (unit.x - centerX) ** 2, 0);
  const spreadY = units.reduce((sum, unit) => sum + (unit.y - centerY) ** 2, 0);
  const axis = spreadX >= spreadY ? 'x' : 'y';
  const secondaryAxis = axis === 'x' ? 'y' : 'x';
  const byOffset = (a, b) => a[axis] - b[axis] || a[secondaryAxis] - b[secondaryAxis];
  units.sort((a, b) => byOffset(a, b) || a.id - b.id);
  const targetCell = nearest(x, y);
  const targetX = (targetCell % COLS) * CELL + 10;
  const targetY = Math.floor(targetCell / COLS) * CELL + 10;
  // Centrer une paire ou un carré sur le clic, sans imposer une place au centre.
  // Si le terrain ne le permet pas, chercher les cases libres comme pour un grand groupe.
  if (spacing > 24 && units.length <= 4) {
    const half = Math.ceil(spacing / CELL) * CELL / 2;
    const slots = [];
    for (let index = 0; index < units.length; index++) {
      const primary = index % 2 ? half : -half;
      const secondary = units.length === 2 ? 0 : index < 2 ? -half : half;
      const px = x + (axis === 'x' ? primary : secondary);
      const py = y + (axis === 'y' ? primary : secondary);
      const slot = {
        x: Math.floor(px / CELL) * CELL + CELL / 2,
        y: Math.floor(py / CELL) * CELL + CELL / 2,
      };
      if (!clearSegment({ x: targetX, y: targetY }, slot)) break;
      slots.push(slot);
    }
    if (slots.length === units.length) return { destinations: slots.sort(byOffset), targetX, targetY };
  }
  const cells = [];
  for (let cell = 0; cell < walk.length; cell++) {
    if (!walk[cell]) continue;
    const px = (cell % COLS) * CELL + 10;
    const py = Math.floor(cell / COLS) * CELL + 10;
    cells.push({ x: px, y: py, distance: (px - targetX) ** 2 + (py - targetY) ** 2 });
  }
  cells.sort((a, b) => a.distance - b.distance);
  const destinations = [];
  const search = {};
  for (const cell of cells) {
    if (destinations.some((destination) =>
      Math.hypot(destination.x - cell.x, destination.y - cell.y) < spacing)) continue;
    const path = route(targetX, targetY, cell.x, cell.y, search);
    if (cell.distance > 0 && !path.length) continue;
    let previous = { x: targetX, y: targetY };
    let length = 0;
    for (const point of path) {
      length += Math.hypot(point.x - previous.x, point.y - previous.y);
      previous = point;
    }
    if (length > 1.5 * Math.sqrt(cell.distance)) continue;
    destinations.push(cell);
    if (destinations.length === units.length) break;
  }
  return { destinations: destinations.sort(byOffset), targetX, targetY };
}

function order(s, ids, x, y, target = null, retreat = !target, queue = false) {
  const units = s.units.filter((u) => ids.includes(u.id));
  if (!units.length) return;
  const marching = units.length > 1 && !target;
  // Les étapes d’attaque gardent leurs places compactes à l’arrivée.
  const spacing = marching && retreat ? Math.max(...units.map(unit => spriteSize(unit.type, unitStats(s, unit)))) : 24;
  const { destinations } = formationDestinations(units, x, y, spacing);
  if (marching) s.lastMarchId = (s.lastMarchId ?? 0) + 1;
  units.forEach((u, index) => {
    const destination = destinations[index % destinations.length];
    const unitTarget = target && canHit(s, u, target) ? target : null;
    const unitRetreat = retreat || (target !== null && unitTarget === null);
    if (queue === true) cancelLeap(u);
    cancelDevour(u);
    clearBuildOrder(u);
    if (queue === true) {
      u.orderQueue ??= [];
      if (u.orderQueue.length >= 8) return;
      const point = { x: destination.x, y: destination.y, attackMove: !unitRetreat };
      if (marching) point.marchId = s.lastMarchId;
      if (unitTarget) {
        point.x = unitTarget.x;
        point.y = unitTarget.y;
        point.target = targetReference(unitTarget);
        point.attackMove = false;
      }
      u.orderQueue.push(point);
      if (u.orderQueue.length === 1 &&
          (u.harvest || u.manual || u.patrol || u.followId || (!u.path.length && !u.target && !u.chasing))) {
        u.followId = null;
        u.patrol = null;
        u.manual = null;
        u.harvest = null;
        u.queueActive = true;
        startWaypoint(s, u, point);
      }
      return;
    }
    if (marching && !unitRetreat) {
      destination.marchId = s.lastMarchId;
      destination.deployAt = s.time + attackMoveDeploymentDelay;
    }
    resetUnitOrder(u, unitTarget, unitRetreat, !unitRetreat && !unitTarget ? destination : null);
    // Plusieurs clics sur la même place avant le premier pas gardent le trajet intact.
    const previous = u.path.at(-1);
    if (!marching || !previous?.marchId || previous.remaining !== undefined ||
        previous.x !== destination.x || previous.y !== destination.y) {
      u.path = route(u.x, u.y, destination.x, destination.y);
    }
    if (!u.path.length) u.path = [{ x: destination.x, y: destination.y }];
    if (marching) u.path.at(-1).marchId = s.lastMarchId;
    if (units.length > 1 && !target) u.path.at(-1).formationSlot = true;
  });
}
function resetUnitOrder(unit, target, retreat, attackDestination) {
  cancelLeap(unit);
  delete unit.dodge;
  delete unit.pendingPoint;
  delete unit.pendingSpell;
  clearBuildOrder(unit);
  unit.orderQueue = [];
  unit.queueActive = false;
  unit.followId = null;
  unit.patrol = null;
  unit.manual = null;
  unit.harvest = null;
  unit.attackDestination = attackDestination;
  unit.chasing = false;
  unit.target = target;
  unit.autoTargetId = null;
  unit.lastRetargetAt = null;
  unit.hold = false;
  unit.retreat = retreat;
  unit.repath = 0;
  unit.stuck = null;
}
function cancelDevour(unit) {
  if (!unit.devour) return;
  unit.devour = null;
  unit.path = [];
  unit.retreat = false;
  unit.stuck = null;
}
const SCAVENGE_RADIUS = 180;
const SCAVENGE_DANGER_RADIUS = 220;
const SCAVENGE_DAMAGE_DELAY = 3;

function isMilitaryRat(s, unit) {
  return isRats(s, unit.team) && !unit.base && !unit.structure && targetPriority(s, unit) === 1;
}
function setScavenge(s, team, ids, enabled) {
  if (!isRats(s, team) || s.winner !== null || typeof enabled !== 'boolean') return;
  const selectedIds = new Set(ids);
  for (const unit of s.units) {
    if (unit.team !== team || !isMilitaryRat(s, unit) || unit.hp <= 0 || !selectedIds.has(unit.id)) continue;
    if (enabled) delete unit.scavengeDisabled;
    else {
      unit.scavengeDisabled = true;
      if (unit.devour?.automatic) cancelDevour(unit);
    }
  }
}
function abilityStatus(s, team, { ability, ids, x, y, targetId }, family, approach = false) {
  if (s.winner !== null) return { reason: 'La partie est terminée.' };
  const def = CAPACITES.find(entry => entry.id === ability);
  if (family === 'soutien' && def?.famille !== family) return { reason: 'Capacité inconnue.' };
  if (family === 'sort' && def?.famille !== family) return { reason: 'Sort indisponible' };
  if (def?.famille === 'soutien') return supportStatus(s, team, def, ids);
  if (def?.famille === 'bond') {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { reason: 'Point invalide.' };
    const { ready, reason, readyAt, remaining } = spellStatus(s, team, ability, ids);
    if (!ready.length) return { reason, readyAt, remaining };
    const aim = { x: Math.max(0, Math.min(W - 1, x)), y: Math.max(0, Math.min(H - 1, y)) };
    return { reason: null, caster: ready[0], casters: ready, aim, def };
  }
  if (def?.famille === 'sort') {
    const { ready, targets, reason, readyAt, remaining } = spellStatus(s, team, ability, ids);
    if (!ready.length) return { reason, readyAt, remaining };
    const target = targets.find(unit => unit.id === targetId);
    if (!target) return { reason: 'Cible invalide' };
    const caster = closestCaster(ready, target);
    const shape = { x: target.x, y: target.y, radius: 0, halfAngle: Math.PI };
    return { reason: null, caster, target, shape, def };
  }
  if (!def || def.unite.faction !== factionOf(s, team)) return { reason: 'Capacité indisponible.' };
  if (def.recherche) {
    const research = RESEARCHES[def.recherche];
    if (!research || !(s.upgrades[team][research.stat] >= research.level)) {
      return { reason: 'Recherche requise.' };
    }
  }
  if (def.cible === 'unite') {
    const target = s.units.find(unit => unit.id === targetId && unit.hp > 0 && unit.team !== team);
    if (!target || !canSee(s, team, target)) return { reason: 'Cible inaccessible.' };
    x = target.x;
    y = target.y;
  }
  if (def.cible !== 'soi' && !(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x < W && y >= 0 && y < H)) {
    return { reason: 'Point invalide.' };
  }
  const selected = new Set(ids);
  let caster = null;
  let nearest = Infinity;
  let readyAt = Infinity;
  for (const unit of s.units) {
    if (unit.team !== team || unit.hp <= 0 || unit.type !== def.unite.type || !selected.has(unit.id)) continue;
    const distance = def.cible === 'soi' ? 0 : Math.hypot(x - unit.x, y - unit.y);
    if (distance > def.portee && !(approach && def.cible === 'point')) continue;
    if (unit.pendingPoint?.ability === ability) continue;
    const available = abilityReadyAt(s, unit, def);
    readyAt = Math.min(readyAt, available);
    if (available > s.time + 1e-9 || distance >= nearest) continue;
    caster = unit;
    nearest = distance;
  }
  if (!caster) {
    if (!Number.isFinite(readyAt)) return { reason: 'Aucun lanceur à portée.' };
    return { reason: 'Capacité en recharge.', readyAt, remaining: readyAt - s.time };
  }
  const cone = def.famille === 'cone';
  if (cone && !nearest) return { reason: 'Indiquez une direction.' };
  const centered = cone || def.cible === 'soi';
  const shape = {
    x: centered ? caster.x : x,
    y: centered ? caster.y : y,
    radius: def.rayon,
    direction: cone ? Math.atan2(y - caster.y, x - caster.x) : 0,
    halfAngle: cone ? def.angle * Math.PI / 360 : Math.PI,
  };
  return { reason: null, caster, shape, def };
}

function inAbilityShape(shape, point) {
  if (shape.arrow) return false;
  const dx = point.x - shape.x;
  const dy = point.y - shape.y;
  const distance = Math.hypot(dx, dy);
  if (distance > shape.radius) return false;
  if (shape.halfAngle === Math.PI) return true;
  const projection = dx * Math.cos(shape.direction) + dy * Math.sin(shape.direction);
  return projection + 1e-9 >= distance * Math.cos(shape.halfAngle);
}

function leapVisible(s, team, { x, y, arrow }) {
  const dx = arrow.x - x;
  const dy = arrow.y - y;
  const length = Math.hypot(dx, dy);
  for (let distance = 0; distance < length; distance += CELL) {
    const fraction = distance / length;
    if (visibleAt(s, team, x + dx * fraction, y + dy * fraction)) return true;
  }
  return visibleAt(s, team, arrow.x, arrow.y);
}

function abilitySignals(s, team) {
  const signals = [];
  // La recharge commune garantit un seul groupe en préavis par équipe.
  const groups = new Map();
  for (const unit of s.units) {
    if (unit.hp > 0 && unit.casting?.aim) {
      const { aim, start, end } = unit.casting;
      if (!groups.has(unit.team)) {
        groups.set(unit.team, { shape: { arrow: aim, x: 0, y: 0 }, start, end, team: unit.team, count: 0 });
      }
      const group = groups.get(unit.team);
      group.shape.x += unit.x;
      group.shape.y += unit.y;
      group.count++;
      continue;
    }
    if (!unit.casting?.shape || unit.hp <= 0) continue;
    const { shape, start, end } = unit.casting;
    if (team != null && !visibleAt(s, team, shape.x, shape.y)) continue;
    signals.push({ shape, start, end, team: unit.team });
  }
  for (const { count, ...signal } of groups.values()) {
    signal.shape.x /= count;
    signal.shape.y /= count;
    if (team != null && team !== signal.team && !leapVisible(s, team, signal.shape)) continue;
    signals.push(signal);
  }
  return signals;
}

// Sans sélection, le client développe la liste avant l’envoi. Une liste
// filtrée à vide par le serveur ne doit jamais commander toute l’armée.
function dodgePlan(s, team, point, selection = null) {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const signals = s.abilitySignals ?? abilitySignals(s, team);
  const signal = signals.find(({ team: owner, start, end, shape }) =>
    owner !== team && start <= s.time && s.time < end && inAbilityShape(shape, point));
  if (!signal) return null;
  const units = s.units.filter(unit =>
    unit.team === team && unit.hp > 0 &&
    (selection ? selection.has(unit.id) : unit.type !== 'commis') &&
    inAbilityShape(signal.shape, unit));
  return { signal, units };
}

function dodgeExit(shape, unit) {
  const dx = unit.x - shape.x;
  const dy = unit.y - shape.y;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  let normal = angle;
  let gap = shape.radius - distance;
  // Dans un cône, la sortie la plus proche peut traverser un côté.
  if (shape.halfAngle < Math.PI) {
    for (const side of [-1, 1]) {
      const edge = shape.direction + side * shape.halfAngle;
      if (Math.cos(angle - edge) < 0) continue;
      const lateral = distance * Math.abs(Math.sin(angle - edge));
      if (lateral >= gap) continue;
      normal = edge + side * Math.PI / 2;
      gap = lateral;
    }
  }
  return {
    x: unit.x + (gap + 20) * Math.cos(normal),
    y: unit.y + (gap + 20) * Math.sin(normal),
  };
}

function dodgeAbility(s, team, command) {
  const plan = dodgePlan(s, team, command, new Set(command.ids));
  if (!plan) return 0;
  for (const unit of plan.units) {
    cancelLeap(unit);
    unit.dodge = { ...dodgeExit(plan.signal.shape, unit), end: plan.signal.end };
  }
  return plan.units.length;
}

function castAbility(s, team, command, { preview = false, family } = {}) {
  const status = abilityStatus(s, team, command, family, !preview);
  const { reason, caster, shape, def, target } = status;
  if (preview && status.readyAt != null) {
    return { reason, readyAt: status.readyAt, remaining: status.remaining };
  }
  if (preview) return { reason };
  if (reason) return reason;
  if (def.famille === 'bond') {
    startAbilityCooldown(s, caster, def);
    const { casters, aim } = status;
    const { destinations, targetX, targetY } = formationDestinations(casters, aim.x, aim.y);
    casters.forEach((unit, index) => {
      // Appliquer le décalage du rang de marche sans dépasser la portée du bond.
      const slot = destinations[index % destinations.length];
      const distance = Math.hypot(aim.x - unit.x, aim.y - unit.y);
      const reach = def.portee / Math.max(distance, def.portee);
      const dx = (aim.x - unit.x) * reach + slot.x - targetX;
      const dy = (aim.y - unit.y) * reach + slot.y - targetY;
      const factor = def.portee / Math.max(def.portee, Math.hypot(dx, dy));
      unit.casting = {
        start: s.time, end: s.time + def.preavis, aim, effect: def.effet,
        x: unit.x + dx * factor, y: unit.y + dy * factor,
      };
    });
    return null;
  }
  if (def.cible === 'point' && distanceSquared(caster, command) > def.portee ** 2) {
    const { x, y } = command;
    order(s, [caster.id], x, y);
    caster.pendingPoint = { ability: def.id, x, y };
    return null;
  }
  if (target) {
    approachSpellTarget(s, caster, target, command.ability, def.portee);
    return null;
  }
  if (def.famille === 'soutien') {
    for (const source of status.casters) {
      startAbilityCooldown(s, source, def);
      resolveSupport(s, source, status.allies, def);
    }
    return null;
  }
  startAbilityCooldown(s, caster, def);
  caster.casting = { shape, start: s.time, end: s.time + def.preavis, effect: def.effet };
  if (!def.preavis) resolveAbility(s, caster);
  return null;
}

function abilityReadyAt(s, unit, def) {
  if (def.famille === 'soutien' && !def.rechargeEquipe) return unit[def.id + 'ReadyAt'] ?? 0;
  const cooldowns = def.rechargeEquipe ? s.teamAbilityReadyAt?.[unit.team] : unit.abilityReadyAt;
  return Math.max(cooldowns?.[def.id] ?? 0, unit.casting?.end ?? 0);
}

function startAbilityCooldown(s, caster, def) {
  const team = caster.team;
  if (def.famille === 'soutien' && !def.rechargeEquipe) {
    caster[def.id + 'ReadyAt'] = s.time + def.recharge;
    return;
  }
  let cooldowns;
  if (def.rechargeEquipe) {
    s.teamAbilityReadyAt ??= {};
    s.teamAbilityReadyAt[team] ??= {};
    cooldowns = s.teamAbilityReadyAt[team];
  } else {
    caster.abilityReadyAt ??= {};
    cooldowns = caster.abilityReadyAt;
  }
  cooldowns[def.id] = s.time + def.recharge;
}

function cancelLeap(unit) {
  if (unit.casting?.aim) delete unit.casting;
}

function resolveAbility(s, caster) {
  if (caster.casting.aim) {
    caster.leap = caster.casting;
    delete caster.casting;
    return;
  }
  const { shape, effect } = caster.casting;
  delete caster.casting;
  for (const enemy of s.units) {
    if (enemy.team === caster.team || enemy.hp <= 0 || !inAbilityShape(shape, enemy)) continue;
    applyAbilityEffect(s, caster, enemy, effect);
  }
}

function applyAbilityEffect(s, caster, enemy, effect) {
  if (effect.type === 'degats') {
    applyDamage(s, enemy, effect.montant, caster, s.time, 'ability');
  } else if (effect.statut === 'ralentissement') {
    enemy.slowUntil = Math.max(enemy.slowUntil ?? 0, s.time + effect.duree);
  } else if (effect.statut === 'poison' && (enemy.poisonUntil ?? 0) < s.time + effect.duree) {
    enemy.poisonUntil = s.time + effect.duree;
    enemy.poisonFrom = s.time;
    enemy.poisonSource = { id: caster.id, team: caster.team };
  }
}

function unitAbility(s, team, ability, ids, options) {
  const result = castAbility(s, team, { ability, ids }, { family: 'soutien', preview: options?.preview });
  return options?.preview ? result : { reason: result };
}

function supportStatus(s, team, def, ids) {
  if (!isCooks(s, team)) return { reason: 'Capacité réservée aux Cuistots-Furieux.' };
  const selected = new Set(ids);
  const allies = s.units.filter(unit => unit.team === team && unit.hp > 0);
  const sources = allies.filter(unit => unit.type === def.unite.type && selected.has(unit.id));
  if (!sources.length) return { reason: `Sélectionnez : ${stats(def.unite.type, team, s).name}.` };
  if (def.recherche) {
    const research = RESEARCHES[def.recherche];
    if (!(s.upgrades[team][research.stat] >= research.level)) return { reason: 'Recherche Bouclier requise.' };
  }
  const available = unit => abilityReadyAt(s, unit, def);
  const readyAt = Math.min(...sources.map(available));
  const remaining = Math.max(0, Math.ceil(readyAt - s.time - 1e-9));
  if (remaining) return { readyAt, remaining, reason: `${def.nom} dans ${remaining} s` };
  const casters = sources.filter(unit => available(unit) <= s.time + 1e-9);
  const caster = casters[0];
  const shape = { x: caster.x, y: caster.y, radius: def.rayon, halfAngle: Math.PI };
  return { reason: null, readyAt, remaining, def, allies, casters, caster, shape };
}

function resolveSupport(s, caster, allies, def) {
  const until = s.time + def.effet.duree;
  if (def.effet.type === 'bouclier') {
    caster.shieldUntil = until;
    return;
  }
  const healRate = def.effet.montant / def.effet.duree;
  for (const ally of allies) {
    if (distanceSquared(caster, ally) > def.rayon ** 2) continue;
    if (ally.healUntil > s.time && ally.healRate > healRate) continue;
    ally.healUntil = until;
    ally.healRate = healRate;
  }
}

function tickGroupHeal(unit, time, dt) {
  if (unit.healUntil == null) return;
  const start = Math.max(time - dt, unit.healUntil - SPELLS.groupHeal.effectDuration);
  const seconds = Math.min(time, unit.healUntil) - start;
  if (seconds > 0 && unit.hp > 0) {
    unit.hp = Math.min(unit.max, unit.hp + unit.healRate * seconds);
  }
  if (unit.healUntil <= time + 1e-9) {
    delete unit.healUntil;
    delete unit.healRate;
  }
}

function spellStatus(s, team, spell, casterIds) {
  const ready = [];
  const def = CAPACITES.find(entry => entry.id === spell);
  if (!def || (def.cible !== 'point' && def.cible !== 'unite') || def.unite.faction !== factionOf(s, team)) {
    return { ready, reason: 'Sort indisponible' };
  }
  const research = RESEARCHES[def.recherche];
  if (research && !(s.upgrades[team][research.stat] >= research.level)) {
    return { ready, reason: "Recherche à l'Autel" };
  }
  const ids = new Set(Array.isArray(casterIds) ? casterIds : []);
  if (def.rechargeEquipe && s.units.some(unit => unit.team === team && unit.hp > 0 && unit.pendingSpell === spell)) {
    return { ready, reason: 'Lancement en cours' };
  }
  let readyAt = Infinity;
  let approaching = false;
  for (const unit of s.units) {
    if (unit.team !== team || unit.type !== def.unite.type || unit.hp <= 0 || !ids.has(unit.id)) continue;
    if (unit.pendingSpell === spell || unit.pendingPoint?.ability === spell) {
      approaching = true;
      continue;
    }
    const time = abilityReadyAt(s, unit, def);
    if (time <= s.time + 1e-9) ready.push(unit);
    readyAt = Math.min(time, readyAt);
  }
  if (!ready.length) {
    if (readyAt === Infinity) {
      const selection = def.famille === 'bond' ? 'Sélectionnez un Éboueur' : 'Sélectionnez un Chaman';
      return { ready, reason: approaching ? 'Lancement en cours' : selection };
    }
    const remaining = Math.ceil(readyAt - s.time);
    return { ready, readyAt, remaining, reason: 'Recharge · ' + remaining + ' s' };
  }
  if (def.cible === 'point') return { ready, targets: [], reason: null };
  const targets = s.units.filter((unit) => unit.team === 1 - team && unit.hp > 0 && canSee(s, team, unit));
  return { ready, targets, reason: targets.length ? null : 'Aucune cible visible' };
}

function closestCaster(ready, target) {
  return ready.reduce((best, unit) => distanceSquared(unit, target) < distanceSquared(best, target) ? unit : best);
}

function castSpell(s, team, { spell, casterIds, targetId }) {
  return castAbility(s, team, { ability: spell, ids: casterIds, targetId }, { family: 'sort' });
}

function approachSpellTarget(s, caster, target, spell, range) {
  cancelDevour(caster);
  resetUnitOrder(caster, target, false, null);
  caster.path = [];
  caster.pendingSpell = spell;
  if (distanceSquared(caster, target) <= (range ?? stats(caster.type, caster.team, s).range) ** 2) {
    releaseSpell(s, caster, target);
  }
}

function releaseSpell(s, caster, target) {
  const spell = caster.pendingSpell;
  delete caster.pendingSpell;
  const def = CAPACITES.find(entry => entry.id === spell && entry.famille === 'sort');
  if (!def || abilityReadyAt(s, caster, def) > s.time + 1e-9) return;
  startAbilityCooldown(s, caster, def);
  applyAbilityEffect(s, caster, target, def.effet);
}

function tickPoison(s, unit, start) {
  if (unit.poisonUntil == null) return;
  const activeFrom = unit.poisonFrom ?? unit.poisonUntil - SPELLS.poison.effectDuration;
  const end = Math.min(s.time, unit.poisonUntil);
  const seconds = end - Math.max(start, activeFrom);
  if (unit.hp > 0 && seconds > 0) {
    applyDamage(s, unit, seconds * SPELLS.poison.damagePerSecond, unit.poisonSource, end, 'poison');
  }
  if (unit.poisonUntil <= s.time + 1e-9) {
    delete unit.poisonFrom;
    delete unit.poisonUntil;
    delete unit.poisonSource;
  }
}

function scavengeThreat(s, rat) {
  return s.units.some((enemy) => enemy.team !== rat.team && enemy.hp > 0 &&
    targetPriority(s, enemy) === 1 && distanceSquared(rat, enemy) < SCAVENGE_DANGER_RADIUS ** 2);
}
function scavenge(s, rat) {
  if (rat.scavengeDisabled || rat.devour || rat.hold || rat.path.length || rat.target ||
      rat.orderQueue?.length || rat.queueActive || rat.patrol || rat.followId || rat.manual ||
      rat.harvest || (rat.chasing && rat.attackDestination) ||
      s.time - (rat.lastDamageAt ?? -Infinity) + 1e-9 < SCAVENGE_DAMAGE_DELAY) return;
  const corpses = s.corpses.filter((corpse) =>
    distanceSquared(rat, corpse) < SCAVENGE_RADIUS ** 2 &&
    !s.units.some((unit) => unit.hp > 0 && unit.devour?.corpseId === corpse.id));
  if (!corpses.length || scavengeThreat(s, rat)) return;
  corpses.sort(nearestTo(rat));
  for (const corpse of corpses) {
    const path = route(rat.x, rat.y, corpse.x, corpse.y);
    if (!path.length && distanceSquared(rat, corpse) > 24 ** 2) continue;
    resetUnitOrder(rat, null, true, null);
    rat.devour = { corpseId: corpse.id, startedAt: null, automatic: true };
    rat.path = path;
    return;
  }
}
function stop(s, team, ids) {
  const selectedIds = new Set(ids);
  for (const unit of s.units) {
    if (unit.team !== team || !(unit.hp > 0) || !selectedIds.has(unit.id)) continue;
    cancelDevour(unit);
    resetUnitOrder(unit, null, false, null);
    unit.path = [];
  }
}
function hold(s, team, ids) {
  const selectedIds = new Set(ids);
  for (const unit of s.units) {
    if (unit.team !== team || !(unit.hp > 0) || !selectedIds.has(unit.id)) continue;
    cancelLeap(unit);
    cancelDevour(unit);
    clearBuildOrder(unit);
    unit.orderQueue = [];
    unit.queueActive = false;
    unit.patrol = null;
    unit.manual = null;
    unit.followId = null;
    unit.harvest = null;
    unit.retreat = false;
    unit.path = [];
    delete unit.pendingPoint;
    delete unit.pendingSpell;
    unit.target = null;
    delete unit.dodge;
    unit.hold = true;
  }
}
function devour(s, team, ids, corpseId) {
  const corpse = s.corpses.find((item) => item.id === corpseId && item.expiresAt > s.time);
  const units = s.units.filter((unit) => ids.includes(unit.id) && unit.team === team && unit.hp > 0);
  if (!corpse || !visibleAt(s, team, corpse.x, corpse.y)) return false;
  order(s, units.map((unit) => unit.id), corpse.x, corpse.y);
  const reservedBy = s.units.find((unit) => unit.hp > 0 && unit.devour?.corpseId === corpseId);
  if (reservedBy && !reservedBy.devour.automatic) return false;
  const eater = units.filter((unit) => isRats(s, unit.team) && unit.type !== 'commis')
    .sort((a, b) => Math.hypot(a.x - corpse.x, a.y - corpse.y) - Math.hypot(b.x - corpse.x, b.y - corpse.y) || a.id - b.id)[0];
  if (!eater) return false;
  const companions = units.filter((unit) => unit !== eater).map((unit) => unit.id);
  order(s, companions, corpse.x + 48, corpse.y);
  if (reservedBy) cancelDevour(reservedBy);
  startDevour(eater, corpse);
  return true;
}
function startDevour(eater, corpse) {
  eater.devour = { corpseId: corpse.id, startedAt: null };
  eater.path = route(eater.x, eater.y, corpse.x, corpse.y);
}
const KING_FEAST_RADIUS = 200;
const KING_FEAST_COOLDOWN = 30;

function distanceSquared(a, b) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}
function nearestTo(origin) {
  return (a, b) => distanceSquared(origin, a) - distanceSquared(origin, b) || a.id - b.id;
}
function kingFeastPlan(s, team) {
  if (s.winner !== null) return { reason: 'La partie est terminée.' };
  if (!isRats(s, team)) return { reason: 'Seuls les Rats-Goût ont la Curée.' };
  const king = s.units.find((unit) => unit.team === team && unit.type === 'hero' && unit.hp > 0);
  if (!king) return { reason: 'Roi-Rat absent.' };
  const remaining = Math.ceil((abilityState(s, team)?.kingFeastReadyAt ?? 0) - s.time - 1e-9);
  if (remaining > 0) return { reason: `Curée prête dans ${remaining} s.` };
  const inRange = (item) => distanceSquared(king, item) <= KING_FEAST_RADIUS ** 2;
  const reserved = new Set(s.units.filter((unit) => unit.hp > 0 && unit.devour)
    .map((unit) => unit.devour.corpseId));
  const corpses = s.corpses.filter((corpse) =>
    corpse.expiresAt > s.time && inRange(corpse) && !reserved.has(corpse.id));
  const rats = s.units.filter((unit) =>
    unit.team === team && unit.hp > 0 && unit.type !== 'commis' && !unit.devour && inRange(unit));
  if (!corpses.length || !rats.length) return { reason: 'Aucun cadavre à portée.' };
  return { reason: null, king, corpses, rats };
}
function kingFeastBlockReason(s, team) {
  return kingFeastPlan(s, team).reason;
}
function kingFeast(s, team) {
  const { reason, king, corpses, rats } = kingFeastPlan(s, team);
  if (reason) return { ok: false, reason };
  corpses.sort(nearestTo(king));
  for (const corpse of corpses) {
    if (!rats.length) break;
    rats.sort(nearestTo(corpse));
    const eater = rats.shift();
    resetUnitOrder(eater, null, true, null);
    startDevour(eater, corpse);
  }
  abilityState(s, team).kingFeastReadyAt = s.time + KING_FEAST_COOLDOWN;
  return { ok: true };
}
function devourTick(s, unit, dt) {
  const corpse = s.corpses.find((item) => item.id === unit.devour.corpseId);
  if (!corpse) {
    cancelDevour(unit);
    return;
  }
  if (unit.devour.startedAt == null) {
    if (Math.hypot(unit.x - corpse.x, unit.y - corpse.y) <= 24) {
      unit.path = [];
      unit.devour.startedAt = s.time;
    } else {
      let remaining = stats(unit.type, unit.team, s).speed * slowMultiplier(s, unit) * dt;
      while (remaining > 0 && unit.path.length) {
        const point = unit.path[0];
        const distance = Math.hypot(point.x - unit.x, point.y - unit.y);
        const step = Math.min(distance, remaining);
        if (distance > 0) moveSafely(unit, (point.x - unit.x) / distance * step, (point.y - unit.y) / distance * step);
        remaining -= step;
        if (Math.hypot(point.x - unit.x, point.y - unit.y) > 0.01) break;
        unit.path.shift();
      }
      if (!unit.path.length && Math.hypot(unit.x - corpse.x, unit.y - corpse.y) > 24) cancelDevour(unit);
    }
    return;
  }
  const duration = unit.type === 'hero' ? 3 : 4;
  if (s.time - unit.devour.startedAt + 1e-9 < duration) return;
  const amount = corpse.type === 'sanglier' || corpse.type === 'goinfre' ? 10 : 6;
  s.ingredients[unit.team].viande += amount;
  unit.hp = Math.min(unit.max, unit.hp + unit.max * 0.3);
  s.devourEvents.push({ x: unit.x, y: unit.y, team: unit.team, amount, time: s.time });
  s.corpses = s.corpses.filter((item) => item.id !== corpse.id);
  cancelDevour(unit);
}
function patrol(s, ids, x, y) {
  const origins = new Map(
    s.units
      .filter((unit) => ids.includes(unit.id))
      .map((unit) => [unit.id, { x: unit.x, y: unit.y }]),
  );
  order(s, ids, x, y, null, false);
  for (const unit of s.units) {
    if (!origins.has(unit.id)) continue;
    unit.patrol = { points: [origins.get(unit.id), { ...unit.path.at(-1) }], index: 1 };
  }
}

function mineBuildBlockReason(s, team, index) {
  if (s.winner !== null) return 'La partie est terminée.';
  const mine = s.mines[index];
  if (!Number.isInteger(index) || !mine) return 'Mine indisponible.';
  if ((mine.owner === team && index < 2) || (mine.depot && mine.owner !== null)) {
    return 'Mine déjà occupée.';
  }
  if (!(s.rubies[team] >= RULES.mineCost)) return `${RULES.mineCost} rubis nécessaires.`;
  if (s.units.some((unit) => unit.hp > 0 && unit.team !== team &&
      Math.hypot(unit.x - mine.x, unit.y - mine.y) < 95)) return 'Mine contestée.';
  return null;
}

function build(s, team, index) {
  if (mineBuildBlockReason(s, team, index)) return false;
  const m = s.mines[index];
  if (!s.units.some((u) => u.hp > 0 && u.team === team && Math.hypot(u.x - m.x, u.y - m.y) < 95)) {
    return false;
  }
  s.rubies[team] -= RULES.mineCost;
  m.owner = team;
  if (index >= 2) {
    m.site ??= { x: m.x - 60, y: m.y + 30 };
    if (m.site.team !== team) delete m.site.lastDamageEventAt;
    initStructure(m.site, 'depot', index, team, DEPOT_HP);
    m.site.readyAt = s.time + RULES.depotConstructionTime;
    m.depot = true;
  }
  visibility(s);
  return true;
}
function builderFor(s, team, workerId) {
  if (!Number.isSafeInteger(workerId)) return null;
  return s.units.find((unit) => unit.id === workerId && unit.team === team &&
    unit.type === 'commis' && unit.hp > 0);
}

function buildOrderTarget(s, team, order) {
  if (order.kind === 'build') {
    if (!Number.isInteger(order.index) || order.index < 2) return null;
    const mine = s.mines[order.index];
    if (!mine) return null;
    const cell = Math.floor(mine.y / CELL) * COLS + Math.floor(mine.x / CELL);
    return s.explored[team]?.[cell] || visibleAt(s, team, mine.x, mine.y) ? mine : null;
  }
  if (typeof order.slotId !== 'string' || !order.slotId) return null;
  return s.slots[team].find((slot) => slot.id === order.slotId &&
    (order.baseId === undefined || order.baseId === slot.baseId));
}

function buildOrderBlockReason(s, team, order) {
  if (!builderFor(s, team, order.workerId)) return 'Sélectionnez un ouvrier à vous.';
  return buildTargetBlockReason(s, team, order);
}

function buildTargetBlockReason(s, team, order) {
  const target = buildOrderTarget(s, team, order);
  if (!target) return order.kind === 'build' ? 'Mine indisponible.' : 'Emplacement indisponible.';
  return order.kind === 'build'
    ? mineBuildBlockReason(s, team, order.index)
    : constructBlockReason(s, team, order.type, target.baseId, target.id);
}

function inBuildRange(unit, target, kind) {
  return Math.hypot(unit.x - target.x, unit.y - target.y) < (kind === 'build' ? 95 : 24);
}

function issueBuildOrder(s, team, command) {
  const reason = buildOrderBlockReason(s, team, command);
  if (reason) return reason;
  const unit = builderFor(s, team, command.workerId);
  const target = buildOrderTarget(s, team, command);
  const path = inBuildRange(unit, target, command.kind) ? [] : route(unit.x, unit.y, target.x, target.y);
  if (!inBuildRange(path.at(-1) ?? unit, target, command.kind)) return 'Trajet impossible vers le chantier.';

  cancelDevour(unit);
  resetUnitOrder(unit, null, true, null);
  unit.path = path;
  unit.buildOrder = command.kind === 'build'
    ? { kind: 'build', index: command.index }
    : { kind: 'construct', type: command.type, baseId: target.baseId, slotId: target.id };
  return null;
}

function clearBuildOrder(unit) {
  delete unit.harvestAfterBuild;
  if (!unit.buildOrder) return;
  delete unit.buildOrder;
  unit.path = [];
  unit.retreat = false;
  unit.stuck = null;
}

function cancelBuildOrder(s, team, workerId) {
  const unit = builderFor(s, team, workerId);
  if (!unit?.buildOrder) return 'Aucun ordre de construction à annuler.';
  clearBuildOrder(unit);
  return null;
}

function finishBuildOrder(s, unit, reason = null) {
  const order = unit.buildOrder;
  clearBuildOrder(unit);
  if (!reason) {
    const started = trackResourceSpend(s, unit.team, () => order.kind === 'build'
      ? build(s, unit.team, order.index)
      : construct(s, unit.team, order.type, order.baseId, order.slotId));
    if (started) {
      if (order.kind === 'build') {
        unit.harvestAfterBuild = order.index;
      } else {
        const mineIndex = order.baseId.startsWith('mine_') ? Number(order.baseId.slice(5)) : unit.team;
        assignHarvest(s, unit, mineIndex);
      }
      return;
    }
    reason = 'Chantier indisponible.';
  }
  s.buildFailures ??= [];
  const id = (s.buildFailures.at(-1)?.id ?? 0) + 1;
  s.buildFailures.push({ id, team: unit.team, time: s.time, reason });
  if (s.buildFailures.length > 24) s.buildFailures.shift();
}

function checkBuildArrival(s, unit) {
  if (unit.hp <= 0) {
    finishBuildOrder(s, unit, 'Ouvrier mort en route.');
    return;
  }
  const order = unit.buildOrder;
  const target = buildOrderTarget(s, unit.team, order);
  if (target && inBuildRange(unit, target, order.kind)) {
    finishBuildOrder(s, unit, buildTargetBlockReason(s, unit.team, order));
  } else if (!target || !unit.path.length) {
    finishBuildOrder(s, unit, target ? 'Trajet impossible vers le chantier.' : buildTargetBlockReason(s, unit.team, order));
  }
}

function visibleAt(s, t, x, y) {
  let cx = Math.floor(x / CELL),
    cy = Math.floor(y / CELL);
  return cx >= 0 && cx < COLS && cy >= 0 && cy < ROWS && !!s.visible[t][cy * COLS + cx];
}
function canSee(s, t, u) {
  if (u.team === t) return true;
  if (!visibleAt(s, t, u.x, u.y)) return false;
  if (
    !u.base &&
    !u.structure &&
    forest(u) &&
    !s.units.some((a) => a.team === t && Math.hypot(a.x - u.x, a.y - u.y) < RULES.forestReveal)
  )
    return false;
  return true;
}
function visionBounds(source, radius) {
  return {
    minX: Math.max(0, Math.ceil((source.x - radius - 10) / CELL)),
    maxX: Math.min(COLS - 1, Math.floor((source.x + radius - 10) / CELL)),
    minY: Math.max(0, Math.ceil((source.y - radius - 10) / CELL)),
    maxY: Math.min(ROWS - 1, Math.floor((source.y + radius - 10) / CELL)),
  };
}

function visibility(s, affectedTeam, bounds) {
  for (const team of affectedTeam === undefined ? [0, 1] : [affectedTeam]) {
    const visible = s.visible[team];
    const explored = s.explored[team];
    // Une perte de bâtiment rafraîchit seulement le secteur touché, sans décaler le brouillard périodique.
    if (bounds) {
      for (let cy = bounds.minY; cy <= bounds.maxY; cy++) {
        visible.fill(0, cy * COLS + bounds.minX, cy * COLS + bounds.maxX + 1);
      }
    } else {
      visible.fill(0);
    }
    const kitchen = s.fieldKitchens?.[team];
    const sources = [
      ...sideBaseSites(s, team).map((site) => ({ ...site, vision: BASE_SITE_VISION })),
      ...s.units
        .filter((unit) => unit.team === team)
        .map((unit) => ({ x: unit.x, y: unit.y, vision: stats(unit.type, team, s).vision })),
      ...s.mines.filter((mine) => mine.owner === team).map((mine) => ({ ...mine, vision: MINE_VISION })),
      ...s.mines
        .filter((mine) => mine.owner === team && isDepotUnderConstruction(mine) && mine.site.hp > 0)
        .map((mine) => ({ ...mine.site, vision: DEPOT_CONSTRUCTION_VISION })),
      ...s.slots[team]
        .filter((slot) => slot.occupe && slot.batiment?.hp > 0)
        .map((slot) => ({ ...slot.batiment, vision: PRODUCTION_VISION })),
      ...s.watchtowers.filter((tower) => tower.owner === team).map((tower) => ({ ...tower, vision: RULES.towerVision })),
      { ...s.pantries[team], vision: 80 },
    ];
    if (kitchen?.hp > 0) sources.push({ ...kitchen, vision: FIELD_KITCHEN_VISION });
    // Visit only cells inside each source's bounds. The radius test is strict.
    for (const source of sources) {
      const sourceBounds = visionBounds(source, source.vision);
      const minX = Math.max(sourceBounds.minX, bounds?.minX ?? 0);
      const maxX = Math.min(sourceBounds.maxX, bounds?.maxX ?? COLS - 1);
      const minY = Math.max(sourceBounds.minY, bounds?.minY ?? 0);
      const maxY = Math.min(sourceBounds.maxY, bounds?.maxY ?? ROWS - 1);
      const radiusSquared = source.vision * source.vision;
      for (let cy = minY; cy <= maxY; cy++) {
        const dy = cy * CELL + 10 - source.y;
        for (let cx = minX; cx <= maxX; cx++) {
          const index = cy * COLS + cx;
          if (visible[index]) continue;
          const dx = cx * CELL + 10 - source.x;
          if (dx * dx + dy * dy < radiusSquared) {
            visible[index] = 1;
            explored[index] = 1;
          }
        }
      }
    }
  }
}
function recordDamageEvent(s, entity) {
  if (s.time - (entity.lastDamageEventAt ?? -Infinity) < 1) return;
  // Persist the cooldown because server requests reload entities from storage.
  entity.lastDamageEventAt = s.time;
  pushDamageEvent(s, { x: entity.x, y: entity.y, team: entity.team, time: s.time });
}
function pushDamageEvent(s, event) {
  s.damageEvents.push(event);
  if (s.damageEvents.length > 24) {
    s.damageEvents.splice(0, s.damageEvents.length - 24);
  }
}
// Workers can defend themselves but are not combat threats.
function targetPriority(s, entity) {
  if (entity.base || entity.structure || !entity.type) return 3;
  if (entity.type === 'commis' || !(stats(entity.type, entity.team, s).damage > 0)) return 2;
  return 1;
}
function targetKey(entity) {
  if (entity.structure) return `${entity.structure}:${entity.team}:${entity.structureId}`;
  return entity.base ? `base${entity.team}` : entity.id;
}
function automaticTarget(s, unit, range, entities, retaliating = false, available = null) {
  let priority = Infinity;
  let nearestDistance = Infinity;
  const scratch = automaticTarget.scratch ?? (automaticTarget.scratch = { units: [], distances: [] });
  const candidates = scratch.units;
  const distances = scratch.distances;
  candidates.length = 0;
  const rangeSquared = range * range;
  for (const candidate of entities) {
    if (candidate.team === NEUTRAL && (candidate.returning || !candidate.targetId || candidate.lastAttackAt === undefined)) continue;
    if (candidate.hp <= 0 || (retaliating && candidate.lastAttackTargetId !== unit.id)) continue;
    const distanceSquared = (candidate.x - unit.x) ** 2 + (candidate.y - unit.y) ** 2;
    if (distanceSquared > rangeSquared) continue;
    const candidatePriority = targetPriority(s, candidate);
    if (candidatePriority > priority) continue;
    const distance = Math.sqrt(distanceSquared);
    if (candidatePriority === priority && distance > nearestDistance + 10) continue;
    if (retaliating && (candidatePriority !== 1 ||
        s.time - candidate.lastAttackAt > stats(candidate.type, candidate.team, s).rate + 0.1)) continue;
    if (available && !available(candidate)) continue;
    if (!canHit(s, unit, candidate) || !canSee(s, unit.team, candidate)) continue;
    if (candidatePriority < priority) {
      candidates.length = 0;
      nearestDistance = Infinity;
      priority = candidatePriority;
    }
    nearestDistance = Math.min(nearestDistance, distance);
    distances[candidates.length] = distance;
    candidates.push(candidate);
  }
  // Anchor the 10 px band to the nearest enemy: pairwise comparisons can drift.
  let selected = null;
  let selectedDistance = Infinity;
  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index];
    const distance = distances[index];
    if (distance > nearestDistance + 10) continue;
    if (!selected || candidate.hp < selected.hp ||
        (candidate.hp === selected.hp && distance < selectedDistance)) {
      selected = candidate;
      selectedDistance = distance;
    }
  }
  candidates.length = 0;
  return selected;
}
function finishMainUpgrade(base) {
  base.niveau++;
  delete base.readyAt;
}

function collisionRadiusFor(state) {
  return function collisionRadius(entity) {
    return unitStats(state, entity)?.rayonMouvement ?? MOVING_RADII[entity.type] ??
      MOVING_RADII[unitTemplate(entity.type, unitStats(state, entity))] ?? MOVING_RADII.default;
  };
}

function isMelee(state, unit) {
  const template = unitTemplate(unit.type, unitStats(state, unit));
  return template !== 'archer' && template !== 'mage';
}

function isContestedMelee(state, attacker, target) {
  return isMelee(state, attacker) && target.team === 1 - attacker.team &&
    !target.retreat && !target.structure && !target.base;
}

function meleeRing(collisionRadius, attacker, target) {
  const targetRadius = target.base ? 45 : collisionRadius(target);
  return targetRadius + collisionRadius(attacker) + 2;
}

// Vérifier le segment jusqu’à portée de frappe, sans traverser un autre combattant.
function hasApproach(state, unit, target, range, collisionRadius) {
  const dx = target.x - unit.x;
  const dy = target.y - unit.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= range) return true;
  for (const other of state.units) {
    if (other === unit || other === target || other.hp <= 0) continue;
    const x = other.x - unit.x;
    const y = other.y - unit.y;
    const along = (x * dx + y * dy) / distance;
    if (along <= 0) continue;
    const step = Math.min(along, distance - range) / distance;
    const contact = collisionRadius(unit) + collisionRadius(other);
    if ((x - dx * step) ** 2 + (y - dy * step) ** 2 < contact ** 2) return false;
  }
  return true;
}

function meleeSpace(collisionRadius, attacker, target) {
  // Diamètre de l'attaquant divisé par la circonférence de son anneau.
  return collisionRadius(attacker) / (Math.PI * meleeRing(collisionRadius, attacker, target));
}

function regenerateUnit(unit, time, dt) {
  if (unit.hp <= 0 || unit.hp >= unit.max) return;
  const lastCombat = Math.max(unit.lastAttackAt ?? -Infinity, unit.lastDamageAt ?? -Infinity);
  const readyAt = Math.max(lastCombat, unit.spawnedAt ?? 0) + REGEN.delay;
  const seconds = Math.min(dt, time - readyAt);
  if (seconds > 1e-9) {
    unit.hp = Math.min(unit.max, unit.hp + unit.max * REGEN.ratePerSecond * seconds);
  }
}

function compact(items, keep, time) {
  let count = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (keep(item, time)) items[count++] = item;
  }
  items.length = count;
}

function unexpired(item, time) {
  return item.expiresAt > time + 1e-9;
}

function recentDevour(event, time) {
  return time - event.time < 1.5;
}

function recentDamage(event, time) {
  return time - event.time < 5;
}

function livingUnit(unit) {
  return unit.hp > 0;
}

function advanceShot(shot, dt) {
  shot.life -= dt;
  return shot.life > 0;
}

function collectSplashTargets(nearby, candidates, target, team, radius) {
  for (const enemy of candidates) {
    if (enemy === target || enemy.team === team || enemy.hp <= 0) continue;
    const distance = Math.hypot(enemy.x - target.x, enemy.y - target.y);
    if (distance <= radius) nearby.push({ enemy, distance });
  }
}

function compareSplashDistance(a, b) {
  return a.distance - b.distance;
}

// V8 réalloue la table après clear(). Ne la reconstruire que si les
// clés ou leurs valeurs ont changé, y compris entre deux parties.
function indexEntity(cache, key, entity) {
  const index = cache.entityCount++;
  if (cache.entityKeys[index] !== key || cache.entityValues[index] !== entity) {
    cache.entitiesChanged = true;
    cache.entityKeys[index] = key;
    cache.entityValues[index] = entity;
  }
}

function refreshEntities(cache) {
  const { entities, entityKeys, entityValues, entityCount } = cache;
  if (!cache.entitiesChanged && entityCount === entityKeys.length) return;
  entities.clear();
  entityKeys.length = entityCount;
  entityValues.length = entityCount;
  for (let i = 0; i < entityCount; i++) {
    entities.set(entityKeys[i], entityValues[i]);
  }
}

function markFighting(cache, id) {
  const index = cache.fightingCount++;
  if (cache.fightingIds[index] !== id) {
    cache.fightingChanged = true;
    cache.fightingIds[index] = id;
  }
}

function refreshFighting(cache) {
  const { fighting, fightingIds, fightingCount } = cache;
  if (!cache.fightingChanged && fightingCount === fightingIds.length) return;
  fightingIds.length = fightingCount;
  fighting.clear();
  for (const id of fightingIds) fighting.add(id);
}

function tick(s, dt) {
  const collisionRadius = collisionRadiusFor(s);
  migrateState(s, false);
  if (s.winner !== null) return;
  const cache = tick.cache ??= {
    harvestTimes: [],
    fighting: new Set(),
    fightingIds: [],
    fightingCount: 0,
    fightingChanged: false,
    meleeClaims: new Map(),
    meleeReservations: [],
    contestedApproaches: new Set(),
    meleeOrigins: [],
    entities: new Map(),
    entityKeys: [],
    entityValues: [],
    entityCount: 0,
    entitiesChanged: false,
    targetable: [[], []],
    targetCounts: [0, 0],
    structures: [],
    nearby: [],
  };
  const { harvestTimes, nearby } = cache;
  for (let team = 0; team < s.towerBoost.length; team++) {
    harvestTimes[team] = dt;
    if (!isCooks(s, team)) continue;
    const { duration, harvestRate } = TOWER_BOOSTS.cuistots;
    harvestTimes[team] += boostedSeconds(s.towerBoost[team], duration, s.time, dt) * (harvestRate - 1);
  }
  // Réintégrer la fraction de poussée différée avant les calculs de portée.
  const existingUnits = s.units.length;
  for (let index = 0; index < existingUnits; index++) {
    const unit = s.units[index];
    const origin = cache.meleeOrigins[index] ??= {};
    origin.x = unit.x;
    origin.y = unit.y;
    origin.pending = Boolean(unit.meleeRemainder);
    if (!origin.pending) continue;
    unit.x += unit.meleeRemainder.x;
    unit.y += unit.meleeRemainder.y;
    delete unit.meleeRemainder;
  }
  productionTick(s, dt);
  s.time += dt;
  compact(s.splashImpacts, unexpired, s.time);
  for (const base of s.bases) {
    if (base.readyAt != null && !constructionPending(s, base, 1e-9)) {
      finishMainUpgrade(base);
    }
  }
  let completedDepot = false;
  for (const mine of s.mines) {
    if (!isDepotUnderConstruction(mine) || constructionPending(s, mine.site, 1e-9)) continue;
    delete mine.site.readyAt;
    completedDepot = true;
  }
  if (completedDepot) ensureSlots(s);
  for (const unit of s.units) {
    tickGroupHeal(unit, s.time, dt);
    const index = unit.harvestAfterBuild;
    if (index === undefined || isDepotUnderConstruction(s.mines[index])) continue;
    delete unit.harvestAfterBuild;
    if (unit.hp > 0) assignHarvest(s, unit, index);
  }
  for (let team = 0; team < 2; team++) {
    finishResearch(s, team);
    const kitchen = abilityState(s, team);
    if (isCooks(s, team)) {
      ragoutTick(s, team, kitchen.ragout);
      finishCombinedDish(s, team, 'roti', kitchen.roti, dt);
      finishCombinedDish(s, team, 'banquet', kitchen.banquet, dt);
    } else {
      festinTick(s, team, kitchen.festin);
      finishCombinedDish(s, team, 'bouillon', kitchen.bouillon, dt);
      finishCombinedDish(s, team, 'peste', kitchen.peste, dt);
    }
  }
  compact(s.corpses, unexpired, s.time);
  compact(s.devourEvents, recentDevour, s.time);
  s.damageEvents ??= [];
  compact(s.damageEvents, recentDamage, s.time);
  if (s.damageEvents.length > 24) {
    s.damageEvents.copyWithin(0, -24);
    s.damageEvents.length = 24;
  }
  s.fogClock += dt;
  s.aiClock += dt;
  watchtowersTick(s, dt);
  cachesTick(s, dt);
  if (s.fogClock > 0.18) {
    visibility(s);
    s.fogClock = 0;
  }
  monstersTick(s, dt);
  braisesTick(s, dt);
  refillPantries(s);
  const { fighting, meleeClaims, meleeReservations, contestedApproaches } = cache;
  const { entities, targetable, targetCounts, structures } = cache;
  cache.fightingCount = 0;
  cache.fightingChanged = false;
  meleeClaims.clear();
  meleeReservations.fill(null);
  contestedApproaches.clear();
  cache.entityCount = 0;
  cache.entitiesChanged = false;
  targetCounts.fill(0);
  for (const unit of s.units) {
    tickPoison(s, unit, s.time - dt);
    if (unit.slowUntil <= s.time + 1e-9) delete unit.slowUntil;
    indexEntity(cache, unit.id, unit);
    const opponent = 1 - unit.team;
    targetable[opponent][targetCounts[opponent]++] = unit;
  }
  for (const monster of s.monsters) {
    indexEntity(cache, monster.id, monster);
    targetable[0][targetCounts[0]++] = monster;
    targetable[1][targetCounts[1]++] = monster;
  }
  structures.length = 0;
  for (let team = 0; team < s.bases.length; team++) {
    const start = structures.length;
    structures.push(s.bases[team]);
    for (const slot of s.slots[team]) {
      if (slot.occupe) structures.push(slot.batiment);
    }
    for (const mine of s.mines) {
      if (mine.depot && mine.owner === team) structures.push(mine.site);
    }
    if (s.fieldKitchens[team]) structures.push(s.fieldKitchens[team]);
    const opponent = 1 - team;
    for (let i = start; i < structures.length; i++) {
      const structure = structures[i];
      indexEntity(cache, targetKey(structure), structure);
      targetable[opponent][targetCounts[opponent]++] = structure;
    }
    targetable[opponent].length = targetCounts[opponent];
  }
  refreshEntities(cache);
  for (let index = 0; index < s.units.length; index++) {
    const unit = s.units[index];
    if (unit.hp <= 0 || unit.retreat || unit.manual || unit.harvest || unit.devour ||
        unit.lastAttackTargetId == null || !isMelee(s, unit)) continue;
    const target = unit.target ?? entities.get(unit.autoTargetId);
    if (!target || target.hp <= 0 || target.returning || target.id !== unit.lastAttackTargetId) continue;
    const cfg = stats(unit.type, unit.team, s);
    const reach = cfg.range + (unit.hold ? 0 : collisionRadius(unit));
    if (distanceSquared(unit, target) > reach * reach || s.time - unit.lastAttackAt > cfg.rate + 1) continue;
    const occupied = (meleeClaims.get(target) ?? 0) + meleeSpace(collisionRadius, unit, target);
    if (occupied > 1) continue;
    meleeClaims.set(target, occupied);
    meleeReservations[index] = target;
  }
  for (let index = 0; index < s.units.length; index++) {
    const u = s.units[index];
    const origin = cache.meleeOrigins[index] ??= {};
    origin.active = false;
    if (index >= existingUnits) {
      origin.x = u.x;
      origin.y = u.y;
      origin.pending = false;
    }
    if (u.hp <= 0) continue;
    healFromBouillon(u, s.time - dt, s.time);
    u.cool -= dt;
    u.repath -= dt;
    if (forest(u)) {
      applyDamage(s, u, RULES.forestDamage * dt);
    }
    if (u.hp <= 0) continue;
    if (u.leap) {
      advanceLeap(s, u, dt, collisionRadius(u));
      continue;
    }
    // Suspendre l’ordre jusqu’à l’impact pour éviter de rentrer dans la zone.
    if (u.dodge && !u.casting) {
      const dx = u.dodge.x - u.x;
      const dy = u.dodge.y - u.y;
      const distance = Math.hypot(dx, dy);
      const step = Math.min(distance, movementSpeed(s, u) * dt);
      if (distance) moveSafely(u, dx / distance * step, dy / distance * step);
      continue;
    }
    if (u.pendingPoint) {
      const point = u.pendingPoint;
      const def = CAPACITES.find(entry => entry.id === point.ability);
      if (def && distanceSquared(u, point) <= def.portee ** 2) {
        delete u.pendingPoint;
        u.path = [];
        u.retreat = false;
        castAbility(s, u.team, { ...point, ids: [u.id] });
      } else if (!u.path.length) {
        delete u.pendingPoint;
      }
    }
    if (u.casting) continue;
    if (u.devour?.automatic && scavengeThreat(s, u)) cancelDevour(u);
    if (s.corpses.length && isMilitaryRat(s, u)) scavenge(s, u);
    if (u.devour) {
      devourTick(s, u, dt);
      if (u.devour?.startedAt != null) markFighting(cache, u.id);
      continue;
    }
    if (u.manual) {
      manualTick(s, u, dt);
      continue;
    }
    if (u.harvest) {
      harvestTick(s, u, harvestTimes[u.team]);
      continue;
    }
    if (u.followId) {
      const leader = entities.get(u.followId);
      if (!leader || leader.hp <= 0 || leader.team !== u.team) {
        u.followId = null;
        u.path = [];
      } else if (u.repath <= 0) {
        u.path = Math.hypot(leader.x - u.x, leader.y - u.y) > 45
          ? route(u.x, u.y, leader.x, leader.y) : [];
        u.repath = 0.3;
      }
    }
    let cfg = stats(u.type, u.team, s),
      target = u.target;
    // Allow the initial approach; abandon a target that escapes both the waypoint and pursuit range.
    const activeWaypoint = u.queueActive ? u.orderQueue?.[0] : null;
    const targetedWaypoint = activeWaypoint?.target;
    const incompatibleTarget = target && !u.pendingSpell && !canHit(s, u, target);
    if (target && (incompatibleTarget || target.returning || target.hp <= 0 || !canSee(s, u.team, target) ||
        (target.structure && resolveTarget(s, target) !== target) ||
        (targetedWaypoint && u.chasing &&
          Math.hypot(target.x - activeWaypoint.x, target.y - activeWaypoint.y) > cfg.range + 75 +
            (target.base ? 45 : 0) &&
          Math.hypot(target.x - u.x, target.y - u.y) > cfg.range + 75 + (target.base ? 45 : 0)))) {
      target = u.target = null;
      if (u.pendingSpell || targetedWaypoint || (incompatibleTarget && u.chasing)) {
        u.path = [];
        u.chasing = false;
        u.hold = false;
      }
    }
    if (u.pendingSpell && !target) delete u.pendingSpell;
    if (!target && !u.retreat && !targetedWaypoint) {
      const searchRange = cfg.range + 75;
      target = entities.get(u.autoTargetId);
      if (target && (target.returning || target.hp <= 0 || !canHit(s, u, target) || !canSee(s, u.team, target) ||
          distanceSquared(u, target) > (searchRange + (target.base ? 45 : 0)) ** 2)) {
        target = null;
        if (u.chasing) u.path = [];
      }
      if (target && targetPriority(s, target) === 3) {
        const enemy = automaticTarget(s, u, cfg.range, targetable[u.team]);
        if (enemy && targetPriority(s, enemy) < 3) {
          target = enemy;
          u.repath = 0;
        }
      }
      if (!target) {
        target = automaticTarget(s, u, searchRange, targetable[u.team]);
        if (target && targetPriority(s, target) < 3 && distanceSquared(u, target) > cfg.range ** 2) {
          const nearby = automaticTarget(s, u, cfg.range, targetable[u.team]);
          if (nearby?.structure) target = nearby;
        }
      } else if (
        (!target.structure || Math.hypot(target.x - u.x, target.y - u.y) > cfg.range) &&
        s.time - (u.lastRetargetAt ?? -Infinity) >= 0.5
      ) {
        const threat = targetPriority(s, target) > 1 ? automaticTarget(s, u, searchRange, targetable[u.team]) : null;
        let attacker = threat && targetPriority(s, threat) === 1 ? threat : null;
        if (!attacker && Math.hypot(target.x - u.x, target.y - u.y) > cfg.range) {
          attacker = automaticTarget(s, u, cfg.range, targetable[u.team], true);
        }
        if (attacker && attacker !== target) {
          target = attacker;
          u.lastRetargetAt = s.time;
          u.repath = 0;
        }
      }
      u.autoTargetId = target ? targetKey(target) : null;
    }
    if (!target && !u.hold && u.chasing && u.attackDestination) {
      u.path = route(u.x, u.y, u.attackDestination.x, u.attackDestination.y);
      if (u.attackDestination.marchId && u.path.length) {
        u.path.at(-1).marchId = u.attackDestination.marchId;
        u.path.at(-1).formationSlot = true;
      }
      u.chasing = false;
    }
    while (!target && !u.path.length && !u.chasing && u.orderQueue?.length) {
      if (u.queueActive) u.orderQueue.shift();
      u.queueActive = u.orderQueue.length > 0;
      if (u.queueActive) {
        u.followId = null;
        u.patrol = null;
        startWaypoint(s, u, u.orderQueue[0]);
        target = u.target;
      } else {
        u.retreat = false;
        u.attackDestination = null;
      }
    }
    if (!target && !u.hold && u.patrol && !u.path.length) {
      u.patrol.index = 1 - u.patrol.index;
      const destination = u.patrol.points[u.patrol.index];
      u.attackDestination = destination;
      u.path = route(u.x, u.y, destination.x, destination.y);
    }
    // Garder la cible de l’ordre pendant que l’unité riposte à portée.
    if (target?.structure && target === u.target) {
      const enemy = automaticTarget(s, u, cfg.range, targetable[u.team]);
      if (enemy && targetPriority(s, enemy) < 3) target = enemy;
    }
    const reserved = meleeReservations[index];
    if (reserved && reserved !== target) {
      meleeClaims.set(reserved, meleeClaims.get(reserved) - meleeSpace(collisionRadius, u, reserved));
    }
    const needsPlace = target && target !== reserved && !u.retreat && isMelee(s, u);
    let occupied = needsPlace ? (meleeClaims.get(target) ?? 0) + meleeSpace(collisionRadius, u, target) : 0;
    const canRetarget = needsPlace && !u.target && target.team === 1 - u.team;
    // Deux attaques-déplacements peuvent se bloquer avant même de réserver une place.
    const blockedApproach = canRetarget && !u.hold && u.attackDestination &&
      target.attackDestination && isContestedMelee(s, u, target) && !hasApproach(s, u, target, cfg.range, collisionRadius);
    if (canRetarget && (occupied > 1 || blockedApproach)) {
      const alternative = automaticTarget(s, u, 200, targetable[u.team], false, candidate =>
        candidate.team === 1 - u.team && candidate !== target &&
        (meleeClaims.get(candidate) ?? 0) + meleeSpace(collisionRadius, u, candidate) <= 1 &&
        (occupied > 1 || hasApproach(s, u, candidate, cfg.range, collisionRadius)));
      if (alternative) {
        target = alternative;
        u.autoTargetId = targetKey(target);
        u.repath = 0;
        occupied = (meleeClaims.get(target) ?? 0) + meleeSpace(collisionRadius, u, target);
      }
    }
    const d = target ? Math.hypot(target.x - u.x, target.y - u.y) : Infinity;
    const range = cfg.range + (target?.base ? 45 : 0);
    const inRange = target && d <= range && !u.retreat;
    if (needsPlace) {
      const radius = collisionRadius(u);
      const waitingDistance = Math.max(range, meleeRing(collisionRadius, u, target)) + radius;
      if (occupied > 1 && d <= waitingDistance) {
        u.path.length = 0;
        u.repath = 0;
        if (!u.hold && d > 0) {
          const step = Math.min(waitingDistance - d, movementSpeed(s, u) * dt);
          moveSafely(u, (u.x - target.x) / d * step, (u.y - target.y) / d * step);
        }
        continue;
      }
      if (inRange) meleeClaims.set(target, occupied);
    }
    origin.active = target && !u.retreat && isContestedMelee(s, u, target);
    if (inRange) {
      if (u.pendingSpell) {
        releaseSpell(s, u, target);
        if (!canHit(s, u, target)) continue;
      }
      markFighting(cache, u.id);
      if (target.base && isMelee(s, u) && !u.hold) {
        // Avancer jusqu'au premier rang du bâtiment pour libérer l'approche.
        const step = Math.min(d - meleeRing(collisionRadius, u, target), movementSpeed(s, u) * dt);
        if (step > 0) moveSafely(u, (target.x - u.x) / d * step, (target.y - u.y) / d * step);
      }
      if (u.cool <= 0) {
        u.cool = cfg.rate;
        u.lastAttackTargetId = target.id ?? null;
        u.lastAttackAt = s.time;
        const damage = cfg.damage * dishDamageMultiplier(s, u) * militaryUpgradeMultiplier(s, u, 'attaque');
        const cible = target.team === NEUTRAL ? undefined : unitStats(s, target);
        const bonus = cible ? (cible.lourd ? cfg.bonusLourd : cfg.bonusLeger) : undefined;
        applyDamage(s, target, damage * (bonus ?? 1), u);
        if (cfg.splash) {
          nearby.length = 0;
          collectSplashTargets(nearby, s.units, target, u.team, cfg.splash);
          collectSplashTargets(nearby, s.monsters, target, u.team, cfg.splash);
          nearby.sort(compareSplashDistance);
          const count = Math.min(nearby.length, cfg.splashMax);
          for (let i = 0; i < count; i++) {
            applyDamage(s, nearby[i].enemy, damage * cfg.splashFactor, u);
          }
          s.splashImpacts.push({
            x: target.x,
            y: target.y,
            radius: cfg.splash,
            expiresAt: s.time + 0.25,
          });
        }
        s.shots.push({
          x: u.x,
          y: u.y - 15,
          tx: target.x,
          ty: target.y - 12,
          team: u.team,
          life: 0.2,
        });
        if (target.base && target.hp <= 0) {
          s.winner = u.team;
          return;
        }
      }
    } else {
      // Si le front est fermé, laisser l’unité glisser le long du premier rang.
      const contestedMelee = !blockedApproach && !u.hold && origin.active;
      if (contestedMelee) contestedApproaches.add(u.id);
      if (target && !u.hold && !u.retreat && u.repath <= 0) {
        u.chasing = true;
        // Dans la mêlée, suivre les points de passage évite de rabattre les rangs sur la même cible.
        if (!contestedMelee && isMelee(s, u) && d <= range + 75 && clearSegment(u, target)) {
          u.path = [{ x: target.x, y: target.y }];
        } else {
          u.path = route(u.x, u.y, target.x, target.y);
        }
        u.repath = 0.9;
      }
      if (!u.hold && u.path.length) {
        // A displaced unit must not return to a waypoint it has already passed.
        // Keep the next segment's corner checks when cutting a waypoint.
        while (u.path.length > 1) {
          const point = u.path[0];
          if (point.bypass) break;
          const next = u.path[1];
          const passed = (u.x - point.x) * (next.x - point.x) +
            (u.y - point.y) * (next.y - point.y) >= 0;
          if (!passed) break;
          const probe = { x: u.x, y: u.y };
          moveSafely(probe, next.x - probe.x, next.y - probe.y);
          if (Math.hypot(probe.x - next.x, probe.y - next.y) > 0.01) break;
          u.path.shift();
        }
        let remaining = movementSpeed(s, u) * dt;
        while (remaining > 0 && u.path.length) {
          const point = u.path[0];
          const dx = point.x - u.x;
          const dy = point.y - u.y;
          const length = Math.hypot(dx, dy);
          const step = Math.min(length, remaining);
          if (length > 0) moveSafely(u, dx / length * step, dy / length * step);
          remaining -= step;
          if (Math.hypot(point.x - u.x, point.y - u.y) >= 0.01) break;
          u.path.shift();
        }
        if (!u.buildOrder && !u.path.length && !u.orderQueue?.length) u.retreat = false;
      }
    }
  }
  for (const camp of s.camps) {
    if (camp.respawnAt === null && !s.monsters.some((monster) => monster.camp === camp.name && monster.hp > 0)) {
      camp.respawnAt = s.time + (camp.respawnDelay ?? 120);
    }
  }
  if (structures.some((structure) => structure.structure === 'depot' && structure.hp <= 0)) ensureSlots(s);
  // Toutes les attaques du tick ont été résolues, quel que soit l'ordre des unités.
  for (let index = 0; index < s.units.length; index++) {
    const unit = s.units[index];
    if (unit.shieldUntil <= s.time + 1e-9) delete unit.shieldUntil;
    regenerateUnit(unit, s.time, dt);
    if (unit.buildOrder) checkBuildArrival(s, unit);
    const origin = cache.meleeOrigins[index];
    if (!origin.active) continue;
    origin.beforePushX = unit.x;
    origin.beforePushY = unit.y;
  }
  refreshFighting(cache);
  separate(s.units, fighting, dt, s, contestedApproaches);
  for (const u of s.units) {
    if (u.leap) {
      if (u.leap.finished) finishLeap(s, u);
      continue;
    }
    if (u.casting) {
      if (u.dodge && s.time + 1e-9 >= u.dodge.end) delete u.dodge;
      if (u.hp > 0 && u.casting.end <= s.time + 1e-9) resolveAbility(s, u);
      continue;
    }
    if (u.dodge) {
      if (s.time + 1e-9 >= u.dodge.end) {
        delete u.dodge;
        const destination = u.path.at(-1);
        if (destination) {
          u.path = route(u.x, u.y, destination.x, destination.y);
          if (u.path.length) u.path[u.path.length - 1] = destination;
        }
      }
      u.stuck = null;
      continue;
    }
    if (!u.path.length || u.hold || fighting.has(u.id)) {
      u.stuck = null;
      continue;
    }
    if (!u.stuck || Math.hypot(u.x - u.stuck.x, u.y - u.stuck.y) > 2) {
      u.stuck = { x: u.x, y: u.y, elapsed: 0 };
    } else {
      u.stuck.elapsed += dt;
      if (u.stuck.elapsed > 1) {
        if (u.buildOrder && u.stuck.retried) {
          finishBuildOrder(s, u, 'Trajet impossible vers le chantier.');
          continue;
        }
        const destination = u.path.at(-1);
        u.path = route(u.x, u.y, destination.x, destination.y);
        if (u.buildOrder) {
          if (!u.path.length) finishBuildOrder(s, u, 'Trajet impossible vers le chantier.');
          else u.stuck = { x: u.x, y: u.y, elapsed: 0, retried: true };
        } else {
          if (!u.path.length) u.path = [destination];
          else if (destination.marchId) u.path[u.path.length - 1] = destination;
          u.stuck = null;
        }
      }
    }
  }
  // Cumuler les poussées de mêlée sous un pixel au lieu d’osciller autour
  // du point de contact. Une avance continue finit ainsi par franchir le seuil.
  for (let index = 0; index < s.units.length; index++) {
    const origin = cache.meleeOrigins[index];
    const unit = s.units[index];
    if (!origin.active || unit.hp <= 0) continue;
    if (!origin.pending && unit.x === origin.beforePushX && unit.y === origin.beforePushY) continue;
    const displacementSquared = distanceSquared(unit, origin);
    if (displacementSquared > 0 && displacementSquared < 1) {
      unit.meleeRemainder = { x: unit.x - origin.x, y: unit.y - origin.y };
      unit.x = origin.x;
      unit.y = origin.y;
    }
  }
  compact(s.units, livingUnit);
  pantriesTick(s, dt, fighting);
  compact(s.shots, advanceShot, dt);
}

function advanceLeap(s, unit, dt, radius) {
  const leap = unit.leap;
  const dx = leap.x - unit.x;
  const dy = leap.y - unit.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1e-9) {
    leap.finished = true;
    return;
  }
  const vx = dx / distance;
  const vy = dy / distance;
  let step = leap.effect.vitesse * dt;
  leap.finished = distance <= step + 1e-9;
  if (leap.finished) step = distance;
  // Première intersection du segment avec un cercle d'arrêt, même en tangence.
  for (const enemy of s.units) {
    if (enemy.team === unit.team || enemy.hp <= 0) continue;
    const guard = enemy.type === 'knight' && isCooks(s, enemy.team);
    const stop = guard ? leap.effect.arretGarde : leap.effect.arret;
    const ex = enemy.x - unit.x;
    const ey = enemy.y - unit.y;
    const along = ex * vx + ey * vy;
    const lateral = ex * vy - ey * vx;
    if (Math.abs(lateral) > stop) continue;
    const halfChord = Math.sqrt(stop ** 2 - lateral ** 2);
    if (along + halfChord < 0 || along - halfChord > step) continue;
    step = Math.max(0, along - halfChord);
    leap.finished = true;
  }
  const steps = Math.ceil(step / 2);
  const startX = unit.x;
  const startY = unit.y;
  for (let i = 1; i <= steps; i++) {
    const x = startX + vx * step * i / steps;
    const y = startY + vy * step * i / steps;
    if (!walkableAt(x, unit.y) || !walkableAt(unit.x, y) || !walkableDisk(x, y, radius)) {
      leap.finished = true;
      return;
    }
    unit.x = x;
    unit.y = y;
  }
}

function walkableDisk(x, y, radius) {
  for (let col = Math.floor((x - radius) / CELL); col <= Math.floor((x + radius) / CELL); col++) {
    for (let row = Math.floor((y - radius) / CELL); row <= Math.floor((y + radius) / CELL); row++) {
      if (walkableAt(col * CELL, row * CELL)) continue;
      const dx = Math.max(col * CELL - x, x - (col + 1) * CELL, 0);
      const dy = Math.max(row * CELL - y, y - (row + 1) * CELL, 0);
      if (dx ** 2 + dy ** 2 < radius ** 2) return false;
    }
  }
  return true;
}

function finishLeap(s, unit) {
  delete unit.leap;
  unit.stuck = null;
  unit.repath = 0;
  const destination = unit.attackDestination ?? unit.path.at(-1);
  if (destination) {
    unit.path = route(unit.x, unit.y, destination.x, destination.y);
    if (unit.path.length) unit.path[unit.path.length - 1] = destination;
  } else if (isSettled(unit)) {
    let nearest = Infinity;
    for (const enemy of s.units) {
      if (enemy.team === unit.team || enemy.hp <= 0 || !canSee(s, unit.team, enemy)) continue;
      const distance = distanceSquared(unit, enemy);
      if (distance >= nearest || !canHit(s, unit, enemy)) continue;
      unit.target = enemy;
      nearest = distance;
    }
    unit.retreat = false;
  }
}

function walkableAt(x, y) {
  return x >= 0 && x < W && y >= 0 && y < H &&
    walk[Math.floor(y / CELL) * COLS + Math.floor(x / CELL)];
}

// Check the whole segment, including both sides of diagonal corners.
function moveSafely(u, dx, dy) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2));
  for (let step = 0; step < steps; step++) {
    const x = u.x + dx / steps;
    const y = u.y + dy / steps;
    const validX = walkableAt(x, u.y);
    const validY = walkableAt(u.x, y);
    if (!validX || !validY || !walkableAt(x, y)) {
      // Slide along terrain instead of freezing both axes against a corner.
      if (validX) u.x = x;
      else if (validY) u.y = y;
      continue;
    }
    u.x = x;
    u.y = y;
  }
}

function isSettled(unit) {
  return !unit.path.length && !unit.target && !unit.autoTargetId && !unit.attackDestination &&
    !unit.orderQueue?.length && !unit.patrol && !unit.followId && !unit.hold &&
    !unit.manual && !unit.harvest && !unit.devour;
}

function pushMovingUnit(unit, dx, dy, push) {
  const point = unit.path[1] ?? unit.path[0];
  const forwardX = unit.manual?.dx ?? (point ? point.x - unit.x : 0);
  const forwardY = unit.manual?.dy ?? (point ? point.y - unit.y : 0);
  if (dx * forwardX + dy * forwardY < 0) {
    // Garder la correction radiale et glisser vers la tangente la plus proche de la route.
    const side = dx * forwardY - dy * forwardX < 0 ? -1 : 1;
    moveSafely(unit, (dx - side * dy) * push, (dy + side * dx) * push);
  } else {
    moveSafely(unit, dx * push, dy * push);
  }
}

function planOvertake(unit, leader, dx, dy, contact) {
  const point = unit.path[1];
  if (!point || unit.chasing || unit.target) return false;
  if ((point.x - unit.x) * dx + (point.y - unit.y) * dy <= 0) return false;
  if (unit.path[0].bypass) return true;
  const side = (point.y - unit.y) * dx - (point.x - unit.x) * dy < 0 ? -1 : 1;
  for (const direction of [side, -side]) {
    const bypass = {
      x: leader.x + contact * (2.5 * dx - 1.4 * direction * dy),
      y: leader.y + contact * (2.5 * dy + 1.4 * direction * dx),
      bypass: true,
    };
    if (!clearSegment(unit, bypass)) continue;
    const limit = Math.min(unit.path.length, 8);
    for (let index = 1; index < limit; index++) {
      const resume = unit.path[index];
      const ahead = (resume.x - bypass.x) * dx + (resume.y - bypass.y) * dy >= 0;
      if (ahead && clearSegment(bypass, resume)) {
        unit.path.splice(0, index, bypass);
        return true;
      }
    }
  }
  return false;
}

const defaultContact = 2 * Math.max(
  ...Object.values(MOVING_RADII),
  ...Object.values(RESTING_RADII),
);
const defaultMovingRadius = Math.max(...Object.values(MOVING_RADII));

function clearSegment(origin, destination) {
  const probe = { x: origin.x, y: origin.y };
  moveSafely(probe, destination.x - probe.x, destination.y - probe.y);
  return distanceSquared(probe, destination) < 0.0001;
}

function canSettleInFormation(unit, destination, neighbor, contact) {
  if (!unit.retreat || unit.buildOrder || unit.target || unit.harvest || destination.formationSlot) return false;
  const remaining = distanceSquared(unit, destination);
  const neighborDistance = distanceSquared(neighbor, destination);
  if (neighborDistance >= remaining || remaining > 2.25 * contact * contact) return false;
  // Un point enchaîné ne se termine en avance que si sa place est occupée.
  if (unit.orderQueue?.length && (remaining > contact * contact || neighborDistance > contact * contact / 4)) {
    return false;
  }
  return clearSegment(unit, destination);
}

// Si la formation empêche de franchir une case, revenir temporairement
// au rayon physique jusqu'à ce que le passage se libère.
function marchRadius(unit, state, dt, engagedMarches) {
  const destination = unit.path.at(-1);
  if (!destination?.marchId || unit.hold || unit.chasing || unit.target) return 0;
  // Laisser le front engager une mêlée proche avant de déployer les rangs.
  if (unit.attackDestination && (state.time < unit.attackDestination.deployAt ||
      engagedMarches.has(destination.marchId))) return 0;
  if (destination.remaining !== unit.path.length) {
    destination.remaining = unit.path.length;
    destination.delay = 0;
  }
  destination.delay += dt;
  if (destination.delay > 0.6) destination.compactUntil = state.time + 1;
  if (state.time < destination.compactUntil) return 0;
  return spriteSize(unit.type, unitStats(state, unit)) / 2;
}

function separate(units, fighting, dt, state, contestedApproaches) {
  const collisionRadius = collisionRadiusFor(state);
  const maximumPush = 30 * dt;
  const maximumRestingPush = 1.2 * maximumPush;
  const maximumMovingPush = 240 * dt;
  // Même après plusieurs corrections, les cases d'origine des deux unités
  // restent voisines. Une poussée avec glissement peut parcourir jusqu'à √2 fois son amplitude.
  const pushBudget = 10 * maximumRestingPush;
  const heldBudget = 3 * maximumRestingPush;
  let maximumMovingRadius = defaultMovingRadius;
  let maximumContact = defaultContact;
  let maximumSpriteSize = 0;
  const engagedMarches = new Set();
  for (const unit of units) {
    const config = unitStats(state, unit);
    if (unit.attackDestination?.marchId && (unit.chasing || unit.autoTargetId)) {
      engagedMarches.add(unit.attackDestination.marchId);
    }
    if (unit.path.at(-1)?.marchId) maximumSpriteSize = Math.max(maximumSpriteSize, spriteSize(unit.type, config));
    maximumMovingRadius = Math.max(maximumMovingRadius, config?.rayonMouvement ?? 0);
    maximumContact = Math.max(maximumContact, 2 * maximumMovingRadius, 2 * (config?.rayonRepos ?? 0));
  }
  const arrivalDistanceSquared = (3 * maximumContact) ** 2;
  const onlyHolding = units.every((unit) => unit.hold && !unit.manual);
  const cellSize = onlyHolding
    ? 2 * (maximumMovingRadius + heldBudget)
    : Math.max(maximumContact, maximumSpriteSize) + 2 * pushBudget;
  const columns = Math.ceil(W / cellSize) + 2;
  const cache = separate.cache || (separate.cache = {
    buckets: [],
    usedBuckets: [],
    candidates: [],
    cellX: [],
    cellY: [],
    radii: [],
    fighting: [],
    moving: [],
    marchRadii: [],
    restingRadii: [],
    budget: [],
    arrived: [],
    contested: [],
  });
  const buckets = cache.buckets;
  const candidates = cache.candidates;
  const byIndex = (a, b) => a - b;
  for (const bucket of cache.usedBuckets) bucket.length = 0;
  cache.usedBuckets.length = 0;
  cache.arrived.length = 0;
  for (let index = 0; index < units.length; index++) {
    const unit = units[index];
    const x = Math.floor(unit.x / cellSize) + 1;
    const y = Math.floor(unit.y / cellSize) + 1;
    cache.cellX[index] = x;
    cache.cellY[index] = y;
    cache.radii[index] = collisionRadius(unit);
    cache.fighting[index] = fighting.has(unit.id);
    cache.moving[index] = !cache.fighting[index] && Boolean(unit.path.length || unit.manual);
    cache.marchRadii[index] = cache.moving[index] ? marchRadius(unit, state, dt, engagedMarches) : 0;
    cache.contested[index] = unit.chasing && contestedApproaches.has(unit.id);
    cache.budget[index] = unit.hold && !unit.manual ? heldBudget : pushBudget;
    const destination = unit.path.at(-1);
    // Garder au moins la moitié du pas pour avancer dans le goulet ou rejoindre sa place.
    if (cache.moving[index] && destination?.marchId && !unit.hold && !unit.chasing && !unit.target &&
        (state.time < destination.compactUntil || distanceSquared(unit, destination) < (2 * cache.marchRadii[index]) ** 2)) {
      cache.budget[index] = movementSpeed(state, unit) * dt / 2;
    }
    if (unit.casting || (unit.leap && !unit.leap.finished)) cache.budget[index] = 0;
    cache.restingRadii[index] = 0;
    if (!cache.fighting[index] && isSettled(unit)) {
      const config = unitStats(state, unit);
      cache.restingRadii[index] = config?.rayonRepos ??
        RESTING_RADII[unitTemplate(unit.type, config)] ?? cache.radii[index];
    }
    if (unit.hp > 0) {
      const cell = y * columns + x;
      const bucket = buckets[cell] ?? (buckets[cell] = []);
      if (!bucket.length) cache.usedBuckets.push(bucket);
      bucket.push(index);
    }
  }
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    if (a.hp <= 0) continue;
    const fightingA = cache.fighting[i];
    const movingA = cache.moving[i];
    const restingA = cache.restingRadii[i];
    const radiusA = cache.radii[i];
    candidates.length = 0;
    const x = cache.cellX[i];
    const y = cache.cellY[i];
    const reach = Math.max(cache.marchRadii[i], restingA || radiusA) + cache.budget[i];
    for (let row = y - 1; row <= y + 1; row++) {
      for (let column = x - 1; column <= x + 1; column++) {
        const bucket = buckets[row * columns + column];
        if (!bucket) continue;
        for (let entry = 0; entry < bucket.length; entry++) {
          const j = bucket[entry];
          if (j <= i) continue;
          const b = units[j];
          const limit = reach + Math.max(cache.marchRadii[j], cache.restingRadii[j] || cache.radii[j]) + cache.budget[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          // Au-delà du budget restant, aucune correction de cette passe ne les mettra en contact.
          if (dx * dx + dy * dy < limit * limit) candidates.push(j);
        }
      }
    }
    // Bucket order must never change the original i-then-j resolution order.
    candidates.sort(byIndex);
    for (let candidate = 0; candidate < candidates.length; candidate++) {
      const j = candidates[candidate];
      const b = units[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const restingB = cache.restingRadii[j];
      const separationSquared = dx * dx + dy * dy;
      const outerContact = (restingA || radiusA) + (restingB || cache.radii[j]);
      const sameMarch = cache.marchRadii[i] && cache.marchRadii[j] && a.team === b.team &&
        a.path.at(-1).marchId === b.path.at(-1).marchId;
      const marchContact = sameMarch ? cache.marchRadii[i] + cache.marchRadii[j] : 0;
      if (separationSquared >= Math.max(outerContact, marchContact) ** 2) continue;
      const sameTeam = a.team === b.team;
      if (b.hp <= 0 || (sameTeam && (a.harvest || b.harvest))) continue;
      const movingB = cache.moving[j];
      const destinationA = movingA ? a.path[a.path.length - 1] : null;
      const destinationB = movingB ? b.path[b.path.length - 1] : null;
      const nearArrivalA = destinationA && !a.chasing && !a.target &&
        distanceSquared(a, destinationA) <= arrivalDistanceSquared;
      const nearArrivalB = destinationB && !b.chasing && !b.target &&
        distanceSquared(b, destinationB) <= arrivalDistanceSquared;
      const softPush = (restingA && (restingB || nearArrivalB)) || (restingB && nearArrivalA) ||
        (nearArrivalA && nearArrivalB && distanceSquared(destinationA, destinationB) <= arrivalDistanceSquared);
      const settling = (restingA && restingB) ||
        (restingA && nearArrivalB && !destinationB.formationSlot) ||
        (restingB && nearArrivalA && !destinationA.formationSlot);
      const contact = settling ? outerContact : marchContact || radiusA + cache.radii[j];
      if (separationSquared >= contact * contact) continue;
      if ((restingB || b.hold) && nearArrivalA && canSettleInFormation(a, destinationA, b, contact)) {
        cache.arrived.push(a);
      }
      if ((restingA || a.hold) && nearArrivalB && canSettleInFormation(b, destinationB, a, contact)) {
        cache.arrived.push(b);
      }
      const distance = Math.sqrt(separationSquared);
      const overlap = contact - distance;
      if (overlap <= 1e-6) continue;
      if (distance === 0) {
        // Stable IDs break coincident positions without randomness.
        const angle = ((a.id * 31 + b.id * 17) % 360) * Math.PI / 180;
        dx = Math.cos(angle);
        dy = Math.sin(angle);
      } else {
        dx /= distance;
        dy /= distance;
      }
      const fightingB = cache.fighting[j];
      const bothFighting = fightingA && fightingB;
      const hostileContact = !sameTeam && (fightingA || fightingB);
      let movableA = cache.budget[i] > 0 &&
        (hostileContact || bothFighting || (!fightingA && (movingA || !movingB || nearArrivalB)));
      let movableB = cache.budget[j] > 0 &&
        (hostileContact || bothFighting || (!fightingB && (movingB || !movingA || nearArrivalA)));
      if (movableA && movableB && movingA && movingB && !softPush && destinationA && destinationB &&
          distanceSquared(destinationA, destinationB) > contact * contact) {
        const nextA = a.path[1];
        const nextB = b.path[1];
        const speedA = movementSpeed(state, a);
        const speedB = movementSpeed(state, b);
        if (speedA > speedB && nextB && (nextB.x - b.x) * dx + (nextB.y - b.y) * dy > 0 &&
            planOvertake(a, b, dx, dy, contact)) {
          movableB = false;
        } else if (speedB > speedA && nextA && (nextA.x - a.x) * dx + (nextA.y - a.y) * dy < 0 &&
            planOvertake(b, a, -dx, -dy, contact)) {
          movableA = false;
        }
      }
      const count = Number(movableA) + Number(movableB);
      if (!count) continue;
      const strongPush = hostileContact || bothFighting || (!softPush && (movingA || movingB));
      const limit = settling ? maximumRestingPush : strongPush ? maximumMovingPush : maximumPush;
      const push = Math.min(overlap / count, limit);
      // Une poussée de mêlée sépare les rangs sans accélérer leur contournement.
      if (movableA) {
        const sliding = movingA && !softPush && !cache.contested[i];
        const scale = sliding ? Math.SQRT2 : 1;
        const amount = Math.min(push, cache.budget[i] / scale);
        if (sliding) pushMovingUnit(a, -dx, -dy, amount);
        else moveSafely(a, -dx * amount, -dy * amount);
        cache.budget[i] -= amount * scale;
      }
      if (movableB) {
        const sliding = movingB && !softPush && !cache.contested[j];
        const scale = sliding ? Math.SQRT2 : 1;
        const amount = Math.min(push, cache.budget[j] / scale);
        if (sliding) pushMovingUnit(b, dx, dy, amount);
        else moveSafely(b, dx * amount, dy * amount);
        cache.budget[j] -= amount * scale;
      }
    }
  }
  for (const unit of cache.arrived) {
    unit.path.length = 0;
    if (!unit.orderQueue?.length) unit.retreat = false;
  }
}

export function idleWorkers(s, team) {
  return s.units.filter((unit) =>
    unit.team === team && unit.type === 'commis' && unit.hp > 0 &&
    (s.idleWorkerIds ? s.idleWorkerIds.includes(unit.id) :
      !unit.buildOrder && unit.harvestAfterBuild === undefined && !unit.harvest && !unit.path.length && !unit.manual && !unit.patrol &&
      !unit.followId && !unit.target && !unit.autoTargetId && !unit.hold &&
      !unit.attackDestination),
  ).sort((a, b) => a.id - b.id);
}

function availableMine(s, index, team) {
  const mine = s.mines[index];
  return mine && mine.owner === team && mine.remaining > 0 && !(mine.hp <= 0) &&
    (index < 2 || (mine.depot && !isDepotUnderConstruction(mine) && !(mine.site?.hp <= 0)));
}

function mineWorkerLimit(s, team) {
  return factionConfig(s, team).mineWorkerLimit;
}

function mineWorkerCounts(s, team) {
  if (s.mineWorkerCounts) return s.mineWorkerCounts;
  const counts = Object.fromEntries(s.mines.flatMap((mine, index) => mine.owner === team ? [[index, 0]] : []));
  for (const unit of s.units) {
    const index = unit.harvest?.mine;
    if (unit.team === team && unit.hp > 0 && Object.hasOwn(counts, index)) counts[index]++;
  }
  return counts;
}

function migrateHarvestAssignments(s) {
  const surplus = [];
  const counts = [[], []];
  for (const unit of s.units) {
    if (!unit.harvest || unit.hp <= 0) continue;
    const index = unit.harvest.mine;
    const assigned = counts[unit.team][index] ?? 0;
    if (assigned >= mineWorkerLimit(s, unit.team)) {
      unit.harvest = null;
      surplus.push(unit);
    } else {
      counts[unit.team][index] = assigned + 1;
    }
  }
  for (const unit of surplus) reassignHarvest(s, unit);
}

function reassignHarvest(s, unit, counts = mineWorkerCounts(s, unit.team)) {
  if (unit.hp <= 0) return false;
  const limit = mineWorkerLimit(s, unit.team);
  let closest = -1;
  let distance = Infinity;
  for (let index = 0; index < s.mines.length; index++) {
    if (!availableMine(s, index, unit.team) || counts[index] >= limit) continue;
    const destination = mineApproach(s, unit, index);
    const path = route(unit.x, unit.y, destination.x, destination.y);
    if (!path.length && nearest(unit.x, unit.y) !== nearest(destination.x, destination.y)) continue;
    const candidate = pathLength(unit, [...path, destination]);
    if (candidate < distance) {
      closest = index;
      distance = candidate;
    }
  }
  beginHarvest(s, unit, closest);
  return closest >= 0;
}

function pathLength(origin, path) {
  let length = 0;
  for (const point of path) {
    length += Math.hypot(point.x - origin.x, point.y - origin.y);
    origin = point;
  }
  return length;
}

function harvestPath(u, x, y) {
  const cell = nearest(x, y),
    dest = { x: (cell % COLS) * CELL + 10, y: Math.floor(cell / COLS) * CELL + 10 };
  u.path = route(u.x, u.y, dest.x, dest.y);
  if (!u.path.length) u.path = [dest];
}

function returnToDepot(s, u) {
  const options = [
    { ...s.bases[u.team], index: -1 },
    ...s.mines.flatMap((m, index) => (m.owner === u.team && m.depot && !isDepotUnderConstruction(m) ? [{ ...m.site, index }] : [])),
  ];
  let best = null;
  for (const d of options) {
    const length = pathLength(u, route(u.x, u.y, d.x, d.y));
    if (!best || length < best.length) best = { ...d, length };
  }
  u.harvest.depot = best.index;
  harvestPath(u, best.x, best.y);
}
function mineApproach(s, u, index, depotIndex) {
  const mine = s.mines[index];
  const depot = s.mines[depotIndex]?.site || s.bases[u.team];
  const spread = ((u.id * 0.618033988749895) % 1 - 0.5) * Math.PI * 2 / 3;
  const angle = Math.atan2(depot.y - mine.y, depot.x - mine.x) + spread;
  return {
    x: mine.x + Math.cos(angle) * 20,
    y: mine.y + Math.sin(angle) * 20,
  };
}
function approachMine(s, u) {
  const destination = mineApproach(s, u, u.harvest.mine, u.harvest.depot);
  harvestPath(u, destination.x, destination.y);
  u.path.push(destination);
}
function assignHarvest(s, u, index, feedback = true) {
  const counts = mineWorkerCounts(s, u.team);
  const limit = mineWorkerLimit(s, u.team);
  const available = availableMine(s, index, u.team);
  if (available && u.harvest?.mine === index) return;
  if (available && counts[index] < limit) {
    beginHarvest(s, u, index);
    return;
  }
  const redirected = reassignHarvest(s, u, counts);
  if (feedback && available) {
    s.harvestFeedback ??= [null, null];
    const previous = s.harvestFeedback[u.team];
    s.harvestFeedback[u.team] = {
      id: (previous?.id ?? 0) + 1, time: s.time, redirected, limit,
    };
  }
}

function beginHarvest(s, u, index) {
  clearBuildOrder(u);
  u.manual = null;
  u.patrol = null;
  u.followId = null;
  u.orderQueue = [];
  u.queueActive = false;
  u.harvest = null;
  u.path = [];
  u.target = null;
  u.autoTargetId = null;
  u.attackDestination = null;
  u.chasing = false;
  u.hold = false;
  u.retreat = false;
  if (index < 0) return;
  u.harvest = { mine: index, phase: u.cargo > 0 ? 'VERS_BASE' : 'VERS_GISEMENT', elapsed: 0 };
  if (u.cargo > 0) returnToDepot(s, u);
  else {
    approachMine(s, u);
  }
}
function gather(s, team, ids, index) {
  if (s.winner !== null || !Number.isInteger(index) || !availableMine(s, index, team)) return false;
  const workers = s.units.filter(
    (u) => u.team === team && u.type === 'commis' && u.hp > 0 && ids.includes(u.id),
  );
  for (const u of workers) assignHarvest(s, u, index);
  return workers.length > 0;
}
function harvestTick(s, u, dt) {
  let h = u.harvest,
    m = s.mines[h.mine];
  if (!availableMine(s, h.mine, u.team) && h.phase !== 'VERS_BASE') {
    reassignHarvest(s, u);
    return;
  }
  if (
    h.phase === 'VERS_BASE' &&
    h.depot >= 0 &&
    (!s.mines[h.depot]?.depot || s.mines[h.depot].owner !== u.team || isDepotUnderConstruction(s.mines[h.depot]))
  )
    returnToDepot(s, u);
  const speed = RULES.harvestSpeed * slowMultiplier(s, u);
  let left = dt;
  while (left > 0 && u.harvest) {
    h = u.harvest;
    if (h.phase === 'MINAGE') {
      const step = Math.min(left, RULES.harvestTime - h.elapsed);
      h.elapsed += step;
      left -= step;
      if (h.elapsed < RULES.harvestTime - 1e-8) break;
      u.cargo = Math.min(m.remaining, factionConfig(s, u.team).harvestCapacity * (m.boost ? 2 : 1));
      m.remaining -= u.cargo;
      h.phase = 'VERS_BASE';
      returnToDepot(s, u);
      continue;
    }
    while (u.path.length && left > 0) {
      const p = u.path[0],
        dx = p.x - u.x,
        dy = p.y - u.y,
        d = Math.hypot(dx, dy),
        time = d / speed;
      if (time <= left) {
        moveSafely(u, p.x - u.x, p.y - u.y);
        if (Math.hypot(p.x - u.x, p.y - u.y) >= 0.01) break;
        u.path.shift();
        left -= time;
      } else {
        moveSafely(u, (dx / d) * speed * left, (dy / d) * speed * left);
        left = 0;
      }
    }
    if (u.path.length) break;
    if (h.phase === 'VERS_GISEMENT') {
      h.phase = 'MINAGE';
      h.elapsed = 0;
    } else {
      const deposit = (u.cargo || 0) * (s.incomeMultiplier?.[u.team] ?? 1);
      s.rubies[u.team] += deposit;
      s.matchCounters[u.team].rubiesCollected += deposit;
      u.cargo = 0;
      if (!availableMine(s, h.mine, u.team)) {
        reassignHarvest(s, u);
        break;
      }
      h.phase = 'VERS_GISEMENT';
      approachMine(s, u);
    }
  }
}

// Presentation prediction uses the same routing, speed and terrain collision as simulation.
function predictMotion(state, unit, command, dt) {
  if (command.kind === 'steer') {
    const length = Math.hypot(command.dx, command.dy);
    if (length) {
      const distance = movementSpeed(state, unit) * dt;
      moveSafely(unit, command.dx / length * distance, command.dy / length * distance);
    }
    return;
  }
  if (!unit.path?.length) return;
  let distance = movementSpeed(state, unit) * dt;
  while (distance > 0 && unit.path.length) {
    const point = unit.path[0];
    const dx = point.x - unit.x;
    const dy = point.y - unit.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.01) {
      unit.path.shift();
      continue;
    }
    const step = Math.min(distance, length);
    moveSafely(unit, dx / length * step, dy / length * step);
    distance -= step;
    if (step === length) unit.path.shift();
  }
}

// Chaque objet est stocké une seule fois. Les valeurs entre crochets
// désignent une entrée du graphe ou une valeur absente du JSON natif.
function serialize(state) {
  const nodes = [];
  const indices = new Map();
  function encode(value) {
    if (value === undefined) return ['undefined'];
    if (Number.isNaN(value)) return ['NaN'];
    if (value === Infinity) return ['Infinity'];
    if (value === -Infinity) return ['-Infinity'];
    if (Object.is(value, -0)) return ['-0'];
    if (value === null || typeof value !== 'object') return value;
    if (indices.has(value)) return [indices.get(value)];

    const index = nodes.length;
    indices.set(value, index);
    nodes.push(null);
    if (value instanceof Uint8Array) {
      nodes[index] = ['bytes', Array.from(value)];
    } else if (Array.isArray(value)) {
      nodes[index] = ['array', Array.from(value, encode)];
    } else {
      nodes[index] = ['object', Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, encode(item)]),
      )];
    }
    return [index];
  }

  encode(state);
  return JSON.stringify({ version: 1, nodes });
}

function restore(texte) {
  if (typeof texte !== 'string') return null;
  try {
    const save = JSON.parse(texte);
    if (save?.version !== 1 || !Array.isArray(save.nodes) || !save.nodes.length) return null;

    const nodes = save.nodes;
    const objects = nodes.map((node) => {
      if (!Array.isArray(node) || node.length !== 2) throw new TypeError();
      const [kind, contents] = node;
      if (kind === 'object' && contents && typeof contents === 'object' && !Array.isArray(contents)) {
        return {};
      }
      if (kind === 'array' && Array.isArray(contents)) return [];
      if (kind === 'bytes' && Array.isArray(contents) &&
          contents.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
        return Uint8Array.from(contents);
      }
      throw new TypeError();
    });

    function decode(value) {
      if (value === null || typeof value === 'boolean' || typeof value === 'string' ||
          Number.isFinite(value)) return value;
      if (Array.isArray(value) && value.length === 1) {
        const [reference] = value;
        if (Number.isInteger(reference) && reference >= 0 && reference < objects.length) {
          return objects[reference];
        }
        if (reference === 'undefined') return undefined;
        if (reference === 'NaN') return NaN;
        if (reference === 'Infinity') return Infinity;
        if (reference === '-Infinity') return -Infinity;
        if (reference === '-0') return -0;
      }
      throw new TypeError();
    }

    // Tous les objets existent déjà quand on rétablit les liens.
    for (const [index, [kind, contents]] of nodes.entries()) {
      const object = objects[index];
      if (kind === 'array') {
        for (const value of contents) object.push(decode(value));
      } else if (kind === 'object') {
        for (const [key, value] of Object.entries(contents)) {
          Object.defineProperty(object, key, {
            value: decode(value),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      }
    }

    const state = objects[0];
    if (Object.hasOwn(state, 'factions') && !validFactions(state.factions)) return null;
    if (!Object.hasOwn(state, 'caches')) state.caches = createCaches();
    if (!Object.hasOwn(state, 'splashImpacts')) state.splashImpacts = [];
    const collections = [
      'units', 'monsters', 'bases', 'mines', 'slots', 'camps', 'corpses', 'watchtowers',
      'braises', 'caches', 'queues', 'shots', 'splashImpacts', 'damageEvents', 'devourEvents',
      'matchCounters', 'controlGroups', 'rubies', 'ingredients', 'incomeMultiplier',
    ];
    if (nodes[0][0] !== 'object' || !collections.every((key) => Array.isArray(state[key]))) return null;
    if (!['time', 'id', 'monsterId', 'aiClock', 'fogClock', 'braisesNextAt']
      .every((key) => Number.isFinite(state[key]))) return null;
    if (![null, 0, 1].includes(state.winner) || !state.ragout || !state.festin) return null;
    for (const fog of [state.visible, state.explored]) {
      if (!Array.isArray(fog) || fog.length !== 2 ||
          !fog.every((grid) => grid instanceof Uint8Array && grid.length === walk.length)) return null;
    }
    return migrateState(state);
  } catch {
    return null;
  }
}

export const CendreSim = {
  MOVING_RADII,
  RESTING_RADII,
  PANTRY_CAPACITY,
  FIELD_KITCHEN_COST,
  RAGOUT_RADIUS,
  fieldKitchen,
  activateTowerBoost,
  towerBoostActive,
  towerBoostBlockReason,
  productionWork,
  targetReference,
  resolveTarget,
  devour,
  setScavenge,
  castAbility,
  abilityStatus,
  abilitySignals,
  dodgePlan,
  dodgeAbility,
  inAbilityShape,
  castSpell,
  spellStatus,
  closestCaster,
  unitAbility,
  kingFeast,
  kingFeastBlockReason,
  cancelDevour,
  hold,
  stop,
  cookDish,
  abilityState,
  fumets,
  cookDishBlockReason,
  ragoutActive,
  activeDishEffects,
  idleWorkers,
  leastLoadedProducer,
  setRally,
  rallyBuilding,
  rallyPoint,
  predictMotion,
  steer,
  disengage,
  baseSites,
  isDepotUnderConstruction,
  cancelProduction,
  producers,
  buildingProfile,
  unitPopulation,
  isMilitaryRat,
  gather,
  mineWorkerCounts,
  mineWorkerLimit,
  availableMine,
  BUILDINGS,
  buildingsFor,
  unitsFor,
  unitBuilding,
  migrateState,
  matchStats,
  ensureSlots,
  construct,
  constructBlockReason,
  buildOrderBlockReason,
  issueBuildOrder,
  cancelBuildOrder,
  constructionTierReason,
  researchBlockReason,
  research,
  cancelResearch,
  nextMainLevel,
  upgradeMain,
  upgradeMainBlockReason,
  cancelConstruction,
  isUnderConstruction,
  W,
  H,
  CELL,
  COLS,
  ROWS,
  // Les anciens appelants sans équipe voient aussi les types propres aux Rats.
  // Les types communs conservent les valeurs cuistotes historiques.
  get TYPES() {
    return { ...RatsGout.unites, ...BrigadeCuisine.unites };
  },
  RULES,
  stats,
  canHit,
  factionOf,
  factionIndex,
  validFactions,
  isCooks,
  isRats,
  neutralReward,
  walk,
  lanes,
  passages,
  reservedSites,
  groves,
  nearest,
  route,
  forest,
  create,
  createTutorial,
  isCookingTutorial,
  prepareTutorialCooking,
  tutorialCampFarEnough,
  tutorialServings,
  isTutorial,
  grantTutorialRubies,
  finishTutorialConstruction,
  finishTutorialUpgrade,
  serialize,
  restore,
  configureIncome,
  spawn,
  recruit,
  canRecruit,
  populationCap,
  populationUsed,
  unitLimit,
  recruitBlockReason,
  order,
  patrol,
  build,
  visibleAt,
  canSee,
  visibility,
  tick,
};

// Short-lived steering input: no chasing, no pathfinding, and no cliff crossing.
function steer(s, ids, dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  const length = Math.hypot(dx, dy),
    divisor = Math.max(1, length);
  for (const u of s.units)
    if (ids.includes(u.id)) {
      cancelLeap(u);
      cancelDevour(u);
      clearBuildOrder(u);
      u.orderQueue = [];
      u.queueActive = false;
      u.followId = null;
      u.patrol = null;
      u.harvest = null;
      u.attackDestination = null;
      u.chasing = false;
      delete u.dodge;
      delete u.pendingPoint;
      delete u.pendingSpell;
      u.target = null;
      u.autoTargetId = null;
      u.path = [];
      u.retreat = false;
      u.hold = true;
      u.manual = length > 0.08 ? { dx: dx / divisor, dy: dy / divisor, left: 0.65 } : null;
    }
}
function manualTick(s, u, dt) {
  const m = u.manual,
    step = movementSpeed(s, u) * Math.min(dt, m.left);
  const valid = (x, y) =>
    x >= 0 && x < W && y >= 0 && y < H && walk[Math.floor(y / CELL) * COLS + Math.floor(x / CELL)];
  const dx = m.dx * step,
    dy = m.dy * step;
  // Axis checks also prevent cutting across blocked diagonal corners.
  if (valid(u.x + dx, u.y)) u.x += dx;
  if (valid(u.x, u.y + dy)) u.y += dy;
  m.left -= dt;
  if (m.left <= 0) u.manual = null;
}

// Retreat from nearby visible enemies; without contact, fall back toward home.
function disengage(s, ids) {
  const units = s.units.filter((unit) => ids.includes(unit.id) && unit.hp > 0);
  if (!units.length) return;
  const team = units[0].team;
  const x = units.reduce((sum, unit) => sum + unit.x, 0) / units.length;
  const y = units.reduce((sum, unit) => sum + unit.y, 0) / units.length;
  const enemies = s.units.filter(
    (unit) =>
      unit.team !== team &&
      canSee(s, team, unit) &&
      unit.hp > 0 &&
      !unit.base &&
      Math.hypot(unit.x - x, unit.y - y) < 260,
  );
  let dx = s.bases[team].x - x;
  let dy = s.bases[team].y - y;
  if (enemies.length) {
    dx = x - enemies.reduce((sum, unit) => sum + unit.x, 0) / enemies.length;
    dy = y - enemies.reduce((sum, unit) => sum + unit.y, 0) / enemies.length;
  }
  const length = Math.hypot(dx, dy);
  if (!length) {
    dx = team ? 1 : -1;
    dy = 0;
  }
  const divisor = length || 1;
  order(s, ids, x + dx / divisor * 150, y + dy / divisor * 150, null, true);
}
