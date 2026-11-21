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
 * the target and the dropped block side by side. Both must be top-level blocks; returns null otherwise.
 */
export function dropIntoColumns(state: EditorState, source: { pos: number }, target: { pos: number }, side: 'left' | 'right') {
  const { columns, column } = state.schema.nodes;
  const sourceNode = state.doc.nodeAt(source.pos), targetNode = state.doc.nodeAt(target.pos);
  if (!columns || !column || !sourceNode || !targetNode || source.pos === target.pos) return null;
  if (state.doc.resolve(source.pos).depth !== 0 || state.doc.resolve(target.pos).depth !== 0 || targetNode.type === columns) return null;
  const pair = side === 'left' ? [sourceNode, targetNode] : [targetNode, sourceNode];
  let row;
  try { row = columns.create(null, pair.map(node => column.create(null, node))); } catch { return null; }
  // The later position first, so the earlier one is still valid.
  const tr = state.tr;
  if (source.pos > target.pos) tr.delete(source.pos, source.pos + sourceNode.nodeSize).replaceWith(target.pos, target.pos + targetNode.nodeSize, row);
  else tr.replaceWith(target.pos, target.pos + targetNode.nodeSize, row).delete(source.pos, source.pos + sourceNode.nodeSize);
  return tr;
}
