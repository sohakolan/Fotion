/**
 * Measures on reference vaults (FN-322): reading the vault, indexing and searching, opening a long page, saving it,
 * a key typed and a block moved. Synthetic vaults of 100, 1 000 and 3 000 pages in a temporary folder, removed after.
 * Run: npm run bench. Times in milliseconds (median of repeats where it matters), on this machine.
 */
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });

const { Vault } = await import('../server/storage/vault');
const { PageIndex } = await import('../engine/pages/page-index');
const { Editor } = await import('@tiptap/core');
const { editorExtensions } = await import('../ui/features/editor/extensions/editor-extensions');
const { blockAt, moveBlockTransaction } = await import('../engine/operations/block-move');

const time = (run: () => unknown) => { const start = performance.now(); run(); return performance.now() - start; };
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = (ms: number) => ms < 10 ? ms.toFixed(1) : String(Math.round(ms));
const paragraph = (n: number) => `Paragraphe **${n}** avec un [lien](https://example.com/${n}), du *texte* et le mot repère${n % 50}.`;
const page = (i: number, paragraphs: number) => `---\ntitle: "Page ${i}"\n---\n\n# Page ${i}\n\n${Array.from({ length: paragraphs }, (_, n) => paragraph(n)).join('\n\n')}\n\n- [ ] tâche\n- [x] faite\n\n| A | B |\n| - | - |\n| ${i} | 2 |\n`;

const rows: string[][] = [];
for (const count of [100, 1000, 3000]) {
  const root = mkdtempSync(join(tmpdir(), 'fotion-bench-'));
  try {
    for (let i = 0; i < count; i++) writeFileSync(join(root, `page-${i}.md`), page(i, 20));
    const vault = new Vault(root);
    let pages: ReturnType<typeof vault.list> = [];
    const read = time(() => { pages = vault.list(); });
    const index = new PageIndex();
    const indexed = time(() => index.update(pages));
    const search = median(Array.from({ length: 5 }, (_, n) => time(() => index.search(pages, `repère${n}`))));
    rows.push([`${count} pages`, round(read), round(indexed), round(search)]);
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const long = Array.from({ length: 3000 }, (_, n) => paragraph(n)).join('\n\n');
let editor!: InstanceType<typeof Editor>;
const open = time(() => { editor = new Editor({ extensions: editorExtensions(), content: long, contentType: 'markdown' }); });
const save = median(Array.from({ length: 5 }, () => time(() => editor.getMarkdown())));
const key = median(Array.from({ length: 50 }, () => { editor.commands.setTextSelection(3); return time(() => editor.commands.insertContent('x')); }));
const move = median(Array.from({ length: 20 }, () => time(() => {
  const source = blockAt(editor.state.doc, 3)!, target = blockAt(editor.state.doc, editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize + 2)!;
  const tr = moveBlockTransaction(editor.state, source, target, true); if (tr) editor.view.dispatch(tr);
})));
editor.destroy();

console.log('Coffre (ms)          lecture   index   recherche');
for (const [name, read, indexed, search] of rows) console.log(`${name.padEnd(20)} ${read.padStart(7)} ${indexed.padStart(7)} ${search.padStart(11)}`);
console.log(`\nPage de 3 000 paragraphes (ms) : ouverture ${round(open)}, enregistrement (Markdown) ${round(save)}, touche ${round(key)}, déplacement de bloc ${round(move)}`);
