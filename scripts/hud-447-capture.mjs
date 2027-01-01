// Servir public/ sur le port 8765 avant la capture.
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const [width, height] of [[844, 390], [667, 375]]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true });
    await page.addInitScript(() => {
      localStorage.setItem('cendre-settings', JSON.stringify({ showPerformance: true }));
    });
    await page.route('**/game.js*', async route => {
      const response = await route.fetch();
      const source = await response.text();
      const body = source.replace('formatPerformance(fps, !!net, lastRtt)', 'formatPerformance(fps, true, 200)');
      await route.fulfill({ response, body });
    });
    await page.goto('http://127.0.0.1:8765/game/');
    await page.locator('#start').tap();
    await page.waitForSelector('#performancePing[data-quality="fair"]', { timeout: 8000 });
    await page.locator("#performanceFps").filter({ hasText: /\d+ FPS/ }).waitFor();
    await page.locator("#toast").waitFor({ state: "hidden" });
    const selectors = ['#performanceDisplay', '#feedback', '#pause', '#controlGroups', 'header .stats'];
    const boxes = await Promise.all(selectors.map(selector => page.locator(selector).boundingBox()));
    const [display, feedback, pause, groups, counters] = boxes;
    assert.ok(boxes.every(box => box && box.width > 0 && box.height > 0));
    assert.ok(display.x + display.width <= feedback.x, `${width}px — FPS et Retour`);
    assert.ok(feedback.x + feedback.width <= pause.x, `${width}px — Retour et Pause`);
    assert.ok(display.y + display.height <= groups.y, `${width}px — FPS et groupes`);
    assert.ok(counters.x + counters.width <= display.x, `${width}px — compteurs et FPS`);
    if (width === 844) await page.screenshot({ path: 'docs/performance-844x390.png' });
    await page.close();
  }
} finally {
  await browser.close();
}
