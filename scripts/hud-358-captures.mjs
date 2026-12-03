// PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/hud-358-captures.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.HUD_CAPTURE_DIR || 'artifacts/358';
const combatOutput = process.env.HUD_CAPTURE_DIR || 'artifacts/364';
await mkdir(output, { recursive: true });
await mkdir(combatOutput, { recursive: true });

const fixture = `
window.hudTerrain = () => terrainReady;
window.hudFixture = (mode, team = 0) => {
  net = null;
  realtime = null;
  player = team;
  state = Sim.create();
  state.rubies[player] = 1200;
  state.explored[player].fill(1);
  selected = new Set();
  window.hudOrders = [];
  setupPortraits();
  fieldDoubleTap.reset();
  gestures.setSelectionMode(false);
  selectionToggle.setAttribute('aria-pressed', 'false');
  buildGhost = null;
  selectionScope = '';
  pendingCancellations.clear();
  rallyArmed = null;
  attackMoveArmed = false;
  patrolArmed = false;
  const base = state.bases[player];
  const origin = { x: base.x + (player ? -80 : 80), y: base.y + 70 };
  const worker = state.units.find((unit) => unit.team === player);
  Object.assign(worker, origin);
  if (mode === 'ouvrier') selected.add(worker.id);
  if (mode === 'heros') {
    Sim.spawn(state, 'hero', player, { x: origin.x + 240, y: origin.y + 100 });
    const hero = state.units.at(-1);
    hero.hp = hero.max * .6;
  }
  if (['armee', 'armee-avec-heros', 'mixte', 'masse'].includes(mode)) {
    const total = mode === 'masse' ? 60 : 3;
    for (let index = 0; index < total; index++) {
      const point = { x: origin.x + 120 + (index % 6) * 72, y: origin.y + Math.floor(index / 6) * 58 };
      Sim.spawn(state, ['knight', 'archer', 'knight'][index % 3], player, point);
      const unit = state.units.at(-1);
      unit.hp = unit.max * [1, .25, .55][index % 3];
      selected.add(unit.id);
    }
    if (mode === 'armee-avec-heros') {
      Sim.spawn(state, 'hero', player, { x: origin.x + 240, y: origin.y + 100 });
      selected.add(state.units.at(-1).id);
    }
    if (mode === 'mixte' || mode === 'masse') {
      for (const offset of [66, 136]) {
        Sim.spawn(state, 'commis', player, { x: origin.x, y: origin.y + offset });
      }
    }
  }
  if (['tour', 'file-5', 'amelioration'].includes(mode)) panelContext = { baseId: 'main_' + player };
  if (mode === 'file-5') {
    for (let index = 0; index < 5; index++) {
      if (!Sim.recruit(state, 'commis', player, 'main_' + player)) throw new Error('Recrutement fixture');
    }
    Sim.tick(state, 2.5);
  }
  if (mode === 'amelioration') {
    Sim.upgradeMain(state, player);
    Sim.tick(state, 2.5);
  }
  if (mode === 'production' || mode === 'deux-producteurs') {
    const building = Sim.buildingsFor(state, player)[0];
    const count = mode === 'production' ? 1 : 2;
    for (let index = 0; index < count; index++) {
      if (!Sim.construct(state, player, building.id, 'main_' + player)) throw new Error('Construction fixture');
      Sim.tick(state, building.constructionTime + 0.1);
    }
    const producers = Sim.producers(state, player, building.unit);
    const [first] = producers;
    panelContext = { producerId: first.id, producerIds: producers.map(({ id }) => id) };
    if (count > 1) Sim.recruit(state, building.unit, player, first.id);
  }
  if (mode === 'production-combat') {
    base.niveau = 2;
    const [first, second] = Sim.buildingsFor(state, player);
    const completed = [first, first, second];
    for (const building of completed) {
      if (!Sim.construct(state, player, building.id, 'main_' + player)) throw new Error('Construction fixture');
    }
    Sim.tick(state, second.constructionTime + 0.1);
    if (!Sim.construct(state, player, first.id, 'main_' + player)) throw new Error('Chantier fixture');
    const [loaded] = Sim.producers(state, player, first.unit);
    if (!Sim.recruit(state, first.unit, player, loaded.id)) throw new Error('File fixture');
  }
  paused = false;
  zoom = 1.55;
  cameraX = origin.x + 90;
  cameraY = origin.y + 70;
  layout();
  notify('');
  updateUI();
  return mode === 'heros' ? state.units.at(-1).id : null;
};
window.hudKillHero = () => {
  state.units.find((unit) => unit.team === player && unit.type === 'hero').hp = 0;
  Sim.tick(state, 0.05);
  updateUI();
};
window.hudHero = () => {
  const hero = state.units.find((unit) => unit.team === player && unit.type === 'hero');
  const template = document.createElement('template');
  template.innerHTML = portraitFor(hero.type);
  return { point: [hero.x, hero.y], art: template.innerHTML };
};
window.hudDuel = () => {
  net = { begun: true, team: player };
  motion = new RealtimeMotion();
  window.hudOrders = [];
  realtime = { command(order) { window.hudOrders.push(structuredClone(order)); return true; } };
};
window.hudProbe = () => ({
  selection: [...selected].sort((a, b) => a - b),
  workers: state.units.filter((unit) => unit.team === player && unit.type === 'commis').map(({ id }) => id),
  context: panelContext,
  camera: [cameraX, cameraY],
  follow: followedUnit,
  queue: state.queues[player],
  rubies: state.rubies[player],
  orders: window.hudOrders || [],
  adding: addingSelection,
});
window.hudWorkersBox = () => {
  const workers = state.units.filter((unit) => unit.team === player && unit.type === 'commis');
  const xx = workers.map(({ x }) => x * scale + ox);
  const yy = workers.map(({ y }) => y * scale + oy);
  return [[Math.min(...xx) - 14, Math.min(...yy) - 14], [Math.max(...xx) + 14, Math.max(...yy) + 14]];
};
window.hudPoint = (id) => {
  const unit = state.units.find((unit) => unit.id === id);
  return [unit.x * scale + ox, (unit.y - 10) * scale + oy];
};
window.hudMainPoint = () => {
  const base = state.bases[player];
  return [(base.x - 24) * scale + ox, (base.y - 32) * scale + oy];
};
window.hudProductionIds = () => state.slots[player].filter((slot) =>
  slot.occupe && !Sim.isUnderConstruction(state, slot)).map(({ id }) => id);
window.hudProducerPoint = (id) => {
  const slot = state.slots[player].find((candidate) => candidate.id === id);
  return [slot.x * scale + ox, (slot.y - 15) * scale + oy];
};
window.hudCombatObstacles = () => {
  state.time += 1;
  state.watchtowers[0].owner = player;
  state.damageEvents = [{
    team: player, time: state.time,
    x: cameraX + viewWidth / scale,
    y: cameraY + viewHeight * 0.3 / scale,
  }];
  updateAttackAlerts();
  updateUI();
};
window.hudClear = clearSelection;
window.hudEnableBox = () => selectionToggle.click();
window.hudRefresh = updateUI;
window.hudJoystick = (enabled) => {
  settings.joystick = enabled;
  $('#joystickEnabled').checked = enabled;
  updateUI();
};
window.hudBroke = () => {
  state.rubies[player] = 0;
  updateUI();
};
`;
const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
};
const root = resolve('public');
const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
  const path = resolve(root, '.' + pathname);
  try {
    if (!path.startsWith(root + '/')) throw new Error('Hors du répertoire public');
    let source = await readFile(path);
    if (pathname === '/game/game.js') {
      source = source.toString().replace('if (!net) {\n      soloAI.update(state);',
        'if (!net && !window.hudFrozen) {\n      soloAI.update(state);') + fixture;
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
const combatMeasurements = {};

async function capture(page, name, folded = false, screenshot = true, combat = false) {
  const key = `${page.viewportSize().width}x${page.viewportSize().height}-${name}`;
  const metrics = await page.evaluate((combat) => {
    const box = ({ x, y, width, height }) => ({ x, y, width, height });
    const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    const hudTargets = '#tacticalDeck button,#contextGrid #joystick,#mapHUD button,#minimap,#pause';
    const nodes = [...document.querySelectorAll(hudTargets + (combat ? ',.attack-alert' : ''))].filter(visible);
    const deck = document.querySelector('#tacticalDeck');
    const panel = box(deck.getBoundingClientRect());
    const transparentBand = deck.hasAttribute('data-folded')
      ? parseFloat(getComputedStyle(deck).getPropertyValue('--deck-fold-transparent')) : 0;
    const field = box(document.querySelector('#field').getBoundingClientRect());
    const targets = nodes.map((node) => ({
      name: node.getAttribute('aria-label') || node.id || node.textContent,
      ...box(node.getBoundingClientRect()),
      touchWidth: node.offsetWidth,
      touchHeight: node.offsetHeight,
    }));
    const overlap = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5;
    const overlaps = targets.flatMap((target, index) => targets.slice(index + 1)
      .filter((other) => overlap(target, other)).map((other) => [target.name, other.name]));
    const overflows = targets.filter(({ x, y, width, height }) =>
      x < 0 || y < 0 || x + width > field.width + 0.5 || y + height > field.height + 0.5);
    const text = [...document.querySelectorAll('#tacticalDeck *, #mapHUD button, #mapHUD button *, header .stats span')]
      .filter((node) => visible(node) && !(node instanceof SVGElement) && !node.closest('.hud-visually-hidden'))
      .flatMap((node) => [...node.childNodes]
        .filter((child) => child.nodeType === Node.TEXT_NODE && child.textContent.trim())
        .map((child) => {
          const range = document.createRange();
          range.selectNode(child);
          const rect = node.getBoundingClientRect();
          const textRect = range.getBoundingClientRect();
          const limit = node.closest('button')?.getBoundingClientRect() || rect;
          return { label: child.textContent.trim(), font: parseFloat(getComputedStyle(node).fontSize),
            fits: textRect.left >= limit.left - 1 && textRect.right <= limit.right + 1 &&
              textRect.top >= limit.top - 2 && textRect.bottom <= limit.bottom + 2 };
        }));
    return {
      panel, mapPercent: (panel.y + transparentBand) / field.height * 100,
      mapPercentAboveTargets: panel.y / field.height * 100, targets, overlaps, overflows, text,
    };
  }, combat);
  (combat ? combatMeasurements : measurements)[key] = metrics;
  assert.equal(metrics.panel.x, 0, key);
  assert.equal(metrics.panel.width, page.viewportSize().width, key);
  assert.ok(metrics.panel.height <= (folded ? 44 : Math.min(96, page.viewportSize().height / 4)) + 0.1, key);
  assert.ok(metrics.mapPercent >= (folded ? 88 : 65), key);
  if (combat && folded) assert.ok(metrics.mapPercentAboveTargets >= 85, key);
  assert.deepEqual(metrics.overlaps, [], key);
  assert.deepEqual(metrics.overflows, [], key);
  assert.deepEqual(metrics.targets.filter(({ touchWidth, touchHeight }) => touchWidth < 44 || touchHeight < 44), [], key);
  assert.deepEqual(metrics.text.filter(({ font, fits }) => font < 9 || !fits), [], key);
  if (screenshot) await page.screenshot({ path: `${combat ? combatOutput : output}/${key}.png` });
}

async function run(page) {
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.error(error);
  });
  await page.addInitScript(() => {
    window.hudFrozen = true;
    window.hudEvents = [];
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
      document.addEventListener(type, (event) => {
        window.hudEvents.push({
          type, target: event.target.id || event.target.closest('button')?.outerHTML.slice(0, 160),
          x: event.clientX, y: event.clientY, pointerId: event.pointerId, primary: event.isPrimary,
        });
        if (window.hudEvents.length > 14) window.hudEvents.shift();
      }, true);
    }
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.hudFixture === 'function');
  await page.locator('#start').tap();
  await page.evaluate(() => window.hudTerrain());
  const setup = (mode, team = 0) => page.evaluate(([mode, team]) => window.hudFixture(mode, team), [mode, team]);
  const probe = () => page.evaluate(() => window.hudProbe());
  const command = (name) => page.locator('#contextGrid').getByRole('button', { name, exact: true });
  const grid = page.locator('#contextGrid');
  const armyLabels = ['Attaquer', 'Enchaîner', 'Patrouiller', 'Suite'];
  const gridLabels = () => grid.locator('button').evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute('aria-label')).sort());
  let armyPositions;
  const assertArmyPage = async (ability) => {
    assert.deepEqual(await gridLabels(), [...armyLabels, ...(ability ? [ability] : [])].sort());
    const positions = await Promise.all(armyLabels.map((label) => command(label).boundingBox()));
    armyPositions ??= positions;
    assert.deepEqual(positions, armyPositions);
    const [attack] = positions;
    const bounds = await grid.boundingBox();
    if (ability) {
      const heroAction = await command(ability).boundingBox();
      assert.ok(Math.abs(heroAction.x + heroAction.width - attack.x) < 1);
      assert.equal(heroAction.y, attack.y);
    }
    const { width, height } = page.viewportSize();
    assert.equal(attack.x + attack.width, width);
    assert.equal(attack.y + attack.height, height);
    assert.equal(attack.y + attack.height, bounds.y + bounds.height);
    for (const label of (await gridLabels()).filter((label) => label !== 'Attaquer')) {
      const target = await command(label).boundingBox();
      assert.ok(attack.width * attack.height > target.width * target.height, label);
    }
  };
  const handle = page.locator('#deckHandle');
  const add = page.locator('#addSelection');
  const heroShortcut = page.locator('#heroShortcut');
  const portraitLife = (portrait) => portrait.locator('.portrait-life-fill').evaluate((fill) => ({
    color: getComputedStyle(fill).backgroundColor,
    height: fill.parentElement.getBoundingClientRect().height,
    width: fill.style.width,
  }));
  const toast = page.locator('#toast');
  const group = page.locator('#controlGroups button').first();
  const touch = await page.context().newCDPSession(page);
  const start = ([x, y]) => touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  const move = ([x, y]) => touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
  const end = () => touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const center = async (locator) => {
    const { x, y, width, height } = await locator.boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const drag = async (from, to) => {
    await start(from);
    await move([from[0] * .5 + to[0] * .5, from[1] * .5 + to[1] * .5]);
    await move(to);
    await end();
  };
  const hold = async (locator) => {
    await start(await center(locator));
    await page.waitForTimeout(500);
    await end();
  };

  for (const mode of ['vide', 'ouvrier', 'armee', 'tour', 'production', 'file-5', 'amelioration']) {
    await setup(mode);
    if (mode === 'vide') {
      assert.equal(await heroShortcut.locator('.hud-label').isVisible(), true);
      assert.equal(await heroShortcut.locator('.hud-art').isVisible(), false);
      assert.equal(await add.getAttribute('data-refused'), null);
    }
    if (mode === 'ouvrier') {
      assert.deepEqual(await portraitLife(page.locator('#contextIdentity [data-unit]')), {
        color: 'rgb(120, 218, 154)', height: 5, width: '100%',
      });
      assert.equal(await add.getAttribute('data-refused'), null);
    }
    if (mode === 'armee') {
      const portraits = page.locator('#selectionDetails [data-unit]');
      assert.deepEqual(await portraitLife(portraits.nth(1)), {
        color: 'rgb(244, 125, 110)', height: 5, width: '25%',
      });
      assert.deepEqual(await portraitLife(portraits.first()), {
        color: 'rgb(120, 218, 154)', height: 5, width: '100%',
      });
      assert.match(await toast.textContent(), /Portrait : tap = isoler · ← retirer · → garder le type/);
      assert.deepEqual(await portraitLife(portraits.nth(2)), {
        color: 'rgb(243, 202, 92)', height: 5, width: '55%',
      });
    }
    if (mode === 'tour') {
      assert.equal(await page.locator('#selectionDetails').isVisible(), false);
      assert.equal(await add.getAttribute('data-refused'), '');
    }
    await capture(page, mode);
    if (mode === 'armee') {
      await assertArmyPage();
      await command('Suite').tap();
      assert.deepEqual(await gridLabels(), ['Assigner 1', 'Assigner 2', 'Assigner 3', 'Assigner 4', 'Stop', 'Suite', 'Tenir']);
      await capture(page, 'armee-suite', false, false);
      await page.evaluate(() => window.hudClear());
      await page.locator('#armySelect').tap();
      assert.doesNotMatch(await toast.textContent(), /Portrait : tap = isoler/);
    }
  }

  await setup('armee-avec-heros');
  await assertArmyPage('Cuisine de campagne');
  await capture(page, 'armee-avec-heros');
  await page.locator('[data-subgroup="hero"]').tap();
  await assertArmyPage('Cuisine de campagne');
  await setup('armee-avec-heros', 1);
  await assertArmyPage('Curée');
  await page.evaluate(() => window.hudJoystick(true));
  await command('Suite').tap();
  assert.deepEqual(await gridLabels(),
    ['Assigner 1', 'Assigner 2', 'Assigner 3', 'Assigner 4', 'Charognard', 'Stop', 'Suite', 'Tenir']);
  await command('Suite').tap();
  assert.ok(await grid.locator('#joystick').isVisible());
  await page.evaluate(() => window.hudJoystick(false));

  await setup('vide');
  await page.touchscreen.tap(...await page.evaluate(() => window.hudMainPoint()));
  assert.equal(await command('Améliorer').count(), 1);
  assert.equal(await command('Rallier').count(), 1);
  assert.equal(await page.locator('#recruitQuantity').count(), 0);
  await page.evaluate(() => window.hudDuel());
  await command('Rallier').tap();
  assert.equal(await command('Rallier').getAttribute('aria-pressed'), 'true');
  await capture(page, 'ralliement-arme');
  const armed = await probe();
  await handle.tap();
  await capture(page, 'replie', true);
  await handle.tap();
  assert.deepEqual(await probe(), armed);
  assert.equal(await command('Rallier').getAttribute('aria-pressed'), 'true');
  await page.touchscreen.tap(page.viewportSize().width * .66, page.viewportSize().height * .45);
  assert.equal((await probe()).orders[0].kind, 'setRally');

  await setup('file-5');
  const second = (await probe()).queue[1];
  await page.evaluate(() => window.hudDuel());
  await page.locator('#selectionDetails [data-job]').nth(1).tap();
  assert.deepEqual((await probe()).orders, [{ kind: 'cancelProduction', producerId: second.producerId, jobId: second.id }]);
  assert.equal(await page.locator('#selectionDetails [data-job]').count(), 4);

  await setup('file-5');
  const beforeCancel = await probe();
  await page.locator('#selectionDetails [data-job]').nth(1).tap();
  const afterCancel = await probe();
  assert.deepEqual(afterCancel.queue.map(({ id }) => id), beforeCancel.queue.filter(({ id }) => id !== second.id).map(({ id }) => id));
  assert.ok(afterCancel.rubies > beforeCancel.rubies);

  await setup('tour');
  await add.tap();
  assert.equal(await toast.textContent(), 'Sélectionnez des unités');
  assert.equal((await probe()).adding, false);
  const recruitWorker = page.locator('#recruit-commis');
  await recruitWorker.tap();
  assert.equal(await page.locator('#selectionDetails [data-job]').count(), 1);
  assert.equal(await page.locator('#selectionDetails .queue-empty').count(), 4);
  await page.locator('#selectionDetails [data-job]').tap();
  assert.equal(await page.locator('#selectionDetails').isVisible(), false);
  await hold(recruitWorker);
  assert.equal((await probe()).queue.length, 5);

  await setup('tour');
  await page.evaluate(() => window.hudBroke());
  const recruit = page.locator('#recruit-commis');
  assert.equal(await recruit.locator('.cost-missing').count(), 1);
  await recruit.tap();
  assert.match(await page.locator('#toast').textContent(), /Rubis insuffisants/);
  assert.equal((await probe()).queue.length, 0);

  await setup('deux-producteurs');
  const two = await probe();
  const [, leastLoaded] = two.context.producerIds;
  const queueLabel = page.locator('#contextIdentity button.identity-details');
  assert.match(await queueLabel.textContent(), /File 1\/2/);
  await queueLabel.tap();
  assert.match(await queueLabel.textContent(), /File 2\/2/);
  await page.locator('#recruit-knight').tap();
  assert.equal((await probe()).queue.at(-1).producerId, leastLoaded);
  assert.equal(await page.locator('#selectionDetails [data-job]').count(), 1);

  await setup('mixte');
  const regular = await probe();
  const cells = () => grid.locator('button').evaluateAll((buttons) => Object.fromEntries(buttons.map((button) =>
    [button.getAttribute('aria-label'), [button.style.gridRowStart, button.style.gridColumnStart]])));
  const armyCells = await cells();
  await add.tap();
  await page.evaluate(() => window.hudEnableBox());
  const [from, to] = await page.evaluate(() => window.hudWorkersBox());
  await drag(from, to);
  const mixed = await probe();
  assert.deepEqual(mixed.selection, [...regular.selection, ...regular.workers].sort((a, b) => a - b));
  const workerTab = page.locator('[data-subgroup="commis"]');
  assert.equal(await workerTab.getAttribute('aria-pressed'), 'false');
  await workerTab.tap();
  assert.equal(await workerTab.getAttribute('aria-pressed'), 'true');
  assert.equal(await command('Construire').count(), 1);
  await capture(page, 'mixte-ouvriers-actifs');
  await page.locator('[data-subgroup="knight"]').tap();
  assert.deepEqual(await cells(), armyCells);
  await assertArmyPage();
  await capture(page, 'mixte-militaires-actifs');
  const workerPoint = await page.evaluate((id) => window.hudPoint(id), regular.workers[0]);
  await page.touchscreen.tap(...workerPoint);
  assert.deepEqual((await probe()).selection, mixed.selection.filter((id) => id !== regular.workers[0]));
  await page.touchscreen.tap(...workerPoint);
  assert.deepEqual((await probe()).selection, mixed.selection);
  await hold(group);
  await page.evaluate(() => window.hudClear());
  await group.tap();
  assert.deepEqual((await probe()).selection, mixed.selection);
  await add.tap();

  const portraits = page.locator('#selectionDetails [data-unit]');
  const removed = Number(await portraits.nth(1).getAttribute('data-unit'));
  const [x, y] = await center(portraits.nth(1));
  await drag([x, y], [x - 35, y]);
  assert.deepEqual((await probe()).selection, mixed.selection.filter((id) => id !== removed));
  const isolated = Number(await portraits.first().getAttribute('data-unit'));
  await portraits.first().tap();
  assert.deepEqual((await probe()).selection, [isolated]);
  await page.waitForTimeout(350);
  const single = page.locator('#contextIdentity [data-unit]');
  await single.tap();
  await single.tap();
  assert.equal((await probe()).follow, isolated);

  await setup('mixte');
  await add.tap();
  await page.evaluate(() => window.hudEnableBox());
  await drag(...await page.evaluate(() => window.hudWorkersBox()));
  const knightPortrait = page.locator('#selectionDetails [data-unit]').nth(1);
  const [px, py] = await center(knightPortrait);
  await drag([px, py], [px + 35, py]);
  assert.equal((await probe()).selection.length, 2);
  assert.equal(await page.locator('[data-subgroup="knight"]').count(), 1);

  await setup('armee');
  const doublePortrait = page.locator('#selectionDetails [data-unit]').first();
  const [firstKnight, , secondKnight] = (await probe()).selection;
  const doublePoint = await center(doublePortrait);
  await page.evaluate((id) => {
    window.hudPortraitLatency = new Promise((resolve, reject) => {
      document.addEventListener('pointerup', () => {
        const start = performance.now();
        const sample = () => {
          const elapsed = performance.now() - start;
          if (window.hudProbe().selection.join() === String(id)) resolve(elapsed);
          else if (elapsed >= 50) reject(new Error('Sélection du portrait absente après 50 ms'));
          else requestAnimationFrame(sample);
        };
        queueMicrotask(sample);
      }, { capture: true, once: true });
    });
  }, firstKnight);
  await page.touchscreen.tap(...doublePoint);
  const latency = await page.evaluate(() => window.hudPortraitLatency);
  assert.ok(latency < 50, `Sélection du portrait après ${latency} ms`);
  const viewport = page.viewportSize();
  measurements[`${viewport.width}x${viewport.height}-armee`].portraitSelectionMs = latency;
  assert.deepEqual((await probe()).selection, [firstKnight]);
  await page.touchscreen.tap(...doublePoint);
  assert.deepEqual((await probe()).selection, [firstKnight, secondKnight]);
  await setup('armee');
  await doublePortrait.click({ modifiers: ['Control'] });
  assert.deepEqual((await probe()).selection, [firstKnight, secondKnight]);

  const heroId = await setup('heros');
  const { point: heroPoint, art: heroArt } = await page.evaluate(() => window.hudHero());
  const heroImage = heroShortcut.locator('.hud-art');
  assert.equal(await heroImage.innerHTML(), heroArt);
  assert.equal(await heroShortcut.locator('.hud-label').isVisible(), false);
  assert.deepEqual(await portraitLife(heroShortcut), {
    color: 'rgb(120, 218, 154)', height: 5, width: '60%',
  });
  const beforeHeroTap = await probe();
  await heroShortcut.tap();
  const heroSelected = await probe();
  assert.deepEqual(heroSelected.selection, [heroId]);
  assert.deepEqual(heroSelected.camera, beforeHeroTap.camera);
  await heroShortcut.tap();
  assert.deepEqual((await probe()).camera, heroPoint);
  await capture(page, 'heros-vivant');
  assert.equal(await page.locator('#fieldKitchenAction').count(), 1);
  await page.locator('#fieldKitchenAction').tap();
  assert.equal(await page.locator('#fieldKitchenAction progress').count(), 1);
  await page.evaluate(() => window.hudKillHero());
  assert.equal(await heroImage.innerHTML(), heroArt);
  assert.equal(await heroImage.evaluate((art) => getComputedStyle(art).filter), 'grayscale(1)');
  assert.equal(await heroShortcut.locator('.hud-label').isVisible(), false);
  assert.equal(await heroShortcut.locator('.portrait-life').isVisible(), false);
  await capture(page, 'heros-mort');

  await setup('armee');
  await page.evaluate(() => window.hudDuel());
  const initial = await probe();
  const [hx, hy] = await center(handle);
  await drag([hx, hy], [hx, hy + 34]);
  assert.equal(await handle.getAttribute('aria-expanded'), 'false');
  await capture(page, 'armee-repliee', true);
  const { width, height } = page.viewportSize();
  await drag([width / 2, height - 12], [width / 2, height - 51]);
  assert.equal(await handle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await probe(), initial);
  await page.locator('#minimap').tap({ position: { x: 90, y: 14 } });
  assert.notDeepEqual((await probe()).camera, initial.camera);
  await page.locator('#pause').tap();
  assert.equal(await page.locator('#pauseMenu').isVisible(), true);
  await page.locator('#resumeGame').tap();
  assert.equal(await page.locator('#pauseMenu').isVisible(), false);

  await setup('ouvrier');
  await command('Construire').tap();
  await capture(page, 'construire', false, false);
  await grid.locator('[id^="build-"]').first().tap();
  assert.equal(await page.locator('#tacticalDeck').isVisible(), false);
  await page.locator('#cancelPlacement').tap();
  assert.equal(await page.locator('#tacticalDeck').isVisible(), true);

  await setup('masse');
  await add.tap();
  await page.evaluate(() => window.hudEnableBox());
  await drag(...await page.evaluate(() => window.hudWorkersBox()));
  await capture(page, 'masse', false, false);
  const mutations = await page.evaluate(() => {
    const observer = new MutationObserver(() => {});
    observer.observe(document.querySelector('#tacticalDeck'), {
      subtree: true, childList: true, attributes: true, characterData: true,
    });
    for (let step = 0; step < 10; step++) window.hudRefresh();
    const changes = observer.takeRecords();
    observer.disconnect();
    return changes.map(({ type, attributeName, target }) => [type, attributeName, target.id]);
  });
  assert.deepEqual(mutations, []);
  await setup('production', 1);
  await capture(page, 'production-rats', false, false);
  const insets = await page.addStyleTag({ content: `:root {
    --hud-safe-left: 24px;
    --hud-safe-right: 24px;
    --hud-safe-bottom: 20px;
    --hud-left: 24px;
    --hud-right: 24px;
    --hud-top: 12px;
  }` });
  await setup('file-5');
  await capture(page, 'zones-sures', false, false);
  const inSafeArea = await page.locator('#tacticalDeck button:visible').evaluateAll((buttons) => buttons.every((button) => {
    const { left, right } = button.getBoundingClientRect();
    return left >= 24 && right <= visualViewport.width - 24 && button.getBoundingClientRect().bottom <= visualViewport.height - 20;
  }));
  assert.ok(inSafeArea);
  await handle.tap();
  await capture(page, 'zones-sures-replie', true, false);
  const combatSafe = await page.locator('#mapHUD button:visible').evaluateAll((buttons) => buttons.every((button) => {
    const { left, right, bottom } = button.getBoundingClientRect();
    return left >= 24 && right <= visualViewport.width - 24 && bottom <= visualViewport.height - 20;
  }));
  assert.ok(combatSafe);
  await insets.evaluate((style) => style.remove());
  await setup('production-combat');
  const ids = await page.evaluate(() => window.hudProductionIds());
  assert.equal(ids.length, 3);
  await handle.tap();
  await page.touchscreen.tap(...await page.evaluate((id) => window.hudProducerPoint(id), ids[1]));
  assert.equal(await handle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual((await probe()).context.producerIds, [ids[1]]);
  await capture(page, 'batiment-selectionne', false, true, true);

  await handle.tap();
  const production = page.locator('#productionShortcut');
  await production.tap();
  assert.equal(await handle.getAttribute('aria-expanded'), 'true');
  assert.deepEqual((await probe()).context.producerIds, ids);
  assert.deepEqual((await probe()).selection, []);
  assert.ok(await command('Rallier').isVisible());
  assert.ok(await page.locator('#recruit-archer').isVisible());
  assert.equal(await page.locator('.identity-details strong').textContent(), '3 bâtiments');
  await capture(page, 'production-rallier', false, true, true);
  await command('Rallier').tap();
  await handle.tap();
  await production.tap();
  assert.equal(await command('Rallier').getAttribute('aria-pressed'), 'false');
  await page.evaluate(() => window.hudDuel());
  await page.locator('#recruit-knight').tap();
  assert.deepEqual((await probe()).orders, [{ kind: 'recruit', type: 'knight', producerId: ids[1] }]);
  await command('Rallier').tap();
  await page.touchscreen.tap(width * .70, height * .53);
  const rallies = (await probe()).orders.slice(1);
  assert.deepEqual(rallies.map(({ kind, buildingId }) => [kind, buildingId]),
    ids.map((id) => ['setRally', id]));
  assert.ok(rallies.every(({ x, y }) => x === rallies[0].x && y === rallies[0].y));

  await setup('armee');
  await page.evaluate(() => window.hudDuel());
  const armyIds = (await probe()).selection;
  await handle.tap();
  const army = page.locator('#combatGroups #armySelect');
  const groups = page.locator('#combatGroups #controlGroups button');
  const round = page.locator('#combatAttack');
  assert.equal(await groups.count(), 4);
  assert.equal(await army.locator('b').textContent(), String(armyIds.length));
  const [armyBox, ...groupBoxes] = await Promise.all([army.boundingBox(), ...Array.from({ length: 4 }, (_, index) =>
    groups.nth(index).boundingBox())]);
  assert.ok(armyBox.x < width / 4 && armyBox.y > height * .7);
  for (const [index, box] of groupBoxes.entries()) {
    assert.equal(box.y, armyBox.y);
    assert.ok(box.x > (index ? groupBoxes[index - 1].x : armyBox.x));
  }
  const roundBox = await round.boundingBox();
  assert.ok(roundBox.width >= 72 && roundBox.width === roundBox.height && roundBox.x > width * .75);

  await hold(groups.first());
  const assigned = await probe();
  assert.deepEqual(assigned.orders, []);
  assert.deepEqual(assigned.selection, armyIds);
  assert.equal(await groups.first().locator('b').textContent(), String(armyIds.length));
  await page.evaluate(() => window.hudClear());
  const workerId = (await probe()).workers[0];
  await page.touchscreen.tap(...await page.evaluate((id) => window.hudPoint(id), workerId));
  assert.equal(await handle.getAttribute('aria-expanded'), 'false');
  assert.deepEqual((await probe()).selection, [workerId]);
  assert.equal(await round.getAttribute('data-refused'), '');
  assert.equal(await round.evaluate((button) => getComputedStyle(button).filter), 'grayscale(1)');
  await page.touchscreen.tap(...await center(round));
  assert.equal(await toast.textContent(), 'Sélectionnez des unités militaires');
  assert.equal(await round.getAttribute('aria-pressed'), 'false');
  assert.deepEqual((await probe()).orders, []);
  assert.equal(await production.getAttribute('data-refused'), '');
  const beforeShortcuts = await probe();
  await page.touchscreen.tap(...await center(production));
  assert.equal(await toast.textContent(), 'Aucun bâtiment de production');
  assert.deepEqual(await probe(), beforeShortcuts);

  await groups.first().tap();
  assert.deepEqual((await probe()).selection, armyIds);
  assert.deepEqual((await probe()).camera, beforeShortcuts.camera);
  await groups.first().tap();
  assert.notDeepEqual((await probe()).camera, beforeShortcuts.camera);
  await page.evaluate(() => window.hudClear());
  await army.tap();
  assert.deepEqual((await probe()).selection, armyIds);
  const beforeDrag = await probe();
  const [roundX, roundY] = await center(round);
  await drag([roundX, roundY], [roundX - 100, roundY - 20]);
  assert.deepEqual(await probe(), beforeDrag);
  assert.equal(await round.getAttribute('aria-pressed'), 'false');
  await round.tap();
  assert.equal(await round.getAttribute('aria-pressed'), 'true');
  await round.tap();
  assert.equal(await round.getAttribute('aria-pressed'), 'false');
  await round.tap();
  await page.evaluate(() => window.hudCombatObstacles());
  assert.ok(await page.locator('.attack-alert').first().isVisible());
  assert.ok(await page.locator('#lastAttack').isVisible());
  assert.equal(await page.locator('#mapShortcuts button:visible').count(), 3);
  await capture(page, 'combat-attaque-armee', true, true, true);
  const stable = await page.evaluate(() => {
    const observer = new MutationObserver(() => {});
    observer.observe(document.querySelector('#mapHUD'), {
      subtree: true, childList: true, attributes: true, characterData: true,
    });
    for (let step = 0; step < 10; step++) window.hudRefresh();
    const count = observer.takeRecords().length;
    observer.disconnect();
    return count;
  });
  assert.equal(stable, 0);
  const ground = [width * .65, height * .55];
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).id, ground), 'field');
  await page.touchscreen.tap(...ground);
  const orders = (await probe()).orders;
  assert.equal(orders.length, 1);
  assert.equal(orders[0].kind, 'attackMove');
  assert.deepEqual(orders[0].ids, armyIds);
  assert.equal(await round.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(errors, []);
  await touch.detach();
  page.removeAllListeners('pageerror');
}

let browser;
try {
  for (const [width, height] of [[844, 390], [667, 375]]) {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(10000);
    try {
      await run(page);
    } catch (error) {
      if (!page.isClosed()) console.error(await page.evaluate(() => window.hudEvents));
      throw error;
    }
    console.log(`Chromium ${width}×${height} · géométrie et interactions OK`);
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  server.close();
  const combined = combatOutput === output ? { ...measurements, ...combatMeasurements } : measurements;
  await writeFile(`${output}/mesures.json`, JSON.stringify(combined, null, 2) + '\n');
  if (combatOutput !== output) {
    await writeFile(`${combatOutput}/mesures.json`, JSON.stringify(combatMeasurements, null, 2) + '\n');
  }
}
