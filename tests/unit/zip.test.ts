import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readZip, withoutNotionId } from '../../engine/pages/zip';

/** A minimal ZIP writer for the test: one stored and one deflated entry, plus a folder entry. */
function zip(entries: { path: string; data: Buffer; deflate: boolean }[]) {
  const locals: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, 'utf8'), body = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(entry.deflate ? 8 : 0, 8); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(entry.data.length, 22); local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(0x0800, 8); head.writeUInt16LE(entry.deflate ? 8 : 0, 10); head.writeUInt32LE(body.length, 20); head.writeUInt32LE(entry.data.length, 24); head.writeUInt16LE(name.length, 28); head.writeUInt32LE(offset, 42);
    locals.push(local, name, body); central.push(head, name); offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...locals, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

test('readZip reads stored and deflated entries with UTF-8 names, skipping folders', async () => {
  const text = 'Été '.repeat(200);
  const files = await readZip(zip([{ path: 'Export/', data: Buffer.alloc(0), deflate: false }, { path: 'Export/Page é 0123456789abcdef0123456789abcdef.md', data: Buffer.from('# Page'), deflate: false }, { path: 'Export/long.txt', data: Buffer.from(text), deflate: true }]));
  assert.deepEqual(files.map(f => f.path), ['Export/Page é 0123456789abcdef0123456789abcdef.md', 'Export/long.txt']);
  assert.equal(new TextDecoder().decode(files[1].bytes), text);
  await assert.rejects(readZip(new ArrayBuffer(10)), /archive ZIP/);
});

test('withoutNotionId drops the id Notion appends to names', () => {
  assert.equal(withoutNotionId('Projets 0123456789abcdef0123456789abcdef.md'), 'Projets.md');
  assert.equal(withoutNotionId('Projets 0123456789abcdef0123456789abcdef'), 'Projets');
  assert.equal(withoutNotionId('Notes.md'), 'Notes.md');
});

test('writeZip archives that readZip reads back, names and bytes intact', async () => {
  const { writeZip } = await import('../../engine/pages/zip');
  const files = [{ path: 'Carnet/Été.md', bytes: new TextEncoder().encode('# Été') }, { path: 'attachments/a.png', bytes: new Uint8Array([0, 255, 7]) }];
  const archive = writeZip(files);
  const back = await readZip(archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.length) as ArrayBuffer);
  assert.deepEqual(back.map(f => [f.path, [...f.bytes]]), files.map(f => [f.path, [...f.bytes]]));
});

test('exportTree lays pages out as folders with relative links and collected attachments', async () => {
  const { exportTree } = await import('../../engine/pages/page-move');
  const pages = [
    { id: 'r.md', title: 'Projet', icon: '📁', parent: null, trashed: false, content: 'Voir [Tâche](./t.md), [Autre](./x.md), ![](attachments/abc-a.png).' },
    { id: 't.md', title: 'Tâche', icon: '', parent: 'r.md', trashed: false, content: 'Retour [Projet](./r.md) ![](attachments/abc-a.png)' },
    { id: 'u.md', title: 'Tâche', icon: '', parent: 'r.md', trashed: false, content: '' },
    { id: 'j.md', title: 'Jetée', icon: '', parent: 'r.md', trashed: true, content: '' },
    { id: 'x.md', title: 'Ailleurs', icon: '', parent: null, trashed: false, content: '' },
  ];
  const { files, attachments } = exportTree(pages, 'r.md');
  assert.deepEqual(files.map(f => f.path), ['Projet.md', 'Projet/Tâche.md', 'Projet/Tâche 2.md']);
  assert.match(files[0].text, /^---\ntitle: "Projet"\nicon: "📁"\n---\n\nVoir \[Tâche\]\(Projet\/T%C3%A2che\.md\), \[Autre\]\(\.\/x\.md\), !\[\]\(attachments\/abc-a\.png\)\.$/);
  assert.ok(files[1].text.endsWith('Retour [Projet](../Projet.md) ![](../attachments/abc-a.png)'));
  assert.deepEqual(attachments, ['attachments/abc-a.png']);
});

test('exportTree with several roots exports a workspace with distinct names and links across roots', async () => {
  const { exportTree } = await import('../../engine/pages/page-move');
  const pages = [
    { id: 'a.md', title: 'Notes', icon: '', parent: null, trashed: false, content: 'Voir [B](./b.md)' },
    { id: 'b.md', title: 'Notes', icon: '', parent: null, trashed: false, content: '' },
    { id: 'c.md', title: 'Sous', icon: '', parent: 'b.md', trashed: false, content: 'Retour [A](./a.md)' },
  ];
  const { files } = exportTree(pages, ['a.md', 'b.md']);
  assert.deepEqual(files.map(f => f.path), ['Notes.md', 'Notes 2.md', 'Notes 2/Sous.md']);
  assert.ok(files[0].text.endsWith('Voir [B](Notes%202.md)'));
  assert.ok(files[2].text.endsWith('Retour [A](../Notes.md)'));
});
