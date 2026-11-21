import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Editor } from '@tiptap/core';
import { documentExtensions, convertToggle, countWords, countCharacters, previewText, looksLikeMarkdown, coverImage, resolveImportLink, slashCommands, searchSlashCommands, slashQuery, withRecentSlashCommands, PageIndex, recencyGroup, BlockSelection, blockRange, moveSelectionTo, parseDatePhrase, dateSuggestions, formatDate, type SlashCommand } from '../../engine';
const { JSDOM } = createRequire(import.meta.url)('jsdom');
const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });

test('document engine works without UI views and keeps the Markdown contract', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: '# Titre **riche**\n\n> [!NOTE]\n> Un encadré\n\n<details>\n<summary><h2>Détails</h2></summary>\n\nCorps\n\n</details>\n\n```ts\nconst answer = 42;\n```\n\nFin.', contentType: 'markdown' });
  assert.equal(editor.view.dom.querySelector('button, input, form'), null);
  assert.equal(editor.view.dom.querySelector('.hljs-keyword'), null);
  const before = editor.getJSON();
  const markdown = editor.getMarkdown();
  editor.commands.setContent(markdown, { contentType: 'markdown' });
  assert.deepEqual(editor.getJSON(), before);
  const tr = convertToggle(editor.state, 0, { toggle: true, level: 1 });
  assert.ok(tr); editor.view.dispatch(tr);
  const converted = editor.getJSON();
  editor.commands.setContent(editor.getMarkdown(), { contentType: 'markdown' });
  assert.deepEqual(editor.getJSON(), converted);
  editor.destroy();
});

test('independent engine editors serialize rich tables without sharing UI or schema state', () => {
  const content = '<table data-fotion-table><tr><td colwidth="180"><p>A  B</p><p>Suite</p></td><th><p>Titre</p></th></tr></table>\n\nFin.';
  const first = new Editor({ extensions: documentExtensions(), content, contentType: 'markdown' });
  const second = new Editor({ extensions: documentExtensions(), content: 'Autre page', contentType: 'markdown' });
  const before = first.getJSON();
  first.commands.setContent(first.getMarkdown(), { contentType: 'markdown' });
  assert.deepEqual(first.getJSON(), before);
  assert.equal(second.getMarkdown(), 'Autre page');
  assert.equal(first.view.dom.querySelector('.column-resize-handle') === null, true);
  first.destroy(); second.destroy();
});

test('Notion Markdown shortcuts create toggles and quotes while keeping the typed text', () => {
  const type = (editor: Editor, text: string) => { const { from, to } = editor.state.selection; if (!editor.view.someProp('handleTextInput', f => f(editor.view, from, to, text, () => editor.state.tr.insertText(text, from, to)))) editor.view.dispatch(editor.state.tr.insertText(text, from, to)); };
  const editor = new Editor({ extensions: documentExtensions(), content: 'Résumé', contentType: 'markdown' });
  editor.commands.setTextSelection(1);
  type(editor, '>'); type(editor, ' ');
  assert.equal(editor.state.doc.firstChild?.type.name, 'toggle');
  assert.equal(editor.state.doc.firstChild?.firstChild?.textContent, 'Résumé');
  assert.equal(editor.state.selection.$from.parent.type.name, 'toggleSummary');
  editor.commands.setContent('', { contentType: 'markdown' });
  editor.commands.setTextSelection(1);
  type(editor, '"'); type(editor, ' '); type(editor, 'Cité');
  assert.equal(editor.getMarkdown().trim(), '> Cité');
  editor.commands.setContent('- élément', { contentType: 'markdown' });
  editor.commands.setTextSelection(3);
  type(editor, '>'); type(editor, ' ');
  assert.equal(editor.state.doc.firstChild?.type.name, 'bulletList');
  editor.destroy();
});

test('word count follows Intl word segmentation', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords("L'été — très   chaud, 42 fois !"), 5);
});

test('slash commands are detected like Notion and ranked by relevance', () => {
  assert.deepEqual(slashQuery('/'), { query: '', length: 1 });
  assert.deepEqual(slashQuery('Bonjour /tit'), { query: 'tit', length: 4 });
  assert.deepEqual(slashQuery('/titre 1'), { query: 'titre 1', length: 8 });
  assert.equal(slashQuery('et/ou'), null);
  assert.equal(slashQuery('https://exemple.fr/a'), null);
  assert.equal(slashQuery('/ texte'), null);
  const ids = (query: string) => searchSlashCommands(query, slashCommands).map(command => command.id);
  assert.equal(ids('').length, slashCommands.filter(command => !command.hidden).length);
  assert.equal(ids('h1')[0], 'heading1');
  assert.equal(ids('todo')[0], 'taskList');
  assert.equal(ids('bullet')[0], 'bulletList');
  assert.equal(ids('separateur')[0], 'divider');
  assert.equal(ids('cit')[0], 'quote');
  assert.equal(ids('tbl')[0], 'table');
  assert.deepEqual(ids('zzz'), []);
});

test('search can be limited to titles and groups pages by recency', () => {
  const page = (id: string, title: string, content: string, updated: string) => ({ id, title, content, updated, icon: '', parent: null, favorite: false, cover: '', version: '', trashed: false });
  const pages = [page('a.md', 'Budget', 'Rien', '2026-10-30T08:00:00'), page('b.md', 'Notes', 'Le budget du trimestre', '2026-10-29T08:00:00')];
  const index = new PageIndex(); index.update(pages);
  assert.deepEqual(index.search(pages, 'budget').map(r => r.page.id), ['a.md', 'b.md']);
  assert.deepEqual(index.search(pages, 'budget', { titleOnly: true }).map(r => r.page.id), ['a.md']);
  const now = new Date('2026-10-30T20:00:00');
  assert.equal(recencyGroup('2026-10-30T00:30:00', now), 'Aujourd’hui');
  assert.equal(recencyGroup('2026-10-29T23:00:00', now), 'Hier');
  assert.equal(recencyGroup('2026-10-25T12:00:00', now), '7 derniers jours');
  assert.equal(recencyGroup('2026-10-05T12:00:00', now), '30 derniers jours');
  assert.equal(recencyGroup('2026-01-01T12:00:00', now), 'Plus ancien');
});

test('FotionMark columns open in the editor and unknown blocks are saved back unchanged', () => {
  const source = '::::columns\n:::column{width=60%}\n## Gauche\n\n- [ ] Tâche\n:::\n:::column\nDroite\n:::\n::::\n\n::kanban{src=./Projets view=Statut}\n\n:::column\nIsolée\n:::\n\nFin.';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  const types = editor.getJSON().content?.map(node => node.type);
  assert.deepEqual(types, ['columns', 'directiveBlock', 'directiveBlock', 'paragraph']);
  assert.deepEqual(editor.state.doc.firstChild?.firstChild?.attrs.attributes, { width: '60%' });
  const saved = editor.getMarkdown();
  assert.ok(saved.includes('::kanban{src=./Projets view=Statut}') && saved.includes(':::column\nIsolée\n:::'), saved);
  const before = editor.getJSON();
  editor.commands.setContent(saved, { contentType: 'markdown' });
  assert.deepEqual(editor.getJSON(), before);
  editor.destroy();
});

test('the slash menu pins recently used commands ahead of their group', () => {
  const commands = [{ id: 'heading', label: 'Titre 1', group: 'Blocs de base' }, { id: 'todo', label: 'À faire', group: 'Blocs de base' }, { id: 'divider', label: 'Séparateur', group: 'Médias' }] as unknown as SlashCommand[];
  assert.deepEqual(withRecentSlashCommands(commands, ['divider', 'heading']).map(command => command.id), ['divider', 'heading', 'todo']);
  assert.deepEqual(withRecentSlashCommands(commands, []).map(command => command.id), ['heading', 'todo', 'divider']);
});

test('FotionMark keeps unknown attributes and isolates an invalid child inside a valid block', () => {
  const source = '::::columns{futur=oui}\n:::column{width=40% couleur=bleu}\nA\n\n::sondage{question=Q}\n:::\n:::column\nB\n:::\n::::';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  const columns = editor.state.doc.firstChild!;
  assert.equal(columns.type.name, 'columns');
  assert.deepEqual(columns.firstChild!.content.content.map(node => node.type.name), ['paragraph', 'directiveBlock']);
  assert.equal(editor.getMarkdown(), source);
  assert.equal(editor.view.dom.querySelector<HTMLElement>('.fm-column')?.style.flex, '0 0 40%');
  editor.destroy();
});

// `mod` is Cmd on macOS and Ctrl elsewhere, exactly as ProseMirror's keymap resolves `Mod-`.
const isMac = typeof navigator !== 'undefined' && /Mac|iP(hone|[oa]d)/.test(navigator.platform);
const press = (editor: Editor, key: string, modifiers: { ctrl?: boolean; mod?: boolean; alt?: boolean; shift?: boolean } = {}) => {
  const event = new dom.window.KeyboardEvent('keydown', { key, ctrlKey: !!modifiers.ctrl || (!!modifiers.mod && !isMac), metaKey: !!modifiers.mod && isMac, altKey: !!modifiers.alt, shiftKey: !!modifiers.shift, bubbles: true });
  return editor.view.someProp('handleKeyDown', f => f(editor.view, event as unknown as KeyboardEvent));
};
const typeText = (editor: Editor, text: string) => { for (const char of text) { const { from, to } = editor.state.selection; if (!editor.view.someProp('handleTextInput', f => f(editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to)))) editor.view.dispatch(editor.state.tr.insertText(char, from, to)); } };

test('Notion typing shortcuts: single-tilde strike and lettered lists', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: '', contentType: 'markdown' });
  editor.commands.setTextSelection(1);
  typeText(editor, 'Un ~mot~ ');
  assert.equal(editor.getMarkdown().trim(), 'Un ~~mot~~');
  editor.commands.setContent('', { contentType: 'markdown' }); editor.commands.setTextSelection(1);
  typeText(editor, 'a. Premier');
  assert.equal(editor.state.doc.firstChild?.type.name, 'orderedList');
  editor.destroy();
});

test('numbered lists continue across paragraphs like Notion and restart after other blocks', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: '1. Premier\n2. Second\n\nUn paragraphe de séparation\n\n', contentType: 'markdown' });
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  typeText(editor, '1. Nouvelle entrée');
  const whole = editor.state.doc;
  const children: Array<{ type: { name: string }; attrs?: { start?: number } }> = [];
  whole.content.forEach(node => { children.push(node as unknown as { type: { name: string }; attrs?: { start?: number } }); });
  const newList = children.find(node => node.type.name === 'orderedList' && node.attrs?.start === 3);
  assert.ok(newList, 'the continued list exists');
  assert.match(editor.getMarkdown(), /3\. Nouvelle entrée/);
  // A bullet list in between resets the numbering, like a new list.
  editor.commands.setContent('1. Premier\n\n- une puce\n\n1. Redémarrage\n', { contentType: 'markdown' });
  const afterBullet = editor.state.doc.child(2);
  assert.equal(afterBullet?.type.name, 'orderedList');
  assert.equal(afterBullet?.attrs?.start, 1);
  editor.destroy();
});

test('Notion block keys: turn into, move, Escape block selection, Enter back to text', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: 'Un\n\nDeux\n\nTrois', contentType: 'markdown' });
  editor.commands.setTextSelection(6);
  assert.ok(press(editor, '1', { ctrl: true, shift: true }));
  assert.equal(editor.state.doc.child(1).type.name, 'heading');
  assert.ok(press(editor, '0', { ctrl: true, shift: true }));
  assert.ok(press(editor, '4', { ctrl: true, shift: true }));
  assert.equal(editor.state.doc.child(1).type.name, 'taskList');
  assert.ok(press(editor, 'Enter', { mod: true }));
  assert.equal(editor.state.doc.child(1).firstChild?.attrs.checked, true);
  assert.ok(press(editor, 'ArrowUp', { mod: true, shift: true }));
  assert.deepEqual(editor.state.doc.content.content.map(node => node.textContent), ['Deux', 'Un', 'Trois']);
  editor.commands.setTextSelection(editor.state.doc.content.size - 2);
  assert.ok(press(editor, 'Escape'));
  assert.equal(editor.state.selection.constructor.name, 'BlockSelection');
  assert.ok(press(editor, 'ArrowUp'));
  assert.equal(editor.state.selection.content().content.firstChild?.textContent, 'Un');
  assert.ok(press(editor, 'Enter'));
  assert.equal(editor.state.selection.$from.parent.textContent, 'Un');
  editor.destroy();
});

test('slash catalogue hides actions and colours until the user types', () => {
  const ids = (query: string) => searchSlashCommands(query, slashCommands).map(command => command.id);
  assert.ok(!ids('').includes('duplicate') && !ids('').includes('color-red'));
  assert.equal(ids('dupl')[0], 'duplicate');
  assert.ok(ids('rouge').includes('color-red') && ids('rouge').includes('background-red'));
  assert.equal(ids('turn h1')[0], 'turn-heading1');
  assert.equal(ids('#')[0], 'heading1');
  assert.equal(ids('num')[0], 'orderedList');
});

test('multi-block selection extends, duplicates, moves, deletes and spans nested blocks', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: 'A\n\nB\n\nC\n\nD\n\n- un\n- deux', contentType: 'markdown' });
  const texts = () => editor.state.doc.content.content.map(node => node.textContent);
  editor.commands.setTextSelection(4);
  press(editor, 'Escape'); press(editor, 'ArrowDown', { shift: true });
  assert.ok(editor.state.selection instanceof BlockSelection);
  assert.deepEqual((editor.state.selection as BlockSelection).blocks().map(pos => editor.state.doc.nodeAt(pos)?.textContent), ['B', 'C']);
  press(editor, 'd', { mod: true });
  assert.deepEqual(texts().slice(0, 6), ['A', 'B', 'C', 'B', 'C', 'D']);
  press(editor, 'ArrowUp', { mod: true, shift: true });
  assert.deepEqual(texts().slice(0, 6), ['A', 'B', 'B', 'C', 'C', 'D']);
  press(editor, 'Backspace');
  assert.deepEqual(texts().slice(0, 4), ['A', 'B', 'C', 'D']);
  const range = blockRange(editor.state.doc, 2, editor.state.doc.content.size - 3);
  assert.equal(range?.blocks().length, 5, 'A range from a paragraph into a list item selects whole top-level blocks');
  editor.view.dispatch(editor.state.tr.setSelection(range!));
  assert.match(editor.state.selection.content().content.lastChild?.type.name || '', /bulletList/);
  editor.destroy();
});

test('Tab and Shift+Tab nest blocks like Notion and save them as FotionMark indent', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: 'Parent\n\nEnfant\n\nPetit\n\nSuivant', contentType: 'markdown' });
  const caretIn = (text: string) => { let at = 0; editor.state.doc.descendants((node, pos) => { if (!at && node.isTextblock && node.textContent === text) at = pos + 1; }); editor.commands.setTextSelection(at); };
  caretIn('Enfant'); assert.ok(press(editor, 'Tab'));
  caretIn('Petit'); press(editor, 'Tab'); press(editor, 'Tab');
  assert.equal(editor.getMarkdown(), 'Parent\n\n::::indent\nEnfant\n\n:::indent\nPetit\n:::\n::::\n\nSuivant');
  assert.equal(editor.state.selection.$from.parent.textContent, 'Petit', 'The caret stays in the moved block');
  // Moving a block carries its children; Shift+Tab lifts it and makes what followed its children.
  caretIn('Suivant'); press(editor, 'Tab');
  caretIn('Enfant'); press(editor, 'Tab', { shift: true });
  // A blank line separates a directive from following text (canonical FotionMark); Tiptap keeps a trailing empty paragraph.
  assert.equal(editor.getMarkdown().trim(), 'Parent\n\nEnfant\n\n::::indent\n:::indent\nPetit\n:::\n\nSuivant\n::::');
  const saved = editor.getJSON();
  editor.commands.setContent(editor.getMarkdown(), { contentType: 'markdown' });
  assert.deepEqual(editor.getJSON(), saved);
  editor.commands.setContent('Titre\n\n- un\n- deux', { contentType: 'markdown' });
  caretIn('deux'); press(editor, 'Tab');
  assert.equal(editor.getMarkdown().trim(), 'Titre\n\n- un\n  - deux', 'Lists keep their own Tab');
  editor.destroy();
});

test('Tab under a toggle moves the block into its body', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: '<details>\n<summary>Plier</summary>\n\nCorps\n\n</details>\n\nDedans', contentType: 'markdown' });
  let at = 0; editor.state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent === 'Dedans') at = pos + 1; });
  editor.commands.setTextSelection(at); press(editor, 'Tab');
  const filled = () => editor.state.doc.content.content.filter(node => node.textContent);
  assert.equal(filled().length, 1);
  assert.deepEqual(editor.state.doc.firstChild!.content.content.map(node => node.textContent), ['Plier', 'Corps', 'Dedans']);
  press(editor, 'Tab', { shift: true });
  assert.deepEqual(filled().map(node => node.type.name + ':' + node.textContent), ['toggle:PlierCorps', 'paragraph:Dedans']);
  editor.destroy();
});

test('date phrases are understood in French and English like Notion’s @-menu', () => {
  const now = new Date(2026, 9, 30, 15, 0); // Friday 30 October 2026
  const cases: [string, string | null][] = [['aujourd’hui', '2026-10-30'], ['Demain', '2026-10-31'], ['hier', '2026-10-29'], ['après-demain', null], ['apres demain', '2026-11-01'],
    ['lundi', '2026-11-02'], ['vendredi prochain', '2026-11-06'], ['dans 3 jours', '2026-11-02'], ['dans 2 semaines', '2026-11-13'], ['il y a 2 jours', '2026-10-28'],
    ['25/12', '2026-12-25'], ['31/02', null], ['1 janvier 2027', '2027-01-01'], ['march 3', '2026-03-03'], ['2026-10-30', '2026-10-30'], ['n’importe quoi', null]];
  for (const [phrase, expected] of cases) assert.equal(parseDatePhrase(phrase, now), expected, phrase);
  assert.deepEqual(dateSuggestions('dem', now), ['2026-10-31']);
  assert.equal(formatDate('2026-10-31', now), 'Demain');
  assert.equal(formatDate('2026-10-31T09:00', now, false), '31 octobre 2026 09:00');
});

test('date mentions and reminders round-trip as standard <time> HTML', () => {
  const source = 'Réunion <time datetime="2026-11-02">2 novembre 2026</time> et rappel <time datetime="2026-11-03T09:30" data-reminder="true">3 novembre 2026 09:30</time>.';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  const dates: unknown[] = []; editor.state.doc.descendants(node => { if (node.type.name === 'dateMention') dates.push({ ...node.attrs }); });
  assert.deepEqual(dates, [{ date: '2026-11-02', reminder: false }, { date: '2026-11-03T09:30', reminder: true }]);
  assert.equal(editor.getMarkdown(), source);
  assert.match(editor.view.dom.textContent || '', /@2 novembre 2026|@Aujourd|@Demain|@Hier/);
  editor.destroy();
});

test('link-to-page blocks round-trip as FotionMark and invalid targets are preserved', () => {
  const source = 'Avant\n\n::link-to-page{page=projets.md}\n\n::link-to-page{page=../hors.md}\n\nAprès';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  assert.deepEqual(editor.state.doc.content.content.map(node => node.type.name), ['paragraph', 'link-to-page', 'directiveBlock', 'paragraph']);
  assert.equal(editor.getMarkdown(), source);
  editor.destroy();
});

test('database views round-trip as FotionMark, keeping their label and invalid layouts', () => {
  const source = '# Projets\n\n::database-view[Toutes les tâches]{src=projets.md}\n\n::database-view\n\n::database-view{layout=galaxy}';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  assert.deepEqual(editor.state.doc.content.content.map(node => node.type.name), ['heading', 'database-view', 'database-view', 'directiveBlock']);
  assert.equal(editor.getMarkdown(), source);
  editor.destroy();
});

test('media blocks round-trip as FotionMark and reject unsafe sources', () => {
  const source = '::video{src=attachments/abc123def456-film.mp4}\n\n::audio{src="https://exemple.fr/son.mp3"}\n\n::file{src=attachments/abc123def456-rapport.docx name=rapport.docx size=2048}\n\n::embed{url="https://exemple.fr/carte" height=500}\n\n::bookmark{url="https://exemple.fr" title="Exemple de site" description="Un site."}\n\n::video{src=javascript:alert(1)}';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  assert.deepEqual(editor.state.doc.content.content.map(node => node.type.name), ['video', 'audio', 'file', 'embed', 'bookmark', 'directiveBlock']);
  assert.equal(editor.getMarkdown().replace(/"/g, ''), source.replace(/"/g, '').replace('Exemple de site', 'Exemple de site').replace('Un site.', 'Un site.'));
  editor.destroy();
});

test('breadcrumb and button blocks round-trip, keeping the button label', () => {
  const source = '::breadcrumb\n\n:::button[Ajouter une tâche]\n- [ ] À faire\n:::\n\nFin';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  assert.deepEqual(editor.state.doc.content.content.map(node => node.type.name), ['breadcrumb', 'button', 'paragraph']);
  assert.equal(editor.state.doc.child(1).attrs.label, 'Ajouter une tâche');
  assert.equal(editor.getMarkdown(), source);
  editor.destroy();
});

test('block and inline equations use the standard $$ and $ Markdown syntax', () => {
  const source = 'Aire $\\pi r^2$ d’un disque, mais 5 $ et 6 $ restent du texte.\n\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n\nFin';
  const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
  const names: string[] = []; editor.state.doc.descendants(node => { if (node.type.name.endsWith('Math')) names.push(`${node.type.name}:${node.attrs.latex}`); });
  assert.deepEqual(names, ['inlineMath:\\pi r^2', 'blockMath:\\int_0^1 x^2\\,dx = \\frac{1}{3}']);
  assert.equal(editor.getMarkdown(), source);
  editor.commands.setContent('', { contentType: 'markdown' }); editor.commands.setTextSelection(1);
  typeText(editor, 'Soit $$x^2$$');
  assert.equal(editor.getMarkdown().trim(), 'Soit $x^2$');
  editor.destroy();
});

test('previewText gives the first lines of a page as plain text', () => {
  const content = '# Titre\n\n::database-view{src=a.md}\n\nUn **texte** avec un [lien](./b.md) et `code`.\n- [ ] tâche\n> [!NOTE]\n> citation\n```js\n<!-- fotion:image -->\n1. un\n2. deux\n3. trois';
  assert.equal(previewText(content), 'Titre\nUn texte avec un lien et code.\ntâche\ncitation\nun\ndeux');
  assert.equal(previewText(''), '');
});

test('countCharacters counts graphemes, spaces included, line breaks not', () => {
  assert.equal(countCharacters('Été 👍🏽'), 5);
  assert.equal(countCharacters('a\nb'), 2);
  assert.equal(countCharacters(''), 0);
});

test('looksLikeMarkdown spots Markdown blocks and marks, not ordinary prose', () => {
  for (const text of ['## Notes', 'texte\n- un\n- deux', '1. premier', '> citation', '```js\nx\n```', '| a | b |', 'du **gras** ici', 'voir [la doc](https://x.fr)', '- [ ] tâche', '::::columns\n:::column\nA\n:::\n::::'])
    assert.ok(looksLikeMarkdown(text), text);
  for (const text of ['Bonjour le monde', 'Prix : 3 * 4 = 12', 'Il a dit #1 du classement', 'un - deux', 'a > b', 'Rendez-vous à 10::30'])
    assert.ok(!looksLikeMarkdown(text), text);
});

test('coverImage reads imported and linked image covers, not built-in ones or unsafe values', () => {
  assert.equal(coverImage('attachments/abc-photo.jpg'), '/attachments/abc-photo.jpg');
  assert.equal(coverImage('https://exemple.fr/banniere.png'), 'https://exemple.fr/banniere.png');
  for (const value of ['landscape', 'sage', '', 'attachments/../secret', 'javascript:alert(1)', 'attachments/a b.png']) assert.equal(coverImage(value), undefined, value);
});

test('a block selection dropped before or after another block keeps its order and stays selected', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: 'A\n\nB\n\nC\n\nD\n\nE', contentType: 'markdown' });
  const texts = () => editor.state.doc.content.content.map(node => node.textContent);
  const at = (text: string) => { let found = -1; editor.state.doc.forEach((node, offset) => { if (node.textContent === text) found = offset; }); return { pos: found, node: editor.state.doc.nodeAt(found)! }; };
  editor.view.dispatch(editor.state.tr.setSelection(BlockSelection.create(editor.state.doc, at('B').pos, at('C').pos)!));
  editor.view.dispatch(moveSelectionTo(editor.state, at('E'), true)!);
  assert.deepEqual(texts(), ['A', 'D', 'E', 'B', 'C']);
  assert.deepEqual((editor.state.selection as BlockSelection).blocks().map(pos => editor.state.doc.nodeAt(pos)?.textContent), ['B', 'C']);
  editor.view.dispatch(moveSelectionTo(editor.state, at('A'), false)!);
  assert.deepEqual(texts(), ['B', 'C', 'A', 'D', 'E']);
  assert.equal(moveSelectionTo(editor.state, at('B'), true), null, 'not onto itself');
});

test('resolveImportLink resolves links of an imported folder and refuses to leave it', () => {
  assert.equal(resolveImportLink('Notes/Jour.md', '../img/a%20b.png'), 'img/a b.png');
  assert.equal(resolveImportLink('Notes/Jour.md', 'Autre.md#titre'), 'Notes/Autre.md');
  assert.equal(resolveImportLink('Racine.md', './Notes/Jour.md'), 'Notes/Jour.md');
  for (const link of ['https://x.fr/a.png', '#section', '/abs.md', '../../hors.md', 'mailto:a@b.fr']) assert.equal(resolveImportLink('Notes/Jour.md', link), undefined, link);
});

test('findInDoc finds every occurrence across marks, ignoring case, inside one block only', async () => {
  const { findInDoc } = await import('../../engine/operations/find');
  const editor = new Editor({ extensions: documentExtensions(), content: 'Le **chat** et le CHAT.\n\n- un ch\n- at\n\nchachat', contentType: 'markdown' });
  const ranges = findInDoc(editor.state.doc, 'chat');
  assert.deepEqual(ranges.map(({ from, to }) => editor.state.doc.textBetween(from, to)), ['chat', 'CHAT', 'chat']);
  assert.deepEqual(findInDoc(editor.state.doc, '  '), []);
  assert.equal(findInDoc(editor.state.doc, 'cha').length, 4);
});

test('undo steps: typing groups, a new block or a conversion is its own step', async () => {
  const { undo } = await import('@tiptap/pm/history');
  const editor = new Editor({ extensions: documentExtensions(), content: 'Un', contentType: 'markdown' });
  const text = () => editor.getMarkdown().trim();
  const end = () => editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  end(); editor.commands.insertContent(' deux'); editor.commands.insertContent(' trois');
  editor.commands.splitBlock(); editor.commands.insertContent('Quatre');
  editor.commands.setNode('heading', { level: 1 }); editor.commands.insertContent(' cinq');
  assert.equal(text(), 'Un deux trois\n\n# Quatre cinq');
  const step = () => { undo(editor.state, editor.view.dispatch); return text(); };
  assert.equal(step(), 'Un deux trois\n\n# Quatre');
  assert.equal(step(), 'Un deux trois\n\nQuatre');
  assert.equal(step(), 'Un deux trois');
  assert.equal(editor.state.doc.childCount >= 2, true);
  step();
  assert.equal(step(), 'Un');
});

test('reading a long page stays linear: block tokenizers look within the paragraph only', () => {
  const page = (n: number) => Array.from({ length: n }, (_, i) => `Paragraphe **${i}** avec un [lien](https://example.com/${i}).`).join('\n\n')
    + '\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n- [ ] tâche\n\n> [!NOTE]\n> encadré\n\n<details>\n<summary>Plier</summary>\n\nCorps\n\n</details>\n\n<!-- commentaire -->';
  const time = (n: number) => { const start = performance.now(); const editor = new Editor({ extensions: documentExtensions(), content: page(n), contentType: 'markdown' }); const ms = performance.now() - start; const types = editor.getJSON().content!.slice(-5).map(node => node.type); editor.destroy(); return { ms, types }; };
  time(200);
  const small = time(500), large = time(3000);
  assert.deepEqual(large.types, ['table', 'taskList', 'callout', 'toggle', 'rawHtml']);
  // Six times the text: about six times the time when linear; quadratic tokenizers made it ~36 times.
  assert.ok(large.ms < small.ms * 15 + 200, `${Math.round(small.ms)} ms → ${Math.round(large.ms)} ms`);
});

test('unusedAttachments lists the files no page refers to, trashed pages and encoded paths counting as uses', async () => {
  const { unusedAttachments } = await import('../../engine/pages/page-links');
  const files = ['attachments/a1-photo.png', 'attachments/b2-plan détaillé.pdf', 'attachments/c3-couverture.jpg', 'attachments/d4-cellule.png', 'attachments/e5-jetee.png', 'attachments/f6-oubli.png'].map(path => ({ path, size: 1 }));
  const pages = [
    { content: '![](attachments/a1-photo.png) et [plan](attachments/b2-plan%20d%C3%A9taill%C3%A9.pdf)', cover: 'attachments/c3-couverture.jpg' },
    { content: '', values: { fichiers: ['attachments/d4-cellule.png'] } },
    { content: '![](attachments/e5-jetee.png)', trashed: true },
  ];
  assert.deepEqual(unusedAttachments(files, pages).map(f => f.path), ['attachments/f6-oubli.png']);
});

test('wordListsToHtml turns Word list paragraphs into nested lists without their drawn markers', async () => {
  const { wordListsToHtml } = await import('../../engine/operations/paste');
  const item = (id: string, level: number, marker: string, text: string) => `<p class=MsoListParagraph style='mso-list:${id} level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'>${marker}<span>&nbsp;&nbsp;</span></span><![endif]>${text}<o:p></o:p></p>`;
  const html = `<h1>Titre</h1>${item('l0', 1, '·', 'Premier')}${item('l0', 2, 'o', 'Sous-point')}${item('l0', 1, '·', 'Second')}<p>Entre</p>${item('l1', 1, '1.', 'Un')}${item('l1', 1, '2.', '<b>Deux</b>')}`;
  const out = new DOMParser().parseFromString(wordListsToHtml(html), 'text/html').body;
  const shape = (list: Element): unknown => [...list.children].map(li => [li.querySelector(':scope > p')?.textContent?.trim(), ...[...li.querySelectorAll(':scope > ul, :scope > ol')].map(sub => ({ [sub.tagName]: shape(sub) }))]);
  const lists = [...out.children].filter(el => ['UL', 'OL'].includes(el.tagName));
  assert.deepEqual(lists.map(list => ({ [list.tagName]: shape(list) })), [
    { UL: [['Premier', { UL: [['Sous-point']] }], ['Second']] },
    { OL: [['Un'], ['Deux']] },
  ]);
  assert.equal(out.querySelector('ol b')?.textContent, 'Deux');
  assert.equal(wordListsToHtml('<p>Sans liste</p>'), '<p>Sans liste</p>');
});
