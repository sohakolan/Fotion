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
