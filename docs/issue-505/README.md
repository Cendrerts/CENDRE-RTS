# #505 — Bord du terrain franchissable

Le dessin des haies, rochers et mares s’arrête sur la grille de collision. De petits sprites comblent les trous derrière les grands. Dans les deux bosquets de camouflage, de l’herbe basse laisse voir le sol traversable. La simulation et la carte restent identiques à `main` (`baa3566`).

## Écarts sur les 22 000 cases

| Case de 20 × 20 px | Avant | Après |
|---|---:|---:|
| Libre couverte à 50 % ou plus, en rouge | 63 (1,77 %) | 0 (0 %) |
| Bloquée couverte à 20 % ou moins, en bleu | 342 (9,62 %) | 0 (0 %) |

Les taux rapportent **tous** les écarts aux 3 554 cases de bord. Une case appartient au bord quand un voisin horizontal ou vertical a un état de marche différent. Les 80 cases libres dont le centre est dans un bosquet sont incluses dans la mesure.

Avec Playwright et Chromium local, lancer `node scripts/terrain-ecarts.mjs` pour régénérer la carte. Utiliser `CHROME_PATH` pour indiquer un autre exécutable. Le mode `--rapide` examine 400 × 400 px autour du premier bosquet sans écrire d’image.

Le masque additionne les valeurs alpha des 400 pixels de chaque case à la résolution native. Il inclut les bosquets et exclut la terre assombrie et les accessoires décoratifs. La mesure initiale utilise le même masque avant le changement du tracé et des sprites. Les cartes ci-dessous sont réduites après la mesure.

![Avant, écarts rouges et bleus](avant.png)
![Après, aucun écart](carte.png)

Comparaison des rendus RGBA avec le terrain de `main` dans Chromium, hors cases bloquées, débordement de 8 px et emprise des deux bosquets (189 × 125 px chacun). Aucun des 6 220 683 pixels contrôlés n’a changé.

## Scénario 5 de mouvement-diag

Capture du canvas en 844 × 390 après 20 pas de 50 ms, caméra centrée en (930, 450), zoom 2,6.

![Les neuf unités dans le couloir](couloir.png)

## Banc de rendu

Mesures de `scripts/render-bench.mjs` avec Chromium local, p95 en millisecondes par image.

| Scénario | Avant | Après | Variation |
|---|---:|---:|---:|
| Combat | 6,8 | 3,9 | −42,6 % |
| Horde | 5,3 | 4,6 | −13,2 % |
| Horde avec rendu complet | 14,2 | 13,6 | −4,2 % |
| Partie chargée | 16,3 | 17,3 | +6,1 % |

Les quatre p95 respectent la limite de +10 %. Le banc comparatif signale aussi la moyenne de la partie chargée, passée de 11,49 à 13,00 ms (+13,1 %).

Une seconde comparaison isolée de la partie chargée avec `--scenario=loadedScenario` et une nouvelle mesure de `main` passe les deux contrôles. Le p95 passe de 16,8 à 16,9 ms (+0,6 %) et la moyenne varie de +0,03 %.

Les 191 tests courts passent, dont l’empreinte SHA-256 de la grille de marche et le diagnostic rapide. La syntaxe de chaque fichier JavaScript du jeu a été vérifiée avec `node --check`.

## Sur téléphone

Vérifier au pouce les ordres le long des deux haies et la distinction entre herbe traversable et haie bloquée aux niveaux de zoom habituels.
