import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const game = readFileSync(new URL('../public/game/game.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/game/panel.css', import.meta.url), 'utf8');

const heroSetup = game.slice(game.indexOf("heroButton.id = 'heroShortcut'"), game.indexOf('const towerButton'));
const globals = game.slice(game.indexOf('function renderDeckGlobals('), game.indexOf('function renderContextPanel('));
const portrait = globals.match(/if \(heroArt\.dataset\.faction !== String\(faction\)\) \{([\s\S]*?)\n  \}/);

assert.match(heroSetup, /heroButton\.querySelector\('\.hud-label'\)\.remove\(\)/);
assert.match(heroSetup, /heroButton\.prepend\(heroArt\)/);
assert.match(portrait?.[1] ?? '', /heroArt\.innerHTML = portraitFor\('hero'\)/);
assert.doesNotMatch(globals, /showElement\(heroArt|heroArt\.hidden/);
assert.match(globals, /heroButton\.toggleAttribute\('data-refused', !heroAlive\)/);
assert.match(globals, /setAttribute\(heroButton, 'aria-label', heroSeen [^\n]+ : 'Héros'\)/);
assert.match(css, /button\[data-refused\] \.hud-art\s*\{[^}]*filter:\s*grayscale\(1\)/);

const refused = css.match(/(?:#addSelection|#tacticalDeck button)\[data-refused\]\s*\{([^}]*)\}/g) ?? [];
const opacities = refused.map((rule) => Number(rule.match(/opacity:\s*(\d*\.?\d+)\s*;/)?.[1]));
assert(opacities.some((opacity) => opacity <= 0.5), 'Ajouter doit être atténué en cas de refus');
