import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { CendreSim as Sim } from '../public/game/sim.js';
import { ensureSlots as syncSlots } from '../public/game/slots.js';

const { walk, COLS, CELL } = Sim;

function anciensEmplacements(s) {
  return syncSlots(s, (x, y, occupied, base) => {
    let best = null;
    let d = Infinity;
    for (let i = 0; i < walk.length; i++) {
      if (!walk[i]) continue;
      const px = (i % COLS) * CELL + 10;
      const py = Math.floor(i / COLS) * CELL + 10;
      if (
        occupied.some((p) => Math.hypot(p.x - px, p.y - py) < 36) ||
        Math.hypot(base.x - px, base.y - py) < 48 ||
        s.mines.some((m) => Math.hypot(m.x - px, m.y - py) < 32)
      ) continue;
      const dd = (px - x) ** 2 + (py - y) ** 2;
      if (dd < d) {
        d = dd;
        best = { x: px, y: py };
      }
    }
    return best || { x, y };
  });
}

function comparer(s, scenario) {
  const attendus = anciensEmplacements(structuredClone(s));
  const obtenus = Sim.ensureSlots(s);
  assert.deepEqual(obtenus, attendus, scenario);
  return obtenus;
}

for (const equipe of [0, 1]) {
  const nombreMines = Sim.create().mines.length;
  for (let index = 1; index < nombreMines; index++) {
    const s = Sim.create();
    const baseId = index === 1 ? `main_${equipe}` : `mine_${index}`;
    if (index >= 2) {
      s.mines[index].owner = equipe;
      s.mines[index].depot = true;
    }

    s.slots = [[], []];
    const emplacements = comparer(s, baseId)[equipe].filter((slot) => slot.baseId === baseId);
    assert.equal(emplacements.length, 8);

    const [occupe, aBloquer] = emplacements;
    occupe.occupe = true;
    const detache = {
      ...aBloquer,
      id: 'mine_2_slot_1',
      baseId: 'mine_2',
      team: 1 - equipe,
      occupe: true,
      detached: true,
    };
    s.slots = [[], []];
    s.slots[equipe].push(occupe);
    s.slots[1 - equipe].push(detache);

    const obtenus = comparer(s, `${baseId} avec emplacements occupé et détaché`);
    assert(obtenus[equipe].includes(occupe));
    assert(obtenus[1 - equipe].includes(detache));
    const replace = obtenus[equipe].find((slot) => slot.id === aBloquer.id);
    assert(Math.hypot(replace.x - detache.x, replace.y - detache.y) >= 36);
  }
}

function mediane(placer) {
  const s = Sim.create();
  const durees = [];
  for (let appel = 0; appel < 20; appel++) {
    s.slots[1] = [];
    const debut = performance.now();
    placer(s);
    durees.push(performance.now() - debut);
  }
  durees.sort((a, b) => a - b);
  return (durees[9] + durees[10]) / 2;
}

const avant = mediane(anciensEmplacements);
const apres = mediane(Sim.ensureSlots);
console.log(`Emplacements adverses absents, médiane de 20 appels — référence ${avant.toFixed(2)} ms, simulation ${apres.toFixed(2)} ms.`);
assert(apres <= 2, `Médiane de ${apres.toFixed(2)} ms, seuil de 2 ms dépassé`);
