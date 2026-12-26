import { Extension, InputRule, markInputRule, getChangedRanges, wrappingInputRule, type Editor } from '@tiptap/core';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { blockAt, moveBlockTransaction } from '../operations/block-move';
import { BlockSelection, extendBlockSelection, duplicateBlocks, moveBlocks } from '../operations/block-selection';
import { convertToggle } from '../operations/toggle-conversion';
import { indentBlock, outdentBlock, handlesTab } from '../operations/indentation';
import { codeTab } from '../operations/code-tab';

/**
 * Cursor position as displayed. Right after a click, ProseMirror may not have read the new DOM
 * selection yet; block commands must act on the block the user actually sees the caret in.
 */
export function caretPosition(editor: Editor) {
  const selection = editor.view.dom.ownerDocument.getSelection();
  if (editor.state.selection instanceof NodeSelection || editor.state.selection instanceof BlockSelection || !selection?.anchorNode || !editor.view.dom.contains(selection.anchorNode)) return editor.state.selection.from;
  try { return editor.view.posAtDOM(selection.anchorNode, selection.anchorOffset); } catch { return editor.state.selection.from; }
}

/** Aligns ProseMirror's caret with the displayed one before a block command reads the state. */
export function syncCaret(editor: Editor) {
  const { selection } = editor.state;
  if (!selection.empty || !(selection instanceof TextSelection)) return;
  const pos = caretPosition(editor);
  if (pos !== selection.from) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(pos))));
}

/** Selects the whole block around the cursor, as Notion does with Escape. */
export function selectCurrentBlock(editor: Editor) {
  const block = blockAt(editor.state.doc, caretPosition(editor));
  if (!block) return false;
  const selection = BlockSelection.create(editor.state.doc, block.pos, block.pos);
  if (selection) editor.view.dispatch(editor.state.tr.setSelection(selection));
  return !!selection;
}

/** Moves the block around the cursor (or the selected block) up or down, as one undo step. */
export function moveCurrentBlock(editor: Editor, direction: -1 | 1) {
  const { state } = editor;
  if (state.selection instanceof BlockSelection) { const tr = moveBlocks(state, direction); if (tr) editor.view.dispatch(tr); return true; }
  let block = blockAt(state.doc, caretPosition(editor));
  if (!block) return false;
  let resolved = state.doc.resolve(block.pos), sibling = resolved.index() + direction;
  // A list item at the edge of its list moves the whole list, like a Notion block among its siblings.
  while ((sibling < 0 || sibling >= resolved.parent.childCount) && resolved.depth > 0) {
    block = { pos: resolved.before(), node: resolved.parent };
    resolved = state.doc.resolve(block.pos); sibling = resolved.index() + direction;
  }
  if (sibling < 0 || sibling >= resolved.parent.childCount) return true;
  const next = resolved.parent.child(sibling);
  const target = { pos: direction === -1 ? block.pos - next.nodeSize : block.pos + block.node.nodeSize, node: next };
  const tr = moveBlockTransaction(state, block, target, direction === 1);
  if (!tr) return true;
  // A caret in the text stays at its place in the moved block (Notion), instead of selecting the whole block,
  // which the next key would replace. Only when the block moved as it was (same size, so the same offsets).
  const moved = tr.selection.from, { anchor, head } = state.selection;
  const inside = (pos: number) => pos > block.pos && pos < block.pos + block.node.nodeSize;
  if (!(state.selection instanceof NodeSelection) && inside(anchor) && inside(head) && tr.doc.nodeAt(moved)?.nodeSize === block.node.nodeSize) {
    tr.setSelection(TextSelection.create(tr.doc, moved + anchor - block.pos, moved + head - block.pos));
  }
  editor.view.dispatch(tr);
  return true;
}

/**
 * Notion continues the numbering when a new numbered list starts below an existing one,
 * even across paragraphs. Only paragraphs and headings are crossed; other blocks reset the count.
 */
export function continuedNumberingStart(state: any, range: { from: number }): { start: number; type: string | null } | undefined {
  const $from = state.doc.resolve(range.from);
  const container = $from.node($from.depth - 2), index = $from.index($from.depth - 2);
  for (let position = index - 1; position >= 0; position--) {
    const node = container.child(position);
    if (node.type.name === 'orderedList') return { start: node.attrs.start + node.childCount, type: (node.attrs.type ?? null) as string | null };
    if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return undefined;
  }
  return undefined;
}

/** Notion's Cmd/Ctrl+Enter: check a to-do or open/close a toggle. */
function actOnBlock(editor: Editor) {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'taskItem') return editor.commands.command(({ tr }) => { tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, checked: !node.attrs.checked }); return true; });
    if (node.type.name === 'toggle') {
      const details = editor.view.nodeDOM($from.before(depth));
      if (details instanceof HTMLElement && details.tagName === 'DETAILS') { (details as HTMLDetailsElement).open = !(details as HTMLDetailsElement).open; return true; }
    }
  }
  return false;
}

/** Notion's Cmd/Ctrl+Alt+T: open every toggle, or close them all when all are open. */
function toggleAll(editor: Editor) {
  const all = [...editor.view.dom.querySelectorAll('details')];
  const open = all.some(details => !details.open);
  for (const details of all) details.open = open;
  return all.length > 0;
}

/**
 * Notion typing and keyboard behaviour that Tiptap does not provide by default.
 * The high priority lets these rules win over the generic StarterKit ones.
 */
export const NotionShortcuts = Extension.create({
  name: 'notionShortcuts',
  priority: 1000,
  addInputRules() {
    const { toggle, toggleSummary, paragraph, blockquote, orderedList } = this.editor.schema.nodes;
    const { strike } = this.editor.schema.marks;
    return [
      // `>` + space: toggle list, keeping the typed text as its summary.
      new InputRule({ find: /^>\s$/, handler: ({ state, range }) => {
        const $from = state.doc.resolve(range.from);
        const container = $from.node(-1), index = $from.index(-1);
        if ($from.parent.type !== paragraph || !container.canReplaceWith(index, index + 1, toggle)) return null;
        const summary = $from.parent.content.cut(range.to - $from.start());
        const start = $from.before();
        state.tr.replaceWith(start, $from.after(), toggle.create(null, [toggleSummary.create(null, summary), paragraph.create()]));
        state.tr.setSelection(TextSelection.create(state.tr.doc, start + 2 + summary.size));
      } }),
      wrappingInputRule({ find: /^\s*"\s$/, type: blockquote }),
      // `a.` or `i.` + space also start a numbered list in Notion.
      ...(orderedList ? [wrappingInputRule({ find: /^\s*([ai])\.\s$/, type: orderedList })] : []),
      // Typing `1.` below an earlier numbered list is handled by the numbering plugin above;
      // any other digit keeps Tiptap's own start-based rule.
      // Notion strikes through with single tildes; double tildes stay handled by the Strike extension.
      ...(strike ? [markInputRule({ find: /(?:^|\s)(~(?!~)((?:[^~\s][^~]*?)?[^~\s])~)$/, type: strike })] : []),
    ];
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({ props: { decorations: state => state.selection instanceof BlockSelection
      ? DecorationSet.create(state.doc, state.selection.blocks().map(pos => Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, { class: 'block-selected' })))
      : null } }),
      // A typed `1.` is wrapped by StarterKit with an explicit start of 1; Notion instead continues
      // the numbering of an earlier list, even across paragraphs. The rule below retags that fresh
      // list in the same dispatch, so undo and saving see the final numbering only.
      new Plugin({
        appendTransaction(transactions, _oldState, newState) {
          let candidateFrom: number | undefined;
          for (const transaction of transactions) {
            if (!transaction.docChanged) continue;
            getChangedRanges(transaction).forEach(range =>
              newState.doc.nodeAt(range.newRange.from)?.type.name === 'orderedList' ? void (candidateFrom ??= range.newRange.from) : undefined);
          }
          if (candidateFrom === undefined) return null;
          const list = newState.doc.nodeAt(candidateFrom);
          if (!list || list.type.name !== 'orderedList' || (list.attrs.start ?? 1) !== 1) return null;
          const above = continuedNumberingStart(newState, { from: candidateFrom + 1 });
          if (!above || above.start <= 1) return null;
          const tr = newState.tr;
          tr.setNodeMarkup(candidateFrom, undefined, { ...list.attrs, start: above.start, type: above.type });
          return tr;
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    const editor = this.editor;
    // Same rules as the block menu's « Transformer en »: a toggle turns into text or a heading keeping its body, and a
    // list turned into its own type stays as it is (Tiptap's toggle would remove it).
    const unfold = (level: number) => { const block = blockAt(editor.state.doc, caretPosition(editor)); if (block?.node.type.name !== 'toggle') return false; const tr = convertToggle(editor.state, block.pos, { toggle: false, level }); if (tr) editor.view.dispatch(tr); return true; };
    // Through one chain, the key then counted as handled: a chain that lifts a list item then finds it already a paragraph
    // reports false although it changed the page, and StarterKit's own Mod-Alt-0 ran again, a second undo step.
    const list = (name: string, run: () => boolean) => () => editor.isActive(name) || run();
    const block = (run: () => boolean) => { run(); return true; };
    const turn: Record<string, () => boolean> = {
      0: () => unfold(0) || block(() => editor.chain().setParagraph().run()),
      1: () => unfold(1) || block(() => editor.chain().setHeading({ level: 1 }).run()),
      2: () => unfold(2) || block(() => editor.chain().setHeading({ level: 2 }).run()),
      3: () => unfold(3) || block(() => editor.chain().setHeading({ level: 3 }).run()),
      4: list('taskList', () => editor.chain().toggleTaskList().run()),
      5: list('bulletList', () => editor.chain().toggleBulletList().run()),
      6: list('orderedList', () => editor.chain().toggleOrderedList().run()),
      7: () => { const block = blockAt(editor.state.doc, caretPosition(editor)); const tr = block && convertToggle(editor.state, block.pos, { toggle: true, level: 0 }); if (tr) editor.view.dispatch(tr); return !!tr; },
      8: list('codeBlock', () => editor.chain().toggleCodeBlock().run()),
    };
    // macOS uses Cmd+Option+digit, Windows and Linux Ctrl+Shift+digit.
    const synced = (run: () => boolean) => () => { syncCaret(editor); return run(); };
    const turnInto = Object.fromEntries(Object.entries(turn).flatMap(([digit, run]) => [[`Mod-Alt-${digit}`, synced(run)], [`Ctrl-Shift-${digit}`, synced(run)]]));
    const selected = () => editor.state.selection instanceof BlockSelection ? editor.state.selection : null;
    const select = (selection: BlockSelection | null) => { if (selection) editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView()); return !!selection; };
    const step = (direction: -1 | 1) => {
      const selection = selected(); if (!selection) return false;
      const $head = editor.state.doc.resolve(selection.headBlock), index = $head.index() + direction;
      if (index < 0 || index >= $head.parent.childCount) return true;
      const pos = direction === -1 ? selection.headBlock - $head.parent.child(index).nodeSize : selection.headBlock + editor.state.doc.nodeAt(selection.headBlock)!.nodeSize;
      return select(BlockSelection.create(editor.state.doc, pos, pos));
    };
    const extend = (direction: -1 | 1) => {
      // Shift+↑/↓ from the caret first selects the current block, like Notion at a block edge.
      if (!selected()) return false;
      return select(extendBlockSelection(editor.state, direction));
    };
    return {
      ...turnInto,
      // Tab nests the block under the one above; inside lists, code and tables their own Tab applies.
      Tab: () => { const code = codeTab(editor.state, 1); if (code) { editor.view.dispatch(code); return true; } syncCaret(editor); if (!handlesTab(editor.state)) return false; const tr = indentBlock(editor.state); if (tr) editor.view.dispatch(tr); return true; },
      'Shift-Tab': () => { const code = codeTab(editor.state, -1); if (code) { editor.view.dispatch(code); return true; } syncCaret(editor); if (!handlesTab(editor.state)) return false; const tr = outdentBlock(editor.state); if (tr) editor.view.dispatch(tr); return true; },
      // Undo right after a Markdown shortcut (`**gras** `, `# `) gives back the typed text, like Notion; otherwise the history.
      'Mod-z': () => editor.commands.undoInputRule(),
      'Mod-Shift-ArrowUp': () => moveCurrentBlock(editor, -1),
      'Mod-Shift-ArrowDown': () => moveCurrentBlock(editor, 1),
      'Mod-Enter': synced(() => actOnBlock(editor)),
      'Mod-Alt-t': () => toggleAll(editor),
      // Escape selects the current block; a second Escape returns to editing at its end.
      Escape: () => {
        const selection = selected();
        if (!selection) return selectCurrentBlock(editor);
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(selection.to), -1)));
        return true;
      },
      Enter: () => {
        // Notion, at the end of a toggle's title: an open toggle gets an empty first block, a closed one a new toggle below.
        const { $from, empty } = editor.state.selection;
        if (empty && $from.parent.type.name === 'toggleSummary' && $from.parentOffset === $from.parent.content.size) {
          const { state, view } = editor, togglePos = $from.before($from.depth - 1), toggle = $from.node($from.depth - 1);
          const dom = view.nodeDOM(togglePos), open = !(dom instanceof HTMLElement && dom.tagName === 'DETAILS') || (dom as HTMLDetailsElement).open;
          const { paragraph, toggleSummary } = state.schema.nodes;
          const at = open ? $from.after() : togglePos + toggle.nodeSize;
          const tr = state.tr.insert(at, open ? paragraph.create() : toggle.type.create(null, [toggleSummary.create({ level: $from.parent.attrs.level }), paragraph.create()]));
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + (open ? 1 : 2))).scrollIntoView());
          return true;
        }
        const selection = selected(); if (!selection) return false;
        const head = editor.state.doc.nodeAt(selection.headBlock)!;
        editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(selection.headBlock + head.nodeSize - 1), -1)));
        return true;
      },
      // At the start of a heading, Backspace gives plain text first (Notion); a second one joins the block above.
      Backspace: () => {
        const { $from, empty } = editor.state.selection;
        return empty && $from.parentOffset === 0 && $from.parent.type.name === 'heading' && editor.commands.setParagraph();
      },
      'Mod-d': () => { const tr = duplicateBlocks(editor.state); if (tr) editor.view.dispatch(tr); return !!tr; },
      ArrowUp: () => step(-1),
      ArrowDown: () => step(1),
      'Shift-ArrowUp': () => extend(-1),
      'Shift-ArrowDown': () => extend(1),
    };
  },
});
