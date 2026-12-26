/** What only serves to edit: left out of an exported page. */
const editing = ['.page-customize', '.new-subpage', '.backlinks', '.cover-actions', '.code-toolbar', '.code-language-menu', '.image-controls', '.image-controls-below', '.image-resize', '.button-edit', '.math-editor',
  '.database-tools', '.database-view-add', '.database-chip-add', '.database-select', '.database-selection', '.database-resize', '.database-row-actions', '.database-row-menu', '.database-add', '.database-new-row', '.database-calc-button.empty',
  '.database-column-hide', '.database-column-add', '.database-group-add', '.database-calendar-add', '.database-files-edit', '.database-template-banner', 'input[type="file"]'].join(', ');
const dataUrl = async (url: string) => {
  const response = await fetch(url); if (!response.ok) throw new Error(url);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob); });
};
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The app's styles as text; fonts are written in only for a page that shows formulas, the only ones to use them. */
async function styles(fonts: boolean) {
  const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules].map(rule => ({ rule, base: sheet.href ?? document.baseURI })));
  return (await Promise.all(rules.map(async ({ rule, base }) => {
    if (!(rule instanceof CSSFontFaceRule)) return rule.cssText;
    const file = /url\("?([^")]+\.woff2[^")]*)"?\)/.exec(rule.cssText)?.[1];
    if (!fonts || !file) return '';
    try { return rule.cssText.replace(/src:[^;]+;/, `src: url("${await dataUrl(new URL(file, base).href)}") format("woff2");`); } catch { return ''; }
  }))).join('\n').replace(/<\/style/gi, '<\\/style');
}

/** A page as it is shown, in one HTML file that needs nothing else: styles and the vault's images inside, no script, light theme. */
export async function pageToHtml(shown: readonly HTMLElement[], title: string): Promise<string> {
  const copies = await Promise.all(shown.map(async element => {
    const copy = element.cloneNode(true) as HTMLElement;
    // A copy keeps the fields' attributes, not what was typed in them: written as text, in the same order.
    const typed = element.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
    copy.querySelectorAll('input, textarea, select').forEach((field, index) => {
      const source = typed[index];
      if (source instanceof HTMLInputElement && (source.type === 'checkbox' || source.type === 'radio')) { field.toggleAttribute('checked', source.checked); field.setAttribute('disabled', ''); return; }
      if (source instanceof HTMLInputElement && source.type === 'file') return;
      const text = document.createElement(field.classList.contains('page-title') ? 'h1' : 'span');
      text.className = field.className; text.textContent = source.value; field.replaceWith(text);
    });
    // Rows a view has not loaded are not there: the export says how many.
    copy.querySelectorAll('.database-load-more').forEach(more => { const note = document.createElement('p'); note.className = 'export-note'; const left = Number(/\d+/.exec(more.textContent ?? '')?.[0]); note.textContent = left > 1 ? `${left} autres pages non affichées` : '1 autre page non affichée'; more.replaceWith(note); });
    copy.querySelectorAll(editing).forEach(node => node.remove());
    copy.querySelectorAll('.code-caption, figcaption').forEach(caption => { if (!caption.textContent?.trim()) caption.remove(); });
    copy.querySelectorAll('details').forEach(details => { details.open = true; });
    copy.querySelectorAll('[contenteditable], [draggable], [tabindex]').forEach(node => { node.removeAttribute('contenteditable'); node.removeAttribute('draggable'); node.removeAttribute('tabindex'); });
    // A link to another page of the vault leads nowhere from this file.
    copy.querySelectorAll('a[href]').forEach(link => { if (/^(\.\/|#|\/)/.test(link.getAttribute('href')!)) link.removeAttribute('href'); });
    await Promise.all([...copy.querySelectorAll('img')].map(async image => {
      const source = new URL(image.getAttribute('src') ?? '', document.baseURI);
      image.removeAttribute('srcset'); image.removeAttribute('loading');
      if (source.origin === location.origin) try { image.src = await dataUrl(source.href); } catch { image.removeAttribute('src'); }
    }));
    return copy;
  }));
  const root = document.documentElement;
  return `<!DOCTYPE html>
<html lang="${escapeHtml(root.lang || 'fr')}" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; object-src 'none'"><title>${escapeHtml(title)}</title><style>${await styles(copies.some(copy => copy.querySelector('.katex')))}
html, body { height: auto; overflow: visible; background: #fff; }
.document { min-height: 0; }
.export-note { color: #787774; font-size: 13px; }
.prose .code-block pre, .prose .code-block:first-child pre { padding-top: 20px; }
.code-caption { display: block; }
@page { margin: 16mm 14mm; }
@media print { .document { width: auto; max-width: none; margin: 0; padding: 0; } * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } h1, h2, h3 { break-after: avoid; } img, tr, .database-card { break-inside: avoid; } }
</style></head><body>${copies.map(copy => copy.outerHTML).join('\n')}</body></html>`;
}

/** Opens the browser's print window on an exported page, where it can be saved as a PDF. */
export async function printHtml(html: string) {
  const frame = document.createElement('iframe');
  // No script runs in it; it may open the print window.
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' });
  const loaded = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  frame.srcdoc = html; document.body.append(frame); await loaded;
  const view = frame.contentWindow!; await view.document.fonts.ready;
  view.addEventListener('afterprint', () => setTimeout(() => frame.remove()), { once: true });
  view.focus(); view.print();
}
