import { createSignal, createMemo, createEffect, onMount, onCleanup, on, untrack, For, Show } from 'solid-js';
import { AppWindow, PanelRight, Search, House, ChevronDown, ChevronRight, ChevronsLeft, PanelLeft, Plus, Settings, Trash2, Star, MoreHorizontal, LockKeyhole, Check, ArrowUpRight, X, Download, Copy, Undo2, FolderOpen, Upload, Smile, ImagePlus, RefreshCw, ArrowLeft, ArrowRight, CircleHelp, CheckCheck, SquarePen, Pencil, FileText, CornerUpRight, GripVertical, Link, Clock, ArrowDownLeft, SlidersHorizontal, ChevronsRight, Maximize2 } from 'lucide-solid';
import type { Editor } from '@tiptap/core';
import { PageTitle } from '../features/pages';
import { PageIndex, normalizeSearch, coverImage, pageHref, findInDoc, unusedAttachments, resolveImportLink, readZip, withoutNotionId, FotionMark } from '../../engine';
import { ConflictResolver, VersionHistory, pageToHtml, printHtml } from '../features/pages';
import { DocumentEditor, loadAutomations, PageProperties, upload, htmlToMarkdown, textToMarkdown, docxToMarkdown } from '../features/editor';
import type { Page, PageEdit } from '../../engine';
import { byOrder, planPageMove, descendantIds, exportTree, mapPageRefs, writeZip, countWords, countCharacters, type PagePlacement } from '../../engine';
import { Menu, MenuItem, MenuDivider, MenuFootnote, MenuLabel, Switch, EmojiPicker, isMac, modKey } from '../kit';
import { SidebarSection, defaultSectionPrefs, type SectionPrefs } from '../features/sidebar';
import { Home } from '../features/home';
import { SearchDialog } from '../features/search';

const blank: PageEdit = { title: '', icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false };
const recoveryKey = 'fotion-recovery-v1';
const pageFromUrl = () => { try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; } };
const pageUrl = (id: string) => `${location.origin}${location.pathname}#${encodeURIComponent(id)}`;
const showPageUrl = (id: string) => window.history.replaceState(null, '', `#${encodeURIComponent(id)}`);

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Une erreur est survenue.'), { status: response.status });
  return data;
}

/** The help catalogue: every shortcut Fotion handles, with the platform's key (⌘ on a Mac, Ctrl elsewhere). */
const shortcutGroups: { title: string; items: [string, string][] }[] = [
  { title: 'Navigation', items: [['Retrouver une page', `${modKey} P`], ['Afficher ou masquer la barre latérale', `${modKey} \\`], ['Enregistrer maintenant', `${modKey} S`]] },
  { title: 'Texte', items: [['Gras', `${modKey} B`], ['Italique', `${modKey} I`], ['Souligné', `${modKey} U`], ['Barré', `${modKey} Maj S`], ['Code en ligne', `${modKey} E`], ['Lien', `${modKey} K`], ['Dernière couleur utilisée', `${modKey} Maj H`], ['Mentionner une page', '@ ou [['], ['Coller sans mise en forme', `${modKey} Maj V`]] },
  { title: 'Blocs', items: [['Menu des blocs', '/'], ['Options du bloc', `${modKey} /`], ['Dupliquer le bloc', `${modKey} D`], ['Sélectionner le bloc', 'Échap'], ['Étendre la sélection de blocs', 'Maj ↑ ↓'], ['Indenter, désindenter', 'Tab, Maj Tab'], ['Liste à puces', `${modKey} Maj ${isMac ? 8 : 5}`], ['Liste numérotée', `${modKey} Maj ${isMac ? 7 : 6}`]] },
  { title: 'Raccourcis Markdown', items: [['Titre 1, 2, 3', '#, ##, ###'], ['Liste à puces', '- espace'], ['Liste numérotée', '1. espace'], ['Tâche', '[] espace'], ['Liste dépliante', '> espace'], ['Citation', '" espace'], ['Bloc de code', '```']] },
  { title: 'Historique', items: [['Annuler', `${modKey} Z`], ['Rétablir', `${modKey} Maj Z`]] },
];

export default function App() {
  const [pages, setPages] = createSignal<Page[]>([]);
  const [activeId, setActiveId] = createSignal('');
  /** Notion's side peek: a database row opened beside the page it belongs to. */
  const [peekId, setPeekId] = createSignal('');
  const peek = () => pages().find(p => p.id === peekId() && !p.trashed);
  const [loading, setLoading] = createSignal(true);
  // The vault could not be read: say so (and offer to retry) rather than show an empty workspace to fill.
  const [loadFailed, setLoadFailed] = createSignal('');
  const [sidebar, setSidebar] = createSignal(window.innerWidth > 760 && localStorage.getItem('fotion-sidebar') !== 'hidden');
  // Remembered for wide windows only: a narrow one hides it by itself.
  createEffect(() => { const shown = sidebar(); if (window.innerWidth > 760) preference('sidebar', shown ? 'shown' : 'hidden'); });
  /** Notion's floating sidebar: shown while the pointer is on the left edge or on it, when it is hidden. */
  /** A preference kept in this browser, or the fallback when storage is off or holds something unreadable. */
  const stored = <T,>(key: string, fallback: T): T => { try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value) as T; } catch { return fallback; } };
  const [sidebarPeek, setSidebarPeek] = createSignal(false);
  /** Home shows instead of a page; pages opened lately (newest first, 12 kept) feed its cards. */
  const [home, setHome] = createSignal(false);
  const [recent, setRecent] = createSignal<string[]>(stored('fotion-recent', []));
  // Side or centre peek (Notion's « Ouvrir les pages en »), remembered per browser.
  const [centerPeek, setCenterPeek] = createSignal(stored('fotion-center-peek', false));
  const toggleCenterPeek = () => { const next = !centerPeek(); setCenterPeek(next); try { localStorage.setItem('fotion-center-peek', JSON.stringify(next)); } catch { /* Kept until reload. */ } };
  const rememberRecent = (id: string) => { const next = [id, ...recent().filter(other => other !== id)].slice(0, 12); setRecent(next); try { localStorage.setItem('fotion-recent', JSON.stringify(next)); } catch { /* not kept this time */ } };
  // The tree's unfolded pages and the sidebar's scroll come back in the next session (FN-158); storage may be off.
  const [expanded, setExpanded] = createSignal(new Set<string>(stored<string[]>('fotion-expanded', ['projets.md'])));
  createEffect(() => { const ids = [...expanded()]; try { localStorage.setItem('fotion-expanded', JSON.stringify(ids)); } catch { /* not kept this time */ } });
  // Each page reopens where it was being read (the last 100 pages read are remembered).
  let mainScroll: HTMLDivElement | undefined;
  const reading = stored<Record<string, number>>('fotion-reading', {});
  // While a page is being opened, its scroll comes from the layout, not the reader: it is not recorded.
  let restoring = false;
  const keepReading = (id: string, top: number) => {
    if (!id || restoring) return;
    delete reading[id]; reading[id] = Math.round(top);
    for (const old of Object.keys(reading).slice(0, -100)) delete reading[old];
    try { localStorage.setItem('fotion-reading', JSON.stringify(reading)); } catch { /* not kept this time */ }
  };
  const [modal, setModal] = createSignal<'search' | 'settings' | 'trash' | 'files' | 'help' | 'move' | 'versions' | 'import' | 'conflict' | null>(null);
  /** The import under way, then what it could not read. */
  const [importing, setImporting] = createSignal<{ done: number; total: number }>();
  const [importReport, setImportReport] = createSignal<{ read: number; failures: { name: string; reason: string }[] }>({ read: 0, failures: [] });
  const [menu, setMenu] = createSignal<'more' | 'customize' | 'icon' | 'cover' | null>(null);
  const [pageContext, setPageContext] = createSignal<{ id: string; x: number; y: number }>();
  const [movingPage, setMovingPage] = createSignal('');
  const [dragPage, setDragPage] = createSignal('');
  const [pageDrop, setPageDrop] = createSignal<{ id: string | null; placement: PagePlacement }>();
  const [sidebarWidth, setSidebarWidth] = createSignal(Math.max(220, Math.min(420, Number(localStorage.getItem('fotion-sidebar-width')) || 240)));
  const [query, setQuery] = createSignal('');
  const [status, setStatus] = createSignal<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [error, setError] = createSignal('');
  const [notice, setNotice] = createSignal('');
  // 'system' (Notion's default) follows the operating system, live; 'light' and 'dark' are fixed.
  const [theme, setTheme] = createSignal(localStorage.getItem('fotion-theme') || 'system');
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const [editor, setEditor] = createSignal<Editor>();
  const [history, setHistory] = createSignal<string[]>([]);
  const [historyIndex, setHistoryIndex] = createSignal(-1);
  const [restoringHistory, setRestoringHistory] = createSignal(false);
  const [editorEpoch, setEditorEpoch] = createSignal(0);
  const editorKey = createMemo(() => ({ id: activeId(), epoch: editorEpoch() }));
  // Every page that becomes the open one, however it was opened (start-up, link, new page), counts as read.
  // untrack: the list it updates must not make the effect run again (it would never stop).
  createEffect(() => { const id = activeId(); if (id) untrack(() => rememberRecent(id)); });
  createEffect(() => {
    const { id } = editorKey(); restoring = true;
    // Two frames: the editor of the page is mounted and laid out before its position is set back.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (mainScroll) mainScroll.scrollTop = reading[id] ?? 0; restoring = false; }));
  });
  const [busy, setBusy] = createSignal(false);
  const dirty = new Set<string>();
  const [conflict, setConflict] = createSignal('');
  let timer: ReturnType<typeof setTimeout>;
  let noticeTimer: ReturnType<typeof setTimeout>;
  let running: Promise<boolean> | undefined;
  let titleInput!: HTMLTextAreaElement;
  let peekEditor: Editor | undefined;
  // Tiptap moves the focus one frame later: what is typed meanwhile would land in the title.
  const startText = (target: Editor | undefined) => { target?.commands.setTextSelection(0); target?.view.focus(); };
  let importInput!: HTMLInputElement;
  const active = createMemo(() => pages().find(p => p.id === activeId()));
  const wide = () => active()?.fullWidth ?? false;
  const small = () => active()?.smallText ?? false;
  const font = () => active()?.font ?? 'default';
  const locked = () => active()?.locked ?? false;
  // A page opened from the trash is shown, not edited (Notion's trash preview).
  const readOnly = () => locked() || !!active()?.trashed;
  const backlinksMode = () => active()?.backlinks ?? 'popover';
  const [menuAnchor, setMenuAnchor] = createSignal({ x: 0, y: 0 });
  const visible = createMemo(() => pages().filter(p => !p.trashed).sort(byOrder));
  const roots = createMemo(() => visible().filter(p => !p.parent || !visible().some(parent => parent.id === p.parent)));
  // A database's rows are shown by its views, not as sub-pages in the sidebar (as in Notion).
  const children = (id: string) => visible().some(p => p.id === id && p.database) ? [] : visible().filter(p => p.parent === id);
  const pageIndex = new PageIndex();
  // Re-reading a long page for the index costs ~150 ms: done after a pause in typing, not on every key (FN-042).
  // Opening the search indexes at once, so what was just typed is found.
  const [indexed, setIndexed] = createSignal<Page[]>([]);
  let indexTimer: ReturnType<typeof setTimeout> | undefined;
  const indexNow = () => { clearTimeout(indexTimer); const list = untrack(pages); pageIndex.update(list); setIndexed(list); };
  // A large vault is indexed in 15 ms slices between frames rather than at once (3 000 pages: ~0.6 s), FN-321.
  const indexSlice = () => {
    const list = untrack(pages);
    pageIndex.update(list, performance.now() + 15);
    if (pageIndex.stale(list)) indexTimer = setTimeout(indexSlice, 0); else setIndexed(list);
  };
  createEffect(() => { pages(); clearTimeout(indexTimer); indexTimer = setTimeout(indexSlice, untrack(indexed).length ? 300 : 0); });
  const searchResults = createMemo(() => pageIndex.search(indexed(), query()));
  const [trashQuery, setTrashQuery] = createSignal('');
  const [confirmDelete, setConfirmDelete] = createSignal('');
  // Only the top of each thrown-away subtree is listed: its sub-pages leave and come back with it (a search finds them all).
  const trashed = createMemo(() => { const q = normalizeSearch(trashQuery().trim()); const thrown = (id: string | null) => !!id && !!pages().find(p => p.id === id)?.trashed; return pages().filter(p => p.trashed && (q !== '' || !thrown(p.parent)) && normalizeSearch(p.title || 'Sans titre').includes(q)).sort((a, b) => b.updated.localeCompare(a.updated)); });
  function openTrash() { setTrashQuery(''); setConfirmDelete(''); setModal('trash'); }
  async function removeForever(id: string) {
    if (!(await flush())) return;
    // Its sub-pages, thrown away with it, go with it (deepest first): none is left without a parent.
    const ids = [...descendantIds(pages(), id).reverse(), id];
    try {
      for (const each of ids) {
        const page = pages().find(p => p.id === each); if (!page) continue;
        await api(`/api/pages/${encodeURIComponent(each)}`, 'DELETE', { version: page.version });
        setPages(list => list.filter(p => p.id !== each));
      }
      toast(ids.length > 1 ? `${ids.length} pages supprimées définitivement` : 'Page supprimée définitivement');
      // The page previewed from the trash is gone: open another one.
      if (ids.includes(activeId())) { const next = visible()[0]; if (next) await navigate(next.id); else setActiveId(''); }
    } catch (e) { setError((e as Error).message); }
    finally { setConfirmDelete(''); }
  }
  const parentPath = (page: Page) => { const parent = pages().find(p => p.id === page.parent); return parent ? parent.title || 'Sans titre' : ''; };
  const openInNewTab = (id: string) => window.open(pageUrl(id), '_blank', 'noopener');
  const results = createMemo(() => searchResults().map(result => result.page));
  const incoming = createMemo(() => pageIndex.backlinks(indexed(), activeId()));
  const [backlinksOpen, setBacklinksOpen] = createSignal(false);
  const [crumbMenu, setCrumbMenu] = createSignal<{ x: number; y: number }>();
  // « Mes fichiers » lists the attachments no page uses any more (FN-313); nothing is deleted.
  const [unusedFiles, setUnusedFiles] = createSignal<{ path: string; size: number }[]>();
  createEffect(() => { if (modal() !== 'files') return; setUnusedFiles(undefined); void api<{ path: string; size: number }[]>('/api/attachments').then(files => setUnusedFiles(unusedAttachments(files, untrack(pages)))).catch(() => undefined); });
  const formatSize = (bytes: number) => bytes < 1024 ? `${bytes} o` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  const breadcrumbs = createMemo(() => {
    const result: Page[] = [];
    let parent = active()?.parent;
    const seen = new Set([activeId()]);
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      const page = pages().find(p => p.id === parent);
      if (!page) break;
      result.unshift(page); parent = page.parent;
    }
    return result;
  });
  /** A short notice; with an action (« Restaurer »…) it stays a little longer so the button can be reached. */
  const [noticeAction, setNoticeAction] = createSignal<{ label: string; run: () => void }>();
  // Moving the cover image inside its band: by dragging it, or with the slider (keyboard).
  const [framing, setFraming] = createSignal(false);
  createEffect(on(activeId, () => setFraming(false)));
  function dragCover(event: PointerEvent) {
    const image = event.currentTarget as HTMLImageElement;
    if (!framing() || event.button !== 0) return;
    // What sticks out of the band is the whole travel, from 0 to 100.
    const hidden = image.clientWidth * image.naturalHeight / image.naturalWidth - image.clientHeight;
    if (!(hidden > 0)) return;
    event.preventDefault(); image.setPointerCapture(event.pointerId);
    const from = event.clientY, start = active()?.coverPosition ?? 50;
    const move = (e: PointerEvent) => update({ coverPosition: Math.round(Math.min(100, Math.max(0, start - (e.clientY - from) / hidden * 100))) });
    image.addEventListener('pointermove', move);
    image.addEventListener('lostpointercapture', () => image.removeEventListener('pointermove', move), { once: true });
  }
  function toast(text: string, action?: { label: string; run: () => void }) { setNotice(text); setNoticeAction(action); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { setNotice(''); setNoticeAction(undefined); }, action ? 6000 : 3200); }
  function remember() {
    try { localStorage.setItem(recoveryKey, JSON.stringify(pages().filter(p => dirty.has(p.id)))); }
    catch { setError('La copie de secours du navigateur est indisponible. Gardez cet onglet ouvert jusqu’à l’enregistrement.'); }
  }
  // Page settings changed outside the text (icon, cover, property values, layout): ⌘Z outside any field takes the last
  // one back, ⌘⇧Z gives it again (Notion). Quick repeats of the same change are one step.
  type SettingsStep = { id: string; keys: string; before: Partial<PageEdit>; at: number };
  const undoableKeys = ['icon', 'cover', 'coverPosition', 'values', 'fullWidth', 'smallText', 'font'];
  let settingsPast: SettingsStep[] = [], settingsFuture: SettingsStep[] = [], replaying = false;
  const pick = (page: Page, keys: string[]) => Object.fromEntries(keys.map(key => [key, page[key as keyof Page]])) as Partial<PageEdit>;
  function replaySettings(from: SettingsStep[], to: SettingsStep[]) {
    const step = from.pop(), page = step && pages().find(p => p.id === step.id);
    if (!step || !page) return false;
    to.push({ ...step, before: pick(page, step.keys.split(',')), at: 0 });
    replaying = true; update(step.before, step.id); replaying = false;
    toast(from === settingsPast ? 'Modification annulée' : 'Modification rétablie');
    return true;
  }
  /** `quiet`: neither a step of ⌘Z nor the start of an automation. */
  function update(patch: Partial<PageEdit>, id = activeId(), quiet = false) {
    const keys = Object.keys(patch) as (keyof PageEdit)[], page = pages().find(p => p.id === id);
    // Nothing new (the editor adds an empty last line on screen, never in the file): no save, no version.
    if (page && keys.every(key => patch[key] === page[key])) return;
    if (!quiet && !replaying && page && keys.length && keys.every(key => undoableKeys.includes(key))) {
      const last = settingsPast.at(-1), now = Date.now();
      if (last && last.id === id && last.keys === keys.join() && now - last.at < 800) last.at = now;
      else settingsPast.push({ id, keys: keys.join(), before: pick(page, keys), at: now });
      settingsFuture = [];
    }
    // The other pages showing a synced block edited here change with it, in the same step.
    const synced = page && patch.content !== undefined ? FotionMark.syncedChanges(pages(), id, page.content, patch.content) : new Map<string, string>();
    const before = page?.values ?? {}, after = patch.values ?? before;
    const changed = after === before ? [] : [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    setPages(list => list.map(p => p.id === id ? { ...p, ...patch } : synced.has(p.id) ? { ...p, content: synced.get(p.id)! } : p));
    dirty.add(id); for (const other of synced.keys()) dirty.add(other);
    setStatus('pending'); remember();
    clearTimeout(timer); timer = setTimeout(() => void flush(), 550);
    if (changed.length && !quiet) automate(id, changed);
  }
  /** Runs what a database does when a page is created or its values change, one event after another. */
  let automating = false, automations = Promise.resolve();
  function automate(id: string, changed?: string[]) {
    const row = pages().find(p => p.id === id), base = pages().find(p => p.id === row?.parent);
    // What an automation writes starts no other, and neither does taking a change back.
    if (automating || replaying || !base || row!.template || !FotionMark.automationsFor(base.database, changed).length) return;
    const quietly = (run: () => void) => { automating = true; try { run(); } finally { automating = false; } };
    automations = automations.then(async () => {
      const { runAutomations } = await loadAutomations();
      const problem = await runAutomations({
        pageId: () => id, pages: visible, open: () => undefined, update: (page, patch) => quietly(() => update(patch, page)),
        createRow: (parent, values, extra) => createSubpage('', { parent, ...(values ? { values } : {}), ...extra }, true),
      }, base.id, changed);
      if (problem) toast(`⚠ ${problem}`);
    }).catch(e => setError((e as Error).message));
  }
  async function flush() {
    clearTimeout(timer);
    if (running) return running;
    running = (async () => {
      while (dirty.size) {
        const id = dirty.values().next().value!;
        const snapshot = pages().find(p => p.id === id);
        if (!snapshot) { dirty.delete(id); continue; }
        setStatus('saving');
        try {
          const saved = await api<Page>(`/api/pages/${encodeURIComponent(id)}`, 'PUT', snapshot);
          // Keep the draft recoverable until this exact edit has reached disk.
          if (pages().find(p => p.id === id) === snapshot) dirty.delete(id);
          setConflict('');
          setPages(list => list.map(p => p.id === id ? { ...p, version: saved.version, updated: saved.updated } : p));
          remember();
        } catch (e) {
          const changed = e instanceof Error && 'status' in e && e.status === 409;
          setConflict(changed ? id : '');
          remember(); setStatus('error');
          setError(changed ? `« ${snapshot.title || 'Sans titre'} » a changé sur le disque. Comparez les deux versions, ou enregistrez le brouillon dans une nouvelle page.` : (e as Error).message); return false;
        }
      }
      setStatus('saved'); setError(''); return true;
    })();
    try { return await running; } finally { running = undefined; }
  }
  async function keepBoth() {
    const id = conflict(), draft = pages().find(p => p.id === id);
    if (!draft || busy() || running || !dirty.has(id)) return;
    setBusy(true);
    try {
      const original = (await api<Page[]>('/api/pages')).find(page => page.id === id);
      const copy = await api<Page>('/api/pages', 'POST', {
        ...draft, title: `${draft.title.slice(0, 288)} (brouillon)`, parent: null, trashed: false, template: false,
      });
      setPages(list => [...list.filter(p => p.id !== copy.id), copy]);
      if (running || pages().find(p => p.id === id) !== draft) {
        toast('Copie créée. Les modifications plus récentes restent sur la page.');
        return;
      }
      dirty.delete(id);
      setPages(list => list.flatMap(p => p.id !== id ? [p] : original ? [original] : []));
      if (activeId() === id || peekId() === id) setEditorEpoch(n => n + 1);
      setConflict(''); remember();
      await navigate(copy.id);
      toast('Brouillon enregistré dans une nouvelle page.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  /** The version chosen from the draft and the file; the file's own goes to the history, as with any save. */
  function resolveConflict(compared: Page, merged: Page) {
    setModal(null);
    if (pages().find(p => p.id === merged.id) !== compared) { toast('La page a encore changé ici : comparez de nouveau.'); return; }
    setPages(list => list.map(p => p.id === merged.id ? merged : p));
    dirty.add(merged.id); setConflict(''); setError(''); remember();
    if (activeId() === merged.id || peekId() === merged.id) setEditorEpoch(n => n + 1);
    void flush().then(saved => { if (saved) toast('Versions réunies et enregistrées'); });
  }
  async function navigate(id: string, record = true, fromTrash = false) {
    const target = pages().find(page => page.id === id);
    // A link to a page in the trash offers to bring it back (Notion), then opens it; the trash itself previews it.
    if (target?.trashed && !fromTrash) { toast('Cette page est dans la corbeille.', { label: 'Restaurer', run: () => { setTrashed(id, false); void navigate(id, record); } }); return; }
    if (!target) { toast('Cette page est introuvable dans le coffre.'); return; }
    // Opening a page always leaves Home, even the page that was open behind it.
    setHome(false);
    if (id === activeId()) { setModal(null); return; }
    if (!(await flush())) return;
    // Where the caret was in the page left, for « Précédent / Suivant » (FN-017).
    const leaving = editor(); if (leaving && activeId()) { const { from, to } = leaving.state.selection; carets.set(activeId(), { from, to }); }
    setActiveId(id); setPeekId(''); setBacklinksOpen(false); setMenu(null); setModal(null);
    localStorage.setItem('fotion-active', id); showPageUrl(id);
    if (record) {
      const next = [...history().slice(0, historyIndex() + 1), id];
      setHistory(next); setHistoryIndex(next.length - 1);
    }
    if (window.innerWidth < 760) setSidebar(false);
  }
  /** A search result opens where its words are (Notion): the first occurrence is selected and brought to the middle. */
  async function openFromSearch(id: string, query: string) {
    await navigate(id);
    if (!query.trim() || activeId() !== id) return;
    // After the scroll position restored by the page's opening (two frames).
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      const current = editor(), range = current && findInDoc(current.state.doc, query.trim())[0];
      if (!current || !range) return;
      current.chain().focus().setTextSelection(range).run();
      const at = current.view.domAtPos(range.from).node;
      (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: 'center' });
    })));
  }
  const carets = new Map<string, { from: number; to: number }>();
  async function back(direction: number) {
    const index = historyIndex() + direction;
    if (index < 0 || index >= history().length) return;
    const id = history()[index];
    await navigate(id, false);
    if (activeId() !== id) return;
    setHistoryIndex(index);
    // Back on a page, the caret is where it was left, after the reading position is set back (two frames), without scrolling.
    const caret = carets.get(id);
    if (caret) requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      const current = editor(); if (!current || activeId() !== id) return;
      const size = current.state.doc.content.size;
      if (caret.to <= size) current.chain().setTextSelection(caret).focus(undefined, { scrollIntoView: false }).run();
    })));
  }
  async function create(parent: string | null = null, duplicate = false, sourceId = activeId()) {
    if (busy() || !(await flush())) return;
    setBusy(true);
    try {
      const source = duplicate ? pages().find(p => p.id === sourceId) : undefined;
      const page = await api<Page>('/api/pages', 'POST', source ? { ...source, title: `${source.title} (copie)`, favorite: false } : { ...blank, parent, order: Math.max(0, ...visible().filter(p => p.parent === parent).map(p => p.order ?? 0)) + 1024 });
      const created = [page], relinked = new Map<string, Partial<PageEdit>>();
      // A duplicate takes its sub-pages along, at every depth (database rows included), each under its parent's copy.
      if (source) {
        const copies = new Map([[source.id, page.id]]);
        for (const id of descendantIds(pages(), source.id)) {
          const child = pages().find(p => p.id === id);
          if (!child || child.trashed || !copies.has(child.parent ?? '')) continue;
          const copy = await api<Page>('/api/pages', 'POST', { ...child, parent: copies.get(child.parent!)!, favorite: false });
          copies.set(child.id, copy.id); created.push(copy);
        }
        // Links inside the copies (mentions, link blocks, database views, row order, relations) point to the copies.
        // Page ids are unique strings (UUIDs), so replacing them everywhere cannot touch anything else.
        const remap = <T,>(value: T): T => { let text = JSON.stringify(value); for (const [from, to] of copies) text = text.split(from).join(to); return JSON.parse(text) as T; };
        for (const copy of created) {
          const fields: Partial<PageEdit> = { content: copy.content, values: copy.values, ...(copy.database ? { database: copy.database } : {}) };
          const fixed = remap(fields);
          if (JSON.stringify(fixed) !== JSON.stringify(fields)) relinked.set(copy.id, fixed);
        }
      }
      setPages(list => [...list, ...created]);
      // Saved like any edit, once the copies are in the list.
      for (const [id, fields] of relinked) update(fields, id);
      if (parent) setExpanded(s => new Set([...s, parent]));
      await navigate(page.id);
      requestAnimationFrame(() => { titleInput?.focus(); titleInput?.select(); });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  /** Creates a sub-page of the current page without leaving it (Notion's « Nouvelle sous-page » in the @-menu). */
  async function createSubpage(title: string, extra: Partial<PageEdit> = {}, automated = false) {
    const parent = extra.parent ?? activeId();
    try {
      const page = await api<Page>('/api/pages', 'POST', { ...blank, title, ...extra, parent, order: Math.max(0, ...visible().filter(p => p.parent === parent).map(p => p.order ?? 0)) + 1024 });
      setPages(list => [...list, page]); setExpanded(s => new Set([...s, parent]));
      if (!automated) automate(page.id);
      return page;
    } catch (e) { setError((e as Error).message); return undefined; }
  }
  /** Appends a block's Markdown to another page and saves it (Notion's « Déplacer vers » on a block). */
  async function moveBlockTo(markdown: string, targetId: string) {
    const target = pages().find(p => p.id === targetId); if (!target) return false;
    update({ content: target.content.trimEnd() ? `${target.content.trimEnd()}\n\n${markdown}` : markdown }, targetId);
    if (!(await flush())) return false;
    toast(`Bloc déplacé vers « ${target.title || 'Sans titre'} »`);
    return true;
  }
  /**
   * Changes made to the files by another app (Obsidian…), read back when Fotion's window comes to the front (FN-309):
   * edited, new and removed pages follow the disk. A page with edits not yet saved here is left as it is (its save
   * then meets the disk's newer version and says so); the open page's editor is reloaded only if its file changed.
   */
  async function followDisk() {
    if (loading() || running || loadFailed()) return;
    let fetched: Page[];
    try { fetched = await api<Page[]>('/api/pages'); } catch { return; }
    if (running) return;
    const before = new Map(pages().map(page => [page.id, page]));
    const changed = fetched.length !== before.size || fetched.some(page => before.get(page.id)?.version !== page.version);
    if (!changed) return;
    const kept = pages().filter(page => dirty.has(page.id) && !fetched.some(other => other.id === page.id));
    setPages([...fetched.map(page => dirty.has(page.id) ? before.get(page.id) ?? page : page), ...kept]);
    // A file renamed outside (Obsidian): one page gone and one new with the same text. The page is followed under
    // its new name — still open if it was, its sub-pages (which name their parent by file) attached to it again.
    const gone = [...before.values()].filter(page => !fetched.some(other => other.id === page.id) && !dirty.has(page.id));
    const born = fetched.filter(page => !before.has(page.id));
    for (const old of gone) {
      const renamed = born.filter(page => page.content === old.content && (old.content.trim() || page.title === old.title));
      if (renamed.length !== 1) continue;
      const next = renamed[0].id;
      for (const child of pages().filter(page => page.parent === old.id)) update({ parent: next }, child.id);
      if (activeId() === old.id) { setActiveId(next); localStorage.setItem('fotion-active', next); showPageUrl(next); setHistory(list => list.map(id => id === old.id ? next : id)); }
      const recentIds = recent().map(id => id === old.id ? next : id); setRecent(recentIds);
      try { localStorage.setItem('fotion-recent', JSON.stringify(recentIds)); } catch { /* not kept this time */ }
    }
    const id = activeId(), was = before.get(id) ?? gone.find(page => page.id === id), now = fetched.find(page => page.id === id);
    if (id && !dirty.has(id) && was && now && was.content !== now.content) setEditorEpoch(n => n + 1);
    if (id && !now && !dirty.has(id)) { const next = visible()[0]; if (next) await navigate(next.id, false); else setActiveId(''); toast('La page ouverte a été supprimée ou renommée sur le disque.'); }
  }
  async function load() {
    setLoading(true); setLoadFailed('');
    try {
      const fetched = await api<Page[]>('/api/pages');
      let recovered: Page[] = [];
      try { recovered = JSON.parse(localStorage.getItem(recoveryKey) || '[]'); } catch { /* A malformed recovery must not prevent opening disk files. */ }
      if (!Array.isArray(recovered)) recovered = [];
      const restored = [...fetched];
      for (const draft of recovered) {
        if (typeof draft?.id !== 'string' || !draft.id.endsWith('.md') || typeof draft.title !== 'string' ||
            typeof draft.content !== 'string' || typeof draft.version !== 'string' || dirty.has(draft.id)) continue;
        const index = restored.findIndex(page => page.id === draft.id);
        // Keep drafts of removed files available for export or saving as a copy.
        if (index < 0) restored.push({ ...blank, ...draft });
        else restored[index] = { ...restored[index], ...draft };
        dirty.add(draft.id);
      }
      setActiveId('');
      setPages(restored);
      const linked = pageFromUrl();
      const preferred = linked || localStorage.getItem('fotion-active') || 'bienvenue.md';
      const first = restored.find(p => p.id === preferred && !p.trashed) || restored.find(p => !p.trashed);
      if (linked && first?.id !== linked) toast('La page de ce lien est introuvable ou dans la corbeille.');
      if (first) { setActiveId(first.id); setHistory([first.id]); setHistoryIndex(0); showPageUrl(first.id); }
      if (dirty.size) { setStatus('pending'); toast('Un brouillon non enregistré a été récupéré.'); void flush(); }
    } catch (e) { setLoadFailed((e as Error).message || 'Erreur inconnue'); }
    finally { setLoading(false); }
  }
  createEffect(() => { document.title = `${active()?.title || 'Sans titre'} — Fotion`; });
  async function openVersions() {
    setMenu(null);
    if (!(await flush())) return;
    setModal('versions');
  }
  async function restoreVersion(snapshotVersion: string) {
    if (restoringHistory()) return;
    setRestoringHistory(true);
    const id = activeId();
    try {
      if (!(await flush())) throw new Error('Enregistrez ou exportez le brouillon actuel avant de restaurer.');
      const current = pages().find(page => page.id === id);
      if (!current) throw new Error('Page introuvable.');
      const saved = await api<Page>(`/api/pages/${encodeURIComponent(id)}/restore`, 'POST', { snapshotVersion, version: current.version });
      setPages(list => list.map(page => page.id === id ? saved : page));
      setEditorEpoch(n => n + 1); setModal(null); setStatus('saved'); setError('');
      toast('Version restaurée. La version remplacée reste dans l’historique.');
    } finally { setRestoringHistory(false); }
  }
  /**
   * The page's own file, as stored: its whole front matter (cover, properties, database, order…) with its text (FN-287).
   * Unsaved edits are saved first; if that fails (the « Exporter ma copie » of a save error), the copy is built here.
   */
  async function exportPage(p = active()) {
    if (!p) return;
    const saved = await flush();
    const text = saved ? await fetch(`/api/pages/${encodeURIComponent(p.id)}/source`).then(response => response.ok ? response.text() : undefined).catch(() => undefined) : undefined;
    exportText(p, text ?? `---\ntitle: ${JSON.stringify(p.title)}\nicon: ${JSON.stringify(p.icon)}\n---\n\n${p.content}`);
  }
  function exportText(p: Page, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${p.title.replace(/[/\\:*?"<>|]/g, '-') || 'Sans titre'}.md`; a.click(); URL.revokeObjectURL(url);
    setMenu(null); toast('Page exportée en Markdown');
  }
  /** The page as Markdown any tool reads (GitHub, a Markdown editor): Fotion's blocks as links or their content (FM-095). */
  function exportStandard() {
    const p = active(); if (!p) return;
    const text = `# ${p.icon ? `${p.icon} ` : ''}${p.title || 'Sans titre'}\n\n${FotionMark.standardMarkdown(p.content, id => pages().find(page => page.id === id)?.title)}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = `${p.title.replace(/[/\\:*?"<>|]/g, '-') || 'Sans titre'}.md`; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMenu(null); toast('Page exportée en Markdown standard');
  }
  /** The page as it is shown, as one HTML file or through the print window, which saves it as a PDF (FN-290). */
  async function exportShown(pdf: boolean) {
    const page = active(); if (!page) return;
    setMenu(null);
    try {
      const html = await pageToHtml([...mainScroll.querySelectorAll<HTMLElement>(':scope > .page-cover, :scope > .document')], page.title || 'Sans titre');
      if (pdf) return await printHtml(html);
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = `${page.title.replace(/[/\\:*?"<>|]/g, '-') || 'Sans titre'}.html`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Page exportée en HTML');
    } catch (e) { setError((e as Error).message); }
  }
  /** The page, its sub-pages and the files they show, as a ZIP laid out like a Notion export (FN-288). */
  async function exportArchive(whole = false) {
    const page = active(); if (!page && !whole) return;
    setMenu(null);
    if (!(await flush())) return;
    try {
      // The whole workspace: every top-level page that is not in the trash.
      const roots = whole ? pages().filter(p => !p.parent && !p.trashed).sort(byOrder).map(p => p.id) : page!.id;
      const { files, attachments } = exportTree(pages(), roots), encoder = new TextEncoder();
      const entries = files.map(file => ({ path: file.path, bytes: encoder.encode(file.text) }));
      for (const path of attachments) {
        const response = await fetch(`/${path}`);
        if (response.ok) entries.push({ path, bytes: new Uint8Array(await response.arrayBuffer()) });
      }
      const archive = writeZip(entries);
      const url = URL.createObjectURL(new Blob([archive as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      const link = document.createElement('a'); link.href = url; link.download = whole ? 'Espace Fotion.zip' : `${page!.title.replace(/[/\\:*?"<>|]/g, '-') || 'Sans titre'}.zip`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast(`${files.length} page${files.length > 1 ? 's' : ''} exportée${files.length > 1 ? 's' : ''}`);
    } catch (e) { setError((e as Error).message); }
  }
  let coverInput!: HTMLInputElement;
  let folderInput!: HTMLInputElement;
  /** « Importer une image »: the file is copied into the vault's attachments, the cover points to it. */
  async function importCover(event: Event) {
    const input = event.target as HTMLInputElement, file = input.files?.[0]; input.value = '';
    if (!file) return;
    try { const saved = await upload(file); update({ cover: saved.path, coverPosition: 50 }); setMenu(null); } catch (e) { setError((e as Error).message); }
  }
  /** Imports one file: Markdown as a page, CSV as a full-page database. Returns the page to open. */
  async function importOne(file: File): Promise<Page> {
    // A Word file carries its images: its size says little about the text, which is all that is kept.
    if (/\.docx$/i.test(file.name)) {
      const page = await api<Page>('/api/import', 'POST', { name: file.name.replace(/\.docx$/i, '.md'), raw: await docxToMarkdown(file) });
      setPages(list => [...list, page]);
      return page;
    }
    // Measured in characters like a page (a million Japanese characters is 3 MB); bytes only to refuse at once a
    // file that cannot fit whatever its script.
    if (file.size > 9_000_000) throw new Error(`${file.name} : le fichier est trop volumineux (2 millions de caractères au plus).`);
    const raw = await file.text();
    if (raw.length > 2_100_000) throw new Error(`${file.name} : le fichier est trop volumineux (2 millions de caractères au plus).`);
    // A CSV file becomes a full-page database: one page per line, one property per column (types guessed).
    if (/\.csv$/i.test(file.name)) {
      const { database, rows } = FotionMark.databaseFromCsv(raw, FotionMark.newPropertyId);
      if (!rows.length) throw new Error(`${file.name} : ce fichier CSV ne contient aucune ligne.`);
      const base = await api<Page>('/api/pages', 'POST', { ...blank, title: file.name.replace(/\.csv$/i, ''), database, content: '::database-view' });
      const made: Page[] = [base];
      for (const row of rows) made.push(await api<Page>('/api/pages', 'POST', { ...blank, title: row.title, parent: base.id, values: row.values }));
      setPages(list => [...list, ...made]);
      return base;
    }
    // Plain text and HTML pages become Markdown first, through the editor (the same text a paste would give).
    if (/\.(txt|html?)$/i.test(file.name)) {
      const markdown = /\.txt$/i.test(file.name) ? textToMarkdown(raw) : htmlToMarkdown(raw);
      const page = await api<Page>('/api/import', 'POST', { name: file.name.replace(/\.(txt|html?)$/i, '.md'), raw: markdown });
      setPages(list => [...list, page]);
      return page;
    }
    // A Notion page repeats its title as a first `# Titre` line: the title is the page's, not part of its text.
    const title = file.name.replace(/\.(md|markdown)$/i, ''), heading = `# ${title}`;
    const body = raw.startsWith(`${heading}\n`) || raw === heading ? raw.slice(heading.length).replace(/^\n+/, '') : raw;
    const page = await api<Page>('/api/import', 'POST', { name: file.name, raw: body });
    setPages(list => [...list, page]);
    return page;
  }
  /**
   * A row page of a Notion database export: its text goes into the row of the same title (made from the CSV),
   * without the repeated `# Titre` and the `Colonne: valeur` lines Notion writes for the columns. False if no row matches.
   */
  async function mergeRowPage(database: Page, file: File) {
    const title = file.name.replace(/\.(md|markdown)$/i, ''), row = pages().find(p => p.parent === database.id && p.title === title && !p.content);
    if (!row) return false;
    const columns = new Set(FotionMark.readDatabase(database.database)?.properties.map(p => p.name) ?? []);
    const lines = (await file.text()).split('\n');
    if (lines[0] === `# ${title}`) lines.shift();
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && columns.has(lines[0].split(':')[0].trim()) && lines[0].includes(':')) lines.shift();
    update({ content: lines.join('\n').trim() }, row.id);
    return true;
  }
  /** « Importer » takes several files at once; a file that fails does not stop the others. */
  async function importFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const chosen = [...(input.files ?? [])]; input.value = '';
    if (!chosen.length) return;
    if (importing()) { toast('Un import est déjà en cours'); return; }
    setImporting({ done: 0, total: 0 });
    try { await importFiles(chosen); } catch (e) { setError((e as Error).message); } finally { setImporting(undefined); }
  }
  async function importFiles(chosen: File[]) {
    const failures: { name: string; reason: string }[] = [];
    const failed = (name: string, error: unknown) => failures.push({ name, reason: (error as Error).message.replace(`${name.split('/').pop()} : `, '').replace(/^./, first => first.toUpperCase()) });
    // A ZIP (a Notion export, possibly holding further ZIPs) is unpacked; its paths lose the ids Notion appends.
    const clean = (path: string) => path.split('/').map(withoutNotionId).join('/');
    const files: { file: File; path: string }[] = [];
    // One budget for the whole import: archives inside archives cannot each take the full limit (decompression bomb).
    let budget = 512 * 1024 * 1024;
    const unpack = async (archive: Blob, depth: number): Promise<void> => {
      const entries = await readZip(await archive.arrayBuffer(), { maxBytes: budget });
      budget -= entries.reduce((sum, entry) => sum + entry.bytes.length, 0);
      for (const entry of entries) {
        const name = entry.path.split('/').pop()!, blob = new File([entry.bytes as Uint8Array<ArrayBuffer>], withoutNotionId(name));
        if (/\.zip$/i.test(name) && depth < 2) await unpack(blob, depth + 1);
        else if (!name.startsWith('.')) files.push({ file: blob, path: clean(entry.path) });
      }
    };
    for (const file of chosen) {
      if (!/\.zip$/i.test(file.name)) { files.push({ file, path: file.webkitRelativePath || file.name }); continue; }
      try { await unpack(file, 0); } catch (e) { failed(file.name, e); }
    }
    const report = (read: number) => { if (failures.length) { setImportReport({ read, failures }); setModal('import'); } };
    if (!files.length) return report(0);
    // Paths inside the chosen folder (or bare names for loose files): pages, and the attachments they point to.
    const imported = new Map<string, Page>(), assets = new Map<string, string>();
    // Notion also writes `X_all.csv` beside `X.csv` (the same rows): one copy is enough.
    for (let i = files.length - 1; i >= 0; i--) if (/_all\.csv$/i.test(files[i].path) && files.some(other => other.path === files[i].path.replace(/_all\.csv$/i, '.csv'))) files.splice(i, 1);
    // CSV first: a Notion database comes as `X.csv` plus a folder `X/` holding one page per row, merged below.
    files.sort((x, y) => Number(!/\.csv$/i.test(x.file.name)) - Number(!/\.csv$/i.test(y.file.name)));
    let unread = 0;
    for (const [index, { file, path }] of files.entries()) {
      setImporting({ done: index, total: files.length });
      try {
        const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
        const database = /\.(md|markdown)$/i.test(file.name) && imported.get(`${dir}.csv`);
        if (database && await mergeRowPage(database, file)) continue;
        if (/\.(md|markdown|csv|txt|html?|docx)$/i.test(file.name)) imported.set(path, await importOne(file));
        // A file from a Fotion export already carries the vault's hash prefix: the vault adds it again from the content.
        else assets.set(path, (await upload(/^[0-9a-f]{12}-/.test(file.name) ? new File([file], file.name.slice(13), { type: file.type }) : file)).path);
      } catch (e) { failed(path, e); unread++; }
    }
    // Folders become pages holding their notes; a note named like its folder (`Notes.md` beside `Notes/`, as Notion
    // exports) is that page. The chosen folder itself is the top page. Loose files stay at the top level.
    const folders = new Map<string, string>();
    const folderPage = async (dir: string): Promise<string> => {
      const known = folders.get(dir) ?? [...imported].find(([path]) => path.replace(/\.(md|markdown|csv)$/i, '') === dir)?.[1].id;
      if (known) { folders.set(dir, known); return known; }
      const up = dir.includes('/') ? await folderPage(dir.slice(0, dir.lastIndexOf('/'))) : null;
      const made = await api<Page>('/api/pages', 'POST', { ...blank, title: dir.split('/').pop()!, parent: up });
      setPages(list => [...list, made]); folders.set(dir, made.id);
      return made.id;
    };
    for (const [path, page] of imported) {
      if (!path.includes('/')) continue;
      try { const parent = await folderPage(path.slice(0, path.lastIndexOf('/'))); if (parent !== page.id) update({ parent }, page.id); } catch (e) { failed(path, e); }
    }
    // Each relative link, read from its own file's folder, leads to the imported page or attachment it named.
    for (const [from, page] of imported) {
      const before = pages().find(p => p.id === page.id); if (!before) continue;
      // An archive names pages by their path from its top (or from the folder it was unpacked in): relations, views…
      const named = (id: string) => { try { const path = clean(decodeURIComponent(id)); return (imported.get(path) ?? imported.get(`${from.split('/')[0]}/${path}`))?.id; } catch { return undefined; } };
      const refs = mapPageRefs(before, pages().find(p => p.id === before.parent)?.database, named);
      const content = refs.content.replace(/\]\(([^)\n]+)\)/g, (whole, written: string) => {
        // A link may carry a title (`(b.md "Titre")`) and, written by hand, spaces.
        const resolved = resolveImportLink(from, written.replace(/\s+"[^"]*"$/, '').trim()), target = resolved && clean(resolved);
        const pageTarget = target && imported.get(target), asset = target && assets.get(target);
        return pageTarget ? `](${pageHref(pageTarget.id)})` : asset ? `](${asset})` : whole;
      });
      const patch = { ...refs, content };
      if (Object.entries(patch).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof Page]))) update(patch, page.id, true);
    }
    // A folder import opens its top page; loose files open the first one.
    const tops = [...folders.keys()].filter(dir => !dir.includes('/'));
    const first = tops.length === 1 ? { id: folders.get(tops[0])! } : imported.values().next().value;
    setImporting(undefined);
    if (first) { await navigate(first.id); toast(imported.size > 1 ? `${imported.size} fichiers importés` : 'Fichier importé'); }
    report(files.length - unread);
  }

  /** A page goes to the trash with its whole subtree, and comes back with it (Notion). */
  const setTrashed = (id: string, trashed: boolean) => {
    // A sub-page brought back alone while its parent stays in the trash goes to the top level, not under a thrown page.
    const parent = pages().find(p => p.id === id)?.parent;
    if (!trashed && parent && pages().find(p => p.id === parent)?.trashed) update({ parent: null }, id);
    for (const each of [id, ...descendantIds(pages(), id)]) if (pages().find(p => p.id === each)?.trashed !== trashed) update({ trashed }, each);
  };
  async function trash(id = activeId()) {
    if (!pages().some(p => p.id === id)) return;
    setTrashed(id, true);
    // Closed first: if the save fails, its error and « Réessayer » must not stay under the menu.
    setPageContext(undefined); setMenu(null);
    if (!(await flush())) return;
    const title = pages().find(p => p.id === id)?.title || 'Sans titre';
    const undo = { label: 'Annuler', run: () => { setTrashed(id, false); void flush(); } };
    if (id !== activeId()) { toast(`« ${title} » déplacée dans la corbeille`, undo); return; }
    const next = visible()[0];
    if (next) await navigate(next.id); else setActiveId('');
    toast(`« ${title} » déplacée dans la corbeille`, undo);
  }
  function openAppearance(kind: 'icon' | 'cover', element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    setMenuAnchor({ x: Math.max(8, Math.min(rect.left, window.innerWidth - 345)), y: Math.max(8, Math.min(rect.bottom + 5, window.innerHeight - 315)) });
    setMenu(menu() === kind ? null : kind);
  }
  async function copyLink(id = activeId()) {
    setMenu(null); setPageContext(undefined);
    try { await navigator.clipboard.writeText(pageUrl(id)); toast('Lien copié dans le presse-papiers'); }
    catch { toast('Impossible de copier le lien.'); }
  }
  function preference(name: string, value: string) { localStorage.setItem(`fotion-${name}`, value); }
  function applyTheme(value: string) { setTheme(value); preference('theme', value); document.documentElement.dataset.theme = value === 'system' ? (systemDark.matches ? 'dark' : 'light') : value; }
  function openSearch() { indexNow(); setModal('search'); }
  createEffect(() => {
    if (!modal()) return;
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('.modal input, .modal button')?.focus());
    onCleanup(() => { cancelAnimationFrame(frame); previous?.focus(); });
  });
  onMount(() => {
    applyTheme(theme()); void load();
    const followSystem = () => { if (theme() === 'system') applyTheme('system'); };
    systemDark.addEventListener('change', followSystem); onCleanup(() => systemDark.removeEventListener('change', followSystem));
    const keydown = (e: KeyboardEvent) => {
      if (restoringHistory()) { if (e.key === 'Escape' || e.metaKey || e.ctrlKey) e.preventDefault(); return; }
      if ((e.metaKey || e.ctrlKey) && ['k', 'p'].includes(e.key.toLowerCase())) { e.preventDefault(); openSearch(); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void flush(); }
      // Outside the text and any field, ⌘Z / ⌘⇧Z act on the page settings history.
      const field = (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z' && !field && !modal() && (e.shiftKey ? replaySettings(settingsFuture, settingsPast) : replaySettings(settingsPast, settingsFuture))) e.preventDefault();
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l' && activeId()) { e.preventDefault(); void copyLink(); }
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); setSidebar(!sidebar()); }
      if (e.key === 'Escape') { setModal(null); setMenu(null); setCrumbMenu(undefined); setPageContext(undefined); setDragPage(''); setPageDrop(undefined); }
    };
    const followUrl = () => { const id = pageFromUrl(); if (id && id !== activeId()) void navigate(id); };
    const unload = (e: BeforeUnloadEvent) => { if (dirty.size || running) { e.preventDefault(); e.returnValue = ''; } };
    const follow = () => { if (document.visibilityState === 'visible') void followDisk(); };
    // The server announces files changed on disk while Fotion stays in front.
    const events = typeof EventSource === 'undefined' ? undefined : new EventSource('/api/events');
    events?.addEventListener('message', event => {
      let changes: { id: string; version: string | null }[] = [];
      try { changes = JSON.parse(event.data); } catch { /* an unreadable announce: read the disk anyway */ void followDisk(); return; }
      // This tab's own saves come back with the version it already has.
      if (changes.some(change => pages().find(page => page.id === change.id)?.version !== (change.version ?? undefined))) void followDisk();
    });
    onCleanup(() => events?.close());
    window.addEventListener('focus', follow); document.addEventListener('visibilitychange', follow);
    // Preferences changed in another tab (unfolded pages, favourites order, recent pages, peek mode) apply here too.
    const preferences = (event: StorageEvent) => {
      if (!event.newValue) return;
      let value: unknown; try { value = JSON.parse(event.newValue); } catch { return; }
      if (event.key === 'fotion-expanded' && Array.isArray(value)) setExpanded(new Set(value as string[]));
      if (event.key === 'fotion-favorite-order' && Array.isArray(value)) setFavoriteOrder(value as string[]);
      if (event.key === 'fotion-recent' && Array.isArray(value)) setRecent(value as string[]);
      if (event.key === 'fotion-center-peek' && typeof value === 'boolean') setCenterPeek(value);
    };
    window.addEventListener('storage', preferences);
    onCleanup(() => window.removeEventListener('storage', preferences));
    onCleanup(() => { window.removeEventListener('focus', follow); document.removeEventListener('visibilitychange', follow); });
    window.addEventListener('keydown', keydown); window.addEventListener('beforeunload', unload); window.addEventListener('hashchange', followUrl);
    onCleanup(() => { clearTimeout(timer); clearTimeout(noticeTimer); window.removeEventListener('keydown', keydown); window.removeEventListener('beforeunload', unload); window.removeEventListener('hashchange', followUrl); });
  });
  type SectionKey = 'favorites' | 'private';
  const readSections = () => { try { return JSON.parse(localStorage.getItem('fotion-sidebar-sections') || '{}'); } catch { return {}; } };
  const savedSections = readSections();
  const [sectionOrder, setSectionOrder] = createSignal<SectionKey[]>(Array.isArray(savedSections.order) && savedSections.order.length === 2 ? savedSections.order : ['favorites', 'private']);
  const [sectionPrefs, setSectionPrefs] = createSignal<Record<SectionKey, SectionPrefs>>({ favorites: { ...defaultSectionPrefs, ...savedSections.favorites }, private: { ...defaultSectionPrefs, ...savedSections.private } });
  const persistSections = () => { try { localStorage.setItem('fotion-sidebar-sections', JSON.stringify({ order: sectionOrder(), ...sectionPrefs() })); } catch { /* Layout preferences are optional. */ } };
  const saveSectionPrefs = (key: SectionKey, prefs: SectionPrefs) => { setSectionPrefs(all => ({ ...all, [key]: prefs })); persistSections(); };
  const moveSection = (key: SectionKey, direction: -1 | 1) => { setSectionOrder(order => { const next = [...order], i = next.indexOf(key), j = i + direction; if (j < 0 || j >= next.length) return order; [next[i], next[j]] = [next[j], next[i]]; return next; }); persistSections(); };
  const toggleExpanded = (id: string) => setExpanded(s => { const next = new Set(s); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  async function movePage(id: string, target: string | null, placement: PagePlacement) {
    const plan = planPageMove(pages(), id, target, placement);
    setDragPage(''); setPageDrop(undefined); setPageContext(undefined);
    if (!plan.length) return;
    for (const item of plan) update({ parent: item.parent, order: item.order }, item.id);
    if (await flush()) {
      if (placement === 'inside' && target) setExpanded(s => new Set([...s, target]));
      setModal(null); toast('Page déplacée');
    }
  }
  function resizeSidebar(event: PointerEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const start = event.clientX, width = sidebarWidth();
    const move = (e: PointerEvent) => setSidebarWidth(Math.max(220, Math.min(420, width + e.clientX - start)));
    const end = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', end); handle.removeEventListener('pointercancel', end); preference('sidebar-width', String(sidebarWidth())); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', end); handle.addEventListener('pointercancel', end);
  }
  function openPageContext(id: string, element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    setPageContext({ id, x: Math.min(rect.right + 6, window.innerWidth - 260), y: Math.max(8, Math.min(rect.top, window.innerHeight - 275)) });
  }
  // Favourites have their own order, kept per browser like Notion's per-user favourites (never written to the files).
  const [favoriteOrder, setFavoriteOrder] = createSignal<string[]>(stored('fotion-favorite-order', []));
  const [favoriteDrag, setFavoriteDrag] = createSignal<{ id: string; over?: string; after?: boolean }>();
  const favorites = () => {
    const rank = (page: Page) => { const at = favoriteOrder().indexOf(page.id); return at < 0 ? Infinity : at; };
    return visible().filter(p => p.favorite).sort((a, b) => rank(a) - rank(b));
  };
  function dropFavorite() {
    const drag = favoriteDrag(); setFavoriteDrag(undefined);
    if (!drag?.over || drag.over === drag.id) return;
    const ids = favorites().map(p => p.id).filter(id => id !== drag.id);
    ids.splice(ids.indexOf(drag.over) + (drag.after ? 1 : 0), 0, drag.id);
    setFavoriteOrder(ids);
    try { localStorage.setItem('fotion-favorite-order', JSON.stringify(ids)); } catch { /* The order then lasts until reload. */ }
  }
  const [utilityDrop, setUtilityDrop] = createSignal<'' | 'favorites' | 'trash'>('');
  // A folded page hovered while dragging unfolds after a moment, to drop among its sub-pages (Notion).
  let unfold: { id: string; timer: ReturnType<typeof setTimeout> } | undefined;
  const holdToUnfold = (id: string | undefined) => {
    if (unfold?.id === id) return;
    if (unfold) clearTimeout(unfold.timer);
    unfold = id && !expanded().has(id) && pages().some(p => p.parent === id && !p.trashed) ? { id, timer: setTimeout(() => { setExpanded(s => new Set([...s, id])); unfold = undefined; }, 700) } : undefined;
  };
  function PageRow(props: { page: Page; depth?: number; favorite?: boolean; ancestors?: string[] }) {
    const depth = () => props.depth || 0;
    const ancestors = () => props.ancestors || [];
    return <>
      <div class="page-row" data-page-id={props.page.id} classList={{ selected: activeId() === props.page.id, 'page-drag-source': dragPage() === props.page.id, 'drop-before': pageDrop()?.id === props.page.id && pageDrop()?.placement === 'before', 'drop-after': pageDrop()?.id === props.page.id && pageDrop()?.placement === 'after', 'drop-inside': pageDrop()?.id === props.page.id && pageDrop()?.placement === 'inside', ...(props.favorite ? { 'drop-before': favoriteDrag()?.over === props.page.id && !favoriteDrag()?.after, 'drop-after': favoriteDrag()?.over === props.page.id && !!favoriteDrag()?.after, 'page-drag-source': favoriteDrag()?.id === props.page.id } : {}) }} style={{ 'padding-left': `${8 + depth() * 16}px` }}
        draggable={true}
        onDragStart={e => { if (props.favorite) { setFavoriteDrag({ id: props.page.id }); e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/x-fotion-favorite', props.page.id); return; } setDragPage(props.page.id); e.dataTransfer!.effectAllowed = 'move'; e.dataTransfer!.setData('text/x-fotion-page', props.page.id); }}
        onDragOver={e => { if (props.favorite && favoriteDrag()) { e.preventDefault(); const rect = e.currentTarget.getBoundingClientRect(); setFavoriteDrag({ ...favoriteDrag()!, over: props.page.id, after: e.clientY > rect.top + rect.height / 2 }); return; } if (!dragPage() || props.favorite) return; const rect = e.currentTarget.getBoundingClientRect(); const offset = e.clientY - rect.top; const placement = offset < 8 ? 'before' : offset > rect.height - 8 ? 'after' : 'inside'; if (!planPageMove(pages(), dragPage(), props.page.id, placement).length) { setPageDrop(undefined); return; } e.preventDefault(); e.dataTransfer!.dropEffect = 'move'; setPageDrop({ id: props.page.id, placement }); holdToUnfold(placement === 'inside' ? props.page.id : undefined); }}
        onDrop={e => { e.preventDefault(); e.stopPropagation(); if (props.favorite) { dropFavorite(); return; } const drop = pageDrop(); if (dragPage() && drop?.id === props.page.id) void movePage(dragPage(), drop.id, drop.placement); }}
        onDragEnd={() => { setDragPage(''); setPageDrop(undefined); setFavoriteDrag(undefined); holdToUnfold(undefined); }}
        onContextMenu={e => { e.preventDefault(); openPageContext(props.page.id, e.currentTarget); }}>
        <Show when={!props.favorite}><button class="tree-toggle" aria-expanded={expanded().has(props.page.id)} aria-label={`${expanded().has(props.page.id) ? 'Replier' : 'Déplier'} ${props.page.title || 'Sans titre'}`} onClick={() => toggleExpanded(props.page.id)}><ChevronRight size={12} classList={{ rotated: expanded().has(props.page.id) }}/></button></Show>
        <button class="page-link" onClick={() => void navigate(props.page.id)}><span class="page-emoji">{props.page.icon || <FileText size={16}/>}</span><span class="truncate">{props.page.title || 'Sans titre'}</span></button>
        <button class="row-more icon-button" aria-label={`Options de ${props.page.title || 'Sans titre'}`} onClick={e => openPageContext(props.page.id, e.currentTarget)}><MoreHorizontal size={16}/></button>
        <button class="row-add icon-button" aria-label={`Ajouter une sous-page à ${props.page.title || 'Sans titre'}`} onClick={() => void create(props.page.id)}><Plus size={14}/></button>
      </div>
      <Show when={!props.favorite && expanded().has(props.page.id) && !ancestors().includes(props.page.id)}>
        <For each={children(props.page.id)}>{child => <PageRow page={child} depth={depth() + 1} ancestors={[...ancestors(), props.page.id]}/>}</For>
        <Show when={!children(props.page.id).length}><div class="no-subpage" style={{ 'padding-left': `${40 + depth() * 16}px` }}>Aucune sous-page</div></Show>
      </Show>
    </>;
  }

  return <div class="app-shell">
    <input ref={importInput} type="file" multiple accept=".md,.markdown,text/markdown,.csv,text/csv,.zip,application/zip,.txt,text/plain,.html,.htm,text/html,.docx" hidden onChange={importFile}/>
    {/* A whole folder: its Markdown and CSV files, and the images and files they link to. */}
    <input ref={folderInput} type="file" {...{ webkitdirectory: '' }} hidden aria-label="Importer un dossier" onChange={importFile}/>
    <Show when={!sidebar() && !sidebarPeek()}><div class="sidebar-edge" aria-hidden="true" onMouseEnter={() => setSidebarPeek(true)}/></Show>
    <Show when={sidebar() || sidebarPeek()}>
      <Show when={sidebar()}><div class="mobile-sidebar-scrim" onClick={() => setSidebar(false)}/></Show>
      <aside class="sidebar" classList={{ 'sidebar-peek': !sidebar() }} onMouseLeave={() => setSidebarPeek(false)} aria-label="Navigation principale" style={{ width: `${sidebarWidth()}px`, "--sidebar-width": `${sidebarWidth()}px` }}>
        <div class="sidebar-resizer" role="separator" aria-label="Largeur de la barre latérale" aria-orientation="vertical" aria-valuemin={220} aria-valuemax={420} aria-valuenow={sidebarWidth()} tabIndex={0} onPointerDown={resizeSidebar} onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setSidebarWidth(w => Math.max(220, Math.min(420, w + (e.key === 'ArrowLeft' ? -10 : 10)))); preference('sidebar-width', String(sidebarWidth())); } }}/>
        <div class="workspace"><button class="workspace-title" onClick={() => setModal('settings')}><span class="avatar">S</span><span>Espace de Sohane</span><ChevronDown size={13}/></button><button class="icon-button collapse-sidebar" aria-label={sidebar() ? 'Fermer la barre latérale' : 'Épingler la barre latérale'} onClick={() => { setSidebar(!sidebar()); setSidebarPeek(false); }}><Show when={sidebar()} fallback={<ChevronsRight size={17}/>}><ChevronsLeft size={17}/></Show></button><button class="icon-button new-page-button" aria-label="Nouvelle page" title="Créer une page" onClick={() => void create()}><SquarePen size={17}/></button></div>
        <nav class="primary-nav">
          <button onClick={openSearch}><Search size={18}/><span>Rechercher</span><kbd>{modKey} P</kbd></button>
          <button classList={{ selected: home() }} onClick={() => { setHome(true); setPeekId(''); setMenu(null); }}><House size={18}/><span>Accueil</span></button>
          <button onClick={() => setModal('settings')}><Settings size={18}/><span>Paramètres</span></button>
        </nav>
        <div class="sidebar-scroll" ref={element => requestAnimationFrame(() => { element.scrollTop = stored('fotion-sidebar-scroll', 0); })} onScroll={event => { try { localStorage.setItem('fotion-sidebar-scroll', String(event.currentTarget.scrollTop)); } catch { /* not kept this time */ } }}>
          <For each={sectionOrder()}>{(key, index) => <Show when={key === 'private'} fallback={<Show when={visible().some(p => p.favorite)}>
            <SidebarSection title="Favoris" pages={favorites()} headerProps={{ classList: { 'drop-inside': utilityDrop() === 'favorites' }, onDragOver: e => { if (!dragPage()) return; e.preventDefault(); setPageDrop(undefined); setUtilityDrop('favorites'); }, onDragLeave: () => setUtilityDrop(''), onDrop: e => { e.preventDefault(); setUtilityDrop(''); const page = pages().find(p => p.id === dragPage()); if (!page) return; if (page.favorite) toast('Cette page est déjà dans les favoris'); else { update({ favorite: true }, page.id); toast(`« ${page.title || 'Sans titre'} » ajoutée aux favoris`); } } }} prefs={sectionPrefs().favorites} onPrefs={prefs => saveSectionPrefs('favorites', prefs)} row={page => <PageRow page={page} favorite/>} onOpen={id => void navigate(id)} canMoveUp={index() > 0} canMoveDown={index() < sectionOrder().length - 1} onMove={direction => moveSection(key, direction)}/>
          </Show>}>
            <SidebarSection title="Privé" pages={roots()} prefs={sectionPrefs().private} onPrefs={prefs => saveSectionPrefs('private', prefs)} row={page => <PageRow page={page}/>} onOpen={id => void navigate(id)} onCreate={() => void create()} canMoveUp={index() > 0} canMoveDown={index() < sectionOrder().length - 1} onMove={direction => moveSection(key, direction)}
              headerProps={{ classList: { 'drop-inside': pageDrop()?.placement === 'root' }, onDragOver: e => { if (!dragPage()) return; e.preventDefault(); setPageDrop({ id: null, placement: 'root' }); }, onDrop: e => { e.preventDefault(); if (dragPage()) void movePage(dragPage(), null, 'root'); } }}
              empty={<button class="add-page" disabled={busy()} onClick={() => void create()}><Plus size={17}/>Ajouter une page</button>}/>
          </Show>}</For>
          <div class="sidebar-divider"/>
          <button class="utility-link" onClick={() => importInput.click()}><Upload size={17}/>Importer</button>
          <button class="utility-link" onClick={() => folderInput.click()}><FolderOpen size={17}/>Importer un dossier</button>
          {/* A page dropped here goes to the trash, with « Annuler » in the notice (Notion). */}
          <button class="utility-link" classList={{ 'drop-inside': utilityDrop() === 'trash' }} onClick={openTrash} onDragOver={e => { if (!dragPage()) return; e.preventDefault(); setPageDrop(undefined); setUtilityDrop('trash'); }} onDragLeave={() => setUtilityDrop('')} onDrop={e => { e.preventDefault(); setUtilityDrop(''); const id = dragPage(); if (id) void trash(id); }}><Trash2 size={17}/>Corbeille</button>
        </div>
        <button class="vault-status" onClick={() => setModal('files')}><span class="local-dot"/><span>Enregistré sur cet ordinateur</span><ChevronRight size={13}/></button>
        <div class="sidebar-footer"><button onClick={() => setModal('files')}><FolderOpen size={15}/>Mes fichiers</button><button class="icon-button" aria-label="Aide et raccourcis" onClick={() => setModal('help')}><CircleHelp size={17}/></button></div>
      </aside>
    </Show>
    <main class="main-panel">
      <header class="topbar">
        <Show when={!sidebar()}><button class="icon-button" aria-label="Ouvrir la barre latérale" onMouseEnter={() => setSidebarPeek(true)} onClick={() => { setSidebar(true); setSidebarPeek(false); }}><PanelLeft size={19}/></button></Show>
        <div class="history-buttons"><button class="icon-button" aria-label="Page précédente" disabled={historyIndex() <= 0} onClick={() => void back(-1)}><ArrowLeft size={16}/></button><button class="icon-button" aria-label="Page suivante" disabled={historyIndex() >= history().length - 1} onClick={() => void back(1)}><ArrowRight size={16}/></button></div>
        <div class="breadcrumb"><Show when={!home()} fallback={<span class="breadcrumb-current"><House size={16}/><span class="truncate">Accueil</span></span>}>{(() => {
          // Deep pages (Notion): the first ancestor, « … » holding the middle ones, the last one.
          const crumb = (p: Page) => <><button onClick={() => void navigate(p.id)}>{p.icon || <FileText size={16}/>} <span>{p.title || 'Sans titre'}</span></button><span class="slash-divider">/</span></>;
          const all = breadcrumbs(), folded = all.length > 3;
          return <><For each={folded ? all.slice(0, 1) : all}>{crumb}</For>
            <Show when={folded}><button aria-label="Pages parentes masquées" aria-haspopup="menu" aria-expanded={!!crumbMenu()} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setCrumbMenu({ x: r.left, y: r.bottom + 4 }); }}>…</button><span class="slash-divider">/</span>
              <Show when={crumbMenu()}>{at => <><div class="dismiss-layer" onClick={() => setCrumbMenu(undefined)}/><div class="popover breadcrumb-menu" role="menu" aria-label="Pages parentes" style={{ left: `${at().x}px`, top: `${at().y}px` }}>
                <For each={all.slice(1, -1)}>{p => <button role="menuitem" onClick={() => { setCrumbMenu(undefined); void navigate(p.id); }}>{p.icon || <FileText size={16}/>}<span>{p.title || 'Sans titre'}</span></button>}</For>
              </div></>}</Show>
              {crumb(all[all.length - 1])}</Show></>;
        })()}<span class="breadcrumb-current">{active()?.icon || <FileText size={16}/>}<span class="truncate">{active() ? active()!.title || 'Sans titre' : 'Mon espace'}</span></span></Show></div>
        <span class="private-indicator"><LockKeyhole size={12}/>Privé</span>
        <Show when={locked()}><button class="locked-indicator" title="Déverrouiller la page" onClick={() => update({ locked: false })}><LockKeyhole size={13}/>Verrouillée</button></Show>
        <div class="topbar-actions"><button class="save-status" classList={{ 'save-error': status() === 'error' }} onClick={() => void flush()} title={`Enregistrer · ${modKey} S`}><Show when={status() === 'saved'} fallback={<span class="status-dot"/>}><CheckCheck size={13}/></Show><span>{status() === 'saved' ? 'Enregistré' : status() === 'saving' ? 'Enregistrement…' : status() === 'error' ? 'Non enregistré' : 'Modifications…'}</span></button>
          <button class="icon-button" aria-label="Historique de la page" title="Historique de la page" disabled={!active()} onClick={() => void openVersions()}><Clock size={19}/></button>
          <button class="icon-button" aria-label={active()?.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} disabled={!active()} onClick={() => update({ favorite: !active()?.favorite })}><Star size={19} classList={{ starred: active()?.favorite }}/></button>
          <button class="icon-button" aria-label="Options de la page" disabled={!active()} onClick={() => setMenu(menu() === 'more' ? null : 'more')}><MoreHorizontal size={22}/></button>
        </div>
      </header>
      <Show when={error()}><div class="error-banner" role="alert"><span>{error()}</span><Show when={conflict()}><button onClick={() => setModal('conflict')}>Comparer</button><button disabled={busy()} onClick={keepBoth}>Conserver les deux versions</button></Show><button onClick={() => exportPage(pages().find(page => page.id === conflict()))}>Exporter ma copie</button><button onClick={() => void flush()}>Réessayer</button></div></Show>
      <div class="main-scroll" ref={mainScroll} onScroll={event => { if (menu() === 'icon' || menu() === 'cover') setMenu(null); keepReading(activeId(), event.currentTarget.scrollTop); }}>
        <Show when={!home()} fallback={<Home pages={visible()} recent={recent()} onOpen={id => void navigate(id)} onCreate={() => void create()} onSearch={openSearch} onImport={() => importInput.click()}/>}>
        <Show when={!loading()} fallback={<div class="loading">Ouverture de votre espace…</div>}>
          <Show when={active()?.trashed}><div class="trash-banner" role="region" aria-label="Page dans la corbeille"><span>Cette page est dans la corbeille.</span>
            <button onClick={async () => { setTrashed(activeId(), false); if (await flush()) toast('Page restaurée'); }}>Restaurer la page</button>
            <button onClick={() => { setTrashQuery(''); setModal('trash'); setConfirmDelete(activeId()); }}>Supprimer définitivement</button>
          </div></Show>
          <Show when={!loadFailed()} fallback={<div class="empty-workspace" role="alert"><span>⚠️</span><h1>Impossible d’ouvrir votre espace.</h1><p>Les pages n’ont pas pu être lues ({loadFailed()}). Rien n’a été modifié sur le disque.</p><button class="primary-button" onClick={() => void load()}>Réessayer</button></div>}>
          <Show when={active()} fallback={<div class="empty-workspace"><span>📝</span><h1>Une page blanche, mille possibilités.</h1><p>Créez votre première page pour commencer.</p><button class="primary-button" onClick={() => void create()}>Créer une page</button></div>}>
            <Show when={active()?.cover}><div class={`page-cover ${coverImage(active()!.cover) ? 'cover-image' : `cover-${active()?.cover}`}`}><Show when={active()?.cover === 'landscape'}><img src="/landscape.svg" alt="Paysage illustré de montagnes et de forêts"/></Show><Show when={coverImage(active()!.cover)}>{image => <img src={image()} alt="" referrerPolicy="no-referrer" draggable={false} classList={{ 'cover-moving': framing() }} style={{ 'object-position': `50% ${active()!.coverPosition ?? 50}%` }} onPointerDown={dragCover}/>}</Show><Show when={coverImage(active()!.cover) && !locked()}><div class="cover-frame"><Show when={framing()}><input type="range" min="0" max="100" aria-label="Position verticale de la couverture" value={active()!.coverPosition ?? 50} onInput={e => update({ coverPosition: Number(e.currentTarget.value) })}/></Show><button onClick={() => setFraming(!framing())}>{framing() ? 'Terminé' : 'Repositionner'}</button></div></Show><button class="cover-change" onClick={e => openAppearance('cover', e.currentTarget)}>Changer la couverture</button></div></Show>
            <article class="document" classList={{ 'with-cover': !!active()?.cover, 'full-width': wide(), 'small-text': small(), 'serif-font': font() === 'serif', 'mono-font': font() === 'mono' }}>
              <Show when={active()?.icon}><div class="page-icon-wrap"><button class="page-icon" aria-label="Changer l’icône de la page" disabled={readOnly()} onClick={e => openAppearance('icon', e.currentTarget)}>{active()?.icon}</button></div></Show>
              <Show when={!readOnly()}><div class="page-customize"><button onClick={e => openAppearance('icon', e.currentTarget)}><Smile size={14}/>{active()?.icon ? 'Changer l’icône' : 'Ajouter une icône'}</button><button onClick={e => openAppearance('cover', e.currentTarget)}><ImagePlus size={14}/>{active()?.cover ? 'Changer la couverture' : 'Ajouter une couverture'}</button></div></Show>
              <PageTitle inputRef={element => { titleInput = element; }} readOnly={readOnly()} value={active()?.title || ''} font={font()} onChange={title => update({ title })} onEnter={() => startText(editor())}/>
              <Show when={active()}>{page => <PageProperties page={page()} pages={visible()} onUpdate={(id, patch, quiet) => update(patch, id, quiet)} onCreateRow={(database, values, extra) => createSubpage('', { parent: database, ...(values ? { values } : {}), ...extra })} onOpen={id => void navigate(id)} readOnly={readOnly()}/>}</Show>
              <Show when={incoming().length && backlinksMode() !== 'off'}><div class="backlinks"><Show when={backlinksMode() === 'popover'}><button class="backlinks-toggle" aria-expanded={backlinksOpen()} onClick={() => setBacklinksOpen(!backlinksOpen())}><ArrowDownLeft size={14}/>{incoming().length} lien{incoming().length > 1 ? 's' : ''} entrant{incoming().length > 1 ? 's' : ''}</button></Show><Show when={backlinksMode() === 'expanded' || backlinksOpen()}><div class="backlinks-list" classList={{ "kit-menu": backlinksMode() === 'popover', "backlinks-popover": backlinksMode() === 'popover' }} role="list" aria-label="Lié à cette page"><div class="backlinks-label">Lié à cette page</div><For each={incoming()}>{page => <button role="listitem" onClick={() => void navigate(page.id)}><ArrowDownLeft size={14} class="backlink-arrow"/><span>{page.icon || '📄'}</span><span class="backlink-title">{page.title || 'Sans titre'}</span><Show when={parentPath(page)}><span class="backlink-parent">{parentPath(page)}</span></Show></button>}</For></div></Show></div></Show>
              <Show when={editorKey().id ? editorKey() : undefined} keyed>{key => <DocumentEditor content={pages().find(p => p.id === key.id)?.content || ''} onChange={content => update({ content }, key.id)} onReady={setEditor} onCreatePage={() => void create(key.id)} onCreateSubpage={createSubpage} onUpdatePage={(id, patch, quiet) => update(patch, id, quiet)} onMoveBlock={moveBlockTo} onError={setError} pageId={key.id} pages={visible()} onOpenPage={id => void navigate(id)} onPeekPage={setPeekId} editable={!readOnly()}/>}</Show>
              <Show when={children(activeId()).length || activeId() === 'bienvenue.md'}><div class="child-pages"><For each={activeId() === 'bienvenue.md' ? visible().filter(p => ['projets.md', 'notes.md', 'lectures.md'].includes(p.id)) : children(activeId())}>{page => <button onClick={() => void navigate(page.id)}><span>{page.icon}</span><span class="child-page-title">{page.title}</span><ArrowUpRight size={15}/></button>}</For></div></Show>
              <Show when={!active()?.trashed}><button class="new-subpage" onClick={() => void create(activeId())}><Plus size={15}/>Ajouter une sous-page</button></Show>

            </article>
          </Show>
          </Show>
        </Show>
        </Show>
      </div>
      <Show when={peek() && centerPeek()}><div class="peek-backdrop" onClick={() => setPeekId('')}/></Show>
      <Show when={peek() ? peekId() : undefined} keyed>{id => <aside class="peek" classList={{ 'peek-center': centerPeek() }} aria-label="Aperçu de la page" onKeyDown={event => { if (event.key === 'Escape' && !document.querySelector('.database-menu, .slash-menu, .kit-menu')) setPeekId(''); }}>
        <div class="peek-bar">
          <button class="icon-button" aria-label="Fermer l’aperçu" title="Fermer l’aperçu" onClick={() => setPeekId('')}><ChevronsRight size={18}/></button>
          <button class="icon-button" aria-label="Ouvrir en pleine page" title="Ouvrir en pleine page" onClick={() => { setPeekId(''); void navigate(id); }}><Maximize2 size={15}/></button>
          <button class="icon-button" aria-label={centerPeek() ? 'Aperçu latéral' : 'Aperçu centré'} title={centerPeek() ? 'Aperçu latéral' : 'Aperçu centré'} aria-pressed={centerPeek()} onClick={toggleCenterPeek}>{centerPeek() ? <PanelRight size={16}/> : <AppWindow size={16}/>}</button>
        </div>
        <article class="document peek-document">
          <PageTitle inputRef={() => undefined} readOnly={!!peek()?.locked} value={peek()?.title || ''} font={peek()?.font || 'default'} onChange={title => update({ title }, id)} onEnter={() => startText(peekEditor)}/>
          <PageProperties page={peek()!} pages={visible()} onUpdate={(id, patch, quiet) => update(patch, id, quiet)} onCreateRow={(database, values, extra) => createSubpage('', { parent: database, ...(values ? { values } : {}), ...extra })} onOpen={setPeekId} readOnly={!!peek()?.locked}/>
          <DocumentEditor content={peek()?.content || ''} onChange={content => update({ content }, id)} onReady={editor => { peekEditor = editor; }} onCreatePage={() => void create(id)} onCreateSubpage={(title, extra) => createSubpage(title, { parent: id, ...extra })} onUpdatePage={(id, patch, quiet) => update(patch, id, quiet)} onMoveBlock={moveBlockTo} onError={setError} pageId={id} pages={visible()} onOpenPage={id => { setPeekId(''); void navigate(id); }} onPeekPage={setPeekId} editable={!peek()?.locked}/>
        </article>
      </aside>}</Show>
      <button class="help-button" aria-label="Afficher l’aide" onClick={() => setModal('help')}>?</button>
    </main>
    <Show when={menu()}><div class="dismiss-layer" onClick={() => setMenu(null)}/></Show>
    <Show when={menu() === 'more'}><Menu label="Options de la page" class="page-menu">
      <MenuLabel>Style</MenuLabel>
      <div class="font-picker"><For each={[['default', 'Ag', 'Par défaut'], ['serif', 'Ag', 'Serif'], ['mono', 'Ag', 'Mono']]}>{item => <button classList={{ chosen: font() === item[0] }} onClick={() => { update({ font: item[0] as 'default' | 'serif' | 'mono' }); }}><strong class={`font-${item[0]}`}>{item[1]}</strong><small>{item[2]}</small></button>}</For></div>
      <Switch checked={small()} onChange={smallText => update({ smallText })}>Petit texte</Switch>
      <Switch checked={wide()} onChange={fullWidth => update({ fullWidth })}>Pleine largeur</Switch>
      <MenuDivider/>
      <MenuItem icon={<SlidersHorizontal size={16}/>} onClick={() => setMenu('customize')}>Personnaliser la page</MenuItem>
      <Switch checked={locked()} onChange={locked => update({ locked })}>Verrouiller la page</Switch>
      <MenuDivider/>
      <MenuItem icon={<Star size={16}/>} onClick={() => { update({ favorite: !active()?.favorite }); setMenu(null); }}>{active()?.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}</MenuItem>
      <MenuItem icon={<Link size={16}/>} shortcut={`${modKey}+L`} onClick={() => void copyLink()}>Copier le lien</MenuItem>
      <MenuItem icon={<Copy size={16}/>} onClick={() => void create(null, true)}>Dupliquer</MenuItem>
      <MenuItem icon={<CornerUpRight size={16}/>} onClick={() => { setMovingPage(activeId()); setQuery(''); setModal('move'); setMenu(null); }}>Déplacer vers</MenuItem>
      <MenuDivider/>
      <MenuItem icon={<Undo2 size={16}/>} shortcut={`${modKey}+Z`} onClick={() => { editor()?.commands.undo(); setMenu(null); }}>Annuler</MenuItem>
      <MenuItem icon={<Clock size={16}/>} onClick={() => void openVersions()}>Historique de la page</MenuItem>
      <MenuItem icon={<RefreshCw size={16}/>} onClick={() => { setMenu(null); openTrash(); }}>Afficher les pages supprimées</MenuItem>
      <MenuItem icon={<Trash2 size={16}/>} onClick={() => void trash()}>Supprimer</MenuItem>
      <MenuDivider/>
      <MenuItem icon={<Download size={16}/>} onClick={() => { setMenu(null); importInput.click(); }}>Importer</MenuItem>
      <MenuItem icon={<Upload size={16}/>} onClick={() => exportPage()}>Exporter</MenuItem>
      <MenuItem icon={<Upload size={16}/>} onClick={() => void exportArchive()}>Exporter avec les sous-pages (.zip)</MenuItem>
      <MenuItem icon={<Upload size={16}/>} onClick={exportStandard}>Exporter en Markdown standard</MenuItem>
      <MenuItem icon={<Upload size={16}/>} onClick={() => void exportShown(true)}>Exporter en PDF…</MenuItem>
      <MenuItem icon={<Upload size={16}/>} onClick={() => void exportShown(false)}>Exporter en HTML</MenuItem>
      <MenuDivider/>
      <MenuFootnote>{(() => {
        // The page's counts, then the selection's when text is selected (Notion's word count).
        const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
        const state = editor()?.state, text = state ? state.doc.textBetween(0, state.doc.content.size, '\n', ' ') : '';
        const picked = state && !state.selection.empty ? state.doc.textBetween(state.selection.from, state.selection.to, '\n', ' ') : '';
        return <>Nombre de mots : {countWords(text)} · Caractères : {countCharacters(text)}<Show when={picked}><br/>Sélection : {plural(countWords(picked), 'mot')}, {plural(countCharacters(picked), 'caractère')}</Show></>;
      })()}<br/>Dernière modification : {active()?.updated ? new Date(active()!.updated).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}<br/>Enregistré dans un fichier .md</MenuFootnote>
    </Menu></Show>
    <Show when={menu() === 'customize'}><Menu label="Personnaliser la page" class="page-menu customize-menu">
      <div class="customize-heading">Vue de la page pour <span>{active()?.icon}</span> <strong>{active()?.title || 'Sans titre'}</strong></div>
      <MenuLabel>Sections</MenuLabel>
      <label class="kit-menu-item customize-row"><span class="kit-menu-icon"><ArrowDownLeft size={16}/></span><span class="kit-menu-label">Liens entrants</span>
        <select aria-label="Affichage des liens entrants" value={backlinksMode()} onChange={e => update({ backlinks: e.currentTarget.value as 'expanded' | 'popover' | 'off' })}><option value="expanded">Développés</option><option value="popover">Dans une fenêtre</option><option value="off">Masqués</option></select></label>
    </Menu></Show>
    <Show when={menu() === 'icon'}><EmojiPicker label="Icône de la page" style={{ position: 'fixed', left: `${menuAnchor().x}px`, top: `${menuAnchor().y}px` }} onPick={icon => { update({ icon }); setMenu(null); }} onRemove={active()?.icon ? () => { update({ icon: '' }); setMenu(null); } : undefined}/></Show>
    <Show when={menu() === 'cover'}><div class="cover-menu popover" style={{ left: `${menuAnchor().x}px`, top: `${menuAnchor().y}px`, right: 'auto' }}><div class="popover-heading">Couverture<button class="icon-button" aria-label="Fermer" onClick={() => setMenu(null)}><X size={15}/></button></div><div class="cover-grid"><For each={[['landscape', 'montagnes'], ['sand', 'sable'], ['sage', 'sauge'], ['blue', 'bleu'], ['rose', 'rose']]}>{([cover, name]) => <button class={`cover-swatch cover-${cover}`} aria-label={`Couverture : ${name}`} onClick={() => { update({ cover, coverPosition: 50 }); setMenu(null); }}>{cover === 'landscape' && <img src="/landscape.svg" alt="Montagnes"/>}</button>}</For></div><button onClick={() => coverInput.click()}>Importer une image</button><input ref={coverInput} type="file" accept="image/*" hidden onChange={importCover}/><input class="cover-link" placeholder="Coller un lien d’image https://…" aria-label="Lien de l’image de couverture" onKeyDown={e => { if (e.key !== 'Enter') return; const link = e.currentTarget.value.trim(); if (!coverImage(link)) { e.currentTarget.setAttribute('aria-invalid', 'true'); return; } update({ cover: link, coverPosition: 50 }); setMenu(null); }}/><button onClick={() => { update({ cover: '', coverPosition: 50 }); setMenu(null); }}>Supprimer la couverture</button></div></Show>
    <Show when={pageContext()}>{context => <><div class="dismiss-layer" onClick={() => setPageContext(undefined)}/><div class="page-context-menu popover" style={{ left: `${context().x}px`, top: `${context().y}px` }}>
      <button onClick={async () => { const id = context().id; setPageContext(undefined); await navigate(id); titleInput?.focus(); titleInput?.select(); }}><Pencil size={16}/>Renommer</button>
      <button onClick={() => { const page = pages().find(p => p.id === context().id); if (page) update({ favorite: !page.favorite }, page.id); setPageContext(undefined); }}><Star size={16}/>{pages().find(p => p.id === context().id)?.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}</button>
      <button onClick={() => { setMovingPage(context().id); setQuery(''); setModal('move'); setPageContext(undefined); }}><CornerUpRight size={16}/>Déplacer vers</button>
      <button onClick={() => void copyLink(context().id)}><Link size={16}/>Copier le lien</button>
      <button onClick={() => { const id = context().id; setPageContext(undefined); void create(null, true, id); }}><Copy size={16}/>Dupliquer</button>
      <div class="popover-divider"/><button class="danger" onClick={() => void trash(context().id)}><Trash2 size={16}/>Déplacer vers la corbeille</button>
    </div></>}</Show>
    <Show when={modal()}><div class="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !restoringHistory()) setModal(null); }}><section class="modal" classList={{ 'search-dialog': modal() === 'search', 'history-dialog': modal() === 'versions' || modal() === 'conflict', 'trash-dialog': modal() === 'trash' }} role="dialog" aria-modal="true" aria-label={modal() === 'search' ? 'Rechercher une page' : modal() === 'trash' ? 'Corbeille' : 'Espace Fotion'} onKeyDown={e => { if (e.key === 'Tab') { const elements = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, [tabindex="0"]')]; const first = elements[0], last = elements[elements.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } } }}>
      <Show when={modal() === 'search'} fallback={<button class="modal-close icon-button" aria-label="Fermer la fenêtre" disabled={restoringHistory()} onClick={() => setModal(null)}><X size={20}/></button>}>
        <SearchDialog pages={indexed()} index={pageIndex} workspace="Espace de Sohane" parentTitle={parentPath} recent={recent()} current={home() ? undefined : active()} onOpen={(id, query) => void openFromSearch(id, query)} onOpenInNewTab={openInNewTab} onClose={() => setModal(null)}/>
      </Show>
      <Show when={modal() === 'move'}><div class="modal-content"><h2>Déplacer vers</h2><p>Choisissez la page qui contiendra « {pages().find(p => p.id === movingPage())?.title || 'Sans titre'} ».</p><input class="move-search" aria-label="Rechercher une destination" placeholder="Rechercher une page…" value={query()} onInput={e => setQuery(e.currentTarget.value)}/><div class="move-destinations"><button onClick={() => void movePage(movingPage(), null, 'root')}><LockKeyhole size={16}/>Privé <span>À la racine de l’espace</span></button><For each={results().filter(p => planPageMove(pages(), movingPage(), p.id, 'inside').length)}>{page => <button onClick={() => void movePage(movingPage(), page.id, 'inside')}><span>{page.icon || '📄'}</span>{page.title || 'Sans titre'}</button>}</For></div></div></Show>
      <Show when={modal() === 'settings'}><div class="modal-content"><span class="modal-symbol">⚙️</span><h2>Votre espace</h2><p>Un peu plus à votre image.</p><div class="setting-row"><span><strong>Apparence</strong><small>Choisissez votre ambiance de travail.</small></span><select aria-label="Apparence" value={theme()} onChange={e => applyTheme(e.currentTarget.value)}><option value="system">Paramètre système</option><option value="light">Clair</option><option value="dark">Sombre</option></select></div><div class="setting-row"><span><strong>Premier jour de la semaine</strong><small>Calendriers et sélecteurs de date.</small></span><select aria-label="Premier jour de la semaine" value={(() => { try { return localStorage.getItem('fotion-week-start') ?? 'monday'; } catch { return 'monday'; } })()} onChange={e => { try { localStorage.setItem('fotion-week-start', e.currentTarget.value); } catch { /* not kept this time */ } }}><option value="monday">Lundi</option><option value="sunday">Dimanche</option></select></div><div class="setting-row"><span><strong>Stockage</strong><small>Documents Markdown sur cet ordinateur.</small></span><button class="secondary-button" onClick={() => setModal('files')}>Voir les fichiers</button></div><div class="setting-row"><span><strong>Exporter tout l’espace</strong><small>Toutes les pages et leurs fichiers, en une archive ZIP.</small></span><button class="secondary-button" onClick={() => { setModal(null); void exportArchive(true); }}>Exporter (.zip)</button></div><div class="settings-about"><span class="brand-mark">F</span><div><strong>Fotion</strong><small>Version 1.0.0 · Open source · MIT</small></div></div></div></Show>
      <Show when={modal() === 'files'}><div class="modal-content"><span class="modal-symbol">📂</span><h2>Des fichiers qui vous appartiennent.</h2><p>Chaque page est un document Markdown. Le titre, l’icône et les autres propriétés sont enregistrés dans son en-tête YAML.</p><div class="path-box"><FolderOpen size={18}/><code>Fotion / vault /</code><span>.md</span></div><p>Ouvrez ce dossier dans Obsidian ou votre éditeur préféré. Les anciennes versions sont conservées dans <code>vault/.history/</code>.</p><button class="secondary-button" onClick={async () => { if (await flush()) { await load(); toast('Fichiers actualisés'); } }}><RefreshCw size={15}/>Actualiser depuis le disque</button><button class="secondary-button" onClick={() => importInput.click()}><Upload size={15}/>Importer un fichier .md</button>
        <Show when={unusedFiles()}>{files => <div class="unused-files" role="region" aria-label="Fichiers inutilisés">
          <h3>Fichiers inutilisés</h3>
          <Show when={files().length} fallback={<p>Chaque fichier de <code>attachments/</code> est utilisé par une page.</p>}>
            <p>{files().length} fichier{files().length > 1 ? 's' : ''} de <code>attachments/</code> ({formatSize(files().reduce((sum, file) => sum + file.size, 0))}) {files().length > 1 ? 'ne sont utilisés' : 'n’est utilisé'} par aucune page, corbeille comprise. Ils restent sur le disque.</p>
            <ul><For each={files()}>{file => <li><a href={`/${file.path}`} target="_blank" rel="noopener">{file.path.slice('attachments/'.length).replace(/^[a-f0-9]{12}-/, '')}</a> <small>{formatSize(file.size)}</small></li>}</For></ul>
          </Show>
        </div>}</Show></div></Show>
      <Show when={modal() === 'conflict' && pages().find(p => p.id === conflict())} keyed>{draft => <ConflictResolver draft={draft} load={async () => (await api<Page[]>('/api/pages')).find(p => p.id === draft.id)} onResolve={merged => resolveConflict(draft, merged)}/>}</Show>
      <Show when={modal() === 'versions'}><VersionHistory pageId={activeId()} current={active()?.content ?? ''} restoring={restoringHistory()} onRestore={restoreVersion}/></Show>
      <Show when={modal() === 'trash'}><div class="trash-panel">
        <label class="kit-menu-search"><Search size={14}/><input aria-label="Rechercher dans la corbeille" placeholder="Rechercher des pages dans la corbeille" value={trashQuery()} onInput={e => setTrashQuery(e.currentTarget.value)}/></label>
        <div class="trash-list" role="list"><For each={trashed()}>{page => <div class="trash-row" role="listitem">
          <span class="trash-icon">{page.icon || <FileText size={16}/>}</span>
          <span class="trash-text"><button class="trash-open" aria-label={`Prévisualiser ${page.title || 'Sans titre'}`} onClick={() => void navigate(page.id, true, true)}><strong>{page.title || 'Sans titre'}</strong></button><Show when={parentPath(page)}><small>{parentPath(page)}</small></Show></span>
          <button class="icon-button" aria-label={`Restaurer ${page.title || 'Sans titre'}`} title="Restaurer" onClick={async () => { setTrashed(page.id, false); if (await flush()) toast('Page restaurée'); }}><Undo2 size={16}/></button>
          {/* Restored, then placed where one chooses (FN-295): the « Déplacer vers » list opens on it. */}
          <button class="icon-button" aria-label={`Restaurer ailleurs ${page.title || 'Sans titre'}`} title="Restaurer ailleurs…" onClick={async () => { setTrashed(page.id, false); if (!(await flush())) return; setMovingPage(page.id); setQuery(''); setModal('move'); }}><CornerUpRight size={16}/></button>
          <button class="icon-button" aria-label={`Supprimer définitivement ${page.title || 'Sans titre'}`} title="Supprimer définitivement" onClick={() => setConfirmDelete(page.id)}><Trash2 size={16}/></button>
        </div>}</For>
        <Show when={!trashed().length}><div class="empty-trash"><Trash2 size={28}/><p>{trashQuery() ? 'Aucune page correspondante dans la corbeille.' : 'La corbeille est vide.'}</p></div></Show></div>
        <Show when={confirmDelete()}>{id => <div class="trash-confirm" role="alertdialog" aria-label="Confirmer la suppression définitive"><p>Supprimer définitivement « {pages().find(p => p.id === id())?.title || 'Sans titre'} » ? Une copie reste dans l’historique du coffre.{(() => {
          const gone = new Set([id(), ...descendantIds(pages(), id())]), below = gone.size - 1;
          const linking = new Set([...gone].flatMap(each => pageIndex.backlinks(indexed(), each).filter(p => !gone.has(p.id)).map(p => p.id))).size;
          return `${below ? ` ${below} sous-page${below > 1 ? 's' : ''} ${below > 1 ? 'seront supprimées' : 'sera supprimée'} avec elle.` : ''}${linking ? ` ${linking} page${linking > 1 ? 's gardent' : ' garde'} un lien vers elle, qui affichera « Page introuvable ».` : ''}`;
        })()}</p><div><button class="kit-button kit-button-secondary" onClick={() => setConfirmDelete('')}>Annuler</button><button class="kit-button kit-button-danger" onClick={() => void removeForever(id())}>Oui, supprimer cette page</button></div></div>}</Show>
      </div></Show>
      <Show when={modal() === 'import'}><div class="modal-content"><h2>{importReport().failures.length > 1 ? `${importReport().failures.length} fichiers n’ont pas été importés` : 'Un fichier n’a pas été importé'}</h2><p>{importReport().read ? `${importReport().read > 1 ? `${importReport().read} autres fichiers l’ont été` : 'Un autre fichier l’a été'}. Corrigez puis importez de nouveau ${importReport().failures.length > 1 ? 'ceux-ci' : 'celui-ci'}.` : 'Rien n’a été ajouté à votre espace.'}</p><ul class="import-failures"><For each={importReport().failures}>{failure => <li><strong>{failure.name}</strong><small>{failure.reason}</small></li>}</For></ul></div></Show>
      <Show when={modal() === 'help'}><div class="modal-content"><span class="modal-symbol">👋</span><h2>Faites place à vos idées.</h2><p>Les gestes essentiels pour vous sentir chez vous.</p><div class="shortcut-groups"><For each={shortcutGroups}>{group => <section><h3>{group.title}</h3><For each={group.items}>{([label, keys]) => <div class="shortcut-row"><span>{label}</span><kbd>{keys}</kbd></div>}</For></section>}</For></div></div></Show>
    </section></div></Show>
    <Show when={importing()}>{progress => <div class="toast" role="status">Importation… {progress().total ? `${progress().done} sur ${progress().total}` : ''}</div>}</Show>
    <Show when={notice()}><div class="toast" role="status"><Check size={16}/>{notice()}<Show when={noticeAction()}>{action => <button class="toast-action" onClick={() => { const { run } = action(); setNotice(''); setNoticeAction(undefined); run(); }}>{action().label}</button>}</Show></div></Show>
  </div>;
}
