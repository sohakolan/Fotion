import { readCell, type CellValue, type Property } from './properties.ts';

/**
 * Filters and sorts of a database view (docs/FOTIONMARK.md, « Filtres et tris »), stored as directive attributes:
 *   filter="status = \"En cours\" and due < today and tags contains Urgent and notes is empty"
 *   sort="due:asc,title:desc"
 * `title` is the page title (Notion's « Nom »). Rules are joined all by `and` or all by `or` (Notion's « Et » / « Ou »);
 * mixing both needs a group, its parentheses apart from the words: `a = 1 or ( b = 2 and c = 3 )`.
 * Without groups, a mixed filter is kept in the file and ignored.
 */

export const operators = ['=', '!=', '<', '>', '<=', '>=', 'contains', 'not contains', 'is empty', 'is not empty'] as const;
export type Operator = typeof operators[number];
export interface FilterRule { property: string; op: Operator; value?: string }
/** Rules joined their own way inside a filter, written between parentheses. */
export interface FilterGroup { join: 'and' | 'or'; rules: FilterNode[] }
export type FilterNode = FilterRule | FilterGroup;
export const isFilterGroup = (node: FilterNode): node is FilterGroup => 'rules' in node;
export interface SortRule { property: string; direction: 'asc' | 'desc' }
/** A row as the query sees it: its title and its front matter values. */
export interface QueryRow { title: string; values?: Record<string, unknown>; updated?: string; created?: string }

const unary: readonly Operator[] = ['is empty', 'is not empty'];
const word = /^[a-z][a-z0-9-]{0,63}$/;

/** Operators Notion offers for a property type; `title` behaves as text. */
export function operatorsFor(type: Property['type'] | 'title'): Operator[] {
  switch (type) {
    case 'number': case 'date': case 'created': case 'edited': case 'unique-id': return ['=', '!=', '<', '>', '<=', '>=', 'is empty', 'is not empty'];
    case 'select': case 'status': return ['=', '!=', 'is empty', 'is not empty'];
    case 'multi-select': return ['contains', 'not contains', 'is empty', 'is not empty'];
    case 'relation': return ['contains', 'not contains', 'is empty', 'is not empty'];
    case 'files': return ['is empty', 'is not empty'];
    case 'checkbox': return ['='];
    // The result may be a number, a date or a text: the rule compares with what it is.
    case 'formula': case 'rollup': return [...operators];
    default: return ['=', '!=', 'contains', 'not contains', 'is empty', 'is not empty'];
  }
}

/** Parses a filter; undefined when the text is not a valid expression (the attribute is then kept but ignored). */
export function parseFilter(text: string | undefined): FilterNode[] | undefined {
  return parseFilterWithJoin(text)?.rules;
}
/** How the rules of a filter are joined; `and` when there is a single rule or none. */
export const filterJoin = (text: string | undefined): 'and' | 'or' => parseFilterWithJoin(text)?.join ?? 'and';

const maxGroupDepth = 10;
function parseFilterWithJoin(text: string | undefined): FilterGroup | undefined {
  if (!text?.trim()) return { rules: [], join: 'and' };
  const tokens = text.match(/"(?:[^"\\]|\\.)*"|<=|>=|!=|[=<>]|[^\s"=<>!]+/g) ?? [];
  let i = 0;
  const take = (...words: string[]) => { if (words.every((w, n) => tokens[i + n] === w)) { i += words.length; return true; } return false; };
  const list = (depth: number): FilterGroup | undefined => {
    const rules: FilterNode[] = [];
    let join: 'and' | 'or' | undefined;
    while (i < tokens.length && !(depth && tokens[i] === ')')) {
      if (rules.length) {
        const next = take('and') ? 'and' : take('or') ? 'or' : undefined;
        if (!next || (join && next !== join)) return undefined;
        join = next;
      }
      if (take('(')) {
        const group = depth < maxGroupDepth ? list(depth + 1) : undefined;
        if (!group?.rules.length || !take(')')) return undefined;
        rules.push(group); continue;
      }
      const property = tokens[i++];
      if (!property || !word.test(property)) return undefined;
      const op = take('is', 'not', 'empty') ? 'is not empty' : take('is', 'empty') ? 'is empty' : take('not', 'contains') ? 'not contains' : take('contains') ? 'contains' : (['=', '!=', '<', '>', '<=', '>='] as const).find(o => take(o));
      if (!op) return undefined;
      if (unary.includes(op)) { rules.push({ property, op }); continue; }
      const raw = tokens[i++];
      if (raw === undefined || raw === 'and' || raw === 'or') return undefined;
      rules.push({ property, op, value: raw.startsWith('"') ? raw.slice(1, -1).replace(/\\(.)/g, '$1') : raw });
    }
    return { rules, join: join ?? 'and' };
  };
  return list(0);
}

export function writeFilter(rules: readonly FilterNode[], join: 'and' | 'or' = 'and'): string {
  return rules.map(rule => isFilterGroup(rule) ? `( ${writeFilter(rule.rules, rule.join)} )` : unary.includes(rule.op) ? `${rule.property} ${rule.op}`
    : `${rule.property} ${rule.op} ${/^[^\s"=<>!()]+$/.test(rule.value ?? '') && rule.value !== 'and' && rule.value !== 'or' ? rule.value : `"${(rule.value ?? '').replace(/["\\]/g, '\\$&')}"`}`).join(` ${join} `);
}

export function parseSort(text: string | undefined): SortRule[] {
  return (text ?? '').split(',').map(part => part.trim().split(':')).filter(([property]) => property && word.test(property))
    .map(([property, direction]) => ({ property, direction: direction === 'desc' ? 'desc' : 'asc' }));
}
export const writeSort = (rules: readonly SortRule[]) => rules.map(rule => `${rule.property}:${rule.direction}`).join(',');

const titleProperty: Property = { id: 'title', name: 'Nom', type: 'text', options: [] };
/** A row's value for a property: the title, the file's creation or last change (`created`, `edited`, read-only), or its front matter value. */
export const rowCell = (row: QueryRow, property: Property): CellValue => property.id === 'title' ? row.title || null : property.type === 'edited' ? row.updated || null : property.type === 'created' ? row.created || null : readCell(property, row.values?.[property.id]) ?? null;
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr');

/** Notion's relative dates for a date filter, as words in the expression (`due < next-week`). */
export const relativeDates = ['today', 'yesterday', 'tomorrow', 'last-week', 'next-week', 'last-month', 'next-month'] as const;
/** The day a filter value stands for: a relative word from `today`, or the value itself. */
export function resolveDay(value: string, today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const shift = (days: number, months = 0) => new Date(Date.UTC(y, m - 1 + months, d + days)).toISOString().slice(0, 10);
  switch (value) {
    case 'today': return today;
    case 'yesterday': return shift(-1);
    case 'tomorrow': return shift(1);
    case 'last-week': return shift(-7);
    case 'next-week': return shift(7);
    case 'last-month': return shift(0, -1);
    case 'next-month': return shift(0, 1);
    default: return value;
  }
}

/** Computed properties are not stored in the row: the caller gives their value (a number, an ISO date or a text). */
export const isComputed = (property: Property) => property.type === 'formula' || property.type === 'rollup';

function matches(value: CellValue, rule: FilterRule, source: Property, today: string): boolean {
  const property: Property = !isComputed(source) ? source : { ...source, type: typeof value === 'number' ? 'number' : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|\/|$)/.test(value) ? 'date' : 'text' };
  const empty = value === null || (Array.isArray(value) && !value.length);
  if (rule.op === 'is empty') return empty;
  if (rule.op === 'is not empty') return !empty;
  // A rule still being written (no value yet) shows every row, as in Notion.
  if (!rule.value) return true;
  const dated = property.type === 'date' || property.type === 'created' || property.type === 'edited';
  const wanted = dated ? resolveDay(rule.value ?? '', today) : property.type === 'number' ? rule.value.replace(',', '.') : rule.value;
  if (property.type === 'checkbox') return (value === true) === (wanted === 'true');
  if (Array.isArray(value) || property.type === 'multi-select') {
    const has = (value as string[] | null ?? []).some(item => fold(item) === fold(wanted));
    return rule.op === 'not contains' ? !has : rule.op === 'contains' || rule.op === '=' ? has : false;
  }
  if (rule.op === 'contains' || rule.op === 'not contains') return (value !== null && fold(String(value)).includes(fold(wanted))) === (rule.op === 'contains');
  const numeric = property.type === 'number' || property.type === 'unique-id';
  if (numeric && (value === null || !Number.isFinite(Number(wanted)))) return rule.op === '!=';
  if (value === null) return rule.op === '!=';
  const order = numeric ? Math.sign(Number(value) - Number(wanted)) : dated ? Math.sign(String(value).slice(0, 10).localeCompare(wanted.slice(0, 10))) : fold(String(value)) === fold(wanted) ? 0 : fold(String(value)).localeCompare(fold(wanted), 'fr', { numeric: true }) || 1;
  switch (rule.op) {
    case '=': return order === 0;
    case '!=': return order !== 0;
    case '<': return order < 0;
    case '>': return order > 0;
    case '<=': return order <= 0;
    default: return order >= 0;
  }
}

function compare(a: CellValue, b: CellValue, property: Property): number {
  if (property.type === 'select' || property.type === 'status') {
    const names = property.options.map(o => o.name);
    return names.indexOf(String(a)) - names.indexOf(String(b));
  }
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' || typeof b === 'boolean') return Number(a === true) - Number(b === true);
  return String(a).localeCompare(String(b), 'fr', { numeric: true, sensitivity: 'base' });
}

/**
 * Rows a view shows, in its order. Unknown properties in a rule are ignored (the rule stays in the file);
 * empty values sort last in both directions, as in Notion. `search` matches the title and text values.
 */
export function queryRows<T extends QueryRow>(rows: readonly T[], properties: readonly Property[], view: { filter?: readonly FilterNode[]; join?: 'and' | 'or'; sort?: readonly SortRule[]; search?: string; today?: string; order?: readonly string[]; compute?: (row: T, property: Property) => CellValue }): T[] {
  // A computed value is worked out once per row, however many rules, comparisons and searches read it.
  const results = new Map<T, Map<string, CellValue>>();
  const cell = (row: T, property: Property): CellValue => {
    if (!isComputed(property)) return rowCell(row, property);
    const known = results.get(row) ?? new Map<string, CellValue>(); results.set(row, known);
    if (!known.has(property.id)) known.set(property.id, view.compute?.(row, property) ?? null);
    return known.get(property.id)!;
  };
  const find = (id: string) => id === 'title' ? titleProperty : properties.find(p => p.id === id);
  // The local day, as the user sees it: a UTC day would shift near midnight.
  const today = view.today ?? new Date().toLocaleDateString('sv-SE');
  const search = fold(view.search?.trim() ?? '');
  // Under « Ou », a rule still being written (no value) is left out instead of matching every row.
  const written = (node: FilterNode): boolean => isFilterGroup(node) ? node.rules.some(written) : !!node.value || unary.includes(node.op) || !find(node.property);
  const passes = (row: T, rules: readonly FilterNode[], join: 'and' | 'or' = 'and'): boolean => {
    const test = (node: FilterNode) => { if (isFilterGroup(node)) return passes(row, node.rules, node.join); const property = find(node.property); return !property || matches(cell(row, property), node, property, today); };
    if (join === 'and') return rules.every(test);
    const ready = rules.filter(written);
    return !ready.length || ready.some(test);
  };
  const kept = (row: T) => passes(row, view.filter ?? [], view.join);
  const shown = rows.filter(row => kept(row)
    && (!search || [titleProperty, ...properties].some(p => { const value = cell(row, p); return value !== null && typeof value !== 'boolean' && fold(Array.isArray(value) ? value.join(' ') : String(value)).includes(search); })));
  const sorts = (view.sort ?? []).flatMap(rule => { const property = find(rule.property); return property ? [{ property, sign: rule.direction === 'desc' ? -1 : 1 }] : []; });
  // Without a sort, the database's manual order (row ids), then the rows it does not list, as given.
  if (!sorts.length) {
    if (!view.order?.length) return shown;
    const rank = new Map(view.order.map((id, index) => [id, index]));
    const at = (row: T, index: number) => { const id = (row as T & { id?: string }).id; return id !== undefined && rank.has(id) ? rank.get(id)! : view.order!.length + index; };
    return shown.map((row, index) => ({ row, key: at(row, index) })).sort((a, b) => a.key - b.key).map(entry => entry.row);
  }
  return shown.map((row, index) => ({ row, index })).sort((x, y) => {
    for (const { property, sign } of sorts) {
      const a = cell(x.row, property), b = cell(y.row, property);
      const aEmpty = a === null || (Array.isArray(a) && !a.length), bEmpty = b === null || (Array.isArray(b) && !b.length);
      if (aEmpty || bEmpty) { if (aEmpty !== bEmpty) return aEmpty ? 1 : -1; continue; }
      const order = compare(a, b, property) * sign;
      if (order) return order;
    }
    return x.index - y.index;
  }).map(entry => entry.row);
}
