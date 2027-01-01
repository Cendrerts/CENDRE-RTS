# Ruée de la horde — banc de combat #468

Comparaison de la base `c76f97e` (incluant #464) et de la Ruée avec `node scripts/duel-budget.mjs --competences`.

Chaque paire indique le résultat avant → après. **C** désigne les Cuistots et **R** les Rats, suivis des rubis gardés. Les effectifs et les survivants sont indiqués dans l’ordre Cuistots/Rats.

| Budget | Cuistots | Rats | Départ | Survivants | Durée (s) | Vainqueur et rubis |
|---|---|---|---:|---:|---:|---:|
| 300 | knight | knight | 5/8 | 1/0 → 1/0 | 52,3 → 52,3 | C 5 → C 5 |
| 300 | knight | archer | 5/6 | 3/0 → 3/0 | 15,55 → 15,55 | C 142 → C 142 |
| 300 | knight | mage | 5/5 | 3/0 → 3/0 | 17,8 → 17,8 | C 38 → C 38 |
| 300 | archer | knight | 4/8 | 0/2 → 0/4 | 23,65 → 17 | R 49 → R 111 |
| 300 | archer | archer | 4/6 | 3/0 → 3/0 | 9,15 → 9,15 | C 165 → C 165 |
| 300 | archer | mage | 4/5 | 3/0 → 3/0 | 9,1 → 9,1 | C 168 → C 168 |
| 300 | mage | knight | 3/8 | 2/0 → 1/0 | 28,65 → 35,8 | C 128 → C 37 |
| 300 | mage | archer | 3/6 | 3/0 → 3/0 | 10,35 → 10,35 | C 184 → C 184 |
| 300 | mage | mage | 3/5 | 3/0 → 3/0 | 11,8 → 11,8 | C 99 → C 99 |
| 300 | mur+tireur | mur+tireur | 4/7 | 0/5 → 0/5 | 17,6 → 17,05 | R 91 → R 94 |
| 300 | mur+tireur | mix3 | 4/6 | 4/0 → 0/2 | 15,65 → 17,5 | C 47 → R 51 |
| 300 | mix3 | mur+tireur | 4/7 | 3/0 → 3/0 | 19,1 → 19,1 | C 175 → C 177 |
| 300 | mix3 | mix3 | 4/6 | 4/0 → 4/0 | 15,45 → 15,45 | C 182 → C 161 |
| 600 | knight | knight | 10/16 | 5/0 → 5/0 | 40,05 → 40,05 | C 161 → C 161 |
| 600 | knight | archer | 10/13 | 6/0 → 6/0 | 19,15 → 19,15 | C 223 → C 223 |
| 600 | knight | mage | 10/10 | 8/0 → 8/0 | 17,55 → 17,55 | C 171 → C 171 |
| 600 | archer | knight | 8/16 | 0/4 → 0/7 | 23 → 19,2 | R 64 → R 186 |
| 600 | archer | archer | 8/13 | 7/0 → 7/0 | 10,2 → 10,2 | C 323 → C 323 |
| 600 | archer | mage | 8/10 | 5/0 → 5/0 | 10,45 → 10,45 | C 93 → C 93 |
| 600 | mage | knight | 6/16 | 5/0 → 4/0 | 23,85 → 27,35 | C 298 → C 275 |
| 600 | mage | archer | 6/13 | 3/0 → 3/0 | 15,6 → 15,6 | C 203 → C 203 |
| 600 | mage | mage | 6/10 | 6/0 → 6/0 | 13,65 → 13,65 | C 383 → C 383 |
| 600 | mur+tireur | mur+tireur | 9/14 | 6/0 → 4/0 | 18,85 → 18,85 | C 206 → C 195 |
| 600 | mur+tireur | mix3 | 9/13 | 8/0 → 8/0 | 17,15 → 16,1 | C 304 → C 213 |
| 600 | mix3 | mur+tireur | 7/14 | 4/0 → 2/0 | 21,05 → 25,5 | C 210 → C 116 |
| 600 | mix3 | mix3 | 7/13 | 5/0 → 4/0 | 18,8 → 20,05 | C 184 → C 160 |
| 1200 | knight | knight | 20/33 | 0/11 → 0/11 | 49,75 → 49,75 | R 233 → R 233 |
| 1200 | knight | archer | 20/26 | 7/0 → 7/0 | 30,4 → 30,4 | C 310 → C 310 |
| 1200 | knight | mage | 20/20 | 0/10 → 0/10 | 21,55 → 21,55 | R 425 → R 425 |
| 1200 | archer | knight | 16/33 | 0/10 → 0/14 | 25,75 → 23,35 | R 297 → R 407 |
| 1200 | archer | archer | 16/26 | 10/0 → 10/0 | 13,7 → 13,7 | C 571 → C 571 |
| 1200 | archer | mage | 16/20 | 12/0 → 12/0 | 11,2 → 11,2 | C 340 → C 340 |
| 1200 | mage | knight | 12/33 | 8/0 → 5/0 | 28,65 → 34,2 | C 494 → C 328 |
| 1200 | mage | archer | 12/26 | 0/4 → 0/4 | 22,75 → 22,75 | R 105 → R 105 |
| 1200 | mage | mage | 12/20 | 11/0 → 11/0 | 15,15 → 15,15 | C 376 → C 376 |
| 1200 | mur+tireur | mur+tireur | 17/29 | 9/0 → 3/0 | 20,45 → 27,15 | C 413 → C 147 |
| 1200 | mur+tireur | mix3 | 17/25 | 13/0 → 14/0 | 16,85 → 16,65 | C 407 → C 521 |
| 1200 | mix3 | mur+tireur | 15/29 | 8/0 → 7/0 | 20,85 → 22,25 | C 514 → C 506 |
| 1200 | mix3 | mix3 | 15/25 | 12/0 → 10/0 | 17,2 → 18,1 | C 661 → C 645 |
| plafond | knight | knight | 30/45 | 9/0 → 9/0 | 55,15 → 55,15 | C 294 → C 294 |
| plafond | knight | archer | 30/45 | 0/19 → 0/19 | 26,1 → 26,1 | R 684 → R 684 |
| plafond | knight | mage | 30/45 | 0/36 → 0/36 | 13,75 → 13,75 | R 1985 → R 1985 |
| plafond | archer | knight | 30/45 | 24/0 → 22/0 | 15,7 → 17,35 | C 1493 → C 1234 |
| plafond | archer | archer | 30/45 | 22/0 → 22/0 | 12,35 → 12,35 | C 1366 → C 1366 |
| plafond | archer | mage | 30/45 | 0/21 → 0/21 | 12,65 → 12,65 | R 982 → R 982 |
| plafond | mage | knight | 30/45 | 30/0 → 30/0 | 15,1 → 14,95 | C 2607 → C 2610 |
| plafond | mage | archer | 30/45 | 21/0 → 21/0 | 13,3 → 13,3 | C 1878 → C 1878 |
| plafond | mage | mage | 30/45 | 17/0 → 17/0 | 15,55 → 15,55 | C 859 → C 859 |
| plafond | mur+tireur | mur+tireur | 30/45 | 20/0 → 21/0 | 18,85 → 18,3 | C 1103 → C 1174 |
| plafond | mur+tireur | mix3 | 30/45 | 16/0 → 12/0 | 19,45 → 20,3 | C 695 → C 438 |
| plafond | mix3 | mur+tireur | 30/45 | 23/0 → 23/0 | 15,6 → 16,15 | C 1797 → C 1708 |
| plafond | mix3 | mix3 | 30/45 | 22/0 → 22/0 | 16,1 → 15,95 | C 1455 → C 1605 |

## Chefs de Brigade contre Éboueurs à 1 200 rubis

Commande utilisée pour les deux formations avec la Ruée désactivée puis activée.

```sh
node scripts/duel-budget.mjs --competences --paquet --paquet-unites mage,knight --budgets 1200
```

| Formation | Départ | Survivants | Durée (s) | Vainqueur et rubis |
|---|---:|---:|---:|---:|
| paquet | 12/33 | 6/0 → 2/0 | 33,2 → 48,65 | C 408 → C 124 |
| micro | 12/33 | 5/0 → 5/0 | 34 → 36,7 | C 403 → C 317 |
