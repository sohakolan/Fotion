import { Plugin, type Transaction } from '@tiptap/pm/state';
import { NodeRange, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { blocks, newSyncedId, syncedKey } from '../fotionmark';
import { fotionmarkNode } from './fotionmark-node';

/** The synced blocks of a document; one inside another is part of its content (see `syncedBlocks`). */
export function syncedNodes(doc: ProseMirrorNode, pageId: string) {
  const out: { key: string; node: ProseMirrorNode; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'synced') return !node.isTextblock;
    const key = syncedKey(pageId, node.attrs.attributes);
    if (key) out.push({ key, node, pos });
    return false;
  });
  return out;
}

/** Containers whose content starts at the margin in the file, where a synced block can be found again. */
const holders = ['columns', 'column', 'indent', 'toggle'];

/** Makes the selected blocks (or those between two positions) one synced block; a list goes whole. False when it cannot be. */
export function wrapSynced(tr: Transaction, from = tr.selection.from, to = tr.selection.to): boolean {
  const type = tr.doc.type.schema.nodes.synced, $from = tr.doc.resolve(from), $to = tr.doc.resolve(to), shared = $from.sharedDepth(to);
  let depth = 0;
  while (depth < shared && holders.includes($from.node(depth + 1).type.name)) depth++;
  // From its title, a toggle goes whole.
  if (depth && depth < $from.depth && $from.node(depth + 1).type.name === 'toggleSummary') depth--;
  for (let at = 1; at <= $from.depth; at++) if ($from.node(at).type === type) return false;
  const range = new NodeRange($from, $to, depth);
  let nested = false;
  tr.doc.nodesBetween(range.start, range.end, node => { if (node.type === type) nested = true; });
  if (nested || range.startIndex === range.endIndex || !range.parent.canReplaceWith(range.startIndex, range.endIndex, type)) return false;
  tr.wrap(range, [{ type, attrs: { attributes: { id: newSyncedId() } } }]);
  return true;
}

/**
 * Editor node for FotionMark `synced`. Within one document its occurrences follow each other in the same undo step;
 * other pages are the caller's (`syncedChanges`). `originalPage`: the other page that holds a block's original.
 */
export const Synced = fotionmarkNode(blocks.get('synced')!, { content: 'block+' }).extend<{ pageId: () => string; originalPage: (key: string) => string | undefined }>({
  addOptions: () => ({ pageId: () => '', originalPage: () => undefined }),
  addProseMirrorPlugins() {
    const { pageId, originalPage } = this.options;
    return [new Plugin({
      appendTransaction(transactions, before, state) {
        if (!transactions.some(tr => tr.docChanged)) return null;
        const now = syncedNodes(state.doc, pageId());
        if (!now.length) return null;
        const old = syncedNodes(before.doc, pageId()), tr = state.tr, caret = state.selection.head;
        for (const key of new Set(now.map(block => block.key))) {
          const group = now.filter(block => block.key === key), known = old.filter(block => block.key === key);
          const same = (block: typeof group[number]) => known.some(other => other.node.content.eq(block.node.content));
          const edited = group.filter(block => !same(block));
          // A block just pasted may come from an older copy: it takes the text of those already there.
          const source = !known.length ? group[0] : group.length > known.length ? group.find(same) ?? group[0]
            : edited.find(block => caret > block.pos && caret < block.pos + block.node.nodeSize) ?? edited[0];
          if (source) for (const block of group) {
            if (!block.node.content.eq(source.node.content)) tr.replaceWith(tr.mapping.map(block.pos) + 1, tr.mapping.map(block.pos + block.node.nodeSize, -1) - 1, source.node.content);
          }
          // One original: a second one (duplicated, or pasted from another page that still has it) becomes a copy.
          let page = known.length ? undefined : originalPage(key);
          for (const block of group) {
            const { id, ...rest } = block.node.attrs.attributes;
            if (rest.src !== undefined) continue;
            if (page) tr.setNodeMarkup(tr.mapping.map(block.pos), undefined, { ...block.node.attrs, attributes: { ...rest, src: `${page}#${id}` } });
            else page = pageId();
          }
        }
        return tr.docChanged ? tr : null;
      },
    })];
  },
});
