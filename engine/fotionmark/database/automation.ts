import { blocks } from '../blocks/index.ts';
import { validateNode } from '../schema/validate.ts';
import { serializeLeaf, type Attributes } from '../syntax/directives.ts';
import { parseBlocks } from '../tree/document.ts';

export interface Action { name: string; attributes: Attributes }
/**
 * What a database does by itself, in `database.automations`: when a page is `created` or one of its values is
 * `edited` (any, or `property`), if the page passes `filter`, the actions of `do` — written as in a button — run in order.
 */
export interface Automation { id: string; name: string; on: 'created' | 'edited'; property?: string; filter?: string; do: string; off?: boolean }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const entries = (raw: unknown): unknown[] => record(raw) && Array.isArray(raw.automations) ? raw.automations : [];

/** The automations Fotion can read; the others stay in the file, untouched. */
export const readAutomations = (raw: unknown): Automation[] => entries(raw).flatMap(entry => !record(entry) || typeof entry.id !== 'string' || (entry.on !== 'created' && entry.on !== 'edited') ? [] : [{
  id: entry.id, name: typeof entry.name === 'string' ? entry.name : '', on: entry.on, do: typeof entry.do === 'string' ? entry.do : '',
  ...(typeof entry.property === 'string' && entry.property ? { property: entry.property } : {}), ...(typeof entry.filter === 'string' && entry.filter ? { filter: entry.filter } : {}), ...(entry.off === true ? { off: true } : {}),
}]);
/** New `database` with an automation added, changed (same id) or, without `next`, removed. */
export function setAutomation(raw: unknown, id: string, next?: Automation): Record<string, unknown> {
  const { automations: _, ...rest } = record(raw) ? raw : {}, all = entries(raw), known = all.some(entry => record(entry) && entry.id === id);
  const list = [...all.flatMap(entry => record(entry) && entry.id === id ? next ? [next] : [] : [entry]), ...(next && !known ? [next] : [])];
  return list.length ? { ...rest, automations: list } : rest;
}
/** Those an event starts: `changed` holds the ids of the values edited, and is absent for a new page. */
export const automationsFor = (raw: unknown, changed?: readonly string[]): Automation[] =>
  readAutomations(raw).filter(item => !item.off && (item.on === 'created' ? !changed : !!changed?.length && (!item.property || changed.includes(item.property))));

/** Actions kept as text; undefined when one is unreadable, or needs someone there (a question, a link) and nobody is `attended`. */
export function readActions(text: string, attended = false): Action[] | undefined {
  const nodes = parseBlocks(text), button = { type: 'block' as const, name: 'button', attributes: {}, children: [] };
  const actions = nodes.flatMap(node => node.type === 'leaf' && ['add-page', 'edit-page', ...(attended ? ['open', 'confirm'] : [])].includes(node.name) && !validateNode(node, blocks, button).some(d => d.severity === 'error') ? [{ name: node.name, attributes: node.attributes }] : []);
  return actions.length === nodes.length ? actions : undefined;
}
export const writeActions = (actions: readonly Action[]) => actions.map(action => serializeLeaf(action.name, action.attributes)).join('\n');
