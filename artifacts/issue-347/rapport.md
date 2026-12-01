# CENDRE #347 · Recette après corrections de la PR #348

Les PNG proviennent du jeu et de son canvas dans Chromium tactile émulé. Le [script de recette](../../scripts/hud-347-captures.mjs) reprend le serveur de fichiers, les fixtures et les mesures de #342. Il prépare les sélections et fige le temps entre les actions pour stabiliser les captures. Les commandes, la récolte, le rendu et les boutons testés utilisent les fonctions du jeu.

## Dix captures demandées

| État | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Vide | [PNG](844x390-vide.png) | [PNG](667x375-vide.png) |
| Bâtiment | [PNG](844x390-batiment.png) | [PNG](667x375-batiment.png) |
| Ouvrier | [PNG](844x390-ouvrier.png) | [PNG](667x375-ouvrier.png) |
| Construire ouvert, avec Base | [PNG](844x390-construction.png) | [PNG](667x375-construction.png) |
| Armée, sélection individuelle repliée | [PNG](844x390-armee.png) | [PNG](667x375-armee.png) |

## Captures complémentaires

| État | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Ralliement du bâtiment | [PNG](844x390-ralliement-batiment.png) | [PNG](667x375-ralliement-batiment.png) |
| Armée blessée, sélection individuelle ouverte | [PNG](844x390-armee-ouverte.png) | [PNG](667x375-armee-ouverte.png) |
| Portraits après un défilement tactile | [PNG](844x390-armee-defilee.png) | [PNG](667x375-armee-defilee.png) |
| Infobulle pendant un appui long | [PNG](844x390-appui-long.png) | [PNG](667x375-appui-long.png) |
| Ouvriers, sélection individuelle ouverte | [PNG](844x390-ouvrier-ouvert.png) | [PNG](667x375-ouvrier-ouvert.png) |
| Armée avec héros, sélection individuelle ouverte | [PNG](844x390-heros-ouvert.png) | [PNG](667x375-heros-ouvert.png) |
| Capacités avec la sélection individuelle ouverte | [PNG](844x390-capacites.png) | [PNG](667x375-capacites.png) |
| Construire côté Rats | [PNG](844x390-construction-rats.png) | [PNG](667x375-construction-rats.png) |
| Héros disponible dans une base secondaire | [PNG](844x390-heros-base-secondaire.png) | [PNG](667x375-heros-base-secondaire.png) |
| Héros mis en file dans cette base | [PNG](844x390-heros-en-file-base-secondaire.png) | [PNG](667x375-heros-en-file-base-secondaire.png) |
| Zones sûres simulées, raccourcis actifs | [PNG](844x390-zones-sures.png) | [PNG](667x375-zones-sures.png) |
| Zones sûres simulées avec sélection ouverte | [PNG](844x390-zones-sures-armee-ouverte.png) | [PNG](667x375-zones-sures-armee-ouverte.png) |

## Mesures et parcours

Les 34 PNG proviennent de Chromium en mode tactile, aux deux tailles demandées. Le script mesure aussi la carte de recrutement du Chef de Brigade aux deux tailles. La part de carte visible est calculée à partir de l’union des rectangles du HUD. Les contrôles vérifient une part visible d’au moins 65 %, les cibles d’au moins 44 px, les jeux de 8 px dans les grilles compactes et entre les portraits, l’absence de chevauchement et de débordement du HUD, les limites des zones sûres et les libellés d’au moins 12 px. Les portraits se défilent à l’intérieur de leur rangée. [Mesures par état](mesures.json)

| Mesure | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Ordres, 4 × 2 cases de 44 px | 96 px, 24,6 % de la hauteur | 96 px, 25,6 % |
| Construire, 4 colonnes de 44 px | 110 px, 28,2 % | 110 px, 29,3 % |
| Sélection individuelle, 1 rangée de portraits de 44 px | 54 px, 13,8 % | 54 px, 14,4 % |
| Minimap | 66 px, 16,9 % | 66 px, 17,6 % |
| Carte visible, armée repliée | 85,0 % | 80,3 % |
| Carte visible, armée ouverte | 81,0 % | 75,0 % |
| Carte visible, ouvriers et portraits ouverts | 84,8 % | 80,5 % |
| Carte visible, héros et Capacités avec portraits ouverts | 81,7 % | 76,8 % |
| Carte visible, armée ouverte et zones sûres | 80,0 % | 73,9 % |
| Minimum sur l’ensemble des captures (infobulle ouverte) | 75,3 % | 67,5 % |

À 667 × 375, la grille d’ordres dépasse la limite de 25 % de **2,25 px**, soit **0,6 point**. Ses deux rangées de 44 px et leur écart de 8 px occupent 96 px. Le panneau a zéro marge interne et aucune bordure.

Les ordres suivent les rangées **Patr., Ench., Repli, Suite** et **Stop, Tenir, Rallier, Attaquer**. Le drapeau de ralliement du bâtiment occupe la même case que celui de l’armée, en deuxième rangée et troisième colonne. Les huit infobulles donnent le nom et l’effet de l’ordre. Les cartes de recrutement affichent **G. Chef** et **C. Brig.** sur une ligne, avec les noms complets accessibles.

- Récolte simple et double exécutées dans la simulation. Le compteur a augmenté de 10 puis de 20 dans deux parties de test distinctes. Le script vérifie l’absence de notification de gain de rubis, d’élément de variation et d’animation dans la barre.
- Ordre et icônes de la grille vérifiés. Le bouton Ralliement de l’armée réutilise l’ordre de déplacement sur le terrain. Stop interrompt les ordres en cours à l’aide de la simulation partagée. Les tests couvrent aussi Tenir, Patrouille, le ralliement d’un bâtiment, le toucher de la minimap et les deux capacités de héros.
- Sélection individuelle vérifiée sur 11 unités, deux ouvriers et une armée avec héros, y compris sur la page Capacités. Le panneau est aligné au-dessus du bandeau et se ferme quand il ne reste qu’une unité. Les tests couvrent le tri stable par ratio de PV, le tap de retrait, la conservation de l’unité dans le monde, le maintien pour isoler, le défilement tactile, l’annulation du pointeur, la variation de PV et la mort pendant le geste.
- Placement de Base vérifié depuis le menu Construire. Le script couvre le retour avant confirmation, la construction près d’une mine et l’annulation du chantier.
- Recrutement testé pour les deux factions, en simulation et via le gestionnaire de commandes serveur. Le test couvre les files concurrentes, le refus du doublon en file ou vivant, l’annulation et le remboursement depuis chaque base, la population, le temps de production, le point d’apparition et le ralliement du producteur. Une attaque ennemie détruit aussi la base secondaire pendant que le héros et un ouvrier y sont en file. Le test vérifie le remboursement des deux jobs, la conservation de la file principale, la libération de la limite globale et l’absence de second remboursement au tick suivant. Le parcours Chromium transmet aussi la commande d’une base secondaire au gestionnaire serveur et vérifie que le client laisse au serveur la mise en file du héros. [Tests ciblés](../../tests/hud-347.mjs)

## À confirmer sur téléphone

Tester sous Safari iOS et Chrome Android en paysage, avec les barres système et une encoche réelle. Vérifier la prise en main au pouce, le glissement sur les portraits, l’appui long sans menu système et le déplacement via la minimap. Les zones sûres de cette recette utilisent des marges CSS injectées de 28 px sur les côtés, 12 px en haut et 20 px en bas. Le parcours réseau du HUD utilise une commande capturée et rejouée sur le gestionnaire serveur local. Un duel de cette recette sur deux appareils reste à vérifier.

## Suite du dépôt

La commande des tests courts a terminé avec 138 succès et aucun échec. La vérification de syntaxe Node couvre chaque fichier JavaScript de public/game. Les quatre tests longs sont réservés à la relecture.
