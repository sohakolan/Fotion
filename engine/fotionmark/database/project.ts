import { addProperty, dateEnds, newPropertyId, readCell, readDatabase, shiftDateValue, updateProperty, type Property } from './properties.ts';

/**
 * Sub-items and dependencies: `database.subItems` and `database.dependencies` name a relation from the database to
 * itself (« Élément parent », « Bloqué par »). Turned off, the key goes; the relation and its links stay.
 */
export type ProjectLink = 'subItems' | 'dependencies';
type Row = { id: string; values?: Record<string, unknown> };
const names = { subItems: ['Élément parent', 'Sous-éléments'], dependencies: ['Bloqué par', 'Bloque'] } as const;
const schema = (raw: unknown) => (raw ?? {}) as Record<string, unknown>;
const links = (row: Row, property: Property) => { const value = readCell(property, row.values?.[property.id]); return Array.isArray(value) ? value as string[] : []; };

/** The relation in use, when it is on and still leads to its own database. */
export const projectLink = (raw: unknown, databaseId: string, kind: ProjectLink): Property | undefined =>
  readDatabase(raw)?.properties.find(p => p.id === schema(raw)[kind] && p.type === 'relation' && p.target === databaseId);

/** Turns a link on, with the relation used before when it is still there, else a new two-way one. `date`: the property dependencies move. */
export function turnOnLink(raw: unknown, databaseId: string, kind: ProjectLink, date?: string): Record<string, unknown> {
  const properties = readDatabase(raw)?.properties ?? [], [name, back] = names[kind], usual = newPropertyId(name, []);
  const extra = kind === 'dependencies' && date ? { dependencyDate: date } : {};
  const known = properties.find(p => p.id === usual && p.type === 'relation' && p.target === databaseId);
  if (known) return { ...schema(raw), [kind]: known.id, ...extra };
  const id = newPropertyId(name, properties.map(p => p.id)), other = newPropertyId(back, [...properties.map(p => p.id), id]);
  const next = addProperty(addProperty(raw, { id, name, type: 'relation', target: databaseId, reciprocal: other }), { id: other, name: back, type: 'relation', target: databaseId, reciprocal: id });
  return { ...next, [kind]: id, ...extra };
}
export function turnOffLink(raw: unknown, kind: ProjectLink): Record<string, unknown> {
  const { [kind]: _, ...rest } = schema(raw);
  if (kind === 'dependencies') delete rest.dependencyDate;
  return rest;
}
/** A copied database: its relations to the original database lead to the copy, both sides kept. */
export function relinkCopy(raw: unknown, from: string, to: string): Record<string, unknown> {
  return (readDatabase(raw)?.properties ?? []).filter(p => p.target === from).reduce<Record<string, unknown>>((next, p) => updateProperty(next, p.id, { target: to }), schema(raw));
}

/**
 * Rows with their sub-items under them, in the order given. A row whose parent is not shown (filtered out, in the
 * trash) stands at the first level, and so does one row of a loop: every row given is there, folded ones aside.
 */
export function nestRows<T extends Row>(rows: readonly T[], parent: Property, folded: ReadonlySet<string> = new Set()): { row: T; depth: number; children: number }[] {
  const shown = new Set(rows.map(row => row.id)), under = new Map<string, T[]>(), top: T[] = [];
  for (const row of rows) {
    const id = links(row, parent)[0];
    if (id && id !== row.id && shown.has(id)) under.set(id, [...under.get(id) ?? [], row]); else top.push(row);
  }
  const out: { row: T; depth: number; children: number }[] = [], seen = new Set<string>();
  const add = (row: T, depth: number, hidden: boolean) => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    const children = (under.get(row.id) ?? []).filter(child => !seen.has(child.id));
    if (!hidden) out.push({ row, depth, children: children.length });
    for (const child of children) add(child, depth + 1, hidden || folded.has(row.id));
  };
  for (const row of [...top, ...rows]) add(row, 0, false);
  return out;
}

/**
 * The dates to change after a row's date did: a row blocked by it that now starts before it ends moves just after,
 * its length kept, then those it blocks. Rows that do not overlap stay; a loop is followed once.
 */
export function reschedule(rows: readonly Row[], blockedBy: Property, date: Property, changed: string): Map<string, string> {
  const moved = new Map<string, string>(), byId = new Map(rows.map(row => [row.id, row]));
  const valueOf = (id: string) => { const value = moved.get(id) ?? readCell(date, byId.get(id)?.values?.[date.id]); return typeof value === 'string' ? value : undefined; };
  const visit = (id: string, path: ReadonlySet<string>) => {
    const value = valueOf(id); if (!value) return;
    const { end } = dateEnds(value);
    for (const row of rows) {
      const own = valueOf(row.id);
      if (!own || path.has(row.id) || !links(row, blockedBy).includes(id)) continue;
      // Between two times, the next may start when the other ends; between days, the day after.
      const free = (candidate: string) => { const { start } = dateEnds(candidate); return start.length > 10 && end.length > 10 ? start >= end : start.slice(0, 10) > end.slice(0, 10); };
      if (free(own)) continue;
      const days = Math.max(0, Math.round((Date.parse(end.slice(0, 10)) - Date.parse(own.slice(0, 10))) / 86_400_000));
      moved.set(row.id, free(shiftDateValue(own, days)) ? shiftDateValue(own, days) : shiftDateValue(own, days + 1));
      visit(row.id, new Set([...path, row.id]));
    }
  };
  visit(changed, new Set([changed]));
  return moved;
}
