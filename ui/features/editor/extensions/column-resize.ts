import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

/** Width a column may not go under, in percent of its row. */
const minimum = 10;
const near = 8;

/** The document position of the `column` node a DOM column shows. */
function columnPos(view: EditorView, dom: HTMLElement) {
  const $pos = view.state.doc.resolve(view.posAtDOM(dom, 0));
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === 'column') return $pos.before(depth);
  return undefined;
}

/**
 * Notion's column edge: drag the gap after a column to share its row differently with the next one.
 * Both widths are written as percentages (`:::column{width=40%}`, FotionMark); the others keep theirs.
 */
export const ColumnResize = Extension.create({
  name: 'columnResize',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleDOMEvents: {
          pointerdown(view, event) {
            const left = (event.target as HTMLElement).closest?.('.fm-column') as HTMLElement | null, right = left?.nextElementSibling as HTMLElement | null;
            if (!view.editable || !left || !right?.classList.contains('fm-column')) return false;
            const box = left.getBoundingClientRect();
            if (event.clientX < box.right - near || event.clientX > box.right + near * 4) return false;
            const leftPos = columnPos(view, left), rightPos = columnPos(view, right);
            if (leftPos === undefined || rightPos === undefined) return false;
            event.preventDefault();
            const row = left.parentElement!.getBoundingClientRect().width, pair = left.getBoundingClientRect().width + right.getBoundingClientRect().width;
            const share = (pair / row) * 100, start = event.clientX, from = (box.width / row) * 100;
            let widths = [from, share - from];
            const move = (e: PointerEvent) => {
              const next = Math.min(share - minimum, Math.max(minimum, from + ((e.clientX - start) / row) * 100));
              widths = [next, share - next];
              left.style.flex = `0 0 ${widths[0]}%`; right.style.flex = `0 0 ${widths[1]}%`;
            };
            const up = () => {
              document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
              const round = (n: number) => `${Math.round(n * 10) / 10}%`, tr = view.state.tr;
              for (const [pos, width] of [[leftPos, widths[0]], [rightPos, widths[1]]] as const) {
                const node = tr.doc.nodeAt(pos)!;
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, attributes: { ...node.attrs.attributes, width: round(width) } });
              }
              view.dispatch(tr);
            };
            document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
            return true;
          },
        },
      },
    })];
  },
});
