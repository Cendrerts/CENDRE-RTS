// PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/hud-347-captures.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { command as matchCommand } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.HUD_CAPTURE_DIR || 'artifacts/issue-347';
await mkdir(output, { recursive: true });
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
  individual.refresh([], '');
  armyRallySelection = null;
  const base = state.bases[player];
  const worker = state.units.find((unit) => unit.team === player);
  if (mode === 'base') panelContext = { baseId: 'main_' + player };
  if (mode === 'brigade') {
    base.niveau = 3;
    const id = 'ecole_brigade';
    if (!Sim.construct(state, player, id, 'main_' + player)) throw new Error('Fixture d’école invalide.');
    Sim.tick(state, Sim.BUILDINGS[player].find((building) => building.id === id).constructionTime + 0.1);
    panelContext = { producerId: state.slots[player].find((slot) => slot.batiment?.type === id).id };
  }
  if (mode === 'worker' || mode === 'workers' || mode === 'safe') selected.add(worker.id);
  if (mode === 'workers') {
    Sim.spawn(state, 'commis', player, { x: base.x + 75, y: base.y + 55 });
    selected.add(state.units.at(-1).id);
  }
  if (mode === 'safe') {
    state.controlGroups = Array.from({ length: 4 }, () => [worker.id]);
    state.watchtowers[0].owner = player;
    state.damageEvents = [{ team: player, time: state.time, x: base.x, y: base.y }];
  }
  if (mode === 'army' || mode === 'hero' || mode === 'wounded') {
    if (mode === 'hero' && player === 0) state.ingredients[player].viande = 80;
    Sim.spawn(state, 'knight', player, { x: base.x + 70, y: base.y + 72 });
    Sim.spawn(state, 'archer', player, { x: base.x + 110, y: base.y + 85 });
    if (mode === 'hero') {
      Sim.spawn(state, 'hero', player, { x: base.x + 50, y: base.y + 60 });
      const hero = state.units.at(-1);
      state.corpses = [{ id: 700, x: hero.x, y: hero.y, team: 1 - team, type: 'knight', expiresAt: 60 }];
    }
    if (mode === 'wounded') {
      for (let index = 0; index < 9; index++) {
        Sim.spawn(state, ['knight', 'archer', 'mage'][index % 3], player, {
          x: base.x + 55 + 31 * (index % 3),
          y: base.y + 105 + 31 * Math.floor(index / 3),
        });
        const unit = state.units.at(-1);
        unit.hp = Math.ceil(unit.max * (0.25 + index * 0.075));
      }
    }
    selected = new Set(state.units.filter((unit) => unit.team === player && unit.type !== 'commis')
      .map((unit) => unit.id));
  }
  if (mode === 'depot' || mode === 'secondary') {
    Object.assign(worker, { x: state.mines[2].x, y: state.mines[2].y });
    selected.add(worker.id);
  }
  if (mode === 'secondary') {
    if (!Sim.build(state, team, 2)) throw new Error('Fixture de base secondaire invalide.');
    Sim.tick(state, Sim.RULES.depotConstructionTime + 0.1);
    selected.clear();
    panelContext = { baseId: 'mine_2', mine: 2 };
  }
  paused = false;
  $('#toast').textContent = '';
  zoom = 1.65;
  cameraX = base.x + (player ? -65 : 65);
  cameraY = base.y + (player ? -45 : 45);
  if (mode === 'secondary' || mode === 'depot') {
    cameraX = state.mines[2].x;
    cameraY = state.mines[2].y;
  }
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
window.hudWorkerActivity = (kind) => {
  const worker = state.units.find((unit) => unit.team === player && unit.type === 'commis');
  if (kind === 'recolte') Sim.gather(state, player, [worker.id], player);
  else {
    const mine = state.mines[player];
    Sim.order(state, [worker.id], mine.x, mine.y);
    Sim.order(state, [worker.id], mine.x + 40, mine.y, null, true, true);
  }
  state.controlGroups = [[worker.id], [], [], []];
  updateUI();
  return { id: worker.id, x: worker.x * scale + ox, y: worker.y * scale + oy };
};
window.hudCloseProbe = (id) => {
  const worker = state.units.find((unit) => unit.id === id);
  return structuredClone({
    selection: [...selected],
    context: panelContext,
    modes: [attackMoveArmed, patrolArmed, queueArmed, rallyArmed, armyRallySelection, buildGhost, submenu],
    activity: worker && {
      path: worker.path, harvest: worker.harvest, cargo: worker.cargo, retreat: worker.retreat,
      orderQueue: worker.orderQueue, queueActive: worker.queueActive, manual: worker.manual,
    },
    groups: state.controlGroups,
    fieldEvents: window.hudFieldEvents,
    sent: window.hudDuelOrders(),
  });
};
window.hudFieldEvents = [];
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove',
  'touchend', 'touchcancel', 'click']) {
  canvas.addEventListener(type, () => window.hudFieldEvents.push(type));
}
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
  rally: state.bases[player].rally,
  feast: state.kingFeastReadyAt,
  kitchen: state.fieldKitchens[player],
  mine: Boolean(state.mines[2].depot),
  selection: state.units.filter((unit) => selected.has(unit.id)).map((unit) => ({
    id: unit.id, hold: unit.hold, patrol: unit.patrol, scavengeDisabled: unit.scavengeDisabled,
    retreat: unit.retreat, queued: unit.orderQueue?.length ?? 0,
  })),
});
window.hudCamera = () => ({ x: cameraX, y: cameraY });
window.hudMine = () => ({ x: state.mines[2].x * scale + ox, y: state.mines[2].y * scale + oy });
window.hudApply = (id, hp) => {
  state.units.find((unit) => unit.id === id).hp = hp;
  updateUI();
};
window.hudUnits = () => state.units.map(({ id, hp, max }) => ({ id, hp, max }));
window.hudHarvest = (boost) => {
  const worker = state.units.find((unit) => unit.team === player && unit.type === 'commis');
  const index = player;
  const mine = state.mines[index];
  mine.boost = boost;
  Sim.gather(state, player, [worker.id], index);
  const from = state.rubies[player];
  for (let step = 0; step < 800 && state.rubies[player] === from; step++) Sim.tick(state, 0.05);
  updateUI();
  return state.rubies[player] - from;
};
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

async function capture(page, prefix, state, { safe = false, army = false, open = false, png = true } = {}) {
  const geometry = await page.evaluate(() => {
    const rect = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const visible = (element) => element.getClientRects().length > 0;
    const elements = (selector) => [...document.querySelectorAll(selector)].filter(visible);
    const keys = (element) => element.id || element.className || element.textContent.trim();
    const boxes = elements('header .stats,#pause,#minimap,#mapHUD button,#contextIdentity,#contextPanel,#individualSelection,#actionCard,#toast')
      .map((element) => ({ key: keys(element), ...rect(element) }));
    const cells = elements('#contextGrid button,#contextGrid #joystick');
    const portraits = elements('#individualSelection button');
    const targets = elements('#pause,#minimap,#mapHUD button,#contextGrid button,#contextGrid #joystick,.individual-toggle,#individualSelection button,#closeSelection');
    const close = elements('#closeSelection')[0];
    const closeOverlaps = close ? targets.filter((target) => {
      if (target === close) return false;
      const a = close.getBoundingClientRect();
      const b = target.getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    }).map(keys) : [];
    const gaps = (entries) => entries.flatMap((first, index) => {
      const next = entries[index + 1];
      if (!next) return [];
      const a = first;
      const b = next;
      return b.y === a.y ? [b.x - a.x - a.width] : [b.y - a.y - a.height];
    });
    const intersections = [];
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
          intersections.push([a.key, b.key]);
        }
      }
    }
    const bounds = [...new Set(boxes.flatMap(({ x, width }) => [x, x + width]))].sort((a, b) => a - b);
    let union = 0;
    for (let index = 1; index < bounds.length; index++) {
      const start = bounds[index - 1];
      const end = bounds[index];
      const intervals = boxes.filter(({ x, width }) => x < end && x + width > start)
        .map(({ y, height }) => [y, y + height]).sort(([a], [b]) => a - b);
      let covered = 0;
      let edge = 0;
      for (const [top, bottom] of intervals) {
        covered += Math.max(0, bottom - Math.max(edge, top));
        edge = Math.max(edge, bottom);
      }
      union += (end - start) * covered;
    }
    const labels = elements('#contextGrid .hud-label').map((label) => {
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = [...range.getClientRects()];
      const button = label.closest('button').getBoundingClientRect();
      return {
        text: label.textContent,
        lines: lines.length,
        font: parseFloat(getComputedStyle(label).fontSize),
        fits: lines.every((line) => line.left >= button.left && line.right <= button.right),
      };
    });
    return {
      boxes, intersections, closeOverlaps, union, mapShare: 1 - union / (innerWidth * innerHeight),
      cells: cells.map(rect), gaps: gaps(cells.map(rect).sort((a, b) => a.y - b.y || a.x - b.x)),
      portraits: portraits.map(rect), portraitGaps: gaps(portraits.map(rect)), labels,
      targets: targets.map((element) => ({ key: keys(element), ...rect(element) })),
      overflow: cells.filter((cell) => cell.scrollWidth > cell.clientWidth || cell.scrollHeight > cell.clientHeight)
        .map(keys),
      fonts: elements('header .stats,#pause,#mapHUD button,#contextTitle,#contextGrid small,#contextIdentity .health-text,#actionCard strong,#actionCard p,#toast')
        .map((element) => parseFloat(getComputedStyle(element).fontSize)),
    };
  });
  const key = `${prefix}-${state}`;
  measurements[key] = geometry;
  const { width, height } = page.viewportSize();
  assert.ok(geometry.mapShare >= 0.70, key + ' · carte visible : ' + geometry.mapShare);
  assert.deepEqual(geometry.intersections, [], key);
  assert.deepEqual(geometry.closeOverlaps, [], key);
  assert.deepEqual(geometry.overflow, [], key);
  assert.ok(geometry.targets.every((target) => target.width >= 44 && target.height >= 44), key);
  assert.ok(geometry.portraitGaps.every((gap) => gap >= 8), key);
  const rowGap = Math.max(0, Math.min(8, height / 4 - 88));
  assert.ok(geometry.gaps.every((gap) => gap >= rowGap), key);
  assert.ok(geometry.fonts.every((font) => font >= 12), key);
  assert.ok(geometry.labels.every(({ lines, font, fits }) => lines === 1 && font >= 12 && fits), key);
  const box = (id) => geometry.boxes.find(({ key }) => key === id);
  assert.ok(box('minimap').height <= height * 0.22, key);
  assert.ok(box('minimap').y >= box('stats').y + box('stats').height, key);
  if (army) {
    assert.equal(geometry.cells.length, 8, key);
    assert.equal(new Set(geometry.cells.map(({ x }) => x)).size, 4, key);
    assert.equal(new Set(geometry.cells.map(({ y }) => y)).size, 2, key);
    assert.ok(geometry.cells.every(({ width, height }) => width === 44 && height === 44), key);
    assert.equal(box('contextPanel').height, 88 + rowGap, key);
    geometry.panelHeightShare = box('contextPanel').height / height;
    assert.ok(geometry.panelHeightShare <= 0.25, key);
  }
  if (state === 'construction' || state === 'construction-rats') {
    assert.equal(new Set(geometry.cells.map(({ x }) => x)).size, 4, key);
    assert.ok(geometry.cells.every(({ width, height }) => width === 44 && height === 44), key);
    assert.equal(box('contextPanel').height, 110, key);
    assert.ok(geometry.gaps.every((gap) => gap === 8), key);
    geometry.panelHeightShare = box('contextPanel').height / height;
    assert.ok(geometry.panelHeightShare <= 0.30, key);
  }
  if (open) {
    const strip = box('individualSelection');
    const banner = box('contextIdentity');
    assert.ok(strip.height <= height * 0.30, key);
    assert.equal(banner.y - strip.y - strip.height, 8, key);
    assert.ok(Math.abs(strip.x + strip.width / 2 - banner.x - banner.width / 2) <= 1, key);
    assert.equal(new Set(geometry.portraits.map(({ y }) => y)).size, 1, key);
    assert.ok(geometry.portraits.every(({ width, height }) => width === 44 && height === 44), key);
  }
  assert.ok(geometry.boxes.every(({ x, y, width: w, height: h }) =>
    x >= (safe ? 28 : 0) && y >= (safe ? 12 : 0) &&
    x + w <= width - (safe ? 28 : 0) && y + h <= height - (safe ? 20 : 0)), key);
  if (png) await page.screenshot({ path: `${output}/${key}.png` });
}

async function run() {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', (error) => {
      errors.push(error.message);
      console.error(error);
    });
    const prefix = `${width}x${height}`;
    const setup = async (mode, team = 0) => {
      await page.evaluate(([mode, team]) => window.hudFixture(mode, team), [mode, team]);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    };
    const save = (state, options) => capture(page, prefix, state, options);
    const probe = () => page.evaluate(() => window.hudProbe());
    const button = (name) => page.locator('#contextGrid').getByRole('button', { name, exact: true });
    const tapGround = async () => {
      const { x, y } = await page.evaluate(() => window.hudDestination());
      await page.touchscreen.tap(x, y);
    };
    const go = async (name) => {
      for (let attempt = 0; attempt < 12; attempt++) {
        if (await page.locator('#contextTitle').textContent() === name) return;
        await page.locator('#contextNext').tap();
      }
      assert.fail('Page inaccessible · ' + name);
    };

    await page.goto(url);
    await page.waitForFunction(() => typeof window.hudFixture === 'function', undefined, { timeout: 30000 });
    await page.locator('#start').tap();
    await page.evaluate(() => window.hudTerrain());
    const close = page.getByRole('button', { name: 'Fermer la sélection' });
    const expectClosed = async () => {
      assert.equal(await close.isVisible(), false);
      for (const selector of ['#contextIdentity', '#contextPanel', '#individualSelection']) {
        assert.equal(await page.locator(selector).isVisible(), false, selector);
      }
    };
    for (const [kind, team] of [['recolte', 0], ['deplacement', 0], ['rats', 1]]) {
      await setup('empty', team);
      const worker = await page.evaluate((kind) => window.hudWorkerActivity(kind), kind);
      const readClose = () => page.evaluate((id) => window.hudCloseProbe(id), worker.id);
      await page.touchscreen.tap(worker.x, worker.y);
      assert.equal(await page.locator('.individual-toggle').count(), 0);
      assert.equal(await close.count(), 1);
      await save(`fermer-${kind}-avant`);
      if (kind === 'recolte') {
        await button('Construire').tap();
        await button('Base').tap();
      }
      await page.evaluate(() => window.hudDuel());
      const before = await readClose();
      assert.deepEqual(before.selection, [worker.id]);
      assert.ok(before.activity.path.length > 0);
      assert.ok(kind === 'recolte' ? before.activity.harvest : before.activity.orderQueue.length > 0);
      if (kind === 'recolte') assert.equal(before.modes[5].option.id, 'depot');
      await close.tap();
      await expectClosed();
      const after = await readClose();
      assert.deepEqual(after, {
        ...before, selection: [], context: {}, modes: [false, false, false, null, null, null, null],
      });
      await save(`fermer-${kind}-apres`);
      await page.touchscreen.tap(worker.x, worker.y);
      assert.deepEqual((await readClose()).selection, [worker.id]);
      await tapGround();
      assert.deepEqual((await readClose()).sent.map(({ kind, ids, queue }) => ({ kind, ids, queue })),
        [{ kind: 'move', ids: [worker.id], queue: false }]);
    }

    await setup('base');
    await go('');
    await page.locator('#rallyAction').tap();
    await page.evaluate(() => window.hudDuel());
    assert.equal(await close.count(), 1);
    await save('fermer-batiment-avant');
    await close.tap();
    await expectClosed();
    const closedBuilding = await page.evaluate(() => window.hudCloseProbe());
    assert.deepEqual(closedBuilding.context, {});
    assert.deepEqual(closedBuilding.modes, [false, false, false, null, null, null, null]);
    assert.deepEqual(closedBuilding.sent, []);
    await save('fermer-batiment-apres');

    await setup('army');
    await page.locator('.individual-toggle').tap();
    await button('Patrouille').tap();
    await button('Enchaîner').tap();
    await page.evaluate(() => window.hudDuel());
    assert.equal(await close.count(), 1);
    await save('fermer-armee-avant', { open: true, army: true });
    await close.tap();
    await expectClosed();
    const closedArmy = await page.evaluate(() => window.hudCloseProbe());
    assert.deepEqual(closedArmy.selection, []);
    assert.deepEqual(closedArmy.modes, [false, false, false, null, null, null, null]);
    assert.deepEqual(closedArmy.sent, []);
    await save('fermer-armee-apres');

    await setup('worker');
    const joystickSetting = page.locator('#joystickEnabled');
    const enableJoystick = (enabled) => joystickSetting.evaluate((checkbox, value) => {
      checkbox.checked = value;
      checkbox.dispatchEvent(new Event('input'));
      checkbox.dispatchEvent(new Event('change'));
    }, enabled);
    await enableJoystick(true);
    await go('Déplacement');
    await page.evaluate(() => window.hudDuel());
    const stick = await page.locator('#joystick').boundingBox();
    await page.mouse.move(stick.x + stick.width * 0.75, stick.y + stick.height / 2);
    await page.mouse.down();
    await page.waitForFunction(() => window.hudDuelOrders().some(({ kind }) => kind === 'steer'));
    const steering = await page.evaluate(() => window.hudDuelOrders());
    await close.press('Enter');
    await page.mouse.up();
    await expectClosed();
    assert.deepEqual(await page.evaluate(() => window.hudDuelOrders()), steering);
    await enableJoystick(false);

    await setup('empty');
    await save('vide');
    const beforeCamera = await page.evaluate(() => window.hudCamera());
    await page.locator('#minimap').tap();
    assert.notDeepEqual(await page.evaluate(() => window.hudCamera()), beforeCamera);
    await setup('base');
    assert.equal(await page.locator('#contextTitle').textContent(), 'Unités');
    await save('batiment');
    await go('');
    assert.equal(await page.locator('#rallyAction svg').getAttribute('data-icon'), 'rally');
    assert.deepEqual(await page.locator('#rallyAction').evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.gridRowStart, style.gridColumnStart];
    }), ['2', '3']);
    const buildingRally = await page.locator('#rallyAction').boundingBox();
    await save('ralliement-batiment');
    await page.locator('#rallyAction').tap();
    await page.touchscreen.tap(width / 2, height / 2);
    assert.ok((await probe()).rally);

    await setup('brigade');
    assert.equal(await button('Chef de Brigade').locator('.hud-label').textContent(), 'C. Brig.');
    await save('brigade', { png: false });
    await setup('worker');
    await save('ouvrier');
    assert.equal(await page.locator('.individual-toggle').count(), 0);
    await button('Construire').tap();
    assert.equal(await button('Base').count(), 1);
    await save('construction');
    await setup('worker', 1);
    await button('Construire').tap();
    await save('construction-rats');
    await setup('army');
    const portraits = page.locator('#individualSelection');
    const toggle = page.locator('.individual-toggle');
    assert.equal(await portraits.isVisible(), false);
    assert.deepEqual(await page.locator('#contextGrid button').evaluateAll((buttons) => buttons.map((element) =>
      [element.getAttribute('aria-label'), element.querySelector('svg')?.dataset.icon])),
    [['Patrouille', 'patrol'], ['Enchaîner', 'queue'], ['Repli', 'retreat'], ['Suite', 'right'],
      ['Stop', 'stop'], ['Tenir', 'hold'], ['Ralliement', 'rally'], ['Attaquer', 'crossedSwords']]);
    assert.deepEqual(await button('Ralliement').boundingBox(), buildingRally);
    await save('armee', { army: true });
    await button('Tenir').tap();
    assert.ok((await probe()).selection.every(({ hold }) => hold));
    await button('Stop').tap();
    assert.ok((await probe()).selection.every(({ hold, queued }) => !hold && !queued));
    await button('Patrouille').tap();
    await tapGround();
    assert.ok((await probe()).selection.every(({ patrol }) => patrol));
    await button('Ralliement').tap();
    await tapGround();
    assert.ok((await probe()).selection.every(({ patrol }) => !patrol));
    await button('Attaquer').tap();
    await tapGround();
    assert.ok((await probe()).selection.every(({ retreat }) => !retreat));
    await button('Enchaîner').tap();
    await tapGround();
    assert.ok((await probe()).selection.every(({ queued }) => queued > 0));
    await button('Repli').tap();
    assert.ok((await probe()).selection.every(({ retreat, queued }) => retreat && queued === 0));

    await setup('wounded');
    await toggle.tap();
    const tiles = portraits.locator('button');
    const ids = () => tiles.evaluateAll((nodes) => nodes.map((node) => Number(node.dataset.unit)));
    const sorted = (await page.evaluate(() => window.hudUnits())).filter(({ id }) => id > 2)
      .sort((a, b) => a.hp / a.max - b.hp / b.max).map(({ id }) => id);
    assert.deepEqual(await ids(), sorted);
    await save('armee-ouverte', { army: true, open: true });
    const touch = await page.context().newCDPSession(page);
    const start = async (target) => {
      const rect = await target.boundingBox();
      const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      return point;
    };
    const end = (type = 'touchEnd') => touch.send('Input.dispatchTouchEvent', { type, touchPoints: [] });
    await portraits.evaluate((element) => {
      element.dataset.scrollFinished = 'false';
      element.addEventListener('scrollend', () => {
        element.dataset.scrollFinished = 'true';
      }, { once: true });
    });
    const point = await start(tiles.nth(3));
    for (const dx of [15, 45, 90, 130]) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: point.x - dx, y: point.y }],
      });
    }
    await end();
    await page.waitForFunction(() => {
      const strip = document.querySelector('#individualSelection');
      return strip.scrollLeft > 40 && strip.dataset.scrollFinished === 'true';
    });
    assert.deepEqual(await ids(), sorted);
    await save('armee-defilee', { army: true, open: true });
    await setup('wounded');
    await toggle.tap();
    assert.deepEqual(await ids(), sorted);
    assert.equal(await portraits.evaluate((element) => element.scrollLeft), 0);
    const first = sorted[0];
    await start(tiles.first());
    await end('touchCancel');
    assert.equal((await probe()).selection.length, 11);
    await start(tiles.first());
    await page.evaluate((id) => window.hudApply(id, 100), first);
    assert.equal((await ids())[0], first);
    await end();
    assert.equal((await probe()).selection.length, 10);
    assert.ok((await page.evaluate(() => window.hudUnits())).some(({ id }) => id === first));
    const isolated = (await ids())[0];
    await start(tiles.first());
    await page.waitForFunction((id) =>
      window.hudProbe().selection.length === 1 && window.hudProbe().selection[0].id === id, isolated);
    await end();
    assert.equal((await probe()).selection.length, 1);
    assert.equal(await toggle.count(), 0);
    assert.equal(await portraits.isVisible(), false);
    await setup('wounded');
    await toggle.tap();
    const dying = (await ids())[0];
    await start(tiles.first());
    await page.evaluate((id) => window.hudApply(id, 0), dying);
    await end();
    assert.equal((await probe()).selection.length, 10);
    assert.ok(!(await ids()).includes(dying));
    const tooltip = page.locator('#actionCard');
    for (const name of ['Patrouille', 'Enchaîner', 'Repli', 'Suite', 'Stop', 'Tenir', 'Ralliement', 'Attaquer']) {
      await start(button(name));
      await tooltip.waitFor({ state: 'visible' });
      assert.equal(await tooltip.locator('strong').textContent(), name);
      assert.ok((await tooltip.locator('p:visible').textContent()).trim().length > 0);
      await save(name === 'Patrouille' ? 'appui-long' : 'infobulle-' + name.toLowerCase(), {
        army: true, open: true, png: name === 'Patrouille',
      });
      await end();
    }
    assert.equal(await button('Patrouille').getAttribute('aria-pressed'), 'false');

    await setup('workers');
    await toggle.tap();
    await save('ouvrier-ouvert', { open: true });
    await setup('hero');
    await toggle.tap();
    await save('heros-ouvert', { army: true, open: true });
    await go('Capacités');
    await save('capacites', { open: true });
    await page.locator('#fieldKitchenAction').tap();
    assert.ok((await probe()).kitchen);
    await setup('hero', 1);
    await go('Capacités');
    await page.locator('#kingFeastAction').tap();
    assert.ok((await probe()).feast > 0);

    await setup('depot');
    await button('Construire').tap();
    await button('Base').tap();
    const mine = await page.evaluate(() => window.hudMine());
    await page.touchscreen.tap(mine.x, mine.y);
    await page.locator('#contextGrid').getByText('Retour', { exact: true }).tap();
    assert.equal((await probe()).mine, false);
    await button('Base').tap();
    await page.touchscreen.tap(mine.x, mine.y);
    await page.locator('#contextGrid').getByText('Confirmer', { exact: true }).tap();
    assert.equal((await probe()).mine, true);
    await page.evaluate(() => window.hudSelect({ baseId: 'mine_2', mine: 2 }));
    await button('Annuler le chantier').tap();
    assert.equal((await probe()).mine, false);
    for (const team of [0, 1]) {
      await setup('secondary', team);
      assert.equal(await page.locator('#contextGrid button').nth(1).getAttribute('id'), 'heroAction');
      if (!team) {
        assert.equal(await button('Grand Chef').locator('.hud-label').textContent(), 'G. Chef');
        await save('heros-base-secondaire');
      }
      await page.locator('#heroAction').tap();
      assert.deepEqual((await probe()).queue, [{ type: 'hero', producerId: 'mine_2' }]);
      if (!team) await save('heros-en-file-base-secondaire');
    }

    await setup('secondary');
    await page.evaluate(() => window.hudDuel());
    await page.locator('#heroAction').tap();
    const sent = await page.evaluate(() => window.hudDuelOrders());
    assert.deepEqual(sent, [{ kind: 'recruit', type: 'hero', producerId: 'mine_2' }]);
    assert.deepEqual((await probe()).queue, []);
    const authority = Sim.create();
    authority.rubies[0] = 900;
    Object.assign(authority.units.find(({ team }) => team === 0), authority.mines[2]);
    matchCommand(authority, 0, { kind: 'build', index: 2 });
    Sim.tick(authority, Sim.RULES.depotConstructionTime + 0.1);
    matchCommand(authority, 0, sent[0]);
    assert.equal(authority.queues[0][0].producerId, 'mine_2');

    for (const boost of [false, true]) {
      await setup('empty');
      assert.equal(await page.evaluate((value) => window.hudHarvest(value), boost), boost ? 20 : 10);
      assert.equal(await page.locator('.resource-change,.resource-changes').count(), 0);
      assert.equal((await page.locator('header [aria-label="Rubis"]').textContent()).trim(), boost ? '920' : '910');
      assert.equal(await page.locator('header').evaluate((element) => element.getAnimations({ subtree: true }).length), 0);
      assert.doesNotMatch(await page.locator('body').innerText(), /\+\s*(10|20)\s*rubis/i);
    }

    await page.addStyleTag({ content: ':root{--hud-left:28px;--hud-right:28px;--hud-top:12px;--hud-bottom:20px}' });
    await setup('safe');
    await save('zones-sures', { safe: true });
    await setup('wounded');
    await toggle.tap();
    await save('zones-sures-armee-ouverte', { safe: true, open: true, army: true });
    assert.deepEqual(errors, []);
    results.push(`Chromium ${prefix} · géométrie et parcours OK`);
    await page.close();
  }
}

try {
  await run();
} finally {
  if (browser) await browser.close();
  server.close();
  const entries = Object.entries(measurements);
  const closure = entries.filter(([key]) => key.includes('-fermer-'));
  const scenarios = entries.filter(([key]) => !key.includes('-fermer-'));
  const summary = {};
  const minimum = (entries, prefix) => {
    const match = entries.filter(([key]) => key.startsWith(prefix))
      .sort(([, a], [, b]) => a.mapShare - b.mapShare)[0];
    return match ? { scenario: match[0], mapShare: match[1].mapShare } : null;
  };
  for (const prefix of new Set(entries.map(([key]) => key.split('-')[0]))) {
    summary[prefix] = { minimumOverall: minimum(entries, prefix), minimumClosure: minimum(closure, prefix) };
  }
  await writeFile(`${output}/mesures.json`,
    JSON.stringify({ results, measurements: Object.fromEntries(scenarios) }, null, 2) + '\n');
  await writeFile(`${output}/mesures-fermeture.json`,
    JSON.stringify({ results, summary, measurements: Object.fromEntries(closure) }, null, 2) + '\n');
}
