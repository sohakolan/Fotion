import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Editor, getSchema, type JSONContent } from '@tiptap/core';
import { editorExtensions } from '../../ui/features/editor/extensions/editor-extensions';
import { documentExtensions } from '../../engine';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });

/**
 * FN-311: every block and mark the editor knows comes back from Markdown as it was. The corpus holds one example of
 * each; a node or mark added to the schema without an example here makes the first test fail.
 */
const corpus = `# Titre 1

## Titre 2

### Titre 3

Texte **gras**, *italique*, <u>souligné</u>, ~~barré~~, \`code\`, [lien](https://example.com), <span data-fotion-color="red">rouge</span>, $x^2$ et une ligne\\
coupée.

Mention [Page cible](./cible.md "fotion:page") et date <time datetime="2026-10-30">30 octobre 2026</time>, wiki [[Notes]] et note[^1].

> Une citation

- puce
  - imbriquée

1. un
2. deux

- [ ] à faire
- [x] fait

---

| A | B |
| --- | --- |
| 1 | 2 |

![Légende](attachments/abc-photo.png)

<nav data-fotion-toc></nav>

> [!NOTE]
> Un encadré

<details>
<summary>Plier</summary>

Corps

</details>

\`\`\`ts
const answer = 42;
\`\`\`

:::columns
:::column
Gauche
:::
:::column
Droite
:::
:::

Avant le retrait

:::indent
Retrait
:::

::link-to-page{page=cible.md}

::database-view{src=base.md}

:::database-views
::database-view[Suivi]{src=base.md layout=board}
::database-view{src=base.md}
:::

::video{src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"}

::audio{src=attachments/abc-son.mp3}

::pdf{src=attachments/abc-doc.pdf}

::file{src=attachments/abc-a.txt name=a.txt size=7}

::embed{url=https://example.com/carte}

::bookmark{url=https://example.com}

::breadcrumb

:::button[Ajouter]
- [ ] nouvelle tâche
:::

:::button[Clore]
::confirm{message="Clore la semaine ?"}

::edit-page{in=taches.md filter="statut = Fait" set="archive = true"}

::add-page{to=taches.md title=Suite open=true}

- [ ] ensuite

::open{url=https://example.com}
:::

:::synced{id=s-abcdefghij}
Partagé
:::

:::synced{src=autre.md#s-0123456789}
## Titre

Texte
:::

$$
E = mc^2
$$

::inconnu{a=1}

<!-- commentaire -->

[^1]: La note.
`;

// Read and written by the engine (no views); the list of what must be covered comes from the full editor schema.
const read = (markdown: string) => { const editor = new Editor({ extensions: documentExtensions(), content: markdown, contentType: 'markdown' }); const json = editor.getJSON(), written = editor.getMarkdown(); editor.destroy(); return { json, written }; };
const used = (json: JSONContent, nodes = new Set<string>(), marks = new Set<string>()) => {
  if (json.type) nodes.add(json.type);
  for (const mark of json.marks ?? []) marks.add(mark.type);
  for (const child of json.content ?? []) used(child, nodes, marks);
  return { nodes, marks };
};

test('the round-trip corpus holds every block and mark of the editor', () => {
  const schema = getSchema(editorExtensions()), { nodes, marks } = used(read(corpus).json);
  assert.deepEqual(Object.keys(schema.nodes).filter(name => !nodes.has(name)), [], 'nodes without an example');
  assert.deepEqual(Object.keys(schema.marks).filter(name => !marks.has(name)), [], 'marks without an example');
});

test('every block and mark is read, written and read back the same, and writing again changes nothing', () => {
  const first = read(corpus), second = read(first.written);
  assert.deepEqual(second.json, first.json);
  assert.equal(second.written, first.written);
});

test('a table saved with dir="auto" (an earlier version leaked it) is written back without it', () => {
  const { written } = read('<table data-fotion-table=""><colgroup><col style="width: 100px;"></colgroup><tbody><tr><td colwidth="100"><p dir="auto">Cellule</p></td></tr></tbody></table>');
  assert.match(written, /Cellule/);
  assert.doesNotMatch(written, /dir=/);
});

test('a container directive left unclosed is kept as written to the end of the file, never split or closed', () => {
  for (const source of ['Avant\n\n:::columns\n:::column\nGauche\n:::\n\nFin du fichier', 'Avant\n\n:::indent\nRetrait sans fin', ':::button[Ok]\n- x']) {
    const { json, written } = read(source);
    assert.equal(written, source, source);
    assert.equal(json.content!.at(-1)!.type, 'directiveBlock', source);
    assert.equal(read(written).written, source);
  }
});

test('adversarial pages read in linear time: deep nesting, many attributes, huge lines, long runs of * and [', () => {
  const nest = (n: number) => { let s = 'cœur'; for (let i = 0; i < n; i++) s = `${':'.repeat(3 + i)}indent\n${s}\n${':'.repeat(3 + i)}`; return s; };
  const cases: [string, (n: number) => string, number][] = [
    ['imbrication', nest, 10],
    ['attributs', n => `::video{${Array.from({ length: n }, (_, i) => `a${i}=x`).join(' ')}}`, 1000],
    ['ligne', n => 'mot '.repeat(n / 4), 100_000],
    ['astérisques', n => '*'.repeat(n) + 'x', 5000],
    ['crochets', n => '['.repeat(n) + 'x', 5000],
  ];
  for (const [label, make, n] of cases) {
    const time = (size: number) => { const source = make(size), start = performance.now(); read(source); return performance.now() - start; };
    time(n);
    const small = time(n), large = time(n * 10);
    // Ten times the input: about ten times the time when linear (quadratic was ~100 times: 27 s for 100 000 « * »).
    assert.ok(large < small * 30 + 300, `${label} : ${Math.round(small)} ms → ${Math.round(large)} ms`);
  }
});

test('editors do not pile their tokenizers onto marked: each has its own, the global one stays untouched', async () => {
  const { marked } = await import('marked');
  const before = (marked.defaults as { extensions?: { block?: unknown[] } }).extensions?.block?.length ?? 0;
  for (let i = 0; i < 20; i++) read('Paragraphe **gras** et [lien](https://example.com).');
  // Before: 23 more on the global marked for every editor created, every page read through all of them.
  assert.equal((marked.defaults as { extensions?: { block?: unknown[] } }).extensions?.block?.length ?? 0, before);
});

test('lines starting with an abbreviation stay text; numbered lists are numbered with digits only', () => {
  for (const source of ['M. Dupont est venu.', 'Dr. House', 'a. premier\nb. second', 'i. un\nii. deux', '- w. suite\n  - sous-point']) {
    const { json, written } = read(source);
    assert.equal(written, source, source);
    assert.notEqual(json.content![0].type, 'orderedList', source);
  }
  assert.equal(read('3. trois\n4. **quatre**').written, '3. trois\n4. **quatre**');
});

test('two tables in a row read back as two tables, with no empty paragraph between them', () => {
  const { written, json } = read('| A | B |\n| --- | --- |\n| 1 | 2 |\n\n| C | D |\n| --- | --- |\n| 3 | 4 |');
  assert.deepEqual(json.content!.map(node => node.type), ['table', 'table']);
  assert.deepEqual(read(written).json.content!.map(node => node.type), ['table', 'table']);
});

test('a footnote call or wiki link in a table cell survives, in a Markdown table or an older HTML one', () => {
  const gfm = '| A | B |\n| --- | --- |\n| [^2] | [[Note]] |';
  const first = read(gfm);
  assert.match(first.written, /\| \[\^2\] +\| \[\[Note\]\] \|/);
  assert.equal(read(first.written).written, first.written);
  const html = '<table data-fotion-table=""><tbody><tr><td><p>Voir <sup data-fotion-inline="[^1]" class="fotion-footnote-ref">1</sup> ici</p></td><td colspan="2"><p>x</p></td></tr></tbody></table>';
  assert.match(read(html).written, /\[\^1\]/);
});

test('an image alt text with [ ] or \\ stays the same through saves (escapes no longer pile up)', () => {
  const editor = new Editor({ extensions: documentExtensions(), content: { type: 'doc', content: [{ type: 'image', attrs: { src: 'attachments/abc-a.png', alt: 'Plan [v2] \\ final' } }] } });
  let written = editor.getMarkdown(); editor.destroy();
  for (let save = 0; save < 3; save++) written = read(written).written;
  const alt = (read(written).json.content![0].attrs as { alt: string }).alt;
  assert.equal(alt, 'Plan [v2] \\ final', written);
});

test('pages from anywhere never turn into active scripts: dangerous links, handlers and blocks are neutralised', () => {
  const html = (source: string) => { const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' }); const out = editor.getHTML(); editor.destroy(); return out; };
  for (const source of ['[clic](javascript:alert(1))', '[clic](JaVaScRiPt:alert(1))', '[clic](data:text/html,<script>alert(1)</script>)', '[clic](vbscript:x)', '<a href="javascript:alert(1)">a</a>']) {
    assert.doesNotMatch(html(source), /href="(?:javascript|data|vbscript):/i, source);
  }
  assert.doesNotMatch(html('<span data-fotion-color="red" onclick="alert(1)">x</span>'), /onclick/i);
  assert.doesNotMatch(html('<script>alert(1)</script>\n\nTexte'), /<script/i);
  // Blocks pointing at a script are kept as written, shown as an inert notice.
  for (const source of ['::embed{url=javascript:alert(1)}', '::bookmark{url=javascript:alert(1)}', '::video{src=javascript:alert(1)}']) assert.match(html(source), /class="fotion-directive"/, source);
});

test('a block kept as written says why: unknown block, invalid value or wrong place, in French (FM-034)', () => {
  const notice = (markdown: string) => { const editor = new Editor({ extensions: documentExtensions(), content: markdown, contentType: 'markdown' }); const html = editor.getHTML(); editor.destroy(); return html.match(/class="fotion-directive"[^>]*>([^<]*)</)?.[1]; };
  assert.equal(notice('::inconnu{a=1}'), 'Bloc inconnu « inconnu » — conservé tel quel');
  assert.equal(notice('::embed{url=https://example.com height=9999}'), 'Valeur invalide pour height : 9999 — conservé tel quel');
  assert.equal(notice(':::column\nSeule\n:::'), '« column » doit être dans « columns » — conservé tel quel');
});
