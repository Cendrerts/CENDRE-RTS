// The noise can add at most 0.15 to the distance slope, so the fade spans over 450 px.
const ZONE_FADE = 520;
const ZONE_NOISE_SCALE = 760;
const GROUND_ZONES = [
  { texture: 'sol-cendres', offsetX: -1120, offsetY: -900, radius: 40, strength: 0.56 },
  { texture: 'sol-braises', offsetX: 0, offsetY: 0, radius: 25, strength: 0.62 },
  { texture: 'sol-mousse', offsetX: -1420, offsetY: 630, radius: 45, strength: 0.58 },
];
const TILE_SIZE = 256;
const TILE_STEP = 200;
const GROUND = ['sol-terre', ...GROUND_ZONES.map(({ texture }) => texture), 'sol-paves'];
const HEDGES = ['haie-1', 'haie-2', 'haie-3'];
const ROCKS = ['rocher-1', 'rocher-2', 'rocher-3'];
const PONDS = ['mare-1', 'mare-2'];
// Offsets from the Cuistots tower. The Rats use the opposite points.
const BASE_ACCESSORIES = [
  { dx: -154, dy: -70, size: 38, sprites: ['marmite', 'tuyau-coude'] },
  { dx: -115, dy: -135, size: 30, sprites: ['caisse-1', 'caisse-2'] },
  { dx: 86, dy: -135, size: 32, sprites: ['tonneau-1', 'tonneau-2'] },
  { dx: 156, dy: -85, size: 26, sprites: ['lanterne', 'tuyau-droit'] },
  { dx: -140, dy: 95, size: 32, sprites: ['caisse-2', 'caisse-1'] },
  { dx: 70, dy: 130, size: 34, sprites: ['tonneau-2', 'tonneau-1'] },
];

export function terrainAccessories(sim, state) {
  const { x: baseX, y: baseY } = state.bases[0];
  const accessories = state.camps.map(({ name, x, y }) => ({
    camp: name, x, y, size: 40, sprite: 'camp-bete',
  }));

  for (const { dx, dy, size, sprites } of BASE_ACCESSORIES) {
    const x = baseX + dx;
    const y = baseY + dy;
    accessories.push(
      { team: 0, x, y, size, sprite: sprites[0] },
      { team: 1, x: sim.W - x, y: sim.H - y, size, sprite: sprites[1] },
    );
  }
  return accessories;
}

function smoothstep(start, end, value) {
  const position = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return position * position * (3 - 2 * position);
}

function zoneNoise(x, y) {
  const column = Math.floor(x / ZONE_NOISE_SCALE);
  const row = Math.floor(y / ZONE_NOISE_SCALE);
  const across = smoothstep(0, 1, x / ZONE_NOISE_SCALE - column);
  const down = smoothstep(0, 1, y / ZONE_NOISE_SCALE - row);
  const top = cellHash(row, column) * (1 - across) + cellHash(row, column + 1) * across;
  const bottom = cellHash(row + 1, column) * (1 - across) + cellHash(row + 1, column + 1) * across;
  return (top * (1 - down) + bottom * down) / 0xffffffff;
}

export function terrainZone(x, y, width, height) {
  const dx = x - width / 2;
  const dy = y - height / 2;
  // Average opposite points to keep the low-frequency distortion rotationally symmetric.
  const distortion = 52 * (zoneNoise(dx, dy) + zoneNoise(-dx, -dy) - 1);
  const accents = GROUND_ZONES.map(({ offsetX, offsetY, radius, strength }) => {
    const distance = Math.min(
      Math.hypot(dx - offsetX, dy - offsetY),
      Math.hypot(dx + offsetX, dy + offsetY),
    );
    return strength * (1 - smoothstep(radius, radius + ZONE_FADE, distance + distortion));
  });
  return [1 - accents.reduce((sum, weight) => sum + weight, 0), ...accents];
}

function cellHash(row, column) {
  const seed = Math.imul(row + 1, 0x9e3779b1) ^ Math.imul(column + 1, 0x85ebca6b);
  const hash = Math.imul(seed ^ (seed >>> 16), 0x7feb352d);
  return (hash ^ (hash >>> 15)) >>> 0;
}

function isRotatedHalf(row, column, rows, columns) {
  return row * columns + column > (rows * columns - 1) / 2;
}

function symmetricHash(row, column, rows, columns) {
  return isRotatedHalf(row, column, rows, columns)
    ? cellHash(rows - 1 - row, columns - 1 - column)
    : cellHash(row, column);
}

export function groundRotation(row, column, rows, columns) {
  const turns = symmetricHash(row, column, rows, columns) & 3;
  return (turns + (isRotatedHalf(row, column, rows, columns) ? 2 : 0)) % 4;
}

export function obstacleVariant(row, column, rows, columns, variants) {
  return (symmetricHash(row, column, rows, columns) >>> 1) % variants;
}

function createZoneMasks(sim) {
  const { W, H, CELL, ROWS, COLS } = sim;
  const masks = GROUND_ZONES.map(() => raster(COLS, ROWS));
  const pixels = masks.map((mask) => mask.createImageData(COLS, ROWS));

  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLS; column++) {
      const weights = terrainZone((column + 0.5) * CELL, (row + 0.5) * CELL, W, H);
      const alpha = (row * COLS + column) * 4 + 3;
      let accumulated = weights[0];
      for (let zone = 0; zone < pixels.length; zone++) {
        const weight = weights[zone + 1];
        accumulated += weight;
        // Source-over attenuates the existing layers. Normalize against the layers drawn so far.
        pixels[zone].data[alpha] = Math.round(255 * weight / accumulated);
      }
    }
  }

  masks.forEach((mask, zone) => mask.putImageData(pixels[zone], 0, 0));
  return masks;
}

export function hedgeOffset(row, column) {
  const variation = cellHash(row, column);
  return {
    // A quadratic curve reaches half the control point depth (3 to 4.6 px).
    depth: 6 + (variation & 255) / 255 * 3.2,
    shift: (((variation >>> 8) & 255) / 255 - 0.5) * 5,
  };
}

function traceBlockedGround(context, sim, isWalkable) {
  const { ROWS, COLS, CELL } = sim;
  const radius = CELL / 2;
  const normals = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  context.beginPath();
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLS; column++) {
      const x = column * CELL;
      const y = row * CELL;
      const open = normals.map(([dx, dy]) => isWalkable(row + dy, column + dx));
      if (isWalkable(row, column)) {
        if (open.filter(Boolean).length > 2) continue;
        // Round the inside of a bend between two blocked neighbors.
        for (const [side, [dx, dy]] of normals.entries()) {
          const next = (side + 1) % 4;
          if (open[side] || open[next]) continue;
          const [tx, ty] = normals[next];
          if (isWalkable(row + dy + ty, column + dx + tx)) continue;
          const cornerX = x + radius * (1 + dx + tx);
          const cornerY = y + radius * (1 + dy + ty);
          context.moveTo(cornerX, cornerY);
          context.lineTo(cornerX - radius * dx, cornerY - radius * dy);
          context.arcTo(cornerX, cornerY, cornerX - radius * tx, cornerY - radius * ty, radius);
          context.closePath();
        }
        continue;
      }

      const radii = open.map((side, index) => side && open[(index + 3) % 4] ? radius : 0);
      context.roundRect(x, y, CELL, CELL, radii);
      if (!open.some(Boolean)) continue;
      const rotated = isRotatedHalf(row, column, ROWS, COLS);
      const { depth, shift } = rotated
        ? hedgeOffset(ROWS - 1 - row, COLS - 1 - column)
        : hedgeOffset(row, column);
      for (const [side, [dx, dy]] of normals.entries()) {
        const next = (side + 1) % 4;
        if (!open[side] || radii[side] || radii[next]) continue;
        const [tx, ty] = normals[next];
        const midX = x + radius * (1 + dx);
        const midY = y + radius * (1 + dy);
        context.moveTo(midX - radius * tx, midY - radius * ty);
        context.quadraticCurveTo(
          midX + depth * dx + shift * tx, midY + depth * dy + shift * ty,
          midX + radius * tx, midY + radius * ty,
        );
        context.closePath();
      }
    }
  }
}

function raster(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

function featheredTile(image, turns) {
  const context = raster(TILE_SIZE, TILE_SIZE);
  context.save();
  context.translate(TILE_SIZE / 2, TILE_SIZE / 2);
  context.rotate(turns * Math.PI / 2);
  context.drawImage(image, -TILE_SIZE / 2, -TILE_SIZE / 2, TILE_SIZE, TILE_SIZE);
  context.restore();

  // Complementary ramps add to one where adjacent rotated tiles overlap.
  const overlap = (TILE_SIZE - TILE_STEP) / TILE_SIZE;
  context.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[TILE_SIZE, 0], [0, TILE_SIZE]]) {
    const mask = context.createLinearGradient(0, 0, x, y);
    mask.addColorStop(0, 'transparent');
    mask.addColorStop(overlap, 'black');
    mask.addColorStop(1 - overlap, 'black');
    mask.addColorStop(1, 'transparent');
    context.fillStyle = mask;
    context.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  }
  return context.canvas;
}

function paintTiles(context, image) {
  const { width, height } = context.canvas;
  const columns = Math.ceil(width / TILE_STEP) + 2;
  const rows = Math.ceil(height / TILE_STEP) + 2;
  const left = (width - (columns - 1) * TILE_STEP - TILE_SIZE) / 2;
  const top = (height - (rows - 1) * TILE_STEP - TILE_SIZE) / 2;
  const tiles = [0, 1, 2, 3].map((turns) => featheredTile(image, turns));

  context.save();
  context.globalCompositeOperation = 'lighter';
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const turns = groundRotation(row, column, rows, columns);
      context.drawImage(tiles[turns], left + column * TILE_STEP, top + row * TILE_STEP);
    }
  }
  context.restore();
}

function paintPavingMask(context, sim) {
  // The shared map data supplies the base centers and the narrow connectors.
  context.fillStyle = 'black';
  context.strokeStyle = 'black';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.filter = 'blur(14px)';
  const mainLane = sim.lanes[0].points;
  const baseApproaches = [mainLane.slice(0, 2), mainLane.slice(-2)];
  for (const [[x, y], [endX, endY]] of baseApproaches) {
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(endX, endY);
    context.lineWidth = 104;
    context.stroke();
  }
  for (const [index, [x, y]] of [mainLane[0], mainLane.at(-1)].entries()) {
    const direction = index === 0 ? 1 : -1;
    context.beginPath();
    for (let vertex = 0; vertex < 24; vertex++) {
      const angle = vertex * Math.PI / 12;
      const radius = 1 + 0.09 * Math.cos(5 * angle) + 0.06 * Math.sin(7 * angle);
      context.lineTo(
        x + direction * 200 * radius * Math.cos(angle),
        y + direction * 145 * radius * Math.sin(angle),
      );
    }
    context.closePath();
    context.fill();
  }
  for (const passage of sim.passages) {
    context.beginPath();
    const [[x, y], ...points] = passage.points;
    context.moveTo(x, y);
    for (const [nextX, nextY] of points) {
      context.lineTo(nextX, nextY);
    }
    context.lineWidth = passage.width * 0.72;
    context.stroke();
  }
  context.filter = 'none';
}

function drawObstacle(context, variants, assets, sim, row, column, x, y, width) {
  const variant = obstacleVariant(row, column, sim.ROWS, sim.COLS, variants.length);
  const image = assets[variants[variant]];
  const spriteHeight = width * image.naturalHeight / image.naturalWidth;
  context.drawImage(image, x - width / 2, y - spriteHeight / 2, width, spriteHeight);
}

export function paintObstacles(context, earth, assets, sim) {
  const { ROWS, COLS, CELL, walk } = sim;
  const isWalkable = (row, column) =>
    row >= 0 && row < ROWS && column >= 0 && column < COLS && walk[row * COLS + column] === 1;

  context.save();
  traceBlockedGround(context, sim, isWalkable);
  context.clip();
  if (earth) {
    context.drawImage(earth, 0, 0);
    context.fillStyle = 'rgba(0, 0, 0, 0.36)';
    context.fillRect(0, 0, sim.W, sim.H);
  }

  const sides = [[-1, 0], [0, -1], [0, 1], [1, 0]];
  const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ponds = [];
  const sprites = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLS; column++) {
      if (isWalkable(row, column)) continue;
      const x = (column + 0.5) * CELL;
      const y = (row + 0.5) * CELL;
      const openSides = sides.filter(([dy, dx]) => isWalkable(row + dy, column + dx)).length;
      const openCorners = corners.filter(([dy, dx]) => isWalkable(row + dy, column + dx)).length;
      const openings = openSides + openCorners;
      if (openings >= 7 || (openSides === 4 && openCorners >= 2)) {
        ponds.push({ row, column, x, y });
        continue;
      }

      const rotated = isRotatedHalf(row, column, ROWS, COLS);
      const anchorRow = rotated ? ROWS - 1 - row : row;
      const anchorColumn = rotated ? COLS - 1 - column : column;
      const hash = symmetricHash(row, column, ROWS, COLS);
      const borderDistance = Math.min(x, y, sim.W - x, sim.H - y);
      const variants = borderDistance < 100 + (hash % 90) ? ROCKS : HEDGES;
      // Fill gaps underneath the larger, irregularly spaced sprites.
      drawObstacle(context, variants, assets, sim, row, column, x, y, CELL * 2);
      if (openings === 0 && (anchorRow % 3 !== 1 || anchorColumn % 3 !== 1)) continue;
      if (openings > 0 && openings < 5 && hash % 5 >= 2) continue;

      const width = openings >= 5 ? 48 : 76 + (hash % 30);
      const direction = rotated ? -1 : 1;
      const shiftX = direction * (((hash >>> 8) % 23) - 11);
      const shiftY = direction * (((hash >>> 16) % 23) - 11);
      sprites.push({ variants, row, column, x: x + shiftX, y: y + shiftY, width });
    }
  }
  for (const { variants, row, column, x, y, width } of sprites) {
    drawObstacle(context, variants, assets, sim, row, column, x, y, width);
  }
  for (const { row, column, x, y } of ponds) {
    drawObstacle(context, PONDS, assets, sim, row, column, x, y, CELL + 14);
  }

  context.restore();
  paintGroves(context, sim);
}

// Low grass marks concealment without suggesting an impassable hedge.
function paintGroves(context, sim) {
  context.save();
  for (const { x, y, rx, ry } of sim.groves) {
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.fillStyle = 'rgba(128, 144, 53, 0.28)';
    context.fill();
    context.strokeStyle = 'rgba(221, 190, 93, 0.65)';
    context.lineWidth = 1;
    context.setLineDash([5, 5]);
    context.stroke();
    context.setLineDash([]);
    for (let i = 0; i < 90; i++) {
      const hash = cellHash(i, 0);
      const angle = i * 2.4 + (hash & 15) / 100;
      const radius = Math.sqrt(i / 105);
      const baseX = x + Math.cos(angle) * radius * rx;
      const baseY = y + Math.sin(angle) * radius * ry + 3;
      const height = 5 + (hash >>> 8) % 8;
      context.beginPath();
      context.moveTo(baseX - 2, baseY);
      context.quadraticCurveTo(baseX - 3, baseY - 5, baseX - 7, baseY - 6);
      context.lineTo(baseX - 1, baseY - 3);
      context.lineTo(baseX + (hash % 7) - 3, baseY - height);
      context.lineTo(baseX + 1, baseY - 3);
      context.lineTo(baseX + 6, baseY - height * 0.7);
      context.lineTo(baseX + 2, baseY);
      context.fillStyle = ['#c2ae50', '#868935', '#68762f'][hash % 3];
      context.fill();
    }
  }
  context.restore();
}

function paintAccessories(context, assets, accessories) {
  for (const { x, y, size, sprite } of accessories) {
    const image = assets[sprite];
    const scale = size / Math.max(image.naturalWidth, image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(image, x - width / 2, y - height / 2, width, height);
  }
}

export function createSkirmishTerrain(assets, sim, accessories) {
  const { W, H } = sim;
  const ground = raster(W, H);
  const earth = raster(W, H);
  const layer = raster(W, H);
  const pavingMask = raster(W / 2, H / 2);
  pavingMask.scale(0.5, 0.5);
  paintPavingMask(pavingMask, sim);
  paintTiles(earth, assets['sol-terre']);
  ground.drawImage(earth.canvas, 0, 0);
  const zoneMasks = createZoneMasks(sim);
  const overlays = GROUND_ZONES.map(({ texture }, zone) => [texture, zoneMasks[zone]]);
  overlays.push(['sol-paves', pavingMask]);
  for (const [texture, mask] of overlays) {
    layer.clearRect(0, 0, W, H);
    paintTiles(layer, assets[texture]);
    layer.globalCompositeOperation = 'destination-in';
    layer.drawImage(mask.canvas, 0, 0, W, H);
    layer.globalCompositeOperation = 'source-over';
    ground.drawImage(layer.canvas, 0, 0);
  }

  // Apply all ground masks before restoring the neutral obstacle bed and drawing the sprites.
  paintObstacles(ground, earth.canvas, assets, sim);
  paintAccessories(ground, assets, accessories);
  for (const scratch of [earth, layer, pavingMask, ...zoneMasks]) {
    scratch.canvas.width = 0;
  }
  return ground.canvas;
}

export async function loadTerrainAssets(accessories) {
  const accessoryTiles = new Set(accessories.map(({ sprite }) => sprite));
  const tiles = [...GROUND, ...HEDGES, ...ROCKS, ...PONDS, ...accessoryTiles].map(async (name) => {
    const image = new Image();
    image.src = new URL(`./assets/tuiles/${name}.png`, import.meta.url).href;
    await image.decode();
    return [name, image];
  });
  return Object.fromEntries(await Promise.all(tiles));
}

// The battlefield and minimap share one raster; collision comes from sim.js.
export async function loadSkirmishTerrain(sim, terrain) {
  const accessories = terrainAccessories(sim, sim.create());
  const assets = await loadTerrainAssets(accessories);
  const canvas = createSkirmishTerrain(assets, sim, accessories);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve));
  canvas.width = 0;
  if (!blob) throw new Error('Impossible de générer la texture du terrain.');
  const url = URL.createObjectURL(blob);
  try {
    terrain.src = url;
    await terrain.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
}
