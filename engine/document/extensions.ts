import { Marked } from 'marked';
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
import { Synced } from './synced';
import { DateMention } from './date-mention';
import { LinkToPage } from './link-to-page';
import { DatabaseView, DatabaseViews } from './database';
import { mediaNodes } from './media';
import { Breadcrumb } from './breadcrumb';
import { ButtonBlock, buttonActions } from './button';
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
 * text: quadratic on a long paragraph. Its search is bounded like ours (FM-009). Its numbered lists read with digits only.
 */
const QuickStarterKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map(extension => {
      // Tiptap reads « a. », « ii. » or any one or two letters and a dot as a numbered list: « M. Dupont » became a
      // list and « Dr. House » was saved as « 1. House ». Markdown, Obsidian and Notion number lists with digits only:
      // its reading is kept (it handles the items' formatting), for a list that starts with a number.
      if (extension.name === 'orderedList') {
        const ordered = (extension.config as { markdownTokenizer?: { tokenize: (...args: unknown[]) => unknown } }).markdownTokenizer;
        if (ordered) return extension.extend({ markdownTokenizer: { ...ordered, tokenize(this: unknown, src: string, ...rest: unknown[]) { return /^ {0,3}\d{1,9}[.)][ \t]/.test(src) ? ordered.tokenize.call(this, src, ...rest) : undefined; } } } as never);
      }
      const tokenizer = extension.name === 'underline' ? (extension.config as { markdownTokenizer?: { start?: (src: string) => number } }).markdownTokenizer : undefined;
      return tokenizer?.start ? extension.extend({ markdownTokenizer: { ...tokenizer, start: withinReach(tokenizer.start) } } as never) : extension;
    });
  },
});
/**
 * Each editor gets a marked of its own: by default Tiptap uses marked's global instance and adds its 23 tokenizers to
 * it at every editor created, so a session that opened 40 pages read each paragraph through 920 of them, ever slower.
 * Long runs of * and _ are added with `use()` (Tiptap's `markedOptions` would replace all the tokenizers).
 */
const ownMarked = () => { const instance = new Marked({ gfm: true }); instance.use({ tokenizer: longDelimiterRuns as never }); return instance; };

export function documentExtensions(getPage: (id: string) => Pick<Page, 'title' | 'icon' | 'trashed'> | undefined = () => undefined) {
  return [QuickStarterKit.configure({ link: { openOnClick: false }, dropcursor: false, codeBlock: false }), UndoUnits, Markdown.configure({ marked: ownMarked() as never }), QuickTaskList, TaskItem.configure({ nested: true }), TableKit.configure({ table: false }), tableExtension(), imageExtension(), TableOfContents, Callout, Toggle, ToggleSummary, TextColor, CodeBlock, PageMention.configure({ getPage }), NotionShortcuts, Columns, Column, Indent, Synced, DateMention, LinkToPage, DatabaseView, DatabaseViews, ...mediaNodes, Breadcrumb, ButtonBlock, ...buttonActions, BlockMath, InlineMath, DirectiveBlock, RawHtml, RawInline, FootnoteDefinition, MarkdownText];
}
