import { marked } from 'marked';
import { withinReach, longDelimiterRuns } from '../fotionmark';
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
/**
 * StarterKit's underline looks for « <u> » by lowering the case of all the rest of the paragraph at every piece of
 * text: quadratic on a long paragraph. Its search is bounded like ours (FM-009).
 */
const QuickStarterKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map(extension => {
      const tokenizer = extension.name === 'underline' ? (extension.config as { markdownTokenizer?: { start?: (src: string) => number } }).markdownTokenizer : undefined;
      return tokenizer?.start ? extension.extend({ markdownTokenizer: { ...tokenizer, start: withinReach(tokenizer.start) } } as never) : extension;
    });
  },
});
// Given with `use()` on the marked instance Tiptap uses (the global one), once, before any page is read: Tiptap's
// `markedOptions` would replace all the tokenizers, and an extension's hook comes after the first page is parsed.
marked.use({ tokenizer: longDelimiterRuns as never });

export function documentExtensions(getPage: (id: string) => Pick<Page, 'title' | 'icon' | 'trashed'> | undefined = () => undefined) {
  return [QuickStarterKit.configure({ link: { openOnClick: false }, dropcursor: false, codeBlock: false }), UndoUnits, Markdown.configure({ markedOptions: { gfm: true } }), QuickTaskList, TaskItem.configure({ nested: true }), TableKit.configure({ table: false }), tableExtension(), imageExtension(), TableOfContents, Callout, Toggle, ToggleSummary, TextColor, CodeBlock, PageMention.configure({ getPage }), NotionShortcuts, Columns, Column, Indent, DateMention, LinkToPage, DatabaseView, ...mediaNodes, Breadcrumb, ButtonBlock, BlockMath, InlineMath, DirectiveBlock, RawHtml, RawInline, FootnoteDefinition, MarkdownText];
}
