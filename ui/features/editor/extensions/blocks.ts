import { TextSelection } from '@tiptap/pm/state';
import { Toggle as EngineToggle, ToggleSummary as EngineToggleSummary } from '../../../../engine';

export const ToggleSummary = EngineToggleSummary.extend({
  addKeyboardShortcuts() {
    return { Enter: () => {
      const { $from } = this.editor.state.selection;
      if ($from.parent.type.name !== this.name) return false;
      const summary = this.editor.view.nodeDOM($from.before());
      if (summary instanceof HTMLElement) summary.closest('details')?.setAttribute('open', '');
      return this.editor.commands.setTextSelection($from.after() + 1);
    } };
  },
});

export const Toggle = EngineToggle.extend({
  addNodeView() {
    return () => {
      const dom = document.createElement('details'); dom.open = true; dom.className = 'toggle-block';
      const click = (event: MouseEvent) => {
        const summary = (event.target as HTMLElement).closest('summary');
        if (!summary || summary.parentElement !== dom) return;
        event.preventDefault();
        if (event.detail === 0 || event.clientX <= summary.getBoundingClientRect().left + 21) dom.open = !dom.open;
        // A <summary> can take the focus itself (after an undo rebuilt the toggle, a click gave it): the editor lost it
        // and Cmd+Z went nowhere. The focus goes back to the editor, the caret where the click put it.
        const view = this.editor.view;
        if (document.activeElement !== summary || event.detail === 0) return;
        view.dom.focus({ preventScroll: true });
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
      };
      dom.addEventListener('click', click);
      return { dom, contentDOM: dom, ignoreMutation: mutation => mutation.type === 'attributes' && mutation.target === dom && mutation.attributeName === 'open', destroy: () => dom.removeEventListener('click', click) };
    };
  },
});
