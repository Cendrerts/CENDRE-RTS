// PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/hud-401-captures.mjs
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.HUD_CAPTURE_DIR || 'docs/issue-401';
const root = resolve('public');
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};
const fixture = `
window.terrain401 = terrainReady;
window.prepare401 = (mode, team = 0) => {
  player = team;
  state = Sim.create();
  soloAI = null;
  setupPortraits();
  selected = new Set();
  selectionScope = '';
  buildGhost = null;
  attackMoveArmed = false;
  patrolArmed = false;
  queueArmed = false;
  const base = state.bases[player];
  base.niveau = 3;
  state.rubies[player] = 999;
  for (const ingredient of Object.keys(state.ingredients[player])) state.ingredients[player][ingredient] = 99;
  state.explored[player].fill(1);
  const worker = state.units.find((unit) => unit.team === player);
  const origin = { x: base.x + (player ? -160 : 160), y: base.y + 85 };
  function add(type, count) {
    for (let index = 0; index < count; index++) {
      const offset = selected.size;
      Sim.spawn(state, type, player, { x: origin.x + offset % 5 * 56, y: origin.y + Math.floor(offset / 5) * 58 });
      const unit = state.units.at(-1);
      unit.hp = Math.ceil(unit.max * [1, 0.6, 0.34, 0.8][index % 4]);
      selected.add(unit.id);
    }
  }
  if (mode === 'mixed') {
    add('archer', 4);
    add('knight', 3);
  } else if (mode === 'mixedHero') {
    add('knight', 2);
    add('hero', 1);
  } else if (mode === 'crowd') {
    add('knight', 18);
  } else if (mode === 'military') {
    add('knight', 1);
  } else if (mode === 'hero') {
    add('hero', 1);
  } else if (mode === 'worker') {
    selected.add(worker.id);
  } else if (mode === 'tower') {
    base.niveau = 1;
    panelContext = { baseId: 'main_' + player };
  } else {
    const buildings = Sim.buildingsFor(state, player);
    const chosen = mode === 'research' ? buildings.filter(({ research }) => research)
      : mode === 'several' ? buildings.filter(({ unit }) => unit)
      : buildings.filter(({ unit }) => unit && (mode === 'production' || mode === 'sameBuildings' || mode === unit)).slice(0, 1);
    if (mode === 'sameBuildings') chosen.push(chosen[0]);
    const ids = chosen.map((building) => {
      if (!Sim.construct(state, player, building.id, 'main_' + player)) throw new Error(building.id);
      const slot = state.slots[player].filter(({ batiment }) => batiment?.type === building.id).at(-1);
      slot.batiment.readyAt = state.time;
      return slot.id;
    });
    if (mode === 'production') {
      Sim.recruit(state, chosen[0].unit, player, ids[0]);
    }
    if (mode === 'research') panelContext = { slotId: ids[0] };
    else if (mode !== 'sameBuildings') panelContext = { producerId: ids[0], producerIds: ids };
  }
  Sim.visibility(state);
  zoom = 1.38;
  centerCamera({ x: origin.x + 65, y: origin.y + 32 });
  if (mode === 'sameBuildings') {
    centerCamera(state.slots[player].find(({ occupe }) => occupe));
  }
  notify('');
  revealDeckSelection(true);
  deckActivity.press(performance.now());
  updateUI();
  return [...selected];
};
window.inspect401 = () => {
  const units = state.units.filter((unit) => selected.has(unit.id));
  const worker = state.units.find((unit) => unit.team === player && unit.type === 'commis');
  const mine = state.mines[player];
  const screen = ({ x, y }, lift = 0) => ({ x: x * scale + ox, y: (y - lift) * scale + oy });
  let ground;
  for (let x = 270; x < 825 && !ground; x += 25) {
    for (let y = 80; y < 305 && !ground; y += 25) {
      const point = { x: (x - ox) / scale, y: (y - oy) / scale };
      if (document.elementFromPoint(x, y) === canvas && isEmptyTap(state, player, point, scale)) ground = { x, y };
    }
  }
  return {
    selected: [...selected], context: panelContext,
    attackMoveArmed, patrolArmed, queueArmed,
    units: units.map(({ hold, patrol, attackDestination, scavengeDisabled }) => ({ hold, patrol, attackDestination, scavengeDisabled })),
    jobs: state.queues[player].map(({ type }) => type),
    researches: Object.keys(UPGRADES),
    rally: (panelContext.producerIds || [panelContext.baseId]).map((id) => Sim.rallyBuilding(state, player, id)?.rally),
    ground, friendly: screen(worker, 13), workerId: worker.id, mine: screen(mine, 9),
    buildings: state.slots[player].filter(({ occupe }) => occupe).map((slot) => screen(slot, 38)),
    fieldKitchen: state.fieldKitchens[player] && screen(state.fieldKitchens[player], 16),
  };
};
`;
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://local').pathname.replace(/\/$/, '/index.html');
    const path = resolve(root, '.' + pathname);
    assert(path.startsWith(root + '/'));
    let content = await readFile(path);
    if (pathname === '/game/game.js') {
      content = content.toString().replace('Math.min((t - last) / 1000, 0.05)', '0') + fixture;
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
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
  await page.waitForFunction(() => Boolean(window.prepare401));
  await page.evaluate(() => window.terrain401);
  const locator = (selector) => page.locator(selector);
  const tap = (selector) => locator(selector).tap();
  await tap('#start');
  await mkdir(output, { recursive: true });
  const prepare = (mode, team = 0) => page.evaluate(([mode, team]) => window.prepare401(mode, team), [mode, team]);
  const inspect = () => page.evaluate(() => window.inspect401());
  const tapField = async (point) => {
    assert(point, 'Cible sur la carte');
    const target = await page.evaluate(({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return { tag: element?.tagName, id: element?.id };
    }, point);
    assert.equal(target.tag, 'CANVAS', JSON.stringify({ point, target }));
    await page.touchscreen.tap(point.x, point.y);
  };
  const cells = () => locator('#contextGrid > *').evaluateAll((elements) => elements.map((element) => element.id || null));
  async function checkRow() {
    await page.waitForFunction(() => document.querySelector('#tacticalDeck').getBoundingClientRect().bottom === 390);
    const layout = await page.evaluate(() => {
      const box = (element) => element.getBoundingClientRect().toJSON();
      return {
        deck: box(document.querySelector('#tacticalDeck')),
        selectionCells: [...document.querySelectorAll('#contextIdentity > *, #queueStrip > *, #closeSelection:not([hidden])')].map(box),
        cells: [...document.querySelectorAll('#contextGrid > *, #commandGlobals > *, #selectionHUD, #deckHandle')]
          .map((element) => ({ ...box(element), hit: element.contains(document.elementFromPoint(
            element.offsetWidth / 2 + box(element).x, element.offsetHeight / 2 + box(element).y,
          )) })),
      };
    });
    assert(layout.deck.height <= 58.5);
    assert.equal(layout.cells.length, 8);
    for (const cell of layout.cells) {
      assert.equal(cell.top, layout.deck.top);
      assert.equal(cell.bottom, layout.deck.bottom);
      assert(cell.width >= 44 && cell.height >= 44 && cell.right <= 844 && cell.hit);
    }
    for (const cell of layout.selectionCells) {
      assert.equal(cell.top, layout.deck.top);
      assert.equal(cell.bottom, layout.deck.bottom);
    }
    return layout.cells.slice(-4).map(({ x, width }) => [x, width]);
  }
  async function capture(name) {
    await checkRow();
    await page.screenshot({ path: `${output}/${name}.png` });
  }
  await prepare('military');
  const slots = await checkRow();
  assert.deepEqual(await cells(), ['armyAttack', null, null, 'contextNext']);
  assert.equal(await locator('#addSelection, #rallyAction').count(), 0);
  await capture('militaire');
  await tap('#armyAttack');
  assert.equal((await inspect()).attackMoveArmed, true);
  await tapField((await inspect()).ground);
  assert((await inspect()).units[0].attackDestination);

  await tap('#contextNext');
  assert.deepEqual(await cells(), ['patrolAction', 'queueOrders', 'holdAction', 'stopAction']);
  assert.deepEqual(await checkRow(), slots);
  await capture('suite');
  await tap('#patrolAction');
  assert.equal((await inspect()).patrolArmed, true);
  assert.deepEqual(await cells(), ['armyAttack', null, null, 'contextNext']);
  await tapField((await inspect()).ground);
  assert((await inspect()).units[0].patrol);

  for (const order of ['queueOrders', 'holdAction', 'stopAction']) {
    await tap('#contextNext');
    await tap('#' + order);
    const result = await inspect();
    assert.equal(result.queueArmed, true);
    if (order === 'holdAction') assert.equal(result.units[0].hold, true);
    if (order === 'stopAction') assert.equal(Boolean(result.units[0].hold), false);
    assert.deepEqual(await cells(), ['armyAttack', null, null, 'contextNext']);
  }
  await tap('#contextNext');
  await tap('#contextIdentity [data-unit]');
  assert.deepEqual(await cells(), ['armyAttack', null, null, 'contextNext']);
  await tap('#contextNext');
  await locator('#armyAttack').waitFor({ timeout: 6500 });
  assert.equal(await locator('#tacticalDeck').getAttribute('data-folded'), null);

  const mixed = await prepare('mixed');
  const types = () => locator('#contextIdentity [data-subgroup]').count();
  const portraits = () => locator('#contextIdentity [data-unit]').count();
  assert.equal(await types(), 2);
  assert.equal(await portraits(), 0);
  assert.match(await locator('[data-subgroup="archer"]').innerText(), /×4/);
  assert.match(await locator('[data-subgroup="knight"]').innerText(), /×3/);
  await capture('deux-types');
  await tap('[data-subgroup="archer"]');
  assert.equal(await types(), 0);
  assert.equal(await portraits(), 4);
  assert.equal(await locator('#backToTypes').count(), 1);
  assert.deepEqual((await inspect()).selected, mixed);
  await capture('un-type');
  await tap('#backToTypes');
  assert.equal(await types(), 2);
  assert.deepEqual((await inspect()).selected, mixed);
  await tap('[data-subgroup="archer"]');
  await tap(`#contextIdentity [data-unit="${mixed[2]}"]`);
  assert.deepEqual((await inspect()).selected, [mixed[2]]);

  const crowd = await prepare('crowd');
  const strip = await locator('#selectionStrip').boundingBox();
  const session = await page.context().newCDPSession(page);
  const finger = { x: strip.x + strip.width - 30, y: strip.y + strip.height / 2 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger] });
  for (let distance = 20; distance < 185; distance += 20) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: finger.x - distance, y: finger.y }] });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => document.querySelector('#selectionStrip').scrollLeft > 0);
  assert.deepEqual((await inspect()).selected, crowd);
  assert.equal(await portraits(), crowd.length);
  assert.equal(await locator('#backToTypes').count(), 0);

  await prepare('mixedHero', 1);
  assert.deepEqual(await cells(), ['armyAttack', null, null, 'contextNext']);
  assert.equal(await locator('[data-subgroup="knight"]').getAttribute('aria-pressed'), 'false');
  await tap('[data-subgroup="hero"]');
  assert.deepEqual(await cells(), ['armyAttack', 'kingFeastAction', null, 'contextNext']);
  await tap('#contextNext');
  await tap('#scavengeAction');
  assert.deepEqual((await inspect()).units.map(({ scavengeDisabled }) => Boolean(scavengeDisabled)), [false, false, true]);

  await prepare('hero');
  assert.deepEqual(await cells(), ['armyAttack', 'fieldKitchenAction', null, 'contextNext']);
  await capture('heros');
  await tap('#fieldKitchenAction');
  const kitchen = (await inspect()).fieldKitchen;
  assert(kitchen, 'Cuisine de campagne posée');
  await tapField(kitchen);
  assert.deepEqual(await cells(), ['ragoutAction', 'rotiAction', 'banquetAction', null]);

  await prepare('worker');
  assert.deepEqual(await cells(), ['armyAttack', 'buildAction', null, 'contextNext']);
  await capture('ouvrier');
  await tap('#buildAction');
  assert.equal((await cells())[3], 'contextNext');
  assert.equal(await locator('#contextGrid [id^="build-"]').count(), 3);
  await tap('#contextNext');
  assert(await locator('#build-depot').isVisible());

  await prepare('production');
  assert.deepEqual(await cells(), ['recruit-knight', null, null, null]);
  await capture('batiment-production');
  await tapField((await inspect()).ground);
  assert(Number.isFinite((await inspect()).rally[0]?.x), JSON.stringify(await inspect()));
  await tap('#queueStrip [data-job]');
  assert.deepEqual((await inspect()).jobs, []);
  for (const team of [0, 1]) {
    for (const type of ['knight', 'archer', 'mage']) {
      await prepare(type, team);
      await tap('#recruit-' + type);
      assert.deepEqual((await inspect()).jobs, [type]);
    }
  }

  await prepare('several');
  await tapField((await inspect()).ground);
  const rally = (await inspect()).rally;
  assert.equal(rally.length, 3);
  assert(Number.isFinite(rally[0]?.x));
  assert(rally.every((point) => point?.x === rally[0].x && point?.y === rally[0].y));
  await prepare('sameBuildings');
  const [building] = (await inspect()).buildings;
  await tapField(building);
  assert.equal((await inspect()).context.producerIds.length, 1);
  await tapField(building);
  assert.equal((await inspect()).context.producerIds.length, 2);
  await tapField((await inspect()).ground);
  const commonRally = (await inspect()).rally;
  assert(Number.isFinite(commonRally[0]?.x));
  assert.deepEqual(commonRally[0], commonRally[1]);

  await prepare('research');
  assert.deepEqual(await cells(), (await inspect()).researches.map((id) => 'research-' + id));
  assert.deepEqual(await checkRow(), slots);

  await prepare('tower');
  assert.deepEqual(await cells(), ['recruit-commis', 'heroAction', 'mainUpgradeAction', 'dishesAction']);
  await capture('tour');
  let result = await inspect();
  await tapField(result.friendly);
  assert.deepEqual((await inspect()).rally, [{ unitId: result.workerId }]);
  await tapField(result.mine);
  assert.deepEqual((await inspect()).rally, [{ mineIndex: 0 }]);
  await tap('#recruit-commis');
  await tap('#heroAction');
  assert.deepEqual((await inspect()).jobs, ['commis', 'hero']);
  await tap('#dishesAction');
  assert.deepEqual(await cells(), ['ragoutAction', 'rotiAction', 'banquetAction', null]);
  await tap('#ragoutAction');
  assert.deepEqual(await cells(), ['recruit-commis', 'heroAction', 'mainUpgradeAction', 'dishesAction']);
  await tap('#mainUpgradeAction');
  await tap('#dishesAction');
  await tap('#baseShortcut');
  assert.deepEqual(await cells(), ['recruit-commis', 'heroAction', 'mainUpgradeAction', 'dishesAction']);
  assert.deepEqual(errors, []);
  console.log('HUD #401 vérifié dans Chromium tactile en 844 × 390.');
} finally {
  await browser?.close();
  server.close();
}
