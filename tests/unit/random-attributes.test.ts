import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDirective, serializeLeaf, serializeContainer, parseFilter, writeFilter, filterJoin, type FilterRule } from '../../engine/fotionmark';

function random(seed: number) {
  let state = seed >>> 0;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  return { pick: <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)], int: (n: number) => Math.floor(next() * n) };
}
const pieces = ['a', 'Été', ' ', '"', "'", '\\', '}', '{', ']', '[', '=', ',', ':', 'and', 'or', 'is', 'not', 'contains', '<', '>', '!', '#', '日本', '🙂', ''];

test('directive attributes and labels with any characters are written so they read back the same (FM-022)', () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= 500; seed++) {
    const r = random(seed);
    const text = () => Array.from({ length: r.int(5) }, () => r.pick(pieces)).join('');
    const attributes: Record<string, string> = {};
    for (let i = 0, n = r.int(4); i < n; i++) attributes[r.pick(['src', 'filter', 'name', 'sort', 'a-b', 'x_1'])] = text();
    const label = r.int(2) ? text() : undefined;
    const leaf = serializeLeaf('database-view', attributes, label);
    const read = parseDirective(leaf);
    if (!read || read.kind !== 'leaf' || JSON.stringify(read.attributes) !== JSON.stringify(attributes) || (read.label ?? '') !== (label ?? ''))
      failures.push(`graine ${seed} : ${JSON.stringify(leaf)} → ${JSON.stringify(read && { attributes: read.attributes, label: read.label })}`);
    const container = serializeContainer('callout', attributes, 'Corps', label);
    const back = parseDirective(container);
    if (!back || back.kind !== 'container' || JSON.stringify(back.attributes) !== JSON.stringify(attributes)) failures.push(`graine ${seed} (conteneur) : ${JSON.stringify(container)}`);
  }
  assert.deepEqual(failures.slice(0, 4), []);
});

test('view filters with any values are written so they read back the same (FM-022)', () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= 500; seed++) {
    const r = random(seed * 13);
    const ops = ['=', '!=', '<', '>', '<=', '>=', 'contains', 'not contains', 'is empty', 'is not empty'] as const;
    const rules: FilterRule[] = Array.from({ length: 1 + r.int(3) }, () => { const op = r.pick(ops); return op.startsWith('is ') ? { property: r.pick(['status', 'tags', 'due-date']), op } : { property: r.pick(['status', 'tags', 'due-date']), op, value: Array.from({ length: r.int(4) }, () => r.pick(pieces)).join('') }; });
    const join = r.pick(['and', 'or'] as const);
    const written = writeFilter(rules, join), back = parseFilter(written);
    if (JSON.stringify(back) !== JSON.stringify(rules) || (rules.length > 1 && filterJoin(written) !== join)) failures.push(`graine ${seed} : ${JSON.stringify(written)} → ${JSON.stringify(back)}`);
    // And inside the view's attribute.
    const view = parseDirective(serializeLeaf('database-view', { filter: written }));
    if (view?.attributes.filter !== written) failures.push(`graine ${seed} (attribut) : ${JSON.stringify(written)} → ${JSON.stringify(view?.attributes.filter)}`);
  }
  assert.deepEqual(failures.slice(0, 4), []);
});
