import assert from 'node:assert/strict';
import { braisesDisplayState } from '../public/game/braises-render.js';

assert.equal(braisesDisplayState({ lit: false, holder: -1 }), 'off');
assert.equal(braisesDisplayState({ lit: false, holder: 0 }), 'off');
assert.equal(braisesDisplayState({ lit: true, holder: -1 }), 'lit');
assert.equal(braisesDisplayState({ lit: true, holder: 0 }), 'held');
assert.equal(braisesDisplayState({ lit: true, holder: 1 }), 'held');
