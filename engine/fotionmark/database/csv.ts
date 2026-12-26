import { readCell, writeCell, formatUniqueId, type Property } from './properties.ts';
import { isComputed, type QueryRow } from './query.ts';

/** One CSV field (RFC 4180): quoted when it holds a comma, a quote or a line break; quotes doubled. */
const field = (text: string) => /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

/**
 * A database as CSV, as Notion exports it: « Nom » then one column per property, one line per row, values
 * as text (options by name, several joined by « , », dates ISO, Oui/Non, related pages by title).
 * `titleOf` names a related page; computed properties (rollup, formula, created, last edited) are left out.
 */
/** A cell as text (CSV export, copied cells): options by name, several joined by « , », dates ISO, Oui/Non. */
export function cellText(property: Property, row: QueryRow, titleOf: (id: string) => string = id => id): string {
  const value = readCell(property, row.values?.[property.id]);
  // An unticked box has no stored value: it still reads « Non », as documented.
  if (property.type === 'checkbox') return value === true ? 'Oui' : 'Non';
  if (value === null || value === undefined) return value === undefined ? String(row.values?.[property.id] ?? '') : '';
  if (property.type === 'unique-id' && typeof value === 'number') return formatUniqueId(property, value);
  if (property.type === 'relation' && Array.isArray(value)) return value.map(titleOf).join(', ');
  return Array.isArray(value) ? value.join(', ') : String(value);
}

/**
 * A pasted text as the value of a cell (FN-175): `undefined` empties the cell, `null` leaves it as it is (a value
 * this column cannot take). Options must exist already (matched without case); computed and linked columns are skipped.
 * French dates (jj/mm/aaaa), « Oui » or « x » for a box, spaces and € in a number are understood.
 */
export function cellFromText(property: Property, text: string): unknown {
  const value = text.trim();
  if (['relation', 'files', 'rollup', 'formula', 'created', 'edited', 'unique-id', 'button'].includes(property.type)) return null;
  if (!value) return undefined;
  if (property.type === 'checkbox') return /^(oui|true|yes|x|✓|☑|1)$/i.test(value) ? true : /^(non|false|no|0|☐)$/i.test(value) ? undefined : null;
  if (property.type === 'select' || property.type === 'status' || property.type === 'multi-select') {
    const names = value.split(property.type === 'multi-select' ? ',' : /$^/).map(name => name.trim()).filter(Boolean)
      .map(name => property.options.find(option => option.name.toLocaleLowerCase() === name.toLocaleLowerCase())?.name);
    if (names.some(name => !name)) return null;
    return writeCell(property, property.type === 'multi-select' ? names as string[] : names[0]!);
  }
  if (property.type === 'number') { const written = writeCell(property, value.replace(/[\s\u00a0€$%]/g, '')); return written === undefined ? null : written; }
  if (property.type === 'date') {
    const french = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const written = writeCell(property, french ? `${french[3]}-${french[2].padStart(2, '0')}-${french[1].padStart(2, '0')}` : value);
    return written === undefined ? null : written;
  }
  return writeCell(property, value);
}

export function databaseCsv(properties: readonly Property[], rows: readonly QueryRow[], titleOf: (id: string) => string = id => id, computed?: (row: QueryRow, property: Property) => string): string {
  // Formulas and rollups are exported as shown, when the caller can compute them.
  const columns = properties.filter(property => !['created', 'edited', 'button'].includes(property.type) && (computed || !isComputed(property)));
  const text = (property: Property, row: QueryRow) => computed && isComputed(property) ? computed(row, property) : cellText(property, row, titleOf);
  const lines = [['Nom', ...columns.map(property => property.name)], ...rows.map(row => [row.title, ...columns.map(property => text(property, row))])];
  return lines.map(line => line.map(field).join(',')).join('\r\n') + '\r\n';
}

/** Parses CSV text (RFC 4180: quoted fields, doubled quotes, line breaks inside quotes; `,` or `;` as separator). */
export function parseCsv(text: string): string[][] {
  const source = text.replace(/^﻿/, ''), firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  // A French spreadsheet writes `;`: the separator seen most on the first line wins.
  const separator = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; } else if (char === '"') quoted = false; else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === separator) { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') { if (char === '\r' && source[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += char;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter(cells => cells.some(cell => cell.trim() !== ''));
}

/**
 * A new database from CSV: the first column is the page title (Notion's « Nom »), each other column a property
 * whose type comes from its values — number, checkbox (Oui/Non, true/false), date (ISO), otherwise text.
 * Returns the `database` front matter and, for each line, the title and the values to write.
 */
export function databaseFromCsv(text: string, newId: (name: string, taken: string[]) => string) {
  const [header = [], ...lines] = parseCsv(text);
  const columns = header.slice(1).map((name, index) => {
    const cells = lines.map(line => (line[index + 1] ?? '').trim()).filter(Boolean);
    const all = (test: (cell: string) => boolean) => cells.length > 0 && cells.every(test);
    const type = all(cell => /^-?\d+(?:[.,]\d+)?$/.test(cell)) ? 'number' : all(cell => /^(oui|non|true|false|yes|no)$/i.test(cell)) ? 'checkbox' : all(cell => /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?(?:\/\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?)?$/.test(cell)) ? 'date' : 'text';
    return { name: name.trim() || `Colonne ${index + 2}`, type };
  });
  const ids: string[] = [];
  const properties = columns.map(column => { const id = newId(column.name, ids); ids.push(id); return { id, name: column.name, type: column.type }; });
  const rows = lines.map(line => ({
    title: (line[0] ?? '').trim(),
    values: Object.fromEntries(properties.flatMap((property, index): [string, unknown][] => {
      const cell = (line[index + 1] ?? '').trim();
      if (!cell) return [];
      if (property.type === 'number') return [[property.id, Number(cell.replace(',', '.'))]];
      if (property.type === 'checkbox') return /^(oui|true|yes)$/i.test(cell) ? [[property.id, true]] : [];
      return [[property.id, cell]];
    })),
  }));
  return { database: { properties }, rows };
}
