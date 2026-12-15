import { CendreSim as Sim } from './sim.js';
import { SPELLS } from './equilibrage.js';

export const poisonColor = '#b2f64d';
export const slowColor = '#91d5ff';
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
  if (Math.max(record.poison.end, record.slow.end) + 0.3 <= lastCleanup) records.delete(id);
}

// Les instantanés remplacent les unités et retirent les dates à expiration.
// Seules les unités affectées ont une mémoire, le tableau est un tampon de lecture.
export function spellVisuals(unit, now) {
  let record = records.get(unit.id);
  if (!record) {
    if (!(unit.poisonUntil + 0.3 > now || unit.slowUntil + 0.3 > now)) return empty;
    if (now - lastCleanup > 6) {
      lastCleanup = now;
      records.forEach(removeExpired);
    }
    record = {
      visible: [],
      poison: effect(poisonColor, SPELLS.poison.effectDuration),
      slow: effect(slowColor, SPELLS.ralentissement.effectDuration),
    };
    records.set(unit.id, record);
  }
  const visible = record.visible;
  visible.length = 0;
  update(visible, record.poison, unit.poisonUntil, now);
  update(visible, record.slow, unit.slowUntil, now);
  if (!visible.length) records.delete(unit.id);
  return visible;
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
    } else {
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
      if (now - effect.moved < 0.25 && (effects.length === 1 || effect.age >= 0.58)) {
        ctx.globalAlpha *= 1 - (now - effect.moved) * 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(effect.tailX, effect.tailY);
        contrastStroke(ctx, slowColor, 5);
      }
    }
  }
  ctx.restore();
}

// Au zoom minimal les sprites de la rangée suivante recouvrent les pieds.
export function drawSpellHighlights(ctx, units, scale, state) {
  for (let i = 0; i < foregroundCount; i++) {
    const record = foreground[i];
    drawHighlights(ctx, record, units, scale, state);
    record.unit = null;
  }
  foregroundCount = 0;
}

function drawHighlights(ctx, record, units, scale, state) {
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
    if (effect.age < 0.58) {
      const range = Sim.stats('mage', 1 - unit.team, state).range;
      launch(ctx, effect, unit, units, x, y, scale, range);
    }
  }
  const poison = effects[0];
  if (poison.color === poisonColor) {
    ctx.globalAlpha = poison.alpha;
    ctx.fillStyle = poisonColor;
    ctx.strokeStyle = '#162c19';
    ctx.lineWidth = 1.5;
    const width = Math.max(12, size * scale * 0.38);
    const fraction = poison.age % 1;
    const showDamage = poison.age >= 1 && fraction < 0.7;
    // Réserver les places des anneaux, des impacts et du chiffre de dégâts.
    let bubbles = 4 - effects.length - Number(showDamage || poison.age < 0.58);
    const slow = effects[1];
    if (slow) {
      if (slow.age < 0.58) bubbles--;
      else if (state.time - slow.moved < 0.25) bubbles--;
    }
    for (let i = 0; i < bubbles; i++) {
      const phase = (poison.age + i / 3 + unit.id * 0.17) % 1;
      ctx.beginPath();
      ctx.arc((i % 2 ? -width : width) + Math.sin(phase * 6) * 3, -phase * size * scale, 3 - phase, 0, fullCircle);
      ctx.fill();
      ctx.stroke();
    }
    if (showDamage) {
      ctx.globalAlpha *= 1 - fraction / 0.7;
      ctx.font = 'bold 14px sans-serif';
      ctx.lineWidth = 3;
      const top = -size * scale - 8 - fraction * 18;
      ctx.strokeText(damage, width, top);
      ctx.fillText(damage, width, top);
    }
  }
  ctx.restore();
}
