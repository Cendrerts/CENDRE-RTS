import { CendreSim as Sim } from './sim.js';
import { SPELLS } from './equilibrage.js';

export const poisonColor = '#b2f64d';
export const slowColor = '#91d5ff';
const healColor = '#9ef2b2';
const shieldColor = '#a6e6ff';
const healRate = SPELLS.groupHeal.healing / SPELLS.groupHeal.effectDuration;
const damage = '−' + SPELLS.poison.damagePerSecond;
const fullCircle = Math.PI * 2;
const records = new Map();
let lastCleanup = -Infinity;
const empty = [];
const foreground = [];
let foregroundCount = 0;

export function resetSpellVisuals() {
  records.clear();
  lastCleanup = -Infinity;
  foregroundCount = 0;
  foreground.length = 0;
}

function effect(color, duration) {
  return { color, duration, end: -Infinity, age: 0, remaining: 0, alpha: 0 };
}

function update(visible, effect, end, now) {
  if (end != null) effect.end = end;
  const left = effect.end - now;
  if (now >= effect.end + 0.3 || left > effect.duration + 1e-6) return;
  effect.age = effect.duration - left;
  effect.remaining = Math.max(0, left / effect.duration);
  effect.alpha = Math.min(1, 1 + left / 0.3);
  visible.push(effect);
}

// Une unité morte ou passée dans le brouillard ne repasse plus par drawCook.
function removeExpired(record, id) {
  if (Math.max(record.poison.end, record.slow.end, record.heal.end, record.shield.end) + 0.3 <= lastCleanup) records.delete(id);
}

// Les instantanés remplacent les unités et retirent les dates à expiration.
// Seules les unités affectées ont une mémoire, le tableau est un tampon de lecture.
export function spellVisuals(unit, now) {
  let record = records.get(unit.id);
  if (!record) {
    if (!(unit.poisonUntil + 0.3 > now || unit.slowUntil + 0.3 > now ||
      unit.healUntil + 0.3 > now || unit.shieldUntil + 0.3 > now)) return empty;
    if (now - lastCleanup > 6) {
      lastCleanup = now;
      records.forEach(removeExpired);
    }
    record = {
      visible: [],
      heal: effect(healColor, SPELLS.groupHeal.effectDuration),
      shield: effect(shieldColor, SPELLS.shield.effectDuration),
      poison: effect(poisonColor, SPELLS.poison.effectDuration),
      slow: effect(slowColor, SPELLS.ralentissement.effectDuration),
    };
    records.set(unit.id, record);
  }
  const visible = record.visible;
  visible.length = 0;
  update(visible, record.poison, unit.poisonUntil, now);
  update(visible, record.slow, unit.slowUntil, now);
  const heal = record.heal;
  const newCast = unit.healUntil != null && unit.healUntil !== heal.end;
  update(visible, heal, unit.healUntil, now);
  if (visible.at(-1) === heal) trackHealing(heal, unit, newCast);
  update(visible, record.shield, unit.shieldUntil, now);
  if (!visible.length) records.delete(unit.id);
  return visible;
}

// Les dégâts peuvent masquer le gain net. Plafonner chaque intervalle
// aux PV manquants au relevé précédent, même entre deux instantanés.
function trackHealing(heal, unit, newCast) {
  const age = Math.min(heal.age, heal.duration);
  if (newCast || heal.sample == null) {
    heal.sample = Math.max(0, age);
    heal.total = 0;
    heal.amount = 0;
    heal.originX = unit.x;
    heal.originY = unit.y;
  }
  let missing = heal.missing;
  while (heal.sample < age) {
    const boundary = Math.floor(heal.sample) + 1;
    const next = Math.min(boundary, age);
    const gain = Math.min(missing, (next - heal.sample) * healRate);
    heal.total += gain;
    missing -= gain;
    heal.sample = next;
    if (next === boundary) {
      heal.amount = Math.round(heal.total);
      heal.total = 0;
    }
  }
  heal.missing = Math.max(0, unit.max - unit.hp);
}

function contrastStroke(ctx, color, width) {
  ctx.lineWidth = width + 2;
  ctx.strokeStyle = '#14202a';
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function launch(ctx, effect, unit, units, x, y, scale, range) {
  if (effect.age < 0.18) {
    const poison = effect.color === poisonColor;
    const source = poison ? unit.poisonSource?.id : undefined;
    const readyAt = effect.end - effect.duration + (poison ? SPELLS.poison : SPELLS.ralentissement).cooldown;
    let caster;
    let nearest = range + 10;
    for (let i = 0; i < units.length; i++) {
      const mage = units[i];
      if (mage.type !== 'mage' || mage.team === unit.team) continue;
      if (source != null && mage.id !== source) continue;
      const cooldown = poison ? mage.poisonReadyAt : mage.slowReadyAt;
      if (cooldown != null && Math.abs(cooldown - readyAt) > 0.001) continue;
      const distance = Math.hypot(mage.x - unit.x, mage.y - unit.y);
      if (distance > nearest) continue;
      nearest = distance;
      caster = mage;
    }
    if (!caster) return;
    ctx.beginPath();
    ctx.moveTo((caster.x - x) * scale, (caster.y - y - 24) * scale);
    ctx.lineTo(0, -15 * scale);
    contrastStroke(ctx, effect.color, 4);
  } else {
    const progress = (effect.age - 0.18) / 0.4;
    ctx.globalAlpha = 1 - progress;
    ctx.beginPath();
    ctx.arc(0, 0, 5 + progress * 25, 0, fullCircle);
    contrastStroke(ctx, effect.color, 5);
  }
}

export function drawSpellGround(ctx, effects, unit, x, y, scale, size, now) {
  const record = records.get(unit.id);
  record.unit = unit;
  record.x = x;
  record.y = y;
  record.size = size;
  foreground[foregroundCount++] = record;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / scale, 1 / scale);
  const radius = Math.max(14, size * scale * 0.46);
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i];
    ctx.globalAlpha = effect.alpha;
    if (effect.color === poisonColor) {
      ctx.fillStyle = '#70df27aa';
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.5, 0, 0, fullCircle);
      ctx.fill();
    } else if (effect === record.slow) {
      const dx = effect.x - x;
      const dy = effect.y - y;
      const distance = Math.hypot(dx, dy);
      if (distance > 0 && distance < 40) {
        effect.tailX = dx / distance * 32;
        effect.tailY = dy / distance * 32;
        effect.moved = now;
      }
      effect.x = x;
      effect.y = y;
    }
  }
  ctx.restore();
}

// Au zoom minimal les sprites de la rangée suivante recouvrent les pieds.
export function drawSpellHighlights(ctx, units, scale, state, viewer) {
  for (let i = 0; i < foregroundCount; i++) {
    const record = foreground[i];
    drawHighlights(ctx, record, units, scale, state, viewer);
    record.unit = null;
  }
  foregroundCount = 0;
}

function drawHighlights(ctx, record, units, scale, state, viewer) {
  const { visible: effects, unit, x, y, size } = record;
  const radius = Math.max(14, size * scale * 0.46);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / scale, 1 / scale);
  for (let i = 0; i < effects.length; i++) {
    const effect = effects[i];
    ctx.globalAlpha = effect.alpha;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius + i * 5, radius * 0.55 + i * 4, 0, -Math.PI / 2, fullCircle * effect.remaining - Math.PI / 2);
    contrastStroke(ctx, effect.color, 3);
  }

  const { poison, slow, heal, shield } = record;
  // L’arc fixe accompagne l’anneau. Seul son éclat est animé.
  let slots = 4 - effects.length;
  const width = Math.max(12, size * scale * 0.38);
  if (slots && heal.end + 0.3 > state.time && heal.amount > 0 && heal.age % 1 < 0.7) {
    drawNumber(ctx, heal, '+' + heal.amount, -width, size * scale);
    slots--;
  }
  if (slots && poison.end + 0.3 > state.time && poison.age >= 1 && poison.age % 1 < 0.7) {
    drawNumber(ctx, poison, damage, width, size * scale);
    slots--;
  }
  if (shield.end + 0.3 > state.time) {
    const side = unit.team === 0 ? 1 : -1;
    ctx.save();
    ctx.scale(side, 1);
    ctx.globalAlpha = shield.alpha;
    ctx.beginPath();
    ctx.arc(0, -radius, radius * 1.18, -1.05, 1.05);
    contrastStroke(ctx, shieldColor, 4.5);
    if (slots && shield.age < 0.2) {
      slots--;
      ctx.globalAlpha *= 1 - shield.age / 0.2;
      ctx.fillStyle = shieldColor;
      ctx.fillRect(radius - 7, -radius - 2, 20, 4);
      ctx.fillRect(radius + 1, -radius - 10, 4, 20);
    }
    ctx.restore();
  }
  for (let i = 0; slots && i < effects.length; i++) {
    const effect = effects[i];
    ctx.globalAlpha = effect.alpha;
    if (effect === heal && heal.age < 0.4 && unit.type === SPELLS.groupHeal.unit) {
      const readyAt = heal.end - heal.duration + SPELLS.groupHeal.cooldown;
      // Seul le joueur adverse reçoit le soin sans le délai de recharge.
      const enemyView = viewer != null && viewer !== unit.team;
      if (!enemyView && !(Math.abs(unit.groupHealReadyAt - readyAt) < 0.001)) continue;
      const progress = Math.max(0, heal.age / 0.4);
      ctx.globalAlpha = Math.min(1, (1 - progress) * 4);
      ctx.beginPath();
      ctx.arc((heal.originX - x) * scale, (heal.originY - y) * scale, SPELLS.groupHeal.radius * scale * progress, 0, fullCircle);
      contrastStroke(ctx, healColor, 4);
      slots--;
    } else if ((effect === poison || effect === slow) && effect.age < 0.58) {
      const range = Sim.stats('mage', 1 - unit.team, state).range;
      launch(ctx, effect, unit, units, x, y, scale, range);
      slots--;
    } else if (effect === slow && state.time - slow.moved < 0.25) {
      ctx.globalAlpha *= 1 - (state.time - slow.moved) * 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(slow.tailX, slow.tailY);
      contrastStroke(ctx, slowColor, 5);
      slots--;
    }
  }
  if (effects[0] === poison) {
    ctx.globalAlpha = poison.alpha;
    ctx.fillStyle = poisonColor;
    ctx.strokeStyle = '#162c19';
    ctx.lineWidth = 1.5;
    const bubbles = slots;
    for (let i = 0; i < bubbles; i++) {
      const phase = (poison.age + i / 3 + unit.id * 0.17) % 1;
      ctx.beginPath();
      ctx.arc((i % 2 ? -width : width) + Math.sin(phase * 6) * 3, -phase * size * scale, 3 - phase, 0, fullCircle);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawNumber(ctx, effect, label, offset, height) {
  const fraction = effect.age % 1;
  ctx.globalAlpha = effect.alpha * (1 - fraction / 0.7);
  ctx.font = 'bold 14px sans-serif';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#162c19';
  ctx.fillStyle = effect.color;
  const top = -height - 8 - fraction * 18;
  ctx.strokeText(label, offset, top);
  ctx.fillText(label, offset, top);
}
