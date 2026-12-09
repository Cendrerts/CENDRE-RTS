import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = 'docs/issue-400';
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};
const fixture = `
window.prepareHud = () => {
  const base = state.bases[player];
  for (const [index, type] of ['knight', 'knight', 'archer'].entries()) {
    Sim.spawn(state, type, player, { x: base.x + 245 + 65 * index, y: base.y + 85 });
  }
  const mine = state.mines[2];
  Object.assign(mine, { owner: player, depot: true, site: { x: mine.x, y: mine.y, hp: 400 } });
  const units = state.units.filter((unit) => unit.team === player);
  const army = armyUnits(units, player);
  selected = new Set(army.map(({ id }) => id));
  revealDeckSelection(true);
  state.explored[player].fill(1);
  Sim.visibility(state);
  zoom = 1.55;
  centerCamera({ x: base.x + 180, y: base.y + 100 });
  updateUI();
  return { all: units.map(({ id }) => id), army: [...selected] };
};
window.inspectHud = () => ({
  selected: [...selected],
  groups: state.controlGroups,
  camera: [cameraX, cameraY],
  context: panelContext,
});
window.clearHudSelection = () => {
  selected.clear();
  panelContext = {};
  updateUI();
};
window.prepareHudCapture = (all, army) => {
  state.controlGroups = [all, army, [], [army[0]], [], army];
  revealDeckSelection(true);
  deckActivity.press(performance.now());
  notify('');
  updateUI();
};
window.clearHudToast = () => notify('');
`;
const root = resolve('public');
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
  const path = resolve(root, '.' + pathname);
  try {
    assert(path.startsWith(root + '/'));
    let content = await readFile(path);
    if (pathname === '/game/game.js') {
      content = content.toString().replace('if (!net) {\n      soloAI?.update(state);',
        'if (!net && !window.inspectHud) {\n      soloAI?.update(state);') + fixture;
    }
    response.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
    response.end(content);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));
  const session = await page.context().newCDPSession(page);
  const bySelector = (selector) => page.locator(selector);
  const tap = (selector) => bySelector(selector).tap();
  async function hold(selector) {
    const rect = await bySelector(selector).boundingBox();
    assert(rect, selector);
    const touchPoints = [{ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }];
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    await new Promise((ready) => setTimeout(ready, 520));
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  async function checkLayout(folded) {
    const selectors = ['#controlGroups > button', '#armySelect', '#selectionToggle'];
    if (!folded) selectors.push('#idleWorkerShortcut');
    const controls = await bySelector(selectors.join(', ')).evaluateAll((buttons) => buttons.map((button) => {
      const { x, y, width, height } = button.getBoundingClientRect();
      const center = document.elementFromPoint(x + width / 2, y + height / 2);
      return { x, y, width, height, hit: button.contains(center) };
    }));
    assert.equal(controls.length, folded ? 8 : 9);
    const groups = await bySelector('#controlGroups').boundingBox();
    const pause = await bySelector('#pause').boundingBox();
    assert(groups.y >= pause.y + pause.height);
    assert.equal(groups.x + groups.width, pause.x + pause.width);
    const rectangle = await bySelector('#selectionToggle').boundingBox();
    const minimap = await bySelector('#minimap').boundingBox();
    assert(rectangle.y + rectangle.height <= minimap.y);
    const obstacles = await Promise.all(['header .stats', '#pause'].map((selector) => bySelector(selector).boundingBox()));
    for (const [index, rect] of controls.entries()) {
      assert(rect.width >= 44 && rect.height >= 44 && rect.hit, JSON.stringify(rect));
      assert(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 844 && rect.y + rect.height <= 390);
      for (const other of [...controls.slice(index + 1), ...obstacles]) {
        assert(rect.x >= other.x + other.width || other.x >= rect.x + rect.width ||
          rect.y >= other.y + other.height || other.y >= rect.y + rect.height, 'Chevauchement de deux touches');
      }
    }
    assert.deepEqual(await bySelector('#commandGlobals > button').evaluateAll((buttons) => buttons.map(({ id }) => id)),
      folded ? ['idleWorkerShortcut'] : ['armySelect', 'idleWorkerShortcut']);
    assert.equal(await bySelector('#combatGroups > button').count(), folded ? 1 : 0);
    assert.equal(await bySelector('#combatGroups #controlGroups, #commandGlobals #controlGroups').count(), 0);
  }
  const probe = () => page.evaluate(() => window.inspectHud());
  await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
  await page.waitForFunction(() => Boolean(window.prepareHud));
  await tap('#start');
  await bySelector('#tacticalDeck').waitFor({ state: 'visible' });
  const { all, army } = await page.evaluate(() => window.prepareHud());
  assert.equal(await page.getByRole('button', { name: /^(Outils|Héros)$/, includeHidden: true }).count(), 0);
  assert.equal(await bySelector('#heroShortcut').count(), 0);
  await checkLayout(false);

  await tap('#selectionToggle[aria-label="Rectangle"]');
  assert.equal(await bySelector('#selectionToggle').getAttribute('aria-pressed'), 'true');
  await tap('#selectionToggle');
  assert.equal(await bySelector('#selectionToggle').getAttribute('aria-pressed'), 'false');
  await tap('#pause');
  assert.equal(await bySelector('#pauseActions #fullscreen').isVisible(), true);
  await tap('#pauseActions #fullscreen');
  await page.waitForFunction(() => Boolean(document.fullscreenElement));
  await page.evaluate(() => document.exitFullscreen());
  await tap('#resumeGame');
  const minimap = await bySelector('#minimap').boundingBox();
  for (const selector of ['#baseShortcut', '[data-depot="3"]']) {
    const shortcut = await bySelector('#mapShortcuts ' + selector).boundingBox();
    assert(shortcut.y >= minimap.y + minimap.height);
  }
  await tap('#mapShortcuts #baseShortcut');
  assert.match((await probe()).context.baseId, /^main_/);
  const baseCamera = (await probe()).camera;
  await tap('#mapShortcuts [data-depot="3"]');
  assert.notDeepEqual((await probe()).camera, baseCamera);
  await hold('#armySelect');
  assert.deepEqual((await probe()).selected, all);
  await tap('#armySelect');
  assert.deepEqual((await probe()).selected, army);

  for (let index = 0; index < 6; index++) {
    const button = `#controlGroups > button:nth-child(${index + 1})`;
    await hold(button);
    assert.deepEqual((await probe()).groups[index], army);
    await page.evaluate(() => window.clearHudSelection());
    await tap(button);
    assert.deepEqual((await probe()).selected, army);
  }
  const sixth = '#controlGroups > button:nth-child(6)';
  await tap('#mapShortcuts [data-depot="3"]');
  const depotCamera = (await probe()).camera;
  const rect = await bySelector(sixth).boundingBox();
  for (let tapIndex = 0; tapIndex < 2; tapIndex++) {
    await page.touchscreen.tap(rect.x + rect.width / 2, rect.y + rect.height / 2);
  }
  assert.notDeepEqual((await probe()).camera, depotCamera);

  // Montrer des groupes de tailles différentes, dont des groupes vides.
  await page.evaluate(({ all, army }) => window.prepareHudCapture(all, army), { all, army });
  await page.waitForFunction(() => document.querySelector('#controlGroups .assigned') === null);
  await page.locator('#armySelect').waitFor({ state: 'visible' });
  await checkLayout(false);
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: output + '/panneau-deplie.png' });

  await tap('#deckHandle');
  await page.waitForFunction(() => {
    const deck = document.querySelector('#tacticalDeck');
    return deck.hasAttribute('data-folded')
      && deck.getBoundingClientRect().top >= document.querySelector('#armySelect').getBoundingClientRect().bottom;
  });
  await checkLayout(true);
  await page.evaluate(() => window.clearHudToast());
  await page.screenshot({ path: output + '/combat-replie.png' });
  await hold('#armySelect');
  assert.deepEqual((await probe()).selected, all);
  assert.deepEqual(errors, []);
  console.log('HUD #400 vérifié en 844 × 390 tactile.');
} finally {
  await browser?.close();
  server.close();
}
