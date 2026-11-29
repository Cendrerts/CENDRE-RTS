const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function minimapToWorld(x, y, width, height, worldWidth, worldHeight) {
  return {
    x: clamp(x / width, 0, 1) * worldWidth,
    y: clamp(y / height, 0, 1) * worldHeight,
  };
}

export function clampCamera(x, y, width, height, scale, worldWidth, worldHeight) {
  const marginX = width / scale / 4;
  const marginY = height / scale / 4;
  return {
    x: clamp(x, marginX, worldWidth - marginX),
    y: clamp(y, marginY, worldHeight - marginY),
  };
}

export function attackDirection(point, camera, width, height, scale, inset = 24) {
  const dx = (point.x - camera.x) * scale;
  const dy = (point.y - camera.y) * scale;
  if (Math.abs(dx) <= width / 2 && Math.abs(dy) <= height / 2) return null;
  const ratio = Math.min((width / 2 - inset) / Math.abs(dx), (height / 2 - inset) / Math.abs(dy));
  return { x: width / 2 + dx * ratio, y: height / 2 + dy * ratio, angle: Math.atan2(dy, dx) };
}

// Fixed world zones keep the cooldown independent of camera movement and zoom.
export function groupAttackAlerts(alerts, point, time, zoneSize = 240) {
  const recent = alerts.filter((alert) => time - alert.time < 5);
  const zone = `${Math.floor(point.x / zoneSize)},${Math.floor(point.y / zoneSize)}`;
  if (recent.some((alert) => alert.zone === zone)) return recent;
  return [...recent, { x: point.x, y: point.y, time, zone }];
}

export function latestTeamAttack(events, team, time, previous = null) {
  let latest = previous?.team === team && previous.time <= time ? previous : null;
  for (const event of events ?? []) {
    if (event.team === team && event.time <= time && (!latest || event.time >= latest.time)) {
      latest = event;
    }
  }
  const age = latest ? time - latest.time : Infinity;
  return age >= 0 && age < 30 ? latest : null;
}

export function groupCenter(units) {
  return {
    x: units.reduce((sum, unit) => sum + unit.x, 0) / units.length,
    y: units.reduce((sum, unit) => sum + unit.y, 0) / units.length,
  };
}

export function initCameraShortcuts({ enabled, bases, attack, center }) {
  const root = document.createElement('div');
  root.id = 'cameraShortcuts';
  root.hidden = true;
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Raccourcis de caméra');

  const attackButton = document.createElement('button');
  attackButton.type = 'button';
  attackButton.id = 'lastAttack';
  attackButton.textContent = 'Dernière attaque';
  attackButton.disabled = true;
  attackButton.addEventListener('click', () => {
    const point = attack();
    if (enabled() && point) center(point);
  });
  root.append(attackButton);
  document.body.append(root);
  const baseButtons = new Map();

  return function refresh() {
    root.hidden = !enabled();
    if (root.hidden) return;
    attackButton.disabled = !attack();
    const sites = bases();
    for (const [id, button] of baseButtons) {
      if (sites.some((site) => site.id === id)) continue;
      button.remove();
      baseButtons.delete(id);
    }
    for (const site of sites) {
      let button = baseButtons.get(site.id);
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.textContent = site.base ? 'Tour' : `Ext. ${site.mine - 1}`;
        button.addEventListener('click', () => {
          const point = bases().find((base) => base.id === site.id);
          if (enabled() && point) center(point);
        });
        root.append(button);
        baseButtons.set(site.id, button);
      }
      const label = `Centrer sur ${site.name}`;
      if (button.title !== label) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
    }
  };
}
