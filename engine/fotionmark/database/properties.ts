import { readValue } from '../schema/attributes.ts';

/**
 * FotionMark databases (docs/FOTIONMARK.md, « Bases de données »).
 * A database is a page whose front matter holds `database: { properties: [...] }`; each row is a page
 * whose `parent` is that database and whose values are top-level YAML keys named by the property `id`.
 * Everything here works on plain YAML values and keeps what it does not understand.
 */

export const propertyTypes = ['text', 'number', 'select', 'multi-select', 'status', 'date', 'checkbox', 'url', 'email', 'phone', 'created', 'edited', 'unique-id', 'files', 'relation', 'rollup', 'formula', 'button'] as const;
export type PropertyType = typeof propertyTypes[number];
export interface PropertyOption { name: string; color: string; group?: 'todo' | 'doing' | 'done' }
/** Notion's number formats: plain, with thousands separators, percent (0.5 → 50 %), euro, dollar. */
export const numberFormats = ['number', 'comma', 'percent', 'euro', 'dollar'] as const;
export type NumberFormat = typeof numberFormats[number];
/** Notion's « Format de date »: full (« 20 novembre 2026 »), day/month/year, year/month/day, relative (« Demain »). */
export const dateFormats = ['full', 'dmy', 'ymd', 'relative'] as const;
export type DateFormat = typeof dateFormats[number];

/** The two ends of a date value: `2026-11-20/2026-11-22` (ISO 8601 interval), or the same day twice without a range. */
export function dateEnds(value: string): { start: string; end: string; ranged: boolean } {
  const [start, end] = value.split('/');
  return { start, end: end ?? start, ranged: end !== undefined };
}
/** A date, or an interval whose ends are both days or both times, in order. */
export function isDateValue(value: string): boolean {
  const parts = value.split('/');
  return parts.length <= 2 && parts.every(part => readValue({ type: 'date' }, part) !== undefined)
    && (parts.length === 1 || (parts[0].length === parts[1].length && parts[0] <= parts[1]));
}
/** A date value moved by whole days, both ends together; times stay. */
export function shiftDateValue(value: string, days: number): string {
  return value.split('/').map(part => { const [y, m, d] = part.slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10) + part.slice(10); }).join('/');
}

/** A date value as its property shows it; `today` (local ISO day) anchors the relative format. The time, if any, follows. */
export function formatDateValue(value: string, format: DateFormat = 'full', today = new Date().toLocaleDateString('sv-SE')): string {
  const ends = dateEnds(value);
  if (ends.ranged) return `${formatDateValue(ends.start, format, today)} → ${formatDateValue(ends.end, format, today)}`;
  const [y, m, d] = value.slice(0, 10).split('-'), time = value.length > 10 ? ` ${value.slice(11, 16)}` : '';
  const full = () => new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const shift = (days: number) => { const [ty, tm, td] = today.split('-').map(Number); return new Date(Date.UTC(ty, tm - 1, td + days)).toISOString().slice(0, 10); };
  const relative = { [shift(0)]: 'Aujourd’hui', [shift(1)]: 'Demain', [shift(-1)]: 'Hier' }[value.slice(0, 10)];
  const day = format === 'dmy' ? `${d}/${m}/${y}` : format === 'ymd' ? `${y}/${m}/${d}` : format === 'relative' && relative ? relative : full();
  return day + time;
}

/** Notion's « Afficher comme » for a number: the value, or a bar or ring filled to value / divideBy. */
export const numberDisplays = ['number', 'bar', 'ring'] as const;
export type NumberDisplay = typeof numberDisplays[number];
export interface Property { id: string; name: string; type: PropertyType; options: PropertyOption[]; format?: NumberFormat; display?: NumberDisplay; divideBy?: number; prefix?: string; next?: number; target?: string; reciprocal?: string; dateFormat?: DateFormat;
  /** Rollup: the relation it follows, the property of the related pages (`title` for their name), and what it shows. */
  rollup?: { relation: string; property: string; calc: string };
  /** Formula: its expression; the result is computed, never written. */
  formula?: string;
  /** Button: its actions, written as in a button block; « this page » is the row it is clicked on. */
  do?: string }
/** Empty is null; a value of the wrong type reads as undefined and stays untouched in the file. */
export type CellValue = string | number | boolean | string[] | null;

/** Front matter keys owned by the page itself; a property can never use them. */
export const reservedKeys = ['title', 'icon', 'parent', 'favorite', 'cover', 'trashed', 'order', 'fullWidth', 'smallText', 'font', 'locked', 'backlinks', 'database', 'fotionmark', 'template', 'created', 'coverPosition'] as const;
const propertyId = /^[a-z][a-z0-9-]{0,63}$/;
/** Prefix of a unique ID (`TASK` → `TASK-12`). */
export const uniquePrefix = /^[A-Za-z0-9]{1,10}$/;
const optionColors = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** Notion's default status options and groups, in French. */
export const defaultStatusOptions: PropertyOption[] = [
  { name: 'Pas commencé', color: 'gray', group: 'todo' },
  { name: 'En cours', color: 'blue', group: 'doing' },
  { name: 'Terminé', color: 'green', group: 'done' },
];

export interface DatabaseReading { properties: Property[]; problems: string[] }

/** Reads `database` from front matter; undefined when the page is not a database. Invalid properties are skipped, reported, and kept in the file. */
export function readDatabase(raw: unknown): DatabaseReading | undefined {
  if (!record(raw) || !Array.isArray(raw.properties)) return undefined;
  const properties: Property[] = [], problems: string[] = [], seen = new Set<string>();
  raw.properties.forEach((entry, index) => {
    const where = `Propriété ${index + 1}`;
    if (!record(entry) || typeof entry.id !== 'string' || !propertyId.test(entry.id) || (reservedKeys as readonly string[]).includes(entry.id)) return problems.push(`${where} : identifiant invalide ou réservé.`);
    if (seen.has(entry.id)) return problems.push(`${where} : identifiant « ${entry.id} » en double.`);
    if (!(propertyTypes as readonly string[]).includes(entry.type as string)) return problems.push(`${where} : type « ${String(entry.type)} » inconnu.`);
    seen.add(entry.id);
    const options = Array.isArray(entry.options) ? entry.options.filter(record).filter(o => typeof o.name === 'string' && o.name).map(o => ({ name: o.name as string, color: optionColors.includes(o.color as string) ? o.color as string : 'default', ...(['todo', 'doing', 'done'].includes(o.group as string) ? { group: o.group as PropertyOption['group'] } : {}) })) : [];
    const type = entry.type as PropertyType;
    const format = type !== 'number' ? {} : {
      ...((numberFormats as readonly string[]).includes(entry.format as string) && entry.format !== 'number' ? { format: entry.format as NumberFormat } : {}),
      ...(entry.display === 'bar' || entry.display === 'ring' ? { display: entry.display as NumberDisplay } : {}),
      ...(typeof entry.divideBy === 'number' && Number.isFinite(entry.divideBy) && entry.divideBy > 0 ? { divideBy: entry.divideBy } : {}),
    };
    const counter = type !== 'unique-id' ? {} : {
      ...(typeof entry.prefix === 'string' && uniquePrefix.test(entry.prefix) ? { prefix: entry.prefix } : {}),
      ...(Number.isInteger(entry.next) && (entry.next as number) > 0 ? { next: entry.next as number } : {}),
    };
    const dateFormat = type === 'date' && (dateFormats as readonly string[]).includes(entry.dateFormat as string) && entry.dateFormat !== 'full' ? { dateFormat: entry.dateFormat as DateFormat } : {};
    const target = type === 'relation' && typeof entry.target === 'string' && readValue({ type: 'page' }, entry.target) !== undefined
      ? { target: entry.target, ...(typeof entry.reciprocal === 'string' && propertyId.test(entry.reciprocal) ? { reciprocal: entry.reciprocal } : {}) } : {};
    const rollup = type === 'rollup' && record(entry.rollup) && typeof entry.rollup.relation === 'string' && typeof entry.rollup.property === 'string' && typeof entry.rollup.calc === 'string'
      ? { rollup: { relation: entry.rollup.relation, property: entry.rollup.property, calc: entry.rollup.calc } } : {};
    const formula = type === 'formula' && typeof entry.formula === 'string' ? { formula: entry.formula } : {};
    const actions = type === 'button' && typeof entry.do === 'string' ? { do: entry.do } : {};
    properties.push({ id: entry.id, name: typeof entry.name === 'string' && entry.name ? entry.name : entry.id, type, options: type === 'status' && !options.length ? defaultStatusOptions : options, ...format, ...counter, ...target, ...rollup, ...formula, ...actions, ...dateFormat });
  });
  return { properties, problems };
}

/** Typed value of a row cell: null when empty, undefined when the stored value does not fit the type. */
export function readCell(property: Property, value: unknown): CellValue | undefined {
  if (value === undefined || value === null || value === '') return null;
  switch (property.type) {
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    case 'checkbox': return typeof value === 'boolean' ? value : undefined;
    case 'multi-select': {
      const list = Array.isArray(value) ? value : [value];
      return list.every(item => typeof item === 'string') ? list as string[] : undefined;
    }
    case 'date': return typeof value === 'string' && isDateValue(value) ? value : undefined;
    case 'unique-id': return Number.isInteger(value) && (value as number) > 0 ? value as number : undefined;
    // `attachments/…` in the vault or an http(s) address, one or several; anything else is kept and shown as invalid.
    // Page ids (`….md`) of the related rows, one or several.
    case 'relation': { const list = Array.isArray(value) ? value : [value]; return list.every(item => typeof item === 'string' && readValue({ type: 'page' }, item) !== undefined) ? list as string[] : undefined; }
    case 'files': { const list = Array.isArray(value) ? value : [value]; return list.every(item => typeof item === 'string' && readValue({ type: 'source' }, item) !== undefined) ? list as string[] : undefined; }
    default: return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined;
  }
}

/** A number as its property shows it; the stored value stays a plain YAML number. */
export function formatNumber(value: number, format: NumberFormat = 'number'): string {
  switch (format) {
    case 'number': return String(value);
    case 'comma': return value.toLocaleString('fr-FR', { maximumFractionDigits: 10 });
    case 'percent': return value.toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 10 });
    case 'euro': return value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
    case 'dollar': return value.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' });
  }
}

/**
 * Link a URL, e-mail or phone value opens; undefined when the value is not one (never a `javascript:` or other scheme).
 * A URL without scheme gets `https://`, as Notion does.
 */
export function contactHref(type: PropertyType, value: string): string | undefined {
  const text = value.trim();
  if (type === 'url') { const url = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`; return /^https?:\/\/[^\s]+\.[^\s]+$/i.test(url) ? url : undefined; }
  if (type === 'email') return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(text) ? `mailto:${text}` : undefined;
  if (type === 'phone') { const digits = text.replace(/[\s().-]/g, ''); return /^\+?\d{3,20}$/.test(digits) ? `tel:${digits}` : undefined; }
  return undefined;
}

/** Share of a bar or ring a number fills, 0 to 1 (Notion divides by 100 unless told otherwise). */
export const numberShare = (value: number, property: Property) => Math.min(1, Math.max(0, value / (property.divideBy ?? 100)));

/**
 * Values to write on the other side of a two-way relation: for each related row whose list changes, its new list.
 * `rows` are the rows of the source database (current values); `others` the rows of the target database.
 * Every source row is read, so a link made outside Fotion is mirrored too.
 */
export function mirrorRelation(property: Property, rows: readonly { id: string; values?: Record<string, unknown> }[], others: readonly { id: string; values?: Record<string, unknown> }[], reciprocal: Property) {
  const wanted = new Map<string, string[]>(others.map(other => [other.id, []]));
  for (const row of rows) for (const id of (readCell(property, row.values?.[property.id]) as string[] | null | undefined) ?? []) wanted.get(id)?.push(row.id);
  const changes = new Map<string, string[]>();
  for (const other of others) {
    const now = readCell(reciprocal, other.values?.[reciprocal.id]);
    // A value Fotion cannot read is left alone, never overwritten.
    if (now === undefined) continue;
    const before = (now as string[] | null) ?? [], after = wanted.get(other.id)!;
    if (before.length !== after.length || before.some(id => !after.includes(id))) changes.set(other.id, after);
  }
  return changes;
}

/** A file value's link and name: vault attachments are served from the site root. */
export function fileLink(source: string) {
  const last = source.split(/[?#]/)[0].split('/').pop() || source;
  let name = last; try { name = decodeURIComponent(last); } catch { /* a stray % keeps the raw name */ }
  // The vault names an imported file `<12 hex of its hash>-<name>`: the original name is shown.
  const vault = source.startsWith('attachments/');
  return { href: vault ? `/${source}` : source, name: vault ? name.replace(/^[0-9a-f]{12}-/, '') : name };
}

/** Whether a file value is an image a card can show (by its extension). */
export const isImageFile = (source: string) => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(source.split(/[?#]/)[0]);

export const formatUniqueId = (property: Property, n: number) => property.prefix ? `${property.prefix}-${n}` : String(n);

/**
 * Gives each row without one the next number of every unique ID property, in the order given (Notion numbers
 * existing rows when the property is added, then each new row). Returns the new `database` (counters moved on)
 * and the rows' new values; a row that already has a valid number keeps it.
 */
export function assignUniqueIds(raw: unknown, rows: readonly { id: string; values?: Record<string, unknown> }[]) {
  let database = record(raw) ? raw : {};
  const values = new Map<string, Record<string, unknown>>();
  for (const property of readDatabase(database)?.properties.filter(p => p.type === 'unique-id') ?? []) {
    let next = Math.max(property.next ?? 1, ...rows.map(row => (readCell(property, row.values?.[property.id]) as number | null ?? 0) + 1));
    for (const row of rows) {
      const current = values.get(row.id) ?? row.values ?? {};
      if (readCell(property, current[property.id])) continue;
      values.set(row.id, { ...current, [property.id]: next++ });
    }
    database = updateProperty(database, property.id, { next });
  }
  return { database, values };
}

/** YAML value to store for a user input; undefined means « remove the key » (empty cell). */
export function writeCell(property: Property, input: string | boolean | string[]): unknown {
  if (property.type === 'checkbox') return input === true ? true : undefined;
  if (property.type === 'multi-select') {
    const list = (Array.isArray(input) ? input : String(input).split(',')).map(item => item.trim()).filter(Boolean);
    return list.length ? [...new Set(list)] : undefined;
  }
  if (property.type === 'files' || property.type === 'relation') {
    const kind = property.type === 'files' ? 'source' : 'page';
    const list = (Array.isArray(input) ? input : [String(input)]).map(item => item.trim()).filter(item => readValue({ type: kind }, item) !== undefined);
    return list.length ? [...new Set(list)] : undefined;
  }
  const text = String(input).trim();
  if (!text) return undefined;
  if (property.type === 'number') { const number = Number(text.replace(',', '.')); return Number.isFinite(number) ? number : undefined; }
  if (property.type === 'date') return isDateValue(text) ? text : undefined;
  return text;
}

/**
 * Value after a property changes type, as Notion converts it. `null` removes the key (empty or unchecked);
 * undefined means it cannot be converted: the caller keeps the stored value untouched (shown as preserved, never lost).
 */
/**
 * What changing a property's type will do to the stored values (FN-173): converted, kept as they are (not readable
 * in the new type, shown as invalid until replaced) and partly lost (several options become one).
 */
export function conversionPreview(values: readonly unknown[], to: PropertyType) {
  let converted = 0, kept = 0, lost = 0;
  for (const value of values) {
    if (value === undefined || value === null || value === '') continue;
    const result = convertValue(value, to);
    if (result === undefined) kept++;
    else if (Array.isArray(value) && value.length > 1 && !Array.isArray(result) && to !== 'text') lost++;
    else converted++;
  }
  return { converted, kept, lost };
}

export function convertValue(value: unknown, to: PropertyType): unknown {
  if (value === undefined || value === null || value === '') return null;
  const text = Array.isArray(value) ? value.map(String).join(', ') : String(value);
  switch (to) {
    case 'multi-select': return Array.isArray(value) ? value.map(String) : writeCell({ id: '', name: '', type: to, options: [] }, text);
    case 'checkbox': return value === true || /^(true|oui|yes|1|x)$/i.test(text) ? true : value === false || /^(false|non|no|0)$/i.test(text) ? null : undefined;
    case 'number': { const number = typeof value === 'number' ? value : Number(text.replace(',', '.')); return Number.isFinite(number) && text.trim() !== '' ? number : undefined; }
    case 'date': return writeCell({ id: '', name: '', type: 'date', options: [] }, text);
    // Computed from the file or assigned by the database: stored values are left as they are.
    case 'created': case 'edited': case 'unique-id': case 'files': case 'relation': case 'rollup': case 'formula': case 'button': return undefined;
    default: return Array.isArray(value) && to !== 'text' ? value.map(String)[0] : text;
  }
}

/**
 * A property's options once `name` is changed (its new name, colour or group), or removed without `change`. Taking the
 * name of another option merges into it: that one stays as it is.
 */
export function editOption(options: readonly PropertyOption[], name: string, change?: Partial<PropertyOption>): PropertyOption[] {
  const gone = !change || (change.name !== undefined && change.name !== name && options.some(option => option.name === change.name));
  return gone ? options.filter(option => option.name !== name) : options.map(option => option.name === name ? { ...option, ...change } : option);
}

/** The options with `name` one place up (-1) or down (1) among those of its status group; undefined when it is already at that end. */
export function moveOption(options: readonly PropertyOption[], name: string, step: 1 | -1): PropertyOption[] | undefined {
  const group = (option?: PropertyOption) => option?.group ?? 'todo', at = options.findIndex(option => option.name === name);
  let to = at + step;
  while (options[to] && group(options[to]) !== group(options[at])) to += step;
  if (at < 0 || !options[to]) return undefined;
  const next = [...options]; [next[at], next[to]] = [next[to], next[at]];
  return next;
}

/** A stored value where the option `from` is now `to`, or is taken out; undefined when nothing is left. */
export function replaceOption(value: unknown, from: string, to?: string): unknown {
  if (Array.isArray(value)) {
    if (!value.some(name => String(name) === from)) return value;
    const names = value.flatMap(name => String(name) === from ? to === undefined ? [] : [to] : [name]);
    const kept = names.filter((name, index) => names.findIndex(other => String(other) === String(name)) === index);
    return kept.length ? kept : undefined;
  }
  return value === from ? to : value;
}

/** Option names a value uses, to add the missing ones to a select schema after a conversion. */
export const optionNames = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : typeof value === 'string' && value ? [value] : [];

/** Returns new front matter `database` without one property; its values stay in the rows' YAML, as unknown keys. */
export function removeProperty(raw: unknown, id: string): Record<string, unknown> {
  const base = record(raw) ? raw : {};
  return { ...base, properties: (Array.isArray(base.properties) ? base.properties : []).filter(entry => !(record(entry) && entry.id === id)) };
}

/** A free property id derived from its name: `Échéance` → `echeance`, then `echeance-2`… */
export function newPropertyId(name: string, taken: readonly string[]): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '').slice(0, 56) || 'propriete';
  const used = new Set([...taken, ...reservedKeys]);
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** Next option colour, cycling through Notion's palette in order. */
export const nextOptionColor = (options: readonly PropertyOption[]) => optionColors[options.length % optionColors.length];

/** Returns new front matter `database` with one property changed; other properties and unknown keys are kept. */
export function updateProperty(raw: unknown, id: string, patch: Partial<Omit<Property, 'id'>>): Record<string, unknown> {
  const base = record(raw) ? raw : {};
  const properties = Array.isArray(base.properties) ? base.properties : [];
  return { ...base, properties: properties.map(entry => record(entry) && entry.id === id ? { ...entry, ...patch } : entry) };
}

/** Returns new front matter `database` with a property appended. */
export function addProperty(raw: unknown, property: Omit<Property, 'options'> & { options?: PropertyOption[] }): Record<string, unknown> {
  const base = record(raw) ? raw : {};
  const { options, ...rest } = property;
  return { ...base, properties: [...(Array.isArray(base.properties) ? base.properties : []), options?.length ? { ...rest, options } : rest] };
}

/** The manual order of a database's rows (`database.order`, page ids); rows it does not list come after, as they are. */
export const rowOrder = (raw: unknown): string[] => record(raw) && Array.isArray(raw.order) ? raw.order.filter((id): id is string => typeof id === 'string') : [];
/** New `database` with `id` placed before `before` (or at the end), dropping ids of rows that no longer exist. */
export function moveRow(raw: unknown, existing: readonly string[], id: string, before?: string): Record<string, unknown> {
  const base = record(raw) ? raw : {};
  const known = new Set(existing), order = [...rowOrder(base).filter(other => known.has(other) && other !== id), ...existing.filter(other => !rowOrder(base).includes(other) && other !== id)];
  const at = before ? order.indexOf(before) : -1;
  order.splice(at < 0 ? order.length : at, 0, id);
  return { ...base, order };
}

/** Front matter of a new database, as Notion creates it: a title column (the page title) and « Étiquettes ». */
export const newDatabase = () => ({ properties: [{ id: 'tags', name: 'Étiquettes', type: 'multi-select' }] });
/** Front matter of a new board database: Notion starts it with a status property. */
export const newBoardDatabase = () => ({ properties: [{ id: 'status', name: 'Statut', type: 'status' }, { id: 'tags', name: 'Étiquettes', type: 'multi-select' }] });
/** Front matter of a new calendar database: Notion starts it with a date property. */
export const newCalendarDatabase = () => ({ properties: [{ id: 'date', name: 'Date', type: 'date' }, { id: 'tags', name: 'Étiquettes', type: 'multi-select' }] });
