# TODO — Fonctionnalités Notion et adaptation Markdown

Référence de travail : **30 octobre 2026** · État du code : **Fotion 0.2.0**.

Voir [le périmètre et les règles de validation](README.md) et [les sources officielles](NOTION_REFERENCE.md).

Chaque case décrit un résultat à implémenter ou à vérifier, pas une promesse de parité déjà obtenue. Les critères détaillés sont notre découpage de travail ; leur formulation ne constitue pas une spécification interne de Notion.

**Légende :** `[x]` = résultat étroit vérifié dans le code/tests ; `[ ] [PARTIEL]` = base existante, parité non acquise ; `[ ]` = à faire/à vérifier. Les priorités et exclusions s’appliquent à toute la section.

## 01. Pages et arborescence — P0

Références : [S01](NOTION_REFERENCE.md#s01), [S02](NOTION_REFERENCE.md#s02), [S15](NOTION_REFERENCE.md#s15).

- [x] **FN-001** Créer une page vide à la racine avec un identifiant stable et un titre éditable : la page est écrite vide, garde son identifiant une fois nommée, et le titre a le focus ; Entrée passe aussitôt au texte, aussi dans l’aperçu latéral ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-002** Créer une sous-page depuis la barre latérale, le document et la commande /page ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-003** Renommer une page sans casser ses références entrantes : mentions et blocs « lien vers une page » prennent le nouveau nom ; un lien Markdown ordinaire garde le texte écrit ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-004** Afficher un titre « Sans titre » sans imposer ce texte dans le fichier : aussi dans le fil d’Ariane, qui affichait « Mon espace » ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-005** Imbriquer, déplier et replier des pages à plusieurs niveaux ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-006** Réordonner les pages et déplacer une page vers un autre parent : par glisser-déposer et par « Déplacer vers » ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-007** Refuser une relation parent-enfant cyclique, y compris à travers plusieurs niveaux.
- [x] **FN-008** Déplacer une page à la racine depuis une sous-page : menu de la page → « Déplacer vers » → « Privé » ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-009** Dupliquer une page ; compléter la duplication récursive de ses descendants et médias : la copie emporte ses sous-pages à tous les niveaux (lignes de base comprises), chacune sous la copie de son parent ; les pages de la corbeille ne sont pas copiées ; les médias restent partagés (mêmes fichiers `attachments/`) ([scénario navigateur](../tests/e2e/editor.spec.ts)). Dans les copies, les liens vers les pages copiées (mentions, blocs de lien, vues de base, ordre des lignes, relations) mènent aux copies ; les liens vers des pages hors du sous-arbre restent tels quels.
- [x] **FN-010** Mettre une page en favori et la retirer des favoris : depuis la barre du haut, le menu de la page et la barre latérale ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-011** Réordonner les favoris indépendamment de l’arborescence : glisser un favori au-dessus ou au-dessous d’un autre ; l’ordre est propre au navigateur (comme les favoris par utilisateur de Notion), n’écrit rien dans les fichiers et ne déplace pas la page dans l’arborescence ; un nouveau favori arrive en fin de liste ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-012** Ouvrir une page à partir d’une URL stable, y compris après rechargement direct.
- [x] **FN-013** Copier le lien d’une page ; conserver le contexte de navigation : la page ouverte ne change pas, le lien ouvre la page dans une autre fenêtre ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-014** Ouvrir plusieurs pages en onglets et ouvrir un lien dans un nouvel onglet.
- [x] **FN-015** Ouvrir une page en panneau latéral, aperçu centré ou pleine page : une ligne de base s’ouvre en aperçu ; sa barre propose la pleine page et la bascule aperçu latéral ↔ centré (fond assombri qui ferme au clic), choix gardé par navigateur ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-016** Naviguer dans les ancêtres via le fil d’Ariane : chaque ancêtre s’ouvre d’un clic ; au-delà de trois, le fil se replie comme dans Notion — premier ancêtre, « … » (menu des ancêtres masqués, fermé par Échap), dernier ancêtre ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-017** Revenir à la page précédente ou suivante en conservant position et sélection : Précédent / Suivant rouvrent la page à sa position de lecture et remettent le curseur là où il avait été laissé, prêt pour la saisie, sans faire défiler ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-018** [PARTIEL] Afficher les pages récemment visitées et retrouver une page fermée : l’accueil liste les 12 dernières pages ouvertes ; la recherche vide les montre d’abord (« Visitées récemment »), puis les autres pages par date de modification ([scénario navigateur](../tests/e2e/editor.spec.ts)). Reste : rouvrir un onglet fermé (attend les onglets, FN-014).
- [x] **FN-019** Verrouiller et déverrouiller une page contre les modifications accidentelles.
- [x] **FN-020** Déplacer un bloc vers une page existante ou une nouvelle page : `/moveto` et le menu « Déplacer vers » envoient le bloc vers une page existante, ou vers une nouvelle sous-page nommée par la recherche (« Nouvelle page « … » », Entrée quand aucune page ne correspond) ([scénarios navigateur](../tests/e2e/editor.spec.ts)). Un élément de liste part avec ses sous-éléments et garde son type de liste (numérotée, tâches) à l’arrivée.
- [x] **FN-021** Transformer un bloc en page et réintégrer une page sous forme de blocs : menu du bloc → Transformer en → Page : une sous-page prend le texte du bloc pour titre (le résumé d’un dépliable, dont le corps devient la page ; un autre bloc y part entier) et un lien vers elle prend sa place, un bloc de premier niveau à la fois ([scénario navigateur](../tests/e2e/editor.spec.ts)). Sur un bloc lien vers une page, « Réintégrer la page ici » fait l’inverse : le lien devient un dépliable (titre en résumé, texte de la page dedans) et la page part à la corbeille ; refusé tant qu’elle a des sous-pages. L’aller-retour redonne le fichier à l’identique (même scénario).
- [x] **FN-022** Gérer les liens vers une page supprimée, inaccessible ou déplacée : un lien vers une page de la corbeille est grisé, et un clic propose « Restaurer » dans la notification, qui sort la page de la corbeille et l’ouvre ([scénario navigateur](../tests/e2e/editor.spec.ts)) ; une page introuvable est signalée ; les liens suivent un renommage (identifiant stable). La suppression définitive emporte les sous-pages jetées avec la page (aucune ne reste sans parent) ; la confirmation dit combien de sous-pages partent et combien de pages gardent un lien, qui affichera « Page introuvable ».
- [x] **FN-023** Supprimer/restaurer un sous-arbre avec un comportement explicite pour ses descendants : une page part à la corbeille avec toutes ses sous-pages (et les lignes d’une base) et revient avec elles à la restauration (`descendantIds`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Avant, les sous-pages restaient rattachées à une page jetée. La corbeille n’affiche que le haut de chaque sous-arbre (une recherche retrouve aussi les sous-pages) ; une sous-page restaurée seule alors que son parent reste jeté revient à la racine.
- [ ] **FN-024** Choisir un emplacement lors de la création, duplication, importation ou restauration.

## 02. Saisie et sélection — P0

Références : [S01](NOTION_REFERENCE.md#s01), [S05](NOTION_REFERENCE.md#s05).

- [x] **FN-025** Saisir, modifier et effacer du texte sans perte de sélection ni saut de défilement ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-026** Insérer un paragraphe, scinder un bloc avec Entrée et fusionner avec Retour arrière : au début d’un titre, Retour arrière donne d’abord du texte, puis rejoint le bloc du dessus ; Suppr en fin de bloc remonte le suivant ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-027** [PARTIEL] Reproduire Entrée et Maj+Entrée dans chaque type de bloc et à ses frontières.
- [x] **FN-028** Distinguer sélection de texte, sélection d’un bloc et sélection de plusieurs blocs ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-029** Étendre une sélection avec Maj+clic, Maj+flèches et navigation au clavier ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-030** Sélectionner un ensemble de blocs en traçant un rectangle dans la marge.
- [x] **FN-031** Couper, copier, coller et dupliquer une sélection multibloc.
- [x] **FN-032** Conserver un presse-papiers structuré entre pages et fenêtres de Fotion.
- [x] **FN-033** Coller du texte brut sans styles, et conserver les styles lors du collage riche.
- [ ] **FN-034** [PARTIEL] Normaliser les collages issus de Word, Google Docs, Notion et pages web.
- [ ] **FN-035** [PARTIEL] Transformer un collage Markdown en blocs, sans interpréter les exemples de code comme des commandes.
- [x] **FN-036** Gérer correctement IME, composition, accents, emoji, caractères combinés et RTL : une composition (méthode d’entrée japonaise) n’insère que le texte validé ; un emoji composé s’efface d’un seul retour arrière ; accents et caractères combinés sont gardés tels quels dans le fichier (retour arrière sur « é » combinant retire l’accent, comme le navigateur) ; chaque bloc de texte prend le sens de son texte (CSS `unicode-bidi: plaintext`, arabe et hébreu à droite), sans rien écrire — une première version par attribut `dir` s’écrivait dans les tableaux enregistrés en HTML, corrigé ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-037** Conserver la position du curseur après une sauvegarde, un déplacement ou une conversion : la saisie continue au même endroit après un enregistrement ; ⌘/Ctrl+Maj+↑/↓ déplace le bloc avec le curseur à sa place (avant : le bloc entier restait sélectionné et la touche suivante le remplaçait) ; « Transformer en » depuis le menu du bloc garde le curseur où il était ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-038** Continuer une liste, sortir d’une liste vide, indenter et désindenter avec Tab/Maj+Tab ([scénario navigateur](../tests/e2e/editor.spec.ts), Markdown enregistré vérifié).
- [ ] **FN-039** [PARTIEL] Annuler et rétablir les éditions de l’éditeur.
- [x] **FN-040** Conserver un historique cohérent pour les changements de titre et de propriétés de page : dans le titre, ⌘/Ctrl+Z annule la dernière frappe continue (avant : un caractère à la fois, le champ réécrit à chaque frappe cassant l’historique du navigateur) et ⌘/Ctrl+Maj+Z ou ⌘/Ctrl+Y la rétablit ; changer de page repart d’un historique vide ([scénario navigateur](../tests/e2e/editor.spec.ts)). Hors du texte et de tout champ, ⌘/Ctrl+Z annule le dernier changement d’icône, de couverture, de valeurs de propriétés ou de présentation (pleine largeur, petit texte, police) et ⌘/Ctrl+Maj+Z le rétablit, avec une notification ; des changements rapides du même réglage forment une étape ; dans le texte, ⌘Z reste l’annulation du texte (même fichier de scénarios).
- [x] **FN-041** Regrouper la saisie et les actions en unités d’annulation compréhensibles : la frappe se regroupe ; toute modification des blocs (nouvelle ligne, conversion, fusion, commande /) est sa propre étape, séparée de la frappe d’avant et d’après — avant, une demi-seconde de saisie rapide fusionnait ligne, conversion et texte en une seule annulation (`UndoUnits`, détection par les étapes sans parcourir le document ; test unitaire et [scénario navigateur](../tests/e2e/editor.spec.ts)). ⌘/Ctrl+Z juste après un raccourci Markdown (`**gras**`, `# `) rend les caractères tapés au lieu de les effacer (même scénario).
- [x] **FN-042** Gérer une page très longue, un bloc très long et des milliers de blocs sans figer la saisie : sur une page de 3 000 paragraphes, la frappe bloquait ~160 ms par touche (l’index de recherche relisait toute la page) ; l’index attend une pause de 300 ms (immédiat à l’ouverture de la recherche) et la frappe ne bloque plus ([scénario navigateur](../tests/e2e/editor.spec.ts) mesurant les tâches longues). L’ouverture d’une telle page passe de 3,2 s à 0,5 s : les tokenizers de blocs (encadré, dépliable, directives, formules, HTML, notes, tableaux, tâches) relisaient tout le reste du texte à chaque paragraphe — lecture quadratique, 41 s pour 3 000 paragraphes avec un tableau en Node ; ils ne regardent plus que le paragraphe courant (`withinParagraph`, test unitaire de linéarité). La frappe coûte ~3 ms par touche, enregistrement compris. Un seul paragraphe de 120 000 caractères s’ouvre en 0,9 s et la frappe y coûte ~15 ms par touche, sans blocage (scénario mesurant les tâches longues).
- [x] **FN-043** Afficher un état utilisable pendant le chargement, la restauration ou une erreur de document : « Ouverture de votre espace… » pendant le chargement ; si le coffre ne peut pas être lu, un message l’explique (rien n’est modifié sur le disque) avec « Réessayer », au lieu de l’espace vide qui invitait à créer une première page ; un brouillon non enregistré est récupéré et signalé ; une erreur d’enregistrement garde la page éditable avec « Exporter ma copie » et « Réessayer » ([scénario navigateur](../tests/e2e/editor.spec.ts)). Pendant la restauration d’une version, le bouton affiche « Restauration… », les versions et la fermeture sont désactivées (Échap compris) jusqu’à la fin (même fichier de scénarios).

## 03. Mise en forme et commandes — P0

Références : [S01](NOTION_REFERENCE.md#s01), [S03](NOTION_REFERENCE.md#s03), [S05](NOTION_REFERENCE.md#s05).

- [x] **FN-044** Appliquer et retirer gras, italique, souligné, barré et code en ligne : par la barre et au clavier ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-045** Gérer les combinaisons de marques et les états mixtes dans une sélection : une sélection en partie en gras montre Gras non enfoncé ; un clic met tout en gras, un second retire de tout ; les marques se combinent (gras + italique) ; les boutons exposent leur état (`aria-pressed`) ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-046** Créer, modifier et supprimer un lien avec un formulaire contextuel : `exemple.fr` et `nom@exemple.fr` sont complétés ; sans sélection, l’adresse ou le titre de la page est écrit ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-047** Ouvrir/copier un lien, afficher sa destination et détecter les liens internes : un clic ouvre un lien web dans un nouvel onglet ; au survol, son adresse avec « Copier » et « Modifier » ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-048** [PARTIEL] Appliquer les couleurs de texte et de fond proposées par la référence.
- [x] **FN-049** Mémoriser la dernière couleur et fournir son raccourci : ⌘/Ctrl+Maj+H, gardée après rechargement ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-050** Supprimer toute la mise en forme d’une sélection ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-051** Afficher la barre de formatage au-dessus d’une sélection de texte : pas de barre quand aucun mot n’est sélectionné ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-052** Ouvrir le menu / et filtrer les commandes par nom et alias ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-053** Parcourir le menu / avec les flèches, valider avec Entrée et fermer avec Échap ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-054** Gérer les commandes récemment utilisées et les catégories selon la version de référence : « Récemment utilisés » en tête ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-055** Ouvrir un sélecteur de blocs avec le bouton + dans la marge ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-056** [PARTIEL] Transformer un bloc sans perdre son texte ; couvrir tous les couples de conversion compatibles. Raccourcis Cmd+Option+0…8 vérifiés sur les 81 couples (texte, titres 1-3, tâches, puces, numérotée, dépliante, code) : texte et gras gardés hors code, une seule annulation rend le bloc d’origine, mêmes refus que le menu (liste ou code ↔ dépliante). Corrigé : un raccourci vers le type de liste ou de code actuel la supprimait ; Texte et Titres ne convertissaient pas une liste dépliante ; une liste convertie en texte demandait deux annulations ; après une annulation, un clic sur le titre d’une liste dépliante faisait perdre le focus à l’éditeur (Cmd+Z sans effet) ([scénario navigateur](../tests/e2e/editor.spec.ts)). Menu « Transformer en » vérifié sur les 110 couples avec citation et encadré : les 98 permis gardent texte et gras (hors code) et s’annulent en une fois ; les 12 grisés sont exactement ceux d’une liste dépliante avec un bloc qui ne peut pas garder son contenu (listes, code, citation, encadré). Reste : la conversion de plusieurs blocs (FN-057) et les blocs avancés (équation, colonnes).
- [x] **FN-057** Convertir plusieurs blocs à la fois et expliquer les conversions impossibles : une sélection de blocs de types différents (titre, puce, citation) change de type d’un coup, gras gardé, et une seule annulation les rend tous ; chaque conversion grisée dit pourquoi dans les termes des blocs concernés (« Une liste dépliante devient du texte ou un titre… », « Seuls un texte ou un titre deviennent une liste dépliante », « Seul un bloc hors d’une liste ou d’une colonne devient une page », « Cette conversion se fait un bloc à la fois ») ; la poignée d’une rangée de colonnes représente toute la rangée : ses conversions sont grisées avec la marche à suivre (avant, « Titre 1 » changeait le bloc du curseur et « Page » emportait toute la rangée, quel que soit le bloc pointé) ([scénarios navigateur](../tests/e2e/editor.spec.ts)). Connu : la poignée ne descend pas dans les colonnes ni dans le corps d’une liste dépliante (Notion en donne une à chaque bloc).
- [x] **FN-058** Reconnaître les raccourcis Markdown de tous les blocs pris en charge : `#`, `##`, `###`, `-`, `*`, `+`, `1.`, `[]`, `[x]`, `>`, `"`, ` ``` `, `---`, et `**`, `*`, `` ` ``, `~` dans le texte ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-059** Exposer les actions de suppression, duplication, couleur et déplacement dans / quand la référence les propose.
- [ ] **FN-060** [PARTIEL] Gérer les raccourcis macOS/Windows/Linux avec des libellés adaptés.
- [x] **FN-061** Afficher un compteur de mots et de caractères pour une sélection et une page.

## 04. Catalogue des blocs — P0/P1

Références : [S01](NOTION_REFERENCE.md#s01), [S04](NOTION_REFERENCE.md#s04), [S06](NOTION_REFERENCE.md#s06), [S07](NOTION_REFERENCE.md#s07).

Format FotionMark : [vocabulaire v1](FOTIONMARK_TODO.md#06-vocabulaire-v1-existant--p0p1), [formats hérités](FOTIONMARK_TODO.md#05-formats-hérités--p1), [blocs synchronisés et boutons](FOTIONMARK_TODO.md#09-blocs-synchronisés-boutons-et-automations--p1p2).

- [x] **FN-062** Paragraphe de texte riche ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-063** Titres H1, H2 et H3 ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-064** Listes à puces et listes numérotées ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-065** Tâches cochables avec état conservé lors d’un déplacement ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-066** Numérotation continue, reprise et niveaux de listes imbriquées : 1, a, i selon le niveau ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-067** Citations, y compris plusieurs paragraphes ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-068** Séparateur horizontal ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-069** [PARTIEL] Encadrés : icône et couleurs personnalisables ; terminer conversions et variantes d’icônes.
- [ ] **FN-070** [PARTIEL] Listes dépliantes : terminer sélection, édition du résumé et interactions imbriquées.
- [x] **FN-071** Titres dépliants H1/H2/H3.
- [ ] **FN-072** [PARTIEL] Blocs de code : compléter langues, coloration syntaxique, copie et retour à la ligne.
- [x] **FN-073** Équations mathématiques en bloc et en ligne avec édition et erreurs lisibles.
- [x] **FN-074** Tableaux simples : compléter en-têtes, déplacements et sélection des cellules : lignes et colonnes ajoutées, supprimées et déplacées d’un cran, les en-têtes gardant leur place ; une plage de cellules tirée à la souris se vide d’un coup ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-075** Colonnes de contenu avec création par dépôt latéral : à côté d’un bloc, au bout d’une rangée ou entre deux colonnes, aussi depuis une liste ou une autre colonne ([tests](../tests/unit/columns.test.ts), [scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-076** Redimensionnement, réorganisation et suppression des colonnes : la largeur suit le pointeur et Échap annule ; une colonne se déplace par le menu ⋮⋮ (« Déplacer la colonne à gauche/droite ») ou en glissant son seul bloc ; une colonne vidée disparaît ([tests](../tests/unit/columns.test.ts), [scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-077** Table des matières liée aux titres et mise à jour après renommage.
- [x] **FN-078** Lien vers une page sous forme de bloc ; distinct d’une vraie sous-page.
- [ ] **FN-079** Mentions de pages, dates, personnes et références de base de données.
- [x] **FN-080** Fil d’Ariane insérable dans le contenu.
- [x] **FN-081** Blocs synchronisés avec origine, occurrences et désynchronisation : modifiables depuis chaque page, aperçu compris ([tests](../tests/unit/synced.test.ts), [scénarios navigateur](../tests/e2e/editor.spec.ts)). Limite : un bloc synchronisé placé dans une liste, une citation ou un encadré n’est pas suivi d’une page à l’autre.
- [ ] **FN-082** [PARTIEL] Boutons de page avec actions configurables.
- [ ] **FN-083** Modèles de blocs réutilisables selon les mécanismes de la référence.
- [ ] **FN-084** [PARTIEL] Blocs de bases de données intégrées et vues liées : bases en ligne (`/vue tableau`, kanban, liste, galerie, calendrier, graphique) et vues liées (`/vue liée`) ; plusieurs vues en onglets dans un même bloc (FN-202).
- [ ] **FN-085** [PARTIEL] Marque-pages web avec titre, description et aperçu.
- [ ] **FN-086** [PARTIEL] Blocs embarqués : vidéo, audio, PDF et contenus externes compatibles.
- [x] **FN-087** Bloc de fichier téléchargeable.
- [x] **FN-088** Traitement explicite des blocs non reconnus, sans suppression silencieuse.

## 05. Glisser-déposer et manipulation — P0

Références : [S01](NOTION_REFERENCE.md#s01), [S04](NOTION_REFERENCE.md#s04), [S02](NOTION_REFERENCE.md#s02).

- [x] **FN-089** Afficher + et poignée uniquement sur le bloc visé, sans déplacer le contenu ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-090** Distinguer clic sur poignée et début de déplacement par un seuil de mouvement : 6 pixels ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-091** Afficher un aperçu compact du bloc et un repère d’insertion précis ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-092** Déposer un bloc avant ou après un autre bloc ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-093** Déplacer une ligne de liste sans déplacer toute la liste ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-094** Transférer un élément entre listes et préserver son contenu : gras, sous-éléments et état coché compris ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-095** Conserver les marques de texte et l’état coché lors des déplacements testés.
- [x] **FN-096** Faire d’un déplacement une seule étape d’annulation.
- [x] **FN-097** Annuler un déplacement avec Échap, perte de focus et annulation de pointeur ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-098** Défiler automatiquement à l’approche des bords ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-099** Déplacer une sélection de plusieurs blocs dans l’ordre initial : glisser ⋮⋮ d’un bloc sélectionné emporte toute la sélection, déposée avant ou après un autre bloc, dans son ordre, et reste sélectionnée (`moveSelectionTo`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-100** [PARTIEL] Déposer à l’intérieur d’une liste dépliante, citation, encadré ou colonne : le milieu d’un encadré, d’une citation ou d’une liste dépliante (hors quart haut et bas) est surligné et prend le bloc à la fin de son contenu (`dropInside`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)) ; dans une colonne, le bloc se pose avant ou après le bloc visé, ou à la fin sous le dernier (le bord extérieur de la rangée ajoute toujours une colonne) ; reste le choix de la position exacte dans un encadré, une citation ou une liste dépliante.
- [x] **FN-101** Ouvrir automatiquement une cible repliée après un survol prolongé : pendant le glisser d’une page dans la barre latérale, une page repliée qui a des sous-pages, survolée en son milieu 0,7 s, se déplie ; on peut alors déposer parmi ses sous-pages ([scénario navigateur](../tests/e2e/editor.spec.ts)). Le même comportement pour les blocs repliés de l’éditeur reste à faire.
- [x] **FN-102** Former des colonnes avec un dépôt à gauche/droite d’un bloc : un bloc glissé sur le quart droit d’un bloc (ou dans la marge à sa gauche) montre un repère vertical et forme une rangée de deux colonnes (`dropIntoColumns`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)) ; déposé sur le côté d’une rangée de colonnes, le bloc y devient une colonne de plus, à gauche ou à droite (cinq au plus).
- [x] **FN-103** Afficher la différence entre insertion verticale, imbrication et colonne : pendant le glisser d’un bloc, une ligne horizontale marque l’insertion avant/après, une barre verticale la création d’une colonne (quart droit ou marge gauche), un cadre bleu l’imbrication dans un encadré, une citation, un dépliable ou une colonne ([scénarios navigateur](../tests/e2e/editor.spec.ts) : `.block-drop-line`, `.vertical`, `.inside`).
- [x] **FN-104** Déplacer/copier des blocs entre pages via la barre latérale : un bloc glissé par ⋮⋮ sur une page de la barre latérale (rangée surlignée) part à la fin de cette page ; il ne quitte la page d’origine qu’une fois la destination enregistrée ([scénario navigateur](../tests/e2e/editor.spec.ts)). ⌥/Alt maintenu au relâchement copie le bloc au lieu de le déplacer ; une sélection de plusieurs blocs part entière, dans son ordre.
- [x] **FN-105** Faire glisser une pièce jointe depuis le système de fichiers.
- [x] **FN-106** Déposer une image du presse-papiers ou d’un autre navigateur.
- [x] **FN-107** Réordonner et imbriquer des pages dans la barre latérale ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-108** Gérer le dépôt sur les favoris et la corbeille avec un résultat explicite : une page de l’arborescence déposée sur « Corbeille » y part (notification « « Titre » déplacée dans la corbeille » avec « Annuler ») ; déposée sur l’en-tête Favoris, elle y est ajoutée (« ajoutée aux favoris », ou « déjà dans les favoris ») ; la cible survolée est surlignée ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-109** Vérifier souris, pavé tactile, stylet et interactions tactiles.
- [ ] **FN-110** Gérer zoom navigateur, redimensionnement et défilement imbriqué pendant le déplacement.
- [x] **FN-111** Empêcher les pertes de contenu en cas de modification concurrente du document pendant un drag : chaque dépôt (avant/après, sélection, imbrication, colonnes) vérifie que le bloc tenu et la cible sont toujours ceux du document ; si le document a changé entre-temps, rien ne bouge — `dropIntoColumns` ne vérifiait que les positions et pouvait déplacer un autre bloc ([test unitaire](../tests/unit/columns.test.ts)).
- [x] **FN-112** Fournir des commandes clavier de déplacement équivalentes : ⌘/Ctrl+Maj+↑/↓ pour un bloc, un élément de liste ou une sélection de blocs ([scénario navigateur](../tests/e2e/editor.spec.ts)).

## 06. Médias et pièces jointes — P1

Références : [S06](NOTION_REFERENCE.md#s06).

- [x] **FN-113** Insérer une image par URL ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-114** Importer une image locale et copier le fichier dans le coffre.
- [x] **FN-115** Coller une capture d’écran et déposer plusieurs images.
- [x] **FN-116** Redimensionner et aligner une image : la largeur suit le pointeur, dans la page comme dans une colonne ; alignement à gauche, au centre ou à droite ([tests](../tests/unit/columns.test.ts), [scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-117** Ajouter une légende et un texte alternatif : la légende sous l’image, le texte alternatif par « ALT » (le `![…]` du Markdown) ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-118** Remplacer, télécharger et ouvrir une image en grand : « Remplacer » n’est pas proposé sur une page verrouillée ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-119** Recadrer/repositionner lorsque la référence l’autorise.
- [ ] **FN-120** Afficher une galerie de sélection d’images et les sources de couverture disponibles.
- [x] **FN-121** Importer des fichiers avec taille, type, nom et téléchargement : le nom enregistré dans `attachments/` remplace espaces, `#` et `%` par un tiret, le bloc de fichier garde le nom d’origine ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-122** Lire audio et vidéo avec contrôles accessibles : l’avance et le retour rapides demandent des parties du fichier (`Range`) ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-123** Afficher un PDF intégré et permettre son téléchargement : un PDF du coffre s’affiche et se télécharge sous son cadre ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-124** Intégrer les fournisseurs externes observés dans la référence, avec liste de compatibilité datée.
- [ ] **FN-125** [PARTIEL] Afficher les états de chargement, erreur, accès refusé et URL expirée : un fichier absent ou une adresse qui ne répond pas affiche lequel et « Réessayer » (images, vidéos, sons, PDF et fichiers du coffre ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Restent l’état de chargement, les PDF et pages web distants, dont le navigateur ne signale pas l’échec.
- [ ] **FN-126** Autoriser l’ouverture d’un lien sans exécuter de contenu actif non fiable.
- [ ] **FN-127** Conserver les médias après déplacement, duplication, import et export.
- [x] **FN-128** Respecter la confidentialité : aucune requête externe avant qu’un média distant soit utilisé.

## 07. Liens, mentions, recherche — P1

Références : [S08](NOTION_REFERENCE.md#s08), [S09](NOTION_REFERENCE.md#s09), [S10](NOTION_REFERENCE.md#s10).

Format FotionMark : [directives en ligne](FOTIONMARK_TODO.md#02-directives-en-ligne--p1) (mentions de pages et de dates, liens vers un bloc).

- [ ] **FN-129** [PARTIEL] Créer un lien interne avec @, [[ et le menu de lien selon la référence.
- [x] **FN-130** Créer une nouvelle page depuis une recherche de lien sans résultat.
- [ ] **FN-131** [PARTIEL] Afficher les mentions entrantes et les backlinks d’une page.
- [ ] **FN-132** [PARTIEL] Mettre à jour les libellés des références après renommage.
- [x] **FN-133** Afficher un aperçu de page au survol d’une mention : une mention ou un lien vers une page, survolé un instant, montre une carte (icône, titre, premières lignes) ; un clic sur la carte ouvre la page ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-134** Créer une mention de date et interpréter les dates relatives.
- [ ] **FN-135** Définir une heure, un fuseau et un rappel.
- [ ] **FN-136** Afficher les rappels arrivés à échéance et permettre leur modification.
- [x] **FN-137** Rechercher dans le titre et le contenu des pages ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-138** Ouvrir la recherche avec Cmd/Ctrl+P (K hors éditeur) et parcourir les résultats au clavier ; réserver K au lien dans l’éditeur ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-139** Trier les résultats par pertinence, récence et critères de la référence : meilleurs résultats (titre avant contenu), modification ou création, dans les deux sens ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-140** [PARTIEL] Filtrer par parent, type, auteur, dates, espace et emplacement disponibles : emplacement (la page ouverte ou une page de premier niveau, sous-pages comprises) et date de modification ([scénario navigateur](../tests/e2e/editor.spec.ts)). Reste le type ; auteur et espace attendent la collaboration.
- [x] **FN-141** Surligner les occurrences et afficher des extraits pertinents : mots trouvés surlignés dans le titre et l’extrait, casse et accents ignorés ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-142** [PARTIEL] Indexer incrémentalement le coffre sans relire toutes les pages à chaque recherche.
- [x] **FN-143** Rechercher dans la page courante avec navigation entre occurrences : ⌘/Ctrl+F dans l’éditeur ouvre une barre (préremplie avec la sélection courte) ; occurrences surlignées sans tenir compte de la casse, y compris à cheval sur gras ou liens, compteur « n/m », Entrée / Maj+Entrée et flèches pour passer de l’une à l’autre (défilement jusqu’à elle) ; Échap ferme en sélectionnant l’occurrence courante (`findInDoc`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-144** [PARTIEL] Respecter la corbeille, les autorisations et les contenus non indexables.
- [ ] **FN-145** [PARTIEL] Afficher recherches récentes, suggestions et résultats vides.
- [x] **FN-146** Ouvrir les résultats au bon bloc plutôt qu’en haut de page : un résultat trouvé dans le texte s’ouvre sur la première occurrence de la recherche, sélectionnée et centrée à l’écran ; un résultat trouvé par le titre seul s’ouvre comme avant ([scénario navigateur](../tests/e2e/editor.spec.ts)).

## 08. Présentation des pages et navigation globale — P0/P1

Références : [S02](NOTION_REFERENCE.md#s02), [S03](NOTION_REFERENCE.md#s03), [S11](NOTION_REFERENCE.md#s11).

- [x] **FN-147** Ajouter, changer et retirer une icône de page ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-148** [PARTIEL] Choisir emoji, icône monochrome, couleur, image importée ou URL selon la référence.
- [x] **FN-149** Ajouter, changer et retirer une couverture ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-150** Repositionner la couverture et conserver son cadrage : « Repositionner » sur une image de couverture, au glisser ou au curseur clavier, enregistré dans `coverPosition` ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-151** [PARTIEL] Importer une couverture et parcourir une galerie : le menu de couverture propose « Importer une image » (copiée dans `attachments/` du coffre) et un lien d’image http(s) ; la clé `cover` accepte ces valeurs en plus des couvertures intégrées (le serveur refuse tout le reste) ; les cartes de galerie affichent aussi ces couvertures ([scénario navigateur](../tests/e2e/editor.spec.ts), tests du coffre et du moteur). Reste une galerie d’images plus fournie.
- [x] **FN-152** Enregistrer police, petite taille et pleine largeur par page dans le Markdown.
- [x] **FN-153** Appliquer police par défaut, serif et monospace : au titre et au texte ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-154** Basculer entre thème clair et sombre : gardé après rechargement ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-155** Suivre automatiquement le thème système : « Paramètre système » (choix par défaut, comme Notion) dans Paramètres → Apparence suit le système en direct ; Clair ou Sombre le fixent ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-156** Redimensionner et masquer la barre latérale : largeur et état gardés après rechargement ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-157** Afficher temporairement la barre latérale au survol quand elle est masquée : le bord gauche de la fenêtre (ou le bouton « Ouvrir la barre latérale ») la fait apparaître en panneau flottant, qui repart quand le pointeur le quitte ; » l’épingle ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-158** Conserver les états d’arborescence et de défilement entre sessions : les pages dépliées de la barre latérale, son défilement et la position de lecture de chaque page (les 100 dernières pages lues) sont gardés dans le navigateur et reviennent en naviguant comme au rechargement ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-159** Fournir un vrai accueil avec pages récentes, favoris et raccourcis utiles : « Accueil » ouvre une vue à part (fil d’Ariane « Accueil ») — salutation selon l’heure, cartes des pages récemment consultées (12 retenues dans le navigateur, la plus récente d’abord), favoris, et « Commencer » (nouvelle page, rechercher, importer) ; ouvrir une page quitte l’Accueil ([scénario navigateur](../tests/e2e/editor.spec.ts)). « À venir » liste les pages de bases dont une date tombe d’aujourd’hui à dans 7 jours (« Aujourd’hui 09:30 · Échéance », « Demain »…), la plus proche d’abord, 8 au plus. Une page dont le statut est dans le groupe « Terminé » n’y figure plus.
- [ ] **FN-160** Afficher une bibliothèque globale et les sections proposées par la référence choisie.
- [ ] **FN-161** Personnaliser les sections et onglets de navigation quand présents dans cette version de Notion.
- [ ] **FN-162** Changer d’espace de travail/coffre sans mélange de documents.
- [ ] **FN-163** Afficher les raccourcis récents et les options propres au système d’exploitation.
- [ ] **FN-164** [PARTIEL] Configurer langue, fuseau, premier jour de semaine et formats de date : Paramètres → « Premier jour de la semaine » (lundi par défaut, ou dimanche), préférence du navigateur appliquée aux calendriers et au sélecteur de date ([scénario navigateur](../tests/e2e/editor.spec.ts)) ; chaque propriété Date choisit son « Format de date » (Complet, Jour/Mois/Année, Année/Mois/Jour, Relatif ; `dateFormat` dans le schéma, la valeur reste ISO) ; restent langue et fuseau.
- [ ] **FN-165** [PARTIEL] Proposer une aide contextuelle et un catalogue de raccourcis : « ? » ouvre le catalogue complet, par thème (navigation, texte, blocs, raccourcis Markdown, historique), avec ⌘ sur Mac et Ctrl ailleurs ([scénario navigateur](../tests/e2e/editor.spec.ts)) ; reste l’aide contextuelle.

## 09. Bases de données : structure — P1

Références : [S12](NOTION_REFERENCE.md#s12), [S13](NOTION_REFERENCE.md#s13), [S14](NOTION_REFERENCE.md#s14).

Format FotionMark : [format disque des bases](FOTIONMARK_TODO.md#format-disque) — FM-053 à FM-058 sont un préalable à toute interface de base.

- [ ] **FN-166** [PARTIEL] Créer une base pleine page et une base intégrée.
- [ ] **FN-167** [PARTIEL] Créer chaque ligne comme une page éditable avec propriétés et contenu.
- [ ] **FN-168** Distinguer base de données, source de données et vue.
- [ ] **FN-169** [PARTIEL] Relier une source existante sans dupliquer les données.
- [ ] **FN-170** Gérer plusieurs sources lorsque la référence le permet.
- [x] **FN-171** Renommer, décrire, déplacer et dupliquer une base : titre et description de la base, « Dupliquer la base » ; une base est une page, elle se déplace avec « Déplacer vers » (barre latérale ou menu de page) sans changer d’identifiant, ses vues continuent de la désigner.
- [ ] **FN-172** [PARTIEL] Créer, renommer, réordonner, masquer et supprimer des propriétés.
- [x] **FN-173** Changer le type d’une propriété avec aperçu de conversion et protection contre les pertes : les valeurs sont converties (texte, nombre, date, case, options créées au besoin) ; une valeur illisible dans le nouveau type est conservée telle quelle (affichée invalide, remplaçable) ; avant une conversion qui perdrait des valeurs (plusieurs options vers une) ou en laisserait d’illisibles, le menu dit combien et demande « Convertir quand même » ou « Annuler » (`conversionPreview` ; [test unitaire](../tests/unit/fotionmark.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-174** Créer, dupliquer, archiver et supprimer des entrées individuellement ou en lot : « + Nouvelle page », menu de ligne (Dupliquer, Supprimer) et barre de sélection (Dupliquer, Supprimer les lignes cochées) ; « archiver » = la corbeille, comme dans Notion qui n’a pas d’archive distincte pour les pages : une ligne supprimée se restaure ([scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-175** Copier/coller des cellules et des plages de données : des cellules copiées d’un tableur (tabulations, lignes) remplissent le tableau à partir de la cellule où elles sont collées, une mise à jour par ligne ; chaque texte devient une valeur selon la colonne (nombres « 1 250,5 € », dates jj/mm/aaaa ou ISO, Oui/x, options sans tenir compte de la casse) et une valeur impossible laisse la cellule intacte ; les lignes sélectionnées se copient en lignes à tabulations ; une case non cochée s’écrit « Non » (copie et export CSV) ; une valeur seule se colle normalement dans son champ (`cellFromText`, `cellText` ; [tests unitaires](../tests/unit/fotionmark.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)). Les lignes collées en trop créent de nouvelles lignes à la fin de la base, dans l’ordre. Une option inconnue d’une colonne Sélection ou Sélection multiple est créée (couleur suivante), toutes en une seule modification du schéma ; une colonne Statut, aux options rangées par groupe, ignore les noms inconnus.
- [x] **FN-176** Modifier plusieurs entrées en une action : barre de sélection → « Modifier » → une propriété puis une valeur (option, case, texte, nombre, date, ou « Vider ») appliquée à toutes les lignes cochées ; propriétés calculées ou liées exclues ([scénario navigateur](../tests/e2e/database.spec.ts)) ; coller un bloc de cellules modifie aussi plusieurs lignes d’un coup (FN-175).
- [ ] **FN-177** Verrouiller la structure d’une base tout en permettant les éditions autorisées.
- [x] **FN-178** Ouvrir une ligne en aperçu centré, latéral ou pleine page : « Ouvrir » sur une ligne l’affiche en aperçu latéral ou centré (bascule mémorisée, FN-015), avec « Ouvrir en pleine page » ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-179** Conserver les liens entre entrées lors d’une duplication/exportation : à la duplication d’une page ou d’une base, les liens entre pages copiées (relations, ordre, mentions, vues) sont reportés sur les copies ; à l’export ZIP, les liens Markdown entre pages exportées deviennent relatifs ; relations, vues, blocs `::link-to-page`, boutons et automatisations aussi, reliés aux nouvelles pages au réimport ([test](../tests/unit/zip.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-180** Définir une représentation disque documentée pour schémas, vues et propriétés ([FotionMark](FOTIONMARK.md#bases-de-données), FM-053/FM-054/FM-069).
- [x] **FN-181** Reconstituer la base à partir du coffre sans dépendre d’un cache opaque : aucun cache — le schéma est dans l’en-tête YAML de la page de base, chaque ligne est une page fichier dont les valeurs sont des clés YAML, les vues sont des directives dans le texte ; tout est relu des fichiers au chargement et quand un fichier change sur le disque (FN-309), les résultats calculés (cumuls, pieds de tableau, identifiants affichés) ne sont jamais écrits ([FotionMark](FOTIONMARK.md#bases-de-données), [scénarios navigateur](../tests/e2e/editor.spec.ts)).

## 10. Types de propriétés — P1/P2

Références : [S14](NOTION_REFERENCE.md#s14), [S19](NOTION_REFERENCE.md#s19).

Format FotionMark : [écriture YAML de chaque type](FOTIONMARK_TODO.md#types-de-propriétés-écriture-yaml), FM-059 à FM-068.

- [ ] **FN-182** [PARTIEL] Titre et texte riche.
- [ ] **FN-183** [PARTIEL] Nombre et formats numériques, devise, pourcentage.
- [ ] **FN-184** [PARTIEL] Affichage numérique en nombre, barre ou anneau selon la référence.
- [x] **FN-185** Sélection simple avec options ordonnées et colorées : « ⋯ » à côté d’une option change son nom, sa couleur et son ordre, que suivent les tris et les colonnes Kanban ([tests](../tests/unit/fotionmark.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-186** Sélection multiple avec création et fusion d’options : « ⋯ » à côté d’une option la renomme, la fusionne avec une autre, change sa couleur ou la supprime, dans toutes les pages de la base et sans déclencher d’automatisation ; les filtres et formules qui la citent sont signalés, pas réécrits ([tests](../tests/unit/fotionmark.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-187** Statut avec groupes et ordre des états : « ⋯ » à côté d’une option change son nom, sa couleur, son groupe et son ordre, que suivent les tris et les colonnes Kanban ([tests](../tests/unit/fotionmark.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-188** [PARTIEL] Date simple, intervalle, heure, fuseau et rappel : intervalle `début/fin` avec ou sans heure, sur plusieurs jours du calendrier ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)) ; restent fuseau et rappel.
- [ ] **FN-189** [PARTIEL] Case à cocher.
- [ ] **FN-190** [PARTIEL] URL, e-mail et téléphone avec action adaptée.
- [ ] **FN-191** [PARTIEL] Fichiers et médias multiples.
- [ ] **FN-192** Personne et groupe — nécessite le périmètre collaboration.
- [ ] **FN-193** [PARTIEL] Relation vers une ou plusieurs pages.
- [x] **FN-194** Agrégation de propriétés liées (rollup), formules comprises : l’erreur d’une formule liée s’affiche au lieu de fausser le total, un cycle est signalé ; un cumul ne lit pas un autre cumul, comme dans Notion ([scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-195** [PARTIEL] Formule typée : expression dans le schéma, résultat jamais écrit ; filtres, tris, recherche, totaux et export CSV lisent le résultat ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-196** Date de création et de dernière modification automatiques : `created` est écrit une fois à la création, vide pour les fichiers plus anciens ([tests](../tests/unit/vault.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-197** Créateur et dernier éditeur — nécessite identité/utilisateurs.
- [ ] **FN-198** [PARTIEL] Identifiant unique avec préfixe.
- [x] **FN-199** Bouton de base de données : voir FN-260.
- [ ] **FN-200** Lieu/adresse/coordonnées pour la vue carte.
- [x] **FN-201** Valeurs vides, invalides, calculées et en lecture seule distinctes : vide = cellule vide (indication dans les propriétés de page) ; invalide (valeur d’un autre type écrite à la main ou par Obsidian) = conservée, en rouge italique, expliquée au survol, et un clic ouvre l’éditeur de la colonne pour la remplacer ; calculée (dernière modification, identifiant, cumul) = grisée, `aria-readonly`, expliquée au survol ([scénario navigateur](../tests/e2e/database.spec.ts)).

## 11. Vues de bases de données — P1/P2

Références : [S13](NOTION_REFERENCE.md#s13), [S20](NOTION_REFERENCE.md#s20), [S21](NOTION_REFERENCE.md#s21), [S22](NOTION_REFERENCE.md#s22), [S23](NOTION_REFERENCE.md#s23).

Format FotionMark : [directive `::database-view`](FOTIONMARK_TODO.md#vues), FM-069 à FM-075 (disposition, filtres, tris, groupes, calculs).

- [x] **FN-202** Créer, nommer, dupliquer, réordonner et supprimer une vue : onglets `:::database-views`, menu « Options » de chaque vue ([tests](../tests/unit/database-views.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-203** [PARTIEL] Vue tableau : colonnes redimensionnables, cellules éditables, pied de calcul.
- [ ] **FN-204** [PARTIEL] Vue tableau : visibilité des propriétés et retour à la ligne.
- [ ] **FN-205** [PARTIEL] Vue liste : propriétés affichées, icônes et densité : propriétés affichées choisies dans « Options de la vue » ; « Afficher l’icône de la page » (aussi Kanban, galerie, calendrier, flux) écrit `icons=false` quand décoché ([scénario navigateur](../tests/e2e/database.spec.ts)). Reste la densité.
- [x] **FN-206** Vue Kanban : groupes, sous-groupes, colonnes vides et déplacement des cartes : les colonnes viennent d’une Sélection ou d’un Statut, les sous-groupes de toute propriété à une seule valeur ([tests](../tests/unit/group.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-207** [PARTIEL] Vue galerie : aperçu, taille des cartes, cadrage et propriétés.
- [ ] **FN-208** [PARTIEL] Vue calendrier : mois/semaine selon référence, création et déplacement d’événements.
- [x] **FN-209** Vue chronologie : plages, échelles, regroupement et déplacement de dates : disposition `timeline`, barres du début à la fin, sur deux semaines, un mois, un trimestre ou une année, groupées si on le demande, déplacées et étirées à la souris ou au clavier ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-210** [PARTIEL] Vue graphique : barres, lignes, anneaux et variantes documentées.
- [ ] **FN-211** Graphiques : axes, agrégations, couleurs, légendes et export selon référence.
- [ ] **FN-212** [PARTIEL] Vue formulaire : construction et collecte des réponses.
- [ ] **FN-213** [PARTIEL] Vue fil : cartes empilées, contenu et réactions selon droits disponibles.
- [ ] **FN-214** Vue carte : propriété de lieu, marqueurs, regroupement et ouverture d’une entrée.
- [ ] **FN-215** Mode tableau de bord et composition de vues lorsque disponible dans la version retenue — à confirmer visuellement.
- [ ] **FN-216** [PARTIEL] Filtres simples par propriété et opérateur.
- [x] **FN-217** Groupes de filtres imbriqués ET/OU : groupes entre parenthèses, modifiables sur un niveau, lus et appliqués jusqu’à dix ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-218** [PARTIEL] Tri multiple avec priorité et direction.
- [ ] **FN-219** [PARTIEL] Groupement et sous-groupement avec ordre manuel ou calculé : tableau, liste, galerie et chronologie groupés par option, case, date (jour, semaine, mois, année), nombre, texte, formule ou agrégation ; sous-groupes dans le Kanban ([tests](../tests/unit/group.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)). Reste : grouper par sélection multiple ou relation, sous-groupes hors du Kanban, ordre calculé.
- [x] **FN-220** Masquer les groupes vides et déplier/replier les groupes : l’état replié n’est pas enregistré ; dans le Kanban, un groupe se masque ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-221** Rechercher uniquement dans la vue courante : « Rechercher » filtre la vue où il est ouvert, pas une autre vue de la même base sur la page, et n’est pas enregistré ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-222** Conserver les paramètres propres à chaque vue : chaque vue garde ses attributs dans sa propre directive ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-223** Préremplir les valeurs d’une nouvelle entrée selon les filtres/groupes applicables : une ligne créée sous un filtre « = » ou « contient » (en mode « et ») prend sa valeur ; « + Nouvelle page » d’une colonne de tableau Kanban prend la valeur du groupe ([scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-224** [PARTIEL] Afficher comptages, sommes, moyennes et agrégations compatibles.
- [ ] **FN-225** [PARTIEL] Gérer pagination/virtualisation et chargement des grandes bases : tableau, liste, galerie, flux et chaque colonne du Kanban chargent `limit` pages puis « Charger plus » ; avec 1 500 lignes, ouverture en moins de 0,5 s et environ 40 ms par frappe (mesuré le 26 décembre 2026) ([scénarios navigateur](../tests/e2e/database.spec.ts)). Reste : la chronologie et le calendrier dessinent toutes leurs pages.

## 12. Relations, formules et projets — P1/P2

Références : [S16](NOTION_REFERENCE.md#s16), [S17](NOTION_REFERENCE.md#s17), [S18](NOTION_REFERENCE.md#s18), [S24](NOTION_REFERENCE.md#s24).

Format FotionMark : FM-066 (relations, rollups) et [formules](FOTIONMARK_TODO.md#08-formules--p2).

- [x] **FN-226** Relations unidirectionnelles et réciproques : une relation vers une autre base, à sens unique, ou réciproque avec « Afficher dans … » qui crée la propriété inverse et reporte les liens des deux côtés ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-227** [PARTIEL] Limiter la cardinalité et supprimer un lien sans supprimer les pages : retirer un lien ne supprime aucune page et met à jour l’autre côté d’une relation réciproque ([scénario navigateur](../tests/e2e/database.spec.ts)). Reste la limite « 1 page » (nouvel attribut de relation : à valider).
- [ ] **FN-228** Choisir les propriétés montrées dans le sélecteur de relation.
- [x] **FN-229** Rollups : compte, somme, moyenne, minimum, maximum et dates selon type : un cumul affiche l’original ou un calcul selon le type de la propriété visée — comptes et pourcentages pour tout type, somme, moyenne, min et max pour un nombre, date la plus ancienne, la plus récente et plage en jours pour une date (aussi en pied de tableau) ([test unitaire](../tests/unit/fotionmark.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-230** Rendre explicites les relations cassées et les cycles de calcul : une page liée disparue s’affiche « Page introuvable » ; un cumul dont la relation, la base liée ou la propriété n’existe plus l’indique dans sa cellule (« ⚠ Relation introuvable »…) ; un cumul d’un autre cumul n’est pas calculé (aucun cycle possible) et le dit ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-231** Éditeur de formule avec complétion, documentation et erreurs localisées : ↓ ↑ choisissent, Tab écrit, Entrée enregistre ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-232** [PARTIEL] Types nombre, texte, booléen, date, liste, personne et page selon le langage cible : tous sauf « personne », différée avec la collaboration ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-233** [PARTIEL] Opérateurs, conditions, fonctions de texte, nombres et dates ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)). Reste : `test` et `match` (expressions régulières), `timestamp`, `fromTimestamp`, `id`.
- [x] **FN-234** Fonctions sur listes et accès aux relations : `prop("Tâches").map(current.prop("Heures")).sum()` ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-235** [PARTIEL] Variables, fonctions de composition et formatage autorisés par le langage cible : `let`, `lets`, `formatDate`, `formatNumber` faits ; reste : `style`, `unstyle`, `link` ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-236** Recalcul incrémental avec dépendances et détection de cycles.
- [ ] **FN-237** [PARTIEL] Compatibilité des résultats avec le langage Notion : premier corpus d’environ 60 expressions ([tests](../tests/unit/formula.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)). Différences connues : `replace` et `replaceAll` cherchent le texte tel quel, sans expression régulière ; `formatDate` écrit les noms en français.
- [x] **FN-238** Sous-éléments avec parent et enfants dans une base : activés dans les options de la vue, imbriqués et repliables en tableau et en liste ([tests](../tests/unit/project.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-239** Dépendances entre tâches et déplacement cohérent des échéances : flèches sur la chronologie ; une tâche décalée repousse en chaîne celles qu’elle chevauche ([tests](../tests/unit/project.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-240** Projets et tâches : statut, responsable, dates et progression.
- [ ] **FN-241** Sprints et vues de travail associées lorsqu’activés.
- [ ] **FN-242** [PARTIEL] Conserver l’intégrité des relations pendant un import/export : faite pour l’archive ZIP de Fotion ([test](../tests/unit/zip.test.ts), [scénario navigateur](../tests/e2e/database.spec.ts)). Reste : les relations d’un export Notion, dont le CSV ne donne que des titres.

## 13. Modèles, mises en page et wikis — P1/P2

Références : [S25](NOTION_REFERENCE.md#s25), [S26](NOTION_REFERENCE.md#s26), [S27](NOTION_REFERENCE.md#s27).

Format FotionMark : [modèles de base](FOTIONMARK_TODO.md#modèles), FM-076 à FM-078.

- [ ] **FN-243** [PARTIEL] Créer et modifier des modèles de pages de base de données.
- [x] **FN-244** Préremplir propriétés, contenu, icône et couverture à partir d’un modèle : une page de la base marquée `template: true` (cachée des vues) donne à chaque nouvelle page son titre, son icône, sa couverture, son contenu et ses valeurs (sauf les identifiants, renumérotés) ; « Dupliquer » reprend aussi la couverture ([scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-245** Choisir un modèle par défaut pour une base ou une vue : « Modèles » → modèle par défaut de la vue (attribut `template`), utilisé par « + Nouvelle page » ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-246** Appliquer un modèle à une page existante selon le comportement de référence : sur une ligne encore vide, le menu de la ligne propose « Appliquer le modèle « … » » : contenu, puis icône, couverture et valeurs qu’elle n’a pas encore (ses propres valeurs gardées) ; plus proposé une fois la page remplie ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-247** Configurer des modèles récurrents et éviter les créations en double.
- [ ] **FN-248** Gérer les mentions de dates contextuelles dans les modèles.
- [x] **FN-249** Parcourir et dupliquer des modèles locaux : le menu « Modèles » d’une vue liste les modèles de la base et, pour chacun : nouvelle page, modèle par défaut, modifier, dupliquer (« (copie) », modèle à part entière) et supprimer (corbeille ; retiré comme modèle par défaut) ; « + Nouveau modèle » ([scénario navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-250** Importer un modèle partagé avec ses bases, relations et médias.
- [ ] **FN-251** Personnaliser la disposition des pages d’une base.
- [ ] **FN-252** Épingler des propriétés, créer des groupes et déplacer des éléments vers le panneau de détails.
- [ ] **FN-253** Appliquer une disposition aux pages concernées avec aperçu.
- [ ] **FN-254** Configurer l’affichage des commentaires et backlinks selon référence.
- [ ] **FN-255** Transformer un ensemble de pages en wiki.
- [ ] **FN-256** Définir des propriétaires de pages.
- [ ] **FN-257** Vérifier une page, définir une expiration et renouveler la vérification.
- [ ] **FN-258** Afficher badge de vérification dans recherche, mentions et pages.
- [ ] **FN-259** Parcourir les vues d’un wiki et les pages à actualiser.

## 14. Boutons, automations et formulaires — P2

Références : [S28](NOTION_REFERENCE.md#s28), [S29](NOTION_REFERENCE.md#s29), [S30](NOTION_REFERENCE.md#s30), [S20](NOTION_REFERENCE.md#s20).

Format FotionMark : FM-087 à FM-089.

- [x] **FN-260** Créer un bouton dans une page et dans une propriété de base ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-261** [PARTIEL] Nommer le bouton, définir son icône et ordonner ses actions : nom et ordre faits ; l’icône s’écrit comme emoji dans le nom.
- [x] **FN-262** Créer/éditer des pages et propriétés depuis un bouton, y compris toutes les pages d’une base qui passent un filtre ([tests](../tests/unit/assign.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-263** Ouvrir une page ou une URL depuis un bouton ([tests](../tests/unit/assign.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-264** Demander confirmation avant les actions configurées comme destructrices : une action « Demander confirmation » arrête les suivantes si on refuse ([tests](../tests/unit/assign.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-265** [PARTIEL] Définir variables et expressions utilisées par les actions : jours relatifs, « Cette page » et `=formule` faits ; restent les variables nommées.
- [x] **FN-266** Déclencher une automation à la création ou modification d’une entrée : pour les changements faits dans Fotion, pas ceux des fichiers modifiés ailleurs ni les imports ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-267** [PARTIEL] Conditions faites ; reste le calendrier. Configurer conditions, périmètre et calendrier des déclencheurs disponibles.
- [x] **FN-268** Exécuter les actions dans l’ordre et montrer l’historique d’exécution : les 50 dernières exécutions, gardées dans ce navigateur ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-269** Désactiver, dupliquer, modifier et tester une automation : le test montre ce qui serait fait pour une page choisie, sans rien modifier ([scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-270** Prévenir les boucles et documenter les différences entre boutons, modèles et automations : ce qu’écrit une automation n’en déclenche aucune ; différences dans [FOTIONMARK.md](FOTIONMARK.md) ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-271** Afficher erreurs, droits manquants et actions partiellement exécutées, pour les boutons et les automations ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-272** Appeler un webhook avec paramètres et résultat inspectable.
- [ ] **FN-273** Notifications, e-mail et Slack — différés avec les intégrations/collaboration.
- [x] **FN-274** Créer un formulaire lié à une base et choisir les propriétés exposées : celles que la vue affiche ; les relations et les fichiers ne se demandent pas ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-275** Configurer libellés, descriptions, champs requis et ordre des questions : l’ordre est celui des propriétés de la vue, « Nom » en premier ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-276** Ajouter les règles conditionnelles proposées par la référence : une question s’affiche selon les réponses données avant elle ; pas de sections ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [x] **FN-277** Prévisualiser le formulaire et afficher les erreurs de validation : la vue est le formulaire tel qu’il se remplit, chaque erreur s’affiche sous sa question ([tests](../tests/unit/automation.test.ts), [scénarios navigateur](../tests/e2e/database.spec.ts)).
- [ ] **FN-278** [DIFFÉRÉ avec la publication] Collecter les réponses sans permettre l’accès aux autres données de la base.
- [ ] **FN-279** [PARTIEL] Message de confirmation et fermeture faits ; anonymat et partage différés avec la publication. Configurer confirmation, anonymat, fermeture et partage selon les capacités retenues.

## 15. Import, export, corbeille et historique — P0/P1

Références : [S15](NOTION_REFERENCE.md#s15), [S31](NOTION_REFERENCE.md#s31), [S32](NOTION_REFERENCE.md#s32), [S33](NOTION_REFERENCE.md#s33).

Format FotionMark : [interopérabilité](FOTIONMARK_TODO.md#11-interopérabilité--p1) (export Markdown standard, import Notion).

- [ ] **FN-280** [PARTIEL] Importer un fichier Markdown et conserver son contenu et ses propriétés prises en charge.
- [x] **FN-281** Importer plusieurs fichiers et un dossier avec pièces jointes et liens relatifs : « Importer » accepte plusieurs fichiers Markdown et CSV à la fois ; un fichier refusé n’arrête pas les autres et son erreur est affichée ; les liens relatifs entre fichiers importés (`[B](B.md)`, `./B.md`, espaces en `%20` comme Obsidian, ou encodés) mènent aux pages importées ; les liens wiki `[[B]]` aussi, par titre ([scénario navigateur](../tests/e2e/editor.spec.ts)). « Importer un dossier » (barre latérale) prend un dossier entier, sous-dossiers compris : ses fichiers Markdown et CSV deviennent des pages, ses autres fichiers (images, PDF…) sont copiés dans `attachments/`, et chaque lien relatif, lu depuis le dossier de son fichier (`../img/a%20b.png`, titre de lien toléré), mène à la page ou à la pièce jointe importée ; un lien qui sortirait du dossier reste tel quel (`resolveImportLink`, test unitaire ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Les dossiers deviennent des pages qui contiennent leurs notes (une note du même nom que le dossier, comme dans un export Notion, sert de page) ; le dossier choisi devient la page du haut, ouverte à la fin de l’import.
- [ ] **FN-282** [PARTIEL] Importer un export Notion ZIP : Markdown/CSV, hiérarchie, identifiants et médias : « Importer » accepte un `.zip` (lu sans bibliothèque, décompression native ; archives imbriquées déballées) ; les identifiants de 32 caractères que Notion ajoute aux noms sont retirés des titres, des dossiers et des liens ; le « # Titre » répété en tête de page est retiré ; la hiérarchie (page + dossier du même nom) devient pages et sous-pages ; médias en `attachments/`, liens relatifs reliés (`readZip`, `withoutNotionId`, tests unitaires ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Une base exportée (`X.csv` + dossier `X/` d’une page par ligne) devient une seule base : les valeurs viennent du CSV, le texte de chaque page de ligne va dans la ligne de même titre, sans le titre répété ni les lignes `Colonne: valeur` ; le doublon `X_all.csv` est écarté. Reste : les propriétés que Notion écrit sous le titre d’une page hors base. Protégé contre une bombe de décompression : 20 000 fichiers et 512 Mo décompressés au plus, comptés pendant la décompression et partagés entre archives imbriquées (test : 50 Mo tenant en moins de 200 Ko, arrêtés à la limite).
- [ ] **FN-283** [PARTIEL] Importer texte brut, HTML, CSV, DOCX et PDF avec limites explicites : « Importer » accepte un CSV (séparateur `,` ou `;`, guillemets RFC 4180, BOM) qui devient une base pleine page : première colonne = nom, une propriété par colonne, type déduit des valeurs (nombre, case Oui/Non, date ISO, sinon texte), une page par ligne ; 2 Mo au plus (`parseCsv`, `databaseFromCsv`, tests unitaires ; [scénario navigateur](../tests/e2e/database.spec.ts)). Un `.txt` devient une page d’un paragraphe par ligne, ses signes (`*`, `#`, `-`, `1.`) gardés comme du texte ; un `.html`/`.htm` est lu comme un collage (titres, gras, listes ; scripts et styles écartés) — conversion par un éditeur invisible (`textToMarkdown`, `htmlToMarkdown` ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Une ligne de texte qui commence comme un titre ou une liste est désormais échappée à l’écriture et reste du texte à la relecture (test unitaire). Un `.docx` donne son texte : titres (styles `Heading1`… ou `Titre1`…), gras, italique, paragraphes de liste, texte des liens et tableaux ; images, tableaux, numérotation et cibles de liens écartés (`docxToMarkdown`, lu avec `readZip` ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Reste PDF.
- [ ] **FN-284** Importer depuis les outils pris en charge par Notion : établir une matrice par fournisseur.
- [ ] **FN-285** [PARTIEL] Afficher progression, erreurs par fichier, reprise et rapport d’import : « Importation… 3 sur 40 », puis la liste des fichiers refusés avec leur raison ; un fichier ou une archive illisible n’arrête pas les autres ([scénario navigateur](../tests/e2e/editor.spec.ts)). Reste : la reprise d’un import interrompu.
- [ ] **FN-286** Prévisualiser un import et gérer collisions de noms/identifiants.
- [x] **FN-287** Exporter une page en Markdown : « Exporter » donne le fichier exactement tel qu’il est dans le coffre (en-tête complet : couverture, propriétés, base, ordre), après enregistrement des modifications en attente ; si l’enregistrement échoue (« Exporter ma copie »), la copie est construite dans le navigateur. « Exporter en Markdown standard » pour les autres outils (FM-095). ([test](../tests/unit/vault.test.ts), [scénario navigateur](../tests/e2e/editor.spec.ts))
- [x] **FN-288** Exporter récursivement les sous-pages et médias : menu de page → « Exporter avec les sous-pages (.zip) » : `Titre.md` (titre et icône en en-tête), sous-pages dans un dossier `Titre/` (noms en double numérotés, pages de la corbeille exclues), images et fichiers sous `attachments/` ; liens entre pages exportées et vers les pièces jointes en chemins relatifs ; l’archive se réimporte avec sa hiérarchie, ses liens et ses images (`exportTree`, `writeZip`, tests unitaires ; [scénario navigateur](../tests/e2e/editor.spec.ts)). Éprouvé sur 150 arborescences aléatoires (titres « .. », « . », « a/b », vides, en double, accents, emoji) : chemins uniques, jamais hors de l’archive, chaque lien mène au fichier de la page liée. Corrigé : **une page intitulée « .. » créait un dossier `..` dont les sous-pages s’extrayaient hors du dossier de l’archive** (zip slip) ; points de début et de fin retirés des noms ([tests](../tests/unit/zip.test.ts)).
- [ ] **FN-289** [PARTIEL] Exporter bases en CSV et schémas/relations dans un format documenté : Options de la vue → « Exporter en CSV » télécharge toute la base (toutes les lignes, ordre manuel, filtres de la vue ignorés) : « Nom » puis une colonne par propriété ; options par nom, plusieurs jointes par « , », dates ISO, Oui/Non, ID avec préfixe, pages liées par titre ; guillemets RFC 4180, UTF-8 avec BOM pour les tableurs ; une valeur mal typée est exportée telle qu’écrite ; agrégations et dernière modification omises (`databaseCsv`, test unitaire ; [scénario navigateur](../tests/e2e/database.spec.ts)). Le schéma et les relations restent dans le Markdown de la base (format FotionMark documenté).
- [x] **FN-290** Exporter en HTML et PDF avec une mise en page fidèle : la page telle qu’elle est affichée, en un seul fichier HTML (styles, images du coffre et polices des formules inclus, aucun script, thème clair) ou par la fenêtre d’impression pour le PDF ; listes dépliantes ouvertes, commandes d’édition retirées, lignes non chargées d’une vue annoncées ([scénario navigateur](../tests/e2e/editor.spec.ts)). Une page à la fois ; vidéos et sons ne sont pas inclus.
- [x] **FN-291** Exporter l’ensemble d’un coffre de façon reproductible : Paramètres → « Exporter tout l’espace » télécharge « Espace Fotion.zip » — toutes les pages hors corbeille, dans l’ordre de la barre latérale, avec leurs fichiers ; noms uniques, liens relatifs d’une racine à l’autre ([scénario navigateur](../tests/e2e/editor.spec.ts), test unitaire). Deux exports du même espace donnent la même archive à l’octet près (dates des entrées fixes, pages dans l’ordre de la barre latérale puis par identifiant, pièces jointes triées).
- [x] **FN-292** Préserver les liens internes et les noms d’assets lors des exports : liens internes en chemins relatifs et noms des pièces jointes conservés dans l’export ZIP ; un réimport retrouve les mêmes noms de fichiers ; l’espace entier s’exporte de la même façon (FN-291). Corrigé le 26 décembre 2026 : l’archive ne gardait que le titre et l’icône ; schémas des bases, valeurs, couvertures, réglages et modèles étaient perdus, comme les fichiers montrés autrement que par un lien (vidéos, propriété Fichiers).
- [x] **FN-293** Mettre une page à la corbeille et la restaurer ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-294** Rechercher, filtrer et prévisualiser les éléments supprimés : la corbeille se filtre par titre ; un clic sur un titre ouvre la page en lecture seule sous un bandeau rouge « Cette page est dans la corbeille » avec « Restaurer la page » et « Supprimer définitivement » (après confirmation, une autre page s’ouvre) ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-295** Restaurer à l’emplacement d’origine ou choisir un nouvel emplacement : « Restaurer » remet la page sous son parent (à la racine s’il n’existe plus) ; « Restaurer ailleurs… » la restaure puis ouvre « Déplacer vers » pour choisir sa place ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [ ] **FN-296** Définir la rétention et demander confirmation avant effacement définitif.
- [ ] **FN-297** [PARTIEL] Conserver les versions précédentes des fichiers.
- [x] **FN-298** Parcourir et comparer les versions dans l’interface : « Changements » montre les lignes retirées et ajoutées entre la version choisie et la page actuelle ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-299** Restaurer une version sans détruire la version courante : la version remplacée est sauvegardée dans l’historique avant la restauration et peut être restaurée à son tour ([scénario navigateur](../tests/e2e/editor.spec.ts) qui la relit dans l’historique).
- [ ] **FN-300** [PARTIEL] Distinguer historique d’édition, sauvegarde de fichier et historique de synchronisation.

## 16. Contrat Markdown et fiabilité locale — P0, adaptation Fotion

Critères propres à Fotion : exigences de fiabilité/recette proposées, pas fonctionnalités attribuées à Notion.
Format FotionMark : [interpréteur et aller-retour](FOTIONMARK_TODO.md#03-interpréteur-arbre-et-aller-retour--p0), [schéma et versions](FOTIONMARK_TODO.md#04-schéma-validation-et-versions--p0).

- [x] **FN-301** Écrire réellement les pages sur disque en .md, avec un en-tête YAML.
- [x] **FN-302** Préserver les propriétés YAML inconnues lors des sauvegardes testées.
- [x] **FN-303** Remplacer atomiquement un fichier lors d’une sauvegarde locale.
- [x] **FN-304** Détecter les modifications externes par version avant d’écraser un fichier.
- [x] **FN-305** Conserver une copie du contenu précédent dans .history.
- [x] **FN-306** Sauvegarder automatiquement après la saisie et avant une navigation ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-307** Récupérer un brouillon navigateur après interruption : le texte tapé pendant une panne d’enregistrement revient au rechargement et s’enregistre ([scénario navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-308** Fournir un écran de résolution de conflit : comparer, exporter, fusionner ou abandonner explicitement : « Comparer » montre chaque différence (titre, réglages et propriétés, texte ligne à ligne) avec le choix entre ma version, celle du fichier ou les deux ; la version du fichier remplacée va dans l’historique ([test](../tests/unit/text-diff.test.ts), [scénario navigateur](../tests/e2e/recovery.spec.ts)).
- [x] **FN-309** Surveiller les modifications, renommages et suppressions effectués par Obsidian : quand la fenêtre de Fotion revient au premier plan, les pages sont relues sur le disque — pages modifiées, ajoutées ou supprimées par une autre application suivent le disque, la page ouverte est rechargée si son fichier a changé ; une page en cours de modification ici n’est jamais remplacée (son enregistrement signale alors la version plus récente du disque) ([scénario navigateur](../tests/e2e/editor.spec.ts), fichier supprimé directement sur le disque). Sans attendre le retour au premier plan, le serveur surveille le dossier du coffre tant qu’une page l’écoute et annonce les fichiers `.md` changés (`GET /api/events`, flux d’événements) ; chaque onglet reconnaît ses propres enregistrements à leur version ([scénario navigateur](../tests/e2e/editor.spec.ts) : fichier réécrit sur le disque, texte affiché). Un fichier renommé ailleurs (une page disparue, une nouvelle au même texte) est suivi sous son nouveau nom : la page reste ouverte (adresse, historique de navigation, pages récentes mis à jour) et ses sous-pages lui sont rattachées à nouveau ([scénario navigateur](../tests/e2e/editor.spec.ts) : fichier renommé sur le disque).
- [ ] **FN-310** Conserver espaces, échappements et constructions Markdown non supportées sans les réécrire silencieusement.
- [x] **FN-311** Garantir l’aller-retour de chaque bloc avant de le déclarer disponible : un corpus contient un exemple de chacun des 45 nœuds et 7 marques du schéma de l’éditeur ; un test échoue si un bloc ou une marque est ajouté sans exemple, un autre vérifie que tout se relit à l’identique et qu’une seconde écriture ne change plus rien ([test](../tests/unit/roundtrip.test.ts)). Normalisations à la première écriture d’un bloc modifié (les blocs non touchés restent à l’octet près) : saut de ligne `\` → deux espaces, colonnes de tableau alignées, clôture `:::` allongée autour d’un conteneur, couleur complétée d’un style lisible par Obsidian.
- [ ] **FN-312** [PARTIEL] Décider le format persistant des colonnes, blocs synchronisés et bases de données avant leur UI : colonnes (FM-043) et bases (FM-053/FM-054/FM-069) faites ; blocs synchronisés (FM-085) faits.
- [ ] **FN-313** [PARTIEL] Utiliser des fichiers d’assets locaux avec chemins relatifs et détection des orphelins : les fichiers importés vont dans `attachments/` du coffre, référencés en chemins relatifs ; « Mes fichiers » liste ceux qu’aucune page n’utilise plus — texte, couverture ou valeurs de propriétés, corbeille comprise, chemins encodés compris — avec leur taille, sans rien supprimer (`GET /api/attachments` en lecture seule, `unusedAttachments` ; test unitaire et [scénario navigateur](../tests/e2e/editor.spec.ts)). Reste : supprimer ces fichiers (à décider : confirmation, corbeille des fichiers).
- [ ] **FN-314** [PARTIEL] Choisir le coffre depuis l’interface ; couvrir absence, lecture seule et permissions : un coffre sans droit d’écriture, sur un disque en lecture seule, un disque plein ou un dossier disparu donnent chacun un message clair (403, 507, 404) au lieu de « impossible d’enregistrer » ou « le fichier a changé » ; un coffre en lecture seule reste lisible ([test du coffre](../tests/unit/vault.test.ts)). Reste : choisir le dossier du coffre depuis l’interface (aujourd’hui `FOTION_VAULT` ou `vault/`).
- [ ] **FN-315** Prendre en charge les sous-dossiers physiques et liens internes du coffre.
- [ ] **FN-316** Faire migrer les métadonnées de façon réversible et versionnée.
- [x] **FN-317** Empêcher deux instances locales d’écraser simultanément une page : chaque enregistrement porte la version lue ; si le fichier a changé entre-temps (autre onglet, autre application), le serveur refuse (409) — le premier enregistrement est gardé, l’autre onglet garde son texte, le signale et propose « Exporter ma copie » ; un onglet sans modification en cours suit le disque ([scénario navigateur](../tests/e2e/editor.spec.ts) à deux onglets).
- [x] **FN-318** Gérer disque plein, écriture interrompue et sauvegarde partielle de plusieurs fichiers : chaque fichier s’écrit par renommage atomique ; un échec (disque plein, écriture interrompue) garde le texte affiché et en brouillon local (rouvert après un rechargement), l’explique avec « Exporter ma copie » et « Réessayer » ; une opération sur plusieurs fichiers qui échoue en cours garde les fichiers restants en attente et se termine au nouvel essai ; le menu qui a lancé l’opération se ferme d’abord, pour ne pas recouvrir l’erreur ([scénarios navigateur](../tests/e2e/editor.spec.ts)).
- [x] **FN-319** Synchroniser les états entre onglets sans perte de modifications : un onglet sans modification en cours affiche, en revenant au premier plan, le texte et le titre qu’un autre onglet a enregistrés ; s’il avait des modifications, rien n’est écrasé (FN-317) ([scénario navigateur](../tests/e2e/editor.spec.ts)). Côte à côte, sans revenir au premier plan, un onglet suit aussitôt les enregistrements d’un autre : le serveur annonce chaque fichier changé avec sa nouvelle version, et chaque onglet ignore ses propres enregistrements (même version) au lieu d’une fenêtre de 1,5 s qui écartait aussi ceux des autres onglets. Les préférences locales suivent aussi d’un onglet à l’autre (dossiers dépliés, ordre des favoris, pages récentes, mode d’aperçu ; événement `storage`) (même fichier de scénarios).
- [ ] **FN-320** Définir une rétention maîtrisée pour .history et une restauration vérifiable.
- [ ] **FN-321** [PARTIEL] Ajouter une recherche indexée, des lectures à la demande et une limite mémoire mesurée : la recherche passe par un index (texte normalisé, liens, liens wiki) qui ne relit que les pages modifiées, après une pause de frappe ; un grand coffre s’indexe par tranches de 15 ms entre deux images au lieu d’un bloc (~0,6 s pour 3 000 pages), l’ouverture de la recherche terminant l’indexation d’un coup ([test unitaire](../tests/unit/page-index.test.ts) ; `npm run bench`). Mémoire mesurée par `npm run bench` (tas JavaScript) : 100 / 1 000 / 3 000 pages occupent 0,6 / 2,7 / 6,7 Mo une fois chargées et leur index 1,2 / 3,5 / 11,3 Mo. Reste : lire le contenu des pages à la demande — inutile à ces tailles, à reprendre au-delà de quelques dizaines de milliers de pages.
- [x] **FN-322** Mesurer démarrage, saisie, recherche et déplacement sur des coffres de référence : `npm run bench` génère des coffres de 100, 1 000 et 3 000 pages (20 paragraphes, liens, tâches, tableau) et mesure lecture du coffre, indexation, recherche, ouverture et enregistrement d’une page de 3 000 paragraphes, frappe et déplacement de bloc. Relevé du 2026-11-21 (Mac de développement, Node) : lecture 9 / 45 / 121 ms, indexation 39 / 198 / 598 ms, recherche 0,2 / 1,3 / 4,2 ms ; page longue : ouverture 194 ms, enregistrement 34 ms, touche 0,6 ms, déplacement 1,5 ms. L’indexation d’un coffre de 3 000 pages (~0,6 s) se fait désormais par tranches (FN-321).
- [x] **FN-323** Refuser chemins traversants, liens symboliques de fichiers et origines web étrangères dans les tests existants.
- [x] **FN-324** Tester également dossiers symlinkés, Unicode, noms réservés et fichiers très volumineux : noms avec accents, emoji, idéogrammes, Unicode composé ou décomposé (macOS), `#`, `%`, `?` lus, écrits et servis par l’API ; coffre atteint par un lien symbolique ; page de 1,9 million de caractères lue et écrite entière — au-delà de 2 millions, l’erreur le dit (« Page trop volumineuse… », 413) au lieu de « Propriétés de page invalides » ; l’API accepte cette longueur dans toute écriture (un million de caractères japonais font 3 Mo : ils étaient refusés à 2,1 Mo avec « Document trop volumineux ») ; une page de fichier en lien symbolique reste refusée ([test du coffre](../tests/unit/vault.test.ts), [scénario navigateur](../tests/e2e/editor.spec.ts) avec un nom `Notes #1 100% ? été.md`). Chemins éprouvés au hasard (2 000 identifiants mêlant « .. », barres, `%2e`, `C:`, caractères nuls) : tout identifiant accepté reste dans le coffre ; « : » est désormais refusé (sous Windows « C:x.md » vise un autre lecteur, « a.md:x » un flux caché). Un fichier illisible (nom refusé, en-tête qui n’est pas un objet YAML) est écarté avec un avertissement au lieu d’empêcher l’ouverture de tout le coffre ; `npm run fotionmark:check` le nomme.
- [x] **FN-325** Ne jamais publier coffre, historique, jetons ou configuration privée dans Git : `.gitignore` écarte `vault/`, `ref/`, `.env*`, réglages locaux, clés et fichiers de secrets ; `npm run check:architecture` (lancé par chaque build) échoue si Git suit malgré tout l’un d’eux, `.history/` compris (vérifié en ajoutant de force un fichier de `vault/`).

## 17. Collaboration et partage — HORS PÉRIMÈTRE ACTUEL

Références : [S34](NOTION_REFERENCE.md#s34), [S35](NOTION_REFERENCE.md#s35), [S36](NOTION_REFERENCE.md#s36), [S37](NOTION_REFERENCE.md#s37).

- [ ] **FN-326** Coéditer un document avec convergence, reconnexion et résolution des conflits.
- [ ] **FN-327** Afficher présence, avatars, curseurs et sélections distantes.
- [ ] **FN-328** Commenter une page, un bloc ou une plage de texte.
- [ ] **FN-329** Répondre, modifier, supprimer, résoudre et rouvrir un fil.
- [ ] **FN-330** Mentionner des personnes et réagir avec des emoji.
- [ ] **FN-331** Suggérer des modifications et les accepter/refuser.
- [ ] **FN-332** Afficher la boîte de réception et les notifications lues/non lues.
- [ ] **FN-333** Configurer les abonnements aux pages et préférences de notification.
- [ ] **FN-334** Inviter des membres, invités et groupes.
- [ ] **FN-335** Définir lecture, commentaire, édition et contrôle complet.
- [ ] **FN-336** Distinguer édition du contenu d’une base et modification de sa structure.
- [ ] **FN-337** Appliquer héritage, droits explicites et règles d’accès aux entrées de base.
- [ ] **FN-338** Partager une page par lien et révoquer l’accès.
- [ ] **FN-339** Expliquer l’accès effectif, les demandes d’accès et les contenus restreints.
- [ ] **FN-340** Créer des espaces d’équipe ouverts, fermés et privés.
- [ ] **FN-341** Gérer membres, propriétaires, groupes et accès par défaut.
- [ ] **FN-342** Déplacer des pages entre espaces sans élargir les droits par erreur.
- [ ] **FN-343** Journaliser les opérations de partage sensibles.

## 18. Publication et Sites — DIFFÉRÉ

Références : [S38](NOTION_REFERENCE.md#s38).

- [ ] **FN-344** Publier/dépublier une page et choisir les sous-pages accessibles.
- [ ] **FN-345** Distinguer lien partagé et site publié.
- [ ] **FN-346** Configurer titre du site, favicon, navigation et apparence disponibles.
- [ ] **FN-347** Gérer URL, slug et domaine personnalisé.
- [ ] **FN-348** Configurer référencement, aperçu social et indexation.
- [ ] **FN-349** Autoriser/interdire duplication comme modèle selon les options retenues.
- [ ] **FN-350** Afficher les données et vues publiées sans exposer les éléments privés.
- [ ] **FN-351** Intégrer les outils de mesure disponibles avec consentement approprié.
- [ ] **FN-352** Prévisualiser mobile et bureau avant publication.
- [ ] **FN-353** Séparer les droits de publication des droits d’édition.

## 19. IA et agents — HORS PÉRIMÈTRE ACTUEL

Références : [S39](NOTION_REFERENCE.md#s39), [S40](NOTION_REFERENCE.md#s40), [S41](NOTION_REFERENCE.md#s41).

- [ ] **FN-354** Assistance rédactionnelle : génération, reformulation, correction et traduction.
- [ ] **FN-355** Résumer des pages, extraire des actions et expliquer un passage.
- [ ] **FN-356** Recherche et réponses fondées sur les sources accessibles, avec citations.
- [ ] **FN-357** Créer/modifier pages, bases et propriétés via l’agent dans les limites documentées.
- [ ] **FN-358** Remplir automatiquement les propriétés compatibles.
- [ ] **FN-359** Produire des notes de réunion : transcription, résumé et actions.
- [ ] **FN-360** Gérer conversations, historique, pièces jointes et contexte sélectionné.
- [ ] **FN-361** Configurer instructions et préférences de l’agent personnel.
- [ ] **FN-362** Créer des agents personnalisés avec instructions, outils et périmètre.
- [ ] **FN-363** Configurer déclencheurs, calendriers et exécutions en arrière-plan.
- [ ] **FN-364** Afficher exécutions, erreurs, approbations et résultats des agents.
- [ ] **FN-365** Connecter des sources externes sans dépasser les autorisations des utilisateurs.
- [ ] **FN-366** Gérer partage, ownership, quotas et contrôle administratif des agents.
- [ ] **FN-367** Identifier les actions IA, permettre leur annulation et contrôler les modifications proposées.
- [ ] **FN-368** Documenter données envoyées, rétention et disponibilité des fournisseurs.

## 20. API, connexions et écosystème — P2/DIFFÉRÉ

Références : [S42](NOTION_REFERENCE.md#s42), [S43](NOTION_REFERENCE.md#s43), [S44](NOTION_REFERENCE.md#s44), [S45](NOTION_REFERENCE.md#s45).

- [ ] **FN-369** API pages, blocs, bases/sources, propriétés, fichiers, utilisateurs et commentaires selon périmètre.
- [ ] **FN-370** Pagination, recherche, filtres, erreurs, limites de débit et versionnement.
- [ ] **FN-371** Authentification d’intégrations internes et OAuth pour intégrations publiques.
- [ ] **FN-372** Permissions minimales, révocation et sélection des pages accessibles.
- [ ] **FN-373** Webhooks d’événements signés, reprise, déduplication et journalisation.
- [ ] **FN-374** Import/export automatisé et documentation SDK TypeScript.
- [ ] **FN-375** Connexion aux services observés dans la référence : établir une matrice par fournisseur.
- [ ] **FN-376** Prévisualisations de liens et bases synchronisées de fournisseurs compatibles.
- [ ] **FN-377** Serveur MCP et autorisations des outils exposés.
- [ ] **FN-378** Web Clipper : URL, sélection, contenu et destination.
- [ ] **FN-379** Annuaire des intégrations et état connecté/expiré/déconnecté.
- [ ] **FN-380** Marketplace de modèles : recherche, aperçu, duplication et publication.
- [ ] **FN-381** Gestion des créateurs et modèles payants — hors objectif local gratuit.

## 21. Applications, mobilité et hors connexion — P2

Références : [S33](NOTION_REFERENCE.md#s33), [S46](NOTION_REFERENCE.md#s46), [S47](NOTION_REFERENCE.md#s47), [S48](NOTION_REFERENCE.md#s48).

- [ ] **FN-382** Application web responsive et comportement adapté aux petits écrans.
- [ ] **FN-383** Application de bureau avec raccourcis système, fenêtres et onglets.
- [ ] **FN-384** Application mobile avec partage système et capture rapide.
- [ ] **FN-385** Ouverture de liens profonds dans l’application appropriée.
- [ ] **FN-386** Téléchargement des pages pour usage hors connexion selon le modèle retenu.
- [ ] **FN-387** Indication des pages disponibles et contenus nécessitant un réseau.
- [ ] **FN-388** Éditions hors connexion et resynchronisation sans perte — différé avec le cloud.
- [ ] **FN-389** Notifications système et préférences par appareil — différé avec les rappels/collaboration.
- [ ] **FN-390** Mises à jour, migration des données et reprise après crash.
- [ ] **FN-391** Notion Calendar : catalogue séparé des comptes, calendriers, événements et intégration aux bases.
- [ ] **FN-392** Calendar : disponibilités, réservation, fuseaux et visioconférence — produit adjacent, non requis pour le clone d’éditeur.
- [ ] **FN-393** Notion Mail : catalogue séparé des boîtes, conversations, rédaction et organisation.
- [ ] **FN-394** Mail : vues, filtres, recherche, snippets et fonctions IA — produit adjacent, non requis actuellement.

## 22. Compte, administration et entreprise — HORS PÉRIMÈTRE ACTUEL

Références : [S49](NOTION_REFERENCE.md#s49), [S50](NOTION_REFERENCE.md#s50).

- [ ] **FN-395** Création de compte, connexion, déconnexion et récupération d’accès.
- [ ] **FN-396** Profil, avatar, préférences et suppression du compte.
- [ ] **FN-397** Multiples espaces, création, renommage et transfert de propriété.
- [ ] **FN-398** Membres, invités, groupes et invitations en attente.
- [ ] **FN-399** Plans, abonnement, factures, quotas et limites — inventaire de parité commerciale uniquement.
- [ ] **FN-400** SSO/SAML, provisionnement SCIM et gestion des domaines.
- [ ] **FN-401** Gestion des sessions, appareils et politiques de connexion.
- [ ] **FN-402** Restrictions de partage externe, export, publication et intégrations.
- [ ] **FN-403** Journal d’audit, recherche et export des événements.
- [ ] **FN-404** Rétention, restauration, suppression et exigences de résidence des données.
- [ ] **FN-405** Statistiques d’usage des pages et de l’espace, avec permissions adaptées.
- [ ] **FN-406** Contrôle des fonctions IA, connexions et agents.
- [ ] **FN-407** Gestion du départ d’un membre et réattribution de ses contenus.
- [ ] **FN-408** Centre d’administration multi-espaces selon le plan de référence.

## État initial et preuves

Les cases cochées s’appuient sur [le coffre Markdown](../server/storage/vault.ts), [le moteur de déplacement](../engine/operations/block-move.ts), [les tests du coffre](../tests/unit/vault.test.ts) et [les tests de déplacement](../tests/unit/moves.test.ts). Elles ne certifient pas la parité avec toutes les variantes de Notion.

À la création : **408 critères**, **10 cochés**, **55 partiels**. Ne pas présenter le ratio comme un pourcentage de parité : les critères ont des tailles et périmètres différents.

## Avancement — palette de texte

Les critères FN-048 à FN-050 disposent désormais d’une palette texte/fond, d’une dernière couleur persistée et de son raccourci Ctrl/Cmd + Maj + H, ainsi que d’une action pour retirer toutes les marques de la sélection. Les couleurs combinées aux autres marques sont conservées en Markdown avec des balises `span` documentées dans le README.

Preuves : [extension couleur](../engine/document/colors.ts), [tests de round-trip](../tests/unit/markdown.test.ts), [scénario DOM clavier et sauvegarde](../scripts/check-ui.mjs). La comparaison visuelle avec la référence, les états de sélection mixtes dans tous les blocs et la couleur de bloc complète restent à terminer ; ces critères restent partiels.

## Avancement — blocs de code

FN-072 : langage recherchable, coloration des 37 entrées communes Lowlight, copie avec états de réussite/échec, retour à la ligne et légende sont implémentés. Le langage inconnu importé est conservé. Les extraits contenant leurs propres clôtures Markdown ne tronquent plus la page à la sauvegarde.

Preuves : [extension de code](../engine/document/code-block.ts), [round-trips Markdown et HTML](../tests/unit/markdown.test.ts), [recette DOM des commandes et du presse-papiers](../scripts/check-ui.mjs). Référence : [blocs de code Notion](https://www.notion.com/help/code-blocks). Le catalogue complet des langages de la référence, le chargement des grammaires à la demande, les mesures de performance sur longs extraits et la validation visuelle restent ouverts. FN-072 et UI-156 restent partiels.

## Avancement — recherche et liens

Recherche accent-insensible sur plusieurs termes, classement titre/contenu/récence et extraits autour du résultat. Un cache en mémoire évite de réanalyser les documents inchangés. Le formulaire de lien propose les pages du coffre ; les chemins Markdown relatifs utilisent leurs identifiants stables. Navigation avec sauvegarde préalable, message pour une cible absente/à la corbeille et panneau de liens entrants.

Preuves : [index et résolution des liens](../engine/pages/page-index.ts), [tests de recherche et de backlinks](../tests/unit/page-index.test.ts), [round-trip des liens](../tests/unit/markdown.test.ts), [parcours DOM insertion → navigation → backlink → recherche](../scripts/check-ui.mjs). L’index utilise un parseur isolé, car l’éditeur enregistre ses propres tokenizers Markdown.

Restent notamment les menus @ et [[, les mentions au titre dynamique, les aperçus, les wikiliens, le surlignage des résultats, les filtres, les ancres, un index inversé et les mesures sur grands coffres. Aucun critère de parité UI n’est déclaré validé par ces seuls tests DOM.

## Avancement — mentions de pages

FN-129 et FN-132 : menus @ et [[, filtrage par titre, flèches/Entrée/Échap, mention atomique avec icône et titre actuel, état indisponible et lien Markdown portable marqué par le titre `fotion:page`. Le formulaire de lien conserve des liens ordinaires. Les nouveaux libellés de mentions sont reflétés à l’affichage et lors de la prochaine sauvegarde ; aucun historique d’édition n’est ajouté pour le seul rafraîchissement de l’affichage.

Preuves : [extension de mention](../engine/document/page-mention.ts), [triggers](../tests/unit/page-mention.test.ts), [Markdown/HTML et renommage](../tests/unit/markdown.test.ts), [parcours DOM](../scripts/check-ui.mjs). Restent la création depuis le sélecteur, l’aperçu, les mentions de date/personne, la pagination du sélecteur et la comparaison visuelle réelle.

## Avancement — historique et restauration

Liste des copies locales, aperçu en lecture seule, vue Markdown et restauration explicite. Les conflits avec le fichier courant, les sauvegardes corrompues, les liens symboliques et les versions d’une autre page sont refusés. La version remplacée est conservée ; la restauration reprend contenu/titre/présentation en conservant emplacement/favoris et métadonnées supplémentaires actuelles.

Preuves : [coffre et API](../server/storage/vault.ts), [tests disque et HTTP](../tests/unit/vault.test.ts), [interface d’historique](../ui/features/pages/components/VersionHistory.tsx), [parcours DOM avec conflit puis restauration](../scripts/check-ui.mjs). Référence : [historique Notion](https://www.notion.com/help/duplicate-delete-and-restore-content). Restent la comparaison des changements, le regroupement, les versions nommées, la pagination/rétention et la recette visuelle 1:1.

### Sommaire dynamique — 30 octobre 2026

FN-077 : bloc insérable depuis `/sommaire`, liste H1/H2/H3 actualisée après modification, ajout ou suppression ; navigation au clic et au clavier, destinations distinctes pour les titres identiques. Le marqueur HTML `<nav data-fotion-toc></nav>` conserve la présence du bloc dans le `.md` sans dupliquer les titres. Il requiert Fotion pour produire la liste dynamique.

Preuves : [extension du sommaire](../engine/document/table-of-contents.ts), [round-trip Markdown/HTML et édition des titres](../tests/unit/markdown.test.ts), [parcours navigateur insertion, navigation, renommage, annulation et rechargement](../tests/e2e/editor.spec.ts). Référence : [sommaire Notion](https://www.notion.com/help/columns-headings-and-dividers). UI-159 reste partiel : ni suivi de section active au défilement ni comparaison visuelle 1:1 validés.

### Titres dépliants — 30 octobre 2026

FN-071 : insertion de H1/H2/H3 dépliants par le menu slash, niveaux et texte riche conservés en Markdown/HTML, corps imbriqué, navigation depuis le sommaire, recherche et backlinks. Le repli du bloc `details` ne déclenche plus sa reconstruction par ProseMirror ; ce correctif bénéficie également aux listes dépliantes. Entrée dans le résumé ouvre le contenu avant d'y placer le curseur.

Preuves : [blocs dépliants](../engine/document/blocks.ts), [round-trips](../tests/unit/markdown.test.ts), [index des liens](../tests/unit/page-index.test.ts), [recette Chrome avec sauvegarde et rechargement](../tests/e2e/editor.spec.ts). Référence : [titres dépliants Notion](https://www.notion.com/help/columns-headings-and-dividers). La conversion de blocs existants, les raccourcis Markdown et la comparaison visuelle 1:1 restent ouverts sous FN-056/FN-058 et la checklist UI.

### Conversion des dépliants — 30 octobre 2026

FN-056 progresse : paragraphe/titre vers dépliant, changement de niveau H1/H2/H3 ou liste dépliante, puis retour vers texte/titre. Le contenu riche est conservé et les blocs du corps sont réinsérés après le titre lors de la conversion inverse. Les destinations interdites par le schéma du parent sont refusées ; les conversions non prises en charge depuis un dépliant sont désactivées avec une explication. Les conversions groupées et les autres couples de blocs restent à compléter.

Preuves : [transaction de conversion](../engine/operations/toggle-conversion.ts), [tests de conservation et annulation](../tests/unit/toggle-conversion.test.ts), [menu réel et réouverture Chrome](../tests/e2e/editor.spec.ts).

### Personnalisation des encadrés — 30 octobre 2026

FN-069 progresse : sélection d'emoji, icône textuelle personnalisée ou suppression, couleurs du texte et du fond via le menu de bloc. Les réglages sont conservés dans un commentaire de métadonnées après `[!NOTE]`. Le Markdown standard reste inchangé pour un encadré par défaut. Le contenu imbriqué et ses marques survivent à la sérialisation Markdown et HTML, sans inclure le texte des commandes ni dupliquer l'icône. Une modification d'icône ou de couleur ouvre une étape d'annulation distincte.

Preuves : [extension dédiée](../engine/document/callout.ts), [round-trips et annulation](../tests/unit/markdown.test.ts), [personnalisation et réouverture Chrome](../tests/e2e/editor.spec.ts). Référence : [personnaliser les encadrés Notion](https://www.notion.com/help/customize-and-style-your-content). FN-069 reste partiel pour les conversions et les variantes d'icônes/images. La galerie proposée est limitée ; elle ne constitue pas le catalogue de Notion ni une validation visuelle 1:1.

### Coloration différée — 30 octobre 2026

FN-072 : les 37 grammaires communes sont désormais téléchargées au premier besoin, sans transaction de document. Le texte reste éditable en cas d'échec du téléchargement. Les nœuds inchangés réutilisent leurs plages colorées. Voir [mesures et preuves](PERFORMANCE.md). Le catalogue élargi, le chargement par langage et les budgets de latence sur gros documents restent ouverts.

### Tableaux simples — 30 octobre 2026

FN-074 progresse : redimensionnement de colonnes au pointeur, ligne et colonne d'en-tête configurables, sélection de cellules visible. Les tableaux représentables sans perte restent en Markdown GFM ; largeurs, en-têtes particuliers, cellules fusionnées ou contenu riche utilisent un tableau HTML marqué `data-fotion-table` dans le `.md`. Les retours de ligne sont encodés en entités pour éviter la coupure du bloc HTML. Le texte et les liens de ces tableaux sont indexés pour la recherche et les backlinks.

Preuves : [format de tableau](../engine/document/table.ts), [round-trips](../tests/unit/markdown.test.ts), [indexation](../tests/unit/page-index.test.ts), [redimensionnement et réouverture Chrome](../tests/e2e/editor.spec.ts). Restent les menus de lignes/colonnes conformes à la référence, leur réorganisation et la recette complète des sélections multiples. Les rendus HTML des lecteurs externes peuvent différer.

## Avancement — URL, verrouillage, raccourcis et compteur

FN-012 : chaque page ouverte s’affiche à l’adresse `#<identifiant>` ; un rechargement ou un lien collé rouvre cette page, et un lien vers une page absente ou à la corbeille le signale. FN-013 : « Copier le lien » dans le menu de page et le menu contextuel de la barre latérale ; le contexte de navigation (position, bloc) n’est pas encore conservé.

FN-019 : « Verrouiller la page » enregistre `locked: true` dans l’en-tête YAML, rend le contenu, le titre, l’icône et la couverture non modifiables et masque les poignées de blocs. Le badge « Verrouillée » de la barre supérieure déverrouille la page. Le verrou protège contre les modifications accidentelles dans Fotion, pas contre l’édition du fichier sur le disque.

FN-058 : raccourcis propres à Notion `> ` → liste dépliante (le texte existant devient le résumé) et `" ` → citation. Les autres raccourcis Markdown viennent de Tiptap ; leur inventaire complet face à la référence reste à faire. FN-061 : nombre de mots de la page dans le pied du menu de page, selon la segmentation `Intl` ; le pied du menu de page affiche aussi les caractères (graphèmes : un emoji compte pour un, espaces compris) et, quand du texte est sélectionné, « Sélection : N mots, M caractères » (21 novembre 2026).

Preuves : [raccourcis](../engine/document/shortcuts.ts), [tests du moteur](../tests/unit/engine.test.ts), [scénario navigateur URL et verrouillage](../tests/e2e/editor.spec.ts).

## Avancement — menu /

FN-052, FN-053 : le menu / reprend la présentation de Notion : groupes « Blocs de base », « Médias », « Avancés » ; lignes compactes avec icône, libellé et raccourci Markdown à droite ; aperçu du bloc à côté du menu ; pied « Fermer le menu · échap » ; ouverture au-dessus du curseur en bas d’écran. Le catalogue, la détection et le classement vivent dans le moteur ([commandes /](../engine/operations/slash-commands.ts)) : `/` s’ouvre en début de bloc ou après une espace, dans tout bloc de texte hors code ; recherche sans accents sur le libellé et des alias français/anglais (`h1`, `todo`, `bullet`…), avec correspondance approximative ; Échap laisse le texte et garde le menu fermé pendant la saisie ; une requête sans résultat suivie d’une espace ferme le menu. Une commande tapée après du texte crée le bloc en dessous au lieu de convertir la ligne.

Restent : illustrations d’aperçu identiques à la référence et blocs absents du catalogue (vidéo, fichier, signet, équation, colonnes, bloc synchronisé…). Preuves : [tests du moteur](../tests/unit/engine.test.ts), [scénario navigateur](../tests/e2e/editor.spec.ts).

## Avancement — corbeille, recherche, icônes, sections

- FN-023 (partiel) : corbeille avec recherche, chemin parent, restauration et suppression définitive confirmée. Le serveur refuse de supprimer une page hors corbeille ou modifiée sur le disque, et garde une copie dans `.history/` ([tests du coffre](../tests/unit/vault.test.ts)). Le comportement des descendants d’une page supprimée reste à définir : ils réapparaissent à la racine.
- FN-140 (partiel) : filtre « Titres uniquement ». FN-145 (partiel) : pages récentes groupées par date et message de résultat vide ; recherches récentes et suggestions restent à faire.
- FN-148 (partiel) : emojis nommés en français (CLDR), aléatoire, récents, suppression ; images importées, URL et icônes monochromes restent à faire.
- Barre latérale : tri, nombre de pages affichées, ordre des sections, repli et panneau « Plus » ([section](../ui/features/sidebar/components/SidebarSection.tsx)).

## Avancement — commandes et interactions de Notion

Référence : liste officielle des raccourcis de Notion (notion.com/help/keyboard-shortcuts).

- Menu / : alias anglais de Notion (`/plain`, `/num`, `/div`, `/#`…), entrées « En ligne » (mention, emoji) et actions visibles seulement en tapant : `/duplicate`, `/delete`, `/turn …` (« Transformer en … », avec les alias du bloc cible), `/rouge`, `/fond rouge`, `/default`. Les couleurs s’appliquent à tout le bloc. Recherche à plusieurs mots.
- Saisie : `~texte~` barré, `a.` et `i.` en liste numérotée (en plus de `#`, `-`, `[]`, `>`, `"`, `---`, ```` ``` ````).
- Clavier : ⌘⌥0 à 8 (Ctrl+Maj sous Windows/Linux) pour transformer le bloc, ⌘⇧↑/↓ pour le déplacer (une tâche seule déplace sa liste), ⌘↵ pour cocher une tâche ou ouvrir une liste dépliante, ⌘⌥T pour ouvrir ou fermer toutes les listes dépliantes, ⌘/ pour le menu du bloc, ⌘D pour dupliquer.
- Sélection de bloc (FN-028, partiel) : Échap sélectionne le bloc, ↑/↓ change de bloc, Retour arrière le supprime, ⌘D le duplique, Entrée revient à l’édition, Échap à nouveau quitte la sélection. Restent : sélection de plusieurs blocs (Maj+↑/↓, Maj+clic, rectangle).
- Les commandes de bloc lisent la position du curseur affichée, pour agir sur le bon bloc même juste après un clic.

Preuves : [raccourcis](../engine/document/shortcuts.ts), [catalogue](../engine/operations/slash-commands.ts), [tests du moteur](../tests/unit/engine.test.ts), [scénario navigateur](../tests/e2e/editor.spec.ts).

## Avancement — sélection, indentation, dates, liens et médias

- Sélection de blocs (FN-028 à FN-031) : Échap, Maj+↑/↓, Maj+clic, rectangle depuis la marge ; supprimer, dupliquer, déplacer, copier/coller la sélection.
- Tab/Maj+Tab sur tout bloc : FotionMark `:::indent`, corps des listes dépliantes.
- Dates (FN-134) : `<time datetime>` standard, phrases françaises et anglaises, `/date`, `/reminder`, menu @ avec Date et « Nouvelle sous-page » (FN-130), édition au clic. Notifications de rappel (FN-136) à faire.
- `/link` (FN-078) et `/moveto` (FN-020, vers une page existante ou une nouvelle sous-page, sous-blocs compris).
- Médias : import dans `attachments/` (50 Mo, empreinte, types sûrs servis en ligne, le reste en téléchargement), images locales (FN-114), vidéo (YouTube sans cookie, Vimeo, fichiers), audio, PDF, fichier, intégration isolée, signet web avec aperçu lu côté serveur (adresses locales et privées refusées). Aucun contenu externe ne se charge avant un clic (FN-128).

Restent de la liste : `/math`, `/bread`, `/button`, notifications de rappel, glisser-déposer de fichiers et collage d’images (FN-105, FN-106, FN-115).

## Avancement — équations, fil d’Ariane, boutons, collage

- FN-073 : équations en bloc (`$$ … $$`) et en ligne (`$…$`, règle de Pandoc pour ne pas confondre les montants), rendues par KaTeX chargé à la demande ; `/math`, `/equation`, saisie `$$x^2$$` ; éditeur TeX avec aperçu, ⌘↵ ou « Terminé », formule invalide affichée en rouge.
- FN-080 : `::breadcrumb`. FN-082 (partiel) : `:::button[…]` avec l’action « Insérer des blocs » ; les autres actions de Notion (ajouter une page à une base, modifier des pages, ouvrir une page) restent à faire avec les bases de données.
- FN-105, FN-106, FN-115 : dépôt de fichiers et collage de captures.

Liste demandée terminée : sélection multiple, indentation, `/date`, `/reminder`, `/link`, `/moveto`, `/math`, `/bread`, `/button`, `/video`, `/audio`, `/file`, `/pdf`, `/book`, `/embed`.


### Images redimensionnables avec légende — 31 octobre 2026

FN-116 et FN-117 progressent : une image seule sur sa ligne (`![alt](src)`) devient un bloc figure de l'éditeur ; un clic la sélectionne avec son contour bleu #2383e2, une poignée en bas redimensionne la largeur en conservant le ratio natural, et une légende éditable (`figcaption`, placeholder « Écrire une légende… ») vit sous l'image. La largeur est stockée en pourcentage de la colonne ; la légende est du texte simple. La persistance reste réversible : une image sans réglages garde `![alt](src)`, sinon le commentaire `fotion:image {width, caption}` s'ajoute après la ligne (convention documentée du callout). Les images utilisées au milieu d'une ligne restent dans leur paragraphe avec le même rendu qu'avant ; une image sans réglage ne change pas de format sur disque. FN-116 reste partiel : l'alignement (petite/moyenne/largeur pleine avec les icônes de la référence), le remplacement, le téléchargement et l'ouverture en grand ne sont pas faits ; la légende ne conserve pas les marques de texte ; une légende explicite pour le texte alternatif via interface reste à ajouter.

Preuves : [extension image](../engine/document/image.ts) (tokenizer, parseHTML figure, renderMarkdown), [vue d'éditeur](../ui/features/editor/extensions/image-view.ts) (sélection, poignée, overlay contour), [round-trips alt/légende/largeur](../tests/unit/markdown.test.ts), [parcours navigateur légende + sélection + redimensionnement](../tests/e2e/image.spec.ts) (32 scénarios Playwright passants). Références : [images, fichiers et médias](https://www.notion.com/help/images-files-and-media) et les captures locales `ref/help-articles/images-files-and-media/`.

### Numérotation continue des listes — 31 octobre 2026

FN-066 progresse : une nouvelle liste numérotée démarrée sous une liste existante continue la numérotation de celle-ci, même séparée par des paragraphs ou des titres ; toute autre liste (puces, code, citation) redémarre à 1 comme la référence. La continuité est appliquée dans la même transaction que la saisie (appendTransaction qui ré-étiquette la liste fraîchement créée par la règle de Tiptap), donc une seule étape d'annulation; le Markdown sur disque conserve le marqueur de départ standard GFM (`3. …`), lu tel quel par Obsidian et Notion. Les listes imbriquées et la reprise manuelle (menu « Reprendre la numérotation ») restent à faire.

Preuves : [raccourcis](../engine/document/shortcuts.ts) (`continuedNumberingStart`, plugin appendTransaction), [tests du moteur](../tests/unit/engine.test.ts) — round-trip `1./2./texte/1. → 3.` et redémarrage après une puce — et [scénario navigateur](../tests/e2e/list-numbering.spec.ts) : frappe réelle `1. Nouvelle entrée`, second `<ol start="3">`, persistence après rechargement.

### Récemment utilisés dans le menu / — 31 octobre 2026

FN-054 progresse : le menu / regroupe en tête une section « Récemment utilisés » avec les commandes réellement employées (6 maximum, sans doublon, preference dans le navigateur) ; les groupes d'origine restent sous la section, sans doublon d'entrée. Avec un filtre, la liste reprend le classement simple. La mise à jour se fait à l'application effective de la commande (clic, Entrée) et re-survit au rechargement de la page. Restes selon la référence : la persistance cross-fenêtres et l'exclusion éventuelle des sous-menus `turn`/couleurs de la liste, et la comparaison visuelle du menu filtré.

Preuves : [classement et tri des récents](../engine/operations/slash-commands.ts), [mémorisation navigateur](../ui/features/editor/lib/slash-recents.ts) (localStorage interdit au moteur, frontière vérifiée par [check-architecture](../scripts/check-architecture.mjs)), [test du tri](../tests/unit/engine.test.ts), [parcours navigateur](../tests/e2e/slash-recents.spec.ts) avec rechargement et capture `slash-recents.png`.

### Visionneuse image — 31 octobre 2026

FN-118 progresse : un double-clic ouvre la visionneuse plein écran de la référence — fond sombre, image centrée, `Fermer l'aperçu` (bouton ×, Échap ou clic hors image) — avec `Télécharger` (attribut download ; téléchargement natif pour les pièces du coffre), `Remplacer` (rouvre le dialogue média déjà utilisé par l'insertion ; la source remplacée conserve alt, légende et largeur en une étape d'annulation) via la couche d'événements `fotion-replace-image` sous la configuration de l'éditeur. Le critère reste partiel : remplacer par un fichier importé local doit aussi couvrir les vidéos/audio, l'ouverture depuis la visionneuse des références externes reste dans un onglet classique, et aménagement image par image (zoom/repositionnement) reste ouvert (FN-119).

Preuves : [visionneuse](../ui/features/editor/extensions/image-view.ts) (double-clic, barre des actions, Échap), [remplacement de source](../ui/features/editor/components/DocumentEditor.tsx) (`insertMedia` avec nœud remplacé), [parcours navigateur](../tests/e2e/image-lightbox.spec.ts) : image importée dans le coffre, ouverture, Échap, remplacement par un second fichier, source unique dans le Markdown sauvegardé, capture `lightbox.png`.

### Bases de données v1 : vue tableau — 7 novembre 2026

FN-166, FN-167, FN-084 : `/vue tableau` crée une base en ligne (une sous-page qui porte le schéma) et insère sa vue dans la page ; « + Nouvelle page » crée une ligne, qui est une vraie page ouvrable. Les lignes n’apparaissent pas dans l’arborescence de la barre latérale, comme dans Notion. FN-172 : ajout de propriété par type et renommage ; masquage, réordonnancement et suppression restent à faire. FN-182 à FN-190 : texte, nombre, sélection, sélection multiple, statut, date (jour), case à cocher, URL, e-mail et téléphone sont éditables dans les cellules ; une option nouvelle est ajoutée au schéma avec la couleur suivante de Notion. FN-203 : tableau sans redimensionnement ni pied de calcul. Format : [FotionMark — bases](FOTIONMARK.md#bases-de-données). Preuves : [scénario navigateur](../tests/e2e/database.spec.ts), tests unitaires FotionMark et coffre.

### Bases de données : Kanban, menus de propriété et fiche de ligne — 7 novembre 2026

FN-206 : `/vue kanban` crée une base avec une propriété Statut (Pas commencé / En cours / Terminé) ; une colonne par option, « Sans … » en tête quand des cartes n’ont pas de valeur, compteur, « + Nouvelle page » par colonne (la ligne reçoit la valeur de la colonne), glisser une carte vers une autre colonne change sa valeur. Le menu de la vue bascule entre Tableau et Kanban et choisit le regroupement. FN-172, FN-173 : menu de propriété (renommer, changer le type avec conversion des valeurs, supprimer). FN-178 : une ligne s’ouvre en pleine page avec ses propriétés sous le titre, éditables comme dans le tableau ; aperçu centré et latéral restent à faire. Le fil d’Ariane affiche « Sans titre » pour une page sans titre. Preuves : [scénarios navigateur](../tests/e2e/database.spec.ts).

### Bases de données : filtres, tris et recherche — 7 novembre 2026

FN-216 : bouton « Filtrer » → choix de la propriété → règle ouverte aussitôt (condition selon le type, valeur : option, date, nombre, texte, coché) ; pastilles de filtre sous les onglets, « + Filtre », « Supprimer le filtre » ; une nouvelle ligne reçoit la valeur filtrée et reste visible. FN-218 : « Trier » → propriété, Croissant/Décroissant, plusieurs tris, pastille « ↓ Nom » ou « 2 tris ». Recherche de vue (loupe), non enregistrée. Les tris se réordonnent par glisser (poignée ⋮⋮ dès deux tris ; le premier décide d’abord). Dates relatives (21 novembre 2026) : une règle de date propose Aujourd’hui, Hier, Demain, Il y a une semaine, Dans une semaine, Il y a un mois, Dans un mois ou Date exacte ; le mot est écrit dans le filtre (`due >= next-week`) et suit donc le calendrier. Écarts restants : filtres « Moi » et périodes (« cette semaine »), groupes imbriqués (FN-217). Format : [FotionMark, « Filtres et tris »](FOTIONMARK.md#bases-de-données).

### Bases de données : aperçu latéral d’une ligne — 7 novembre 2026

FN-178 : « Ouvrir » (tableau) et le titre d’une carte (Kanban) ouvrent la ligne dans un panneau à droite, sous la barre du haut : titre, propriétés et contenu modifiables, « » » ferme, ⤢ « Ouvrir en pleine page », Échap ferme quand aucun menu n’est ouvert ; naviguer vers une autre page ferme l’aperçu. Restent l’aperçu centré et le choix du mode d’ouverture par vue. Preuve : capture `row-peek.png` du [scénario navigateur](../tests/e2e/database.spec.ts).

Propriétés par vue (7 novembre 2026) : menu de la vue → « Propriétés », masquer ou réafficher une propriété dans cette vue seulement (FN-203 partiel). Reste le réordonnancement par glisser.

Vues liste et galerie (7 novembre 2026) : `/vue liste`, `/vue galerie`, ou « Options de la vue » → Disposition. Liste : une ligne par page, icône, titre, valeurs visibles non vides à droite. Galerie : grille de cartes (zone d’aperçu, titre, valeurs). Le titre ouvre l’aperçu latéral ; filtres, tris, recherche et propriétés visibles s’appliquent. Restent l’aperçu du contenu ou de la couverture dans la carte et la taille des cartes (FN-207, FN-208 partiels). Preuve : capture `database-gallery.png`.

Page verrouillée (7 novembre 2026) : les vues de base et les propriétés sous le titre passent en lecture seule (champs non modifiables, « + Nouvelle page », « + » et « + Ajouter une propriété » masqués, glisser désactivé) ; « Ouvrir » et la recherche restent disponibles ; déverrouiller rend la main sans rechargement.

Sélecteur de date (7 novembre 2026) : une propriété Date s’affiche « 20 novembre 2026 » et s’édite dans le menu de Notion — champ de saisie (AAAA-MM-JJ, Entrée), mois en toutes lettres, « Aujourd’hui », ‹ ›, grille lundi en tête avec aujourd’hui en rouge et le jour choisi en bleu, « Effacer ». « Inclure l’heure » (21 novembre 2026) ajoute un champ Heure : la valeur devient `2026-11-20T14:30` (heure locale, ISO 8601), affichée « 20 novembre 2026 14:30 » ; choisir un autre jour garde l’heure, désactiver l’interrupteur la retire. Restent la date de fin, le fuseau et le format d’affichage (FM-062). Preuve : capture `date-picker.png`.

Base de données pleine page (7 novembre 2026) : `/base de données pleine page` crée une sous-page qui est la base (`database:` dans son YAML, contenu `::database-view` sans `src`), insère un lien vers elle et l’ouvre ; ses lignes n’apparaissent pas dans la barre latérale. Couleurs du calendrier et des filtres actifs passées sur les jetons du thème (clair et sombre).

Vue calendrier (21 novembre 2026) : `/vue calendrier` crée une base avec une propriété Date, ou « Options de la vue » → Calendrier ; « Afficher le calendrier par » choisit la propriété Date (`dateProperty`). Grille du mois, lundi en tête, aujourd’hui en rouge, ‹ Aujourd’hui › (mois non enregistré) ; chaque page sur le jour de sa date, « + » au survol d’un jour crée une page à cette date, glisser une carte vers un autre jour change sa date (l’heure éventuelle est conservée). « Sans date N » liste les pages sans date : un clic ouvre l’aperçu, un glisser vers un jour lui donne cette date. Les propriétés visibles (hors date) s’affichent sous le titre de chaque entrée. Une entrée avec heure l’affiche devant son titre ; dans un jour, les entrées avec heure viennent d’abord, par heure. Options de la vue → « Afficher » Mois ou Semaine (`scale=week`) : sept jours du lundi au dimanche, « Semaine du … », ‹ › d’une semaine. Reste les intervalles sur plusieurs jours (FN-208 partiel). Preuve : capture `database-calendar.png` du [scénario navigateur](../tests/e2e/database.spec.ts).

Calculs de pied de tableau (21 novembre 2026) : sous le tableau, « Calculer ⌄ » apparaît au survol de chaque colonne (Nom compris) ; Tout compter, valeurs, valeurs uniques, vides, non-vides et leurs pourcentages ; Somme, Moyenne, Min, Max pour un nombre ; Cochées, Non cochées, pourcentage pour une case. Le résultat porte sur les lignes affichées (filtres et recherche appliqués) ; le choix est écrit dans `calc` de la directive, jamais le résultat. Restent médiane, plage, les calculs de dates et ceux des autres dispositions (FN-224 partiel). Preuves : test unitaire FotionMark, capture `database-calc.png`.

Menu de ligne (21 novembre 2026) : au survol d’une ligne du tableau, « ⋯ » à côté de « Ouvrir » propose Ouvrir, Dupliquer (titre suivi de « (copie) », icône, valeurs et contenu) et Supprimer (la ligne part dans la corbeille, restaurable). Masqué sur une page verrouillée. Le même menu s’ouvre au clic droit sur une carte Kanban, un élément de liste ou de galerie et une entrée du calendrier. Sélection multiple (21 novembre 2026) : une case au début de chaque nom (au survol, ou dès qu’une ligne est cochée) et « Tout sélectionner » dans l’en-tête ; la barre « N sélectionnées » duplique ou supprime toutes les lignes cochées, ou désélectionne. « Modifier » dans la barre choisit une propriété puis une valeur (option, Coché / Non coché, Vider, ou saisie validée par son type) écrite dans toutes les lignes cochées ; les propriétés calculées, les relations et les fichiers ne s’y modifient pas encore. L’archivage est la corbeille (FN-174 et FN-176 faits). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Format des nombres (21 novembre 2026) : menu de propriété → « Format du nombre » : Nombre, Nombre avec séparateurs, Pourcentage (0,5 → 50 %), Euro, Dollar. Le format s’applique aux cellules (la valeur brute revient pendant la saisie), à la liste, à la galerie et aux Somme/Moyenne/Min/Max du pied de tableau ; le fichier de la ligne garde un nombre YAML simple, le schéma porte `format`. Restent les autres devises, la précision et l’affichage en barre ou anneau (FN-184). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Réordonner les colonnes (21 novembre 2026) : glisser l’en-tête d’une colonne du tableau sur une autre la place à cet endroit, dans cette vue seulement (ordre écrit dans `properties` de la directive, absent quand c’est l’ordre du schéma). Désactivé sur une page verrouillée. Le menu d’en-tête propose aussi « Masquer dans la vue » (la colonne revient par Options de la vue → Propriétés). Le menu « Propriétés » de la vue liste les propriétés visibles dans l’ordre de la vue, puis les masquées ; glisser une propriété visible la réordonne (FN-172 : création, renommage, réordonnancement, masquage et suppression couverts ; reste le masquage global hors vue). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Groupes vides du Kanban (21 novembre 2026) : Options de la vue → « Masquer les groupes vides » (case cochable) ne garde que les colonnes qui ont des cartes ; écrit `hideEmpty=true` dans la directive. Un groupe se masque aussi à la main (⊘ au survol de son en-tête) : il rejoint « Groupes masqués » à droite avec son compteur, un clic le réaffiche ; écrit `hiddenGroups` (noms encodés, une virgule dans un nom ne casse rien). Reste le repli des groupes en tableau (FN-220 partiel). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Taille des cartes de la galerie (21 novembre 2026) : Options de la vue → « Taille des cartes » Petite, Moyenne (défaut, non écrite) ou Grande ; écrit `cardSize` dans la directive. La couverture de la page remplit l’aperçu de sa carte ; sans couverture, l’aperçu montre le début du contenu en texte brut. « Aperçu de la carte » (Options de la vue) choisit Aucun, Couverture de la page ou Contenu de la page, écrit dans `cover`. Une propriété Fichiers peut aussi servir d’aperçu : sa première image (par l’extension) remplit la carte. Reste le cadrage (FN-207 partiel). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

URL, e-mail et téléphone (21 novembre 2026) : une valeur valide affiche « ↗ » au survol de la cellule (et sous le titre d’une ligne ouverte) : le site s’ouvre dans un nouvel onglet (`https://` ajouté s’il manque), l’e-mail en `mailto:`, le téléphone en `tel:`. Seuls ces liens sont produits : un `javascript:` ou une valeur invalide n’a pas de lien (FN-190). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Dernière modification (21 novembre 2026) : type de propriété `edited` (« Dernière modification », ◷) : la date et l’heure d’enregistrement du fichier de la ligne, en lecture seule ; filtrable (avant/après, comme une date), triable, comptable dans le pied de tableau ; une conversion vers ce type laisse les valeurs existantes intactes. Reste la date de création, qui demande la date de naissance du fichier côté serveur (FN-196 partiel). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Cartes Kanban (21 novembre 2026) : une carte affiche toutes ses valeurs visibles non vides (nombres formatés, dates, cases, options), sauf celle du regroupement, comme la liste et la galerie (FN-206). Date de création (FN-196) en attente d’une décision de format : le coffre enregistre par renommage atomique, la date de naissance du fichier change donc à chaque sauvegarde ; il faudrait une clé `created` écrite à la création de la page.

Identifiant unique (21 novembre 2026) : type « ID » (№). À l’ajout (ou à la conversion vers ce type), les lignes existantes sont numérotées de la plus anciennement enregistrée à la plus récente — le coffre ne connaît pas la date de création —, puis chaque nouvelle ligne et chaque copie reçoit le numéro suivant ; le compteur `next` vit dans le schéma, la ligne garde un entier. Préfixe facultatif dans le menu de propriété (`BUG` → « BUG-3 »). En lecture seule, filtrable et triable comme un nombre. Reste l’ordre exact de création (FN-196). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Barre et anneau (21 novembre 2026) : menu d’une propriété Nombre → « Afficher comme » Nombre, Barre ou Anneau ; « Diviser par » (100 par défaut) fixe la valeur pleine. La cellule garde le nombre éditable suivi de la jauge (rôle `meter`, pourcentage annoncé). Restent la couleur de la jauge et l’option « Afficher le nombre » (FN-184 partiel). Preuves : test unitaire FotionMark, capture `number-ring.png`.

Colonnes redimensionnables (21 novembre 2026) : le bord droit d’un en-tête de colonne (Nom compris) se tire pour élargir ou réduire la colonne (80 px au minimum) ; la largeur est écrite dans `columnWidths` de la directive au relâchement et reprise au rechargement. Désactivé sur une page verrouillée (FN-203 : colonnes redimensionnables, cellules éditables et pied de calcul couverts ; reste le retour à la ligne, FN-204). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Filtres Et/Ou (21 novembre 2026) : dès deux règles, le menu d’une règle propose « Lien entre les filtres » : Et (toutes les conditions) ou Ou (au moins une) ; « ou » s’affiche entre les pastilles, l’expression s’écrit `a or b`. Sous « Ou », une nouvelle ligne ne reçoit aucune valeur imposée et une règle encore vide est ignorée. Restent les groupes imbriqués (FN-217 partiel). Preuves : tests unitaires FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Limite de chargement (21 novembre 2026) : tableau, liste et galerie affichent les 50 premières pages (Options de la vue → « Limite de chargement » 10, 25, 50 ou 100, écrit dans `limit`), puis « Charger plus (N restantes) » en ajoute autant, sans l’enregistrer. Le pied de tableau compte toutes les lignes filtrées, chargées ou non. Le Kanban charge de même, colonne par colonne (26 décembre 2026). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Retour à la ligne (21 novembre 2026) : Options de la vue → « Retour à la ligne » (tableau) : les titres et les propriétés Texte passent sur plusieurs lignes et la ligne du tableau grandit ; Entrée valide toujours sans insérer de saut de ligne ; écrit `wrap=true`. Reste le retour à la ligne par colonne (FN-204 partiel). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Fichiers et médias (21 novembre 2026) : type de propriété 📎 : chaque fichier s’affiche par son nom (nom d’origine pour un fichier importé) et s’ouvre dans un nouvel onglet ; « + » ouvre le menu : retirer un fichier (×), « Importer un fichier » (copié dans `attachments/` du coffre) ou coller un lien http(s). La ligne garde une liste YAML ; tout autre schéma (`javascript:`, `file:`, chemin relatif) est refusé à l’écriture et signalé à la lecture. Filtre : vide / non vide. Une image s’affiche en vignette dans la cellule (nom en texte alternatif et en infobulle) et peut servir d’aperçu de galerie. Restent l’agrandissement d’une image et le réordonnancement des fichiers (FN-191 partiel). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Relation (21 novembre 2026) : type de propriété ↗ ; le menu de la propriété choisit la « Base liée » (`target` dans le schéma). La cellule affiche les pages liées (un clic ouvre l’aperçu, une page supprimée s’affiche « Page introuvable ») ; « + » ouvre la recherche dans les lignes de la base liée, un clic lie ou délie (✓). La ligne garde la liste des identifiants de pages. « Afficher dans <base liée> » crée la propriété d’en face (nommée d’après cette base, `reciprocal` des deux côtés) et recopie les liens existants ; ensuite, lier ou délier d’un côté met l’autre à jour ; décocher retire la propriété d’en face (ses valeurs restent dans les fichiers). Filtre par page liée : « Contient » / « Ne contient pas » une page de la base liée, choisie par son titre et écrite par son identifiant (`client contains abc.md`). Reste le tri sur une relation (FN-193 partiel). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Agrégation (21 novembre 2026) : type de propriété ⤴ ; son menu choisit la relation, la propriété des pages liées (Nom compris) et « Afficher l’original » (valeurs listées) ou un calcul (total, valeurs, vides, pourcentages, somme, moyenne, min, max, cochées…). Le résultat est recalculé à chaque affichage et jamais écrit ; les sommes d’un nombre suivent son format. Elle n’est pas encore filtrable ni triable (FN-194 partiel). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Modèles de base (21 novembre 2026) : « Modèles ⌄ » dans la barre de la vue liste les modèles de la base (pages de la base avec `template: true`, jamais affichées comme lignes, ni proposées dans les relations, agrégations et numérotations) ; un clic crée une page avec leur titre, icône, contenu et valeurs (filtres de la vue appliqués, nouveaux ID) et l’ouvre ; ✎ ouvre le modèle ; « + Nouveau modèle » en crée un. Le coffre lit et écrit `template: true` (false retire la clé). Un modèle ouvert affiche « Vous modifiez un modèle de … ». ☆/★ fait d’un modèle le modèle par défaut de la vue (attribut `template`) : « + Nouvelle page », « + » d’une colonne ou d’un jour l’utilisent, avec la valeur de la colonne ou du jour en plus. Restent le modèle par défaut au niveau de la base et les variables `@aujourd’hui`, `@moi` (FN-244, FN-245, FM-077). Preuves : test unitaire du coffre, [scénario navigateur](../tests/e2e/database.spec.ts).

Ordre manuel (21 novembre 2026) : sans tri, toutes les vues suivent l’ordre de la base (`database.order` dans le schéma, jamais dans les lignes) ; une nouvelle page, une copie ou une page créée depuis un modèle s’ajoute à la fin ; dans le Kanban, une carte lâchée sur une autre se place avant elle (et prend la valeur de sa colonne). Avant, l’ordre sans tri dépendait de la lecture du dossier. Dans le tableau, ⋮⋮ (au survol, sans tri) glisse une ligne avant une autre ; en liste et en galerie, l’élément entier se glisse. Dans le Kanban, glisser l’en-tête d’une colonne avant une autre réordonne les options de la propriété dans le schéma, donc les groupes (comme Notion). Restent les sous-groupes (FN-219 partiel). Preuves : test unitaire FotionMark, [scénario navigateur](../tests/e2e/database.spec.ts).

Vue graphique (21 novembre 2026) : `/vue graphique` (base avec Statut) ou Options de la vue → Graphique ; compte les pages par option de la propriété de regroupement (« Grouper par », comme le Kanban, « Sans … » si besoin) ; « Type de graphique » Barres (hauteur relative, nombre au-dessus) ou Anneau (total au centre, légende) ; couleurs des options ; résumé texte pour les lecteurs d’écran. Filtres et recherche s’appliquent. « Axe Y » : nombre de pages, ou somme, moyenne, min, max d’une propriété Nombre par groupe (`chartValue=prix:sum`), affichés dans le format du nombre. « Lignes » (`chartType=line`) relie un point par groupe, dans l’ordre des options. Restent l’axe X sur une date, les barres horizontales et l’export (FN-210, FN-211 partiels). Preuve : capture `database-chart.png`.

Vue liée (21 novembre 2026) : `/vue liée` (« Vue liée de base de données ») ouvre la recherche limitée aux bases du coffre ; le choix insère `::database-view{src=<base>}` à la place de la ligne vide : la base s’affiche ici sans qu’aucune page ne soit copiée, avec ses propres réglages de vue. Restent plusieurs vues d’une même base dans un bloc à onglets (FN-202) et les sources multiples (FN-169, FN-170 partiels). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Dupliquer une base (21 novembre 2026) : Options d’une vue en ligne → « Dupliquer la base » : nouvelle base « … (copie) » à côté de l’originale (même parent), même schéma, copie de chaque page (titre, icône, contenu, valeurs, modèles compris) dans le même ordre manuel ; une vue vers la copie est insérée sous la vue actuelle avec les mêmes réglages (sauf le modèle par défaut). Une relation réciproque devient à sens unique dans la copie. « Ajouter une description » (Options de la vue) affiche un champ sous le titre ; le texte est écrit dans `database.description`, vidé il disparaît. Une base se déplace comme toute page (FN-171). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Vue flux (21 novembre 2026) : Options de la vue → Flux (`layout=feed`) : les pages l’une sous l’autre, chacune avec son icône, son titre (ouvre l’aperçu), ses valeurs visibles et le début de son contenu (12 lignes au plus, en texte brut) ; filtres, tris, recherche, limite de chargement, menu au clic droit et ordre manuel s’appliquent. Restent les réactions et commentaires, qui dépendent de la collaboration (FN-213 partiel). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Vue formulaire (21 novembre 2026) : Options de la vue → Formulaire (`layout=form`) : Nom puis une question par propriété visible (texte, nombre, liste, cases à cocher multiples, case, date, URL, e-mail, téléphone ; les propriétés calculées, relations et fichiers sont omises) ; « Envoyer » vérifie chaque réponse selon son type (« Réponse invalide pour … » sinon), crée une page de la base (ID attribué, ajoutée à la fin) et vide le formulaire ; les réponses en cours survivent au redessin de la vue. Options de la vue → « Questions obligatoires » (Nom compris, écrit dans `required`) : marquées d’un astérisque et `aria-required`, une réponse vide bloque l’envoi (« Réponse requise pour … »). Restent les libellés personnalisés et le partage public, qui dépend de la publication (FN-212 partiel). Preuve : [scénario navigateur](../tests/e2e/database.spec.ts).

Colonnes redimensionnables (21 novembre 2026) : l’espace entre deux colonnes de contenu est leur bord (repère gris au survol) ; le glisser partage leur largeur commune (10 % au minimum chacune), les autres colonnes ne bougent pas ; les deux largeurs sont écrites en pourcentage (`:::column{width=63.5%}`, attribut déjà prévu par FotionMark) et reprises au rechargement. Le menu ⋮⋮ d’une rangée de colonnes propose « Supprimer la colonne 1, 2… » (infobulle : son début de texte) : la colonne et ses blocs sont retirés ; s’il n’en reste qu’une, ses blocs reprennent toute la largeur. Écart : dans Notion la poignée vise un bloc à l’intérieur d’une colonne ; ici elle vise la rangée entière. Reste la réorganisation des colonnes (FN-076 partiel). Preuves : tests unitaires `columns.test.ts`, [scénario navigateur](../tests/e2e/editor.spec.ts). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).

Conversion de plusieurs blocs (21 novembre 2026) : avec plusieurs blocs sélectionnés (Échap puis Maj+flèches, Maj+clic ou rectangle), ⌘/Ctrl+/ ou ⋮⋮ → « Transformer en » convertit tous les blocs en une commande (en liste, ils forment une seule liste, comme dans Notion) ; les conversions qui gardent le corps d’un bloc (listes dépliantes, titres dépliants) sont grisées avec l’infobulle « Cette conversion se fait un bloc à la fois. ». Reste la conversion de blocs non textuels mélangés (FN-057 partiel). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).

Presse-papiers multibloc (21 novembre 2026) : une sélection de plusieurs blocs se copie (⌘/Ctrl+C), se coupe (⌘/Ctrl+X) et se colle (⌘/Ctrl+V) comme des blocs, titres compris ; le comportement existait (sélection de blocs de ProseMirror), il est désormais couvert par un scénario navigateur. La ligne vide sur laquelle on colle est remplacée ; un titre en fin de page est toujours suivi d’une ligne vide pour écrire. Entre deux pages de Fotion, les blocs collés gardent leur structure (encadré, tâche) et s’enregistrent dans le Markdown de la page de destination. Entre deux fenêtres de Fotion, des blocs copiés se collent entiers (encadrés, dépliables, colonnes, tâches, mentions, couleurs, toute directive FotionMark) : le texte brut copié est leur Markdown — ce que reçoivent Obsidian et les éditeurs de texte — et le HTML porte un marqueur qui fait relire ce Markdown au collage ; une copie à l’intérieur d’un seul paragraphe ou bloc de code reste du texte simple, collé comme d’habitude (⌘⇧V : les mots seuls) ([scénarios navigateur](../tests/e2e/editor.spec.ts)). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).

Collage brut (21 novembre 2026) : ⌘/Ctrl+V garde le gras et l’italique d’un texte copié dans Fotion ; ⌘/Ctrl+Maj+V colle le texte du presse-papiers sans aucune mise en forme ni lecture Markdown (`*une*` reste tel quel), une ligne par paragraphe ; si le navigateur refuse l’accès au presse-papiers, un message propose ⌘/Ctrl+V. Collage enrichi venant d’autres applications : depuis Word, titres, gras, italique et listes — ses listes dessinées (paragraphes `mso-list` avec puce ou numéro) deviennent de vraies listes à puces ou numérotées, imbriquées selon leur niveau (`wordListsToHtml` ; test unitaire et [scénario navigateur](../tests/e2e/editor.spec.ts)) ; depuis Google Docs, tableaux avec leur gras et italique (FN-033 fait, FN-034 partiel). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).

Collages externes (21 novembre 2026) : vérifiés par un scénario navigateur avec du HTML type — Google Docs (le `<b style="font-weight:normal">` englobant n’ajoute pas de gras, le vrai gras reste), Word (classes `Mso…`, `<o:p>` écartés, titre conservé), page web (`<script>`, `<style>` écartés, liste conservée). Le comportement vient de Tiptap et ProseMirror, sans code propre à Fotion. Un tableau collé depuis Google Docs devient un tableau avec son gras et son italique, sans styles ni marqueurs de Google écrits ([scénario navigateur](../tests/e2e/editor.spec.ts)). Restent les couleurs collées (abandonnées aujourd’hui) et Notion lui-même (FN-034 partiel). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).

Collage Markdown (21 novembre 2026) : un texte brut sans HTML qui ressemble à du Markdown (titre, liste, tâche, citation, bloc de code, tableau, gras ou lien ; `looksLikeMarkdown`) est collé comme des blocs ; le contenu d’un bloc de code reste du texte (`/page`, `# …` n’ouvrent ni menu ni titre) ; jamais de conversion à l’intérieur d’un bloc de code ; ⌘/Ctrl+Maj+V colle toujours le texte brut. Avant, chaque ligne devenait un paragraphe littéral. Les directives FotionMark (`::nom`, `:::nom`) collées depuis un fichier deviennent leurs blocs (colonnes avec leurs largeurs, etc.). FN-035 : reste l’explication d’un collage refusé. Preuves : test unitaire `looksLikeMarkdown`, [scénario navigateur](../tests/e2e/editor.spec.ts).

Entrée et Maj+Entrée (21 novembre 2026) : vérifiés par un scénario navigateur jusqu’au Markdown enregistré — après un titre, Entrée ouvre un paragraphe ; dans un paragraphe et dans une citation, Maj+Entrée coupe la ligne sans changer de bloc ; dans un bloc de code, Entrée ajoute une ligne de code. Une tâche continue en tâche, Entrée dans un encadré ajoute un paragraphe dans l’encadré. Frontières vérifiées (21 novembre 2026) : Entrée au début d’un titre ouvre une ligne vide au-dessus, le texte garde le curseur ; Entrée sur un élément de liste vide sort de la liste ; Maj+Entrée fait un saut de ligne ; Entrée à la fin du titre d’un dépliable ouvert crée son premier bloc, fermé un nouveau dépliable en dessous ([scénario navigateur](../tests/e2e/editor.spec.ts)). Restent les tableaux (FN-027 partiel).

Correctif (21 novembre 2026) : une liste dépliante écrite `<details open>` ou avec d’autres attributs (forme fréquente sur GitHub et dans Obsidian) n’était pas reconnue : elle était réécrite en texte échappé (`&lt;details open&gt;`) à l’enregistrement. Elle est maintenant lue comme une liste dépliante et ses attributs sont réécrits tels quels. Preuve : test unitaire `markdown.test.ts` (échoue sans le correctif). Preuve : [scénario navigateur](../tests/e2e/editor.spec.ts).
