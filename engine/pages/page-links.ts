// Word segmentation follows the locale rules of Intl, so accents, apostrophes and CJK text are counted correctly.
/** Characters as a reader counts them: one per grapheme (an emoji or an accented letter is one), spaces included, line breaks not. */
export const countCharacters = (text: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text.replace(/\n/g, ''))].length;
export const countWords = (text: string) => [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)].filter(part => part.isWordLike).length;
export const normalizeSearch = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
export function pageIdFromHref(href: string): string | null {
  try {
    const id = decodeURIComponent(href.split(/[?#]/, 1)[0].replace(/^\.\//, ''));
    return id.endsWith('.md') && !id.startsWith('.') && !/[/\\:\x00-\x1f]/.test(id) && id.length <= 220 ? id : null;
  } catch { return null; }
}
export const pageHref = (id: string) => `./${encodeURIComponent(id)}`;

/**
 * The first lines of a page as plain text, for a gallery card: directives, comments, HTML tags, block markers
 * (`#`, `-`, `>`, `[ ]`, `1.`) and inline marks are dropped.
 * shortcut: line-based, so multi-line HTML can leak through; switch to the marked lexer (as PageIndex) if previews look wrong.
 */
export function previewText(content: string, lines = 6): string {
  return content.split('\n')
    .filter(line => !/^\s*(:{2,}|<!--|```|\|?\s*-{3,})/.test(line))
    .map(line => line.replace(/<[^>]*>/g, '').replace(/^\s*(#{1,6}\s+|>\s*(\[![A-Z]+\]\s*)?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|\*|_|~~|`)/g, '').trim())
    .filter(Boolean).slice(0, lines).join('\n');
}

/**
 * The image a page cover shows, when the cover is an image rather than one of the built-in ones: a file imported
 * into the vault (`attachments/…`, served from the site root) or an http(s) address. Undefined for built-in covers.
 */
export function coverImage(cover: string): string | undefined {
  if (/^attachments\/[^/\\\s.][^/\\\s]{0,199}$/.test(cover)) return `/${cover}`;
  return /^https?:\/\/[^\s]+$/i.test(cover) ? cover : undefined;
}

/**
 * Where a relative link of an imported file leads, as a path inside the imported folder: `../img/a%20b.png`
 * written in `Notes/Jour.md` → `img/a b.png`. Undefined for web addresses, anchors and paths leaving the folder.
 */
export function resolveImportLink(fromFile: string, link: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith('#') || link.startsWith('/')) return undefined;
  let target: string; try { target = decodeURIComponent(link.split('#')[0]); } catch { target = link.split('#')[0]; }
  const parts = fromFile.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '..') { if (!parts.length) return undefined; parts.pop(); }
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/') || undefined;
}

/**
 * Files of `attachments/` no page refers to any more (FN-313): not in any page's text, cover or property values,
 * trashed pages included (they may come back). A path written percent-encoded counts too.
 */
export function unusedAttachments<T extends { path: string }>(files: readonly T[], pages: readonly { content: string; cover?: string; values?: Record<string, unknown> }[]): T[] {
  const written = pages.map(page => `${page.content}\n${page.cover ?? ''}\n${JSON.stringify(page.values ?? {})}`).join('\n');
  const text = `${written}\n${(() => { try { return decodeURIComponent(written); } catch { return ''; } })()}`;
  return files.filter(file => !text.includes(file.path));
}
