import assert from 'node:assert/strict';
import { feedbackContext, feedbackUrl } from '../public/game/feedback.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const state = Sim.create();
state.time = 127;
state.bases[1].niveau = 3;
state.roomCode = 'SALON-PRIVE';
state.sessionToken = 'JETON-PRIVE';
const unit = state.units.find(unit => unit.team === 0);
const options = {
  state,
  player: 0,
  duel: false,
  difficulty: 'normal',
  selected: new Set([unit.id]),
  width: 844,
  height: 390,
};
const context = feedbackContext(options);
assert.equal(context.mode, 'solo');
assert.equal(context.time, '2:07');
assert.equal(context.tower, 1);
assert.equal(context.enemyTower, undefined);
assert.equal(context.types, unit.type);
assert.equal(context.screen, '844 × 390');
assert.doesNotMatch(JSON.stringify(context), /PRIVE/);

const note = 'Épices & rubis #4 "déjà" ?\nDeuxième ligne + 100 % 🍲'.repeat(8);
const url = new URL(feedbackUrl(note, { ...context, ...state }));
assert.equal(url.origin + url.pathname, 'https://github.com/Cendrerts/CENDRE-RTS/issues/new');
assert.equal(url.searchParams.get('title'), 'Retour : ' + [...note].slice(0, 60).join(''));
assert.equal(url.searchParams.get('labels'), 'retour,bloqué');
assert.equal(url.searchParams.get('body').split('\n\n---')[0], note);
assert.doesNotMatch(url.href, /PRIVE/);
assert.ok(url.href.length < 8000);

state.visible[0].fill(1);
const duel = feedbackContext({ ...options, duel: true });
assert.equal(duel.mode, 'duel');
assert.equal(duel.enemyTower, 3);
assert.equal(duel.difficulty, 'sans objet');
const longNote = 'é&#'.repeat(500);
assert.ok(new URL(feedbackUrl(longNote, duel)).searchParams.get('body').startsWith(longNote));
const overflow = feedbackUrl('à'.repeat(1500), duel);
assert.ok(overflow.length < 8000);
assert.equal(new URL(overflow).searchParams.get('body'), '');
