import { readCell, dateEnds, type Property } from './properties.ts';
import type { QueryRow } from './query.ts';

/**
 * Formulas of a database (docs/FOTIONMARK.md, « Formules »): `prop("Prix") * 1.2`. Parsed and evaluated here,
 * never with `eval`; the expression is stored in the schema, the result is computed each time and never written.
 */

/** `end` only for an interval; every operation but `dateEnd` works on its start. */
export interface FormulaDate { date: string; end?: string }
export type FormulaValue = number | string | boolean | null | FormulaDate | FormulaValue[];
/** A formula that cannot be read or computed; `at` is the position in the text, when known. */
export class FormulaError extends Error {
  readonly at?: number;
  constructor(message: string, at?: number) { super(message); this.at = at; }
}

type Token = { kind: 'number' | 'text' | 'word' | 'sign' | 'end'; text: string; at: number };
type Node =
  | { kind: 'value'; value: FormulaValue }
  | { kind: 'prop'; name: string; at: number }
  | { kind: 'call'; name: string; args: Node[]; at: number };

const maxLength = 5000, maxDepth = 100;
const unquote = (text: string) => text.slice(1, -1).replace(/\\(.)/g, '$1');

function tokenize(text: string): Token[] {
  if (text.length > maxLength) throw new FormulaError(`Formule trop longue (${maxLength} caractères au plus)`);
  const pattern = /\s+|(\d+(?:\.\d+)?)|("(?:[^"\\]|\\.)*")|([A-Za-z_]\w*)|(==|!=|<=|>=|[-+*/%^<>(),?:])/gy, tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    pattern.lastIndex = at;
    const match = pattern.exec(text);
    if (!match) throw new FormulaError(text[at] === '"' ? 'Guillemet non fermé' : `Caractère inattendu « ${text[at]} »`, at);
    const kind = match[1] ? 'number' : match[2] ? 'text' : match[3] ? 'word' : match[4] ? 'sign' : undefined;
    if (kind) tokens.push({ kind, text: match[0], at });
    at = pattern.lastIndex;
  }
  return [...tokens, { kind: 'end', text: '', at }];
}

// Loosest first; `^` binds to the right and is read with the unary operators.
const levels = [['or'], ['and'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

function parse(text: string): Node {
  const tokens = tokenize(text);
  let i = 0, depth = 0;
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
  const primary = (): Node => {
    const token = tokens[i++];
    if (token.kind === 'number') return { kind: 'value', value: Number(token.text) };
    if (token.kind === 'text') return { kind: 'value', value: unquote(token.text) };
    if (token.text === '(') { const node = expression(); expect(')'); return node; }
    if (token.kind !== 'word') throw new FormulaError(token.kind === 'end' ? 'Formule incomplète' : `« ${token.text} » inattendu`, token.at);
    if (token.text === 'true' || token.text === 'false') return { kind: 'value', value: token.text === 'true' };
    if (!is('(')) throw new FormulaError(`« ${token.text} » inconnu : une propriété s’écrit prop("Nom")`, token.at);
    i++;
    if (token.text === 'prop') {
      if (tokens[i].kind !== 'text') throw new FormulaError('Nom de propriété attendu entre guillemets', tokens[i].at);
      const name = unquote(tokens[i++].text); expect(')');
      return { kind: 'prop', name, at: token.at };
    }
    const args: Node[] = [];
    if (!is(')')) do args.push(expression()); while (is(',') && ++i);
    expect(')');
    const known = Object.hasOwn(functions, token.text) ? functions[token.text] : undefined;
    if (!known) throw new FormulaError(`Fonction « ${token.text} » inconnue`, token.at);
    if (args.length < known.min || args.length > known.max) throw new FormulaError(`Nombre d’arguments incorrect pour « ${token.text} »`, token.at);
    return { kind: 'call', name: token.text, args, at: token.at };
  };
  const node = expression();
  if (tokens[i].kind !== 'end') throw new FormulaError(`« ${tokens[i].text} » inattendu`, tokens[i].at);
  return node;
}

const isDate = (value: FormulaValue): value is FormulaDate => typeof value === 'object' && value !== null && !Array.isArray(value);
const truthy = (value: FormulaValue): boolean => Array.isArray(value) ? value.length > 0 : isDate(value) || !!value;
/** A result as plain text: dates ISO, lists joined, nothing for an empty value. */
export const formulaPlain = (value: FormulaValue): string => value === null ? '' : Array.isArray(value) ? value.map(formulaPlain).join(', ') : isDate(value) ? value.end ? `${value.date}/${value.end}` : value.date : String(value);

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
const numbers = (args: FormulaValue[]) => args.flat().filter(value => value !== null).map(value => number(value as FormulaValue));
function same(a: FormulaValue, b: FormulaValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => same(value, b[index]));
  return isDate(a) && isDate(b) ? a.date === b.date : a === b;
}
function order(a: FormulaValue, b: FormulaValue): number {
  if (isDate(a) && isDate(b)) return a.date < b.date ? -1 : Number(a.date > b.date);
  if (typeof a === 'string' && typeof b === 'string') return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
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

type Lazy = () => FormulaValue;
interface Definition { min: number; max: number; run: (args: Lazy[], now: string) => FormulaValue }
const eager = (min: number, max: number, run: (args: FormulaValue[], now: string) => FormulaValue): Definition => ({ min, max, run: (args, now) => run(args.map(arg => arg()), now) });
const extreme = (pick: (...values: number[]) => number) => eager(1, Infinity, args => { const list = numbers(args); return list.length ? pick(...list) : null; });

const functions: Record<string, Definition> = {
  // Only the branch taken is computed.
  if: { min: 3, max: 3, run: ([test, yes, no]) => truthy(test()) ? yes() : no() },
  and: { min: 1, max: Infinity, run: args => args.every(arg => truthy(arg())) },
  or: { min: 1, max: Infinity, run: args => args.some(arg => truthy(arg())) },
  not: eager(1, 1, ([value]) => !truthy(value)),
  empty: eager(1, 1, ([value]) => !truthy(value)),
  concat: eager(1, Infinity, args => args.map(formulaPlain).join('')),
  format: eager(1, 1, ([value]) => formulaPlain(value)),
  length: eager(1, 1, ([value]) => Array.isArray(value) ? value.length : [...formulaPlain(value)].length),
  contains: eager(2, 2, ([value, part]) => Array.isArray(value) ? value.some(item => same(item, part)) : formulaPlain(value).includes(formulaPlain(part))),
  round: eager(1, 2, ([value, digits = 0]) => { const factor = 10 ** Math.min(10, Math.max(0, Math.trunc(number(digits)))); return finite(Math.round(number(value) * factor) / factor); }),
  floor: eager(1, 1, ([value]) => Math.floor(number(value))),
  ceil: eager(1, 1, ([value]) => Math.ceil(number(value))),
  abs: eager(1, 1, ([value]) => Math.abs(number(value))),
  sum: eager(1, Infinity, args => finite(numbers(args).reduce((a, b) => a + b, 0))),
  min: extreme(Math.min), max: extreme(Math.max),
  now: eager(0, 0, (_, now) => ({ date: now })),
  today: eager(0, 0, (_, now) => ({ date: now.slice(0, 10) })),
  dateStart: eager(1, 1, ([value]) => { const day = date(value); return day && { date: day.date }; }),
  dateEnd: eager(1, 1, ([value]) => { const day = date(value); return day && { date: day.end ?? day.date }; }),
  dateAdd: eager(3, 3, ([value, amount, unit]) => { const start = date(value), name = unitOf(unit); return start && shift(start, number(amount), name); }),
  dateBetween: eager(3, 3, ([a, b, unit]) => { const to = date(a), from = date(b), name = unitOf(unit); return to && from && between(to, from, name); }),
};
const signs: Record<string, (a: FormulaValue, b: FormulaValue) => FormulaValue> = {
  '+': (a, b) => typeof a === 'string' || typeof b === 'string' ? formulaPlain(a) + formulaPlain(b) : finite(number(a) + number(b)),
  '-': (a, b) => finite(number(a) - number(b)), '*': (a, b) => finite(number(a) * number(b)),
  '/': (a, b) => finite(number(a) / number(b)), '%': (a, b) => finite(number(a) % number(b)), '^': (a, b) => finite(number(a) ** number(b)),
  '==': same, '!=': (a, b) => !same(a, b),
  // An empty value is neither before nor after another one.
  '<': (a, b) => a !== null && b !== null && order(a, b) < 0, '>': (a, b) => a !== null && b !== null && order(a, b) > 0,
  '<=': (a, b) => a !== null && b !== null && order(a, b) <= 0, '>=': (a, b) => a !== null && b !== null && order(a, b) >= 0,
};
/** Function names, for the help shown under the formula field. */
export const formulaFunctions = ['prop', ...Object.keys(functions)];

function evaluate(node: Node, read: (name: string, at: number) => FormulaValue, now: string): FormulaValue {
  if (node.kind === 'value') return node.value;
  if (node.kind === 'prop') return read(node.name, node.at);
  const args = node.args.map(arg => () => evaluate(arg, read, now));
  if (node.name === 'negate') return -number(args[0]());
  return Object.hasOwn(signs, node.name) ? signs[node.name](args[0](), args[1]()) : functions[node.name].run(args, now);
}

/** Why a formula cannot be used with these properties; undefined when it can. */
export function formulaProblem(text: string, properties: readonly Property[]): FormulaError | undefined {
  const names = new Set(['Nom', ...properties.map(property => property.name)]);
  const visit = (node: Node) => {
    if (node.kind === 'prop' && !names.has(node.name)) throw new FormulaError(`Propriété « ${node.name} » introuvable`, node.at);
    if (node.kind === 'call') node.args.forEach(visit);
  };
  try { visit(parse(text)); return undefined; } catch (error) { if (error instanceof FormulaError) return error; throw error; }
}

export interface FormulaContext {
  properties: readonly Property[];
  /** Local time, `YYYY-MM-DDTHH:MM`. */
  now: string;
  titleOf?: (id: string) => string;
  /** A rollup is computed from other pages: the caller knows them. */
  rollup?: (property: Property) => FormulaValue;
}

/** Result of a formula property for one row; throws a FormulaError when it cannot be computed. */
export function formulaValue(property: Property, row: QueryRow, context: FormulaContext): FormulaValue {
  // Each formula is computed once per row; one still running when it is asked again is a cycle.
  const done = new Map<string, FormulaValue | undefined>();
  const compute = (formula: Property): FormulaValue => {
    if (done.has(formula.id)) { const value = done.get(formula.id); if (value === undefined) throw new FormulaError(`« ${formula.name} » dépend d’elle-même`); return value; }
    done.set(formula.id, undefined);
    const value = formula.formula?.trim() ? evaluate(parse(formula.formula), read, context.now) : null;
    done.set(formula.id, value);
    return value;
  };
  const read = (name: string, at: number): FormulaValue => {
    const source = context.properties.find(other => other.name === name);
    if (!source) { if (name === 'Nom') return row.title; throw new FormulaError(`Propriété « ${name} » introuvable`, at); }
    if (source.type === 'formula') return compute(source);
    if (source.type === 'rollup') return context.rollup?.(source) ?? null;
    // These dates are in UTC; a formula works in local time, like `now()`.
    if (source.type === 'edited' || source.type === 'created') { const at = source.type === 'edited' ? row.updated : row.created; return at ? { date: new Date(at).toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16) } : null; }
    const value = readCell(source, row.values?.[source.id]) ?? null;
    if (source.type === 'checkbox') return value === true;
    if (source.type === 'date') { if (typeof value !== 'string') return null; const { start, end, ranged } = dateEnds(value); return { date: start.slice(0, 16), ...(ranged ? { end: end.slice(0, 16) } : {}) }; }
    if (source.type === 'relation') return Array.isArray(value) ? value.map(id => context.titleOf?.(id) ?? id) : [];
    return value ?? (source.type === 'multi-select' || source.type === 'files' ? [] : null);
  };
  return compute(property);
}

/** The formula with `prop("from")` written `prop("to")`; a formula that cannot be read is left as it is. */
export function renameInFormula(text: string, from: string, to: string): string {
  let tokens: Token[];
  try { tokens = tokenize(text); } catch { return text; }
  let result = text;
  for (let i = tokens.length - 1; i >= 2; i--) {
    if (tokens[i].kind !== 'text' || tokens[i - 1].text !== '(' || tokens[i - 2].text !== 'prop' || unquote(tokens[i].text) !== from) continue;
    result = `${result.slice(0, tokens[i].at)}"${to.replace(/["\\]/g, '\\$&')}"${result.slice(tokens[i].at + tokens[i].text.length)}`;
  }
  return result;
}
