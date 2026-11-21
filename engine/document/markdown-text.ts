import { Extension } from '@tiptap/core';

/**
 * Escaping of text written to Markdown, kept to what the reader needs: `&` only where it would read as an entity,
 * `<` only before a tag or a comment, `>`, `#`, `-`, `+` and `1.` only at a line start (a quote, a heading, a list). Tiptap's default turns every `&`, `<`
 * and `>` into `&amp;`, `&lt;`, `&gt;`, which makes « R&D » or « a < b » unreadable in the file.
 */
export const minimalEscape = (text: string) => text
  .replace(/&(?=#\d{1,7};|#[xX][0-9a-fA-F]{1,6};|[a-zA-Z][a-zA-Z0-9]{1,31};)/g, '&amp;')
  .replace(/<(?=[a-zA-Z/!?])/g, '&lt;');
/**
 * A line starting like a quote, a heading, a list item or a directive would read back as one: `> x`, `# x`, `- x`,
 * `+ x`, `1. x`, `::nom`.
 * Applied after Tiptap's own escaping, which would otherwise escape this backslash again.
 */
export const escapeLineStarts = (text: string) => text
  .replace(/(^|\n)>/g, '$1\\>')
  .replace(/(^|\n)(#{1,6})(?=\s|$)/g, '$1\\$2')
  .replace(/(^|\n)([-+])(?=\s)/g, '$1\\$2')
  .replace(/(^|\n)(\d{1,9})([.)])(?=\s)/g, '$1$2\\$3')
  // Two colons and a name would read back as a FotionMark directive. Not `\:`: the paragraph would be cut right after
  // the backslash; the first colon as an entity keeps the line from starting with colons at all.
  .replace(/(^|\n):(:+[A-Za-z])/g, '$1&#58;$2')
  // « #» closing a heading's line is its optional closing mark, dropped on reading: a final « #» after a space is
  // escaped (anywhere else « \#» reads back as « #» all the same).
  .replace(/(\s)(#+)(\s*)$/, '$1\\$2$3');

type Manager = { codeTypes: Set<string>; escapeMarkdownSyntax(text: string): string; encodeTextForMarkdown(text: string, node: { marks?: (string | { type: string })[] }, parent?: { type?: string }): string };

export const MarkdownText = Extension.create({
  name: 'markdownText',
  onBeforeCreate() {
    const manager = (this.editor as unknown as { markdown?: Manager }).markdown;
    if (!manager) return;
    manager.encodeTextForMarkdown = (text, node, parent) => {
      const inCode = (parent?.type != null && manager.codeTypes.has(parent.type)) || (node.marks || []).some(mark => manager.codeTypes.has(typeof mark === 'string' ? mark : mark.type));
      return inCode ? text : escapeLineStarts(manager.escapeMarkdownSyntax(minimalEscape(text)));
    };
  },
});
