import { CendreSim as Sim } from './sim.js';

export function feedbackContext({ state, player, duel, difficulty, selected, width, height }) {
  const enemy = 1 - player;
  const enemyTower = state.bases[enemy];
  const types = new Set(state.units
    .filter(unit => unit.team === player && selected.has(unit.id))
    .map(unit => unit.type));
  const minutes = Math.floor(state.time / 60);
  const seconds = String(Math.floor(state.time % 60)).padStart(2, '0');
  return {
    mode: duel ? 'duel' : 'solo',
    factions: [Sim.factionOf(state, player), Sim.factionOf(state, enemy)].join(' / '),
    difficulty: duel ? 'sans objet' : difficulty,
    time: `${minutes}:${seconds}`,
    tower: state.bases[player].niveau,
    enemyTower: enemyTower && Sim.canSee(state, player, enemyTower) ? enemyTower.niveau : undefined,
    population: `${Sim.populationUsed(state, player)} / ${Sim.populationCap(state, player)}`,
    rubies: Math.floor(state.rubies[player]),
    types: [...types].join(', ') || 'aucun',
    screen: `${width} × ${height}`,
  };
}

function feedbackBody(text, context) {
  return [
    text, '', '---',
    'Mode : ' + context.mode,
    'Factions (vous / adversaire) : ' + context.factions,
    'Difficulté : ' + context.difficulty,
    'Temps : ' + context.time,
    'Tour : ' + context.tower,
    'Tour adverse : ' + (context.enemyTower ?? 'inconnue'),
    'Population : ' + context.population,
    'Rubis : ' + context.rubies,
    'Types sélectionnés : ' + context.types,
    'Écran : ' + context.screen,
  ].join('\n');
}

export function feedbackUrl(text, context) {
  const params = new URLSearchParams({
    title: 'Retour : ' + Array.from(text).slice(0, 60).join(''),
    body: feedbackBody(text, context),
    labels: 'retour,bloqué',
  });
  const base = 'https://github.com/Cendrerts/CENDRE-RTS/issues/new?';
  if ((base + params).length >= 8000) params.set('body', '');
  return base + params;
}

const draftKey = 'cendre.feedback';

export function installFeedback(begin) {
  const dialog = document.querySelector('#feedbackDialog');
  const note = dialog.querySelector('textarea');
  const status = dialog.querySelector('[role=status]');
  const send = dialog.querySelector('#sendFeedback');
  const confirm = dialog.querySelector('#confirmFeedback');
  let context;
  let resume;
  let url;
  let draftLoaded = false;

  function fitKeyboard() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    dialog.style.top = viewport.offsetTop + 'px';
    dialog.style.height = viewport.height + 'px';
    dialog.classList.toggle('compact', viewport.height < 240);
    dialog.classList.toggle('short', viewport.height < 145);
  }

  function refresh() {
    send.disabled = !note.value.trim();
    confirm.hidden = true;
    url = feedbackUrl(note.value, context);
    const needsPaste = !new URL(url).searchParams.get('body');
    showStatus(needsPaste ? 'Texte long : copiez puis collez dans GitHub.' : '');
  }

  function showStatus(message) {
    const mode = context.mode === 'duel' ? 'Le duel continue.' : 'Partie en pause.';
    status.textContent = message ? mode + ' ' + message : mode;
  }

  function open() {
    if (dialog.open) return;
    const session = begin();
    if (!session) return;
    ({ context, resume } = session);
    if (!draftLoaded) {
      try {
        note.value = localStorage.getItem(draftKey) ?? '';
      } catch {
        // Le brouillon reste en mémoire si le stockage est bloqué.
      }
      draftLoaded = true;
    }
    refresh();
    fitKeyboard();
    window.visualViewport?.addEventListener('resize', fitKeyboard);
    window.visualViewport?.addEventListener('scroll', fitKeyboard);
    dialog.showModal();
    note.focus({ preventScroll: true });
  }

  document.querySelector('#feedback').onclick = open;
  document.querySelector('#pausedFeedback').onclick = open;
  window.addEventListener('keydown', event => {
    if (dialog.open) event.stopImmediatePropagation();
  }, true);
  note.oninput = () => {
    refresh();
    try {
      localStorage.setItem(draftKey, note.value);
    } catch {
      // Saisie possible même sans stockage.
    }
  };
  send.onclick = () => {
    window.open(url, '_blank', 'noopener,noreferrer');
    confirm.hidden = false;
  };
  dialog.querySelector('#copyFeedback').onclick = async () => {
    try {
      await navigator.clipboard.writeText(feedbackBody(note.value, context));
      showStatus('Retour copié.');
    } catch {
      note.focus();
      note.select();
      showStatus('Copiez le texte sélectionné manuellement.');
    }
  };
  function clearDraft() {
    note.value = '';
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // La fermeture reste possible.
    }
    dialog.close();
  }
  confirm.onclick = clearDraft;
  dialog.querySelector('#cancelFeedback').onclick = clearDraft;
  dialog.onclose = () => {
    window.visualViewport?.removeEventListener('resize', fitKeyboard);
    window.visualViewport?.removeEventListener('scroll', fitKeyboard);
    resume();
  };
}
