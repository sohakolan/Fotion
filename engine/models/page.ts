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
  content: string;
  version: string;
  updated: string;
  trashed: boolean;
  /** FotionMark database schema when this page is a database (`database:` in the front matter). */
  database?: Record<string, unknown>;
  /** A database template (`template: true`): a page of the database that new rows copy, never shown as a row. */
  template?: boolean;
  /** Every other front matter key: database row values and keys written by other tools (kept as they are). */
  values?: Record<string, unknown>;
}
export type PageEdit = Pick<Page, 'title' | 'icon' | 'parent' | 'favorite' | 'cover' | 'content' | 'trashed' | 'order' | 'fullWidth' | 'smallText' | 'font' | 'locked' | 'backlinks' | 'database' | 'values' | 'template'>;

export interface PageVersion { version: string; savedAt: string; bytes: number }
export interface PageSnapshot extends PageVersion { page: Page }
