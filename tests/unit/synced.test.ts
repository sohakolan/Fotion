import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getSchema } from '@tiptap/core';
import { EditorState } from '@tiptap/pm/state';
import type { Node } from '@tiptap/pm/model';
import { documentExtensions, syncedNodes, wrapSynced, Synced, FotionMark } from '../../engine';
import { syncedBlocks, syncedChanges, syncedKey, syncedOriginal, standardMarkdown } from '../../engine/fotionmark';

const id = 's-abcdefghij';
const original = (body: string) => `:::synced{id=${id}}\n${body}\n:::`;
const copy = (body: string, page = 'a.md') => `:::synced{src=${page}#${id}}\n${body}\n:::`;

test('editing a synced block rewrites its other pages, and only it', () => {
  const pages = [
    { id: 'a.md', content: `Avant\n\n${original('un')}` },
    { id: 'b.md', content: `*  puce  bizarre\n\n:::indent\n${copy('un')}\n:::\n\nAprès\n` },
    { id: 'c.md', content: `\`\`\`\n${copy('un')}\n\`\`\`` },
  ];
  const changes = syncedChanges(pages, 'a.md', pages[0].content, `Avant\n\n${original('deux')}`);
  assert.deepEqual([...changes], [['b.md', `*  puce  bizarre\n\n:::indent\n${copy('deux')}\n:::\n\nAprès\n`]]);
  // From a copy, the original follows; a body with blocks of its own keeps its place inside the parent.
  const nested = ':::columns\n:::column\ng\n:::\n:::column\nd\n:::\n:::';
  const back = syncedChanges(pages, 'b.md', pages[1].content, pages[1].content.replace(copy('un'), `::::synced{src=a.md#${id}}\n${nested}\n::::`));
  assert.equal(back.get('a.md'), `Avant\n\n::::synced{id=${id}}\n${nested}\n::::`);
});

test('a synced block that is new, removed or already different overwrites nothing', () => {
  const pages = [{ id: 'a.md', content: original('récent') }, { id: 'b.md', content: copy('ancien') }];
  assert.equal(syncedChanges(pages, 'b.md', '', copy('ancien')).size, 0);
  assert.equal(syncedChanges(pages, 'b.md', copy('ancien'), '').size, 0);
  assert.equal(syncedChanges(pages, 'b.md', copy('ancien'), `${copy('ancien')}\n\nautre`).size, 0);
});

test('a generated id follows its block to another page; one written by hand counts with its page', () => {
  assert.equal(syncedKey('c.md', { id }), syncedKey('b.md', { src: `a.md#${id}` }));
  assert.notEqual(syncedKey('c.md', { id: 'intro' }), syncedKey('b.md', { src: 'a.md#intro' }));
  assert.equal(syncedKey('a.md', { id: 'intro' }), syncedKey('b.md', { src: 'a.md#intro' }));
  assert.equal(syncedKey('a.md', { src: 'sans-ancre.md' }), undefined);
  assert.equal(syncedOriginal([{ id: 'b.md', content: copy('x') }, { id: 'c.md', content: original('x') }], id)?.page, 'c.md');
  assert.equal(standardMarkdown(copy('**x**')), '**x**');
  // A copy of itself inside a block is content, never followed.
  assert.equal(syncedBlocks('a.md', `::::synced{id=${id}}\n${copy('x')}\n::::`).length, 1);
});

const extensions = documentExtensions().map(extension => extension.name === 'synced' ? Synced.configure({ pageId: () => 'a.md', originalPage: key => key === 's-zzzzzzzzzz' ? 'z.md' : undefined }) : extension);
const schema = getSchema(extensions), p = (text: string) => schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined);
const plugins = (Synced.configure({ pageId: () => 'a.md', originalPage: key => key === 's-zzzzzzzzzz' ? 'z.md' : undefined }).config.addProseMirrorPlugins as unknown as (this: unknown) => never[]).call({ options: { pageId: () => 'a.md', originalPage: (key: string) => key === 's-zzzzzzzzzz' ? 'z.md' : undefined } });
const block = (attributes: object, text: string) => schema.nodes.synced.create({ attributes }, p(text));
const start = (...nodes: Node[]) => EditorState.create({ schema, plugins, doc: schema.nodes.doc.create(null, nodes) });
const shown = (state: EditorState) => syncedNodes(state.doc, 'a.md').map(({ node }) => [node.attrs.attributes.src ?? node.attrs.attributes.id, node.textContent]);

test('in one page the occurrences follow each other; a paste takes the current text and becomes a copy', () => {
  let state = start(block({ id }, 'un'), block({ src: `a.md#${id}` }, 'un'));
  state = state.apply(state.tr.insertText('!', state.doc.content.size - 2));
  assert.deepEqual(shown(state), [[id, 'un!'], [`a.md#${id}`, 'un!']]);
  state = state.apply(state.tr.insert(state.doc.content.size, block({ id }, 'périmé')));
  assert.deepEqual(shown(state), [[id, 'un!'], [`a.md#${id}`, 'un!'], [`a.md#${id}`, 'un!']]);
  state = state.apply(state.tr.insert(0, block({ id: 's-zzzzzzzzzz' }, 'venu de z')));
  assert.equal(shown(state)[0][0], 'z.md#s-zzzzzzzzzz');
  state.doc.check();
});

test('blocks are wrapped where the file can find them, never one in another', () => {
  const list = schema.nodes.bulletList.create(null, ['a', 'b'].map(text => schema.nodes.listItem.create(null, p(text))));
  let state = start(p('x'), list), tr = state.tr;
  assert.ok(wrapSynced(tr, 6, 6));
  assert.deepEqual(tr.doc.content.content.map(node => node.type.name), ['paragraph', 'synced']);
  assert.equal(tr.doc.child(1).firstChild!.type.name, 'bulletList');
  assert.equal(syncedNodes(tr.doc, 'a.md').length, 1);
  state = state.apply(tr);
  assert.equal(wrapSynced(state.tr, 0, state.doc.content.size), false);
  assert.equal(wrapSynced(state.tr, 7, 7), false);
  const toggle = schema.nodes.toggle.create(null, [schema.nodes.toggleSummary.create(null, schema.text('t')), p('corps')]);
  state = start(toggle); tr = state.tr;
  assert.ok(wrapSynced(tr, 2, 2)); assert.equal(tr.doc.child(0).firstChild!.type.name, 'toggle');
  tr = state.tr; assert.ok(wrapSynced(tr, 6, 6)); assert.equal(tr.doc.child(0).type.name, 'toggle');
  assert.ok(FotionMark.newSyncedId() !== FotionMark.newSyncedId());
});
