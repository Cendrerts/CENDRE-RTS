# Issue #349 — Canvas et zones sûres en paysage

## Diagnostic

Avant correction, `#field` était fixé aux bords avec une largeur de 100 % et une hauteur explicite de `100dvh` (repli à `100%`). Le `html` et le `body` avaient leur propre hauteur de 100 %. Le canvas est directement dans le `body`. Si `100dvh` est plus court que la surface visible, la hauteur explicite du canvas l'emporte sur son ancrage bas et laisse apparaître le fond de page sous le jeu. Le code écoutait déjà `visualViewport.resize`, mais ce signal relisait uniquement le rectangle CSS du canvas. Le bitmap et la caméra suivaient donc une éventuelle hauteur CSS trop courte. `innerHeight` ne dimensionnait pas le canvas.

La meta contenait déjà `viewport-fit=cover`. Les styles actifs n'appliquaient aucun retrait de zone sûre au canvas, au `html` ou au `body`. Les retraits du HUD étaient calculés côté interface. Les déclarations de hauteur du canvas dans `style.css` et `mobile.css` se remplaçaient par cascade. Le fond du `body` était `#111b1a`, celui du rendu hors carte et du brouillard complet `#080e14`.

**Le défaut signalé sur iPhone n'a pas été reproduit dans WebKit Linux ou Chromium avec les seules zones sûres simulées.** Le scénario contrôlé `-dvh` force un écart CSS de 45 px, soit environ 12 % de la hauteur, et reproduit la bande au bas du canvas. Ce test démontre le mécanisme dans le code et sa correction. La cause exacte sur l'appareil reste à confirmer avec ses mesures. Le HUD fixe n'est pas remonté dans cette simulation d'écart CSS seul, contrairement au signalement sur iPhone.

## Mesures avant et après

Les captures sont des PNG pris dans les navigateurs. La version de référence « avant » correspond à `b40989f`. Les marges simulées reproduisent les valeurs CSS 28 px à gauche et à droite, 12 px en haut, 20 px en bas. `html`, `body` et le conteneur du canvas ont l'origine (0, 0) et les dimensions du viewport visuel dans ces relevés. DPR 2, zoom natif 1.

| Scénario | Viewport visuel | Canvas CSS avant → après | Bitmap avant → après | Bande inférieure avant → après |
| --- | --- | --- | --- | --- |
| Chromium et WebKit | 844×390 | 844×390 → 844×390 | 1688×780 → 1688×780 | 0 → 0 px |
| Chromium et WebKit | 667×375 | 667×375 → 667×375 | 1334×750 → 1334×750 | 0 → 0 px |
| Chromium, hauteur CSS réduite | 844×390 | 844×345 → 844×390 | 1688×690 → 1688×780 | 45 → 0 px |
| Chromium, hauteur CSS réduite | 667×375 | 667×330 → 667×375 | 1334×660 → 1334×750 | 45 → 0 px |

Dans le HUD de la branche de travail, le bouton de pause mesure 44×44 et démarre en (772, 12) ou (595, 12). Le bord inférieur de la minimap est à y=370 ou y=355, soit 20 px du bas. Les positions et dimensions de chaque contrôle mesuré, la couleur des coins, les dimensions CSS et bitmap, les offsets du viewport visuel et le défilement figurent dans les JSON.

- Chromium à 844×390 [avant](chromium-844x390-avant.png), [après](chromium-844x390-apres.png), et [mesures après](chromium-apres.json).
- Chromium à 667×375 [avant](chromium-667x375-avant.png) et [après](chromium-667x375-apres.png).
- WebKit à 844×390 [avant](webkit-844x390-avant.png) et [après](webkit-844x390-apres.png).
- WebKit à 667×375 [avant](webkit-667x375-avant.png), [après](webkit-667x375-apres.png) et [mesures après](webkit-apres.json).
- Écart contrôlé à 844×390 [avant](chromium-844x390-avant-dvh.png) et [après](chromium-844x390-apres-dvh.png).
- Écart contrôlé à 667×375 [avant](chromium-667x375-avant-dvh.png) et [après](chromium-667x375-apres-dvh.png).

## Correction et vérifications

Le `html` utilise `100dvh` avec repli à `100vh`. À l'échelle native, le jeu dimensionne cette surface d'après `visualViewport`. Le `body` remplit cette surface et sert de repère commun au canvas et aux éléments HUD fixes. Le canvas couvre toute la boîte, les retraits sont appliqués aux contrôles et au contenu des dialogues. Le fond de page reprend `#080e14`. Rendu, caméra et coordonnées tactiles continuent de se baser sur le rectangle mesuré du canvas.

La recette vérifie le hit-test aux quatre coins, l'opacité du rendu et l'absence de défilement, le respect des zones sûres, les dimensions minimales de 44×44 px et l'absence de chevauchement des éléments mesurés dans la vue avec un ouvrier sélectionné. Les fenêtres de démarrage et de pause tiennent également dans la zone sûre. Un tap sur l'ouvrier affiché le sélectionne et un tap sur la minimap déplace la caméra. Le pincement Chromium passe de 2,6 à 3,5 dans le jeu, avec le zoom natif à 1. Un changement de hauteur de −45 px, une rotation en portrait avec l'écran d'orientation, puis le retour en paysage redimensionnent le bitmap au DPR attendu.

La [recette Playwright](recette.mjs) s'exécute depuis la racine de l'arbre à mesurer. Arguments `avant`, `apres`, `avant-dvh` ou `apres-dvh`, suivis de `chromium` (par défaut, exécutable `/usr/bin/chromium`) ou `webkit`. La variable `PLAYWRIGHT_MODULE` peut désigner un module Playwright installé hors du dépôt.

`node scripts/tests-courts.mjs` passe avec 138 tests. `node --check` passe sur les 44 fichiers JavaScript de `public/game/`. Les quatre tests longs sont réservés au relecteur.

## Intégration avec la PR #348

Le patch jeu s'applique sur `372d93d`, tête de la PR #348 utilisée pour la [recette combinée Chromium](chromium-apres-pr348.json). La minimap haute du nouveau HUD reste en (28, 52). La comparaison à trois voies de #348 avec la base de #349 montre des conflits préexistants dans `game.js` et `panel.js`. Intégrer #348 sur la branche principale en conservant ses corrections et celles déjà présentes sur la base, puis rebaser #349 sur ce résultat et rejouer la recette avant fusion.

## À vérifier sur iPhone physique

Le propriétaire doit vérifier Safari en paysage dans les deux orientations, avec les barres du navigateur visibles puis masquées, et depuis l'icône d'accueil si le défaut s'y produit. Relever sur la version défectueuse puis corrigée les dimensions `innerWidth/innerHeight`, la taille, les offsets et l'échelle de `visualViewport`, les rectangles `html/body/#field`, la hauteur CSS résolue de `100dvh`, les dimensions du bitmap et les retraits natifs. Vérifier le bord inférieur derrière l'indicateur d'accueil, les bords latéraux, les cibles du HUD, un tap terrain et minimap, le pincement, ainsi que le retour en paysage après rotation.

Ce relevé peut être copié dans l'inspecteur Safari distant, pendant que la bande est visible sur la version concernée.

```js
const probe = document.createElement('div');
probe.style.cssText = 'position:fixed;visibility:hidden;height:100dvh;' +
  'padding:env(safe-area-inset-top) env(safe-area-inset-right) ' +
  'env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.append(probe);
const field = document.querySelector('#field');
const visible = visualViewport;
console.log(JSON.stringify({
  inner: [innerWidth, innerHeight],
  visual: [visible.width, visible.height, visible.offsetLeft, visible.offsetTop, visible.scale],
  html: document.documentElement.getBoundingClientRect().toJSON(),
  body: document.body.getBoundingClientRect().toJSON(),
  canvas: field.getBoundingClientRect().toJSON(),
  bitmap: [field.width, field.height],
  dpr: devicePixelRatio,
  dvh: getComputedStyle(probe).height,
  insets: getComputedStyle(probe).padding,
}));
probe.remove();
```
