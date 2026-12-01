# #350 — Construction directe par l’ouvrier

Dans **Ouvrier → Construire**, toucher un bâtiment puis un emplacement libre envoie l’ordre. **Base** ouvre le même parcours sur les mines explorées. Pendant le choix, la grille disparaît et **Annuler** ferme le placement en conservant la sélection. Les emplacements admissibles sont entourés sur la carte. Le fantôme du bâtiment marque la destination pendant le trajet. Dans une sélection multiple, le premier ouvrier de la sélection reçoit l’ordre.

Le solo et le serveur utilisent les mêmes règles. Le chantier démarre quand l’ouvrier désigné atteint la cible et que l’emplacement, les prérequis et le solde le permettent. Le débit est enregistré à ce moment. Un ordre de déplacement, même enchaîné, remplace l’ordre de construction. **Annuler** sur l’ouvrier arrête aussi le trajet. La mort de l’ouvrier, un trajet impossible ou un refus à l’arrivée produit un message sans débit. Les coûts, délais et remboursements des chantiers démarrés suivent les règles existantes.

## Captures Chromium

Les PNG proviennent du canvas du jeu et de ses assets locaux. La recette déclenche de vrais taps tactiles dans Chromium. Elle fige la boucle de simulation, puis avance le temps par pas de 50 ms afin de capturer les étapes du trajet. Les marges CSS simulées sont de 28 px à gauche et à droite, 12 px en haut et 20 px en bas.

| État | 844 × 390 | 667 × 375 |
| --- | --- | --- |
| Vide | [Capture](844x390-vide.png) | [Capture](667x375-vide.png) |
| Bâtiment sélectionné | [Capture](844x390-batiment.png) | [Capture](667x375-batiment.png) |
| Ouvrier sélectionné | [Capture](844x390-ouvrier.png) | [Capture](667x375-ouvrier.png) |
| Construire | [Capture](844x390-construire.png) | [Capture](667x375-construire.png) |
| Armée sélectionnée | [Capture](844x390-armee.png) | [Capture](667x375-armee.png) |
| Choix d’emplacement | [Capture](844x390-emplacement.png) | [Capture](667x375-emplacement.png) |
| Ouvrier en route | [Capture](844x390-en-route.png) | [Capture](667x375-en-route.png) |
| Chantier démarré | [Capture](844x390-chantier.png) | [Capture](667x375-chantier.png) |
| Refus à l’arrivée | [Capture](844x390-refus.png) | [Capture](667x375-refus.png) |
| Base, choix de la mine | [Capture](844x390-base-emplacement.png) | [Capture](667x375-base-emplacement.png) |
| Base, chantier démarré | [Capture](844x390-base.png) | [Capture](667x375-base.png) |
| Appui long sur un bâtiment à construire | [Capture](844x390-appui-long.png) | [Capture](667x375-appui-long.png) |

| Configuration | Taille | Carte visible minimum | Plus petite dimension d’une cible HUD | Gap minimum de grille | Hauteur maximale du panneau d’ordres |
| --- | --- | ---: | ---: | ---: | ---: |
| Fusion avec le HUD v2 | 844 × 390 | 75,90 % | 44 px | 8 px | 110 px |
| Fusion avec le HUD v2 | 667 × 375 | 68,29 % | 44 px | 5,75 px | 110 px |

Annuler mesure 88 × 44 px aux deux tailles. Le HUD v2 réduit l’écart vertical entre les rangées d’ordres à 5,75 px à 667 × 375. Les rectangles du HUD mesuré restent dans les marges simulées sans chevauchement ni débordement. Le canvas couvre le viewport jusqu’aux quatre bords, sans défilement. Les mesures contiennent les rectangles, le bitmap, le viewport visuel et les écarts. [Mesures de la fusion](mesures.json) · [Mesures de l’intégration locale précédente](mesures-integration.json).

La recette vérifie également le tap sur l’ouvrier et le tap hors emplacement pendant le choix, puis Annuler. Elle exerce aussi le bouton d’annulation du trajet après l’envoi. Le scénario client multijoueur enregistre zéro commande pour ces actions et une commande au tap valide. Il vérifie que l’état local du joueur reste intact après l’envoi. Les tests Node vérifient le gestionnaire serveur, les snapshots et la persistance. [Recette Playwright](recette.mjs) · [Test de simulation](../../tests/construction-ouvrier.mjs).

## Tests automatisés

`node scripts/tests-courts.mjs` a terminé avec 139 tests réussis. `node --check` passe sur chaque fichier JavaScript de `public/game/`. Les tests longs sont réservés au relecteur.

## Fusion du HUD v2

La branche intègre maintenant le HUD v2 de la PR #348. La grille d’ordres 4 × 2, la sélection centrée et le menu **Construire** compact cohabitent avec le placement direct sur un slot ou une mine. Le test de recrutement depuis une base secondaire passe par un ordre de construction donné à l’ouvrier.

## Recette sur téléphone

Sur un iPhone en paysage, vérifier Safari et le mode installé, le remplissage derrière la barre d’accueil, la portée du pouce vers **Annuler** et les taps près des zones sûres. Refaire le choix sur un slot et sur une mine après pincement et rotation. En duel, vérifier le trajet et la lisibilité du refus à l’arrivée sur une connexion mobile. Les captures et mesures ici proviennent d’un navigateur de bureau en émulation tactile.

[Rapport pour la PR après publication de la branche](https://github.com/Cendrerts/CENDRE-RTS/blob/codex/issue-350/artifacts/350/rapport.md) · [Captures et mesures](https://github.com/Cendrerts/CENDRE-RTS/tree/codex/issue-350/artifacts/350).
