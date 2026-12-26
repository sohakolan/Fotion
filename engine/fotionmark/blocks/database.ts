import { defineBlock } from '../schema/define-block.ts';

/**
 * A view of a database (docs/FOTIONMARK.md, « Bases de données »). Without `src` it shows the database of
 * the page that contains it (full-page database); with `src`, a database stored in another page (inline or linked view).
 * The label is the view's name. Layouts: `table`, `board`, `list`, `gallery`, `calendar` (placed by `dateProperty`, a date property id; without it, the first one) (Kanban grouped by `groupBy`, a select or status property id;
 * without it, the first one). `filter` and `sort` are written by database/query.ts; `properties` lists the visible property ids in order (absent: all); `calc` the table's column calculations (database/calculate.ts); `hideEmpty` hides the board's empty groups; `cardSize` sizes the gallery's cards; `columnWidths` the table's resized columns (`id:px,…`); `limit` how many rows load before « Charger plus »; `wrap` wraps the table's titles and texts; `hiddenGroups` the board groups hidden by hand (option names, URI-encoded, comma-separated; `''` for « Sans … »); `cover` the gallery card preview: `none`, `page-cover`, `page-content` or a files property id (absent: the cover, else the content); `timeline` shows each page from the start to the end of its date; `scale` the span of a calendar or timeline (month or week); `chartType` a chart's form (pages counted by `groupBy`, as the board); `chartValue` its Y axis, `id:sum|average|min|max` of a number (absent: the count); `required` the form's mandatory questions (`title,id,…`); `template` the view's default template (a page of the database with `template: true`). Other layouts are additive values.
 */
export const databaseView = defineBlock({
  name: 'database-view', form: 'leaf', version: 1,
  description: 'Vue d’une base de données : ses lignes sont des pages.',
  attributes: { src: { type: 'page' }, layout: { type: 'enum', values: ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart', 'feed', 'form'], default: 'table' }, groupBy: { type: 'string', maxLength: 64 }, dateProperty: { type: 'string', maxLength: 64 }, filter: { type: 'string', maxLength: 2000 }, sort: { type: 'string', maxLength: 500 }, properties: { type: 'string', maxLength: 2000 }, calc: { type: 'string', maxLength: 2000 }, hideEmpty: { type: 'boolean' }, cardSize: { type: 'enum', values: ['small', 'medium', 'large'], default: 'medium' }, columnWidths: { type: 'string', maxLength: 2000 }, limit: { type: 'enum', values: ['10', '25', '50', '100'], default: '50' }, wrap: { type: 'boolean' }, icons: { type: 'boolean' }, hiddenGroups: { type: 'string', maxLength: 2000 }, cover: { type: 'string', maxLength: 64 }, template: { type: 'page' }, scale: { type: 'enum', values: ['month', 'week', 'quarter', 'year'], default: 'month' }, chartType: { type: 'enum', values: ['bar', 'line', 'donut'], default: 'bar' }, chartValue: { type: 'string', maxLength: 80 }, subGroupBy: { type: 'string', maxLength: 64 }, groupDate: { type: 'enum', values: ['day', 'week', 'month', 'year'], default: 'month' }, labels: { type: 'string' }, help: { type: 'string' }, showIf: { type: 'string' }, thanks: { type: 'string' }, closed: { type: 'boolean' }, required: { type: 'string', maxLength: 2000 } },
});

/** Several views in one block, one tab each: `:::database-views` holding `::database-view` lines. The open tab is not saved. */
export const databaseViews = defineBlock({
  name: 'database-views', form: 'container', version: 1,
  description: 'Regroupe des vues de bases de données en onglets.',
  attributes: {},
  content: { kind: 'blocks', blocks: ['database-view'], min: 1 },
});
