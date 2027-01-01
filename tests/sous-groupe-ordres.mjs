import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { command } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';
import { bindActionCard } from '../public/game/action-cards.js';
import { finishDeckGesture, trackDeckMovement } from '../public/game/deck-gesture.js';
import { orderIds } from '../public/game/selection.js';
import { createControlGroups, assignGroup } from '../public/game/control-groups.js';
import { RealtimeClient } from '../public/game/realtime.js';
import { SPELLS, CAPACITES } from '../public/game/equilibrage.js';

function army(faction) {
  const state = Sim.create({ factions: [faction, 'cuistots'] });
  state.units = [];
  for (const [type, count] of [['knight', 10], ['mage', 5], ['archer', 3]]) {
    for (let index = 0; index < count; index++) {
      Sim.spawn(state, type, 0);
      Object.assign(state.units.at(-1), { x: 850 + index * 10, y: 850, path: [], hold: true });
    }
  }
  return state;
}

const rats = army('rats');
const selected = new Set(rats.units.map((unit) => unit.id));
const mages = rats.units.filter((unit) => unit.type === 'mage');
const others = rats.units.filter((unit) => unit.type !== 'mage');
const untouched = structuredClone(others);
const expected = mages.map((unit) => unit.id);
assert.equal(expected.length, 5);
assert.equal(others.length, 13);
Sim.spawn(rats, 'knight', 1);
const enemy = rats.units.at(-1);
Object.assign(enemy, { x: 950, y: 850 });
Sim.visibility(rats);

const client = new RealtimeClient();
client.connected = true;
const sent = [];
client.socket = {
  readyState: 1,
  authenticated: true,
  send(message) {
    sent.push(JSON.parse(message).cmd);
  },
};

// Exécuter les gestionnaires du client sans DOM, avec une socket en mémoire.
const source = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
function handler(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const hold = {};
const ui = vm.createContext({
  Sim, SPELLS, CAPACITES, orderIds, selected, state: rats, player: 0, activeUnitType: null,
  running: true, paused: false, net: true, scale: 1, buildGhost: null,
  spellArmed: null, rallyArmed: false, attackMoveArmed: false, patrolArmed: false, queueArmed: false,
  attackCard: {}, spellResearchEffects: {}, groupHealCard: {}, shieldCard: {},
  fieldDoubleTap: { reset() {} },
  world: (point) => point,
  motion: { position: (unit) => unit },
  performance,
  resolveTap: (state, team, recipients, point) => {
    assert.deepEqual([...recipients], ui.net ? expected : [...selected]);
    return point.target ? { kind: 'attack', target: point.target } : { kind: 'move' };
  },
  sendCommand(action) {
    assert.ok(client.command(action, sent.length + 1));
  },
  $: () => hold,
  iconSvg: (name) => name,
  resetSubmenu() {},
  syncAttackButtons() {},
  showOrderFeedback() {},
  cancelRally() {},
  updateUI() {},
  notify() {},
});
const handlers = ['handleFieldPointer', 'updateSpellPointer', 'pointAbility', 'aimedPoint', 'pruneSelection', 'replaceSelection', 'currentOrderIds', 'showUnitType', 'aimedEnemy', 'handleFieldTap',
  'extraOrders', 'spellControl', 'unitActions', 'panelCommand', 'unitAbilityControl', 'cooldownProgress'];
const controls = source.slice(source.indexOf('const control = '), source.indexOf('const page = '));
const holdHandler = source.slice(source.indexOf("$('#hold').onclick"), source.indexOf('function applySettings('));
vm.runInContext(controls + holdHandler + handlers.map(handler).join('\n'), ui);
ui.showUnitType('mage');

function issue(activate, check) {
  const before = sent.length;
  activate();
  assert.equal(sent.length, before + 1);
  const received = sent.at(-1);
  assert.deepEqual(received.ids, expected);
  command(rats, 0, received);
  assert.ok(mages.every(check), received.kind);
  assert.deepEqual(others, untouched, received.kind);
}

const tap = () => ui.handleFieldTap({ x: 1050, y: 850 }, 10);
const [patrol, queue, , stop] = ui.extraOrders();
issue(tap, (unit) => unit.retreat && unit.path.length);
ui.attackMoveArmed = true;
issue(tap, (unit) => unit.attackDestination && !unit.retreat);
issue(() => ui.handleFieldTap({ x: enemy.x, y: enemy.y, target: enemy }, 10), (unit) => unit.target === enemy);
issue(stop.activate, (unit) => !unit.path.length && !unit.target && !unit.hold);
issue(hold.onclick, (unit) => unit.hold);
patrol.activate();
issue(tap, (unit) => unit.patrol?.points.length === 2);
queue.activate();
issue(tap, (unit) => unit.orderQueue.length === 1);
issue(() => ui.handleFieldTap({ x: 1150, y: 850 }, 10), (unit) => unit.orderQueue.length === 2);
const main = ui.unitActions({ units: rats.units });
assert.equal(main[1].reason, null);
assert.equal(main[1].detail, null);
assert.equal(main[1].readyCount, 5);
assert.equal(main[2].reason, "Recherche à l'Autel");
assert(!main.some((item) => item?.id === 'scavengeAction'));
const scavenge = ui.extraOrders().find((item) => item?.id === 'scavengeAction');
issue(scavenge.activate, (unit) => unit.scavengeDisabled);
rats.upgrades[0].poison = 1;
const poison = ui.spellControl('poison');
assert.equal(poison.readyCount, 5);
assert.equal(poison.reason, null);
ui.scale = 2;
ui.attackMoveArmed = true;
poison.activate();
assert.equal(ui.attackMoveArmed, false);
assert.equal(ui.spellArmed, 'poison');
const beforeCast = sent.length;
assert.equal(ui.aimedEnemy([enemy], enemy.x + 20, enemy.y + 20, 'touch'), enemy);
assert.equal(ui.aimedEnemy([enemy], enemy.x + 21, enemy.y + 20, 'touch'), null);
ui.spellArmed = 'ralentissement';
ui.handleFieldTap({ x: enemy.x + 21, y: enemy.y }, 10);
assert.equal(sent.length, beforeCast);
assert.equal(ui.spellArmed, 'ralentissement');
// Le bouton garde la capture du pointeur pendant le glissé.
const deckEvents = {};
const buttonEvents = {};
const canvas = {
  setPointerCapture() {},
  getBoundingClientRect: () => ({ left: 0, top: 0 }),
};
const button = {
  id: 'poisonAction',
  isConnected: true,
  addEventListener(type, callback) { buttonEvents[type] = callback; },
  closest: selector => selector.startsWith('button') ? button : null,
  hasPointerCapture: () => true,
  setPointerCapture() {},
  getAttribute: () => null,
  hasAttribute: () => false,
  classList: { add() {}, remove() {} },
};
Object.assign(ui, {
  canvas, trackDeckMovement, finishDeckGesture, isolatedPortrait: null,
  commandDeck: { addEventListener(type, callback) { deckEvents[type] = callback; } },
  document: { elementFromPoint: (x, y) => y < 300 ? canvas : button },
  spellPointer: { active: false },
  world: event => ({ x: 750 + event.clientX / 2, y: 770 + event.clientY / 2 }),
  applyDeckSwipe(gesture) { assert(['tap', 'none'].includes(gesture)); },
});
vm.runInContext(source.slice(source.indexOf('let deckSwipe ='), source.indexOf('panelRoot = document.createElement')), ui);
let cards = 0;
bindActionCard(button, () => cards++, () => {}, poison.activate, { holdDelay: 5 });
function touch(clientX, clientY) {
  return { target: button, pointerId: 1, isPrimary: true, button: 0, pointerType: 'touch', clientX, clientY };
}
function deckTouch(type, x = 700, y = 350) {
  const event = touch(x, y);
  deckEvents[type](event);
  buttonEvents[type](event);
}
deckTouch('pointerdown');
deckTouch('pointermove', 688);
assert(!ui.spellPointer.active);
await new Promise(resolve => setTimeout(resolve, 15));
assert.equal(cards, 1);
deckTouch('pointerup');
assert.equal(ui.spellArmed, null);
deckTouch('pointerdown');
deckTouch('pointermove', 687);
assert(ui.spellPointer.active);
deckTouch('pointermove', 400, 200);
assert.equal(ui.spellPointer.x, 400);
deckTouch('pointerup');
assert.equal(ui.spellArmed, null);
assert.equal(sent.length, beforeCast);
deckTouch('pointerdown');
deckTouch('pointermove', 400, 200);
assert.equal(sent.length, beforeCast);
deckTouch('pointerup', 400, 200);
assert.deepEqual(sent.at(-1), { kind: 'castAbility', ability: 'poison', ids: expected, x: enemy.x, y: enemy.y });
deckTouch('pointerdown');
deckTouch('pointerup');
ui.handleFieldPointer(touch(360, 170), 'down');
assert(ui.spellPointer.active);
ui.handleFieldPointer(touch(400, 200), 'move');
assert.equal(sent.length, beforeCast + 1);
ui.handleFieldPointer(touch(400, 200), 'up');
assert.equal(sent.length, beforeCast + 2);
assert.equal(ui.spellArmed, null);
assert.deepEqual(sent.at(-1), { kind: 'castAbility', ability: 'poison', ids: expected, x: enemy.x, y: enemy.y });
command(rats, 0, sent.at(-1));
button.id = 'ralentissementAction';
deckTouch('pointerdown');
deckTouch('pointermove', 400, 200);
assert.equal(ui.spellArmed, 'ralentissement');
deckTouch('pointerup', 400, 200);
assert.deepEqual(sent.at(-1), { kind: 'castSpell', spell: 'ralentissement', casterIds: expected, targetId: enemy.id });
assert.equal(ui.spellControl('poison').readyCount, 0);
ui.scale = 1;
const groups = createControlGroups();
assignGroup(groups, 1, ui.currentOrderIds(), rats.units, 0);
assert.deepEqual(groups[1], expected);
assert.deepEqual(others, untouched);
ui.showUnitType('mage');
assert.equal(ui.currentOrderIds().length, 18);
ui.showUnitType('mage');
ui.showUnitType(null);
const all = ui.currentOrderIds();
assert.equal(all.length, 18);
ui.net = false;
queue.activate();
tap();
assert.ok([...mages, ...others].every((unit) => unit.retreat && unit.path.length));

ui.showUnitType('mage');
others[0].hp = 0;
mages[0].hp = 0;
ui.pruneSelection();
assert.deepEqual(ui.currentOrderIds(), expected.slice(1));
for (const mage of mages) mage.hp = 0;
ui.pruneSelection();
assert.equal(ui.activeUnitType, null);
assert.equal(ui.currentOrderIds().length, 12);
ui.showUnitType('archer');
ui.replaceSelection(new Set(ui.selected));
assert.equal(ui.activeUnitType, null);

const cooks = army('cuistots');
cooks.upgrades[0].bouclier = 1;
const brigade = new Set(cooks.units.map((unit) => unit.id));
ui.state = cooks;
ui.net = false;
ui.replaceSelection(brigade);
for (const ability of ['groupHeal', 'shield']) {
  const required = SPELLS[ability].unit;
  for (const active of ['archer', 'mage', 'knight']) {
    ui.showUnitType(active);
    const button = ui.unitActions({ units: cooks.units }).find((item) => item?.id === ability + 'Action');
    if (active !== required) {
      assert.equal(button, undefined);
      continue;
    }
    button.activate();
    for (const unit of cooks.units) {
      assert.equal(unit[ability + 'ReadyAt'] > 0, unit.type === required);
    }
  }
}
console.log('Sous-groupes : ordres, envois en duel, groupe 2, Tous et capacités vérifiés.');
