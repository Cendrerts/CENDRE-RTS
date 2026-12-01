import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const [phase, engine = 'chromium'] = process.argv.slice(2);
const reducedDvh = phase.endsWith('-dvh');
const output = new URL('./', import.meta.url);
const root = resolve('public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    let source = await readFile(resolve(root, '.' + pathname));
    if (pathname.endsWith('.css')) {
      const insets = { left: 28, right: 28, top: 12, bottom: 20 };
      source = source.toString().replace(/env\(safe-area-inset-(left|right|top|bottom)\)/g,
        (_, side) => insets[side] + 'px');
    }
    if (reducedDvh && pathname === '/game/mobile.css') {
      source = source.replace('height:100%;height:100dvh;', 'height:100%;height:calc(100dvh - 45px);')
        .replace('--game-css-height: 100dvh;', '--game-css-height: calc(100dvh - 45px);');
    }
    if (pathname === '/game/game.js') {
      source = source.toString() + `
window.probe349 = () => {
  const unit = state.units.find(({ team }) => team === player);
  const rect = canvas.getBoundingClientRect();
  return {
    terrainReady, zoom, cameraX, cameraY,
    unit: { id: unit.id, x: rect.left + ox + unit.x * scale, y: rect.top + oy + unit.y * scale },
    selected: [...selected],
  };
};`;
    }
    response.setHeader('Content-Type', types[extname(pathname)] || 'application/octet-stream');
    response.end(source);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const measures = {};
let browser;
try {
  browser = engine === 'webkit'
    ? await webkit.launch()
    : await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] });
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const page = await browser.newPage({
      viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/game/`);
    await page.waitForFunction(() => typeof window.probe349 === 'function');
    await page.evaluate(() => window.probe349().terrainReady);
    const dialogs = {};
    const checkDialog = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box && box.x >= 28 && box.y >= 12 &&
        box.x + box.width <= width - 28 && box.y + box.height <= height - 20, selector);
      dialogs[selector] = box;
    };
    if (phase.startsWith('apres')) await checkDialog('#veil .intro');
    await page.locator('#start').tap();
    await page.locator('#veil').waitFor({ state: 'hidden' });
    const { unit } = await page.evaluate(() => window.probe349());
    await page.touchscreen.tap(unit.x, unit.y);
    await page.waitForFunction((id) => window.probe349().selected.includes(id), unit.id, { timeout: 5000 });
    const key = `${width}x${height}`;
    const measure = () => page.evaluate(() => {
      const field = document.querySelector('#field');
      const rect = (element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      };
      const html = document.documentElement;
      const viewport = window.visualViewport;
      const pixels = [[0, 0], [field.width - 1, 0], [0, field.height - 1],
        [field.width - 1, field.height - 1]].map(([x, y]) =>
        [...field.getContext('2d').getImageData(x, y, 1, 1).data]);
      const hud = [...document.querySelectorAll('header .stats, header button, #mapHUD button, #minimap, #contextIdentity, #contextGrid button')]
        .filter((element) => element.getBoundingClientRect().width)
        .map((element) => ({ name: element.id || (element.matches('.stats') ? 'stats' : element.getAttribute('aria-label')) || element.textContent.trim(),
          target: element.matches('button, #minimap'), ...rect(element) }));
      return {
        viewportMeta: document.querySelector('meta[name=viewport]').content,
        inner: [innerWidth, innerHeight], dpr: devicePixelRatio,
        visual: { width: viewport.width, height: viewport.height, x: viewport.offsetLeft,
          y: viewport.offsetTop, scale: viewport.scale },
        html: rect(html), body: rect(document.body), container: rect(field.parentElement), field: rect(field),
        background: [html, document.body, field].map((element) => getComputedStyle(element).backgroundColor),
        bitmap: [field.width, field.height], pixels,
        scroll: [scrollX, scrollY, html.scrollWidth, html.scrollHeight], hud,
        edgeTargets: [[0, 0], [innerWidth - 1, 0], [0, innerHeight - 1], [innerWidth - 1, innerHeight - 1]]
          .map(([x, y]) => document.elementFromPoint(x, y)?.id),
      };
    });
    measures[key] = { ...await measure(), unitTouch: unit };
    await page.screenshot({ path: new URL(`${engine}-${key}-${phase}.png`, output).pathname, scale: 'css' });
    if (reducedDvh && phase.startsWith('avant')) {
      assert.equal(measures[key].field.height, height - 45);
      await page.close();
      continue;
    }
    const verify = (data, w, h, checkHud) => {
      const expected = { x: 0, y: 0, width: w, height: h };
      for (const name of ['html', 'body', 'container', 'field']) {
        assert.deepEqual(data[name], expected, name);
      }
      assert.deepEqual(data.visual, { ...expected, scale: 1 });
      assert.deepEqual(data.bitmap, [w * data.dpr, h * data.dpr]);
      assert.deepEqual(data.scroll, [0, 0, w, h]);
      assert.ok(data.pixels.every((pixel) => pixel[3] === 255), 'Rendu opaque aux quatre coins');
      if (checkHud) {
        assert.deepEqual(data.edgeTargets, Array(4).fill('field'));
        for (const [index, box] of data.hud.entries()) {
          assert.ok(box.x >= 28 && box.y >= 12 && box.x + box.width <= w - 28 &&
            box.y + box.height <= h - 20, box.name + ' hors zone sûre');
          if (box.target) assert.ok(box.width >= 44 && box.height >= 44, box.name + ' trop petit');
          for (const other of data.hud.slice(index + 1)) {
            assert.ok(box.x + box.width <= other.x || other.x + other.width <= box.x ||
              box.y + box.height <= other.y || other.y + other.height <= box.y,
            box.name + ' chevauche ' + other.name);
          }
        }
      }
    };
    verify(measures[key], width, height, true);
    const mini = page.locator('#minimap');
    const camera = await page.evaluate(() => window.probe349().cameraX);
    await mini.tap({ position: { x: 90, y: 25 } });
    await page.waitForFunction((x) => Math.abs(window.probe349().cameraX - x) > 10, camera);
    if (engine === 'chromium') {
      const zoom = await page.evaluate(() => window.probe349().zoom);
      const client = await page.context().newCDPSession(page);
      const touch = (x) => ({ x, y: 165 });
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(270), touch(390)] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(220), touch(440)] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForFunction((zoom) => window.probe349().zoom > zoom && visualViewport.scale === 1, zoom);
      measures[key].pinch = await page.evaluate(() => window.probe349().zoom);
    }
    for (const [w, h] of [[width, height - 45], [height, width], [width, height]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction(([w, h]) => {
        const field = document.querySelector('#field');
        return field.width === w * devicePixelRatio && field.height === h * devicePixelRatio;
      }, [w, h], { timeout: 5000 });
      assert.equal(await page.locator('#orientation-guard').isVisible(), h > w);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const resized = await measure();
      verify(resized, w, h, h < w);
      (measures[key].resizes ??= []).push(resized);
    }
    if (phase.startsWith('apres')) {
      await page.locator('#pause').tap();
      await checkDialog('.pause-panel');
      measures[key].dialogs = dialogs;
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await writeFile(new URL(`${engine}-${phase}.json`, output), JSON.stringify(measures, null, 2) + '\n');
  await browser?.close();
  server.close();
}
