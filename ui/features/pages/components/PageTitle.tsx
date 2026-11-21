import { createEffect, onMount, onCleanup } from 'solid-js';

export default function PageTitle(props: {
  value: string;
  font: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  readOnly?: boolean;
  inputRef: (element: HTMLTextAreaElement) => void;
}) {
  let input!: HTMLTextAreaElement;
  let frame = 0;
  const resize = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    });
  };
  createEffect(() => { props.value; props.font; resize(); });
  // The title's own undo (Notion): a run of typing is one step. The field is rewritten from the page, which breaks
  // the browser's undo; another page's title (a value not typed here) starts a new history.
  let past: string[] = [], future: string[] = [], lastTyped = 0, typed = props.value;
  createEffect(() => { if (props.value !== typed) { past = []; future = []; typed = props.value; } });
  const apply = (value: string) => { typed = value; input.value = value; props.onChange(value); resize(); };
  const step = (from: string[], to: string[]) => { const value = from.pop(); if (value === undefined) return; to.push(input.value); apply(value); };
  onMount(() => {
    let width = -1;
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(entries => {
      const next = entries[0]?.contentRect.width;
      // Height writes must not schedule another measurement indefinitely.
      if (next !== undefined && next !== width) { width = next; resize(); }
    });
    observer?.observe(input);
    window.addEventListener('resize', resize);
    document.fonts?.addEventListener('loadingdone', resize);
    onCleanup(() => {
      observer?.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.fonts?.removeEventListener('loadingdone', resize);
    });
  });
  return <textarea ref={element => { input = element; props.inputRef(element); }} class="page-title" aria-label="Titre de la page" rows={1} placeholder="Sans titre" value={props.value} readOnly={props.readOnly}
    // Writing the field's value empties the browser's undo history: only done when a line break must go.
    onInput={event => {
      const field = event.currentTarget, value = field.value.replace(/\n/g, '');
      if (value !== field.value) field.value = value;
      if (Date.now() - lastTyped > 800) { past.push(typed); future = []; }
      lastTyped = Date.now(); typed = value; props.onChange(value); resize();
    }}
    onKeyDown={event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); props.onEnter(); }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && ['z', 'y'].includes(event.key.toLowerCase())) {
        event.preventDefault(); lastTyped = 0;
        if (event.key.toLowerCase() === 'y' || event.shiftKey) step(future, past); else step(past, future);
      }
    }}/>;
}
