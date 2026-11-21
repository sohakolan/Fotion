import { withinParagraph } from '../fotionmark';
import { Node } from '@tiptap/core';

/**
 * Block-level HTML Fotion does not edit (a comment, a `<div>`, a lone `<br>`…), as Obsidian and GitHub files
 * hold: shown as a read-only notice and written back byte for byte, never dropped. Fotion's own HTML
 * (`table`, `nav`, `details`, `span`) keeps its own readers.
 */
const blockTags = 'div|section|article|aside|header|footer|main|figure|figcaption|center|p|iframe|video|audio|picture|br|hr|dl|address|form|fieldset|hgroup';
const start = new RegExp(`^(?:<!--|<(?:${blockTags})(?:[\\s/>]|$))`, 'im');
// The same test at the very beginning only: tokenize is tried at every block, the multiline one would read all the rest.
const startHere = new RegExp(start.source, 'i');

export const RawHtml = Node.create({
  name: 'rawHtml', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ raw: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-fotion-html') || '' } }),
  parseHTML: () => [{ tag: 'div[data-fotion-html]' }],
  renderHTML: ({ node }) => ['div', { 'data-fotion-html': node.attrs.raw, class: 'fotion-directive fotion-raw-html', contenteditable: 'false', title: node.attrs.raw }, node.attrs.raw.startsWith('<!--') ? 'Commentaire HTML — conservé tel quel' : 'HTML — conservé tel quel'],
  markdownTokenizer: {
    name: 'rawHtml', level: 'block',
    start: withinParagraph(source => source.search(start)),
    tokenize(source) {
      if (!startHere.test(source)) return;
      let raw: string;
      if (source.startsWith('<!--')) {
        // A comment ends with the line holding `-->` (CommonMark HTML block, kind 2).
        const close = source.indexOf('-->'); if (close < 0) return;
        const lineEnd = source.indexOf('\n', close);
        raw = source.slice(0, lineEnd < 0 ? source.length : lineEnd);
      } else {
        // Other block tags end at the first blank line (kind 6).
        const blank = source.search(/\n[ \t]*\n/);
        raw = source.slice(0, blank < 0 ? source.length : blank);
      }
      return { type: 'rawHtml', raw: raw.replace(/\s+$/, '') };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('rawHtml', { raw: token.raw }),
  renderMarkdown: node => node.attrs?.raw || '',
});
