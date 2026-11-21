import { Extension } from '@tiptap/core';

/**
 * Escaping of text written to Markdown, kept to what the reader needs: `&` only where it would read as an entity,
 * `<` only before a tag or a comment, `>` only at a line start (a quote). Tiptap's default turns every `&`, `<`
 * and `>` into `&amp;`, `&lt;`, `&gt;`, which makes « R&D » or « a < b » unreadable in the file.
 */
export const minimalEscape = (text: string) => text
  .replace(/&(?=#\d{1,7};|#[xX][0-9a-fA-F]{1,6};|[a-zA-Z][a-zA-Z0-9]{1,31};)/g, '&amp;')
  .replace(/<(?=[a-zA-Z/!?])/g, '&lt;')
  .replace(/(^|\n)>/g, '$1\\>');

type Manager = { codeTypes: Set<string>; escapeMarkdownSyntax(text: string): string; encodeTextForMarkdown(text: string, node: { marks?: (string | { type: string })[] }, parent?: { type?: string }): string };

export const MarkdownText = Extension.create({
  name: 'markdownText',
  onBeforeCreate() {
    const manager = (this.editor as unknown as { markdown?: Manager }).markdown;
    if (!manager) return;
    manager.encodeTextForMarkdown = (text, node, parent) => {
      const inCode = (parent?.type != null && manager.codeTypes.has(parent.type)) || (node.marks || []).some(mark => manager.codeTypes.has(typeof mark === 'string' ? mark : mark.type));
      return inCode ? text : manager.escapeMarkdownSyntax(minimalEscape(text));
    };
  },
});
