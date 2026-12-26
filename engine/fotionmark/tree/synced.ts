import { parseDirective, serializeContainer, type Attributes } from '../syntax/directives.ts';
import { parseBlocks, type FotionNode } from './document.ts';

type Source = { id: string; content: string };
export interface SyncedBlock { key: string; original: boolean; body: string; start: number; raw: string; attributes: Attributes; label?: string }

const generated = /^s-[a-z0-9]{10}$/;
export const newSyncedId = () => `s-${Array.from(crypto.getRandomValues(new Uint8Array(10)), byte => (byte % 36).toString(36)).join('')}`;

/**
 * What the original and its copies have in common. A generated id is unique in the vault, so it still names the
 * block after a move to another page; an id written by hand (`intro`) only counts with its page.
 */
export function syncedKey(pageId: string, attributes: Attributes): string | undefined {
  const at = attributes.src?.lastIndexOf('#') ?? -1;
  const [page, id] = attributes.src === undefined ? [pageId, attributes.id] : at > 0 ? [attributes.src.slice(0, at), attributes.src.slice(at + 1)] : [];
  return !id ? undefined : generated.test(id) ? id : `${page}#${id}`;
}

/**
 * The synced blocks of a page, in order. One inside another is part of its content and is not followed: a block
 * holding a copy of itself would grow without end.
 * shortcut: blocks inside a list item, a quote or a callout are not seen, follow them if people sync there.
 */
export function syncedBlocks(pageId: string, content: string): SyncedBlock[] {
  if (!content.includes(':::synced')) return [];
  const starts = [0], out: SyncedBlock[] = [];
  for (let at = content.indexOf('\n'); at >= 0; at = content.indexOf('\n', at + 1)) starts.push(at + 1);
  const visit = (nodes: FotionNode[]) => { for (const node of nodes) {
    if (node.type !== 'block') continue;
    if (node.name !== 'synced') { visit(node.children); continue; }
    const start = starts[node.line! - 1], directive = parseDirective(content.slice(start)), key = syncedKey(pageId, node.attributes);
    if (key && directive?.kind === 'container' && directive.name === 'synced') out.push({ key, original: node.attributes.src === undefined, body: directive.body, start, raw: directive.raw, attributes: node.attributes, label: node.label });
  } };
  visit(parseBlocks(content));
  return out;
}

/** The original of a block among the pages, and the page it is in. */
export function syncedOriginal(pages: readonly Source[], key: string): (SyncedBlock & { page: string }) | undefined {
  for (const page of pages) {
    const block = syncedBlocks(page.id, page.content).find(block => block.original && block.key === key);
    if (block) return { ...block, page: page.id };
  }
  return undefined;
}

/**
 * The other pages to rewrite after an edit, with their new content; the rest of each page keeps its bytes.
 * Only a block that was there and changed is passed on: one just pasted, or that already differed, overwrites nothing.
 */
export function syncedChanges(pages: readonly Source[], pageId: string, before: string, after: string): Map<string, string> {
  const changes = new Map<string, string>(), edited = new Map<string, string>(), known = new Map(syncedBlocks(pageId, before).map(block => [block.key, block.body]));
  if (!known.size) return changes;
  for (const block of syncedBlocks(pageId, after)) if (!edited.has(block.key) && known.has(block.key) && known.get(block.key) !== block.body) edited.set(block.key, block.body);
  if (!edited.size) return changes;
  for (const page of pages) {
    if (page.id === pageId) continue;
    let content = page.content;
    for (const block of syncedBlocks(page.id, content).reverse()) {
      const body = edited.get(block.key);
      if (body !== undefined && body !== block.body) content = content.slice(0, block.start) + serializeContainer('synced', block.attributes, body, block.label) + content.slice(block.start + block.raw.length);
    }
    if (content !== page.content) changes.set(page.id, content);
  }
  return changes;
}
