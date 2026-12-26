import { createSignal, createMemo, For, Show, onMount } from 'solid-js';
import { Search, FileText, CornerDownLeft } from 'lucide-solid';
import { byOrder, descendantIds, recencyGroup, searchParts, type Page, type PageIndex } from '../../../../engine';
import { modKey } from '../../../kit';

const shortDate = (updated: string) => recencyGroup(updated) === 'Aujourd’hui' ? '' : new Date(updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

const sorts = { best: 'Meilleurs résultats', edited: 'Modifiées récemment', editedOld: 'Modifiées il y a longtemps', created: 'Créées récemment', createdOld: 'Créées il y a longtemps' };
type Sort = keyof typeof sorts;
/** Days back, the day itself included. */
const periods = { '': 'Toutes les dates', '1': 'Modifiées aujourd’hui', '7': 'Modifiées depuis 7 jours', '30': 'Modifiées depuis 30 jours' };

/**
 * Content of Notion's search window: recent pages grouped by date, ranked matches,
 * sort order, filters by title, place and date, parent path, and ⌘/Ctrl+Enter to open in a new tab.
 */
export default function SearchDialog(props: {
  pages: Page[]; index: PageIndex; workspace: string; parentTitle: (page: Page) => string; recent: string[]; current?: Page;
  onOpen: (id: string, query: string) => void; onOpenInNewTab: (id: string) => void; onClose: () => void;
}) {
  let input!: HTMLInputElement;
  const [query, setQuery] = createSignal('');
  const [titleOnly, setTitleOnly] = createSignal(false);
  const [sort, setSort] = createSignal<Sort>('best');
  const [place, setPlace] = createSignal('');
  const [period, setPeriod] = createSignal<keyof typeof periods>('');
  const [chosen, setChosen] = createSignal(0);
  const roots = () => props.pages.filter(page => !page.parent && !page.trashed && page.id !== props.current?.id).sort(byOrder);
  const inside = createMemo(() => place() ? new Set([place(), ...descendantIds(props.pages, place())]) : undefined);
  const kept = (page: Page) => {
    if (inside() && !inside()!.has(page.id)) return false;
    if (!period()) return true;
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - Number(period()) + 1);
    return new Date(page.updated) >= since;
  };
  const reset = () => { setChosen(0); input.focus(); };
  // Without a query, the pages visited last come first (Notion's « Récents »), then the others by last edit.
  const visited = (list: ReturnType<typeof props.index.search>) => query().trim() || sort() !== 'best' ? [] : props.recent.flatMap(id => list.filter(result => result.page.id === id));
  const results = createMemo(() => {
    const found = props.index.search(props.pages, query(), { titleOnly: titleOnly() }).filter(result => kept(result.page)), first = visited(found);
    const date = (page: Page) => sort().startsWith('created') ? page.created ?? page.updated : page.updated;
    if (sort() !== 'best') found.sort((a, b) => date(b.page).localeCompare(date(a.page)) * (sort().endsWith('Old') ? -1 : 1));
    // shortcut: the first 200 only, a list nobody scrolls further; load more on demand if someone does.
    return [...first, ...found.filter(result => !first.includes(result))].slice(0, 200);
  });
  const groups = createMemo(() => {
    if (query().trim() || sort() !== 'best') return results().length ? [{ label: sorts[sort()], items: results() }] : [];
    const first = visited(results()), byDate = new Map<string, ReturnType<typeof results>>();
    for (const result of results().slice(first.length)) { const label = recencyGroup(result.page.updated); byDate.set(label, [...(byDate.get(label) || []), result]); }
    return [...(first.length ? [{ label: 'Visitées récemment', items: first }] : []), ...[...byDate].map(([label, items]) => ({ label, items }))];
  });
  const open = (id: string, newTab: boolean) => { if (newTab) { props.onOpenInNewTab(id); props.onClose(); } else props.onOpen(id, query()); };
  onMount(() => requestAnimationFrame(() => input.focus()));
  const marked = (text: string) => <For each={searchParts(text, query())}>{part => part.match ? <mark>{part.text}</mark> : part.text}</For>;
  return <>
    <div class="search-input"><Search size={20}/><input ref={input} aria-label="Rechercher" placeholder={`Rechercher dans ${props.workspace}…`} value={query()} onInput={e => { setQuery(e.currentTarget.value); setChosen(0); }} onKeyDown={e => {
      const result = results()[chosen()];
      if (e.key === 'Enter' && result) { e.preventDefault(); open(result.page.id, e.metaKey || e.ctrlKey); }
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && results().length) {
        e.preventDefault(); setChosen(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + results().length) % results().length);
        document.querySelector('.search-results .chosen')?.scrollIntoView({ block: 'nearest' });
      }
    }}/><button class="key-button" onClick={() => props.onClose()}>esc</button></div>
    <div class="search-filters"><button class="search-chip" aria-pressed={titleOnly()} onClick={() => { setTitleOnly(!titleOnly()); setChosen(0); input.focus(); }}><span class="chip-aa">Aa</span>Titres uniquement</button>
      <select class="search-chip" classList={{ active: sort() !== 'best' }} aria-label="Trier les résultats" value={sort()} onChange={e => { setSort(e.currentTarget.value as Sort); reset(); }}><For each={Object.entries(sorts)}>{([id, label]) => <option value={id}>{label}</option>}</For></select>
      <select class="search-chip" classList={{ active: !!place() }} aria-label="Emplacement" value={place()} onChange={e => { setPlace(e.currentTarget.value); reset(); }}><option value="">Dans tout l’espace</option><Show when={props.current}>{page => <option value={page().id}>Dans cette page : {page().title || 'Sans titre'}</option>}</Show><For each={roots()}>{page => <option value={page.id}>Dans {page.title || 'Sans titre'}</option>}</For></select>
      <select class="search-chip" classList={{ active: !!period() }} aria-label="Date de modification" value={period()} onChange={e => { setPeriod(e.currentTarget.value as keyof typeof periods); reset(); }}><For each={Object.entries(periods)}>{([id, label]) => <option value={id}>{label}</option>}</For></select>
    </div>
    <div class="search-results"><For each={groups()}>{group => <><div class="search-group">{group.label}</div><For each={group.items}>{result => {
      const index = () => results().indexOf(result);
      return <button classList={{ chosen: chosen() === index() }} onMouseEnter={() => setChosen(index())} onClick={e => open(result.page.id, e.metaKey || e.ctrlKey)}>
        <span class="search-emoji">{result.page.icon || <FileText size={18}/>}</span>
        <span class="search-text"><span class="search-title"><strong>{marked(result.page.title || 'Sans titre')}</strong><Show when={props.parentTitle(result.page)}><span class="search-parent"> — {props.parentTitle(result.page)}</span></Show></span><Show when={query().trim() && result.excerpt}><small>{marked(result.excerpt)}</small></Show></span>
        <Show when={chosen() === index()} fallback={<span class="search-date">{shortDate(result.page.updated)}</span>}><CornerDownLeft size={14} class="search-enter"/></Show>
      </button>;
    }}</For></>}</For>
      <Show when={!results().length}><div class="empty-message">Aucun résultat. Essayez un autre mot{titleOnly() ? ' ou recherchez aussi dans le contenu' : ''}{place() || period() ? ' ou retirez un filtre' : ''}.</div></Show></div>
    <div class="search-footer"><span><kbd>↑↓</kbd> Sélectionner</span><span><kbd>↵</kbd> Ouvrir</span><span><kbd>{modKey}↵</kbd> Ouvrir dans un nouvel onglet</span></div>
  </>;
}
