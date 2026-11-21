import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView } from '@tiptap/pm/view';
import { DatabaseView as EngineDatabaseView } from '../../../../engine';
import type { DatabaseHost } from '../lib/database-cells';

export type { DatabaseHost } from '../lib/database-cells';

/**
 * Notion's database views. Their rendering (tables, boards, calendars, menus) is a module of its own, loaded the
 * first time a page shows a view: pages without one never download it. Until it arrives an empty frame holds the
 * place and keeps the latest node, then hands over to the real view.
 */
export const DatabaseView = EngineDatabaseView.extend<{ host: DatabaseHost }>({
  addOptions: () => ({ host: { pageId: () => '', pages: () => [], update: () => undefined, createRow: async () => undefined, open: () => undefined } }),
  addNodeView() {
    const host = this.options.host;
    return props => {
      const dom = document.createElement('div'); dom.className = 'fm-database-view fm-database-loading'; dom.contentEditable = 'false';
      let latest: ProseMirrorNode = props.node, real: NodeView | undefined, gone = false;
      void import('./database-view-render').then(({ createDatabaseView }) => {
        if (gone) return;
        real = createDatabaseView(host, { ...props, node: latest });
        dom.replaceChildren(real.dom); dom.className = 'fm-database-view-host';
      });
      return {
        dom,
        update: (node: ProseMirrorNode) => { if (node.type !== latest.type) return false; latest = node; return real?.update ? real.update(node, [], { local: { forEachSet: () => undefined } } as never) : true; },
        stopEvent: (event: Event) => real?.stopEvent?.(event) ?? true,
        ignoreMutation: () => true,
        destroy: () => { gone = true; real?.destroy?.(); },
      };
    };
  },
});
