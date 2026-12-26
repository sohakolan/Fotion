import { createRegistry } from '../schema/registry.ts';
import { columns, column } from './columns.ts';
import { indent } from './indent.ts';
import { linkToPage } from './link-to-page.ts';
import { video, audio, pdf, file, embed, bookmark } from './media.ts';
import { breadcrumb } from './breadcrumb.ts';
import { button, addPage, editPage, openTarget, confirmAction } from './button.ts';
import { synced } from './synced.ts';
import { databaseView, databaseViews } from './database.ts';

/** Every FotionMark block known to this version. Adding a block starts here. */
export const blocks = createRegistry([columns, column, indent, linkToPage, video, audio, pdf, file, embed, bookmark, breadcrumb, button, databaseView, databaseViews, synced, addPage, editPage, openTarget, confirmAction]);
export { columns, column, indent, linkToPage, video, audio, pdf, file, embed, bookmark, breadcrumb, button, databaseView, databaseViews, synced };
