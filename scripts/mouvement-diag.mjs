import { pathToFileURL } from 'node:url';
import { CendreSim as Sim } from '../public/game/sim.js';
import { unitAppearance } from '../public/game/render-cache.js';

// Colonnes 37 à 55 incluses, haies aux lignes 17 et 27.
const top = 18 * Sim.CELL;
const bottom = 27 * Sim.CELL;
const hz = 20;
const radius = Sim.MOVING_RADII.knight;

function checkGround({ x, y }) {
  const cell = Math.floor(y / Sim.CELL) * Sim.COLS + Math.floor(x / Sim.CELL);
  if (x < 0 || x >= Sim.W || y < 0 || y >= Sim.H || !Sim.walk[cell]) {
    throw new Error(`Case bloquée en (${x}, ${y})`);
  }
}

function group(state, count, team, x, y) {
  const columns = Math.ceil(count / 3);
  return Array.from({ length: count }, (_, index) => {
    Sim.spawn(state, 'knight', team);
    const unit = state.units.at(-1);
    unit.x = x + (index % columns - (columns - 1) / 2) * 28;
    unit.y = y + (Math.floor(index / columns) - 1) * 28;
    checkGround(unit);
    return unit;
  });
}

export function setup(number, count = number === 4 ? 15 : 20) {
  const state = Sim.create({ factions: ['cuistots', 'rats'] });
  state.units = [];
  state.monsters = [];
  state.camps = [];
  function send(units, x, y) {
    checkGround({ x, y });
    Sim.order(state, units.map(unit => unit.id), x, y, null, number !== 4 && number !== '1 bis');
    for (const unit of units) checkGround(unit.path.at(-1));
  }
  switch (number) {
    case 1:
    case '1 bis':
      send(group(state, 12, 0, 710, 850), 3290, 1350);
      break;
    case 2:
      send(group(state, 12, 0, 710, 850), 1250, 850);
      send(group(state, 12, 0, 1250, 850), 710, 850);
      break;
    case 3:
      for (const unit of group(state, count, 0, 1650, 750)) send([unit], 2010, 1110);
      break;
    case 4:
      send(group(state, count, 0, 1810, 910), 2190, 1290);
      send(group(state, count, 1, 2190, 1290), 1810, 910);
      break;
    case 5:
      send(group(state, 9, 0, 790, 450), 1070, 450);
      break;
  }
  Sim.visibility(state);
  return state;
}

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function observeCombat(track, state, frame) {
  const { unit } = track;
  const range = Sim.stats(unit.type, unit.team, state).range;
  if (state.units.some(enemy => enemy.hp > 0 && enemy.team !== unit.team &&
      distanceBetween(unit, enemy) <= range)) {
    track.lastInRange = frame;
    return;
  }

  // Un premier rang à moins de deux diamètres a frappé durant son cycle actuel.
  const waiting = state.units.some(ally => {
    if (ally === unit || ally.team !== unit.team || ally.hp <= 0 ||
        ally.lastAttackAt == null || distanceBetween(unit, ally) > 4 * radius) return false;
    const stats = Sim.stats(ally.type, ally.team, state);
    if (state.time - ally.lastAttackAt > stats.rate) return false;
    const target = state.units.find(enemy => enemy.id === ally.lastAttackTargetId);
    return target?.hp > 0 && distanceBetween(ally, target) <= stats.range &&
      distanceBetween(unit, target) > distanceBetween(ally, target);
  });
  if (waiting) track.lastWaiting = frame;
}

function sample(track, frame, melee, state) {
  const { unit, history } = track;
  const { x, y } = unit;
  const previous = history.at(-1);
  const dx = x - previous.x;
  const dy = y - previous.y;
  const length = Math.hypot(dx, dy);
  const distance = previous.distance + length;
  const start = history.at(-hz / 2);
  if (start && distance - start.distance < 20 * 0.5) {
    track.slowFrames++;
    // Le cosinus est inférieur à 0,5 au-delà de 60°.
    if (length > 0 && track.direction && dx * track.direction.x + dy * track.direction.y < length / 2) {
      track.turns++;
    }
  }
  if (length > 0) track.direction = { x: dx / length, y: dy / length };

  // Exclure les arrêts de combat et les unités qui ont fini leur trajet.
  const walking = unit.path.length > 0 && unit.lastAttackAt === previous.lastAttackAt;
  track.orderedFrames = walking ? track.orderedFrames + 1 : 0;
  if (walking && melee) observeCombat(track, state, frame);
  if (track.orderedFrames >= 2 * hz) {
    const origin = history.at(-2 * hz);
    if (Math.hypot(x - origin.x, y - origin.y) < 10) {
      const startFrame = frame - 2 * hz;
      if (track.lastWaiting > startFrame) track.waiting = true;
      else if (track.lastInRange > startFrame) track.engaged = true;
      else track.blocked = 1;
    }
  }
  const time = frame / hz;
  if (melee ? unit.lastAttackAt != null : !unit.path.length) track.arrival ??= time;
  history.push({ x, y, distance, lastAttackAt: unit.lastAttackAt });
  if (history.length > 2 * hz) history.shift();
  return walking && length > 0;
}

function summary(values) {
  if (!values.length) return { moyenne: null, p95: null, max: null };
  values.sort((a, b) => a - b);
  return {
    moyenne: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)),
    p95: Number(values[Math.ceil(values.length * 0.95) - 1].toFixed(3)),
    max: Number(values.at(-1).toFixed(3)),
  };
}

export function diagnose(number, count) {
  const state = setup(number, count);
  const tracks = state.units.map(unit => ({
    unit,
    history: [{ x: unit.x, y: unit.y, distance: 0, lastAttackAt: unit.lastAttackAt }],
    slowFrames: 0,
    turns: 0,
    overlaps: 0,
    spriteRadius: unitAppearance(unit.type, Sim.stats(unit.type, unit.team, state)).taille / 2,
    spriteOverlaps: 0,
    gaps: [],
    orderedFrames: 0,
    blocked: 0,
  }));
  const widths = [];
  const melee = number === 4;
  for (let frame = 1; frame <= 60 * hz; frame++) {
    Sim.tick(state, 1 / hz);
    const walkers = tracks.filter(track => track.unit.hp > 0 && sample(track, frame, melee, state));
    if (number === 5) {
      const positions = tracks.map(({ unit }) => unit.y);
      const span = Math.max(...positions) - Math.min(...positions) + 2 * radius;
      widths.push(span / (bottom - top));
      for (const { unit, gaps } of tracks) {
        gaps.push(Math.min(unit.y - top, bottom - unit.y));
      }
    }
    // Une seule image par unité même si plusieurs alliés se superposent.
    for (const track of walkers) {
      const a = track.unit;
      let closest = Infinity;
      for (const { unit: b } of walkers) {
        if (a === b || a.team !== b.team) continue;
        closest = Math.min(closest, distanceBetween(a, b));
      }
      if (closest < 1.5 * radius) track.overlaps++;
      if (closest < 1.5 * track.spriteRadius) track.spriteOverlaps++;
    }
    if (!melee && tracks.every(track => track.arrival != null)) break;
    if (melee && !state.units.some(unit => unit.team !== state.units[0].team)) break;
  }

  const arrivals = tracks.map(track => track.arrival).filter(Number.isFinite);
  const first = arrivals.length ? Math.min(...arrivals) : null;
  const last = arrivals.length === tracks.length ? Math.max(...arrivals) : null;
  const ratio = last == null ? null : last / first;
  return {
    total: tracks.length,
    arrived: arrivals.length,
    first,
    last,
    ratio,
    waiting: tracks.filter(track => track.waiting && !track.blocked).length,
    engaged: tracks.filter(track => track.engaged && !track.waiting && !track.blocked).length,
    gaps: tracks.map(track => summary(track.gaps)),
    widthRatio: summary(widths).moyenne,
    blocked: tracks.filter(track => track.blocked).length,
    table: {
      'Frisson (/s lente)': summary(tracks.map(t => t.slowFrames ? hz * t.turns / t.slowFrames : 0)),
      'Recouvrement (images)': summary(tracks.map(t => t.overlaps)),
      'Recouvrement sprites (images)': summary(tracks.map(t => t.spriteOverlaps)),
      'Blocage (0 ou 1)': summary(tracks.map(t => t.blocked)),
      'Arrivée (s)': summary(arrivals),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log('20 images/s, limite 60 s. En mêlée, arrivée = premier coup porté.');
  const scenarios = [
    [1, 'Traversée centrale'],
    ['1 bis', 'Traversée centrale en attaque-déplacement'],
    [2, 'Croisement allié au goulet nord-ouest'],
    [3, 'Point unique'],
    [4, 'Mêlée'],
    [5, 'Couloir bordé de haies'],
  ];
  for (const [number, name] of scenarios) {
    const result = diagnose(number);
    console.log(`\n${number}. ${name} — ${result.blocked} bloquées, ${result.arrived}/${result.total} arrivées`);
    console.table(result.table);
    if (number === 4) {
      console.log('Bloquées sans cible à portée', result.blocked);
      console.log('En attente derrière un allié qui frappe', result.waiting);
      console.log('Arrêt avec cible à portée', result.engaged);
    }
    if (number === 5) {
      console.log('Écart au bord par unité (centre au mur, px)');
      console.table(result.gaps);
      console.log('Largeur moyenne du groupe / largeur du couloir', result.widthRatio);
    }
    console.log('Premier (s)', result.first, 'Dernier (s)', result.last ?? 'incomplet', 'Dernier/premier', result.ratio?.toFixed(3) ?? 'incomplet');
  }
  // terrain.js trace le sol bloqué depuis walk et ajoute les bosquets par-dessus.
  let openForest = 0;
  Sim.walk.forEach((open, index) => {
    const x = (index % Sim.COLS + 0.5) * Sim.CELL;
    const y = (Math.floor(index / Sim.COLS) + 0.5) * Sim.CELL;
    if (open && Sim.forest({ x, y })) openForest++;
  });
  console.log(`Terrain — ${openForest} cases franchissables au centre couvert par un bosquet logique.`);
  console.log('Écarts visuels exacts des sprites de haie et de forêt indisponibles sans rendu.');
}
