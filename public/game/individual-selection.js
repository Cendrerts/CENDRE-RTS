export function byHealthRatio(units) {
  return [...units].sort((first, second) => first.hp / first.max - second.hp / second.max);
}

export function initIndividualSelection(identity, api) {
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'individual-toggle';
  toggle.setAttribute('aria-controls', 'individualSelection');

  const panel = document.createElement('section');
  panel.id = 'individualSelection';
  panel.setAttribute('aria-label', 'Sélection individuelle');
  panel.hidden = true;
  identity.after(panel);

  let units = [];
  let scope;
  let press = null;
  const portraits = new Map();

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) panel.scrollLeft = 0;
    else cancelPress();
  }

  function cancelPress() {
    if (!press) return;
    clearTimeout(press.timer);
    press = null;
  }

  function activate(id, isolate) {
    if (!panel.hidden && units.some((unit) => unit.id === id)) api.update(id, isolate);
  }

  function createPortrait(unit) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.unit = unit.id;
    button.innerHTML = api.portrait(unit.type);
    const health = document.createElement('progress');
    health.setAttribute('aria-label', 'Points de vie');
    button.append(health);
    button.title = api.label(unit) + ' · Toucher pour retirer, maintenir pour isoler';
    button.addEventListener('pointerdown', (event) => {
      if (press || event.button !== 0 || !event.isPrimary) return;
      button.setPointerCapture(event.pointerId);
      const timer = setTimeout(() => {
        cancelPress();
        activate(unit.id, true);
      }, 450);
      press = { id: event.pointerId, x: event.clientX, y: event.clientY, timer };
    });
    button.addEventListener('pointermove', (event) => {
      if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 9) {
        cancelPress();
      }
    });
    button.addEventListener('pointerup', (event) => {
      if (press?.id !== event.pointerId) return;
      cancelPress();
      activate(unit.id, false);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => {
        if (press?.id === event.pointerId) cancelPress();
      });
    }
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && !event.pointerType) activate(unit.id, false);
    });
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    return { button, health };
  }

  toggle.onclick = () => {
    setOpen(panel.hidden);
    refresh(units, scope);
  };

  function refresh(nextUnits, nextScope) {
    const scopeChanged = scope !== nextScope;
    if (scopeChanged) {
      cancelPress();
      // Keep the strip open while reducing an existing selection.
      const previousIds = new Set(units.map(({ id }) => id));
      if (!nextUnits.length || nextUnits.some(({ id }) => !previousIds.has(id))) setOpen(false);
      scope = nextScope;
    }
    units = nextUnits;
    if (units.length < 2) {
      setOpen(false);
      toggle.remove();
      portraits.clear();
      panel.replaceChildren();
      return;
    }
    toggle.setAttribute('aria-label', `${units.length} unités sélectionnées`);
    if (!identity.contains(toggle)) identity.append(toggle);
    if (panel.hidden) return;

    const sorted = byHealthRatio(units);
    for (const unit of sorted) {
      if (!portraits.has(unit.id)) portraits.set(unit.id, createPortrait(unit));
      const { button, health } = portraits.get(unit.id);
      health.max = unit.max;
      health.value = unit.hp;
      button.setAttribute('aria-label', `${api.label(unit)}, ${Math.ceil(unit.hp)}/${unit.max} PV`);
    }
    if (press) return;

    const currentIds = new Set(sorted.map(({ id }) => id));
    for (const [id, portrait] of portraits) {
      if (currentIds.has(id)) continue;
      portrait.button.remove();
      portraits.delete(id);
    }
    sorted.forEach(({ id }, index) => {
      const { button } = portraits.get(id);
      const current = panel.children[index];
      if (current !== button) panel.insertBefore(button, current || null);
    });
  }

  setOpen(false);
  return { refresh };
}
