import test from 'node:test';
import assert from 'node:assert/strict';
import { queryRows, parseFilter, writeFilter, filterJoin, parseSort, readCell, writeCell, calculate, formatDateValue, shiftDateValue, databaseFromCsv, newPropertyId, formulaValue, formulaProblem, renameInFormula, readDatabase, databaseCsv, type Property } from '../../engine/fotionmark/index.ts';

const property = (id: string, name: string, type: Property['type'], extra: Partial<Property> = {}): Property => ({ id, name, type, options: [], ...extra });
const properties = [property('prix', 'Prix', 'number'), property('qte', 'Quantité', 'number'), property('fait', 'Fait', 'checkbox'), property('due', 'Échéance', 'date'), property('tags', 'Étiquettes', 'multi-select')];
const row = { title: 'Lampe', values: { prix: 12.5, qte: 4, due: '2026-01-31', tags: ['a', 'b'] } };
const run = (formula: string, others: Property[] = []) => formulaValue(property('f', 'F', 'formula', { formula }), row, { properties: [...properties, ...others], now: '2026-12-26T09:30' });

test('a formula computes numbers, text and conditions with the usual precedence', () => {
  for (const [formula, expected] of [
    ['1 + 2 * 3', 7], ['(1 + 2) * 3', 9], ['2 ^ 3 ^ 2', 512], ['-2 ^ 2', -4], ['7 % 4', 3], ['prop("Prix") * prop("Quantité")', 50],
    ['round(10 / 3, 2)', 3.33], ['sum(1, 2, 3)', 6], ['max(prop("Prix"), 3)', 12.5], ['prop("Nom") + " x" + prop("Quantité")', 'Lampe x4'],
    ['if(prop("Fait"), "oui", "non")', 'non'], ['prop("Quantité") > 3 and not prop("Fait")', true], ['1 == 1 ? "a" : 1 / 0', 'a'],
    ['length(prop("Étiquettes"))', 2], ['contains(prop("Étiquettes"), "b")', true], ['empty("")', true], ['concat("a", 1, true)', 'a1true'], ['"dit \\"oui\\""', 'dit "oui"'],
  ] as const) assert.deepEqual(run(formula), expected, formula);
});

test('dates move by calendar units and are compared without a time zone', () => {
  assert.deepEqual(run('dateAdd(prop("Échéance"), 1, "month")'), { date: '2026-02-28' });
  assert.deepEqual(run('dateAdd(prop("Échéance"), 2, "hours")'), { date: '2026-01-31T02:00' });
  assert.equal(run('dateBetween(today(), prop("Échéance"), "days")'), 329);
  assert.equal(run('dateBetween(now(), prop("Échéance"), "months")'), 10);
  assert.equal(run('dateBetween(prop("Échéance"), today(), "months")'), -10);
  assert.equal(run('prop("Échéance") < today()'), true);
});

test('a formula reads another one, and a cycle is an error, not a hang', () => {
  const total = property('t', 'Total', 'formula', { formula: 'prop("Prix") * 2' });
  assert.equal(run('prop("Total") + prop("Total")', [total]), 50);
  const a = property('a', 'A', 'formula', { formula: 'prop("B")' }), b = property('b', 'B', 'formula', { formula: 'prop("A")' });
  assert.throws(() => run('prop("A")', [a, b]), /dépend d’elle-même/);
});

test('a bad formula says what is wrong and where; nothing of JavaScript is reachable', () => {
  assert.match(formulaProblem('1 +', properties)!.message, /incomplète/);
  assert.equal(formulaProblem('1 + $', properties)!.at, 4);
  assert.match(formulaProblem('prop("Absente")', properties)!.message, /introuvable/);
  assert.match(formulaProblem('round()', properties)!.message, /arguments/);
  for (const text of ['constructor("x")', 'toString()', '__proto__(1)']) assert.match(formulaProblem(text, properties)!.message, /inconnue/);
  assert.match(formulaProblem('('.repeat(2000), properties)!.message, /imbriquée/);
  assert.equal(formulaProblem('prop("Nom")', properties), undefined);
  assert.throws(() => run('1 / 0'), /impossible/);
  assert.throws(() => run('"a" * 2'), /Nombre attendu/);
});

test('renaming a property updates the formulas, not the texts that look like it', () => {
  assert.equal(renameInFormula('prop("Prix") + "Prix" + prop( "Prix" )', 'Prix', 'Coût "HT"'), 'prop("Coût \\"HT\\"") + "Prix" + prop( "Coût \\"HT\\"" )');
  assert.equal(renameInFormula('prop("Prix', 'Prix', 'Coût'), 'prop("Prix');
});

test('the schema keeps the expression; the CSV leaves the computed column out', () => {
  const schema = readDatabase({ properties: [{ id: 'f', name: 'F', type: 'formula', formula: '1 + 1' }] })!.properties;
  assert.equal(schema[0].formula, '1 + 1');
  assert.equal(databaseCsv(schema, [{ title: 'Lampe' }]), 'Nom\r\nLampe\r\n');
});

test('a date can be an interval: read, shown, moved and calculated by its two ends', () => {
  const due = property('due', 'Dates', 'date'), stay = '2026-11-20/2026-11-22', timed = '2026-11-20T09:00/2026-11-20T11:00';
  for (const value of [stay, timed]) { assert.equal(readCell(due, value), value); assert.equal(writeCell(due, value), value); }
  for (const bad of ['2026-11-22/2026-11-20', '2026-11-20/', '2026-11-20/2026-11-22/2026-11-23', '2026-11-20/2026-11-22T10:00', '2026-11-20/2026-02-31']) assert.equal(readCell(due, bad), undefined, bad);
  assert.equal(formatDateValue(stay, 'dmy'), '20/11/2026 → 22/11/2026');
  assert.equal(formatDateValue(timed, 'dmy'), '20/11/2026 09:00 → 20/11/2026 11:00');
  assert.equal(shiftDateValue('2026-12-30T09:00/2027-01-02T10:00', 2), '2027-01-01T09:00/2027-01-04T10:00');
  const rows = [{ title: 'a', values: { due: stay } }, { title: 'b', values: { due: '2026-11-21' } }];
  assert.equal(calculate(rows, due, 'range'), 2);
  assert.equal(new Date(calculate(rows, due, 'latest')!).toISOString().slice(0, 10), '2026-11-22');
  const read = (formula: string) => formulaValue(property('f', 'F', 'formula', { formula }), rows[0], { properties: [due], now: '2026-12-26T09:30' });
  assert.equal(read('dateBetween(dateEnd(prop("Dates")), dateStart(prop("Dates")), "days")'), 2);
  assert.deepEqual(read('dateAdd(prop("Dates"), 1, "day")'), { date: '2026-11-21' });
  assert.equal(databaseFromCsv('Nom,Séjour\nA,2026-11-20/2026-11-22', newPropertyId).database.properties[0].type, 'date');
});

test('filters mix « et » and « ou » through groups, written and read back the same', () => {
  const rows = [{ title: 'A', values: { prix: 5, qte: 1 } }, { title: 'B', values: { prix: 50, qte: 1 } }, { title: 'C', values: { prix: 50, qte: 9 } }];
  const titles = (filter: string) => queryRows(rows, properties, { filter: parseFilter(filter), join: filterJoin(filter) }).map(row => row.title);
  const text = 'title = A or ( prix > 10 and qte > 5 )';
  assert.equal(writeFilter(parseFilter(text)!, filterJoin(text)), text);
  assert.deepEqual(titles(text), ['A', 'C']);
  assert.deepEqual(titles('prix > 10 and ( title = A or ( qte > 5 and title = C ) )'), ['C']);
  // A condition still being written is left out, a whole group of them too.
  assert.deepEqual(titles('title = A or ( prix > "" and qte > "" )'), ['A']);
  for (const bad of ['( title = A', 'title = A )', '( )', 'title = A or ( prix > 1 and qte > 1 or qte > 2 )', '( '.repeat(5000)]) assert.equal(parseFilter(bad), undefined, bad.slice(0, 40));
  // Files written before groups may hold a bare parenthesis in a value.
  assert.deepEqual(parseFilter('title = (a)'), [{ property: 'title', op: '=', value: '(a)' }]);
  assert.equal(writeFilter([{ property: 'title', op: '=', value: ')' }]), 'title = ")"');
});

test('rows are filtered, sorted, searched and totalled on a computed value, worked out once per row', () => {
  const total = property('t', 'Total', 'formula', { formula: 'prop("Prix") * 2' });
  const rows = [{ title: 'A', values: { prix: 5 } }, { title: 'B', values: { prix: 50 } }, { title: 'C', values: { prix: 20 } }];
  let calls = 0;
  const value = (row: typeof rows[number]) => { calls++; return formulaValue(total, row, { properties, now: '' }) as number; };
  const titles = (view: object) => queryRows(rows, [...properties, total], { compute: value, ...view }).map(row => row.title);
  assert.deepEqual(titles({ filter: parseFilter('t >= 40'), sort: parseSort('t:desc') }), ['B', 'C']);
  assert.equal(calls, 3);
  assert.deepEqual(titles({ search: '100' }), ['B']);
  assert.equal(calculate(rows, total, 'sum', row => value(row as typeof rows[number])), 150);
  const dated = queryRows(rows, [total], { today: '2026-11-10', filter: parseFilter('t < today'), compute: row => row.title === 'A' ? '2026-11-01' : '2026-12-01' });
  assert.deepEqual(dated.map(row => row.title), ['A']);
  assert.equal(databaseCsv([total], [rows[0]], undefined, () => '10'), 'Nom,Total\r\nA,10\r\n');
});
