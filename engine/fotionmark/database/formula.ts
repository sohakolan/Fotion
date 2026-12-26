import { dateEnds, formatNumber, isDateValue, numberFormats, readCell, type NumberFormat, type Property } from './properties.ts';
import type { QueryRow } from './query.ts';

/**
 * Formulas of a database (docs/FOTIONMARK.md, « Formules »): `prop("Prix") * 1.2`. Parsed and evaluated here,
 * never with `eval`; the expression is stored in the schema, the result is computed each time and never written.
 */

/** `end` only for an interval; every operation but `dateEnd` works on its start. */
export interface FormulaDate { date: string; end?: string }
/** A linked page: `.prop("…")` reads its properties; anywhere a text is expected it is its title. */
export interface FormulaPage { page: string; title: string }
export type FormulaValue = number | string | boolean | null | FormulaDate | FormulaPage | FormulaValue[];
/** A formula that cannot be read or computed; `at` is the position in the text, when known. */
export class FormulaError extends Error {
  readonly at?: number;
  constructor(message: string, at?: number) { super(message); this.at = at; }
}

type Token = { kind: 'number' | 'text' | 'word' | 'sign' | 'end'; text: string; at: number };
type Node =
  | { kind: 'value'; value: FormulaValue }
  | { kind: 'prop'; name: string; at: number }
  | { kind: 'field'; of: Node; name: string; at: number }
  | { kind: 'variable'; name: string }
  | { kind: 'list'; items: Node[] }
  | { kind: 'let'; names: string[]; values: Node[]; body: Node }
  | { kind: 'call'; name: string; args: Node[]; at: number };

const maxLength = 5000, maxDepth = 100;
const unquote = (text: string) => text.slice(1, -1).replace(/\\(.)/g, '$1');

const aliases: Record<string, string> = Object.assign(Object.create(null), { '&&': 'and', '||': 'or', '!': 'not' });
const reserved = ['true', 'false', 'and', 'or', 'not', 'prop', 'current', 'index'];

function tokenize(text: string): Token[] {
  if (text.length > maxLength) throw new FormulaError(`Formule trop longue (${maxLength} caractères au plus)`);
  const pattern = /\s+|(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*")|([\p{L}_][\p{L}\p{N}_]*)|(==|!=|<=|>=|&&|\|\||[-+*/%^<>(),?:.!\[\]])/gyu, tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (!match) throw new FormulaError(text[at] === '"' ? 'Guillemet non fermé' : `Caractère inattendu « ${text[at]} »`, at);
    const kind = match[1] ? 'number' : match[2] ? 'text' : match[3] ? 'word' : match[4] ? 'sign' : undefined;
    if (kind) tokens.push({ kind, text: aliases[match[0]] ?? match[0], at });
    at = pattern.lastIndex;
  }
  return [...tokens, { kind: 'end', text: '', at }];
}

// Loosest first; `^` binds to the right and is read with the unary operators.
const levels = [['or'], ['and'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

function parse(text: string): Node {
  const tokens = tokenize(text);
  let i = 0, depth = 0;
  /** The names usable here: those of `let`, and `current` and `index` in what is computed for each item of a list. */
  let scope: string[] = [];
  const within = <T>(names: string[], read: () => T): T => { const outer = scope; scope = [...scope, ...names]; try { return read(); } finally { scope = outer; } };
  const is = (sign: string) => tokens[i].kind !== 'text' && tokens[i].text === sign;
  const expect = (sign: string) => { if (!is(sign)) throw new FormulaError(`« ${sign} » attendu`, tokens[i].at); i++; };
  const expression = (): Node => {
    if (++depth > maxDepth) throw new FormulaError('Formule trop imbriquée', tokens[i].at);
    const test = binary(0), at = tokens[i].at;
    let node = test;
    if (is('?')) { i++; const yes = expression(); expect(':'); node = { kind: 'call', name: 'if', args: [test, yes, expression()], at }; }
    depth--;
    return node;
  };
  const binary = (level: number): Node => {
    if (level === levels.length) return unary();
    let left = binary(level + 1);
    while (tokens[i].kind !== 'text' && levels[level].includes(tokens[i].text)) {
      const { text: name, at } = tokens[i++];
      left = { kind: 'call', name, args: [left, binary(level + 1)], at };
    }
    return left;
  };
  const unary = (): Node => {
    if (++depth > maxDepth) throw new FormulaError('Formule trop imbriquée', tokens[i].at);
    const { at } = tokens[i];
    let node: Node;
    if (is('-') || is('not')) { const name = is('-') ? 'negate' : 'not'; i++; node = { kind: 'call', name, args: [unary()], at }; }
    else {
      node = primary();
      if (is('^')) { i++; node = { kind: 'call', name: '^', args: [node, unary()], at }; }
    }
    depth--;
    return node;
  };
  /** What follows a value: `.name(…)` gives it to a function as its first argument, `.prop("…")` reads a linked page. */
  const primary = (): Node => {
    let node = operand();
    while (is('.')) {
      i++; const name = tokens[i++];
      if (name.kind !== 'word' || !is('(')) throw new FormulaError('Fonction attendue après « . »', name.at);
      i++; node = name.text === 'prop' ? { kind: 'field', of: node, name: property(), at: name.at } : call(name, [node]);
    }
    return node;
  };
  /** After « prop( ». */
  const property = () => {
    if (tokens[i].kind !== 'text') throw new FormulaError('Nom de propriété attendu entre guillemets', tokens[i].at);
    const name = unquote(tokens[i++].text); expect(')'); return name;
  };
  /** After « name( », `args` holding what came before a dot. */
  const call = (token: Token, args: Node[]): Node => {
    const known = Object.hasOwn(functions, token.text) ? functions[token.text] : undefined;
    if (!known) throw new FormulaError(`Fonction « ${token.text} » inconnue`, token.at);
    const argument = () => { args.push(known.each && args.length ? within(['current', 'index'], expression) : expression()); };
    if (!is(')')) do argument(); while (is(',') && ++i);
    expect(')');
    if (args.length < known.min || args.length > known.max) throw new FormulaError(`Nombre d’arguments incorrect pour « ${token.text} »`, token.at);
    return { kind: 'call', name: token.text, args, at: token.at };
  };
  /** After « let( »: a name, its value, then the result; `lets` takes several names. */
  const declare = (many: boolean): Node => {
    const names: string[] = [], values: Node[] = [];
    const rest = (): Node => {
      const { kind, text: name, at } = tokens[i];
      if (kind !== 'word' || reserved.includes(name)) throw new FormulaError('Nom de variable attendu', at);
      i++; expect(','); names.push(name); values.push(expression()); expect(',');
      return within([name], () => many && tokens[i].kind === 'word' && tokens[i + 1].text === ',' ? rest() : expression());
    };
    const body = rest(); expect(')');
    return { kind: 'let', names, values, body };
  };
  const operand = (): Node => {
    const token = tokens[i++];
    if (token.kind === 'number') return { kind: 'value', value: Number(token.text) };
    if (token.kind === 'text') return { kind: 'value', value: unquote(token.text) };
    if (token.text === '(') { const node = expression(); expect(')'); return node; }
    if (token.text === '[') { const items: Node[] = []; if (!is(']')) do items.push(expression()); while (is(',') && ++i); expect(']'); return { kind: 'list', items }; }
    if (token.kind !== 'word') throw new FormulaError(token.kind === 'end' ? 'Formule incomplète' : `« ${token.text} » inattendu`, token.at);
    if (token.text === 'true' || token.text === 'false') return { kind: 'value', value: token.text === 'true' };
    if (!is('(') && scope.includes(token.text)) return { kind: 'variable', name: token.text };
    if (!is('(')) throw new FormulaError(`« ${token.text} » inconnu : une propriété s’écrit prop("Nom")`, token.at);
    i++;
    if (token.text === 'prop') return { kind: 'prop', name: property(), at: token.at };
    return token.text === 'let' || token.text === 'lets' ? declare(token.text === 'lets') : call(token, []);
  };
  const node = expression();
  if (tokens[i].kind !== 'end') throw new FormulaError(`« ${tokens[i].text} » inattendu`, tokens[i].at);
  return node;
}

/** A formula is read once, then computed for each row. */
const parsed = new Map<string, Node>();
function read(text: string): Node {
  const known = parsed.get(text) ?? parse(text);
  if (parsed.size > 200) parsed.clear();
  parsed.set(text, known); return known;
}

const isDate = (value: FormulaValue): value is FormulaDate => typeof value === 'object' && value !== null && 'date' in value;
const isPage = (value: FormulaValue): value is FormulaPage => typeof value === 'object' && value !== null && 'page' in value;
const truthy = (value: FormulaValue): boolean => Array.isArray(value) ? value.length > 0 : !!value;
/** A result as plain text: dates ISO, lists joined, nothing for an empty value. */
export const formulaPlain = (value: FormulaValue): string => value === null ? '' : Array.isArray(value) ? value.map(formulaPlain).join(', ') : isDate(value) ? value.end ? `${value.date}/${value.end}` : value.date : isPage(value) ? value.title : String(value);

function number(value: FormulaValue): number {
  if (value === null) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return Number(value);
  throw new FormulaError(`Nombre attendu, « ${formulaPlain(value)} » reçu`);
}
function finite(value: number): number {
  if (!Number.isFinite(value)) throw new FormulaError('Résultat impossible (division par zéro ou nombre trop grand)');
  return value;
}
function date(value: FormulaValue): FormulaDate | null {
  if (value === null || isDate(value)) return value;
  throw new FormulaError(`Date attendue, « ${formulaPlain(value)} » reçu`);
}
const numbers = (args: FormulaValue[]) => (args.flat(Infinity as 1) as FormulaValue[]).filter(value => value !== null).map(value => number(value as FormulaValue));
function same(a: FormulaValue, b: FormulaValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => same(value, b[index]));
  if (isPage(a) || isPage(b)) return isPage(a) && isPage(b) ? a.page === b.page : typeof (isPage(a) ? b : a) === 'string' && formulaPlain(a) === formulaPlain(b);
  return isDate(a) && isDate(b) ? a.date === b.date && a.end === b.end : a === b;
}
function order(a: FormulaValue, b: FormulaValue): number {
  if (isDate(a) && isDate(b)) return a.date < b.date ? -1 : Number(a.date > b.date);
  if ((typeof a === 'string' || isPage(a)) && (typeof b === 'string' || isPage(b))) return formulaPlain(a).localeCompare(formulaPlain(b), 'fr', { numeric: true, sensitivity: 'base' });
  return number(a) - number(b);
}

// Dates carry no zone: the arithmetic runs in UTC, so a change to summer time never shifts a day.
const time = (value: FormulaDate) => new Date(value.date.length === 10 ? `${value.date}T00:00Z` : `${value.date.slice(0, 16)}Z`);
const lengths: Record<string, number> = { minute: 60_000, hour: 3_600_000, day: 86_400_000, week: 604_800_000 };
const months: Record<string, number> = { month: 1, quarter: 3, year: 12 };
function unitOf(value: FormulaValue): string {
  const unit = formulaPlain(value).replace(/s$/, '');
  if (!Object.hasOwn(lengths, unit) && !Object.hasOwn(months, unit)) throw new FormulaError(`Unité « ${formulaPlain(value)} » inconnue : minutes, hours, days, weeks, months, quarters ou years`);
  return unit;
}
function shift(value: FormulaDate, amount: number, unit: string): FormulaDate {
  const start = time(value);
  let moved: Date;
  if (Object.hasOwn(lengths, unit)) moved = new Date(start.getTime() + amount * lengths[unit]);
  else {
    // 31 January + 1 month is the last day of February, not the 3rd of March.
    const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + Math.trunc(amount) * months[unit], 1, start.getUTCHours(), start.getUTCMinutes()));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    moved = new Date(first.getTime() + (Math.min(start.getUTCDate(), last) - 1) * lengths.day);
  }
  if (Number.isNaN(moved.getTime()) || moved.getUTCFullYear() < 1 || moved.getUTCFullYear() > 9999) throw new FormulaError('Date hors limites');
  return { date: moved.toISOString().slice(0, value.date.length === 10 && unit !== 'minute' && unit !== 'hour' ? 10 : 16) };
}
function between(a: FormulaDate, b: FormulaDate, unit: string): number {
  const to = time(a), from = time(b);
  if (Object.hasOwn(lengths, unit)) return Math.trunc((to.getTime() - from.getTime()) / lengths[unit]);
  let count = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const reached = time(shift(b, count, 'month')).getTime();
  if (count > 0 && reached > to.getTime()) count--; else if (count < 0 && reached < to.getTime()) count++;
  return Math.trunc(count / months[unit]);
}

function list(value: FormulaValue): FormulaValue[] {
  if (value === null) return [];
  if (Array.isArray(value)) return value;
  throw new FormulaError(`Liste attendue, « ${formulaPlain(value)} » reçu`);
}
/** The place of an item, counted from the end when negative. */
const place = (value: FormulaValue, length: number) => { const at = Math.trunc(number(value)); return at < 0 ? Math.max(0, length + at) : at; };
function wholeNumber(value: FormulaValue): number { return Math.trunc(number(value)); }

/** What one result may weigh (characters and items) and how much one row may compute: a formula never freezes the page. */
const maxSize = 200_000, maxSteps = 300_000;
const sizes = new WeakMap<object, number>();
function size(value: FormulaValue): number {
  if (typeof value === 'string') return value.length + 1;
  if (!Array.isArray(value)) return isPage(value) ? value.title.length + 1 : 1;
  const known = sizes.get(value) ?? value.reduce<number>((total, item) => total + size(item), 1); sizes.set(value, known); return known;
}
const tooLarge = () => new FormulaError('Résultat trop long');
/** Texts put together, their length checked first. */
function build(parts: string[], separator = ''): string {
  if (parts.reduce((total, part) => total + part.length + separator.length, 0) > maxSize) throw tooLarge();
  return parts.join(separator);
}

const monthNames = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dayNames = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const shortMonths = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function formatDate(value: FormulaDate, pattern: string): string {
  const at = time(value), two = (n: number) => String(n).padStart(2, '0'), year = String(at.getUTCFullYear()).padStart(4, '0'), hour = at.getUTCHours();
  const parts: Record<string, string> = {
    YYYY: year, YY: year.slice(2), MMMM: monthNames[at.getUTCMonth()], MMM: shortMonths[at.getUTCMonth()], MM: two(at.getUTCMonth() + 1), M: String(at.getUTCMonth() + 1), DD: two(at.getUTCDate()), D: String(at.getUTCDate()),
    dddd: dayNames[at.getUTCDay()], ddd: `${dayNames[at.getUTCDay()].slice(0, 3)}.`, HH: two(hour), H: String(hour), hh: two(hour % 12 || 12), h: String(hour % 12 || 12), mm: two(at.getUTCMinutes()), A: hour < 12 ? 'AM' : 'PM',
  };
  // Text between brackets is kept as it is.
  return pattern.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|A/g, (found, kept?: string) => kept ?? parts[found] ?? found);
}
/** The ISO week: the one holding the year's first Thursday is number 1. */
function weekOf(value: FormulaDate): number {
  const day = new Date(Math.floor(time(value).getTime() / lengths.day) * lengths.day); day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  return Math.ceil(((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 1)) / lengths.day + 1) / 7);
}

type Lazy = (current?: FormulaValue, index?: number) => FormulaValue;
interface Work { now: string; spend: (steps: number) => void }
/** `each`: the arguments after the first are computed for each item, as `current`. */
interface Definition { min: number; max: number; each?: boolean; run: (args: Lazy[], work: Work) => FormulaValue }
const eager = (min: number, max: number, run: (args: FormulaValue[], work: Work) => FormulaValue): Definition => ({ min, max, run: (args, work) => {
  const values = args.map(arg => arg()); work.spend(values.reduce<number>((total, value) => total + (Array.isArray(value) ? value.length : 0), 0)); return run(values, work);
} });
const extreme = (pick: (...values: number[]) => number) => eager(1, Infinity, args => { const all = numbers(args); return all.length ? all.reduce((a, b) => pick(a, b)) : null; });
const math = (run: (value: number) => number) => eager(1, 1, ([value]) => finite(run(number(value))));
const ofDate = (run: (at: Date, value: FormulaDate) => number) => eager(1, 1, ([value]) => { const day = date(value); return day && run(time(day), day); });
const ofText = (run: (text: string) => string) => eager(1, 1, ([value]) => run(formulaPlain(value)));
const each = (run: (items: FormulaValue[], body: (item: FormulaValue, index: number) => FormulaValue) => FormulaValue, min = 2): Definition => ({ min, max: 2, each: true, run: ([items, body]) => run(list(items()), (item, index) => body ? body(item, index) : item) });
const operator = (sign: string): Definition => eager(2, 2, ([a, b]) => signs[sign](a, b));
const dateShift = (way: 1 | -1) => eager(3, 3, ([value, amount, unit]) => { const start = date(value), name = unitOf(unit); return start && shift(start, way * number(amount), name); });
const listOrText = (value: FormulaValue): FormulaValue[] | string => Array.isArray(value) ? value : formulaPlain(value);

const functions: Record<string, Definition> = {
  // Only the branch taken is computed.
  if: { min: 3, max: 3, run: ([test, yes, no]) => truthy(test()) ? yes() : no() },
  ifs: { min: 2, max: Infinity, run: args => { for (let i = 0; i + 1 < args.length; i += 2) if (truthy(args[i]())) return args[i + 1](); return args.length % 2 ? args[args.length - 1]() : null; } },
  and: { min: 1, max: Infinity, run: args => args.every(arg => truthy(arg())) },
  or: { min: 1, max: Infinity, run: args => args.some(arg => truthy(arg())) },
  not: eager(1, 1, ([value]) => !truthy(value)),
  empty: eager(1, 1, ([value]) => !truthy(value)),
  equal: operator('=='), unequal: operator('!='),
  // Text. Searches are for the text as written, not for a regular expression.
  concat: eager(1, Infinity, args => args.every(Array.isArray) ? (args as FormulaValue[][]).flat() : build(args.map(formulaPlain))),
  format: ofText(text => text),
  length: eager(1, 1, ([value]) => Array.isArray(value) ? value.length : [...formulaPlain(value)].length),
  contains: eager(2, 2, ([value, part]) => Array.isArray(value) ? value.some(item => same(item, part)) : formulaPlain(value).includes(formulaPlain(part))),
  lower: ofText(text => text.toLocaleLowerCase('fr')), upper: ofText(text => text.toLocaleUpperCase('fr')), trim: ofText(text => text.trim()),
  substring: eager(2, 3, ([value, from, to = null]) => { const letters = [...formulaPlain(value)]; return letters.slice(Math.max(0, wholeNumber(from)), to === null ? undefined : Math.max(0, wholeNumber(to))).join(''); }),
  repeat: eager(2, 2, ([value, count]) => { const text = formulaPlain(value), times = Math.max(0, wholeNumber(count)); if (text.length * times > maxSize) throw tooLarge(); return text.repeat(times); }),
  replace: eager(3, 3, ([value, from, to]) => { const text = formulaPlain(value), part = formulaPlain(from), at = text.indexOf(part); return !part || at < 0 ? text : build([text.slice(0, at), formulaPlain(to), text.slice(at + part.length)]); }),
  replaceAll: eager(3, 3, ([value, from, to]) => { const text = formulaPlain(value), part = formulaPlain(from); return part ? build(text.split(part), formulaPlain(to)) : text; }),
  split: eager(1, 2, ([value, separator = ' ']) => { const text = formulaPlain(value); return text ? text.split(formulaPlain(separator)) : []; }),
  join: eager(1, 2, ([items, separator = '']) => build(list(items).map(formulaPlain), formulaPlain(separator))),
  toNumber: eager(1, 1, ([value]) => { if (typeof value !== 'string') return isDate(value) ? time(value).getTime() : number(value); const text = value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'), result = Number(text); return text && Number.isFinite(result) ? result : null; }),
  formatNumber: eager(2, 2, ([value, format]) => { const name = formulaPlain(format).replace('commas', 'comma'); if (!(numberFormats as readonly string[]).includes(name)) throw new FormulaError(`Format « ${name} » inconnu : ${numberFormats.join(', ')}`); return value === null ? '' : formatNumber(number(value), name as NumberFormat); }),
  // Numbers.
  add: operator('+'), subtract: operator('-'), multiply: operator('*'), divide: operator('/'), mod: operator('%'), pow: operator('^'),
  round: eager(1, 2, ([value, digits = 0]) => { const factor = 10 ** Math.min(10, Math.max(0, wholeNumber(digits))); return finite(Math.round(number(value) * factor) / factor); }),
  floor: math(Math.floor), ceil: math(Math.ceil), abs: math(Math.abs), sign: math(Math.sign), sqrt: math(Math.sqrt), cbrt: math(Math.cbrt), exp: math(Math.exp), ln: math(Math.log), log10: math(Math.log10), log2: math(Math.log2),
  pi: eager(0, 0, () => Math.PI), e: eager(0, 0, () => Math.E),
  sum: eager(1, Infinity, args => finite(numbers(args).reduce((a, b) => a + b, 0))),
  min: extreme(Math.min), max: extreme(Math.max),
  mean: eager(1, Infinity, args => { const all = numbers(args); return all.length ? finite(all.reduce((a, b) => a + b, 0) / all.length) : null; }),
  median: eager(1, Infinity, args => { const all = numbers(args).sort((a, b) => a - b), middle = all.length >> 1; return all.length ? all.length % 2 ? all[middle] : (all[middle - 1] + all[middle]) / 2 : null; }),
  // Dates.
  now: eager(0, 0, (_, { now }) => ({ date: now })),
  today: eager(0, 0, (_, { now }) => ({ date: now.slice(0, 10) })),
  dateStart: eager(1, 1, ([value]) => { const day = date(value); return day && { date: day.date }; }),
  dateEnd: eager(1, 1, ([value]) => { const day = date(value); return day && { date: day.end ?? day.date }; }),
  dateRange: eager(2, 2, ([a, b]) => { const start = date(a), end = date(b); if (!start || !end) return start; if (end.date < start.date) throw new FormulaError('La fin est avant le début'); return { date: start.date, end: end.date }; }),
  dateAdd: dateShift(1), dateSubtract: dateShift(-1),
  dateBetween: eager(3, 3, ([a, b, unit]) => { const to = date(a), from = date(b), name = unitOf(unit); return to && from && between(to, from, name); }),
  parseDate: eager(1, 1, ([value]) => { const text = formulaPlain(value); if (!text) return null; if (!isDateValue(text) || text.includes('/')) throw new FormulaError(`« ${text} » n’est pas une date AAAA-MM-JJ`); return { date: text.slice(0, 16) }; }),
  formatDate: eager(2, 2, ([value, pattern]) => { const day = date(value); return day ? formatDate(day, formulaPlain(pattern)) : ''; }),
  minute: ofDate(at => at.getUTCMinutes()), hour: ofDate(at => at.getUTCHours()), day: ofDate(at => at.getUTCDay() || 7), date: ofDate(at => at.getUTCDate()),
  week: ofDate((_, value) => weekOf(value)), month: ofDate(at => at.getUTCMonth() + 1), year: ofDate(at => at.getUTCFullYear()),
  // Lists.
  at: eager(2, 2, ([items, index]) => list(items).at(wholeNumber(index)) ?? null),
  first: eager(1, 1, ([items]) => list(items)[0] ?? null), last: eager(1, 1, ([items]) => list(items).at(-1) ?? null),
  slice: eager(2, 3, ([value, from, to = null]) => { const items = listOrText(value); return items.slice(place(from, items.length), to === null ? undefined : place(to, items.length)); }),
  reverse: eager(1, 1, ([items]) => [...list(items)].reverse()),
  unique: eager(1, 1, ([items], { spend }) => { const kept: FormulaValue[] = []; for (const item of list(items)) { spend(kept.length); if (!kept.some(other => same(other, item))) kept.push(item); } return kept; }),
  flat: eager(1, 1, ([items]) => list(items).flat() as FormulaValue[]),
  includes: eager(2, 2, ([items, value]) => list(items).some(item => same(item, value))),
  map: each((items, body) => items.map(body)),
  filter: each((items, body) => items.filter((item, index) => truthy(body(item, index)))),
  find: each((items, body) => items.find((item, index) => truthy(body(item, index))) ?? null),
  findIndex: each((items, body) => items.findIndex((item, index) => truthy(body(item, index)))),
  some: each((items, body) => items.some((item, index) => truthy(body(item, index)))),
  every: each((items, body) => items.every((item, index) => truthy(body(item, index)))),
  count: each((items, body) => items.filter((item, index) => truthy(body(item, index))).length, 1),
  // Empty values last.
  sort: each((items, body) => items.map((item, index) => ({ item, key: body(item, index) })).sort((a, b) => a.key === null || b.key === null ? Number(a.key === null) - Number(b.key === null) : order(a.key, b.key)).map(({ item }) => item), 1),
};
const signs: Record<string, (a: FormulaValue, b: FormulaValue) => FormulaValue> = {
  '+': (a, b) => [a, b].some(value => typeof value === 'string' || isPage(value)) ? build([formulaPlain(a), formulaPlain(b)]) : finite(number(a) + number(b)),
  '-': (a, b) => finite(number(a) - number(b)), '*': (a, b) => finite(number(a) * number(b)),
  '/': (a, b) => finite(number(a) / number(b)), '%': (a, b) => finite(number(a) % number(b)), '^': (a, b) => finite(number(a) ** number(b)),
  '==': same, '!=': (a, b) => !same(a, b),
  // An empty value is neither before nor after another one.
  '<': (a, b) => a !== null && b !== null && order(a, b) < 0, '>': (a, b) => a !== null && b !== null && order(a, b) > 0,
  '<=': (a, b) => a !== null && b !== null && order(a, b) <= 0, '>=': (a, b) => a !== null && b !== null && order(a, b) >= 0,
};
/** Function names, for the help shown under the formula field. */
export const formulaFunctions = ['prop', 'let', 'lets', ...Object.keys(functions)];

interface Scope { read: (name: string, at: number) => FormulaValue; field: (page: string, name: string, at: number) => FormulaValue; names: Record<string, FormulaValue>; work: Work }
function evaluate(node: Node, scope: Scope): FormulaValue {
  scope.work.spend(1);
  const value = result(node, scope);
  if (size(value) > maxSize) throw tooLarge();
  return value;
}
function result(node: Node, scope: Scope): FormulaValue {
  switch (node.kind) {
    case 'value': return node.value;
    case 'prop': return scope.read(node.name, node.at);
    case 'variable': return scope.names[node.name];
    case 'list': return node.items.map(item => evaluate(item, scope));
    case 'field': {
      const page = evaluate(node.of, scope); if (page === null) return null;
      if (!isPage(page)) throw new FormulaError(Array.isArray(page) ? 'Une liste n’a pas de propriétés : lisez-les page par page, liste.map(current.prop("Nom"))' : `Page attendue, « ${formulaPlain(page)} » reçu`, node.at);
      return scope.field(page.page, node.name, node.at);
    }
    case 'let': {
      let inner = scope;
      node.names.forEach((name, index) => { inner = { ...inner, names: { ...inner.names, [name]: evaluate(node.values[index], inner) } }; });
      return evaluate(node.body, inner);
    }
    case 'call': {
      const args = node.args.map((arg): Lazy => (current, index) => evaluate(arg, index === undefined ? scope : { ...scope, names: { ...scope.names, current: current!, index } }));
      if (node.name === 'negate') return -number(args[0]());
      return Object.hasOwn(signs, node.name) ? signs[node.name](args[0](), args[1]()) : functions[node.name].run(args, scope.work);
    }
  }
}

/** Why a formula cannot be used with these properties; undefined when it can. */
export function formulaProblem(text: string, properties: readonly Property[]): FormulaError | undefined {
  const names = new Set(['Nom', ...properties.map(property => property.name)]);
  const visit = (node: Node) => {
    if (node.kind === 'prop' && !names.has(node.name)) throw new FormulaError(`Propriété « ${node.name} » introuvable`, node.at);
    // The properties of a linked page are another database's: they are looked for when the formula is computed.
    const inside = node.kind === 'call' ? node.args : node.kind === 'list' ? node.items : node.kind === 'let' ? [...node.values, node.body] : node.kind === 'field' ? [node.of] : [];
    inside.forEach(visit);
  };
  try { visit(read(text)); return undefined; } catch (error) { if (error instanceof FormulaError) return error; throw error; }
}

export interface FormulaContext {
  properties: readonly Property[];
  /** Local time, `YYYY-MM-DDTHH:MM`. */
  now: string;
  titleOf?: (id: string) => string;
  /** A rollup is computed from other pages: the caller knows them. */
  rollup?: (property: Property) => FormulaValue;
  /** A linked page, for `.prop("…")`; undefined when it no longer exists. */
  related?: (id: string) => { row: QueryRow; properties: readonly Property[]; rollup?: (property: Property) => FormulaValue } | undefined;
}

/** Result of a formula property for one row; throws a FormulaError when it cannot be computed. */
export function formulaValue(property: Property, row: QueryRow, context: FormulaContext): FormulaValue {
  // Each formula is computed once per page; one still running when it is asked again is a cycle.
  const done = new Map<string, FormulaValue | undefined>();
  let steps = 0, depth = 0;
  const work: Work = { now: context.now, spend: count => { steps += count; if (steps > maxSteps) throw new FormulaError('Formule trop longue à calculer'); } };
  const reader = (page: string, row: QueryRow, properties: readonly Property[], rollup: FormulaContext['rollup']) => {
    const compute = (formula: Property): FormulaValue => {
      const key = `${page} ${formula.id}`;
      if (done.has(key)) { const value = done.get(key); if (value === undefined) throw new FormulaError(`« ${formula.name} » dépend d’elle-même`); return value; }
      if (++depth > 40) throw new FormulaError('Trop de formules en chaîne');
      done.set(key, undefined);
      const value = formula.formula?.trim() ? evaluate(read(formula.formula), { read: cell, field, names: Object.create(null) as Record<string, FormulaValue>, work }) : null;
      done.set(key, value); depth--;
      return value;
    };
    const cell = (name: string, at: number): FormulaValue => {
      const source = properties.find(other => other.name === name);
      if (!source) { if (name === 'Nom') return row.title; throw new FormulaError(`Propriété « ${name} » introuvable`, at); }
      if (source.type === 'formula') return compute(source);
      if (source.type === 'rollup') return rollup?.(source) ?? null;
      // These dates are in UTC; a formula works in local time, like `now()`.
      if (source.type === 'edited' || source.type === 'created') { const at = source.type === 'edited' ? row.updated : row.created; return at ? { date: new Date(at).toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16) } : null; }
      const value = readCell(source, row.values?.[source.id]) ?? null;
      if (source.type === 'checkbox') return value === true;
      if (source.type === 'date') { if (typeof value !== 'string') return null; const { start, end, ranged } = dateEnds(value); return { date: start.slice(0, 16), ...(ranged ? { end: end.slice(0, 16) } : {}) }; }
      if (source.type === 'relation') return Array.isArray(value) ? value.map(id => ({ page: id, title: context.titleOf?.(id) ?? id })) : [];
      return value ?? (source.type === 'multi-select' || source.type === 'files' ? [] : null);
    };
    return { compute, cell };
  };
  const field = (page: string, name: string, at: number): FormulaValue => {
    const linked = context.related?.(page);
    return linked ? reader(page, linked.row, linked.properties, linked.rollup).cell(name, at) : null;
  };
  try { return reader((row as QueryRow & { id?: string }).id ?? '', row, context.properties, context.rollup).compute(property); }
  // Formulas nested in formulas may go deeper than the browser's own limit.
  catch (error) { if (error instanceof RangeError) throw new FormulaError('Formule trop imbriquée'); throw error; }
}

/** The formula with `prop("from")` written `prop("to")`; `.prop("from")` reads another page: changed instead when `linked`. A formula that cannot be read is left as it is. */
export function renameInFormula(text: string, from: string, to: string, linked = false): string {
  let tokens: Token[];
  try { tokens = tokenize(text); } catch { return text; }
  let result = text;
  for (let i = tokens.length - 1; i >= 2; i--) {
    if (tokens[i].kind !== 'text' || tokens[i - 1].text !== '(' || tokens[i - 2].text !== 'prop' || (tokens[i - 3]?.text === '.') !== linked || unquote(tokens[i].text) !== from) continue;
    result = `${result.slice(0, tokens[i].at)}"${to.replace(/["\\]/g, '\\$&')}"${result.slice(tokens[i].at + tokens[i].text.length)}`;
  }
  return result;
}
