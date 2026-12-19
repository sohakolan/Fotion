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
