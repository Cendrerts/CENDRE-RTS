// Ranks 2–4 are production slots. The rank-1 art is used by expansion depots.
function sprite(name, width, foot, sourceWidth, sourceHeight, crop) {
  return { name, width, foot, height: width * sourceHeight / sourceWidth, crop };
}

const FACTION_ART = [
  {
    base: sprite('base-cuistots', 136, 25, 335, 264),
    depot: sprite('cuistots-boucherie', 76, 14, 253, 236),
    garde_manger: sprite('cuistots-four', 54, 10, 262, 247),
    boucherie: sprite('cuistots-epices', 54, 10, 252, 243),
    coutellerie: sprite('cuistots-boucherie', 54, 10, 253, 236),
    ecole_brigade: sprite('cuistots-banquet', 54, 10, 317, 238),
  },
  {
    base: sprite('base-rats', 136, 25, 323, 268),
    depot: sprite('rats-decharge', 76, 14, 264, 213),
    niche_ordures: sprite('rats-forge', 54, 10, 273, 227),
    atelier_ferraille: sprite('rats-os', 54, 10, 263, 213),
    bric_a_brac: sprite('rats-decharge', 54, 10, 264, 213),
    autel_peste: sprite('rats-autel', 54, 10, 344, 261),
  },
];

const SHARED_ART = {
  watchtower: sprite('tour-de-guet', 58, 12, 182, 236),
  pantry: sprite('garde-manger', 78, 12, 252, 200),
  // Exclude detached fragments along the bottom edge of these two exports.
  fieldKitchen: sprite('cuisine-de-campagne', 64, 10, 235, 180, [0, 0, 235, 180]),
  cache: sprite('cache-conserves', 62, 10, 253, 130, [63, 0, 253, 130]),
};

export function buildingArt(type, faction) {
  return SHARED_ART[type] ?? FACTION_ART[faction]?.[type];
}

export function buildingSpriteBounds(target, type, faction = target.team) {
  const { width, height, foot } = buildingArt(type, faction);
  return { x: target.x - width / 2, y: target.y + foot - height, width, height };
}

export function loadBuildingImages(createImage) {
  const names = new Map(Object.values(SHARED_ART).map(({ name }) => [name, 'objets']));
  for (const factionArt of FACTION_ART) {
    for (const [type, { name }] of Object.entries(factionArt)) {
      names.set(name, type === 'base' ? 'tuiles' : 'objets');
    }
  }
  return new Map([...names].map(([name, folder]) => {
    const image = createImage();
    image.src = new URL(`./assets/${folder}/${name}.png`, import.meta.url).href;
    return [name, image];
  }));
}

export function createContactShadow(canvas) {
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(12, 9, 8, 0.82)');
  gradient.addColorStop(0.35, 'rgba(12, 9, 8, 0.62)');
  gradient.addColorStop(0.72, 'rgba(12, 9, 8, 0.22)');
  gradient.addColorStop(1, 'rgba(12, 9, 8, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return canvas;
}

export function drawBuildingSprite(context, cache, images, shadow, type, team, x, y, pixelScale, empty = false, faction = team) {
  const art = buildingArt(type, faction);
  const image = images.get(art?.name);
  if (!image?.complete || !image.naturalWidth) return null;
  const { width, height, foot, crop } = art;
  const filter = empty ? 'grayscale(1) brightness(0.7)' : 'none';
  const sprite = cache.sprite(image, `building:${type}`, team, pixelScale, width, height, crop, filter, faction);
  const top = y + foot - height;
  context.drawImage(shadow, x - width * 0.56, y - foot * 1.2, width * 1.3, foot * 3.3);
  context.drawImage(sprite, x - width / 2, top, width, height);
  return top;
}
