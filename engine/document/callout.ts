import { withinParagraph } from '../fotionmark';
import { Node } from '@tiptap/core';
import { colorId, textColors } from './colors';

export const calloutIconValue = (value: unknown) => typeof value === 'string' && value.length <= 32 && !/[\x00-\x1f]/.test(value) ? value : '💡';
export const calloutAppearance = (attrs: Record<string, unknown>) => {
  const color = colorId(attrs.color), background = colorId(attrs.background);
  return { 'data-callout': '', 'data-callout-icon': calloutIconValue(attrs.icon), 'data-fotion-color': color, 'data-fotion-background': background, class: 'callout-block', style: `color:${textColors.find(c => c.id === color)!.text};background-color:${background === 'default' ? 'transparent' : textColors.find(c => c.id === background)!.background}` };
};

export const Callout = Node.create({
  name: 'callout', group: 'block', content: 'block+', defining: true,
  addAttributes: () => ({
    icon: { default: '💡', rendered: false, parseHTML: element => calloutIconValue(element.getAttribute('data-callout-icon') ?? '💡') },
    color: { default: 'default', rendered: false, parseHTML: element => colorId(element.getAttribute('data-fotion-color')) },
    background: { default: 'default', rendered: false, parseHTML: element => colorId(element.getAttribute('data-fotion-background')) },
    // Obsidian's callout as written: type (`NOTE`, `WARNING`…), fold sign (`+`, `-`) and title, given back on save.
    kind: { default: 'NOTE', rendered: false, parseHTML: element => element.getAttribute('data-callout-kind') || 'NOTE' },
    fold: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-callout-fold') || '' },
    title: { default: '', rendered: false, parseHTML: element => element.getAttribute('data-callout-title') || '' },
  }),
  parseHTML: () => [{ tag: 'aside[data-callout]', contentElement: element => element.querySelector('.callout-content > div:not(.callout-title)') || element.querySelector('.callout-content') || element.querySelector('div') || element }],
  renderHTML: ({ node }) => ['aside', { ...calloutAppearance(node.attrs), 'data-callout-kind': node.attrs.kind, 'data-callout-fold': node.attrs.fold, 'data-callout-title': node.attrs.title }, ['span', { contenteditable: 'false', class: 'callout-icon' }, calloutIconValue(node.attrs.icon)],
    ['div', { class: 'callout-content' }, ...(node.attrs.title ? [['div', { contenteditable: 'false', class: 'callout-title' }, node.attrs.title]] : []), ['div', {}, 0]]],
  markdownTokenizer: {
    name: 'callout', level: 'block', start: withinParagraph(source => source.search(/^> \[![A-Za-z]+\]/m)),
    tokenize(source, _tokens, lexer) {
      const match = source.match(/^> \[!([A-Za-z]+)\]([+-]?)([^\n]*)\n((?:>[^\n]*(?:\n|$))*)/);
      if (!match) return;
      const metadata = match[3].match(/ <!-- fotion:callout ([^ ]+) -->$/);
      const title = (metadata ? match[3].slice(0, -metadata[0].length) : match[3]).trim();
      let attrs = { icon: '💡', color: 'default', background: 'default', kind: match[1], fold: match[2], title };
      if (metadata) {
        try {
          const value = JSON.parse(decodeURIComponent(metadata[1]));
          if (value && typeof value === 'object') attrs = { ...attrs, icon: calloutIconValue(value.icon), color: colorId(value.color), background: colorId(value.background) };
        } catch { /* Invalid appearance metadata must not prevent reading the body. */ }
      }
      return { type: 'callout', raw: match[0], attrs, tokens: lexer.blockTokens(match[4].replace(/^> ?/gm, '')) };
    },
  },
  parseMarkdown(token, helpers) {
    const body = helpers.parseChildren(token.tokens || []);
    return helpers.createNode('callout', token.attrs, body.length ? body : [{ type: 'paragraph' }]);
  },
  renderMarkdown(node, helpers) {
    const attrs = { icon: calloutIconValue(node.attrs?.icon), color: colorId(node.attrs?.color), background: colorId(node.attrs?.background) };
    const metadata = attrs.icon !== '💡' || attrs.color !== 'default' || attrs.background !== 'default' ? ` <!-- fotion:callout ${encodeURIComponent(JSON.stringify(attrs))} -->` : '';
    const head = `[!${node.attrs?.kind || 'NOTE'}]${node.attrs?.fold || ''}${node.attrs?.title ? ` ${node.attrs.title}` : ''}`;
    return `> ${head}${metadata}\n${helpers.renderChildren(node.content || [], '\n\n').split('\n').map(line => line ? `> ${line}` : '>').join('\n')}`;
  },
});
