import test from 'node:test';
import assert from 'node:assert/strict';
import { queryRows, parseFilter, writeFilter, filterJoin, parseSort, readCell, writeCell, calculate, formatDateValue, shiftDateValue, databaseFromCsv, newPropertyId, formulaValue, formulaProblem, renameInFormula, formulaHelp, formulaFunctions, completeFormula, type FormulaContext, readDatabase, databaseCsv, type Property } from '../../engine/fotionmark/index.ts';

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

test('the functions and forms of Notion give the results Notion documents', () => {
  for (const [formula, expected] of [
    ['[1, 2, 3].map(current * 2)', [2, 4, 6]], ['map(["a", "b"], current + index)', ['a0', 'b1']], ['[1, 2, 3].filter(current > 1).sum()', 5], ['[[1, 2], [3]].map(current.map(current + 1).sum())', [5, 4]],
    ['[3, 1, 2].sort()', [1, 2, 3]], ['["bbb", "a", "cc"].sort(length(current)).reverse()', ['bbb', 'cc', 'a']], ['[1, 1, 2].unique()', [1, 2]], ['[[1, 2], [3]].flat()', [1, 2, 3]], ['concat([1], [2, 3])', [1, 2, 3]],
    ['["a", "b"].find(current == "b")', 'b'], ['["a", "b"].findIndex(current == "z")', -1], ['[1, 2].some(current == 2)', true], ['[1, 2].every(current == 2)', false], ['[1, 2, 3].count(current > 1)', 2], ['count([1, 2])', 2], ['["a", "b"].includes("b")', true],
    ['[1, 2, 3].at(1)', 2], ['[1, 2, 3].first() + [1, 2, 3].last()', 4], ['[1, 2, 3].slice(1)', [2, 3]], ['[1, 2, 3].slice(0, -1)', [1, 2]], ['prop("Étiquettes").join(" / ")', 'a / b'], ['"a,b".split(",").length()', 2],
    ['let(prix, prop("Prix") * 2, prix + prix)', 50], ['lets(a, 2, b, a * 3, a + b)', 8], ['let(été, "chaud", été.upper())', 'CHAUD'], ['let(n, 10, [1, 2].map(current * n))', [10, 20]],
    ['ifs(false, 1, true, 2, 3)', 2], ['ifs(false, 1, 3)', 3], ['!prop("Fait") && true || false', true], ['equal(1, 1) and unequal(1, 2)', true],
    ['"Fotion".substring(0, 3).lower()', 'fot'], ['repeat("ab", 3)', 'ababab'], ['"a.b.a".replaceAll(".", "-")', 'a-b-a'], ['"aa".replace("a", "b")', 'ba'], ['"  x ".trim()', 'x'], ['toNumber("1 250,5")', 1250.5], ['toNumber("abc")', null],
    ['mean(1, 2, 6)', 3], ['median([4, 1, 3])', 3], ['mod(7, 4) + pow(2, 3) + divide(6, 3)', 13], ['sqrt(9) + cbrt(8) + sign(-4)', 4], ['log10(1000).round()', 3], ['pi().round(2)', 3.14], ['3.7.floor()', 3], ['-3.abs()', -3],
    ['prop("Échéance").formatDate("D MMMM YYYY [à] HH:mm")', '31 janvier 2026 à 00:00'], ['prop("Échéance").day()', 6], ['week(parseDate("2027-01-01"))', 53], ['year(now()) + month(now())', 2038], ['dateSubtract(parseDate("2026-03-31"), 1, "month").date()', 28],
    ['dateBetween(dateRange(parseDate("2026-01-01"), parseDate("2026-01-05")).dateEnd(), parseDate("2026-01-01"), "days")', 4],
  ] as const) assert.deepEqual(run(formula), expected, formula);
  for (const [formula, message] of [['[1].map(curent)', /inconnu/], ['current', /inconnu/], ['let(prop, 1, 2)', /variable/], ['[1, 2].prop("Prix")', /page par page/], ['"a".prop("Prix")', /Page attendue/], ['[1, 2', /« ] » attendu/], ['"a".', /Fonction attendue/], ['parseDate("hier")', /pas une date/]] as const)
    assert.throws(() => run(formula), message, formula);
});

test('a formula reads linked pages, follows them, and stops at a cycle', () => {
  const tasks = [property('h', 'Heures', 'number'), property('p', 'Projet', 'relation'), property('d', 'Double', 'formula', { formula: 'prop("Heures") * 2' }), property('t', 'Retour', 'formula', { formula: 'prop("Projet").first().prop("F")' })];
  const project = [property('l', 'Tâches', 'relation')], pages: Record<string, { title: string; values: Record<string, unknown> }> = { 'a.md': { title: 'Plan', values: { h: 2, p: 'x.md' } }, 'b.md': { title: 'Mur', values: { h: 5, p: 'x.md' } } };
  const main = { id: 'x.md', title: 'Maison', values: { l: ['a.md', 'b.md', 'gone.md'] } };
  const ask = (formula: string) => {
    const self = property('f', 'F', 'formula', { formula });
    const context: FormulaContext = { properties: [...project, self], now: '', titleOf: id => pages[id]?.title ?? (id === 'x.md' ? 'Maison' : '?'), related: id => id === 'x.md' ? { row: main, properties: [...project, self] } : pages[id] && { row: pages[id], properties: tasks } };
    return formulaValue(self, main, context);
  };
  assert.equal(ask('prop("Tâches").map(current.prop("Heures")).sum()'), 7);
  assert.equal(ask('prop("Tâches").map(current.prop("Double")).sum()'), 14);
  assert.equal(ask('prop("Tâches").filter(current.prop("Heures") > 3).join(", ")'), 'Mur');
  assert.equal(ask('prop("Tâches").first().prop("Projet").first().prop("Nom")'), 'Maison');
  assert.equal(ask('contains(prop("Tâches"), "Mur")'), true);
  assert.throws(() => ask('prop("Tâches").first().prop("Retour")'), /dépend d’elle-même/);
  assert.throws(() => ask('prop("Tâches").first().prop("Absente")'), /introuvable/);
});

test('a formula too heavy says so instead of freezing the page', () => {
  const grow = (start: string, step: (name: string) => string) => `lets(${Array.from({ length: 60 }, (_, i) => `v${i}, ${i ? step(`v${i - 1}`) : start}`).join(', ')}, length(format(v59)))`;
  const began = Date.now();
  for (const heavy of [grow('"xx"', name => `${name} + ${name}`), grow('[1]', name => `[${name}, ${name}]`), grow('[1, 2]', name => `concat(${name}, ${name})`), 'repeat("a", 1000000000)', 'lets(a, repeat("a ", 9000).split(), a.map(a.map(a.length())))', 'lets(a, repeat("a", 90000), a.replaceAll("a", a))', `${'['.repeat(90)}1${']'.repeat(90)}.map(${'current.map('.repeat(30)}current${')'.repeat(30)})`]) {
    try { run(heavy); } catch (error) { assert.match((error as Error).message, /trop/, heavy.slice(0, 40)); }
  }
  assert.ok(Date.now() - began < 5000);
});

test('the formula field explains every function and completes what is being typed', () => {
  assert.deepEqual(Object.keys(formulaHelp).sort(), [...formulaFunctions].sort());
  const complete = (text: string) => { const caret = text.indexOf('|'), whole = text.replace('|', ''), { from, choices } = completeFormula(whole, caret, properties); return choices.map(c => { const done = whole.slice(0, from) + c.insert + whole.slice(caret); return `${done.slice(0, from + c.caret)}|${done.slice(from + c.caret)}`; }); };
  assert.equal(complete('1 + pri|')[0], '1 + prop("Prix")|');
  assert.equal(complete('ech|')[0], 'prop("Échéance")|');
  assert.deepEqual(complete('prop("Qu|'), ['prop("Quantité")|', 'prop("Étiquettes")|']);
  assert.deepEqual(complete('prop("Étiquettes").rev|'), ['prop("Étiquettes").reverse(|)']);
  assert.deepEqual(complete('toda|'), ['today()|']);
  assert.deepEqual(complete('roun|(1)'), ['round(|1)']);
  assert.deepEqual(complete('"pri|'), []); assert.deepEqual(complete('x.prop("Pr|'), []);
  assert.equal(renameInFormula('prop("Prix") + prop("L").first().prop("Prix")', 'Prix', 'Coût'), 'prop("Coût") + prop("L").first().prop("Prix")');
  assert.equal(renameInFormula('prop("Prix") + prop("L").first().prop("Prix")', 'Prix', 'Coût', true), 'prop("Prix") + prop("L").first().prop("Coût")');
});
