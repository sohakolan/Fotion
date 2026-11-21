import { Extension } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Plugin, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceAroundStep, ReplaceStep } from '@tiptap/pm/transform';

/**
 * Whether a transaction changes the blocks themselves (a new line, a conversion, a merge) rather than text within one
 * block. Read from its steps, without walking the document, so typing stays cheap on long pages.
 */
export function changesBlocks(tr: Transaction, before: EditorState) {
  let doc = before.doc;
  return tr.steps.some((step, index) => {
    const current = doc; doc = tr.docs[index + 1] ?? tr.doc;
    if (step instanceof ReplaceAroundStep) return true;
    if (!(step instanceof ReplaceStep)) return false;
    const { from, to, slice } = step as unknown as { from: number; to: number; slice: { openStart: number; openEnd: number; content: { forEach: (f: (node: { isInline: boolean }) => void) => void } } };
    let blocks = slice.openStart > 0 || slice.openEnd > 0;
    slice.content.forEach(node => { if (!node.isInline) blocks = true; });
    return blocks || current.resolve(from).parent !== current.resolve(to).parent;
  });
}

/**
 * Undo steps people understand (Notion): a change of blocks is its own step, apart from the typing before and after
 * it. ProseMirror groups everything within half a second; the history is closed around block changes instead.
 */
export const UndoUnits = Extension.create({
  name: 'undoUnits',
  // Before the history plugin, so the meta set here is read when the history applies the same transaction.
  priority: 1000,
  addProseMirrorPlugins() {
    return [new Plugin<boolean>({
      // Whether the last change was a block change: the next one, typing included, then starts a new step.
      // Appended transactions (a trailing paragraph…) belong to the step that caused them.
      state: {
        init: () => false,
        apply: (tr, lastWasBlocks, before) => {
          if (!tr.docChanged || tr.getMeta('appendedTransaction') || tr.getMeta('addToHistory') === false) return lastWasBlocks;
          const blocks = changesBlocks(tr, before);
          if (blocks || lastWasBlocks) closeHistory(tr);
          return blocks;
        },
      },
    })];
  },
});
