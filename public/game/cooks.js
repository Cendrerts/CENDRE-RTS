// Small shared vector assets: the same artwork powers portraits and map units.
export function cookSVG(type, teamColor) {
  const butcher = type === 'archer',
    chef = type === 'mage',
    commis = type === 'commis',
    skin = butcher ? '#b77c52' : '#edba85',
    scarf = chef ? '#854967' : '#a94835';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 72"><g stroke="#352b28" stroke-width="2" stroke-linejoin="round"><path d="M22 55L21 67 13 68 13 63 17 53M39 53L43 63 50 65 48 69 37 67 34 55" fill="#463d40"/><path d="M18 30Q32 24 45 31L48 57Q32 64 16 57Z" fill="${butcher ? '#b97b52' : '#eee3c5'}"/><path d="M23 31L22 56 42 56 40 31" fill="${teamColor ?? '#f1e5c9'}"/><path d="M23 43H41M25 47H38" stroke="#c1ad88"/><path d="M18 31L10 43 5 39M44 31L52 41 58 32" fill="none" stroke="${skin}" stroke-width="8"/><ellipse cx="32" cy="23" rx="12" ry="13" fill="${skin}"/>${butcher ? '<path d="M20 20L19 8 26 10 32 5 44 10 44 22 37 16 27 16Z" fill="#4d3228"/><path d="M20 26L24 39 35 42 43 29 34 31 28 28Z" fill="#4d3228"/>' : '<path d="M22 16L20 5Q15 -1 23 0Q29 -6 34 0Q43 -5 47 3Q50 9 42 10L41 17Z" transform="translate(0 5)" fill="#f5f4df"/><path d="M23 18H41" stroke="#b8c4bf"/>'}<path d="M25 23H28M36 23H39" stroke="#211d1b"/><path d="M30 29Q34 32 37 28" fill="none"/><path d="M22 34L32 37 42 33 37 40 28 38Z" fill="${scarf}"/>${chef ? '<path d="M26 28Q30 24 33 28Q37 24 40 28" fill="#493329"/><path d="M55 56L58 23" stroke="#bbc7c3" stroke-width="4"/><ellipse cx="58" cy="18" rx="5" ry="7" fill="#c2cfcb"/><circle cx="33" cy="46" r="2" fill="#ae8e40"/>' : butcher ? '<path d="M6 44L8 15 17 16 15 37 8 38" fill="#bbc4bf"/><path d="M53 37L63 14 58 12 49 32" fill="#c5cbc6"/>' : commis ? '<path d="M5 49L5 27" stroke="#a17845" stroke-width="6"/><path d="M54 48L57 26" stroke="#a7b5b1"/><ellipse cx="58" cy="23" rx="4" ry="7" fill="none" stroke="#b5c2ba"/>' : '<path d="M43 51L56 27" stroke="#858d8b" stroke-width="5"/><ellipse cx="52" cy="31" rx="11" ry="15" fill="#626c70"/><ellipse cx="52" cy="30" rx="7" ry="11" fill="#89918c"/>'}</g></svg>`;
}
export const cookSprites = Object.fromEntries(
  ['commis', 'knight', 'archer', 'mage'].map((t) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cookSVG(t));
    return [t, img];
  }),
);
