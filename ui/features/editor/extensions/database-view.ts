import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { NodeView } from '@tiptap/pm/view';
import { DatabaseView as EngineDatabaseView, DatabaseViews as EngineDatabaseViews, FotionMark } from '../../../../engine';
import type { DatabaseHost } from '../lib/database-cells';

export type { DatabaseHost } from '../lib/database-cells';

const layoutNames: Record<string, string> = { table: 'Tableau', board: 'Kanban', list: 'Liste', gallery: 'Galerie', calendar: 'Calendrier', timeline: 'Chronologie', chart: 'Graphique', feed: 'Flux', form: 'Formulaire' };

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

/** Name shown for a view: its label, else its layout. */
export const viewName = (node: ProseMirrorNode) => (node.attrs.label as string | null) || layoutNames[FotionMark.readAttributes(FotionMark.blocks.get('database-view')!.attributes, node.attrs.attributes ?? {}).layout as string] || 'Vue';

/** The row of tabs above grouped views. Every view stays in the document; only the open one is shown. */
export const DatabaseViews = EngineDatabaseViews.extend({
  addNodeView() {
    return ({ node }) => {
      let current = node, active = 0;
      const dom = document.createElement('div'); dom.className = 'fm-database-views';
      const bar = document.createElement('div'); bar.className = 'database-view-tabs'; bar.contentEditable = 'false'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Vues de la base');
      const contentDOM = document.createElement('div'); dom.append(bar, contentDOM);
      const show = (index: number, focus = false) => {
        active = Math.min(Math.max(index, 0), current.childCount - 1);
        bar.replaceChildren(...Array.from({ length: current.childCount }, (_, i) => {
          const tab = document.createElement('button'); tab.type = 'button'; tab.className = 'database-view-tab'; tab.textContent = viewName(current.child(i));
          tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(i === active)); tab.tabIndex = i === active ? 0 : -1;
          tab.addEventListener('click', () => show(i, true));
          return tab;
        }));
        [...contentDOM.children].forEach((child, i) => { (child as HTMLElement).hidden = i !== active; });
        if (focus) (bar.children[active] as HTMLElement).focus();
      };
      bar.addEventListener('keydown', event => {
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step) { event.preventDefault(); show((active + step + current.childCount) % current.childCount, true); }
      });
      // The editor fills `contentDOM` once this function, or `update`, has returned.
      queueMicrotask(() => show(active));
      return {
        dom, contentDOM,
        update: (updated: ProseMirrorNode) => { if (updated.type !== current.type) return false; current = updated; queueMicrotask(() => show(active)); return true; },
        stopEvent: (event: Event) => bar.contains(event.target as globalThis.Node),
        ignoreMutation: mutation => !contentDOM.contains(mutation.target),
      };
    };
  },
});
