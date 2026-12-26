# Décisions de format en attente

Ces choix touchent ce qui est écrit dans les fichiers `.md` du coffre. Une syntaxe publiée ne se renomme plus (voir *Versions et compatibilité* dans [FOTIONMARK.md](FOTIONMARK.md)). Rien de ce qui suit n’est implémenté avant ta validation. Pour chacun : le besoin, les options, la recommandation.

## D1 — Date de création d’une page (FN-196, FM-064)

**Besoin.** La propriété « Date de création » et l’ordre de numérotation des ID ont besoin de la date de naissance d’une page. Le coffre enregistre par renommage atomique : la date du fichier change à chaque sauvegarde, on ne peut donc pas la lire sur le disque.

- **A. Clé `created: 2026-11-21T10:42:00Z` dans l’en-tête YAML**, écrite une fois à la création, jamais modifiée ensuite. Les pages existantes sans clé : rien n’est inventé, la propriété reste vide.
- B. Nom aligné sur un outil existant (`date created`, `created_at`…).
- C. Ne rien écrire et renoncer à la propriété.

**Recommandation : A.** Court, lisible dans Obsidian (propriété de date native), réservé comme `title` ou `icon`.

**Appliqué par l’agent le 26 décembre 2026, à confirmer : A.**

## D2 — Intervalle de dates (FN-188, FM-062)

**Besoin.** Une propriété Date avec date de fin (« du 20 au 22 »), utile aussi aux calendriers sur plusieurs jours et à la future vue chronologie.

- **A. Intervalle ISO 8601 en une chaîne : `2026-11-20/2026-11-22`** (heures possibles : `2026-11-20T09:00/2026-11-20T11:00`).
- B. Objet YAML `{ start: 2026-11-20, end: 2026-11-22 }`.
- C. Deux propriétés liées (début, fin).

**Recommandation : A.** Norme ISO, une seule valeur par propriété, tri et filtre simples (sur le début). Obsidian l’affiche comme texte ; B serait aussi illisible pour Obsidian et plus lourd.

**Appliqué par l’agent le 26 décembre 2026, à confirmer : A.**

## D3 — Position verticale de la couverture (FN-150)

**Besoin.** Repositionner l’image de couverture et garder son cadrage.

- **A. Clé réservée `coverPosition: 35`** (pourcentage vertical, 50 par défaut, non écrite à 50).
- B. Réutiliser la convention du plugin Obsidian *Banners* (`banner_y: 0.35`).
- C. Ne pas proposer le repositionnement.

**Recommandation : A**, sauf si la compatibilité avec *Banners* t’importe (alors B pour la position, et `banner` pour l’image).

**Appliqué par l’agent le 26 décembre 2026, à confirmer : A.**

## D4 — Plusieurs vues d’une base dans un bloc à onglets (FN-202)

**Besoin.** Le bloc de base de Notion porte plusieurs vues (Tableau, Kanban…) en onglets ; aujourd’hui un bloc = une vue.

- **A. Conteneur `:::database-views` regroupant des `::database-view` (un onglet chacun)**, l’onglet actif non enregistré.
- B. Attribut `tabs` sur une vue, listant d’autres vues par identifiant.
- C. Garder une vue par bloc (les vues liées suffisent).

**Recommandation : A.** Lisible, chaque vue garde tous ses attributs actuels, un ancien fichier (vues seules) reste valide.

**Appliqué par l’agent le 26 décembre 2026, à confirmer : A.**

## D5 — Formules (FM-079, FN-195)

**Besoin.** Le type Formule de Notion.

- **A. Sous-ensemble du langage Notion 2.0** : propriétés `prop("Nom")`, opérateurs, `if`, `and/or/not`, `concat`, `length`, `round`, `dateAdd`, `dateBetween`, `now`, `format` ; expression stockée dans le schéma, résultat jamais écrit.
- B. Expressions JavaScript limitées.
- C. Pas de formules pour l’instant.

**Recommandation : A**, en commençant par cette liste courte, évaluée sans `eval`.

**Appliqué par l’agent le 26 décembre 2026, à confirmer : A**, livré dans `engine/fotionmark/database/formula.ts` (objectif « je veux tout » : la recommandation, purement additive, est appliquée).

## D6 — Blocs synchronisés (FM-085, FN-081)

Proposition déjà écrite dans [FOTIONMARK_TODO.md](FOTIONMARK_TODO.md) : origine `:::synced{id=…}`, copies `::synced{src=page.md#id}`. **Recommandation : valider telle quelle.**

**Appliqué par l’agent le 26 décembre 2026, à confirmer, avec un changement** : une copie est aussi un conteneur, `:::synced{src=page.md#id}`, qui porte son texte. Une ligne sans texte aurait laissé la copie vide dans Obsidian et perdue avec son origine (FM-086). Contrepartie : le texte est répété dans chaque fichier, et l’origine fait foi si un fichier est modifié hors de Fotion.

## D7 — Directives en ligne (FM-010)

Forme `:nom[libellé]{attributs}` (remark-directive) pour les mentions et couleurs, à arbitrer face au `:` ordinaire (heures, `:smile:`). **Recommandation : reporter** — les formes actuelles (liens et `<span>`) fonctionnent et restent lisibles dans Obsidian.

## D8 — Rétention de l’historique `.history/` (FN-320)

**Besoin.** Chaque enregistrement garde la version précédente dans `vault/.history/` ; rien n’est jamais effacé, le dossier grossit sans limite.

- **A. Garder les 50 dernières versions par page et toutes celles des 7 derniers jours**, le reste effacé au fil des enregistrements.
- B. Garder 30 jours, quel que soit le nombre (comme l’historique des versions de Notion en offre payante).
- C. Ne rien effacer ; afficher la taille de l’historique dans « Mes fichiers » avec un bouton de nettoyage manuel.

**Recommandation : C d’abord** (aucune donnée effacée sans geste de l’utilisateur), A ensuite si le dossier devient gênant. Rien n’est implémenté sans ton accord : c’est une suppression.

## D9 — Choisir le coffre depuis l’interface (FN-314, FN-162)

**Besoin.** Le dossier du coffre se choisit aujourd’hui au lancement (`FOTION_VAULT`, sinon `vault/`). Le choisir depuis l’application suppose que le serveur local accepte de changer de dossier : c’est lui donner le droit d’écrire où on le lui demande.

- **A. Liste de coffres déclarés au lancement** (`FOTION_VAULTS=chemin1:chemin2`), choisis dans l’interface ; le serveur n’ouvre jamais un dossier hors de cette liste.
- B. Sélecteur de dossier libre dans l’interface, mémorisé dans un fichier de réglages hors coffre (`~/.config/fotion/settings.json`).
- C. Garder le choix au lancement seulement.

**Recommandation : A.** Plusieurs coffres sans élargir ce que la page web peut demander au serveur ; B seulement avec une confirmation explicite à chaque nouveau dossier.

## D10 — Petites extensions du schéma des bases et des vues

Chacune ajoute une clé ou une valeur aux fichiers ; rien de plus n’est écrit sans ton accord. Une ligne par point, recommandation entre parenthèses.

- **Vue — `icons=false`** (déjà implémenté, à confirmer) : masque l’icône des pages dans Kanban, liste, galerie, calendrier, flux ; absent = affichée. *(Garder.)*
- **Calculs de dates `earliest`, `latest`, `range`** (déjà implémentés, à confirmer) : nouvelles valeurs de `calc` et du calcul d’un cumul. *(Garder.)*
- **Relation — `limit: 1`** (FN-227) : une seule page liée, comme « Limite : 1 page » de Notion. *(Ajouter.)*
- **Nombre — `currency`** (FN-183) : code ISO (`EUR`, `USD`, `GBP`, `CHF`, `JPY`…) au lieu des seuls formats `euro`/`dollar` ; et **`precision`** (0 à 6 décimales). *(Ajouter ; `euro`/`dollar` restent lus.)*
- **Nombre affiché en barre ou anneau — `color`** et **`showNumber: false`** (FN-184). *(Ajouter.)*
- **Fichiers inutilisés** (FN-313) : les supprimer depuis « Mes fichiers » — après confirmation, vers une corbeille de fichiers `attachments/.trash/` ou définitivement ? *(Corbeille.)*

## D11 — Images distantes : charger tout de suite ou après accord (FM-092)

**Constat.** Intégrations, vidéos et signets n’envoient aucune requête avant un clic (testé). Mais une image `![](https://…)` ou une couverture `https://…` se charge dès l’ouverture de la page, comme dans Notion : une page importée peut ainsi signaler son ouverture à un site tiers (pixel de suivi).

- **A. Garder le comportement de Notion** : les images distantes s’affichent tout de suite.
- B. Les afficher après un clic « Afficher l’image de example.com », comme les intégrations ; mémoriser l’accord par site.
- C. Proposer d’importer l’image dans le coffre (copie locale) au premier affichage.

**Recommandation : B pour les pages importées, A pour les images ajoutées soi-même**, ou B partout si la confidentialité prime — à toi de trancher.

## D12 — Clés ajoutées par l’agent sans validation préalable, à confirmer

D1 à D6 et les clés ci-dessous ont été livrés le 26 décembre 2026 d’après l’objectif « je veux tout », sans que chaque choix ait été validé un par un. Toutes sont facultatives : un fichier qui ne les utilise pas ne change pas. Les retirer plus tard laisserait sans effet ce qui a été réglé avec elles.

- **Schéma d’une base** : `database.subItems`, `database.dependencies`, `database.dependencyDate` ; `database.automations` ; type de propriété `button` avec sa clé `do`.
- **Vues** : `labels`, `help`, `showIf`, `thanks`, `closed` (formulaire) ; `subGroupBy`, `groupDate` ; valeurs `quarter` et `year` de `scale` ; `groupBy` regroupe aussi le tableau, la liste, la galerie et la chronologie ; groupes de filtres entre parenthèses.
- **Blocs** : `add-page`, `edit-page`, `open`, `confirm` dans un `button`.
- **Formules** : listes, `let`, méthodes `a.f(b)` et `page.prop("…")`.
