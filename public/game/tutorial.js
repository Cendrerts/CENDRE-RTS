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
      texte: (s, ui) => ui.rally === building(s)?.id
        ? 'Touche le terrain pour poser le point de ralliement.'
        : 'On termine le chantier pour toi. Touche le bâtiment, puis Rallier.',
      cible: (s, ui) => ui.rally === building(s)?.id
        ? null : producer(s, ui, 'rallyAction'),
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

export function createTutorial(state) {
  const steps = tutorialSteps(state);
  let index = 0;
  return {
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
      return true;
    },
  };
}

export function createTutorialOverlay({ bubble, marker, end, onExit }) {
  const text = bubble.querySelector('p');
  const count = bubble.querySelector('output');
  bubble.querySelector('button').onclick = onExit;
  end.querySelector('button').onclick = onExit;

  return {
    hide() {
      bubble.hidden = true;
      marker.hidden = true;
      end.hidden = true;
    },
    render(tutorial, state, ui, viewport, deck, paused, confirmed) {
      const step = tutorial.step;
      const finished = step.id === 'end';
      end.hidden = paused || !finished;
      bubble.hidden = paused || finished;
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
    const element = [id, 'contextPrevious', 'contextNext']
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
