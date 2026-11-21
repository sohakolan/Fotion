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
