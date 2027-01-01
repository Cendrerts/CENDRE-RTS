import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { CendreSim as Sim } from '../public/game/sim.js';
import { CAPACITES } from '../public/game/equilibrage.js';
import { abilityCard } from '../public/game/action-cards.js';
import { orderIds } from '../public/game/selection.js';

const source = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
function handler(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const ui = vm.createContext({
  Sim, CAPACITES, abilityCard, orderIds, player: 0,
  attackMoveArmed: false, patrolArmed: false, queueArmed: false,
  attackCard: {}, kingFeastCard: {}, fieldKitchenCard: {}, actionCardValues: {},
  net: false, running: true, paused: false,
  iconSvg: name => name,
  fieldKitchenReason: () => null,
  scale: 1,
  fieldDoubleTap: { reset() {} },
  world: point => point,
  cancelRally() {},
  notify() {},
  resetSubmenu() {},
  updateUI() {},
});
const controls = source.slice(source.indexOf('const control = '), source.indexOf('const page = '));
const handlers = [
  'currentOrderIds', 'showUnitType', 'unitActions', 'unitAbilityControl', 'spellControl',
  'aimedAbility', 'aimedPoint', 'cooldownProgress', 'panelCommand', 'handleFieldTap', 'aimedEnemy',
];
vm.runInContext(controls + handlers.map(handler).join('\n'), ui);

function select(faction, ...types) {
  const state = Sim.create({ factions: [faction, 'rats'] });
  state.units = [];
  for (const type of types) Sim.spawn(state, type, 0);
  ui.state = state;
  ui.selected = new Set(state.units.map(unit => unit.id));
  ui.activeUnitType = null;
  ui.spellArmed = null;
}

function panel(second, third = null) {
  const actions = ui.unitActions({ units: ui.state.units });
  assert.deepEqual(Array.from(actions, item => item === null ? null : item.id),
    ['armyAttack', second, third, 'contextNext']);
  return actions[1];
}

select('cuistots', 'archer', 'archer', 'archer');
panel(null);
const testAbility = {
  id: 'essai',
  nom: 'Essai',
  icone: 'bouclier',
  unite: { type: 'archer', faction: 'cuistots' },
  famille: 'zone',
  cible: 'soi',
  portee: 0,
  rayon: 55,
  preavis: 0,
  recharge: 17,
  rechargeEquipe: true,
  effet: { type: 'degats', montant: 42 },
};
const originalLength = CAPACITES.length;
try {
  CAPACITES.push(testAbility);
  const button = panel('essaiAction');
  assert.equal(button.label, testAbility.nom);
  assert.equal(button.art, testAbility.icone);
  assert.equal(button.card.name, testAbility.nom);
  assert.match(button.card.duration, /Portée.*soi.*17 s par équipe/);
  assert.match(button.card.effect, /42/);
  button.activate();
  ui.state.time += 3;
  const cooling = panel('essaiAction');
  assert.ok(cooling.reason);
  assert.equal(cooling.duration, 17);
  assert.equal(cooling.progress, 3);
  CAPACITES.push({ ...testAbility, id: 'deux' }, { ...testAbility, id: 'trois' });
  panel('essaiAction', 'deuxAction');
  // Un sort visant une unité doit utiliser les Bouchers, même sans Chaman.
  CAPACITES.splice(originalLength, 3, {
    ...testAbility,
    famille: 'sort',
    cible: 'unite',
    portee: 200,
    rechargeEquipe: false,
  });
  select('cuistots', 'archer');
  const caster = ui.state.units[0];
  Sim.spawn(ui.state, 'knight', 1);
  const enemy = ui.state.units.at(-1);
  enemy.x = caster.x + 60;
  enemy.y = caster.y;
  Sim.visibility(ui.state);
  const initialHealth = enemy.hp;
  panel('essaiAction').activate();
  ui.handleFieldTap(enemy, 10);
  assert.ok(enemy.hp < initialHealth);
  assert.equal(caster.abilityReadyAt.essai, 17);
  assert.equal(panel('essaiAction').progress, 0);

  select('rats', 'archer');
  panel(null);
} finally {
  CAPACITES.splice(originalLength);
}

select('cuistots', 'mage', 'knight');
ui.showUnitType('knight');
assert.match(panel('shieldAction').reason, /Bouclier/);
ui.state.upgrades[0].bouclier = 1;
panel('shieldAction').activate();
assert.equal(panel('shieldAction').duration, CAPACITES.find(def => def.id === 'shield').recharge);
ui.showUnitType('mage');
assert.equal(panel('groupHealAction').label, 'Soin de groupe');

select('rats', 'mage');
const slow = panel('ralentissementAction', 'poisonAction');
assert.match(slow.card.duration, /Portée.*\d+ px/);
select('rats', 'knight', 'knight', 'mage');
ui.showUnitType('knight');
const rush = panel('rueeAction');
assert.equal(rush.label, 'Ruée de la horde');
rush.activate();
assert.equal(ui.spellArmed, 'ruee');
ui.handleFieldTap({ x: 1950, y: 1150, pointerType: 'touch' }, 10);
assert.equal(ui.spellArmed, null);
assert.deepEqual(ui.state.units.map(unit => unit.casting?.aim.y), [1110, 1110, undefined]);
assert.equal(panel('rueeAction').duration, 20);
select('cuistots', 'hero');
panel('fieldKitchenAction');
select('rats', 'hero');
panel('kingFeastAction');
console.log('Panneau des capacités par type, faction, ordre, fiche et recharge vérifié.');
