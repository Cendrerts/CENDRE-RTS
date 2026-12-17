# #426 · Plats actifs en combat

Chaque unité porte une tache au sol à 35 % d’opacité et un anneau de durée aux couleurs du plat de plus haut niveau. À niveau égal, la durée restante la plus longue départage les plats. Les animations des sorts ont priorité dans la limite de quatre éléments par unité. Les pictogrammes sont conservés.

Le Rôti laisse une traînée orange en mouvement, même sous Banquet. Le Banquet produit un éclat doré de 0,4 s. La Marmite regroupe les gains de PV par seconde en vert sombre. Le rendu déduit le soin de groupe et vérifie l’attaque quand sa date est disponible. En multijoueur, le serveur omet cette date. Des dégâts simultanés peuvent masquer du vol de vie et une autre source de soin peut être comptée. La simulation et le protocole restent inchangés.

## Vérifications

- Les 168 tests courts passent avec `node scripts/tests-courts.mjs`. `node --check` a réussi pour chaque fichier de `public/game/*.js`.

- Mêlée 10 contre 10 en 844 × 390 au [zoom par défaut](defaut.png) et au [zoom minimal](min.png). Cinq Cuistots bénéficient du Banquet et cinq Rats de la Marmite, dont deux empoisonnés.
- Le test de rendu couvre le cumul, les priorités, la fraction restante, la réutilisation du tableau, la disparition après fondu et le plafond de quatre animations. Il vérifie aussi la traînée, l’éclat et le regroupement du vol de vie.

## Temps d’image sur loadedScenario

| Mesure | Avant | Après | Variation |
| --- | ---: | ---: | ---: |
| p95 | 9,30 ms | 9,80 ms | +5,4 % |
| Moyenne | 6,42 ms | 6,98 ms | +8,7 % |

Le p95 respecte la hausse maximale de 10 %. Les deux versions dépassent le seuil absolu de 4 ms du banc, ce qui explique son code de sortie 1.

Chromium 158, 844 × 390, CPU ralenti ×4, 93 unités visibles, 600 images de chauffe puis 600 mesurées par version. Le scénario remplace le Ragoût initial par un Banquet sur les dix premiers Cuistots et une Marmite sur les dix premiers Rats pendant 30 s.

Le premier lancement a expiré en attendant le compteur FPS avant la mesure. Le second a comparé la version de référence et le nouveau rendu dans le même navigateur avec une copie temporaire du banc sans le contrôle préalable du HUD.

## Sur téléphone

Vérifier la lisibilité des anneaux superposés au zoom minimal, la distinction entre Poison et Marmite, la traînée pendant les déplacements et la fluidité en mêlée. Comparer les chiffres de vol de vie aux PV en duel réseau.
