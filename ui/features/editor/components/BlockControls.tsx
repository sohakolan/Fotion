import { createSignal, onMount, onCleanup, Show } from 'solid-js';
import type { Editor } from '@tiptap/core';
import { GripVertical, Plus } from 'lucide-solid';
import { blockAt, moveBlockTransaction, moveSelectionTo, dropIntoColumns, dropInside, dropContainers, columnAt, BlockSelection, type Block } from '../../../../engine';
import { Tooltip, altKey } from '../../../kit';

type PositionedBlock = Block & { element: HTMLElement; left: number; top: number };
export default function BlockControls(props: { editor: Editor; onMenu: (block: Block, x: number, y: number) => void; onAdd: (block: Block, above: boolean) => void; onDropOnPage?: (positions: number[], pageId: string, copy: boolean) => void }) {
  const [hovered, setHovered] = createSignal<PositionedBlock>();
  const [drag, setDrag] = createSignal<{ text: string; x: number; y: number }>();
  /** The drop marker: a horizontal line between blocks, or a vertical one (`height`) beside a block for columns. */
  const [line, setLine] = createSignal<{ x: number; y: number; width: number; height?: number; inside?: boolean }>();
  let source: PositionedBlock | undefined;
  let target: { block: Block; after: boolean; side?: 'left' | 'right' | number; inside?: boolean } | undefined;
  let startX = 0, startY = 0, pointerX = 0, pointerY = 0;
  let dragging = false, suppressClick = false;
  /** The sidebar page row under the pointer while dragging, if any. */
  let pageRow: HTMLElement | undefined;
  /** The multi-block selection the dragged block belongs to, when there is one. */
  let selected: BlockSelection | undefined;
  let frame = 0;
  let startDoc = props.editor.state.doc;
  const root = () => props.editor.view.dom;
  function findBlock(element: HTMLElement, row = false): PositionedBlock | undefined {
    const container = root();
    // Inside a column each block has its own handle (Notion), set left of the block in the gap between columns.
    // Dropping still aims at the whole row (`row`): over a column, a block goes to its end.
    const column = row ? null : element.closest<HTMLElement>('.fm-column');
    const parent = column && container.contains(column) ? column : container;
    let blockElement = element.closest<HTMLElement>('li');
    if (!blockElement || !parent.contains(blockElement)) {
      blockElement = element;
      while (blockElement.parentElement && blockElement.parentElement !== parent) blockElement = blockElement.parentElement;
      if (blockElement.parentElement !== parent) return;
    }
    const position = props.editor.view.posAtDOM(blockElement, 0);
    const block = column ? blockInColumn(position) : blockAt(props.editor.state.doc, position);
    if (!block) return;
    const rect = blockElement.getBoundingClientRect();
    return { ...block, element: blockElement, left: (column ? rect : container.getBoundingClientRect()).left - 48, top: rect.top };
  }
  /** The block of a column at a position: a list item when there is one (as `blockAt`), else the column's child. */
  function blockInColumn(position: number): Block | null {
    const { doc } = props.editor.state, resolved = doc.resolve(position);
    const outer = blockAt(doc, position);
    if (outer && outer.node.type.name !== 'columns') return outer;
    for (let depth = resolved.depth; depth > 0; depth--) {
      if (resolved.node(depth).type.name === 'column' && depth < resolved.depth) return { pos: resolved.before(depth + 1), node: resolved.node(depth + 1) };
      if (resolved.node(depth).type.name === 'column') { const node = doc.nodeAt(position); return node ? { pos: position, node } : null; }
    }
    return outer;
  }
  function pickTarget(x: number, y: number) {
    const bounds = root().getBoundingClientRect();
    const scroll = root().closest('.main-scroll')!.getBoundingClientRect();
    if (x < bounds.left - 65 || x > bounds.right + 40 || y < scroll.top || y > scroll.bottom) { target = undefined; setLine(undefined); return; }
    const hit = document.elementFromPoint(Math.max(bounds.left + 5, Math.min(x, bounds.right - 5)), y) as HTMLElement | null;
    let block = hit && root().contains(hit) ? findBlock(hit, true) : undefined;
    if (!block) {
      const elements = [...root().children] as HTMLElement[];
      const closest = elements.reduce<HTMLElement | undefined>((best, el) => !best || Math.abs(el.getBoundingClientRect().top - y) < Math.abs(best.getBoundingClientRect().top - y) ? el : best, undefined);
      if (closest) block = findBlock(closest, true);
    }
    if (!block || !source) return;
    let rect = block.element.getBoundingClientRect(), row = block.node.type.name === 'columns';
    // Over a row of columns: the middle of a gap adds a column there, a column takes the block at the place shown,
    // below its last block when the pointer is under it; the row's outer edges add a column (side drop, below).
    if (!selected && row && x < rect.right - 24 && x > rect.left - 12 && y > rect.top && y < rect.bottom) {
      const columns = [...block.element.querySelectorAll<HTMLElement>(':scope > .fm-column')], boxes = columns.map(column => column.getBoundingClientRect());
      const gap = boxes.findIndex((box, index) => index > 0 && x > box.left - 31 && x < box.left - 15 && box.left > boxes[index - 1].right);
      if (gap > 0) {
        if (dropIntoColumns(props.editor.state, source, block, gap)) { target = { block, after: false, side: gap }; setLine({ x: boxes[gap].left - 24, y: rect.top, width: 3, height: rect.height }); }
        else { target = undefined; setLine(undefined); }
        return;
      }
      // Side by side, or one under the other on a narrow screen.
      const at = Math.max(0, boxes.findLastIndex(box => x >= box.left - 15 && y >= box.top)), box = boxes[at];
      const over = document.elementFromPoint(Math.max(box.left + 5, Math.min(x, box.right - 5)), y) as HTMLElement | null;
      const inner = over && over !== columns[at] && columns[at].contains(over) ? findBlock(over) : undefined;
      if (inner) { block = inner; rect = inner.element.getBoundingClientRect(); row = false; }
      else {
        const column = columnAt(props.editor.state, props.editor.view.posAtDOM(columns[at], 0)), held = column && { pos: column.pos, node: column.node };
        if (held && dropInside(props.editor.state, source, held)) { target = { block: held, after: false, inside: true }; setLine({ x: box.left, y: box.top, width: box.width, height: box.height, inside: true }); }
        else { target = undefined; setLine(undefined); }
        return;
      }
    }
    // Notion's side drop: the right quarter of a block (a thin band for a row of columns), or the margin left of it, makes columns.
    const sideBand = row ? 24 : Math.min(120, rect.width / 4);
    const side = selected || block.pos === source.pos ? undefined : x > rect.right - sideBand ? 'right' : x < rect.left - 12 ? 'left' : undefined;
    if (side && dropIntoColumns(props.editor.state, source, block, side)) {
      target = { block, after: false, side };
      setLine({ x: side === 'right' ? rect.right + 4 : rect.left - 8, y: rect.top, width: 3, height: rect.height });
      return;
    }
    // The middle of a callout, quote or toggle takes the block in, at the end of its content; its edges keep before/after.
    if (!selected && dropContainers.includes(block.node.type.name) && y > rect.top + rect.height / 4 && y < rect.bottom - rect.height / 4 && dropInside(props.editor.state, source, block)) {
      target = { block, after: false, inside: true };
      setLine({ x: rect.left, y: rect.top, width: rect.width, height: rect.height, inside: true });
      return;
    }
    const after = y > (rect.top + rect.bottom) / 2;
    if (!moveBlockTransaction(props.editor.state, source, block, after)) { target = undefined; setLine(undefined); return; }
    target = { block, after };
    setLine({ x: rect.left, y: (after ? rect.bottom : rect.top) + (after ? 3 : -3), width: rect.width });
  }
  function autoScroll() {
    if (!dragging) return;
    const scroller = root().closest('.main-scroll')!;
    const rect = scroller.getBoundingClientRect();
    const speed = pointerY < rect.top + 60 ? -Math.min(18, (rect.top + 60 - pointerY) / 3) : pointerY > rect.bottom - 60 ? Math.min(18, (pointerY - rect.bottom + 60) / 3) : 0;
    if (speed) { scroller.scrollTop += speed; pickTarget(pointerX, pointerY); }
    frame = requestAnimationFrame(autoScroll);
  }
  function reset() {
    cancelAnimationFrame(frame);
    source?.element.classList.remove('block-drag-source');
    document.body.classList.remove('block-dragging');
    pageRow?.classList.remove('block-drop-page'); pageRow = undefined;
    source = undefined; target = undefined; selected = undefined; dragging = false;
    setDrag(undefined); setLine(undefined); setHovered(undefined);
  }
  function start(event: PointerEvent) {
    if (event.button !== 0 || !hovered()) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    source = hovered(); startDoc = props.editor.state.doc;
    const selection = props.editor.state.selection;
    selected = selection instanceof BlockSelection && selection.blocks().length > 1 && source && selection.blocks().includes(source.pos) ? selection : undefined;
    startX = pointerX = event.clientX; startY = pointerY = event.clientY;
    suppressClick = false;
  }
  onMount(() => {
    const scroller = root().closest('.main-scroll');
    const hover = (event: MouseEvent) => {
      if (source || !(event.target instanceof HTMLElement)) return;
      if (event.target.closest('.block-controls, .block-menu, .block-submenu')) return;
      const bounds = root().getBoundingClientRect();
      if (event.clientX < bounds.left - 55 || event.clientX > bounds.right + 10) { setHovered(undefined); return; }
      let hit = document.elementFromPoint(Math.max(bounds.left + 5, event.clientX), event.clientY);
      const beside = hit?.closest<HTMLElement>('.fm-column');
      // The edge itself is drawn by the column on its left.
      if (beside && event.clientX > beside.getBoundingClientRect().right) hit = beside.parentElement;
      // In the gap between columns, the handles of the column on the right stay when coming from it; from elsewhere
      // they would cover the edge that resizes the columns.
      if (hit instanceof HTMLElement && hit.matches('.fm-columns')) {
        const next = [...hit.querySelectorAll<HTMLElement>(':scope > .fm-column')].find(column => column.getBoundingClientRect().left > event.clientX);
        if (next && !next.contains(hovered()?.element ?? null)) { setHovered(undefined); return; }
        if (next) hit = document.elementFromPoint(next.getBoundingClientRect().left + 5, event.clientY);
      }
      if (hit instanceof HTMLElement && root().contains(hit)) setHovered(findBlock(hit));
      else setHovered(undefined);
    };
    const move = (event: PointerEvent) => {
      if (!source) return;
      pointerX = event.clientX; pointerY = event.clientY;
      if (!dragging && Math.hypot(pointerX - startX, pointerY - startY) < 6) return;
      event.preventDefault();
      if (props.editor.state.doc !== startDoc) { reset(); return; }
      if (!dragging) {
        dragging = true; suppressClick = true;
        source.element.classList.add('block-drag-source');
        document.body.classList.add('block-dragging');
        frame = requestAnimationFrame(autoScroll);
      }
      setDrag({ text: source.node.textContent.slice(0, 80) || 'Bloc vide', x: pointerX + 15, y: pointerY + 15 });
      // Over a page of the sidebar, the block will move into that page (Notion), not within this one.
      const row = (document.elementFromPoint(pointerX, pointerY) as HTMLElement | null)?.closest<HTMLElement>('.sidebar .page-row[data-page-id]');
      if (row !== pageRow) { pageRow?.classList.remove('block-drop-page'); pageRow = row ?? undefined; pageRow?.classList.add('block-drop-page'); }
      if (pageRow) { target = undefined; setLine(undefined); return; }
      pickTarget(pointerX, pointerY);
    };
    const finish = (event: PointerEvent) => {
      // ⌥/Alt held on release copies the block into the page instead of moving it.
      if (dragging && source && pageRow && props.editor.state.doc === startDoc) props.onDropOnPage?.(selected ? selected.blocks() : [source.pos], pageRow.dataset.pageId!, event.altKey);
      else if (dragging && source && target && props.editor.state.doc === startDoc) {
        // A block of a multi-block selection carries the whole selection along, in its order. The selection
        // seen when the drag started is set back first: the editor may have lost it with its focus.
        if (selected) props.editor.view.dispatch(props.editor.state.tr.setSelection(selected));
        const tr = target.inside ? dropInside(props.editor.state, source, target.block) : target.side !== undefined ? dropIntoColumns(props.editor.state, source, target.block, target.side) : selected ? moveSelectionTo(props.editor.state, target.block, target.after) : moveBlockTransaction(props.editor.state, source, target.block, target.after);
        if (tr) props.editor.view.dispatch(tr);
      }
      // Keep the hovered block for a simple click; a drag must never open the block menu.
      if (!dragging) source = undefined;
      else reset();
    };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') reset(); };
    const scroll = () => { if (!dragging) setHovered(undefined); };
    document.addEventListener('mousemove', hover);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', reset);
    window.addEventListener('blur', reset);
    window.addEventListener('keydown', escape);
    scroller?.addEventListener('scroll', scroll);
    onCleanup(() => { reset(); document.removeEventListener('mousemove', hover); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', reset); window.removeEventListener('blur', reset); window.removeEventListener('keydown', escape); scroller?.removeEventListener('scroll', scroll); });
  });
  return <>
    <Show when={hovered()}>{block => <div class="block-controls" style={{ left: `${block().left}px`, top: `${block().top}px` }}>
      <button class="block-add" aria-label="Ajouter un bloc en dessous" onMouseDown={e => e.preventDefault()} onClick={e => props.onAdd(block(), e.altKey)}><Plus size={18}/><Tooltip><b>Cliquer</b> pour ajouter en dessous<br/><b>{altKey}-clic</b> pour ajouter au-dessus</Tooltip></button>
      <button class="block-grip" aria-label="Déplacer ou modifier le bloc" onPointerDown={start} onClick={() => { if (!suppressClick) props.onMenu(block(), block().left, block().top + 26); }}><GripVertical size={18}/><Tooltip><b>Faire glisser</b> pour déplacer<br/><b>Cliquer</b> pour ouvrir le menu</Tooltip></button>
    </div>}</Show>
    <Show when={line()}>{marker => <div class="block-drop-line" classList={{ vertical: !!marker().height && !marker().inside, inside: !!marker().inside }} style={{ left: `${marker().x}px`, top: `${marker().y}px`, width: `${marker().width}px`, ...(marker().height ? { height: `${marker().height}px` } : {}) }}/>}</Show>
    <Show when={drag()}>{ghost => <div class="block-drag-preview" style={{ left: `${ghost().x}px`, top: `${ghost().y}px` }}><GripVertical size={15}/>{ghost().text}</div>}</Show>
  </>;
}
