import assert from 'node:assert/strict';
import { jouerCompetences, mesurerBudget } from '../scripts/duel-budget.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';
import { CAPACITES } from '../public/game/equilibrage.js';
import { command, view, pack, unpack } from '../lib/match.mjs';

const definitions = CAPACITES.splice(0);
const options = { budgets: [300], paquet: true };
assert.deepEqual(mesurerBudget({ ...options, competences: true, esquive: true }), mesurerBudget(options));

CAPACITES.push(...definitions);

const zone = {
  id: 'givre',
  nom: 'Givre',
  unite: { type: 'mage', faction: 'cuistots' },
  famille: 'zone',
  cible: 'point',
  portee: 300,
  rayon: 80,
  preavis: 1,
  recharge: 2,
  rechargeEquipe: true,
  effet: { type: 'statut', statut: 'ralentissement', duree: 5 },
};
const cone = {
  ...zone,
  id: 'souffle',
  nom: 'Souffle',
  famille: 'cone',
  rayon: 200,
  angle: 90,
  rechargeEquipe: false,
  effet: { type: 'degats', montant: 40 },
};
CAPACITES.push(zone, cone);

function terrain() {
  const s = Sim.create();
  s.units = [];
  s.monsters = [];
  s.camps = [];
  return s;
}

function ajouter(s, team, x, y = 1100) {
  Sim.spawn(s, 'mage', team);
  const unit = s.units.at(-1);
  Object.assign(unit, { x, y, hold: true, cool: 100 });
  return unit;
}

function avancer(s, secondes) {
  for (let i = 0; i < secondes * 20; i++) Sim.tick(s, 0.05);
}

function ordre(units, ability = zone.id) {
  return { kind: 'castAbility', ids: units.map(unit => unit.id), ability, x: 2100, y: 1100 };
}

{
  const s = terrain();
  const mages = Array.from({ length: 10 }, (_, i) => ajouter(s, 0, 1800 + i * 25));
  const dedans = ajouter(s, 1, 2100);
  const dehors = ajouter(s, 1, 2250);
  const sorti = ajouter(s, 1, 2150);
  const entre = ajouter(s, 1, 2100, 1200);
  const cast = ordre(mages);
  assert.throws(() => command(s, 0, ordre([dedans])));
  const far = { ...cast, x: 2500 };
  assert.match(Sim.abilityStatus(s, 0, far).reason, /portée/);
  const distant = unpack(pack(s));
  command(distant, 0, far);
  assert.equal(Sim.abilitySignals(distant).length, 0);
  assert.equal(distant.units.find(unit => unit.id === mages.at(-1).id).pendingPoint.x, far.x);
  command(s, 0, cast);
  assert.ok(mages.at(-1).casting);
  assert.throws(() => command(s, 0, ordre([mages[0]])), /recharge/);
  assert.equal(Sim.abilitySignals(s).length, 1);
  Sim.visibility(s);
  const copie = unpack(pack(s));
  for (const team of [0, 1]) {
    assert.deepEqual(view(copie, team).abilitySignals, Sim.abilitySignals(s));
  }
  copie.visible[1].fill(0);
  assert.equal(view(copie, 1).abilitySignals, undefined);
  Sim.order(s, [mages.at(-1).id], 1800, 1100);
  avancer(s, 0.5);
  assert.equal(mages.at(-1).x, 2025);
  assert.equal(dedans.slowUntil, undefined);
  Sim.steer(s, [sorti.id], 1, 0);
  Sim.steer(s, [entre.id], 0, -1);
  avancer(s, 0.5);
  assert.ok(sorti.x > 2180);
  assert.equal(dedans.slowUntil, 6);
  assert.equal(entre.slowUntil, 6);
  for (const unit of [dehors, sorti, ...mages]) assert.equal(unit.slowUntil, undefined);
  avancer(s, 0.95);
  assert.ok(Sim.castAbility(s, 0, cast));
  avancer(s, 0.05);
  assert.equal(Sim.castAbility(s, 0, cast), null);
  avancer(s, 1);
  assert.ok(Math.abs(dedans.slowUntil - 8) < 1e-9);
}

{
  const s = terrain();
  const mage = ajouter(s, 0, 1950);
  const autre = ajouter(s, 0, 1900);
  const allie = ajouter(s, 0, 2050);
  const dedans = ajouter(s, 1, 2100);
  const derriere = ajouter(s, 1, 1850);
  const cote = ajouter(s, 1, 2000, 1200);
  const loin = ajouter(s, 1, 2200);
  const base = s.bases[1];
  Object.assign(base, { x: 2080, y: 1100 });
  const pv = base.hp;
  const cast = ordre([mage], cone.id);
  assert.equal(Sim.castAbility(s, 0, cast), null);
  avancer(s, 1);
  assert.equal(dedans.hp, dedans.max - 40);
  for (const unit of [allie, derriere, cote, loin]) assert.equal(unit.hp, unit.max);
  assert.equal(base.hp, pv);
  assert.ok(Sim.castAbility(s, 0, cast));
  assert.equal(Sim.castAbility(s, 0, ordre([autre], cone.id)), null);
  autre.hp = 0;
  avancer(s, 1);
  assert.equal(dedans.hp, dedans.max - 40);
  assert.equal(Sim.abilitySignals(s).length, 0);
  assert.equal(Sim.castAbility(s, 0, cast), null);
}

{
  const s = terrain();
  const mage = ajouter(s, 0, 1900);
  const isole = ajouter(s, 1, 1950);
  const groupe = [ajouter(s, 1, 2100), ajouter(s, 1, 2170)];
  const armees = [[mage], [isole, ...groupe]];
  const esquives = new Map();
  jouerCompetences(s, armees, esquives);
  assert.equal(mage.casting.shape.x, 2100);
  avancer(s, 0.75);
  jouerCompetences(s, armees, esquives);
  assert.equal(esquives.size, 0);
  avancer(s, 0.05);
  jouerCompetences(s, armees, esquives);
  assert.deepEqual([...esquives.keys()], groupe);
  assert.ok(groupe.every(unite => unite.manual));
  avancer(s, 0.2);
  jouerCompetences(s, armees, esquives);
  assert.equal(esquives.size, 0);
  assert.equal(groupe[1].slowUntil, undefined);
  assert.ok(groupe.every(unite => !unite.manual && unite.attackDestination));
}

{
  const s = terrain();
  const mage = ajouter(s, 0, 2000);
  const cible = ajouter(s, 1, 2000, 1200);
  Sim.visibility(s);
  cone.cible = 'unite';
  cone.recherche = 'bouclier';
  const cast = { ...ordre([mage], cone.id), targetId: cible.id };
  assert.match(Sim.castAbility(s, 0, cast), /Recherche/);
  s.upgrades[0].bouclier = 1;
  assert.equal(Sim.castAbility(s, 0, cast), null);
  avancer(s, 1);
  assert.equal(cible.hp, cible.max - 40);
  zone.cible = 'soi';
  zone.effet = { type: 'statut', statut: 'poison', duree: 1 };
  cible.y = 1150;
  assert.equal(Sim.castAbility(s, 0, { ability: zone.id, ids: [mage.id] }), null);
  avancer(s, 2);
  assert.equal(cible.poisonUntil, undefined);
  assert.ok(Math.abs(cible.hp - (cible.max - 50)) < 1e-9);
}

CAPACITES.splice(-2);
console.log('PASS : capacités en données, préavis, recharges et visibilité réseau.');
