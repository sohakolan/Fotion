import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Editor } from '@tiptap/core';
import { documentExtensions } from '../../engine';

const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });

/** A small seeded generator: a failing document is found again from its seed. */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  return { next, pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)], int: (n: number) => Math.floor(next() * n) };
}

const words = ['mot', 'Été', 'café', 'x', 'a*b', 'note_1', '#tag', '50%', 'C\'est', '«guillemets»', '1.', '-', '>', '&', '<', '[[', ']', '$', '`', '\\', '~', '日本', '🙂', ':', '::'];
function document(seed: number) {
  const r = random(seed);
  const text = () => {
    const parts: string[] = [];
    for (let i = 0, n = 1 + r.int(5); i < n; i++) {
      const word = r.pick(words).replace(/^[-#>:&<[\]$`\\~1]|\.$/, 'w');
      // A * or _ inside a word is escaped, as Fotion writes it: unescaped, « *a*b* » is ambiguous Markdown that Tiptap
      // reads with the same mark twice, which no writing can give back (known limit, FM-022).
      const plain = /[*_]/.test(word);
      if (plain) { parts.push(word.replace(/([*_])/g, '\\$1')); continue; }
      parts.push( r.pick([word, word, `**${word}**`, `*${word}*`, `\`${word.replace(/`/g, '')}\``, `~~${word}~~`, `[${word}](https://example.com/${r.int(9)})`,
        `[${word}](https://example.com "Titre")`, `<u>${word}</u>`, `***${word}***`, `**${word} *${word}***`,
        `[Page ${r.int(5)}](./page-${r.int(5)}.md "fotion:page")`, `<time datetime="2026-11-${10 + r.int(9)}">${10 + r.int(9)} novembre 2026</time>`,
        `<span data-fotion-color="${r.pick(['red', 'blue', 'green'])}">${word}</span>`, `[[Note ${r.int(5)}]]`, `[^${1 + r.int(2)}]`, `$x_${r.int(9)}$`]));
    }
    return parts.join(' ');
  };
  const block = (depth: number): string => {
    const kind = r.pick(depth > 1 ? ['p', 'p', 'h', 'ul', 'task', 'quote', 'break'] : ['p', 'p', 'h', 'ul', 'ol', 'task', 'quote', 'callout', 'toggle', 'code', 'table', 'columns', 'hr', 'video', 'math',
      'image', 'html', 'comment', 'nestedquote', 'richcallout', 'headingtoggle', 'listcode', 'break', 'footnote', 'embed', 'file', 'indent']);
    switch (kind) {
      case 'h': return `${'#'.repeat(1 + r.int(3))} ${text()}`;
      case 'ul': return Array.from({ length: 1 + r.int(3) }, () => `- ${text()}${r.int(3) === 0 ? `\n  - ${text()}` : ''}`).join('\n');
      case 'ol': return Array.from({ length: 1 + r.int(3) }, (_, i) => `${i + 1}. ${text()}`).join('\n');
      case 'task': return Array.from({ length: 1 + r.int(3) }, () => `- [${r.pick([' ', 'x'])}] ${text()}`).join('\n');
      case 'quote': return `> ${text()}`;
      case 'callout': return `> [!${r.pick(['NOTE', 'TIP', 'WARNING'])}]\n> ${text()}`;
      case 'toggle': return `<details>\n<summary>${text()}</summary>\n\n${block(depth + 1)}\n\n</details>`;
      case 'code': return `\`\`\`${r.pick(['', 'ts', 'python'])}\n${r.pick(['const a = 1;', 'print("x")', '**pas du gras**', '::video{src=x}'])}\n\`\`\``;
      case 'table': return `| A | B |\n| --- | --- |\n| ${text().replace(/\|/g, '')} | ${r.int(100)} |`;
      case 'columns': return `::::columns\n:::column\n${block(depth + 1)}\n:::\n:::column\n${block(depth + 1)}\n:::\n::::`;
      case 'hr': return '---';
      case 'video': return '::video{src="https://www.youtube.com/watch?v=abc"}';
      case 'math': return '$$\nE = mc^2\n$$';
      case 'image': return `![${r.pick(['', 'Légende'])}](attachments/abc-photo${r.int(3)}.png)`;
      case 'html': return '<div align="center">Centré</div>';
      case 'comment': return `<!-- ${text()} -->`;
      case 'nestedquote': return `> ${text()}\n>\n> > ${text()}`;
      case 'richcallout': return `> [!TIP] ${text()}\n> ${text()}\n> - ${text()}\n> - ${text()}`;
      case 'headingtoggle': return `<details>\n<summary><h2>${text()}</h2></summary>\n\n${block(depth + 1)}\n\n</details>`;
      case 'listcode': return `- ${text()}\n\n  \`\`\`\n  code\n  \`\`\``;
      case 'break': return `${text()}  \n${text()}`;
      case 'footnote': return `[^${1 + r.int(2)}]: ${text()}`;
      case 'embed': return `::embed{url=https://example.com/${r.int(9)}}`;
      case 'file': return `::file{src=attachments/abc-doc${r.int(3)}.pdf name=doc.pdf size=${100 + r.int(900)}}`;
      case 'indent': return `${text()}\n\n:::indent\n${text()}\n:::`;
      default: return text();
    }
  };
  return Array.from({ length: 2 + r.int(6) }, () => block(0)).join('\n\n');
}

const read = (markdown: string) => { const editor = new Editor({ extensions: documentExtensions(), content: markdown, contentType: 'markdown' }); const result = { json: editor.getJSON(), written: editor.getMarkdown() }; editor.destroy(); return result; };

test('random documents (FM-022): written once, they read back the same and writing again changes nothing', () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= 500; seed++) {
    const source = document(seed);
    try {
      const first = read(source), second = read(first.written);
      if (JSON.stringify(second.json) !== JSON.stringify(first.json)) failures.push(`graine ${seed} : relu différemment\n${first.written}\n---\n${second.written}`);
      else if (second.written !== first.written) failures.push(`graine ${seed} : réécrit différemment\n${first.written}\n---\n${second.written}`);
    } catch (error) { failures.push(`graine ${seed} : ${(error as Error).message}`); }
  }
  assert.deepEqual(failures.slice(0, 3), []);
});

/** The deepest node where two documents part, before and after: what a failure report shows. */
function firstDifference(a: unknown, b: unknown): string {
  const x = a as { content?: unknown[] }, y = b as { content?: unknown[] };
  const i = (x?.content ?? []).findIndex((node, k) => JSON.stringify(node) !== JSON.stringify(y?.content?.[k]));
  if (i < 0 || !y?.content?.[i] || !(x.content![i] as { content?: unknown[] }).content) return `avant ${JSON.stringify(x?.content?.[i] ?? a).slice(0, 900)}\n    après ${JSON.stringify(y?.content?.[i] ?? b).slice(0, 900)}`;
  return firstDifference(x.content![i], y.content[i]);
}

/** Adjacent text with the same marks as one node, as the editor keeps it; empty text dropped. */
const normalize = (node: Record<string, unknown>): Record<string, unknown> => {
  const content = (node.content as Record<string, unknown>[] | undefined)?.map(normalize).reduce<Record<string, unknown>[]>((list, child) => {
    const last = list[list.length - 1];
    if (child.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks ?? []) === JSON.stringify(child.marks ?? [])) last.text = `${last.text}${child.text}`;
    else if (!(child.type === 'text' && !child.text)) list.push({ ...child });
    return list;
  }, []);
  return content ? { ...node, content } : node;
};

test('random documents typed in the editor (FM-022): any text and marks are written so they read back the same', () => {
  // Realistic writing: words, spaces and French punctuation; marks on whole words; Markdown signs in plain text.
  const letters = 'abcdeéèàçmnopqrstuvxyz';
  const specials = ['*', '_', '#', '[', ']', '<', '>', '&', '`', '\\', '|', '~', '$', '-', '+', '1.', '!', '(', ')', ':'];
  const marks = [[], [], [], [{ type: 'bold' }], [{ type: 'italic' }], [{ type: 'strike' }], [{ type: 'code' }], [{ type: 'underline' }], [{ type: 'bold' }, { type: 'italic' }], [{ type: 'link', attrs: { href: 'https://example.com/a' } }]];
  const failures: string[] = [];
  for (let seed = 1; seed <= 400; seed++) {
    const r = random(seed * 7919);
    const word = () => Array.from({ length: 1 + r.int(7) }, () => letters[r.int(letters.length)]).join('');
    const plainText = () => Array.from({ length: 1 + r.int(4) }, () => r.int(4) === 0 ? r.pick(specials) : word()).join(r.pick([' ', ' ', ', ', '. ', ' ; ', ' : ', ' ! ', ' ? ']));
    const inline = () => {
      const nodes: { type: string; text: string; marks: object[] }[] = [];
      for (let i = 0, n = 1 + r.int(5); i < n; i++) {
        const chosen = r.pick(marks);
        if (i) nodes.push({ type: 'text', text: r.pick([' ', ', ', ' (', ') ', ' « ', ' » ']), marks: [] });
        nodes.push({ type: 'text', text: chosen.length ? word() : plainText(), marks: chosen });
      }
      return nodes;
    };
    const paragraph = () => ({ type: 'paragraph', content: inline() });
    const block = () => r.pick([
      paragraph, paragraph, paragraph,
      () => ({ type: 'heading', attrs: { level: 1 + r.int(3) }, content: inline() }),
      () => ({ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph()] }, { type: 'listItem', content: [paragraph()] }] }),
      () => ({ type: 'orderedList', attrs: { start: 1 }, content: [{ type: 'listItem', content: [paragraph()] }] }),
      () => ({ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: r.int(2) === 1 }, content: [paragraph()] }] }),
      () => ({ type: 'blockquote', content: [paragraph()] }),
      () => ({ type: 'codeBlock', attrs: { language: r.pick([null, 'ts']) }, content: [{ type: 'text', text: `${word()}\n${word()}` }] }),
    ])();
    // Two lists of the same kind side by side are one list in Markdown (and the editor joins them): a paragraph parts them.
    const content: { type: string }[] = [];
    for (let i = 0, n = 1 + r.int(4); i < n; i++) { const next = block(); if (content.length && content[content.length - 1].type === next.type && /List$/.test(next.type)) content.push(paragraph()); content.push(next); }
    const doc = { type: 'doc', content };
    try {
      const editor = new Editor({ extensions: documentExtensions(), content: doc });
      const original = normalize(editor.getJSON() as Record<string, unknown>), written = editor.getMarkdown();
      editor.destroy();
      const back = normalize(read(written).json as Record<string, unknown>);
      if (JSON.stringify(back) !== JSON.stringify(original)) {
        failures.push(`graine ${seed} : ${JSON.stringify(written).slice(0, 300)}`);
      }
    } catch (error) { failures.push(`graine ${seed} : ${(error as Error).message}`); }
  }
  assert.deepEqual(failures.slice(0, 3), []);
});

test('random rich blocks typed in the editor (FM-022): callouts, toggles, columns, tables, mentions, colours, images, nesting', () => {
  const letters = 'abcdeéèàçmnopqrstuvxyz';
  const specials = ['*', '_', '#', '[', ']', '<', '>', '&', '`', '\\', '|', '~', '$', '!', ':', '"'];
  const failures: string[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    const r = random(seed * 104729);
    const word = () => Array.from({ length: 1 + r.int(6) }, () => letters[r.int(letters.length)]).join('');
    const phrase = () => Array.from({ length: 1 + r.int(3) }, () => r.int(4) === 0 ? r.pick(specials) : word()).join(' ');
    const inline = (): object[] => {
      const nodes: object[] = [];
      for (let i = 0, n = 1 + r.int(4); i < n; i++) {
        if (i) nodes.push({ type: 'text', text: ' ' });
        nodes.push(r.pick([
          () => ({ type: 'text', text: phrase() }),
          () => ({ type: 'text', text: word(), marks: [{ type: r.pick(['bold', 'italic', 'strike', 'code', 'underline']) }] }),
          () => ({ type: 'text', text: word(), marks: [{ type: 'textColor', attrs: { color: r.pick(['red', 'blue']), background: r.pick(['default', 'yellow']) } }] }),
          () => ({ type: 'pageMention', attrs: { id: `page-${r.int(9)}.md`, label: phrase() } }),
          () => ({ type: 'dateMention', attrs: { date: `2026-11-${10 + r.int(9)}`, reminder: false } }),
        ])());
      }
      return nodes;
    };
    const paragraph = () => ({ type: 'paragraph', content: inline() });
    const item = (type: string, depth: number): object => ({ type, ...(type === 'taskItem' ? { attrs: { checked: r.int(2) === 1 } } : {}), content: [paragraph(), ...(depth < 2 && r.int(3) === 0 ? [list(type === 'taskItem' ? 'taskList' : 'bulletList', depth + 1)] : [])] });
    const list = (type: string, depth = 0): object => ({ type, content: Array.from({ length: 1 + r.int(2) }, () => item(type === 'taskList' ? 'taskItem' : 'listItem', depth)) });
    const simple = () => r.pick([paragraph, paragraph, () => list('bulletList'), () => list('taskList')])();
    const block = () => r.pick([
      paragraph,
      () => list(r.pick(['bulletList', 'taskList'])),
      () => ({ type: 'callout', attrs: { icon: r.pick(['💡', '⚠️']), color: 'default', background: r.pick(['default', 'gray']) }, content: [simple()] }),
      () => ({ type: 'toggle', content: [{ type: 'toggleSummary', attrs: { level: r.pick([0, 0, 2]) }, content: inline() }, simple()] }),
      () => ({ type: 'columns', content: [{ type: 'column', content: [simple()] }, { type: 'column', content: [simple()] }] }),
      () => ({ type: 'table', content: [0, 1].map(row => ({ type: 'tableRow', content: [0, 1].map(() => ({ type: row ? 'tableCell' : 'tableHeader', content: [{ type: 'paragraph', content: inline() }] })) })) }),
      () => ({ type: 'image', attrs: { src: `attachments/abc-photo${r.int(3)}.png`, alt: phrase() } }),
      () => ({ type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: `${word()} \`\`\` ${word()}` }] }),
    ])();
    // Two lists of the same kind side by side are one list in Markdown: a paragraph parts them.
    const content: { type: string }[] = [];
    for (let i = 0, n = 1 + r.int(3); i < n; i++) { const next = block() as { type: string }; if (content.length && content[content.length - 1].type === next.type && /List$/.test(next.type)) content.push(paragraph()); content.push(next); }
    const doc = { type: 'doc', content };
    try {
      const editor = new Editor({ extensions: documentExtensions(), content: doc });
      const original = normalize(editor.getJSON() as Record<string, unknown>), written = editor.getMarkdown();
      editor.destroy();
      const back = normalize(read(written).json as Record<string, unknown>);
      if (JSON.stringify(back) !== JSON.stringify(original)) { failures.push(`graine ${seed} :\n    ${firstDifference(original, back)}`); }
    } catch (error) { failures.push(`graine ${seed} : ${(error as Error).message}`); }
  }
  assert.deepEqual(failures.slice(0, 3), []);
});

test('random pages (FM-025): unchanged pages are saved byte for byte; one edited block leaves the others as written', async () => {
  const { readSources, writeWithSources } = await import('../../engine/document/source-preserve');
  const failures: string[] = [];
  for (let seed = 1; seed <= 300; seed++) {
    const source = document(seed);
    const editor = new Editor({ extensions: documentExtensions(), content: source, contentType: 'markdown' });
    try {
      const sources = readSources(editor, source);
      const untouched = writeWithSources(editor, sources);
      if (untouched !== source) { failures.push(`graine ${seed} : réécrite sans modification\n${JSON.stringify(source).slice(0, 200)}\n${JSON.stringify(untouched).slice(0, 200)}`); continue; }
      // Edit one top-level block: a word added at the end of its first line of text.
      const r = random(seed * 31), blocks: { pos: number; size: number }[] = [];
      editor.state.doc.forEach((node, pos) => { if (node.textContent) blocks.push({ pos, size: node.nodeSize }); });
      if (!blocks.length) continue;
      const chosen = r.pick(blocks);
      let at = -1; editor.state.doc.nodesBetween(chosen.pos, chosen.pos + chosen.size, (node, pos) => { if (at < 0 && node.isTextblock && node.type.name !== 'codeBlock') at = pos + node.nodeSize - 1; return at < 0; });
      if (at < 0) continue;
      // Blocks read from one same text as the edited block are written again with it, by design: noted before the edit.
      const before = editor.state.doc.nodeAt(chosen.pos)!, own = sources.get(before) as { group?: unknown[]; coveredBy?: unknown } | undefined;
      const head = (own?.coveredBy ?? before) as typeof before, related = new Set<unknown>([head, ...(((sources.get(head) as { group?: unknown[] } | undefined)?.group) ?? [])]);
      editor.commands.insertContentAt(at, ' ajouté');
      const edited = writeWithSources(editor, sources);
      const reread = new Editor({ extensions: documentExtensions(), content: edited, contentType: 'markdown' });
      // The editor keeps an empty paragraph at the end to type into; it is not written.
      const trimmed = (json: Record<string, unknown>) => { const doc = normalize(json), content = [...(doc.content as { type: string; content?: unknown }[])]; while (content.length && content[content.length - 1].type === 'paragraph' && !content[content.length - 1].content) content.pop(); return { ...doc, content }; };
      const want = trimmed(editor.getJSON() as Record<string, unknown>), got = trimmed(reread.getJSON() as Record<string, unknown>);
      if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`graine ${seed} : relu autrement après modification\n    ${firstDifference(want, got)}`);
      reread.destroy();
      // Every other top-level block is still written as it was.
      for (const node of editor.state.doc.content.content) {
        if (related.has(node)) continue;
        const text = (sources.get(node) as { text?: string } | undefined)?.text;
        if (text && !edited.includes(text)) { failures.push(`graine ${seed} : bloc voisin réécrit`); break; }
      }
    } catch (error) { failures.push(`graine ${seed} : ${(error as Error).message}`); }
    finally { editor.destroy(); }
  }
  assert.deepEqual(failures.slice(0, 3), []);
});
