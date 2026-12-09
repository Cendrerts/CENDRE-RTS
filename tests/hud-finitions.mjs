import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/game/panel.css', import.meta.url), 'utf8');
const game = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');

assert(!game.includes('addSelection'), 'Ajouter a été retiré du panneau');
assert(!game.includes('rallyAction'), 'Le ralliement se fait directement sur le terrain');
assert.match(css, /#contextGrid\s*\{\s*grid-template-columns: repeat\(4, minmax\(44px, 1fr\)\)/);
