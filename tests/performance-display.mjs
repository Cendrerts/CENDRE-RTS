import assert from 'node:assert/strict';
import { formatPerformance } from '../public/game/performance-display.js';

assert.deepEqual(formatPerformance(59.8, false, 45), { fps: '60 FPS', ping: '', quality: '' });
assert.deepEqual(formatPerformance(60, true, 45.2), { fps: '60 FPS', ping: ' · 45 ms', quality: '' });
assert.deepEqual(formatPerformance(60, true, null), { fps: '60 FPS', ping: ' · – ms', quality: '' });
assert.equal(formatPerformance(60, true, 150).quality, '');
assert.equal(formatPerformance(60, true, 151).quality, 'fair');
assert.equal(formatPerformance(60, true, 300).quality, 'fair');
assert.equal(formatPerformance(60, true, 301).quality, 'poor');
