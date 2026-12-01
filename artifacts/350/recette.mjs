import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = resolve(process.env.CENDRE_ARTIFACTS || 'artifacts/350');
const sources = resolve(process.env.CENDRE_PUBLIC || 'public');
await mkdir(output, { recursive: true });

const fixture = `
const recipeState = {};
window.recipe = {
  setup(mode) {
    net = null;
    realtime = null;
    player = 0;
    state = Sim.create();
    state.monsters = [];
    state.camps = [];
    state.explored[player].fill(1);
    state.rubies[player] = 500;
    const base = state.bases[player];
    const worker = state.units.find((unit) => unit.team === player);
    const site = mode === 'mine' ? state.mines[2] : state.slots[player][2];
    recipeState.worker = worker;
    recipeState.site = site;
    selected.clear();
    panelContext = {};
    buildGhost = null;
    submenu = null;
    selectionScope = '';
    paused = false;
    notify('');
    if (mode === 'batiment') panelContext = { baseId: 'main_0' };
    if (mode === 'ouvrier' || mode === 'mine') selected.add(worker.id);
    if (mode === 'armee') {
      for (const type of ['knight', 'archer', 'mage']) {
        Sim.spawn(state, type, player);
        selected.add(state.units.at(-1).id);
      }
    }
    zoom = mode === 'mine' ? 2.7 : 3.5;
    cameraX = mode === 'mine' ? (worker.x + site.x) / 2 : base.x + 50;
    cameraY = mode === 'mine' ? (worker.y + site.y) / 2 : base.y + 20;
    layout();
    updateUI();
  },
  point(target) {
    const { x, y } = recipeState[target];
    return { x: x * scale + ox, y: y * scale + oy };
  },
  probe() {
    const { worker, site } = recipeState;
    return {
      selection: [...selected], order: worker.buildOrder, rubies: state.rubies[player],
      path: worker.path, harvest: worker.harvest, target: worker.target,
      position: [worker.x, worker.y], time: state.time,
      readyAt: (site.batiment || (site.depot && site.site))?.readyAt,
      spent: state.resourceSpent?.[player]?.rubies,
    };
  },
  tick(seconds) {
    for (let i = 0; i < Math.round(seconds / 0.05); i++) Sim.tick(state, 0.05);
    updateUI();
  },
  lowerStock() { state.rubies[player] = 0; },
  ready() { return terrainReady; },
  wire() {
    net = { begun: true, team: player };
    motion = new RealtimeMotion();
    const commands = [];
    realtime = { command(order) { commands.push(structuredClone(order)); return true; } };
    window.recipeCommands = commands;
  },
};
`;

const insets = { left: 28, right: 28, top: 12, bottom: 20 };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const path = resolve(sources, '.' + url.pathname.replace(/\/$/, '/index.html'));
    if (!path.startsWith(sources + '/')) throw new Error('Chemin invalide');
    let source = await readFile(path);
    if (path.endsWith('.css')) {
      source = source.toString().replace(/env\(safe-area-inset-(left|right|top|bottom)\)/g,
        (_, side) => `${insets[side]}px`);
    }
    if (url.pathname === '/game/game.js') {
      source = source.toString()
        .replace('if (!net) {\n      soloAI.update(state);', 'if (!net && !window.recipe) {\n      soloAI.update(state);') + fixture;
    }
    response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
    response.end(source);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--no-sandbox'] });
const measurements = {};
try {
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => { errors.push(error.message); console.error(error); });
    page.on('response', (response) => { if (response.status() >= 400) console.error(response.status(), response.url()); });
    await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
    await page.waitForFunction(() => Boolean(window.recipe));
    await page.evaluate(() => window.recipe.ready());
    await page.locator('#start').tap();
    const button = (name) => page.getByRole('button', { name, exact: true });
    const setup = (mode) => page.evaluate((mode) => window.recipe.setup(mode), mode);
    const probe = () => page.evaluate(() => window.recipe.probe());
    const tick = (seconds) => page.evaluate((seconds) => window.recipe.tick(seconds), seconds);
    const frames = () => page.evaluate(() => new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done))));
    const tap = async (target) => {
      const point = await page.evaluate((target) => window.recipe.point(target), target);
      assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, point), 'field');
      await page.touchscreen.tap(point.x, point.y);
    };
    const capture = async (name) => {
      await frames();
      const result = await page.evaluate(() => {
        const bounds = (node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { id: node.id || node.getAttribute('aria-label') || node.textContent || node.className,
            x, y, width, height };
        };
        const visible = (node) => node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
        const select = (selector) => [...document.querySelectorAll(selector)].filter(visible);
        const boxes = select('header .stats,#pause,#mapHUD button,#minimap,#contextIdentity,#contextPanel,#toast,#cancelPlacement,#actionCard');
        const controls = select('#contextGrid button,#closeSelection,#mapHUD button,#pause,#cancelPlacement');
        const grid = select('#contextGrid button');
        const overlap = (a, b) => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
          Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
        const pairs = (items) => items.flatMap((item, i) => items.slice(i + 1).map((other) => [item, other]));
        const hud = boxes.map(bounds);
        const targets = controls.map(bounds);
        const gaps = pairs(grid.map(bounds)).flatMap(([a, b]) => {
          if (a.y === b.y) return [Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width)];
          if (a.x === b.x) return [Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height)];
          return [];
        });
        const canvas = document.querySelector('#field');
        return {
          canvas: bounds(canvas),
          bitmap: { width: canvas.width, height: canvas.height },
          viewport: { width: visualViewport.width, height: visualViewport.height },
          mapVisible: 1 - hud.reduce((sum, rect) => sum + rect.width * rect.height, 0) / (innerWidth * innerHeight),
          hud, targets, gaps,
          overlaps: pairs(hud).filter(([a, b]) => overlap(a, b)).map(([a, b]) => [a.id, b.id]),
          targetOverlaps: pairs(targets).filter(([a, b]) => overlap(a, b)).map(([a, b]) => [a.id, b.id]),
          overflow: controls.filter((node) => node.scrollWidth > node.clientWidth ||
            node.scrollHeight > node.clientHeight).map((node) => bounds(node).id),
          scroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
        };
      });
      const key = `${width}x${height}-${name}`;
      measurements[key] = result;
      assert.deepEqual(result.canvas, { id: 'field', x: 0, y: 0, width, height }, key);
      assert.deepEqual(result.scroll, [0, 0], key);
      assert.ok(result.mapVisible >= 0.65, `${key} carte ${result.mapVisible}`);
      assert.deepEqual(result.overlaps, [], key);
      assert.deepEqual(result.targetOverlaps, [], key);
      assert.deepEqual(result.overflow, [], key);
      assert.ok(result.targets.every(({ width, height }) => width >= 44 && height >= 44), key);
      const minimumGap = name === 'armee' ? Math.min(8, height / 4 - 88) : 8;
      assert.ok(result.gaps.every((gap) => gap >= minimumGap), key);
      assert.ok(result.hud.every((box) => box.x >= insets.left && box.y >= insets.top &&
        box.x + box.width <= width - insets.right && box.y + box.height <= height - insets.bottom), key);
      await page.screenshot({ path: resolve(output, `${key}.png`) });
    };

    for (const mode of ['vide', 'batiment', 'ouvrier', 'armee']) {
      await setup(mode);
      await capture(mode);
    }
    await setup('ouvrier');
    await button('Construire').tap();
    await capture('construire');
    const building = page.locator('#build-garde_manger');
    const rect = await building.boundingBox();
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }] });
    await page.locator('#actionCard').waitFor({ state: 'visible' });
    await capture('appui-long');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await button('Annuler').isVisible(), false);

    await building.tap();
    await capture('emplacement');
    assert.equal(await page.locator('#contextGrid button:visible').count(), 0);
    const before = await probe();
    await tap('worker');
    await page.touchscreen.tap(width / 2, 90);
    assert.deepEqual(await probe(), before);
    await button('Annuler').tap();
    assert.deepEqual(await probe(), before);
    await building.tap();
    await tap('site');
    const departure = await probe();
    assert(departure.order);
    assert.equal(departure.rubies, 500);
    assert.equal(departure.readyAt, undefined);
    assert.equal(await page.locator('#cancelPlacement').isVisible(), false);
    await tick(0.4);
    assert.notDeepEqual((await probe()).position, departure.position);
    assert.equal((await probe()).rubies, 500);
    await capture('en-route');
    await tick(3);
    const started = await probe();
    assert.equal(started.rubies, 400);
    assert.equal(started.spent, 100);
    assert(started.readyAt > started.time);
    await capture('chantier');

    await setup('ouvrier');
    await button('Construire').tap();
    await building.tap();
    await tap('site');
    await page.evaluate(() => window.recipe.lowerStock());
    await tick(3);
    assert.match(await page.locator('#toast').textContent(), /Construction annulée.*100 rubis nécessaires/);
    assert.equal((await probe()).spent, undefined);
    await capture('refus');

    await setup('ouvrier');
    await button('Construire').tap();
    await building.tap();
    await tap('site');
    await page.locator('#cancelBuildOrder').tap();
    await tick(3);
    assert.equal((await probe()).order, undefined);
    assert.equal((await probe()).readyAt, undefined);
    assert.equal((await probe()).rubies, 500);

    await setup('mine');
    await button('Construire').tap();
    await page.locator('#build-depot').tap();
    await capture('base-emplacement');
    await tap('site');
    assert.equal((await probe()).rubies, 500);
    assert((await probe()).order);
    await tick(10);
    assert.equal((await probe()).rubies, 380);
    assert((await probe()).readyAt > 10);
    await capture('base');

    await setup('ouvrier');
    await page.evaluate(() => window.recipe.wire());
    await button('Construire').tap();
    await building.tap();
    await tap('worker');
    await page.touchscreen.tap(width / 2, 90);
    await button('Annuler').tap();
    assert.deepEqual(await page.evaluate(() => window.recipeCommands), []);
    await building.tap();
    await tap('site');
    const sent = await page.evaluate(() => window.recipeCommands);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].kind, 'construct');
    assert.equal((await probe()).order, undefined);
    assert.equal((await probe()).rubies, 500);
    assert.deepEqual(errors, [], `${width}x${height}`);
    await page.close();
  }
} finally {
  await writeFile(resolve(output, 'mesures.json'), JSON.stringify({ insets, states: measurements }, null, 2) + '\n');
  await browser.close();
  server.close();
}
