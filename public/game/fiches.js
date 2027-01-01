import { UPGRADES } from './equilibrage.js';
import { CendreSim as Sim } from './sim.js';
import { costText, dishOptions } from './action-cards.js';
import { actionCardValues } from './action-card-values.js';

const unitRoles = {
  commis: 'Récolte tes rubis et monte tes bâtiments.',
  knight: 'Tiens la première ligne et protège tes tireurs.',
  archer: 'Frappe de loin et garde tes distances.',
  mage: 'Arrose les groupes ennemis avec tes attaques de zone.',
  sanglier: 'Garde tes distances avec ce sanglier qui défend son camp.',
  lezard: 'Déloge ce lézard rapide pour récupérer ses épices.',
  goinfre: 'Rassemble tes troupes avant de défier ce gardien coriace.',
};
const heroRoles = [
  'Mène tes troupes et renforce-les avec ta cuisine.',
  'Mène ta horde et lance la Curée pour la remettre sur pied.',
];
const buildingRoles = {
  base: 'Fais grandir ta base et débloque tes prochains bâtiments.',
  depot: 'Exploite une nouvelle mine et recrute au plus près du front.',
  fieldKitchen: 'Sers tes plats directement à tes troupes sur le front.',
  pantry: 'Garde ta réserve de viande à l’abri des pillards.',
  garde_manger: 'Envoie tes gardes en première ligne.',
  boucherie: 'Prépare tes tireurs pour frapper à distance.',
  ecole_brigade: 'Forme tes spécialistes des attaques de zone.',
  niche_ordures: 'Rassemble tes éboueurs pour submerger le front.',
  atelier_ferraille: 'Équipe tes tireurs pour arroser le champ de bataille.',
  coutellerie: 'Affine tes lames et renforce les protections de ta brigade.',
  bric_a_brac: 'Améliore les armes et les protections de ta horde avec de la récup.',
  autel_peste: 'Invoque tes chamans pour disperser les groupes ennemis.',
};

const number = new Intl.NumberFormat('fr', { maximumFractionDigits: 2 });
const rubies = (amount) => ({ rubies: amount });
const recruitLine = (state, team, type) => {
  const { name, cost } = Sim.stats(type, team, state);
  return `${name} · ${costText(rubies(cost))} · ${Sim.unitPopulation(state, team, type)} pop.`;
};

export function researchEffect({ stat, multiplier }) {
  const percent = Math.round(Math.abs(multiplier - 1) * 100);
  return stat === 'attaque' ? `+${percent} % de dégâts` : `-${percent} % de dégâts reçus`;
}

export function unitCard(state, team, type) {
  const stats = Sim.stats(type, team, state);
  const neutral = team === -1;
  const faction = Sim.factionIndex(state, team);
  const building = neutral ? null : Sim.unitBuilding(state, team, type);
  const producer = neutral ? null : Sim.buildingProfile(state, team, building?.id ?? 'base');
  const lines = [
    `${number.format(stats.damage)} dégâts / ${number.format(stats.rate)} s · portée ${stats.range} px · vitesse ${number.format(stats.speed)}\u00a0px/s`,
  ];
  if (producer) {
    const level = building?.id === 'base' ? 1 : producer.level;
    const source = building?.id === 'base' ? 'Tour principale ou dépôt' : producer.name;
    lines.push(`${Sim.unitPopulation(state, team, type)} pop. · ${stats.production} s de recrutement`);
    lines.push(`${source} · tour de niv. ${level} requise`);
  }
  if (stats.bonusLourd) lines.push(`+${Math.round((stats.bonusLourd - 1) * 100)} % contre les unités lourdes`);
  if (stats.bonusLeger) lines.push(`+${Math.round((stats.bonusLeger - 1) * 100)} % contre les unités légères`);
  if (stats.antiAir) lines.push('Tire sur les unités aériennes');
  if (stats.splash) lines.push(`Dégâts de zone dans un rayon de ${stats.splash} px.`);
  if (type === 'hero') {
    lines.push(faction === 1
      ? 'Curée : tes rats dévorent les cadavres proches en même temps.'
      : 'Cuisine de campagne : pose une cuisine pour nourrir tes troupes au front.');
  }
  if (Sim.isMilitaryRat(state, { type, team })) {
    lines.push('Charognard : tes rats cherchent des cadavres hors combat. Dévorer : mange un cadavre pour te soigner et gagner de la viande.');
  }
  return {
    name: stats.name,
    cost: neutral ? null : rubies(stats.cost),
    hp: stats.hp,
    duration: neutral ? 'Monstre neutre' : null,
    effect: type === 'hero' ? heroRoles[faction] : unitRoles[type] ?? '',
    lines,
  };
}

export function buildingCard(state, team, type) {
  const profile = Sim.buildingProfile(state, team, type);
  if (!profile) return null;
  if (type === 'pantry') {
    return {
      name: profile.name,
      effect: buildingRoles[type],
      duration: 'Réserve en place',
      production: [`${profile.refillAmount} Viande toutes les ${profile.refillPeriod} s · réserve de ${profile.capacity}`],
    };
  }
  const faction = Sim.factionIndex(state, team);
  const production = profile.recruits.map((unit) => recruitLine(state, team, unit));
  if (type === 'base') {
    const next = Sim.nextMainLevel(state, team);
    if (next) production.push(`Niv. ${profile.level + 1} · ${next.names[faction]} · ${costText(rubies(next.cost))}`);
  }
  if (type === 'base' || type === 'fieldKitchen') {
    const level = state.bases[team].niveau ?? 1;
    const dishes = dishOptions[faction].filter(({ dish }) => (actionCardValues.combined[dish]?.level ?? 1) <= level);
    production.push(...dishes.map(({ name }) => name));
  }
  return {
    name: profile.name,
    cost: rubies(profile.cost),
    hp: profile.hp,
    duration: profile.constructionTime ? `${profile.constructionTime} s de construction` : 'Pose immédiate',
    effect: buildingRoles[type],
    lines: [`Vision ${profile.vision} px · tour de niv. ${profile.level} requise`],
    ...(profile.research ? {
      researches: Object.values(UPGRADES).map((upgrade) =>
        `${upgrade.name} · ${costText(rubies(upgrade.cost))} · ${upgrade.duration} s · ${researchEffect(upgrade)}`),
    } : { production }),
  };
}
