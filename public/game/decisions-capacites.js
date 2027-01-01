import { CendreSim as Sim } from './sim.js';

export function commandeBond(etat, equipe, capacite, allies, ennemis) {
  const disponibles = allies.filter(unite => unite.hp > 0 && unite.type === capacite.unite.type);
  const ids = disponibles.map(unite => unite.id);
  const { ready } = Sim.spellStatus(etat, equipe, capacite.id, ids);
  if (!ready.length) return null;
  const cibles = new Set();
  let proches = 0;
  for (const rat of ready) {
    let aPortee = false;
    for (const ennemi of ennemis) {
      if (ennemi.hp <= 0 || ennemi.type === 'knight') continue;
      const distance = Math.hypot(ennemi.x - rat.x, ennemi.y - rat.y);
      if (distance < 60 || distance > capacite.portee) continue;
      cibles.add(ennemi);
      aPortee = true;
    }
    if (aPortee) proches++;
  }
  if (proches * 2 < ready.length) return null;
  const x = [...cibles].reduce((somme, cible) => somme + cible.x, 0) / cibles.size;
  const y = [...cibles].reduce((somme, cible) => somme + cible.y, 0) / cibles.size;
  return { ability: capacite.id, ids, x, y };
}
