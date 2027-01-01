# Réglages des combats

Les chemins sont relatifs à `public/game/`. Dans un nom, l’astérisque désigne le type d’unité ou de monstre à régler. Les distances sont en pixels du monde et les durées en secondes.

| Valeur | Fichier | Nom |
| --- | --- | --- |
| PV | `cooks-config.js` / `rats-config.js` | `unites.*.hp` |
| Dégâts par coup | `cooks-config.js` / `rats-config.js` | `unites.*.damage` |
| Unité lourde si vrai, légère par défaut pour les joueurs | `cooks-config.js` / `rats-config.js` | `unites.hero.lourd` |
| Garde-Manger et Chef de Brigade lourds | `cooks-config.js` | `unites.knight.lourd`, `unites.mage.lourd` |
| Rouille, multiplicateur du coup direct contre les lourds | `rats-config.js` | `unites.archer.bonusLourd` |
| Multiplicateur du coup direct contre les légers | `cooks-config.js` | `unites.archer.bonusLeger` |
| Cadence (délai entre deux coups) | `cooks-config.js` / `rats-config.js` | `unites.*.rate` |
| Vitesse (pixels par seconde) | `cooks-config.js` / `rats-config.js` | `unites.*.speed` |
| Portée d’attaque | `cooks-config.js` / `rats-config.js` | `unites.*.range` |
| Rayon des dégâts de zone (Chaman seul, le Chef de Brigade n'en a plus) | `rats-config.js` | `unites.mage.splash` |
| Vision | `cooks-config.js` / `rats-config.js` | `unites.*.vision` |
| Coût en rubis | `cooks-config.js` / `rats-config.js` | `unites.*.cost` |
| Temps d’entraînement | `cooks-config.js` / `rats-config.js` | `unites.*.production` |
| Rayon de séparation en mouvement (commun aux deux factions) | `equilibrage.js` | `MOVING_RADII`, `MOVING_RADII.default` pour les types sans entrée dédiée |
| Rayon de séparation au repos (commun aux deux factions) | `equilibrage.js` | `RESTING_RADII` |
| Neutres (PV, dégâts, cadence, portée et rayon d’aggro) | `equilibrage.js` | `NEUTRAL_STATS.*.hp`, `NEUTRAL_STATS.*.damage`, `NEUTRAL_STATS.*.rate`, `NEUTRAL_STATS.*.range`, `NEUTRAL_STATS.*.aggro` |
| Vitesse des neutres (multiple de la vitesse du Commis cuistot) | `equilibrage.js` | `NEUTRAL_SPEED_MULTIPLIERS` |
| Laisse des neutres (distance au-delà de laquelle ils retournent au camp) | `equilibrage.js` | `NEUTRAL_LEASH` |
| Brûlure des braises (PV perdus par seconde pour les Rats et les neutres) | `equilibrage.js` | `EMBER_BURN_DAMAGE_PER_SECOND` |
| Compensation des PV ×2 : dégâts des neutres (multiplicateur) | `equilibrage.js` | `NEUTRAL_DAMAGE_MULTIPLIER` |
| Compensation des PV ×2 : brûlure des braises (multiplicateur) | `equilibrage.js` | `BRAZIER_DAMAGE_MULTIPLIER` |
