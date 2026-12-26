import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

/** The `column` around a position, with its `columns` row; undefined outside columns. */
export function columnAt(state: { doc: ProseMirrorNode }, pos: number) {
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
  return columnAt(state, pos) ? takeColumn(state.tr, pos) : null;
}
function takeColumn(tr: Transaction, pos: number) {
  const column = columnAt(tr, pos)!, { row } = column;
  if (row.node.childCount > 2) return tr.delete(column.pos, column.pos + column.node.nodeSize);
  return tr.replaceWith(row.pos, row.pos + row.node.nodeSize, row.node.child(1 - column.index).content);
}

/** Puts the column around `pos` at another place of its row, with its width; null when it is already there. */
export function moveColumn(state: EditorState, pos: number, to: number) {
  const column = columnAt(state, pos);
  if (!column || to === column.index || to < 0 || to >= column.row.node.childCount) return null;
  const { row } = column, all: ProseMirrorNode[] = [];
  row.node.forEach(child => all.push(child));
  all.splice(to, 0, ...all.splice(column.index, 1));
  const tr = state.tr.replaceWith(row.pos + 1, row.pos + row.node.nodeSize - 1, all);
  const start = row.pos + 1 + all.slice(0, to).reduce((size, child) => size + child.nodeSize, 0);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(start + 1)));
}

/** A dragged block as it stands outside its list: a list item keeps its bullet, number or box. */
export function standalone(state: EditorState, source: { pos: number; node: ProseMirrorNode }) {
  return ['listItem', 'taskItem'].includes(source.node.type.name) ? state.doc.resolve(source.pos).parent.type.create(null, source.node) : source.node;
}

/**
 * Notion's side drop: a block dropped on the left or right side of another one makes a row of two columns,
 * the target and the dropped block side by side; on a row of columns, it adds a column at that end, or at the
 * given place between two columns. The target must be a top-level block; returns null otherwise.
 */
export function dropIntoColumns(state: EditorState, source: { pos: number; node?: ProseMirrorNode }, target: { pos: number; node?: ProseMirrorNode }, side: 'left' | 'right' | number) {
  const { columns, column } = state.schema.nodes;
  const sourceNode = state.doc.nodeAt(source.pos), targetNode = state.doc.nodeAt(target.pos);
  if (!columns || !column || !sourceNode || !targetNode || source.pos === target.pos) return null;
  // The document changed during the drag (a block given by its node is no longer there): nothing moves, nothing is lost.
  if ((source.node && source.node !== sourceNode) || (target.node && target.node !== targetNode)) return null;
  if (state.doc.resolve(target.pos).depth !== 0 || sourceNode.type === columns) return null;
  const block = standalone(state, { pos: source.pos, node: sourceNode });
  try {
    if (targetNode.type === columns) {
      const at = side === 'left' ? 0 : side === 'right' ? targetNode.childCount : side;
      // The only block of a column of this very row: the column itself changes place, and keeps its width.
      const from = columnAt(state, source.pos);
      if (from?.row.pos === target.pos && from.node.childCount === 1 && from.node.firstChild === sourceNode) return moveColumn(state, source.pos, at > from.index ? at - 1 : at);
      // A row holds five columns at most.
      if (targetNode.childCount >= 5) return null;
      const added = column.create(null, block); added.check();
      let pos = target.pos + 1; for (let index = 0; index < at; index++) pos += targetNode.child(index).nodeSize;
      const tr = state.tr.insert(pos, added);
      return takeBlock(tr, tr.mapping.map(source.pos));
    }
    const tr = takeBlock(state.tr, source.pos), pos = tr.mapping.map(target.pos), rest = tr.doc.nodeAt(pos);
    if (rest?.type !== targetNode.type) return null;
    const pair = side === 'left' ? [block, rest] : [rest, block], row = columns.create(null, pair.map(node => column.create(null, node)));
    row.check();
    return tr.replaceWith(pos, pos + rest.nodeSize, row);
  } catch { return null; }
}

/**
 * Notion's « Supprimer » of a block: a list left without items goes with it, and a column left without blocks goes
 * as « Supprimer la colonne » does (a single column left gives its blocks the whole width).
 */
export function removeBlock(state: EditorState, pos: number) {
  return state.doc.nodeAt(pos) ? takeBlock(state.tr, pos) : null;
}
export function takeBlock(tr: Transaction, pos: number) {
  const $pos = tr.doc.resolve(pos);
  let from = pos, to = pos + tr.doc.nodeAt(pos)!.nodeSize, depth = $pos.depth;
  while (depth > 0 && $pos.node(depth).childCount === 1 && /List$/.test($pos.node(depth).type.name)) { from = $pos.before(depth); to = $pos.after(depth); depth--; }
  if (depth > 1 && $pos.node(depth).type.name === 'column' && $pos.node(depth).childCount === 1) return takeColumn(tr, pos);
  return tr.delete(from, to);
}
