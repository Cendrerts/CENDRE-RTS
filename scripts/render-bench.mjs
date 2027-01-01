// npm install --no-save playwright (or set PLAYWRIGHT_MODULE to its index.mjs).
// CHROME_PATH=/usr/bin/chromium node scripts/render-bench.mjs
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, extname } from 'node:path';
import { instrumentDraw, validateDrawMetrics } from './render-bench-instrumentation.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = resolve('.');
const scenarios = ['combatScenario', 'hordeScenario', 'hordeFullDraw', 'loadedScenario'];
const requestedScenario = process.argv.find((arg) => arg.startsWith('--scenario='))?.slice('--scenario='.length);
if (requestedScenario !== undefined && !scenarios.includes(requestedScenario)) {
  throw new Error(`Scénario de rendu inconnu : ${requestedScenario}`);
}
const mapBaseline = process.argv.includes('--map-baseline');
const outputDirectory = process.env.BENCH_OUTPUT || 'artifacts/issue-17';
const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (pathname === '/render-bench') {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><title>CENDRE render benchmark</title>');
    return;
  }
  const path = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  if (!path.startsWith(root + '/')) {
    response.writeHead(403).end();
    return;
  }
  try {
    const content = mapBaseline && path.endsWith('/public/game/sim.js')
      ? execFileSync('git', ['show', `${process.env.BASELINE_REF || 'HEAD'}:public/game/sim.js`])
      : await readFile(path);
    const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
    response.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'],
  });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.error(error);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  // Freeze only simulation time for matching screenshots; production code stays intact.
  const measureBaseline = process.argv.includes('--measure-baseline');
  const baseline = measureBaseline || process.argv.includes('--baseline');
  const baselineRef = process.env.BASELINE_REF || 'HEAD';
  if (baseline) {
    await page.route(/\/public\/game\/[^/]+\.js$/, async (route) => {
      const filename = new URL(route.request().url()).pathname.slice(1);
      const body = execFileSync('git', ['show', `${baselineRef}:${filename}`], { encoding: 'utf8' });
      await route.fulfill({ contentType: 'text/javascript', body });
    });
  }
  await page.route('**/game/game.js', async (route) => {
    const source = baseline
      ? execFileSync('git', ['show', `${baselineRef}:public/game/game.js`], { encoding: 'utf8' })
      : await readFile('public/game/game.js', 'utf8');
    await route.fulfill({ contentType: 'text/javascript', body: instrumentDraw(source)
      .replace('Math.min((t - last) / 1000, 0.05)', '0')
      .replaceAll('requestAnimationFrame(frame);', "if (!location.search.includes('render-bench')) requestAnimationFrame(frame);") + `
window.loadedRenderBench = {
  cameraZoom: () => zoom,
  terrainReady: () => terrain.complete && terrain.naturalWidth === W,
  async setup(scenario) {
    await terrainReady;
    if (typeof buildingImages !== 'undefined') {
      await Promise.all([...buildingImages.values()].map((image) => image.decode()));
    }
    state = scenario;
    running = true;
    cameraX = Sim.W / 2;
    cameraY = Sim.H / 2;
    layout();
  },
  updateUI,
  draw() {
    const preparing = performance.now();
    preparedUnits = prepareDrawList(state, player, Sim.canSee);
    const started = performance.now();
    const layers = draw();
    const drawMs = performance.now() - started;
    return { drawMs, layers, prepareMs: started - preparing };
  },
};
` });
  });
  await page.goto(origin + '/public/game/');
  await page.locator('#start').click();
  await page.waitForFunction(() => window.loadedRenderBench.terrainReady());
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  });
  await page.waitForTimeout(500);
  await mkdir(outputDirectory, { recursive: true });
  await page.screenshot({ path: `${outputDirectory}/${baseline ? 'before' : 'after'}.png` });
  if (errors.length) throw new Error(errors.join('\n'));
  if (!baseline || measureBaseline) {
    await page.goto(origin + '/public/game/?debug=1');
    await page.locator('#debugDisplay').filter({ hasText: 'FPS' }).waitFor({ state: 'attached' });
    await page.locator('#start').click();
    const initialZoom = await page.evaluate(() => window.loadedRenderBench.cameraZoom());
    await page.locator('#field').hover();
    await page.mouse.wheel(0, -100);
    await page.waitForFunction((zoom) => window.loadedRenderBench.cameraZoom() > zoom, initialZoom);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction((zoom) => Math.abs(window.loadedRenderBench.cameraZoom() - zoom) < 1e-6, initialZoom);
    await page.setViewportSize({ width: 900, height: 420 });
    await page.waitForTimeout(100);
    if (errors.length) throw new Error(errors.join('\n'));
    // Isolate simulation/preparation from the game's independent animation loop.
    await page.setViewportSize({ width: 844, height: 390 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    async function measurePass(scenarioName, forceGc) {
      if (scenarioName === 'loadedScenario' || scenarioName === 'hordeFullDraw') {
        await page.goto(origin + '/public/game/?render-bench');
        await page.waitForFunction(() => Boolean(window.loadedRenderBench), undefined, { polling: 100 });
        await page.evaluate(() => document.fonts.ready);
      } else {
        await page.goto(origin + '/render-bench');
      }
      return page.evaluate(async ({ scenarioName, forceGc }) => {
        if (typeof window.gc !== 'function' || !Number.isFinite(performance.memory?.usedJSHeapSize)) {
          throw new Error('Render benchmark: GC or heap measurement unavailable');
        }
        const { CendreSim: sim } = await import('/public/game/sim.js');
        const scenarios = await import('/scripts/render-scenario.mjs');
        const { createRenderCache, prepareDrawList } = await import('/public/game/render-cache.js');
        const state = scenarios[scenarioName === 'hordeFullDraw' ? 'hordeScenario' : scenarioName](sim);
        const startingUnits = state.units.length;
        const fullDraw = scenarioName === 'loadedScenario' || scenarioName === 'hordeFullDraw';
        if (fullDraw) await window.loadedRenderBench.setup(state);
        const cache = createRenderCache(() => document.createElement('canvas'));
        const fog = document.createElement('canvas');
        fog.width = sim.COLS;
        fog.height = sim.ROWS;
        const context = fog.getContext('2d');
        const { cookSprites } = await import('/public/game/cooks.js');
        const { ratSprites } = await import('/public/game/rats.js');
        await Promise.all([...Object.values(cookSprites), ...Object.values(ratSprites)].map((image) => image.decode()));
        const terrain = new Image();
        const { loadSkirmishTerrain } = await import('/public/game/terrain.js');
        await loadSkirmishTerrain(sim, terrain);
        const startingHealth = state.units.reduce((sum, unit) => sum + unit.hp, 0);
        const samples = [];
        const { summarizeFrames } = await import('/scripts/render-bench-instrumentation.mjs');
        const dt = 1 / 60;
        let lastUI = 0;
        let minUnits = startingUnits;
        for (let frame = 0; frame < 1200; frame++) {
          await new Promise(requestAnimationFrame);
          const measured = frame >= 600;
          if (measured && forceGc) {
            window.gc();
          }
          const heapBefore = measured ? performance.memory.usedJSHeapSize : 0;
          const started = performance.now();
          // The benchmark advances exactly one fixed simulation step per frame.
          sim.tick(state, dt);
          const tickEnd = performance.now();
          let uiMs = 0;
          lastUI += dt;
          if (fullDraw && lastUI > 0.15) {
            const uiStart = performance.now();
            window.loadedRenderBench.updateUI();
            uiMs = performance.now() - uiStart;
            lastUI = 0;
          }
          const prepareStart = performance.now();
          const units = prepareDrawList(state, 0, sim.canSee);
          const listMs = performance.now() - prepareStart;
          cache.terrain(terrain, 844, 390, 422 - sim.W / 2, 195 - sim.H / 2, 1, sim.W, sim.H);
          cache.updateFog(context, state.visible[0], state.explored[0], sim.COLS);
          for (const unit of units) {
            const size = unit.type === 'archer' ? 52 : 46;
            cache.sprite((unit.team ? ratSprites : cookSprites)[unit.type], unit.type, unit.team, 1, size, size * 1.125);
          }
          const drawMeasurement = fullDraw ? window.loadedRenderBench.draw() : null;
          const totalMs = performance.now() - started;
          if (measured) {
            const heapAfter = performance.memory.usedJSHeapSize;
            const tickMs = tickEnd - started;
            // Full passes prepare both the cache probe list and the game's own list.
            const prepareMs = listMs + (drawMeasurement?.prepareMs ?? 0);
            const drawMs = drawMeasurement?.drawMs ?? 0;
            samples.push({
              frame,
              heapBefore,
              heapAfter,
              ticks: 1,
              totalMs,
              tickMs,
              prepareMs,
              drawMs,
              layers: drawMeasurement?.layers,
              uiMs,
              restMs: totalMs - tickMs - prepareMs - drawMs - uiMs,
            });
          }
          minUnits = Math.min(minUnits, units.length);
        }
        const summary = summarizeFrames(samples);
        return {
          ...summary,
          meanMs: summary.framesMean.totalMs,
          drawMs: fullDraw ? summary.framesMean.drawMs : undefined,
          layers: summary.framesMean.layers,
          startingUnits,
          damageDealt: startingHealth - state.units.reduce((sum, unit) => sum + unit.hp, 0),
          frames: samples.length,
          cpuThrottling: 4,
          viewport: '844x390',
          units: state.units.length,
          minVisibleUnits: minUnits,
          chrome: navigator.userAgent,
        };
      }, { scenarioName, forceGc });
    }

    for (const scenarioName of requestedScenario ? [requestedScenario] : scenarios) {
      const result = await measurePass(scenarioName, false);
      const forced = await measurePass(scenarioName, true);
      result.p95WithForcedGc = forced.p95Ms;
      const { framesMean, slowFramesMean, slowFrames, ...metrics } = result;
      console.log(scenarioName, JSON.stringify(metrics, null, 2));
      const table = {};
      function addRow(label, mean, slowMean) {
        table[label] = {
          'Toutes les images': mean.toFixed(3),
          '5 % lentes': slowMean.toFixed(3),
        };
      }
      for (const key of Object.keys(framesMean)) {
        if (key === 'layers') {
          for (const layer of Object.keys(framesMean.layers)) {
            addRow('drawMs / ' + layer, framesMean.layers[layer], slowFramesMean.layers[layer]);
          }
        } else {
          addRow(key, framesMean[key], slowFramesMean[key]);
        }
      }
      console.table(table);
      console.table([{
        'Tas (Ko/image)': result.heapAllocatedPerFrameKB,
        'Images avec baisse': result.gcFrames,
        'Avec baisse (ms)': result.gcFramesMeanMs,
        'Sans baisse (ms)': result.nonGcFramesMeanMs,
        'p95 (ms)': result.p95Ms,
        'p95 GC forcé (ms)': result.p95WithForcedGc,
      }]);
      const loaded = scenarioName === 'loadedScenario';
      const horde = scenarioName === 'hordeScenario' || scenarioName === 'hordeFullDraw';
      if (result.layers) {
        validateDrawMetrics(result);
      }
      const filename = scenarioName === 'hordeFullDraw' ? 'benchmark-horde-full.json' : loaded ? 'benchmark-loaded.json' : horde ? 'benchmark-horde.json' : 'benchmark.json';
      await writeFile(`${outputDirectory}/${filename}`, JSON.stringify(result, null, 2) + '\n');
      const expectedUnits = loaded ? 93 : horde ? 91 : 60;
      let regression = false;
      if (process.env.BENCH_COMPARE) {
        const reference = JSON.parse(await readFile(`${process.env.BENCH_COMPARE}/${filename}`, 'utf8'));
        const comparison = {
          meanRatio: result.meanMs / reference.meanMs,
          p95Ratio: result.p95Ms / reference.p95Ms,
        };
        await writeFile(`${outputDirectory}/comparison-${filename}`, JSON.stringify(comparison, null, 2) + '\n');
        console.log('Comparison', comparison);
        regression = comparison.meanRatio > 1.1 || comparison.p95Ratio > 1.1;
      }
      const absoluteBudgetExceeded = !measureBaseline && !mapBaseline && !process.env.BENCH_COMPARE &&
        (result.p95Ms >= 4 || result.maxMs >= 8);
      if (result.startingUnits !== expectedUnits || result.units !== expectedUnits ||
          result.minVisibleUnits !== expectedUnits || result.damageDealt <= 0 ||
          absoluteBudgetExceeded || regression) {
        process.exitCode = 1;
      }
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
