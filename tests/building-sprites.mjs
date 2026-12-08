import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildingArt,
  buildingSpriteBounds,
  drawBuildingSprite,
  loadBuildingImages,
} from '../public/game/building-sprites.js';
import { createRenderCache } from '../public/game/render-cache.js';
import { CendreSim as Sim } from '../public/game/sim.js';

const images = loadBuildingImages(() => ({}));
for (const image of images.values()) {
  const png = readFileSync(new URL(image.src));
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  image.naturalWidth = png.readUInt32BE(16);
  image.naturalHeight = png.readUInt32BE(20);
  image.complete = true;
}

const rasterized = [];
const cache = createRenderCache(() => ({
  getContext: () => ({ drawImage: (...args) => rasterized.push(args) }),
}));
const worldDraws = [];
// No shape API here: buildings must draw two images, shadow then painted sprite.
const context = { drawImage: (...args) => worldDraws.push(args) };
const shadow = {};
const expected = [
  ['base-cuistots', 'cuistots-boucherie', 'cuistots-four', 'cuistots-epices', 'cuistots-banquet', 'cuistots-boucherie'],
  ['base-rats', 'rats-decharge', 'rats-forge', 'rats-os', 'rats-autel', 'rats-decharge'],
];
const shared = {
  watchtower: 'tour-de-guet',
  pantry: 'garde-manger',
  fieldKitchen: 'cuisine-de-campagne',
  cache: 'cache-conserves',
};

function checkSprite(type, team, name, empty = false) {
  const art = buildingArt(type, team);
  assert.equal(art.name, name);
  const image = images.get(name);
  const [left, top, sourceWidth, sourceHeight] = art.crop ?? [0, 0, image.naturalWidth, image.naturalHeight];
  assert(left + sourceWidth <= image.naturalWidth && top + sourceHeight <= image.naturalHeight);
  assert.equal(art.height, art.width * sourceHeight / sourceWidth);
  const target = { x: 120, y: 160, team };
  const bounds = buildingSpriteBounds(target, type);
  const cacheMisses = rasterized.length;
  const draw = () => drawBuildingSprite(context, cache, images, shadow, type, team, target.x, target.y, 2, empty);
  assert.equal(draw(), bounds.y);
  assert.equal(draw(), bounds.y);
  assert.equal(rasterized.length, cacheMisses + 1, 'La rasterisation est réutilisée');
  assert.equal(rasterized.at(-1)[0], image);
  if (art.crop) assert.deepEqual(rasterized.at(-1).slice(1, 5), art.crop);
  const [firstShadow, firstSprite, secondShadow, secondSprite] = worldDraws.splice(0);
  assert.equal(firstShadow[0], shadow);
  assert(firstShadow[3] > bounds.width);
  assert.deepEqual(firstShadow, secondShadow);
  assert.deepEqual(firstSprite, secondSprite);
  assert.deepEqual(firstSprite.slice(1), [bounds.x, bounds.y, bounds.width, bounds.height]);
}

for (const [team, definitions] of Sim.BUILDINGS.entries()) {
  const types = ['base', 'depot', ...definitions.map(({ id }) => id)];
  assert.equal(types.length, expected[team].length);
  types.forEach((type, index) => checkSprite(type, team, expected[team][index]));
  for (const [type, name] of Object.entries(shared)) checkSprite(type, team, name);
}
checkSprite('cache', -1, shared.cache);
checkSprite('cache', -1, shared.cache, true);
checkSprite('watchtower', -1, shared.watchtower);

const gameSource = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
for (const type of ['base', 'depot', ...Object.keys(shared)]) {
  assert.match(gameSource, new RegExp(`paintBuilding\\('${type}'`));
}
assert.match(gameSource, /paintBuilding\(building\.batiment\.type,/);
assert.doesNotMatch(gameSource, /function (?:building|drawFactionBuilding)\(/);
console.log('Sprites peints, associations, ombre de contact et réutilisation du cache : OK.');
