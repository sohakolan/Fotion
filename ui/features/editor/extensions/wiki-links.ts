import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { wikiTarget } from '../../../../engine';

/** Obsidian's unresolved links: a wiki link whose title no page has is drawn fainter (a click creates the page). */
export const WikiLinks = Extension.create<{ hasTitle: (title: string) => boolean }>({
  name: 'wikiLinks',
  addOptions: () => ({ hasTitle: () => true }),
  addProseMirrorPlugins() {
    const hasTitle = this.options.hasTitle;
    return [new Plugin({
      props: {
        decorations(state) {
          const missing: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            const raw: string = node.type.name === 'rawInline' ? node.attrs.raw : '';
            if (raw.startsWith('[[') && !hasTitle(wikiTarget(raw.slice(2, -2)))) missing.push(Decoration.node(pos, pos + node.nodeSize, { class: 'unresolved' }));
          });
          return DecorationSet.create(state.doc, missing);
        },
      },
    })];
  },
});
