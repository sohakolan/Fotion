import test from 'node:test';
import assert from 'node:assert/strict';
import { formulaValue, formulaProblem, renameInFormula, readDatabase, databaseCsv, type Property } from '../../engine/fotionmark/index.ts';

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
