# Performance : mesures et limites

## Chargement de la coloration — 30 octobre 2026

Mesures de `npm run build`, Vite 8.3.5, même environnement local. Les tailles sont décimales, arrondies par Vite ; « gzip » est son estimation de compression, pas une mesure du transfert réel du serveur local.

| JavaScript | Avant (`5e31b2f`) | Après chargement différé |
| --- | ---: | ---: |
| Module initial minifié | 815,54 ko | 632,51 ko |
| Module initial, estimation gzip | 258,56 ko | 199,35 ko |
| Module différé de coloration minifié | — | 163,51 ko |
| Module différé, estimation gzip | — | 52,08 ko |

Le module initial diminue d'environ 22,4 % en taille minifiée et 22,9 % en estimation gzip. Le module de coloration est demandé au premier bloc non vide qui indique une langue autre que `plaintext`. Les pages sans code et les blocs de texte brut n'en ont pas besoin. Les 37 grammaires communes restent chargées ensemble à ce premier usage ; il ne s'agit pas encore d'un chargement par langage.

L'extension de code conserve son éditeur, sa langue, son retour à la ligne, sa légende et sa copie dès l'ouverture. Pendant le chargement, seul le rendu coloré attend. Une erreur de téléchargement laisse le texte éditable et sauvegardable, avec un message proposant de recharger la page. Aucune transaction de document n'est émise pour l'arrivée de la coloration, afin de ne pas déclencher une sauvegarde, une normalisation d'autres plugins ou une étape d'annulation.

Les plages colorées sont mises en cache par nœud ProseMirror immuable avec une `WeakMap`. Modifier un autre bloc ou déplacer un bloc de code ne demande pas de réanalyser le texte inchangé. Aucune détection automatique de langage n'est lancée.

## Coffres et longues pages — 21 novembre 2026

Mesures de `npm run bench` (Node, Mac de développement ; coffres synthétiques de pages à 20 paragraphes avec liens, tâches et tableau). Mémoire : tas JavaScript, `--expose-gc`.

| Coffre | Lecture | Indexation | Recherche | Mémoire des pages | Mémoire de l’index |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 pages | 9 ms | 39 ms | 0,2 ms | 0,6 Mo | 1,2 Mo |
| 1 000 pages | 45 ms | 198 ms | 1,3 ms | 2,7 Mo | 3,5 Mo |
| 3 000 pages | 121 ms | 598 ms | 4,2 ms | 6,7 Mo | 11,3 Mo |

Page de 3 000 paragraphes : ouverture 194 ms, enregistrement (Markdown) 34 ms, une touche 0,6 ms, un déplacement de bloc 1,5 ms.

Corrections qui ont permis ces chiffres (mesurées dans le navigateur avant/après) :

- Lecture d’une page **quadratique** : les tokenizers de blocs (encadré, dépliable, directives, formules, HTML, notes, tableaux, tâches) cherchaient dans tout le reste du texte à chaque paragraphe. Bornés au paragraphe courant : ouverture d’une page de 3 000 paragraphes 3,2 s → 0,48 s (41 s → ~1 s en Node avec un tableau). Garde : [test de linéarité](../tests/unit/engine.test.ts).
- **Index de recherche relu à chaque touche** (~160 ms de blocage par touche sur cette page) : mis à jour après 300 ms de pause, et par tranches de 15 ms pour un grand coffre (~0,6 s d’un bloc pour 3 000 pages). Gardes : [scénarios mesurant les tâches longues](../tests/e2e/editor.spec.ts) (relatifs à une petite page, pour supporter une machine chargée) et [test de l’indexation par tranches](../tests/unit/page-index.test.ts).
- Un paragraphe de 120 000 caractères s’ouvre en 0,9 s ; la frappe y coûte ~15 ms par touche, sans blocage.

Non fait : lire le contenu des pages à la demande (inutile à ces tailles), mesures sur mobile et appareils réels.

## Modules au démarrage — 21 novembre 2026

Le module initial avait regrossi à 902 ko minifiés (632 ko le 30 octobre), au fil des fonctions ajoutées. Composition mesurée par la carte des sources : Tiptap et ProseMirror (~800 ko de source), lucide-solid, solid-js, linkifyjs, marked, puis notre code, dont **les vues de base de données** (vue, cellules, requêtes : ~180 ko de source) que la plupart des pages n’affichent pas.

Le rendu des vues de base et les cellules des propriétés sont désormais des modules chargés à la première page qui en montre (`database-view-render`, 50 ko ; `database-cells`, 34 ko) ; un cadre vide tient leur place pendant le chargement. Au démarrage, le navigateur charge maintenant `index` 245 ko + deux modules partagés préchargés 188 ko et 388 ko = **821 ko au lieu de 902 ko** (−9 %). Les emoji (815 ko de données), KaTeX (259 ko) et la coloration (164 ko) étaient déjà chargés à la demande.

Garde : [scénario](../tests/e2e/database.spec.ts) vérifiant qu’une page sans base ne télécharge pas ces modules.

Pistes suivantes, mesurées avant d’agir : `linkifyjs` (liens automatiques), les tableaux ProseMirror, les menus (slash, couleurs) chargés à la première ouverture.

## Fichiers adverses — 21 novembre 2026 (FM-009)

| Cas | Avant | Après |
| --- | ---: | ---: |
| 100 000 « * » d’affilée | 27,6 s | 0,04 s |
| 100 000 « [ » d’affilée | 18,1 s | 0,46 s |
| 100 conteneurs imbriqués | 0,09 s | 0,09 s |
| 10 000 attributs | 0,07 s | 0,07 s |
| Ligne d’un million de caractères | 0,06 s | 0,06 s |

Causes : marked cherche un délimiteur fermant à chaque « * » d’une suite (contourné : 50 délimiteurs ou plus sont du texte) ; nos lecteurs en ligne et le soulignement de StarterKit parcouraient tout le reste du paragraphe à chaque morceau de texte (recherches bornées à 2 000 caractères, sans rien manquer). Garde : [test de linéarité](../tests/unit/roundtrip.test.ts).

## Session longue : lecteurs accumulés — 21 novembre 2026

Tiptap utilisait l’instance globale de marked et lui ajoutait ses 23 lecteurs à **chaque éditeur créé** (chaque page, aperçu ou ligne ouverte) : après 40 éditeurs, 920 lecteurs parcourus pour chaque paragraphe, la lecture d’une même page passant de 29 à 77 ms et continuant de croître au fil de la session. Chaque éditeur a désormais son instance de marked (15 ms stables sur 40 éditeurs). Garde : [test](../tests/unit/roundtrip.test.ts) vérifiant que l’instance globale reste intacte.

## Preuves reproductibles

- [Chargement différé](../ui/features/editor/lib/lazy-highlighting.ts) et [rendu syntaxique](../ui/features/editor/lib/syntax-highlighting.ts).
- [Tests des alias, positions et catalogue](../tests/unit/highlighting.test.ts) ; [test de conservation du document](../tests/unit/markdown.test.ts).
- [Chrome sur le build de production](../tests/e2e/editor.spec.ts) : absence de téléchargement sur une page sans code et sur un bloc brut, téléchargement volontairement retardé, absence de sauvegarde supplémentaire à son arrivée, échec réseau, édition puis récupération après rechargement.

```sh
npm test
npm run bench
npm run test:ui
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```

`test:browser` compile puis sert `dist/` avec le coffre de test temporaire. `test:ui` recompose les fichiers compilés en une IIFE pour JSDOM, qui n'exécute pas les imports ES depuis `eval` ; ce scénario vérifie le DOM, tandis que Chrome vérifie le téléchargement réel des modules séparés. En CI, le build déjà effectué par `test:ui` est réutilisé par `npx playwright test`.

## Travail restant

Le module initial dépasse encore 500 ko minifiés. La baisse mesurée ne prouve pas un temps de démarrage, une consommation mémoire ou une latence de frappe satisfaisants sur mobile. Mesurer ces aspects sur appareils réels, avec gros coffres et longs documents, avant de déclarer l'objectif « lightweight performant » terminé. Étudier ensuite le chargement par langage et les autres modules lourds à partir de profils, sans déplacer artificiellement le coût vers un téléchargement immédiat supplémentaire.
