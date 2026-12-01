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

export function hedgeOffset(row, column) {
  const variation = cellHash(row, column);
  return {
    // Cubic control points yield an outward bulge of at most 8 world pixels.
    depth: 6 + (variation & 255) / 255 * 3.2,
    shift: (((variation >>> 8) & 255) / 255 - 0.5) * 5,
  };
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

function traceBlockedGround(context, sim, isWalkable) {
  const size = sim.CELL;
  const corners = [[0, 0], [size, 0], [size, size], [0, size]];
  const normals = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  context.beginPath();
  for (let row = 0; row < sim.ROWS; row++) {
    for (let column = 0; column < sim.COLS; column++) {
      if (isWalkable(row, column)) continue;
      const x = column * size;
      const y = row * size;
      const exposed = normals.map(([dx, dy]) => isWalkable(row + dy, column + dx));
      if (!exposed.some(Boolean)) {
        context.rect(x, y, size, size);
        continue;
      }

      const rotated = isRotatedHalf(row, column, sim.ROWS, sim.COLS);
      const { depth, shift } = rotated
        ? hedgeOffset(sim.ROWS - 1 - row, sim.COLS - 1 - column)
        : hedgeOffset(row, column);
      for (let side = 0; side < corners.length; side++) {
        const previous = (side + 3) % 4;
        const next = (side + 1) % 4;
        const [cornerX, cornerY] = corners[side];
        const [endX, endY] = corners[next];
        const [normalX, normalY] = normals[side];
        const [tangentX, tangentY] = normals[next];
        const roundStart = exposed[side] && exposed[previous] ? 7 : 0;
        const roundEnd = exposed[side] && exposed[next] ? 7 : 0;
        // Neighboring exposed edges share the same outward endpoint at the grid seam.
        const startOverhang = exposed[side] && !exposed[previous] &&
          isWalkable(row + normalY - tangentY, column + normalX - tangentX) ? 4 : 0;
        const endOverhang = exposed[side] && !exposed[next] &&
          isWalkable(row + normalY + tangentY, column + normalX + tangentX) ? 4 : 0;
        const startX = x + cornerX + tangentX * roundStart + normalX * startOverhang;
        const startY = y + cornerY + tangentY * roundStart + normalY * startOverhang;
        const finishX = x + endX - tangentX * roundEnd + normalX * endOverhang;
        const finishY = y + endY - tangentY * roundEnd + normalY * endOverhang;

        if (side === 0) {
          context.moveTo(startX, startY);
        } else if (roundStart) {
          context.quadraticCurveTo(x + cornerX, y + cornerY, startX, startY);
        } else {
          context.lineTo(startX, startY);
        }
        if (exposed[side]) {
          context.bezierCurveTo(
            x + cornerX + tangentX * (size * 0.27 + shift) + normalX * depth,
            y + cornerY + tangentY * (size * 0.27 + shift) + normalY * depth,
            x + endX - tangentX * (size * 0.27 - shift) + normalX * depth,
            y + endY - tangentY * (size * 0.27 - shift) + normalY * depth,
            finishX, finishY,
          );
        } else {
          context.lineTo(finishX, finishY);
        }
        if (side === 3 && roundEnd) {
          context.quadraticCurveTo(x, y, x + roundEnd, y);
        }
      }
      context.closePath();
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

function drawObstacle(context, variants, assets, sim, row, column, x, y, width, height = null) {
  const variant = obstacleVariant(row, column, sim.ROWS, sim.COLS, variants.length);
  const image = assets[variants[variant]];
  const spriteHeight = height ?? width * image.naturalHeight / image.naturalWidth;
  context.drawImage(image, x - width / 2, y - spriteHeight / 2, width, spriteHeight);
}

function paintObstacles(context, earth, assets, sim) {
  const { ROWS, COLS, CELL, walk } = sim;
  const isWalkable = (row, column) =>
    row >= 0 && row < ROWS && column >= 0 && column < COLS && walk[row * COLS + column] === 1;

  context.save();
  traceBlockedGround(context, sim, isWalkable);
  context.clip();
  context.drawImage(earth, 0, 0);
  context.fillStyle = 'rgba(0, 0, 0, 0.36)';
  context.fillRect(0, 0, sim.W, sim.H);

  const sides = [[-1, 0], [0, -1], [0, 1], [1, 0]];
  const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const ponds = [];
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
      if (openings === 0 && (anchorRow % 3 !== 1 || anchorColumn % 3 !== 1)) continue;
      if (openings > 0 && openings < 5 && hash % 5 >= 2) continue;

      const borderDistance = Math.min(x, y, sim.W - x, sim.H - y);
      const variants = borderDistance < 100 + (hash % 90) ? ROCKS : HEDGES;
      const width = openings >= 5 ? 48 : 76 + (hash % 30);
      const direction = rotated ? -1 : 1;
      const shiftX = direction * (((hash >>> 8) % 23) - 11);
      const shiftY = direction * (((hash >>> 16) % 23) - 11);
      drawObstacle(context, variants, assets, sim, row, column, x + shiftX, y + shiftY, width);
    }
  }
  context.restore();

  for (const { row, column, x, y } of ponds) {
    drawObstacle(context, PONDS, assets, sim, row, column, x, y, CELL + 14);
  }

  // Concealing groves are painted over walkable ground.
  for (const { x, y, rx, ry } of sim.groves) {
    for (const offset of [-0.48, 0, 0.48]) {
      const spriteX = x + rx * offset;
      const row = x < sim.W / 2 ? Math.floor(y / CELL) : ROWS - 1 - Math.floor((sim.H - y) / CELL);
      const column = Math.floor(spriteX / CELL);
      drawObstacle(context, HEDGES, assets, sim, row, column, spriteX, y, rx * 1.05, ry * 1.35);
    }
  }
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

function createSkirmishTerrain(assets, sim, accessories) {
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

// The battlefield and minimap share one raster; collision comes from sim.js.
export async function loadSkirmishTerrain(sim, terrain) {
  const accessories = terrainAccessories(sim, sim.create());
  const accessoryTiles = new Set(accessories.map(({ sprite }) => sprite));
  const tiles = [...GROUND, ...HEDGES, ...ROCKS, ...PONDS, ...accessoryTiles].map(async (name) => {
    const image = new Image();
    image.src = new URL(`./assets/tuiles/${name}.png`, import.meta.url).href;
    await image.decode();
    return [name, image];
  });
  const entries = await Promise.all(tiles);
  const canvas = createSkirmishTerrain(Object.fromEntries(entries), sim, accessories);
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
