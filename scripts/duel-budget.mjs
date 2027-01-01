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

function duel(budget, [cuistots, gauche], [rats, droite], formation) {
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

  let pas = 0;
  while (brigade.length && horde.length && pas < 180 * frequence) {
    if (pas && pas % (4 * frequence) === 0) {
      attaquer(etat, brigade, horde);
      attaquer(etat, horde, brigade);
    }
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

export function mesurerBudget({ budgets = [], plafond = false, paquet = false }) {
  if (paquet) {
    return budgets.flatMap(budget => ['paquet', 'micro'].map(formation =>
      duel(budget, ['archer', unites.archer], ['mage', unites.mage], formation)));
  }
  const resultats = [];
  for (const budget of plafond ? [...budgets, null] : budgets) {
    for (const groupe of [unites, melanges]) {
      for (const gauche of Object.entries(groupe)) {
        for (const droite of Object.entries(groupe)) {
          resultats.push(duel(budget, gauche, droite));
        }
      }
    }
  }
  return resultats;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      budgets: { type: 'string' },
      plafond: { type: 'boolean' },
      paquet: { type: 'boolean' },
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
    paquet: values.paquet,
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
