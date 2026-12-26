import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { TableMap, isInTable, moveTableColumn, moveTableRow, selectedRect } from '@tiptap/pm/tables';

/**
 * Moves the row or the column of the caret one place, or null at the edge. Headers belong to the place, not to the
 * text (Notion): a header row stays the first one, whatever row comes there. The caret follows its cell.
 */
export function moveInTable(state: EditorState, axis: 'row' | 'column', direction: -1 | 1): Transaction | null {
  if (!isInTable(state)) return null;
  const { map, table, tableStart, top, left } = selectedRect(state);
  const from = axis === 'row' ? top : left, to = from + direction;
  if (to < 0 || to >= (axis === 'row' ? map.height : map.width)) return null;
  const { tableHeader, tableCell } = state.schema.nodes;
  const header = (row: number, column: number) => table.nodeAt(map.map[row * map.width + column])!.type === tableHeader;
  const rows = [...Array(map.height).keys()], columns = [...Array(map.width).keys()];
  const inRow = columns.every(column => header(0, column)), inColumn = rows.every(row => header(row, 0));
  const placed = (row: number, column: number) => (inRow && row === 0) || (inColumn && column === 0);
  const regular = rows.every(row => columns.every(column => header(row, column) === placed(row, column)));
  let moved: Transaction | undefined;
  (axis === 'row' ? moveTableRow : moveTableColumn)({ from, to, select: false })(state, tr => { moved = tr; });
  if (!moved) return null;
  const next = moved.doc.nodeAt(tableStart - 1)!, nextMap = TableMap.get(next);
  if (regular) for (const row of rows) for (const column of columns) {
    const at = nextMap.map[row * nextMap.width + column], cell = next.nodeAt(at)!, type = placed(row, column) ? tableHeader : tableCell;
    if (cell.type !== type) moved.setNodeMarkup(tableStart + at, type, cell.attrs);
  }
  const at = nextMap.map[(axis === 'row' ? to : top) * nextMap.width + (axis === 'row' ? left : to)];
  return moved.setSelection(TextSelection.near(moved.doc.resolve(tableStart + at + 1))).scrollIntoView();
}
