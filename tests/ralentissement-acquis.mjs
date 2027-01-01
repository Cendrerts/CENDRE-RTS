import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { command } from '../lib/match.mjs';
import { SPELLS } from '../public/game/equilibrage.js';
import { panelModel } from '../public/game/panel.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const level = SPELLS.ralentissement.level;
const mirror = Sim.create({ factions: ['rats', 'rats'] });
for (const upgrades of mirror.upgrades) {
  assert.equal(upgrades.ralentissement, level);
  delete upgrades.ralentissement;
}
delete mirror.upgrades[0].recherches;
mirror.upgrades[0].recherche = { id: 'ralentissement', cout: 150, readyAt: 40 };
const restored = Sim.restore(Sim.serialize(mirror));
assert.deepEqual(restored.upgrades.map(team => team.ralentissement), [level, level]);
assert.deepEqual(restored.upgrades[0].recherches, []);
assert.equal(Object.hasOwn(restored.upgrades[0], 'recherche'), false);
assert.equal(restored.rubies[0], mirror.rubies[0] + 150);

const state = Sim.create();
const rats = 1;
assert.deepEqual(state.upgrades[0], { attaque: 0, defense: 0, recherches: [] });
assert.equal(state.upgrades[rats].ralentissement, level);
assert.equal(SPELLS.poison.previous, 'ralentissement');
state.rubies[rats] = 1000;
state.bases[rats].niveau = 3;
const altar = state.slots[rats][0];
assert(Sim.construct(state, rats, 'autel_peste', altar.baseId, altar.id));
state.time = altar.batiment.readyAt;

const source = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
const functions = ['buildingPages', 'researchPage'].map(name => {
  const start = source.indexOf('function ' + name + '(');
  return source.slice(start, source.indexOf('\n}', start) + 2);
});
const buildingPages = runInNewContext(functions.join('\n') + '\nbuildingPages', {
  Sim, SPELLS, state, player: rats,
  recruitControls: () => [],
  openedRallyBuildingId: () => null,
  page: (title, items) => ({ title, items }),
  order: (name, action) => action,
  iconSvg: () => '',
  spellResearchEffects: { poison: '' },
});
const model = panelModel(state, rats, new Set(), { producerId: altar.id });
const spells = buildingPages(model).find(page => page.title === 'Sorts');
assert.deepEqual(Array.from(spells.items, item => item.id), ['poison']);

assert(Sim.recruit(state, 'mage', rats, altar.id));
for (let tick = 0; tick < 1200 && state.queues[rats].length; tick++) {
  Sim.tick(state, 0.05);
}
const shaman = state.units.find(unit => unit.team === rats && unit.type === 'mage');
assert(shaman);
Sim.spawn(state, 'knight', 0);
const enemy = state.units.at(-1);
Object.assign(enemy, { x: shaman.x + 60, y: shaman.y });
Sim.visibility(state);
const cast = spell => command(state, rats, spell === 'poison' ? {
  kind: 'castAbility', ability: spell, ids: [shaman.id], x: enemy.x, y: enemy.y,
} : {
  kind: 'castSpell', spell, casterIds: [shaman.id], targetId: enemy.id,
});
cast('ralentissement');
assert.equal(enemy.slowUntil, state.time + SPELLS.ralentissement.effectDuration);
assert.equal(state.teamAbilityReadyAt[rats].ralentissement, state.time + SPELLS.ralentissement.cooldown);
assert.throws(() => cast('ralentissement'), /Recharge/);
assert.throws(() => cast('poison'), /Recherche/);
command(state, rats, { kind: 'research', id: 'poison' });
state.time = state.upgrades[rats].recherches[0].readyAt - 0.05;
Sim.tick(state, 0.05);
cast('poison');
for (let tick = 0; tick < 40; tick++) Sim.tick(state, 0.05);
assert.equal(enemy.poisonUntil, state.time + SPELLS.poison.effectDuration);
