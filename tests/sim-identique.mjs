import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pack } from '../lib/match.mjs';
import { CendreSim as Sim } from '../public/game/sim.js';
import { REGEN } from '../public/game/equilibrage.js';
import { createAI } from '../public/game/ai.js';
import { createMatch } from '../scripts/ia-diagnostic.mjs';
import { loadedScenario } from '../scripts/render-scenario.mjs';

function stableMelee(Simulation) {
  const state = Simulation.create();
  state.units = [];
  const spacing = 2 * Simulation.MOVING_RADII.knight - 0.5;
  for (const team of [0, 1]) {
    Simulation.spawn(state, 'knight', team);
    const unit = state.units.at(-1);
    unit.x = 2010 + team * spacing;
    unit.y = 1110;
  }
  Simulation.visibility(state);
  Simulation.tick(state, 1 / 20);
  return state.units.every(unit => unit.lastAttackAt != null && unit.x === 2010 + unit.team * spacing);
}

function buildingVision(Simulation) {
  const state = Simulation.create();
  state.units = [];
  state.watchtowers = [];
  const slot = state.slots[0][0];
  slot.occupe = true;
  slot.batiment = { x: 1710, y: 1110, hp: 600, readyAt: 10 };
  Object.assign(state.mines[4], {
    x: 2010, y: 910, owner: 0, depot: true, site: { x: 2010, y: 1110, hp: 400 },
  });
  if (state.fieldKitchens) state.fieldKitchens[0] = { x: 2310, y: 1110, hp: 250 };
  Simulation.visibility(state);
  return state.visible[0];
}

function aiUsesKingFeast(Simulation, createController) {
  if (!createController || typeof Simulation.kingFeast !== 'function') return false;
  const state = Simulation.create();
  state.units = [];
  state.rubies = [0, 0];
  Simulation.spawn(state, 'hero', 1);
  const king = state.units.at(-1);
  for (const offset of [30, 60]) {
    Simulation.spawn(state, 'knight', 1);
    Object.assign(state.units.at(-1), { x: king.x + offset, y: king.y });
  }
  state.corpses = [0, 30, 60].map((offset, index) => ({
    id: 1000 + index,
    x: king.x + offset,
    y: king.y,
    team: 0,
    type: 'knight',
    expiresAt: state.time + 60,
  }));
  Simulation.visibility(state);
  createController(1, 'brutal', state).update(state);
  return Simulation.abilityState(state, 1).kingFeastReadyAt > state.time;
}

function aiCollectsCache(Simulation, createController) {
  if (!createController) return false;
  const state = Simulation.create();
  state.units = [];
  state.monsters = [];
  state.camps = [];
  state.watchtowers = [];
  state.rubies = [0, 0];
  state.time = 60;
  const controller = createController(0, 'normal');
  Simulation.spawn(state, 'knight', 0);
  controller.update(state);
  state.units = [];
  state.time = 180;
  const [cache, otherCache] = state.caches;
  otherCache.readyAt = Infinity;
  const base = state.bases[0];
  Simulation.spawn(state, 'knight', 0);
  const collector = state.units.at(-1);
  Object.assign(collector, { x: base.x + 110, y: base.y - 65 });
  controller.update(state);
  for (let tick = 0; tick < 480 && cache.readyAt <= state.time; tick++) {
    Simulation.tick(state, 0.125);
  }
  return state.cacheCollectedAt[0] !== null;
}

const directory = await mkdtemp(join(tmpdir(), 'cendre-sim-identique-'));
try {
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', 'origin/main', 'public/game/'], { encoding: 'utf8' }).trim().split('\n');
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    const source = execFileSync('git', ['show', `origin/main:${file}`]);
    await writeFile(join(directory, file.slice('public/game/'.length)), source);
  }
  await writeFile(join(directory, 'package.json'), '{"type":"module"}');
  const { CendreSim: Reference } = await import(pathToFileURL(join(directory, 'sim.js')));
  const { REGEN: referenceRegen } = await import(pathToFileURL(join(directory, 'equilibrage.js')));
  const referenceHasUnitAbilities = typeof Reference.unitAbility === 'function';
  const referenceHasSameRegen = referenceRegen?.delay === REGEN.delay &&
    referenceRegen.ratePerSecond === REGEN.ratePerSecond;
  const probe = Reference.create();
  const referenceHasTowerBoost = typeof Reference.activateTowerBoost === 'function';
  const referenceHasUpgrades = Object.hasOwn(probe, 'upgrades');
  const referenceHasSimpleHeroes = !Object.hasOwn(probe, 'heroProgress');
  const referenceHasRaidPlacement = Sim.create().pantries.every(({ x, y }, team) =>
    probe.pantries?.[team]?.x === x && probe.pantries[team].y === y);
  const referenceHasFieldKitchens = Object.hasOwn(probe, 'fieldKitchens');
  const referenceHasRoadCamps = probe.camps.some((camp) => camp.name.startsWith('camp-chemin-'));
  const referenceHasLizardCamps = probe.camps.some((camp) => camp.espece === 'lezard');
  const referenceHasLizardHomes = probe.monsters.some((monster) => monster.type === 'lezard' && monster.home);
  const referenceHasCaches = Array.isArray(probe.caches);
  const referenceHasGuardedVein = probe.camps.some((camp) => camp.name === 'camp-veine');
  const referenceHasInitialSlow = probe.upgrades?.[1]?.ralentissement === Sim.create().upgrades[1].ralentissement;
  const referenceHasSpells = typeof Reference.castSpell === 'function' || typeof Reference.setSpells === 'function';
  const referenceHasScavenge = typeof Reference.setScavenge === 'function';
  const referenceHasMineLimits = [0, 1].every((team) =>
    Reference.mineWorkerLimit?.(probe, team) === Sim.mineWorkerLimit(probe, team));
  const referenceHasMovingSpacing = Object.entries(Sim.MOVING_RADII).every(([type, radius]) =>
    Reference.MOVING_RADII?.[type] === radius);
  // Les nouveaux PV modifient les deux scénarios dès l'état initial.
  const referenceHasSameHealth = [0, 1].every((team) =>
    Object.keys(Sim.TYPES).every((type) => Reference.stats(type, team, probe).hp === Sim.stats(type, team).hp));
  const referenceHasSameNeutralDamage = ['sanglier', 'lezard', 'goinfre'].every((type) =>
    Reference.stats(type, -1).damage === Sim.stats(type, -1).damage);
  const referenceHasRestingSpacing = typeof Reference.RESTING_RADII === 'object';
  // Détecter la règle par les cases visibles, y compris le rayon des dépôts terminés.
  const branchVision = buildingVision(Sim);
  const referenceHasBuildingVision = buildingVision(Reference).every((cell, index) => cell === branchVision[index]);
  const referenceHasSameProduction = [0, 1].every((team) =>
    Object.keys(Sim.TYPES).every((type) => Reference.stats(type, team, probe).production === Sim.stats(type, team).production));
  // Les héros, les garde-manger et la cuisine de campagne modifient l’état initial.
  // Les camps des neutres et le mode Charognard modifient le déroulement du duel.
  // Les points de retour individuels signalent le nouvel espacement des Lézards-Piment.
  const sameTargetBonuses = [0, 1].every(team => Object.keys(Sim.TYPES).every(type =>
    ['lourd', 'bonusLourd', 'bonusLeger'].every(key =>
      Reference.stats(type, team, probe)[key] === Sim.stats(type, team)[key])));
  const sameSplash = ['splash', 'splashFactor', 'splashMax'].every(key =>
    Reference.stats('mage', 1)[key] === Sim.stats('mage', 1)[key]);
  // #500 change les positions dès les premiers contacts du scénario chargé.
  assert.ok(stableMelee(Sim));
  const referenceHasStableMelee = referenceHasMovingSpacing && stableMelee(Reference);
  const loadedReferenceSim = referenceHasStableMelee && sameTargetBonuses && sameSplash && referenceHasTowerBoost && referenceHasUpgrades && referenceHasSimpleHeroes && referenceHasRaidPlacement &&
    referenceHasFieldKitchens && referenceHasRoadCamps && referenceHasLizardCamps && referenceHasLizardHomes &&
    referenceHasInitialSlow && referenceHasGuardedVein && referenceHasSpells && referenceHasScavenge && referenceHasMovingSpacing && referenceHasRestingSpacing && referenceHasBuildingVision && referenceHasMineLimits &&
    referenceHasUnitAbilities && referenceHasSameHealth && referenceHasSameNeutralDamage && referenceHasSameRegen && referenceHasSameProduction
    ? Reference : Sim;
  // Les rangs sont débloqués pour comparer le scénario chargé avec une référence antérieure à D67.
  const unlockAllRanks = (state) => {
    for (const base of state.bases) base.niveau = 3;
  };
  const referenceLoaded = loadedScenario(loadedReferenceSim);
  const loaded = loadedScenario(Sim);
  unlockAllRanks(referenceLoaded);
  unlockAllRanks(loaded);
  // Le scénario chargé s'arrête avant le premier remplissage à 180 s.
  // Les parties de référence créées avant #337 ont implicitement les factions par défaut.
  const initialCaches = {
    caches: Sim.create().caches,
    cacheCollectedAt: [null, null],
    factions: ['cuistots', 'rats'],
  };
  const identical = (actual, expected, label) => {
    // Compare the entire serializable state, including visibility, events,
    // target references, positions, resources and winner, without rounding.
    // Aligner la représentation des stocks quand origin/main précède D68.
    const ingredients = expected.ingredients.map((stock) =>
      typeof stock === 'number' ? { viande: stock, epices: 0, conserves: 0 } : stock);
    // Comparer les cuissons au repos quand origin/main précède les plats combinés.
    const { roti, bouillon, banquet, peste, ...actualState } = actual;
    const {
      roti: expectedRoti = { readyAt: null },
      bouillon: expectedBouillon = { readyAt: null },
      banquet: expectedBanquet = { readyAt: null },
      peste: expectedPeste = { readyAt: null },
      ...expectedState
    } = expected;
    // #429 convertit la recherche unique de la version de référence.
    expectedState.upgrades = expectedState.upgrades.map((levels) => {
      if (!Object.hasOwn(levels, 'recherche')) return levels;
      const { recherche, ...acquired } = levels;
      return { ...acquired, recherches: recherche ? [recherche] : [] };
    });
    // #400 ajoute deux groupes vides à l’état initial et aux anciennes sauvegardes.
    if (expectedState.controlGroups.length === 4) {
      expectedState.controlGroups = [...expectedState.controlGroups, [], []];
    }
    assert.equal(
      pack({ ...initialCaches, ...actualState, roti, bouillon, banquet, peste }),
      pack({ ...initialCaches, ...expectedState, ingredients, roti: expectedRoti, bouillon: expectedBouillon,
        banquet: expectedBanquet, peste: expectedPeste }),
      label,
    );
  };
  identical(loaded, referenceLoaded, 'loadedScenario initial');
  for (let tick = 1; tick <= 1200; tick++) {
    Sim.tick(loaded, 1 / 60);
    loadedReferenceSim.tick(referenceLoaded, 1 / 60);
    if (tick % 60 === 0) {
      identical(loaded, referenceLoaded, `loadedScenario tick ${tick}`);
    }
  }
  const { state, delays } = createMatch(18, false);
  unlockAllRanks(state);
  // Les tours survivent à la première percée pour comparer les cinq minutes.
  for (const base of state.bases) {
    base.hp = 1000000;
    base.max = base.hp;
  }
  const slot = probe.slots[0][0];
  const building = Reference.BUILDINGS[0][0];
  probe.rubies[0] = building.cost;
  assert(Reference.construct(probe, 0, building.id, slot.baseId, slot.id));
  // Tant qu’origin/main n’a pas D70, les dégâts aux bâtiments changent le duel.
  // D68 change aussi les gains de ressources, donc le déroulement d'un duel.
  // Comparer deux parties de la branche tant que main n'a pas les mêmes règles.
  const referenceHasD70 = Number.isFinite(slot.batiment.hp);
  const referenceHasD68 = typeof probe.ingredients[0]?.viande === 'number';
  // Les caches et la durée des chantiers d'extension changent le déroulement du duel.
  const referenceHasTimedDepots = Reference.RULES.depotConstructionTime === Sim.RULES.depotConstructionTime;
  // Le plafond de récolteurs et la taille des cargaisons changent les revenus du duel.
  const sameHarvestRules = Reference.RULES.harvestCapacity === Sim.RULES.harvestCapacity &&
    [0, 1].every((team) => Reference.mineWorkerLimit?.(probe, team) === Sim.mineWorkerLimit?.(state, team));
  // Les attaques-déplacements de groupe changent les positions dès la première vague.
  const marchProbe = Reference.create();
  marchProbe.units = [];
  Reference.spawn(marchProbe, 'knight', 0);
  Reference.spawn(marchProbe, 'knight', 0);
  Reference.order(marchProbe, marchProbe.units.map(unit => unit.id), 2010, 1110, null, false);
  const referenceSpacesAttackMoves = marchProbe.units.every(unit => unit.path.at(-1)?.marchId);
  const sameRules = referenceSpacesAttackMoves && referenceHasD70 && referenceHasD68 && referenceHasCaches &&
    referenceHasRestingSpacing && referenceHasTimedDepots && sameHarvestRules && loadedReferenceSim === Reference;
  const secondSim = sameRules ? Reference : Sim;
  const referenceAI = sameRules
    ? (await import(pathToFileURL(join(directory, 'ai.js')))).createAI
    : null;
  // Comparer les deux moteurs avec les mêmes décisions tant qu’origin/main
  // fait apparaître les bâtiments ou les dépôts de l’IA sans ordre du Commis.
  const aiProbe = Reference.create();
  aiProbe.rubies[0] = 500;
  referenceAI?.(0, 'brutal', aiProbe).update(aiProbe);
  const referenceUsesBuilder = aiProbe.units.some((unit) => unit.buildOrder?.kind === 'construct');
  const expansionProbe = Reference.create();
  expansionProbe.time = 150;
  expansionProbe.rubies[0] = 1000;
  const expansionMine = expansionProbe.mines[2];
  const expansionWorker = expansionProbe.units.find((unit) => unit.team === 0 && unit.type === 'commis');
  Object.assign(expansionWorker, { x: expansionMine.x, y: expansionMine.y, harvest: null });
  Reference.visibility(expansionProbe);
  referenceAI?.(0, 'difficile', expansionProbe).update(expansionProbe);
  const referenceUsesExpansionOrder = expansionWorker.buildOrder?.kind === 'build';
  // Le déclenchement de la Curée après une mêlée change aussi les décisions du duel.
  const referenceUsesKingFeast = aiUsesKingFeast(Reference, referenceAI);
  // Une collecte change les ordres du duel dès le premier remplissage.
  assert.ok(aiCollectsCache(Sim, createAI));
  const referenceCollectsCache = aiCollectsCache(Reference, referenceAI);
  const sameAI = referenceUsesBuilder && referenceUsesExpansionOrder && referenceUsesKingFeast &&
    referenceCollectsCache;
  const secondAI = sameAI ? referenceAI : createAI;
  const secondState = structuredClone(state);
  const controllers = [0, 1].map((team) => createAI(team, 'brutal', state));
  const secondControllers = [0, 1].map((team) => secondAI(team, 'brutal', secondState));
  identical(state, secondState, 'Brutal initial');
  for (let step = 1; step <= 3000; step++) {
    for (const team of [0, 1]) {
      if (state.time >= delays[team]) {
        controllers[team].update(state);
      }
      if (secondState.time >= delays[team]) {
        secondControllers[team].update(secondState);
      }
    }
    Sim.tick(state, 0.1);
    secondSim.tick(secondState, 0.1);
    if (step % 600 === 0) {
      identical(state, secondState, `Brutal minute ${step / 600}`);
    }
  }
  assert.ok(state.time >= 300 - 1e-8, 'La partie doit couvrir cinq minutes');
  const comparison = sameAI ? 'avec origin/main' : 'avec les décisions IA de la branche';
  console.log(`sim-identique : 1 200 ticks chargés et Brutal/Brutal graine 18, cinq minutes identiques ${comparison}`);
} finally {
  await rm(directory, { recursive: true, force: true });
}
