import { closeHistory } from '@tiptap/pm/history';
import { convertToggle, slashCommands, searchSlashCommands, slashQuery, withRecentSlashCommands, type ToggleTarget, type SlashCommand } from '../../../../engine';
import { syncedNodes, wrapSynced } from '../../../../engine';
import { recentSlashIds, pushRecentSlashCommand } from '../lib/slash-recents';
import { createSignal, createMemo, createEffect, onMount, onCleanup, Show, For, type JSX } from 'solid-js';
import { Editor, type ChainedCommands } from '@tiptap/core';
import Placeholder from '@tiptap/extension-placeholder';
import { mentionQuery } from '../../../../engine';
import { FotionMark, type Page, type PageEdit } from '../../../../engine';
import { wordListsToHtml, previewText, normalizeSearch, pageIdFromHref, pageHref, dateSuggestions, formatDate, isoDay, isDateValue } from '../../../../engine';
import { textColors, colorId, type ColorId } from '../../../../engine';
import { editorExtensions } from '../extensions/editor-extensions';
import { TextSelection, AllSelection, NodeSelection } from '@tiptap/pm/state';
import { DOMSerializer } from '@tiptap/pm/model';
import BlockControls from './BlockControls';
import SelectionRectangle from './SelectionRectangle';
import { WikiLinks } from '../extensions/wiki-links';
import { FindInPage, findKey, type FindState } from '../extensions/find-in-page';
import MediaDialog, { upload, mediaKindOf, type MediaKind, type MediaResult } from './MediaDialog';
import { Menu, MenuItem, MenuDivider, MenuSearch, EmojiPicker, Switch, modKey } from '../../../kit';
import { moveInTable, blockAt, moveBlockTransaction, isListItem, caretPosition, BlockSelection, blockRange, removeColumn, moveColumn, removeBlock, columnAt, looksLikeMarkdown, readSources, writeWithSources, wikiTarget, type SourceMap, type Block } from '../../../../engine';
import { RefreshCw, ChevronUp, Bold, Italic, Underline, Strikethrough, Code, Link, ChevronDown, ChevronRight, Trash2, Copy, Type, Search, Check, Plus, ImagePlus, X, Repeat2, PaintRoller, AtSign, Smile, CalendarDays, AlarmClock, CornerUpRight, ArrowUpRight, Video, Music, FileType, Paperclip, Bookmark, Globe, ChevronsRight, MousePointerClick, Sigma, Radical, Heading1, Heading2, Heading3, List, ListOrdered, SquareCheckBig, ListCollapse, FileText, MessageSquareText, Quote, Table, Minus, Image as ImageIcon, CodeXml, TableOfContents, Columns2, Columns3, Columns4 , Database as DatabaseIcon, SquareKanban, LayoutGrid, Calendar, ChartColumn } from 'lucide-solid';


const blockActions: Record<string, { icon: () => JSX.Element; action: (chain: ChainedCommands) => ChainedCommands }> = {
  text: { icon: () => <Type size={18}/>, action: c => c.setParagraph() },
  heading1: { icon: () => <Heading1 size={18}/>, action: c => c.setHeading({ level: 1 }) },
  heading2: { icon: () => <Heading2 size={18}/>, action: c => c.setHeading({ level: 2 }) },
  heading3: { icon: () => <Heading3 size={18}/>, action: c => c.setHeading({ level: 3 }) },
  bulletList: { icon: () => <List size={18}/>, action: c => c.toggleBulletList() },
  orderedList: { icon: () => <ListOrdered size={18}/>, action: c => c.toggleOrderedList() },
  taskList: { icon: () => <SquareCheckBig size={18}/>, action: c => c.toggleTaskList() },
  toggle: { icon: () => <ListCollapse size={18}/>, action: c => c.insertContent({ type: 'toggle', content: [{ type: 'toggleSummary', content: [{ type: 'text', text: 'Liste dépliante' }] }, { type: 'paragraph' }] }) },
  page: { icon: () => <FileText size={18}/>, action: c => c },
  database: { icon: () => <DatabaseIcon size={18}/>, action: c => c },
  databaseBoard: { icon: () => <SquareKanban size={18}/>, action: c => c },
  databaseFull: { icon: () => <DatabaseIcon size={18}/>, action: c => c },
  databaseList: { icon: () => <List size={18}/>, action: c => c },
  databaseGallery: { icon: () => <LayoutGrid size={18}/>, action: c => c },
  databaseCalendar: { icon: () => <Calendar size={18}/>, action: c => c },
  databaseChart: { icon: () => <ChartColumn size={18}/>, action: c => c },
  databaseLinked: { icon: () => <Link size={18}/>, action: c => c },
  link: { icon: () => <ArrowUpRight size={18}/>, action: c => c },
  math: { icon: () => <Sigma size={18}/>, action: c => c.insertContent({ type: 'blockMath', attrs: { latex: '' } }) },
  button: { icon: () => <MousePointerClick size={18}/>, action: c => c.insertContent({ type: 'button', attrs: { label: 'Nouvelle tâche', attributes: {} }, content: [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }] }] }) },
  synced: { icon: () => <RefreshCw size={18}/>, action: c => c.command(({ tr }) => wrapSynced(tr)) },
  breadcrumb: { icon: () => <ChevronsRight size={18}/>, action: c => c.insertContent({ type: 'breadcrumb', attrs: { attributes: {} } }) },
  callout: { icon: () => <MessageSquareText size={18}/>, action: c => c.wrapIn('callout') },
  quote: { icon: () => <Quote size={18}/>, action: c => c.toggleBlockquote() },
  table: { icon: () => <Table size={18}/>, action: c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  divider: { icon: () => <Minus size={18}/>, action: c => c.setHorizontalRule() },
  image: { icon: () => <ImageIcon size={18}/>, action: c => c },
  video: { icon: () => <Video size={18}/>, action: c => c },
  audio: { icon: () => <Music size={18}/>, action: c => c },
  pdf: { icon: () => <FileType size={18}/>, action: c => c },
  file: { icon: () => <Paperclip size={18}/>, action: c => c },
  bookmark: { icon: () => <Bookmark size={18}/>, action: c => c },
  embed: { icon: () => <Globe size={18}/>, action: c => c },
  code: { icon: () => <CodeXml size={18}/>, action: c => c.toggleCodeBlock() },
  toc: { icon: () => <TableOfContents size={18}/>, action: c => c.insertContent({ type: 'tableOfContents' }) },
  ...Object.fromEntries(([[2, Columns2], [3, Columns3], [4, Columns4]] as const).map(([count, Icon]) => [`columns${count}`, { icon: () => <Icon size={18}/>, action: (c: ChainedCommands) => c.insertContent({ type: 'columns', content: Array.from({ length: count }, () => ({ type: 'column', content: [{ type: 'paragraph' }] })) }) }])),
  ...Object.fromEntries([1, 2, 3].map(level => [`toggleHeading${level}`, { icon: () => <span class="toggle-heading-icon"><ChevronRight size={10}/>H{level}</span>, action: (c: ChainedCommands) => c.insertContent({ type: 'toggle', content: [{ type: 'toggleSummary', attrs: { level }, content: [{ type: 'text', text: `Titre dépliant ${level}` }] }, { type: 'paragraph' }] }) }])),
};
// Actions, colours and « Transformer en » entries act on the current block; their icon derives from the target.
function derivedAction(command: SlashCommand): { icon: () => JSX.Element; action: (chain: ChainedCommands) => ChainedCommands } {
  if (command.id.startsWith('turn-')) return { icon: blockActions[command.id.slice(5)]?.icon ?? (() => <Repeat2 size={18}/>), action: blockActions[command.id.slice(5)]?.action ?? (c => c) };
  const color = command.id.match(/^(color|background)-(\w+)$/);
  if (color) return { icon: () => <span class="slash-color" data-fotion-color={color[1] === 'color' ? color[2] : 'default'} data-fotion-background={color[1] === 'background' ? color[2] : 'default'}>A</span>, action: c => c };
  const icons: Record<string, () => JSX.Element> = { inlineEquation: () => <Radical size={18}/>, moveto: () => <CornerUpRight size={18}/>, date: () => <CalendarDays size={18}/>, reminder: () => <AlarmClock size={18}/>, mention: () => <AtSign size={18}/>, emoji: () => <Smile size={18}/>, duplicate: () => <Copy size={18}/>, delete: () => <Trash2 size={18}/> };
  return { icon: icons[command.id] ?? (() => <Type size={18}/>), action: c => c };
}
const mediaKinds: MediaKind[] = ['image', 'video', 'audio', 'pdf', 'file', 'bookmark', 'embed'];
type MentionOption = { kind: 'date'; date: string } | { kind: 'page'; page: Page } | { kind: 'new'; title: string };
const blocks = slashCommands.map(command => ({ ...command, ...(blockActions[command.id] ?? derivedAction(command)) }));

export default function DocumentEditor(props: { content: string; onChange: (content: string) => void; onReady: (editor: Editor | undefined) => void; onCreatePage: () => void; onCreateSubpage: (title: string, extra?: Partial<PageEdit>) => Promise<Page | undefined>; onUpdatePage: (id: string, patch: Partial<PageEdit>, quiet?: boolean) => void; onMoveBlock: (markdown: string, targetId: string) => Promise<boolean>; onError: (message: string) => void; pageId: string; pages: Page[]; onOpenPage: (id: string) => void; onPeekPage?: (id: string) => void; editable: boolean }) {
  let element!: HTMLDivElement;
  let editor!: Editor;
  const [ready, setReady] = createSignal(false);
  const [colorMenu, setColorMenu] = createSignal<{ x: number; y: number; from: number; to: number; blockPos?: number }>();
  let lastColor: { kind: 'color' | 'background'; value: ColorId } | undefined;
  const [transform, setTransform] = createSignal(false);
  const [blockQuery, setBlockQuery] = createSignal('');
  const [linkDraft, setLinkDraft] = createSignal<{ value: string; existing: boolean; from: number; to: number; x: number; y: number }>();
  const [mediaDraft, setMediaDraft] = createSignal<{ kind: MediaKind; pos: number; replace?: number }>();
  const [emojiAt, setEmojiAt] = createSignal<{ x: number; y: number }>();
  const [dateEdit, setDateEdit] = createSignal<{ pos: number; x: number; y: number }>();
  const [pagePicker, setPagePicker] = createSignal<{ purpose: 'link' | 'move' | 'view'; pos: number; x: number; y: number; query: string }>();
  const pickerPages = createMemo(() => { const picker = pagePicker(); if (!picker) return []; const q = normalizeSearch(picker.query); return props.pages.filter(page => !page.trashed && (picker.purpose === 'view' ? !!FotionMark.readDatabase(page.database) : picker.purpose === 'link' || page.id !== props.pageId) && normalizeSearch(page.title || 'Sans titre').includes(q)).slice(0, 30); });
  function openPagePicker(purpose: 'link' | 'move' | 'view', pos: number) {
    const coords = editor.view.coordsAtPos(editor.state.selection.from);
    setPagePicker({ purpose, pos, query: '', x: Math.max(8, Math.min(coords.left, window.innerWidth - 328)), y: Math.max(8, Math.min(coords.bottom + 8, window.innerHeight - 360)) });
  }
  /**
   * After inserting a whole block (divider, table of contents, breadcrumb…), Notion leaves the caret on the
   * line below; keeping the block selected would let the next keystroke replace it.
   */
  function continueBelowBlock() {
    const { selection } = editor.state;
    if (!(selection instanceof NodeSelection) || !selection.node.isBlock) return;
    const after = selection.to, next = editor.state.doc.nodeAt(after);
    const tr = next?.isTextblock ? editor.state.tr : editor.state.tr.insert(after, editor.state.schema.nodes.paragraph.create());
    editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1))));
  }
  /** Puts a block where the slash command was typed: it replaces an empty line, otherwise goes right below. */
  function insertBlockHere(pos: number, content: Record<string, unknown>) {
    const block = blockAt(editor.state.doc, Math.min(pos, editor.state.doc.content.size));
    const empty = block?.node.type.name === 'paragraph' && !block.node.content.size;
    if (!block) editor.chain().insertContent(content).run();
    else editor.chain().insertContentAt(empty ? { from: block.pos, to: block.pos + block.node.nodeSize } : block.pos + block.node.nodeSize, content).run();
    // Immediate focus: Tiptap's delayed focus would reset the selection after the user's next click.
    editor.view.focus();
  }
  /** Dropped or pasted files: imported into the vault, then inserted in order where they landed. */
  async function importFiles(files: File[], pos: number) {
    for (const file of files) {
      try {
        const stored = await upload(file), kind = mediaKindOf(file);
        insertMedia(kind, pos, kind === 'file' ? { src: stored.path, name: stored.name, size: String(stored.size) } : { src: stored.path });
        pos = Math.min(editor.state.selection.to + 1, editor.state.doc.content.size);
      } catch (error) { props.onError((error as Error).message); }
    }
  }
  function insertMedia(kind: MediaKind, pos: number, result: MediaResult, replacedImage?: number) {
    if (kind === 'image') {
      if (typeof replacedImage === 'number') {
        const live = editor.state.doc.nodeAt(replacedImage);
        if (live?.type.name === 'image') editor.view.dispatch(editor.state.tr.setNodeMarkup(replacedImage, undefined, { ...live.attrs, src: result.src }));
        return;
      }
      insertBlockHere(pos, { type: 'image', attrs: { src: result.src, alt: '' } });
      return;
    }
    insertBlockHere(pos, { type: kind, attrs: { attributes: result } });
  }
  /** /link inserts a link-to-page block in place of an empty line; /moveto sends the block to another page. */
  async function pickPage(page: Page) {
    const picker = pagePicker(); if (!picker) return;
    setPagePicker(undefined);
    const node = editor.state.doc.nodeAt(picker.pos); if (!node) return;
    if (picker.purpose === 'link' || picker.purpose === 'view') {
      // A linked view shows an existing database here without copying it (`::database-view{src=…}`).
      const block = picker.purpose === 'view' ? { type: 'database-view', attrs: { attributes: { src: page.id }, label: null } } : { type: 'link-to-page', attrs: { attributes: { page: page.id } } };
      insertBlockHere(picker.pos, block);
      continueBelowBlock();
      return;
    }
    await sendBlocksTo([picker.pos], page.id);
  }
  async function moveToNewPage() {
    const picker = pagePicker(); if (!picker) return;
    setPagePicker(undefined);
    const node = editor.state.doc.nodeAt(picker.pos);
    const page = node && await props.onCreateSubpage(picker.query.trim());
    if (page && editor.state.doc.nodeAt(picker.pos) === node) await sendBlocksTo([picker.pos], page.id);
  }
  /** « Déplacer vers » and a block dropped on a sidebar page: the block leaves only once the target page has saved it. */
  async function sendBlocksTo(positions: number[], pageId: string, copy = false) {
    const nodes = positions.map(pos => editor.state.doc.nodeAt(pos));
    if (!nodes.length || nodes.some(node => !node) || pageId === props.pageId) return;
    // List items leave inside their own kind of list (numbered, tasks), not as bare items read as bullets.
    const content: Record<string, unknown>[] = [];
    positions.forEach((pos, index) => {
      const node = nodes[index]!, list = editor.state.doc.resolve(pos).parent;
      if (!isListItem(node)) { content.push(node.toJSON()); return; }
      const last = content.at(-1) as { type: string; content: unknown[] } | undefined;
      if (last?.type === list.type.name && index && editor.state.doc.resolve(positions[index - 1]).parent === list) last.content.push(node.toJSON());
      else content.push({ ...list.toJSON(), content: [node.toJSON()] });
    });
    const markdown = editor.markdown?.serialize({ type: 'doc', content }) ?? '';
    // Blocks are siblings in order (a block selection): they leave as one range.
    const from = positions[0], to = positions.at(-1)! + nodes.at(-1)!.nodeSize;
    if (markdown.trim() && await props.onMoveBlock(markdown.trim(), pageId) && !copy && positions.every((pos, index) => editor.state.doc.nodeAt(pos) === nodes[index])) editor.chain().focus().deleteRange({ from, to }).run();
  }

  const dateNode = () => { revision(); const edit = dateEdit(); const node = edit && editor.state.doc.nodeAt(edit.pos); return node?.type.name === 'dateMention' ? node : undefined; };
  /** Updates the date mention being edited; a reminder always carries a time (9:00 by default, like Notion). */
  function updateDate(patch: { day?: string; time?: string; reminder?: boolean }) {
    const edit = dateEdit(), node = dateNode(); if (!edit || !node) return;
    const [day, time] = (node.attrs.date as string).split('T');
    const reminder = patch.reminder ?? node.attrs.reminder;
    const value = `${patch.day || day}${reminder ? `T${patch.time || time || '09:00'}` : ''}`;
    if (isDateValue(value)) editor.view.dispatch(editor.state.tr.setNodeMarkup(edit.pos, undefined, { date: value, reminder }));
  }
  const linkPages = () => props.pages.filter(page => normalizeSearch(page.title).includes(normalizeSearch(linkDraft()?.value || ''))).slice(0, 20);
  const [linkError, setLinkError] = createSignal('');
  const [slash, setSlash] = createSignal<{ from: number; to: number; query: string; x: number; y: number; above: boolean }>();
  let dismissedSlash = -1;
  const [mention, setMention] = createSignal<{ from: number; to: number; query: string; x: number; y: number }>();
  const [mentionChoice, setMentionChoice] = createSignal(0);
  /** Path from the root to this page, for the breadcrumb block. */
  const trail = () => {
    const path: Page[] = [], seen = new Set<string>();
    for (let page = props.pages.find(p => p.id === props.pageId); page && !seen.has(page.id); page = props.pages.find(p => p.id === page!.parent)) { seen.add(page.id); path.unshift(page); }
    return path;
  };
  const mentionPages = createMemo(() => props.pages.filter(page => !page.trashed && normalizeSearch(page.title || 'Sans titre').includes(normalizeSearch(mention()?.query || ''))).slice(0, 20));
  const mentionOptions = createMemo<MentionOption[]>(() => {
    const query = mention()?.query.trim() || '';
    return [...dateSuggestions(query).map(date => ({ kind: 'date' as const, date })), ...mentionPages().map(page => ({ kind: 'page' as const, page })), ...(query ? [{ kind: 'new' as const, title: query }] : [])];
  });
  const [choice, setChoice] = createSignal(0);
  const [selection, setSelection] = createSignal<{ x: number; y: number }>();
  const [revision, setRevision] = createSignal(0);
  /** `blocks`: every selected block when the menu opens on a block selection of several (Notion converts them together). */
  const [blockMenu, setBlockMenu] = createSignal<{ x: number; y: number; pos: number; blocks?: number[] }>();
  const filteredBlocks = () => searchSlashCommands(blockQuery(), blocks);
  const [recents, setRecents] = createSignal<string[]>(recentSlashIds());
  const options = createMemo(() => {
    const query = slash()?.query || '';
    const results = searchSlashCommands(query, blocks);
    if (query) return results;
    return withRecentSlashCommands(results, recents());
  });
  // Without a query the menu is grouped like Notion, with a pinned « Récemment utilisés » head.
  const optionGroups = createMemo(() => {
    if (slash()?.query) return [{ name: '', items: options() }];
    const recent = withRecentSlashCommands(searchSlashCommands('', blocks), recents()).slice(0, recents().length);
    const groups = [...new Set(options().map(b => b.group))].map(name => ({ name, items: options().filter(b => b.group === name) }));
    if (!recent.length) return groups;
    const recentIds = new Set(recent.map(b => b.id));
    const trimmed = groups.map(group => ({ ...group, items: group.items.filter(b => !recentIds.has(b.id)) })).filter(group => group.items.length);
    return [{ name: 'Récemment utilisés', items: recent }, ...trimmed];
  });
  const active = (name: string) => { revision(); return editor?.isActive(name); };
  const apply = (index: number) => {
    const item = options()[index];
    const range = slash();
    if (!item || !range) return;
    setSlash(undefined);
    pushRecentSlashCommand(item.id);
    setRecents(recentSlashIds());
    const $from = editor.state.doc.resolve(range.from);
    const typed = range.to - range.from;
    // Commands that open a picker or dialog must not ask Tiptap for a delayed focus: it would steal it back.
    const opensPopover = ['link', 'moveto', 'emoji', ...mediaKinds].includes(item.id);
    let chain = (opensPopover ? editor.chain() : editor.chain().focus()).deleteRange({ from: range.from, to: range.to });
    // Actions, colours and inline entries work on the current block instead of creating a new one.
    if (['Actions', 'Couleurs', 'En ligne'].includes(item.group)) { chain.run(); runBlockCommand(item.id); return; }
    if ($from.parent.content.size > typed && item.id !== 'page') {
      const after = $from.after() - typed;
      chain = chain.insertContentAt(after, { type: 'paragraph' }).setTextSelection(after + 1);
    }
    item.action(chain).run();
    continueBelowBlock();
    if (item.id === 'page') props.onCreatePage();
    // Notion's inline database: a child page holds the schema and rows; this page shows a view of it.
    // Notion's full-page database: a child page that is the database (its view without `src`), linked from here and opened.
    if (item.id === 'databaseFull') {
      const pos = editor.state.selection.from;
      void props.onCreateSubpage('', { database: FotionMark.newDatabase(), content: '::database-view' }).then(page => { if (page) { insertBlockHere(pos, { type: 'link-to-page', attrs: { attributes: { page: page.id } } }); props.onOpenPage(page.id); } });
    }
    const layout = ({ database: 'table', databaseBoard: 'board', databaseList: 'list', databaseGallery: 'gallery', databaseCalendar: 'calendar', databaseTimeline: 'timeline', databaseChart: 'chart' } as Record<string, string>)[item.id];
    if (layout) {
      const pos = editor.state.selection.from;
      void props.onCreateSubpage('', { database: layout === 'board' || layout === 'chart' ? FotionMark.newBoardDatabase() : layout === 'calendar' || layout === 'timeline' ? FotionMark.newCalendarDatabase() : FotionMark.newDatabase() }).then(page => { if (page) { insertBlockHere(pos, { type: 'database-view', attrs: { attributes: { src: page.id, ...(layout !== 'table' ? { layout } : {}) }, label: null } }); continueBelowBlock(); } });
    }
    if (item.id === 'link' || item.id === 'databaseLinked') { const block = blockAt(editor.state.doc, editor.state.selection.from); if (block) openPagePicker(item.id === 'link' ? 'link' : 'view', block.pos); }
    if (mediaKinds.includes(item.id as MediaKind)) setMediaDraft({ kind: item.id as MediaKind, pos: editor.state.selection.from });
  };
  /** Commands that act on the block around the cursor, reached from the slash menu or the keyboard. */
  function runBlockCommand(id: string) {
    const block = blockAt(editor.state.doc, caretPosition(editor));
    if (id === 'mention') { editor.chain().focus().insertContent('@').run(); return; }
    if (id === 'inlineEquation') { editor.chain().insertContent({ type: 'inlineMath', attrs: { latex: '' } }).run(); return; }
    if (id === 'date' || id === 'reminder') { editor.chain().focus().insertContent([{ type: 'dateMention', attrs: { date: id === 'date' ? isoDay(new Date()) : `${isoDay(new Date())}T09:00`, reminder: id === 'reminder' } }, { type: 'text', text: ' ' }]).run(); return; }
    if (id === 'emoji') { const coords = editor.view.coordsAtPos(editor.state.selection.from); setEmojiAt({ x: Math.max(8, Math.min(coords.left, window.innerWidth - 416)), y: Math.max(8, Math.min(coords.bottom + 8, window.innerHeight - 364)) }); return; }
    if (!block) return;
    if (id === 'duplicate') { duplicateBlock(block.pos); return; }
    if (id === 'moveto') { openPagePicker('move', block.pos); return; }
    if (id === 'delete') { editor.chain().focus().deleteRange({ from: block.pos, to: block.pos + block.node.nodeSize }).run(); return; }
    const color = id.match(/^(color|background)-(\w+)$/);
    if (color) {
      // Notion block colours apply to the whole text of the block.
      const caret = editor.state.selection.from, range = { from: block.pos + 1, to: block.pos + block.node.nodeSize - 1 };
      const chain = editor.chain().focus().setTextSelection(range);
      (color[2] === 'default' ? chain.unsetMark('textColor') : chain.setMark('textColor', { [color[1]]: color[2] })).setTextSelection(caret).run();
      return;
    }
    if (id.startsWith('turn-')) {
      const target = id.slice(5), label = blocks.find(item => item.id === target)?.label;
      if (!label) return;
      setBlockMenu({ pos: block.pos, x: 0, y: 0 });
      transformBlock(label, blockActions[target].action);
    }
  }
  function openColors() {
    const { from, to } = TextSelection.between(editor.state.selection.$from, editor.state.selection.$to);
    const coords = editor.view.coordsAtPos(from);
    setColorMenu({ from, to, x: Math.max(8, Math.min(coords.left, window.innerWidth - 242)), y: Math.max(8, Math.min(coords.bottom + 8, window.innerHeight - 440)) });
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.color-menu button')?.focus());
  }
  function applyColor(kind: 'color' | 'background', value: ColorId) {
    const range = colorMenu();
    if (range?.blockPos !== undefined) {
      const node = editor.state.doc.nodeAt(range.blockPos);
      if (node?.type.name === 'callout') editor.view.dispatch(closeHistory(editor.state.tr).setNodeMarkup(range.blockPos, undefined, { ...node.attrs, [kind]: value }));
      setColorMenu(undefined); editor.view.focus(); return;
    }
    // Given at once: Tiptap's own `focus()` comes a frame later and would put this selection back over a newer one.
    editor.view.focus();
    const chain = editor.chain();
    if (range) chain.setTextSelection({ from: range.from, to: range.to });
    chain.setMark('textColor', { [kind]: value }).run();
    lastColor = { kind, value };
    try { localStorage.setItem('fotion-last-color', JSON.stringify(lastColor)); } catch { /* Formatting still works when browser storage is unavailable. */ }
    setColorMenu(undefined);
  }
  function insertMention(page: Page, range = mention()) {
    if (!range) return;
    setMention(undefined);
    editor.chain().focus().insertContentAt({ from: range.from, to: range.to }, [{ type: 'pageMention', attrs: { id: page.id, label: page.title || 'Sans titre' } }, { type: 'text', text: ' ' }]).run();
  }
  /** Notion's @-menu: a date, an existing page, or a new sub-page named after the query. */
  async function chooseMention(option: MentionOption) {
    const range = mention(); if (!range) return;
    if (option.kind === 'page') { insertMention(option.page); return; }
    if (option.kind === 'date') {
      setMention(undefined);
      editor.chain().focus().insertContentAt({ from: range.from, to: range.to }, [{ type: 'dateMention', attrs: { date: option.date } }, { type: 'text', text: ' ' }]).run();
      return;
    }
    setMention(undefined);
    const page = await props.onCreateSubpage(option.title);
    if (page) insertMention(page, range);
  }
  createEffect(() => {
    const editable = props.editable;
    // Locking must not emit an update, otherwise the page would be marked as modified.
    if (ready() && editor.isEditable !== editable) editor.setEditable(editable, false);
  });
  /** Synced blocks edited elsewhere (another page, its preview, the file itself) show the original's text here. */
  function refreshSynced() {
    const page = props.pages.find(page => page.id === props.pageId), tr = editor.state.tr;
    if (!page) return;
    for (const { key, node, pos } of syncedNodes(editor.state.doc, page.id)) {
      // Without its original, a copy follows what this page holds, which edits of the other copies keep up to date.
      const latest = FotionMark.syncedOriginal(props.pages, key) ?? FotionMark.syncedBlocks(page.id, page.content).find(block => block.key === key);
      const shown = latest && FotionMark.syncedBlocks(page.id, editor.markdown?.serialize({ type: 'doc', content: [node.toJSON()] }) ?? '')[0];
      if (!shown || shown.body === latest.body) continue;
      const json = editor.markdown?.parse(FotionMark.serializeContainer('synced', shown.attributes, latest.body)).content?.[0];
      const read = json?.type === 'synced' ? editor.schema.nodeFromJSON(json) : undefined;
      if (read && !read.content.eq(node.content)) tr.replaceWith(tr.mapping.map(pos) + 1, tr.mapping.map(pos + node.nodeSize, -1) - 1, read.content);
    }
    // Shown, not written: the page is saved with it at its next edit.
    if (tr.docChanged) editor.view.dispatch(tr.setMeta('preventUpdate', true).setMeta('addToHistory', false));
  }
  createEffect(() => {
    props.pages;
    if (!ready()) return;
    editor.view.dispatch(editor.state.tr.setMeta('pageMentionsChanged', true).setMeta('addToHistory', false));
    refreshSynced();
  });
  createEffect(() => {
    const range = mention(), index = mentionChoice(), count = mentionOptions().length;
    if (!ready()) return;
    const root = editor.view.dom;
    if (range) {
      root.setAttribute('aria-controls', 'page-mention-menu'); root.setAttribute('aria-autocomplete', 'list');
      if (count) root.setAttribute('aria-activedescendant', `page-mention-option-${Math.min(index, count - 1)}`);
      else root.removeAttribute('aria-activedescendant');
    } else { root.removeAttribute('aria-controls'); root.removeAttribute('aria-autocomplete'); root.removeAttribute('aria-activedescendant'); }
  });
  // Find in page (⌘F): occurrences highlighted by the FindInPage plugin, the current one scrolled into view.
  const [finding, setFinding] = createSignal(false);
  const [findInfo, setFindInfo] = createSignal<FindState>({ query: '', current: 0, ranges: [] });
  let findInput: HTMLInputElement | undefined;
  function setFind(meta: Partial<FindState>) {
    editor.view.dispatch(editor.state.tr.setMeta(findKey, meta).setMeta('addToHistory', false));
    setFindInfo({ ...findKey.getState(editor.state)! });
    requestAnimationFrame(() => element.querySelector('.find-match-current')?.scrollIntoView({ block: 'center' }));
  }
  function openFind() {
    // The selected words, when short and on one line, are what is searched (as in Notion and browsers).
    const { from, to } = editor.state.selection, selected = editor.state.doc.textBetween(from, to, '\n');
    setFinding(true);
    if (selected && selected.length < 100 && !selected.includes('\n')) setFind({ query: selected, current: 0 });
    requestAnimationFrame(() => { findInput?.focus(); findInput?.select(); });
  }
  function stepFind(delta: number) {
    const { ranges, current } = findInfo(); if (!ranges.length) return;
    setFind({ current: (current + delta + ranges.length) % ranges.length });
  }
  /** Escape keeps the current occurrence selected, to type over it; the close button just returns to the text. */
  function closeFind(select: boolean) {
    const range = findInfo().ranges[findInfo().current];
    setFind({ query: '', current: 0 }); setFinding(false);
    if (select && range) editor.chain().focus().setTextSelection(range).run(); else editor.view.focus();
  }
  function updateMenus() {
    setRevision(n => n + 1);
    const { from, to, empty, $from } = editor.state.selection;
    const before = $from.parent.textBetween(0, $from.parentOffset, '\0');
    const candidate = empty && !$from.parent.type.spec.code && !editor.isActive('code') ? mentionQuery(before) : null;
    if (candidate) {
      const coords = editor.view.coordsAtPos(from);
      if (mention()?.query !== candidate.query) setMentionChoice(0);
      setMention({ from: from - candidate.length, to: from, query: candidate.query, x: Math.max(8, Math.min(coords.left, window.innerWidth - 320)), y: Math.max(8, Math.min(coords.bottom + 8, window.innerHeight - 300)) });
    } else setMention(undefined);
    const command = empty && !$from.parent.type.spec.code && !editor.isActive('code') ? slashQuery(before) : null;
    const start = command ? from - command.length : -1;
    if (start !== dismissedSlash) dismissedSlash = -1;
    // A query that ends with a space and matches nothing closes the menu, as in Notion.
    if (command && start !== dismissedSlash && !(command.query.endsWith(' ') && !searchSlashCommands(command.query, blocks).length)) {
      const coords = editor.view.coordsAtPos(from);
      const above = coords.bottom + 8 + 380 > window.innerHeight && coords.top > window.innerHeight / 2;
      if (slash()?.query !== command.query) setChoice(0);
      setSlash({ from: start, to: from, query: command.query, above, x: Math.max(8, Math.min(coords.left, window.innerWidth - 332)), y: above ? window.innerHeight - coords.top + 8 : coords.bottom + 8 });
    } else setSlash(undefined);
    // A double click in the blank after a line selects only the line break: nothing to format.
    if (!empty && editor.isEditable && (editor.state.selection instanceof TextSelection || editor.state.selection instanceof AllSelection) && editor.state.doc.textBetween(from, to, '', ' ')) {
      const start = editor.view.coordsAtPos(from), end = editor.view.coordsAtPos(to);
      setSelection({ x: Math.max(12, Math.min((start.left + end.left) / 2 - 140, window.innerWidth - 460)), y: Math.max(8, start.top - 45) });
    } else setSelection(undefined);
  }
  function conversionTarget(label: string): ToggleTarget | undefined {
    if (label === 'Liste dépliante') return { toggle: true, level: 0 };
    const match = label.match(/^Titre dépliant ([123])$/);
    if (match) return { toggle: true, level: Number(match[1]) };
    if (editor.state.doc.nodeAt(blockMenu()?.pos ?? 0)?.type.name !== 'toggle') return;
    if (label === 'Texte') return { toggle: false, level: 0 };
    const heading = label.match(/^Titre ([123])$/);
    if (heading) return { toggle: false, level: Number(heading[1]) };
  }
  /** Why a conversion is greyed out, said in the terms of the blocks involved (FN-057). */
  function cannotTransform(label: string) {
    if (blockMenu()?.blocks) return 'Cette conversion se fait un bloc à la fois.';
    if (editor.state.doc.nodeAt(blockMenu()?.pos ?? 0)?.type.name === 'columns') return 'Une rangée de colonnes ne se transforme pas : placez le curseur dans un de ses blocs et tapez / ou ⌘⌥ + chiffre.';
    if (label === 'Page') return 'Seul un bloc hors d’une liste ou d’une colonne devient une page.';
    return editor.state.doc.nodeAt(blockMenu()?.pos ?? 0)?.type.name === 'toggle'
      ? 'Une liste dépliante devient du texte ou un titre : son contenu passe alors à la suite.'
      : 'Seuls un texte ou un titre deviennent une liste dépliante.';
  }
  function canTransform(label: string) {
    const pos = blockMenu()?.pos; if (pos === undefined) return false;
    // The handle of a row of columns stands for the whole row: converting it acted on the caret's block, or made the
    // whole row a page, whichever block was pointed at.
    if (editor.state.doc.nodeAt(pos)?.type.name === 'columns') return false;
    if (label === 'Bloc synchronisé') return true;
    // A page replaces one top-level block (a list item would leave its list): one at a time.
    if (label === 'Page') return !blockMenu()?.blocks && editor.state.doc.resolve(pos).depth === 0;
    const target = conversionTarget(label);
    // Toggles keep a block's body: they convert one block at a time.
    if (blockMenu()?.blocks) return !target && !blockMenu()!.blocks!.some(at => editor.state.doc.nodeAt(at)?.type.name === 'toggle');
    return target ? !!convertToggle(editor.state, pos, target) : editor.state.doc.nodeAt(pos)?.type.name !== 'toggle';
  }
  /**
   * « Transformer en page » (Notion's Turn into → Page): a sub-page takes the block's text as title — a toggle's
   * summary, its body becoming the page — and a link to it takes the block's place. Other blocks move in whole.
   */
  async function turnIntoPage(pos: number) {
    const node = editor.state.doc.nodeAt(pos); if (!node) return;
    closeBlockMenu();
    const serialize = (nodes: typeof node[]) => editor.markdown?.serialize({ type: 'doc', content: nodes.map(n => n.toJSON()) }).trim() ?? '';
    const body: typeof node[] = []; node.forEach((child, _, index) => { if (index) body.push(child); });
    const [title, content] = node.type.name === 'toggle' ? [node.firstChild?.textContent ?? '', serialize(body)] : node.isTextblock ? [node.textContent, ''] : ['', serialize([node])];
    const page = await props.onCreateSubpage(title, content ? { content } : {});
    if (!page || editor.state.doc.nodeAt(pos) !== node) return;
    editor.chain().focus().insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'link-to-page', attrs: { attributes: { page: page.id } } }).run();
  }
  /** The page a link-to-page block shows, when it can come back here as blocks (no sub-pages left behind). */
  const linkedPage = (pos: number) => {
    const node = editor.state.doc.nodeAt(pos), id = node?.type.name === 'link-to-page' ? node.attrs.attributes?.page as string : undefined;
    return props.pages.find(page => page.id === id && !page.trashed);
  };
  /** The reverse of « Transformer en page »: the link becomes a toggle (title, then the page's text); the page goes to the trash. */
  function bringPageBack(pos: number) {
    const node = editor.state.doc.nodeAt(pos), page = linkedPage(pos);
    closeBlockMenu();
    if (!node || !page || props.pages.some(other => other.parent === page.id && !other.trashed)) return;
    const body = (editor.markdown?.parse(page.content).content ?? []).filter(block => block.type);
    editor.chain().focus().insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'toggle', content: [{ type: 'toggleSummary', content: page.title ? [{ type: 'text', text: page.title }] : [] }, ...(body.length ? body : [{ type: 'paragraph' }])] }).run();
    props.onUpdatePage(page.id, { trashed: true });
  }
  function transformBlock(label: string, action: (chain: ChainedCommands) => ChainedCommands) {
    const pos = blockMenu()?.pos; if (pos === undefined) return;
    if (label === 'Page') { void turnIntoPage(pos); return; }
    if (label === 'Bloc synchronisé') {
      const last = blockMenu()!.blocks?.at(-1) ?? pos, tr = editor.state.tr;
      if (wrapSynced(tr, pos === last ? pos : blockMenu()!.blocks![0], last + editor.state.doc.nodeAt(last)!.nodeSize)) editor.view.dispatch(tr);
      else props.onError('Un bloc synchronisé ne peut pas en contenir un autre.');
      closeBlockMenu(); editor.view.focus(); return;
    }
    const target = conversionTarget(label);
    if (target) {
      const tr = convertToggle(editor.state, pos, target);
      if (!tr) return;
      editor.view.dispatch(tr); editor.view.focus();
    } else if (blockMenu()?.blocks) {
      // Several blocks: a text selection from the first to the last, converted in one command (lists join, as in Notion).
      const blocks = blockMenu()!.blocks!, last = blocks[blocks.length - 1], end = last + editor.state.doc.nodeAt(last)!.nodeSize;
      editor.commands.setTextSelection({ from: TextSelection.near(editor.state.doc.resolve(blocks[0] + 1)).from, to: TextSelection.near(editor.state.doc.resolve(end - 1), -1).to });
      action(editor.chain().focus().clearNodes()).run();
    } else { selectBlock(pos); action(editor.chain().focus().clearNodes()).run(); }
    closeBlockMenu();
  }
  function closeBlockMenu() { setBlockMenu(undefined); setTransform(false); setBlockQuery(''); }
  function selectBlock(pos: number) {
    // A caret already in this block stays at its place through the conversion (FN-037).
    const node = editor.state.doc.nodeAt(pos), { from, to } = editor.state.selection;
    if (node && editor.state.selection instanceof TextSelection && from > pos && to < pos + node.nodeSize) return;
    const selection = TextSelection.near(editor.state.doc.resolve(pos + 1));
    editor.commands.setTextSelection(selection.from);
  }
  function openBlockMenu(block: Block, x: number, y: number) {
    setSelection(undefined); setSlash(undefined); setTransform(false); setBlockQuery('');
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.kit-menu-search input')?.focus());
    const selection = editor.state.selection, selected = selection instanceof BlockSelection ? selection.blocks() : [];
    const blocks = selected.length > 1 && selected.includes(block.pos) ? selected : undefined;
    setBlockMenu({ pos: block.pos, blocks, x: Math.max(8, Math.min(x, window.innerWidth - 260)), y: Math.max(8, Math.min(y, window.innerHeight - 330)) });
  }
  function insertBelow(block: Block, above = false) {
    const at = above ? block.pos : block.pos + block.node.nodeSize;
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: '/' }] };
    const content = isListItem(block.node) ? { type: block.node.type.name, content: [paragraph] } : paragraph;
    editor.chain().focus().insertContentAt(at, content).setTextSelection(at + (isListItem(block.node) ? 3 : 2)).run();
  }
  function duplicateBlock(pos: number) {
    const node = editor.state.doc.nodeAt(pos);
    if (node) editor.chain().focus().insertContentAt(pos + node.nodeSize, node.toJSON()).run();
  }
  // Like Notion, the block targeted by the menu stays highlighted while the menu is open.
  // An overlay is used because ProseMirror re-renders nodes whose attributes are changed directly.
  const menuTarget = createMemo(() => {
    const pos = blockMenu()?.pos;
    const element = pos === undefined || !ready() ? null : editor.view.nodeDOM(pos);
    return element instanceof HTMLElement ? element.getBoundingClientRect() : undefined;
  });
  function moveBlock(direction: -1 | 1) {
    const pos = blockMenu()?.pos;
    if (pos === undefined) return;
    const node = editor.state.doc.nodeAt(pos);
    if (!node) return;
    const resolved = editor.state.doc.resolve(pos);
    const index = resolved.index();
    const sibling = index + direction;
    if (sibling < 0 || sibling >= resolved.parent.childCount) return;
    const next = resolved.parent.child(sibling);
    const targetPos = direction === -1 ? pos - next.nodeSize : pos + node.nodeSize;
    const tr = moveBlockTransaction(editor.state, { pos, node }, { pos: targetPos, node: next }, direction === 1);
    if (tr) editor.view.dispatch(tr);
    closeBlockMenu();
    editor.view.focus();
  }
  // Notion's page preview: a mention or a link to a page, hovered a moment, shows the page's icon, title and first lines.
  const [hoverCard, setHoverCard] = createSignal<{ page: Page; x: number; y: number; above?: boolean }>();
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  // A web link, hovered a moment, shows where it leads, with « Copier » and « Modifier ».
  const [linkCard, setLinkCard] = createSignal<{ href: string; at: Element; x: number; y: number }>();
  const webLink = (href: string | null) => /^(https?:\/\/|mailto:|tel:)/i.test(href ?? '') ? href! : '';
  const textLink = (link: Element | null) => !!link && [null, editor.view.dom].includes(link.closest<HTMLElement>('[contenteditable="false"]'));
  const openWeb = (href: string) => { window.open(href, '_blank', 'noopener,noreferrer'); };
  const copyWeb = (href: string) => { void navigator.clipboard.writeText(href).catch(() => props.onError('Le presse-papiers n’est pas accessible.')); };
  const editLinkAt = (at: Element) => { setLinkCard(undefined); editor.chain().focus().setTextSelection(editor.view.posAtDOM(at, 0) + 1).extendMarkRange('link').run(); link(); };
  const hoverPage = (event: MouseEvent) => {
    const link = (event.target as Element | null)?.closest?.('a[href]');
    const href = link && textLink(link) ? webLink(link.getAttribute('href')) : '';
    if (link && href) {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => { if (!link.isConnected || linkDraft()) return; const rect = link.getBoundingClientRect(); setLinkCard({ href, at: link, x: Math.max(8, Math.min(rect.left, window.innerWidth - 368)), y: rect.bottom + 48 > window.innerHeight ? rect.top - 42 : rect.bottom + 6 }); }, 450);
      return;
    }
    const page = link && props.pages.find(p => p.id === pageIdFromHref(link.getAttribute('href') || '') && !p.trashed);
    if (!link || !page) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => { const rect = link.getBoundingClientRect(); setHoverCard({ page, x: Math.max(8, Math.min(rect.left, window.innerWidth - 328)), y: rect.bottom + 180 > window.innerHeight ? rect.top - 6 : rect.bottom + 6, above: rect.bottom + 180 > window.innerHeight }); }, 450);
  };
  // Leaving the link closes the card after a moment, so the pointer can cross the gap to it.
  const leavePage = () => { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => { setHoverCard(undefined); setLinkCard(undefined); }, 250); };
  /** A copy inside one paragraph or code block: plain words, no Markdown, pasted the usual way. */
  const withinOneText = (fragment: { childCount: number; firstChild: { type: { name: string } } | null }) => fragment.childCount === 1 && ['paragraph', 'codeBlock'].includes(fragment.firstChild?.type.name ?? '');
  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('fotion-last-color') || 'null');
      if (saved && ['color', 'background'].includes(saved.kind) && colorId(saved.value) === saved.value) lastColor = saved;
    } catch { /* Ignore invalid preferences without affecting the document. */ }
    let sources: SourceMap = new Map();
    editor = new Editor({
      element,
      extensions: [...editorExtensions(id => props.pages.find(page => page.id === id), trail, { pageId: () => props.pageId, pages: () => props.pages, update: props.onUpdatePage, createRow: (database, values, extra) => props.onCreateSubpage('', { parent: database, ...(values ? { values } : {}), ...extra }), open: id => (props.onPeekPage ?? props.onOpenPage)(id) }), Placeholder.configure({ placeholder: 'Appuyez sur « / » pour les commandes…' }), WikiLinks.configure({ hasTitle: title => props.pages.some(page => !page.trashed && normalizeSearch(page.title) === title) }), FindInPage],
      content: props.content,
      editable: props.editable,
      contentType: 'markdown',
      editorProps: {
        handleDrop: (view, event) => {
          const files = [...(event.dataTransfer?.files || [])];
          if (!files.length || !editor.isEditable) return false;
          event.preventDefault();
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
          void importFiles(files, target?.pos ?? editor.state.selection.from);
          return true;
        },
        // FN-031/032: what Fotion copies carries its Markdown as plain text (other apps, Obsidian get Markdown) and a
        // marker in its HTML; pasted back into Fotion, in any window, the Markdown is read: columns, mentions, colours
        // and every FotionMark block survive, which the HTML alone loses.
        // Words within one paragraph or code block stay plain text and paste as usual (⌘⇧V gives bare words).
        clipboardTextSerializer: slice => {
          if (withinOneText(slice.content)) return slice.content.textBetween(0, slice.content.size, '\n');
          try { return editor.markdown?.serialize({ type: 'doc', content: slice.content.toJSON() }) ?? slice.content.textBetween(0, slice.content.size, '\n\n'); }
          catch { return slice.content.textBetween(0, slice.content.size, '\n\n'); }
        },
        clipboardSerializer: {
          serializeFragment: (fragment: Parameters<DOMSerializer['serializeFragment']>[0], options?: { document?: Document }, target?: HTMLElement | DocumentFragment) => {
            const out = DOMSerializer.fromSchema(editor.schema).serializeFragment(fragment, options ?? {}, target);
            if (withinOneText(fragment)) return out;
            const marker = (options?.document ?? document).createElement('meta'); marker.setAttribute('name', 'fotion-clipboard');
            out.insertBefore(marker, out.firstChild);
            return out;
          },
        } as unknown as DOMSerializer,
        // Word draws its lists as paragraphs: they arrive as real lists (FN-034).
        transformPastedHTML: html => wordListsToHtml(html),
        handlePaste: (view, event) => {
          const files = [...(event.clipboardData?.files || [])];
          const html = event.clipboardData?.getData('text/html') ?? '', markdown = event.clipboardData?.getData('text/plain') ?? '';
          if (!files.length && editor.isEditable && html.includes('name="fotion-clipboard"') && markdown.trim() && view.state.selection.$from.parent.type.name !== 'codeBlock') {
            event.preventDefault();
            editor.chain().focus().insertContent(markdown, { contentType: 'markdown' }).run();
            return true;
          }
          // Plain-text Markdown (no HTML beside it) becomes blocks, as in Notion; never inside a code block.
          const text = event.clipboardData?.getData('text/plain') ?? '';
          if (!files.length && editor.isEditable && !event.clipboardData?.types.includes('text/html') && view.state.selection.$from.parent.type.name !== 'codeBlock' && looksLikeMarkdown(text)) {
            event.preventDefault();
            editor.chain().focus().insertContent(text, { contentType: 'markdown' }).run();
            return true;
          }
          if (!files.length || !editor.isEditable) return false;
          event.preventDefault();
          void importFiles(files, editor.state.selection.from);
          return true;
        },
        attributes: { class: 'prose', 'aria-label': 'Contenu de la page', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true' },
        handleDOMEvents: { mousedown: (view, event) => {
          if (!event.shiftKey || event.button !== 0) return false;
          const target = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const current = editor.state.selection;
          if (!target || !(current instanceof BlockSelection)) return false;
          const range = blockRange(editor.state.doc, current.anchorBlock + 1, target.pos);
          if (range) { view.dispatch(editor.state.tr.setSelection(range)); event.preventDefault(); return true; }
          return false;
        }, click: (view, event) => {
          const time = (event.target as HTMLElement).closest('time.date-mention');
          if (time && editor.isEditable) {
            const at = view.posAtDOM(time, 0), pos = editor.state.doc.nodeAt(at)?.type.name === 'dateMention' ? at : at - 1;
            const box = time.getBoundingClientRect();
            setDateEdit({ pos, x: Math.max(8, Math.min(box.left, window.innerWidth - 268)), y: Math.max(8, Math.min(box.bottom + 6, window.innerHeight - 220)) });
            event.preventDefault(); return true;
          }
          // An Obsidian wiki link opens the page with that title (case and accents aside).
          const wiki = (event.target as HTMLElement).closest('.fotion-wiki-link')?.getAttribute('data-fotion-inline');
          if (wiki) {
            const target = wikiTarget(wiki.slice(2, -2)), found = props.pages.find(page => !page.trashed && normalizeSearch(page.title) === target);
            event.preventDefault();
            if (found) { props.onOpenPage(found.id); return true; }
            // No page with that title yet: Obsidian creates it; here as a sub-page of this one, then opened.
            const title = wiki.slice(2, -2).split('|')[0].split('#')[0].split('/').pop()!.trim();
            if (title && editor.isEditable) void props.onCreateSubpage(title).then(page => { if (page) props.onOpenPage(page.id); });
            return true;
          }
          const link = (event.target as HTMLElement).closest('a[href]');
          const id = pageIdFromHref(link?.getAttribute('href') || '');
          if (!id) {
            // A web link opens in a new tab (Notion); selecting its text does not. The links of a block (file, database) act by themselves.
            const href = textLink(link) && (view.state.selection.empty || !editor.isEditable) ? webLink(link!.getAttribute('href')) : '';
            if (!href) return false;
            event.preventDefault(); setLinkCard(undefined); clearTimeout(hoverTimer); openWeb(href); return true;
          }
          event.preventDefault(); props.onOpenPage(id); return true;
        } },
        handleKeyDown: (_, event) => {
          if (event.isComposing) return false;
          if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'f') { event.preventDefault(); openFind(); return true; }
          // ProseMirror replays Backspace/Enter with synthetic events that have no target.
          const focusedMention = event.target instanceof Element ? event.target.closest('a[data-page-mention]') : null;
          if (focusedMention && event.key === 'Enter') { const id = pageIdFromHref(focusedMention.getAttribute('href') || ''); if (id) props.onOpenPage(id); event.preventDefault(); return true; }
          if (mention()) {
            if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
              const count = mentionOptions().length;
              if (count) setMentionChoice(i => (i + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
              document.querySelector('.mention-menu .chosen')?.scrollIntoView({ block: 'nearest' });
              event.preventDefault(); return true;
            }
            if (event.key === 'Enter' && mentionOptions()[mentionChoice()]) { void chooseMention(mentionOptions()[mentionChoice()]); event.preventDefault(); return true; }
            if (event.key === 'Escape') { setMention(undefined); event.preventDefault(); return true; }
          }
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); event.stopPropagation(); link(); return true; }
          if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'h' && lastColor) {
            applyColor(lastColor.kind, lastColor.value); event.preventDefault(); return true;
          }
          // ⌘/Ctrl+Maj+V: the clipboard's plain text, without styles or Markdown read into it; one paragraph per line.
          if ((event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v' && editor.isEditable) {
            event.preventDefault();
            void navigator.clipboard.readText().then(text => {
              const lines = text.replace(/\r\n?/g, '\n').split('\n');
              if (lines.length === 1) { editor.view.dispatch(editor.state.tr.insertText(text).scrollIntoView()); return; }
              editor.chain().focus().insertContent(lines.map(line => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] }))).run();
            }).catch(() => props.onError('Le presse-papiers n’est pas accessible : collez avec ⌘/Ctrl+V.'));
            return true;
          }
          if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key === '/') {
            const block = blockAt(editor.state.doc, caretPosition(editor));
            if (block) { const coords = editor.view.coordsAtPos(editor.state.selection.from); openBlockMenu(block, coords.left, coords.bottom + 8); }
            event.preventDefault(); return true;
          }
          if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'd' && !(editor.state.selection instanceof BlockSelection)) {
            const block = blockAt(editor.state.doc, caretPosition(editor));
            if (block) duplicateBlock(block.pos);
            event.preventDefault(); return true;
          }
          if (event.altKey && event.shiftKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
            const block = blockAt(editor.state.doc, caretPosition(editor));
            if (block) { setBlockMenu({ pos: block.pos, x: 0, y: 0 }); moveBlock(event.key === 'ArrowUp' ? -1 : 1); }
            event.preventDefault(); return true;
          }
          if (!slash()) return false;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const count = options().length;
            if (count) setChoice(i => (i + (event.key === 'ArrowDown' ? 1 : -1) + count) % count);
            document.querySelector('.slash-menu .chosen')?.scrollIntoView({ block: 'nearest' });
            event.preventDefault(); return true;
          }
          if (event.key === 'Enter' && options().length) { apply(choice()); event.preventDefault(); return true; }
          if (event.key === 'Escape') { dismissedSlash = slash()!.from; setSlash(undefined); event.preventDefault(); return true; }
          return false;
        },
      },
      // Untouched blocks keep the bytes they were read with (FM-025); edited ones are written by the editor.
      onUpdate: () => { props.onChange(writeWithSources(editor, sources)); updateMenus(); },
      onSelectionUpdate: updateMenus,
      onTransaction: ({ editor: current }) => { if (finding()) setFindInfo({ ...findKey.getState(current.state)! }); },
      onFocus: updateMenus,
      onBlur: () => { setTimeout(() => { if (!editor.isFocused && !document.activeElement?.closest('.bubble-menu, .link-popover, .color-menu, .mention-menu')) setSelection(undefined); }, 180); },
    });
    sources = readSources(editor, props.content);
    setReady(true);
    props.onReady(editor);
    const close = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest('.editor, .mention-menu')) setMention(undefined); if (!(event.target as HTMLElement).closest('.block-menu, .block-controls, .block-submenu')) closeBlockMenu(); };
    const scroll = (e: Event) => { if ((e.target as HTMLElement)?.closest?.('.popover')) return; setSelection(undefined); setSlash(undefined); setMention(undefined); setColorMenu(undefined); closeBlockMenu(); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMention(undefined); if (blockMenu()) { closeBlockMenu(); editor.view.focus(); } if (emojiAt()) { setEmojiAt(undefined); editor.view.focus(); } if (dateEdit()) { setDateEdit(undefined); editor.view.focus(); } if (pagePicker()) { setPagePicker(undefined); editor.view.focus(); } setLinkDraft(undefined); setMediaDraft(undefined); if (colorMenu()) { setColorMenu(undefined); editor.view.focus(); } } };
    window.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', close);
    window.addEventListener('scroll', scroll, true);
    // The image lightbox's « Remplacer » asks to reopen the media dialog for that node.
    const requestReplace = (event: Event) => { event.stopPropagation(); setMediaDraft(undefined); setMediaDraft({ kind: 'image', pos: (event as CustomEvent<number>).detail, replace: (event as CustomEvent<number>).detail }); };
    window.addEventListener('fotion-replace-image', requestReplace);
    onCleanup(() => { clearTimeout(hoverTimer); window.removeEventListener('fotion-replace-image', requestReplace); window.removeEventListener('keydown', escape); document.removeEventListener('pointerdown', close); window.removeEventListener('scroll', scroll, true); props.onReady(undefined); editor.destroy(); });
  });
  function link() {
    const range = TextSelection.between(editor.state.selection.$from, editor.state.selection.$to);
    const coords = editor.view.coordsAtPos(range.from);
    setLinkError('');
    setLinkDraft({ value: editor.getAttributes('link').href || '', existing: editor.isActive('link'), from: range.from, to: range.to, x: Math.max(8, Math.min(coords.left, window.innerWidth - 340)), y: Math.max(8, Math.min(coords.bottom + 10, window.innerHeight - 360)) });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.link-popover input')?.focus());
  }
  /** Linked text written at the caret; what is typed next is outside the link (`unsetLink` would remove the link itself). */
  // The focus is given at once: Tiptap's `focus()` puts the selection back one frame later, undoing a key pressed meanwhile.
  function insertLinked(at: number, text: string, href: string) {
    editor.chain().setTextSelection(at).insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] })
      .command(({ tr, state }) => { tr.removeStoredMark(state.schema.marks.link); return true; }).run();
    setLinkDraft(undefined); editor.view.focus();
  }
  function linkPage(page: Page) {
    const draft = linkDraft(); if (!draft) return;
    if (draft.from === draft.to && !draft.existing) { insertLinked(draft.from, page.title || 'Sans titre', pageHref(page.id)); return; }
    editor.chain().setTextSelection({ from: draft.from, to: draft.to }).extendMarkRange('link').setLink({ href: pageHref(page.id) }).run();
    setLinkDraft(undefined); editor.view.focus();
  }
  function saveLink() {
    const draft = linkDraft(); if (!draft) return;
    let value = draft.value.trim();
    // « exemple.fr » and « nom@exemple.fr » are what people type.
    if (/^[^\s/@:]+@[^\s/@:]+\.[^\s/@:.]{2,}$/.test(value)) value = `mailto:${value}`;
    else if (/^[^\s/@:]+\.[^\s/@:.]{2,}(?:[/?#:]\S*)?$/.test(value)) value = `https://${value}`;
    if (value && !/^(https?:\/\/|mailto:)/i.test(value) && !pageIdFromHref(value)) { setLinkError('Utilisez une adresse https://, mailto: ou choisissez une page.'); return; }
    // Nothing selected and no link there: the address itself is written, linked.
    if (value && draft.from === draft.to && !draft.existing) { insertLinked(draft.from, value.replace(/^mailto:/, ''), value); return; }
    const chain = editor.chain().setTextSelection({ from: draft.from, to: draft.to }).extendMarkRange('link');
    if (value) chain.setLink({ href: value }).run(); else chain.unsetLink().run();
    setLinkDraft(undefined); editor.view.focus();
  }
  return <>
    <Show when={finding()}><div class="find-bar" role="search" aria-label="Rechercher dans la page">
      <Search size={15}/>
      <input ref={findInput} aria-label="Rechercher dans la page" placeholder="Rechercher dans la page…" value={findInfo().query} onInput={e => setFind({ query: e.currentTarget.value, current: 0 })} onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); }
        if (e.key === 'Escape') { e.preventDefault(); closeFind(true); }
      }}/>
      <span class="find-count" aria-live="polite">{findInfo().query.trim() ? findInfo().ranges.length ? `${findInfo().current + 1}/${findInfo().ranges.length}` : 'Aucun résultat' : ''}</span>
      <button class="icon-button" aria-label="Occurrence précédente" disabled={!findInfo().ranges.length} onClick={() => stepFind(-1)}><ChevronUp size={16}/></button>
      <button class="icon-button" aria-label="Occurrence suivante" disabled={!findInfo().ranges.length} onClick={() => stepFind(1)}><ChevronDown size={16}/></button>
      <button class="icon-button" aria-label="Fermer la recherche" onClick={() => closeFind(false)}><X size={16}/></button>
    </div></Show>
    <div ref={element} class="editor" onMouseOver={hoverPage} onMouseOut={event => { if ((event.target as Element).closest?.('a[href]')) leavePage(); }}/>
    <Show when={hoverCard()}>{card => <button type="button" class="page-hover-card" aria-label={`Aperçu de ${card().page.title || 'Sans titre'}`} style={{ left: `${card().x}px`, top: `${card().y}px`, transform: card().above ? 'translateY(-100%)' : undefined }} onMouseEnter={() => clearTimeout(hoverTimer)} onMouseLeave={() => setHoverCard(undefined)} onClick={() => { const id = card().page.id; setHoverCard(undefined); props.onOpenPage(id); }}>
      <span class="page-hover-icon">{card().page.icon || '📄'}</span>
      <strong>{card().page.title || 'Sans titre'}</strong>
      <Show when={previewText(card().page.content ?? '', 4)}>{text => <p>{text()}</p>}</Show>
    </button>}</Show>
    <Show when={linkCard()}>{card => <div class="link-hover-card popover" role="group" aria-label="Lien" style={{ left: `${card().x}px`, top: `${card().y}px` }} onMouseEnter={() => clearTimeout(hoverTimer)} onMouseLeave={leavePage}>
      <button type="button" class="link-hover-address" title={card().href} onClick={() => { const { href } = card(); setLinkCard(undefined); openWeb(href); }}>{card().href.replace(/^(https?:\/\/|mailto:|tel:)/i, '')}</button>
      <button type="button" onClick={() => { const { href } = card(); setLinkCard(undefined); copyWeb(href); }}>Copier</button>
      <Show when={props.editable}><button type="button" onClick={() => editLinkAt(card().at)}>Modifier</button></Show>
    </div>}</Show>
    <Show when={ready() && props.editable}><SelectionRectangle editor={editor}/></Show>
    <Show when={ready() && props.editable}><BlockControls editor={editor} onMenu={openBlockMenu} onAdd={insertBelow} onDropOnPage={(positions, id, copy) => void sendBlocksTo(positions, id, copy)}/></Show>
    <Show when={selection()}>{position => <div class="bubble-menu" role="toolbar" aria-label="Mise en forme" style={{ left: `${position().x}px`, top: `${position().y}px` }} onMouseDown={e => e.preventDefault()}>
      <button title="Transformer en titre" onClick={() => { const block = blockAt(editor.state.doc, caretPosition(editor)); if (block) { openBlockMenu(block, position().x, position().y + 38); setTransform(true); } }}>{editor?.isActive('heading') ? `Titre ${editor.getAttributes('heading').level}` : 'Texte'} <ChevronDown size={12}/></button><span class="menu-separator"/>
      <button aria-label="Gras" classList={{ active: active('bold') }} aria-pressed={active('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={16}/></button>
      <button aria-label="Italique" classList={{ active: active('italic') }} aria-pressed={active('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={16}/></button>
      <button aria-label="Souligné" classList={{ active: active('underline') }} aria-pressed={active('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline size={16}/></button>
      <button aria-label="Barré" classList={{ active: active('strike') }} aria-pressed={active('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={16}/></button>
      <button aria-label="Code en ligne" classList={{ active: active('code') }} aria-pressed={active('code')} onClick={() => editor.chain().focus().toggleCode().run()}><Code size={16}/></button>
      <button aria-label="Ajouter un lien" onClick={link}><Link size={16}/></button>
      <span class="menu-separator"/>
      <button aria-label="Couleur du texte et du fond" aria-haspopup="menu" aria-expanded={!!colorMenu()} onClick={openColors}><span class="color-letter">A</span><ChevronDown size={12}/></button>
      <button aria-label="Effacer la mise en forme" title="Effacer la mise en forme" onClick={() => editor.chain().focus().unsetAllMarks().run()}>Tₓ</button>
    </div>}</Show>
    <Show when={colorMenu()}>{position => <><div class="dismiss-layer" onClick={() => { setColorMenu(undefined); editor.view.focus(); }}/><div class="color-menu popover" role="menu" aria-label="Couleurs" style={{ left: `${position().x}px`, top: `${position().y}px` }} onKeyDown={e => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus(); e.preventDefault();
    }}>
      <For each={['color', 'background'] as const}>{kind => <>
        <div class="menu-label">{kind === 'color' ? 'Couleur du texte' : 'Couleur de fond'}</div>
        <For each={textColors}>{color => <button role="menuitemradio" aria-label={`${color.label}${kind === 'background' ? ' — fond' : ''}`} aria-checked={(revision(), (position().blockPos !== undefined ? editor.state.doc.nodeAt(position().blockPos!)?.attrs[kind] : editor.getAttributes('textColor')[kind]) || 'default') === color.id} onClick={() => applyColor(kind, color.id)}>
          <span aria-hidden="true" class="color-swatch" data-fotion-color={kind === 'color' ? color.id : 'default'} data-fotion-background={kind === 'background' ? color.id : 'default'} style={{ color: kind === 'color' ? color.text : 'inherit', 'background-color': kind === 'background' ? color.background : 'transparent' }}>A</span>
          {color.label}{kind === 'background' && color.id !== 'default' ? ' — fond' : ''}
          <Show when={(revision(), editor.getAttributes('textColor')[kind] || 'default') === color.id}><Check size={14} class="menu-end"/></Show>
        </button>}</For>
      </>}</For>
    </div></>}</Show>
    <Show when={mention()}>{position => <div id="page-mention-menu" class="mention-menu popover" role="listbox" aria-label="Mentionner une page" style={{ left: `${position().x}px`, top: `${position().y}px` }}>
      <For each={(['date', 'page', 'new'] as const).filter(kind => mentionOptions().some(option => option.kind === kind))}>{kind => <>
        <div class="menu-label">{kind === 'date' ? 'Date' : kind === 'page' ? 'Mentionner une page' : 'Nouvelle page'}</div>
        <For each={mentionOptions().filter(option => option.kind === kind)}>{option => { const i = () => mentionOptions().indexOf(option); return <button id={`page-mention-option-${i()}`} role="option" aria-selected={mentionChoice() === i()} classList={{ chosen: mentionChoice() === i() }} onMouseDown={e => e.preventDefault()} onMouseEnter={() => setMentionChoice(i())} onClick={() => void chooseMention(option)}>
          {option.kind === 'date' ? <><CalendarDays size={16}/><span>{formatDate(option.date)}</span></> : option.kind === 'page' ? <><span>{option.page.icon || '📄'}</span><span>{option.page.title || 'Sans titre'}</span></> : <><Plus size={16}/><span>Nouvelle sous-page « {option.title} »</span></>}
        </button>; }}</For>
      </>}</For>
      <Show when={!mentionOptions().length}><p class="empty-message">Aucune page correspondante.</p></Show>
    </div>}</Show>
    <Show when={slash()}>{position => <div class="slash-menu popover" style={{ left: `${position().x}px`, ...(position().above ? { bottom: `${position().y}px` } : { top: `${position().y}px` }) }} onMouseDown={e => e.preventDefault()}>
      <div class="slash-scroll" role="listbox" aria-label="Types de blocs">
        <For each={optionGroups()}>{group => <div role="group" aria-label={group.name || 'Résultats'}>
          <Show when={group.name}><div class="slash-group">{group.name}</div></Show>
          <For each={group.items}>{item => { const index = () => options().indexOf(item); return <button role="option" title={item.description} aria-selected={choice() === index()} classList={{ chosen: choice() === index() }} onMouseMove={() => setChoice(index())} onClick={() => apply(index())}>
            <span class="slash-icon" aria-hidden="true">{item.icon()}</span><span class="slash-label">{item.label}</span><Show when={item.shortcut}><span class="slash-shortcut" aria-hidden="true">{item.shortcut}</span></Show>
          </button>; }}</For>
        </div>}</For>
        <Show when={!options().length}><p class="slash-empty">Aucun résultat</p></Show>
      </div>
      <button class="slash-footer" onClick={() => { dismissedSlash = slash()!.from; setSlash(undefined); editor.view.focus(); }}><span>Fermer le menu</span><kbd>échap</kbd></button>
      <Show when={options()[choice()]}>{item => <div class="slash-preview" classList={{ left: position().x + 324 + 236 > window.innerWidth }} aria-hidden="true"><span class="slash-preview-icon">{item().icon()}</span><strong>{item().label}</strong><p>{item().description}</p><Show when={item().shortcut}><small>Raccourci : <kbd>{item().shortcut}</kbd> puis espace</small></Show></div>}</Show>
    </div>}</Show>
    <Show when={menuTarget()}>{rect => <div class="block-menu-target" style={{ left: `${rect().left}px`, top: `${rect().top}px`, width: `${rect().width}px`, height: `${rect().height}px` }}/>}</Show>
    <Show when={blockMenu()}>{position => <><div class="dismiss-layer" onClick={closeBlockMenu}/><Menu label="Options du bloc" class="block-menu" style={{ left: `${position().x}px`, top: `${position().y}px` }}>
      <MenuSearch label="Rechercher un type de bloc" placeholder="Rechercher des actions…" value={blockQuery()} onInput={value => { setBlockQuery(value); setTransform(true); }}/>
      <Show when={!transform()} fallback={<>
        <MenuItem icon={<ChevronRight size={14} class="back-chevron"/>} onClick={() => { setTransform(false); setBlockQuery(''); }}>Transformer en</MenuItem>
        <MenuDivider/>
        <div class="transform-options"><For each={filteredBlocks().filter(b => !['Séparateur', 'Tableau', 'Table des matières', 'Image'].includes(b.label) && !b.id.startsWith('columns'))}>{item => <MenuItem icon={item.icon()} disabled={!canTransform(item.label)} title={!canTransform(item.label) ? cannotTransform(item.label) : undefined} onClick={() => transformBlock(item.label, item.action)}>{item.label}</MenuItem>}</For></div>
      </>}>
        <MenuItem icon={<Trash2 size={16}/>} onClick={() => { const tr = removeBlock(editor.state, position().pos); if (tr) { editor.view.dispatch(tr); editor.view.focus(); } closeBlockMenu(); }}>Supprimer</MenuItem>
        {/* A block of a column (or a whole row): one item per column of its row, named by its first words. */}
        <Show when={editor.state.doc.nodeAt(position().pos)?.type.name === 'columns' ? { pos: position().pos, node: editor.state.doc.nodeAt(position().pos)! } : columnAt(editor.state, position().pos + 1)?.row}>{row => {
          const starts: number[] = []; row().node.forEach((_, offset) => starts.push(row().pos + 1 + offset));
          return <For each={starts}>{(start, index) => <MenuItem icon={<Columns2 size={16}/>} title={editor.state.doc.nodeAt(start)?.textContent.slice(0, 60)} onClick={() => { const tr = removeColumn(editor.state, start + 1); if (tr) editor.view.dispatch(tr); closeBlockMenu(); editor.view.focus(); }}>{`Supprimer la colonne ${index() + 1}`}</MenuItem>}</For>;
        }}</Show>
        <Show when={columnAt(editor.state, position().pos)}>{column => <For each={[['Déplacer la colonne à gauche', -1], ['Déplacer la colonne à droite', 1]] as const}>{([label, step]) =>
          <Show when={column().row.node.maybeChild(column().index + step)}><MenuItem icon={<Columns2 size={16}/>} onClick={() => { const tr = moveColumn(editor.state, position().pos, column().index + step); if (tr) editor.view.dispatch(tr); closeBlockMenu(); editor.view.focus(); }}>{label}</MenuItem></Show>}</For>}</Show>
        <MenuItem icon={<Copy size={16}/>} shortcut={`${modKey}+D`} onClick={() => { duplicateBlock(position().pos); closeBlockMenu(); }}>Dupliquer</MenuItem>
        <MenuItem icon={<Repeat2 size={16}/>} submenu onClick={() => setTransform(true)}>Transformer en</MenuItem>
        <Show when={linkedPage(position().pos)}>{linked => {
          const parent = () => props.pages.some(other => other.parent === linked().id && !other.trashed);
          return <MenuItem icon={<CornerUpRight size={16}/>} disabled={parent()} title={parent() ? 'Cette page a des sous-pages : déplacez-les d’abord.' : undefined} onClick={() => bringPageBack(position().pos)}>Réintégrer la page ici</MenuItem>;
        }}</Show>
        <Show when={editor.state.doc.nodeAt(position().pos)?.type.name === 'callout'}><MenuDivider/><MenuItem icon={<PaintRoller size={16}/>} submenu onClick={() => {
          const { pos, x, y } = position(); closeBlockMenu();
          setColorMenu({ from: pos + 1, to: pos + 1, blockPos: pos, x: Math.max(8, Math.min(x, window.innerWidth - 242)), y: Math.max(8, Math.min(y, window.innerHeight - 440)) });
          requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.color-menu button')?.focus());
        }}>Couleur</MenuItem></Show>
      </Show>
    </Menu></>}</Show>
    <Show when={linkDraft()}>{draft => <><div class="dismiss-layer" onClick={() => setLinkDraft(undefined)}/><form class="link-popover popover" style={{ left: `${draft().x}px`, top: `${draft().y}px` }} onSubmit={e => { e.preventDefault(); saveLink(); }}>
      <label for="link-url">Lien</label><div class="link-field"><Link size={16}/><input id="link-url" placeholder="Collez un lien…" value={draft().value} onInput={e => setLinkDraft({ ...draft(), value: e.currentTarget.value })}/><button type="submit" aria-label="Appliquer le lien"><Check size={16}/></button></div>
      <Show when={linkError()}><p class="field-error">{linkError()}</p></Show>
      <Show when={linkPages().length}><div class="link-page-options"><div class="menu-label">Pages de l’espace</div><For each={linkPages()}>{page => <button type="button" onClick={() => linkPage(page)}><span>{page.icon || '📄'}</span><span>{page.title || 'Sans titre'}</span></button>}</For></div></Show>
      <Show when={pageIdFromHref(draft().value)}><button type="button" onClick={() => { const id = pageIdFromHref(draft().value); if (id) props.onOpenPage(id); setLinkDraft(undefined); }}>Ouvrir la page liée</button></Show>
      <Show when={draft().existing}>
        <Show when={webLink(draft().value)}>{href => <><button type="button" onClick={() => { setLinkDraft(undefined); openWeb(href()); }}>Ouvrir le lien</button><button type="button" onClick={() => { setLinkDraft(undefined); copyWeb(href()); }}>Copier le lien</button></>}</Show>
        <button type="button" onClick={() => { setLinkDraft({ ...draft(), value: '' }); saveLink(); }}>Supprimer le lien</button>
      </Show>
    </form></>}</Show>
    <Show when={dateEdit() && dateNode()}><div class="dismiss-layer" onClick={() => { setDateEdit(undefined); editor.view.focus(); }}/><Menu label="Modifier la date" class="date-popover" style={{ position: 'fixed', left: `${dateEdit()!.x}px`, top: `${dateEdit()!.y}px` }}>
      <label class="date-field"><CalendarDays size={16}/><input type="date" aria-label="Date" value={(dateNode()!.attrs.date as string).slice(0, 10)} onInput={e => e.currentTarget.value && updateDate({ day: e.currentTarget.value })}/></label>
      <Show when={dateNode()!.attrs.reminder}><label class="date-field"><AlarmClock size={16}/><input type="time" aria-label="Heure du rappel" value={(dateNode()!.attrs.date as string).slice(11, 16)} onInput={e => e.currentTarget.value && updateDate({ time: e.currentTarget.value })}/></label></Show>
      <MenuDivider/>
      <Switch checked={!!dateNode()!.attrs.reminder} onChange={reminder => updateDate({ reminder })}>Rappel</Switch>
      <MenuItem icon={<Trash2 size={16}/>} onClick={() => { const edit = dateEdit()!; editor.chain().focus().deleteRange({ from: edit.pos, to: edit.pos + 1 }).run(); setDateEdit(undefined); }}>Supprimer</MenuItem>
    </Menu></Show>
    <Show when={pagePicker()}>{picker => <><div class="dismiss-layer" onClick={() => { setPagePicker(undefined); editor.view.focus(); }}/><Menu label={({ link: 'Lien vers une page', move: 'Déplacer vers', view: 'Vue liée de base de données' })[picker().purpose]} class="page-picker" style={{ position: 'fixed', left: `${picker().x}px`, top: `${picker().y}px` }} onKeyDown={e => { if (e.key !== 'Enter') return; if (pickerPages()[0]) { e.preventDefault(); void pickPage(pickerPages()[0]); } else if (picker().purpose === 'move') { e.preventDefault(); void moveToNewPage(); } }}>
      <MenuSearch autofocus label="Rechercher une page" placeholder={({ link: 'Lien vers une page…', move: 'Déplacer le bloc vers…', view: 'Choisir une base de données…' })[picker().purpose]} value={picker().query} onInput={query => setPagePicker({ ...picker(), query })}/>
      <For each={pickerPages()}>{page => <MenuItem icon={<span>{page.icon || '📄'}</span>} onClick={() => void pickPage(page)}>{page.title || 'Sans titre'}</MenuItem>}</For>
      <Show when={!pickerPages().length && picker().purpose !== 'move'}><p class="empty-message">Aucune page trouvée.</p></Show>
      {/* A new sub-page of this one, named by the search, receives the block (Notion's « Nouvelle page » in Move to). */}
      <Show when={picker().purpose === 'move'}><MenuItem icon={<Plus size={16}/>} onClick={() => void moveToNewPage()}>{picker().query.trim() ? `Nouvelle page « ${picker().query.trim()} »` : 'Nouvelle page'}</MenuItem></Show>
    </Menu></>}</Show>
    <Show when={emojiAt()}>{position => <><div class="dismiss-layer" onClick={() => { setEmojiAt(undefined); editor.view.focus(); }}/><EmojiPicker label="Insérer un emoji" style={{ position: 'fixed', left: `${position().x}px`, top: `${position().y}px` }} onPick={emoji => { setEmojiAt(undefined); editor.chain().focus().insertContent(emoji).run(); }}/></>}</Show>
    <Show when={mediaDraft()}>{draft => <MediaDialog kind={draft().kind} onClose={() => { setMediaDraft(undefined); editor.view.focus(); }} onSubmit={result => { const { kind, pos, replace } = draft(); setMediaDraft(undefined); insertMedia(kind, pos, result, replace); }}/>}</Show>
    <Show when={ready() && props.editable && (revision(), editor?.isActive('table'))}><div class="table-tools" role="toolbar" aria-label="Modifier le tableau">
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().addRowAfter().run()}><Plus size={13}/>Ligne</button>
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().addColumnAfter().run()}><Plus size={13}/>Colonne</button>
      <For each={[['row', -1, '↑', 'Monter la ligne'], ['row', 1, '↓', 'Descendre la ligne'], ['column', -1, '←', 'Déplacer la colonne à gauche'], ['column', 1, '→', 'Déplacer la colonne à droite']] as const}>{([axis, direction, arrow, label]) =>
        <button aria-label={label} title={label} onMouseDown={e => e.preventDefault()} onClick={() => { const tr = moveInTable(editor.state, axis, direction); if (tr) editor.view.dispatch(tr); editor.view.focus(); }}>{arrow}</button>}</For>
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeaderRow().run()}>Ligne d’en-tête</button>
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().toggleHeaderColumn().run()}>Colonne d’en-tête</button>
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().deleteRow().run()}>Supprimer la ligne</button>
      <button onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().deleteColumn().run()}>Supprimer la colonne</button>
    </div></Show>
  </>;
}
