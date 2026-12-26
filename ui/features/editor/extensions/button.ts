import { ButtonBlock as EngineButton, buttonActions as engineActions } from '../../../../engine';
import { TextSelection } from '@tiptap/pm/state';
import type { DatabaseHost } from '../lib/database-cells';

type Actions = typeof import('../lib/button-actions');
let actions: Promise<Actions> | undefined;
// Loaded with the first button that needs it: they rely on the database cells.
const loadActions = () => actions ??= import('../lib/button-actions');
const control = (text: string, label: string, onClick: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.addEventListener('click', onClick); return b; };

/** An action in a button's settings: what it does (a click changes it), its place, its removal. */
export const buttonActions = engineActions.map(action => action.extend<{ host?: DatabaseHost }>({
  addOptions: () => ({ host: undefined }),
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node;
      const { host } = this.options, name = node.type.name;
      const dom = document.createElement('div'); dom.className = 'button-action'; dom.contentEditable = 'false';
      const describe = () => void loadActions().then(module => { if (host) text.textContent = module.describeAction(host, name, current.attrs.attributes); });
      const text = control('…', '', () => void loadActions().then(module => {
        if (host && editor.isEditable) module.actionMenu(text, host, name, () => current.attrs.attributes, attributes => {
          const pos = getPos(); if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, attributes }));
        });
      }));
      text.removeAttribute('aria-label'); text.className = 'button-action-text';
      /** Swaps the action with the block or action beside it. */
      const move = (by: -1 | 1) => {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        const $pos = editor.state.doc.resolve(pos), other = by < 0 ? $pos.nodeBefore : $pos.parent.maybeChild($pos.index() + 1);
        if (!other) return;
        const at = pos + by * other.nodeSize;
        editor.view.dispatch(editor.state.tr.delete(pos, pos + current.nodeSize).insert(at, current));
        (editor.view.nodeDOM(at) as HTMLElement | null)?.querySelector<HTMLElement>(`[aria-label="${by < 0 ? 'Monter' : 'Descendre'} l’action"]`)?.focus();
      };
      const remove = () => {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        const alone = editor.state.doc.resolve(pos).parent.childCount === 1;
        editor.view.dispatch(alone ? editor.state.tr.replaceWith(pos, pos + current.nodeSize, editor.schema.nodes.paragraph.create()) : editor.state.tr.delete(pos, pos + current.nodeSize));
      };
      dom.append(text, control('↑', 'Monter l’action', () => move(-1)), control('↓', 'Descendre l’action', () => move(1)), control('×', 'Supprimer l’action', remove));
      describe();
      return { dom, update(updated) { if (updated.type !== current.type) return false; current = updated; describe(); return true; }, stopEvent: () => true, ignoreMutation: () => true };
    };
  },
}));

const newActions = [['add-page', 'Créer une page'], ['edit-page', 'Modifier des propriétés'], ['open', 'Ouvrir une page ou un lien'], ['confirm', 'Demander confirmation'], ['paragraph', 'Insérer des blocs']] as const;
/**
 * Button block: a click runs its actions in order (blocks are copied right below). The gear opens the settings:
 * the label, then the actions and the blocks to insert, edited in place like any other blocks.
 */
export const ButtonBlock = EngineButton.extend<{ host?: DatabaseHost }>({
  addOptions: () => ({ host: undefined }),
  addNodeView() {
    return ({ node, editor, getPos }) => {
      let current = node, running = false, notice: ReturnType<typeof setTimeout> | undefined;
      const { host } = this.options;
      const dom = document.createElement('div'); dom.className = 'fm-button';
      const row = document.createElement('div'); row.className = 'button-row'; row.contentEditable = 'false';
      const run = document.createElement('button'); run.type = 'button'; run.className = 'fotion-button';
      const status = document.createElement('span'); status.className = 'button-status'; status.setAttribute('role', 'status');
      const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'button-edit'; edit.setAttribute('aria-label', 'Modifier le bouton'); edit.textContent = '⚙';
      const settings = document.createElement('div'); settings.className = 'button-settings'; settings.contentEditable = 'false'; settings.hidden = true;
      const label = document.createElement('input'); label.setAttribute('aria-label', 'Libellé du bouton');
      settings.append(label, Object.assign(document.createElement('span'), { textContent: 'Au clic, dans l’ordre :' }));
      const template = document.createElement('div'); template.className = 'button-template'; template.hidden = true;
      const more = document.createElement('div'); more.className = 'button-more'; more.contentEditable = 'false'; more.hidden = true;
      for (const [name, text] of newActions) more.append(control(`+ ${text}`, text, () => {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        const end = pos + current.nodeSize - 1;
        const tr = editor.state.tr.insert(end, editor.schema.nodes[name].create());
        // Focused at once: Tiptap's own focus waits a frame and would miss the first keys.
        if (name === 'paragraph') { editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, end + 1))); editor.view.focus(); return; }
        editor.view.dispatch(tr);
        (editor.view.nodeDOM(end) as HTMLElement | null)?.querySelector<HTMLElement>('.button-action-text')?.click();
      }));
      row.append(run, edit, status); dom.append(row, settings, template, more);
      const text = () => current.attrs.label || 'Nouveau bouton';
      const refresh = () => { run.textContent = text(); if (document.activeElement !== label) label.value = current.attrs.label ?? ''; };
      const report = (message: string) => {
        clearTimeout(notice); status.textContent = message; status.classList.toggle('button-problem', message.startsWith('⚠'));
        // A problem stays until the next click.
        if (!message.startsWith('⚠')) notice = setTimeout(() => { status.textContent = ''; }, 4000);
      };
      run.addEventListener('click', async () => {
        if (running || !host) return;
        running = true; report('');
        try { report(await (await loadActions()).runButton(host, editor, current, getPos, run)); }
        catch (error) { report(`⚠ ${(error as Error).message}`); }
        finally { running = false; }
      });
      edit.addEventListener('click', () => { settings.hidden = template.hidden = more.hidden = !settings.hidden; if (!settings.hidden) label.focus(); });
      label.addEventListener('input', () => {
        const pos = getPos(); if (typeof pos !== 'number') return;
        // A label cannot contain ] or line breaks: they would end the directive label in the file.
        const value = label.value.replace(/[\]\n\r]/g, '');
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, label: value || null }));
      });
      refresh();
      return {
        dom, contentDOM: template,
        update(updated) { if (updated.type !== current.type) return false; current = updated; refresh(); return true; },
        stopEvent: event => !!(event.target as HTMLElement).closest('.button-row, .button-settings, .button-more'),
        // Showing or hiding the content is not an edit: read as one, the button would be drawn again, closed.
        ignoreMutation: mutation => !template.contains(mutation.target) || (mutation.type === 'attributes' && mutation.target === template),
        destroy() { clearTimeout(notice); },
      };
    };
  },
});
