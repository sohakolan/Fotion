import { withinParagraph, withinReach } from '../fotionmark';
import { Node } from '@tiptap/core';

/**
 * Obsidian and GitHub syntax Fotion does not edit yet, kept exactly as written instead of being escaped or lost:
 * footnote references `[^1]`, wiki links `[[Page]]` / `[[Page|texte]]`, named HTML entities `&nbsp;` (inline),
 * footnote definitions `[^1]: …` (block). `&amp;`, `&lt;`, `&gt;`, `&quot;` and numeric entities are read as their character.
 */
// Bounded lengths (FM-009): tried at every « [ », an unbounded scan to the end of the line made a run of « [ » quadratic.
const inline = /^(?:\[\^[^\]\s]{1,200}\]|\[\[[^\]\n]{1,500}\]\]|&(?!(?:amp|lt|gt|quot);)[a-zA-Z][a-zA-Z0-9]{1,31};)/;
/** Characters of the named entities seen most in notes; others show as written. */
const entities: Record<string, string> = { nbsp: '\u00a0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', shy: '\u00ad', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€', deg: '°', times: '×', divide: '÷', middot: '·', bull: '•', larr: '←', rarr: '→', uarr: '↑', darr: '↓', check: '✓', apos: "'" };

export const RawInline = Node.create({
  name: 'rawInline', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ raw: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-fotion-inline') || '' } }),
  // A footnote call is drawn as <sup>: read back from either (a table saved as HTML holds the <sup>).
  parseHTML: () => [{ tag: 'span[data-fotion-inline]' }, { tag: 'sup[data-fotion-inline]' }],
  renderHTML: ({ node }) => {
    const raw: string = node.attrs.raw;
    // A footnote shows as its number in superscript; a wiki link as its text (alias after `|`).
    if (raw.startsWith('&')) return ['span', { 'data-fotion-inline': raw, class: 'fotion-entity', title: raw }, entities[raw.slice(1, -1)] ?? raw];
    return raw.startsWith('[^')
      ? ['sup', { 'data-fotion-inline': raw, class: 'fotion-footnote-ref', title: `Note ${raw.slice(2, -1)}` }, raw.slice(2, -1)]
      : ['span', { 'data-fotion-inline': raw, class: 'fotion-wiki-link', title: raw }, raw.slice(2, -2).split('|').pop()!];
  },
  markdownTokenizer: {
    name: 'rawInline', level: 'inline',
    start: withinReach(source => source.search(/\[\^|\[\[|&[a-zA-Z]/)),
    tokenize(source) { const match = source.match(inline); return match ? { type: 'rawInline', raw: match[0] } : undefined; },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('rawInline', { raw: token.raw }),
  renderMarkdown: node => node.attrs?.raw || '',
});

export const FootnoteDefinition = Node.create({
  name: 'footnoteDefinition', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ raw: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-fotion-footnote') || '' } }),
  parseHTML: () => [{ tag: 'div[data-fotion-footnote]' }],
  renderHTML: ({ node }) => ['div', { 'data-fotion-footnote': node.attrs.raw, class: 'fotion-footnote', contenteditable: 'false' }, node.attrs.raw],
  markdownTokenizer: {
    name: 'footnoteDefinition', level: 'block',
    start: withinParagraph(source => source.search(/^\[\^[^\]\s]+\]:/m)),
    tokenize(source) {
      if (!/^\[\^[^\]\s]+\]:/.test(source)) return;
      // Definitions that follow each other, with their indented continuation lines, form one block.
      const lines = source.split('\n'), kept = [lines[0]];
      for (const line of lines.slice(1)) { if (/^( {2,}|\t)\S/.test(line) || /^\[\^[^\]\s]+\]:/.test(line)) kept.push(line); else break; }
      return { type: 'footnoteDefinition', raw: kept.join('\n') };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('footnoteDefinition', { raw: token.raw }),
  renderMarkdown: node => node.attrs?.raw || '',
});
