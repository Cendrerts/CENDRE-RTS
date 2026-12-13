// Coordinates use world units; scale converts them to CSS screen pixels.
export const TEAM_COLORS = ['#74b9ff', '#ff5353'];
export const HEALTH_BAR_TOP_OFFSET = 8;

export function healthBarBounds(x, headY, scale, width = 24, height = 4) {
  return {
    x: x - width / 2 / scale,
    y: headY - (HEALTH_BAR_TOP_OFFSET + height - 4) / scale,
    width: width / scale,
    height: height / scale,
  };
}

export function drawHealthBar(ctx, unit, x, headY, scale, selected, width = 24, height = 4) {
  if (unit.hp >= unit.max && !selected) return;
  const bounds = healthBarBounds(x, headY, scale, width, height);
  const fraction = Math.max(0, Math.min(1, unit.hp / unit.max));
  ctx.save();
  ctx.fillStyle = '#091215';
  ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  ctx.fillStyle = TEAM_COLORS[unit.team] ?? '#ff5353';
  ctx.fillRect(bounds.x, bounds.y, bounds.width * fraction, bounds.height);
  ctx.restore();
}

export function unitFeet(x, y, size, faction) {
  // Feet in the SVG viewBoxes: cooks 69/72, rats 73/80.
  const footRatio = faction === 1 ? 73 / 80 : 69 / 72;
  return { x, y: y - size + 5 + size * 1.125 * footRatio };
}

export function drawTeamMarker(ctx, feet, scale, team) {
  ctx.beginPath();
  ctx.ellipse(feet.x, feet.y, 6 / scale, 3 / scale, 0, 0, Math.PI * 2);
  ctx.lineWidth = 2 / scale;
  ctx.strokeStyle = '#091215';
  ctx.stroke();
  ctx.fillStyle = TEAM_COLORS[team];
  ctx.fill();
}

export function selectionRing(ctx, feet, size, scale, team, dimmed = false) {
  ctx.save();
  if (dimmed) {
    ctx.globalAlpha *= 0.45;
    ctx.setLineDash([4 / scale, 3 / scale]);
  }
  ctx.strokeStyle = TEAM_COLORS[team];
  ctx.lineWidth = 2 / scale;
  ctx.beginPath();
  ctx.ellipse(feet.x, feet.y, size * 0.36, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawCargoRuby(ctx, x, headY, scale, unit) {
  if (unit.type !== 'commis' || !(unit.cargo > 0)) return;
  const radius = 4 / scale;
  const y = headY - 16 / scale;
  ctx.save();
  ctx.fillStyle = '#f12d61';
  ctx.strokeStyle = '#ffc1d2';
  ctx.lineWidth = 1 / scale;
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - radius, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export const MINE_SPRITE_URL = new URL('./assets/tuiles/gisement-rubis.png', import.meta.url).href;

export function drawMineSprite(ctx, cache, image, shadow, mine, pixelScale) {
  if (!image?.complete || !image.naturalWidth) return false;
  // Match the original crystal cluster: 26 world units drawn at size 2.
  const width = 52 * (mine.boost ? 1.3 : 1);
  const height = width * image.naturalHeight / image.naturalWidth;
  const type = mine.boost ? 'mine:rich' : 'mine';
  const filter = mine.remaining <= 0 ? 'brightness(0.55)' : 'none';
  const sprite = cache.sprite(image, type, -1, pixelScale, width, height, undefined, filter);
  ctx.drawImage(shadow, mine.x - width * 0.65, mine.y - width * 0.2, width * 1.3, width * 0.4);
  ctx.drawImage(sprite, mine.x - width / 2, mine.y - height, width, height);
  return true;
}

export function drawMine(ctx, mine, scale, time = 0, cache, image, shadow, pixelScale) {
  const size = mine.boost ? 2.8 : 2;
  ctx.save();
  if (mine.boost) {
    ctx.fillStyle = `rgba(241,45,97,${0.12 + 0.04 * Math.sin(time * 2)})`;
    ctx.beginPath();
    ctx.ellipse(mine.x, mine.y - 4 * size, 16 * size, 12 * size, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const painted = drawMineSprite(ctx, cache, image, shadow, mine, pixelScale);
  ctx.strokeStyle = TEAM_COLORS[mine.owner] ?? '#969ca5';
  ctx.lineWidth = 1.5 / scale;
  ctx.beginPath();
  ctx.ellipse(mine.x, mine.y + 2 * size, 11 * size, 4 * size, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (painted) {
    ctx.restore();
    return;
  }
  // Keep the original crystals while the painted sprite is loading.
  const crystals = [
    { x: -4, y: 0, width: 2.5, height: 9 },
    { x: 4, y: 0, width: 2.5, height: 11 },
    { x: 0, y: 2, width: 4, height: 17 },
  ];
  ctx.lineWidth = 1 / scale;
  ctx.strokeStyle = '#ffc1d2';
  for (const crystal of crystals) {
    const x = mine.x + crystal.x * size;
    const y = mine.y + crystal.y * size;
    const width = crystal.width * size;
    const height = crystal.height * size;
    ctx.fillStyle = '#f12d61';
    ctx.beginPath();
    ctx.moveTo(x, y - height);
    ctx.lineTo(x + width, y - height * 0.65);
    ctx.lineTo(x + width * 0.6, y);
    ctx.lineTo(x - width * 0.6, y);
    ctx.lineTo(x - width, y - height * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawMineWorkerCount(ctx, mine, scale, count, limit) {
  ctx.save();
  ctx.font = `bold ${12 / scale}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4 / scale;
  ctx.strokeStyle = '#17150e';
  ctx.fillStyle = count >= limit ? '#ffad56' : '#a8ee93';
  const label = `${count}/${limit}`;
  const labelY = mine.y - (mine.boost ? 55 : 42) - 3 / scale;
  ctx.strokeText(label, mine.x, labelY);
  ctx.fillText(label, mine.x, labelY);
  ctx.restore();
}
