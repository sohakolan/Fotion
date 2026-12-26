import { normalizeSearch, pageIdFromHref } from './page-links';
import { Marked, type Token } from 'marked';
import type { Page } from '../models/page';

// Tiptap registers custom tokenizers on the shared marked instance. Keep indexing independent.
const markdown = new Marked({ gfm: true });
// Long runs of * or _ (FM-009): read as text at once, as the editor does (`longDelimiterRuns` in FotionMark;
// repeated here, the pages module depends on nothing else).
markdown.use({ tokenizer: { emStrong(src: string) { const run = src.match(/^(?:\*{50,}|_{50,})/); return run ? { type: 'text', raw: run[0], text: run[0] } : false; } } as never });

/** `wiki`: titles an Obsidian wiki link `[[Titre]]` points to (last path segment, alias and heading left out), normalized. */
type Entry = { content: string; text: string; normalized: string; links: Set<string>; wiki: Set<string> };
/** The page title a wiki link names: `[[Dossier/Titre#Section|texte]]` → « titre ». */
export const wikiTarget = (inner: string) => normalizeSearch(inner.split('|')[0].split('#')[0].split('/').pop()!.trim());
export class PageIndex {
  private entries = new Map<string, Entry>();
  /** Pages whose text changed since they were indexed (or never were). */
  stale(pages: Page[]) { return pages.filter(page => this.entries.get(page.id)?.content !== page.content).length; }
  /**
   * Indexes the pages whose text changed. With a `deadline` (a `performance.now()` time), stops once it has passed so a
   * large vault is indexed in slices between frames (FN-321); `stale()` then tells what is left.
   */
  update(pages: Page[], deadline = Infinity) {
    const ids = new Set(pages.map(page => page.id));
    for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id);
    for (const page of pages) {
      if (this.entries.get(page.id)?.content === page.content) continue;
      if (performance.now() > deadline) break;
      const links = new Set<string>(), wiki = new Set<string>(), parts: string[] = [];
      const visit = (token: Token) => {
        if (token.type === 'link') { const id = pageIdFromHref(token.href); if (id) links.add(id); }
        if (['code', 'codespan', 'image'].includes(token.type) || (token.type === 'text' && !token.tokens?.length)) parts.push('text' in token ? token.text : '');
        // Wiki links are read from text only: one written inside code is an example, not a link.
        if (token.type === 'text' && !token.tokens?.length) for (const match of token.text.matchAll(/\[\[([^\]\n]+)\]\]/g)) wiki.add(wikiTarget(match[1]));
        if (token.type === 'html') {
          if (/^\s*<details[\s>]/.test(token.text)) markdown.walkTokens(markdown.lexer(token.text.replace(/<summary><h([123])>([\s\S]*?)<\/h\1><\/summary>/g, '<summary>$2</summary>').replace(/<\/?(?:details|summary)\b[^>]*>/g, '\n')), visit);
          else if (/^\s*<table[\s>]/.test(token.text)) {
            const table = new DOMParser().parseFromString(token.text, 'text/html');
            table.querySelectorAll('script,style').forEach(element => element.remove());
            for (const link of table.querySelectorAll('a[href]')) {
              if (link.closest('pre,code')) continue;
              const id = pageIdFromHref(link.getAttribute('href') || '');
              if (id) links.add(id);
            }
            for (const cell of table.querySelectorAll('td,th')) parts.push(cell.textContent || '');
          }
          else parts.push(token.text.replace(/<[^>]*>/g, ' '));
        }
      };
      markdown.walkTokens(markdown.lexer(page.content), visit);
      const text = parts.join(' ').replace(/\s+/g, ' ').normalize('NFC').trim();
      this.entries.set(page.id, { content: page.content, text, normalized: normalizeSearch(text), links, wiki });
    }
    return this;
  }
  search(pages: Page[], query: string, options: { titleOnly?: boolean } = {}) {
    const needle = normalizeSearch(query.trim()), terms = needle.split(/\s+/).filter(Boolean);
    return pages.filter(page => !page.trashed).map(page => {
      const title = normalizeSearch(page.title), entry = this.entries.get(page.id);
      const content = options.titleOnly ? '' : entry?.normalized || '';
      if (!terms.every(term => title.includes(term) || content.includes(term))) return null;
      const score = !needle ? 0 : title === needle ? 100 : title.startsWith(needle) ? 80 : title.includes(needle) ? 60 : terms.filter(term => title.includes(term)).length * 10;
      const text = entry?.text || '';
      const match = terms.map(term => content.indexOf(term)).filter(index => index >= 0).sort((a, b) => a - b)[0] ?? 0;
      const start = Math.max(0, match - 45);
      const excerpt = `${start ? '…' : ''}${text.slice(start, start + 160)}${text.length > start + 160 ? '…' : ''}`;
      return { page, score, excerpt };
    }).filter(result => result !== null).sort((a, b) => b.score - a.score || b.page.updated.localeCompare(a.page.updated) || a.page.title.localeCompare(b.page.title));
  }
  backlinks(pages: Page[], id: string) {
    const title = normalizeSearch(pages.find(page => page.id === id)?.title ?? '');
    return pages.filter(page => !page.trashed && page.id !== id && (this.entries.get(page.id)?.links.has(id) || (!!title && this.entries.get(page.id)?.wiki.has(title))));
  }
}

/** A text cut into what matches a word of the search and what does not, case and accents aside, as `search` compares. */
export function searchParts(text: string, query: string): { text: string; match: boolean }[] {
  const terms = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean), chars = [...text.normalize('NFC')];
  // Which character each normalized one comes from: « œ » or « ß » may not keep their length.
  const from: number[] = [];
  const plain = chars.map((char, i) => { const out = normalizeSearch(char); for (let n = 0; n < out.length; n++) from.push(i); return out; }).join('');
  const hit = new Set<number>();
  for (const term of terms) for (let at = plain.indexOf(term); at >= 0; at = plain.indexOf(term, at + term.length)) for (let n = 0; n < term.length; n++) hit.add(from[at + n]);
  const parts: { text: string; match: boolean }[] = [];
  chars.forEach((char, i) => { const last = parts.at(-1); if (last && last.match === hit.has(i)) last.text += char; else parts.push({ text: char, match: hit.has(i) }); });
  return parts;
}

export type RecencyGroup = 'Aujourd’hui' | 'Hier' | '7 derniers jours' | '30 derniers jours' | 'Plus ancien';
/** Date buckets used by Notion's search when no query is typed, in the viewer's local calendar. */
export function recencyGroup(updated: string, now = new Date()): RecencyGroup {
  const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(now) - day(new Date(updated))) / 86_400_000);
  return days <= 0 ? 'Aujourd’hui' : days === 1 ? 'Hier' : days < 7 ? '7 derniers jours' : days < 30 ? '30 derniers jours' : 'Plus ancien';
}

