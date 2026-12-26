import type { EditorState, Transaction } from '@tiptap/pm/state';

/** Where a view stands in its row of tabs; undefined for a view alone in the page. */
export function viewTabs(state: EditorState, pos: number) {
  const $pos = state.doc.resolve(pos);
  return $pos.parent.type.name === 'database-views' ? { pos: $pos.before(), node: $pos.parent, index: $pos.index() } : undefined;
}

/** Adds a view after the one at `pos`; a view alone in the page becomes the first tab of a new row. */
export function addView(state: EditorState, pos: number, attributes: Record<string, string>, label: string | null = null): Transaction | null {
  const node = state.doc.nodeAt(pos), row = state.schema.nodes['database-views'];
  if (node?.type.name !== 'database-view' || !row) return null;
  const added = node.type.create({ ...node.attrs, attributes, label });
  return viewTabs(state, pos) ? state.tr.insert(pos + node.nodeSize, added) : state.tr.replaceWith(pos, pos + node.nodeSize, row.create(null, [node, added]));
}

/** Removes a view from its tabs; the last one left stands alone again. The database and its pages are untouched. */
export function removeView(state: EditorState, pos: number): Transaction | null {
  const node = state.doc.nodeAt(pos), tabs = viewTabs(state, pos);
  if (!node || !tabs) return null;
  if (tabs.node.childCount > 2) return state.tr.delete(pos, pos + node.nodeSize);
  const kept = tabs.node.childCount === 2 ? tabs.node.child(1 - tabs.index) : undefined;
  return kept ? state.tr.replaceWith(tabs.pos, tabs.pos + tabs.node.nodeSize, kept) : state.tr.delete(tabs.pos, tabs.pos + tabs.node.nodeSize);
}

/** Moves a view one tab to the left (-1) or right (1). */
export function moveView(state: EditorState, pos: number, step: -1 | 1): Transaction | null {
  const node = state.doc.nodeAt(pos), tabs = viewTabs(state, pos);
  if (!node || !tabs || tabs.index + step < 0 || tabs.index + step >= tabs.node.childCount) return null;
  const other = tabs.node.child(tabs.index + step);
  return state.tr.delete(pos, pos + node.nodeSize).insert(step < 0 ? pos - other.nodeSize : pos + other.nodeSize, node);
}
