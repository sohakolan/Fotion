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
  peers.splice(at, 0, page);
  return peers.map((p, i) => ({ id: p.id, parent, order: (i + 1) * 1024 }));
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

/**
 * A page and its sub-pages as files to archive (Notion-like): `Titre.md`, sub-pages in a folder `Titre/`,
 * attachments under `attachments/` at the root. Links between exported pages and to attachments become relative
 * paths; other links stay as they are. Trashed pages are left out. Returns the files and the attachments to add.
 * With several roots (every top-level page), the whole workspace is exported the same way.
 */
export function exportTree(pages: readonly Pick<Page, 'id' | 'title' | 'icon' | 'parent' | 'content' | 'trashed' | 'order'>[], rootIds: string | readonly string[]) {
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
    const page = pages.find(p => p.id === id)!, path = paths.get(id)!, up = '../'.repeat(path.split('/').length - 1);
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
    return { path, text: `---\ntitle: ${JSON.stringify(page.title)}\nicon: ${JSON.stringify(page.icon)}\n---\n\n${content}` };
  });
  return { files, attachments: [...attachments].sort() };
}
