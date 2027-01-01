import { installFeedback, feedbackContext } from './feedback.js';
import { drawSpellGround, drawSpellHighlights, poisonColor, resetSpellVisuals, slowColor, spellVisuals } from './spell-visuals.js';
import { restorePrivateAbilities } from './snapshot-units.js';
import { abilityCard, spellResearchEffects, bindActionCard, costText, fieldKitchenCard, kingFeastCard, rankCard, towerBoostCards } from './action-cards.js';
import { actionCardValues } from './action-card-values.js';
import { trackResourceSpend } from './resource-feedback.js';
import { ATTACK_ONE_ICON_PATH, GROUP_HEAL_ICON_PATH, POISON_ICON_PATH, SHIELD_ICON_PATH, SLOW_ICON_PATH, iconSvg } from './icons.js';
import { buildingCard, researchEffect, unitCard } from './fiches.js';
import { paginateActions, panelModel } from './panel.js';
import { formatPerformance } from './performance-display.js';
import { readSettings, writeSettings } from './settings.js';
import { bindAudioUnlock } from './audio-unlock.js';
import { shouldAutoPause } from './auto-pause.js';
import { clearSoloSave, readSoloSave, soloSaveLabel, writeSoloSave } from './solo-save.js';
import { handleAbandonChoice } from './abandon-duel.js';
import { minimapToWorld, clampCamera, attackDirection, groupAttackAlerts, latestTeamAttack, groupCenter } from './camera.js';
'use strict';
import { CuistotsAmbience } from './cuistots-ambience.js';
import { orderFeedback, drawOrderFeedback, vibrateOrder } from './order-feedback.js';
import { orderQueuePoints } from './order-queue.js';
import { UnitVoices, selectionVoice } from './unit-voices.js';
import { orderIds, unitLabel, buildingSelectionVisuals, buildingsOfType, selectedProducers, selectedRecruitCommand, selectedRallyCommand, armyUnits, armyToastText, groupToastText, restorePortraitSelection, cameraBounds, unitsOfType, createFieldDoubleTap, createPortraitTap, unitsInBox, boxSelection } from './selection.js';
import { createGestures } from './gestures.js';
import { createDeckActivity, deckPointerZone, finishDeckGesture, startDeckBand, trackDeckMovement } from './deck-gesture.js';
import { constructionBarBounds, resolveTap, isEmptyTap, neutralInfoText } from './tap.js';
import { installMobileDisplay } from './mobile-display.js';
import { initTouchUI } from './mobile.js';
import { createControlGroups, groupUnits, assignGroup, initControlGroups, createGroupTap } from './control-groups.js';
import { NetworkMotion, pollDelay } from './network-motion.js';
import { RealtimeClient, RealtimeMotion, normalizeRoomCode, networkQuality } from './realtime.js';
import { decodeSnapshotFog } from './snapshot-fog.js';
let realtime = null;
import { ratSVG } from './rats.js';
import { cookSVG } from './cooks.js';
import { drawMinimap, exploredCamps } from './minimap.js';
import { mettreAJourCachesConnues } from './caches-connues.js';
import { loadSkirmishTerrain } from './terrain.js';
import { TEAM_COLORS, HEALTH_BAR_TOP_OFFSET, drawHealthBar, drawTeamMarker, selectionRing, unitFeet, drawCargoRuby, drawMine, drawMineWorkerCount, MINE_SPRITE_URL } from './unit-overlays.js';
import { createRenderCache, prepareDrawList, unitAppearance } from './render-cache.js';
import { buildingArt, buildingSpriteBounds, createContactShadow, drawBuildingSprite, loadBuildingImages } from './building-sprites.js';
import { createBraisesRenderer } from './braises-render.js';
import { LIZARD_SPRITE_WIDTH, monsterSpriteFacing, monsterSpriteSize } from './monster-sprites.js';
import { CAPACITES, SPELLS, TOWER_BOOSTS, UPGRADES } from './equilibrage.js';
import { CendreSim as Sim } from './sim.js';
import { createAI } from './ai.js';
import { createSoloOpponent, createTutorial, createTutorialOverlay, tutorialAvailable } from './tutorial.js';
let soloAI = null;
let tutorial = null;
let tutorialCameraMoved = false;
let tutorialIngredientsRead = false;
let tutorialConfirmedUntil = 0;
let soloDifficulty = 'normal';
const soloSaveInterval = 15;
let nextSoloSaveAt = soloSaveInterval;
const { W, H, CELL, COLS, ROWS, TYPES, RULES } = Sim;
const canvas = document.querySelector('#field'),
  ctx = canvas.getContext('2d'),
  $ = (s) => document.querySelector(s),
  mini = $('#minimap'),
  mc = mini.getContext('2d');
const renderCache = createRenderCache(() => document.createElement('canvas'));
const buildingImages = loadBuildingImages(() => new Image());
const buildingShadow = createContactShadow(document.createElement('canvas'));
const drawBraises = createBraisesRenderer(buildingShadow);
const mineImage = new Image();
mineImage.src = MINE_SPRITE_URL;
const debug = new URLSearchParams(location.search).get('debug') === '1';
const debugDisplay = debug ? document.createElement('output') : null;
if (debugDisplay) {
  debugDisplay.id = 'debugDisplay';
  document.body.append(debugDisplay);
}
let duelFrameMaxMs = 0;
let preparedUnits = [];
const terrain = new Image();
const monsterSprites = new Map();
const monsterPoses = new Map();
for (const [type, file, width, shadowX, shadowY, shadowOffset] of [
  ['sanglier', 'sanglier-des-cendres.png', 48, 23, 9, 3],
  ['lezard', 'lezard-piment.png', LIZARD_SPRITE_WIDTH, 25, 6, 2],
  ['goinfre', 'goinfre-des-cendres.png', 80, 39, 12, 4],
]) {
  const image = new Image();
  monsterSprites.set(type, { image, width, shadowX, shadowY, shadowOffset });
  image.src = new URL('./assets/objets/' + file, import.meta.url).href;
}
const terrainReady = loadSkirmishTerrain(Sim, terrain);
terrainReady.catch((error) => console.error('Chargement du terrain peint', error));
const fog = document.createElement('canvas');
fog.width = COLS;
fog.height = ROWS;
const fc = fog.getContext('2d');
const smokePuff = document.createElement('canvas');
smokePuff.width = 48;
smokePuff.height = 48;
const smokeCtx = smokePuff.getContext('2d');
const smokeGradient = smokeCtx.createRadialGradient(24, 24, 0, 24, 24, 24);
smokeGradient.addColorStop(0, '#d8d4cc');
smokeGradient.addColorStop(0.5, '#b4aea4d9');
smokeGradient.addColorStop(1, '#88888800');
smokeCtx.fillStyle = smokeGradient;
smokeCtx.fillRect(0, 0, 48, 48);
const noFumets = [];
let soloFumets = noFumets;
let fumetState;
let fumetRagoutReadyAt;
let festinCooking;
let fumetRotiReadyAt;
let fumetBouillonReadyAt;
let fumetBanquetReadyAt;
let fumetPesteReadyAt;
const unitSprites = [cookSVG, ratSVG].map((portrait, faction) => {
  const units = Object.entries(Sim.unitsFor(null, faction));
  return TEAM_COLORS.map((color) => Object.fromEntries(units.map(([type, stats]) => {
    const appearance = unitAppearance(type, stats);
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(portrait(appearance.sprite, color));
    return [type, { ...appearance, image }];
  })));
});
const factionNames = { cuistots: 'Cuistots-Furieux', rats: 'Rats-Goût' };
let state = Sim.create(),
  selected = new Set(),
  activeUnitType = null,
  player = 0,
  chosenFaction = 'cuistots',
  running = false,
  paused = false,
  last = 0,
  toastTimer = null,
  lastUI = 0,
  zoom = 2,
  cameraX = 480,
  cameraY = 650,
  scale = 1,
  ox = 0,
  oy = 0,
  marker = null,
  attackMoveArmed = false,
  selectedMine = null;
const portraitTap = createPortraitTap();
const armyTap = createGroupTap();
let isolatedPortrait = null;
const fieldDoubleTap = createFieldDoubleTap();
let networkGroups = createControlGroups();
let controlGroupsUI;
let lastObservedAttack = null;
function controlGroups() {
  if (net) return networkGroups;
  state.controlGroups ??= createControlGroups();
  return state.controlGroups;
}
let settings = readSettings();
const performanceDisplay = $('#performanceDisplay');
let samplePerformance = null;
const voices = new UnitVoices({ volume: settings.voiceVolume });
let ambience = null;
function updateAmbience() {
  if (!ambience) return;
  const base = Sim.isCooks(state, player) ? state.bases[player] : state.bases[1 - player];
  ambience.basePosition = base;
  ambience.updateCamera(
    { x: cameraX, y: cameraY },
    running && !paused && !document.hidden && Sim.isCooks(state, base.team) && base.hp > 0,
  );
}
function unlockAmbience() {
  try {
    voices.initialize();
    ambience ??= new CuistotsAmbience({ context: voices.context, basePosition: state.bases[0] });
    ambience.volume = settings.ambienceVolume;
    updateAmbience();
    void ambience.start().catch(console.error);
  } catch (error) {
    console.error(error);
  }
}
const audioButton = document.createElement('button');
audioButton.id = 'audioUnlock';
audioButton.innerHTML = iconSvg('muted');
audioButton.setAttribute('aria-label', 'Activer le son');
audioButton.style.minWidth = '44px';
audioButton.style.minHeight = '44px';
$('#soundSetting').append(audioButton);
bindAudioUnlock({ document, window, button: audioButton, onActive: unlockAmbience });
document.addEventListener('visibilitychange', updateAmbience);
addEventListener('pagehide', () => ambience?.updateCamera({ x: cameraX, y: cameraY }, false));
function playSelectionVoice(units) {
  if (!running || paused) return;
  const voice = selectionVoice(units, player, state);
  if (voice) void voices.select(voice);
}
function showOrderFeedback(action, point, ids) {
  const feedback = orderFeedback(action);
  if (!feedback || !ids.length) return;
  marker = { ...feedback, ...point, started: performance.now(), targetId: action.target?.id, base: action.target?.base };
  const voice = selectionVoice(state.units.filter((unit) => ids.includes(unit.id)), player, state);
  if (voice) void voices.acknowledge(voice);
  vibrateOrder(settings.vibration);
}
let buildGhost = null;
let touchUI = null;
const gestures = createGestures();
const fieldPointers = new Set();
const minZoom = 1;
const maxZoom = 3.5;
let selectionBox = null;
let holdIndicator = null;
let viewWidth = canvas.clientWidth,
  viewHeight = canvas.clientHeight;
function portraitFor(type, team = player) {
  const monster = monsterSprites.get(type);
  if (monster) return `<img src="${monster.image.src}" alt="">`;
  if (type === 'fieldKitchen') return iconSvg('ragout');
  const portraitType = unitAppearance(type, Sim.stats(type, team, state)).sprite;
  return Sim.isRats(state, team) ? ratSVG(portraitType) : cookSVG(portraitType);
}
let deckFolded = false;
const deckActivity = createDeckActivity(setDeckFolded);
let followedUnit = null;
function setupPortraits() {
  deckFolded = false;
  deckActivity.press(performance.now());
  followedUnit = null;
  armyTap.reset();
  isolatedPortrait = null;
  voices.reset();
  portraitTap.reset();
  fieldDoubleTap.reset();
  panelContext = {};
}
function layout() {
  fieldDoubleTap.reset();
  // Keep units and touch targets at their established screen size on the larger map.
  scale = Math.max(viewWidth / 1680, viewHeight / 940) * zoom;
  const center = clampCamera(cameraX, cameraY, viewWidth, viewHeight, scale, W, H);
  cameraX = center.x;
  cameraY = center.y;
  ox = viewWidth / 2 - cameraX * scale;
  oy = viewHeight / 2 - cameraY * scale;
}
function resize() {
  const rect = canvas.getBoundingClientRect();
  viewWidth = Math.max(1, rect.width);
  viewHeight = Math.max(1, rect.height);
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(viewWidth * dpr),
    height = Math.round(viewHeight * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  layout();
}
function cancelFieldInput() {
  touchUI?.stop();
  gestures.reset();
  holdIndicator = null;
  selectionBox = null;
  for (const id of fieldPointers) {
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  fieldPointers.clear();
  portraitTap.reset();
  fieldDoubleTap.reset();
}
installMobileDisplay({
  canvas,
  onResize: resize,
  onCancel: cancelFieldInput,
});
function notify(text) {
  const toast = $('#toast');
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 2000);
}
function viewportUnits(t) {
  return unitsOfType(state.units, player, t, cameraBounds(ox, oy, scale, viewWidth, viewHeight));
}
function replaceSelection(ids) {
  spellArmed = null;
  selected = ids;
  activeUnitType = null;
}

function currentOrderIds(requiredType = null) {
  return orderIds(state.units, player, selected, activeUnitType, requiredType);
}

function pruneSelection() {
  selected = new Set(orderIds(state.units, player, selected, null));
  if (activeUnitType && !currentOrderIds().length) activeUnitType = null;
}

function clearSelection() {
  panelContext = {};
  buildGhost = null;
  replaceSelection(new Set());
  selectedMine = null;
  portraitTap.reset();
  fieldDoubleTap.reset();
  notify('Sélection vidée');
  updateUI();
}
function selectType(t, scope = 'all') {
  fieldDoubleTap.reset();
  panelContext = {};
  buildGhost = null;
  const groups = viewportUnits(t),
    units = scope === 'all' ? groups.total : groups.visible;
  replaceSelection(new Set(units.map((u) => u.id)));
  selectedMine = null;
  revealDeckSelection(selected.size > 0);
  playSelectionVoice(units);
  updateUI();
  notify(
    selected.size
      ? selected.size +
          ' ' +
          unitLabel(t, selected.size, Sim.factionIndex(state, player)) +
          ' · ' +
          (scope === 'all' ? 'Toute la carte' : 'Vue actuelle')
      : groups.total.length
        ? 'Aucune unité de ce type dans la vue · Double-tap pour toute la carte'
        : 'Aucune unité de ce type',
  );
}

let panelContext = {};
let panelRoot = null;
let panelSignature = '';
let patrolArmed = false;
let rallyArmed = false;
let spellArmed = null;
const spellPointer = { active: false, x: 0, y: 0, pointerType: '' };
const approachDash = [5, 4];
let queueArmed = false;
let queueSelection = '';

function cancelRally() {
  if (!rallyArmed) return;
  rallyArmed = false;
  notify('Ralliement annulé');
}

function toggleRally() {
  spellArmed = null;
  if (rallyArmed) {
    cancelRally();
    return;
  }
  attackMoveArmed = false;
  patrolArmed = false;
  buildGhost = null;
  rallyArmed = true;
  notify('Ralliement · Touchez la carte');
}

let observedBuildSession;
let observedBuildFailure = 0;
let observedHarvestFeedback = 0;
let harvestToastAt = -Infinity;
const observedTowerLosses = new Map();
let observedCacheCollection;
const knownBraises = new Map();
const knownCaches = new Map();
let observedBraisesCycle = -1;
function visibleBraises() {
  for (const foyer of state.braises || []) {
    if (Sim.visibleAt(state, player, foyer.x, foyer.y)) knownBraises.set(foyer.name, { ...foyer });
  }
  return [...knownBraises.values()];
}
function updateUI() {
  const buildSession = running ? net || state : null;
  if (observedBuildSession !== buildSession) {
    observedBuildSession = buildSession;
    observedBuildFailure = 0;
    observedHarvestFeedback = 0;
    harvestToastAt = -Infinity;
  }
  const failure = state.buildFailures?.findLast((event) => event.team === player && state.time - event.time < 5);
  if (running && failure?.id > observedBuildFailure) {
    observedBuildFailure = failure.id;
    notify('Construction annulée · ' + failure.reason);
  }
  const collectedAt = state.cacheCollectedAt?.[player];
  if (observedCacheCollection !== undefined && collectedAt != null && collectedAt !== observedCacheCollection) {
    notify('Conserves récupérées : +10');
  }
  observedCacheCollection = collectedAt;
  const braisesCycle = state.time >= 240 ? Math.floor((state.time - 240 + 1e-9) / 150) : -1;
  if (braisesCycle > observedBraisesCycle && state.braises?.some((foyer) => foyer.lit)) notify('Braises allumées');
  observedBraisesCycle = braisesCycle;
  const harvestFeedback = running && (net ? state.harvestFeedback : state.harvestFeedback?.[player]);
  const now = performance.now();
  if (running && harvestFeedback?.id > observedHarvestFeedback) {
    observedHarvestFeedback = harvestFeedback.id;
    if (state.time - harvestFeedback.time < 5 && now - harvestToastAt >= 1000) {
      harvestToastAt = now;
      const { redirected, limit } = harvestFeedback;
      notify(redirected
        ? `Mine pleine (${limit}/${limit}) : ouvrier envoyé à la mine la plus proche`
        : 'Toutes tes mines sont pleines');
    }
  }
  pruneSelection();
  const stock = state.ingredients[player];
  for (const ingredient of ['viande', 'epices', 'conserves']) {
    $('#' + ingredient).textContent = Math.floor(stock[ingredient]);
  }
  $('#rubies').textContent = Math.floor(state.rubies[player]);
  $('#population').textContent = Sim.populationUsed(state, player) + ' / ' + Sim.populationCap(state, player);
  $('#clock').textContent =
    String(Math.floor(state.time / 60)).padStart(2, '0') +
    ':' +
    String(Math.floor(state.time % 60)).padStart(2, '0');
  for (const tower of state.watchtowers) {
    const losses = tower.losses[player];
    const key = tower.name;
    if (observedTowerLosses.has(key) && losses > observedTowerLosses.get(key)) notify('Tour de guet perdue');
    observedTowerLosses.set(key, losses);
  }
  renderContextPanel();
  touchUI?.refresh();
  controlGroupsUI?.refresh();
}

$('#chooseHuman').onclick = () => chooseFaction('cuistots');
$('#chooseGhost').onclick = () => chooseFaction('rats');
function menuFactions() {
  return [chosenFaction, $('#opponentFaction').value];
}
function chooseFaction(faction) {
  chosenFaction = faction;
  $('#chooseHuman').setAttribute('aria-pressed', String(faction === 'cuistots'));
  $('#chooseGhost').setAttribute('aria-pressed', String(faction === 'rats'));
}
const welcomeTitle = $('#modalTitle').textContent;
const welcomeText = $('#modalText').textContent;
const startLabel = $('#start').innerHTML;
const resumeSoloButton = document.createElement('button');
resumeSoloButton.type = 'button';
resumeSoloButton.id = 'resumeSolo';
resumeSoloButton.className = 'primary';
resumeSoloButton.hidden = true;
$('.factions').before(resumeSoloButton);
let savedSolo = readSoloSave();
if (savedSolo) {
  const details = document.createElement('small');
  details.textContent = soloSaveLabel(savedSolo);
  resumeSoloButton.append('Reprendre la partie', details);
  resumeSoloButton.hidden = false;
}
function saveActiveSolo() {
  if (net || tutorial || !running || state.winner !== null) return;
  writeSoloSave({ state, player, difficulty: soloDifficulty, cameraX, cameraY, zoom });
}
function discardSoloSave() {
  clearSoloSave();
  savedSolo = null;
  resumeSoloButton.hidden = true;
}
resumeSoloButton.onclick = () => {
  if (net || running || !savedSolo || $('#joinRoom').disabled) return;
  const save = savedSolo;
  savedSolo = null;
  resumeSoloButton.hidden = true;
  beginSolo(save, true);
};
$('#matchMenu').onclick = async () => {
  if (net?.finished) await leaveRoom();
  $('#veil').classList.remove('match-ended');
  $('#matchStats')?.remove();
  $('#modalTitle').textContent = welcomeTitle;
  $('#modalText').textContent = welcomeText;
  $('#start').innerHTML = startLabel;
  $('#veil').style.display = 'flex';
};
$('#start').onclick = async () => {
  if (net?.finished) await leaveRoom();
  if (net) {
    notify('Quittez le salon avant de lancer le solo.');
    return;
  }
  discardSoloSave();
  const newState = Sim.create({ factions: menuFactions() });
  beginSolo({
    state: newState,
    player: 0,
    difficulty: $('#aiDifficulty').value,
    cameraX: newState.bases[0].x,
    cameraY: newState.bases[0].y,
    zoom: 2.6,
  }, false);
};
const tutorialOverlay = createTutorialOverlay({
  bubble: $('#tutorialBubble'),
  marker: $('#tutorialMarker'),
  end: $('#tutorialEnd'),
  ingredients: $('#tutorialIngredients'),
  onExit: quitSolo,
  onContinue: () => {
    if (Sim.isCooks(state, player)) launchTutorial(2, state.factions);
    else quitSolo();
  },
  onRead: () => {
    if (tutorial?.step.id !== 'ingredients') return;
    tutorialIngredientsRead = true;
    paused = false;
    updateTutorial(performance.now());
    updateUI();
  },
});
function launchTutorial(chapter, factions) {
  const lesson = Sim.createTutorial(factions, chapter);
  beginSolo({
    state: lesson,
    player: 0,
    difficulty: $('#aiDifficulty').value,
    cameraX: lesson.bases[0].x,
    cameraY: lesson.bases[0].y,
    zoom: 2.6,
  }, false);
}

function canLaunchTutorial() {
  return tutorialAvailable({
    duel: Boolean(net),
    invitation: $('#veil').classList.contains('invitation'),
    running,
    connecting: $('#joinRoom').disabled,
  });
}

$('#tutorialStart').onclick = () => {
  if (canLaunchTutorial()) launchTutorial(1, menuFactions());
};
$('#tutorialCookingStart').onclick = () => {
  if (canLaunchTutorial()) launchTutorial(2, ['cuistots', menuFactions()[1]]);
};

function beginSolo(save, startPaused) {
  $('#veil').classList.remove('match-ended');
  resetSpellVisuals();
  state = save.state;
  monsterPoses.clear();
  lastObservedAttack = null;
  observedTowerLosses.clear();
  observedCacheCollection = undefined;
  knownBraises.clear();
  knownCaches.clear();
  observedBraisesCycle = -1;
  controlGroupsUI?.reset();
  replaceSelection(new Set());
  player = save.player;
  soloDifficulty = save.difficulty;
  soloAI = createSoloOpponent(state, player, soloDifficulty, createAI);
  tutorial = Sim.isTutorial(state) ? createTutorial(state) : null;
  if (tutorial) {
    tutorialCameraMoved = false;
    tutorialIngredientsRead = false;
    tutorialConfirmedUntil = 0;
    panelContext = {};
    buildGhost = null;
    selectedMine = null;
    attackMoveArmed = false;
    patrolArmed = false;
    queueArmed = false;
    notify('');
  }
  nextSoloSaveAt = state.time + soloSaveInterval;
  running = true;
  paused = startPaused || tutorial?.chapter === 2;
  zoom = save.zoom;
  cameraX = save.cameraX;
  cameraY = save.cameraY;
  layout();
  setupPortraits();
  $('#veil').style.display = 'none';
  $('#pause').innerHTML = iconSvg('pause');
  if (startPaused) openPauseMenu();
  updateUI();
  if (tutorial?.chapter === 2) {
    updateTutorial(performance.now());
    $('#tutorialIngredients button').focus();
  }
  if (!startPaused && !tutorial) {
    notify('Explorez avec vos unités. Glisser : caméra · Maintenir + glisser : sélection · 2 doigts : zoom');
  }
}
$('#all').onclick = () => {
  fieldDoubleTap.reset();
  panelContext = {};
  selectedMine = null;
  const units = state.units.filter((u) => u.team === player && u.hp > 0);
  replaceSelection(new Set(units.map((u) => u.id)));
  revealDeckSelection(selected.size > 0);
  playSelectionVoice(units);
  updateUI();
};
$('#retreat').onclick = () => {
  patrolArmed = false;
  const ids = currentOrderIds();
  attackMoveArmed = false;
  syncAttackButtons();
  if (net) sendCommand({ kind: 'retreat', ids });
  else Sim.disengage(state, ids);
  notify('Décrocher · Déplacement sans riposte');
};
$('#hold').onclick = () => {
  patrolArmed = false;
  if (net) {
    sendCommand({ kind: 'hold', ids: currentOrderIds() });
    return;
  }
  Sim.hold(state, player, currentOrderIds());
  notify('Position tenue · Attaque des ennemis à portée');
};
function applySettings() {
  performanceDisplay.hidden = !settings.showPerformance;
  if (!settings.showPerformance) samplePerformance = null;
  else samplePerformance ??= createPerformanceSampler();
  voices.volume = settings.voiceVolume;
  if (voices.output) voices.output.gain.value = settings.voiceVolume;
  if (ambience) ambience.volume = settings.ambienceVolume;
  document.body.classList.toggle('large-interface', settings.interfaceSize === 'large');
  updateAmbience();
}
$('#vibrationEnabled').checked = settings.vibration;
$('#joystickEnabled').checked = settings.joystick;
$('#showPerformance').checked = settings.showPerformance;
$('#voiceVolume').value = settings.voiceVolume * 100;
$('#ambienceVolume').value = settings.ambienceVolume * 100;
$('#interfaceSize').value = settings.interfaceSize;
for (const id of ['vibrationEnabled', 'joystickEnabled', 'showPerformance', 'voiceVolume', 'ambienceVolume', 'interfaceSize']) {
  $('#' + id).addEventListener('input', () => {
    settings = writeSettings({
      vibration: $('#vibrationEnabled').checked,
      joystick: $('#joystickEnabled').checked,
      showPerformance: $('#showPerformance').checked,
      voiceVolume: Number($('#voiceVolume').value) / 100,
      ambienceVolume: Number($('#ambienceVolume').value) / 100,
      interfaceSize: $('#interfaceSize').value,
    });
    applySettings();
  });
}
applySettings();
installFeedback(() => {
  if (!running) return;
  const duel = !!net;
  const wasPaused = paused;
  const context = feedbackContext({
    state, player, duel, difficulty: soloDifficulty, selected,
    width: innerWidth, height: innerHeight,
  });
  cancelFieldInput();
  if (!duel) {
    paused = true;
    updateAmbience();
  }
  return {
    context,
    resume() {
      if (duel) return;
      paused = wasPaused;
      updateAmbience();
    },
  };
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveActiveSolo();
});
window.addEventListener('pagehide', saveActiveSolo);
function closePauseMenu() {
  if ($('#pauseMenu').hidden) return;
  $('#pauseMenu').hidden = true;
  $('#abandonActions').hidden = true;
  if (!net) paused = false;
  updateAmbience();
  $('#pause').focus();
}
function openPauseMenu() {
  if (!running) return;
  touchUI?.stop();
  $('#pauseMenu').hidden = false;
  $('#settingsPanel').hidden = true;
  $('#abandonActions').hidden = true;
  $('#pauseActions').hidden = false;
  $('#pauseTitle').textContent = 'Pause';
  $('#pauseStatus').textContent = net ? 'Partie en cours' : 'Partie en pause';
  $('#quitGame').textContent = net ? 'Quitter le duel' : 'Quitter la partie';
  if (!net) paused = true;
  updateAmbience();
  $('#resumeGame').focus();
}
$('#pause').onclick = () => {
  if (!$('#pauseMenu').hidden) {
    closePauseMenu();
    return;
  }
  openPauseMenu();
};
function autoPause(hidden) {
  if (shouldAutoPause({ multiplayer: !!net, hidden, running, paused })) {
    openPauseMenu();
  }
}
document.addEventListener('visibilitychange', () => autoPause(document.visibilityState === 'hidden'));
window.addEventListener('pagehide', () => autoPause(true));
$('#closePause').onclick = closePauseMenu;
$('#resumeGame').onclick = closePauseMenu;
$('#pauseMenu').onclick = (event) => {
  if (event.target === $('#pauseMenu')) closePauseMenu();
};
$('#openSettings').onclick = () => {
  $('#pauseActions').hidden = true;
  $('#settingsPanel').hidden = false;
  $('#pauseTitle').textContent = 'Réglages';
  $('#vibrationEnabled').focus();
};
$('#backPause').onclick = () => {
  $('#settingsPanel').hidden = true;
  $('#abandonActions').hidden = true;
  $('#pauseActions').hidden = false;
  $('#pauseTitle').textContent = 'Pause';
  $('#openSettings').focus();
};
function openAbandonDialog() {
  if (!net || !running || net.finished) return;
  openPauseMenu();
  $('#pauseActions').hidden = true;
  $('#abandonActions').hidden = false;
  $('#pauseTitle').textContent = 'Abandonner le duel ?';
  $('#pauseStatus').textContent = 'La partie continue. Quitter compte comme un abandon.';
  $('#continueDuel').focus();
}
function resolveAbandonDialog(choice) {
  if ($('#pauseMenu').hidden || $('#abandonActions').hidden) return;
  closePauseMenu();
  handleAbandonChoice(choice, () => {
    if (net && running && !net.finished) void leaveRoom();
  });
}
$('#continueDuel').onclick = () => resolveAbandonDialog('continue');
$('#abandonDuel').onclick = () => resolveAbandonDialog('abandon');
$('#quitGame').onclick = () => {
  if (net) {
    openAbandonDialog();
    return;
  }
  quitSolo();
};
function quitSolo() {
  closePauseMenu();
  running = false;
  if (tutorial) {
    const menuButton = tutorial.chapter === 2 ? '#tutorialCookingStart' : '#tutorialStart';
    tutorial = null;
    tutorialOverlay.hide();
    paused = false;
    panelContext = {};
    buildGhost = null;
    $('#matchMenu').click();
    $(menuButton).focus();
  } else {
    discardSoloSave();
    $('#veil').style.display = 'flex';
  }
  replaceSelection(new Set());
  updateAmbience();
  updateUI();
}
window.addEventListener(
  'keydown',
  (event) => {
    if ($('#pauseMenu').hidden) return;
    event.stopImmediatePropagation();
    if (event.key === 'Escape') closePauseMenu();
    if (event.key === 'Tab') {
      const controls = [...$('#pauseMenu').querySelectorAll('button, input, select')].filter(
        (element) => element.getClientRects().length && !element.disabled,
      );
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  },
  true,
);
$('#home').onclick = () => {
  cameraX = state.bases[player].x;
  cameraY = state.bases[player].y;
  layout();
};
$('#fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    } else {
      $('#pauseStatus').textContent = navigator.standalone || matchMedia('(display-mode: standalone)').matches
        ? 'Mode application actif · Les barres système restent gérées par iOS.'
        : 'Safari → Partager → Sur l’écran d’accueil, puis lancez CENDRE depuis son icône.';
    }
  } catch {
    $('#pauseStatus').textContent = 'Plein écran indisponible dans cette vue. Ouvrez le lien dans votre navigateur.';
  }
};
function world(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left - ox) / scale,
    y: (e.clientY - rect.top - oy) / scale,
  };
}
const deckBandPointers = new Map();
function handleDeckBand(e, type) {
  const { pointerId, clientX: x, clientY: y } = e;
  if (type === 'down') {
    if (e.pointerType !== 'touch') return false;
    const inBand = deckZone(e) === 'band';
    const start = { x, y, time: performance.now() };
    if (!startDeckBand(deckBandPointers, pointerId, start, inBand, fieldPointers.size)) return false;
    canvas.setPointerCapture(pointerId);
    return true;
  }
  const start = deckBandPointers.get(pointerId);
  if (!start) return false;
  if (type === 'move') {
    trackDeckMovement(start, x, y);
  } else {
    deckBandPointers.delete(pointerId);
    if (type === 'up' && e.isPrimary && running && !paused) {
      const now = performance.now();
      const gesture = finishDeckGesture(start, x, y, now);
      if (gesture === 'tap') {
        if ($('#selectionToggle').getAttribute('aria-pressed') === 'true') fieldDoubleTap.reset();
        handleFieldTap(e, now - start.time);
      } else {
        applyDeckSwipe(gesture);
      }
    }
  }
  return true;
}

function aimedAbility(spell) {
  return CAPACITES.find(def => def.id === spell && (def.cible === 'point' || def.cible === 'unite'));
}

function aimedPoint(x, y, pointerType) {
  return { x, y: y - (pointerType === 'touch' ? 40 / scale : 0) };
}

function updateSpellPointer(event, type) {
  const rect = canvas.getBoundingClientRect();
  if (type === 'down') {
    if (spellPointer.active) return;
    spellPointer.id = event.pointerId;
    spellPointer.active = true;
    followedUnit = null;
    fieldDoubleTap.reset();
  }
  if (event.pointerId !== spellPointer.id) return;
  spellPointer.x = event.clientX - rect.left;
  spellPointer.y = event.clientY - rect.top;
  spellPointer.pointerType = event.pointerType;
  if (type !== 'up' && type !== 'cancel') return;
  spellPointer.active = false;
  spellPointer.id = null;
  const point = world(event);
  const aim = aimedPoint(point.x, point.y, event.pointerType);
  const onField = document.elementFromPoint(event.clientX, event.clientY) === canvas;
  if (type === 'up' && running && !paused && spellArmed && onField &&
      point.x >= 0 && point.x < Sim.W && point.y >= 0 && point.y < Sim.H && (aim.y >= 0 || aimedAbility(spellArmed)?.famille === 'bond')) {
    handleFieldTap(event, 0);
  } else {
    spellArmed = null;
  }
}

function handleFieldPointer(e, type) {
  if (type === 'down' && (!running || paused)) return;
  if ((spellArmed && type === 'down') || spellPointer.active) {
    if (type === 'down') canvas.setPointerCapture(e.pointerId);
    updateSpellPointer(e, type);
    return;
  }
  if (handleDeckBand(e, type)) return;
  if (type === 'down') {
    if ($('#selectionToggle')?.getAttribute('aria-pressed') === 'true') fieldDoubleTap.reset();
    fieldPointers.add(e.pointerId);
    canvas.setPointerCapture(e.pointerId);
  } else if (!fieldPointers.has(e.pointerId)) return;
  const rect = canvas.getBoundingClientRect();
  const action = gestures.update({
    type,
    id: e.pointerId,
    pointerType: e.pointerType,
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
    time: performance.now(),
  });
  if (type === 'up' || type === 'cancel') fieldPointers.delete(e.pointerId);
  const singlePan = tutorial && fieldPointers.size <= 1 && action?.kind === 'camera' &&
    action.from?.distance === 0 && action.to.distance === 0;
  const beforeX = cameraX;
  const beforeY = cameraY;
  applyFieldGesture(action);
  if (singlePan && (beforeX !== cameraX || beforeY !== cameraY)) tutorialCameraMoved = true;
  if (action?.kind === 'tap') handleFieldTap(e, action.duration);
}
function applyFieldGesture(action) {
  if (!action) return;
  if (action.kind === 'hold') {
    holdIndicator = action;
    if (action.ready) {
      fieldDoubleTap.reset();
      vibrateOrder(settings.vibration);
    }
    return;
  }
  holdIndicator = null;
  if (action.kind === 'camera') {
    followedUnit = null;
    fieldDoubleTap.reset();
    selectionBox = null;
    if (!action.from) return;
    const anchorX = (action.from.x - ox) / scale;
    const anchorY = (action.from.y - oy) / scale;
    const ratio = action.from.distance > 0 ? action.to.distance / action.from.distance : 1;
    zoom = Math.max(minZoom, Math.min(maxZoom, zoom * ratio));
    layout();
    cameraX = anchorX - (action.to.x - viewWidth / 2) / scale;
    cameraY = anchorY - (action.to.y - viewHeight / 2) / scale;
    layout();
    return;
  }
  if (action.kind === 'select-box') {
    if (buildGhost) return;
    fieldDoubleTap.reset();
    selectionBox = action;
    if (action.final) {
      const start = { x: (action.start.x - ox) / scale, y: (action.start.y - oy) / scale };
      const end = { x: (action.end.x - ox) / scale, y: (action.end.y - oy) / scale };
      const units = unitsInBox(state.units, player, start, end);
      selectionBox = null;
      const nextSelection = boxSelection(selected, units);
      if (nextSelection === selected) return;
      panelContext = {};
      buildGhost = null;
      replaceSelection(nextSelection);
      selectedMine = null;
      revealDeckSelection(selected.size > 0);
      portraitTap.reset();
      fieldDoubleTap.reset();
      playSelectionVoice(units);
      selectionBox = null;
      updateUI();
    }
    return;
  }
  selectionBox = null;
}
for (const [event, type] of Object.entries({
  pointerdown: 'down',
  pointermove: 'move',
  pointerup: 'up',
  pointercancel: 'cancel',
  lostpointercapture: 'cancel',
})) {
  canvas.addEventListener(event, (e) => handleFieldPointer(e, type));
}
function wheelCamera(deltaY, deltaPerStep, cursor, camera) {
  const nextZoom = Math.max(minZoom, Math.min(maxZoom, camera.zoom * 1.15 ** (-deltaY / deltaPerStep)));
  const nextScale = camera.scale * (nextZoom / camera.zoom);
  const anchorX = (cursor.x - camera.ox) / camera.scale;
  const anchorY = (cursor.y - camera.oy) / camera.scale;
  return {
    zoom: nextZoom,
    x: anchorX - (cursor.x - camera.width / 2) / nextScale,
    y: anchorY - (cursor.y - camera.height / 2) / nextScale,
  };
}
canvas.addEventListener('wheel', (e) => {
  if (!running || paused) return;
  e.preventDefault();
  const deltaMode = e.deltaMode;
  if (e.deltaY === 0) return;
  // Line-mode wheels commonly report three lines per notch, pixel-mode wheels about 100 pixels.
  const deltaPerStep = deltaMode === 1 ? 3 : deltaMode === 2 ? 1 : 100;
  const rect = canvas.getBoundingClientRect();
  const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  const next = wheelCamera(e.deltaY, deltaPerStep, cursor, {
    zoom, scale, ox, oy, width: viewWidth, height: viewHeight,
  });
  if (next.zoom === zoom) return;
  followedUnit = null;
  zoom = next.zoom;
  cameraX = next.x;
  cameraY = next.y;
  layout();
}, { passive: false });
let tapFlash = null;
function aimedEnemy(targets, x, y, pointerType) {
  if (pointerType === 'touch') y -= 40 / scale;
  let target = null;
  let nearest = 40 / scale;
  for (const enemy of targets) {
    const position = net ? motion.position(enemy, performance.now()) : enemy;
    const distance = Math.hypot(position.x - x, position.y - y);
    if (distance <= nearest) {
      nearest = distance;
      target = enemy;
    }
  }
  return target;
}

function handleFieldTap(e, duration) {
  const p = world(e);
  if (spellArmed) {
    fieldDoubleTap.reset();
    const def = aimedAbility(spellArmed);
    const casterIds = currentOrderIds(def.unite.type);
    if (def.cible === 'point') {
      const ability = spellArmed;
      spellArmed = null;
      notify('');
      panelCommand({ kind: 'castAbility', ability, ids: casterIds, ...aimedPoint(p.x, p.y, e.pointerType) });
      return;
    }
    const { targets = [] } = Sim.spellStatus(state, player, spellArmed, casterIds);
    const target = aimedEnemy(targets, p.x, p.y, e.pointerType);
    if (!target) {
      notify('Cible invalide');
      return;
    }
    const spell = spellArmed;
    spellArmed = null;
    notify('');
    if (def.famille === 'sort') {
      panelCommand({ kind: 'castSpell', spell, casterIds, targetId: target.id });
    } else {
      panelCommand({ kind: 'castAbility', ability: spell, ids: casterIds, targetId: target.id });
    }
    return;
  }
  if (buildGhost) {
    fieldDoubleTap.reset();
    if (duration < 550) chooseBuildTarget(p);
    return;
  }
  if (duration >= 550 && isEmptyTap(state, player, p, scale)) {
    clearSelection();
    return;
  }
  const ids = currentOrderIds();
  const buildingId = rallyArmed && !ids.length && openedRallyBuildingId();
  if (buildingId && duration < 550) {
    let hit = null;
    resolveTap(state, player, new Set(ids), p, scale, (candidate) => { hit = candidate; }, { rally: true });
    const destination = { x: p.x, y: p.y };
    if (hit?.category === 'mine' && Sim.availableMine(state, hit.action.index, player)) {
      destination.mineIndex = hit.action.index;
    } else if (hit?.action.kind === 'select') {
      destination.unitId = hit.target.id;
    }
    if (!hit || destination.mineIndex !== undefined || destination.unitId !== undefined) {
      fieldDoubleTap.reset();
      closeOrderPage();
      const command = panelContext.producerIds
        ? selectedRallyCommand(state, player, panelContext.producerIds, destination)
        : { ...destination, kind: 'setRally', buildingId };
      rallyArmed = false;
      notify('');
      panelCommand(command);
      return;
    }
    cancelRally();
  }
  const resolved = resolveTap(state, player, new Set(ids), p, scale, (target) => {
    tapFlash = { ...target, started: performance.now() };
  });
  if (resolved.signal) {
    fieldDoubleTap.reset();
    const { signal, ...command } = resolved;
    if (command.kind === 'dodgeAbility') {
      const count = command.ids.length;
      if (net && !sendCommand(command)) return;
      if (!net) Sim.dodgeAbility(state, player, command);
      notify(`Esquive · ${count} unité${count > 1 ? 's' : ''}`);
    }
    dodgeFlash = { signal, until: performance.now() + 200 };
    return;
  }
  const action =
    (attackMoveArmed || patrolArmed) &&
    ids.length &&
    !['select', 'radial', 'production', 'enemyBase', 'attackMove', 'fieldKitchen'].includes(resolved.kind)
      ? { kind: 'move' }
      : resolved;
  if (!['select', 'production'].includes(action.kind)) fieldDoubleTap.reset();
  if (action.kind === 'radial') {
    if (action.context.mine !== undefined) selectedMine = action.context.mine;
    const pendingSlot = state.slots[player].find((slot) => slot.id === action.context.slotId);
    if (pendingSlot && !pendingSlot.occupe) {
      notify('Sélectionnez un ouvrier, puis Construire.');
      return;
    }
    if (!action.context.baseId) {
      notify('Sélectionnez un ouvrier, puis Construire, puis Base.');
      return;
    }
    replaceSelection(new Set());
    panelContext = action.context;
    revealDeckSelection(true);
    updateUI();
    return;
  }
  if (action.kind === 'fieldKitchen') {
    replaceSelection(new Set());
    selectedMine = null;
    panelContext = { fieldKitchenId: action.id };
    revealDeckSelection(true);
    updateUI();
    return;
  }
  if (action.kind === 'pantry' || action.kind === 'enemyPantry') {
    const team = action.kind === 'pantry' ? player : 1 - player;
    replaceSelection(new Set());
    selectedMine = null;
    panelContext = { pantryTeam: team };
    revealDeckSelection(true);
    updateUI();
    return;
  }
  if (action.kind === 'neutral' || action.kind === 'inspectUnit') {
    replaceSelection(new Set());
    selectedMine = null;
    panelContext = { inspectedUnitId: action.id };
    if (action.kind === 'neutral') {
      const monster = state.monsters.find((candidate) => candidate.id === action.id);
      notify(neutralInfoText(monster));
    }
    revealDeckSelection(true);
    updateUI();
    return;
  }
  if (action.kind === 'enemyBase') {
    selectedMine = action.index;
    notify('Base adverse');
    return;
  }
  if (action.kind === 'production') {
    replaceSelection(new Set());
    const slot = state.slots[player].find((candidate) => candidate.id === action.id);
    const config = Sim.buildingsFor(state, player).find(({ id }) => id === slot.batiment.type);
    if (Sim.isUnderConstruction(state, slot) || config?.research) {
      fieldDoubleTap.reset();
      panelContext = config?.research ? { slotId: slot.id } : { baseId: slot.baseId, slotId: slot.id };
      revealDeckSelection(true);
      updateUI();
      return;
    }
    const tap = fieldDoubleTap.tap('building:' + slot.batiment.type, e.clientX, e.clientY, performance.now());
    const buildings = tap === 'double'
      ? buildingsOfType(state, player, slot.batiment.type, cameraBounds(ox, oy, scale, viewWidth, viewHeight))
      : [slot];
    panelContext = { producerId: action.id, producerIds: buildings.map((building) => building.id) };
    revealDeckSelection(true);
    updateUI();
    return;
  }
  if (action.kind === 'select') {
    const unit = state.units.find((candidate) => candidate.id === action.id);
    const tap = fieldDoubleTap.tap(unit.type, e.clientX, e.clientY, performance.now());
    if (tap === 'double') {
      selectType(unit.type, 'visible');
      return;
    }
    panelContext = {};
    buildGhost = null;
    replaceSelection(new Set([action.id]));
    revealDeckSelection(true);
    playSelectionVoice(state.units.filter((unit) => unit.id === action.id));
    updateUI();
    return;
  }
  if (action.kind === 'devour') {
    if (net) sendCommand(action);
    else Sim.devour(state, player, action.ids, action.corpseId);
    notify('Dévorer · 4 s sans interruption');
    return;
  }
  if (action.kind === 'gather') {
    showOrderFeedback(action, state.mines[action.index], action.ids);
    if (net) sendCommand(action);
    else Sim.gather(state, player, action.ids, action.index);
    updateUI();
    return;
  }
  if (action.kind === 'mine') {
    selectedMine = action.index;
    const mine = state.mines[action.index];
    if (mine.owner === player) {
      panelContext = { mine: action.index };
      revealDeckSelection(true);
      updateUI();
      return;
    }
    notify(
      mine.name + ' · ' + (mine.boost ? 'Rendement ×2 · ' : '') + 'Base secondaire : 120 rubis',
    );
    return;
  }
  if (action.kind === 'move' || action.kind === 'attack' || action.kind === 'attackMove') {
    const attackMove = attackMoveArmed || action.kind === 'attackMove';
    const target = action.target || null;
    const feedbackAction = {
      ...action,
      kind: patrolArmed ? 'patrol' : attackMove ? 'attackMove' : action.kind,
    };
    const destination = action.kind === 'attackMove' ? action : p;
    showOrderFeedback(feedbackAction, target || destination, ids);
    if (net) {
      sendCommand({
        kind: target?.structure ? 'attack' : patrolArmed ? 'patrol' : attackMove ? 'attackMove' : 'move',
        ids,
        x: destination.x,
        y: destination.y,
        queue: queueArmed && !patrolArmed,
        target: Sim.targetReference(target),
      });
    } else if (patrolArmed) Sim.patrol(state, ids, p.x, p.y);
    else Sim.order(state, ids, destination.x, destination.y, target, !target && !attackMove, queueArmed);
    patrolArmed = false;
    attackMoveArmed = false;
    syncAttackButtons();
  } else if (action.kind === 'none') clearSelection();
}
let minimapGesture = null;
function minimapPosition(e) {
  const rect = mini.getBoundingClientRect();
  return minimapToWorld(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, W, H);
}
function centerCamera(point) {
  followedUnit = null;
  cameraX = point.x;
  cameraY = point.y;
  layout();
}
function recentAttack() {
  // Snapshots and simulation keep short histories for the existing alerts.
  lastObservedAttack = latestTeamAttack(state.damageEvents, player, state.time, lastObservedAttack);
  return lastObservedAttack;
}
function cancelMinimap() {
  clearTimeout(minimapGesture?.timer);
  minimapGesture = null;
}
mini.addEventListener('pointerdown', (e) => {
  if (minimapGesture) return;
  e.preventDefault();
  mini.setPointerCapture(e.pointerId);
  const gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, point: minimapPosition(e), dragged: false, ordered: false };
  minimapGesture = gesture;
  // Delay the initial jump only when a long press could issue an order.
  if (!selected.size) centerCamera(gesture.point);
  gesture.timer = setTimeout(() => {
    if (!running || paused || gesture.dragged) return;
    const ids = currentOrderIds();
    if (!ids.length) return;
    const action = { kind: 'move', ids, ...gesture.point };
    showOrderFeedback(action, gesture.point, ids);
    marker.minimap = true;
    if (net) sendCommand(action);
    else Sim.order(state, ids, action.x, action.y, null, true);
    gesture.ordered = true;
  }, 550);
});
mini.addEventListener('pointermove', (e) => {
  const gesture = minimapGesture;
  if (!gesture || gesture.id !== e.pointerId || gesture.ordered) return;
  gesture.point = minimapPosition(e);
  if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) >= 8) {
    gesture.dragged = true;
    clearTimeout(gesture.timer);
  }
  if (gesture.dragged) centerCamera(gesture.point);
});
mini.addEventListener('pointerup', (e) => {
  if (minimapGesture?.id !== e.pointerId) return;
  if (!minimapGesture.ordered) centerCamera(minimapPosition(e));
  cancelMinimap();
});
for (const event of ['pointercancel', 'lostpointercapture']) {
  mini.addEventListener(event, (e) => {
    if (minimapGesture?.id === e.pointerId) cancelMinimap();
  });
}
addEventListener('blur', cancelMinimap);

let attackAlerts = [];
let lastDamageTime = -Infinity;
let previousAlertTime = 0;
const alertButtons = new Map();
function updateAttackAlerts() {
  if (state.time < previousAlertTime || !running) {
    attackAlerts = [];
    lastDamageTime = -Infinity;
  }
  previousAlertTime = state.time;
  const camera = { x: cameraX, y: cameraY };
  if (running && !paused) {
    recentAttack();
    for (const event of state.damageEvents || []) {
      if (event.team !== player || event.time <= lastDamageTime) continue;
      if (event.kind === 'pantryRaid') notify('Garde-manger pillé !');
      if (attackDirection(event, camera, viewWidth, viewHeight, scale)) {
        attackAlerts = groupAttackAlerts(attackAlerts, event, event.time);
      }
    }
    lastDamageTime = state.time;
  }
  attackAlerts = attackAlerts.filter((alert) => state.time - alert.time < 5);
  const active = new Set();
  const rect = canvas.getBoundingClientRect();
  const mapBottom = attackAlerts.length
    ? $('#tacticalDeck:not([hidden])')?.getBoundingClientRect().top ?? rect.bottom
    : rect.bottom;
  const combatBounds = [];
  if (!mapHUD.hidden && attackAlerts.length) {
    const controls = [selectionToggle, mini, cameraShortcuts, $('#controlGroups')];
    if (deckFolded) controls.push(combatGroups, combatAttack, $('#mapShortcuts'));
    combatBounds.push(...controls.map((element) => element.getBoundingClientRect()));
  }
  // A rotated 48 px alert can extend 34 px from its centre.
  const alertRadius = 34;
  for (const alert of attackAlerts) {
    const direction = attackDirection(alert, camera, viewWidth, viewHeight, scale);
    if (!direction || !running || paused) continue;
    active.add(alert.zone);
    let button = alertButtons.get(alert.zone);
    if (!button) {
      button = document.createElement('button');
      button.className = 'attack-alert';
      button.innerHTML = iconSvg('alert');
      button.setAttribute('aria-label', 'Attaque hors écran : centrer la caméra');
      document.body.append(button);
      alertButtons.set(alert.zone, button);
    }
    button.onclick = () => centerCamera(alert);
    let x = rect.left + direction.x;
    const y = Math.min(rect.top + direction.y, mapBottom - alertRadius);
    for (const bounds of combatBounds) {
      if (x + alertRadius <= bounds.left || x - alertRadius >= bounds.right
        || y + alertRadius <= bounds.top || y - alertRadius >= bounds.bottom) continue;
      x = bounds.left < rect.left + rect.width / 2
        ? bounds.right + alertRadius
        : bounds.left - alertRadius;
    }
    const left = `${x}px`;
    const top = `${y}px`;
    const transform = `translate(-50%, -50%) rotate(${direction.angle}rad)`;
    if (button.style.left !== left) button.style.left = left;
    if (button.style.top !== top) button.style.top = top;
    if (button.style.transform !== transform) button.style.transform = transform;
  }
  for (const [zone, button] of alertButtons) {
    if (active.has(zone)) continue;
    button.remove();
    alertButtons.delete(zone);
  }
}
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'Space') {
    e.preventDefault();
    $('#all').click();
  }
  if (e.key === 'Escape') $('#pause').click();
  if (e.key.toLowerCase() === 'a') $('#attackAction').click();
  if (e.key === 'r') $('#retreat').click();
  if (/^[1-9]$/.test(e.key)) {
    const types = Object.keys(Sim.unitsFor(state, player)).filter((type) => type !== 'hero' && type !== 'commis');
    types.splice(3, 0, 'commis');
    const type = types[Number(e.key) - 1];
    if (type) selectType(type);
  }
});
function finish() {
  closePauseMenu();
  running = false;
  if (!net) discardSoloSave();
  if (net)
    $('#roomStatus').textContent = 'Duel terminé. Quittez le salon pour en créer un nouveau.';
  $('#modalTitle').textContent = state.winner === player ? 'Victoire !' : 'Votre base est tombée';
  $('#modalText').textContent =
    'La bataille est terminée. Changez de camp ou relancez pour essayer une autre stratégie.';
  const result = Sim.matchStats(state);
  const minutes = Math.floor(result.duration / 60);
  const seconds = Math.floor(result.duration % 60);
  const table = document.createElement('table');
  table.id = 'matchStats';
  const caption = table.createCaption();
  caption.textContent = 'Durée : ' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  const header = table.createTHead().insertRow();
  for (const label of [
    'Statistiques',
    'Vous · ' + factionNames[Sim.factionOf(state, player)],
    'Adversaire · ' + factionNames[Sim.factionOf(state, 1 - player)],
  ]) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const [key, label] of [
    ['rubiesCollected', 'Rubis récoltés'],
    ['unitsProduced', 'Unités produites'],
    ['unitsLost', 'Unités perdues'],
    ['unitsKilled', 'Unités tuées'],
    ['buildingsDestroyed', 'Bâtiments détruits'],
  ]) {
    const row = body.insertRow();
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    for (const team of [player, 1 - player]) {
      row.insertCell().textContent = result.teams[team][key];
    }
  }
  $('#matchStats')?.remove();
  $('#modalTitle').after(table);
  $('#veil').classList.add('match-ended');
  $('#start').innerHTML = 'Nouvelle escarmouche ' + iconSvg('right');
  $('#veil').style.display = 'flex';
}
function poly(points, fill, stroke) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function ellipse(x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}
function line(x, y, xx, yy, color, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(xx, yy);
  ctx.stroke();
}
function monsterFacing(monster) {
  const previous = monsterPoses.get(monster.id);
  if (previous?.time === state.time) return previous.facing;

  // Network snapshots hide the pursuit target but retain the last attack.
  const attacked = monster.lastAttackAt !== undefined
    && monster.lastAttackAt !== previous?.lastAttackAt
    && state.time - monster.lastAttackAt <= Sim.stats(monster.type, monster.team).rate;
  const target = attacked ? state.units.find((unit) => unit.id === monster.lastAttackTargetId) : null;
  const targetOffsetX = target ? target.x - monster.x : 0;
  const movementX = previous ? monster.x - previous.x : 0;
  const facing = monsterSpriteFacing(previous?.facing ?? 1, movementX, targetOffsetX);
  monsterPoses.set(monster.id, { x: monster.x, time: state.time, facing, lastAttackAt: monster.lastAttackAt });
  return facing;
}

function drawMonsterSprite(monster) {
  const facing = monsterFacing(monster);
  const sprite = monsterSprites.get(monster.type);
  if (!sprite?.image.complete || !sprite.image.naturalWidth) return false;

  const { x, y } = monster;
  const { image, shadowX, shadowY, shadowOffset } = sprite;
  const { width, height } = monsterSpriteSize(sprite.width, image.naturalWidth, image.naturalHeight);
  ellipse(x, y + shadowOffset, shadowX, shadowY, '#11171988');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  ctx.drawImage(image, -width / 2, -height, width, height);
  ctx.restore();
  return true;
}

function drawBoar(x, y) {
  ellipse(x, y + 3, 23, 9, '#11171988');
  ellipse(x, y - 13, 23, 14, '#796e62');
  ellipse(x + 19, y - 10, 11, 9, '#9a8d7c');
  ctx.fillStyle = '#4e4943';
  ctx.fillRect(x - 15, y - 7, 6, 13);
  ctx.fillRect(x + 7, y - 7, 6, 13);
  ctx.fillStyle = '#eee0bf';
  ctx.beginPath();
  ctx.moveTo(x + 22, y - 7);
  ctx.lineTo(x + 28, y - 19);
  ctx.lineTo(x + 29, y - 5);
  ctx.fill();
  ctx.fillStyle = '#161719';
  ctx.fillRect(x + 20, y - 15, 3, 3);
}

function drawLizard(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2d1818';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-9, -8);
  ctx.lineTo(-14, 1);
  ctx.lineTo(-19, 2);
  ctx.moveTo(5, -8);
  ctx.lineTo(10, 1);
  ctx.lineTo(15, 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-27, -3);
  ctx.bezierCurveTo(-20, -7, -17, -17, -4, -17);
  ctx.quadraticCurveTo(5, -18, 9, -14);
  ctx.quadraticCurveTo(16, -22, 23, -14);
  ctx.lineTo(27, -11);
  ctx.quadraticCurveTo(23, -6, 13, -8);
  ctx.quadraticCurveTo(5, -3, -7, -6);
  ctx.quadraticCurveTo(-19, 2, -27, -3);
  ctx.closePath();
  ctx.fillStyle = '#ed592e';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffd468';
  ctx.fillRect(17, -15, 3, 3);
  ctx.restore();
}

function drawGoinfre(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ellipse(0, 4, 39, 12, '#11171988');
  line(-19, -18, -25, 5, '#433237', 14);
  line(5, -15, 8, 6, '#433237', 15);
  ctx.beginPath();
  ctx.moveTo(-36, -10);
  ctx.bezierCurveTo(-44, -28, -30, -53, -9, -52);
  ctx.bezierCurveTo(10, -51, 21, -37, 24, -19);
  ctx.bezierCurveTo(22, -8, -14, 0, -36, -10);
  ctx.fillStyle = '#67464b';
  ctx.fill();
  ctx.strokeStyle = '#33252a';
  ctx.lineWidth = 3;
  ctx.stroke();
  ellipse(-16, -32, 17, 12, '#8a6060');
  line(7, -29, 17, 4, '#503539', 15);
  ellipse(23, -21, 18, 12, '#9b7168');
  poly([[28, -13], [39, -25], [37, -12]], '#ead0a0');
  ellipse(29, -25, 3, 2, '#ffb263');
  ctx.restore();
}

function bar(x, y, hp, max, w = 30, height = 4, color = hp / max > 0.35 ? '#91bf91' : '#e27c65') {
  ctx.fillStyle = '#071413';
  ctx.fillRect(x - w / 2, y, w, height);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, hp / max), height);
}
const researchBuildingSword = new Path2D(ATTACK_ONE_ICON_PATH);

function drawResearchBuildingMedallion(right, top) {
  ctx.save();
  ctx.translate(right - 4 / scale, top + 9 / scale);
  ctx.scale(1 / scale, 1 / scale);
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#101819';
  ctx.fill();
  ctx.strokeStyle = '#fff0c2';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.translate(-8, -8);
  ctx.scale(16 / 24, 16 / 24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(researchBuildingSword);
  ctx.restore();
}

function drawBoostRing(type, faction, x, y) {
  const art = buildingArt(type, faction);
  const pulse = (1 + Math.sin(state.time * 9)) / 2;
  ctx.save();
  ctx.globalAlpha = 0.65 + pulse * 0.35;
  ctx.lineWidth = (2 + pulse) / scale;
  ctx.strokeStyle = faction === 1 ? '#b6ed63' : '#ffdc95';
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.ellipse(x, y + art.foot, art.width * (0.53 + pulse * 0.05), type === 'base' ? 26 : 16, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function paintBuilding(type, team, x, y, { empty = false, ghost = false, boosted = false } = {}) {
  const faction = Sim.factionIndex(state, team);
  if (boosted) drawBoostRing(type, faction, x, y);
  const top = drawBuildingSprite(ctx, renderCache, buildingImages, buildingShadow,
    type, team, x, y, scale * canvas.width / viewWidth, empty, faction);
  if (top === null || ghost || !TEAM_COLORS[team]) return top;

  const art = buildingArt(type, faction);
  if (type === 'coutellerie' || type === 'bric_a_brac') {
    drawResearchBuildingMedallion(x + art.width / 2, top);
  }
  const foot = y + art.foot;
  const halfWidth = 8 / scale;
  const halfHeight = 4.5 / scale;
  ctx.beginPath();
  ctx.moveTo(x - halfWidth, foot);
  ctx.lineTo(x, foot - halfHeight);
  ctx.lineTo(x + halfWidth, foot);
  ctx.lineTo(x, foot + halfHeight);
  ctx.closePath();
  ctx.lineWidth = 2 / scale;
  ctx.strokeStyle = '#101819';
  ctx.stroke();
  ctx.fillStyle = TEAM_COLORS[team];
  ctx.fill();
  return top;
}

function drawBuildingSelection(x, y, width, foot) {
  ctx.beginPath();
  ctx.ellipse(x, y + foot * 0.35, Math.max(width * 0.53, 22 / scale),
    Math.max(foot * 0.83, 9 / scale), 0, 0, Math.PI);
  ctx.strokeStyle = '#101819';
  ctx.lineWidth = 5 / scale;
  ctx.stroke();
  ctx.strokeStyle = '#fff0a6';
  ctx.lineWidth = 2 / scale;
  ctx.stroke();
}

// Each outline fits in a 10 CSS pixel square, including its 1 pixel stroke.
const dishIcons = {
  roti: {
    color: '#ff9a3c',
    path: new Path2D('M -4.5 -4.5 H -1.6 L 0.9 0 L -1.6 4.5 H -4.5 L -2 0 Z M -0.9 -4.5 H 2 L 4.5 0 L 2 4.5 H -0.9 L 1.6 0 Z'),
  },
  bouillon: {
    color: '#7be07b',
    path: new Path2D('M -1.5 -4.5 H 1.5 V -1.5 H 4.5 V 1.5 H 1.5 V 4.5 H -1.5 V 1.5 H -4.5 V -1.5 H -1.5 Z'),
  },
  banquet: {
    color: '#ffd34d',
    path: new Path2D('M 0 -4.5 L 1.3 -1.5 L 4.5 -1 L 2.1 1.2 L 2.8 4.5 L 0 2.8 L -2.8 4.5 L -2.1 1.2 L -4.5 -1 L -1.3 -1.5 Z'),
  },
  peste: {
    color: '#b06ad8',
    path: new Path2D('M 0 -4.5 C 1.5 -2.4 4.5 -0.2 4.5 1.5 C 4.5 5.5 -4.5 5.5 -4.5 1.5 C -4.5 -0.2 -1.5 -2.4 0 -4.5 Z'),
  },
};
const slowIcon = new Path2D(SLOW_ICON_PATH);
const poisonIcon = new Path2D(POISON_ICON_PATH);
const shieldIcon = new Path2D(SHIELD_ICON_PATH);
const healIcon = new Path2D(GROUP_HEAL_ICON_PATH);

function drawUnitEffectIcons(unit, x, headY) {
  const effects = Sim.activeDishEffects(state, unit);
  const hasRagout = effects[0] === 'ragout';
  const firstIcon = hasRagout ? 1 : 0;
  const slowed = unit.slowUntil > state.time;
  const poisoned = unit.poisonUntil > state.time;
  const shielded = unit.shieldUntil > state.time;
  const healing = unit.healUntil > state.time;
  const count = effects.length - firstIcon + Number(slowed) + Number(poisoned) + Number(shielded) + Number(healing);
  if (!count) return;

  let overlayTop = headY - HEALTH_BAR_TOP_OFFSET / scale;
  if (unit.devour?.startedAt != null) overlayTop = Math.min(overlayTop, headY - 16);
  if (unit.type === 'commis' && unit.cargo > 0) overlayTop = Math.min(overlayTop, headY - 20.5 / scale);
  if (hasRagout) overlayTop = Math.min(overlayTop, unit.y - 76 - 1 / scale);

  ctx.save();
  ctx.translate(x - (count - 1) * 6 / scale, overlayTop - 7 / scale);
  ctx.scale(1 / scale, 1 / scale);
  ctx.strokeStyle = '#091215';
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  for (let index = firstIcon; index < effects.length; index++) {
    const icon = dishIcons[effects[index]];
    ctx.fillStyle = icon.color;
    ctx.fill(icon.path);
    ctx.stroke(icon.path);
    ctx.translate(12, 0);
  }
  if (slowed) drawSpellIcon(slowIcon, slowColor);
  if (poisoned) drawSpellIcon(poisonIcon, poisonColor);
  if (shielded) drawSpellIcon(shieldIcon, '#a6e6ff');
  if (healing) drawSpellIcon(healIcon, '#9ef2b2');
  ctx.restore();
}
function drawHarvestRush(u) {
  const boosted = net ? u.towerBoosted :
    u.harvest && Sim.isCooks(state, u.team) && Sim.towerBoostActive(state, u.team);
  if (!boosted) return;
  const phase = (state.time * 2 + u.id * 0.37) % 1;
  ctx.save();
  for (const offset of [-6, 5]) {
    ctx.globalAlpha = 0.85 * (1 - phase);
    ellipse(u.x + offset + phase * 5, u.y - 21 - phase * 16, 3 + phase * 3, 3 + phase * 2, '#fff0c7');
  }
  ctx.restore();
}

function drawSpellIcon(path, color) {
  ctx.save();
  ctx.translate(-5, -5);
  ctx.scale(10 / 24, 10 / 24);
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.fill(path);
  ctx.stroke(path);
  ctx.restore();
  ctx.translate(12, 0);
}
function unit(u) {
  if (u.type === 'hero' && Sim.isCooks(state, u.team) && u.team === player && u.hp > 0 &&
      (Sim.abilityState(state, u.team)?.ragout?.expiresAt || 0) > state.time + 1e-9) {
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = TEAM_COLORS[u.team];
    ctx.lineWidth = 1.5 / scale;
    ctx.beginPath();
    ctx.arc(u.x, u.y, 250, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  drawCook(u);
  drawHarvestRush(u);
  if (Sim.ragoutActive(state, u)) {
    for (const offset of [-7, 7]) {
      ctx.beginPath();
      ctx.moveTo(u.x + offset, u.y - 58);
      ctx.bezierCurveTo(u.x + offset - 8, u.y - 66, u.x + offset + 8, u.y - 68, u.x + offset, u.y - 76);
      ctx.strokeStyle = '#ffe2a3';
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
    }
  }
}
function drawFog() {
  renderCache.updateFog(fc, state.visible[player], state.explored[player], COLS);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(fog, 0, 0, W, H);
}
function activeFumets() {
  if (net) return state.fumets ?? noFumets;
  if (state.mirrorAbilities) return Sim.fumets(state);
  const ragoutReadyAt = state.ragout?.readyAt;
  const hasFestin = state.festin?.readyAt != null;
  const rotiReadyAt = state.roti?.readyAt;
  const bouillonReadyAt = state.bouillon?.readyAt;
  const banquetReadyAt = state.banquet?.readyAt;
  const pesteReadyAt = state.peste?.readyAt;
  if (fumetState !== state || fumetRagoutReadyAt !== ragoutReadyAt || festinCooking !== hasFestin ||
      fumetRotiReadyAt !== rotiReadyAt || fumetBouillonReadyAt !== bouillonReadyAt ||
      fumetBanquetReadyAt !== banquetReadyAt || fumetPesteReadyAt !== pesteReadyAt) {
    fumetState = state;
    fumetRagoutReadyAt = ragoutReadyAt;
    festinCooking = hasFestin;
    fumetRotiReadyAt = rotiReadyAt;
    fumetBouillonReadyAt = bouillonReadyAt;
    fumetBanquetReadyAt = banquetReadyAt;
    fumetPesteReadyAt = pesteReadyAt;
    soloFumets = Sim.fumets(state);
  }
  return soloFumets;
}
function drawFumets(fumets, now) {
  if (!fumets.length) return;
  ctx.save();
  for (let index = 0; index < fumets.length; index++) {
    const { x, y, team } = fumets[index];
    const campaign = fumets[index].at === 'campagne';
    const roofY = y - (campaign ? 29 : Sim.isCooks(state, team) ? 80 : 178);
    for (let puff = 0; puff < 5; puff++) {
      const phase = (now / 2200 + puff / 5) % 1;
      const width = (24 + phase * 28) / scale;
      const height = width * 0.75;
      const drift = Math.sin(phase * 7) * phase * 15 / scale;
      const rise = (4 + phase * 80) / scale;
      ctx.globalAlpha = 0.9 * Math.min(phase * 12, 1, (1 - phase) * 4);
      ctx.drawImage(smokePuff, x + drift - width / 2, roofY - rise - height / 2, width, height);
    }
  }
  ctx.restore();
}
function visibleFieldKitchens() {
  return (state.fieldKitchens || []).filter((kitchen) => kitchen && Sim.canSee(state, player, kitchen));
}

function drawFieldKitchens() {
  for (const kitchen of visibleFieldKitchens()) {
    const { x, y, hp, maxHp, team } = kitchen;
    const recipes = Sim.abilityState(state, player);
    const readyAt = team === player
      ? [recipes.ragout, recipes.roti, recipes.banquet].find((dish) => dish?.at === 'campagne' && dish.readyAt != null)?.readyAt
      : null;
    const cooking = readyAt != null;
    ctx.save();
    if (cooking) {
      ctx.beginPath();
      ctx.arc(x, y, Sim.RAGOUT_RADIUS, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffdc8eaa';
      ctx.fillStyle = '#ffdc8e12';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([6 / scale, 5 / scale]);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const top = paintBuilding('fieldKitchen', team, x, y);
    if (panelContext.fieldKitchenId === kitchen.structureId && team === player) {
      const { width, foot } = buildingArt('fieldKitchen');
      drawBuildingSelection(x, y, width, foot);
    }
    ctx.restore();
    const head = top ?? buildingSpriteBounds(kitchen, 'fieldKitchen').y;
    bar(x, head - 13 / scale, hp, maxHp, 44 / scale, 9 / scale);
    if (cooking) {
      const progress = Math.max(0, 1 - (readyAt - state.time) / 20);
      bar(x, head - 24 / scale, progress, 1, 44 / scale, 9 / scale, '#ffbf61');
    }
  }
}

function drawMini(fumets, now, caches) {
  drawMinimap(mc, {
    terrain,
    fog,
    watchtowers: state.watchtowers,
    caches: caches.filter((cache) => cache.pleine),
    fieldKitchens: visibleFieldKitchens(),
    pantries: (state.pantries || []).flatMap(({ x, y }, team) =>
      team === player || state.explored[player][Math.floor(y / CELL) * COLS + Math.floor(x / CELL)]
        ? [{ x, y, team }]
        : [],
    ),
    braises: visibleBraises(),
    units: preparedUnits,
    camps: exploredCamps(state, player),
    mines: state.mines.filter((mine) => state.explored[player][Math.floor(mine.y / CELL) * COLS + Math.floor(mine.x / CELL)]),
    bases: state.bases.filter((base) => Sim.canSee(state, player, base)),
    camera: { x: -ox / scale, y: -oy / scale, width: viewWidth / scale, height: viewHeight / scale },
    worldWidth: W,
    worldHeight: H,
  });
  if (fumets.length) {
    const width = mini.clientWidth;
    const height = mini.clientHeight;
    const pulse = Math.sin(now * 2 * Math.PI / 1200);
    const radius = 4.5 + pulse * (pulse < 0 ? 0.5 : 1.5);
    mc.save();
    mc.scale(mini.width / width, mini.height / height);
    mc.fillStyle = '#efe9dc';
    mc.strokeStyle = '#1a1a1a';
    mc.lineWidth = 1.5;
    for (let index = 0; index < fumets.length; index++) {
      const { x, y } = fumets[index];
      mc.beginPath();
      mc.arc(x / W * width, y / H * height - 6, radius, 0, Math.PI * 2);
      mc.fill();
      mc.stroke();
    }
    mc.restore();
  }
  if (marker?.minimap) {
    mc.save();
    mc.strokeStyle = marker.color;
    mc.lineWidth = 2;
    mc.beginPath();
    mc.arc(marker.x / W * mini.width, marker.y / H * mini.height, 6, 0, Math.PI * 2);
    mc.stroke();
    mc.restore();
  }
}
function draw() {
  ctx.setTransform(canvas.width / viewWidth, 0, 0, canvas.height / viewHeight, 0, 0);
  const dpr = canvas.width / viewWidth;
  const background = renderCache.terrain(terrain, canvas.width, canvas.height, ox * dpr, oy * dpr, scale * dpr, W, H);
  ctx.drawImage(background, 0, 0, viewWidth, viewHeight);
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  drawExpansionSites();
  const braisesNow = performance.now();
  for (const foyer of visibleBraises()) {
    drawBraises(ctx, foyer, scale, braisesNow);
  }
  const mineCounts = Sim.mineWorkerCounts(state, player);
  const workerLimit = Sim.mineWorkerLimit(state, player);
  for (const [index, mine] of state.mines.entries()) {
    const cellIndex = Math.floor(mine.y / CELL) * COLS + Math.floor(mine.x / CELL);
    if (state.explored[player][cellIndex]) {
      drawMine(ctx, mine, scale, performance.now() / 1000, renderCache, mineImage, buildingShadow,
        scale * canvas.width / viewWidth);
      if (mine.owner === player) {
        drawMineWorkerCount(ctx, mine, scale, mineCounts[index] ?? 0, workerLimit);
      }
    }
  }
  for (let m of state.mines) {
    if (state.mines[selectedMine] !== m || !Sim.visibleAt(state, player, m.x, m.y)) continue;
    ctx.strokeStyle = TEAM_COLORS[m.owner] ?? '#d6b579';
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    ctx.ellipse(m.x, m.y, 42, 22, 0, 0, 7);
    ctx.stroke();
  }
  for (const tower of state.watchtowers) {
    if (!Sim.visibleAt(state, player, tower.x, tower.y)) continue;
    paintBuilding('watchtower', tower.owner, tower.x, tower.y);
    if (tower.progress > 0) {
      ctx.strokeStyle = TEAM_COLORS[tower.capturingTeam];
      ctx.lineWidth = 4 / scale;
      ctx.beginPath();
      ctx.arc(tower.x, tower.y, 43, -Math.PI / 2, -Math.PI / 2 + tower.progress / Sim.RULES.towerCapture * Math.PI * 2);
      ctx.stroke();
    }
  }
  const caches = mettreAJourCachesConnues(
    knownCaches,
    state.caches || [],
    (x, y) => Sim.visibleAt(state, player, x, y),
    state.time,
  );
  for (const { name, x, y, pleine, vue, progress, capturingTeam } of caches) {
    if (vue) knownCaches.set(name, { name, x, y, pleine });
    ctx.save();
    if (!vue) ctx.globalAlpha = 0.6;
    paintBuilding('cache', -1, x, y, { empty: !pleine });
    if (vue && progress > 0) {
      ctx.strokeStyle = TEAM_COLORS[capturingTeam];
      ctx.lineWidth = 4 / scale;
      ctx.beginPath();
      ctx.arc(x, y - 9, 38, -Math.PI / 2, -Math.PI / 2 + progress / RULES.cacheCapture * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const [team, { x, y, stock }] of (state.pantries || []).entries()) {
    if (team !== player && !Sim.visibleAt(state, player, x, y)) continue;
    const top = paintBuilding('pantry', team, x, y);
    if (team === player && stock != null) {
      const gaugeWidth = 52 / scale;
      const gaugeX = x - gaugeWidth / 2;
      const gaugeY = (top ?? buildingSpriteBounds({ x, y }, 'pantry').y) - 13 / scale;
      const gaugeHeight = 9 / scale;
      ctx.fillStyle = '#071413';
      ctx.fillRect(gaugeX, gaugeY, gaugeWidth, gaugeHeight);
      ctx.fillStyle = '#e0a640';
      ctx.fillRect(gaugeX, gaugeY, gaugeWidth * Math.max(0, stock / Sim.PANTRY_CAPACITY), gaugeHeight);
    }
  }
  drawBaseBuildings();
  for (const corpse of state.corpses || []) {
    if (!Sim.visibleAt(state, player, corpse.x, corpse.y)) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (corpse.expiresAt - state.time) / 5));
    ctx.strokeStyle = '#b8a994';
    ctx.lineWidth = 2 / scale;
    ellipse(corpse.x, corpse.y, corpse.type === 'sanglier' ? 25 : 20, 7, '#242326');
    ctx.stroke();
    ellipse(corpse.x + 19, corpse.y - 2, 7, 6, '#302b30');
    ctx.stroke();
    line(corpse.x - 8, corpse.y, corpse.x - 18, corpse.y + 10, '#242326', 5);
    line(corpse.x + 6, corpse.y, corpse.x + 14, corpse.y + 9, '#242326', 5);
    line(corpse.x - 5, corpse.y - 4, corpse.x + 5, corpse.y + 4, '#b8a994', 2 / scale);
    line(corpse.x - 5, corpse.y + 4, corpse.x + 5, corpse.y - 4, '#b8a994', 2 / scale);
    ctx.restore();
  }
  const signals = net ? state.abilitySignals ?? [] : Sim.abilitySignals(state, player);
  drawAbilitySignals(signals);
  preparedUnits.forEach(unit);
  drawSpellHighlights(ctx, preparedUnits, scale, state, net ? player : null);
  for (const event of state.devourEvents || []) {
    if (!Sim.visibleAt(state, player, event.x, event.y)) continue;
    const age = state.time - event.time;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - age / 1.5);
    ctx.fillStyle = '#8ef1ce';
    ctx.font = 'bold ' + 18 / scale + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+' + event.amount, event.x, event.y - 55 - age * 20);
    ctx.restore();
  }
  for (const monster of state.monsters || []) {
    if (monster.hp <= 0 || !Sim.canSee(state, player, monster)) continue;
    const { x, y } = monster;
    if (!drawMonsterSprite(monster)) {
      if (monster.type === 'lezard') drawLizard(x, y);
      else if (monster.type === 'goinfre') drawGoinfre(x, y);
      else drawBoar(x, y);
    }
    if (monster.type === 'goinfre') bar(x, y - 61, monster.hp, monster.max, 70);
    else bar(x, y - 35, monster.hp, monster.max, 44);
  }
  for (let s of state.shots)
    if (Sim.visibleAt(state, player, s.x, s.y) && Sim.visibleAt(state, player, s.tx, s.ty))
      line(s.x, s.y, s.tx, s.ty, TEAM_COLORS[s.team] ?? '#ffd388', 2);
  for (const impact of state.splashImpacts ?? []) {
    if (!Sim.visibleAt(state, player, impact.x, impact.y)) continue;
    ctx.beginPath();
    ctx.arc(impact.x, impact.y, impact.radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd388';
    ctx.lineWidth = 1 / scale;
    ctx.stroke();
  }
  drawFog();
  for (const { shape } of signals) {
    if (shape.arrow) drawLeapArrow(shape);
  }
  drawFieldKitchens();
  drawRally();
  if (spellArmed) drawSpellRange();
  const fumets = activeFumets();
  const fumetTime = performance.now();
  drawFumets(fumets, fumetTime);
  drawConstructionBars();
  drawBuildingHealthBars();
  drawOrderQueues();
  if (marker) {
    const elapsed = (performance.now() - marker.started) / 1000;
    const target = marker.base ? state.bases[1 - player] : [...state.units, ...(state.monsters || [])].find((unit) => unit.id === marker.targetId);
    const position = target && Sim.canSee(state, player, target) ? (net ? motion.position(target, performance.now()) : target) : marker;
    drawOrderFeedback(ctx, { ...marker, x: position.x, y: position.y }, elapsed, scale);
    if (elapsed >= marker.duration) marker = null;
  }
  if (tapFlash) {
    const elapsed = performance.now() - tapFlash.started;
    if (elapsed >= 280) tapFlash = null;
    else {
      ctx.save();
      ctx.strokeStyle = '#fff0a6';
      ctx.globalAlpha = Math.sin(Math.PI * elapsed / 280);
      ctx.lineWidth = 3 / scale;
      const { target, bounds, radius, center, sprite } = tapFlash;
      if (sprite) {
        const halfWidth = Math.max(bounds.width / 2, radius / scale);
        const halfHeight = Math.max(bounds.height / 2, radius / scale);
        ctx.strokeRect(center.x - halfWidth, center.y - halfHeight, halfWidth * 2, halfHeight * 2);
      } else if (bounds) ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
      else {
        ctx.beginPath();
        ctx.arc(target.x, target.y, radius / scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  drawBuildGhost();
  drawMini(fumets, fumetTime, caches);
  if (holdIndicator) {
    ctx.save();
    ctx.setTransform(canvas.width / viewWidth, 0, 0, canvas.height / viewHeight, 0, 0);
    ctx.beginPath();
    ctx.moveTo(holdIndicator.x, holdIndicator.y);
    ctx.arc(holdIndicator.x, holdIndicator.y, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * holdIndicator.progress);
    ctx.closePath();
    ctx.fillStyle = '#8ef1ce88';
    ctx.fill();
    ctx.restore();
  }
  if (selectionBox) {
    ctx.save();
    ctx.setTransform(canvas.width / viewWidth, 0, 0, canvas.height / viewHeight, 0, 0);
    const { start, end } = selectionBox;
    ctx.fillStyle = '#8ef1ce22';
    ctx.strokeStyle = '#8ef1ce';
    ctx.lineWidth = 2;
    ctx.fillRect(start.x, start.y, end.x - start.x, end.y - start.y);
    ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
    ctx.restore();
  }
}
setupPortraits();
updateUI();
function displayPerformance(fps) {
  const values = formatPerformance(fps, !!net, lastRtt);
  $('#performanceFps').textContent = values.fps;
  $('#performancePing').textContent = values.ping;
  $('#performancePing').dataset.quality = values.quality;
}

function createPerformanceSampler() {
  let start = null;
  let frames = 0;
  return (time) => {
    if (!running) {
      start = null;
      return;
    }
    if (start === null) {
      start = time;
      frames = 0;
      displayPerformance(null);
      return;
    }
    frames++;
    const elapsed = time - start;
    if (elapsed < 1000) return;
    displayPerformance(frames * 1000 / elapsed);
    start = time;
    frames = 0;
  };
}

function frame(t) {
  samplePerformance?.(t);
  const frameStarted = debug ? performance.now() : 0;
  const interval = t - last;
  let dt = Math.min((t - last) / 1000, 0.05);
  last = t;
  touchUI?.tick(dt);
  updateDeckActivity(t);
  if (running && !paused) applyFieldGesture(gestures.tick(t, dt));
  if (running && !paused) {
    if (!net) {
      soloAI?.update(state);
      Sim.tick(state, dt);
      if (!tutorial && state.time >= nextSoloSaveAt) {
        saveActiveSolo();
        nextSoloSaveAt += soloSaveInterval;
      }
    }
    if (state.winner !== null) finish();
  }
  lastUI += dt;
  if (lastUI > 0.15) {
    updateUI();
    lastUI = 0;
  }
  if (running && !paused && followedUnit !== null) {
    const unit = selected.size === 1 && selected.has(followedUnit)
      && state.units.find(({ id, hp }) => id === followedUnit && hp > 0);
    if (unit) {
      const center = clampCamera(unit.x, unit.y, viewWidth, viewHeight, scale, W, H);
      if (cameraX !== center.x || cameraY !== center.y) {
        cameraX = center.x;
        cameraY = center.y;
        layout();
      }
    } else followedUnit = null;
  }
  updateAmbience();
  updateAttackAlerts();
  preparedUnits = prepareDrawList(state, player, Sim.canSee);
  draw();
  if (tutorial) updateTutorial(t);
  if (debugDisplay) {
    const frameMs = performance.now() - frameStarted;
    const stats = realtime?.performanceStats;
    const showDuelStats = Boolean(stats && (net?.begun || net?.finished));
    debugDisplay.toggleAttribute('data-duel', showDuelStats);
    let display = `${Math.round(1000 / interval)} FPS · ${frameMs.toFixed(2)} ms/image`;
    if (showDuelStats) {
      if (!net.finished) duelFrameMaxMs = Math.max(duelFrameMaxMs, frameMs);
      const ping = stats.pingMs === null ? '–' : Math.round(stats.pingMs);
      display += `\nPing ${ping}/${Math.round(stats.pingMaxMs)} · Tick ${stats.tickLagMax} · Cmd ${stats.cmdMaxMs}` +
        ` · Snap Δ${Math.round(stats.snapshotGapMaxMs)}/déc.${stats.snapshotProcessingMaxMs.toFixed(1)}` +
        ` · Image ${duelFrameMaxMs.toFixed(1)} ms`;
    }
    debugDisplay.textContent = display;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function updateTutorial(now) {
  const ui = {
    cameraMoved: tutorialCameraMoved,
    ingredientsRead: tutorialIngredientsRead,
    selected,
    context: panelContext,
    rallyArmed,
    submenu,
    placement: buildGhost?.option.id,
    deckFolded,
  };
  let finished = false;
  if (!paused && tutorial.advance(state, ui)) {
    tutorialConfirmedUntil = now + 900;
    finished = tutorial.step.id === 'end';
    if (finished) paused = true;
  }
  const deck = commandDeck.hidden ? null : commandDeck.getBoundingClientRect();
  tutorialOverlay.render(tutorial, state, ui, {
    width: viewWidth,
    height: viewHeight,
    scale,
    ox,
    oy,
  }, deck, !$('#pauseMenu').hidden, now < tutorialConfirmedUntil);
  if (finished) $('#tutorialEnd button').focus();
}

// Player-filtered snapshots from the authoritative room server.
let net = null,
  netTimer = null,
  netBusy = false,
  pending = [],
  seq = 0,
  motion = new NetworkMotion(),
  lastRtt = null;
const savedKey = 'cendre-room-v1';
async function requestMatch(body) {
  const r = await fetch('/api/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  let data;
  try {
    data = await r.json();
  } catch {
    throw new Error('Serveur indisponible, réessayez.');
  }
  if (!r.ok)
    throw Object.assign(new Error(data.error || 'Connexion impossible.'), { status: r.status });
  decodeSnapshotFog(data.state, data.team);
  return data;
}
function persistRoom() {
  try {
    const { abilityVersion, ...room } = net;
    sessionStorage.setItem(savedKey, JSON.stringify({ ...room, seq }));
  } catch {}
}
function lobbyControls(connected) {
  if (connected) $('#veil').classList.remove('invitation');
  $('#lobby').hidden = !connected;
  $('#tutorialStart').hidden = connected;
  $('#tutorialCookingStart').hidden = connected;
  for (const id of ['start', 'createRoom', 'joinRoom', 'chooseHuman', 'chooseGhost', 'opponentFaction', 'roomInput'])
    $('#' + id).disabled = connected;
  $('#leaveMatch').hidden = true;
  $('#netBadge').hidden = !connected;
}
function resetNetwork() {
  lastRtt = null;
  monsterPoses.clear();
  lastObservedAttack = null;
  observedTowerLosses.clear();
  observedCacheCollection = undefined;
  knownBraises.clear();
  knownCaches.clear();
  observedBraisesCycle = -1;
  closePauseMenu();
  clearTimeout(netTimer);
  realtime?.close();
  realtime = null;
  net = null;
  pending = [];
  seq = 0;
  motion.clear();
  sessionStorage.removeItem(savedKey);
  lobbyControls(false);
  $('#pause').disabled = false;
  $('#networkError').textContent = '';
}
function showSnapshot(data) {
  if (!net) return;
  net.team = data.team;
  player = data.team;
  seq = Math.max(seq, data.ack || 0);
  if (data.state) {
    const previousBoost = net.towerBoost?.[player]?.readyAt ?? 0;
    net.towerBoost = data.state.towerBoost ?? net.towerBoost;
    if (net.towerBoost) data.state.towerBoost = net.towerBoost;
    motion.receive(data.state.units, performance.now(), data.state.time);
    state = data.state;
    if ((state.towerBoost?.[player]?.readyAt ?? 0) > previousBoost && Sim.towerBoostActive(state, player)) {
      notify(towerBoostCards[Sim.factionOf(state, player)].toast);
    }
  }
  if (data.error) notify(data.error);
  const labels = {
    waiting: 'En attente de votre ami…',
    countdown: 'Début du duel dans ' + data.countdown + '…',
    playing: '1v1 · Connecté',
    disconnected: 'Adversaire déconnecté – ' + data.disconnectCountdown + ' s',
    ended: 'Duel terminé',
  };
  let lobbyStatus = labels[data.status] || 'Connexion…';
  if (data.state && ['waiting', 'countdown'].includes(data.status)) {
    const blue = factionNames[Sim.factionOf(state, 0)];
    const red = factionNames[Sim.factionOf(state, 1)];
    lobbyStatus += ` ${blue} (bleu) / ${red} (rouge)`;
  }
  $('#roomStatus').textContent = lobbyStatus;
  $('#netBadge').textContent =
    (labels[data.status] || 'Connexion…') +
    (data.status === 'playing' ? ' · ' + Math.round(lastRtt) + ' ms' : '');
  $('#netBadge').dataset.quality = networkQuality(lastRtt);
  $('#networkError').textContent = '';
  if (['playing', 'disconnected'].includes(data.status) && !net.begun) {
    resetSpellVisuals();
    net.begun = true;
    lastObservedAttack = null;
    networkGroups = createControlGroups();
    controlGroupsUI?.reset();
    replaceSelection(new Set());
    running = true;
    paused = false;
    zoom = 2.6;
    cameraX = state.bases[player].x;
    cameraY = state.bases[player].y;
    layout();
    setupPortraits();
    $('#veil').style.display = 'none';
    $('#pause').disabled = false;
    notify('Duel commencé · Détruisez la base adverse.');
  }
  if (data.status === 'ended' && state.winner !== null && !net.finished) {
    net.finished = true;
    finish();
    if (data.reason === 'déconnexion') {
      $('#modalTitle').textContent = state.winner === player ? 'Victoire par déconnexion' : 'Défaite par déconnexion';
      $('#modalText').textContent = 'Le délai de reconnexion de 30 secondes est écoulé.';
    }
  }
  paused = !['playing', 'disconnected'].includes(data.status);
  updateUI();
  persistRoom();
}
async function pollRoom() {
  if (!net || netBusy) return;
  clearTimeout(netTimer);
  netBusy = true;
  const current = net,
    batch = pending.slice(0, 12),
    started = performance.now(),
    previous = state,
    abilityVersion = current.abilityVersion ?? null;
  let failed = false;
  try {
    const data = await requestMatch({
      action: 'sync',
      code: current.code,
      token: current.token,
      towerBoostReadyAt: current.towerBoost?.[player]?.readyAt,
      abilityVersion,
      ...(batch.length ? { commands: batch } : {}),
    });
    if (net !== current) return;
    if (data.abilityVersion === abilityVersion && abilityVersion && data.state) {
      restorePrivateAbilities(data.state, previous);
    }
    current.abilityVersion = data.abilityVersion;
    lastRtt = performance.now() - started;
    pending = pending.filter((item) => item.seq > (data.ack || 0));
    showSnapshot(data);
  } catch (e) {
    failed = true;
    if (net !== current) return;
    $('#netBadge').textContent = 'Connexion perdue · Reconnexion…';
    $('#networkError').textContent = e.message;
    paused = true;
    if ([401, 404, 410].includes(e.status)) {
      running = false;
      resetNetwork();
      $('#veil').style.display = 'flex';
      $('#networkError').textContent = e.message;
    }
  } finally {
    netBusy = false;
    if (net) {
      clearTimeout(netTimer);
      netTimer = setTimeout(
        pollRoom,
        net === current
          ? pollDelay(performance.now() - started, pending.length, failed, net.finished)
          : 0,
      );
    }
  }
}
async function connectRealtime(parameters) {
  duelFrameMaxMs = 0;
  const client = new RealtimeClient({
    debug,
    onSnapshot: showSnapshot,
    onRtt: (rtt) => {
      lastRtt = rtt;
      $('#netBadge').dataset.quality = networkQuality(rtt);
    },
    onStatus: (status) => {
      if (status === 'reconnecting') {
        $('#netBadge').textContent = 'Reconnexion…';
        $('#netBadge').dataset.quality = 'poor';
      } else if (status !== 'connected') {
        notify(status);
      }
    },
  });
  realtime = client;
  motion = new RealtimeMotion();
  try {
    const data = await client.connect(parameters);
    return data;
  } catch (error) {
    client.close();
    realtime = null;
    motion = new NetworkMotion();
    throw error;
  }
}
function sendCommand(command) {
  if (!net || paused || !running) {
    notify('Connexion en cours, patientez.');
    return;
  }
  if (realtime) {
    if (!realtime.command(command, ++seq)) return false;
    if (command.kind !== 'unitAbility') motion.predict(command, state, player, performance.now());
    persistRoom();
    return true;
  }
  if (
    command.kind === 'steer' &&
    pending.at(-1)?.command.kind === 'steer' &&
    JSON.stringify(pending.at(-1).command.ids) === JSON.stringify(command.ids)
  )
    pending.pop();
  if (pending.length >= 12) {
    notify('Ordres en cours d’envoi…');
    return;
  }
  pending.push({ command, seq: ++seq });
  persistRoom();
  clearTimeout(netTimer);
  if (!netBusy) pollRoom();
  return true;
}

async function enterRoom(action) {
  if (tutorial) return;
  $('#veil').classList.remove('invitation');
  $('#networkError').textContent = 'Connexion au salon…';
  $('#createRoom').disabled = true;
  $('#joinRoom').disabled = true;
  $('#tutorialStart').hidden = true;
  $('#tutorialCookingStart').hidden = true;
  try {
    const parameters = {
      action,
      ...(action === 'create' ? { factions: menuFactions() } : {}),
      code: normalizeRoomCode($('#roomInput').value),
    };
    let data;
    try {
      data = await connectRealtime(parameters);
    } catch {
      data = await requestMatch(parameters);
    }
    knownBraises.clear();
    knownCaches.clear();
    observedBraisesCycle = -1;
    net = { code: data.code, token: data.token, team: data.team, begun: false, finished: false };
    seq = 0;
    persistRoom();
    lobbyControls(true);
    $('#roomCode').textContent = 'SALON ' + data.code;
    showSnapshot(data);
    if (!realtime) pollRoom();
  } catch (e) {
    $('#networkError').textContent = e.message;
    $('#createRoom').disabled = false;
    $('#joinRoom').disabled = false;
    $('#tutorialStart').hidden = false;
    $('#tutorialCookingStart').hidden = false;
  }
}
$('#createRoom').onclick = () => enterRoom('create');
$('#joinRoom').onclick = () => enterRoom('join');
$('#copyRoom').onclick = async () => {
  if (!net) return;
  const link = new URL('/game/', location.origin);
  link.searchParams.set('room', net.code);
  try {
    await navigator.clipboard.writeText(link.href);
    $('#roomStatus').textContent = 'Lien copié. Envoyez-le à votre ami.';
  } catch {
    $('#roomStatus').textContent = 'Partagez le code : ' + net.code;
  }
};
async function leaveRoom() {
  if (!net) return;
  const old = net;
  const wasRealtime = Boolean(realtime);
  realtime?.send({ type: 'leave' });
  resetNetwork();
  running = false;
  paused = false;
  $('#veil').style.display = 'flex';
  $('#veil').classList.remove('match-ended');
  $('#modalTitle').textContent = 'Explorez. Occupez. Conquérez.';
  $('#modalText').textContent = 'Créez un nouveau duel ou lancez une escarmouche solo.';
  try {
    if (!wasRealtime) await requestMatch({ action: 'leave', code: old.code, token: old.token });
  } catch {
    notify('Salon quitté. Une déconnexion prolongée compte comme un abandon.');
  }
}
$('#cancelRoom').onclick = leaveRoom;
$('#leaveMatch').onclick = () => {
  if (running) {
    openAbandonDialog();
    return;
  }
  void leaveRoom();
};
const invite = normalizeRoomCode(new URL(location.href).searchParams.get('room'));
if (invite) {
  $('#roomInput').value = invite;
  $('#modalTitle').textContent = 'Rejoindre le duel ?';
  $('#modalText').textContent = 'SALON ' + invite;
  $('#veil').classList.add('invitation');
  $('#joinRoom').textContent = 'Rejoindre le duel';
}

try {
  const saved = JSON.parse(sessionStorage.getItem(savedKey) || 'null');
  if (saved?.token && (!invite || saved.code === invite)) {
    net = { ...saved, begun: false, finished: false };
    seq = saved.seq || 0;
    lobbyControls(true);
    $('#roomCode').textContent = 'SALON ' + net.code;
    connectRealtime({ code: net.code, token: net.token }).catch(() => pollRoom());
  }
} catch {
  sessionStorage.removeItem(savedKey);
}

function drawCook(u) {
  let { x, y } = net ? motion.position(u, performance.now()) : u;
  const faction = Sim.factionIndex(state, u.team);
  const { taille: size, sprite: spriteType, image: img } = unitSprites[faction][u.team][u.type];
  const bob =
    spriteType === 'mage'
      ? Math.sin(state.time * 3 + u.id) * 3
      : Math.sin(state.time * 8 + u.id) * (u.path?.length || net ? 1 : 0);
  ellipse(x, y + 4, size * 0.28, 6, '#06100d77');
  const feet = unitFeet(x, y, size, faction);
  const effects = spellVisuals(u, state.time);
  if (effects.length) drawSpellGround(ctx, effects, u, x, feet.y, scale, size, state.time);
  if (selected.has(u.id)) selectionRing(ctx, feet, size, scale, u.team, activeUnitType && activeUnitType !== u.type);
  const filter = effects[0]?.color === poisonColor ? 'sepia(33%) hue-rotate(48deg) saturate(125%)' : 'none';
  const sprite = renderCache.sprite(img, spriteType, u.team, scale * canvas.width / viewWidth, size, size * 1.125, undefined, filter, faction);
  if (sprite) ctx.drawImage(sprite, x - size / 2, y - size + 5 + bob, size, size * 1.125);
  drawTeamMarker(ctx, feet, scale, u.team);
  const headY = y - size + bob;
  if (u.type === 'hero') {
    ctx.save();
    ctx.strokeStyle = '#ffd365';
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    ctx.ellipse(x, y - size / 2, size * 0.52, size * 0.64, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (u.devour?.startedAt != null) bar(x, headY - 16, state.time - u.devour.startedAt, u.type === 'hero' ? 3 : 4, 44);
  drawCargoRuby(ctx, x, headY, scale, u);
  drawHealthBar(ctx, u, x, headY, scale, selected.has(u.id));
  drawUnitEffectIcons(u, x, headY);
}

function openedRallyBuildingId() {
  const id = (panelContext.producerIds
    ? selectedProducers(state, player, panelContext.producerIds)[0]?.id
    : panelContext.producerId) || (!panelContext.slotId && panelContext.baseId);
  const building = id && Sim.rallyBuilding(state, player, id);
  return building && (building.batiment?.hp ?? building.hp) > 0 ? id : null;
}
function drawOrderQueues() {
  ctx.save();
  ctx.strokeStyle = TEAM_COLORS[player];
  ctx.lineWidth = 1.5 / scale;
  ctx.setLineDash([6 / scale, 5 / scale]);
  for (const unit of state.units) {
    if (!selected.has(unit.id) || unit.team !== player || !unit.orderQueue?.length) continue;
    ctx.strokeStyle = TEAM_COLORS[player];
    ctx.beginPath();
    ctx.moveTo(unit.x, unit.y);
    if (!unit.queueActive && unit.path.length) {
      const destination = unit.path.at(-1);
      ctx.lineTo(destination.x, destination.y);
    }
    const points = orderQueuePoints(state, player, unit.orderQueue);
    for (const point of points) ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const point of points) {
      ctx.strokeStyle = point.target ? orderFeedback({ kind: 'attack' }).color : TEAM_COLORS[player];
      ctx.beginPath();
      ctx.arc(point.x, point.y, (point.target ? 6 : 4) / scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([6 / scale, 5 / scale]);
  }
  ctx.restore();
}

let dodgeFlash = null;
function drawLeapArrow({ x, y, arrow }) {
  const dx = arrow.x - x;
  const dy = arrow.y - y;
  const length = Math.hypot(dx, dy);
  const head = Math.min(length / 2, 18 / scale);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = '#b6ed63';
  ctx.beginPath();
  ctx.moveTo(0, -head / 5);
  ctx.lineTo(length - head, -head / 5);
  ctx.lineTo(length - head, -head / 2);
  ctx.lineTo(length, 0);
  ctx.lineTo(length - head, head / 2);
  ctx.lineTo(length - head, head / 5);
  ctx.lineTo(0, head / 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAbilitySignals(signals) {
  if (dodgeFlash && performance.now() >= dodgeFlash.until) dodgeFlash = null;
  for (const { shape, start, end, team } of signals) {
    const { x, y, radius, direction, halfAngle } = shape;
    if (shape.arrow) continue;
    const remaining = Math.max(0, Math.min(1, (end - state.time) / (end - start)));
    ctx.save();
    const flash = dodgeFlash?.signal;
    const flashing = flash && flash.team === team && flash.start === start &&
      flash.shape.x === x && flash.shape.y === y;
    ctx.strokeStyle = flashing ? '#fff' : team === player ? '#61eaff' : '#ff745d';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = 2 / scale;
    ctx.beginPath();
    if (halfAngle < Math.PI) ctx.moveTo(x, y);
    ctx.arc(x, y, radius, direction - halfAngle, direction + halfAngle);
    ctx.closePath();
    ctx.globalAlpha = flashing ? 0.5 : 0.22;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, radius * remaining, direction - halfAngle, direction + halfAngle);
    ctx.stroke();
    ctx.restore();
  }
}

function drawSpellRange() {
  const def = aimedAbility(spellArmed);
  if (def.famille === 'bond') return;
  const point = def.cible === 'point';
  const ids = currentOrderIds(def.unite.type);
  const { ready, targets } = Sim.spellStatus(state, player, spellArmed, ids);
  if (!ready.length) return;
  const aimX = (spellPointer.x - ox) / scale;
  const aimY = (spellPointer.y - oy) / scale;
  const target = spellPointer.active && (point
    ? aimedPoint(aimX, aimY, spellPointer.pointerType)
    : aimedEnemy(targets, aimX, aimY, spellPointer.pointerType));
  let caster = target ? Sim.closestCaster(ready, target) : ready[0];
  if (!target) {
    let nearest = Infinity;
    for (const enemy of targets) {
      const candidate = Sim.closestCaster(ready, enemy);
      const distance = Math.hypot(candidate.x - enemy.x, candidate.y - enemy.y);
      if (distance < nearest) {
        nearest = distance;
        caster = candidate;
      }
    }
  }
  const position = net ? motion.position(caster, performance.now()) : caster;
  const range = def.portee;
  const color = spellArmed === 'poison' ? poisonColor : slowColor;
  ctx.save();
  ctx.scale(1 / scale, 1 / scale);
  ctx.beginPath();
  ctx.arc(position.x * scale, position.y * scale, range * scale, 0, 2 * Math.PI);
  ctx.strokeStyle = '#14202a';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (spellPointer.active) {
    const aim = target && net && !point ? motion.position(target, performance.now()) : target;
    const outside = target && Math.hypot(target.x - caster.x, target.y - caster.y) > range;
    const radius = point ? def.rayon * scale : target ? Math.max(22, 28 * scale) : 22;
    const offset = point ? 0 : target ? 15 * scale : spellPointer.pointerType === 'touch' ? 40 : 0;
    ctx.translate((aim ? aim.x : aimX) * scale, (aim ? aim.y : aimY) * scale - offset);
    if (outside || point) ctx.setLineDash(approachDash);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    if (!target) {
      ctx.moveTo(-16, 16);
      ctx.lineTo(16, -16);
    }
    if (point) {
      ctx.fillStyle = 'rgba(160, 160, 160, 0.42)';
      ctx.fill();
    }
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#14202a';
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = point ? '#eeeeee' : target ? color : '#ff5656';
    ctx.stroke();
    if (outside) {
      ctx.rotate(Math.atan2(position.y - aim.y, position.x - aim.x));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(radius + 3, 0);
      ctx.lineTo(radius + 17, -8);
      ctx.lineTo(radius + 17, 8);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawRally() {
  const { buildings, rallyLines, rallyFlags } = buildingSelectionVisuals(state, player, panelContext);
  ctx.save();
  ctx.strokeStyle = TEAM_COLORS[player];
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 2 / scale;
  for (const building of buildings) {
    const structure = Sim.rallyBuilding(state, player, building.id);
    const type = structure?.base ? 'base' : structure?.batiment?.type ?? 'depot';
    const art = buildingArt(type, Sim.factionIndex(state, player));
    if (art) drawBuildingSelection(building.x, building.y, art.width, art.foot);
  }
  if (panelContext.slotId) {
    const slot = state.slots[player].find((slot) => slot.id === panelContext.slotId);
    if (slot?.occupe) {
      const { width, foot } = buildingArt(slot.batiment.type, Sim.factionIndex(state, player));
      drawBuildingSelection(slot.x, slot.y, width, foot);
    }
  }
  for (const { building, point } of rallyLines) {
    ctx.lineWidth = 4 / scale;
    ctx.strokeStyle = '#101819';
    ctx.setLineDash([9 / scale, 5 / scale]);
    ctx.beginPath();
    ctx.moveTo(building.x, building.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.strokeStyle = TEAM_COLORS[player];
    ctx.lineWidth = 2 / scale;
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const point of rallyFlags) {
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x, point.y - 23 / scale);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - 23 / scale);
    ctx.lineTo(point.x + 14 / scale, point.y - 18 / scale);
    ctx.lineTo(point.x, point.y - 13 / scale);
    ctx.fill();
  }
  ctx.restore();
}

function buildingNearViewport({ x, y }) {
  // Include the tallest sprite, its overlays and the contact shadow at the frame edge.
  const margin = 160 * scale + 32;
  const screenX = x * scale + ox;
  const screenY = y * scale + oy;
  return screenX >= -margin && screenX <= viewWidth + margin &&
    screenY >= -margin && screenY <= viewHeight + margin;
}

function drawBaseBuildings() {
  const buildings = state.bases.filter((base) =>
    buildingNearViewport(base) && Sim.canSee(state, player, base));
  for (const slots of state.slots) {
    for (const slot of slots) {
      if (!buildingNearViewport(slot)) continue;
      if (slot.team !== player && !Sim.visibleAt(state, player, slot.x, slot.y)) continue;
      if (slot.occupe) {
        buildings.push(slot);
        continue;
      }
      drawEmptySlot(slot);
    }
  }
  buildings.sort((first, second) => first.y - second.y);
  for (const building of buildings) {
    const { x, y, team } = building;
    if (building.base) {
      const boosted = building.hp > 0 && (net ? building.towerBoosted : Sim.towerBoostActive(state, team));
      paintBuilding('base', team, x, y, { boosted });
      continue;
    }
    const underConstruction = Sim.isUnderConstruction(state, building);
    if (underConstruction) ctx.globalAlpha = 0.55;
    const boosted = !underConstruction && (net ? building.batiment.towerBoosted :
      Sim.isRats(state, team) && Sim.towerBoostActive(state, team) &&
      Sim.buildingProfile(state, team, building.batiment.type)?.recruits?.length);
    paintBuilding(building.batiment.type, team, x, y, { boosted });
    if (underConstruction) ctx.globalAlpha = 1;
  }
}

function drawEmptySlot(slot) {
  const { x, y, team } = slot;
  const chosen = team === player && slot.id === panelContext.slotId;
  ctx.save();
  ctx.lineWidth = (chosen ? 2 : 1.5) / scale;
  if (!chosen) ctx.setLineDash([3, 3]);
  poly(
    [[x - 23, y], [x, y - 12], [x + 23, y], [x, y + 12]],
    '#0b171c88',
    chosen ? '#fff0a6' : TEAM_COLORS[team],
  );
  ctx.setLineDash([]);
  if (team === player) {
    line(x - 4, y, x + 4, y, '#e3c891');
    line(x, y - 4, x, y + 4, '#e3c891');
  }
  ctx.restore();
}

function drawConstructionBars() {
  for (const slot of state.slots.flat()) {
    if (!Sim.isUnderConstruction(state, slot)) continue;
    if (slot.team !== player && !Sim.visibleAt(state, player, slot.x, slot.y)) continue;
    const buildings = Sim.buildingsFor(state, slot.team);
    const index = buildings.findIndex((building) => building.id === slot.batiment.type);
    if (index < 0) continue;
    drawConstructionProgress(constructionBarBounds(slot, scale, slot.batiment.type, Sim.factionIndex(state, slot.team)), slot.batiment.readyAt, buildings[index].constructionTime);
  }
  for (const mine of state.mines) {
    if (!Sim.isDepotUnderConstruction(mine) || !Sim.canSee(state, player, mine.site)) continue;
    drawConstructionProgress(constructionBarBounds(mine.site, scale, 'depot', Sim.factionIndex(state, mine.owner)), mine.site.readyAt, Sim.RULES.depotConstructionTime);
  }
}

function drawConstructionProgress({ x, y, width, height }, readyAt, duration) {
  const inset = 1 / scale;
  const remaining = readyAt - state.time;
  const progress = Math.max(0, Math.min(1, 1 - remaining / duration));
  ctx.fillStyle = '#f7e7c8';
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = '#101d22';
  ctx.fillRect(x + inset, y + inset, width - 2 * inset, height - 2 * inset);
  ctx.fillStyle = '#ffd365';
  ctx.fillRect(x + inset, y + inset, (width - 2 * inset) * progress, height - 2 * inset);
}

function drawBuildingHealthBars() {
  for (const base of state.bases) {
    if (!buildingNearViewport(base) || !Sim.canSee(state, player, base)) continue;
    const head = buildingSpriteBounds(base, 'base', Sim.factionIndex(state, base.team)).y;
    drawHealthBar(ctx, base, base.x, head, scale, true, 60, 9);
    if (net && base.team !== player) continue;
    const recipes = Sim.abilityState(state, base.team);
    const rats = Sim.isRats(state, base.team);
    const dish = rats ? recipes.festin : recipes.ragout;
    if (dish?.readyAt != null && dish.at !== 'campagne') {
      const duration = rats ? 15 : 20;
      bar(base.x, head - 25 / scale, duration - (dish.readyAt - state.time), duration, 60 / scale, 9 / scale);
    }
  }
  for (const slot of state.slots.flat()) {
    if (!slot.occupe || !buildingNearViewport(slot)) continue;
    if (slot.team !== player && !Sim.visibleAt(state, player, slot.x, slot.y)) continue;
    const head = Sim.isUnderConstruction(state, slot)
      ? constructionBarBounds(slot, scale, slot.batiment.type, Sim.factionIndex(state, slot.team)).y
      : buildingSpriteBounds(slot, slot.batiment.type, Sim.factionIndex(state, slot.team)).y;
    const selected = panelContext.producerId === slot.id || panelContext.producerIds?.includes(slot.id);
    drawHealthBar(ctx, slot.batiment, slot.x, head, scale, selected, 44, 9);
  }
  for (const mine of state.mines) {
    if (!mine.depot || !Sim.visibleAt(state, player, mine.site.x, mine.site.y)) continue;
    const head = Sim.isDepotUnderConstruction(mine)
      ? constructionBarBounds(mine.site, scale, 'depot', Sim.factionIndex(state, mine.owner)).y
      : buildingSpriteBounds(mine.site, 'depot', Sim.factionIndex(state, mine.owner)).y;
    drawHealthBar(ctx, mine.site, mine.site.x, head, scale, false, 44, 9);
  }
}

function drawExpansionSites() {
  for (let i = 2; i < state.mines.length; i++) {
    const m = state.mines[i];
    if (!m.site || !Sim.visibleAt(state, player, m.site.x, m.site.y)) continue;
    const { x, y } = m.site;
    ctx.save();
    if (m.depot) {
      const underConstruction = Sim.isDepotUnderConstruction(m);
      if (underConstruction) ctx.globalAlpha = 0.55;
      const boosted = !underConstruction && (net ? m.site.towerBoosted :
        Sim.isRats(state, m.owner) && Sim.towerBoostActive(state, m.owner));
      paintBuilding('depot', m.owner, x, y, { boosted });
    } else {
      ctx.setLineDash([4, 4]);
      poly(
        [
          [x - 32, y],
          [x, y - 17],
          [x + 32, y],
          [x, y + 17],
        ],
        '#0c191bbb',
        '#d6bd83',
      );
      ctx.setLineDash([]);
    }
    ctx.restore();
    if (i >= 5) {
      for (const [dx, dy] of [
        [-15, 0],
        [0, -8],
        [15, 0],
      ])
        poly(
          [
            [m.x + dx - 8, m.y + dy],
            [m.x + dx - 4, m.y + dy - 15],
            [m.x + dx + 7, m.y + dy - 11],
            [m.x + dx + 10, m.y + dy],
          ],
          '#d7b451',
          '#f2da85',
        );
    }
  }
}

// Touch controls use the same authoritative simulation commands as desktop orders.
touchUI = initTouchUI({
  get: () => ({ state, selected: new Set(currentOrderIds()), player, running, paused, net: !!net }),
  steer: (ids, dx, dy) => {
    if (net) sendCommand({ kind: 'steer', ids, dx, dy });
    else Sim.steer(state, ids, dx, dy);
  },
  attack: () => {
    spellArmed = null;
    patrolArmed = false;
    cancelRally();
    attackMoveArmed = !attackMoveArmed;
    syncAttackButtons();
    notify(attackMoveArmed ? 'Attaque-déplacement · Touchez le sol' : 'Attaque-déplacement annulée');
  },
  focusGroup: () => {
    const us = state.units.filter((u) => selected.has(u.id));
    if (us.length) {
      cameraX = us.reduce((n, u) => n + u.x, 0) / us.length;
      cameraY = us.reduce((n, u) => n + u.y, 0) / us.length;
      layout();
    }
  },
  notify,
});

const selectionToggle = document.createElement('button');
selectionToggle.id = 'selectionToggle';
selectionToggle.type = 'button';
selectionToggle.innerHTML = iconSvg('selection');
selectionToggle.setAttribute('aria-label', 'Rectangle');
selectionToggle.title = 'Sélection rectangle';
selectionToggle.setAttribute('aria-pressed', 'false');
selectionToggle.onclick = () => {
  if (!running || paused || buildGhost) return;
  const active = selectionToggle.getAttribute('aria-pressed') !== 'true';
  selectionToggle.setAttribute('aria-pressed', String(active));
  fieldDoubleTap.reset();
  gestures.setSelectionMode(active);
  selectionBox = null;
  holdIndicator = null;
};
controlGroupsUI = initControlGroups({
  explicitAssignment: true,
  enabled: () => running && !paused && !buildGhost,
  units: (index) => groupUnits(controlGroups(), index, state.units, player),
  icon: portraitFor,
  assign: (index, { quiet = false } = {}) => {
    const units = assignGroup(controlGroups(), index, currentOrderIds(), state.units, player);
    if (!quiet) notify(groupToastText(index, units.length));
  },
  select: (index, center) => {
    fieldDoubleTap.reset();
    const units = groupUnits(controlGroups(), index, state.units, player);
    panelContext = {};
    replaceSelection(new Set(units.map((unit) => unit.id)));
    selectedMine = null;
    revealDeckSelection(selected.size > 0);
    if (center && units.length) centerCamera(groupCenter(units));
    playSelectionVoice(units);
    updateUI();
  },
});

$('header').append($('#controlGroups'));

const armyButton = document.createElement('button');
armyButton.id = 'armySelect';
armyButton.type = 'button';
armyButton.setAttribute('aria-description', 'Appui long pour sélectionner toutes les unités, ouvriers compris.');
describeAction(armyButton, {
  name: 'Armée',
  effect: 'Un appui sélectionne les combattants. Un appui long sélectionne toutes les unités, ouvriers compris.',
}, undefined, () => {
  if (!running || paused) return;
  const units = armyUnits(state.units, player);
  if (!units.length) {
    notify('Aucune unité de combat');
    return;
  }
  panelContext = {};
  buildGhost = null;
  replaceSelection(new Set(units.map((unit) => unit.id)));
  selectedMine = null;
  portraitTap.reset();
  revealDeckSelection(selected.size > 0);
  fieldDoubleTap.reset();
  if (armyTap.tap(player, performance.now()).center) centerCamera(groupCenter(units));
  playSelectionVoice(units);
  updateUI();
  notify(armyToastText(units.length));
}, () => {
  if (!running || paused) return;
  armyTap.reset();
  $('#all').click();
});


const placementTapRadius = 22;

function placementTargets() {
  const { option, workerId } = buildGhost;
  if (option.id === 'depot') {
    return state.mines.slice(2).map((point, offset) => ({
      point,
      command: { kind: 'build', workerId, index: offset + 2 },
    }));
  }
  return state.slots[player].map((point) => ({
    point,
    command: { kind: 'construct', workerId, type: option.id, baseId: point.baseId, slotId: point.id },
  }));
}

function chooseBuildTarget(point) {
  const targets = placementTargets().filter(({ point: site }) =>
    Math.hypot(site.x - point.x, site.y - point.y) * scale <= placementTapRadius);
  targets.sort((first, second) => Math.hypot(first.point.x - point.x, first.point.y - point.y) -
    Math.hypot(second.point.x - point.x, second.point.y - point.y));
  const command = targets[0]?.command;
  if (!command || Sim.buildOrderBlockReason(state, player, command)) return;
  buildGhost = null;
  submenu = null;
  notify('');
  panelCommand(command);
}

function drawBuildGhost() {
  if (buildGhost) {
    ctx.save();
    ctx.lineWidth = 2 / scale;
    ctx.strokeStyle = '#9cebb4';
    ctx.setLineDash([4 / scale, 3 / scale]);
    for (const { point, command } of placementTargets()) {
      if (Sim.buildOrderBlockReason(state, player, command)) continue;
      ctx.beginPath();
      ctx.arc(point.x, point.y, placementTapRadius / scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const unit of state.units) {
    if (unit.team !== player || !unit.buildOrder) continue;
    const order = unit.buildOrder;
    const mine = order.kind === 'build' ? state.mines[order.index] : null;
    const point = mine?.site ?? state.slots[player].find((slot) => slot.id === order.slotId);
    if (!point) continue;
    ctx.save();
    ctx.globalAlpha = 0.55;
    paintBuilding(mine ? 'depot' : order.type, player, point.x, point.y, { ghost: true });
    ctx.restore();
  }
}
const mapHUD = document.createElement('section');
mapHUD.id = 'mapHUD';
mapHUD.setAttribute('aria-label', 'Carte et raccourcis');
mapHUD.innerHTML = '<div id="mapShortcuts"><div id="cameraShortcuts"></div></div><div id="combatGroups" hidden></div>';
document.body.append(mapHUD);
mapHUD.prepend(selectionToggle, $('#minimap'));

const commandDeck = document.createElement('section');
commandDeck.id = 'tacticalDeck';
commandDeck.hidden = true;
commandDeck.setAttribute('aria-label', 'Panneau de commande');
commandDeck.innerHTML = `
  <div id="commandGlobals"></div>
  <div id="selectionHUD"></div>
  <div id="deckControls">
    <button type="button" id="deckHandle" aria-expanded="true" aria-label="Replier le panneau"></button>
  </div>
  <div id="deckSummary"></div>
`;
document.body.append(commandDeck);
const commandGlobals = $('#commandGlobals');
const selectionHUD = $('#selectionHUD');
const deckHandle = $('#deckHandle');
const deckSummary = $('#deckSummary');

function updateDeckActivity(now) {
  if (!running || paused || rallyArmed || spellArmed) return;
  if (orderPageDeadline && now >= orderPageDeadline && !deckPresses.size) {
    closeOrderPage();
    deckActivity.press(now);
    renderContextPanel();
  }
  deckActivity.tick(now, {
    folded: deckFolded,
    buildGhost,
    page: submenu ?? panelRoot.dataset.page,
    cardOpen: !actionCard.hidden,
    paused,
    tutorial,
    pressing: deckPresses.size > 0,
  });
}

function revealDeckSelection(hasTarget) {
  resetSubmenu();
  deckActivity.select(hasTarget);
}

function setDeckFolded(folded) {
  if (!running || paused || buildGhost || !actionCard.hidden || folded === deckFolded) return;
  deckFolded = folded;
  if (!folded) deckActivity.press(performance.now());
  if (folded) {
    closeOrderPage();
    isolatedPortrait = null;
    touchUI.cancel();
  }
  renderContextPanel();
}
bindActionCard(deckHandle, null, closeActionCard, () => setDeckFolded(!deckFolded));
function deckZone(event) {
  const { target, clientX, clientY } = event;
  if (target === mini) return 'minimap';
  if (commandDeck.contains(target)) return 'deck';
  if (target !== canvas) return 'control';
  const bounds = commandDeck.hidden ? null : commandDeck.getBoundingClientRect();
  return deckPointerZone(clientX, clientY, bounds);
}

function applyDeckSwipe(gesture) {
  if (gesture === 'fold' || gesture === 'unfold') setDeckFolded(gesture === 'fold');
}

let deckSwipe = null;
const deckPresses = new Set();
let suppressDeckClick = false;
commandDeck.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  if (spellArmed && !event.target.closest('#' + spellArmed + 'Action')) spellArmed = null;
  if (!event.target.closest('#rallyAction')) cancelRally();
  suppressDeckClick = false;
  if (!event.isPrimary || event.target.closest('#joystick')) return;
  deckSwipe = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    target: event.target,
    time: performance.now(),
  };
  const target = event.target.closest('button, [aria-keyshortcuts]') || commandDeck;
  if (!target.hasPointerCapture(event.pointerId)) target.setPointerCapture(event.pointerId);
});
commandDeck.addEventListener('pointermove', (event) => {
  if (event.pointerId !== deckSwipe?.id) return;
  trackDeckMovement(deckSwipe, event.clientX, event.clientY);
  if (!deckSwipe.moved) return;
  const button = deckSwipe.target.closest('button');
  if (!button || button.disabled || button.hasAttribute('data-refused')) return;
  const spell = button.id.replace(/Action$/, '');
  if (!aimedAbility(spell)) return;
  if (!deckSwipe.aiming) {
    deckSwipe.aiming = true;
    attackMoveArmed = false;
    patrolArmed = false;
    spellArmed = spell;
    updateSpellPointer(event, 'down');
  } else {
    updateSpellPointer(event, 'move');
  }
}, true);
commandDeck.addEventListener('pointerup', (event) => {
  // A touch action can replace its own button before Chromium dispatches the click.
  if (event.pointerType !== 'mouse' && event.target.closest('.action-card-pressed')) suppressDeckClick = true;
  if (event.pointerId !== deckSwipe?.id) return;
  const start = deckSwipe;
  deckSwipe = null;
  if (start.aiming) {
    suppressDeckClick = true;
    updateSpellPointer(event, 'up');
    return;
  }
  const gesture = finishDeckGesture(start, event.clientX, event.clientY, performance.now());
  if (!start.moved && isolatedPortrait && selectionHUD.contains(start.target)
    && !start.target.closest('button')) {
    const { left, right, top, bottom } = isolatedPortrait.bounds;
    if (start.x >= left && start.x <= right && start.y >= top && start.y <= bottom
      && event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom
      && completePortraitDoubleTap()) {
      suppressDeckClick = true;
      return;
    }
  }
  if (start.moved) suppressDeckClick = true;
  applyDeckSwipe(gesture);
}, true);
for (const type of ['pointercancel', 'lostpointercapture']) {
  commandDeck.addEventListener(type, (event) => {
    if (event.pointerId !== deckSwipe?.id) return;
    if (deckSwipe.aiming) updateSpellPointer(event, 'cancel');
    deckSwipe = null;
  });
}
commandDeck.addEventListener('click', (event) => {
  if (!suppressDeckClick || (event.detail === 0 && !event.pointerType)) return;
  event.stopPropagation();
  suppressDeckClick = false;
}, true);
commandDeck.addEventListener('contextmenu', (event) => event.preventDefault());

panelRoot = document.createElement('section');
panelRoot.id = 'contextPanel';
panelRoot.setAttribute('aria-label', 'Commandes');
panelRoot.innerHTML = '<h2 id="contextTitle" class="hud-visually-hidden"></h2><div id="contextGrid"></div>';
commandDeck.append(panelRoot);

const cancelPlacement = document.createElement('button');
cancelPlacement.id = 'cancelPlacement';
cancelPlacement.type = 'button';
cancelPlacement.textContent = 'Annuler';
cancelPlacement.hidden = true;
cancelPlacement.onclick = () => {
  buildGhost = null;
  notify('');
  openSubmenu('Construire');
};

const identity = document.createElement('section');
identity.id = 'contextIdentity';
identity.hidden = true;
identity.setAttribute('aria-label', 'Sélection');
const closeSelection = document.createElement('button');
closeSelection.type = 'button';
closeSelection.id = 'closeSelection';
closeSelection.setAttribute('aria-label', 'Fermer la sélection');
closeSelection.title = 'Fermer la sélection';
closeSelection.textContent = '×';
bindActionCard(closeSelection, null, closeActionCard, () => {
  if (!running || paused) return;
  attackMoveArmed = false;
  patrolArmed = false;
  queueArmed = false;
  closeActionCard();
  touchUI.cancel();
  clearSelection();
});
const queueStrip = document.createElement('div');
queueStrip.id = 'queueStrip';
const selectionStrip = document.createElement('div');
selectionStrip.id = 'selectionStrip';
selectionStrip.append(identity, queueStrip);
selectionHUD.append(selectionStrip, closeSelection);
document.body.append(cancelPlacement);

const actionCard = document.createElement('div');
actionCard.id = 'actionCard';
actionCard.setAttribute('role', 'tooltip');
actionCard.hidden = true;
document.body.append(actionCard);

let actionCardAnchor = null;

function closeActionCard() {
  actionCard.hidden = true;
  actionCardAnchor?.removeAttribute('aria-describedby');
  actionCardAnchor = null;
}

let cardDismissPointer = null;
let cardDismissStart = null;
document.addEventListener('pointerdown', (event) => {
  const { pointerId, clientX: x, clientY: y } = event;
  const zone = deckZone(event);
  if (zone === 'deck' && event.button === 0) {
    deckActivity.press(performance.now());
    deckPresses.add(pointerId);
    if (orderPageDeadline) orderPageDeadline = performance.now() + 5000;
  }
  if (cardDismissPointer === pointerId) {
    cardDismissPointer = null;
    cardDismissStart = null;
  }
  if (actionCard.hidden) return;
  if (zone === 'deck' || (zone === 'band' && event.pointerType === 'touch')) {
    // A tap still dismisses the card. A drag starting here leaves it open.
    cardDismissStart = { x, y };
    event.target.setPointerCapture(pointerId);
  } else {
    closeActionCard();
  }
  cardDismissPointer = pointerId;
  event.preventDefault();
  event.stopPropagation();
}, true);
document.addEventListener('pointermove', (event) => {
  if (cardDismissPointer === event.pointerId && cardDismissStart) {
    trackDeckMovement(cardDismissStart, event.clientX, event.clientY);
  }
}, true);
for (const type of ['pointerup', 'pointercancel']) {
  document.addEventListener(type, (event) => {
    if (deckPresses.delete(event.pointerId) && orderPageDeadline) {
      orderPageDeadline = performance.now() + 5000;
    }
    if (cardDismissPointer !== event.pointerId) return;
    if (cardDismissStart && type === 'pointerup') {
      trackDeckMovement(cardDismissStart, event.clientX, event.clientY);
      if (!cardDismissStart.moved) closeActionCard();
    }
    cardDismissStart = null;
    event.preventDefault();
    event.stopPropagation();
  }, true);
}
document.addEventListener('click', (event) => {
  if (cardDismissPointer !== event.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
}, true);
window.addEventListener('blur', () => deckPresses.clear());
window.addEventListener('blur', closeActionCard);

function describeAction(button, card, refusal = () => null, activate = () => {}, onHold) {
  button.setAttribute('aria-keyshortcuts', 'F1');
  const holdDelay = button.dataset.actionTone || card.hp || card.production ? 400 : undefined;
  bindActionCard(button, (point) => {
    if (button.closest('[hidden]')) return;
    const title = document.createElement('strong');
    title.textContent = card.name;
    const details = document.createElement('p');
    details.className = 'action-card-details';
    details.textContent = [
      card.cost && costText(card.cost), card.duration, card.hp && `${card.hp} PV`,
    ].filter(Boolean).join(' · ');
    details.hidden = !details.textContent;
    const effect = document.createElement('p');
    effect.textContent = card.effect || '';
    effect.hidden = !effect.textContent;
    actionCard.replaceChildren(title, details, effect);
    for (const line of card.lines || []) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      actionCard.append(paragraph);
    }
    const entries = card.researches ?? card.production;
    if (entries?.length) {
      const label = document.createElement('p');
      label.textContent = card.researches ? 'Recherches' : 'Production';
      const list = document.createElement('ul');
      for (const text of entries) {
        const entry = document.createElement('li');
        entry.textContent = text;
        list.append(entry);
      }
      actionCard.append(label, list);
    }
    const reason = refusal();
    if (reason) {
      const note = document.createElement('p');
      note.className = 'action-card-refusal';
      note.textContent = reason;
      actionCard.append(note);
    }
    actionCardAnchor = button;
    button.setAttribute('aria-describedby', actionCard.id);
    actionCard.hidden = false;
    const bounds = button.getBoundingClientRect();
    const style = getComputedStyle(actionCard);
    const min = parseFloat(style.marginLeft);
    const max = innerWidth - parseFloat(style.marginRight) - actionCard.offsetWidth;
    actionCard.style.left = `${Math.max(min, Math.min(max, bounds.left + (bounds.width - actionCard.offsetWidth) / 2)) - min}px`;
    const minTop = parseFloat(style.marginTop);
    const maxTop = innerHeight - parseFloat(style.marginBottom) - actionCard.offsetHeight;
    const deckTop = commandDeck.contains(button) ? commandDeck.getBoundingClientRect().top : bounds.top;
    let top = Math.min(bounds.top, deckTop, point?.y ?? Infinity) - actionCard.offsetHeight - 8;
    if (top < minTop && point) top = point.y - actionCard.offsetHeight - 8;
    actionCard.style.top = `${Math.max(minTop, Math.min(maxTop, top)) - minTop}px`;
  }, closeActionCard, activate, { onHold, holdDelay });
}

function fieldKitchenReason() {
  return Sim.fieldKitchen(state, player, { preview: true }).reason;
}

let lastIdleWorkerId = null;
function selectIdleWorkers(all = false) {
  const workers = Sim.idleWorkers(state, player);
  if (!workers.length) {
    notify('Aucun ouvrier inactif');
    return;
  }
  const next = workers.find((unit) => unit.id > (lastIdleWorkerId ?? -1)) || workers[0];
  const units = all ? workers : [next];
  replaceSelection(new Set(units.map((unit) => unit.id)));
  lastIdleWorkerId = next.id;
  selectedMine = null;
  panelContext = {};
  revealDeckSelection(selected.size > 0);
  centerCamera(next);
  updateUI();
}
$('#baseAction').onclick = () => {
  replaceSelection(new Set());
  panelContext = { baseId: 'main_' + player };
  centerCamera(state.bases[player]);
  revealDeckSelection(true);
  updateUI();
};
function requestRecruit(command, producerIds = null) {
  if (!running || paused) return;
  if (producerIds?.length) command = selectedRecruitCommand(state, player, command.type, producerIds);
  const reason = Sim.recruitBlockReason(state, player, command.type, command.producerId);
  if (reason) {
    notify(recruitReasonText(state, command.type, reason));
  } else if (net) {
    sendCommand(command);
  } else {
    trackResourceSpend(state, player, () => Sim.recruit(state, command.type, player, command.producerId));
  }
  updateUI();
}
function panelCommand(command) {
  if (!running || paused) return;
  if (command.kind === 'towerBoost') {
    if (net) {
      sendCommand(command);
    } else {
      const result = trackResourceSpend(state, player, () => Sim.activateTowerBoost(state, player));
      notify(result.ok ? towerBoostCards[Sim.factionOf(state, player)].toast : result.reason);
    }
    updateUI();
    return;
  }
  if (command.kind === 'kingFeast') {
    if (net) {
      sendCommand(command);
    } else {
      const result = Sim.kingFeast(state, player);
      if (!result.ok) notify(result.reason);
    }
    updateUI();
    return;
  }
  if (command.kind === 'fieldKitchen') {
    if (net) {
      sendCommand(command);
    } else {
      const result = trackResourceSpend(state, player, () => Sim.fieldKitchen(state, player));
      if (!result.ok) notify(result.reason);
    }
    updateUI();
    return;
  }
  if (command.kind === 'cookDish') {
    const reason = Sim.cookDishBlockReason(state, player, command.dish, command);
    if (reason) notify(reason);
    else if (net) sendCommand(command);
    else trackResourceSpend(state, player, () => Sim.cookDish(state, player, command.dish, command));
    updateUI();
    return;
  }
  if (command.kind === 'recruit') {
    requestRecruit(command);
    return;
  }
  if (['construct', 'build', 'cancelBuildOrder'].includes(command.kind)) {
    if (net) {
      sendCommand(command);
    } else {
      const reason = command.kind === 'cancelBuildOrder'
        ? Sim.cancelBuildOrder(state, player, command.workerId)
        : Sim.issueBuildOrder(state, player, command);
      if (reason) notify(reason);
    }
    updateUI();
    return;
  }
  if (command.kind === 'research' || command.kind === 'cancelResearch') {
    if (net) {
      sendCommand(command);
    } else {
      const reason = command.kind === 'research'
        ? trackResourceSpend(state, player, () => Sim.research(state, player, command.id))
        : Sim.cancelResearch(state, player, command.id);
      if (reason) notify(reason);
    }
    updateUI();
    return;
  }
  if (command.kind === 'cancelProduction') {
    cancelQueueJob({ id: command.jobId, producerId: command.producerId });
    return;
  }
  const reason = command.kind === 'upgradeMain' ? Sim.upgradeMainBlockReason(state, player) : null;
  if (reason) notify(reason);
  else if (net) sendCommand(command);
  else if (command.kind === 'upgradeMain') trackResourceSpend(state, player, () => Sim.upgradeMain(state, player));
  else if (command.kind === 'setRally') Sim.setRally(state, player, command);
  else if (command.kind === 'setScavenge')
    Sim.setScavenge(state, player, command.ids, command.enabled);
  else if (command.kind === 'castAbility') {
    const refusal = Sim.castAbility(state, player, command);
    if (refusal) notify(refusal);
  } else if (command.kind === 'castSpell') {
    const refusal = Sim.castSpell(state, player, command);
    if (refusal) notify(refusal);
  } else if (command.kind === 'unitAbility') {
    const { reason: refusal } = Sim.unitAbility(state, player, command.ability, command.ids);
    if (refusal) notify(refusal);
  } else if (command.kind === 'cancelConstruction')
    Sim.cancelConstruction(state, player, command.slotId);
  updateUI();
}
const control = (label, activate, options = {}) => ({ label, activate, ...options });
const order = (label, command, options = {}) => control(label, () => panelCommand(command), options);
const page = (title, items) => ({ title, items });
let pageIndex = 0;
let selectionScope = '';
let submenu = null;
let subpage = 0;
let orderPageDeadline = 0;

function resetSubmenu() {
  submenu = null;
  subpage = 0;
  orderPageDeadline = 0;
}

function closeOrderPage() {
  if (orderPageDeadline) resetSubmenu();
}

function openSubmenu(name) {
  resetSubmenu();
  submenu = name;
  if (name === 'Suite' || name === 'Plats') orderPageDeadline = performance.now() + 5000;
  updateUI();
}

function buildingPortrait(type) {
  if (type === 'mine') return `<img src="${MINE_SPRITE_URL}" alt="">`;
  const art = buildingArt(type, Sim.factionIndex(state, player));
  const image = buildingImages.get(art?.name);
  return image ? `<img src="${image.src}" alt="">` : '';
}

function recruitReasonText(snapshot, type, reason) {
  const missing = Math.max(0, Sim.stats(type, player, snapshot).cost - snapshot.rubies[player]);
  return {
    population: `Population pleine (${Sim.populationUsed(snapshot, player)} / ${Sim.populationCap(snapshot, player)})`,
    heroAlive: 'Héros déjà en vie',
    heroQueued: 'Héros déjà en production',
    queues: 'Files pleines',
    rubies: `Rubis insuffisants · il manque ${missing}`,
    producer: 'Aucun bâtiment pour cette unité',
    construction: 'Bâtiment en construction',
  }[reason] || null;
}

function recruitControls(model) {
  const items = model.recruits.map((type) => {
    const ids = model.producers.map((producer) => producer.id);
    const { producerId } = selectedRecruitCommand(state, player, type, ids);
    const command = { kind: 'recruit', type, producerId };
    const stats = Sim.stats(type, player, state);
    return control(stats.nomCourt ?? stats.name, () => requestRecruit(command, ids), {
      id: type === 'hero' ? 'heroAction' : 'recruit-' + type,
      art: portraitFor(type),
      detail: `+${Sim.unitPopulation(state, player, type)} pop`,
      card: unitCard(state, player, type),
      reason: recruitReasonText(state, type, Sim.recruitBlockReason(state, player, type, producerId)),
    });
  });
  return items;
}

function researchPage(title, options) {
  const levels = state.upgrades[player];
  const items = Object.entries(options).map(([id, upgrade]) => {
    const current = levels.recherches.find((entry) => entry.id === id);
    const acquired = levels[upgrade.stat] >= upgrade.level;
    const remaining = current?.readyAt == null
      ? current?.remaining ?? upgrade.duration
      : current.readyAt - state.time;
    return order(upgrade.name, { kind: current ? 'cancelResearch' : 'research', id }, {
      id: 'research-' + id,
      art: iconSvg(id),
      detail: current ? 'Annuler' : acquired ? 'Acquise' : undefined,
      reason: current ? null : Sim.researchBlockReason(state, player, id),
      progress: current ? upgrade.duration - remaining : undefined,
      duration: upgrade.duration,
      card: {
        name: current ? `Annuler ${upgrade.name}` : upgrade.name,
        cost: current || acquired ? undefined : { rubies: upgrade.cost },
        duration: `${upgrade.duration} s`,
        effect: current ? `Rembourse ${current.cout} rubis.` : spellResearchEffects[id] ?? researchEffect(upgrade),
      },
    });
  });
  return { ...page(title, items), layout: 'research' };
}

function dishControls(model) {
  const at = model.mode === 'fieldKitchen' ? 'campagne' : 'tour';
  return model.dishes.map((card) => {
    const recipe = Sim.abilityState(state, player)[card.dish];
    const remaining = recipe?.at === at || (at === 'tour' && !recipe?.at)
      ? Math.max(0, (recipe?.readyAt ?? 0) - state.time) : 0;
    const duration = parseInt(card.duration, 10);
    return order(card.shortName || ({ banquet: 'Banquet', peste: 'Peste' }[card.dish]) || card.name,
      { kind: 'cookDish', dish: card.dish, at }, {
        id: card.dish + 'Action', art: iconSvg(card.icon), card,
        reason: Sim.cookDishBlockReason(state, player, card.dish, { at }),
        progress: remaining ? duration - remaining : undefined, duration,
      });
  });
}

function buildingPages(model) {
  if (model.mode === 'research') return [researchPage('Améliorations', UPGRADES)];
  if (model.mode === 'fieldKitchen') return [page('Plats', dishControls(model))];
  const primary = recruitControls(model);
  if (model.art === 'base' && model.mode === 'producer') {
    const upgrade = model.upgrade;
    primary.push(order('Améliorer', { kind: 'upgradeMain' }, {
      id: 'mainUpgradeAction',
      art: buildingPortrait('base'),
      card: upgrade ? rankCard(upgrade, Sim.factionIndex(state, player)) : { name: 'Améliorer', effect: 'Tous les rangs sont débloqués.' },
      reason: Sim.upgradeMainBlockReason(state, player),
      progress: upgrade?.readyAt != null
        ? upgrade.duration - Math.max(0, upgrade.readyAt - state.time) : undefined,
      duration: upgrade?.duration,
    }));
    primary.push(control('Cuisine', () => openSubmenu('Plats'), { id: 'dishesAction', art: iconSvg('right') }));
  }
  if (model.mode === 'producer' && openedRallyBuildingId()) {
    primary.push(control('Ralliement', toggleRally, {
      id: 'rallyAction',
      art: iconSvg('rally'),
      pressed: rallyArmed,
    }));
  }
  if (model.spellResearch) {
    return [page('Unités', primary), researchPage('Sorts', { poison: SPELLS.poison })];
  }
  if (model.shieldResearch) {
    return [page('Unités', primary), researchPage('Bouclier', { bouclier: SPELLS.bouclier })];
  }
  return paginateActions(primary, primary.length > 4 ? 3 : 4).map((items) => page('Unités', items));
}

function buildControls() {
  const [workerId] = currentOrderIds('commis');
  if (workerId === undefined) return [];
  const startPlacement = (option, instruction) => {
    cancelRally();
    buildGhost = { option, workerId };
    openSubmenu('Placement');
    notify(instruction);
  };
  const items = Sim.buildingsFor(state, player).map((building) => control(
    ({ garde_manger: 'G.-m.', boucherie: 'Bouch.', ecole_brigade: 'École',
      niche_ordures: 'Niche', atelier_ferraille: 'Atelier', autel_peste: 'Autel',
      coutellerie: 'Coutell.', bric_a_brac: 'Bric-à-B.' })[building.id],
    () => startPlacement(building, 'Touchez un emplacement libre sur la carte.'), {
      id: 'build-' + building.id,
      art: buildingPortrait(building.id),
      card: buildingCard(state, player, building.id),
      reason: Sim.constructBlockReason(state, player, building.id),
    },
  ));
  const cost = Sim.RULES.mineCost;
  items.push(control('Base', () => startPlacement({ id: 'depot' }, 'Touchez une mine libre déjà explorée.'), {
    id: 'build-depot',
    ariaLabel: 'Base',
    art: buildingPortrait('depot'),
    card: buildingCard(state, player, 'depot'),
    reason: state.rubies[player] < cost ? `${cost} rubis nécessaires.` : null,
  }));
  return items;
}

function cooldownProgress(readyAt, duration) {
  const remaining = (readyAt ?? 0) - state.time;
  return remaining > 0 ? { progress: duration - remaining, duration } : {};
}

function unitAbilityControl(def) {
  const ids = currentOrderIds(def.unite.type);
  const command = {
    kind: def.famille === 'soutien' ? 'unitAbility' : 'castAbility',
    ability: def.id,
    ids,
  };
  const { reason, remaining, readyAt } = Sim.castAbility(state, player, command, { preview: true });
  const label = remaining ? `${def.nom} · ${Math.ceil(remaining)} s` : def.nom;
  return order(label, command, {
    id: def.id + 'Action',
    art: iconSvg(def.icone),
    actionTone: 'ability',
    card: abilityCard(def),
    reason,
    ...cooldownProgress(readyAt, def.recharge),
  });
}

const attackCard = {
  name: 'Attaquer',
  effect: 'Fais avancer tes unités vers le point touché en attaquant les ennemis rencontrés.',
};

function spellControl(spell) {
  const def = aimedAbility(spell);
  const name = def.nom;
  const ids = currentOrderIds(def.unite.type);
  const { ready, reason, remaining, readyAt } = Sim.spellStatus(state, player, spell, ids);
  const pressed = spellArmed === spell;
  const label = remaining ? name + ' · ' + remaining + ' s' : name;
  return control(label, () => {
    cancelRally();
    attackMoveArmed = false;
    patrolArmed = false;
    spellArmed = pressed ? null : spell;
    notify(pressed ? name + ' annulé' : name + (def.cible === 'point' ? ' · Visez le sol' : ' · Touchez un ennemi'));
  }, {
    id: spell + 'Action', art: iconSvg(def.icone), actionTone: 'ability', pressed,
    card: abilityCard(def),
    reason: pressed ? null : reason,
    detail: reason === "Recherche à l'Autel" ? reason : null,
    readyCount: ready.length,
    ariaLabel: label + ' · Lanceurs prêts : ' + ready.length,
    ...cooldownProgress(readyAt, def.recharge),
  });
}

function extraOrders() {
  const patrol = control('Patrouiller', () => {
    cancelRally();
    patrolArmed = !patrolArmed;
    attackMoveArmed = false;
    notify(patrolArmed ? 'Patrouiller · Touchez le sol' : 'Patrouille annulée');
  }, {
    id: 'patrolAction', art: iconSvg('patrol'), actionTone: 'patrol',
    card: { name: 'Patrouiller', effect: 'Fais patrouiller tes unités entre leur position et le point touché.' },
    pressed: patrolArmed,
  });
  const queue = control('Enchaîner', () => {
    queueArmed = !queueArmed;
  }, {
    id: 'queueOrders', art: iconSvg('queue'), actionTone: 'queue',
    card: { name: 'Enchaîner', effect: 'Ajoute tes prochains ordres à la file de tes unités.' },
    pressed: queueArmed,
  });
  const hold = control('Tenir', () => $('#hold').click(), {
    id: 'holdAction', art: iconSvg('hold'), actionTone: 'hold',
    card: { name: 'Tenir', effect: 'Garde tes unités sur place et fais-les attaquer les ennemis à portée.' },
  });
  const stop = control('Stop', () => {
    attackMoveArmed = false;
    patrolArmed = false;
    const ids = currentOrderIds();
    if (net) sendCommand({ kind: 'stop', ids });
    else Sim.stop(state, player, ids);
  }, {
    id: 'stopAction', art: iconSvg('stop'), actionTone: 'stop',
    card: { name: 'Stop', effect: 'Arrête tes unités et vide leur file d’ordres.' },
  });
  const orders = [patrol, queue, hold, stop];
  if (Sim.isRats(state, player)) {
    const ids = currentOrderIds();
    const recipients = new Set(ids);
    const subgroup = state.units.filter((unit) => recipients.has(unit.id));
    const active = subgroup.filter((unit) => !unit.scavengeDisabled).length;
    const allActive = active === subgroup.length;
    const scavenge = order('Charognard', { kind: 'setScavenge', ids, enabled: !allActive }, {
      id: 'scavengeAction', art: iconSvg('scavenge'), actionTone: 'ability',
      card: { name: 'Charognard', effect: 'Active ou désactive la recherche automatique de cadavres par tes rats.' },
      pressed: allActive || (active ? 'mixed' : false),
    });
    orders.push(scavenge);
  }
  return orders;
}

function unitActions(model) {
  const ids = currentOrderIds();
  const firstId = ids[0];
  const commandType = activeUnitType ?? model.units.find(({ id }) => id === firstId)?.type ?? model.units[0]?.type;
  const attack = control('Attaquer', () => $('#attackAction').click(), {
    id: 'armyAttack', art: iconSvg('crossedSwords'), actionTone: 'attack',
    card: attackCard,
    pressed: attackMoveArmed,
  });
  const suite = control('Suite', () => openSubmenu('Suite'), {
    id: 'contextNext', art: iconSvg('right'),
    pressed: queueArmed || patrolArmed,
  });
  if (commandType === 'commis') {
    const build = control('Construire', () => openSubmenu('Construire'), {
      id: 'buildAction', art: iconSvg('build'),
    });
    return [attack, build, null, suite];
  }

  const rats = Sim.isRats(state, player);
  if (commandType === 'hero') {
    const abilities = Sim.abilityState(state, player);
    const ability = rats
      ? order('Curée', { kind: 'kingFeast' }, {
        id: 'kingFeastAction', art: iconSvg('curee'), actionTone: 'ability', card: kingFeastCard,
        ...cooldownProgress(abilities.kingFeastReadyAt, actionCardValues.feastCooldown),
        reason: net && Object.hasOwn(state, 'kingFeastReason') ? state.kingFeastReason : Sim.kingFeastBlockReason(state, player),
      })
      : order('Campagne', { kind: 'fieldKitchen' }, {
        id: 'fieldKitchenAction', art: iconSvg('festin'), actionTone: 'ability', card: fieldKitchenCard,
        ...cooldownProgress(abilities.fieldKitchenReadyAt, actionCardValues.kitchenCooldown),
        reason: fieldKitchenReason(),
      });
    return [attack, ability, null, suite];
  }
  const faction = Sim.factionOf(state, player);
  const abilities = CAPACITES
    .filter(def => def.unite.type === commandType && def.unite.faction === faction)
    .slice(0, 2)
    .map(def => def.cible === 'soi' ? unitAbilityControl(def) : spellControl(def.id));
  return [attack, abilities[0] ?? null, abilities[1] ?? null, suite];
}

function submenuPages(model) {
  if (submenu === 'Suite') return [page('Suite', extraOrders())];
  if (submenu === 'Plats') {
    const items = dishControls(model);
    if (model.towerBoost) {
      const { card, readyAt, until, active, label, reason } = model.towerBoost;
      items.push(order(label, { kind: 'towerBoost' }, {
        id: 'towerBoostAction', art: iconSvg(card.icon), card, reason, active,
        ariaLabel: label,
        ...(active
          ? cooldownProgress(until, TOWER_BOOSTS[Sim.factionOf(state, player)].duration)
          : cooldownProgress(readyAt, TOWER_BOOSTS.cooldown)),
      }));
    }
    return [page('Plats', items)];
  }
  if (submenu === 'Construire') {
    const items = buildControls();
    const workerIds = new Set(currentOrderIds('commis'));
    const builders = model.units.filter((unit) => workerIds.has(unit.id) && unit.buildOrder);
    if (builders.length) {
      items.unshift(control('Annuler', () => {
        for (const worker of builders) panelCommand({ kind: 'cancelBuildOrder', workerId: worker.id });
      }, { id: 'cancelBuildOrder', card: { name: 'Annuler le trajet de construction' } }));
    }
    return paginateActions(items, 3).map((batch) => page('Construire', batch));
  }
  return [];
}

const singlePortraitTap = createGroupTap();
const pendingCancellations = new Map();

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function showElement(node, visible) {
  if (node.hidden === visible) node.hidden = !visible;
}

function setAttribute(node, name, value) {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

function setProgress(bar, value, max = bar.max) {
  if (bar.max !== max) bar.max = max;
  if (bar.value !== value) bar.value = value;
}

function updateSelection(ids) {
  fieldDoubleTap.reset();
  replaceSelection(ids);
  revealDeckSelection(selected.size > 0);
  updateUI();
}

function createPortraitLife() {
  const life = document.createElement('div');
  life.className = 'portrait-life';
  life.setAttribute('role', 'progressbar');
  life.setAttribute('aria-label', 'Points de vie');
  const fill = document.createElement('div');
  fill.className = 'portrait-life-fill';
  life.append(fill);
  return life;
}

function updatePortraitLife(life, unit) {
  const ratio = Math.max(0, Math.min(1, unit.hp / unit.max));
  const percent = Math.round(ratio * 10000) / 100;
  const fill = life.firstElementChild;
  const width = percent + '%';
  if (fill.style.width !== width) fill.style.width = width;
  setAttribute(life, 'aria-valuenow', String(Math.round(percent)));
  setAttribute(life, 'data-health', ratio >= 0.6 ? 'high' : ratio >= 0.3 ? 'medium' : 'low');
}

function portraitButton(unit, activate) {
  const card = unitCard(state, unit.team, unit.type);
  const button = createHUDCard(control(card.name, activate, {
    art: portraitFor(unit.type, unit.team),
    card,
    showCost: false,
  }), selectionScope);
  button.dataset.unit = unit.id;
  button.append(createPortraitLife());
  return button;
}

function completePortraitDoubleTap() {
  const previous = isolatedPortrait;
  isolatedPortrait = null;
  if (!running || paused || deckFolded) return false;
  const restored = restorePortraitSelection(previous, selected, state.units, performance.now());
  if (!restored) return false;
  updateSelection(restored);
  return true;
}

function showUnitType(type) {
  spellArmed = null;
  resetSubmenu();
  activeUnitType = activeUnitType === type ? null : type;
}

function cancelQueueJob(job) {
  if (net) {
    if (!sendCommand({ kind: 'cancelProduction', producerId: job.producerId, jobId: job.id })) return;
    pendingCancellations.set(job.id, performance.now() + 2500);
    notify('Annulation envoyée');
  } else if (Sim.cancelProduction(state, player, job.producerId, job.id)) {
    notify('Production annulée · rubis remboursés');
  }
  updateUI();
}

function renderIdentity(model) {
  const isMulti = model.mode === 'units' && model.units.length > 1;
  const singleUnit = model.inspectedUnit || (model.mode === 'units' && !isMulti ? model.units[0] : null);
  const identityCard = singleUnit ? unitCard(state, singleUnit.team, singleUnit.type)
    : model.art && buildingCard(state, player, model.art);
  const showTypes = model.counts.length > 1;
  const portraits = isMulti && (!showTypes || activeUnitType)
    ? model.units.filter(({ type }) => !activeUnitType || type === activeUnitType) : [];
  const jobs = model.queue;
  const firstJobs = model.producers.map(({ id }) => jobs.find((job) => job.producerId === id)).filter(Boolean);
  let name = model.name;
  if (model.art === 'base') name += ` · Niv. ${model.structure.niveau ?? 1}`;
  if (new Set(model.producers.map(({ unit }) => unit)).size > 1) {
    name = `${model.producers.length} bâtiments`;
  }
  const signature = JSON.stringify([selectionScope, activeUnitType, name, model.art, model.harvesters,
    identityCard, model.counts, portraits.map(({ id }) => id), jobs.map(({ id }) => id)]);
  const held = selectionHUD.querySelector('.action-card-pressed') || (deckSwipe && selectionHUD.contains(deckSwipe.target));
  if (selectionHUD.dataset.signature !== signature && !held) {
    if (selectionHUD.contains(actionCardAnchor)) closeActionCard();
    selectionHUD.dataset.signature = signature;
    closeSelection.hidden = model.mode === 'empty';
    queueStrip.hidden = !jobs.length;
    identity.hidden = false;
    identity.replaceChildren();
    queueStrip.replaceChildren();
    if (model.mode === 'empty') {
      const empty = document.createElement('span');
      empty.className = 'empty-selection';
      empty.textContent = 'Aucune sélection';
      identity.append(empty);
    } else if (isMulti) {
      if (showTypes) {
        const all = createHUDCard(control('Tous', () => showUnitType(null)), selectionScope);
        all.dataset.subgroup = '';
        identity.append(all);
        for (const { type, count } of model.counts) {
          const label = `${unitLabel(type, 1, Sim.factionIndex(state, player))} ×${count}`;
          const typeButton = createHUDCard(control(`×${count}`, () => showUnitType(type), {
            art: portraitFor(type),
            card: { name: label, effect: 'Donne les ordres à ce type. Retouche pour sélectionner tous les types.' },
          }), selectionScope);
          typeButton.dataset.subgroup = type;
          identity.append(typeButton);
        }
      }
      for (const unit of portraits) {
        const button = portraitButton(unit, (event) => {
          const origin = new Set(selected);
          const bounds = button.getBoundingClientRect();
          const time = performance.now();
          updateSelection(new Set([unit.id]));
          if (event?.detail === 0 && !event.pointerType) return;
          isolatedPortrait = { origin, bounds, time, id: unit.id, type: unit.type };
        });
        identity.append(button);
      }
    } else {
      const returnToOrders = () => {
        closeOrderPage();
        renderContextPanel();
      };
      if (singleUnit) {
        const { id } = singleUnit;
        identity.append(portraitButton(singleUnit, () => {
          const unit = model.inspectedUnit
            ? panelModel(state, player, selected, panelContext).inspectedUnit
            : state.units.find((candidate) => candidate.id === id && candidate.hp > 0);
          if (!unit) return;
          resetSubmenu();
          if (completePortraitDoubleTap()) return;
          const follow = singlePortraitTap.tap(id, performance.now()).center;
          centerCamera(unit);
          if (follow && !model.inspectedUnit) followedUnit = id;
        }));
      } else {
        const icon = document.createElement('span');
        icon.className = 'identity-art';
        icon.innerHTML = buildingPortrait(model.art);
        if (identityCard) {
          icon.tabIndex = 0;
          describeAction(icon, identityCard, undefined, returnToOrders);
        }
        identity.append(icon);
      }
      const details = document.createElement('div');
      if (identityCard) {
        details.tabIndex = 0;
        describeAction(details, identityCard, undefined, returnToOrders);
      }
      details.className = 'identity-details';
      const label = document.createElement('strong');
      label.textContent = name;
      details.append(label);
      if (model.structure || singleUnit) {
        const life = document.createElement('span');
        life.className = 'health-text';
        const bar = document.createElement('progress');
        bar.setAttribute('aria-label', 'Points de vie');
        details.append(life, bar);
      }
      const levels = model.mode === 'units' && singleUnit?.type !== 'commis' ? state.upgrades[player] : null;
      const noteText = [model.harvesters, jobs.length ? `File ×${jobs.length}` : null,
        levels ? `Att ${levels.attaque} · Déf ${levels.defense}` : null].filter(Boolean).join(' · ');
      if (noteText) {
        const note = document.createElement('span');
        note.textContent = noteText;
        details.append(note);
      }
      identity.append(details);
      for (const job of jobs) {
        const button = createHUDCard(control('', () => cancelQueueJob(job), {
          art: portraitFor(job.type),
          card: { name: 'Annuler · ' + Sim.stats(job.type, player, state).name, effect: 'Retire cette unité de la file et rembourse les rubis.' },
        }), selectionScope);
        button.dataset.job = job.id;
        if (firstJobs.includes(job)) {
          const timer = document.createElement('span');
          timer.className = 'queue-time';
          const progress = document.createElement('progress');
          progress.setAttribute('aria-label', 'Production');
          button.append(timer, progress);
        }
        queueStrip.append(button);
      }
    }
  }
  if (model.structure || singleUnit) {
    const { hp, max, maxHp } = model.structure || singleUnit;
    const health = identity.querySelector('.health-text');
    if (health) {
      const limit = Math.ceil(max ?? maxHp);
      setText(health, `${Math.ceil(hp)}/${limit} PV`);
      setProgress(identity.querySelector('.identity-details progress'), Math.ceil(hp), limit || 1);
    }
  }
  for (const button of identity.querySelectorAll('[data-subgroup]')) {
    setAttribute(button, 'aria-pressed', String(button.dataset.subgroup === (activeUnitType ?? '')));
  }
  const visibleUnits = new Map((model.inspectedUnit ? [model.inspectedUnit] : model.units).map((unit) => [String(unit.id), unit]));
  for (const portrait of identity.querySelectorAll('[data-unit]')) {
    const unit = visibleUnits.get(portrait.dataset.unit);
    if (unit) updatePortraitLife(portrait.querySelector('.portrait-life'), unit);
  }
  for (const job of firstJobs) {
    const tile = queueStrip.querySelector(`[data-job="${job.id}"]`);
    const timer = tile?.querySelector('.queue-time');
    if (timer) {
      setText(timer, `${Math.ceil(job.remaining)} s`);
      setProgress(tile.querySelector('progress'), job.total - job.remaining, job.total);
    }
  }
}

function createHUDCard(item, scope) {
  const button = document.createElement('button');
  button.type = 'button';
  if (item.id) button.id = item.id;
  if (item.actionTone) button.dataset.actionTone = item.actionTone;
  const card = item.card || { name: item.label, effect: '' };
  button.setAttribute('aria-label', item.ariaLabel ?? (item.label === 'Améliorer' ? item.label : card.name));
  if (card.name !== item.label) button.title = card.name;
  if (item.reason) {
    button.dataset.refused = '';
    button.setAttribute('aria-description', item.reason);
  }
  if (item.pressed !== undefined) button.setAttribute('aria-pressed', String(item.pressed));
  if (item.active) button.dataset.active = '';
  if (item.art) {
    const image = document.createElement('span');
    image.className = 'hud-art';
    image.setAttribute('aria-hidden', 'true');
    image.innerHTML = item.art;
    button.append(image);
  }
  const label = document.createElement('span');
  label.className = 'hud-label';
  label.textContent = item.label;
  button.append(label);
  if (item.readyCount !== undefined) {
    const badge = document.createElement('span');
    badge.className = 'spell-count';
    badge.textContent = item.readyCount;
    button.append(badge);
  }
  if (item.detail || (item.showCost !== false && card.cost)) {
    const details = document.createElement('small');
    if (item.detail) details.textContent = item.detail;
    for (const [resource, amount] of Object.entries(card.cost || {})) {
      const stock = resource === 'rubies' ? state.rubies[player] : state.ingredients[player][resource];
      const cost = document.createElement('span');
      cost.className = 'hud-cost';
      if (resource === 'rubies') {
        cost.append($('header [aria-label="Rubis"] svg').cloneNode(true));
      } else {
        cost.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><use href="#${resource}-icon"></use></svg>`;
      }
      cost.append(String(amount));
      if (amount > stock) cost.classList.add('cost-missing');
      details.append(cost);
    }
    if (details.textContent) button.append(details);
  }
  if (item.progress !== undefined) {
    const progress = document.createElement('progress');
    progress.max = item.duration;
    progress.value = item.progress;
    progress.setAttribute('aria-label', 'Progression');
    button.append(progress);
  }
  const canActivate = () => running && !paused && !button.closest('[hidden]')
    && (scope === null || scope === selectionScope);
  describeAction(button, card, () => item.reason, (event) => {
    if (!canActivate()) return;
    if (item.reason) notify(item.reason);
    else {
      if (button.closest('#contextGrid')) closeOrderPage();
      item.activate(event);
    }
    updateUI();
  }, item.onHold && (() => {
    if (canActivate() && !item.reason) item.onHold();
  }));
  return button;
}

armyButton.innerHTML = iconSvg('crossedSwords') + '<span>Armée <b></b></span>';
const idleButton = createHUDCard(control('Inactifs', () => selectIdleWorkers(), {
  art: portraitFor('commis'), onHold: () => selectIdleWorkers(true),
  card: { name: 'Ouvriers inactifs', effect: 'Tap : ouvrier suivant · appui long : tous les inactifs.' },
}), null);
idleButton.id = 'idleWorkerShortcut';
idleButton.append(document.createElement('b'));

commandGlobals.append(idleButton);

const towerButton = document.createElement('button');
towerButton.textContent = 'Tour';
towerButton.onclick = () => {
  const tower = state.watchtowers.find((candidate) => candidate.owner === player);
  if (tower && !paused) centerCamera(tower);
};
const attackButton = document.createElement('button');
attackButton.id = 'lastAttack';
attackButton.textContent = 'Dernière attaque';
attackButton.onclick = () => {
  const attack = recentAttack();
  if (attack && !paused) centerCamera(attack);
};
const productionButton = document.createElement('button');
productionButton.id = 'productionShortcut';
productionButton.type = 'button';
productionButton.textContent = 'Production';
productionButton.hidden = true;
bindActionCard(productionButton, null, closeActionCard, () => {
  if (!running || paused || !deckFolded) return;
  const producerIds = productionIds();
  if (!producerIds.length) {
    notify('Aucun bâtiment de production');
    return;
  }
  fieldDoubleTap.reset();
  replaceSelection(new Set());
  selectedMine = null;
  panelContext = { producerId: producerIds[0], producerIds };
  pageIndex = 0;
  revealDeckSelection(true);
  updateUI();
});
$('#mapShortcuts').append(towerButton, attackButton, productionButton);

const cameraShortcuts = $('#cameraShortcuts');
cameraShortcuts.append(armyButton);

function renderCameraShortcuts() {
  const depots = Sim.baseSites(state, player).filter((site) => !site.base);
  const depotIds = depots.map((site) => site.id).join(' ');
  if (cameraShortcuts.dataset.depots === depotIds) return;
  cameraShortcuts.dataset.depots = depotIds;
  cameraShortcuts.replaceChildren(armyButton, ...depots.map((site) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.depot = site.mine + 1;
    button.textContent = 'Dépôt ' + (site.mine + 1);
    button.onclick = () => {
      const point = state.mines[site.mine]?.site;
      if (running && !paused && point) centerCamera(point);
    };
    return button;
  }));
}

const combatGroups = $('#combatGroups');
const combatAttack = document.createElement('button');
combatAttack.id = 'combatAttack';
combatAttack.type = 'button';
combatAttack.dataset.actionTone = 'attack';
combatAttack.hidden = true;
combatAttack.innerHTML = iconSvg('crossedSwords') + '<span>Attaquer</span>';
const combatAttackRefusal = () => hasSelectedMilitary() ? null : 'Sélectionnez des unités militaires';
describeAction(combatAttack, attackCard, combatAttackRefusal, () => {
  if (!running || paused || !deckFolded) return;
  const reason = combatAttackRefusal();
  if (reason) {
    notify(reason);
    return;
  }
  $('#attackAction').click();
});
mapHUD.append(combatAttack);

function productionIds() {
  return selectedProducers(state, player, state.slots[player].map(({ id }) => id))
    .map(({ id }) => id);
}

function hasSelectedMilitary() {
  const ids = new Set(currentOrderIds());
  return state.units.some((unit) => unit.type !== 'commis' && ids.has(unit.id));
}

function syncAttackButtons() {
  setAttribute($('#attackAction'), 'aria-pressed', String(attackMoveArmed));
  setAttribute(combatAttack, 'aria-pressed', String(attackMoveArmed));
}

function renderCombatHUD() {
  showElement(combatGroups, deckFolded);
  showElement(combatAttack, deckFolded);
  showElement(productionButton, deckFolded);
  if (deckFolded) {
    const attackRefusal = combatAttackRefusal();
    if (attackRefusal) attackMoveArmed = false;
    const hasProduction = productionIds().length > 0;
    combatAttack.toggleAttribute('data-refused', Boolean(attackRefusal));
    productionButton.toggleAttribute('data-refused', !hasProduction);
    setAttribute(combatAttack, 'aria-description', attackRefusal ?? '');
    setAttribute(productionButton, 'aria-description', hasProduction ? '' : 'Aucun bâtiment de production');
  }
  syncAttackButtons();
}

function renderDeckGlobals() {
  const idle = Sim.idleWorkers(state, player).length;
  setText(deckSummary, `${selected.size} unité${selected.size === 1 ? '' : 's'} · ${idle} inactif${idle === 1 ? '' : 's'}`);
  setAttribute(deckHandle, 'aria-expanded', String(!deckFolded));
  setAttribute(deckHandle, 'aria-label', deckFolded ? 'Déplier le panneau' : 'Replier le panneau');
  const army = armyUnits(state.units, player);
  setText(armyButton.querySelector('b'), String(army.length));
  if (deckFolded) return;
  setText(idleButton.querySelector('b'), String(idle));
  const faction = String(Sim.factionIndex(state, player));
  if (idleButton.dataset.faction !== faction) {
    idleButton.dataset.faction = faction;
    idleButton.querySelector('.hud-art').innerHTML = portraitFor('commis');
  }
}

function renderContextPanel() {
  if (!panelRoot || !running) {
    if (panelRoot) {
      mapHUD.hidden = true;
      commandDeck.hidden = true;
      pendingCancellations.clear();
      cancelPlacement.hidden = true;
    }
    return;
  }
  const selectedSlot = state.slots[player].find((slot) => slot.id === panelContext.slotId);
  const selectedBuilding = selectedSlot?.occupe && Sim.buildingProfile(state, player, selectedSlot.batiment.type);
  if (selectedBuilding?.recruits?.length && !Sim.isUnderConstruction(state, selectedSlot)) {
    panelContext = { producerId: selectedSlot.id };
  }
  const selectionKey = [...selected].sort((first, second) => first - second).join(',');
  if (selectionKey !== queueSelection || !selectionKey) queueArmed = false;
  queueSelection = selectionKey;
  const model = panelModel(state, player, selected, panelContext);
  for (const [id, expiresAt] of pendingCancellations) {
    if (performance.now() >= expiresAt || !state.queues[player].some((job) => job.id === id)) {
      pendingCancellations.delete(id);
    }
  }
  if (pendingCancellations.size) model.queue = model.queue.filter(({ id }) => !pendingCancellations.has(id));
  const scope = JSON.stringify([player, model.mode, panelContext, selectionKey]);
  if (scope !== selectionScope) {
    spellArmed = null;
    cancelRally();
    pageIndex = 0;
    resetSubmenu();
    selectionScope = scope;
    selectionStrip.scrollLeft = 0;
    singlePortraitTap.reset();
    isolatedPortrait = null;
    buildGhost = null;
  }
  cancelPlacement.hidden = paused || !buildGhost;
  if (buildGhost) {
    mapHUD.hidden = true;
    commandDeck.hidden = true;
    touchUI.stop();
    return;
  }
  showElement(mapHUD, true);
  renderCameraShortcuts();
  showElement(attackButton, Boolean(recentAttack()));
  showElement(towerButton, state.watchtowers.some((tower) => tower.owner === player));
  showElement(commandDeck, true);
  commandDeck.toggleAttribute('data-folded', deckFolded);
  for (const region of [commandGlobals, selectionHUD, panelRoot]) showElement(region, !deckFolded);
  showElement(deckSummary, deckFolded);
  renderCombatHUD();
  renderDeckGlobals();
  if (deckFolded) return;
  renderIdentity(model);
  const pages = model.mode === 'units' ? [page('', unitActions(model))] : buildingPages(model);
  if (model.mode === 'construction') {
    const time = model.art === 'depot' ? Sim.RULES.depotConstructionTime
      : Sim.buildingsFor(state, player).find(({ id }) => id === model.art).constructionTime;
    pages.push(page('Chantier', [order('Annuler', { kind: 'cancelConstruction', slotId: model.slotId }, {
      art: buildingPortrait(model.art), duration: time,
      progress: time - Math.max(0, model.structure.readyAt - state.time),
      card: { name: 'Annuler le chantier', duration: `${time} s de construction`, effect: model.name },
    })]));
  }
  const activePages = submenu ? submenuPages(model) : pages;
  const index = Math.min(submenu ? subpage : pageIndex, Math.max(0, activePages.length - 1));
  const active = activePages[index] || page('', []);
  if (deckSwipe?.aiming || panelRoot.querySelector('.action-card-pressed')) return;
  const slots = submenu === 'Suite' ? active.items.length : 4;
  const items = Array.from({ length: slots }, (_, slot) => active.items[slot]);
  if (submenu === 'Construire' || activePages.length > 1) {
    const next = (index + 1) % activePages.length;
    const closesBuild = submenu === 'Construire' && next === 0;
    const researchTitles = ['Sorts', 'Bouclier'];
    const returnsFromResearch = researchTitles.includes(active.title);
    const nextTitle = activePages[next]?.title;
    const label = researchTitles.includes(nextTitle) ? nextTitle : returnsFromResearch ? 'Retour' : '';
    items[3] = control(label, () => {
      if (closesBuild) resetSubmenu();
      else if (submenu === 'Construire') subpage = next;
      else pageIndex = next;
    }, {
      id: 'contextNext',
      art: iconSvg(returnsFromResearch ? 'back' : 'right'),
      card: { name: label || (closesBuild ? 'Fermer Construire' : 'Page suivante') },
    });
  }
  const signature = JSON.stringify([scope, activeUnitType, index, paused, active.title, items.map((item) => item && {
    ...item, progress: item.progress === undefined ? null : true,
    missing: Object.entries(item.card?.cost || {}).map(([resource, amount]) =>
      amount > (resource === 'rubies' ? state.rubies[player] : state.ingredients[player][resource])),
  })]);
  const grid = $('#contextGrid');
  if (signature !== panelSignature) {
    if (panelRoot.contains(actionCardAnchor)) closeActionCard();
    panelSignature = signature;
    const title = $('#contextTitle');
    title.textContent = active.title;
    title.hidden = !active.title;
    panelRoot.dataset.layout = active.layout || '';
    panelRoot.setAttribute('aria-label', active.title || 'Commandes');
    if (active.title) panelRoot.setAttribute('aria-labelledby', title.id);
    else panelRoot.removeAttribute('aria-labelledby');
    panelRoot.dataset.page = active.title;
    grid.replaceChildren(...items.map((item) => {
      if (item) return createHUDCard(item, scope);
      const tile = document.createElement('span');
      tile.className = 'command-empty';
      tile.setAttribute('aria-hidden', 'true');
      return tile;
    }));
  }
  for (const [position, item] of items.entries()) {
    const progress = grid.children[position]?.querySelector('progress');
    if (!progress) continue;
    setProgress(progress, Math.max(0, item.progress));
    if (item.actionTone === 'ability') {
      const remaining = 1 - progress.position;
      progress.parentElement.style.setProperty('--cooldown', remaining + 'turn');
    }
  }
}
renderContextPanel();
