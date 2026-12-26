import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canGroup, canJoin, groupKey, groupKeys, groupLabel, groupValue, type Property } from '../../engine/fotionmark';

const property = (type: Property['type'], extra: Partial<Property> = {}): Property => ({ id: 'p', name: 'Date', type, options: [], ...extra });

test('a value has one group, an unknown one or none is « Sans … »', () => {
  const state = property('status', { options: [{ name: 'B', color: 'blue' }, { name: 'A', color: 'red' }] });
  assert.equal(groupKey(state, 'A'), 'A'); assert.equal(groupKey(state, 'Z'), ''); assert.equal(groupKey(state, null), '');
  assert.deepEqual(groupKeys(state, ['A', '']), ['', 'B', 'A']);
  assert.equal(groupKey(property('checkbox'), null), 'false'); assert.deepEqual(groupKeys(property('checkbox'), []), ['false', 'true']);
  assert.deepEqual(groupKeys(property('number'), ['10', '-2', '1.5', '', '-10']), ['', '-10', '-2', '1.5', '10']);
  assert.deepEqual(groupKeys(property('text'), ['b', 'É', 'a']), ['a', 'b', 'É']);
  assert.equal(groupLabel(state, ''), 'Sans date'); assert.equal(groupLabel(property('checkbox'), 'true'), 'Coché');
  assert.equal(canGroup(property('multi-select')), false); assert.equal(canJoin(property('formula')), false); assert.equal(canJoin(property('checkbox')), true);
});

test('dates are put together by period, a week from Monday, an interval by its start', () => {
  const date = property('date');
  assert.equal(groupKey(date, '2027-01-02/2027-02-01', 'week'), '2026-12-28');
  assert.deepEqual((['day', 'month', 'year'] as const).map(by => groupKey(date, '2026-11-05T09:00', by)), ['2026-11-05', '2026-11', '2026']);
  assert.equal(groupKey(property('formula'), '2026-11-05'), '2026-11'); assert.equal(groupKey(property('text'), '2026-11-05'), '2026-11-05');
  assert.equal(groupValue(date, '2026-11', 'month', '2026-11-20'), '2026-11-20');
  assert.deepEqual([groupValue(date, '2026-11', 'month', '2026-12-20'), groupValue(date, '2026', 'year', '2027-01-01'), groupValue(date, '2026-12-28', 'week', '2027-01-20')], ['2026-11-01', '2026-01-01', '2026-12-28']);
  assert.equal(groupValue(property('number'), '3'), 3); assert.equal(groupValue(property('checkbox'), 'false'), undefined); assert.equal(groupValue(property('formula'), '3'), undefined);
});
