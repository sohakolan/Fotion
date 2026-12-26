import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import { documentExtensions, viewTabs, addView, removeView, moveView } from '../../engine';

const schema = getSchema(documentExtensions());
const view = (label: string) => schema.nodes['database-view'].create({ attributes: { src: 'a.md' }, label });
const before = schema.nodes.paragraph.create(null, schema.text('Avant'));
const start = (...labels: string[]) => EditorState.create({ schema, doc: schema.nodes.doc.create(null, [before, labels.length === 1 ? view(labels[0]) : schema.nodes['database-views'].create(null, labels.map(view))]) });
const at = (state: EditorState, label: string) => { let found = -1; state.doc.descendants((node, pos) => { if (node.attrs.label === label) found = pos; }); return found; };
/** The names in order; a view alone in the page has no brackets. */
const names = (state: EditorState) => { const block = state.doc.child(1); return block.type.name === 'database-view' ? block.attrs.label : block.content.content.map(node => node.attrs.label); };

test('adding a view makes tabs, then adds beside the one given', () => {
  let state = start('A');
  state = state.apply(addView(state, at(state, 'A'), { src: 'a.md', layout: 'board' }, 'C')!);
  assert.deepEqual(names(state), ['A', 'C']);
  state = state.apply(addView(state, at(state, 'A'), { src: 'a.md' }, 'B')!);
  assert.deepEqual(names(state), ['A', 'B', 'C']);
  assert.equal(viewTabs(state, at(state, 'C'))!.index, 2);
  assert.equal(addView(state, 0, {}), null);
  state.doc.check();
});

test('removing a view keeps the others; the last one stands alone', () => {
  let state = start('A', 'B', 'C');
  state = state.apply(removeView(state, at(state, 'B'))!);
  assert.deepEqual(names(state), ['A', 'C']);
  state = state.apply(removeView(state, at(state, 'A'))!);
  assert.equal(names(state), 'C');
  assert.equal(removeView(state, at(state, 'C')), null);
});

test('a view moves one tab at a time, not past the ends', () => {
  let state = start('A', 'B', 'C');
  state = state.apply(moveView(state, at(state, 'A'), 1)!);
  assert.deepEqual(names(state), ['B', 'A', 'C']);
  state = state.apply(moveView(state, at(state, 'C'), -1)!);
  assert.deepEqual(names(state), ['B', 'C', 'A']);
  assert.equal(moveView(state, at(state, 'A'), 1), null);
  assert.equal(moveView(state, at(state, 'B'), -1), null);
});
