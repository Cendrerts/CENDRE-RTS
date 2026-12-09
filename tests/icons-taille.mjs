import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { iconSvg } from '../public/game/icons.js';

const css = readFileSync(new URL('../public/game/panel.css', import.meta.url), 'utf8');
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: match[1].trim().split(',').map((selector) => selector.trim()),
  declarations: match[2],
}));
function declaration(selector, property) {
  const matches = rules.filter((rule) => rule.selectors.includes(selector));
  const values = matches.flatMap((rule) => [...rule.declarations.matchAll(new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`, 'g'))]);
  assert(values.length, `Règle manquante : ${selector} / ${property}`);
  return values.at(-1)[1].trim();
}
for (const dimension of ['width', 'height']) {
  assert.equal(declaration('.hud-art svg', dimension), '24px !important');
  assert(parseFloat(declaration('#tacticalDeck button', 'min-' + dimension)) >= 44);
  assert(parseFloat(declaration('#mapHUD button', 'min-' + dimension)) >= 44);
}
assert.equal(declaration('#contextGrid button svg[data-icon="selection"]', 'stroke-width'), '2.2');
assert(iconSvg('selection').includes('M3 10v4m18-4v4M10 3h4m-4 18h4'));
assert.match(iconSvg('scavenge'), /^<svg data-icon="scavenge"/);
assert.equal(declaration('#contextGrid button[aria-pressed="mixed"]', 'border-style'), 'dashed');
console.log('PASS : icônes 24 px, sélection renforcée et cibles tactiles du HUD ≥ 44 px.');
