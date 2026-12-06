export const LIZARD_SPRITE_WIDTH = 54;

export function monsterSpriteSize(width, imageWidth, imageHeight) {
  return { width, height: width * imageHeight / imageWidth };
}

export function monsterSpriteFacing(previous, velocityX, targetOffsetX = 0) {
  const directionX = velocityX || targetOffsetX;
  return Math.sign(directionX) || previous;
}
