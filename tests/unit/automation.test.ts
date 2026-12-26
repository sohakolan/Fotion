import { test } from 'node:test';
import assert from 'node:assert/strict';
import { automationsFor, readActions, readAutomations, setAutomation, writeActions, readDatabase, isAssignable, databaseCsv, convertValue, type Automation } from '../../engine/fotionmark';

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
