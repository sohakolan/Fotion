import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDirective, parseAttributes, serializeAttributes, serializeContainer, serializeLeaf, directiveStart, parse, stringify, validate, readAttributes, writeAttributes, defineBlock, createRegistry, readDatabase, readCell, writeCell, newPropertyId, updateProperty, addProperty, newDatabase, reservedKeys, convertValue, optionNames, removeProperty, contactHref, assignUniqueIds, formatUniqueId, numberShare, fileLink, isImageFile, mirrorRelation, moveRow, rowOrder, formatDateValue, parseFilter, filterJoin, writeFilter, resolveDay, parseSort, writeSort, queryRows, rowCell, parseCalc, writeCalc, calculate, calculationsFor, rollupValue, databaseCsv, parseCsv, databaseFromCsv, serializeLeaf as leaf, type Property } from '../../engine/fotionmark';

test('attributes accept bare, quoted and escaped values and round-trip', () => {
  const attributes = parseAttributes('{width=50% title="Deux mots" note=\'a "b"\' flag}');
  assert.deepEqual(attributes, { width: '50%', title: 'Deux mots', note: 'a "b"', flag: '' });
  assert.deepEqual(parseAttributes(serializeAttributes(attributes)), attributes);
  assert.equal(serializeAttributes({}), '');
});

test('containers nest by fence length or by depth and ignore fences inside code', () => {
  const source = serializeContainer('columns', {}, [serializeContainer('column', { width: '60%' }, 'Gauche'), serializeContainer('column', {}, '```md\n:::\n```')].join('\n'));
  assert.ok(source.startsWith('::::columns\n:::column{width=60%}\nGauche\n:::\n'), source);
  const outer = parseDirective(`${source}\n\nAprès`);
  assert.equal(outer?.kind, 'container');
  assert.equal(outer?.raw, source);
  const first = parseDirective(outer!.kind === 'container' ? outer!.body : '');
  assert.deepEqual([first?.name, first?.attributes, first?.kind === 'container' && first.body], ['column', { width: '60%' }, 'Gauche']);
  const same = parseDirective(':::a\n:::b\nx\n:::\n:::\nreste');
  assert.equal(same?.kind === 'container' && same.body, ':::b\nx\n:::');
  assert.equal(parseDirective(':::a\nnon fermé'), null);
});

test('leaf directives, labels and lexer start positions', () => {
  assert.deepEqual(parseDirective('::embed[Vidéo]{url="https://exemple.fr/v"}\nsuite'), { kind: 'leaf', name: 'embed', label: 'Vidéo', attributes: { url: 'https://exemple.fr/v' }, raw: '::embed[Vidéo]{url="https://exemple.fr/v"}' });
  assert.equal(serializeLeaf('database', { src: './Projets', view: 'Kanban' }), '::database{src=./Projets view=Kanban}');
  assert.equal(directiveStart('Texte\n:::columns\n'), 6);
  assert.equal(directiveStart('ratio 1::2'), -1);
  assert.equal(parseDirective('Pas une directive'), null);
});

test('the interpreter builds a tree, keeps Markdown runs and round-trips a document', () => {
  const source = '---\ntitle: Essai\n---\n\nIntro **riche**\n\n::::columns\n:::column{width=60%}\n# Gauche\n\n::embed{url=https://exemple.fr}\n:::\n:::column\n```\n:::pas une directive\n```\n:::\n::::\n\nFin.';
  const document = parse(source);
  assert.equal(document.frontmatter, 'title: Essai');
  assert.deepEqual(document.children.map(node => node.type), ['markdown', 'block', 'markdown']);
  const columns = document.children[1];
  assert.ok(columns.type === 'block' && columns.children.length === 2);
  assert.deepEqual(columns.type === 'block' && columns.children[0].type === 'block' && columns.children[0].children.map(node => node.type), ['markdown', 'leaf']);
  assert.equal(stringify(document), source);
  assert.deepEqual(parse(stringify(document)), document);
});

test('the schema reports unknown and misplaced blocks without changing the tree', () => {
  assert.deepEqual(validate(parse(':::columns\n:::column\nA\n:::\n:::column\nB\n:::\n:::').children), []);
  const messages = (source: string) => validate(parse(source).children).map(d => d.message);
  assert.deepEqual(messages(':::column\nSeule\n:::'), ['« column » doit être dans « columns »']);
  assert.deepEqual(messages('::::columns\n:::column\nA\n:::\n::::'), ['« columns » demande au moins 2 éléments']);
  assert.deepEqual(messages('::kanban{src=./Projets}'), ['Bloc inconnu « kanban »']);
  assert.deepEqual(messages('::::columns\n:::column{width=150%}\nA\n:::\n:::column\nB\n:::\n::::'), ['Valeur invalide pour width : 150%']);
});

test('typed attributes read defaults, write only what differs and keep unknown keys', () => {
  const types = { width: { type: 'percent' }, view: { type: 'enum', values: ['table', 'board'], default: 'table' }, limit: { type: 'number', integer: true, min: 1, default: 10 }, open: { type: 'boolean', default: false }, due: { type: 'date' }, src: { type: 'page' } } as const;
  assert.deepEqual(readAttributes(types, { width: '35%', view: 'kanban', limit: '0', open: '', due: '2026-10-30', src: '../x.md', autre: '1' }), { width: 35, view: 'table', limit: 10, open: true, due: '2026-10-30', src: undefined });
  assert.deepEqual(writeAttributes(types, { width: 50, view: 'table', limit: 25, open: false }, { autre: '1', view: 'board' }), { autre: '1', width: '50%', limit: '25' });
});

test('block declarations and registries reject inconsistent definitions', () => {
  assert.throws(() => defineBlock({ name: 'Mauvais_Nom', form: 'leaf', version: 1, description: '', attributes: {} }));
  assert.throws(() => defineBlock({ name: 'feuille', form: 'leaf', version: 1, description: '', attributes: {}, content: { kind: 'markdown' } }));
  assert.throws(() => defineBlock({ name: 'avec-id', form: 'leaf', version: 1, description: '', attributes: { id: { type: 'string' } } }));
  const leaf = defineBlock({ name: 'note', form: 'leaf', version: 1, description: '', attributes: {} });
  assert.throws(() => createRegistry([leaf, leaf]));
  assert.throws(() => createRegistry([defineBlock({ name: 'enfant', form: 'leaf', version: 1, description: '', attributes: {}, parent: 'absent' })]));
  assert.deepEqual(validate(parse('::note{id=Mauvais}\n::note{id=bon-1 inconnu=x}').children, createRegistry([leaf])).map(d => [d.severity, d.message]), [['error', 'Identifiant de bloc invalide : Mauvais'], ['warning', 'Attribut inconnu conservé : inconnu']]);
});

test('database schemas read known properties, report the rest and keep it when edited', () => {
  const raw = { properties: [{ id: 'status', name: 'Statut', type: 'status' }, { id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [{ name: 'Urgent', color: 'red' }, { color: 'blue' }] }, { id: 'title', type: 'text' }, { id: 'map', type: 'place', zoom: 4 }, { id: 'status', type: 'text' }], view: 'kept' };
  const reading = readDatabase(raw)!;
  assert.deepEqual(reading.properties.map(p => [p.id, p.type, p.options.map(o => o.name)]), [['status', 'status', ['Pas commencé', 'En cours', 'Terminé']], ['tags', 'multi-select', ['Urgent']]]);
  assert.equal(reading.problems.length, 3);
  assert.equal(readDatabase({ title: 'pas une base' }), undefined);
  const renamed = updateProperty(raw, 'tags', { name: 'Labels' });
  assert.equal(renamed.view, 'kept');
  assert.deepEqual((renamed.properties as object[])[3], { id: 'map', type: 'place', zoom: 4 });
  assert.equal(((renamed.properties as { name: string }[])[1]).name, 'Labels');
  const added = addProperty(newDatabase(), { id: newPropertyId('Échéance', ['tags']), name: 'Échéance', type: 'date' });
  assert.deepEqual(added.properties, [{ id: 'tags', name: 'Étiquettes', type: 'multi-select' }, { id: 'echeance', name: 'Échéance', type: 'date' }]);
  assert.equal(newPropertyId('Titre', []), 'titre');
  assert.equal(newPropertyId('Échéance', ['echeance']), 'echeance-2');
  assert.equal(newPropertyId('2026', []), 'propriete');
  assert.ok(!reservedKeys.includes(newPropertyId('parent', []) as never));
});

test('database cells read typed values, keep mismatches undefined and write YAML values', () => {
  const property = (type: Property['type']): Property => ({ id: 'x', name: 'X', type, options: [] });
  assert.equal(readCell(property('number'), 12.5), 12.5);
  assert.equal(readCell(property('number'), 'douze'), undefined);
  assert.equal(readCell(property('text'), undefined), null);
  assert.equal(readCell(property('text'), 42), '42');
  assert.deepEqual(readCell(property('multi-select'), 'Seul'), ['Seul']);
  assert.equal(readCell(property('date'), '2026-02-30'), undefined);
  assert.equal(readCell(property('checkbox'), 'oui'), undefined);
  assert.equal(writeCell(property('number'), '3,5'), 3.5);
  assert.equal(writeCell(property('number'), ''), undefined);
  assert.equal(writeCell(property('checkbox'), false), undefined);
  assert.equal(writeCell(property('checkbox'), true), true);
  assert.deepEqual(writeCell(property('multi-select'), ' a, b ,a,, '), ['a', 'b']);
  assert.equal(writeCell(property('date'), '2026-11-07'), '2026-11-07');
  assert.equal(writeCell(property('date'), 'demain'), undefined);
  assert.equal(writeCell(property('select'), '  En cours '), 'En cours');
});

test('database views are leaf directives with an optional source and a table layout', () => {
  const document = parse('::database-view[Tableau]{src=projets.md}\n::database-view\n::database-view{layout=galaxy}');
  assert.deepEqual(validate(document.children).map(d => d.severity), ['error']);
  assert.equal(stringify(document), '::database-view[Tableau]{src=projets.md}\n::database-view\n::database-view{layout=galaxy}');
});

test('property type changes convert values like Notion and refuse what cannot convert', () => {
  assert.equal(convertValue(12, 'text'), '12');
  assert.deepEqual(convertValue('a, b', 'multi-select'), ['a', 'b']);
  assert.equal(convertValue(['a', 'b'], 'select'), 'a');
  assert.equal(convertValue(['a', 'b'], 'text'), 'a, b');
  assert.equal(convertValue('3,5', 'number'), 3.5);
  assert.equal(convertValue('trois', 'number'), undefined);
  assert.equal(convertValue('oui', 'checkbox'), true);
  assert.equal(convertValue('non', 'checkbox'), null);
  assert.equal(convertValue('peut-être', 'checkbox'), undefined);
  assert.equal(convertValue('', 'text'), null);
  assert.equal(convertValue('2026-11-07', 'date'), '2026-11-07');
  assert.equal(convertValue('hier', 'date'), undefined);
  assert.deepEqual(optionNames(['a', 'b']), ['a', 'b']);
  const raw = { properties: [{ id: 'a', type: 'text' }, { id: 'b', type: 'date' }], other: 1 };
  assert.deepEqual(removeProperty(raw, 'a'), { properties: [{ id: 'b', type: 'date' }], other: 1 });
  assert.deepEqual(validate(parse('::database-view{layout=board groupBy=status}').children), []);
});

test('view filters and sorts parse, round-trip and select rows like Notion', () => {
  const filter = 'status = "En cours" and due < today and tags contains Urgent and note is empty';
  const rules = parseFilter(filter)!;
  assert.deepEqual(rules, [{ property: 'status', op: '=', value: 'En cours' }, { property: 'due', op: '<', value: 'today' }, { property: 'tags', op: 'contains', value: 'Urgent' }, { property: 'note', op: 'is empty' }]);
  assert.equal(writeFilter(rules), filter);
  assert.equal(parseFilter('status ='), undefined);
  assert.equal(parseFilter('status = a and b = c or d = e'), undefined, 'mixing and/or needs groups');
  assert.deepEqual(parseFilter(''), []);
  assert.deepEqual(parseSort('due:desc, title'), [{ property: 'due', direction: 'desc' }, { property: 'title', direction: 'asc' }]);
  assert.equal(writeSort(parseSort('due:desc,title:asc')), 'due:desc,title:asc');
  assert.equal(leaf('database-view', { sort: 'due:asc', filter: writeFilter([{ property: 'status', op: '=', value: 'En "cours"' }]) }), '::database-view{sort=due:asc filter="status = \\"En \\\\\\"cours\\\\\\"\\""}');
  assert.deepEqual(validate(parse('::database-view{sort=due:asc filter="status = x" properties=status,due}').children), []);

  const properties: Property[] = [
    { id: 'status', name: 'Statut', type: 'status', options: [{ name: 'Pas commencé', color: 'gray' }, { name: 'En cours', color: 'blue' }, { name: 'Terminé', color: 'green' }] },
    { id: 'due', name: 'Échéance', type: 'date', options: [] },
    { id: 'points', name: 'Points', type: 'number', options: [] },
    { id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [] },
  ];
  const rows = [
    { title: 'Alpha', values: { status: 'Terminé', due: '2026-11-01', points: 3, tags: ['Urgent'] } },
    { title: 'Béta', values: { status: 'En cours', due: '2026-11-20', points: 1 } },
    { title: 'Gamma', values: { status: 'Pas commencé', points: 'beaucoup' } },
    { title: 'Delta', values: { status: 'En cours', due: '2026-11-03', tags: ['urgent', 'Client'] } },
  ];
  const titles = (view: Parameters<typeof queryRows>[2]) => queryRows(rows, properties, { today: '2026-11-07', ...view }).map(r => r.title);
  assert.deepEqual(titles({ filter: parseFilter('status = "en cours"') }), ['Béta', 'Delta']);
  assert.deepEqual(titles({ filter: parseFilter('due < today') }), ['Alpha', 'Delta']);
  assert.deepEqual(titles({ filter: parseFilter('tags contains urgent') }), ['Alpha', 'Delta']);
  assert.deepEqual(titles({ filter: parseFilter('due is empty') }), ['Gamma']);
  assert.deepEqual(titles({ filter: parseFilter('points >= 1 and title contains a') }), ['Alpha', 'Béta']);
  assert.deepEqual(titles({ filter: [{ property: 'status', op: '=', value: '' }] }), ['Alpha', 'Béta', 'Gamma', 'Delta']);
  assert.deepEqual(titles({ filter: parseFilter('unknown = x') }), ['Alpha', 'Béta', 'Gamma', 'Delta']);
  // Empty values last in both directions; select and status sort by option order.
  assert.deepEqual(titles({ sort: parseSort('due:desc') }), ['Béta', 'Delta', 'Alpha', 'Gamma']);
  assert.deepEqual(titles({ sort: parseSort('points:asc') }), ['Béta', 'Alpha', 'Gamma', 'Delta']);
  assert.deepEqual(titles({ sort: parseSort('status:asc,title:desc') }), ['Gamma', 'Delta', 'Béta', 'Alpha']);
  assert.deepEqual(titles({ search: 'client' }), ['Delta']);
  assert.deepEqual(titles({ search: 'beta' }), ['Béta']);
});

test('column calculations parse, round-trip and compute on the shown rows like Notion', () => {
  const price: Property = { id: 'price', name: 'Prix', type: 'number', options: [] };
  const done: Property = { id: 'done', name: 'Fait', type: 'checkbox', options: [] };
  const tags: Property = { id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [] };
  const rows = [{ title: 'A', values: { price: 10, done: true, tags: ['x', 'y'] } }, { title: '', values: { price: 30, tags: ['x'] } }, { title: 'C', values: { price: 'abc' } }, { title: 'D' }];
  assert.deepEqual(parseCalc('title:count,price:sum,done:bogus,Bad:sum'), { title: 'count', price: 'sum' });
  assert.equal(writeCalc(parseCalc('price:average,done:percent-checked')), 'price:average,done:percent-checked');
  assert.deepEqual(calculationsFor('checkbox'), ['count', 'checked', 'unchecked', 'percent-checked']);
  assert.ok(calculationsFor('number').includes('sum') && !calculationsFor('text').includes('sum'));
  const title: Property = { id: 'title', name: 'Nom', type: 'text', options: [] };
  assert.equal(calculate(rows, title, 'count'), 4);
  assert.equal(calculate(rows, title, 'empty'), 1);
  assert.equal(calculate(rows, title, 'percent-not-empty'), 75);
  // A mistyped value ('abc') is neither summed nor counted as filled.
  assert.equal(calculate(rows, price, 'sum'), 40);
  assert.equal(calculate(rows, price, 'average'), 20);
  assert.equal(calculate(rows, price, 'not-empty'), 2);
  assert.equal(calculate([], price, 'min'), undefined);
  assert.equal(calculate(rows, done, 'checked'), 1);
  assert.equal(calculate(rows, done, 'percent-checked'), 25);
  assert.equal(calculate(rows, tags, 'values'), 3);
  assert.equal(calculate(rows, tags, 'unique'), 2);
});

test('number formats are read from the schema and only change how a number is shown', async () => {
  const { formatNumber } = await import('../../engine/fotionmark');
  const [euro, plain, bogus] = readDatabase({ properties: [{ id: 'prix', type: 'number', format: 'euro' }, { id: 'n', type: 'number', format: 'number' }, { id: 'x', type: 'number', format: 'yen' }] })!.properties;
  assert.equal(euro.format, 'euro');
  assert.equal(plain.format, undefined);
  assert.equal(bogus.format, undefined);
  const nbsp = (text: string) => text.replace(/[  ]/g, ' ');
  assert.equal(formatNumber(1050.5), '1050.5');
  assert.equal(nbsp(formatNumber(1050.5, 'comma')), '1 050,5');
  assert.equal(nbsp(formatNumber(0.5, 'percent')), '50 %');
  assert.equal(nbsp(formatNumber(800, 'euro')), '800,00 €');
  assert.equal(nbsp(formatNumber(800, 'dollar')), '800,00 $US');
});

test('URL, e-mail and phone values open safe links only', () => {
  assert.equal(contactHref('url', 'fotion.app/aide'), 'https://fotion.app/aide');
  assert.equal(contactHref('url', 'http://example.com'), 'http://example.com');
  assert.equal(contactHref('url', 'javascript:alert(1)'), undefined);
  assert.equal(contactHref('url', 'pas une url'), undefined);
  assert.equal(contactHref('email', 'moi@example.com'), 'mailto:moi@example.com');
  assert.equal(contactHref('email', 'moi@'), undefined);
  assert.equal(contactHref('phone', '+33 6 12 34 56 78'), 'tel:+33612345678');
  assert.equal(contactHref('phone', 'demain'), undefined);
  assert.equal(contactHref('text', 'https://example.com'), undefined);
});

test('a last edited property reads the file time, filters and sorts as a date, and is never converted into', () => {
  const edited: Property = { id: 'modifie', name: 'Dernière modification', type: 'edited', options: [] };
  const rows = [{ title: 'Ancienne', updated: '2026-11-01T09:00:00.000Z', values: { modifie: 'gardé' } }, { title: 'Récente', updated: '2026-11-20T09:00:00.000Z' }];
  assert.equal(rowCell(rows[0], edited), '2026-11-01T09:00:00.000Z');
  assert.equal(rowCell({ title: 'x' }, edited), null);
  assert.deepEqual(queryRows(rows, [edited], { filter: [{ property: 'modifie', op: '>', value: '2026-11-10' }] }).map(r => r.title), ['Récente']);
  assert.deepEqual(queryRows(rows, [edited], { sort: [{ property: 'modifie', direction: 'desc' }] }).map(r => r.title), ['Récente', 'Ancienne']);
  assert.equal(convertValue('gardé', 'edited'), undefined);
  assert.equal(readDatabase({ properties: [{ id: 'modifie', type: 'edited' }] })!.properties[0].type, 'edited');
});

test('unique IDs number existing rows in order, then each new row, and keep the counter in the schema', () => {
  const schema = { properties: [{ id: 'ref', name: 'ID', type: 'unique-id', prefix: 'TÂCHE' }, { id: 'n', name: 'N', type: 'unique-id', prefix: 'T', next: 5 }] };
  const [ref, n] = readDatabase(schema)!.properties;
  assert.equal(ref.prefix, undefined, 'a prefix outside [A-Za-z0-9] is ignored');
  assert.deepEqual([n.prefix, n.next], ['T', 5]);
  const first = assignUniqueIds(schema, [{ id: 'a' }, { id: 'b', values: { ref: 7, titre: 'x' } }, { id: 'c' }]);
  assert.deepEqual(Object.fromEntries(first.values), { a: { ref: 8, n: 5 }, b: { ref: 7, titre: 'x', n: 6 }, c: { ref: 9, n: 7 } });
  assert.deepEqual(readDatabase(first.database)!.properties.map(p => p.next), [10, 8]);
  const next = assignUniqueIds(first.database, [{ id: 'd', values: { statut: 'En cours' } }]);
  assert.deepEqual(next.values.get('d'), { statut: 'En cours', ref: 10, n: 8 });
  assert.equal(formatUniqueId(n, 8), 'T-8');
  assert.equal(formatUniqueId(ref, 10), '10');
  assert.equal(readCell(ref, 'T-1'), undefined);
  assert.equal(convertValue(3, 'unique-id'), undefined);
  assert.deepEqual(queryRows([{ title: 'a', values: { ref: 2 } }, { title: 'b', values: { ref: 10 } }], [ref], { filter: [{ property: 'ref', op: '>', value: '3' }] }).map(r => r.title), ['b']);
});

test('a number shown as a bar or ring fills value / divideBy, clamped', () => {
  const [bar, ring, plain] = readDatabase({ properties: [{ id: 'a', type: 'number', display: 'bar' }, { id: 'b', type: 'number', display: 'ring', divideBy: 10 }, { id: 'c', type: 'number', display: 'pie', divideBy: -1 }] })!.properties;
  assert.deepEqual([bar.display, bar.divideBy, ring.display, ring.divideBy, plain.display, plain.divideBy], ['bar', undefined, 'ring', 10, undefined, undefined]);
  assert.equal(numberShare(25, bar), .25);
  assert.equal(numberShare(4, ring), .4);
  assert.equal(numberShare(150, bar), 1);
  assert.equal(numberShare(-3, bar), 0);
});

test('filter rules joined by or keep rows matching any rule; a rule being written is left out', () => {
  const properties: Property[] = [{ id: 'status', name: 'Statut', type: 'status', options: [] }, { id: 'prix', name: 'Prix', type: 'number', options: [] }];
  const rows = [{ title: 'A', values: { status: 'Terminé', prix: 5 } }, { title: 'B', values: { status: 'En cours', prix: 50 } }, { title: 'C', values: { status: 'Pas commencé', prix: 1 } }];
  const text = 'status = Terminé or prix > 10';
  assert.equal(filterJoin(text), 'or');
  assert.equal(filterJoin('status = Terminé'), 'and');
  assert.equal(writeFilter(parseFilter(text)!, 'or'), text);
  assert.equal(writeFilter([{ property: 'status', op: '=', value: 'or' }]), 'status = "or"');
  const titles = (filter: string) => queryRows(rows, properties, { filter: parseFilter(filter), join: filterJoin(filter) }).map(r => r.title);
  assert.deepEqual(titles(text), ['A', 'B']);
  assert.deepEqual(titles('status = Terminé and prix > 10'), []);
  assert.deepEqual(queryRows(rows, properties, { filter: [{ property: 'status', op: '=', value: 'Terminé' }, { property: 'prix', op: '>' }], join: 'or' }).map(r => r.title), ['A']);
});

test('relative dates in a filter resolve from today, across month and year ends', () => {
  assert.equal(resolveDay('yesterday', '2026-03-01'), '2026-02-28');
  assert.equal(resolveDay('next-week', '2026-12-28'), '2027-01-04');
  assert.equal(resolveDay('last-month', '2026-11-21'), '2026-10-21');
  assert.equal(resolveDay('2026-05-05', '2026-11-21'), '2026-05-05');
  const due: Property = { id: 'due', name: 'Échéance', type: 'date', options: [] };
  const rows = [{ title: 'passé', values: { due: '2026-11-10' } }, { title: 'bientôt', values: { due: '2026-11-25' } }, { title: 'loin', values: { due: '2026-12-30' } }];
  assert.deepEqual(queryRows(rows, [due], { today: '2026-11-21', filter: parseFilter('due > today and due <= next-week') }).map(r => r.title), ['bientôt']);
});

test('a filter on today uses the local day, not the UTC one', () => {
  const due: Property = { id: 'due', name: 'Échéance', type: 'date', options: [] };
  const local = new Date().toLocaleDateString('sv-SE');
  assert.deepEqual(queryRows([{ title: 'ici', values: { due: local } }], [due], { filter: parseFilter('due = today') }).map(r => r.title), ['ici']);
});

test('a files property holds vault attachments or web addresses, never other schemes', () => {
  const files: Property = { id: 'pj', name: 'Pièces jointes', type: 'files', options: [] };
  assert.deepEqual(readCell(files, ['attachments/devis.pdf', 'https://exemple.fr/a.png']), ['attachments/devis.pdf', 'https://exemple.fr/a.png']);
  assert.deepEqual(readCell(files, 'attachments/seul.png'), ['attachments/seul.png']);
  assert.equal(readCell(files, ['javascript:alert(1)']), undefined);
  assert.equal(readCell(files, ['../secret.txt']), undefined);
  assert.deepEqual(writeCell(files, ['attachments/a.pdf', 'file:///etc/passwd', 'attachments/a.pdf']), ['attachments/a.pdf']);
  assert.equal(writeCell(files, []), undefined);
  assert.deepEqual(fileLink('attachments/Devis%20final.pdf'), { href: '/attachments/Devis%20final.pdf', name: 'Devis final.pdf' });
  assert.equal(fileLink('https://exemple.fr/img/photo.png?w=2').name, 'photo.png');
  assert.equal(fileLink('attachments/619ce1761759-contrat.txt').name, 'contrat.txt');
  assert.equal(fileLink('https://exemple.fr/619ce1761759-x.png').name, '619ce1761759-x.png');
  assert.equal(convertValue('x', 'files'), undefined);
  assert.ok(isImageFile('attachments/abc-photo.JPG') && isImageFile('https://x.fr/a.webp?w=2') && !isImageFile('attachments/devis.pdf'));
});

test('a relation property names its target database and holds page ids', () => {
  const [linked, loose] = readDatabase({ properties: [{ id: 'client', name: 'Client', type: 'relation', target: 'abc.md' }, { id: 'x', name: 'X', type: 'relation', target: '../hors.md' }] })!.properties;
  assert.equal(linked.target, 'abc.md');
  assert.equal(loose.target, undefined);
  assert.deepEqual(readCell(linked, ['a.md', 'b.md']), ['a.md', 'b.md']);
  assert.deepEqual(readCell(linked, 'a.md'), ['a.md']);
  assert.equal(readCell(linked, ['Acme']), undefined);
  assert.deepEqual(writeCell(linked, ['a.md', 'a.md', 'pas une page']), ['a.md']);
  assert.equal(writeCell(linked, []), undefined);
  assert.equal(convertValue('a.md', 'relation'), undefined);
  const rows = [{ title: 'Site', values: { client: ['a.md'] } }, { title: 'App', values: { client: ['b.md', 'a.md'] } }, { title: 'Seul' }];
  assert.deepEqual(queryRows(rows, [linked], { filter: [{ property: 'client', op: 'contains', value: 'b.md' }] }).map(r => r.title), ['App']);
  assert.deepEqual(queryRows(rows, [linked], { filter: [{ property: 'client', op: 'not contains', value: 'b.md' }] }).map(r => r.title), ['Site', 'Seul']);
});

test('a two-way relation mirrors every link on the other side, leaving unreadable values alone', () => {
  const client: Property = { id: 'client', name: 'Client', type: 'relation', options: [], target: 'clients.md', reciprocal: 'projets' };
  const projets: Property = { id: 'projets', name: 'Projets', type: 'relation', options: [], target: 'projets.md', reciprocal: 'client' };
  const rows = [{ id: 'site.md', values: { client: ['acme.md'] } }, { id: 'app.md', values: { client: ['acme.md', 'globex.md'] } }];
  const others = [{ id: 'acme.md', values: { projets: ['vieux.md'] } }, { id: 'globex.md', values: { projets: ['app.md'] } }, { id: 'initech.md', values: { projets: 'texte libre' } }];
  assert.deepEqual(Object.fromEntries(mirrorRelation(client, rows, others, projets)), { 'acme.md': ['site.md', 'app.md'] });
  assert.equal(readDatabase({ properties: [{ id: 'c', type: 'relation', target: 'x.md', reciprocal: 'projets' }] })!.properties[0].reciprocal, 'projets');
});

test('a rollup shows or reduces a property of the related pages, and is never stored', () => {
  const tasks: Property = { id: 'taches', name: 'Tâches', type: 'relation', options: [], target: 'taches.md' };
  const hours: Property = { id: 'heures', name: 'Heures', type: 'number', options: [] };
  const title: Property = { id: 'title', name: 'Nom', type: 'text', options: [] };
  const total: Property = { id: 'total', name: 'Total', type: 'rollup', options: [], rollup: { relation: 'taches', property: 'heures', calc: 'sum' } };
  const names: Property = { id: 'noms', name: 'Noms', type: 'rollup', options: [], rollup: { relation: 'taches', property: 'title', calc: 'original' } };
  const related = [{ id: 'a.md', title: 'Maquette', values: { heures: 3 } }, { id: 'b.md', title: 'Code', values: { heures: 5 } }, { id: 'c.md', title: 'Autre', values: { heures: 100 } }];
  const row = { title: 'Site', values: { taches: ['a.md', 'b.md', 'disparu.md'] } };
  assert.equal(rollupValue(total, tasks, hours, row, related), 8);
  assert.deepEqual(rollupValue(names, tasks, title, row, related), ['Maquette', 'Code']);
  assert.equal(rollupValue({ ...total, rollup: { relation: 'taches', property: 'heures', calc: 'count' } }, tasks, hours, row, related), 2);
  assert.equal(rollupValue({ ...total, rollup: { relation: 'taches', property: 'heures', calc: 'bogus' } }, tasks, hours, row, related), undefined);
  assert.deepEqual(readDatabase({ properties: [{ id: 'total', type: 'rollup', rollup: { relation: 'taches', property: 'heures', calc: 'sum' } }] })!.properties[0].rollup, { relation: 'taches', property: 'heures', calc: 'sum' });
  assert.equal(convertValue(3, 'rollup'), undefined);
});

test('a manual row order lives in the schema and orders unsorted views', () => {
  const rows = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }, { id: 'c', title: 'C' }, { id: 'd', title: 'D' }];
  const moved = moveRow({ properties: [], order: ['c', 'gone', 'a'] }, rows.map(r => r.id), 'd', 'a');
  assert.deepEqual(rowOrder(moved), ['c', 'd', 'a', 'b']);
  assert.deepEqual(rowOrder(moveRow(moved, ['a', 'b', 'c', 'd'], 'c')), ['d', 'a', 'b', 'c']);
  assert.deepEqual(queryRows(rows, [], { order: ['c', 'a'] }).map(r => r.title), ['C', 'A', 'B', 'D']);
  assert.deepEqual(queryRows(rows, [], { order: ['c', 'a'], sort: [{ property: 'title', direction: 'asc' }] }).map(r => r.title), ['A', 'B', 'C', 'D']);
  assert.deepEqual(rowOrder({ properties: [], order: 'x' }), []);
});

test('date formats change how a date shows, never the stored value', () => {
  assert.equal(formatDateValue('2026-11-20'), '20 novembre 2026');
  assert.equal(formatDateValue('2026-11-20T14:30', 'dmy'), '20/11/2026 14:30');
  assert.equal(formatDateValue('2026-11-20', 'ymd'), '2026/11/20');
  assert.equal(formatDateValue('2026-11-21', 'relative', '2026-11-21'), 'Aujourd’hui');
  assert.equal(formatDateValue('2026-12-01', 'relative', '2026-11-30'), 'Demain');
  assert.equal(formatDateValue('2026-11-20', 'relative', '2026-11-21'), 'Hier');
  assert.equal(formatDateValue('2026-11-25', 'relative', '2026-11-21'), '25 novembre 2026');
  const [kept, plain, odd] = readDatabase({ properties: [{ id: 'a', type: 'date', dateFormat: 'dmy' }, { id: 'b', type: 'date', dateFormat: 'full' }, { id: 'c', type: 'date', dateFormat: 'mdy' }] })!.properties;
  assert.deepEqual([kept.dateFormat, plain.dateFormat, odd.dateFormat], ['dmy', undefined, undefined]);
});

test('a database exports as CSV with Notion-like text values and RFC 4180 quoting', () => {
  const properties = readDatabase({ properties: [
    { id: 'etat', name: 'État', type: 'status' }, { id: 'tags', name: 'Étiquettes', type: 'multi-select' }, { id: 'fait', name: 'Fait', type: 'checkbox' },
    { id: 'n', name: 'Prix', type: 'number' }, { id: 'ref', name: 'ID', type: 'unique-id', prefix: 'T' }, { id: 'client', name: 'Client', type: 'relation', target: 'c.md' },
    { id: 'total', name: 'Total', type: 'rollup', rollup: { relation: 'client', property: 'title', calc: 'count' } },
  ] })!.properties;
  const rows = [
    { title: 'Site, refonte', values: { etat: 'En cours', tags: ['web', 'design'], fait: true, n: 12.5, ref: 3, client: ['acme.md'] } },
    { title: 'Dit "urgent"', values: { n: 'pas un nombre' } },
  ];
  const csv = databaseCsv(properties, rows, id => ({ 'acme.md': 'Acme' })[id] ?? id);
  assert.equal(csv, 'Nom,État,Étiquettes,Fait,Prix,ID,Client\r\n"Site, refonte",En cours,"web, design",Oui,12.5,T-3,Acme\r\n"Dit ""urgent""",,,Non,pas un nombre,,\r\n');
});

test('CSV text parses with quotes and either separator, and becomes a typed database', () => {
  assert.deepEqual(parseCsv('﻿a,"b, c","d ""e"""\r\n"x\ny",2,\n\n'), [['a', 'b, c', 'd "e"'], ['x\ny', '2', '']]);
  assert.deepEqual(parseCsv('Nom;Prix\nPain;1,20'), [['Nom', 'Prix'], ['Pain', '1,20']]);
  const { database, rows } = databaseFromCsv('Nom,Prix,Fait,Échéance,Note\nPain,"1,5",Oui,2026-11-20,frais\nLait,2,non,,\n', newPropertyId);
  assert.deepEqual(database.properties.map(p => [p.name, p.type]), [['Prix', 'number'], ['Fait', 'checkbox'], ['Échéance', 'date'], ['Note', 'text']]);
  const [prix, fait, echeance, note] = database.properties.map(p => p.id);
  assert.deepEqual(rows, [{ title: 'Pain', values: { [prix]: 1.5, [fait]: true, [echeance]: '2026-11-20', [note]: 'frais' } }, { title: 'Lait', values: { [prix]: 2 } }]);
  assert.equal(readDatabase(database)!.problems.length, 0);
  // The exporter's own output reads back the same way.
  assert.deepEqual(parseCsv(databaseCsv(readDatabase(database)!.properties, rows)).slice(1).map(line => line[0]), ['Pain', 'Lait']);
});

test('date calculations: earliest, latest and the range in days, ignoring empty cells', async () => {
  const { calculate, calculationsFor } = await import('../../engine/fotionmark/database/calculate');
  const property = { id: 'quand', name: 'Quand', type: 'date' as const, options: [] };
  const rows = ['2026-11-20', '2026-11-03T09:30', undefined, '2026-11-27'].map(value => ({ title: 'x', values: value ? { quand: value } : {} }));
  assert.ok(calculationsFor('date').includes('range'));
  assert.equal(new Date(calculate(rows, property, 'earliest')!).toISOString().slice(0, 10), '2026-11-03');
  assert.equal(new Date(calculate(rows, property, 'latest')!).toISOString().slice(0, 10), '2026-11-27');
  assert.equal(calculate(rows, property, 'range'), 24);
  assert.equal(calculate([], property, 'earliest'), undefined);
});

test('cellFromText reads pasted text as a cell value by column type, and leaves a cell alone when it cannot', async () => {
  const { cellFromText, cellText } = await import('../../engine/fotionmark/database/csv');
  const p = (type: string, options: string[] = []) => ({ id: 'x', name: 'X', type, options: options.map(name => ({ name, color: 'gray' })) }) as never;
  assert.equal(cellFromText(p('number'), '1 250,5 €'), 1250.5);
  assert.equal(cellFromText(p('number'), 'beaucoup'), null);
  assert.equal(cellFromText(p('checkbox'), 'Oui'), true);
  assert.equal(cellFromText(p('checkbox'), 'Non'), undefined);
  assert.equal(cellFromText(p('date'), '03/11/2026'), '2026-11-03');
  assert.equal(cellFromText(p('date'), '2026-11-03T09:30'), '2026-11-03T09:30');
  assert.equal(cellFromText(p('date'), 'demain'), null);
  assert.equal(cellFromText(p('select', ['Haute', 'Basse']), 'haute'), 'Haute');
  assert.equal(cellFromText(p('select', ['Haute']), 'Moyenne'), null);
  assert.deepEqual(cellFromText(p('multi-select', ['Rouge', 'Vert']), 'vert, Rouge'), ['Vert', 'Rouge']);
  assert.equal(cellFromText(p('relation'), 'page.md'), null);
  assert.equal(cellFromText(p('text'), '  '), undefined);
  assert.equal(cellFromText(p('text'), 'Bonjour'), 'Bonjour');
  assert.equal(cellText(p('checkbox'), { title: 'r', values: { x: true } }), 'Oui');
});

test('conversionPreview counts values converted, kept as they are and partly lost', async () => {
  const { conversionPreview } = await import('../../engine/fotionmark/database/properties');
  assert.deepEqual(conversionPreview([['A', 'B'], ['C'], undefined, 'texte'], 'select'), { converted: 2, kept: 0, lost: 1 });
  assert.deepEqual(conversionPreview(['12', 'douze', ''], 'number'), { converted: 1, kept: 1, lost: 0 });
  assert.deepEqual(conversionPreview([['A', 'B']], 'text'), { converted: 1, kept: 0, lost: 0 });
});

test('standardMarkdown gives a page in Markdown any tool reads, losing nothing written (FM-095)', async () => {
  const { standardMarkdown } = await import('../../engine/fotionmark');
  const page = [
    'Texte <span data-fotion-color="red" data-fotion-background="default" style="color:red">rouge</span> le <time datetime="2026-11-03">3 novembre 2026</time>, voir [Projet](./projet.md "fotion:page").',
    '<nav data-fotion-toc></nav>',
    '::breadcrumb',
    '::::columns\n:::column\nGauche\n:::\n:::column\n::video{src="https://www.youtube.com/watch?v=x"}\n:::\n::::',
    '::embed{url=https://example.com/carte}',
    '::bookmark{url=https://example.com title="Exemple" description="Un site"}',
    '::file{src=attachments/abc-rapport.pdf name=rapport.pdf size=10}',
    '::link-to-page{page=projet.md}',
    '::database-view{src=taches.md layout=board}',
    ':::indent\nRetrait\n:::',
    '![Photo](attachments/abc-a.png) <!-- fotion:image %7B%7D -->',
    '```\n<span data-fotion-color="red">gardé dans le code</span>\n::video{src=x}\n```',
    '::inconnu{a=1}',
  ].join('\n\n');
  const titles: Record<string, string> = { 'projet.md': 'Projet Alpha', 'taches.md': 'Tâches' };
  assert.equal(standardMarkdown(page, id => titles[id]), [
    'Texte rouge le 3 novembre 2026, voir [Projet](./projet.md).',
    'Gauche',
    '[Vidéo](https://www.youtube.com/watch?v=x)',
    '[https://example.com/carte](https://example.com/carte)',
    '[Exemple](https://example.com) — Un site',
    '[rapport.pdf](attachments/abc-rapport.pdf)',
    '[Projet Alpha](./projet.md)',
    '[Base « Tâches »](./taches.md)',
    'Retrait',
    '![Photo](attachments/abc-a.png)',
    '```\n<span data-fotion-color="red">gardé dans le code</span>\n::video{src=x}\n```',
    '::inconnu{a="1"}',
  ].join('\n\n'));
});

test('a block id used twice in a page is reported once, as a warning, nested blocks included (FM-031)', async () => {
  const { parseBlocks, validate } = await import('../../engine/fotionmark');
  const page = '::breadcrumb{id=a}\n\n:::indent{id=b}\n::breadcrumb{id=a}\n:::\n\n::breadcrumb{id=c}';
  const duplicates = validate(parseBlocks(page)).filter(d => d.message.includes('en double'));
  assert.deepEqual(duplicates.map(d => [d.severity, d.path]), [['warning', '/1:indent/0:breadcrumb']]);
  assert.equal(validate(parseBlocks('::breadcrumb{id=a}\n\n::breadcrumb{id=b}')).filter(d => d.message.includes('en double')).length, 0);
});

test('each block knows the line it opens on, nested ones and those after code fences included (FM-024)', async () => {
  const { parseBlocks } = await import('../../engine/fotionmark');
  const nodes = parseBlocks('Texte\n\n```\n::video{src=x}\n```\n\n::breadcrumb\n:::indent\nUn\n\n::breadcrumb\n:::\n\n::breadcrumb', 5);
  const lines = (list: typeof nodes): unknown[] => list.flatMap(node => node.type === 'markdown' ? [] : [[node.name, node.line], ...(node.type === 'block' ? lines(node.children) : [])]);
  assert.deepEqual(lines(nodes), [['breadcrumb', 11], ['indent', 12], ['breadcrumb', 15], ['breadcrumb', 18]]);
});

test('an option is renamed, merged into another or removed, in the schema and in the values', async () => {
  const { editOption, moveOption, replaceOption } = await import('../../engine/fotionmark/index.ts');
  const options = [{ name: 'Urgent', color: 'red' }, { name: 'urgence', color: 'blue' }];
  assert.deepEqual(editOption(options, 'urgence', { name: 'Calme' }), [options[0], { name: 'Calme', color: 'blue' }]);
  assert.deepEqual(editOption(options, 'urgence', { name: 'Urgent' }), [options[0]]);
  assert.deepEqual(editOption(options, 'Urgent', { color: 'pink' })[0], { name: 'Urgent', color: 'pink' });
  assert.deepEqual(editOption(options, 'Urgent'), [options[1]]);
  assert.deepEqual(replaceOption(['Urgent', 'Client', 'urgence'], 'urgence', 'Urgent'), ['Urgent', 'Client']);
  assert.equal(replaceOption(['urgence'], 'urgence'), undefined);
  assert.equal(replaceOption('urgence', 'urgence', 'Urgent'), 'Urgent');
  assert.equal(replaceOption('autre', 'urgence'), 'autre');
  assert.equal(replaceOption(undefined, 'undefined', 'x'), undefined);
  // An order changes within a status group, whatever stands between.
  const states = [{ name: 'A', color: 'gray' }, { name: 'B', color: 'blue', group: 'doing' as const }, { name: 'C', color: 'red', group: 'todo' as const }];
  assert.deepEqual(moveOption(states, 'C', -1)?.map(o => o.name), ['C', 'B', 'A']);
  assert.equal(moveOption(states, 'B', 1), undefined);
  assert.equal(moveOption(states, 'absent', 1), undefined);
});
