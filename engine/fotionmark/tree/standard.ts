import { parseBlocks, type FotionNode } from './document.ts';

/** Inline Fotion forms as plain Markdown, outside code fences only: colour spans and dates keep their text. */
function plainInline(text: string): string {
  let fence: string | undefined;
  return text.split('\n').map(line => {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (fence) { if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined; return line; }
    if (marker) { fence = marker; return line; }
    return line
      .replace(/<span data-fotion-color="[^"]*"[^>]*>([\s\S]*?)<\/span>/g, '$1')
      .replace(/<time datetime="[^"]*"[^>]*>([^<]*)<\/time>/g, '$1')
      .replace(/<nav data-fotion-toc><\/nav>/g, '')
      .replace(/ ?<!-- fotion:(?:callout|image) [^>]*-->/g, '')
      .replace(/(\]\(\.\/[^\s)]+) "fotion:page"\)/g, '$1)');
  }).join('\n');
}

const link = (text: string, href: string) => `[${text.replace(/[[\]\\]/g, '\\$&')}](${/[\s()]/.test(href) ? `<${href}>` : href})`;

/**
 * A page as Markdown any tool reads (GitHub, a Markdown editor): FotionMark blocks become their readable form —
 * media, embeds, bookmarks and files a link, columns and indents their content one after another, a link to a page
 * a link — and nothing written is lost: an unknown block stays as written (FM-095, FN-287).
 */
export function standardMarkdown(body: string, titleOf: (pageId: string) => string | undefined = () => undefined): string {
  const write = (nodes: FotionNode[]): string => nodes.map(node => {
    if (node.type === 'markdown') return plainInline(node.text);
    const a = node.attributes;
    switch (node.name) {
      case 'video': return link(a.name || 'Vidéo', a.src ?? '');
      case 'audio': return link(a.name || 'Audio', a.src ?? '');
      case 'pdf': return link(a.name || 'Document PDF', a.src ?? '');
      case 'file': return link(a.name || (a.src ?? '').split('/').pop() || 'Fichier', a.src ?? '');
      case 'embed': return link(a.url ?? '', a.url ?? '');
      case 'bookmark': return `${link(a.title || a.url || '', a.url ?? '')}${a.description ? ` — ${a.description}` : ''}`;
      case 'link-to-page': return link(titleOf(a.page ?? '') || node.label || 'Page', `./${a.page ?? ''}`);
      case 'database-view': return link(`Base « ${titleOf(a.src ?? '') || node.label || 'sans titre'} »`, `./${a.src ?? ''}`);
      case 'breadcrumb': return '';
      case 'button': return node.label ? `**${node.label}**` : '';
      case 'database-views': case 'columns': case 'column': case 'indent': case 'synced': return node.type === 'block' ? write(node.children) : '';
      default: return null;
    }
  }).map((text, index) => text ?? stringifyRaw(nodes[index])).filter(text => text.trim()).join('\n\n');
  return write(parseBlocks(body)).replace(/\n{3,}/g, '\n\n').trim();
}

/** An unknown block as it was written (its own FotionMark text). */
function stringifyRaw(node: FotionNode): string {
  if (node.type === 'markdown') return node.text;
  const attributes = Object.entries(node.attributes).map(([key, value]) => value === '' ? key : `${key}="${value.replace(/["\\]/g, '\\$&')}"`).join(' ');
  const head = `${node.name}${node.label !== undefined ? `[${node.label}]` : ''}${attributes ? `{${attributes}}` : ''}`;
  return node.type === 'leaf' ? `::${head}` : `:::${head}\n${node.children.map(stringifyRaw).join('\n\n')}\n:::`;
}
