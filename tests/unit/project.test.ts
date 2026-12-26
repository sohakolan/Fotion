import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nestRows, projectLink, readDatabase, relinkCopy, reschedule, turnOffLink, turnOnLink, type Property } from '../../engine/fotionmark';

const row = (id: string, values: Record<string, unknown> = {}) => ({ id, title: id, values });
const base = { properties: [{ id: 'due', name: 'Échéance', type: 'date' }], order: ['x'] };
const id = (name: string) => `${name}.md`;

test('sub-items and dependencies turn on with a two-way relation, off without losing it, and follow a copy', () => {
  const on = turnOnLink(base, 'b.md', 'dependencies', 'due'), link = projectLink(on, 'b.md', 'dependencies')!;
  assert.equal(link.name, 'Bloqué par');
  assert.equal(readDatabase(on)!.properties.find(p => p.id === link.reciprocal)!.reciprocal, link.id);
  assert.equal(on.dependencyDate, 'due'); assert.deepEqual(on.order, ['x']);
  const off = turnOffLink(on, 'dependencies');
  assert.equal(projectLink(off, 'b.md', 'dependencies'), undefined);
  assert.deepEqual(turnOnLink(off, 'b.md', 'dependencies', 'due'), on);
  assert.equal(projectLink(on, 'copie.md', 'dependencies'), undefined);
  assert.equal(projectLink(relinkCopy(on, 'b.md', 'copie.md'), 'copie.md', 'dependencies')!.reciprocal, link.reciprocal);
});

const parent: Property = { id: 'p', name: 'Parent', type: 'relation', options: [], target: 'b.md' };
const shape = (rows: ReturnType<typeof row>[], folded?: Set<string>) => nestRows(rows, parent, folded).map(({ row, depth, children }) => `${'-'.repeat(depth)}${row.id.slice(0, 1)}${children || ''}`);

test('rows nest under their parent; orphans and loops stay visible, once', () => {
  const rows = [row(id('c'), { p: [id('b')] }), row(id('a')), row(id('b'), { p: [id('a')] }), row(id('d'), { p: ['absent.md'] })];
  assert.deepEqual(shape(rows), ['a1', '-b1', '--c', 'd']);
  assert.deepEqual(shape(rows, new Set([id('a')])), ['a1', 'd']);
  assert.deepEqual(shape([row(id('a'), { p: [id('b')] }), row(id('b'), { p: [id('a')] }), row(id('e'), { p: [id('e')] })]), ['e', 'a1', '-b']);
});

const blocked: Property = { id: 'par', name: 'Bloqué par', type: 'relation', options: [], target: 'b.md' }, due: Property = { id: 'due', name: 'Échéance', type: 'date', options: [] };
const after = (rows: ReturnType<typeof row>[], changed = id('a')) => Object.fromEntries(reschedule(rows, blocked, due, changed));

test('a task pushes back only what it overlaps, in chain, keeping lengths and times', () => {
  assert.deepEqual(after([row(id('a'), { due: '2026-12-01/2026-12-30' }), row(id('b'), { due: '2026-12-05/2026-12-07', par: [id('a')] }), row(id('c'), { due: '2027-01-02', par: [id('b')] }), row(id('d'), { due: '2027-03-01', par: [id('a')] }), row(id('e'), { par: [id('a')] })]),
    { 'b.md': '2026-12-31/2027-01-02', 'c.md': '2027-01-03' });
  assert.deepEqual(after([row(id('a'), { due: '2026-12-01T09:00/2026-12-01T10:00' }), row(id('b'), { due: '2026-12-01T10:00', par: [id('a')] }), row(id('c'), { due: '2026-12-01T09:30', par: [id('a')] })]), { 'c.md': '2026-12-02T09:30' });
  // Waiting for two tasks: after the later one. A loop ends.
  assert.deepEqual(after([row(id('a'), { due: '2026-12-10' }), row(id('b'), { due: '2026-12-10', par: [id('a')] }), row(id('c'), { due: '2026-12-10', par: [id('a'), id('b')] })]), { 'b.md': '2026-12-11', 'c.md': '2026-12-12' });
  assert.deepEqual(after([row(id('a'), { due: '2026-12-10', par: [id('b')] }), row(id('b'), { due: '2026-12-10', par: [id('a')] })]), { 'b.md': '2026-12-11' });
});
