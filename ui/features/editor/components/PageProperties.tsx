import { createEffect, onCleanup } from 'solid-js';
import { FotionMark, type Page, type PageEdit } from '../../../../engine';

type Cells = typeof import('../lib/database-cells');
let cells: Promise<Cells> | undefined;

/**
 * Notion's properties block under the title of a database row; nothing for an ordinary page. The cells module is
 * loaded for the first row opened, not for ordinary pages.
 */
export default function PageProperties(props: { page: Page; pages: Page[]; onUpdate: (id: string, patch: Partial<PageEdit>, quiet?: boolean) => void; onCreateRow: (database: string, values?: Record<string, unknown>, extra?: Partial<PageEdit>) => Promise<Page | undefined>; onOpen: (id: string) => void; readOnly?: boolean }) {
  let container!: HTMLDivElement, loaded: Cells | undefined;
  const host = { pageId: () => props.page.id, pages: () => props.pages, update: props.onUpdate, createRow: props.onCreateRow, open: props.onOpen };
  const isRow = () => !!FotionMark.readDatabase(props.pages.find(page => page.id === props.page.parent)?.database);
  // Re-render on every page change; renderProperties leaves a field being typed in untouched.
  const draw = () => {
    if (!loaded) { container.replaceChildren(); if (isRow()) void (cells ??= import('../lib/database-cells')).then(module => { loaded = module; draw(); }); return; }
    container.classList.remove('database-readonly'); loaded.renderProperties(container, host, props.page); if (props.readOnly) loaded.freeze(container);
  };
  createEffect(() => { props.pages; props.page; props.readOnly; draw(); });
  const refocusOut = (event: FocusEvent) => { if (!container.contains(event.relatedTarget as Node)) requestAnimationFrame(draw); };
  onCleanup(() => loaded?.closePopover());
  return <div class="page-properties" ref={container} onFocusOut={refocusOut}/>;
}
