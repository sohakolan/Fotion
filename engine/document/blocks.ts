import { withinParagraph } from '../fotionmark';
import { Node } from '@tiptap/core';

export const ToggleSummary = Node.create({
  name: 'toggleSummary', content: 'inline*', defining: true,
  addAttributes: () => ({ level: { default: 0, rendered: false, parseHTML: element => {
    const heading = element.querySelector('h1,h2,h3');
    return heading ? Number(heading.tagName.slice(1)) : 0;
  } } }),
  parseHTML: () => [{ tag: 'summary', contentElement: element => element.querySelector('h1,h2,h3') || element }],
  renderHTML: ({ node }) => [1, 2, 3].includes(node.attrs.level)
    ? ['summary', { 'data-heading-level': node.attrs.level }, [`h${node.attrs.level}`, {}, 0]]
    : ['summary', {}, 0],
});

/** `<details>` or `<details open>`, `<details class="…">`: GitHub and Obsidian files often carry attributes. */
const opening = /^<details(\s[^>]*)?>/;

export const Toggle = Node.create({
  name: 'toggle', group: 'block', content: 'toggleSummary block+', defining: true,
  // The opening tag's attributes as written (` open`), given back on save so the file keeps them.
  addAttributes: () => ({ details: { default: '', rendered: false } }),
  parseHTML: () => [{ tag: 'details' }],
  renderHTML: () => ['details', { open: '', class: 'toggle-block' }, 0],
  markdownTokenizer: {
    name: 'toggle', level: 'block', start: withinParagraph(src => src.search(/<details[\s>]/)),
    tokenize(src, _tokens, lexer) {
      const open = src.match(opening);
      if (!open) return;
      let depth = 0, end = -1, offset = 0;
      let fence: { char: string; length: number } | undefined;
      for (const line of src.split('\n')) {
        const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fence) {
          if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && line.slice(marker[0].length).trim() === '') fence = undefined;
        } else if (marker) fence = { char: marker[1][0], length: marker[1].length };
        else if (/^[ \t]*<details(\s[^>]*)?>[ \t]*$/.test(line)) depth++;
        else if (/^[ \t]*<\/details>[ \t]*$/.test(line)) {
          depth--;
          if (depth === 0) { end = offset + line.indexOf('</details>') + 10; break; }
        }
        offset += line.length + 1;
      }
      if (end < 0) return;
      const raw = src.slice(0, end);
      const summary = raw.match(/^<details(?:\s[^>]*)?>\s*<summary>([\s\S]*?)<\/summary>/);
      if (!summary) return;
      const heading = summary[1].match(/^<h([123])>([\s\S]*)<\/h\1>$/);
      return { type: 'toggle', raw, details: open[1] ?? '', level: heading ? Number(heading[1]) : 0, summary: lexer.inlineTokens(heading ? heading[2] : summary[1]), tokens: lexer.blockTokens(raw.slice(summary[0].length, -10).trim()) };
    },
  },
  parseMarkdown(token, helpers) {
    const body = helpers.parseChildren(token.tokens || []);
    return helpers.createNode('toggle', { details: token.details || '' }, [helpers.createNode('toggleSummary', { level: token.level || 0 }, helpers.parseInline(token.summary || [])), ...(body.length ? body : [{ type: 'paragraph' }])]);
  },
  renderMarkdown(node, helpers) {
    const summary = node.content?.[0];
    const level = summary?.attrs?.level;
    const text = helpers.renderChildren(summary?.content || []);
    const title = [1, 2, 3].includes(level) ? `<h${level}>${text}</h${level}>` : text;
    return `<details${node.attrs?.details ?? ''}>\n<summary>${title}</summary>\n\n${helpers.renderChildren(node.content?.slice(1) || [], '\n\n')}\n\n</details>`;
  },
});
