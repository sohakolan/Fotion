import { test, expect } from '@playwright/test';

for (const removed of [false, true]) {
  test(`recover a draft after its file was ${removed ? 'deleted' : 'edited'} outside Fotion`, async ({ page }) => {
    const draft = await (await page.request.post('/api/pages', { data: {
      title: 'Journal', content: 'Texte initial', icon: '📓', parent: null, favorite: false, cover: '', trashed: removed, values: { projet: 'Fotion' },
    } })).json();
    const path = `/api/pages/${draft.id}`;
    const change = removed ? await page.request.delete(path, { data: draft })
      : await page.request.put(path, { data: { ...draft, content: 'Sur disque' } });
    expect(change.ok()).toBeTruthy();
    await page.addInitScript(data => {
      if (sessionStorage.getItem('started')) return;
      sessionStorage.setItem('started', '1');
      localStorage.setItem('fotion-recovery-v1', JSON.stringify([null, data]));
    }, { ...draft, trashed: false, content: 'Dans le navigateur' });
    await page.goto('/#' + draft.id);
    await expect(page.locator('.prose')).toHaveText('Dans le navigateur');
    await page.getByRole('button', { name: 'Conserver les deux versions' }).click();
    await expect(page.locator('.page-title')).toHaveValue('Journal (brouillon)');
    await expect(page.locator('.save-status')).toHaveText('Enregistré');
    const copy = await page.request.get(`/api/pages/${new URL(page.url()).hash.slice(1)}/source`);
    expect(await copy.text()).toContain('projet: Fotion');
    const original = await page.request.get(path + '/source');
    if (removed) expect(original.status()).toBe(404);
    else expect(await original.text()).toContain('Sur disque');
    await page.reload();
    await expect(page.locator('.prose')).toHaveText('Dans le navigateur');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
}

test('editing another page keeps the in-flight draft until the server confirms the save', async ({ page }) => {
  const create = async (title: string) => (await page.request.post('/api/pages', { data: {
    title, content: 'Initial', icon: '', parent: null, favorite: false, cover: '', trashed: false,
  } })).json();
  const first = await create('Sauvegarde en cours'), second = await create('Autre page');
  await page.addInitScript(draft => localStorage.setItem('fotion-recovery-v1', JSON.stringify([draft])), { ...first, content: 'Récupéré' });
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/pages/' + first.id, async route => { await paused; await route.continue(); });
  await page.goto('/#' + second.id);
  await expect(page.locator('.save-status')).toHaveText('Enregistrement…');
  await page.locator('.page-title').fill('Nouveau titre');
  const drafts = () => page.evaluate(() => JSON.parse(localStorage.getItem('fotion-recovery-v1')!));
  try {
    expect(await drafts()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, content: 'Récupéré' }),
      expect.objectContaining({ id: second.id, title: 'Nouveau titre' }),
    ]));
  } finally { release(); }
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(await drafts()).toEqual([]);
  expect(await (await page.request.get('/api/pages/' + first.id + '/source')).text()).toContain('Récupéré');
});

test('a draft and a file changed meanwhile are compared, merged difference by difference, and the file is kept in the history', async ({ page }) => {
  const draft = await (await page.request.post('/api/pages', { data: { title: 'Réunion', content: 'Intro\n\nPoint un\n\nMilieu\n\nPoint deux\n\nFin', icon: '📓', parent: null, favorite: false, cover: '', trashed: false, values: { lieu: 'Paris' } } })).json();
  const path = `/api/pages/${draft.id}`;
  await page.request.put(path, { data: { ...draft, title: 'Réunion du fichier', content: 'Intro\n\nPoint un du fichier\n\nMilieu\n\nPoint deux du fichier\n\nFin', values: { lieu: 'Lyon' } } });
  await page.addInitScript(data => {
    if (sessionStorage.getItem('started')) return;
    sessionStorage.setItem('started', '1');
    localStorage.setItem('fotion-recovery-v1', JSON.stringify([data]));
  }, { ...draft, content: 'Intro\n\nPoint un d’ici\n\nMilieu\n\nPoint deux d’ici\n\nFin' });
  await page.goto('/#' + draft.id);
  await page.getByRole('button', { name: 'Comparer' }).click();
  const dialog = page.getByRole('dialog'), part = (n: number) => dialog.getByRole('group', { name: `Différence ${n} :` });
  await expect(dialog.getByRole('group')).toHaveCount(4);
  await expect(part(3)).toContainText('Point un d’ici'); await expect(part(3)).toContainText('Point un du fichier');
  await expect(part(2)).toContainText('propriétés');
  await part(2).getByRole('button', { name: 'Celle du fichier' }).click();
  await part(3).getByRole('button', { name: 'Les deux' }).click();
  await part(4).getByRole('button', { name: 'Celle du fichier' }).click();
  await page.screenshot({ path: test.info().outputPath('conflict.png') });
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.prose')).toContainText('Point un du fichier');
  const saved = (await (await page.request.get('/api/pages')).json() as { id: string; title: string; content: string; values: unknown }[]).find(p => p.id === draft.id)!;
  expect([saved.title, saved.content, saved.values]).toEqual(['Réunion', 'Intro\n\nPoint un d’ici\nPoint un du fichier\n\nMilieu\n\nPoint deux du fichier\n\nFin', { lieu: 'Lyon' }]);
  const history = await (await page.request.get(`${path}/history`)).json() as { version: string }[];
  const kept = await Promise.all(history.map(async ({ version }) => (await (await page.request.get(`${path}/history/${version}`)).json()).page.title));
  expect(kept).toContain('Réunion du fichier');
});
