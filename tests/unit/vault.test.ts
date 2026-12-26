import { vaultMiddleware } from '../../server/http/vault-middleware';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { createServer } from 'node:http';
import { Vault, VaultError, decode } from '../../server/storage/vault';
const blank = { title: 'Essai', icon: '📝', parent: null, favorite: false, cover: '', content: '# Bonjour\n\n- [ ] Une tâche\n', trashed: false };
function fixture(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), 'fotion-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return new Vault(root);
}
test('saves real Markdown, survives reopening and retains the previous file', t => {
  const vault = fixture(t);
  const page = vault.create(blank);
  const saved = vault.write(page.id, { ...page, content: '**Nouvelle idée**' }, page.version);
  const reopened = new Vault(vault.root).read(page.id);
  assert.equal(reopened.content, '**Nouvelle idée**');
  assert.equal(reopened.version, saved.version);
  const file = readFileSync(join(vault.root, page.id), 'utf8');
  assert.ok(file.includes('title: Essai'));
  assert.ok(!file.includes('version:'));
  const history = readdirSync(join(vault.root, '.history'));
  assert.equal(history.length, 1);
  assert.ok(readFileSync(join(vault.root, '.history', history[0]), 'utf8').includes('# Bonjour'));
});
test('rejects stale saves without overwriting an external edit', t => {
  const vault = fixture(t), page = vault.create(blank);
  const external = '# Écrit dans Obsidian\n';
  writeFileSync(join(vault.root, page.id), external);
  assert.throws(() => vault.write(page.id, page, page.version), (e: unknown) => e instanceof VaultError && e.status === 409);
  assert.equal(readFileSync(join(vault.root, page.id), 'utf8'), external);
});
test('keeps unknown frontmatter, import contents and recoverable trash', t => {
  const vault = fixture(t);
  const page = vault.import('Carnet.md', '---\ntags: [perso, idée]\naliases: [carnet]\n---\n\n## Pensées\n');
  assert.equal(page.title, 'Carnet');
  const trashed = vault.write(page.id, { ...page, trashed: true }, page.version);
  assert.equal(vault.read(page.id).trashed, true);
  assert.deepEqual(decode(readFileSync(join(vault.root, page.id), 'utf8')).meta.tags, ['perso', 'idée']);
  vault.write(page.id, { ...trashed, trashed: false }, trashed.version);
  assert.equal(vault.read(page.id).content, '## Pensées\n');
});
test('rejects paths, symlinks, invalid schemas and parent cycles', t => {
  const vault = fixture(t), parent = vault.create(blank), child = vault.create({ ...blank, parent: parent.id });
  for (const path of ['../outside.md', '/tmp/a.md', '.secret.md', 'a\\b.md']) assert.throws(() => vault.read(path), VaultError);
  symlinkSync(join(vault.root, parent.id), join(vault.root, 'link.md'));
  assert.throws(() => vault.read('link.md'), VaultError);
  assert.throws(() => vault.write(parent.id, { ...parent, parent: child.id }, parent.version), VaultError);
  assert.throws(() => vault.create({ ...blank, content: 42 }), VaultError);
  assert.throws(() => vault.import('a.md', '---\n- invalid\n---\n'), VaultError);
});
test('local API accepts edits and blocks cross-origin writes', async t => {
  const vault = fixture(t);
  const middleware = vaultMiddleware(vault);
  const server = createServer((req, res) => void middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address(); assert.ok(address && typeof address === 'object');
  const url = `http://127.0.0.1:${address.port}`;
  const created = await fetch(`${url}/api/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url }, body: JSON.stringify(blank) });
  assert.equal(created.status, 200);
  const list = await fetch(`${url}/api/pages`).then(r => r.json());
  assert.equal(list.length, 1);
  const rejected = await fetch(`${url}/api/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' }, body: JSON.stringify(blank) });
  assert.equal(rejected.status, 403);
  const invalid = await fetch(`${url}/api/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'null' });
  assert.equal(invalid.status, 400);
  const imported = await fetch(`${url}/api/import`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Note.md', raw: '# Un titre' }) });
  assert.equal(imported.status, 200);
  const page = list[0];
  const saved = await fetch(`${url}/api/pages/${page.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...page, content: 'Nouvelle version' }) }).then(r => r.json());
  const versions = await fetch(`${url}/api/pages/${page.id}/history`).then(r => r.json());
  assert.equal(versions[0].version, page.version);
  const preview = await fetch(`${url}/api/pages/${page.id}/history/${page.version}`).then(r => r.json());
  assert.equal(preview.page.content, blank.content);
  const forbidden = await fetch(`${url}/api/pages/${page.id}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' }, body: JSON.stringify({ snapshotVersion: page.version, version: saved.version }) });
  assert.equal(forbidden.status, 403);
  const restore = await fetch(`${url}/api/pages/${page.id}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ snapshotVersion: page.version, version: saved.version }) });
  assert.equal(restore.status, 200);
  assert.equal((await restore.json()).content, blank.content);
});


test('page order and per-page appearance survive reopening', t => {
  const vault = fixture(t), page = vault.create(blank);
  vault.write(page.id, { ...page, order: 2048, fullWidth: true, smallText: true, font: 'serif' }, page.version);
  const reloaded = new Vault(vault.root).read(page.id);
  assert.equal(reloaded.order, 2048);
  assert.equal(reloaded.fullWidth, true);
  assert.equal(reloaded.smallText, true);
  assert.equal(reloaded.font, 'serif');
  assert.throws(() => vault.write(page.id, { ...reloaded, order: NaN }, reloaded.version), VaultError);
  assert.throws(() => vault.write(page.id, { ...reloaded, font: 'invalid' }, reloaded.version), VaultError);
});


test('history previews and restores content while keeping current placement and recoverable replacement', t => {
  const vault = fixture(t), parent = vault.create({ ...blank, title: 'Parent' });
  const original = vault.import('Essai.md', '---\ntitle: Ancien\ntags: [conservé]\nfont: serif\n---\n\nContenu original');
  assert.deepEqual(vault.history(original.id), []);
  const current = vault.write(original.id, { ...original, title: 'Actuel', content: 'Travail récent', parent: parent.id, favorite: true, fullWidth: true, font: 'mono' }, original.version);
  const history = vault.history(original.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].version, original.version);
  assert.equal(vault.snapshot(original.id, original.version).page.content, 'Contenu original');
  const restored = vault.restore(original.id, original.version, current.version);
  assert.equal(restored.title, 'Ancien');
  assert.equal(restored.content, 'Contenu original');
  assert.equal(restored.font, 'serif');
  assert.equal(restored.fullWidth, false);
  assert.equal(restored.parent, parent.id);
  assert.equal(restored.favorite, true);
  assert.deepEqual(decode(readFileSync(join(vault.root, restored.id), 'utf8')).meta.tags, ['conservé']);
  assert.equal(vault.snapshot(original.id, current.version).page.content, 'Travail récent');
  const reverted = vault.restore(original.id, current.version, restored.version);
  assert.equal(reverted.content, 'Travail récent');
});

test('restoring a version refuses concurrent disk edits, foreign versions and unsafe paths', t => {
  const vault = fixture(t), original = vault.create(blank), other = vault.create({ ...blank, title: 'Autre' });
  const current = vault.write(original.id, { ...original, content: 'Nouveau' }, original.version);
  assert.throws(() => vault.snapshot(other.id, original.version), (e: unknown) => e instanceof VaultError && e.status === 404);
  assert.throws(() => vault.snapshot(original.id, '../outside'), VaultError);
  writeFileSync(join(vault.root, original.id), 'Modification externe');
  assert.throws(() => vault.restore(original.id, original.version, current.version), (e: unknown) => e instanceof VaultError && e.status === 409);
  assert.equal(readFileSync(join(vault.root, original.id), 'utf8'), 'Modification externe');
});

test('history rejects modified snapshots and symlinks without replacing the current page', t => {
  const vault = fixture(t), original = vault.create(blank);
  const originalRaw = readFileSync(join(vault.root, original.id), 'utf8');
  const current = vault.write(original.id, { ...original, content: 'Nouveau' }, original.version);
  const file = join(vault.root, '.history', readdirSync(join(vault.root, '.history'))[0]);
  writeFileSync(file, 'Contenu altéré');
  assert.throws(() => vault.snapshot(original.id, original.version), (e: unknown) => e instanceof VaultError && e.status === 422);
  assert.throws(() => vault.restore(original.id, original.version, current.version), VaultError);
  assert.equal(vault.read(original.id).version, current.version);
  writeFileSync(join(vault.root, original.id), originalRaw);
  assert.throws(() => vault.write(original.id, { ...original, content: 'Ne pas remplacer' }, original.version), (e: unknown) => e instanceof VaultError && e.status === 422);
  assert.equal(readFileSync(join(vault.root, original.id), 'utf8'), originalRaw);
  rmSync(file); symlinkSync(join(vault.root, original.id), file);
  assert.throws(() => vault.snapshot(original.id, original.version), VaultError);
  rmSync(join(vault.root, '.history'), { recursive: true });
  symlinkSync(vault.root, join(vault.root, '.history'));
  assert.throws(() => vault.history(original.id), VaultError);
});

test('permanent deletion only removes trashed, unchanged pages and keeps a history copy', t => {
  const vault = fixture(t);
  const page = vault.create(blank);
  assert.throws(() => vault.remove(page.id, page.version), (e: VaultError) => e.status === 400);
  const trashed = vault.write(page.id, { ...page, trashed: true }, page.version);
  assert.throws(() => vault.remove(page.id, page.version), (e: VaultError) => e.status === 409);
  assert.throws(() => vault.remove('../outside.md', trashed.version));
  vault.remove(page.id, trashed.version);
  assert.equal(vault.list().some(p => p.id === page.id), false);
  const copies = readdirSync(join(vault.root, '.history')).map(name => readFileSync(join(vault.root, '.history', name), 'utf8'));
  assert.ok(copies.some(text => text.includes('trashed: true')), 'The deleted file is recoverable from the history folder');
});

test('imported files are stored once under attachments/ and only media are served inline', async t => {
  const vault = fixture(t);
  const middleware = vaultMiddleware(vault);
  const server = createServer((req, res) => void middleware(req, res, () => { res.statusCode = 404; res.end(); })); await new Promise<void>(done => server.listen(0, '127.0.0.1', done)); t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const upload = (name: string, body: string) => fetch(`${base}/api/attachments`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) }, body });
  const first = await (await upload('../photo.png', 'PNG')).json();
  assert.match(first.path, /^attachments\/[a-f0-9]{12}-photo\.png$/);
  assert.equal((await (await upload('photo.png', 'PNG')).json()).path, first.path, 'The same content is stored once');
  const image = await fetch(`${base}/api/${first.path}`);
  assert.equal(image.headers.get('content-type'), 'image/png'); assert.equal(image.headers.get('content-disposition'), null);
  const page = await (await upload('page.html', '<script>alert(1)</script>')).json();
  const html = await fetch(`${base}/api/${page.path}`);
  assert.equal(html.headers.get('content-type'), 'application/octet-stream');
  assert.match(html.headers.get('content-disposition') || '', /^attachment/);
  assert.match(html.headers.get('content-security-policy') || '', /sandbox/);
  assert.equal((await fetch(`${base}/api/attachments/..%2Fsecret.md`)).status, 400);
  assert.equal((await fetch(`${base}/api/attachments`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Origin: 'http://evil.example' }, body: 'x' })).status, 403);
});

test('link previews refuse local and private addresses', async () => {
  const { linkPreview } = await import('../../server/http/link-preview');
  for (const url of ['file:///etc/passwd', 'http://localhost:5175', 'http://127.0.0.1/', 'http://192.168.1.10/', 'http://[::1]/', 'http://printer.local/', 'pas une url',
    // A trailing dot, carrier-grade NAT, IPv4 inside IPv6, unspecified, numeric forms of 127.0.0.1.
    'http://localhost.:5175/', 'http://100.64.0.1/', 'http://[::ffff:127.0.0.1]/', 'http://0.0.0.0/', 'http://2130706433/', 'http://0x7f.1/'])
    await assert.rejects(linkPreview(url), (e: VaultError) => e.status === 400, url);
});

test('a link preview checks every redirect before following it: a public page cannot send it to a private one', async () => {
  const { linkPreview, transport } = await import('../../server/http/link-preview');
  const real = transport.get, requested: string[] = [];
  transport.get = async (url: URL) => { requested.push(url.href); return { status: 302, headers: { location: 'http://127.0.0.1:5175/api/pages' }, text: '' }; };
  try {
    await assert.rejects(linkPreview('http://93.184.216.34/'), (e: VaultError) => e.status === 400);
    assert.deepEqual(requested, ['http://93.184.216.34/']);
  } finally { transport.get = real; }
});

test('a name that resolves to a private address is refused at connection time (DNS rebinding included)', async () => {
  const { linkPreview, publicLookup } = await import('../../server/http/link-preview');
  await assert.rejects(linkPreview('http://localhost.:5175/'), (e: VaultError) => e.status === 400);
  // The connection's own resolution: a name the system resolves to 127.0.0.1 is refused there, whatever an earlier
  // lookup answered — what a rebinding name relies on.
  const refused = await new Promise<string | undefined>(resolve => publicLookup('localhost', {}, error => resolve((error as { code?: string } | null)?.code)));
  assert.equal(refused, 'EPRIVATE');
});
test('database rows store values as YAML keys, empty cells remove them and foreign keys keep saving', t => {
  const vault = fixture(t);
  const base = vault.create({ ...blank, title: 'Projets', content: '::database-view', database: { properties: [{ id: 'due', name: 'Échéance', type: 'date' }] } });
  assert.deepEqual(vault.read(base.id).database, { properties: [{ id: 'due', name: 'Échéance', type: 'date' }] });
  const row = vault.create({ ...blank, title: 'Lancement', parent: base.id });
  const filled = vault.write(row.id, { ...row, values: { due: '2026-11-20', tags: ['a', 'b'] } }, row.version);
  const meta = decode(readFileSync(join(vault.root, row.id), 'utf8')).meta;
  assert.equal(meta.due, '2026-11-20');
  assert.deepEqual(filled.values, { due: '2026-11-20', tags: ['a', 'b'] });
  const emptied = vault.write(row.id, { ...filled, values: { tags: ['a', 'b'] } }, filled.version);
  assert.equal(decode(readFileSync(join(vault.root, row.id), 'utf8')).meta.due, undefined);
  assert.throws(() => vault.write(row.id, { ...emptied, values: { title: 'x' } }, emptied.version), VaultError);
  assert.throws(() => vault.write(row.id, { ...emptied, values: { 'mauvaise clé': 1 } }, emptied.version), VaultError);
  assert.throws(() => vault.write(row.id, { ...emptied, values: { deep: { a: { b: 1 } } } }, emptied.version), VaultError);
  assert.throws(() => vault.write(base.id, { ...vault.read(base.id), database: { properties: [{ id: 'parent', type: 'text' }] } }, vault.read(base.id).version), VaultError);
  // A key Fotion would refuse to create, written by another tool, does not block later edits.
  const foreign = vault.import('Obsidian.md', '---\nMon tag: [x]\nnested: { a: { b: 1 } }\n---\n\nTexte\n');
  const edited = vault.write(foreign.id, { ...foreign, content: 'Texte modifié' }, foreign.version);
  assert.deepEqual(decode(readFileSync(join(vault.root, edited.id), 'utf8')).meta.nested, { a: { b: 1 } });
  // Without `values`, an older client keeps every key as it was.
  const { values: _ignored, ...older } = vault.read(row.id);
  vault.write(row.id, older, older.version);
  assert.deepEqual(decode(readFileSync(join(vault.root, row.id), 'utf8')).meta.tags, ['a', 'b']);
});

test('a database template is written as template: true, kept across saves, and removable', t => {
  const vault = fixture(t);
  const template = vault.create({ ...blank, template: true });
  assert.equal(template.template, true);
  assert.match(readFileSync(join(vault.root, template.id), 'utf8'), /^template: true$/m);
  const kept = vault.write(template.id, { ...blank, content: 'Plan' }, template.version);
  assert.equal(kept.template, true, 'a save that does not mention it keeps it');
  const plain = vault.write(template.id, { ...blank, template: false }, kept.version);
  assert.equal(plain.template, undefined);
  assert.doesNotMatch(readFileSync(join(vault.root, template.id), 'utf8'), /template/);
  assert.throws(() => vault.create({ ...blank, template: 'oui' }), VaultError);
});

test('a page cover may be an imported image or an http(s) address, nothing else', t => {
  const vault = fixture(t);
  assert.equal(vault.create({ ...blank, cover: 'attachments/abc-photo.jpg' }).cover, 'attachments/abc-photo.jpg');
  assert.equal(vault.create({ ...blank, cover: 'https://exemple.fr/a.png' }).cover, 'https://exemple.fr/a.png');
  assert.throws(() => vault.create({ ...blank, cover: 'javascript:alert(1)' }), VaultError);
  assert.throws(() => vault.create({ ...blank, cover: '../hors.png' }), VaultError);
});

test('Unicode names (composed or not), # and % in names, a symlinked vault folder and a very large page', async t => {
  const vault = fixture(t);
  // Files written by another app: accents, emoji, CJK, both Unicode forms macOS may give, and URL-like signs.
  const names = ['Été — 日本 🌸.md', 'Café décomposé.md', 'Notes #1 100%.md', 'Question ?.md'];
  for (const name of names) writeFileSync(join(vault.root, name), `---\ntitle: ${JSON.stringify(name.slice(0, -3))}\n---\n\nTexte ${name}\n`);
  const listed = vault.list();
  for (const name of names) {
    const page = listed.find(p => p.content.trim() === `Texte ${name}`);
    assert.ok(page, `listed: ${name}`);
    const saved = vault.write(page.id, { ...page, content: `Modifié ${name}` }, page.version);
    assert.equal(vault.read(saved.id).content.trim(), `Modifié ${name}`);
  }
  // Through the local API, ids with # % ? travel encoded.
  const server = createServer((req, res) => void vaultMiddleware(vault)(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const port = (server.address() as { port: number }).port;
  for (const name of ['Notes #1 100%.md', 'Question ?.md']) {
    const page = vault.list().find(p => p.content.includes(name))!;
    const response = await fetch(`http://127.0.0.1:${port}/api/pages/${encodeURIComponent(page.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...page, content: 'Par l’API' }) });
    assert.equal(response.status, 200, name);
    assert.equal(vault.read(page.id).content.trim(), 'Par l’API');
  }
  // The vault folder itself reached through a symbolic link.
  const real = mkdtempSync(join(tmpdir(), 'fotion-real-')), link = `${real}-lien`;
  t.after(() => { rmSync(link, { force: true }); rmSync(real, { recursive: true, force: true }); });
  symlinkSync(real, link);
  const linked = new Vault(link), created = linked.create(blank);
  assert.equal(new Vault(real).read(created.id).title, 'Essai');
  // A very large page (1.9 million characters) is written and read back whole; past the cap, the error says why.
  const big = 'Ligne de texte assez longue pour peser.\n'.repeat(48_000);
  const large = vault.create({ ...blank, content: big });
  assert.equal(vault.read(large.id).content.length, big.length);
  assert.throws(() => vault.create({ ...blank, content: big + big }), (error: VaultError) => error.status === 413 && /trop volumineuse/.test(error.message));
});

test('a vault folder that cannot be written, or that is gone, is explained, not « impossible to save »', async t => {
  const vault = fixture(t), page = vault.create(blank);
  const server = createServer((req, res) => void vaultMiddleware(vault)(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const port = (server.address() as { port: number }).port;
  const create = () => fetch(`http://127.0.0.1:${port}/api/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(blank) });
  const { chmodSync } = await import('node:fs');
  chmodSync(vault.root, 0o555);
  t.after(() => { try { chmodSync(vault.root, 0o755); } catch { /* already removed below */ } });
  let response = await create();
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /pas le droit d’écrire/);
  // Reading still works from a read-only folder.
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/api/pages`)).json()).length, 1);
  chmodSync(vault.root, 0o755);
  rmSync(vault.root, { recursive: true, force: true });
  response = await fetch(`http://127.0.0.1:${port}/api/pages/${encodeURIComponent(page.id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...page, content: 'x' }) });
  assert.match((await response.json()).error, /introuvable/);
});

test('a page written by a Windows editor (BOM, CRLF, tabs) keeps its front matter and is saved back canonically', t => {
  const vault = fixture(t);
  writeFileSync(join(vault.root, 'win.md'), '﻿---\r\ntitle: "Windows"\r\nicon: "🪟"\r\n---\r\n\r\n# Titre\r\n\r\nLigne\tavec tab  \r\n- un\r\n- deux\r\n');
  const page = vault.read('win.md');
  assert.equal(page.title, 'Windows');
  assert.equal(page.icon, '🪟');
  assert.equal(page.content, '# Titre\n\nLigne\tavec tab  \n- un\n- deux\n');
  vault.write('win.md', { ...page, content: `${page.content}\nAjout` }, page.version);
  const written = readFileSync(join(vault.root, 'win.md'), 'utf8');
  assert.equal(written.match(/^---$/gm)?.length, 2, 'a single front matter');
  assert.doesNotMatch(written, /\r|﻿/);
  assert.match(written, /title: Windows/);
  assert.match(written, /Ligne\tavec tab {2}\n- un/);
});

test('fotionmark:check lists each page problem with its file, line and a French message', async t => {
  const { checkVault } = await import('../../server/storage/fotionmark-check');
  const vault = fixture(t);
  writeFileSync(join(vault.root, 'a-valide.md'), '---\ntitle: Valide\n---\n\n::video{src="https://www.youtube.com/watch?v=x"}\n\n:::columns\n:::column\nA\n:::\n:::column\nB\n:::\n:::\n');
  writeFileSync(join(vault.root, 'b-attribut.md'), '---\ntitle: Attribut\n---\n\nTexte\n\n::embed{height=9999 url=https://example.com}\n');
  writeFileSync(join(vault.root, 'c-place.md'), '---\ntitle: Place\n---\n\n:::column\nSeule\n:::\n');
  writeFileSync(join(vault.root, 'd-ouvert.md'), '---\ntitle: Ouvert\n---\n\nAvant\n\n:::indent\nJamais fermé\n');
  writeFileSync(join(vault.root, 'e-yaml.md'), '---\n- pas un objet\n---\n\nTexte\n');
  writeFileSync(join(vault.root, 'f-nom: deux-points.md'), 'Texte\n');
  writeFileSync(join(vault.root, 'g-double.md'), '---\ntitle: Double\n---\n\n::breadcrumb{id=x}\n\n::breadcrumb{id=x}\n\n:::indent\nTexte\n\n::breadcrumb{id=x}\n:::\n');
  const findings = checkVault(vault.root);
  assert.deepEqual(findings.map(f => [f.file, f.line, f.severity]), [
    ['b-attribut.md', 7, 'error'],
    ['c-place.md', 5, 'error'],
    ['d-ouvert.md', 7, 'error'],
    ['e-yaml.md', 1, 'error'],
    ['f-nom: deux-points.md', 1, 'error'],
    ['g-double.md', 7, 'warning'],
    // Nested: the line of the block itself, not of the container holding it.
    ['g-double.md', 12, 'warning'],
  ]);
  assert.match(findings[2].message, /« indent » non fermé/);
  assert.match(findings[3].message, /YAML/);
});

test('titles, icons and property values with YAML pitfalls are saved and read back exactly (FM-022)', t => {
  const vault = fixture(t);
  let state = 7;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  const tricky = ['null', 'true', 'oui', 'no', 'yes', '~', '007', '1e3', '0x1F', '2026-11-03', '12:30', 'a: b', '- tiret', '# dièse', '"guillemets"', "'apostrophes'", '[liste]', '{objet}', '&ancre', '*alias', '!tag', '|', '>', '%', '@', '`', ' espace devant', 'espace après ', 'deux\nlignes', 'tab\there', '日本', '🙂', '', '---', '...'];
  const failures: string[] = [];
  for (let i = 0; i < 200; i++) {
    const values: Record<string, unknown> = {};
    for (let k = 0; k < 1 + Math.floor(next() * 4); k++) values[pick(['texte', 'etiquettes', 'nombre', 'date'])] = pick([pick(tricky), [pick(tricky), pick(tricky)].filter(Boolean), Math.round(next() * 1000) / 10]);
    const page = { ...blank, title: pick(tricky).replace(/\n/g, ' ') || 'Sans', icon: pick(['📝', '#', '*', '🙂']), content: `Texte ${i}`, values };
    try {
      const created = vault.create(page), read = vault.read(created.id);
      // The vault keeps what it is given, an empty text included (the editor removes emptied cells itself).
      const want = Object.fromEntries(Object.entries(values).filter(([, value]) => !(Array.isArray(value) && !value.length)));
      if (read.title !== page.title || read.icon !== page.icon || JSON.stringify(read.values ?? {}) !== JSON.stringify(want)) failures.push(`${i}: ${JSON.stringify({ title: page.title, values: want })} → ${JSON.stringify({ title: read.title, values: read.values })}`);
    } catch (error) { failures.push(`${i}: ${(error as Error).message} ${JSON.stringify(values)}`); }
  }
  assert.deepEqual(failures.slice(0, 4), []);
});

test('any page id is refused or resolved inside the vault, never outside (FM-022, path safety)', t => {
  const vault = fixture(t);
  let state = 3;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  const parts = ['..', '.', '/', '\\', '%2e%2e', '%2f', 'C:', ':', '\x00', '\n', 'a', 'é', '日本', '~', '$HOME', '..md', ' ', '.md', 'x.md'];
  for (let i = 0; i < 2000; i++) {
    const id = Array.from({ length: 1 + Math.floor(next() * 5) }, () => parts[Math.floor(next() * parts.length)]).join('');
    let path: string | undefined;
    try { path = vault.path(id); } catch (error) { assert.ok(error instanceof VaultError, `${JSON.stringify(id)} : ${(error as Error).message}`); continue; }
    assert.ok(resolve(path).startsWith(resolve(vault.root) + sep), `${JSON.stringify(id)} → ${path}`);
    assert.ok(!/[:/\\]/.test(id) && !id.startsWith('.'), JSON.stringify(id));
  }
  assert.throws(() => vault.path('C:evil.md'), VaultError);
  assert.throws(() => vault.path('a.md:flux.md'), VaultError);
});

test('one unreadable file (bad front matter, refused name) is left out; the vault still opens with the other pages', t => {
  const vault = fixture(t), page = vault.create(blank);
  writeFileSync(join(vault.root, 'abime.md'), '---\n- pas un objet\n---\n\nTexte\n');
  writeFileSync(join(vault.root, 'Réunion: lundi.md'), '---\ntitle: Réunion\n---\n\nTexte\n');
  const warn = console.warn; const warned: string[] = []; console.warn = (message: string) => { warned.push(message); };
  try { assert.deepEqual(vault.list().map(p => p.id), [page.id]); } finally { console.warn = warn; }
  assert.equal(warned.length, 2);
});

test('the preview transport reads a real HTTP answer: status, headers, body cut at 1 MB, redirects left to the caller', async () => {
  const { transport, linkPreview } = await import('../../server/http/link-preview');
  const big = 'x'.repeat(1_500_000);
  const server = createServer((req, res) => {
    if (req.url === '/redirige') { res.writeHead(301, { location: '/page' }); res.end(); return; }
    if (req.url === '/gros') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(big); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<html><head><title>Titre &amp; cie</title><meta property="og:description" content="Une description"><meta property="og:image" content="/image.png"></head></html>');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    const page = await transport.get(new URL(`${base}/page`));
    assert.equal(page.status, 200); assert.match(String(page.headers['content-type']), /text\/html/); assert.match(page.text, /Titre &amp; cie/);
    const moved = await transport.get(new URL(`${base}/redirige`));
    assert.equal(moved.status, 301); assert.equal(moved.headers.location, '/page');
    assert.ok((await transport.get(new URL(`${base}/gros`))).text.length <= 1_000_000);
    // What the preview takes from a page, the request itself served by the local page (the address check is the
    // caller's, tested above): title decoded, description, image made absolute.
    const real = transport.get;
    transport.get = (url: URL) => real(new URL(url.pathname, base));
    try {
      assert.deepEqual(await linkPreview('http://93.184.216.34/page'), { url: 'http://93.184.216.34/page', title: 'Titre & cie', description: 'Une description', image: 'http://93.184.216.34/image.png' });
    } finally { transport.get = real; }
  } finally { server.close(); }
});

test('the API accepts a page as long as the vault does, in any script, and refuses a longer one with a clear message', async t => {
  const vault = fixture(t);
  const server = createServer((req, res) => void vaultMiddleware(vault)(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const port = (server.address() as { port: number }).port;
  const post = (content: string) => fetch(`http://127.0.0.1:${port}/api/pages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...blank, content }) });
  // A million Japanese characters is 3 MB of UTF-8: it was refused at 2.1 MB.
  assert.equal((await post('日本'.repeat(500_000))).status, 200);
  const tooLong = await post('x'.repeat(2_100_000));
  assert.equal(tooLong.status, 413);
  assert.match((await tooLong.json()).error, /2 millions de caractères/);
});

test('a Markdown file is imported up to 2 million characters, whatever its script', t => {
  const vault = fixture(t);
  const japanese = '日本'.repeat(500_000);
  assert.equal(vault.import('japonais.md', japanese).content.length, japanese.length);
  assert.throws(() => vault.import('trop.md', 'x'.repeat(2_200_000)), /2 millions de caractères/);
  // Just over the limit once the front matter is set aside: refused, as a save would be.
  assert.throws(() => vault.import('juste.md', `---\ntitle: Juste\n---\n\n${'x'.repeat(2_050_000)}`), (error: VaultError) => error.status === 413);
  const fits = vault.import('tient.md', `---\ntitle: Tient\n---\n\n${'x'.repeat(1_999_000)}`);
  assert.equal(vault.write(fits.id, { ...fits, content: fits.content }, fits.version).content.length, fits.content.length);
});

test('a page source is its file exactly as stored, front matter included, through the API too', async t => {
  const vault = fixture(t);
  const page = vault.create({ ...blank, title: 'Avec couverture', cover: 'attachments/a.png', content: 'Texte' });
  const raw = vault.source(page.id);
  assert.match(raw, /cover: attachments\/a\.png/); assert.match(raw, /\n\nTexte\n?$/);
  assert.throws(() => vault.source('absente.md'), (e: VaultError) => e.status === 404);
  const server = createServer((req, res) => void vaultMiddleware(vault)(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/api/pages/${encodeURIComponent(page.id)}/source`);
  assert.equal(await response.text(), raw);
});

test('the creation date is written once; older files stay without one', t => {
  const vault = fixture(t);
  const page = vault.create(blank);
  assert.ok(Math.abs(Date.parse(page.created!) - Date.now()) < 60_000);
  // Neither a save nor a value sent by the interface changes it; a copy is born now.
  const saved = vault.write(page.id, { ...page, title: 'Renommée', created: '2001-01-01T00:00:00Z' }, page.version);
  assert.equal(saved.created, page.created);
  assert.equal(saved.values!.created, undefined);
  assert.notEqual(vault.create({ ...page, created: '2001-01-01T00:00:00Z' }).created, '2001-01-01T00:00:00Z');
  writeFileSync(join(vault.root, 'ancienne.md'), '---\ntitle: Ancienne\n---\n\nTexte');
  const old = vault.read('ancienne.md');
  assert.equal(old.created, undefined);
  assert.equal(vault.write(old.id, { ...old, content: 'Autre' }, old.version).created, undefined);
  assert.equal(vault.import('note.md', '---\ncreated: 2024-05-01T10:00:00Z\n---\n\nTexte').created, '2024-05-01T10:00:00Z');
});

test('the cover position is kept, not written at its default, and checked', t => {
  const vault = fixture(t);
  const page = vault.create({ ...blank, cover: 'attachments/a.png' });
  assert.equal(page.coverPosition, 50);
  assert.doesNotMatch(vault.source(page.id), /coverPosition/);
  const moved = vault.write(page.id, { ...page, coverPosition: 20 }, page.version);
  assert.equal(new Vault(vault.root).read(page.id).coverPosition, 20);
  assert.throws(() => vault.write(page.id, { ...moved, coverPosition: 140 }, moved.version), /Position de couverture/);
  assert.doesNotMatch(vault.source(vault.write(page.id, { ...moved, coverPosition: 50 }, moved.version).id), /coverPosition/);
});
