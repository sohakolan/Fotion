import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignedValues, parseAssignments, parse, validate, type Property } from '../../engine/fotionmark';

const property = (id: string, name: string, type: Property['type'], extra: Partial<Property> = {}): Property => ({ id, name, type, options: [], ...extra });
const properties = [property('statut', 'Statut', 'status', { options: [{ name: 'Fait', color: 'green' }] }), property('due', 'Échéance', 'date'), property('n', 'Nombre', 'number'), property('ok', 'OK', 'checkbox'), property('lien', 'Lien', 'relation', { target: 'b.md' }), property('f', 'F', 'formula', { formula: '1' })];
const read = (text: string) => assignedValues(parseAssignments(text)!, { title: 'Ligne', values: { n: 4, ok: true } }, { properties, now: '2026-12-31T10:00', page: 'moi.md' });

test('an action writes typed values, relative days, this page and formulas read on the row', () => {
  assert.deepEqual(read('statut = fait and due = tomorrow and ok = false and lien = "this, autre.md"'), { values: { statut: 'Fait', due: '2027-01-01', ok: undefined, lien: ['moi.md', 'autre.md'] }, problems: [] });
  assert.deepEqual(read('n = "=prop(\\"Nombre\\") + 1" and title = "=concat(prop(\\"Nom\\"), \\" bis\\")"'), { title: 'Ligne bis', values: { n: 5 }, problems: [] });
  assert.deepEqual(read('statut = "" and n = ""').values, { statut: undefined, n: undefined });
});

test('what an action cannot write is said, and never half read', () => {
  for (const bad of ['statut = Inconnu', 'n = beaucoup', 'f = 2', 'absent = 1', 'n = "=1 +"']) assert.equal(read(bad).problems.length, 1, bad);
  for (const bad of ['n > 1', 'n = 1 or n = 2', 'n = 1 and ( ok = true )', 'n =']) assert.equal(parseAssignments(bad), undefined, bad);
  assert.deepEqual(parseAssignments(undefined), []);
});

test('actions belong to a button', () => {
  assert.deepEqual(validate(parse(':::button[Go]\n::open{url=https://a.fr}\n- x\n:::').children), []);
  assert.equal(validate(parse('::open{url=https://a.fr}').children)[0].severity, 'error');
  assert.equal(validate(parse(':::button[Go]\n::open{url="javascript:alert(1)"}\n:::').children)[0].severity, 'error');
});
