import { TableOfContents } from './table-of-contents';
import { PageMention } from './page-mention';
import type { Page } from '../models/page';
import { CodeBlock } from './code-block';
import { TextColor } from './colors';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { tableExtension } from './table';
import { TableKit } from '@tiptap/extension-table';
import { imageExtension } from './image';
import { Toggle, ToggleSummary } from './blocks';
import { Callout } from './callout';
import { NotionShortcuts } from './shortcuts';
import { Columns, Column } from './columns';
import { Indent } from './indent';
import { DateMention } from './date-mention';
import { LinkToPage } from './link-to-page';
import { DatabaseView } from './database';
import { mediaNodes } from './media';
import { Breadcrumb } from './breadcrumb';
import { ButtonBlock } from './button';
import { BlockMath, InlineMath } from './math';
import { DirectiveBlock } from './directive-block';
import { RawHtml } from './raw-html';
import { RawInline, FootnoteDefinition } from './obsidian-marks';
import { MarkdownText } from './markdown-text';

import { UndoUnits } from './undo-units';
/**
 * Tiptap's task list tokenizer splits all the remaining text into lines before checking the block is a task:
 * tried at every block, that made opening a long page quadratic. It now runs only on a task line.
 */
const taskTokenizer = TaskList.config.markdownTokenizer!;
const QuickTaskList = TaskList.extend({
  markdownTokenizer: {
    ...taskTokenizer,
    tokenize(src, tokens, lexer) { return /^\s*[-+*]\s+\[[ xX]\]\s/.test(src) ? taskTokenizer.tokenize.call(this, src, tokens, lexer) : undefined; },
  },
});
/** Each text block takes its reading direction from its own text (Arabic, Hebrew right to left); nothing is written. */
const auto = { HTMLAttributes: { dir: 'auto' } };
const rightToLeft = { paragraph: auto, heading: auto, listItem: auto, blockquote: auto };
export function documentExtensions(getPage: (id: string) => Pick<Page, 'title' | 'icon' | 'trashed'> | undefined = () => undefined) {
  return [StarterKit.configure({ link: { openOnClick: false }, dropcursor: false, codeBlock: false, ...rightToLeft }), UndoUnits, Markdown.configure({ markedOptions: { gfm: true } }), QuickTaskList, TaskItem.configure({ nested: true }), TableKit.configure({ table: false }), tableExtension(), imageExtension(), TableOfContents, Callout, Toggle, ToggleSummary, TextColor, CodeBlock, PageMention.configure({ getPage }), NotionShortcuts, Columns, Column, Indent, DateMention, LinkToPage, DatabaseView, ...mediaNodes, Breadcrumb, ButtonBlock, BlockMath, InlineMath, DirectiveBlock, RawHtml, RawInline, FootnoteDefinition, MarkdownText];
}
