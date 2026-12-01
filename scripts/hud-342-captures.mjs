// PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/hud-342-captures.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { command as matchCommand } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = 'artifacts/issue-342';
const fixture = `
window.hudFixture = (mode, team = 0) => {
  net = null;
  realtime = null;
  player = team;
  state = Sim.create();
  state.rubies[player] = 900;
  state.explored[player].fill(1);
  selected.clear();
  panelContext = {};
  buildGhost = null;
  submenu = null;
  attackMoveArmed = false;
  patrolArmed = false;
  rallyArmed = null;
  selectionScope = '';
  const base = state.bases[player];
  const worker = state.units.find((unit) => unit.team === player);
  if (mode === 'base' || mode === 'rich' || mode === 'poor') {
    panelContext = { baseId: 'main_' + player };
    if (mode === 'poor') state.rubies[player] = 0;
    if (mode === 'rich') {
      base.niveau = 3;
      Object.assign(state.ingredients[player], { viande: 200, epices: 130, conserves: 100 });
    }
  }
  if (mode === 'worker' || mode === 'safe') selected.add(worker.id);
  if (mode === 'safe') {
    state.controlGroups = Array.from({ length: 4 }, () => [worker.id]);
    state.watchtowers[0].owner = player;
    state.damageEvents = [{ team: player, time: state.time, x: base.x, y: base.y }];
  }
  if (mode === 'army' || mode === 'hero') {
    if (mode === 'hero' && player === 0) state.ingredients[player].viande = 80;
    Sim.spawn(state, 'knight', player, { x: base.x + 70, y: base.y + 72 });
    Sim.spawn(state, 'archer', player, { x: base.x + 110, y: base.y + 85 });
    if (mode === 'hero') {
      Sim.spawn(state, 'hero', player, { x: base.x + 50, y: base.y + 60 });
      const hero = state.units.at(-1);
      state.corpses = [{ id: 700, x: hero.x, y: hero.y, team: 1 - team, type: 'knight', expiresAt: 60 }];
    }
    selected = new Set(state.units.filter((unit) => unit.team === player && unit.type !== 'commis')
      .map((unit) => unit.id));
  }
  if (mode === 'specialized') {
    const slot = state.slots[player][0];
    Sim.construct(state, player, Sim.BUILDINGS[player][0].id, slot.baseId, slot.id);
    state.time = slot.batiment.readyAt;
    panelContext = { producerId: slot.id };
  }
  if (mode === 'depot') {
    Object.assign(worker, { x: state.mines[2].x, y: state.mines[2].y });
    selected.add(worker.id);
  }
  paused = false;
  $('#toast').textContent = '';
  zoom = 1.65;
  cameraX = base.x + (player ? -65 : 65);
  cameraY = base.y + (player ? -45 : 45);
  layout();
  updateUI();
};
window.hudDuel = () => {
  net = { begun: true, team: player };
  motion = new RealtimeMotion();
  const sent = [];
  realtime = { command(order) { sent.push(structuredClone(order)); return true; } };
  window.hudSent = sent;
};
window.hudDuelOrders = () => window.hudSent || [];
window.hudRefresh = () => updateUI();
window.hudTerrain = () => terrainReady;
window.hudDestination = () => {
  for (let y = 90; y < 205; y += 20) {
    for (let x = Math.floor(innerWidth / 3); x < innerWidth * 0.75; x += 25) {
      if (document.elementFromPoint(x, y) !== canvas) continue;
      const worldPoint = world({ clientX: x, clientY: y });
      if (worldPoint.x < 25 || worldPoint.x > W - 25 || worldPoint.y < 25 || worldPoint.y > H - 25) continue;
      if (resolveTap(state, player, selected, worldPoint, scale).kind === 'move') return { x, y };
    }
  }
  throw new Error('Aucun terrain disponible pour le test.');
};
window.hudProbe = () => ({
  queue: state.queues[player].map(({ type, producerId }) => ({ type, producerId })),
  level: state.bases[player].readyAt,
  rally: state.bases[player].rally,
  slots: state.slots[player].map((slot) => ({ x: slot.x * scale + ox, y: slot.y * scale + oy, occupied: slot.occupe })),
  dishes: Object.fromEntries(['ragout', 'roti', 'banquet', 'festin', 'bouillon', 'peste']
    .map((dish) => [dish, { readyAt: state[dish].readyAt, at: state[dish].at }])),
  feast: state.kingFeastReadyAt,
  kitchen: state.fieldKitchens[player],
  mine: state.mines[2].depot,
  selection: state.units.filter((unit) => selected.has(unit.id)).map((unit) => ({
    id: unit.id, hold: unit.hold, patrol: unit.patrol, scavengeDisabled: unit.scavengeDisabled,
    retreat: unit.retreat, queued: unit.orderQueue?.length ?? 0,
  })),
});
window.hudSelect = (context) => {
  selected.clear();
  panelContext = context;
  updateUI();
};
`;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    const path = resolve('public', '.' + pathname);
    let source = await readFile(path);
    if (pathname === '/game/game.js') {
      source = source.toString()
        .replace('Math.min((t - last) / 1000, 0.05)', '0')
        .replace('if (!net) {\n      soloAI.update(state);', 'if (!net && dt > 0) {\n      soloAI.update(state);') + fixture;
    }
    response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
    response.end(source);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/game/`;
const measurements = {};
const results = [];
let browser;

async function run(engine, name, options) {
  browser = await engine.launch(options);
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const browserPage = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    browserPage.setDefaultTimeout(6000);
    const errors = [];
    browserPage.on('pageerror', (error) => {
      errors.push(error.message);
      console.error(name, error);
    });
    await browserPage.goto(url);
    await browserPage.waitForFunction(() => typeof window.hudFixture === 'function', undefined, {
      polling: 100,
      timeout: 30000,
    });
    await browserPage.locator('#start').tap();
    await browserPage.evaluate(() => window.hudTerrain());
    const prefix = `${width}x${height}`;
    const title = browserPage.locator('#contextTitle');
    const button = (label) => browserPage.locator('#contextGrid').getByRole('button', { name: label, exact: true });
    const go = async (name) => {
      for (let attempt = 0; attempt < 12; attempt++) {
        if (await title.textContent() === name) return;
        await browserPage.locator('#contextNext').tap();
      }
      assert.fail('Page inaccessible · ' + name);
    };
    const setup = async (mode, team) => {
      await browserPage.evaluate(([mode, team]) => window.hudFixture(mode, team), [mode, team]);
      if (name === 'Chromium') {
        await browserPage.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      }
    };
    const probe = () => browserPage.evaluate(() => window.hudProbe());
    const screenshot = async (state, safe = false) => {
      const rects = await browserPage.evaluate(() => {
        const rect = (el) => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return { x, y, width, height };
        };
        const visible = (el) => el.getClientRects().length > 0;
        const boxes = [...document.querySelectorAll('header .stats,#pause,#minimap,#mapHUD button,#contextIdentity,#contextPanel,#actionCard,#toast')].filter(visible);
        const cells = [...document.querySelectorAll('#contextGrid button')].filter(visible);
        const coverage = boxes.reduce((area, el) => {
          const { width, height } = rect(el);
          return area + width * height;
        }, 0);
        const gaps = [];
        const intersections = [];
        for (const [index, box] of boxes.entries()) {
          const a = rect(box);
          for (const other of boxes.slice(index + 1)) {
            const b = rect(other);
            if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
              intersections.push([box.id || box.textContent, other.id || other.textContent]);
            }
          }
        }
        for (const [index, cell] of cells.entries()) {
          const a = rect(cell);
          const b = cells[index + 1] && rect(cells[index + 1]);
          if (b && b.y === a.y) gaps.push(b.x - a.x - a.width);
          if (index === 0 && cells[4]) gaps.push(rect(cells[4]).y - a.y - a.height);
        }
        return { coverage: coverage / (innerWidth * innerHeight), intersections, gaps, cells: cells.map(rect),
          targets: [...cells, ...boxes.filter((box) => box.tagName === 'BUTTON')].map(rect),
          identity: rect(document.querySelector('#contextIdentity')).height,
          minimap: rect(document.querySelector('#minimap')).height,
          typography: [...new Set([...boxes, ...cells, ...document.querySelectorAll('#contextGrid small, #contextTitle, .health-text')].filter(visible)
            .map((element) => parseFloat(getComputedStyle(element).fontSize)))],
          overflow: cells.filter((cell) => cell.scrollWidth > cell.clientWidth || cell.scrollHeight > cell.clientHeight).map((cell) => cell.textContent),
          boxes: boxes.map((box) => ({ key: box.id || box.className, ...rect(box) })) };
      });
      const key = `${name}/${prefix}-${state}`;
      measurements[key] = rects;
      assert.ok(rects.coverage <= 0.35, key);
      assert.deepEqual(rects.intersections, [], key);
      assert.deepEqual(rects.overflow, [], key);
      assert.ok(rects.cells.length <= 8, key);
      assert.ok(new Set(rects.cells.map(({ y }) => y)).size <= 2, key);
      assert.ok(new Set(rects.cells.map(({ x }) => x)).size <= 4, key);
      assert.ok(rects.typography.every((size) => size >= 12) && rects.typography.length <= 3, key);
      assert.ok(rects.gaps.every((gap) => gap >= 8), key);
      assert.ok(rects.cells.every((cell) => cell.width === cell.height), key);
      assert.ok(rects.targets.every((cell) => cell.width >= 44 && cell.height >= 44), key);
      assert.ok(rects.identity <= 0.18 * height && rects.minimap <= 0.22 * height, key);
      assert.ok(rects.boxes.every((box) => box.x >= (safe ? 28 : 0) && box.y >= (safe ? 12 : 0) &&
        box.x + box.width <= width - (safe ? 28 : 0) && box.y + box.height <= height - (safe ? 20 : 0)), key);
      if (name === 'Chromium') await browserPage.screenshot({ path: `${output}/${prefix}-${state}.png` });
    };
    await setup('empty');
    assert.equal(await browserPage.locator('#contextIdentity').isVisible(), false);
    await screenshot('vide');
    await setup('base');
    assert.equal(await title.textContent(), 'Unités');
    await screenshot('batiment');
    await go('Plats');
    await screenshot('plats');
    await browserPage.locator('#contextPrevious').tap();
    assert.equal(await title.textContent(), 'Unités');
    await go('Améliorations');
    await screenshot('ameliorations');
    await go('Ordres');
    await screenshot('ordres');
    await setup('worker');
    await screenshot('ouvrier');
    await button('Construire').tap();
    await screenshot('construction');
    await setup('army');
    await screenshot('armee');

    await setup('poor');
    const recruit = browserPage.locator('#recruit-commis');
    const rect = await recruit.boundingBox();
    const touch = name === 'Chromium' ? await browserPage.context().newCDPSession(browserPage) : null;
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    } else {
      await browserPage.mouse.move(point.x, point.y);
      await browserPage.mouse.down();
    }
    await browserPage.evaluate(() => window.hudRefresh());
    await browserPage.locator('#actionCard').waitFor({ state: 'visible' });
    assert.equal(await recruit.getAttribute('aria-disabled'), 'true');
    const tip = await browserPage.locator('#actionCard').boundingBox();
    assert.ok(rect.y - tip.y - tip.height >= 8);
    await screenshot('appui-long');
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await browserPage.mouse.up();
    }
    await recruit.tap({ force: true });
    assert.equal((await probe()).queue.length, 0);
    await setup('base');
    if (touch) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x + 23, y: point.y }] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      assert.equal((await probe()).queue.length, 0);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await browserPage.locator('#actionCard').waitFor({ state: 'visible' });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      assert.equal((await probe()).queue.length, 0);
    }
    await recruit.tap();
    assert.equal((await probe()).queue.length, 1);
    await browserPage.locator('#recruitQuantity').tap();
    await recruit.tap();
    assert.equal((await probe()).queue.length, 6);
    await go('File');
    await browserPage.locator('#contextGrid button[id^="job-"]').first().tap();
    assert.equal((await probe()).queue.length, 5);
    await go('Améliorations');
    await browserPage.locator('#mainUpgradeAction').tap();
    assert.equal((await probe()).level, 45);
    await go('Ordres');
    await browserPage.locator('#rallyAction').tap();
    await browserPage.touchscreen.tap(width / 2, height / 2);
    assert.ok((await probe()).rally);

    await setup('worker');
    await button('Construire').tap();
    assert.equal(await browserPage.locator('#build-boucherie').getAttribute('aria-disabled'), 'true');
    await browserPage.locator('#build-garde_manger').tap();
    const firstSlot = (await probe()).slots[0];
    await browserPage.touchscreen.tap(firstSlot.x, firstSlot.y);
    await browserPage.locator('#contextGrid button').getByText('Confirmer', { exact: true }).tap();
    assert.ok((await probe()).slots[0].occupied);
    await browserPage.evaluate(() => window.hudSelect({ slotId: 'main_0_slot_1' }));
    await button('Annuler le chantier').tap();
    assert.equal((await probe()).slots[0].occupied, false);

    await setup('depot');
    await button('Construire').tap();
    await button('Dépôts').tap();
    const depotFirstPage = await browserPage.locator('#contextGrid button[id^="build-depot-"]').count();
    await browserPage.locator('#contextNext').tap();
    assert.ok(await browserPage.locator('#contextGrid button[id^="build-depot-"]').count() < depotFirstPage);
    await browserPage.locator('#contextNext').tap();
    await browserPage.locator('#build-depot-2').tap();
    assert.ok((await probe()).mine);

    await setup('specialized');
    assert.equal(await recruit.count(), 0);
    await browserPage.locator('#recruitQuantity').tap();
    await browserPage.locator('#recruit-knight').tap();
    await browserPage.locator('#recruit-knight').tap();
    assert.equal((await probe()).queue.length, 8);
    await go('File');
    assert.equal(await browserPage.locator('#contextGrid button').count(), 8);
    await browserPage.locator('#contextNext').tap();
    assert.equal(await browserPage.locator('#contextGrid button[id^="job-"]').count(), 2);
    await browserPage.locator('#contextGrid button[id^="job-"]').first().tap();
    assert.equal((await probe()).queue.length, 7);

    await setup('army', 1);
    await browserPage.locator('#scavengeAction').tap();
    assert.ok((await probe()).selection.every((unit) => unit.scavengeDisabled));
    await button('Tenir').tap();
    assert.ok((await probe()).selection.every((unit) => unit.hold));
    await button('Patrouille').tap();
    const ground = async () => {
      const { x, y } = await browserPage.evaluate(() => window.hudDestination());
      await browserPage.touchscreen.tap(x, y);
    };
    assert.equal(await button('Patrouille').getAttribute('aria-pressed'), 'true');
    await ground();
    assert.equal((await probe()).selection.filter((unit) => unit.patrol).length, 2);
    await button('Décrocher').tap();
    assert.ok((await probe()).selection.every((unit) => unit.retreat));
    await button('Attaquer').tap();
    await ground();
    await browserPage.locator('#queueOrders').tap();
    await ground();
    assert.ok((await probe()).selection.every((unit) => unit.queued > 0));
    await go('Groupes');
    await button('Groupe 1').tap();
    assert.equal(await browserPage.locator('#controlGroups button.empty:visible').count(), 0);
    await go('Filtres');
    await browserPage.locator('#contextGrid button').first().tap();
    assert.equal((await probe()).selection.length, 1);
    await setup('hero');
    await go('Capacités');
    await browserPage.locator('#fieldKitchenAction').tap();
    const kitchen = (await probe()).kitchen;
    assert.ok(kitchen);
    await browserPage.evaluate((id) => window.hudSelect({ fieldKitchenId: id }), kitchen.structureId);
    assert.equal(await title.textContent(), 'Plats');
    await browserPage.locator('#ragoutAction').tap();
    assert.equal((await probe()).dishes.ragout.at, 'campagne');

    await setup('hero', 1);
    await go('Capacités');
    await browserPage.locator('#kingFeastAction').tap();
    assert.ok((await probe()).feast > 0);
    await setup('army');
    await go('Retirer');
    await browserPage.locator('#contextGrid button').first().tap();
    assert.equal((await probe()).selection.length, 1);
    for (const team of [0, 1]) {
      await setup('rich', team);
      await browserPage.locator('#heroAction').tap();
      assert.deepEqual((await probe()).queue, [{ type: 'hero', producerId: 'main_' + team }]);
      assert.equal(await browserPage.locator('#heroAction').getAttribute('aria-disabled'), 'true');
      await go('Plats');
      for (const dish of team ? ['festin', 'bouillon', 'peste'] : ['ragout', 'roti', 'banquet']) {
        await browserPage.locator('#' + dish + 'Action').tap();
        assert.ok((await probe()).dishes[dish].readyAt > 0);
      }
    }
    await setup('base');
    await browserPage.evaluate(() => window.hudDuel());
    await browserPage.locator('#recruitQuantity').tap();
    await recruit.tap();
    assert.equal((await probe()).queue.length, 0);
    const sent = await browserPage.evaluate(() => window.hudDuelOrders());
    assert.equal(sent.length, 5);
    const authority = Sim.create();
    authority.rubies[0] = 900;
    for (const order of sent) {
      assert.deepEqual(order, { kind: 'recruit', type: 'commis', producerId: 'main_0' });
      matchCommand(authority, 0, order);
    }
    assert.equal(authority.queues[0].length, 5);
    await browserPage.addStyleTag({ content: ':root{--hud-left:28px;--hud-right:28px;--hud-top:12px;--hud-bottom:20px}' });
    await setup('safe');
    assert.equal(await browserPage.locator('#controlGroups button:not(#armySelect):visible').count(), 4);
    assert.equal(await browserPage.locator('#lastAttack').isVisible(), true);
    await screenshot('zones-sures', true);
    assert.deepEqual(errors, []);
    await browserPage.close();
    results.push(`${name} ${prefix} · géométrie et parcours OK`);
  }
  await browser.close();
  browser = null;
}

try {
  await run(chromium, 'Chromium', { executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  if (process.env.TEST_WEBKIT === '1') {
    await run(webkit, 'WebKit', {});
  }
} finally {
  if (browser) await browser.close();
  await writeFile(`${output}/mesures.json`, JSON.stringify({ results, measurements }, null, 2) + '\n');
  server.close();
}
