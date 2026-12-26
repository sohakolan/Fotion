import { Synced as EngineSynced, FotionMark, pageHref, type Page } from '../../../../engine';
import { Fragment, Slice } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';

interface Options { pageId: () => string; originalPage: (key: string) => string | undefined; getPage: (id: string) => Pick<Page, 'title' | 'icon' | 'trashed'> | undefined }

/** Synced block: its content, outlined, and a bar naming the original with « Copier » and « Désynchroniser ». */
export const Synced = EngineSynced.extend<Options>({
  addOptions() { return { pageId: () => '', originalPage: () => undefined, getPage: () => undefined }; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const { pageId, originalPage, getPage } = this.options;
      const dom = document.createElement('div'); dom.className = 'fm-synced';
      const bar = document.createElement('div'); bar.className = 'synced-bar'; bar.contentEditable = 'false';
      const content = document.createElement('div'); content.className = 'synced-content';
      const button = (text: string, onClick: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', onClick); return b; };
      const origin = document.createElement('span');
      const copy = button('Copier pour synchroniser', () => void copyBlock());
      const detach = button('Désynchroniser', () => {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + current.nodeSize, current.content)); editor.commands.focus();
      });
      bar.append(origin, copy, detach); dom.append(bar, content);

      async function copyBlock() {
        const { id, src } = current.attrs.attributes;
        const block = current.type.create({ attributes: { src: src ?? `${pageId()}#${id}` } }, current.content);
        const { dom: html, text } = editor.view.serializeForClipboard(new Slice(Fragment.from(block), 0, 0));
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html.innerHTML], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
          copy.textContent = 'Copié : collez-le ailleurs';
        } catch { copy.textContent = 'Copie impossible'; }
        setTimeout(() => { copy.textContent = 'Copier pour synchroniser'; }, 2000);
      }
      const refresh = () => {
        const { src } = current.attrs.attributes, key = FotionMark.syncedKey(pageId(), current.attrs.attributes);
        const page = src === undefined ? undefined : key && originalPage(key), title = page && (getPage(page)?.title || 'Sans titre');
        origin.replaceChildren(src === undefined ? 'Bloc synchronisé' : !page ? 'Original introuvable' : page === pageId() ? 'Copie d’un bloc de cette page' : Object.assign(document.createElement('a'), { href: pageHref(page), textContent: `Copie de « ${title} »` }));
      };
      const changed = ({ transaction }: { transaction: Transaction }) => { if (transaction.getMeta('pageMentionsChanged')) refresh(); };
      editor.on('transaction', changed); refresh();
      return {
        dom, contentDOM: content,
        update(updated) { if (updated.type !== current.type) return false; const moved = updated.attrs !== current.attrs; current = updated; if (moved) refresh(); return true; },
        // The editor opens page links itself.
        stopEvent: event => bar.contains(event.target as Node) && !(event.target as HTMLElement).closest('a'),
        ignoreMutation: mutation => mutation.type !== 'selection' && !content.contains(mutation.target),
        destroy() { editor.off('transaction', changed); },
      };
    };
  },
});
