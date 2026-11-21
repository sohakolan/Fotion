import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

/**
 * Occurrences of `query` in the document's text, ignoring case, as document ranges (Notion's find in page).
 * A match may cross marks (bold, links) but not a block boundary. Inline leaves (mentions, dates) count as one
 * unmatched character, so offsets in the text stay positions in the block.
 */
export function findInDoc(doc: ProseMirrorNode, query: string): { from: number; to: number }[] {
  const needle = query.toLocaleLowerCase();
  if (!needle.trim()) return [];
  const found: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '￼').toLocaleLowerCase();
    // shortcut: a lower-casing that changes a character's length (rare: İ) shifts later matches in that block.
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) found.push({ from: pos + 1 + at, to: pos + 1 + at + needle.length });
    return false;
  });
  return found;
}
