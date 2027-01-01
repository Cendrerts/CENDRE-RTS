import { summarizeFrames } from '../scripts/render-bench-instrumentation.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { CendreSim as Sim } from '../public/game/sim.js';
import { createRenderCache, prepareDrawList } from '../public/game/render-cache.js';
import { combatScenario, loadedScenario } from '../scripts/render-scenario.mjs';

// Check the actual benchmark selectors, including IDs created by the debug HUD.
const benchmark = readFileSync(new URL('../scripts/render-bench.mjs', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/game/index.html', import.meta.url), 'utf8');
const game = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
const hudSelectors = new Set();
for (const [, id] of html.matchAll(/\bid=["']([^"']+)["']/g)) {
  hudSelectors.add('#' + id);
}
for (const [, id] of game.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) {
  hudSelectors.add('#' + id);
}
const selectors = [...benchmark.matchAll(/(?:locator|querySelector)\(\s*['"]([^'"]+)['"]/g)];
assert(selectors.length > 0, 'Aucun sélecteur détecté dans le banc de rendu');
for (const [, selector] of selectors) {
  assert(hudSelectors.has(selector), `Sélecteur du banc absent du HUD : ${selector}`);
}

let draws = 0;
let imageDraws = 0;
const context = {
  fillRect() {
    draws++;
  },
  clearRect() {
    draws++;
  },
  translate() {},
  scale() {},
  drawImage() {
    draws++;
    imageDraws++;
  },
};
const cache = createRenderCache(() => ({ getContext: () => context }));
const image = { complete: true, naturalWidth: 100, src: 'terrain' };
cache.terrain(image, 844, 390, 0, 0, 1, Sim.W, Sim.H);
const initial = draws;
cache.terrain(image, 844, 390, 0, 0, 1, Sim.W, Sim.H);
assert.equal(draws, initial, 'Stationary terrain is reused');
cache.terrain(image, 844, 390, 1, 0, 1, Sim.W, Sim.H);
assert(draws > initial, 'Camera movement invalidates terrain');
const sprite = cache.sprite(image, 'knight', 0, 1, 46, 52);
assert.equal(cache.sprite(image, 'knight', 0, 1, 46, 52), sprite);
assert.notEqual(cache.sprite(image, 'knight', 1, 1, 46, 52), sprite);
assert.notEqual(cache.sprite(image, 'knight', 0, 1, 46, 52, undefined, 'none', 1), sprite);
assert.notEqual(cache.sprite(image, 'knight', 0, 1, 47, 52), sprite);
assert.notEqual(cache.sprite(image, 'knight', 0, 1, 46, 53), sprite);
const tinted = cache.sprite(image, 'knight', 0, 1, 46, 52, undefined, 'sepia(33%)');
assert.notEqual(tinted, sprite);
const drawsBeforeReuse = imageDraws;
assert.equal(cache.sprite(image, 'knight', 0, 1, 46, 52), sprite);
assert.equal(cache.sprite(image, 'knight', 0, 1, 46, 52, undefined, 'sepia(33%)'), tinted);
assert.equal(imageDraws, drawsBeforeReuse);
assert.notEqual(cache.sprite(image, 'knight', 0, 2, 46, 52), sprite);
assert.equal(cache.sprite({ complete: false }, 'mage', 0, 2, 49, 55), null);
const visible = new Uint8Array([0, 1]);
const explored = new Uint8Array([1, 1]);
assert(cache.updateFog(context, visible, explored, 2));
const fogDraws = draws;
assert.equal(cache.updateFog(context, visible, explored, 2), false);
assert.equal(draws, fogDraws, 'Unchanged visibility never redraws fog');
visible[0] = 1;
assert(cache.updateFog(context, visible, explored, 2));
explored[1] = 0;
visible[1] = 0;
assert(cache.updateFog(context, visible, explored, 2));

const fixedState = {
  units: [
    { y: 20, team: 0 },
    { y: 10, team: 0 },
    { y: 20, team: 1 },
    { y: 20, team: 0 },
  ],
};
function visibleToTeam(state, player, unit) {
  return unit.team === player;
}
const expected = fixedState.units.filter((unit) => visibleToTeam(fixedState, 0, unit)).sort((a, b) => a.y - b.y);
const drawList = prepareDrawList(fixedState, 0, visibleToTeam);
assert.equal(drawList.length, expected.length);
for (let index = 0; index < expected.length; index++) {
  assert.strictEqual(drawList[index], expected[index]);
}
assert.strictEqual(prepareDrawList(fixedState, 1, visibleToTeam), drawList);
assert.deepEqual(drawList, [fixedState.units[2]]);

const state = combatScenario(Sim);
const health = state.units.reduce((sum, unit) => sum + unit.hp, 0);
for (let frame = 0; frame < 120; frame++) Sim.tick(state, 1 / 60);
const start = performance.now();
for (let frame = 0; frame < 600; frame++) {
  Sim.tick(state, 1 / 60);
  const list = prepareDrawList(state, 0, Sim.canSee);
  assert.equal(list.length, 60);
  assert(list.every((unit, index) => !index || list[index - 1].y <= unit.y));
}
assert.equal(state.units.length, 60);
assert(state.units.reduce((sum, unit) => sum + unit.hp, 0) < health, 'Both armies actually fight');
console.log(`render-bench: sim + draw list ${((performance.now() - start) / 600).toFixed(3)} ms/frame (Node, no CPU throttling)`);

// Compare every cell with the previous exhaustive visibility rule, including
// watchtower and pantry radii, both teams, fractional positions and explored memory.
for (let sample = 0; sample < 8; sample++) {
  const scenario = combatScenario(Sim);
  scenario.watchtowers[sample % 2].owner = sample % 3 - 1;
  scenario.mines[sample % scenario.mines.length].owner = sample % 2;
  for (const [index, unit] of scenario.units.entries()) {
    unit.x = (index * 137.3 + sample * 23.7) % Sim.W;
    unit.y = (index * 83.9 + sample * 41.1) % Sim.H;
  }
  const expected = [new Uint8Array(Sim.COLS * Sim.ROWS), new Uint8Array(Sim.COLS * Sim.ROWS)];
  for (let team = 0; team < 2; team++) {
    const sources = [
      ...Sim.baseSites(scenario, team).map((base) => ({ ...base, vision: 180 })),
      ...scenario.units.filter((unit) => unit.team === team).map((unit) => ({ ...unit, vision: Sim.stats(unit.type, team).vision })),
      ...scenario.mines.filter((mine) => mine.owner === team).map((mine) => ({ ...mine, vision: 105 })),
      ...scenario.watchtowers.filter((tower) => tower.owner === team).map((tower) => ({ ...tower, vision: 420 })),
      { ...scenario.pantries[team], vision: 80 },
    ];
    for (let index = 0; index < expected[team].length; index++) {
      const x = index % Sim.COLS * Sim.CELL + 10;
      const y = Math.floor(index / Sim.COLS) * Sim.CELL + 10;
      expected[team][index] = Number(sources.some((source) => (source.x - x) ** 2 + (source.y - y) ** 2 < source.vision ** 2));
    }
  }
  const exploredBefore = scenario.explored.map((cells) => cells.slice());
  Sim.visibility(scenario);
  assert.deepEqual(scenario.visible, expected);
  for (let team = 0; team < 2; team++) {
    assert.deepEqual(scenario.explored[team], expected[team].map((value, index) => value || exploredBefore[team][index]));
  }
}
console.log('render-bench: caches and cell-for-cell visibility equivalence passed');

// Resizes, zooms and late terrain loads rebuild only the affected cache.
for (const parameters of [
  [845, 390, 1, 0, 1],
  [845, 390, 1, 0, 2],
]) {
  const before = draws;
  cache.terrain(image, ...parameters, Sim.W, Sim.H);
  assert(draws > before);
}
const beforeLoad = draws;
image.naturalWidth = 200;
cache.terrain(image, 845, 390, 1, 0, 2, Sim.W, Sim.H);
assert(draws > beforeLoad);
const decoding = { src: 'painted-terrain', naturalWidth: Sim.W, complete: false };
const beforeDecode = imageDraws;
cache.terrain(decoding, 845, 390, 1, 0, 2, Sim.W, Sim.H);
assert.equal(imageDraws, beforeDecode);
decoding.complete = true;
cache.terrain(decoding, 845, 390, 1, 0, 2, Sim.W, Sim.H);
assert.equal(imageDraws, beforeDecode + 1, 'Decoded terrain replaces the fallback without camera movement');
cache.terrain(decoding, 845, 390, 1, 0, 2, Sim.W, Sim.H);
assert.equal(imageDraws, beforeDecode + 1, 'Decoded terrain stays cached');

// The allocation-free target search keeps stable ties and explicit orders.
{
  const scenario = Sim.create();
  Sim.spawn(scenario, 'archer', 1);
  const [attacker, first, second] = scenario.units;
  for (const unit of scenario.units) {
    unit.type = 'archer';
    unit.harvest = null;
    unit.path = [];
    unit.hold = true;
    unit.cool = 100;
    unit.hp = 10000;
  }
  attacker.x = 790;
  attacker.y = 570;
  first.x = 850;
  first.y = 570;
  second.x = 790;
  second.y = 630;
  attacker.cool = 0;
  Sim.visibility(scenario);
  Sim.tick(scenario, 0.01);
  assert(first.hp < 10000, 'Equal distances preserve unit order');
  assert.equal(second.hp, 10000);
  attacker.target = second;
  attacker.cool = 0;
  Sim.tick(scenario, 0.01);
  assert(second.hp < 10000, 'An explicit target still takes priority');
}

const loaded = loadedScenario(Sim);
assert.equal(loaded.units.length, 93);
assert.equal(loaded.units.filter((unit) => unit.type === 'hero').length, 2);
assert.equal(loaded.corpses.length, 12);
assert.equal(loaded.monsters.filter((monster) => monster.type === 'sanglier' && monster.hp > 0).length, 4);
assert.equal(loaded.braises.length, 2);
for (const foyer of loaded.braises) {
  assert.equal(foyer.lit, true);
  assert(loaded.units.some((unit) => Math.hypot(unit.x - foyer.x, unit.y - foyer.y) < 75));
}
assert.equal(loaded.watchtowers.length, 2);
assert(loaded.watchtowers.every((tower) => tower.owner >= 0));
assert(loaded.units.filter((unit) => unit.team === 0 && unit.type !== 'commis')
  .every((unit) => unit.ragoutUntil > loaded.time));
const loadedHealth = loaded.units.reduce((sum, unit) => sum + unit.hp, 0);
for (let frame = 0; frame < 60; frame++) {
  Sim.tick(loaded, 1 / 60);
}
assert(loaded.units.reduce((sum, unit) => sum + unit.hp, 0) < loadedHealth, 'Loaded armies actually fight');

const samples = Array.from({ length: 40 }, (_, frame) => ({
  frame,
  heapBefore: 4096,
  heapAfter: 5120,
  ticks: frame % 2 + 1,
  tickMs: frame,
  prepareMs: 1,
  drawMs: frame * 2,
  layers: { units: frame * 2 },
  uiMs: frame === 39 ? 4 : 0,
  restMs: 2,
  totalMs: frame * 3 + 3 + (frame === 39 ? 4 : 0),
}));
const summary = summarizeFrames(samples);
assert.deepEqual(summary.slowFrames.map(({ frame }) => frame), [39, 38]);
assert.equal(summary.framesMean.tickMs, 19.5);
assert.equal(summary.framesMean.uiMs, 0.1);
assert.equal(summary.p95Ms, samples[38].totalMs);
assert.deepEqual(summary.slowFramesMean, {
  ticks: 1.5,
  tickMs: 38.5,
  prepareMs: 1,
  drawMs: 77,
  layers: { units: 77 },
  uiMs: 2,
  restMs: 2,
  totalMs: 120.5,
});

assert.equal(summary.heapAllocatedPerFrameKB, 1);
assert.equal(summary.gcFrames, 0);
assert.equal(summary.gcFramesMeanMs, null);
assert.equal(summary.nonGcFramesMeanMs, summary.framesMean.totalMs);

const heapSamples = [
  { ...samples[0], heapAfter: 8192, totalMs: 2 },
  { ...samples[1], heapAfter: 2048, totalMs: 8 },
  { ...samples[2], heapAfter: 4096, totalMs: 4 },
  { ...samples[3], heapAfter: 1024, totalMs: 12 },
];
const heapSummary = summarizeFrames(heapSamples);
assert.equal(heapSummary.heapAllocatedPerFrameKB, 1);
assert.equal(heapSummary.gcFrames, 2);
assert.equal(heapSummary.gcFramesMeanMs, 10);
assert.equal(heapSummary.nonGcFramesMeanMs, 3);
assert.equal(summarizeFrames([heapSamples[1]]).nonGcFramesMeanMs, null);
