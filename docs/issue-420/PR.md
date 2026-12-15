# #420 · Rendre les sorts du Chaman lisibles en combat

Le ciblage tactile vise 40 px au-dessus du doigt avec une aimantation de 40 px. La prévisualisation et la commande utilisent la même cible. Le cercle indique la portée du Chaman choisi. Un anneau pointillé et une flèche annoncent son approche. Un cercle rouge barré indique un toucher dans le vide.

Le Poison et le Ralentissement ont chacun un trait, un éclat au sol et un anneau de durée. Le Poison ajoute une teinte, une tache, des bulles et un chiffre de dégâts par seconde. Le Ralentissement laisse une traînée en mouvement. Le rendu conserve les dates de fin pendant le fondu de 0,3 s. La simulation et le protocole restent inchangés.

En duel, quand le serveur masque le lanceur adverse, le trait part du Chaman visible compatible le plus proche. Si plusieurs Chamans sont à portée, cette attribution peut être approximative. Sans lanceur visible, seul l’impact apparaît.

## Vérifications

- `node scripts/tests-courts.mjs` a validé les 168 tests courts, dont `spell-visuals.mjs` en 0,1 s. `node --check` a réussi sur chaque fichier JavaScript de `public/game/`.

- [Poison à portée](poison.png) et [hors portée](hors-portee.png) en 844 × 390.
- Mêlée 10 contre 10 avec trois Poisons et deux Ralentissements au [zoom initial](melee.png) et au [zoom minimal](melee-min.png).
- Chromium tactile avec relâchement à portée, en approche et dans le vide. Inspection au zoom maximal et côté Cuistots sur un foyer de braises.
- Le test du modèle vérifie les couleurs, la réutilisation du tableau et des entrées, le cumul, le renouvellement et la fin des effets. La mi-durée tombe à 3 s pour le Poison et à 2 s pour le Ralentissement, qui dure 4 s.

## Temps d’image

| loadedScenario | Avant (8ed30a6) | Après | Variation |
| --- | ---: | ---: | ---: |
| p95 | 10,90 ms | 11,60 ms | +6,4 % |
| Moyenne | 7,51 ms | 8,67 ms | +15,3 % |

Le p95 respecte la limite de +10 %. La moyenne dépasse ce seuil. Mesure sous Chromium 158 en 844 × 390, CPU ralenti ×4, 93 unités visibles dont 20 empoisonnées, 600 images de chauffe puis 600 mesurées par version. Les 20 premiers poisons ont été renouvelés toutes les 350 images.

Le premier lancement a expiré en attendant le compteur FPS, avant la mesure. Le second a comparé les deux versions dans le même navigateur avec une copie temporaire du banc, sans le contrôle préalable du HUD. Après la mesure, le nettoyage des unités disparues et le plafond des animations lors du cumul des sorts ont été affinés. Aucun troisième lancement.

## Sur téléphone

Vérifier le décalage sous le pouce, le choix entre deux ennemis proches, le contraste au soleil et la fluidité en duel, surtout quand plusieurs Chamans lancent leurs sorts ensemble.
