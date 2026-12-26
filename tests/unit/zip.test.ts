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

test('random page trees export with unique, safe paths whose relative links lead to the linked pages (FM-022)', async () => {
  const { exportTree } = await import('../../engine/pages/page-move');
  const { resolveImportLink, pageHref } = await import('../../engine/pages/page-links');
  let state = 5;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const titles = ['Notes', 'Notes', '', 'a/b', '..', '.', 'C:\\x', 'Été 日本 🙂', 'Projet "Q1"', 'x?y*z', ' espaces ', 'Notes 2', '#1 100%'];
  const failures: string[] = [];
  for (let round = 0; round < 150; round++) {
    const pages: { id: string; title: string; icon: string; parent: string | null; trashed: boolean; content: string }[] = [];
    const count = 2 + Math.floor(next() * 10);
    for (let i = 0; i < count; i++) pages.push({ id: `p${round}-${i}.md`, title: pick(titles), icon: '', parent: i && next() < 0.7 ? pages[Math.floor(next() * i)].id : null, trashed: false, content: '' });
    for (const page of pages) page.content = Array.from({ length: 1 + Math.floor(next() * 3) }, () => { const target = pick(pages); return `[lien](${pageHref(target.id)})`; }).join(' ');
    const roots = pages.filter(page => !page.parent).map(page => page.id);
    const { files } = exportTree(pages, roots);
    const paths = files.map(file => file.path);
    if (new Set(paths).size !== paths.length) { failures.push(`${round}: chemins en double ${JSON.stringify(paths)}`); continue; }
    if (paths.some(path => path.split('/').some(part => part === '..' || part === '.' || part === '') || path.startsWith('/'))) { failures.push(`${round}: chemin dangereux ${JSON.stringify(paths)}`); continue; }
    if (files.length !== pages.length) { failures.push(`${round}: ${files.length} fichiers pour ${pages.length} pages`); continue; }
    // Each written link, resolved from its file's folder, is the path of a page of the archive that was linked.
    for (const file of files) for (const [, link] of file.text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const resolved = resolveImportLink(file.path, link);
      if (!resolved || !paths.includes(resolved)) { failures.push(`${round}: lien ${link} depuis ${file.path} → ${resolved}`); break; }
    }
  }
  assert.deepEqual(failures.slice(0, 4), []);
});

test('a page titled « .. » or « . » cannot lead an exported path out of the archive (zip slip)', async () => {
  const { exportTree } = await import('../../engine/pages/page-move');
  const pages = [
    { id: 'a.md', title: '..', icon: '', parent: null, trashed: false, content: '' },
    { id: 'b.md', title: 'Dedans', icon: '', parent: 'a.md', trashed: false, content: '' },
    { id: 'c.md', title: '.', icon: '', parent: null, trashed: false, content: '' },
    { id: 'd.md', title: '.cache', icon: '', parent: null, trashed: false, content: '' },
  ];
  const paths = exportTree(pages, ['a.md', 'c.md', 'd.md']).files.map(file => file.path);
  assert.deepEqual(paths, ['Sans titre.md', 'Sans titre/Dedans.md', 'Sans titre 2.md', 'cache.md']);
});

test('readZip stops a decompression bomb: limits counted while decompressing, whatever the archive claims', async () => {
  // 50 MB of zeros deflate to a few dozen kilobytes.
  const bomb = zip([{ path: 'zeros.txt', data: Buffer.alloc(50 * 1024 * 1024), deflate: true }]);
  assert.ok(bomb.byteLength < 200_000);
  await assert.rejects(readZip(bomb, { maxBytes: 10 * 1024 * 1024 }), /trop grande une fois décompressée/);
  assert.equal((await readZip(bomb, { maxBytes: 60 * 1024 * 1024 }))[0].bytes.length, 50 * 1024 * 1024);
  const many = zip(Array.from({ length: 30 }, (_, i) => ({ path: `f${i}.txt`, data: Buffer.from('x'), deflate: false })));
  await assert.rejects(readZip(many, { maxFiles: 20 }), /plus de 20 fichiers/);
});

test('exportTree keeps databases, properties and settings, pages being named by their path in the archive', async () => {
  const { exportTree, mapPageRefs } = await import('../../engine/pages/page-move');
  const { parse } = await import('yaml');
  const base = { parent: null, trashed: false, icon: '', content: '' };
  const pages = [
    { ...base, id: 'c1.md', title: "Clients d'été", content: '::database-view{src=c1.md filter="projets contains p2.md"}\n\nLe fichier p2.md.\n\n```\n::database-view{src=c1.md}\n```', cover: 'attachments/abc-c.png', database: { properties: [{ id: 'projets', name: 'Projets', type: 'relation', target: 'p1.md' }, { id: 'note', name: 'Note', type: 'text' }], order: ['c2.md', 'absent.md'] } },
    { ...base, id: 'c2.md', title: 'Acme', parent: 'c1.md', values: { projets: ['p2.md', 'ailleurs.md'], note: 'p2.md', 'date vue': '2026-12-26' } },
    { ...base, id: 'p1.md', title: 'Projets', database: { properties: [], automations: [{ id: 'a', do: '::add-page{to=c1.md set="projets = p2.md"}' }] } },
    { ...base, id: 'p2.md', title: 'Site (v2)', parent: 'p1.md', template: true, content: '::link-to-page{page=c2.md}\n\n::video{src=attachments/abc-v.mp4}\n\nhttps://exemple.fr/attachments/non.png' },
  ];
  const { files, attachments } = exportTree(pages, ['c1.md', 'p1.md']);
  const read = (path: string) => { const [, head, content] = files.find(f => f.path === path)!.text.match(/^---\n([\s\S]*?)---\n\n([\s\S]*)$/)!; return { ...parse(head), content }; };
  const clients = read("Clients d'été.md"), acme = read("Clients d'été/Acme.md"), projects = read('Projets.md'), site = read('Projets/Site (v2).md');
  const clientsId = 'Clients%20d%27%C3%A9t%C3%A9.md', siteId = 'Projets/Site%20%28v2%29.md';
  assert.equal(clients.content, `::database-view{src=${clientsId} filter="projets contains ${siteId}"}\n\nLe fichier p2.md.\n\n\`\`\`\n::database-view{src=c1.md}\n\`\`\``);
  assert.deepEqual([clients.cover, clients.database.properties[0].target, clients.database.order], ['attachments/abc-c.png', 'Projets.md', ['Clients%20d%27%C3%A9t%C3%A9/Acme.md', 'absent.md']]);
  assert.deepEqual([acme.projets, acme.note, acme['date vue']], [[siteId, 'ailleurs.md'], 'p2.md', '2026-12-26']);
  assert.equal(projects.database.automations[0].do, `::add-page{to=${clientsId} set="projets = ${siteId}"}`);
  assert.equal(site.template, true);
  assert.deepEqual(attachments, ['attachments/abc-c.png', 'attachments/abc-v.mp4']);
  // Read back with the paths leading to pages, every reference is what it was.
  const ids = new Map([["Clients d'été.md", 'c1.md'], ["Clients d'été/Acme.md", 'c2.md'], ['Projets.md', 'p1.md'], ['Projets/Site (v2).md', 'p2.md']]);
  const back = mapPageRefs({ content: clients.content, database: clients.database }, undefined, id => ids.get(decodeURIComponent(id)));
  assert.deepEqual(back, { content: pages[0].content, database: pages[0].database });
  assert.deepEqual(mapPageRefs({ content: '', values: { projets: acme.projets, note: 'p2.md' } }, pages[0].database, id => ids.get(decodeURIComponent(id))).values, { projets: ['p2.md', 'ailleurs.md'], note: 'p2.md' });
});
