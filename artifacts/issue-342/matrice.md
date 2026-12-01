# Matrice des actions avant modification du HUD

Audit de `game.js` (sélection, commandes, file, placement et raccourcis), `panel.js` (onglets et fiches), `selection.js` (producteurs sélectionnés, regroupement et répartition), `production.js` (production globale piochant dans tous les producteurs), `slots.js` (rangs, coûts et durées) et `action-cards.js` (fiches, recettes et geste). Les disponibilités sont recoupées avec `Sim.producers`, `rallyBuilding` et les commandes existantes.

| Contexte | Actions exposées et emplacement prévu |
|---|---|
| Cuisine, Brasserie, Grand Restaurant | Unités → Commis, Grand Chef et quantité ×1/×5 (Commis). Plats → Ragoût, Rôti aux épices, Grand Banquet. Améliorations → prochain rang, avec progression. Ordres → ralliement au sol, mine alliée ou unité alliée. File → annuler une commande. |
| Décharge, Grande Décharge, Palais des Ordures | Unités → Rat-Essuyeur, Roi-Rat et quantité ×1/×5 (Essuyeur). Plats → Festin, Bouillon, Peste (libellés moteur). Améliorations, Ordres et File comme côté Cuisine. |
| Garde-manger / Niche à Ordures | Unités → Garde-Manger / Rat-Éboueur, quantité, Ordres → ralliement, File → annulation. |
| Boucherie / Atelier de Ferraille | Unités → Boucher-Tireur / Rat-Balance-Déchets, quantité, Ordres → ralliement, File → annulation. |
| École de brigade / Autel de la Peste | Unités → Chef de Brigade / Chaman de la Poubelle, quantité, Ordres → ralliement, File → annulation. |
| Dépôt achevé | Unités → ouvrier de la faction, quantité. Ordres → ralliement. File → annulation. |
| Dépôt ou bâtiment en construction | Chantier → annulation et état de construction. |
| Cuisine de campagne | Plats → recettes cuistots, lieu de cuisson campagne et prérequis propres. |
| Emplacement libre / site neutre | Aucun catalogue autonome. Ouvrier → Construire → bâtiment de faction, puis emplacement sur la carte. Dépôts → sites explorés et conditions de proximité, coût et contestation de la commande existante. |
| Ouvrier ou sélection mixte qui en contient | Ordres → construire, attaquer, tenir, patrouiller, enchaîner, décrocher. Récolte sur la carte. |
| Armée / unité militaire | Ordres → attaquer, tenir, patrouiller, enchaîner, décrocher. Filtres → isoler ou retirer un type. Groupes → assigner un emplacement. |
| Militaires Rats | Ordres → Charognard. Dévorer reste sur les cadavres. |
| Roi-Rat | Capacités → Curée, selon le moteur. |
| Grand Chef | Capacités → pose de Cuisine de campagne, selon la capacité moteur du héros. Son bâtiment ouvre ensuite Plats. |
| Raccourcis | Armée et groupes non vides près de la minicarte. Dernière attaque et Tour selon pertinence. L’accès ouvriers inactifs, le cadrage de la base et la sélection par rectangle restent accessibles. Déplacement par carte et caméra au pincement. |

La barre globale lançait Commis, Garde-Manger, Boucher-Tireur et Chef de Brigade sans identifiant de producteur. Les trois militaires dépendaient déjà d'un bâtiment spécialisé achevé. Les cartes migrent vers ces bâtiments exclusivement. La sélection groupée de producteurs conserve la répartition par charge, et les dépôts conservent leur recrutement ouvrier.
