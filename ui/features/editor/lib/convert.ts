import { Editor } from '@tiptap/core';
import { editorExtensions } from '../extensions/editor-extensions';
import { readZip } from '../../../../engine';

/** Markdown as Fotion writes it, from content given to a throwaway editor (no view, nothing saved). */
function write(content: string | Record<string, unknown>) {
  const editor = new Editor({ extensions: editorExtensions(), content });
  try { return editor.getMarkdown(); } finally { editor.destroy(); }
}

/** An HTML page as Markdown: what the editor keeps of it, as for a paste (scripts and styles dropped). */
export const htmlToMarkdown = (html: string) => write(html);

/** Plain text as Markdown: one paragraph per line, its signs (`*`, `#`, `-`) kept as typed characters. */
export const textToMarkdown = (text: string) => write({ type: 'doc', content: text.replace(/\r\n?/g, '\n').split('\n').map(line => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })) });

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A Word file (.docx) as Markdown: headings (styles `Heading1`…/`Titre1`…), bold, italic, list paragraphs, text of
 * links and tables. shortcut: images, tables, numbering and links themselves are left out; upgrade if users need them.
 */
export async function docxToMarkdown(file: Blob) {
  const entry = (await readZip(await file.arrayBuffer())).find(e => e.path === 'word/document.xml');
  if (!entry) throw new Error('ce fichier Word ne contient pas de document lisible.');
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(entry.bytes), 'application/xml');
  const on = (run: Element, tag: string) => { const mark = run.getElementsByTagNameNS(W, tag)[0]; return !!mark && !/^(0|false)$/.test(mark.getAttributeNS(W, 'val') ?? ''); };
  let html = '', inList = false;
  for (const p of doc.getElementsByTagNameNS(W, 'p')) {
    const style = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') ?? '';
    const level = /^(?:Heading|Titre)([1-3])$/i.exec(style)?.[1], item = !!p.getElementsByTagNameNS(W, 'numPr')[0] || /^List/i.test(style);
    const text = [...p.getElementsByTagNameNS(W, 'r')].map(run => {
      let part = escapeHtml([...run.getElementsByTagNameNS(W, 't')].map(t => t.textContent).join(''));
      if (part && on(run, 'b')) part = `<strong>${part}</strong>`;
      if (part && on(run, 'i')) part = `<em>${part}</em>`;
      return part;
    }).join('');
    if (item !== inList) { html += item ? '<ul>' : '</ul>'; inList = item; }
    html += item ? `<li><p>${text}</p></li>` : level ? `<h${level}>${text}</h${level}>` : `<p>${text}</p>`;
  }
  return htmlToMarkdown(inList ? `${html}</ul>` : html);
}
