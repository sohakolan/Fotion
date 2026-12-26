import { dateEnds, formatNumber, type CellValue, type Property } from './properties.ts';

/** How dates are put together (`groupDate`). */
export const groupDates = ['day', 'week', 'month', 'year'] as const;
export type GroupDate = typeof groupDates[number];
/** Properties a view can group its rows by. Those holding several values are left out: a row would be in several groups. */
export const canGroup = (property: Property) => ['select', 'status', 'checkbox', 'date', 'number', 'text', 'url', 'email', 'phone', 'created', 'edited', 'formula', 'rollup'].includes(property.type);
/** Groups a row joins by taking their value: not those worked out from the row, nor a period, which is not one date. */
export const canJoin = (property: Property) => canGroup(property) && !['date', 'created', 'edited', 'formula', 'rollup'].includes(property.type);

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|\/|$)/.test(value);
/** The group of a value, `''` when it has none: an option, `true` or `false`, a number, a text, or the start of a period. */
export function groupKey(property: Property, value: CellValue, by: GroupDate = 'month'): string {
  if (property.type === 'checkbox') return String(value === true);
  if (value === null || Array.isArray(value)) return '';
  if (property.type === 'select' || property.type === 'status') return property.options.some(option => option.name === value) ? String(value) : '';
  if (!isDay(value) || !['date', 'created', 'edited', 'formula', 'rollup'].includes(property.type)) return String(value).trim();
  // Creation and edit times are kept in UTC, and shown in local time.
  const day = property.type === 'created' || property.type === 'edited' ? new Date(value).toLocaleDateString('sv-SE') : dateEnds(value).start.slice(0, 10);
  if (by !== 'week') return day.slice(0, by === 'year' ? 4 : by === 'month' ? 7 : 10);
  const at = new Date(`${day}T00:00:00Z`); at.setUTCDate(at.getUTCDate() - (at.getUTCDay() + 6) % 7); return at.toISOString().slice(0, 10);
}
/** The groups to show, in order: no value first, then the options (all of them) or the values found, sorted. */
export function groupKeys(property: Property, found: Iterable<string>): string[] {
  const keys = new Set(found), none = keys.delete('') ? [''] : [];
  if (property.type === 'checkbox') return ['false', 'true'];
  if (property.type === 'select' || property.type === 'status') return [...none, ...property.options.map(option => option.name)];
  return [...none, ...[...keys].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }) || (a < b ? -1 : 1))
    // Negative and decimal numbers are not in the order of their characters.
    .sort((a, b) => Number.isFinite(Number(a)) && Number.isFinite(Number(b)) ? Number(a) - Number(b) : 0)];
}
/** A group's name; dates in full. */
export function groupLabel(property: Property, key: string): string {
  if (!key) return `Sans ${property.name.toLocaleLowerCase()}`;
  if (property.type === 'checkbox') return key === 'true' ? 'Coché' : 'Non coché';
  if (property.type === 'number') return formatNumber(Number(key), property.format);
  return key;
}
/** What a new page of the group holds; undefined when nothing can be written. A period gives its day `today`, or its first. */
export function groupValue(property: Property, key: string, by: GroupDate = 'month', today = ''): unknown {
  if (!key || !canGroup(property) || ['created', 'edited', 'formula', 'rollup'].includes(property.type)) return undefined;
  if (property.type === 'checkbox') return key === 'true' ? true : undefined;
  if (property.type === 'number') return Number(key);
  if (property.type === 'date') return groupKey(property, today || null, by) === key ? today : `${key}-01-01`.slice(0, 10);
  return key;
}
