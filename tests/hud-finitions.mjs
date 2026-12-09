import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/game/panel.css', import.meta.url), 'utf8');

const refused = css.match(/(?:#addSelection|#tacticalDeck button)\[data-refused\]\s*\{([^}]*)\}/g) ?? [];
const opacities = refused.map((rule) => Number(rule.match(/opacity:\s*(\d*\.?\d+)\s*;/)?.[1]));
assert(opacities.some((opacity) => opacity <= 0.5), 'Ajouter doit être atténué en cas de refus');
