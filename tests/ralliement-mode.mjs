import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CendreSim as Sim } from '../public/game/sim.js';
import { resolveTap, isEmptyTap } from '../public/game/tap.js';
import { orderIds, createFieldDoubleTap, selectedProducers, selectedRallyCommand, selectedRecruitCommand } from '../public/game/selection.js';
import { panelModel, paginateActions } from '../public/game/panel.js';

// Comme order-feedback.mjs, exécuter les gestionnaires du jeu sans le DOM.
const source = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
function gameFunction(name) {
  const start = source.indexOf('function ' + name + '(');
  assert(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}

const state = Sim.create();
state.rubies[0] = 9999;
for (let index = 0; index < 2; index++) {
  assert(Sim.construct(state, 0, Sim.BUILDINGS[0][0].id));
}
const [first, second] = state.slots[0].filter(slot => slot.occupe);
state.time = first.batiment.readyAt;
const unit = state.units.find(candidate => candidate.team === 0);
Object.assign(unit, { x: 850, y: 430 });
Sim.visibility(state);
const ground = { x: 710, y: 430 };
const original = { x: 720, y: 440 };
first.rally = { ...original };
let toast;
const ui = vm.createContext({
  state, Sim, orderIds, activeUnitType: null, resolveTap, isEmptyTap, selectedProducers, selectedRallyCommand, selectedRecruitCommand, paginateActions,
  player: 0, selected: new Set(), scale: 1, running: true, paused: false, net: false,
  attackMoveArmed: false, patrolArmed: false, spellArmed: null, rallyArmed: false, buildGhost: null,
  fieldDoubleTap: createFieldDoubleTap(), portraitTap: createFieldDoubleTap(),
  performance, world: point => point,
  notify(message) {
    toast = message;
  },
  updateUI() {},
  revealDeckSelection() {},
  playSelectionVoice() {},
  closeOrderPage() {},
  iconSvg: name => name,
  buildingPortrait() {},
  rankCard() {},
  researchPage: title => ({ title, items: [] }),
  portraitFor() {},
  unitCard() {},
  SPELLS: {},
});
const functions = ['currentOrderIds', 'replaceSelection', 'clearSelection', 'cancelRally', 'toggleRally', 'openedRallyBuildingId',
  'handleFieldTap', 'buildingPages', 'panelCommand', 'recruitControls', 'recruitReasonText'];
const controls = source.slice(source.indexOf('const control = '), source.indexOf('let pageIndex = '));
vm.runInContext(controls + functions.map(gameFunction).join('\n'), ui);

function select(...slots) {
  ui.selected.clear();
  ui.panelContext = { producerId: slots[0].id, producerIds: slots.map(slot => slot.id) };
}
function button() {
  const model = panelModel(state, 0, ui.selected, ui.panelContext);
  const pages = ui.buildingPages(model);
  if (model.art === 'base') {
    assert.equal(pages.length, 2);
    assert(pages.every(page => page.items.length <= 3));
  }
  const actions = pages.flatMap(page => page.items);
  const rally = actions.find(item => item.id === 'rallyAction');
  assert.equal(rally.label, 'Ralliement');
  assert.equal(rally.art, 'rally');
  assert.equal(rally.pressed, ui.rallyArmed);
  return rally;
}
function tap(point) {
  ui.handleFieldTap(point, 80);
}

select(first);
tap(unit);
assert.deepEqual([...ui.selected], [unit.id]);
assert.deepEqual(first.rally, original);
select(first);
tap(ground);
assert.deepEqual(Object.keys(ui.panelContext), []);
assert.deepEqual(first.rally, original);

select(first);
ui.attackMoveArmed = true;
button().activate();
assert.equal(ui.attackMoveArmed, false);
assert.equal(toast, 'Ralliement · Touchez la carte');
assert(button().pressed);
tap(ground);
assert.deepEqual(first.rally, ground);
assert(!button().pressed);
tap(unit);
assert.deepEqual([...ui.selected], [unit.id]);
assert.deepEqual(first.rally, ground);

select(first);
button().activate();
tap(state.mines[0]);
assert.deepEqual(first.rally, { mineIndex: 0 });
assert(!button().pressed);
button().activate();
tap(unit);
assert.deepEqual(first.rally, { unitId: unit.id });
assert(!button().pressed);

button().activate();
button().activate();
assert.equal(toast, 'Ralliement annulé');
assert(!button().pressed);
tap(ground);
assert.deepEqual(first.rally, { unitId: unit.id });
select(first);
button().activate();
tap(second);
assert.equal(ui.panelContext.producerId, second.id);
assert.equal(toast, 'Ralliement annulé');
assert(!button().pressed);
assert.deepEqual(first.rally, { unitId: unit.id });
assert(!second.rally);

select(first, second);
button().activate();
tap(ground);
assert.deepEqual(first.rally, ground);
assert.deepEqual(second.rally, ground);
assert(!button().pressed);

ui.panelContext = { baseId: 'main_0' };
button().activate();
tap(ground);
assert.deepEqual(state.bases[0].rally, ground);
assert(!button().pressed);

// En duel, attendre la réponse du serveur avant de modifier le ralliement.
select(first, second);
ui.net = true;
const commands = [];
ui.sendCommand = command => commands.push(structuredClone(command));
button().activate();
tap(unit);
assert.deepEqual(commands, [{
  kind: 'setRally',
  buildingIds: [first.id, second.id],
  unitId: unit.id,
  x: unit.x,
  y: unit.y,
}]);
assert(!button().pressed);
assert.deepEqual(first.rally, ground);
assert.deepEqual(second.rally, ground);
