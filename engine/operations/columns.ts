import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorState } from '@tiptap/pm/state';

/** The `column` around a position, with its `columns` row; undefined outside columns. */
export function columnAt(state: EditorState, pos: number) {
  const $pos = state.doc.resolve(pos);
  for (let depth = $pos.depth; depth > 1; depth--) {
    if ($pos.node(depth).type.name === 'column' && $pos.node(depth - 1).type.name === 'columns') return { pos: $pos.before(depth), node: $pos.node(depth), index: $pos.index(depth - 1), row: { pos: $pos.before(depth - 1), node: $pos.node(depth - 1) } };
  }
  return undefined;
}

/**
 * Notion's « Supprimer la colonne »: the column and its blocks go; with a single column left, its blocks take
 * the whole width again (a row needs two columns). Widths of the other columns are kept as written.
 */
export function removeColumn(state: EditorState, pos: number) {
  const column = columnAt(state, pos);
  if (!column) return null;
  const { row } = column;
  if (row.node.childCount > 2) return state.tr.delete(column.pos, column.pos + column.node.nodeSize);
  return state.tr.replaceWith(row.pos, row.pos + row.node.nodeSize, row.node.child(1 - column.index).content);
}

/**
 * Notion's side drop: a block dropped on the left or right side of another one makes a row of two columns,
 * the target and the dropped block side by side; on a row of columns, it adds a column at that end.
 * Both must be top-level blocks; returns null otherwise.
 */
export function dropIntoColumns(state: EditorState, source: { pos: number; node?: ProseMirrorNode }, target: { pos: number; node?: ProseMirrorNode }, side: 'left' | 'right') {
  const { columns, column } = state.schema.nodes;
  const sourceNode = state.doc.nodeAt(source.pos), targetNode = state.doc.nodeAt(target.pos);
  if (!columns || !column || !sourceNode || !targetNode || source.pos === target.pos) return null;
  // The document changed during the drag (a block given by its node is no longer there): nothing moves, nothing is lost.
  if ((source.node && source.node !== sourceNode) || (target.node && target.node !== targetNode)) return null;
  if (state.doc.resolve(source.pos).depth !== 0 || state.doc.resolve(target.pos).depth !== 0 || sourceNode.type === columns) return null;
  let row;
  try {
    // On a row of columns, the block becomes one more column at that end (a row holds five at most).
    if (targetNode.type === columns) {
      const added = column.create(null, sourceNode), existing: typeof added[] = [];
      targetNode.forEach(child => existing.push(child));
      row = columns.create(targetNode.attrs, side === 'left' ? [added, ...existing] : [...existing, added]);
    } else {
      const pair = side === 'left' ? [sourceNode, targetNode] : [targetNode, sourceNode];
      row = columns.create(null, pair.map(node => column.create(null, node)));
    }
    row.check();
  } catch { return null; }
  // The later position first, so the earlier one is still valid.
  const tr = state.tr;
  if (source.pos > target.pos) tr.delete(source.pos, source.pos + sourceNode.nodeSize).replaceWith(target.pos, target.pos + targetNode.nodeSize, row);
  else tr.replaceWith(target.pos, target.pos + targetNode.nodeSize, row).delete(source.pos, source.pos + sourceNode.nodeSize);
  return tr;
}

/**
 * Notion's « Supprimer » of a block: a list left without items goes with it, and a column left without blocks goes
 * as « Supprimer la colonne » does (a single column left gives its blocks the whole width).
 */
export function removeBlock(state: EditorState, pos: number) {
  const node = state.doc.nodeAt(pos);
  if (!node) return null;
  const $pos = state.doc.resolve(pos);
  let from = pos, to = pos + node.nodeSize, depth = $pos.depth;
  while (depth > 0 && $pos.node(depth).childCount === 1 && /List$/.test($pos.node(depth).type.name)) { from = $pos.before(depth); to = $pos.after(depth); depth--; }
  if (depth > 0 && $pos.node(depth).type.name === 'column' && $pos.node(depth).childCount === 1) return removeColumn(state, pos);
  return state.tr.delete(from, to);
}
