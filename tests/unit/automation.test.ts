import { test } from 'node:test';
import assert from 'node:assert/strict';
import { automationsFor, readActions, readAutomations, setAutomation, writeActions, readDatabase, isAssignable, databaseCsv, convertValue, parseCondition, queryRows, formTexts, writeFormText, askedQuestions, type Property, type Automation } from '../../engine/fotionmark';

const item = (id: string, extra: Partial<Automation> = {}): Automation => ({ id, name: id, on: 'edited', do: '', ...extra });
const names = (raw: unknown, changed?: string[]) => automationsFor(raw, changed).map(a => a.id);

test('an event starts the automations it concerns, in order, but not those turned off', () => {
  const raw = { automations: [item('créée', { on: 'created' }), item('toute'), item('statut', { property: 'statut' }), item('éteinte', { off: true })] };
  assert.deepEqual(names(raw), ['créée']);
  assert.deepEqual(names(raw, ['statut']), ['toute', 'statut']);
  assert.deepEqual(names(raw, ['autre']), ['toute']);
  assert.deepEqual(names(raw, []), []);
  assert.deepEqual(names({ automations: 'abîmé' }), []); assert.deepEqual(names(undefined), []);
});

test('automations are added, changed and removed; what Fotion cannot read stays', () => {
  const strange = { id: 'x', on: 'chaque lundi', texte: 1 };
  let raw = setAutomation({ properties: [], automations: [strange] }, 'a', item('a'));
  raw = setAutomation(raw, 'a', item('a', { name: 'neuf' }));
  assert.deepEqual(raw, { properties: [], automations: [strange, item('a', { name: 'neuf' })] });
  assert.deepEqual(readAutomations(raw).map(a => a.name), ['neuf']);
  assert.deepEqual(setAutomation({ properties: [], automations: [item('a')] }, 'a'), { properties: [] });
});

test('its actions are those of a button that need nobody there', () => {
  const text = '::edit-page{set="statut = \\"En cours\\""}\n::add-page{to=b.md title="Suite ?"}';
  assert.equal(writeActions(readActions(text)!), text);
  assert.deepEqual(readActions(''), []);
  for (const bad of ['::confirm{message=x}', '::open{url=https://a.fr}', 'du texte', '::add-page{to=../x}', '::edit-page\ntexte']) assert.equal(readActions(bad), undefined, bad);
});

test('a button property keeps its actions, holds no value and is not exported', () => {
  const text = '::confirm{message=Sûr}\n::open{url=https://a.fr}';
  const [property] = readDatabase({ properties: [{ id: 'go', name: 'Go', type: 'button', do: text }] })!.properties;
  assert.equal(property.do, text);
  assert.equal(writeActions(readActions(property.do!, true)!), text);
  assert.equal(readActions('du texte', true), undefined);
  assert.equal(isAssignable(property), false); assert.equal(convertValue('x', 'button'), undefined);
  assert.equal(databaseCsv([property], [{ title: 'A', values: {} }] as never), 'Nom\r\nA\r\n');
});

const fields: Property[] = [{ id: 'title', name: 'Nom', type: 'text', options: [] }, { id: 'mode', name: 'Mode', type: 'select', options: [] }, { id: 'tags', name: 'Tags', type: 'multi-select', options: [] }, { id: 'lien', name: 'Lien', type: 'relation', options: [] }, { id: 'note', name: 'Note', type: 'text', options: [] }];

test('the condition of an action never reaches more pages than it says', () => {
  const rows = [{ title: 'a', values: { mode: 'x', tags: ['un', 'deux'], lien: ['p.md'] } }, { title: 'b', values: {} }];
  const found = (text: string) => queryRows(rows, fields, { filter: parseCondition(text, fields, 'p.md') }).map(row => row.title);
  assert.deepEqual(found('mode = ""'), ['b']);
  assert.deepEqual(found('tags = deux'), ['a']);
  assert.deepEqual(found('lien = this'), ['a']);
  assert.deepEqual(found('mode = x and note = ""'), ['a']);
});

test('a form keeps a text per question and asks only those whose condition holds', () => {
  let text = writeFormText(undefined, 'title', 'Votre "nom" et prénom ?'); text = writeFormText(text, 'note', 'mode = "x" and tags = deux');
  assert.deepEqual(formTexts(text), { title: 'Votre "nom" et prénom ?', note: 'mode = "x" and tags = deux' });
  assert.equal(writeFormText(writeFormText(text, 'note', ''), 'title', ''), undefined);
  const asked = (showIf: string | undefined, values: Record<string, unknown>) => [...askedQuestions(fields, showIf, { title: '', values })].join();
  assert.equal(asked(text, { mode: 'x', tags: ['deux'] }), 'title,mode,tags,lien,note');
  assert.equal(asked(text, { mode: 'x' }), 'title,mode,tags,lien');
  // The answer to a question no longer asked does not count for the next ones.
  const chain = writeFormText(writeFormText(undefined, 'tags', 'mode = x'), 'note', 'tags = deux');
  assert.equal(asked(chain, { mode: 'y', tags: ['deux'] }), 'title,mode,lien');
});
