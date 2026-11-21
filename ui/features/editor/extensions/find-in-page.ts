import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { findInDoc } from '../../../../engine';

export type FindState = { query: string; current: number; ranges: { from: number; to: number }[] };
export const findKey = new PluginKey<FindState>('findInPage');

/** Highlights the occurrences of the find bar's text; the current one is drawn stronger. Set with `tr.setMeta(findKey, …)`. */
export const FindInPage = Extension.create({
  name: 'findInPage',
  addProseMirrorPlugins() {
    return [new Plugin<FindState>({
      key: findKey,
      state: {
        init: () => ({ query: '', current: 0, ranges: [] }),
        apply(tr, value) {
          const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
          if (!meta && !tr.docChanged) return value;
          const query = meta?.query ?? value.query, ranges = findInDoc(tr.doc, query);
          return { query, ranges, current: Math.min(meta?.current ?? value.current, Math.max(0, ranges.length - 1)) };
        },
      },
      props: {
        decorations(state) {
          const { ranges, current } = findKey.getState(state)!;
          return DecorationSet.create(state.doc, ranges.map((range, index) => Decoration.inline(range.from, range.to, { class: index === current ? 'find-match find-match-current' : 'find-match' })));
        },
      },
    })];
  },
});
