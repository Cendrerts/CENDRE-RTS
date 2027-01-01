import assert from 'node:assert/strict';
import { createAI } from '../public/game/ai.js';
import { CendreSim as Sim } from '../public/game/sim.js';

function bataille(difficulte, gardes = false, x = 1810) {
  const state = Sim.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.caches = [];
  state.watchtowers = [];
  state.rubies[1] = 0;
  const ia = createAI(1, difficulte);
  function rang(team, type, nombre, x) {
    return Array.from({ length: nombre }, (_, i) => {
      Sim.spawn(state, type, team);
      const y = 1110 + (i - (nombre - 1) / 2) * 30;
      return Object.assign(state.units.at(-1), { x, y, path: [], hold: team === 0 });
    });
  }
  const rats = rang(1, 'knight', 8, x);
  const bouchers = rang(0, 'archer', 6, gardes ? 2410 : 2010);
  const rempart = gardes ? rang(0, 'knight', 4, 1950) : [];
  Sim.visibility(state);
  if (gardes) assert(rempart.some(garde => Sim.canSee(state, 1, garde)));
  return { state, ia, rats, bouchers };
}

function ruees(difficulte, gardes) {
  const { state, ia, rats } = bataille(difficulte, gardes);
  const visees = [];
  let bond = false;
  let recharge = state.teamAbilityReadyAt?.[1]?.ruee;
  for (let tick = 0; tick < 60; tick++) {
    ia.update(state);
    if (state.teamAbilityReadyAt?.[1]?.ruee !== recharge) {
      recharge = state.teamAbilityReadyAt?.[1]?.ruee;
      assert.equal(recharge, state.time + 20);
      visees.push(rats[0].casting.aim);
    }
    Sim.tick(state, 0.05);
    if (rats.some(rat => rat.leap)) bond = true;
  }
  assert.equal(bond, visees.length > 0);
  return visees;
}

assert.deepEqual(ruees('normal', false), [{ x: 2010, y: 1110 }]);
assert.deepEqual(ruees('normal', true), []);
assert.deepEqual(ruees('facile', false), []);

// À égalité, la moitié des Éboueurs prêts suffit.
for (const proches of [3, 4]) {
  const { state, ia, rats } = bataille('normal', false, 1870);
  for (const rat of rats.slice(proches)) rat.x -= 160;
  Sim.tick(state, 0.05);
  Sim.visibility(state);
  ia.update(state);
  assert.equal(Boolean(rats[0].casting), proches === 4);
}

// Le préavis couvre soit un Éboueur en bord de rang, soit le point visé.
for (const [x, y] of [[1870, 1005], [2010, 1110]]) {
  const { state, ia, rats, bouchers } = bataille('normal', false, 1870);
  assert(bouchers.some(boucher => Sim.canSee(state, 1, boucher)));
  const shape = { x, y, radius: 40, halfAngle: Math.PI };
  bouchers[0].casting = { shape, start: 0, end: 1 };
  ia.update(state);
  assert.equal(rats[0].retreat, x === 1870);
  assert(rats.every(rat => !rat.casting));
}

console.log('PASS : Ruée dès Normal, hors esquive et zone annoncée.');
