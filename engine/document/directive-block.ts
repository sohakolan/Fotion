import { Node } from '@tiptap/core';
import { parseDirective, parseBlocks, validateNode, hasErrors, directiveStart } from '../fotionmark';

const unclosedOpening = /^(:{3,})([A-Za-z][\w-]*)[^\n]*(?:\n|$)/;

/** Why a block is kept as written: the first error FotionMark finds (unknown block, invalid value, wrong place) (FM-034). */
function blockNotice(raw: string) {
  const [block] = parseBlocks(raw);
  const reason = block && block.type !== 'markdown' ? validateNode(block).find(diagnostic => diagnostic.severity === 'error')?.message : undefined;
  return `${reason ?? `Bloc « ${parseDirective(raw)?.name || 'inconnu'} » non pris en charge`} — conservé tel quel`;
}

/** A FotionMark block this version cannot display: shown as a notice and saved back unchanged. */
export const DirectiveBlock = Node.create({
  name: 'directiveBlock', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ raw: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-fotion-raw') || '' } }),
  parseHTML: () => [{ tag: 'div[data-fotion-raw]' }],
  renderHTML: ({ node }) => {
    const unclosed = !parseDirective(node.attrs.raw) && node.attrs.raw.match(unclosedOpening);
    const notice = unclosed ? `Bloc « ${unclosed[2]} » non fermé (il manque « ${unclosed[1]} ») — conservé tel quel jusqu’à la fin de la page` : blockNotice(node.attrs.raw);
    return ['div', { 'data-fotion-raw': node.attrs.raw, class: 'fotion-directive', contenteditable: 'false' }, notice];
  },
  markdownTokenizer: {
    name: 'directiveBlock', level: 'block', start: directiveStart,
    tokenize(source) {
      const directive = parseDirective(source);
      // FM-008: a container opened and never closed runs to the end of the file (as in remark-directive); it is
      // kept as written, never closed silently nor split into a « : » and another directive.
      if (!directive) return unclosedOpening.test(source) ? { type: 'directiveBlock', raw: source } : undefined;
      // Same decision as the block tokenizers: only blocks FotionMark rejects are kept verbatim here.
      const [node] = parseBlocks(directive.raw);
      if (!node || node.type === 'markdown' || !hasErrors(validateNode(node))) return;
      return { type: 'directiveBlock', raw: directive.raw };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode('directiveBlock', { raw: (token.raw ?? '').replace(/\n+$/, '') }),
  renderMarkdown: node => node.attrs?.raw || '',
});
