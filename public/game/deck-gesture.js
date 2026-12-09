export const DECK_BAND_HEIGHT = 40;

export function deckPointerZone(x, y, bounds, target = 'field') {
  if (target !== 'field' || !bounds) return target;
  if (x >= bounds.left && x < bounds.right && y >= bounds.top - DECK_BAND_HEIGHT && y < bounds.top) {
    return 'band';
  }
  return 'field';
}

export function trackDeckMovement(start, x, y) {
  start.moved ||= Math.hypot(x - start.x, y - start.y) > 12;
}

export function startDeckBand(pointers, pointerId, start, inBand, fieldPointerCount) {
  for (const active of pointers.values()) {
    active.cancelled = true;
  }
  if (!inBand || fieldPointerCount > 0 || pointers.size > 0) return false;
  pointers.set(pointerId, start);
  return true;
}

export function finishDeckGesture(start, x, y, now) {
  if (start.cancelled) return 'none';
  trackDeckMovement(start, x, y);
  if (!start.moved && now - start.time < 400) return 'tap';
  const dx = x - start.x;
  const dy = y - start.y;
  if (now - start.time < 400 && Math.abs(dy) >= 24 && Math.abs(dy) > 1.5 * Math.abs(dx)) {
    return dy < 0 ? 'unfold' : 'fold';
  }
  return 'none';
}

export function createDeckActivity(setFolded) {
  let lastPress = 0;
  function press(now) {
    lastPress = now;
  }
  return {
    press,
    select(hasTarget) {
      if (hasTarget) setFolded(false);
    },
    tick(now, { folded, buildGhost, page, cardOpen, paused, tutorial, pressing }) {
      if (folded || buildGhost || page === 'Construire' || page === 'Plats' || cardOpen || paused || tutorial || pressing) return;
      if (now - lastPress >= 5000) setFolded(true);
    },
  };
}
