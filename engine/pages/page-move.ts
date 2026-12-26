import type { Page } from '../models/page';
import { pageIdFromHref } from './page-links';
export type PagePlacement = 'before' | 'after' | 'inside' | 'root';
export const byOrder = (a: Page, b: Page) => (a.order ?? 0) - (b.order ?? 0);

export function planPageMove(pages: Page[], id: string, targetId: string | null, placement: PagePlacement) {
  const page = pages.find(p => p.id === id && !p.trashed);
  const target = pages.find(p => p.id === targetId && !p.trashed);
  if (!page || id === targetId || (placement !== 'root' && !target)) return [];
  const parent = placement === 'root' ? null : placement === 'inside' ? target!.id : target!.parent;
  let ancestor = parent;
  const visited = new Set([id]);
  while (ancestor) {
    if (visited.has(ancestor)) return [];
    visited.add(ancestor);
    ancestor = pages.find(p => p.id === ancestor)?.parent ?? null;
  }
  const peers = pages.filter(p => !p.trashed && p.id !== id && p.parent === parent).sort(byOrder);
  const index = target ? peers.findIndex(p => p.id === target.id) : -1;
  const at = placement === 'before' ? index : placement === 'after' ? index + 1 : peers.length;
  if (at < 0) return [];
  // A rank between its two neighbours: only the moved page's file is written, however many pages are beside it.
  const low = peers[at - 1]?.order ?? 0, high = peers[at]?.order ?? 0;
  const order = !peers[at] ? low + 1024 : !peers[at - 1] ? high - 1024 : Math.floor((low + high) / 2);
  if (at === 0 || at === peers.length || (order > low && order < high)) return [{ id, parent, order }];
  // No room left between them (or pages that never had a rank): ranks are given again, writing only those that change.
  peers.splice(at, 0, page);
  return peers.map((p, i) => ({ id: p.id, parent, order: (i + 1) * 1024 })).filter((p, i) => p.id === id || p.order !== peers[i].order);
}

/** Every page under a page, at any depth (its sub-pages, theirs…, database rows included); safe against cycles. */
export function descendantIds(pages: readonly Pick<Page, 'id' | 'parent'>[], id: string): string[] {
  const out: string[] = [], seen = new Set([id]);
  const walk = (parent: string) => { for (const page of pages) if (page.parent === parent && !seen.has(page.id)) { seen.add(page.id); out.push(page.id); walk(page.id); } };
  walk(id);
  return out;
}

/**
 * A file name a page can take in an export: no path signs, never empty, and no leading or trailing dots — a page
 * titled « .. » made a folder « .. » whose sub-pages were extracted outside the archive's folder (zip slip); « .x »
 * would be hidden, « x. » is refused by Windows.
 */
const fileName = (title: string) => title.replace(/[/\\:*?"<>|\x00-\x1f]/g, '-').trim().replace(/^[.\s]+|[.\s]+$/g, '') || 'Sans titre';
const encodePath = (path: string) => path.split('/').map(part => encodeURIComponent(part)).join('/');

/** A page of an archive as other pages name it: its path from the top, as an id names a file of the vault; encoded, it holds no space nor quote. */
const archiveId = (path: string) => encodePath(path).replace(/[!'()*]/g, sign => `%${sign.charCodeAt(0).toString(16).toUpperCase()}`);

type Refs = Pick<Page, 'content' | 'database' | 'values'>;
/**
 * A page whose references to other pages, written as ids, are changed by `to` (undefined: left as it is): directives
 * (database views, page links, synced blocks, buttons), a database's relations, order and actions, and the relations of
 * a row, read with the schema of its database. Texts that merely look like an id, and code, are not touched.
 */
export function mapPageRefs(page: Refs, base: Page['database'], to: (id: string) => string | undefined): Refs {
  const exact = (value: unknown): unknown => typeof value === 'string' ? to(value) ?? value : Array.isArray(value) ? value.map(exact) : value;
  const words = (text: string) => text.replace(/[^\s"',={}()[\]\\#]+\.md(?=$|[\s"',={}()[\]\\#])/g, id => to(id) ?? id);
  // A quoted id may hold spaces; other quoted texts (a filter) hold ids among their words.
  const inText = (text: string) => text.split(/("[^"\\\n]+\.md")/).map((part, i) => { const id = i % 2 ? to(part.slice(1, -1)) : undefined; return id ? `"${id}"` : words(part); }).join('');
  let fence = '';
  const content = page.content.split('\n').map(line => {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (mark) { if (!fence) fence = mark; else if (mark.startsWith(fence)) fence = ''; return line; }
    return !fence && /^\s*:{2,}[a-z]/.test(line) ? inText(line) : line;
  }).join('\n');
  const walk = (value: unknown, key = ''): unknown => key === 'target' || key === 'order' ? exact(value)
    : (key === 'do' || key === 'filter') && typeof value === 'string' ? inText(value)
    : Array.isArray(value) ? value.map(item => walk(item)) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, item]) => [name, walk(item, name)])) : value;
  const properties = Array.isArray(base?.properties) ? base.properties as ({ id?: unknown; type?: unknown } | null)[] : [];
  const relations = new Set(properties.filter(property => property?.type === 'relation').map(property => property!.id));
  return {
    content,
    ...(page.database ? { database: walk(page.database) as Refs['database'] } : {}),
    ...(page.values ? { values: Object.fromEntries(Object.entries(page.values).map(([key, value]) => [key, relations.has(key) ? exact(value) : value])) } : {}),
  };
}

/** Front matter of an exported page: all the vault keeps but its place, given by the folders. JSON is valid YAML. */
function frontMatter(page: Pick<Page, 'title' | 'icon'> & Partial<Page>) {
  const { title, icon, favorite, cover, coverPosition, order, fullWidth, smallText, font, locked, backlinks, template, created, database, values } = page;
  const set = { title, icon, order, created, coverPosition, database, favorite: favorite || undefined, cover: cover || undefined, fullWidth: fullWidth || undefined, smallText: smallText || undefined, locked: locked || undefined, template: template || undefined, font: font === 'default' ? undefined : font, backlinks: backlinks === 'popover' ? undefined : backlinks, ...values };
  return Object.entries(set).filter(([, value]) => value !== undefined).map(([key, value]) => `${/^[A-Za-z_][\w-]*$/.test(key) ? key : JSON.stringify(key)}: ${JSON.stringify(value)}\n`).join('');
}

/**
 * A page and its sub-pages as files to archive (Notion-like): `Titre.md`, sub-pages in a folder `Titre/`,
 * attachments under `attachments/` at the root. Links between exported pages and to attachments become relative
 * paths; other links stay as they are. Everything else the vault keeps (properties, databases, covers…) is written in
 * the front matter, with the ids of exported pages as paths in the archive. Trashed pages are left out. Returns the files and the attachments to add.
 * With several roots (every top-level page), the whole workspace is exported the same way.
 */
export function exportTree(pages: readonly (Pick<Page, 'id' | 'title' | 'icon' | 'parent' | 'content' | 'trashed' | 'order'> & Partial<Page>)[], rootIds: string | readonly string[]) {
  // A fixed order (sidebar order, then id) makes two exports of the same vault the same archive, byte for byte.
  const sorted = (list: readonly (typeof pages)[number][]) => [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  // Several roots (a whole workspace) share the top folder, with distinct names and links between them.
  const roots = (typeof rootIds === 'string' ? [rootIds] : rootIds).flatMap(id => pages.filter(page => page.id === id));
  if (!roots.length) return { files: [], attachments: [] as string[] };
  const root = roots[0];
  const paths = new Map<string, string>(), order: string[] = [];
  const place = (page: typeof root, folder: string) => {
    const taken = new Set([...paths.values()].filter(path => path.startsWith(folder)).map(path => path.slice(folder.length)));
    let name = fileName(page.title); for (let n = 2; taken.has(`${name}.md`); n++) name = `${fileName(page.title)} ${n}`;
    paths.set(page.id, `${folder}${name}.md`); order.push(page.id);
    for (const child of sorted(pages.filter(other => other.parent === page.id && !other.trashed))) place(child, `${folder}${name}/`);
  };
  for (const each of roots) place(each, '');
  const attachments = new Set<string>();
  const files = order.map(id => {
    const source = pages.find(p => p.id === id)!, base = pages.find(p => p.id === source.parent)?.database;
    const page = { ...source, ...mapPageRefs(source, base, target => paths.has(target) ? archiveId(paths.get(target)!) : undefined) };
    // Files shown other than by a link (a video, a cover, a Files property) keep their path from the top of the archive.
    for (const [link] of `${page.content}\n${page.cover ?? ''}\n${JSON.stringify(page.values ?? {})}`.matchAll(/(?<![/\w])attachments\/[^/\s"\\)}\]]+/g)) attachments.add(link);
    const path = paths.get(id)!, up = '../'.repeat(path.split('/').length - 1);
    const content = page.content.replace(/\]\(([^)\s]+)\)/g, (whole, link: string) => {
      const target = pageIdFromHref(link);
      if (target && paths.has(target)) {
        const from = path.split('/').slice(0, -1), to = paths.get(target)!.split('/');
        let common = 0; while (common < from.length && from[common] === to[common]) common++;
        return `](${encodePath([...from.slice(common).map(() => '..'), ...to.slice(common)].join('/'))})`;
      }
      if (/^attachments\/[^/\s]+$/.test(link)) { attachments.add(link); return `](${up}${link})`; }
      return whole;
    });
    return { path, text: `---\n${frontMatter(page)}---\n\n${content}` };
  });
  return { files, attachments: [...attachments].sort() };
}
