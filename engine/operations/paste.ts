/**
 * Whether pasted plain text is Markdown worth reading as blocks (Notion converts it): a line starts a heading,
 * a list, a task, a quote, a code fence, a table or a FotionMark directive (`::name`, `:::name`), or the text holds bold or a link. Ordinary prose is pasted as is.
 */
export function looksLikeMarkdown(text: string) {
  return /^(#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>\s?|```|~~~|\|.*\|\s*$|:{2,}[a-z])/m.test(text) || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)/.test(text);
}

const wordMarker = /^[\s ]*(?:[·•o§▪\-–]|\d{1,3}[.)]|[a-zA-Z][.)]|[ivxlcIVXLC]{1,6}[.)])[\s ]*$/;

/**
 * Word's lists are paragraphs (`mso-list:l0 level1`) that draw their own bullet or number: they become real
 * nested lists, without that marker. Other HTML is returned untouched (FN-034).
 */
export function wordListsToHtml(html: string): string {
  if (!/mso-list/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const items = [...doc.querySelectorAll<HTMLElement>('p[style*="mso-list"], p[class^="MsoListParagraph"]')];
  type Open = { list: HTMLElement; level: number; id: string };
  let stack: Open[] = [], previous: Element | null = null;
  for (const p of items) {
    const style = p.getAttribute('style') ?? '';
    const [, id = '', level = '1'] = style.match(/mso-list:\s*(l\d+)\s+level(\d)/i) ?? [];
    // The drawn marker: the first element whose text is only a bullet or a number, and the conditional comments.
    let ordered = false;
    for (const node of [...p.childNodes]) {
      if (node.nodeType === 8) { node.remove(); continue; }
      if (node.nodeType === 1 && wordMarker.test(node.textContent ?? '')) { ordered = /\d|[a-zA-Z][.)]/.test(node.textContent ?? '') && !/^[\s ]*o[\s ]*$/.test(node.textContent ?? ''); node.remove(); }
      break;
    }
    const depth = Number(level);
    // A new list when this paragraph does not follow the previous item, or belongs to another Word list.
    if (previous !== p.previousElementSibling || (stack[0] && stack[0].id !== id)) stack = [];
    while (stack.length && stack[stack.length - 1].level > depth) stack.pop();
    let open = stack[stack.length - 1];
    if (!open || open.level < depth) {
      const list = doc.createElement(ordered ? 'ol' : 'ul');
      if (open) (open.list.lastElementChild ?? open.list).append(list); else p.before(list);
      open = { list, level: depth, id }; stack.push(open);
    }
    const li = doc.createElement('li'), body = doc.createElement('p');
    body.append(...p.childNodes); li.append(body); open.list.append(li);
    previous = stack[0].list; p.remove();
  }
  return doc.body.innerHTML;
}
