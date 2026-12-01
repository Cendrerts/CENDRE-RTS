import { TEAM_COLORS } from './unit-overlays.js';

const RADIUS = 150;
const SPRITE_WIDTH = 58;
const SPRITE_HEIGHT = SPRITE_WIDTH * 181 / 124;
const FOOT = 10;
const GLOW_SIZE = 120;

export function braisesDisplayState(foyer) {
  if (!foyer.lit) return 'off';
  if (foyer.holder === 0 || foyer.holder === 1) return 'held';
  return 'lit';
}

export function createBraisesRenderer(shadow) {
  const sprite = new Image();
  const dimmed = document.createElement('canvas');
  let spriteReady = false;
  sprite.addEventListener('load', () => {
    dimmed.width = sprite.naturalWidth;
    dimmed.height = sprite.naturalHeight;
    const context = dimmed.getContext('2d');
    context.filter = 'grayscale(0.85)';
    context.drawImage(sprite, 0, 0);
    context.filter = 'none';
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = 'rgba(12, 10, 9, 0.56)';
    context.fillRect(0, 0, dimmed.width, dimmed.height);
    spriteReady = true;
  }, { once: true });
  sprite.src = new URL('./assets/tuiles/brasero.png', import.meta.url).href;

  const glow = document.createElement('canvas');
  glow.width = GLOW_SIZE;
  glow.height = GLOW_SIZE;
  const context = glow.getContext('2d');
  const center = GLOW_SIZE / 2;
  const gradient = context.createRadialGradient(center, center, 0, center, center, center);
  gradient.addColorStop(0, '#ffad46');
  gradient.addColorStop(0.45, '#ff8a1f70');
  gradient.addColorStop(1, '#ff681000');
  context.fillStyle = gradient;
  context.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);

  return function drawBraises(ctx, foyer, scale, now) {
    const display = braisesDisplayState(foyer);
    const { x, y } = foyer;
    ctx.save();
    if (display !== 'off') {
      ctx.beginPath();
      ctx.arc(x, y, RADIUS, 0, Math.PI * 2);
      ctx.strokeStyle = display === 'held' ? TEAM_COLORS[foyer.holder] : '#ffb347b3';
      ctx.lineWidth = (display === 'held' ? 4 : 1.5) / scale;
      ctx.stroke();

      ctx.globalAlpha = 0.46 + 0.14 * Math.sin(now * 0.002);
      ctx.drawImage(glow, x - center, y - center - SPRITE_HEIGHT * 0.48);
      ctx.globalAlpha = 1;
    }
    if (spriteReady) {
      ctx.drawImage(shadow, x - SPRITE_WIDTH * 0.56, y - FOOT * 1.2, SPRITE_WIDTH * 1.3, FOOT * 3.3);
      const image = display === 'off' ? dimmed : sprite;
      ctx.drawImage(image, x - SPRITE_WIDTH / 2, y + FOOT - SPRITE_HEIGHT, SPRITE_WIDTH, SPRITE_HEIGHT);
    }
    ctx.restore();
  };
}
