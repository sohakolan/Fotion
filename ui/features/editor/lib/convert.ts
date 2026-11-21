import { Editor } from '@tiptap/core';
import { editorExtensions } from '../extensions/editor-extensions';

/** Markdown as Fotion writes it, from content given to a throwaway editor (no view, nothing saved). */
function write(content: string | Record<string, unknown>) {
  const editor = new Editor({ extensions: editorExtensions(), content });
  try { return editor.getMarkdown(); } finally { editor.destroy(); }
}

/** An HTML page as Markdown: what the editor keeps of it, as for a paste (scripts and styles dropped). */
export const htmlToMarkdown = (html: string) => write(html);

/** Plain text as Markdown: one paragraph per line, its signs (`*`, `#`, `-`) kept as typed characters. */
export const textToMarkdown = (text: string) => write({ type: 'doc', content: text.replace(/\r\n?/g, '\n').split('\n').map(line => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });
