import { CAPACITES } from '../public/game/equilibrage.js';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { CendreSim as Sim } from '../public/game/sim.js';

const centreX = 2010;
const centreY = 1110;
const frequence = 20;
const unites = {
  knight: ['knight'],
  archer: ['archer'],
  mage: ['mage'],
};
const melanges = {
  'mur+tireur': ['knight', 'archer'],
  mix3: ['knight', 'archer', 'mage'],
};

function acheter(etat, equipe, composition, budget, formation) {
  const limite = budget === null ? Sim.unitLimit(equipe, etat) : Infinity;
  let reste = budget ?? Infinity;
  const armee = [];
  while (armee.length < limite) {
    const index = armee.length;
    const type = composition[index % composition.length];
    const cout = Sim.stats(type, equipe, etat).cost;
    if (cout > reste) break;
    reste -= cout;
    Sim.spawn(etat, type, equipe);
    const unite = etat.units.at(-1);
    if (formation && equipe === 0) {
      const espacement = formation === 'paquet' ? 30 : 60;
      const colonnes = Math.ceil(Math.floor(budget / cout) / 5);
      unite.x = 1780 + (Math.floor(index / 5) - (colonnes - 1) / 2) * espacement;
      unite.y = centreY + (index % 5 - 2) * espacement;
    } else {
      const colonne = Math.floor(index / 10);
      const ligne = index % 10;
      unite.x = formation
        ? 2250 + colonne * 28
        : centreX + (equipe ? 1 : -1) * (180 + colonne * 30);
      unite.y = centreY + (ligne - 4.5) * 28;
    }
    const cellule = Math.floor(unite.y / Sim.CELL) * Sim.COLS + Math.floor(unite.x / Sim.CELL);
    if (!Sim.walk[cellule]) {
      throw new Error(`Case infranchissable pour ${etat.factions[equipe]} en (${unite.x}, ${unite.y}).`);
    }
    armee.push(unite);
  }
  return armee;
}

function attaquer(etat, allies, ennemis) {
  const ids = allies.filter(unite => !unite.target).map(unite => unite.id);
  const x = ennemis.reduce((somme, unite) => somme + unite.x, 0) / ennemis.length;
  const y = ennemis.reduce((somme, unite) => somme + unite.y, 0) / ennemis.length;
  Sim.order(etat, ids, x, y, null, false);
}

function lancerCompetences(etat, equipe, allies, ennemis) {
  for (const capacite of CAPACITES) {
    if (capacite.unite.faction !== etat.factions[equipe]) continue;
    const disponibles = allies.filter(unite => unite.hp > 0 && unite.type === capacite.unite.type);
    if (capacite.famille === 'bond') {
      const ids = disponibles.map(unite => unite.id);
      const { ready } = Sim.spellStatus(etat, equipe, capacite.id, ids);
      if (!ready.length) continue;
      const cibles = new Set();
      let proches = 0;
      for (const rat of ready) {
        let aPortee = false;
        for (const ennemi of ennemis) {
          if (ennemi.hp <= 0 || ennemi.type === 'knight') continue;
          const distance = Math.hypot(ennemi.x - rat.x, ennemi.y - rat.y);
          if (distance < 60 || distance > capacite.portee) continue;
          cibles.add(ennemi);
          aPortee = true;
        }
        if (aPortee) proches++;
      }
      if (proches * 2 < ready.length) continue;
      const x = [...cibles].reduce((somme, cible) => somme + cible.x, 0) / cibles.size;
      const y = [...cibles].reduce((somme, cible) => somme + cible.y, 0) / cibles.size;
      Sim.castAbility(etat, equipe, { ability: capacite.id, ids, x, y });
      continue;
    }
    if (capacite.cible === 'soi') {
      for (const lanceur of disponibles) {
        const commande = { ability: capacite.id, ids: [lanceur.id] };
        const { caster, shape } = Sim.abilityStatus(etat, equipe, commande);
        if (!caster) continue;
        const proteger = capacite.effet.type === 'bouclier' && ennemis.some(ennemi =>
          ennemi.hp > 0 && Math.hypot(ennemi.x - caster.x, ennemi.y - caster.y) <= 150);
        const soigner = capacite.effet.type === 'soin' && allies.some(allie =>
          allie.hp > 0 && allie.hp < allie.max && Sim.inAbilityShape(shape, allie));
        if (proteger || soigner) Sim.castAbility(etat, equipe, commande);
      }
      continue;
    }
    while (disponibles.length) {
      let maximum = 0;
      let meilleur = null;
      const ids = disponibles.map(unite => unite.id);
      for (const cible of ennemis) {
        if (cible.hp <= 0) continue;
        const commande = {
          ability: capacite.id,
          ids,
          x: cible.x,
          y: cible.y,
          targetId: cible.id,
        };
        const { caster, shape } = Sim.abilityStatus(etat, equipe, commande);
        if (!caster) continue;
        const nombre = ennemis.filter(unite => unite.hp > 0 && Sim.inAbilityShape(shape, unite)).length;
        if (nombre > maximum) {
          maximum = nombre;
          meilleur = { commande, caster };
        }
      }
      if (!meilleur || Sim.castAbility(etat, equipe, meilleur.commande)) break;
      if (capacite.rechargeEquipe) break;
      disponibles.splice(disponibles.indexOf(meilleur.caster), 1);
    }
  }
}

// Chercher la sortie la plus proche, y compris par un côté du cône.
function directionSortie(unite, formes) {
  const limite = Math.max(...formes.map(forme => forme.radius)) * 2 + 10;
  for (let distance = 5; distance <= limite; distance += 5) {
    for (let index = 0; index < 24; index++) {
      const angle = index * Math.PI / 12;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const point = { x: unite.x + distance * dx, y: unite.y + distance * dy };
      if (!formes.some(forme => Sim.inAbilityShape(forme, point))) return { dx, dy };
    }
  }
}

export function jouerCompetences(etat, armees, esquives) {
  lancerCompetences(etat, 0, armees[0], armees[1]);
  lancerCompetences(etat, 1, armees[1], armees[0]);
  if (!esquives) return;

  const signaux = Sim.abilitySignals(etat);
  for (const { team, start, shape } of signaux) {
    const delai = etat.time - start;
    if (delai < 0.8 - 1e-9 || delai >= 0.8 + 1 / frequence - 1e-9) continue;
    for (const unite of armees[1 - team]) {
      if (!Sim.inAbilityShape(shape, unite)) continue;
      if (!esquives.has(unite)) esquives.set(unite, new Set());
      esquives.get(unite).add(shape);
    }
  }
  for (const [unite, menaces] of esquives) {
    const formes = signaux.filter(signal => menaces.has(signal.shape)).map(signal => signal.shape);
    if (unite.hp <= 0 || !formes.length) {
      esquives.delete(unite);
      if (unite.hp > 0) attaquer(etat, [unite], armees[1 - unite.team]);
      continue;
    }
    const dedans = formes.some(forme => Sim.inAbilityShape(forme, unite));
    const direction = dedans ? directionSortie(unite, formes) : null;
    Sim.steer(etat, [unite.id], direction?.dx ?? 0, direction?.dy ?? 0);
  }
}

function duel(options, budget, [cuistots, gauche], [rats, droite], formation) {
  const etat = Sim.create({ factions: ['cuistots', 'rats'] });
  etat.units = [];
  etat.camps = [];
  etat.monsters = [];
  let brigade = acheter(etat, 0, gauche, budget, formation);
  if (formation === 'paquet') {
    Sim.order(etat, brigade.map(u => u.id), 1760, centreY);
    for (let pas = 0; pas < 8 * frequence; pas++) {
      Sim.tick(etat, 1 / frequence);
    }
  }
  let horde = acheter(etat, 1, droite, budget, formation);
  const effectifs = [brigade.length, horde.length];
  Sim.order(etat, brigade.map(u => u.id), centreX + 220, centreY, null, false);
  Sim.order(etat, horde.map(u => u.id), centreX - 220, centreY, null, false);

  const esquives = options.esquive ? new Map() : null;
  const competences = (options.competences || options.esquive) && CAPACITES.length > 0;
  if (competences) {
    for (const def of CAPACITES) {
      const team = etat.factions.indexOf(def.unite.faction);
      if (team >= 0 && def.recherche) etat.upgrades[team][def.recherche] = 1;
    }
  }
  let pas = 0;
  while (brigade.length && horde.length && pas < 180 * frequence) {
    if (pas && pas % (4 * frequence) === 0) {
      attaquer(etat, brigade, horde);
      attaquer(etat, horde, brigade);
    }
    if (competences) jouerCompetences(etat, [brigade, horde], esquives);
    Sim.tick(etat, 1 / frequence);
    pas++;
    brigade = brigade.filter(u => u.hp > 0);
    horde = horde.filter(u => u.hp > 0);
  }

  const gagnants = brigade.length && horde.length ? [] : [...brigade, ...horde];
  const vainqueur = gagnants.length ? etat.factions[gagnants[0].team] : 'aucun';
  const valeur = gagnants.reduce((somme, u) => somme + Sim.stats(u.type, u.team, etat).cost * u.hp / u.max, 0);
  return {
    budget: budget ?? 'plafond',
    cuistots,
    ...(formation ? { formation } : {}),
    rats,
    effectifs,
    survivants: [brigade.length, horde.length],
    vainqueur,
    duree: pas / frequence,
    rubisGardes: Math.round(valeur),
  };
}

export function mesurerBudget(options) {
  const { budgets = [], plafond = false, paquet = false } = options;
  if (paquet) {
    const types = (options.paquetUnites ?? 'archer,mage').split(',');
    if (types.length !== 2 || types.some(type => !Object.hasOwn(unites, type))) {
      throw new Error('--paquet-unites attend deux types parmi knight,archer,mage.');
    }
    const [gauche, droite] = types.map(type => [type, unites[type]]);
    return budgets.flatMap(budget => ['paquet', 'micro'].map(formation =>
      duel(options, budget, gauche, droite, formation)));
  }
  const resultats = [];
  for (const budget of plafond ? [...budgets, null] : budgets) {
    for (const groupe of [unites, melanges]) {
      for (const gauche of Object.entries(groupe)) {
        for (const droite of Object.entries(groupe)) {
          resultats.push(duel(options, budget, gauche, droite));
        }
      }
    }
  }
  return resultats;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      competences: { type: 'boolean' },
      esquive: { type: 'boolean' },
      budgets: { type: 'string' },
      plafond: { type: 'boolean' },
      paquet: { type: 'boolean' },
      'paquet-unites': { type: 'string' },
      json: { type: 'boolean' },
    },
  });
  if (values.paquet && values.plafond) {
    throw new Error('--paquet attend des budgets en rubis, sans --plafond.');
  }
  const parDefaut = values.paquet ? [600, 1200] : [300, 600, 1200];
  const budgets = values.budgets?.split(',').map(Number) ?? (values.plafond ? [] : parDefaut);
  if (budgets.some(budget => !Number.isSafeInteger(budget) || budget <= 0)) {
    throw new Error('--budgets attend des entiers positifs séparés par des virgules.');
  }
  const resultats = mesurerBudget({
    budgets,
    competences: values.competences,
    esquive: values.esquive,
    paquet: values.paquet,
    paquetUnites: values['paquet-unites'],
    plafond: values.plafond || (!values.paquet && values.budgets === undefined),
  });
  if (!values.json) {
    console.table(resultats.map(({ effectifs, survivants, duree, rubisGardes, ...duel }) => ({
      ...duel,
      'Départ C/R': effectifs.join('/'),
      'Fin C/R': survivants.join('/'),
      'Durée (s)': duree,
      'Rubis gardés': rubisGardes,
    })));
  }
  for (const resultat of resultats) console.log(JSON.stringify(resultat));
}
