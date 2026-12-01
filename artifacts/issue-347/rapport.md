# CENDRE #347 · Recette HUD v2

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
| Capacités | [PNG](844x390-capacites.png) | [PNG](667x375-capacites.png) |
| Héros disponible dans une base secondaire | [PNG](844x390-heros-base-secondaire.png) | [PNG](667x375-heros-base-secondaire.png) |
| Héros mis en file dans cette base | [PNG](844x390-heros-en-file-base-secondaire.png) | [PNG](667x375-heros-en-file-base-secondaire.png) |
| Zones sûres simulées, raccourcis actifs | [PNG](844x390-zones-sures.png) | [PNG](667x375-zones-sures.png) |
| Zones sûres simulées avec sélection ouverte | [PNG](844x390-zones-sures-armee-ouverte.png) | [PNG](667x375-zones-sures-armee-ouverte.png) |

## Mesures et parcours

Les 28 états respectent le seuil de 65 % de carte visible, calculé à partir de l’union des rectangles de HUD. Les cibles HUD mesurent au moins 44 px et les cellules et portraits sont espacés d’au moins 8 px. Les contrôles automatiques n’ont relevé aucun chevauchement ni débordement dans les états capturés. Les libellés mesurés tiennent sur une ligne avec une police d’au moins 12 px. [Mesures par état](mesures.json)

| Mesure | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Ordres, 4 × 2 cases de 46 px | 110 px, 28,2 % de la hauteur | 110 px, 29,3 % |
| Sélection individuelle | 58 px, 14,9 % | 58 px, 15,5 % |
| Minimap | 66 px, 16,9 % | 66 px, 17,6 % |
| Carte visible, armée repliée | 83,6 % | 78,4 % |
| Carte visible, armée ouverte | 79,0 % | 72,3 % |
| Carte visible, armée ouverte et zones sûres | 77,9 % | 70,9 % |
| Minimum sur l’ensemble des captures | 75,7 % | 68,1 % |

À 667 × 375, le menu Construire et les états avec la sélection individuelle ouverte restent sous l’objectif de 75 %. Le minimum de 68,1 % correspond à la sélection ouverte pendant l’affichage de l’infobulle d’appui long.

Les abréviations de la grille sont **Attaq.**, **Rallier**, **Patr.** et **Ench.** Les noms complets Attaquer, Ralliement, Patrouille et Enchaîner sont disponibles via le nom accessible, le titre natif et la fiche d’appui long. **Chef** et **Camp.** tiennent dans les cartes de production et de capacité. Leurs noms complets sont Grand Chef et Cuisine de campagne.

- Récolte simple et double exécutées dans la simulation. Le compteur a augmenté de 10 puis de 20 dans deux parties de test distinctes. Le script vérifie l’absence de notification de gain de rubis, d’élément de variation et d’animation dans la barre.
- Ordre et icônes de la grille vérifiés. Le bouton Ralliement de l’armée réutilise l’ordre de déplacement sur le terrain. Stop interrompt les ordres en cours à l’aide de la simulation partagée. Les tests couvrent aussi Tenir, Patrouille, le ralliement d’un bâtiment, le toucher de la minimap et les deux capacités de héros.
- Sélection individuelle vérifiée sur 11 unités. Les tests couvrent le tri stable par ratio de PV, le tap de retrait, la conservation de l’unité dans le monde, le maintien pour isoler, le défilement tactile, l’annulation du pointeur, la variation de PV et la mort pendant le geste.
- Placement de Base vérifié depuis le menu Construire. Le script couvre le retour avant confirmation, la construction près d’une mine et l’annulation du chantier.
- Recrutement testé pour les deux factions, en simulation et via le gestionnaire de commandes serveur. Le test couvre les files concurrentes, le refus du doublon en file ou vivant, l’annulation et le remboursement depuis chaque base, la population, le temps de production, le point d’apparition et le ralliement du producteur. Le parcours Chromium transmet aussi la commande d’une base secondaire au gestionnaire serveur et vérifie que le client laisse au serveur la mise en file du héros. [Tests ciblés](../../tests/hud-347.mjs)

## À confirmer sur téléphone

Tester sous Safari iOS et Chrome Android en paysage, avec les barres système et une encoche réelle. Vérifier la prise en main au pouce, le glissement sur les portraits, l’appui long sans menu système et le déplacement via la minimap. Les zones sûres de cette recette utilisent des marges CSS injectées de 28 px sur les côtés, 12 px en haut et 20 px en bas. Le parcours réseau du HUD utilise une commande capturée et rejouée sur le gestionnaire serveur local. Un duel de cette recette sur deux appareils reste à vérifier.

## Suite du dépôt

La commande des tests courts a terminé avec 138 succès et aucun échec. La vérification de syntaxe Node couvre chaque fichier JavaScript de public/game. Les quatre tests longs sont réservés à la relecture.
