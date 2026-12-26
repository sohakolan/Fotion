# TODO — FotionMark

Référence de travail : **7 novembre 2026** · Spécification : [FotionMark v1](FOTIONMARK.md) · Interpréteur : [`engine/fotionmark/`](../engine/fotionmark/).

FotionMark est la surcouche Markdown de Fotion : **chaque fonctionnalité de Notion doit pouvoir s’écrire dans un fichier `.md` lisible, réversible et sans perte**. Cette liste suit le langage lui-même ; les comportements visibles restent dans [Fonctionnalités](NOTION_FEATURES_TODO.md) et [Interface](NOTION_UI_TODO.md). Chaque critère renvoie aux `FN-…` qu’il rend possibles.

**Légende :** identique aux autres listes — `[x]` résultat étroit vérifié par un test ; `[ ] [PARTIEL]` base présente ; `[ ]` à faire. `[DÉCISION]` = choix de format à valider par l’utilisateur avant d’écrire du code : une syntaxe publiée ne se renomme plus (voir *Versions et compatibilité* dans la spécification).

**Preuve exigée pour cocher :** aller-retour et diagnostics dans [`tests/unit/fotionmark.test.ts`](../tests/unit/fotionmark.test.ts), aller-retour éditeur dans [`tests/unit/engine.test.ts`](../tests/unit/engine.test.ts), scénario navigateur dans `tests/e2e/` quand le bloc a une interface, et mise à jour du vocabulaire dans la spécification.

## 01. Syntaxe des directives — P0

- [x] **FM-001** Conteneurs `:::nom[libellé]{attributs}` … `:::` et feuilles `::nom[libellé]{attributs}` en début de ligne.
- [x] **FM-002** Attributs nus, entre guillemets simples ou doubles, échappés par `\`, et drapeaux sans valeur ; écriture avec guillemets seulement si nécessaire.
- [x] **FM-003** Imbrication par longueur de clôture (forme remark-directive) et, à la lecture, par profondeur à longueur égale.
- [x] **FM-004** Aucun effet à l’intérieur d’un bloc de code ``` ou ~~~.
- [x] **FM-005** Libellé conservé pour tous les blocs ; refus de `]` et des sauts de ligne dans un libellé.
- [ ] **FM-006** Directives indentées dans une liste ou une citation : décider si elles sont permises, puis tester les deux réponses (lecture et conservation).
- [x] **FM-007** Fins de ligne `\r\n`, BOM, tabulations et espaces en fin de ligne : lecture tolérante (marque BOM retirée, `\r\n` lus comme `\n` ; avant, l’en-tête d’un fichier écrit sous Windows n’était pas reconnu et un second en-tête était ajouté à l’enregistrement), tabulations et espaces de fin gardés ; écriture canonique en `\n` au prochain enregistrement seulement ([test du coffre](../tests/unit/vault.test.ts)).
- [x] **FM-008** Directive non fermée en fin de fichier : conservée telle quelle jusqu’à la fin du fichier (comme remark-directive), affichée « Bloc « … » non fermé (il manque « ::: ») — conservé tel quel », jamais refermée ni coupée — avant, `:::columns` non fermé était réécrit en un paragraphe « : » suivi de `::columns` ; un paragraphe tapé « :::nom » s’écrit `&#58;::nom` (pas `\:`, que le découpage en paragraphes coupait) et se relit comme tapé ([tests](../tests/unit/roundtrip.test.ts), [markdown](../tests/unit/markdown.test.ts)).
- [x] **FM-009** Jeu de fichiers adverses lu en temps linéaire : imbrication profonde, 10 000 attributs, ligne d’un million de caractères étaient déjà linéaires ; deux cas quadratiques corrigés — 100 000 « * » (27,6 s → 0,04 s : une suite de 50 délimiteurs ou plus est lue comme du texte, `longDelimiterRuns`, contournant marked) et 100 000 « [ » (18 s → 0,46 s : recherches des lecteurs en ligne bornées, `withinReach`, longueurs de libellés bornées, et le soulignement de StarterKit qui mettait tout le paragraphe en minuscules à chaque morceau) ([test de linéarité](../tests/unit/roundtrip.test.ts), relevé dans [PERFORMANCE.md](PERFORMANCE.md)).

## 02. Directives en ligne — P1

Aujourd’hui, mentions, dates et couleurs utilisent des formats hérités (section 05). Une forme en ligne commune évite d’inventer un format par fonctionnalité.

- [ ] **FM-010** [DÉCISION] Forme en ligne `:nom[libellé]{attributs}` (compatible remark-directive), avec ses règles d’échappement face au `:` ordinaire (heures, emoji `:smile:`, URL).
- [ ] **FM-011** Lecture et écriture des directives en ligne dans `syntax/`, ignorées dans le code en ligne et les blocs de code.
- [ ] **FM-012** Déclarations `form: 'inline'` dans `defineBlock`, validées par le registre comme les blocs.
- [ ] **FM-013** Mention de page `:page[Titre]{id=…}` avec lecture de l’ancien lien `"fotion:page"` (FN-079, FN-022).
- [ ] **FM-014** Mention de date `:date[7 nov. 2026]{at=2026-11-07 reminder}` avec lecture de l’ancien `<time>` (FN-079, FN-188).
- [ ] **FM-015** Couleur de texte et de fond `:color[texte]{fg=red bg=yellow}` : à arbitrer face au `<span>` actuel, lisible par Obsidian (FN-047).
- [ ] **FM-016** Mention de personne — différée avec la collaboration (FN-079, FN-192).
- [ ] **FM-017** Lien vers un bloc `[texte](./page.md#bloc-id)` s’appuyant sur l’attribut réservé `id` (FN-013).

## 03. Interpréteur, arbre et aller-retour — P0

- [x] **FM-018** `parse` / `stringify` d’une page : en-tête YAML conservé, morceaux Markdown et directives.
- [x] **FM-019** `stringify(parse(texte))` donne la forme canonique ; `parse(stringify(arbre))` redonne l’arbre.
- [x] **FM-020** Bloc inconnu, mal placé ou invalide : affiché comme bloc conservé et réécrit à l’identique (FN-088).
- [ ] **FM-021** Corpus de fixtures `tests/fixtures/fotionmark/*.md` : un fichier par bloc et par cas limite, relu à chaque test (FN-311).
- [x] **FM-022** Test par propriété : 300 documents générés au hasard (graine fixe : texte et marques, titres, listes imbriquées, tâches, citations, encadrés, dépliables, code, tableaux, colonnes, vidéo, formule, caractères piégeux) relus à l’identique après une écriture, une seconde écriture ne changeant rien ([test](../tests/unit/random-roundtrip.test.ts)). Il a trouvé deux défauts, corrigés : **une ligne commençant par « M. », « Dr. », « a. » ou « ii. » était lue comme une liste numérotée** (Tiptap accepte lettres et chiffres romains), « Dr. House » s’enregistrant « 1. House » — seules les listes commençant par un chiffre sont désormais des listes ; deux tableaux qui se suivent prenaient un paragraphe vide entre eux à la relecture. Étendu à 500 documents (mentions de page et de date, couleurs, liens wiki, notes, HTML brut et commentaires, images, citations imbriquées, encadrés riches, titres dépliables, sauts de ligne, code dans une liste, intégrations, fichiers, retraits), il a trouvé un troisième défaut, corrigé : **un appel de note `[^2]` dans une cellule de tableau devenait le texte « 2 »** (le tableau passait en HTML où la note s’écrit `<sup>`, non relu) — la relecture accepte `<sup>` et une cellule avec notes ou liens wiki reste un tableau Markdown. Limite connue : « *a*b* » non échappé (astérisques dans un mot en italique) est ambigu, lu avec une marque en double ; Fotion écrit `a\*b`. Un second test génère 400 documents **dans l’éditeur** (mots, ponctuation française, signes Markdown dans le texte, gras, italique, barré, code, souligné, liens, titres, listes, tâches, citations, code) : un quatrième défaut corrigé, **un titre finissant par « #» le perdait** (pris pour la marque de fermeture facultative). Limite connue, mesurée avec un générateur sans contrainte (208 documents sur 400) : une mise en forme collée à de la ponctuation ou commençant par une espace (« **}x** », « ** a** ») n’a pas d’écriture Markdown fidèle — il faudrait du HTML ; l’éditeur n’en produit pas dans un usage ordinaire. Un troisième test génère 300 documents de blocs riches dans l’éditeur (encadrés et dépliables au titre riche, colonnes, tableaux aux cellules mises en forme, mentions de page et de date, couleurs, images au texte alternatif piégeux, listes et tâches imbriquées, code contenant des accents graves) : un cinquième défaut corrigé, **le texte alternatif d’une image prenait une barre oblique de plus à chaque enregistrement** (`[` écrit `\[` et relu tel quel). Les attributs et libellés de directive et les filtres de vue sont aussi éprouvés au hasard (500 cas chacun, guillemets, barres obliques, accolades, crochets, mots « and »/« or ») : un septième défaut corrigé, **une valeur entre guillemets contenant « } » rendait la directive entière illisible** (un filtre sur une telle valeur faisait disparaître la vue) et **un libellé contenant « ] » (vue nommée « Q1 [archive] ») n’était pas échappé** — `[`, `]`, `\` du libellé sont désormais échappés ([test](../tests/unit/random-attributes.test.ts)).
- [ ] **FM-023** Aller-retour de **page entière** via l’éditeur (Tiptap) pour chaque fixture, pas seulement bloc par bloc (FN-310).
- [x] **FM-024** Positions source sur chaque nœud : `line` (à partir de 1, blocs imbriqués et blocs après du code compris ; un bloc commence toujours en colonne 1). `fotionmark:check` s’en sert au lieu de rechercher le nom du bloc ligne par ligne : un problème dans un bloc imbriqué est signalé sur sa propre ligne ([tests](../tests/unit/fotionmark.test.ts), [outil](../tests/unit/vault.test.ts)).
- [ ] **FM-025** [PARTIEL] Réécriture minimale : une page ouverte puis enregistrée sans modification garde ses octets (FN-310). Vérifié sur 300 pages aléatoires : une page enregistrée sans modification garde ses octets, et après l’ajout d’un mot dans un bloc tous les autres restent tels qu’écrits ([test](../tests/unit/random-roundtrip.test.ts)). Corrigé en route : un texte qui donne plusieurs blocs (liste mêlant puces et tâches) était réécrit même sans modification ; il est gardé tant que tous ses blocs sont intacts et à la suite.

## 04. Schéma, validation et versions — P0

- [x] **FM-026** Types d’attributs `string`, `enum`, `number`, `boolean`, `percent`, `url`, `page`, `date`, `source`, avec défaut jamais écrit.
- [x] **FM-027** Registre vérifié : doublons et références à un bloc absent refusés.
- [x] **FM-028** Diagnostics `error` / `warning` sans modifier l’arbre ; attribut inconnu conservé avec avertissement.
- [ ] **FM-029** Type `color` (palette `--c-*` de Notion) et type `id` (`[a-z0-9-]`) partagés par tous les blocs.
- [ ] **FM-030** Type `list` (valeurs séparées par des virgules) pour les propriétés affichées, tris et ordres.
- [ ] **FM-031** [PARTIEL] Unicité des `id` dans une page ; diagnostic sur doublon et proposition de renommage. Fait : `validate` signale chaque réutilisation d’un `id` (blocs imbriqués compris) par un avertissement — les deux blocs restent affichés et conservés —, repris par `npm run fotionmark:check` avec la ligne ([tests](../tests/unit/fotionmark.test.ts), [outil](../tests/unit/vault.test.ts)). Reste : la proposition de renommage dans l’interface (avec FM-034).
- [ ] **FM-032** Dossier `migrations/` : première migration testée sur un bloc fictif, appliquée à la lecture, réécrite seulement à la prochaine modification.
- [ ] **FM-033** En-tête `fotionmark: 1` : lecture, refus explicite d’une version future inconnue (page en lecture seule, rien n’est perdu).
- [ ] **FM-034** [PARTIEL] Diagnostics visibles dans l’interface : badge sur le bloc conservé, message en français et lien vers la ligne source (FN-088). Fait : le bloc conservé dit pourquoi, en français (« Bloc inconnu « x » », « Valeur invalide pour height : 9999 », « « column » doit être dans « columns » ») au lieu de « non pris en charge » ([test](../tests/unit/roundtrip.test.ts)). Reste : lien vers la ligne source, avertissements (doublons d’`id`) affichés.

## 05. Formats hérités — P1

Formats écrits avant FotionMark. Ils restent lus ; leur migration doit lire l’ancien format et n’écrire le nouveau qu’à la modification suivante.

- [ ] **FM-035** Listes dépliantes `<details><summary>` → décider : garder (lisible par GitHub/Obsidian) ou `:::toggle` (FN-070, FN-071).
- [ ] **FM-036** Encadrés `> [!NOTE]` + `<!-- fotion:callout -->` → garder la forme Obsidian ou `:::callout{icon color}` ; tester les deux lectures (FN-069).
- [ ] **FM-037** Couleurs `<span data-fotion-color>` → voir FM-015 (FN-047).
- [ ] **FM-038** Tableaux `data-fotion-table` → garder le tableau GFM quand c’est possible, HTML seulement pour fusions et couleurs (FN-074).
- [ ] **FM-039** Images `![](…) <!-- fotion:image … -->` : garder `![]()` pour Obsidian, documenter le commentaire de métadonnées dans la spécification (UI-172).
- [ ] **FM-040** Sommaire `<nav data-fotion-toc>` → `::toc` (FN-077).
- [ ] **FM-041** Équations `$…$` et `$$…$$` : documenter les règles d’échappement (prix en dollars) dans la spécification (FN-073).
- [ ] **FM-042** Table de correspondance des formats hérités dans la spécification, avec version d’origine et décision.

## 06. Vocabulaire v1 existant — P0/P1

Chaque bloc est déclaré, lié à l’éditeur et couvert par un aller-retour. Restent les écarts de parité indiqués.

- [x] **FM-043** `columns` / `column{width}` : 2 à 5 colonnes, largeur en pourcentage (FN-075).
- [ ] **FM-044** Colonnes : redimensionnement, ajout par dépôt latéral et suppression qui réécrivent `width` correctement (FN-076).
- [x] **FM-045** `indent` : enfants du bloc précédent (Tab de Notion) (FN-038).
- [x] **FM-046** `link-to-page{page}` (FN-078).
- [x] **FM-047** `video`, `audio`, `pdf{src}`, `file{src name size}` (FN-086, FN-087).
- [ ] **FM-048** [PARTIEL] `embed{url height}` : iframe isolée, aucune requête avant activation (FN-086).
- [ ] **FM-049** [PARTIEL] `bookmark{url title description image}` : rafraîchir l’aperçu à la demande (FN-085). Sécurité de l’aperçu (lu par le serveur local) : chaque nom d’hôte est résolu et toutes ses adresses vérifiées (boucle locale, réseaux privés, lien local, NAT d’opérateur, IPv4 dans IPv6 — avant, « localhost. » ou un nom public pointant vers 127.0.0.1 passaient), et chaque redirection est vérifiée avant d’être suivie (avant, une page publique pouvait rediriger la requête vers une adresse privée) ([tests](../tests/unit/vault.test.ts)). Le rebinding DNS est couvert : l’adresse vérifiée est celle que la connexion utilise (résolution propre à la requête, modules `http`/`https` au lieu de `fetch`), 1 Mo et 5 s au plus.
- [x] **FM-050** `breadcrumb` (FN-080).
- [ ] **FM-051** [PARTIEL] `button[libellé]` avec modèle inséré ; actions multiples en section 09 (FN-082).
- [x] **FM-052** Corriger la table du vocabulaire dans la spécification (ligne vide qui coupe le tableau avant `breadcrumb`).

## 07. Bases de données — P1

Le plus gros chantier de parité. **Aucune interface avant que FM-053 à FM-058 soient décidés et testés** (FN-180, FN-312).

### Format disque

- [x] **FM-053** [DÉCIDÉ 2026-11-07] Une base = une page `.md` dont l’en-tête porte `database:` (schéma des propriétés) ; chaque ligne = une page `.md` dont `parent` est la base et dont les valeurs sont des clés YAML de premier niveau. Le coffre étant plat, le « dossier de pages » de la spécification devient la relation `parent` (FN-166, FN-167, FN-181).
- [x] **FM-054** [DÉCIDÉ 2026-11-07] Schéma : liste ordonnée `{ id, name, type, options… }` ; l’`id` stable sert de clé YAML pour survivre aux renommages (FN-172).
- [ ] **FM-055** [PARTIEL] Lecture d’une base depuis le coffre sans cache : schéma + lignes reconstruits à chaque chargement, cache seulement en mémoire et invalidé par version de fichier (FN-181).
- [ ] **FM-056** [PARTIEL] Valeur inconnue, mal typée ou propriété supprimée : conservée dans le YAML de la ligne, signalée, jamais effacée (FN-201).
- [ ] **FM-057** [PARTIEL] Renommer une propriété ne réécrit aucune ligne ; changer son type affiche l’aperçu de conversion et garde l’ancienne valeur tant qu’elle n’est pas convertie (FN-173).
- [ ] **FM-058** [PARTIEL] Une ligne reste un fichier Markdown ordinaire lisible et éditable dans Obsidian (propriétés YAML natives d’Obsidian quand les types coïncident).

### Types de propriétés (écriture YAML)

- [ ] **FM-059** [PARTIEL] `text`, `number` (format, devise, pourcentage), `checkbox`, `url`, `email`, `phone` (FN-182, FN-183, FN-189, FN-190).
- [ ] **FM-060** [PARTIEL] `select`, `multi-select` : options ordonnées et colorées dans le schéma, valeurs par nom dans la ligne (FN-185, FN-186).
- [ ] **FM-061** [PARTIEL] `status` : groupes « À faire / En cours / Terminé » et ordre des états (FN-187).
- [ ] **FM-062** [PARTIEL] `date` : jour, heure, intervalle `start`/`end`, fuseau ; ISO 8601 uniquement (FN-188).
- [x] **FM-063** `files` : liste de `attachments/…` ou d’URL (FN-191).
- [ ] **FM-064** [PARTIEL] `created` / `edited` : lus depuis le fichier, jamais écrits par l’utilisateur (FN-196).
- [x] **FM-065** `unique-id` avec préfixe, compteur stocké dans le schéma (FN-198).
- [ ] **FM-066** [PARTIEL] `relation` (identifiants de pages, réciproque déclarée des deux côtés) et `rollup` (calculé, jamais écrit) (FN-193, FN-194, FN-226 à FN-230).
- [ ] **FM-067** `formula` : expression stockée dans le schéma, résultat jamais écrit ; langage en section 08 (FN-195).
- [ ] **FM-068** `place`, `person`, `button` : différés avec leurs fonctions (FN-192, FN-199, FN-200).

### Vues

- [x] **FM-069** [DÉCIDÉ 2026-11-07] Vue = feuille `::database-view{src=<base> layout=table …}` dans une page ; la page de la base contient ses propres vues. Plusieurs vues d’une même base sans dupliquer les données (FN-084, FN-168, FN-169).
- [ ] **FM-070** [PARTIEL] Attributs communs : `layout` (`table`, `board`, `list`, `gallery`, `calendar`, `timeline`, `chart`, `form`, `feed`, `map`), `title`, `properties` (liste ordonnée, visibles), `wrap`, `limit` (FN-202 à FN-205, FN-222).
- [ ] **FM-071** [PARTIEL] (`and` ou `or` sur toutes les règles ; groupes imbriqués à faire) Filtres : syntaxe d’expression d’une ligne (`status = "En cours" and due < today`) dans un attribut `filter`, avec groupes ET/OU (FN-216, FN-217).
- [ ] **FM-072** [PARTIEL] Tris `sort="due:asc,priority:desc"` et groupes `groupBy`, `subGroupBy`, `hideEmpty` (FN-218 à FN-220).
- [ ] **FM-073** Paramètres propres à chaque disposition : `cardSize`, `cover`, `dateProperty`, `scale`, `chartType`… déclarés en `enum` (FN-206 à FN-211).
- [ ] **FM-074** [PARTIEL] Largeur des colonnes et ordre manuel des cartes : `columnWidths` et ordre stocké dans le schéma, pas dans chaque ligne (FN-203, FN-219).
- [ ] **FM-075** [PARTIEL] Calculs de pied de colonne `calc="price:sum,done:percent-checked"` (FN-224).

### Modèles

- [x] **FM-076** Modèles = pages dont `parent` est la base et qui portent `template: true` ; exclues des vues (FN-243, FN-244).
- [ ] **FM-077** [PARTIEL] Modèle par défaut par base et par vue ; variables `@aujourd’hui`, `@moi` (FN-245, FN-248).
- [ ] **FM-078** Modèles récurrents : règle stockée dans le modèle, création idempotente (FN-247).

## 08. Formules — P2

- [ ] **FM-079** [DÉCISION] Sous-ensemble du langage Notion 2.0 visé, documenté fonction par fonction (FN-237).
- [ ] **FM-080** Analyseur et évaluateur autonomes dans `engine/fotionmark/formula/`, sans `eval` (FN-231, FN-233).
- [ ] **FM-081** Types nombre, texte, booléen, date, liste, page ; erreurs localisées (FN-232).
- [ ] **FM-082** Accès aux relations, `map`/`filter`, `let`/`lets` (FN-234, FN-235).
- [ ] **FM-083** Recalcul incrémental par dépendances, détection de cycles (FN-236).
- [ ] **FM-084** Corpus de formules avec résultats attendus relevés dans Notion (FN-237).

## 09. Blocs synchronisés, boutons et automations — P1/P2

- [x] **FM-085** Bloc synchronisé : origine `:::synced{id=…}` dans une page, copies `:::synced{src=page.md#id}` avec leur texte ; modifier une copie modifie l’origine (FN-081) ([tests](../tests/unit/synced.test.ts), [scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FM-086** Désynchroniser une copie : elle devient du contenu ordinaire ; sans origine, les copies gardent leur texte, restent liées entre elles et affichent « Original introuvable ».
- [x] **FM-087** Bouton : actions ordonnées en directives filles (`::add-page{to=…}`, `::edit-page{in=…}`, `::open{url=…}`, `::confirm{message=…}`) ; les blocs ordinaires sont insérés, sans directive (FN-262 à FN-264) ([tests](../tests/unit/assign.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FM-088** Automations de base : déclencheur, conditions et actions stockés dans le schéma de la base ; historique d’exécution dans `.history`, hors des pages (FN-266 à FN-271). Fait, sauf l’historique, gardé dans le navigateur ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FM-089** Formulaire : vue `layout=form` + questions déclarées dans la vue, réponses = nouvelles lignes (FN-274 à FN-279).

## 10. Intégrations et contenu isolé — P1/P2

- [ ] **FM-090** `html` : conteneur dont le corps est rendu dans une iframe `sandbox` sans script réseau par défaut.
- [ ] **FM-091** Fournisseurs d’intégration reconnus par URL (YouTube, Vimeo, Figma, Google Maps, GitHub Gist…) avec repli `bookmark` (FN-086).
- [x] **FM-092** Aucune requête réseau avant activation par l’utilisateur ; test qui le prouve : une page avec vidéo, intégration et signet n’envoie aucune requête hors de l’ordinateur à l’ouverture ; après le clic, seul le bloc accepté se charge ([scénario navigateur](../tests/e2e/editor.spec.ts) observant toutes les requêtes). Les images distantes (`![](https://…)`, couverture) se chargent tout de suite, comme dans Notion : décision D11.

## 11. Interopérabilité — P1

- [ ] **FM-093** Rendu dégradé dans Obsidian, GitHub et un lecteur CommonMark : chaque bloc reste lisible (texte, lien ou image) ; captures de référence.
- [ ] **FM-094** Compatibilité remark-directive : un corpus lu par remark-directive produit le même arbre de directives.
- [x] **FM-095** Export « Markdown standard » (menu de page → « Exporter en Markdown standard ») : titre en `#`, vidéos, audios, PDF, intégrations, signets, fichiers, liens vers une page et vues de base en liens ; colonnes, retraits en leur contenu ; boutons en leur libellé ; fil d’Ariane et sommaire retirés ; couleurs et dates en texte ; commentaires de métadonnées retirés ; rien n’est touché dans les blocs de code ; un bloc inconnu reste tel qu’écrit (`standardMarkdown` ; [test](../tests/unit/fotionmark.test.ts), [scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FM-096** Import d’un export Notion : correspondance bloc par bloc vers FotionMark, CSV de bases → pages lignes + schéma (FN-282, FN-289).
- [ ] **FM-097** Liens relatifs entre pages et assets conservés après déplacement dans le coffre (FN-292, FN-315).

## 12. Outillage et spécification — P1

- [x] **FM-098** Commande `npm run fotionmark:check [dossier]` (défaut : `FOTION_VAULT`, sinon `vault/`) : valide chaque page d’un coffre — en-tête YAML lisible, blocs connus aux attributs et enfants valides, conteneurs fermés — et liste `fichier:ligne  erreur|avertissement  message` en français ; code de sortie 1 s’il y a une erreur ; lecture seule (`checkVault`, [test du coffre](../tests/unit/vault.test.ts)). La ligne est celle où s’ouvre le bloc ; les positions exactes restent FM-024.
- [ ] **FM-099** Spécification publiée par version, avec grammaire et exemples exécutés comme tests.
- [ ] **FM-100** Budget de performance : 5 000 blocs analysés et réécrits sous un seuil mesuré, suivi dans [PERFORMANCE.md](PERFORMANCE.md).

## Ordre de réalisation

1. **Décisions de format** : FM-053, FM-054 et FM-069 décidées le 7 novembre 2026 ; restent FM-010, FM-085 et FM-079 : proposées dans la spécification, validées avant tout code.
2. **Socle** : FM-021 (fixtures), FM-029/FM-030 (types `color`, `id`, `list`), FM-052.
3. **Bases v1** : format disque, propriétés FM-059 à FM-063, vue `table` puis `board`, filtres et tris simples — interface livrée avec chaque étape.
4. **Directives en ligne** et migration des mentions et dates.
5. Blocs synchronisés, modèles, puis formules et automations.

## Avancement — bases v1, vue tableau (7 novembre 2026)

FM-053, FM-054, FM-069 : une base est une page dont l’en-tête porte `database: { properties: [...] }` ; chaque ligne est une page `.md` dont `parent` est la base et dont les valeurs sont des clés YAML nommées par l’`id` de la propriété ; les vues sont des feuilles `::database-view[nom]{src=…}`. Interpréteur : [`database/properties.ts`](../engine/fotionmark/database/properties.ts) (lecture du schéma, lecture/écriture typée des cellules, identifiants, édition du schéma sans perte) et [`blocks/database.ts`](../engine/fotionmark/blocks/database.ts). Coffre : `Page.database` et `Page.values` ; seules les valeurs modifiées sont validées, pour que les clés écrites par Obsidian n’empêchent jamais une sauvegarde.

Restent pour ces cases : formats numériques (FM-059), suppression/réordonnancement des options (FM-060), groupes de statut visibles (FM-061), heures, intervalles et fuseaux (FM-062), dispositions autres que `table` (FM-070), signalement visible des problèmes de schéma (FM-056).

Preuves : `tests/unit/fotionmark.test.ts` (schéma, cellules, directive), `tests/unit/vault.test.ts` (valeurs YAML, cellule vidée, clés étrangères, schéma refusé), `tests/unit/engine.test.ts` (aller-retour éditeur), [scénario navigateur](../tests/e2e/database.spec.ts) (création par `/vue tableau`, ligne, propriété date, étiquettes, rechargement, lignes absentes de la barre latérale).

## Avancement — Kanban, menus et fiche de ligne (7 novembre 2026)

FM-070 : disposition `board` ; FM-072 : `groupBy` (Sélection ou Statut) ; les réglages sont écrits dans la directive, la valeur par défaut jamais. FM-057 : changement de type avec conversion (`convertValue`) — une valeur non convertible reste intacte ; renommer ne touche aucune ligne ; supprimer une propriété laisse ses valeurs dans les lignes. Restent l’aperçu de conversion avant validation (FM-057), `subGroupBy` et `hideEmpty` (FM-072). Preuves : `tests/unit/fotionmark.test.ts` (conversions, suppression, directive `board`), [scénarios navigateur](../tests/e2e/database.spec.ts).

## Avancement — filtres, tris et recherche (7 novembre 2026)

FM-071 : attribut `filter` (règles jointes par `and`, dix opérateurs, `today`, `title`) ; restent `or` et les groupes imbriqués. FM-072 : attribut `sort` (multiple, prioritaire de gauche à droite, vides en dernier, options dans leur ordre). Une ligne créée sous un filtre reçoit les valeurs qu’il demande. Preuves : `tests/unit/fotionmark.test.ts` (analyse, aller-retour, échappement dans la directive, sélection et ordre des lignes), [scénario navigateur](../tests/e2e/database.spec.ts) (tri, filtre, directive écrite, ligne créée sous filtre, recherche).

FM-070 (suite, 7 novembre 2026) : attribut `properties` — propriétés visibles d’une vue, dans l’ordre ; absent quand toutes sont visibles ; une propriété ajoutée depuis la vue y est ajoutée ; les filtres et la recherche portent aussi sur les propriétés masquées. Restent `wrap`, `limit` et le réordonnancement par glisser.

FM-070 (suite) : dispositions `list` et `gallery` ajoutées à l’énumération (valeurs additives, aucune migration).

FM-070, FM-073 (suite) : disposition `calendar` et attribut `dateProperty` (identifiant de la propriété Date qui place les pages) ajoutés, additifs.

FM-059 (suite) : propriété `number` avec `format` facultatif dans le schéma (`number` par défaut, `comma`, `percent`, `euro`, `dollar`) ; valeur inconnue ignorée à la lecture et conservée dans le fichier.

FM-074 (suite) : l’ordre manuel des lignes est `database.order` dans le schéma (identifiants de pages), suivi par toute vue sans tri. `columnWidths` est un attribut de la vue (`id:px,…`), comme dans Notion où chaque vue a ses largeurs, et non une clé du schéma .

## Relecture de fichiers existants — relevé du 21 novembre 2026

Formes courantes (Obsidian, GitHub) passées par l’éditeur puis réécrites ; écarts constatés :

- [x] Commentaires HTML (`<!-- … -->`) et HTML de bloc (`<div>`, `<br>` seul…) : **supprimés** → corrigé, bloc « HTML conservé tel quel » réécrit à l’octet près (`engine/document/raw-html.ts`, test `markdown.test.ts`).
- [x] `<details open>` : réécrit en texte échappé → corrigé, attributs conservés.
- [x] Notes de bas de page `[^1]` + `[^1]: texte` : la définition était lue comme un lien — **perte** → corrigé : appel en exposant et définitions (consécutives, lignes de suite indentées) conservés tels quels, non modifiables pour l’instant (`engine/document/obsidian-marks.ts`).
- [x] Liens wiki `[[Page]]` : réécrits échappés — cassait les liens Obsidian → corrigé : affichés par leur texte (alias après `|`), réécrits tels quels ; un clic ouvre la page de ce titre (casse et accents ignorés, dossier, section et alias écartés) et le lien compte dans les liens entrants de cette page ; un lien écrit dans du code est ignoré. Un lien sans page correspondante est dessiné plus pâle, souligné en tirets (comme les liens non résolus d’Obsidian) ; le clic crée alors la page (sous-page de la page qui contient le lien, comme Obsidian crée la note) et l’ouvre.
- [x] Encadrés Obsidian autres que `[!NOTE]` (`[!WARNING]`, `[!TIP]`…) : marqueur échappé ; et le **titre** d’un encadré (`> [!NOTE] Titre`) était **perdu** → corrigé : type, signe de repli (`+`/`-`) et titre conservés (titre affiché en tête, non modifiable pour l’instant) ; une ligne vide d’encadré s’écrit `>` sans espace finale.
- [x] `H~2~O` devient `H~~2~~O` : en GFM, le tilde simple est déjà du barré ; même sens, seule l’écriture change (normalisation).
- [x] `&nbsp;` devenait `&amp;nbsp;`, et **tout** `&`, `<`, `>` du texte était réécrit `&amp;`, `&lt;`, `&gt;` (« R&D » → `R&amp;D`) → corrigé : échappement minimal (`engine/document/markdown-text.ts`) — `&` seulement devant une entité, `<` devant une balise ou un commentaire, `>` en début de ligne ; les entités nommées (`&nbsp;`, `&copy;`…) sont conservées telles quelles et affichées par leur caractère.
- [x] Normalisations de style, sans perte : désormais limitées aux blocs modifiés (FM-025, ci-dessous). Liste des normalisations appliquées à un bloc réécrit : `*`/`+` → `-`, `1)` → `1.`, titres soulignés → `#`, `***`/`___` → `---`, `__gras__` → `**gras**`, `_it_` → `*it*`, `<url>` → `[url](url)`, `~~~` → ```` ``` ````, code indenté → bloc clôturé, alignement des tableaux, listes « lâches » resserrées, `1. 1.` renumérotées, `a\` → `a  `.

FM-025 (21 novembre 2026) : réécriture bloc par bloc (`engine/document/source-preserve.ts`). À l’ouverture, chaque bloc de premier niveau est apparié au texte qui l’a produit — seulement si relire ce texte seul redonne exactement le même bloc ; à l’enregistrement, un bloc inchangé (même nœud ProseMirror) réécrit son texte d’origine et le séparateur d’origine reste entre deux blocs restés voisins ; les blocs modifiés, déplacés hors de leur voisinage ou non appariés sont écrits par l’éditeur. Une page ouverte puis enregistrée sans modification garde ses octets ; une modification ne normalise que son bloc. Reste : à l’intérieur d’un bloc modifié (une liste, un tableau), tout le bloc est réécrit. Preuves : `tests/unit/source-preserve.test.ts`, [scénario navigateur](../tests/e2e/editor.spec.ts).
