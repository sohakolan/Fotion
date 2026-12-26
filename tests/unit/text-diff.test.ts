import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, mergeLines, type DiffChoice } from '../../engine/operations/text-diff';

test('diffLines finds what two texts share, and mergeLines gives back either side or a mix', () => {
  const mine = 'Titre\n\nUn\nDeux\nFin', theirs = 'Titre\n\nUn !\nDeux\nTrois\nFin', parts = diffLines(mine, theirs);
  assert.deepEqual(parts, [{ same: ['Titre', ''] }, { mine: ['Un'], theirs: ['Un !'] }, { same: ['Deux'] }, { mine: [], theirs: ['Trois'] }, { same: ['Fin'] }]);
  assert.equal(mergeLines(parts, ['mine', 'theirs']), 'Titre\n\nUn\nDeux\nTrois\nFin');
  assert.equal(mergeLines(parts, ['both', 'mine']), 'Titre\n\nUn\nUn !\nDeux\nFin');
  assert.deepEqual(diffLines('a', 'a'), [{ same: ['a'] }]);
});

test('whatever the texts, choosing one side everywhere gives that text exactly', () => {
  let state = 9;
  const next = (n: number) => { state = (state * 1664525 + 1013904223) >>> 0; return state % n; };
  const text = () => Array.from({ length: next(12) }, () => ['a', 'b', 'c', '', 'd e'][next(5)]).join('\n');
  for (let round = 0; round < 2000; round++) {
    const mine = text(), theirs = text(), parts = diffLines(mine, theirs), all = (side: DiffChoice) => mergeLines(parts, parts.map(() => side));
    assert.deepEqual([all('mine'), all('theirs')], [mine, theirs]);
  }
  const big = (letter: string) => Array.from({ length: 2500 }, (_, i) => letter + i).join('\n'), parts = diffLines(big('a'), big('b'));
  assert.equal(parts.length, 1);
  assert.equal(mergeLines(parts, ['theirs']), big('b'));
});
