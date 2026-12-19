import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { documentExtensions } from '../../engine';
import { removeColumn, removeBlock, columnAt, dropIntoColumns } from '../../engine/operations/columns';
const schema = getSchema(documentExtensions());
const p = (text: string) => schema.nodes.paragraph.create(null, schema.text(text));
const column = (...texts: string[]) => schema.nodes.column.create(null, texts.map(p));
const state = (...columns: ReturnType<typeof column>[]) => EditorState.create({ schema, doc: schema.nodes.doc.create(null, [p('Avant'), schema.nodes.columns.create(null, columns), p('Après')]) });
const texts = (s: EditorState) => { const out: string[] = []; s.doc.forEach(node => out.push(node.type.name === 'columns' ? `[${node.childCount} colonnes]` : node.textContent)); return out; };
const inside = (s: EditorState, text: string) => { let found = -1; s.doc.descendants((node, pos) => { if (found < 0 && node.isText && node.text === text) found = pos; }); return found; };

test('removing one of three columns keeps a row of two', () => {
  const s = state(column('A'), column('B'), column('C'));
  const next = s.apply(removeColumn(s, inside(s, 'B'))!);
  assert.deepEqual(texts(next), ['Avant', '[2 colonnes]', 'Après']);
  assert.equal(next.doc.child(1).textContent, 'AC');
});

test('removing one of two columns gives the other one’s blocks the whole width', () => {
  for (const [target, kept] of [['A1', ['B1', 'B2']], ['B2', ['A1']]] as const) {
    const s = state(column('A1'), column('B1', 'B2'));
    const next = s.apply(removeColumn(s, inside(s, target))!);
    assert.deepEqual(texts(next), ['Avant', ...kept, 'Après'], target);
  }
});

test('outside columns there is nothing to remove', () => {
  const s = state(column('A'), column('B'));
  assert.equal(removeColumn(s, inside(s, 'Avant')), null);
  assert.equal(columnAt(s, inside(s, 'Après')), undefined);
});

test('a block dropped on the side of another one makes a row of two columns', () => {
  const doc = () => EditorState.create({ schema, doc: schema.nodes.doc.create(null, [p('Un'), p('Deux'), p('Trois')]) });
  const top = (s: EditorState, text: string) => { let found = -1; s.doc.forEach((node, offset) => { if (node.textContent === text) found = offset; }); return { pos: found }; };
  let s = doc();
  s = s.apply(dropIntoColumns(s, top(s, 'Trois'), top(s, 'Un'), 'right')!);
  assert.deepEqual(texts(s), ['[2 colonnes]', 'Deux']);
  assert.deepEqual([s.doc.child(0).child(0).textContent, s.doc.child(0).child(1).textContent], ['Un', 'Trois']);
  s = doc();
  s = s.apply(dropIntoColumns(s, top(s, 'Un'), top(s, 'Trois'), 'left')!);
  assert.deepEqual(texts(s), ['Deux', '[2 colonnes]']);
  assert.deepEqual([s.doc.child(1).child(0).textContent, s.doc.child(1).child(1).textContent], ['Un', 'Trois']);
  assert.equal(dropIntoColumns(s, top(s, 'Deux'), top(s, 'Deux'), 'right'), null);
});

test('a block dropped on the side of a row of columns becomes one more column, five at most', () => {
  const top = (s: EditorState, text: string) => { let found = -1; s.doc.forEach((node, offset) => { if (node.textContent === text || (node.type.name === 'columns' && text === 'row')) found = offset; }); return { pos: found }; };
  let s = EditorState.create({ schema, doc: schema.nodes.doc.create(null, [schema.nodes.columns.create(null, [column('A'), column('B')]), p('C'), p('D'), p('E'), p('F')]) });
  s = s.apply(dropIntoColumns(s, top(s, 'C'), top(s, 'row'), 'right')!);
  assert.equal(s.doc.child(0).textContent, 'ABC');
  s = s.apply(dropIntoColumns(s, top(s, 'D'), top(s, 'row'), 'left')!);
  assert.equal(s.doc.child(0).textContent, 'DABC');
  s = s.apply(dropIntoColumns(s, top(s, 'E'), top(s, 'row'), 'right')!);
  assert.equal(s.doc.child(0).childCount, 5);
  assert.equal(dropIntoColumns(s, top(s, 'F'), top(s, 'row'), 'right'), null, 'a sixth column is refused');
});

test('a block dropped inside a callout, quote or toggle goes to the end of its content', async () => {
  const { dropInside } = await import('../../engine/operations/block-move');
  const make = (container: string) => {
    const inner = container === 'toggle' ? [schema.nodes.toggleSummary.create(null, schema.text('Titre')), p('Corps')] : [p('Corps')];
    return EditorState.create({ schema, doc: schema.nodes.doc.create(null, [schema.nodes[container].create(null, inner), p('Avant'), p('Bloc')]) });
  };
  for (const container of ['callout', 'blockquote', 'toggle']) {
    const s = make(container);
    let sourcePos = -1; s.doc.forEach((node, offset) => { if (node.textContent === 'Bloc') sourcePos = offset; });
    const next = s.apply(dropInside(s, { pos: sourcePos, node: s.doc.nodeAt(sourcePos)! }, { pos: 0, node: s.doc.child(0) })!);
    assert.equal(next.doc.childCount, 2, container);
    assert.equal(next.doc.child(0).lastChild!.textContent, 'Bloc', container);
  }
  const plain = EditorState.create({ schema, doc: schema.nodes.doc.create(null, [p('A'), p('B')]) });
  assert.equal(dropInside(plain, { pos: 3, node: plain.doc.child(1) }, { pos: 0, node: plain.doc.child(0) }), null, 'a paragraph holds no blocks');
});

test('a block held while the document changes is not dropped into columns at a shifted position', async () => {
  const { moveBlockTransaction, dropInside } = await import('../../engine/operations/block-move');
  let s = EditorState.create({ schema, doc: schema.nodes.doc.create(null, [p('Un'), p('Deux'), p('Trois'), schema.nodes.callout.create(null, [p('Encadré')])]) });
  const at = (state: EditorState, index: number) => { let pos = 0; for (let i = 0; i < index; i++) pos += state.doc.child(i).nodeSize; return { pos, node: state.doc.child(index) }; };
  const source = at(s, 2), target = at(s, 0), box = at(s, 3);
  // Meanwhile a block is added at the top: positions shift, the held nodes are elsewhere.
  s = s.apply(s.tr.insert(0, p('Nouveau')));
  assert.equal(dropIntoColumns(s, source, target, 'right'), null);
  assert.equal(moveBlockTransaction(s, source, target, true), null);
  assert.equal(dropInside(s, source, box), null);
  assert.deepEqual(texts(s), ['Nouveau', 'Un', 'Deux', 'Trois', 'Encadré']);
});

test('deleting a block takes an emptied list or column with it, and nothing more (removeBlock)', () => {
  const block = (s: EditorState, text: string) => s.doc.resolve(inside(s, text)).before();
  // The last block of a column: the column goes, the other one takes the whole width.
  let s = state(column('A'), column('B1', 'B2'));
  assert.deepEqual(texts(s.apply(removeBlock(s, block(s, 'A'))!)), ['Avant', 'B1', 'B2', 'Après']);
  // One block among others: only that block.
  assert.equal(s.apply(removeBlock(s, block(s, 'B1'))!).doc.child(1).textContent, 'AB2');
  // The only item of a list: the list goes too (an empty « - » was left).
  const list = (...items: string[]) => schema.nodes.bulletList.create(null, items.map(text => schema.nodes.listItem.create(null, p(text))));
  s = EditorState.create({ schema, doc: schema.nodes.doc.create(null, [p('Avant'), list('Seule'), list('Un', 'Deux'), p('Après')]) });
  const item = (text: string) => s.doc.resolve(inside(s, text)).before(s.doc.resolve(inside(s, text)).depth - 1);
  assert.deepEqual(texts(s.apply(removeBlock(s, item('Seule'))!)), ['Avant', 'UnDeux', 'Après']);
  assert.deepEqual(texts(s.apply(removeBlock(s, item('Un'))!)), ['Avant', 'Seule', 'Deux', 'Après']);
});
