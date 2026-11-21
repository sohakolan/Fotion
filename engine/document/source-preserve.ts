import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

type Token = { type: string; raw: string };
type Manager = { createLexer(): { lex(source: string): Token[] }; parseTokens(tokens: Token[], top: boolean): unknown[]; serialize(content: unknown): string };
/** The source of one top-level block as read: its text, and the separator that followed it in the file. */
interface Source { text: string; after: string; next?: ProseMirrorNode; last: boolean }
export type SourceMap = Map<ProseMirrorNode, Source>;

const managerOf = (editor: Editor) => (editor as unknown as { markdown?: Manager }).markdown;

/**
 * Pairs each top-level block of a freshly loaded document with the Markdown it was read from (FotionMark FM-025:
 * an untouched block keeps its bytes). A pair is kept only when reading that text alone gives back the very same
 * block; anything uncertain is simply written by the editor, as before.
 */
export function readSources(editor: Editor, markdown: string): SourceMap {
  const map: SourceMap = new Map(), manager = managerOf(editor);
  if (!manager) return map;
  let tokens: Token[];
  try { tokens = manager.createLexer().lex(markdown); } catch { return map; }
  const doc = editor.state.doc, blocks: { token: Token; after: string }[] = [];
  for (const token of tokens) {
    if (token.type === 'space') { if (blocks.length) blocks[blocks.length - 1].after += token.raw; continue; }
    blocks.push({ token, after: '' });
  }
  // Walk the document alongside the tokens: blank lines in the file may have become empty paragraphs, skipped here.
  let at = 0, previous: Source | undefined;
  for (const [position, { token, after }] of blocks.entries()) {
    let parsed: unknown[];
    try { parsed = manager.parseTokens([token], true); } catch { previous = undefined; continue; }
    // Read alone, a heading or a list gets an empty paragraph after it (room to type): not part of the block.
    while (parsed.length > 1 && JSON.stringify(parsed.at(-1)) === '{"type":"paragraph","content":[]}') parsed = parsed.slice(0, -1);
    let node: ProseMirrorNode | undefined;
    try {
      // Compared as schema nodes: the parser leaves out default attributes that the document's nodes carry.
      const expected = parsed.length === 1 ? editor.schema.nodeFromJSON(parsed[0]) : undefined;
      for (let index = at; expected && index < Math.min(doc.childCount, at + 4); index++) if (doc.child(index).eq(expected)) { node = doc.child(index); at = index + 1; break; }
    } catch { /* not a node of this schema */ }
    if (!node) { previous = undefined; continue; }
    // marked keeps a block's own line ending in its raw; it belongs with the separator.
    const text = token.raw.replace(/\s+$/, ''), source: Source = { text, after: token.raw.slice(text.length) + after, last: position === blocks.length - 1 };
    if (previous) previous.next = node;
    map.set(node, source); previous = source;
  }
  return map;
}

/** The document as Markdown: untouched blocks as they were read, the others written by the editor. */
export function writeWithSources(editor: Editor, sources: SourceMap): string {
  const manager = managerOf(editor), doc = editor.state.doc;
  if (!manager || !sources.size) return editor.getMarkdown();
  const parts: { node: ProseMirrorNode; text: string }[] = [];
  doc.forEach(node => {
    const source = sources.get(node);
    const text = source ? source.text : manager.serialize({ type: 'doc', content: [node.toJSON()] }).replace(/\s+$/, '');
    if (text) parts.push({ node, text });
  });
  let out = '';
  parts.forEach((part, index) => {
    if (index) {
      // Between two blocks that were neighbours in the file, the file's own separator (one line break, three…).
      const before = parts[index - 1], source = sources.get(before.node);
      out += source && source.next === part.node ? source.after : '\n\n';
    }
    out += part.text;
  });
  const last = parts.at(-1), tail = last && sources.get(last.node);
  return tail?.last ? out + tail.after : out;
}
