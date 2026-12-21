import { CendreSim as Sim } from './sim.js';

export function tutorialAvailable({ duel, invitation, running, connecting }) {
  return !duel && !invitation && !running && !connecting;
}

export function createSoloOpponent(state, player, difficulty, createAI) {
  return Sim.isTutorial(state) ? null : createAI(1 - player, difficulty, state);
}

const world = (point, radius = 24, lift = 0) => point && { point, radius, lift };
const hud = (id) => ({ id });

function tutorialSteps(state) {
  const tower = state.bases[0];
  const mine = state.mines[0];
  const workerName = Sim.stats('commis', 0, state).name;
  const production = Sim.buildingsFor(state, 0)[0];
  const fighterName = Sim.stats(production.unit, 0, state).name;
  const units = (s, type) => s.units.filter((unit) => unit.team === 0 && unit.hp > 0 && unit.type === type);
  const workers = (s) => units(s, 'commis');
  const selectedWorker = (s, ui) => workers(s).find(({ id }) => ui.selected.has(id));
  const building = (s) => s.slots[0].find((slot) => slot.batiment?.type === production.id);
  const freeSlot = (s, ui) => {
    const worker = selectedWorker(s, ui) || workers(s)[0] || tower;
    return s.slots[0].filter((slot) => !slot.occupe).reduce((closest, slot) => {
      const distance = (point) => Math.hypot(point.x - worker.x, point.y - worker.y);
      return !closest || distance(slot) < distance(closest) ? slot : closest;
    }, null);
  };
  const training = (s, type) => s.queues[0].filter((job) => job.type === type).length;
  const main = (id, ui) => ui.context.baseId === 'main_0' && !ui.context.slotId
    ? hud(id) : world(tower, 31, 25);
  const producer = (s, ui, id) => ui.context.producerId === building(s)?.id
    ? hud(id) : world(building(s), 29);

  return [
    {
      id: 'camera',
      texte: 'Glisse un doigt sur le terrain pour déplacer la caméra.',
      cible: () => null,
      terminee: (s, ui) => ui.cameraMoved,
    },
    {
      id: 'worker',
      texte: `Touche ton ${workerName} pour le sélectionner.`,
      cible: (s) => world(workers(s)[0], 20, 13),
      terminee: (s, ui) => Boolean(selectedWorker(s, ui)),
    },
    {
      id: 'mine',
      texte: (s, ui) => selectedWorker(s, ui)
        ? 'Touche la mine de rubis. Ton ouvrier s’y mettra au travail.'
        : `Sélectionne un ${workerName}, puis touche la mine de rubis.`,
      cible: (s, ui) => selectedWorker(s, ui) || workers(s).some(({ harvest }) => harvest?.mine === 0)
        ? world(mine, 28, 10) : world(workers(s)[0], 20, 13),
      terminee: (s) => workers(s).some(({ harvest }) => harvest?.mine === 0 && harvest.phase === 'MINAGE'),
    },
    {
      id: 'workers',
      texte: (s) => workers(s).length + training(s, 'commis') >= 3
        ? 'Formation accélérée. Tes ouvriers arrivent.'
        : `Touche ta tour, puis recrute deux ouvriers (${workerName}).`,
      cible: (s, ui) => main('recruit-commis', ui),
      terminee: (s) => workers(s).length >= 3,
      suivant: (s) => Sim.grantTutorialRubies(s, 100),
    },
    {
      id: 'construction',
      texte: (s, ui) => {
        if (ui.placement === production.id) return 'Touche l’emplacement libre entouré pour lancer le chantier.';
        if (workers(s).some((worker) => worker.buildOrder?.type === production.id)) return 'Ton ouvrier rejoint le chantier.';
        if (!selectedWorker(s, ui)) return 'On t’offre 100 rubis. Sélectionne un ouvrier pour bâtir.';
        return `On t’offre 100 rubis. Dans Construire, choisis ${production.name}.`;
      },
      cible: (s, ui) => {
        if (ui.placement === production.id) return world(freeSlot(s, ui));
        const builder = workers(s).find((worker) => worker.buildOrder?.type === production.id);
        if (builder) return world(s.slots[0].find(({ id }) => id === builder.buildOrder.slotId));
        if (!selectedWorker(s, ui)) return world(Sim.idleWorkers(s, 0)[0] || workers(s)[0], 20, 13);
        return hud(ui.submenu === 'Construire' ? 'build-' + production.id : 'buildAction');
      },
      terminee: (s) => Boolean(building(s)),
      suivant: (s) => Sim.finishTutorialConstruction(s, building(s).id),
    },
    {
      id: 'rally',
      texte: (s, ui) => {
        if (ui.rallyArmed) return 'Touche le terrain pour poser le point de ralliement.';
        if (ui.context.producerId === building(s)?.id) return 'Touche « Ralliement » dans le panneau.';
        return 'On termine le chantier pour toi. Touche le bâtiment.';
      },
      cible: (s, ui) => ui.rallyArmed ? null : producer(s, ui, 'rallyAction'),
      terminee: (s) => Boolean(building(s)?.rally),
      suivant: (s) => Sim.grantTutorialRubies(s, 200),
    },
    {
      id: 'fighters',
      texte: (s) => units(s, production.unit).length + training(s, production.unit) >= 3
        ? 'Formation accélérée. Tes troupes arrivent.'
        : `On t’offre 200 rubis. Recrute trois unités (${fighterName}).`,
      cible: (s, ui) => producer(s, ui, 'recruit-' + production.unit),
      terminee: (s) => units(s, production.unit).length >= 3,
      suivant: (s) => Sim.grantTutorialRubies(s, 250),
    },
    {
      id: 'upgrade',
      texte: 'On t’offre 250 rubis. Touche ta tour, puis Améliorer. Chaque niveau débloque un rang de bâtiments, d’unités et de plats.',
      cible: (s, ui) => main('mainUpgradeAction', ui),
      terminee: (s) => s.bases[0].niveau >= 2 || s.bases[0].readyAt != null,
      suivant: Sim.finishTutorialUpgrade,
    },
    {
      id: 'end',
      texte: 'Chapitre 1 terminé',
      cible: () => null,
      terminee: () => false,
    },
  ];
}

function cookingSteps(state) {
  const rats = Sim.isRats(state, 0);
  const tower = state.bases[0];
  const nearest = (sites) => sites.reduce((closest, site) => {
    const distance = (point) => Math.hypot(point.x - tower.x, point.y - tower.y);
    return distance(site) < distance(closest) ? site : closest;
  });
  const foyer = nearest(state.braises);
  const heroOfPlayer = (s) => s.units.find((unit) => unit.type === 'hero' && unit.team === 0 && unit.hp > 0);
  const hasArmy = (s, ui) => s.units.some((unit) => unit.team === 0 && unit.type !== 'commis' &&
    unit.hp > 0 && ui.selected.has(unit.id));
  const towerButton = (ui, id) => ui.context.baseId === 'main_0' && !ui.context.slotId
    ? hud(id) : world(tower, 31, 25);
  const stockIncrease = (resource) => {
    let baseline;
    return {
      entree: () => {
        baseline = state.ingredients[0][resource];
      },
      terminee: () => state.ingredients[0][resource] > baseline,
    };
  };
  const rally = { x: tower.x + 170, y: tower.y };
  const needsReturn = (s, id) => id === 'bouillon' && !s.units.some((unit) =>
    unit.team === 0 && unit.hp > 0 && unit.type !== 'commis' &&
    Math.hypot(unit.x - tower.x, unit.y - tower.y) <= Sim.RAGOUT_RADIUS);
  const servedDish = (id, name, advice, next) => {
    let baseline;
    return {
      id,
      entree: (s) => {
        baseline = Sim.tutorialServings(s, 'tour', id);
        Sim.prepareTutorialCooking(s, { dish: id });
      },
      texte: (s) => {
        if (needsReturn(s, id)) return 'On éteint le foyer. Touche Armée, puis le sol entouré pour regrouper tes rats près de la tour.';
        const dish = Sim.abilityState(s, 0)[id];
        const place = rats ? 'À la Grande Décharge' : 'À la tour';
        const action = dish?.readyAt != null && dish.at !== 'campagne'
          ? `${name} en cuisson.` : `${place}, ouvre Cuisine et lance ${name}.`;
        return action + ' ' + advice;
      },
      cible: (s, ui) => needsReturn(s, id) ? world(rally, 25)
        : towerButton(ui, rats && ui.submenu !== 'Plats' ? 'dishesAction' : id + 'Action'),
      terminee: (s) => Sim.tutorialServings(s, 'tour', id) > baseline,
      suivant: next,
    };
  };
  const meat = stockIncrease('viande');
  const spices = stockIncrease('epices');
  const preserves = stockIncrease('conserves');
  if (rats) {
    const enemy = (s) => s.units.find((unit) => unit.team === 1 && unit.hp > 0);
    const corpse = (s) => s.corpses.find((item) => item.team === 1);
    const pantry = state.pantries[1];
    return [
      { id: 'ingredients', terminee: (s, ui) => ui.ingredientsRead },
      {
        id: 'devour',
        entree: (s) => {
          meat.entree();
          Sim.prepareTutorialRaid(s, 'devour');
        },
        texte: (s) => enemy(s)
          ? 'Deux ennemis faibles apparaissent. Touche Armée, puis Attaquer et vise les ennemis.'
          : 'Dévorer · Avec des rats militaires sélectionnés, touche un cadavre pour gagner de la Viande.',
        cible: (s) => enemy(s) ? world(enemy(s), 24, 12) : world(corpse(s), 26),
        terminee: (s) => !enemy(s) && Sim.tutorialRaidCompleted(s) && meat.terminee(),
      },
      {
        id: 'scavenge',
        entree: (s) => Sim.prepareTutorialRaid(s, 'scavenge'),
        texte: 'Sélectionne tes rats et active Charognard dans Suite. Après le combat, ils dévorent les cadavres tout seuls.',
        cible: (s, ui) => hasArmy(s, ui)
          ? hud(ui.submenu === 'Suite' ? 'scavengeAction' : 'contextNext')
          : hud('armySelect'),
        terminee: Sim.tutorialRaidCompleted,
      },
      servedDish('festin', 'le Festin de la horde',
        'On complète la Viande. Pour obtenir 4 rats gratuits, garde 4 places de population libres.',
        (s) => Sim.prepareTutorialCooking(s, { foyer })),
      {
        id: 'braises',
        texte: 'On allume le foyer. Envoie ton armée le tenir pour gagner des Épices. Les Rats y brûlent, retire les blessés !',
        cible: () => world(foyer, 35),
        entree: spices.entree,
        terminee: () => foyer.holder === 0 && spices.terminee(),
        suivant: (s) => Sim.prepareTutorialRaid(s, 'return'),
      },
      servedDish('bouillon', 'le Bouillon de la Décharge',
        'Tour niveau 2 et stock complété. Ramène tes rats près de la tour pour qu’ils régénèrent leurs PV.'),
      {
        id: 'pantry',
        entree: (s) => {
          preserves.entree();
          Sim.prepareTutorialRaid(s, 'pantry');
        },
        texte: 'On remplit le garde-manger adverse. Sa tour est sans défense. Touche Armée, puis le garde-manger pour voler des Conserves.',
        cible: () => world(pantry, 34, 14),
        terminee: (s) => Sim.tutorialRaidCompleted(s) && preserves.terminee(),
      },
      {
        id: 'king',
        entree: (s) => Sim.prepareTutorialRaid(s, 'king'),
        texte: (s, ui) => {
          if (!heroOfPlayer(s)) {
            if (s.queues[0].some(({ type }) => type === 'hero')) return 'Ton Roi-Rat est en formation.';
            return 'On t’offre des rubis. À la Grande Décharge, touche Héros pour recruter le Roi-Rat.';
          }
          if (ui.context.baseId) return 'Ton Roi-Rat est prêt. Ferme la sélection de la tour avec la croix.';
          return 'On remet des cadavres près du Roi-Rat. Sélectionne-le et lance la Curée pour les dévorer après le combat.';
        },
        cible: (s, ui) => {
          const king = heroOfPlayer(s);
          if (!king) return towerButton(ui, 'heroAction');
          if (ui.context.baseId) return hud('closeSelection');
          return ui.selected.has(king.id) && ui.selected.size === 1
            ? hud('kingFeastAction') : world(king, 25, 15);
        },
        terminee: Sim.tutorialRaidCompleted,
        suivant: (s) => Sim.prepareTutorialRaid(s, 'peste'),
      },
      servedDish('peste', 'la Marmite de la Peste',
        'Tour niveau 3 et stock complété. Les rats proches du lieu de cuisson volent de la vie en attaquant.'),
      { id: 'end', terminee: () => false },
    ];
  }
  const camp = nearest(state.camps.filter(({ espece }) => espece === 'sanglier'));
  const campPopulation = (s) => s.monsters.filter((monster) => monster.camp === camp.name && monster.hp > 0).length;
  const boarsAtStart = campPopulation(state);
  const cache = nearest(state.caches);
  const expedition = { x: tower.x + 500, y: tower.y };
  let cacheReadyAt;
  let campaignServings;
  const servingsAway = (s) => ['ragout', 'roti', 'banquet']
    .reduce((total, dish) => total + Sim.tutorialServings(s, 'campagne', dish), 0);
  return [
    {
      id: 'ingredients',
      terminee: (s, ui) => ui.ingredientsRead,
    },
    {
      id: 'boars',
      texte: (s, ui) => hasArmy(s, ui)
        ? 'Touche Attaquer, puis le camp de Sangliers entouré pour récolter de la Viande.'
        : 'Touche Armée, puis mène tes troupes au camp de Sangliers entouré.',
      cible: () => world(camp, 40),
      entree: meat.entree,
      terminee: (s) => campPopulation(s) < boarsAtStart && meat.terminee(),
    },
    servedDish('ragout', 'le Ragoût',
      'On complète ta Viande. Seules tes unités à moins de 350 px du lieu de cuisson profitent du plat : rassemble l’armée autour.',
      (s) => Sim.prepareTutorialCooking(s, { foyer })),
    {
      id: 'braises',
      texte: 'On allume le foyer. Sélectionne ton armée et envoie-la sur le foyer pour gagner des Épices. Les Cuistots ne brûlent pas dans les braises.',
      cible: () => world(foyer, 35),
      entree: spices.entree,
      terminee: () => foyer.holder === 0 && spices.terminee(),
    },
    servedDish('roti', 'le Rôti aux épices',
      'On passe ta tour au niveau 2 et on complète le stock. Le Rôti donne +20 % de vitesse.',
      (s) => Sim.prepareTutorialCooking(s, { cache })),
    {
      id: 'cache',
      texte: 'On remplit la cache. Envoie ton armée la tenir. Tu peux aussi piller le garde-manger adverse, et le tien peut être pillé.',
      cible: () => world(cache, 30, 10),
      entree: () => {
        preserves.entree();
        cacheReadyAt = cache.readyAt;
      },
      terminee: () => cache.readyAt > cacheReadyAt && preserves.terminee(),
    },
    servedDish('banquet', 'le Grand Banquet',
      'On passe ta tour au niveau 3 et on complète le stock. Rassemble tes troupes autour de la tour.'),
    {
      id: 'campaign',
      entree: (s) => {
        campaignServings = servingsAway(s);
        Sim.prepareTutorialCooking(s, { dish: 'ragout', campaign: true });
      },
      texte: (s) => {
        const kitchen = s.fieldKitchens[0];
        if (kitchen) {
          const cooking = Sim.fumets(s).some(({ at }) => at === 'campagne');
          const action = cooking ? 'Ton plat cuit.' : 'Touche ta cuisine de campagne et lance le Ragoût.';
          return action + ' L’adversaire voit la fumée du plat (le fumet) à travers le brouillard.';
        }
        if (!heroOfPlayer(s)) {
          if (s.queues[0].some(({ type }) => type === 'hero')) return 'Ton Grand Chef est en formation.';
          return 'On t’offre des rubis et de la Viande. Recrute le Grand Chef à la tour.';
        }
        if (!Sim.tutorialCampFarEnough(s, heroOfPlayer(s))) return 'Sélectionne le Grand Chef et envoie-le vers l’anneau, loin de ta tour.';
        return 'Sélectionne le Grand Chef, puis touche Camp. pour poser une cuisine de campagne.';
      },
      cible: (s, ui) => {
        const kitchen = s.fieldKitchens[0];
        if (kitchen) return ui.context.fieldKitchenId === kitchen.structureId
          ? hud('ragoutAction') : world(kitchen, 28, 14);
        const hero = heroOfPlayer(s);
        if (!hero) return towerButton(ui, 'heroAction');
        if (!ui.selected.has(hero.id)) return hud('heroShortcut');
        return Sim.tutorialCampFarEnough(s, hero) ? hud('fieldKitchenAction') : world(expedition, 28);
      },
      terminee: (s) => Boolean(s.fieldKitchens[0]) && servingsAway(s) > campaignServings,
    },
    { id: 'end', terminee: () => false },
  ];
}

export function createTutorial(state) {
  const chapter = Sim.isCookingTutorial(state) ? 2 : 1;
  const steps = chapter === 2 ? cookingSteps(state) : tutorialSteps(state);
  let index = 0;
  return {
    chapter,
    get step() {
      return steps[index];
    },
    get count() {
      return `${index + 1}/${steps.length}`;
    },
    advance(state, ui) {
      const step = steps[index];
      if (!step.terminee(state, ui)) return false;
      step.suivant?.(state);
      index++;
      steps[index].entree?.(state);
      return true;
    },
  };
}

export function createTutorialOverlay({ bubble, marker, end, ingredients, onExit, onContinue, onRead }) {
  const text = bubble.querySelector('p');
  const count = bubble.querySelector('output');
  const exitButton = bubble.querySelector('button');
  exitButton.onclick = onExit;
  const endButton = end.querySelector('button');
  ingredients.querySelector('button').onclick = onRead;
  const endTitle = end.querySelector('h2');
  const endMessage = end.querySelector('p');

  function updateText(element, message) {
    if (element.textContent !== message) element.textContent = message;
  }

  return {
    hide() {
      bubble.hidden = true;
      marker.hidden = true;
      end.hidden = true;
      ingredients.hidden = true;
    },
    render(tutorial, state, ui, viewport, deck, paused, confirmed) {
      const step = tutorial.step;
      const cooking = tutorial.chapter === 2;
      const rats = cooking && Sim.isRats(state, 0);
      const finished = step.id === 'end';
      const reading = step.id === 'ingredients';
      end.hidden = paused || !finished;
      if (finished) {
        if (rats) {
          updateText(endTitle, 'Rats = voler et dévorer');
          updateText(endMessage, 'Les Cuistots, eux, cuisinent des bonus et protègent leur garde-manger.');
        } else {
          updateText(endTitle, cooking ? 'Cuistots = préparer et protéger' : 'Chapitre 1 terminé');
          updateText(endMessage, cooking
            ? 'Les Rats, eux, volent leurs ingrédients sur les cadavres et chez toi.'
            : '✓ On termine l’amélioration de ta tour.');
        }
        updateText(endButton, cooking ? 'Menu' : 'Continuer');
        endButton.onclick = cooking ? onExit : onContinue;
      }
      if (reading) {
        ingredients.querySelector('[data-rats]').hidden = !rats;
        updateText(ingredients.querySelector('p'), rats
          ? 'Les Rats volent leurs ingrédients. Leurs plats renforcent la horde et l’aident à survivre.'
          : 'Chaque plat donne un bonus à l’armée réunie autour du lieu de cuisson.');
      }
      ingredients.hidden = paused || !reading;
      bubble.hidden = paused || finished || reading;
      updateText(exitButton, cooking ? 'Menu' : 'Passer le didacticiel');
      if (bubble.hidden) {
        marker.hidden = true;
        return;
      }

      const message = typeof step.texte === 'function' ? step.texte(state, ui) : step.texte;
      if (text.textContent !== message) text.textContent = message;
      const counter = (confirmed ? '✓  ' : '') + tutorial.count;
      if (count.textContent !== counter) count.textContent = counter;

      const bottom = deck?.top ?? viewport.height;
      const target = step.cible(state, ui);
      const bounds = targetBounds(target, viewport, bottom, ui);
      const bubbleBounds = bubble.getBoundingClientRect();
      marker.hidden = !bounds;
      if (bounds) {
        marker.dataset.shape = bounds.shape;
        marker.style.left = bounds.left + 'px';
        marker.style.top = bounds.top + 'px';
        marker.style.width = bounds.width + 'px';
        marker.style.height = bounds.height + 'px';
        marker.style.setProperty('--tutorial-direction', (bounds.angle ?? 0) + 'rad');
      }

      const gap = 8;
      const clearance = bounds?.shape === 'ring' ? 6 + bounds.width * 0.06 : gap;
      let top = bottom - bubbleBounds.height - gap;
      if (bounds && bubbleBounds.left < bounds.left + bounds.width + clearance &&
        bubbleBounds.right > bounds.left - clearance && top < bounds.top + bounds.height + clearance &&
        top + bubbleBounds.height > bounds.top - clearance) {
        top = bounds.top - bubbleBounds.height - clearance;
      }
      bubble.style.top = Math.max(gap, top) + 'px';
    },
  };
}

function targetBounds(target, viewport, bottom, ui) {
  if (!target) return null;
  if (target.id) {
    const id = ui.deckFolded && target.id !== 'minimap' ? 'deckHandle' : target.id;
    const element = [id, 'contextNext']
      .map((candidate) => document.getElementById(candidate))
      .find((candidate) => candidate?.getClientRects().length);
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, shape: 'button' };
  }
  const { point, radius, lift } = target;
  const x = point.x * viewport.scale + viewport.ox;
  const y = (point.y - lift) * viewport.scale + viewport.oy;
  if (x >= 0 && x <= viewport.width && y >= 0 && y <= bottom) {
    const r = Math.max(22, radius * viewport.scale);
    return { left: x - r, top: y - r, width: r * 2, height: r * 2, shape: 'ring' };
  }

  const edge = 22;
  const centerX = viewport.width / 2;
  const centerY = bottom / 2;
  const dx = x - centerX;
  const dy = y - centerY;
  const ratio = Math.min((centerX - edge) / Math.abs(dx), (centerY - edge) / Math.abs(dy));
  return {
    left: centerX + dx * ratio - 9,
    top: centerY + dy * ratio - 9,
    width: 18,
    height: 18,
    angle: Math.atan2(dy, dx),
    shape: 'arrow',
  };
}
