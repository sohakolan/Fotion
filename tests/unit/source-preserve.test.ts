import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Editor } from '@tiptap/core';
import { editorExtensions } from '../../ui/features/editor/extensions/editor-extensions';
import { readSources, writeWithSources } from '../../engine/document/source-preserve';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, DOMParser: dom.window.DOMParser, Node: dom.window.Node, HTMLElement: dom.window.HTMLElement, getComputedStyle: dom.window.getComputedStyle });

const messy = 'Titre\n=====\n\n* étoile\n* puce\n\n__gras__ et _it_\n\n\n\n***\n\n1) un\n2) deux\n\n~~~py\ncode\n~~~\n\nFin.\n';
const open = (content: string) => { const editor = new Editor({ extensions: editorExtensions(), content, contentType: 'markdown' }); return { editor, sources: readSources(editor, content) }; };

test('an untouched page is written back byte for byte', () => {
  const { editor, sources } = open(messy);
  assert.equal(writeWithSources(editor, sources), messy);
});

test('editing one block rewrites that block only', () => {
  const { editor, sources } = open(messy);
  let target = -1; editor.state.doc.forEach((node, offset) => { if (node.textContent === 'Fin.') target = offset; });
  editor.commands.insertContentAt(target + 5, ' Ajout');
  const out = writeWithSources(editor, sources);
  assert.equal(out, messy.replace('Fin.\n', 'Fin. Ajout'));
});

test('a moved or deleted block keeps a valid separator', () => {
  const { editor, sources } = open('Un\n\nDeux\n\nTrois\n');
  const first = editor.state.doc.child(0);
  editor.view.dispatch(editor.state.tr.delete(0, first.nodeSize).insert(editor.state.doc.content.size - first.nodeSize, first));
  assert.equal(writeWithSources(editor, sources), 'Deux\n\nTrois\n\nUn');
  const fresh = open('Un\n\nDeux\n\nTrois');
  fresh.editor.view.dispatch(fresh.editor.state.tr.delete(fresh.editor.state.doc.child(0).nodeSize, fresh.editor.state.doc.child(0).nodeSize + fresh.editor.state.doc.child(1).nodeSize));
  assert.equal(writeWithSources(fresh.editor, fresh.sources), 'Un\n\nTrois');
});

test('a list mixing bullets and tasks (two blocks from one text) keeps its bytes, and loses nothing when edited', () => {
  const page = '* puce\n- [ ] tâche\n\nAutre paragraphe\n';
  const { editor, sources } = open(page);
  assert.equal(writeWithSources(editor, sources), page);
  // An edit elsewhere leaves the list as written.
  let other = -1; editor.state.doc.forEach((node, offset) => { if (node.textContent === 'Autre paragraphe') other = offset; });
  editor.commands.insertContentAt(other + 1 + 'Autre paragraphe'.length, ' modifié');
  assert.equal(writeWithSources(editor, sources), page.replace('Autre paragraphe\n', 'Autre paragraphe modifié'));
  // An edit inside the list writes both of its blocks again, nothing dropped.
  let task = -1; editor.state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent === 'tâche') task = pos + node.nodeSize - 1; });
  editor.commands.insertContentAt(task, ' faite');
  const out = writeWithSources(editor, sources);
  assert.match(out, /puce/); assert.match(out, /- \[ \] tâche faite/); assert.match(out, /Autre paragraphe modifié/);
});
