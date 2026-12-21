// PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/usr/bin/chromium node scripts/hud-402-captures.mjs
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.HUD_CAPTURE_DIR || 'docs/issue-402';
const root = resolve('public');
const fixture = `
window.terrain402 = terrainReady;
window.prepare402 = (types, team = 0, shieldUnlocked = true) => {
  player = team;
  state = Sim.create();
  setupPortraits();
  state.rubies[player] = 1000;
  state.upgrades[player].bouclier = Number(shieldUnlocked);
  selected = new Set();
  panelContext = {};
  selectionScope = '';
  attackMoveArmed = false;
  patrolArmed = false;
  queueArmed = false;
  const base = state.bases[player];
  for (const [index, type] of types.entries()) {
    Sim.spawn(state, type, player, { x: base.x + (team ? -170 : 170), y: base.y + 65 + index * 42 });
    selected.add(state.units.at(-1).id);
  }
  Sim.visibility(state);
  zoom = 1.38;
  centerCamera({ x: base.x + (team ? -120 : 120), y: base.y + 80 });
  net = { begun: true, team: player };
  motion = new RealtimeMotion();
  window.commands402 = [];
  realtime = { command(command) {
    window.commands402.push(structuredClone(command));
    return true;
  } };
  notify('');
  revealDeckSelection(true);
  setDeckFolded(false);
  deckActivity.press(performance.now());
  updateUI();
};
window.inspect402 = () => ({
  commands: window.commands402, attackMoveArmed, patrolArmed, queueArmed, toast: $('#toast').textContent,
});
`;
const mime = {
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://local');
    const pathname = url.pathname.replace(/\/$/, '/index.html');
    const path = resolve(root, '.' + pathname);
    assert(path.startsWith(root + '/'));
    let content = await readFile(path);
    if (pathname === '/game/game.js') content += fixture;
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
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
  await page.waitForFunction(() => Boolean(window.prepare402));
  await page.evaluate(() => window.terrain402);
  await page.locator('#start').tap();

  const device = await page.context().newCDPSession(page);
  const card = page.locator('#actionCard');
  const prepare = (...args) => page.evaluate((args) => window.prepare402(...args), args);
  const inspect = () => page.evaluate(() => window.inspect402());
  const button = (id) => page.locator('#' + id);
  const palette = new Map();
  async function checkHold(id, tone, refused = false) {
    const target = button(id);
    const before = await inspect();
    const style = await target.evaluate((node) => ({
      tone: node.dataset.actionTone,
      background: getComputedStyle(node).backgroundColor,
      label: getComputedStyle(node.querySelector('.hud-label') ?? node.querySelector('span')).color,
      icon: getComputedStyle(node.querySelector('svg path')).stroke,
      border: getComputedStyle(node).borderTopStyle,
    }));
    assert.equal(style.tone, tone, id);
    assert.equal(style.label, 'rgb(255, 255, 255)', id);
    assert.notEqual(style.icon, style.label, id);
    if (refused) assert.equal(style.border, 'dashed', id);
    const colors = [style.background, style.icon];
    if (palette.has(tone)) assert.deepEqual(colors, palette.get(tone), id);
    else palette.set(tone, colors);

    const box = await target.boundingBox();
    assert(box && box.width >= 44 && box.height >= 44, id);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await card.waitFor({ state: 'visible' });
    assert.equal(await target.getAttribute('aria-describedby'), 'actionCard', id);
    assert.match(await card.locator('p:not(.action-card-details):not(.action-card-refusal)').innerText(), /\b(tes|ton)\b.+\.$/u, id);
    assert.equal(await target.evaluate((node) => getComputedStyle(node).boxShadow.includes('inset')), true, id);
    assert.deepEqual(await inspect(), before, id);
    await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await card.waitFor({ state: 'hidden' });
    assert.deepEqual(await inspect(), before, id);
    assert(await target.isVisible(), id);
  }

  await mkdir(output, { recursive: true });
  await prepare(['mage']);
  await button('groupHealAction').waitFor();
  await page.screenshot({ path: `${output}/militaire-844x390.png` });
  await checkHold('armyAttack', 'attack');
  await checkHold('groupHealAction', 'ability');
  await button('contextNext').tap();
  await button('stopAction').waitFor();
  await page.screenshot({ path: `${output}/suite-844x390.png` });
  await checkHold('patrolAction', 'patrol');
  await checkHold('queueOrders', 'queue');
  await checkHold('holdAction', 'hold');
  await checkHold('stopAction', 'stop');
  await button('stopAction').tap();
  assert.deepEqual((await inspect()).commands.map(({ kind }) => kind), ['stop']);
  await button('deckHandle').tap();
  await button('combatAttack').waitFor();
  await page.screenshot({ path: `${output}/combat-replie-844x390.png` });
  await checkHold('combatAttack', 'attack');
  await button('combatAttack').tap();
  assert.equal((await inspect()).attackMoveArmed, true);
  assert.equal(await button('combatAttack').getAttribute('aria-pressed'), 'true');

  await prepare(['knight']);
  await checkHold('shieldAction', 'ability');
  await prepare(['knight'], 0, false);
  await checkHold('shieldAction', 'ability', true);
  await prepare(['hero']);
  await checkHold('fieldKitchenAction', 'ability');
  await prepare(['hero'], 1);
  await checkHold('kingFeastAction', 'ability');
  await button('contextNext').tap();
  await checkHold('scavengeAction', 'ability');
  await prepare(['mage'], 1);
  await checkHold('poisonAction', 'ability', true);
  assert.equal(palette.size, 6);
  for (const colorIndex of [0, 1]) {
    assert.equal(new Set([...palette.values()].map((colors) => colors[colorIndex])).size, palette.size);
  }
  assert.deepEqual(errors, []);
  console.log('Ordres, capacités et captures #402 vérifiés dans Chromium tactile en 844 × 390.');
} finally {
  await browser?.close();
  server.close();
}
