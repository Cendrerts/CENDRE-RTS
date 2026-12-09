import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../public/game/panel.css', import.meta.url), 'utf8');
const palette = [...css.matchAll(/\[data-action-tone="(\w+)"\] \{\s*--action-bg: (#[\da-f]{6});\s*--action-icon: (#[\da-f]{6});\s*\}/g)];
assert.deepEqual(palette.map(([, tone]) => tone).sort(), ['ability', 'attack', 'hold', 'patrol', 'queue', 'stop']);

function luminance(hex) {
  const [red, green, blue] = hex.slice(1).match(/../g).map((channel) => {
    const srgb = parseInt(channel, 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const style = css.match(/#mapHUD #combatAttack\[data-action-tone\] \{[^}]+color: #([\da-f]{3});/);
assert(style, 'Le texte des ordres utilise une couleur commune');
const text = '#' + [...style[1]].map((digit) => digit.repeat(2)).join('');
for (const [, tone, background] of palette) {
  const values = [text, background].map(luminance).sort((left, right) => right - left);
  assert((values[0] + 0.05) / (values[1] + 0.05) >= 4.5, tone);
}

for (const colorIndex of [2, 3]) {
  assert.equal(new Set(palette.map((entry) => entry[colorIndex])).size, palette.length);
}
console.log('Six teintes distinctes et contraste texte/fond ≥ 4,5:1.');
