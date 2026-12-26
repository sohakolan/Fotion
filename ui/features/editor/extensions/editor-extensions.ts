import { documentExtensions, tableExtension, FotionMark, type Page } from '../../../../engine';
import { TableOfContents } from './table-of-contents';
import { PageMention } from './page-mention';
import { CodeBlock } from './code-block';
import { Toggle, ToggleSummary } from './blocks';
import { Callout } from './callout';
import { LinkToPage } from './link-to-page';
import { mediaViews } from './media';
import { ImageView } from './image-view';
import { Breadcrumb, type Trail } from './breadcrumb';
import { Synced } from './synced';
import { ButtonBlock, buttonActions } from './button';
import { BlockMath, InlineMath } from './math';
import { DatabaseView, DatabaseViews, type DatabaseHost } from './database-view';
import { ColumnResize } from './column-resize';

export function editorExtensions(getPage: (id: string) => Pick<Page, 'title' | 'icon' | 'trashed'> | undefined = () => undefined, getTrail: () => Trail = () => [], database?: DatabaseHost) {
  const views = [TableOfContents, CodeBlock, Toggle, ToggleSummary, Callout, PageMention.configure({ getPage }), LinkToPage.configure({ getPage }), ...mediaViews, ImageView, Breadcrumb.configure({ getTrail }), ButtonBlock.configure({ host: database }), ...buttonActions.map(action => action.configure({ host: database })), BlockMath, InlineMath, database ? Synced.configure({ pageId: database.pageId, originalPage: key => FotionMark.syncedOriginal(database.pages(), key)?.page, getPage }) : Synced, database ? DatabaseView.configure({ host: database }) : DatabaseView, DatabaseViews, tableExtension().configure({ resizable: true })];
  return [...documentExtensions(getPage).map(extension => views.find(view => view.name === extension.name) || extension), ColumnResize];
}
