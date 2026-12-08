import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BrigadeCuisine } from '../public/game/cooks-config.js';
import { RatsGout } from '../public/game/rats-config.js';
import * as equilibrage from '../public/game/equilibrage.js';

function assertNumericFields(config, fields, label) {
  for (const field of fields) {
    assert.ok(Object.hasOwn(config, field) && Number.isFinite(config[field]), `${label}.${field}`);
  }
}

const unitFields = ['hp', 'damage', 'rate', 'range', 'speed', 'vision', 'cost', 'production'];
for (const faction of [BrigadeCuisine, RatsGout]) {
  for (const [type, stats] of Object.entries(faction.unites)) {
    assertNumericFields(stats, unitFields, `${faction.nomFaction}.${type}`);
    assertNumericFields(equilibrage.MOVING_RADII, [type], 'MOVING_RADII');
    assertNumericFields(equilibrage.RESTING_RADII, [type], 'RESTING_RADII');
  }
}

assertNumericFields(equilibrage.MOVING_RADII, ['default'], 'MOVING_RADII');
assertNumericFields(equilibrage, ['NEUTRAL_LEASH', 'EMBER_BURN_DAMAGE_PER_SECOND'], 'equilibrage.js');
for (const type of ['sanglier', 'lezard', 'goinfre']) {
  assertNumericFields(equilibrage.NEUTRAL_STATS[type],
    ['hp', 'damage', 'rate', 'range', 'speed', 'aggro'], `NEUTRAL_STATS.${type}`);
  assertNumericFields(equilibrage.NEUTRAL_SPEED_MULTIPLIERS, [type], 'NEUTRAL_SPEED_MULTIPLIERS');
}

const sim = await readFile(new URL('../public/game/sim.js', import.meta.url), 'utf8');
assert.doesNotMatch(sim, /\bconst\s+(?:BOAR|LIZARD|GOINFRE|NEUTRAL_STATS|MOVING_RADII|RESTING_RADII)\s*=/);
assert.match(sim, /cache\.radii\[index\]\s*=\s*collisionRadius\(unit\)/);
const movingRadius = sim.match(/function collisionRadius\([^)]*\) \{\s*return ([^;]+);/)?.[1] ?? '';
assert.match(movingRadius, /MOVING_RADII\[entity\.type\]/);
assert.doesNotMatch(movingRadius, /\b\d/);
const monstersTick = sim.match(/^function monstersTick\([^\n]+\n[\s\S]+?^}/m)?.[0] ?? '';
assert.match(monstersTick, /const \{ speed, range, rate, damage, aggro \} = stats\(monster\.type, NEUTRAL\)/);
assert.doesNotMatch(monstersTick, /(?:\b(?:speed|range|rate|damage|aggro)\s*=|monster\.cool\s*=)\s*\d/);
const leashChecks = [...monstersTick.matchAll(/Math\.hypot\(monster\.x - camp\.x, monster\.y - camp\.y\) > (\w+)/g)];
assert.deepEqual(leashChecks.map((check) => check[1]), ['NEUTRAL_LEASH', 'NEUTRAL_LEASH']);

function assertDocumentedPath(config, [key, ...rest], label) {
  if (key === undefined) return;
  const keys = key === '*' ? Object.keys(config) : [key];
  assert.ok(keys.length > 0, label);
  for (const actualKey of keys) {
    assert.ok(Object.hasOwn(config, actualKey), `${label} (${actualKey})`);
    assertDocumentedPath(config[actualKey], rest, label);
  }
}

const configs = {
  'cooks-config.js': BrigadeCuisine,
  'rats-config.js': RatsGout,
  'equilibrage.js': equilibrage,
};
const guide = await readFile(new URL('../docs/equilibrage.md', import.meta.url), 'utf8');
const rows = guide.split('\n').filter((line) => /^\| .+\|.*`/.test(line));
assert.ok(rows.length > 0, 'Le guide doit contenir des lignes de réglages.');
for (const row of rows) {
  const [, , fileColumn, nameColumn] = row.split('|');
  const files = [...fileColumn.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  const names = [...nameColumn.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  assert.ok(files.length && names.length, row);
  for (const file of files) {
    assert.ok(Object.hasOwn(configs, file), file);
    for (const name of names) {
      assertDocumentedPath(configs[file], name.split('.'), `${file} → ${name}`);
    }
  }
}

console.log('Champs des unités, réglages partagés et références du guide vérifiés.');
