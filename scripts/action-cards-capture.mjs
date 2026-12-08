// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/action-cards-capture.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const publicDirectory = new URL('../public/', import.meta.url);
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    const file = new URL('.' + path, publicDirectory);
    if (!file.href.startsWith(publicDirectory.href)) throw new Error('Chemin hors de public/');
    let content = await readFile(file);
    if (path === '/game/game.js') {
      content = content.toString() + `
window.prepareActionCardsCapture = () => {
  state.bases[player].niveau = 3;
  Object.assign(state.ingredients[player], { viande: 100, epices: 60, conserves: 0 });
  state.rubies[player] = 1000;
  selected.clear();
  panelContext = { baseId: 'main_' + player };
  setDeckFolded(false);
  $('#toast').textContent = '';
  updateUI();
};
window.actionCardsCaptureState = () => ({
  rubies: state.rubies[player],
  viande: state.ingredients[player].viande,
  roti: state.roti.readyAt,
  banquet: state.banquet.readyAt,
});
window.prepareEntityCard = (mode, team = 0) => {
  player = team;
  state = Sim.create();
  state.rubies[player] = 1000;
  state.bases[player].niveau = 3;
  selected.clear();
  panelContext = {};
  buildGhost = null;
  state.visible[player].fill(1);
  const base = state.bases[player];
  if (mode === 'producer') {
    if (!Sim.construct(state, player, 'boucherie')) throw new Error('Boucherie de test indisponible.');
    const slot = state.slots[player].find(({ occupe }) => occupe);
    state.time = slot.batiment.readyAt;
    panelContext = { producerId: slot.id };
  } else if (mode === 'worker') {
    selected.add(state.units.find((unit) => unit.team === player).id);
  } else if (mode === 'base') {
    state.bases[player].niveau = 1;
    panelContext = { baseId: 'main_' + player };
  } else if (mode === 'pantry') {
    panelContext = { pantryTeam: player };
  } else {
    const unit = mode === 'neutral' ? state.monsters[0] : state.units.find((unit) => unit.team !== player);
    Object.assign(unit, { x: base.x + 180, y: base.y + 100 });
  }
  net = { begun: true, team: player };
  motion = new RealtimeMotion();
  window.entityCardCommands = [];
  realtime = { command(order) {
    window.entityCardCommands.push(structuredClone(order));
    return true;
  } };
  cameraX = base.x + (player ? -65 : 65);
  cameraY = base.y + (player ? -45 : 45);
  zoom = 1.65;
  $('#toast').textContent = '';
  setDeckFolded(false);
  layout();
  updateUI();
  if (mode === 'enemy' || mode === 'neutral') {
    const unit = mode === 'neutral' ? state.monsters[0] : state.units.find((unit) => unit.team !== player);
    return { x: unit.x * scale + ox, y: (unit.y - 10) * scale + oy };
  }
};
window.entityCardState = () => ({
  sent: window.entityCardCommands,
  placement: buildGhost?.option.id ?? null,
  queued: state.queues[player].length,
});
window.creditActionCardsCapture = (amount = 15) => {
  state.ingredients[player].conserves += amount;
  updateUI();
};
`;
    }
    const types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
    response.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
  await page.locator('#start').tap();
  await page.evaluate(() => window.prepareActionCardsCapture());
  await page.locator('#contextNext').tap();

  const device = await page.context().newCDPSession(page);
  async function touchStart(locator) {
    const box = await locator.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    return point;
  }
  async function touchEnd() {
    await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }

  const card = page.locator('#actionCard');
  const banquet = page.locator('#banquetAction');
  await touchStart(banquet);
  await card.waitFor({ state: 'visible' });
  assert.match(await card.textContent(), /Conserves insuffisantes/);
  await touchEnd();
  await card.waitFor({ state: 'hidden' });

  await page.evaluate(() => window.creditActionCardsCapture());
  await touchStart(banquet);
  await card.waitFor({ state: 'visible' });

  // Keep the first finger on the card and check that a second tap closes it.
  const firstPoint = await banquet.boundingBox();
  const firstFinger = { x: firstPoint.x + firstPoint.width / 2, y: firstPoint.y + firstPoint.height / 2, id: 0 };
  const secondFinger = { x: 650, y: 140, id: 1 };
  await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [firstFinger, secondFinger] });
  await card.waitFor({ state: 'hidden' });
  await touchEnd();

  await touchStart(banquet);
  await card.waitFor({ state: 'visible' });
  assert.match(await card.textContent(), /Grand Banquet.*30 Viande.*20 Épices.*15 Conserves.*30 s de cuisson.*Soigne entièrement/);
  await touchEnd();
  await card.waitFor({ state: 'hidden' });
  assert.equal((await page.evaluate(() => window.actionCardsCaptureState())).banquet, null);

  await page.clock.pauseAt(new Date(Date.now() + 100));
  const beforeDish = await page.evaluate(() => window.actionCardsCaptureState());
  await touchStart(page.locator('#rotiAction'));
  await touchEnd();
  const afterDish = await page.evaluate(() => window.actionCardsCaptureState());
  assert.notEqual(afterDish.roti, null);
  assert.equal(afterDish.viande, beforeDish.viande - 30);

  await mkdir('docs/issue-382', { recursive: true });
  const prepare = (mode, team = 0) => page.evaluate(([mode, team]) => window.prepareEntityCard(mode, team), [mode, team]);
  const readState = () => page.evaluate(() => window.entityCardState());

  async function checkHold(selector, content, filename, delay = 400) {
    const before = await readState();
    const point = await touchStart(page.locator(selector));
    await page.clock.runFor(delay - 1);
    assert.equal(await card.isVisible(), false);
    await page.clock.runFor(1);
    assert.equal(await card.isVisible(), true);
    assert.match(await card.textContent(), content);
    assert.deepEqual(await readState(), before);
    const bounds = await card.boundingBox();
    assert(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 844);
    assert(bounds.y + bounds.height <= Math.min(390, point.y - 8));
    const sizes = await card.locator('strong, p, li').evaluateAll((items) =>
      items.map((element) => parseFloat(getComputedStyle(element).fontSize)));
    assert(sizes.every((size) => size >= 11));
    if (filename) await page.screenshot({ path: join('docs/issue-382', filename) });
    await touchEnd();
    assert.equal(await card.isVisible(), false);
    assert.deepEqual(await readState(), before);
  }

  await prepare('producer');
  await checkHold('#recruit-archer', /Boucher-Tireur.*Tire sur les unités aériennes/, 'boucher-tireur-844x390.png');
  await checkHold('#contextIdentity .identity-art', /Boucherie.*Production.*Boucher-Tireur/);
  await checkHold('#contextIdentity .identity-details', /Boucherie/);
  await page.locator('#recruit-archer').tap();
  assert.deepEqual((await readState()).sent.map(({ kind, type }) => ({ kind, type })), [{ kind: 'recruit', type: 'archer' }]);

  await prepare('worker', 1);
  await checkHold('#contextIdentity [data-unit]', /Rat-Essuyeur/);
  await checkHold('#contextIdentity .identity-details', /Rat-Essuyeur/);
  await page.locator('#buildAction').tap();
  await checkHold('#build-atelier_ferraille', /Atelier de Ferraille.*Production.*Rat-Balance-Déchets/, 'atelier-ferraille-844x390.png');
  await page.locator('#build-atelier_ferraille').tap();
  assert.equal((await readState()).placement, 'atelier_ferraille');

  await prepare('base');
  await checkHold('#heroAction', /Grand Chef.*Cuisine de campagne/);
  await checkHold('#mainUpgradeAction', /Brasserie/, null, 450);
  await page.locator('#mainUpgradeAction').tap();
  assert.deepEqual((await readState()).sent, [{ kind: 'upgradeMain' }]);

  await prepare('pantry');
  await checkHold('#contextIdentity .identity-details', /Garde-manger.*Production.*Viande/);

  for (const [mode, name] of [['enemy', /Rat-Essuyeur/], ['neutral', /Sanglier des cendres|Lézard-Piment|Goinfre des Cendres/]]) {
    const { x, y } = await prepare(mode);
    await page.touchscreen.tap(x, y);
    await checkHold('#contextIdentity [data-unit]', name);
  }
  assert.deepEqual(errors, []);
  console.log('PASS : fiches tactiles à 844×390, appuis longs sans commande et taps de recrutement et de construction.');

} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
