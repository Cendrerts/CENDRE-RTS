import { unitTemplate } from './equilibrage.js';

const sizes = { commis: 34, knight: 46, archer: 52, mage: 49, hero: 46 * 1.3 };

export function unitAppearance(type, stats) {
  const template = unitTemplate(type, stats);
  return {
    sprite: stats?.sprite ?? (type === 'hero' ? 'knight' : template),
    taille: stats?.taille ?? sizes[template] ?? sizes.knight,
  };
}

// Raster resources are owned by the renderer, never by the shared simulation.
export function createRenderCache(createCanvas) {
  const terrain = createCanvas();
  let terrainKey = '';
  let spriteScale = null;
  const variantsByType = new Map();
  let fogPixels = null;
  return {
    terrain(image, width, height, ox, oy, scale, worldWidth, worldHeight) {
      const readyWidth = image.complete ? image.naturalWidth : 0;
      const key = [width, height, ox, oy, scale, image.src, readyWidth].join(':');
      if (key !== terrainKey) {
        terrain.width = width;
        terrain.height = height;
        const context = terrain.getContext('2d');
        context.fillStyle = '#080e14';
        context.fillRect(0, 0, width, height);
        context.translate(ox, oy);
        context.scale(scale, scale);
        if (readyWidth) {
          context.drawImage(image, 0, 0, worldWidth, worldHeight);
        } else {
          context.fillStyle = '#514535';
          context.fillRect(0, 0, worldWidth, worldHeight);
        }
        terrainKey = key;
      }
      return terrain;
    },
    sprite(image, type, team, scale, width, height, crop, filter = 'none', faction = team) {
      if (!image?.complete || !image.naturalWidth) return null;
      if (spriteScale !== scale) {
        variantsByType.clear();
        spriteScale = scale;
      }
      // Peu de variantes par type : comparer les champs évite une clé texte par unité.
      let variants = variantsByType.get(type);
      if (!variants) {
        variants = [];
        variantsByType.set(type, variants);
      }
      for (let index = 0; index < variants.length; index++) {
        const variant = variants[index];
        if (variant.team === team && variant.faction === faction &&
            variant.width === width && variant.height === height && variant.filter === filter) {
          return variant.sprite;
        }
      }
      const sprite = createCanvas();
      sprite.width = Math.max(1, Math.ceil(width * scale));
      sprite.height = Math.max(1, Math.ceil(height * scale));
      const context = sprite.getContext('2d');
      if (filter !== 'none') context.filter = filter;
      const destination = [0, 0, sprite.width, sprite.height];
      if (crop) context.drawImage(image, ...crop, ...destination);
      else context.drawImage(image, ...destination);
      variants.push({ team, faction, width, height, filter, sprite });
      return sprite;
    },
    updateFog(context, visible, explored, columns) {
      if (!fogPixels || fogPixels.length !== visible.length) fogPixels = new Uint8Array(visible.length).fill(255);
      let changed = false;
      for (let index = 0; index < visible.length; index++) {
        const value = visible[index] ? 0 : explored[index] ? 1 : 2;
        if (fogPixels[index] === value) continue;
        fogPixels[index] = value;
        const x = index % columns;
        const y = Math.floor(index / columns);
        context.clearRect(x, y, 1, 1);
        if (value) {
          context.fillStyle = value === 1 ? 'rgba(5,12,18,.67)' : '#080e14';
          context.fillRect(x, y, 1, 1);
        }
        changed = true;
      }
      return changed;
    },
  };
}

const drawList = [];

function compareUnitY(a, b) {
  if (a.y < b.y) return -1;
  if (a.y > b.y) return 1;
  return 0;
}

// La liste reste valide jusqu'au prochain appel à prepareDrawList.
export function prepareDrawList(state, player, canSee) {
  drawList.length = 0;
  // Réserver la taille maximale évite les agrandissements successifs de push.
  drawList.length = state.units.length;
  let visibleCount = 0;
  for (let index = 0; index < state.units.length; index++) {
    const unit = state.units[index];
    if (canSee(state, player, unit)) {
      drawList[visibleCount] = unit;
      visibleCount++;
    }
  }
  drawList.length = visibleCount;
  return drawList.sort(compareUnitY);
}
