# FotionMark v1

FotionMark est la surcouche Markdown de Fotion. Un fichier FotionMark reste un fichier Markdown GFM valide : ce que Markdown sait exprimer s’écrit en Markdown ; le reste (colonnes, bases de données, intégrations…) s’écrit avec des **directives**, lisibles à la main et ignorées sans perte par les autres éditeurs.

L’objectif : **toute fonctionnalité de Notion s’exprime en FotionMark**. Les fichiers restent du Markdown ; l’interpréteur et le moteur reconstruisent les vrais composants — tableau de tâches, kanban, galerie, modèles… — avec le comportement de Notion.

L’interpréteur vit dans [`engine/fotionmark/`](../engine/fotionmark/). Il est autonome : ni éditeur, ni DOM, ni dépendance. Le contrôle d’architecture refuse tout import externe dans ce dossier.

## Architecture du moteur

```text
engine/fotionmark/            Langage, autonome
  syntax/directives.ts        Lecture/écriture de :::conteneur, ::feuille et {attributs}
  tree/document.ts            parse / stringify d’une page entière → arbre FotionMark
  schema/attributes.ts        Types d’attributs (lecture typée, écriture canonique)
  schema/define-block.ts      defineBlock : déclaration d’un bloc
  schema/registry.ts          createRegistry : registre vérifié (doublons, références)
  schema/validate.ts          validate / validateNode : diagnostics erreur ou avertissement
  blocks/<famille>.ts         Déclarations pures des blocs d’une famille
  blocks/index.ts             Registre : la seule liste des blocs connus
  database/properties.ts      Bases : schéma des propriétés, lecture/écriture des valeurs
engine/document/
  fotionmark-node.ts          fotionmarkNode(déclaration) : nœud d’éditeur généré
  <famille>.ts                Nœuds d’une famille + présentation (html)
  directive-block.ts          Bloc conservé tel quel quand FotionMark signale une erreur
ui/features/<famille>/        Vue interactive si le bloc en a besoin (base, kanban…)
```

Sens des dépendances : `ui → engine/document → engine/fotionmark`. FotionMark ne connaît ni l’éditeur ni l’interface ; l’éditeur ne réécrit jamais une règle de syntaxe ; l’interface ne lit jamais le texte brut d’un fichier.

## Structure d’un fichier

```markdown
---
title: Projets
icon: 📁
---

Texte Markdown ordinaire.

::::columns
:::column{width=60%}
## Gauche
:::
:::column
Droite
:::
::::
```

- **En-tête** : YAML entre `---`, conservé tel quel par l’interpréteur (les propriétés de page sont lues par le coffre).
- **Corps** : une suite de morceaux Markdown et de directives.

## Directives

| Forme | Syntaxe | Usage |
| --- | --- | --- |
| Conteneur | `:::nom[libellé]{attributs}` … `:::` | Bloc contenant du FotionMark (colonnes, onglets…) |
| Feuille | `::nom[libellé]{attributs}` | Bloc d’une ligne (base de données insérée, intégration…) |

- Le nom commence par une lettre : `[A-Za-z][\w-]*`. Le libellé entre crochets est facultatif.
- Les attributs s’écrivent `{clé=valeur clé="avec espaces" drapeau}`. Les guillemets (simples ou doubles, avec `\` pour échapper) ne sont écrits que si la valeur l’exige.
- Une directive commence en début de ligne. À l’intérieur d’un bloc de code (``` ou ~~~), rien n’est interprété.
- **Imbrication** : une clôture ne ferme que l’ouverture de même longueur. À l’écriture, chaque conteneur reçoit une clôture plus longue que celles qu’il contient (forme compatible avec remark-directive). À la lecture, des conteneurs imbriqués de même longueur sont aussi acceptés.
- **Forme canonique** : deux directives voisines sont sur des lignes consécutives ; une ligne vide sépare une directive d’un texte Markdown.

## Vocabulaire v1

Les déclarations ([`blocks/`](../engine/fotionmark/blocks/)) fixent pour chaque bloc : forme, contenu autorisé, parent requis, attributs typés et version.

| Bloc | Forme | Contenu | Attributs |
| --- | --- | --- | --- |
| `columns` | conteneur | 2 à 5 `column` | — |
| `column` | conteneur, dans `columns` | FotionMark | `width` : `percent` (entre 0 et 100 exclus) |
| `indent` | conteneur | FotionMark | — · enfants du bloc précédent (Tab dans Notion) |
| `link-to-page` | ligne | — | `page` : `page` (identifiant de la page liée) |
| `video`, `audio`, `pdf` | ligne | — | `src` : `source` |
| `file` | ligne | — | `src` : `source`, `name` : `string`, `size` : `number` (octets) |
| `embed` | ligne | — | `url` : `url`, `height` : `number` (80 à 2000, défaut 400) |
| `bookmark` | ligne | — | `url`, `title`, `description`, `image` (lu une fois à la création) |
| `breadcrumb` | ligne | — | — · chemin calculé à l’affichage |
| `button` | conteneur, libellé `[…]` | FotionMark (blocs insérés à chaque clic) et actions, dans l’ordre | — |
| `add-page` | ligne, dans `button` | — | `to` (page ou base, sinon cette page), `title`, `set`, `open` |
| `edit-page` | ligne, dans `button` | — | `in` (base, sinon cette page), `filter`, `set` |
| `open` | ligne, dans `button` | — | `page` ou `url` |
| `confirm` | ligne, dans `button` | — | `message` |
| `database-view` | ligne, libellé `[…]` = nom de la vue | — | `src` : `page` (la base ; absent = la page qui contient la vue), `layout` : `enum` `table` (défaut), `board`, `list`, `gallery`, `calendar`, `chart`, `feed`, `form` ; `chartType` : `enum` `bar` (défaut), `line`, `donut` (graphique : pages comptées par `groupBy`) ; `required` : `string` (formulaire : questions obligatoires `title,id,…`) ; `labels`, `help`, `showIf` : `string` (formulaire : intitulé, précision et condition d’une question, `id = "texte" and …` ; une condition est elle-même un filtre sur les questions précédentes) ; `thanks` : `string` (message après l’envoi) ; `closed` : `boolean` (formulaire fermé) ; `chartValue` : `string` (axe Y : `id:sum`, `average`, `min` ou `max` d’une propriété Nombre ; absent : le nombre de pages) ; `groupBy` : `string` (Kanban et graphique : identifiant d’une propriété Sélection ou Statut, défaut : la première ; tableau, liste, galerie et chronologie : toute propriété à une seule valeur, défaut : aucun groupe) ; `subGroupBy` : `string` (sous-groupes du Kanban) ; `groupDate` : `enum` `day`, `week`, `month` (défaut), `year` (période d’un groupe de dates) ; `dateProperty` : `string` (calendrier : identifiant d’une propriété Date, défaut : la première) ; `filter` : `string` (expression, voir « Filtres et tris ») ; `sort` : `string` (`id:asc,id:desc`) ; `properties` : `string` (identifiants visibles dans l’ordre, `id,id` ; absent : toutes) ; `calc` : `string` (calculs de pied de tableau `id:calcul,…` ; `count`, `values`, `unique`, `empty`, `not-empty`, `percent-empty`, `percent-not-empty`, `sum`, `average`, `min`, `max`, `checked`, `unchecked`, `percent-checked`, `earliest`, `latest`, `range` (dates) ; résultats jamais écrits) ; `hideEmpty` : `boolean` (Kanban : masque les groupes sans carte) ; `cardSize` : `enum` `small`, `medium` (défaut), `large` (galerie) ; `columnWidths` : `string` (tableau : largeurs redimensionnées `id:px,…`, `title` pour Nom ; les autres colonnes gardent leur largeur par défaut) ; `limit` : `enum` `10`, `25`, `50` (défaut), `100` (pages chargées avant « Charger plus », tableau, liste, galerie) ; `wrap` : `boolean` (tableau : retour à la ligne des titres et textes) ; `icons` : `boolean` (Kanban, liste, galerie, calendrier, flux : `false` masque l’icône des pages ; absent : affichée) ; `hiddenGroups` : `string` (Kanban : groupes masqués, noms d’options encodés en URI séparés par des virgules, nom vide pour « Sans … ») ; `cover` : `string` `none`, `page-cover`, `page-content` ou identifiant d’une propriété Fichiers (galerie : aperçu de la carte, première image de la propriété ; absent : la couverture, sinon le contenu) ; `scale` : `enum` `month` (défaut), `week` (calendrier, chronologie), `quarter`, `year` (chronologie) ; `template` : `page` (modèle par défaut de la vue, une page de la base avec `template: true`) |

Le libellé `[…]` d’une directive est conservé par l’éditeur pour tous les blocs ; il ne peut contenir ni `]` ni saut de ligne.

Le type `source` accepte une adresse `http(s)` ou un fichier importé du coffre, `attachments/<empreinte>-<nom>`, servi en local et lisible par Obsidian.

## Garanties

- **Aucune perte** : une directive inconnue, mal placée ou invalide est affichée comme bloc conservé et réécrite à l’identique. `validate()` décrit le problème sans modifier l’arbre.
- **Aller-retour** : `stringify(parse(texte))` redonne la forme canonique, et `parse(stringify(arbre))` redonne le même arbre. Chaque bloc a un test d’aller-retour dans [`tests/unit/fotionmark.test.ts`](../tests/unit/fotionmark.test.ts) et dans l’éditeur ([`tests/unit/engine.test.ts`](../tests/unit/engine.test.ts)).

## API

```ts
import { parse, stringify, validate, blocks, defineBlock, readAttributes } from './engine/fotionmark';

const document = parse(source);        // { frontmatter?, children: FotionNode[] }
const problems = validate(document.children); // { severity: 'error' | 'warning', path, message }[]
const text = stringify(document);
```

Nœuds : `markdown` (texte Markdown brut), `block` (conteneur et ses enfants), `leaf` (directive d’une ligne).

## Bases de données

Décidé le 7 novembre 2026. Une base n’est pas un bloc : c’est une **page** dont l’en-tête déclare le schéma, et ses **lignes sont des pages**.

```markdown
projets.md                                  lancement.md
---                                         ---
title: Projets                              title: Lancement
database:                                   parent: projets.md
  properties:                               status: En cours
    - id: status                            due: 2026-11-20
      name: Statut                          tags: [Urgent, Client]
      type: status                          ---
    - id: due
      name: Échéance                        Contenu de la ligne…
      type: date
    - id: tags
      name: Étiquettes
      type: multi-select
      options:
        - { name: Urgent, color: red }
---

::database-view[Tableau]
```

- **Description** : `database.description`, texte facultatif affiché sous le titre de la base.
- **Ordre manuel** : `database.order` liste les identifiants des lignes dans l’ordre voulu (une vue sans tri le suit ; les lignes absentes de la liste viennent ensuite) ; jamais de clé d’ordre dans les lignes.
- **Schéma** : `database.properties` est une liste ordonnée `{ id, name, type, options? }`. `id` (`[a-z][a-z0-9-]*`) est stable et ne se renomme jamais ; `name` est le libellé visible. Les clés propres à la page (`title`, `icon`, `parent`, `database`…) sont réservées. Types v1 : `text`, `number`, `select`, `multi-select`, `status`, `date`, `checkbox`, `url`, `email`, `phone`, `created` (date de création : lue dans la clé `created` de la page, écrite une seule fois à sa création, vide pour les fichiers plus anciens), `edited` (dernière modification : lue depuis la date du fichier, jamais écrite dans la ligne), `rollup` (agrégation : `rollup: { relation, property, calc }` dans le schéma, `property` vaut `title` pour le nom, `calc` vaut `original` ou un calcul de pied de tableau ; jamais écrite dans la ligne), `formula` (expression dans la clé `formula` du schéma ; résultat calculé, jamais écrit dans la ligne), `relation` (liste YAML d’identifiants de pages `….md`, base liée dans `target` du schéma ; `reciprocal` nomme la propriété d’en face, déclarée des deux côtés : chaque lien s’écrit dans les deux bases), `files` (liste YAML de `attachments/…` ou d’adresses http(s), une seule valeur acceptée aussi ; tout autre schéma est conservé et signalé), `unique-id` (numéro entier dans la ligne, `prefix` facultatif `[A-Za-z0-9]{1,10}` et compteur `next` dans le schéma ; affiché `PRÉFIXE-12`). Une option a un `name` et une `color` de la palette ; un statut sans options reçoit « Pas commencé / En cours / Terminé ». Un `number` peut porter `format` : `number` (défaut), `comma`, `percent`, `euro`, `dollar` ; seul l’affichage change, la ligne garde un nombre simple. Un `date` peut porter `dateFormat` : `full` (défaut, « 20 novembre 2026 »), `dmy` (20/11/2026), `ymd` (2026/11/20), `relative` (Aujourd’hui, Demain, Hier, sinon complet) ; la valeur reste ISO 8601 ; un intervalle s’écrit `2026-11-20/2026-11-22` (deux jours, ou deux dates avec heure, dans l’ordre), trié et filtré sur son début. `display` : `bar` ou `ring` (absent : le nombre) et `divideBy` (défaut 100) affichent une barre ou un anneau rempli à valeur ÷ `divideBy`.
- **Lignes** : toute page dont `parent` est la base. Le titre de la ligne est son `title`. Chaque valeur est une clé YAML de premier niveau nommée par l’`id` de la propriété : chaîne, nombre, booléen, liste (sélection multiple) ou date ISO 8601. Une cellule vide n’écrit pas de clé.
- **Vues** : `::database-view{layout=board groupBy=status}` ; les réglages d’une vue sont des attributs de sa directive. `::database-view` dans la page de la base (base pleine page) ou dans n’importe quelle page avec `src` (base en ligne, vue liée). Plusieurs vues d’une même base ne dupliquent rien.
- **Vues en onglets** : `:::database-views` regroupe des lignes `::database-view`, une par onglet, dans l’ordre affiché ; le libellé d’une vue est le nom de son onglet et chaque vue garde ses propres réglages. L’onglet ouvert n’est pas enregistré. Une vue seule s’écrit sans conteneur.
- **Filtres et tris** : `filter="status = \"En cours\" and due < today and tags contains Urgent and note is empty"` — règles jointes toutes par `and` (ET) ou toutes par `or` (OU : une ligne est gardée si une règle au moins la retient, une règle sans valeur est alors ignorée) ; mélanger `and` et `or` demande un groupe entre parenthèses entourées d’espaces : `status = Fait or ( prix > 10 and tags contains Urgent )` ; sans groupe, l’expression est conservée et ignorée. Une valeur contenant une parenthèse s’écrit entre guillemets. Opérateurs `=`, `!=`, `<`, `>`, `<=`, `>=`, `contains`, `not contains`, `is empty`, `is not empty` ; `today` vaut la date du jour, et `yesterday`, `tomorrow`, `last-week`, `next-week`, `last-month`, `next-month` en sont décalés (le filtre suit le calendrier) ; `title` désigne le nom de la ligne ; comparaison insensible à la casse et aux accents. `sort="due:desc,title:asc"` : priorité de gauche à droite, valeurs vides en dernier dans les deux sens, Sélection et Statut triés dans l’ordre des options. Une règle sans valeur n’exclut rien ; une règle sur une propriété inconnue est ignorée et conservée ; une expression illisible est conservée et ignorée. La recherche d’une vue n’est pas enregistrée.
- **Formules** : `prop("Nom de propriété")` lit une valeur de la ligne ; opérateurs `+ - * / % ^`, `== != < > <= >=`, `and or not`, `test ? oui : non` ; fonctions `if`, `and`, `or`, `not`, `empty`, `concat`, `format`, `length`, `contains`, `round`, `floor`, `ceil`, `abs`, `sum`, `min`, `max`, `now`, `today`, `dateAdd(date, n, "days")`, `dateBetween(fin, début, "days")` (unités `minutes`, `hours`, `days`, `weeks`, `months`, `quarters`, `years`). Un nombre vide vaut 0 ; une relation se lit comme la liste de ses pages, chacune valant son titre dans un texte ; `page.prop("Nom")` lit une propriété de la page liée. `a.f(b)` s’écrit aussi `f(a, b)` ; `[a, b]` est une liste ; `map`, `filter`, `find`, `findIndex`, `some`, `every`, `count` et `sort` calculent pour chaque élément, nommé `current` (son rang : `index`) ; `let(nom, valeur, résultat)` et `lets` nomment des valeurs ; `&&`, `||` et `!` valent `and`, `or` et `not`. Le champ de formule liste toutes les fonctions (`formulaHelp`). Un résultat de plus de 200 000 caractères ou éléments, ou un calcul de plus de 300 000 étapes par ligne, affiche une erreur. Une formule peut en lire une autre ; un cycle affiche une erreur. Renommer une propriété met à jour les formules de sa base, et les `.prop("…")` qui la lisent depuis une autre page si aucune autre base n’a de propriété de ce nom ; sinon rien n’est deviné, et la formule affiche « introuvable ». Filtres, tris, recherche, calculs de pied de tableau et export CSV lisent le résultat d’une formule ou d’une agrégation (nombre, date ou texte ; vide en cas d’erreur, vrai et faux valent « Oui » et « Non »).
- **Changement de type** : chaque valeur est convertie comme dans Notion (texte → sélection, « 3,5 » → nombre…) ; une valeur non convertible reste telle quelle dans la ligne. Supprimer une propriété la retire du schéma, ses valeurs restent dans le YAML des lignes.
- **Sans perte** : une propriété de type inconnu ou mal formée est ignorée par la vue, signalée, et conservée dans le fichier ; une valeur qui ne correspond pas à son type est affichée comme conservée et jamais réécrite tant que l’utilisateur ne la change pas. Les autres clés YAML d’une ligne (écrites par Obsidian, par exemple) restent intactes.

API : `readDatabase`, `readCell`, `writeCell`, `convertValue`, `addProperty`, `updateProperty`, `removeProperty`, `newPropertyId` dans [`database/properties.ts`](../engine/fotionmark/database/properties.ts) ; `parseFilter`, `writeFilter`, `parseSort`, `writeSort`, `operatorsFor`, `queryRows` dans [`database/query.ts`](../engine/fotionmark/database/query.ts).

## Feuille de route

Prochains blocs, dans l’ordre : dispositions de vues (kanban, galerie, liste, calendrier, chronologie), filtres et tris, intégrations (`::embed`, iframe isolée sans requête avant activation), HTML isolé, boutons, dates et mentions en ligne. Les formats déjà présents avant FotionMark — listes dépliantes `<details>`, encadrés `> [!NOTE]`, couleurs `<span data-fotion-color>`, tableaux `data-fotion-table` — restent lus ; leur migration vers des directives sera proposée avec une lecture de l’ancien format.

## Conventions

Ces règles s’appliquent à chaque nouvelle fonctionnalité Notion portée en FotionMark.

### Ajouter un bloc

1. **Déclarer** le bloc dans `engine/fotionmark/blocks/<famille>.ts` avec `defineBlock` : nom, forme, version, description, attributs typés, contenu, parent.
2. **Enregistrer** la déclaration dans `blocks/index.ts`. Le registre refuse un doublon ou une référence à un bloc absent.
3. **Lier l’éditeur** dans `engine/document/<famille>.ts` avec `fotionmarkNode(déclaration, { content, html })`, puis l’ajouter à `documentExtensions()`. Aucune analyse ni écriture de texte n’est réécrite à la main.
4. **Vue** : si le bloc est interactif (base, kanban, intégration), créer la vue dans `ui/features/<famille>/` et la brancher sur le nom du bloc ; sinon le HTML de l’éditeur suffit.
5. **Commande** : ajouter l’entrée du menu / dans `engine/operations/slash-commands.ts` (catalogue) et son action dans l’éditeur.
6. **Prouver** : aller-retour et validation dans `tests/unit/fotionmark.test.ts`, aller-retour dans l’éditeur dans `tests/unit/engine.test.ts`, scénario navigateur dans `tests/e2e/`, et mise à jour du vocabulaire ci-dessus.

### Nommage

- Blocs : `kebab-case`, en anglais, uniques, **jamais renommés** une fois publiés (`columns`, `database-view`).
- Attributs : `camelCase` en anglais (`groupBy`, `showTitle`). Les libellés visibles restent dans l’interface, en français.
- `id` est réservé à tous les blocs : identifiant stable `[a-z0-9-]` pour les liens vers un bloc et les blocs synchronisés.
- `database.subItems` et `database.dependencies` nomment chacune une relation de la base vers elle-même (« Élément parent », « Bloqué par ») ; `dependencyDate` est la propriété Date que les dépendances décalent (sinon la première). Désactiver retire la clé, jamais la relation ni ses liens. Une page dont le parent n’est pas affiché reste visible au premier niveau.
- `database.automations` liste ce que la base fait seule : `id`, `name`, `on` (`created` ou `edited`), `property` (la valeur surveillée, sinon toutes), `filter` (la condition), `do` (des lignes `::edit-page` et `::add-page`, où « cette page » est la page concernée) et `off: true` quand elle est éteinte. Une entrée illisible est conservée et ignorée.
- Une propriété de type `button` garde ses actions dans `do`, écrites comme dans `database.automations`, avec en plus `::open` et `::confirm`. Elle n’a pas de valeur dans les pages ; « cette page » est la ligne où l’on clique.
- Dans la condition d’une action, d’une automatisation ou d’une question, `id = ""` veut dire « vide » ; dans le filtre d’une vue, une règle sans valeur est encore en cours d’écriture et ne filtre rien.
- **Modèle, bouton ou automatisation** : un modèle remplit une nouvelle page quand on le choisit ; un bouton exécute ses actions quand on clique, et peut poser une question, ouvrir ou insérer ; une automatisation s’exécute sans personne, à la création ou à la modification d’une page dans Fotion. Ce qu’elle écrit n’en déclenche aucune autre.
- `set` écrit des valeurs avec la syntaxe des filtres, limitée à `=` et `and` : `statut = Fait and due = today`. Une valeur vide efface, `this` désigne la page du bouton dans une relation, et `"=prop(…)"` est une formule lue sur la page modifiée. Tout est vérifié avant la première action ; un filtre ou une valeur illisible arrête le bouton.
- `:::synced{id=…}` est un contenu partagé et `:::synced{src=page.md#id}` une de ses copies ; chacun porte le texte entier. Une modification faite dans Fotion est écrite dans toutes les pages concernées. Si une copie est modifiée hors de Fotion, le texte de l’origine est affiché à l’ouverture et remplace celui de la copie à l’enregistrement suivant. Un identifiant généré (`s-` et dix caractères) suit le bloc déplacé dans une autre page.
- Fichiers : un fichier par famille de blocs, en `kebab-case`. Pas de dossier `utils` ou `helpers`.

### Attributs

- Toujours typés : `string`, `enum`, `number`, `boolean`, `percent`, `url`, `page`, `date`, `source`. Un nouveau type s’ajoute dans `schema/attributes.ts` avec ses tests.
- Une valeur égale au défaut n’est jamais écrite ; les guillemets ne sont écrits que si nécessaire. Une même donnée a donc une seule écriture.
- Un attribut inconnu est **conservé** et signalé par un avertissement : un fichier écrit par une version plus récente ne perd rien.
- Une valeur invalide est une **erreur** : le bloc n’est pas interprété, il est affiché comme bloc conservé et réécrit à l’identique. Un enfant en erreur est conservé seul, sans invalider son parent.

### Données et présentation

- Un bloc décrit une **configuration** (quelle vue, quel tri, quelle largeur), pas des données volumineuses.
- Les données qui grandissent vivent dans des pages : une base de données est une page dont les lignes sont ses pages enfants (`parent`), une ligne est une page et ses propriétés sont son en-tête YAML. Les modèles sont des pages d’un sous-dossier de la base. Les blocs y font référence (`src`), ils ne les recopient pas.
- Le moteur produit un HTML sémantique (`data-fotionmark`, `data-attributes`, classe `fm-<bloc>`) sans style ; les styles et interactions sont dans `ui/`.

### Versions et compatibilité

- FotionMark v1 n’accepte que des évolutions **additives** : nouveaux blocs, nouveaux attributs optionnels, nouvelles valeurs d’énumération.
- Changer le sens d’une syntaxe, renommer un bloc ou un attribut exige d’incrémenter `version` dans la déclaration et d’ajouter une migration `engine/fotionmark/migrations/<bloc>-<de>-<vers>.ts`, testée, appliquée à la lecture. Le fichier n’est réécrit qu’à la prochaine modification de la page.
- Une page peut déclarer `fotionmark: 1` dans son en-tête ; sans déclaration, la version 1 s’applique.

### Performance et sécurité

- L’interpréteur lit chaque ligne une fois ; les expressions régulières sont ancrées et sans retour arrière coûteux. Un document de plusieurs milliers de blocs doit rester interactif.
- Les vues lourdes (bases, graphiques) se chargent à la demande (`import()` dynamique) et lisent les données par l’API locale, page par page, jamais en lisant tout le coffre de façon synchrone.
- `url` n’accepte que `http(s)` et `mailto`. Les intégrations et le HTML s’affichent dans une iframe isolée (`sandbox`), sans aucune requête réseau avant que l’utilisateur l’active.

