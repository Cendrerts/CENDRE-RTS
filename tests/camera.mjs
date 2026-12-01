import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { minimapToWorld, clampCamera, attackDirection, groupAttackAlerts, latestTeamAttack, groupCenter, initCameraShortcuts } from '../public/game/camera.js';
import { CendreSim as Sim } from '../public/game/sim.js';
import { view } from '../lib/match.mjs';

assert.deepEqual(minimapToWorld(70, 40, 140, 80, 2400, 1600), { x: 1200, y: 800 });
assert.deepEqual(minimapToWorld(-10, 100, 140, 80, 2400, 1600), { x: 0, y: 1600 });
for (const zoom of [1, 3.5]) {
  const width = 844;
  const height = 390;
  const scale = Math.max(width / 2400, height / 1600) * zoom;
  const low = clampCamera(-10000, -10000, width, height, scale, 2400, 1600);
  const high = clampCamera(10000, 10000, width, height, scale, 2400, 1600);
  assert.ok(Math.abs((low.x - width / scale / 2) * scale + width / 4) < 1e-9);
  assert.ok(Math.abs((low.y - height / scale / 2) * scale + height / 4) < 1e-9);
  assert.ok(Math.abs((high.x + width / scale / 2 - 2400) * scale - width / 4) < 1e-9);
  assert.ok(Math.abs((high.y + height / scale / 2 - 1600) * scale - height / 4) < 1e-9);
  assert.deepEqual(clampCamera(1200, 800, width, height, scale, 2400, 1600), { x: 1200, y: 800 });
}
const camera = { x: 1000, y: 1000 };
assert.equal(attackDirection(camera, camera, 844, 390, 1), null);
for (const [x, y, angle] of [[2000, 1000, 0], [0, 1000, Math.PI], [1000, 2000, Math.PI / 2], [1000, 0, -Math.PI / 2]]) {
  const direction = attackDirection({ x, y }, camera, 844, 390, 1);
  assert.equal(direction.angle, angle);
  assert.ok(direction.x >= 24 && direction.x <= 820);
  assert.ok(direction.y >= 24 && direction.y <= 366);
}
const diagonal = attackDirection({ x: 2000, y: 2000 }, camera, 844, 390, 1);
assert.equal(diagonal.angle, Math.PI / 4);
assert.equal(diagonal.y, 366);
let alerts = groupAttackAlerts([], { x: 100, y: 100 }, 0);
alerts = groupAttackAlerts(alerts, { x: 110, y: 120 }, 4.999);
assert.equal(alerts.length, 1);
assert.equal(alerts[0].time, 0);
alerts = groupAttackAlerts(alerts, { x: 600, y: 100 }, 4.999);
assert.equal(alerts.length, 2);
alerts = groupAttackAlerts(alerts, { x: 100, y: 100 }, 5);
assert.equal(alerts.length, 2);
assert.equal(alerts.find((alert) => alert.x === 100).time, 5);

const state = Sim.create();
const base = state.bases[0];
const viewportWidth = 844;
const viewportHeight = 390;
const edgeBase = { x: 200, y: base.y };
const gameSource = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
const layoutSource = gameSource.slice(gameSource.indexOf('function layout('), gameSource.indexOf('function resize('));
const wheelSource = gameSource.slice(gameSource.indexOf('function wheelCamera('), gameSource.indexOf('let tapFlash'));
const zoomLimitsSource = gameSource.match(/^const (?:minZoom|maxZoom) = .*;$/gm).join('\n');
for (const { deltaY, deltaMode, ctrlKey, startZoom, expectedZoom } of [
  { deltaY: -100, deltaMode: 0, ctrlKey: false, startZoom: 2, expectedZoom: 2 * 1.15 },
  { deltaY: 100, deltaMode: 0, ctrlKey: false, startZoom: 2, expectedZoom: 2 / 1.15 },
  { deltaY: -3, deltaMode: 1, ctrlKey: false, startZoom: 2, expectedZoom: 2 * 1.15 },
  { deltaY: 1, deltaMode: 2, ctrlKey: false, startZoom: 2, expectedZoom: 2 / 1.15 },
  { deltaY: -12.5, deltaMode: 0, ctrlKey: true, startZoom: 2, expectedZoom: 2 * 1.15 ** 0.125 },
  { deltaY: -100, deltaMode: 0, ctrlKey: false, startZoom: 3.4, expectedZoom: 3.5 },
  { deltaY: 100, deltaMode: 0, ctrlKey: false, startZoom: 1.1, expectedZoom: 1 },
]) {
  const cursor = { x: 180, y: 280 };
  let wheelListener;
  let prevented = false;
  const cameraState = {
    cameraX: Sim.W / 2,
    cameraY: Sim.H / 2,
    viewWidth: viewportWidth,
    viewHeight: viewportHeight,
    W: Sim.W,
    H: Sim.H,
    zoom: startZoom,
    scale: 1,
    ox: 0,
    oy: 0,
    running: true,
    paused: false,
    fieldDoubleTap: { reset() {} },
    clampCamera,
    canvas: {
      addEventListener(name, listener, options) {
        assert.equal(name, 'wheel');
        assert.equal(options.passive, false);
        wheelListener = listener;
      },
      getBoundingClientRect() {
        return { left: 22, top: 17 };
      },
    },
  };
  runInNewContext(zoomLimitsSource + '\n' + layoutSource + wheelSource + 'layout();', cameraState);
  const worldX = (cursor.x - cameraState.ox) / cameraState.scale;
  const worldY = (cursor.y - cameraState.oy) / cameraState.scale;
  wheelListener({
    deltaY,
    deltaMode,
    ctrlKey,
    clientX: cursor.x + 22,
    clientY: cursor.y + 17,
    preventDefault() {
      prevented = true;
    },
  });
  assert.ok(prevented);
  assert.ok(Math.abs(cameraState.zoom - expectedZoom) < 1e-9);
  const screenX = worldX * cameraState.scale + cameraState.ox;
  const screenY = worldY * cameraState.scale + cameraState.oy;
  assert.ok(Math.hypot(screenX - cursor.x, screenY - cursor.y) <= 1);
}
const centerSource = gameSource.slice(gameSource.indexOf('function centerCamera('), gameSource.indexOf('function recentAttack('));
for (const [zoom, point] of [[1, edgeBase], [2.6, base]]) {
  const cameraState = {
    cameraX: 2000,
    cameraY: 1100,
    viewWidth: viewportWidth,
    viewHeight: viewportHeight,
    W: Sim.W,
    H: Sim.H,
    zoom,
    scale: 1,
    ox: 0,
    oy: 0,
    fieldDoubleTap: { reset() {} },
    clampCamera,
    point,
  };
  runInNewContext(layoutSource + centerSource + 'centerCamera(point);', cameraState);
  const { cameraX, cameraY, scale } = cameraState;
  const expected = clampCamera(point.x, point.y, viewportWidth, viewportHeight, scale, Sim.W, Sim.H);
  assert.ok(Math.hypot(cameraX - expected.x, cameraY - expected.y) * scale <= 5);
  if (zoom === 1) assert.ok((expected.x - point.x) * scale > 5);
  else assert.ok(Math.hypot(cameraX - base.x, cameraY - base.y) * scale <= 5);
}

const attacker = state.units.find((unit) => unit.team === 1);
const victim = state.units.find((unit) => unit.team === 0);
attacker.x = victim.x + 5;
attacker.y = victim.y;
attacker.type = 'archer';
attacker.harvest = null;
attacker.path = [];
attacker.retreat = false;
attacker.cool = 0;
victim.hold = true;
Sim.visibility(state);
attacker.target = victim;
Sim.tick(state, 0.05);
assert.ok(state.damageEvents.some((event) => event.team === 0));
assert.ok(view(state, 0).damageEvents.length > 0);
assert.ok(view(state, 0).damageEvents.every((event) => event.team === 0));
console.log('PASS: minimap conversion, camera bounds, attack direction, zone cooldown and shared damage events.');

const ownAttack = { team: 0, time: 10, x: 420, y: 500 };
const latestAttack = { team: 0, time: 12, x: 600, y: 900 };
const enemyAttack = { team: 1, time: 13, x: 5, y: 5 };
assert.equal(latestTeamAttack([latestAttack, ownAttack, enemyAttack], 0, 13), latestAttack);
assert.equal(latestTeamAttack([], 0, 41.999, latestAttack), latestAttack);
assert.equal(latestTeamAttack([], 0, 42, latestAttack), null);
assert.equal(latestTeamAttack([enemyAttack], 0, 13), null);
assert.equal(latestTeamAttack([], 1, 13, latestAttack), null);
assert.equal(latestTeamAttack([], 0, 0, latestAttack), null);
assert.equal(latestTeamAttack([ownAttack], 0, 11, latestAttack), ownAttack);
assert.deepEqual(groupCenter([{ x: 20, y: 80 }, { x: 40, y: 0 }, { x: 90, y: 40 }]), { x: 50, y: 40 });

function element() {
  return {
    children: [],
    append(child) {
      child.remove = () => {
        this.children = this.children.filter((entry) => entry !== child);
      };
      this.children.push(child);
    },
    setAttribute() {},
    addEventListener(name, listener) {
      assert.equal(name, 'click');
      this.click = () => {
        if (!this.disabled) listener();
      };
    },
  };
}

const body = element();
globalThis.document = { body, createElement: element };
try {
  const mine = state.mines[2];
  mine.depot = { hp: 100 };
  mine.owner = 0;
  const centers = [];
  let enabled = true;
  let attack = null;
  const refresh = initCameraShortcuts({
    enabled: () => enabled,
    bases: () => Sim.baseSites(state, 0),
    attack: () => attack,
    center: (point) => centers.push({ x: point.x, y: point.y }),
  });
  refresh();
  const [tray] = body.children;
  const [attackButton, mainButton, expansionButton] = tray.children;
  assert.equal(tray.children.length, 3);
  mainButton.click();
  expansionButton.click();
  attackButton.click();
  assert.deepEqual(centers, [
    { x: state.bases[0].x, y: state.bases[0].y },
    { x: mine.site.x, y: mine.site.y },
  ]);

  attack = latestAttack;
  refresh();
  attackButton.click();
  assert.deepEqual(centers.at(-1), { x: latestAttack.x, y: latestAttack.y });
  attack = null;
  refresh();
  assert.equal(attackButton.disabled, true);
  mine.owner = 1;
  expansionButton.click();
  refresh();
  assert.deepEqual(tray.children, [attackButton, mainButton]);
  enabled = false;
  mainButton.click();
  refresh();
  assert.equal(tray.hidden, true);
  assert.equal(centers.length, 3);
} finally {
  delete globalThis.document;
}
console.log('PASS: recent team attack, group centroid and local camera shortcut buttons.');
