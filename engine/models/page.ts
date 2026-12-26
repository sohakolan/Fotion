export interface Page {
  id: string;
  title: string;
  order?: number;
  fullWidth?: boolean;
  smallText?: boolean;
  font?: 'default' | 'serif' | 'mono';
  locked?: boolean;
  backlinks?: 'expanded' | 'popover' | 'off';
  icon: string;
  parent: string | null;
  favorite: boolean;
  cover: string;
  /** Which part of the cover image shows: 0 (top) to 100 (bottom), 50 when not set. */
  coverPosition?: number;
  content: string;
  version: string;
  updated: string;
  /** When the page was created, written once in its file; absent for older files. */
  created?: string;
  trashed: boolean;
  /** FotionMark database schema when this page is a database (`database:` in the front matter). */
  database?: Record<string, unknown>;
  /** A database template (`template: true`): a page of the database that new rows copy, never shown as a row. */
  template?: boolean;
  /** Every other front matter key: database row values and keys written by other tools (kept as they are). */
  values?: Record<string, unknown>;
}
export type PageEdit = Pick<Page, 'title' | 'icon' | 'parent' | 'favorite' | 'cover' | 'coverPosition' | 'content' | 'trashed' | 'order' | 'fullWidth' | 'smallText' | 'font' | 'locked' | 'backlinks' | 'database' | 'values' | 'template'>;

export interface PageVersion { version: string; savedAt: string; bytes: number }
export interface PageSnapshot extends PageVersion { page: Page }
