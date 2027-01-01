import { RatsGout } from './rats-config.js';
import { BrigadeCuisine } from './cooks-config.js';

export const REGEN = Object.freeze({ delay: 5, ratePerSecond: 0.02 });

export const TOWER_BOOSTS = Object.freeze({
  minLevel: 2,
  cooldown: 60,
  cuistots: Object.freeze({
    cost: 150,
    duration: 20,
    harvestRate: 1.5,
  }),
  rats: Object.freeze({
    cost: 150,
    duration: 15,
    productionTimeFactor: 0.65,
  }),
});

// Compensation des PV ×2 (#388) : mettre à 1 pour revenir aux dégâts d'origine.
export const NEUTRAL_DAMAGE_MULTIPLIER = 2;
export const BRAZIER_DAMAGE_MULTIPLIER = 2;

// Gabarit par rang pour les unités sans sprite, taille ou rayons explicites.
const tierTypes = { 1: 'commis', 2: 'knight', 3: 'archer', 4: 'mage' };

const sizes = { commis: 34, knight: 46, archer: 52, mage: 49, hero: 46 * 1.3 };

export function spriteSize(type, stats) {
  return stats?.taille ?? sizes[unitTemplate(type, stats)] ?? sizes.knight;
}

export function unitTemplate(type, stats) {
  return tierTypes[stats?.tier] ?? type;
}

export const MOVING_RADII = Object.freeze({
  commis: 9,
  archer: 10,
  mage: 12,
  knight: 13,
  hero: 14,
  default: 9,
});

// Resting radii are 35% of the sprite sizes in drawCook (game.js), rounded.
export const RESTING_RADII = Object.freeze({
  commis: 12,
  knight: 16,
  mage: 17,
  archer: 18,
  hero: 21,
});

// Multiplicateurs de la vitesse du Commis cuistot.
export const NEUTRAL_SPEED_MULTIPLIERS = Object.freeze({
  sanglier: 0.9,
  lezard: 1.1,
  goinfre: 0.7,
});

const BOAR = {
  hp: 220,
  damage: 12 * NEUTRAL_DAMAGE_MULTIPLIER,
  range: 25,
  rate: 1.2,
  speed: BrigadeCuisine.unites.commis.speed * NEUTRAL_SPEED_MULTIPLIERS.sanglier,
  aggro: 90,
  name: 'Sanglier des cendres',
};
const LIZARD = {
  hp: 90,
  damage: 7 * NEUTRAL_DAMAGE_MULTIPLIER,
  range: BOAR.range,
  rate: 0.8,
  speed: BrigadeCuisine.unites.commis.speed * NEUTRAL_SPEED_MULTIPLIERS.lezard,
  aggro: 90,
  name: 'Lézard-Piment',
};
const GOINFRE = {
  hp: 900,
  damage: 28 * NEUTRAL_DAMAGE_MULTIPLIER,
  range: 30,
  rate: 1.5,
  speed: BrigadeCuisine.unites.commis.speed * NEUTRAL_SPEED_MULTIPLIERS.goinfre,
  aggro: 110,
  name: 'Goinfre des Cendres',
};
export const NEUTRAL_STATS = {
  sanglier: BOAR,
  lezard: LIZARD,
  goinfre: GOINFRE,
};

export const NEUTRAL_LEASH = 260;
export const EMBER_BURN_DAMAGE_PER_SECOND = 2 * BRAZIER_DAMAGE_MULTIPLIER;

export const UPGRADES = Object.freeze({
  attaque1: { name: 'Attaque 1', stat: 'attaque', level: 1, multiplier: 1.10, cost: 150, duration: 45, towerLevel: 2 },
  attaque2: { name: 'Attaque 2', stat: 'attaque', level: 2, multiplier: 1.20, cost: 350, duration: 60, towerLevel: 3, previous: 'attaque1' },
  defense1: { name: 'Défense 1', stat: 'defense', level: 1, multiplier: 0.90, cost: 150, duration: 45, towerLevel: 2 },
  defense2: { name: 'Défense 2', stat: 'defense', level: 2, multiplier: 0.80, cost: 350, duration: 60, towerLevel: 3, previous: 'defense1' },
});

export const RESEARCH_BUILDING = Object.freeze({
  research: true,
  rank: 2,
  towerLevel: 2,
  cost: 150,
  constructionTime: 30,
});

const SHIELD_NAME = 'Bouclier';

export const SPELLS = Object.freeze({
  ralentissement: {
    name: 'Ralentissement',
    building: 'autel_peste',
    stat: 'ralentissement',
    level: 1,
    cost: 150,
    duration: 40,
    towerLevel: 3,
    effectDuration: 4,
    cooldown: 6,
    speedMultiplier: 0.70,
  },
  poison: {
    name: 'Poison',
    building: 'autel_peste',
    stat: 'poison',
    level: 1,
    cost: 250,
    duration: 50,
    towerLevel: 3,
    previous: 'ralentissement',
    effectDuration: 6,
    cooldown: 8,
    damagePerSecond: 10,
  },
  groupHeal: {
    name: 'Soin de groupe',
    unit: 'mage',
    cooldown: 20,
    effectDuration: 4,
    radius: 150,
    healing: 80,
  },
  shield: {
    name: SHIELD_NAME,
    unit: 'knight',
    research: 'bouclier',
    cooldown: 25,
    effectDuration: 5,
    damageMultiplier: 0.40,
  },
  bouclier: {
    name: SHIELD_NAME,
    building: 'garde_manger',
    stat: 'bouclier',
    level: 1,
    cost: 200,
    duration: 40,
    towerLevel: 2,
  },
});

// Chaque entrée décrit { id, nom, unite: { type, faction }, famille, cible,
// portee, preavis, recharge, rechargeEquipe, recherche?, effet, rayon, angle? }.
// cible : soi, unite ou point. Pour un cône, angle est l'ouverture totale en degrés.
// effet : { type: 'degats', montant } ou { type: 'statut', statut, duree }
// pour les effets hostiles. Temps en secondes, distances en pixels monde.
function capaciteAlliee(id, icone, effet) {
  const sort = SPELLS[id];
  return {
    id,
    nom: sort.name,
    icone,
    unite: { type: sort.unit, faction: 'cuistots' },
    famille: 'soutien',
    cible: 'soi',
    portee: 0,
    rayon: sort.radius ?? 0,
    preavis: 0,
    recharge: sort.cooldown,
    rechargeEquipe: false,
    recherche: sort.research,
    effet: { ...effet, duree: sort.effectDuration },
  };
}

export const CAPACITES = [
  capaciteAlliee('groupHeal', 'groupHeal', { type: 'soin', montant: SPELLS.groupHeal.healing }),
  capaciteAlliee('shield', 'bouclier', { type: 'bouclier', multiplicateur: SPELLS.shield.damageMultiplier }),
  {
    id: 'ralentissement',
    icone: 'ralentissement',
    nom: SPELLS.ralentissement.name,
    unite: { type: 'mage', faction: 'rats' },
    famille: 'sort',
    cible: 'unite',
    portee: RatsGout.unites.mage.range,
    rayon: 0,
    preavis: 0,
    recharge: SPELLS.ralentissement.cooldown,
    rechargeEquipe: true,
    effet: {
      type: 'statut',
      statut: 'ralentissement',
      duree: SPELLS.ralentissement.effectDuration,
      multiplicateur: SPELLS.ralentissement.speedMultiplier,
    },
  },
  {
    id: 'ruee',
    icone: 'ruee',
    nom: 'Ruée de la horde',
    unite: { type: 'knight', faction: 'rats' },
    famille: 'bond',
    cible: 'point',
    portee: 260,
    preavis: 1,
    recharge: 20,
    rechargeEquipe: true,
    effet: { type: 'bond', vitesse: 400, arret: 30, arretGarde: 50 },
  },
  {
    id: 'poison',
    icone: 'poison',
    nom: SPELLS.poison.name,
    unite: { type: 'mage', faction: 'rats' },
    famille: 'zone',
    cible: 'point',
    portee: RatsGout.unites.mage.range,
    rayon: 60,
    preavis: 2,
    recharge: SPELLS.poison.cooldown,
    rechargeEquipe: true,
    recherche: 'poison',
    effet: { type: 'statut', statut: 'poison', duree: SPELLS.poison.effectDuration },
  },
];
