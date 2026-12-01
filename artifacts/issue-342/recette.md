# Recette navigateur du HUD mobile · #342

La [matrice](matrice.md) consigne l’audit des producteurs et des actions par contexte. Le HUD utilise les commandes de partie existantes. Le recrutement militaire reste réservé à son producteur spécialisé. Le Grand Chef et le Roi-Rat sont des unités de la base principale.

## Captures réelles

PNG du jeu rendu par Chromium en mode paysage avec tactile émulé, à densité 1. Les scénarios fixent la sélection et l’état de départ. Le script attend le chargement complet du terrain avant de capturer l’interface et le canvas.

| État | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Sans sélection | [PNG](844x390-vide.png) | [PNG](667x375-vide.png) |
| Bâtiment · Unités | [PNG](844x390-batiment.png) | [PNG](667x375-batiment.png) |
| Ouvrier | [PNG](844x390-ouvrier.png) | [PNG](667x375-ouvrier.png) |
| Sous-menu Construire | [PNG](844x390-construction.png) | [PNG](667x375-construction.png) |
| Armée | [PNG](844x390-armee.png) | [PNG](667x375-armee.png) |
| Plats | [PNG](844x390-plats.png) | [PNG](667x375-plats.png) |
| Améliorations | [PNG](844x390-ameliorations.png) | [PNG](667x375-ameliorations.png) |
| Ordres du bâtiment | [PNG](844x390-ordres.png) | [PNG](667x375-ordres.png) |
| Appui long sur un recrutement non payable | [PNG](844x390-appui-long.png) | [PNG](667x375-appui-long.png) |
| Zones sûres · quatre groupes, Tour et Dernière attaque | [PNG](844x390-zones-sures.png) | [PNG](667x375-zones-sures.png) |

## Géométrie et lisibilité

Les [mesures DOM](mesures.json) détaillent les rectangles, les tailles de caractères, les interstices, les intersections et la couverture. La carte libre correspond à l’aire du viewport moins les rectangles visibles du HUD, panneaux et infobulle compris.

| Mesure Chromium | 844 × 390 | 667 × 375 |
| --- | ---: | ---: |
| Cases du panneau | 66 × 66 px CSS | 62 × 62 px CSS |
| Plus petite cible mesurée | 44 × 44 px CSS | 44 × 44 px CSS |
| Interstices horizontaux et verticaux | 8 px | 8 px |
| Minicarte | 66 px de haut (16,9 %) | 58 px de haut (15,5 %) |
| Carte libre, cinq états obligatoires | 75,5–92,9 % | 70,4–91,3 % |
| Carte libre, appui long | 74,7 % | 68,5 % |
| Carte libre, zones sûres et raccourcis actifs | 71,5 % | 65,1 % |

Les scènes mesurées satisfont le seuil de 65 %. Les scènes les plus chargées restent sous l’objectif de 75 %. Le panneau respecte 4 colonnes, 2 lignes et 8 cases au maximum. L’identité est masquée sans sélection et reste sous 18 % de hauteur. Les contrôles de géométrie ont relevé zéro intersection et zéro débordement dans les scènes capturées. Les zones sûres sont simulées avec 28 px à gauche et à droite, 12 px en haut et 20 px en bas. Les libellés principaux utilisent 14 px et les détails 12 px. Le coût manquant et le motif de refus sont repérables sur la capture d’appui long.

## Parcours automatisés

Chromium 158 et WebKit 27.2 ont validé les deux viewports. Le maintien est injecté sous forme d’entrée tactile avec Chromium et d’entrée souris avec WebKit. Les parcours de tap utilisent le tactile émulé dans les deux moteurs.

- Recrutement ×1 et ×5 avec contrôle explicite, héros et unicité, sélection d’un producteur spécialisé, file complète sur deux pages, annulation et refus.
- Séparation des catégories, navigation Suite et Retour, plats des deux factions, montée de rang, ralliement au sol, placement puis annulation de chantier, rang manquant et déploiement de dépôt après pagination.
- Tenir, patrouiller, attaque-déplacement, repli, enchaînement, création de groupe et filtres. Charognard, Curée, pose de Cuisine de campagne et cuisson sur place.
- Tap tactile, maintien sur case payable ou non payable et distance de l’infobulle. Chromium utilise CDP pour le maintien tactile, le déplacement et l’annulation du pointeur. Le clavier peut afficher la fiche via F1.
- Le test du mode duel capture les cinq commandes émises par le client et les applique via le gestionnaire de match serveur. Il vérifie que la file du client ne change pas localement. Le transport est remplacé dans ce scénario. Les tests courts couvrent aussi les commandes serveur et le réseau existant.

Un lancement concurrent avec la recette navigateur a relevé 83,10 ms sur le benchmark de parcours pour un seuil de 80 ms. Le benchmark passe à la relance de la suite sans navigateur concurrent.

Les 136 tests courts et la vérification `node --check` sur tous les fichiers `public/game/*.js` passent. Les quatre tests longs réservés à la relecture sont à traiter selon AGENTS.md.

Relance avec `node scripts/hud-342-captures.mjs` dans un environnement où Playwright est installé. `CHROME_PATH` permet de sélectionner le binaire Chromium et `TEST_WEBKIT=1` active le parcours WebKit.

## Sur un vrai téléphone

Vérifier sous Safari iOS l’appui long avec le pouce, les relâchements près des bords, les marges physiques en paysage et le pincement avec un ordre déjà armé. Jouer un duel complet sur deux appareils pour évaluer les commandes et les retours du HUD en situation réseau réelle.
