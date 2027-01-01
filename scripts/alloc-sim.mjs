import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadedScenario } from './render-scenario.mjs';

const { values } = parseArgs({
  options: {
    comparer: { type: 'string' },
    ticks: { type: 'string', default: '1200' },
    mesure: { type: 'boolean' },
  },
});
const tickCount = Number(values.ticks);
if (!Number.isSafeInteger(tickCount) || tickCount < 1) {
  throw new Error('--ticks attend un entier strictement positif.');
}

async function measure() {
  const { CendreSim: sim } = await import(pathToFileURL(resolve('public/game/sim.js')));
  const state = loadedScenario(sim);
  const allocations = new Float64Array(tickCount);
  for (let index = 0; index < 120; index++) {
    sim.tick(state, 0.05);
  }

  let total = 0;
  for (let index = 0; index < tickCount; index++) {
    if (index % 50 === 0) {
      global.gc();
    }
    const before = process.memoryUsage().heapUsed;
    sim.tick(state, 0.05);
    const after = process.memoryUsage().heapUsed;
    // Une collecte automatique peut masquer les allocations du tick.
    allocations[index] = Math.max(0, after - before) / 1024;
    total += allocations[index];
  }
  allocations.sort();
  if (allocations[0] === 0) {
    console.error("Collecte possible pendant un tick. Le total peut être sous-estimé.");
  }
  const p95 = allocations[Math.ceil(tickCount * 0.95) - 1];
  return { mean: total / tickCount, p95, total };
}

function report(label, cwd) {
  // Même scénario et processus neuf par version. Réserver assez de place
  // pour limiter les collectes automatiques entre deux GC explicites.
  const output = execFileSync(process.execPath, [
    '--expose-gc',
    '--min-semi-space-size=32',
    '--max-semi-space-size=32',
    '--no-concurrent-recompilation',
    fileURLToPath(import.meta.url),
    '--mesure',
    '--ticks', values.ticks,
  ], { cwd, encoding: 'utf8' });
  const { mean, p95, total } = JSON.parse(output);
  console.log(`${label} (${tickCount} ticks) — moyenne ${mean.toFixed(2)} Ko/tick, p95 ${p95.toFixed(2)} Ko/tick, total ${total.toFixed(2)} Ko`);
}

if (values.mesure) {
  console.log(JSON.stringify(await measure()));
} else {
  if (values.comparer !== undefined) {
    report('Avant', resolve(values.comparer));
  }
  report(values.comparer === undefined ? 'Sim.tick' : 'Après', new URL('../', import.meta.url));
}
