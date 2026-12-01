# Issue #313 · Bâtiments peints et ombres de contact

- [Base Cuistots complète à 844 × 390](base-cuistots-complete-844x390.png). Le bâtiment sélectionné au premier plan montre une barre de vie, le repère bleu et le ralliement.
- [Bâtiments Rats vus par les Cuistots à 844 × 390](batiments-rats-adverses-844x390.png). Les repères verts identifient les bâtiments adverses sur des sprites peints en rouge.
- [Dépôt Rats adverse hors de la base à 844 × 390](depot-rats-hors-base-844x390.png). Le zoom montre le contact avec le sol texturé en dehors des pavés.

Captures dans Chromium avec un viewport paysage tactile. Les emplacements occupés reposent sur le terrain peint. Les pavés autour des tours principales ont un contour irrégulier et fondu.

## Banc de rendu

Comparaison avec `f68c95f` via `scripts/render-bench.mjs`, sous Chromium 158 à 844 × 390, avec le CPU ralenti ×4 sur les mêmes cœurs. Les deux passes utilisent les mêmes scénarios et mesurent 600 images après échauffement. Le scénario chargé place les tours principales, les garde-manger et les trois bâtiments de production de chaque équipe dans le champ de la caméra.

| Scénario | Durée moyenne avant → après | P95 avant → après |
| --- | ---: | ---: |
| Combat | 1,95 → 1,83 ms | 2,70 → 2,50 ms |
| Horde | 2,00 → 1,57 ms | 2,70 → 2,60 ms |
| Horde, rendu complet | 7,60 → 5,91 ms | 13,10 → 9,60 ms |
| Partie chargée, rendu complet | 9,11 → 6,60 ms | 13,60 → 11,70 ms |

La durée moyenne de `draw()` passe de 4,68 à 3,64 ms dans la horde et de 5,81 à 4,40 ms dans la partie chargée.

## Vérification sur téléphone

Sur iPhone en paysage, vérifier les repères de propriétaire et les ombres en jeu, puis sélectionner plusieurs bâtiments en zoomant et en dézoomant. Contrôler que les barres de vie, la sélection et le trajet de ralliement restent lisibles au milieu d’une base dense.
