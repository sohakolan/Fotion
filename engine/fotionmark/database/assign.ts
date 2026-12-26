import { cellFromText } from './csv.ts';
import { writeCell, type Property } from './properties.ts';
import { filterJoin, isFilterGroup, parseFilter, resolveDay, type FilterNode, type FilterRule, type QueryRow } from './query.ts';
import { FormulaError, formulaPlain, formulaValue, type FormulaContext } from './formula.ts';

/** The values an action writes, `status = Fait and due = today`; undefined when the text is not only that. */
export function parseAssignments(text: string | undefined): FilterRule[] | undefined {
  const rules = parseFilter(text);
  return rules && filterJoin(text) === 'and' && rules.every((rule): rule is FilterRule => !isFilterGroup(rule) && rule.op === '=') ? rules as FilterRule[] : undefined;
}
/**
 * The filter of an action, an automation or a question. Unlike a view's filter being typed, `=` without a value
 * means empty: ignoring it would reach every page. `this` is the page `page` in a relation.
 */
export function parseCondition(text: string | undefined, properties: readonly Property[], page = ''): FilterNode[] | undefined {
  const read = (node: FilterNode): FilterNode => isFilterGroup(node) ? { ...node, rules: node.rules.map(read) as typeof node.rules }
    : node.op === '=' && !node.value ? { property: node.property, op: 'is empty' }
    : node.value === 'this' && properties.find(p => p.id === node.property)?.type === 'relation' ? { ...node, value: page } : node;
  return parseFilter(text)?.map(read);
}
/** Properties an action can write: neither computed nor kept by Fotion. */
export const isAssignable = (property: Property) => !['rollup', 'formula', 'created', 'edited', 'unique-id', 'files', 'button'].includes(property.type);

/**
 * What to store in a row (undefined clears a value), or the reasons nothing should be. A value is a text of the
 * property's type, a relative day (`today`), `this` for the button's page in a relation, or `=formula` read on the row.
 */
export function assignedValues(rules: readonly FilterRule[], row: QueryRow, context: FormulaContext & { page: string }): { title?: string; values: Record<string, unknown>; problems: string[] } {
  const values: Record<string, unknown> = {}, problems: string[] = [];
  let title: string | undefined;
  for (const rule of rules) {
    const property: Property | undefined = rule.property === 'title' ? { id: 'title', name: 'Nom', type: 'text', options: [] } : context.properties.find(p => p.id === rule.property);
    if (!property || !isAssignable(property)) { problems.push(property ? `« ${property.name} » ne se modifie pas` : `propriété introuvable : ${rule.property}`); continue; }
    let text = rule.value ?? '';
    if (text.startsWith('=')) {
      try { text = formulaPlain(formulaValue({ id: '', name: property.name, type: 'formula', options: [], formula: text.slice(1) }, row, context)); }
      catch (error) { if (!(error instanceof FormulaError)) throw error; problems.push(`« ${property.name} » : ${error.message}`); continue; }
    }
    if (property.id === 'title') { title = text; continue; }
    if (property.type === 'relation') { values[property.id] = writeCell(property, text.split(',').map(id => id.trim() === 'this' ? context.page : id)); continue; }
    const value = cellFromText(property, property.type === 'date' ? resolveDay(text, context.now.slice(0, 10)) : text);
    if (value === null) problems.push(`« ${property.name} » n’accepte pas « ${text} »`); else values[property.id] = value;
  }
  return { ...(title !== undefined ? { title } : {}), values, problems };
}
