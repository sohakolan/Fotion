import { dateEnds, type CellValue, type Property } from './properties.ts';
import { rowCell, type QueryRow } from './query.ts';

/**
 * Column calculations of a table view (Notion's « Calculer »), stored as `calc="title:count,price:sum,done:percent-checked"`.
 * Results are computed on the rows the view shows, never written.
 */
export const calculations = ['count', 'values', 'unique', 'empty', 'not-empty', 'percent-empty', 'percent-not-empty', 'sum', 'average', 'min', 'max', 'checked', 'unchecked', 'percent-checked', 'earliest', 'latest', 'range'] as const;
export type Calculation = typeof calculations[number];

/** Calculations Notion offers for a property type; `title` behaves as text. */
export function calculationsFor(type: Property['type'] | 'title'): Calculation[] {
  if (type === 'button') return ['count'];
  if (type === 'checkbox') return ['count', 'checked', 'unchecked', 'percent-checked'];
  const common: Calculation[] = ['count', 'values', 'unique', 'empty', 'not-empty', 'percent-empty', 'percent-not-empty'];
  if (type === 'date') return [...common, 'earliest', 'latest', 'range'];
  return type === 'number' || type === 'formula' || type === 'rollup' ? [...common, 'sum', 'average', 'min', 'max'] : type === 'unique-id' ? ['count', 'min', 'max'] : common;
}

/** Unknown entries are dropped from the reading (the attribute itself is kept until the next change). */
export function parseCalc(text: string | undefined): Record<string, Calculation> {
  return Object.fromEntries((text ?? '').split(',').map(part => part.trim().split(':'))
    .filter(([id, kind]) => /^[a-z][a-z0-9-]{0,63}$/.test(id ?? '') && (calculations as readonly string[]).includes(kind)));
}
export const writeCalc = (calc: Record<string, Calculation>) => Object.entries(calc).map(([id, kind]) => `${id}:${kind}`).join(',');

/**
 * Result of a calculation; percentages are 0–100; undefined when there is nothing to compute (min of no number).
 * `read` gives the values of computed properties, which rows do not hold.
 * Dates: `earliest` and `latest` give a time (ms since 1970, UTC), `range` the days from the first to the last.
 */
export function calculate(rows: readonly QueryRow[], property: Property, kind: Calculation, read: (row: QueryRow, property: Property) => CellValue = rowCell): number | undefined {
  const values = rows.map(row => read(row, property));
  const filled = values.filter(v => v !== null && v !== false && !(Array.isArray(v) && !v.length));
  const numbers = values.filter((v): v is number => typeof v === 'number');
  const percent = (part: number) => rows.length ? part / rows.length * 100 : 0;
  // Both ends of an interval count: the latest date of « 20 → 22 » is the 22nd.
  const times = values.filter((v): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)).flatMap(v => { const { start, end } = dateEnds(v); return [start, end]; }).map(v => Date.parse(v.length === 10 ? `${v}T00:00:00Z` : /Z|[+-]\d{2}:\d{2}$/.test(v) ? v : `${v}Z`)).filter(Number.isFinite);
  switch (kind) {
    case 'count': return rows.length;
    case 'values': return filled.flatMap(v => Array.isArray(v) ? v : [v]).length;
    case 'unique': return new Set(filled.flatMap(v => Array.isArray(v) ? v : [v])).size;
    case 'empty': return rows.length - filled.length;
    case 'not-empty': return filled.length;
    case 'percent-empty': return percent(rows.length - filled.length);
    case 'percent-not-empty': return percent(filled.length);
    case 'sum': return numbers.reduce((a, b) => a + b, 0);
    case 'average': return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : undefined;
    case 'min': return numbers.length ? Math.min(...numbers) : undefined;
    case 'max': return numbers.length ? Math.max(...numbers) : undefined;
    case 'checked': return values.filter(v => v === true).length;
    case 'unchecked': return values.filter(v => v !== true).length;
    case 'percent-checked': return percent(values.filter(v => v === true).length);
    case 'earliest': return times.length ? Math.min(...times) : undefined;
    case 'latest': return times.length ? Math.max(...times) : undefined;
    case 'range': return times.length ? Math.round((Math.max(...times) - Math.min(...times)) / 86_400_000) : undefined;
  }
}

/**
 * A rollup's result for one row: through `relation`, the related pages' `target` values, either as they are
 * (`original`, a list of texts) or reduced by a calculation. Computed each time, never written in the file.
 */
export function rollupValue(rollup: Property, relation: Property, target: Property, row: QueryRow, related: readonly (QueryRow & { id: string })[], read: (row: QueryRow, property: Property) => CellValue = rowCell): number | string[] | undefined {
  const ids = rowCell(row, relation);
  const pages = (Array.isArray(ids) ? ids : []).flatMap(id => related.filter(page => page.id === id));
  const calc = rollup.rollup?.calc;
  if (calc === 'original' || !calc) return pages.flatMap(page => { const value = read(page, target); return value === null || value === false ? [] : Array.isArray(value) ? value.map(String) : [String(value)]; });
  return (calculations as readonly string[]).includes(calc) ? calculate(pages, target, calc as Calculation, read) : undefined;
}
