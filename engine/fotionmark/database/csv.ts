import { readCell, formatUniqueId, type Property } from './properties.ts';
import type { QueryRow } from './query.ts';

/** One CSV field (RFC 4180): quoted when it holds a comma, a quote or a line break; quotes doubled. */
const field = (text: string) => /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

/**
 * A database as CSV, as Notion exports it: « Nom » then one column per property, one line per row, values
 * as text (options by name, several joined by « , », dates ISO, Oui/Non, related pages by title).
 * `titleOf` names a related page; computed properties (rollup, last edited) are left out.
 */
export function databaseCsv(properties: readonly Property[], rows: readonly QueryRow[], titleOf: (id: string) => string = id => id): string {
  const columns = properties.filter(property => property.type !== 'rollup' && property.type !== 'edited');
  const text = (property: Property, row: QueryRow): string => {
    const value = readCell(property, row.values?.[property.id]);
    if (value === null || value === undefined) return value === undefined ? String(row.values?.[property.id] ?? '') : '';
    if (property.type === 'checkbox') return value === true ? 'Oui' : 'Non';
    if (property.type === 'unique-id' && typeof value === 'number') return formatUniqueId(property, value);
    if (property.type === 'relation' && Array.isArray(value)) return value.map(titleOf).join(', ');
    return Array.isArray(value) ? value.join(', ') : String(value);
  };
  const lines = [['Nom', ...columns.map(property => property.name)], ...rows.map(row => [row.title, ...columns.map(property => text(property, row))])];
  return lines.map(line => line.map(field).join(',')).join('\r\n') + '\r\n';
}
