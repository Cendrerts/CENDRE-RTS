# #505 — Bord du terrain franchissable

Les haies, rochers et mares suivent la grille de collision avec des angles arrondis de 10 px. Dans les diagonales, les arcs intérieurs et extérieurs se rejoignent au milieu des côtés. Sur les bords droits, les festons dépassent de 3 à 4,6 px selon la case. De petits sprites comblent les trous derrière les grands. Dans les deux bosquets de camouflage, de l’herbe basse laisse voir le sol traversable. La simulation et la carte restent identiques à `main` (`baa3566`).

## Écarts sur les 22 000 cases

| Case de 20 × 20 px | Avant | Après |
|---|---:|---:|
| Libre couverte à 50 % ou plus, en rouge | 63 (1,77 %) | 2 (0,06 %) |
| Bloquée couverte à 20 % ou moins, en bleu | 342 (9,62 %) | 0 (0 %) |

Les taux rapportent **tous** les écarts aux 3 554 cases de bord. Une case appartient au bord quand un voisin horizontal ou vertical a un état de marche différent. Les 80 cases libres dont le centre est dans un bosquet sont incluses dans la mesure.

Les deux écarts restants sont à la jonction de la haie et de l’herbe du premier bosquet. Les deux taux restent sous le seuil de 2 %.

Pour régénérer la carte avec une installation externe de Playwright et un navigateur local, lancer la commande suivante.

```sh
PLAYWRIGHT_MODULE=/chemin/playwright/index.mjs CHROME_PATH=/chemin/chromium node scripts/terrain-ecarts.mjs
```

Le test court vérifie le masque et les rayons sans navigateur. Si `PLAYWRIGHT_MODULE` est défini, il mesure aussi la carte entière avec `--sans-images`. Le mode `--rapide` examine 400 × 400 px autour du premier bosquet sans écrire d’image.

Le masque additionne les valeurs alpha des 400 pixels de chaque case à la résolution native. Il inclut les bosquets et exclut la terre assombrie et les accessoires décoratifs. La mesure initiale utilise le même masque avant le changement du tracé et des sprites. Les cartes ci-dessous sont réduites après la mesure.

![Avant, écarts rouges et bleus](avant.png)
![Après, deux cases rouges](carte.png)

## Captures 844 × 390

Couloir du scénario 5 de `mouvement-diag` après 20 pas de 50 ms. Caméra centrée en (930, 450), zoom 1,75 pour inclure les deux haies.

![Les neuf unités dans le couloir](couloir.png)

Bord de haie en diagonale, caméra centrée en (3 280, 900), zoom 1,9. Le brouillard de guerre est levé pour cette capture.

![Arrondis de la haie en diagonale](diagonale.png)

## Banc de rendu

Mesures de `scripts/render-bench.mjs` avec Chrome 159, un scénario à la fois, après la fin des tests courts, p95 en millisecondes par image.

| Scénario | Avant | Après | Variation |
|---|---:|---:|---:|
| Combat | 3,4 | 3,0 | −11,8 % |
| Horde | 3,3 | 3,6 | +9,1 % |
| Horde avec rendu complet | 11,4 | 11,2 | −1,8 % |
| Partie chargée | 13,4 | 13,2 | −1,5 % |

Les quatre p95 respectent la limite de +10 % par rapport à `main`. Un premier essai en parallèle des tests courts a donné 14,7 ms en combat contre 7,8 ms sur la référence. Pour comparer à charge égale, les quatre scénarios ont été repris séparément, chacun sur `main` puis sur la branche.

Les 191 tests courts passent avec le diagnostic navigateur activé. La syntaxe de chaque fichier `public/game/*.js` a été vérifiée avec `node --check`.

## Sur téléphone

Vérifier au pouce les ordres le long des deux haies et la distinction entre herbe traversable et haie bloquée aux niveaux de zoom habituels.
