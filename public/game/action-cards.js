import { CAPACITES, SPELLS, TOWER_BOOSTS } from './equilibrage.js';
import { CendreSim as Sim } from './sim.js';
import { actionCardValues as values } from './action-card-values.js';
import { resourceLabels } from './resource-feedback.js';
import { unitLabel } from './selection.js';

const percent = (fraction) => new Intl.NumberFormat('fr', { style: 'percent', maximumFractionDigits: 2 }).format(fraction);
const bonus = (multiplier) => '+' + percent(multiplier - 1);
const nearby = `aux militaires alliés à ${Sim.RAGOUT_RADIUS} px ou moins du lieu de cuisson`;
const cookingTime = (duration) => `${duration} s de cuisson`;

function combinedDish(dish, icon, effect, shortName) {
  const recipe = values.combined[dish];
  const cost = { ...values.combinedCost };
  if (recipe.conserves) cost.conserves = recipe.conserves;
  return { dish, name: recipe.name, shortName, icon, cost, duration: cookingTime(recipe.duration), effect };
}

const ragout = {
  dish: 'ragout',
  name: 'Ragoût',
  icon: 'ragout',
  cost: { viande: values.basicCost },
  duration: cookingTime(values.ragoutCooking),
  effect: `Donne ${bonus(values.ragoutDamage)} de dégâts pendant ${values.ragoutEffect} s ${nearby}, ou ${bonus(values.chefDamage)} à moins de ${values.chefRadius} px du Grand Chef.`,
};
const festin = {
  dish: 'festin',
  name: 'Festin',
  icon: 'festin',
  cost: { viande: values.basicCost },
  duration: `${values.festinCooking} s de préparation`,
  effect: `Fait sortir jusqu’à ${values.festinCount} ${unitLabel('knight', values.festinCount, 1)} de la base, selon les places de population libres.`,
};
const { roti, banquet, bouillon, peste } = values.combined;
export const dishOptions = [
  [
    ragout,
    combinedDish('roti', 'ragout', `Donne ${bonus(values.rotiSpeed)} de vitesse pendant ${roti.effect} s ${nearby}.`, 'Rôti'),
    combinedDish('banquet', 'ragout', `Soigne entièrement et donne ${bonus(values.banquetDamage)} de dégâts pendant ${banquet.effect} s ${nearby}. Le bonus de dégâts du ${ragout.name} est remplacé.`),
  ],
  [
    festin,
    combinedDish('bouillon', 'festin', `Rend ${values.bouillonHealing} PV par seconde pendant ${bouillon.effect} s ${nearby}.`, 'Bouillon'),
    combinedDish('peste', 'festin', `Donne pendant ${peste.effect} s ${nearby} un soin égal à ${percent(values.pesteLeech)} des dégâts infligés aux unités.`),
  ],
];

export const kingFeastCard = {
  name: 'Curée',
  cost: {},
  duration: `Activation immédiate · ${values.feastCooldown} s de recharge`,
  effect: `Fais dévorer les cadavres à portée par tes rats situés à ${values.feastRadius} px ou moins du Roi-Rat pour les soigner et gagner de la Viande.`,
};

export const fieldKitchenCard = {
  name: 'Cuisine de campagne',
  cost: { rubies: Sim.FIELD_KITCHEN_COST },
  duration: `Pose immédiate · ${values.kitchenCooldown} s de recharge`,
  effect: 'Pose une cuisine près de ton Grand Chef, loin de la base adverse, pour servir tes plats aux militaires proches.',
};

export const towerBoostCards = {
  cuistots: {
    name: "C'est le rush en cuisine !",
    shortName: 'Rush',
    toast: 'Rush en cuisine !',
    icon: 'rushCuisine',
    cost: { rubies: TOWER_BOOSTS.cuistots.cost },
    duration: `${TOWER_BOOSTS.cuistots.duration} s · ${TOWER_BOOSTS.cooldown} s de recharge`,
    effect: `Les récolteurs minent et marchent ${percent(TOWER_BOOSTS.cuistots.harvestRate - 1)} plus vite.`,
  },
  rats: {
    name: 'Ruée des égouts',
    shortName: 'Ruée',
    toast: 'Ruée des égouts !',
    icon: 'rueeEgouts',
    cost: { rubies: TOWER_BOOSTS.rats.cost },
    duration: `${TOWER_BOOSTS.rats.duration} s · ${TOWER_BOOSTS.cooldown} s de recharge`,
    effect: `Réduit de ${percent(1 - TOWER_BOOSTS.rats.productionTimeFactor)} le temps de production des unités, y compris celles en file.`,
  },
};

const shieldReduction = percent(1 - SPELLS.shield.damageMultiplier);

export function abilityCard(def) {
  const { effet, rayon, recharge, rechargeEquipe } = def;
  const range = def.cible === 'soi' ? 'soi' : def.portee + ' px';
  const scope = rechargeEquipe ? 'par équipe' : 'par unité';
  let effect = effet.statut ?? effet.type;
  if (effet.type === 'bond') {
    effect = `Après ${def.preavis} s, les Éboueurs sélectionnés bondissent vers le point visé. Un Garde-Manger les arrête à ${effet.arretGarde} px, les autres ennemis à ${effet.arret} px.`;
  } else if (effet.type === 'soin') {
    effect = `Rends ${effet.montant} PV aux alliés dans un rayon de ${rayon} px, lanceur compris, sans cumul.`;
  } else if (effet.type === 'bouclier') {
    effect = `Réduis de ${percent(1 - effet.multiplicateur)} les dégâts directs reçus par chaque lanceur prêt.`;
  } else if (effet.type === 'degats') {
    effect = `Inflige ${effet.montant} dégâts.`;
  } else if (effet.statut === 'ralentissement' && effet.multiplicateur != null) {
    effect = `Réduit la vitesse de déplacement de ${percent(1 - effet.multiplicateur)}.`;
  } else if (effet.statut === 'poison') {
    effect = `Après ${def.preavis} s, les ennemis dans un rayon de ${rayon} px perdent ${SPELLS.poison.damagePerSecond} PV par seconde, sans cumul et malgré les protections.`;
  }
  if (effet.duree) effect += ` Durée : ${effet.duree} s.`;
  return {
    name: def.nom,
    duration: `Portée : ${range} · Recharge : ${recharge} s ${scope}`,
    effect,
  };
}

const poisonZone = CAPACITES.find(def => def.id === 'poison');
export const spellResearchEffects = {
  bouclier: `Réduit de ${shieldReduction} les dégâts directs reçus par chaque Garde-Manger prêt.`,
  ralentissement: `Touchez le sort puis un ennemi. Réduit la vitesse de déplacement de ${percent(1 - SPELLS.ralentissement.speedMultiplier)} pendant ${SPELLS.ralentissement.effectDuration} s. Recharge de ${SPELLS.ralentissement.cooldown} s pour toute ton équipe.`,
  poison: `Glissez vers le sol ou touchez puis visez. Après ${poisonZone.preavis} s, les ennemis dans un rayon de ${poisonZone.rayon} px perdent ${SPELLS.poison.damagePerSecond} PV par seconde pendant ${SPELLS.poison.effectDuration} s, sans cumul et malgré les protections. Recharge de ${SPELLS.poison.cooldown} s pour toute l’équipe.`,
};

export function rankCard(upgrade, faction) {
  const unlockedDishes = dishOptions[faction].filter(({ dish }) => values.combined[dish]?.level === upgrade.rank - 1);
  const dishes = unlockedDishes.map(({ name }) => name).join(' et ');
  return {
    name: upgrade.name,
    cost: { rubies: upgrade.cost },
    duration: `${upgrade.duration} s de construction`,
    effect: `Débloque les bâtiments de rang ${upgrade.rank}${dishes ? ` et le plat ${dishes}` : ''}.`,
  };
}

export function costText(cost) {
  return Object.entries(cost).map(([resource, amount]) => `${amount} ${resourceLabels[resource]}`).join(' · ') || 'Gratuit';
}

export function bindActionCard(button, show, hide, activate, { onHold, holdDelay = 450 } = {}) {
  let press = null;
  let suppressClick = false;
  const finish = (event, cancelled = false) => {
    if (press?.id !== event.pointerId) return;
    clearTimeout(press.timer);
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12;
    const released = !cancelled && !moved && button.getAttribute('aria-disabled') !== 'true';
    const directTap = released && !press.held && event.pointerType !== 'mouse';
    const releaseAction = released && press.held ? onHold : directTap ? activate : null;
    if (suppressClick || !released) hide();
    suppressClick ||= !released || directTap;
    press = null;
    button.classList.remove('action-card-pressed');
    releaseAction?.(event);
  };
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || press || button.disabled) return;
    suppressClick = false;
    const { pointerId: id, clientX: x, clientY: y } = event;
    button.setPointerCapture(id);
    const timer = setTimeout(() => {
      suppressClick = true;
      if (!button.isConnected || button.disabled) return;
      press.held = true;
      show?.({ x, y });
    }, holdDelay);
    press = { id, x, y, timer };
    button.classList.add('action-card-pressed');
  });
  button.addEventListener('pointermove', (event) => {
    if (press?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) finish(event, true);
  });
  button.addEventListener('pointerup', (event) => finish(event));
  button.addEventListener('pointercancel', (event) => finish(event, true));
  button.addEventListener('lostpointercapture', (event) => finish(event, true));
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
    if (event.key === 'F1' || event.key === '?') {
      event.preventDefault();
      show?.();
    }
  });
  button.addEventListener('blur', hide);
  button.onclick = (event) => {
    if ((!suppressClick || event.detail === 0) && button.getAttribute('aria-disabled') !== 'true') activate(event);
    suppressClick = false;
  };
}
