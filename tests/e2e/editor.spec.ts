import { test, expect, type Page } from '@playwright/test';

// Ctrl+Right skips to the next word (sometimes the next block) on Linux and Windows.
const lineEnd = process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End';

async function createDocument(page: Page, content: string, title = 'Recette navigateur') {
  const response = await page.request.post('/api/pages', { data: { title, icon: '📝', parent: null, favorite: false, cover: '', content, trashed: false } });
  expect(response.ok()).toBeTruthy();
  const created = await response.json();
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), created.id);
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(title);
  return created;
}

test('real pointer block dragging, undo and persistence', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await createDocument(page, 'Premier\n\nDeuxième\n\nTroisième');
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await editor.click();
  await page.locator('.prose > p').first().hover();
  const grip = page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true });
  await expect(grip).toBeVisible();
  const source = (await grip.boundingBox())!;
  const target = (await page.locator('.prose > p').nth(2).boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 50, target.y + target.height - 2, { steps: 12 });
  await expect(page.locator('.block-drop-line')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.prose > p')).toHaveText(['Deuxième', 'Troisième', 'Premier']);
  await editor.focus(); await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > p')).toHaveText(['Premier', 'Deuxième', 'Troisième']);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.prose > p')).toHaveText(['Deuxième', 'Troisième', 'Premier']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.locator('.prose > p')).toHaveText(['Deuxième', 'Troisième', 'Premier']);
  expect(errors).toEqual([]);
});

test('formatting palette is reachable and remains inside the viewport', async ({ page }, info) => {
  await createDocument(page, 'Une sélection à mettre en forme');
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await editor.click(); await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Couleur du texte et du fond' }).click();
  await expect(page.getByRole('menu', { name: 'Couleurs', exact: true })).toBeVisible();
  const palette = (await page.getByRole('menu', { name: 'Couleurs', exact: true }).boundingBox())!;
  expect(palette.x).toBeGreaterThanOrEqual(0); expect(palette.y).toBeGreaterThanOrEqual(0);
  expect(palette.x + palette.width).toBeLessThanOrEqual(1440); expect(palette.y + palette.height).toBeLessThanOrEqual(960);
  await page.getByRole('menuitemradio', { name: 'Bleu', exact: true }).click();
  await expect(page.locator('.prose [data-fotion-color="blue"]')).toHaveText('Une sélection à mettre en forme');
  await page.screenshot({ path: info.outputPath('desktop-formatting.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.setViewportSize({ width: 320, height: 740 }); await page.reload();
  await editor.click(); await page.keyboard.press('ControlOrMeta+a');
  await page.getByRole('button', { name: 'Couleur du texte et du fond' }).click();
  const mobilePalette = (await page.getByRole('menu', { name: 'Couleurs', exact: true }).boundingBox())!;
  expect(mobilePalette.x).toBeGreaterThanOrEqual(0); expect(mobilePalette.x + mobilePalette.width).toBeLessThanOrEqual(320);
  expect(mobilePalette.y + mobilePalette.height).toBeLessThanOrEqual(740);
  await page.getByRole('menuitemradio', { name: 'Jaune — fond', exact: true }).click();
  await expect(page.locator('.prose [data-fotion-background="yellow"]')).toHaveText('Une sélection à mettre en forme');
  await page.screenshot({ path: info.outputPath('mobile-formatting.png') });
});

test('desktop and mobile layouts with real page content', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Mon espace');
  await page.screenshot({ path: info.outputPath('desktop-light.png') });
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('combobox', { name: 'Apparence' }).selectOption('dark');
  await page.getByRole('button', { name: 'Fermer la fenêtre', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: info.outputPath('desktop-dark.png') });
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('combobox', { name: 'Apparence' }).selectOption('light');
  await page.getByRole('button', { name: 'Fermer la fenêtre', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('.sidebar')).not.toBeVisible();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('mobile-light.png') });
});

test('table of contents inserts, navigates and follows renamed headings after reload', async ({ page }) => {
  await createDocument(page, 'Sommaire\n\n# Introduction\n\n## Détails\n\nFin.');
  const first = page.locator('.prose > p').first();
  await first.click(); await page.keyboard.press('Home');
  for (let i = 0; i < 'Sommaire'.length; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.type('/sommaire');
  await page.getByRole('option', { name: /Table des matières/ }).click();
  const toc = page.getByRole('navigation', { name: 'Table des matières' });
  await expect(toc.getByRole('button')).toHaveText(['Introduction', 'Détails']);
  await toc.getByRole('button', { name: 'Détails', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('h2')?.textContent)).toBe('Détails');
  await page.keyboard.type('Nouveaux ');
  await expect(toc.getByRole('button')).toHaveText(['Introduction', 'Nouveaux Détails']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(toc.getByRole('button')).toHaveText(['Introduction', 'Détails']);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(toc.getByRole('button')).toHaveText(['Introduction', 'Nouveaux Détails']);
  await toc.getByRole('button', { name: 'Introduction', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('h1')?.textContent)).toBe('Introduction');
});

test('toggle headings insert, collapse, reopen from the contents and retain their body', async ({ page }, info) => {
  await createDocument(page, '/titre dépliant 2\n\n<nav data-fotion-toc></nav>\n\nFin.');
  await page.locator('.prose > p').first().click();
  await page.getByRole('option', { name: /Titre dépliant 2/ }).click();
  const details = page.locator('.prose details').first();
  const summary = details.locator('summary');
  await expect(summary.locator('h2')).toHaveText('Titre dépliant 2');
  await details.locator('p').first().click(); await page.keyboard.type('Un contenu à conserver');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await summary.click({ position: { x: 8, y: 15 } });
  await expect(details).not.toHaveAttribute('open');
  await expect(details.locator('p').first()).not.toBeVisible();
  await page.getByRole('navigation', { name: 'Table des matières' }).getByRole('button', { name: 'Titre dépliant 2', exact: true }).click();
  await expect(details).toHaveAttribute('open');
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.parentElement?.closest('summary')?.textContent)).toBe('Titre dépliant 2');
  await expect(details.locator('p').first()).toHaveText('Un contenu à conserver');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Préface. ');
  await expect(details.locator('p').first()).toHaveText('Préface. Un contenu à conserver');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(summary.locator('h2')).toHaveText('Titre dépliant 2');
  await expect(details.locator('p').first()).toHaveText('Préface. Un contenu à conserver');
  await page.screenshot({ path: info.outputPath('toggle-heading.png') });
});

test('block menu converts a heading to a toggle and back without losing its content', async ({ page }) => {
  await createDocument(page, '## Un **titre**\n\nAprès.');
  async function convert(source: string, target: string) {
    await page.locator(source).hover();
    await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Transformer en', exact: true }).click();
    await page.getByRole('menuitem', { name: target, exact: true }).click();
  }
  await convert('.prose > h2', 'Titre dépliant 3');
  await expect(page.locator('.prose summary h3 strong')).toHaveText('titre');
  await page.locator('.prose details p').first().click();
  await page.keyboard.type('Contenu conservé');
  await convert('.prose summary', 'Titre 1');
  await expect(page.locator('.prose > h1 strong')).toHaveText('titre');
  await expect(page.locator('.prose > p')).toHaveText(['Contenu conservé', 'Après.']);
  await page.getByRole('textbox', { name: 'Contenu de la page' }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose details p').first()).toHaveText('Contenu conservé');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.locator('.prose > h1 strong')).toHaveText('titre');
  await expect(page.locator('.prose > p')).toHaveText(['Contenu conservé', 'Après.']);
});

test('callout icon and block colors survive undo and reloading', async ({ page }, info) => {
  await createDocument(page, '> [!NOTE]\n> Un **encadré** à personnaliser\n\nFin.');
  const callout = page.locator('.prose aside').first();
  const icon = callout.getByRole('button', { name: 'Changer l’icône de l’encadré', exact: true });
  await icon.click();
  await page.getByRole('button', { name: 'Icône 🚀', exact: true }).click();
  await expect(icon).toHaveText('🚀');
  await callout.locator('.callout-content').hover();
  await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Couleur', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Jaune — fond', exact: true }).click();
  await expect(callout).toHaveAttribute('data-fotion-background', 'yellow');
  await page.getByRole('textbox', { name: 'Contenu de la page' }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(callout).toHaveAttribute('data-fotion-background', 'default');
  await expect(icon).toHaveText('🚀');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(icon).toHaveText('🚀');
  await expect(callout).toHaveAttribute('data-fotion-background', 'yellow');
  await expect(callout.locator('.callout-content strong')).toHaveText('encadré');
  await icon.click();
  const picker = page.getByRole('dialog', { name: 'Icône de l’encadré' });
  await picker.getByRole('textbox', { name: 'Icône personnalisée' }).fill('🧪');
  await picker.getByRole('button', { name: 'Appliquer', exact: true }).click();
  await expect(icon).toHaveText('🧪');
  await page.screenshot({ path: info.outputPath('custom-callout.png') });
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('combobox', { name: 'Apparence' }).selectOption('dark');
  await page.getByRole('button', { name: 'Fermer la fenêtre', exact: true }).click();
  await expect(callout).toHaveCSS('background-color', 'rgb(55, 46, 32)');
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole('button', { name: 'Fermer la barre latérale', exact: true }).click();
  await icon.click();
  const bounds = (await picker.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  expect(bounds.y).toBeGreaterThanOrEqual(0); expect(bounds.y + bounds.height).toBeLessThanOrEqual(740);
  await page.screenshot({ path: info.outputPath('callout-picker-mobile-dark.png') });
  await picker.getByRole('button', { name: 'Supprimer l’icône', exact: true }).click();
  await expect(callout).toHaveAttribute('data-callout-icon', '');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(callout).toHaveAttribute('data-callout-icon', '');

});

test('page title grows and shrinks when viewport, page width and font change without reloading', async ({ page }, info) => {
  const titleText = 'Un titre suffisamment long pour rester entièrement lisible quand la fenêtre devient étroite et que la police ou la largeur de page change';
  await createDocument(page, 'Le contenu reste sous le titre.', titleText);
  const title = page.getByLabel('Titre de la page', { exact: true });
  const fits = () => title.evaluate(element => element.scrollHeight <= element.clientHeight + 1);
  await expect.poll(fits).toBe(true);
  const desktopHeight = (await title.boundingBox())!.height;
  await page.setViewportSize({ width: 320, height: 740 });
  await page.getByRole('button', { name: 'Fermer la barre latérale', exact: true }).click();
  await expect.poll(fits).toBe(true);
  await expect.poll(async () => (await title.boundingBox())!.height).toBeGreaterThan(desktopHeight);
  await expect(title).toHaveValue(titleText);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: info.outputPath('full-mobile-title.png') });
  await page.setViewportSize({ width: 1200, height: 960 });
  await page.getByRole('button', { name: 'Ouvrir la barre latérale', exact: true }).click();
  await page.getByRole('button', { name: 'Options de la page', exact: true }).click();
  await page.getByRole('button', { name: 'Ag Mono', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Pleine largeur', exact: true }).click();
  await expect.poll(fits).toBe(true);
  await page.keyboard.press('Escape');
  const separator = page.getByRole('separator', { name: 'Largeur de la barre latérale' });
  await separator.focus();
  for (let i = 0; i < 18; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(fits).toBe(true);
  await title.fill('Court\n');
  await expect(title).toHaveValue('Court');
  await expect.poll(fits).toBe(true);
  await expect.poll(async () => (await title.boundingBox())!.height).toBeLessThan(desktopHeight);
  await expect(page).toHaveTitle('Court — Fotion');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(title).toHaveValue('Court');
  await expect.poll(fits).toBe(true);
});

test('syntax grammars load only when needed and never change saved content', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let loads = 0, saves = 0;
  await page.route('**/syntax-highlighting*', async route => { loads++; await gate; await route.continue(); });
  page.on('request', request => { if (request.method() === 'PUT') saves++; });
  await createDocument(page, 'Texte simple');
  expect(loads).toBe(0);
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await editor.click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('/code');
  await page.getByRole('option', { name: /^Code/ }).click();
  await expect(editor).toBeFocused(); await page.keyboard.type('const answer = 42;');
  expect(loads).toBe(0);
  await page.getByRole('button', { name: 'Langage du code', exact: true }).click();
  await page.getByRole('textbox', { name: 'Rechercher un langage' }).fill('typescript');
  await page.getByRole('button', { name: 'TypeScript', exact: true }).click();
  await expect.poll(() => loads).toBe(1);
  await expect(page.locator('.prose pre code')).toHaveText('const answer = 42;');
  await expect(page.locator('.hljs-keyword')).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const before = saves;
  release();
  await expect(page.locator('.hljs-keyword')).toHaveText('const');
  expect(saves).toBe(before);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.locator('.hljs-keyword')).toHaveText('const');
  await expect(page.locator('.prose pre code')).toHaveText('const answer = 42;');
});

test('failed syntax download keeps code editable and recoverable after reload', async ({ page }) => {
  await page.route('**/syntax-highlighting*', route => route.abort());
  await createDocument(page, '```typescript\nconst answer = 42;\n```');
  await expect(page.locator('.code-block')).toHaveAttribute('data-highlight-status', 'error');
  await page.locator('.prose pre code').click(); await page.keyboard.press('End'); await page.keyboard.type(' // conservé');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect(page.locator('.code-block')).toHaveAttribute('data-highlight-status', 'error');
  await page.unroute('**/syntax-highlighting*');
  await page.reload();
  await expect(page.locator('.hljs-keyword')).toHaveText('const');
  await expect(page.locator('.prose pre code')).toContainText('// conservé');
});

test('table column resizing and header choices survive saving and reopening', async ({ page }, info) => {
  await createDocument(page, '| Nom | Statut |\n| --- | --- |\n| Fotion | En cours |\n\nFin.');
  const table = page.locator('.prose table');
  await table.locator('th').first().click();
  await page.getByRole('button', { name: 'Ligne d’en-tête', exact: true }).click();
  await expect(table.locator('th')).toHaveCount(0);
  await page.getByRole('button', { name: 'Colonne d’en-tête', exact: true }).click();
  await expect(table.locator('th')).toHaveCount(2);
  const cell = table.locator('tr').first().locator('th').first();
  const before = (await cell.boundingBox())!;
  await page.mouse.move(before.x + before.width - 1, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width + 80, before.y + before.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => Number(await cell.getAttribute('colwidth'))).toBeGreaterThan(0);
  const width = await cell.getAttribute('colwidth');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(table.locator('tr').first().locator('th')).toHaveCount(1);
  await expect(table.locator('tr').nth(1).locator('th')).toHaveCount(1);
  await expect(cell).toHaveAttribute('colwidth', width!);
  await expect(table.locator('tr').nth(1)).toContainText('Fotion');
  await page.screenshot({ path: info.outputPath('resized-table.png') });
});

test('page URL reopens the page, lock blocks edits and survives reloading', async ({ page }) => {
  const created = await createDocument(page, 'Contenu protégé', 'Page verrouillable');
  await expect(page).toHaveURL(new RegExp(`#${encodeURIComponent(created.id)}$`));
  await page.evaluate(() => localStorage.removeItem('fotion-active'));
  await page.goto(`/#${encodeURIComponent(created.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Page verrouillable');
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await expect(page.locator('.kit-menu-footnote')).toContainText('Nombre de mots : 2');
  await page.screenshot({ path: test.info().outputPath('page-menu.png') });
  await page.getByRole('menuitemcheckbox', { name: 'Verrouiller la page' }).click();
  await page.keyboard.press('Escape');
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveAttribute('readonly', '');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Verrouillée' })).toBeVisible();
  await expect(editor).toHaveAttribute('contenteditable', 'false');
  await page.getByRole('button', { name: 'Verrouillée' }).click();
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await editor.click(); await page.keyboard.press('End'); await page.keyboard.type(' modifié');
  await expect(page.locator('.prose > p')).toHaveText('Contenu protégé modifié');
});

test('slash menu filters, inserts below existing text and stays closed after escape', async ({ page }) => {
  await createDocument(page, 'Première ligne');
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await editor.click(); await page.keyboard.press('End');
  await page.keyboard.type(' /');
  const menu = page.locator('.slash-menu');
  await expect(menu.locator('.slash-group')).toHaveText(['Blocs de base', 'Médias', 'Bases de données', 'Avancés', 'En ligne']);
  await page.screenshot({ path: test.info().outputPath('slash-menu.png') });
  await page.keyboard.type('h2');
  await expect(menu.getByRole('option').first()).toContainText('Titre 2');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await page.keyboard.type('Section');
  await expect(page.locator('.prose > p').first()).toHaveText('Première ligne ');
  await expect(page.locator('.prose > h2')).toHaveText('Section');
  await page.keyboard.press('Enter'); await page.keyboard.type('/');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape'); await page.keyboard.type('abc');
  await expect(menu).toBeHidden();
  await page.keyboard.type(' /zzz ');
  await expect(menu).toBeHidden();
});

test('block menu follows Notion: actions, highlight, duplicate shortcut and insert above', async ({ page }) => {
  await createDocument(page, 'Premier\n\nSecond');
  await page.locator('.prose > p').first().click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.prose > p')).toHaveText(['Premier', 'Premier', 'Second']);
  await page.locator('.prose > p').nth(2).hover();
  await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Options du bloc' });
  await expect(menu.getByRole('menuitem')).toHaveText([/Supprimer/, /Dupliquer/, /Transformer en/]);
  await expect(menu.getByPlaceholder('Rechercher des actions…')).toBeFocused();
  await expect(page.locator('.block-menu-target')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('block-menu.png') });
  await menu.getByRole('menuitem', { name: 'Dupliquer' }).click();
  await expect(page.locator('.prose > p')).toHaveText(['Premier', 'Premier', 'Second', 'Second']);
  await expect(page.locator('.block-menu-target')).toHaveCount(0);
  await page.locator('.prose > p').first().hover();
  await page.getByRole('button', { name: 'Ajouter un bloc en dessous', exact: true }).click({ modifiers: ['Alt'] });
  await expect(page.locator('.slash-menu')).toBeVisible(); await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await page.keyboard.press('Escape'); await page.keyboard.press('Backspace'); await page.keyboard.type('Avant');
  await expect(page.locator('.prose > p').first()).toHaveText('Avant');
});

test('Backspace deletes text natively, including after a slash command', async ({ page }) => {
  await createDocument(page, 'Premier');
  await page.locator('.prose > p').first().click();
  await page.keyboard.press(lineEnd);
  await page.keyboard.type(' ab'); await page.keyboard.press('Backspace');
  await expect(page.locator('.prose > p').first()).toHaveText('Premier a');
  await page.keyboard.type(' /'); await expect(page.locator('.slash-menu')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.slash-menu')).toBeHidden();
  await expect(page.locator('.prose > p').first()).toHaveText('Premier a ');
});

test('UI-Kit gallery shows tokens and components in both themes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#ui-kit');
  await expect(page.getByRole('heading', { name: 'Fotion UI-Kit' })).toBeVisible();
  await expect(page.locator('.kit-palette > div')).toHaveCount(9);
  await page.screenshot({ path: test.info().outputPath('ui-kit-light.png'), fullPage: true });
  await page.getByRole('button', { name: 'Thème sombre' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.screenshot({ path: test.info().outputPath('ui-kit-dark.png'), fullPage: true });
  const lock = page.getByRole('menuitemcheckbox', { name: 'Verrouiller la page' });
  await expect(lock).toHaveAttribute('aria-checked', 'true');
  await lock.click(); await expect(lock).toHaveAttribute('aria-checked', 'false');
  expect(errors).toEqual([]);
});

test('sidebar sections collapse, limit their rows and list every page in the “Plus” panel', async ({ page }) => {
  const tag = Date.now().toString(36);
  for (let i = 1; i <= 6; i++) await page.request.post('/api/pages', { data: { title: `Section ${tag} ${i}`, icon: '📄', parent: null, favorite: false, cover: '', content: '', trashed: false, order: 9000 + i } });
  await page.goto('/');
  const privateSection = page.getByRole('region', { name: 'Privé' });
  await privateSection.getByRole('button', { name: 'Options de la section Privé' }).click();
  await page.getByRole('menuitem', { name: /Afficher/ }).click();
  await page.getByRole('menuitem', { name: '5 éléments', exact: true }).click();
  await expect(privateSection.locator('.page-row[style*="padding-left: 8px"]')).toHaveCount(5);
  await privateSection.getByRole('button', { name: 'Plus' }).click();
  const panel = page.getByRole('dialog', { name: 'Toutes les pages : Privé' });
  await expect(panel.getByPlaceholder('Rechercher une page…')).toBeFocused();
  await panel.getByPlaceholder('Rechercher une page…').fill(`Section ${tag} 6`);
  await expect(panel.locator('.section-panel-list > button')).toHaveText([`📄Section ${tag} 6`]);
  await page.screenshot({ path: test.info().outputPath('sidebar-more.png') });
  await panel.getByRole('button', { name: `Section ${tag} 6` }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Section ${tag} 6`);
  await privateSection.getByRole('button', { name: 'Privé', exact: true }).click();
  await expect(privateSection.locator('.page-row')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Privé' }).locator('.page-row')).toHaveCount(0);
});

test('search lists the pages visited last first, before the others by date', async ({ page }) => {
  const tag = Date.now().toString(36);
  const old = await createDocument(page, 'Vieille', `Visitée ${tag}`);
  await page.request.post('/api/pages', { data: { title: `Modifiée ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: 'récente', trashed: false } });
  await page.reload();
  await page.getByRole('button', { name: 'Accueil', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Rechercher une page' });
  await expect(dialog.locator('.search-group').first()).toHaveText('Visitées récemment');
  await expect(dialog.locator('.search-results button').first()).toContainText(`Visitée ${tag}`);
  await dialog.getByLabel('Rechercher').press('Enter');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Visitée ${tag}`);
  expect(old.id).toBeTruthy();
});

test('search groups pages by date, shows parents and filters titles like Notion', async ({ page }) => {
  const tag = Date.now().toString(36);
  const parent = await (await page.request.post('/api/pages', { data: { title: `Dossier parent ${tag}`, icon: '📁', parent: null, favorite: false, cover: '', content: '', trashed: false } })).json();
  const child = await (await page.request.post('/api/pages', { data: { title: `Fiche enfant ${tag}`, icon: '🧾', parent: parent.id, favorite: false, cover: '', content: `Le mot zéphyr${tag} est ici.`, trashed: false } })).json();
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Rechercher une page' });
  // The page opened at load comes first; the others follow grouped by date.
  await expect(dialog.locator('.search-group')).toContainText(['Visitées récemment', 'Aujourd’hui']);
  await expect(dialog.getByRole('button', { name: new RegExp(`Fiche enfant ${tag} — Dossier parent ${tag}`) })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('search-recent.png') });
  await dialog.getByLabel('Rechercher').fill(`zephyr${tag}`);
  await expect(dialog.locator('.search-group')).toHaveText(['Meilleurs résultats']);
  await expect(dialog.locator('.search-results > button')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Titres uniquement' }).click();
  await expect(dialog.locator('.search-results > button')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Titres uniquement' }).click();
  const popup = page.waitForEvent('popup');
  await dialog.getByLabel('Rechercher').press('ControlOrMeta+Enter');
  expect((await popup).url()).toContain(`#${encodeURIComponent(child.id)}`);
});

test('page icon picker filters French emoji names, remembers recents and removes the icon', async ({ page }) => {
  await createDocument(page, 'Contenu');
  await page.getByRole('button', { name: 'Changer l’icône de la page' }).click();
  const picker = page.getByRole('dialog', { name: 'Icône de la page' });
  await expect(picker.locator('.kit-emoji-group').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('icon-picker.png') });
  await picker.getByLabel('Filtrer les emojis').fill('fusee');
  await picker.getByRole('button', { name: 'Icône 🚀', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Changer l’icône de la page' })).toHaveText('🚀');
  await page.getByRole('button', { name: 'Changer l’icône de la page' }).click();
  await expect(picker.locator('.kit-emoji-group').first()).toHaveText('Récents');
  await picker.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Changer l’icône de la page' })).toHaveCount(0);
});

test('deleting a page for good takes its sub-pages and says which pages still link to it', async ({ page }) => {
  const tag = Date.now().toString(36);
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const top = await post({ title: `Archive ${tag}`, trashed: true });
  const child = await post({ title: `Archive enfant ${tag}`, parent: top.id, trashed: true });
  await post({ title: `Lectrice ${tag}`, content: `Voir [archive](./${encodeURIComponent(top.id)}) et [enfant](./${encodeURIComponent(child.id)}).` });
  await page.goto('/');
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  const trash = page.getByRole('dialog', { name: 'Corbeille' });
  await trash.getByRole('button', { name: `Supprimer définitivement Archive ${tag}` }).click();
  await expect(trash.getByRole('alertdialog')).toContainText('1 sous-page sera supprimée avec elle. 1 page garde un lien vers elle, qui affichera « Page introuvable ».');
  await trash.getByRole('button', { name: 'Oui, supprimer cette page' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 pages supprimées définitivement' })).toBeVisible();
  const pages: { title: string }[] = await (await page.request.get('/api/pages')).json();
  expect(pages.filter(p => p.title.startsWith('Archive') && p.title.endsWith(tag))).toEqual([]);
});

test('trash searches, restores and permanently deletes after confirmation', async ({ page }) => {
  for (const title of ['Brouillon à restaurer', 'Brouillon à effacer']) await page.request.post('/api/pages', { data: { title, icon: '🗑️', parent: null, favorite: false, cover: '', content: '', trashed: true } });
  await page.goto('/');
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  const trash = page.getByRole('dialog', { name: 'Corbeille' });
  await trash.getByLabel('Rechercher dans la corbeille').fill('brouillon');
  await expect(trash.getByRole('listitem')).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('trash.png') });
  await trash.getByRole('button', { name: 'Restaurer Brouillon à restaurer' }).click();
  await expect(trash.getByRole('listitem')).toHaveCount(1);
  await trash.getByRole('button', { name: 'Supprimer définitivement Brouillon à effacer' }).click();
  await trash.getByRole('button', { name: 'Oui, supprimer cette page' }).click();
  await expect(trash.getByRole('listitem')).toHaveCount(0);
  const pages: { title: string; trashed: boolean }[] = await (await page.request.get('/api/pages')).json();
  expect(pages.find(p => p.title === 'Brouillon à restaurer')?.trashed).toBe(false);
  expect(pages.some(p => p.title === 'Brouillon à effacer')).toBe(false);
});

test('backlinks follow the page view setting: popover, expanded or hidden', async ({ page }) => {
  const target = await createDocument(page, 'Cible', 'Page cible');
  await page.request.post('/api/pages', { data: { title: 'Page source', icon: '🔗', parent: null, favorite: false, cover: '', content: `Voir [la cible](./${encodeURIComponent(target.id)}).`, trashed: false } });
  await page.reload();
  const toggle = page.getByRole('button', { name: '1 lien entrant' });
  await toggle.click();
  await expect(page.getByRole('list', { name: 'Lié à cette page' }).getByRole('listitem')).toHaveText([/Page source/]);
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitem', { name: 'Personnaliser la page' }).click();
  await page.getByLabel('Affichage des liens entrants').selectOption('expanded');
  await page.screenshot({ path: test.info().outputPath('customize-page.png') });
  await page.keyboard.press('Escape');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(toggle).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Lié à cette page' })).toBeVisible();
});

test('FotionMark columns are created from the slash menu and saved as directives', async ({ page }) => {
  const created = await createDocument(page, 'Avant');
  await page.locator('.prose > p').first().click();
  await page.keyboard.press(lineEnd);
  await page.keyboard.press('Enter'); await page.keyboard.type('/2 col');
  await expect(page.locator('.slash-menu').getByRole('option').first()).toContainText('2 colonnes');
  await page.keyboard.press('Enter');
  const columns = page.locator('.prose .fm-column');
  await expect(columns).toHaveCount(2);
  await columns.nth(0).click(); await page.keyboard.type('Gauche');
  await columns.nth(1).click(); await page.keyboard.type('Droite');
  await page.screenshot({ path: test.info().outputPath('columns.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = await (await page.request.get('/api/pages')).json();
  const content = saved.find((p: { id: string }) => p.id === created.id).content as string;
  expect(content).toContain('::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::');
  await page.reload();
  await expect(page.locator('.prose .fm-column')).toHaveText(['Gauche', 'Droite']);
});

test('Notion interactions: slash actions and colours, Escape block selection, Cmd+/ and emoji', async ({ page }) => {
  await createDocument(page, 'Premier\n\nSecond');
  const lines = page.locator('.prose > p');
  await lines.first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.type(' /rouge');
  await expect(page.locator('.slash-menu').getByRole('option').first()).toContainText('Texte rouge');
  await page.keyboard.press('Enter');
  await expect(lines.first().locator('[data-fotion-color=red]')).toHaveText('Premier ');
  await page.keyboard.type('/dupl'); await page.keyboard.press('Enter');
  await expect(lines).toHaveCount(3);
  await page.keyboard.type('/turn h1'); await page.keyboard.press('Enter');
  await expect(page.locator('.prose > h1')).toHaveCount(1);
  await lines.last().click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Second');
  await page.keyboard.press('Escape');
  await expect(page.locator('.prose .block-selected')).toHaveText('Second');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.prose', { hasText: 'Second' })).toHaveCount(0);
  await page.locator('.prose > h1').click();
  await page.keyboard.press('ControlOrMeta+/');
  await expect(page.getByRole('menu', { name: 'Options du bloc' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.type('/emoji'); await page.keyboard.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Insérer un emoji' });
  await picker.getByLabel('Filtrer les emojis').fill('fusee');
  await picker.getByRole('button', { name: 'Icône 🚀', exact: true }).click();
  await expect(page.locator('.prose > p').first()).toContainText('🚀');
  await page.screenshot({ path: test.info().outputPath('interactions.png') });
});

test('block selection: Escape, Shift+arrows, Shift+click, marquee, delete and duplicate several blocks', async ({ page }) => {
  await createDocument(page, 'Un\n\nDeux\n\nTrois\n\nQuatre\n\nCinq');
  const lines = page.locator('.prose > p');
  await lines.nth(1).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Deux');
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveText(['Deux', 'Trois']);
  await page.keyboard.press('ControlOrMeta+d');
  await expect(lines).toHaveText(['Un', 'Deux', 'Trois', 'Deux', 'Trois', 'Quatre', 'Cinq']);
  await page.keyboard.press('Backspace');
  await expect(lines).toHaveText(['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']);
  await lines.nth(0).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Un');
  await page.keyboard.press('Escape');
  await lines.nth(2).click({ modifiers: ['Shift'] });
  await expect(page.locator('.prose .block-selected')).toHaveText(['Un', 'Deux', 'Trois']);
  await page.keyboard.press('Escape');
  const editor = (await page.locator('.prose').boundingBox())!;
  const from = (await lines.nth(3).boundingBox())!, to = (await lines.nth(4).boundingBox())!;
  await page.mouse.move(editor.x + editor.width + 40, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(editor.x + editor.width - 20, to.y + to.height - 4, { steps: 8 });
  await expect(page.locator('.selection-rectangle')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('marquee.png') });
  await page.mouse.up();
  await expect(page.locator('.prose .block-selected')).toHaveText(['Quatre', 'Cinq']);
  await page.keyboard.press('Backspace');
  await expect(lines).toHaveText(['Un', 'Deux', 'Trois']);
});

test('Tab nests a paragraph under the block above and survives reloading', async ({ page }) => {
  await createDocument(page, 'Parent\n\nEnfant');
  await page.locator('.prose > p').nth(1).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Enfant');
  await page.keyboard.press('Tab');
  await expect(page.locator('.prose .fm-indent')).toHaveText('Enfant');
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  const indented = (await page.locator('.prose .fm-indent p').boundingBox())!, parent = (await page.locator('.prose > p').first().boundingBox())!;
  expect(indented.x - parent.x).toBeGreaterThan(20);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.locator('.prose .fm-indent')).toHaveText('Enfant');
  await page.locator('.prose .fm-indent p').click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Enfant');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.prose .fm-indent')).toHaveCount(0);
});

test('date mentions, reminders and new sub-pages from the @-menu', async ({ page }) => {
  const created = await createDocument(page, 'Réunion');
  const iso = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.type(' @demain');
  const menu = page.locator('.mention-menu');
  await expect(menu.locator('.menu-label').first()).toHaveText('Date');
  await page.screenshot({ path: test.info().outputPath('mention-date.png') });
  await page.keyboard.press('Enter');
  await expect(page.locator('.prose time.date-mention')).toHaveText('@Demain');
  await page.keyboard.type('/rappel'); await page.keyboard.press('Enter');
  await expect(page.locator('.prose time.date-mention[data-reminder]')).toHaveText('@Aujourd’hui 09:00');
  await page.locator('.prose time.date-mention').first().click();
  await page.getByRole('menuitemcheckbox', { name: 'Rappel' }).click();
  await expect(page.getByLabel('Heure du rappel')).toHaveValue('09:00');
  await page.keyboard.press('Escape');
  await page.locator('.prose > p').first().click({ position: { x: 8, y: 8 } });
  await page.keyboard.press(lineEnd);
  const title = `Compte rendu ${Date.now().toString(36)}`;
  await page.keyboard.type(` @${title}`);
  await expect(menu.getByRole('option', { name: `Nouvelle sous-page « ${title} »` })).toBeVisible();
  await menu.getByRole('option', { name: `Nouvelle sous-page « ${title} »` }).click();
  await expect(page.locator('.prose a[data-page-mention]')).toContainText(title);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages: { id: string; title: string; parent: string | null; content: string }[] = await (await page.request.get('/api/pages')).json();
  const content = pages.find(p => p.id === created.id)!.content;
  expect(content).toContain(`<time datetime="${iso(1)}T09:00" data-reminder="true">`);
  expect(content).toContain(`<time datetime="${iso(0)}T09:00" data-reminder="true">`);
  expect(pages.find(p => p.title === title)?.parent).toBe(created.id);
});

test('/link inserts a link-to-page block and /moveto sends a block to another page', async ({ page }) => {
  const tag = Date.now().toString(36);
  const target = await (await page.request.post('/api/pages', { data: { title: `Destination ${tag}`, icon: '🎯', parent: null, favorite: false, cover: '', content: 'Déjà là', trashed: false } })).json();
  const created = await createDocument(page, 'À garder\n\nÀ déplacer');
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.press('Enter'); await page.keyboard.type('/link'); await page.keyboard.press('Enter');
  const picker = page.getByRole('menu', { name: 'Lien vers une page' });
  await page.keyboard.type(`Destination ${tag}`); await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  await expect(page.locator('.prose .link-to-page')).toHaveText(`🎯Destination ${tag}`);
  await page.locator('.prose > p', { hasText: 'À déplacer' }).click();
  await expect(page.locator('.prose .ProseMirror-selectednode')).toHaveCount(0);
  await page.keyboard.press(lineEnd);
  await page.keyboard.type(' /moveto'); await page.keyboard.press('Enter');
  await page.keyboard.type(`Destination ${tag}`);
  await page.screenshot({ path: test.info().outputPath('moveto.png') });
  await page.keyboard.press('Enter');
  await expect(page.locator('.prose', { hasText: 'À déplacer' })).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages: { id: string; content: string }[] = await (await page.request.get('/api/pages')).json();
  expect(pages.find(p => p.id === target.id)!.content).toBe('Déjà là\n\nÀ déplacer');
  expect(pages.find(p => p.id === created.id)!.content).toContain(`::link-to-page{page=${target.id}}`);
  await page.locator('.prose .link-to-page').click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Destination ${tag}`);
});

test('/moveto sends a block to a new sub-page named by the search', async ({ page }) => {
  const tag = Date.now().toString(36);
  const created = await createDocument(page, 'Reste ici\n\nPart ailleurs');
  await page.locator('.prose > p', { hasText: 'Part ailleurs' }).click(); await page.keyboard.press(lineEnd);
  await page.keyboard.type(' /moveto'); await page.keyboard.press('Enter');
  const picker = page.getByRole('menu', { name: 'Déplacer vers' });
  await page.keyboard.type(`Nouveau lieu ${tag}`);
  await expect(picker.getByRole('menuitem', { name: `Nouvelle page « Nouveau lieu ${tag} »` })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.prose', { hasText: 'Part ailleurs' })).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages: { id: string; title: string; parent: string | null; content: string }[] = await (await page.request.get('/api/pages')).json();
  const moved = pages.find(p => p.title === `Nouveau lieu ${tag}`)!;
  expect(moved.parent).toBe(created.id);
  expect(moved.content).toBe('Part ailleurs');
  expect(pages.find(p => p.id === created.id)!.content).toBe('Reste ici');
});

test('/moveto sends a numbered list item with its nested items, still numbered', async ({ page }) => {
  const tag = Date.now().toString(36);
  const created = await createDocument(page, '1. Premier point\n   1. Sous-point\n2. Second point');
  await page.locator('.prose li p', { hasText: 'Premier point' }).click(); await page.keyboard.press('End');
  await page.keyboard.type(' /moveto'); await page.keyboard.press('Enter');
  await page.keyboard.type(`Liste reçue ${tag}`); await page.keyboard.press('Enter');
  await expect(page.locator('.prose', { hasText: 'Premier point' })).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages: { id: string; title: string; content: string }[] = await (await page.request.get('/api/pages')).json();
  // The space typed before « /moveto » stays at the end of the line.
  expect(pages.find(p => p.title === `Liste reçue ${tag}`)!.content).toMatch(/^1\. Premier point ?\n {3}1\. Sous-point$/);
  expect(pages.find(p => p.id === created.id)!.content).toBe('1. Second point');
});

test('media blocks: import files and images into the vault, external content waits for consent', async ({ page }) => {
  const created = await createDocument(page, 'Médias');
  const prose = page.getByRole('textbox', { name: 'Contenu de la page' });
  // ProseMirror places the caret a moment after the click: without the wait, End may act on the previous position.
  const newLine = async () => { await page.locator('.prose > p').first().click(); await page.waitForTimeout(100); await page.keyboard.press(lineEnd); await page.keyboard.press('Enter'); };
  await newLine(); await page.keyboard.type('/fichier'); await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Ajouter un fichier' }).getByLabel('Choisir un fichier').setInputFiles({ name: 'rapport.txt', mimeType: 'text/plain', buffer: Buffer.from('Bonjour') });
  await expect(page.locator('.prose .media-file')).toContainText('rapport.txt');
  await expect(page.locator('.prose .media-file')).toContainText('7 o');
  await newLine(); await page.keyboard.type('/image'); await page.keyboard.press('Enter');
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.getByRole('dialog', { name: 'Ajouter une image' }).getByLabel('Choisir un fichier').setInputFiles({ name: 'point.png', mimeType: 'image/png', buffer: pixel });
  const image = page.locator('.prose img');
  await expect(image).toHaveAttribute('src', /^attachments\/[a-f0-9]{12}-point\.png$/);
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await newLine(); await page.keyboard.type('/integration'); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Intégrer une page web' });
  await dialog.getByLabel('Lien').fill('https://example.com/carte'); await dialog.getByLabel('Lien').press('Enter');
  await expect(page.locator('.prose .media-consent')).toHaveText('Afficher le contenu de example.com');
  await expect(page.locator('.prose iframe')).toHaveCount(0);
  await newLine(); await page.keyboard.type('/video'); await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Ajouter une vidéo' }).getByRole('tab', { name: 'Intégrer un lien' }).click();
  await page.getByRole('dialog', { name: 'Ajouter une vidéo' }).getByLabel('Lien').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await page.getByRole('dialog', { name: 'Ajouter une vidéo' }).getByLabel('Lien').press('Enter');
  // The video block itself waits for consent (its place among the other blocks does not matter here).
  await expect(page.locator('.prose .fm-video .media-consent')).toHaveText('Afficher la vidéo de www.youtube.com');
  await page.screenshot({ path: test.info().outputPath('media.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json()).find((p: { id: string }) => p.id === created.id).content as string;
  expect(content).toMatch(/::file\{src=attachments\/[a-f0-9]{12}-rapport\.txt name=rapport\.txt size=7\}/);
  expect(content).toMatch(/!\[\]\(attachments\/[a-f0-9]{12}-point\.png\)/);
  expect(content).toContain('::embed{url=https://example.com/carte}');
  expect(content).toContain('::video{src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"}');
  await expect(prose).toBeVisible();
});

test('pasting a screenshot and dropping a file import them into the page', async ({ page }) => {
  const created = await createDocument(page, 'Collage');
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.evaluate(async () => {
    const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
    const data = new DataTransfer(); data.items.add(new File([bytes], 'capture.png', { type: 'image/png' }));
    document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.prose img')).toHaveAttribute('src', /^attachments\/[a-f0-9]{12}-capture\.png$/);
  const box = (await page.locator('.prose > p').first().boundingBox())!;
  await page.evaluate(({ x, y }) => {
    const data = new DataTransfer(); data.items.add(new File(['notes'], 'notes.txt', { type: 'text/plain' }));
    document.querySelector('.ProseMirror')!.dispatchEvent(new DragEvent('drop', { dataTransfer: data, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, { x: box.x + 10, y: box.y + box.height / 2 });
  await expect(page.locator('.prose .media-file')).toContainText('notes.txt');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json()).find((p: { id: string }) => p.id === created.id).content as string;
  expect(content).toMatch(/attachments\/[a-f0-9]{12}-capture\.png/);
  expect(content).toMatch(/::file\{src=attachments\/[a-f0-9]{12}-notes\.txt name=notes\.txt size=5\}/);
});

test('breadcrumb shows the page path and a button inserts its template', async ({ page }) => {
  const tag = Date.now().toString(36);
  const parent = await (await page.request.post('/api/pages', { data: { title: `Parent ${tag}`, icon: '📁', parent: null, favorite: false, cover: '', content: '', trashed: false } })).json();
  const child = await (await page.request.post('/api/pages', { data: { title: `Enfant ${tag}`, icon: '📄', parent: parent.id, favorite: false, cover: '', content: 'Début', trashed: false } })).json();
  await page.goto(`/#${encodeURIComponent(child.id)}`);
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.press('Enter'); await page.keyboard.type('/bread'); await page.keyboard.press('Enter');
  await expect(page.locator('.prose .fm-breadcrumb .breadcrumb-step')).toHaveText([`📁Parent ${tag}`, `📄Enfant ${tag}`]);
  await page.keyboard.type('/bouton'); await page.keyboard.press('Enter');
  const run = page.locator('.prose .fotion-button');
  await expect(run).toHaveText('Nouvelle tâche');
  await run.click(); await run.click();
  await expect(page.locator('.prose > ul[data-type=taskList]')).toHaveCount(2);
  await page.locator('.prose .fm-button').hover();
  await page.getByRole('button', { name: 'Modifier le bouton' }).click();
  await page.getByLabel('Libellé du bouton').fill('Ajouter un point');
  await expect(run).toHaveText('Ajouter un point');
  await page.screenshot({ path: test.info().outputPath('button.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json()).find((p: { id: string }) => p.id === child.id).content as string;
  expect(content).toContain('::breadcrumb');
  expect(content).toContain(':::button[Ajouter un point]');
  await page.locator('.prose .breadcrumb-step').first().click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Parent ${tag}`);
});

test('block and inline equations render with KaTeX and save as $$ and $', async ({ page }) => {
  const created = await createDocument(page, 'Formules');
  await page.locator('.prose > p').first().click();
  // ProseMirror re-applies its own selection 20 ms after focus; keys sent before that land at the start.
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await page.waitForTimeout(50);
  await page.keyboard.press(lineEnd);
  await page.keyboard.press('Enter'); await page.keyboard.type('/math'); await page.keyboard.press('Enter');
  const field = page.getByLabel('Équation TeX');
  await expect(field).toBeFocused();
  await field.fill('\\frac{a}{b} = c');
  await expect(page.locator('.math-preview .katex')).toBeVisible();
  await field.press('ControlOrMeta+Enter');
  await expect(page.locator('.prose .math-block .math-output .katex')).toBeVisible();
  await page.locator('.prose > p').first().click(); await page.keyboard.press(lineEnd);
  await page.keyboard.type(' avec $$x^2$$');
  await expect(page.locator('.prose .math-inline .katex')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('math.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json()).find((p: { id: string }) => p.id === created.id).content as string;
  expect(content).toContain('Formules avec $x^2$');
  expect(content).toContain('$$\n\\frac{a}{b} = c\n$$');
});

test('dragging the gap between two columns resizes them and writes their widths', async ({ page }) => {
  const created = await createDocument(page, '::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::');
  const columns = page.locator('.prose .fm-column');
  await expect(columns).toHaveCount(2);
  const left = (await columns.first().boundingBox())!, before = left.width;
  // The edge sits in the middle of the 46 px gap after the first column.
  const x = left.x + left.width + 23, y = left.y + left.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 120, y, { steps: 6 }); await page.mouse.up();
  expect((await columns.first().boundingBox())!.width).toBeGreaterThan(before + 80);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  const [a, b] = [...content.matchAll(/:::column\{width=([\d.]+)%\}/g)].map(match => Number(match[1]));
  expect(a).toBeGreaterThan(b);
  expect(a + b).toBeGreaterThan(85);
  expect(a + b).toBeLessThan(100);
  await page.reload();
  await expect(columns.first()).toHaveAttribute('style', `flex: 0 0 ${a}%;`);
});

test('a block menu inside a column removes the column; the last one gives its blocks the whole width', async ({ page }) => {
  const created = await createDocument(page, '::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::');
  await page.locator('.prose .fm-column p', { hasText: 'Gauche' }).hover();
  await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  await expect(page.locator('.block-menu').getByRole('menuitem', { name: /^Supprimer la colonne/ })).toHaveCount(2);
  await page.locator('.block-menu').getByRole('menuitem', { name: 'Supprimer la colonne 1' }).click();
  await expect(page.locator('.prose .fm-columns')).toHaveCount(0);
  await expect(page.locator('.prose > p', { hasText: 'Droite' })).toBeVisible();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('Droite');
});

test('the page menu counts words and characters of the page and of the selection', async ({ page }) => {
  await createDocument(page, 'Bonjour le monde\n\nÉté 👍🏽', 'Comptage');
  const editor = page.getByRole('textbox', { name: 'Contenu de la page' });
  await page.locator('.prose p', { hasText: 'Bonjour le monde' }).dblclick({ position: { x: 12, y: 10 } });
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('Bonjour');
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const footnote = page.locator('.kit-menu-footnote');
  await expect(footnote).toContainText('Nombre de mots : 4 · Caractères : 21');
  await expect(footnote).toContainText('Sélection : 1 mot, 7 caractères');
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();
});

test('« Transformer en » converts every selected block at once and explains what it cannot do', async ({ page }) => {
  const created = await createDocument(page, 'Un\n\nDeux\n\nTrois\n\nQuatre');
  const lines = page.locator('.prose > p');
  await lines.nth(0).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Un');
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveText(['Un', 'Deux', 'Trois']);
  await page.keyboard.press('ControlOrMeta+/');
  const menu = page.locator('.block-menu');
  await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
  await expect(menu.getByRole('menuitem', { name: 'Liste dépliante' })).toBeDisabled();
  await expect(menu.getByRole('menuitem', { name: 'Liste dépliante' })).toHaveAttribute('title', 'Cette conversion se fait un bloc à la fois.');
  await menu.getByRole('menuitem', { name: 'Liste à puces' }).click();
  await expect(page.locator('.prose > ul > li')).toHaveText(['Un', 'Deux', 'Trois']);
  await expect(page.locator('.prose > p')).toHaveText(['Quatre']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('- Un\n- Deux\n- Trois\n\nQuatre');
});

test('a selection of several blocks is copied, cut and pasted as blocks', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await createDocument(page, 'Un\n\n## Deux\n\nTrois\n\nQuatre');
  const editor = page.locator('.prose');
  const blocks = () => expect.poll(async () => await editor.locator('> *').allTextContents());
  await page.locator('.prose > p', { hasText: 'Un' }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Un');
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+c');
  await page.locator('.prose > p', { hasText: 'Quatre' }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Quatre');
  // ProseMirror replaces the block selection a moment after the click (as in the slash helper of database.spec.ts).
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  // A heading ending the page is always followed by an empty line to type in (trailing paragraph).
  await blocks().toEqual(['Un', 'Deux', 'Trois', 'Quatre', 'Un', 'Deux', '']);
  await expect(editor.locator('> h2')).toHaveCount(2);

  // Cut: the blocks leave, then come back where they are pasted.
  await page.locator('.prose > p', { hasText: 'Trois' }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Trois');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+x');
  await blocks().toEqual(['Un', 'Deux', 'Quatre', 'Un', 'Deux', '']);
  // Pasted on the empty line that ends the page.
  await page.locator('.prose > *').last().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('ControlOrMeta+v');
  await blocks().toEqual(['Un', 'Deux', 'Quatre', 'Un', 'Deux', 'Trois']);
});

test('blocks copied in one page are pasted with their structure in another page', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const target = (await (await page.request.post('/api/pages', { data: { title: 'Destination', icon: '', parent: null, favorite: false, cover: '', content: 'Fin', trashed: false } })).json()) as { id: string };
  await createDocument(page, '> [!NOTE]\n> Un encadré\n\n- [ ] Une tâche\n\nReste', 'Source');
  await page.locator('.prose aside').click();
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+c');

  await page.goto(`/#${encodeURIComponent(target.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Destination');
  await page.locator('.prose > p', { hasText: 'Fin' }).click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.prose aside')).toContainText('Un encadré');
  await expect(page.locator('.prose ul[data-type="taskList"] li')).toContainText('Une tâche');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === target.id)!.content;
  expect(content).toContain('> [!NOTE]\n> Un encadré');
  expect(content).toContain('- [ ] Une tâche');
});

test('a rich paste keeps the styles, ⌘/Ctrl+Maj+V pastes plain text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const created = await createDocument(page, '**Gras** et *italique*\n\nIci : \n\nLà : ');
  await page.locator('.prose > p').first().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Shift+Home');
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('Gras et italique');
  await page.keyboard.press('ControlOrMeta+c');
  const paste = async (line: number, keys: string) => {
    await page.locator('.prose > p').nth(line).click();
    await page.waitForTimeout(100);
    await page.keyboard.press('End'); await page.keyboard.press(keys);
  };
  await paste(1, 'ControlOrMeta+v');
  await paste(2, 'ControlOrMeta+Shift+v');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content).toContain('Ici : **Gras** et *italique*');
  expect(content).toContain('Là : Gras et italique');

  // Several lines become paragraphs; Markdown signs stay as typed characters.
  await page.evaluate(() => navigator.clipboard.writeText('Ligne *une*\nLigne deux'));
  await page.locator('.prose > p').last().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.press('ControlOrMeta+Shift+v');
  await expect(page.locator('.prose > p').nth(3)).toHaveText('Ligne *une*');
  await expect(page.locator('.prose > p').nth(4)).toHaveText('Ligne deux');
  await expect(page.locator('.prose em')).toHaveCount(2);
});

test('pastes from Google Docs, Word and web pages keep their structure without their noise', async ({ page }) => {
  const created = await createDocument(page, 'Début');
  const pasteHtml = async (html: string) => {
    await page.locator('.prose > *').last().click();
    await page.waitForTimeout(100);
    await page.keyboard.press('End'); await page.keyboard.press('Enter');
    await page.evaluate(markup => {
      const data = new DataTransfer(); data.setData('text/html', markup); data.setData('text/plain', 'x');
      document.querySelector('.prose')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, html);
  };
  // Google Docs: a <b> with font-weight:normal wraps everything; real bold is a styled span.
  await pasteHtml('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1234"><p dir="ltr"><span style="font-weight:400">Texte normal </span><span style="font-weight:700">vraiment gras</span></p></b>');
  // Word: mso classes, <o:p> and a styled heading.
  await pasteHtml('<p class="MsoNormal"><span style="mso-bidi-font-weight:bold">Paragraphe Word<o:p></o:p></span></p><h2 class="MsoHeading2">Titre Word</h2>');
  // A web page: scripts and styles are dropped, the list stays.
  await pasteHtml('<style>p{color:red}</style><script>alert(1)</script><ul><li>Élément web</li></ul>');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content).toContain('Texte normal **vraiment gras**');
  expect(content).toContain('Paragraphe Word');
  expect(content).toContain('## Titre Word');
  expect(content).toContain('- Élément web');
  expect(content).not.toMatch(/alert|color:red|<o:p>|mso/);
});

test('pasted Markdown becomes blocks, code examples stay text', async ({ page }) => {
  const created = await createDocument(page, 'Début');
  await page.locator('.prose > p').first().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/plain', '## Notes\n\n- un\n- [ ] deux\n\n```bash\n/page\n# pas un titre\n```\n\n> citation');
    document.querySelector('.prose')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.prose h2')).toHaveText('Notes');
  await expect(page.locator('.prose pre code')).toContainText('/page\n# pas un titre');
  await expect(page.locator('.slash-menu')).toHaveCount(0);
  await expect(page.locator('.prose blockquote')).toContainText('citation');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content).toContain('## Notes');
  expect(content).toContain('- un');
  expect(content).toContain('- [ ] deux');
  expect(content).toContain('```bash\n/page\n# pas un titre\n```');
});

test('pasted FotionMark directives become their blocks', async ({ page }) => {
  await createDocument(page, 'Début');
  await page.locator('.prose > p').first().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.evaluate(() => {
    const data = new DataTransfer(); data.setData('text/plain', '::::columns\n:::column{width=30%}\nGauche\n:::\n:::column\nDroite\n:::\n::::');
    document.querySelector('.prose')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.prose .fm-column')).toHaveText(['Gauche', 'Droite']);
  await expect(page.locator('.prose .fm-column').first()).toHaveAttribute('style', /flex: 0 0 30%/);
});

test('lists continue with Enter, end on an empty item, indent with Tab and outdent with Shift+Tab', async ({ page }) => {
  const created = await createDocument(page, '- un');
  await page.locator('.prose li').first().click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter'); await page.keyboard.type('deux');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter'); await page.keyboard.type('trois');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await page.keyboard.type('après');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('- un\n  - deux\n- trois\n\naprès');
});

test('Enter and Shift+Enter in headings, paragraphs, quotes and code blocks', async ({ page }) => {
  const created = await createDocument(page, '## Titre\n\nTexte\n\n> Citation\n\n```\ncode\n```');
  // ProseMirror reads a caret moved by End on the next selectionchange: wait for it before Enter.
  const at = async (selector: string) => { await page.locator(selector).first().click(); await page.waitForTimeout(100); await page.keyboard.press('End'); await page.waitForTimeout(50); };
  // A heading: Enter starts a paragraph below.
  await at('.prose h2'); await page.keyboard.press('Enter'); await page.keyboard.type('sous le titre');
  // A paragraph: Shift+Enter breaks the line inside it.
  await at('.prose > p:text("Texte")'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('suite');
  // A quote: Shift+Enter stays in the quote.
  await at('.prose blockquote p'); await page.keyboard.press('Shift+Enter'); await page.keyboard.type('seconde ligne');
  // A code block: Enter is a new line of code.
  await at('.prose pre code'); await page.keyboard.press('Enter'); await page.keyboard.type('ligne 2');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content).toContain('## Titre\n\nsous le titre');
  expect(content).toMatch(/Texte(\\|  )\nsuite/);
  expect(content).toMatch(/> Citation(\\|  )\n> seconde ligne/);
  expect(content).toContain('```\ncode\nligne 2\n```');
});

test('Enter in a task and in a callout', async ({ page }) => {
  const created = await createDocument(page, '- [ ] tâche\n\n> [!NOTE]\n> encadré');
  const at = async (locator: ReturnType<typeof page.locator>) => { await locator.click(); await page.waitForTimeout(100); await page.keyboard.press('End'); await page.waitForTimeout(50); };
  await at(page.locator('.prose li p', { hasText: 'tâche' })); await page.keyboard.press('Enter'); await page.keyboard.type('autre tâche');
  await at(page.locator('.prose aside p').first()); await page.keyboard.press('Enter'); await page.keyboard.type('dans l’encadré');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content).toContain('- [ ] tâche\n- [ ] autre tâche');
  expect(content).toMatch(/> encadré\n>\s*\n> dans l’encadré/);
});

test('editing one block of a hand-written file leaves the other blocks byte for byte', async ({ page }) => {
  const original = 'Titre\n=====\n\n* étoile\n* puce\n\n__gras__ et _it_\n\n***\n\n1) un\n2) deux\n\nFin.';
  const created = await createDocument(page, original);
  await page.locator('.prose > p', { hasText: 'Fin.' }).click();
  await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.waitForTimeout(50);
  await page.keyboard.type(' Ajout');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trimEnd()).toBe(original.replace('Fin.', 'Fin. Ajout'));
});

test('an Obsidian wiki link opens the page with that title, which lists it as a backlink', async ({ page }) => {
  await page.request.post('/api/pages', { data: { title: 'Glossaire wiki', icon: '', parent: null, favorite: false, cover: '', content: 'Définitions', trashed: false } });
  await createDocument(page, 'Voir [[glossaire wiki|le glossaire]].', 'Page avec lien wiki');
  await page.locator('.prose .fotion-wiki-link').click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Glossaire wiki');
  await expect(page.locator('.backlinks')).toContainText('1 lien entrant');

  // A link to a title no page has yet creates that page, under the page holding the link.
  const source = await createDocument(page, 'À créer : [[Nouvelle idée wiki]].', 'Page source wiki');
  await expect(page.locator('.prose .fotion-wiki-link')).toHaveClass(/unresolved/);
  await page.locator('.prose .fotion-wiki-link').click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Nouvelle idée wiki');
  await expect(page.locator('.backlinks')).toContainText('1 lien entrant');
  // Back on the source page, the link now resolves.
  await page.goto(`/#${encodeURIComponent(source.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Page source wiki');
  await expect(page.locator('.prose .fotion-wiki-link')).not.toHaveClass(/unresolved/);
});

test('the system appearance is followed live until a fixed one is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Apparence' })).toHaveValue('system');
  await page.getByRole('combobox', { name: 'Apparence' }).selectOption('dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a hidden sidebar floats in while the pointer is on the left edge, and can be pinned back', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Mon espace');
  await page.getByRole('button', { name: 'Fermer la barre latérale' }).click();
  const sidebar = page.getByRole('complementary', { name: 'Navigation principale' });
  await expect(sidebar).toHaveCount(0);
  await page.mouse.move(4, 400);
  await expect(sidebar).toBeVisible();
  await expect(sidebar).toHaveClass(/sidebar-peek/);
  await page.mouse.move(900, 400);
  await expect(sidebar).toHaveCount(0);
  await page.mouse.move(4, 400);
  await sidebar.getByRole('button', { name: 'Épingler la barre latérale' }).click();
  await page.mouse.move(900, 400);
  await expect(sidebar).toBeVisible();
  await expect(sidebar).not.toHaveClass(/sidebar-peek/);
});

test('the unfolded pages of the tree come back after a reload', async ({ page }) => {
  // The test vault holds many pages: the Private section shows them all, so the new one has its row in the tree.
  await page.addInitScript(() => localStorage.setItem('fotion-sidebar-sections', JSON.stringify({ private: { collapsed: false, show: 10000, sort: 'manual' } })));
  const parent = await createDocument(page, 'Parent', 'Dossier persistant');
  await page.request.post('/api/pages', { data: { title: 'Enfant persistant', icon: '', parent: parent.id, favorite: false, cover: '', content: '', trashed: false } });
  await page.reload();
  const sidebar = page.getByRole('complementary', { name: 'Navigation principale' });
  // The arrow shows on hovering its row, as in Notion.
  const row = sidebar.locator('.page-row', { hasText: 'Dossier persistant' });
  const toggle = (verb: string) => row.getByRole('button', { name: `${verb} Dossier persistant` });
  await row.hover();
  if (await toggle('Replier').count()) await toggle('Replier').click();
  await row.hover(); await toggle('Déplier').click();
  await expect(sidebar.getByText('Enfant persistant')).toBeVisible();
  // Screen readers hear the state, not only the label.
  await expect(toggle('Replier')).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(sidebar.getByText('Enfant persistant')).toBeVisible();
  await row.hover(); await toggle('Replier').click();
  await page.reload();
  await row.hover();
  await expect(toggle('Déplier')).toBeVisible();
  await expect(sidebar.getByText('Enfant persistant')).toHaveCount(0);
});

test('a page reopens where it was being read, also after a reload', async ({ page }) => {
  const other = (await (await page.request.post('/api/pages', { data: { title: 'Page courte', icon: '', parent: null, favorite: false, cover: '', content: 'Court', trashed: false } })).json()) as { id: string };
  const long = await createDocument(page, Array.from({ length: 120 }, (_, i) => `Paragraphe ${i + 1}`).join('\n\n'), 'Page longue');
  const scroller = page.locator('.main-scroll');
  await scroller.evaluate(element => { element.scrollTop = 1500; });
  await page.waitForTimeout(100);
  await page.goto(`/#${encodeURIComponent(other.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Page courte');
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(0);
  await page.goto(`/#${encodeURIComponent(long.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Page longue');
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(1500);
  await page.reload();
  await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(1500);
});

test('the help lists shortcuts by theme, and block shortcuts it names work', async ({ page }) => {
  const created = await createDocument(page, 'Un\n\nDeux');
  await page.getByRole('button', { name: 'Afficher l’aide' }).click();
  const help = page.locator('.shortcut-groups');
  const mac = process.platform === 'darwin';
  await expect(help.locator('section', { hasText: 'Blocs' }).locator('.shortcut-row', { hasText: 'Liste à puces' }).locator('kbd')).toHaveText(mac ? '⌘ Maj 8' : 'Ctrl Maj 5');
  await expect(help.locator('section', { hasText: 'Blocs' }).locator('.shortcut-row', { hasText: 'Liste numérotée' }).locator('kbd')).toHaveText(mac ? '⌘ Maj 7' : 'Ctrl Maj 6');
  await expect(help.locator('h3')).toHaveText(['Navigation', 'Texte', 'Blocs', 'Raccourcis Markdown', 'Historique']);
  await expect(help.locator('.shortcut-row', { hasText: 'Coller sans mise en forme' }).locator('kbd')).toHaveText(/(⌘|Ctrl) Maj V/);
  await page.getByRole('button', { name: 'Fermer la fenêtre', exact: true }).click();
  await page.locator('.prose > p', { hasText: 'Un' }).click();
  await page.waitForTimeout(100);
  await page.keyboard.press(mac ? 'Meta+Shift+8' : 'Control+Shift+5');
  await page.locator('.prose > p', { hasText: 'Deux' }).click();
  await page.waitForTimeout(100);
  await page.keyboard.press(mac ? 'Meta+Shift+7' : 'Control+Shift+6');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('- Un\n\n1. Deux');
});

test('Home greets, shows the pages opened lately and opens them', async ({ page }) => {
  const second = (await (await page.request.post('/api/pages', { data: { title: 'Lue ensuite', icon: '📘', parent: null, favorite: false, cover: '', content: 'B', trashed: false } })).json()) as { id: string };
  const first = await createDocument(page, 'Contenu A', 'Lue en premier');
  await page.goto(`/#${encodeURIComponent(second.id)}`);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Lue ensuite');
  await page.getByRole('button', { name: 'Accueil', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^(Bonjour|Bon après-midi|Bonsoir)$/);
  const cards = page.locator('.home-card .home-card-title');
  await expect(cards.nth(0)).toHaveText('Lue ensuite');
  await expect(cards.nth(1)).toHaveText('Lue en premier');
  await page.locator('.home-card', { hasText: 'Lue en premier' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Lue en premier');
  await expect(page.locator('.home')).toHaveCount(0);
  expect(first.id).toBeTruthy();
});

test('Home lists the coming week of database dates, soonest first', async ({ page }) => {
  const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('sv-SE'); };
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const database = await post({ title: 'Échéances accueil', database: { properties: [{ id: 'due', name: 'Échéance', type: 'date' }, { id: 'status', name: 'Statut', type: 'status' }] } });
  await post({ title: 'Trop fini', parent: database.id, values: { due: day(2), status: 'Terminé' } });
  await post({ title: 'Rendu demain', parent: database.id, values: { due: day(1) } });
  await post({ title: 'Réunion du jour', parent: database.id, values: { due: `${day(0)}T09:30` } });
  await post({ title: 'Trop tard', parent: database.id, values: { due: day(-2) } });
  await post({ title: 'Trop loin', parent: database.id, values: { due: day(20) } });
  await createDocument(page, 'X', 'Départ accueil');
  await page.getByRole('button', { name: 'Accueil', exact: true }).click();
  const items = page.locator('section[aria-labelledby="home-upcoming"] .home-list button');
  await expect(items.filter({ hasText: /Réunion du jour|Rendu demain|Trop/ })).toHaveText([/^Réunion du jourAujourd’hui 09:30 · Échéance$/, /^Rendu demainDemain · Échéance$/]);
});

test('a cover can be an imported image or an image link', async ({ page }) => {
  const created = await createDocument(page, 'Texte', 'Page à couverture');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.getByRole('button', { name: 'Ajouter une couverture' }).click();
  await page.locator('.cover-menu input[type=file]').setInputFiles({ name: 'banniere.png', mimeType: 'image/png', buffer: png });
  const image = page.locator('.page-cover.cover-image img');
  await expect(image).toHaveAttribute('src', /^\/attachments\/[0-9a-f]{12}-banniere\.png$/);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const stored = async () => (await (await page.request.get('/api/pages')).json() as { id: string; cover: string }[]).find(p => p.id === created.id)!.cover;
  expect(await stored()).toMatch(/^attachments\/[0-9a-f]{12}-banniere\.png$/);

  await page.getByRole('button', { name: 'Changer la couverture' }).first().click();
  const link = page.getByLabel('Lien de l’image de couverture');
  await link.fill('javascript:alert(1)'); await link.press('Enter');
  await expect(link).toHaveAttribute('aria-invalid', 'true');
  await link.fill('https://exemple.fr/ciel.jpg'); await link.press('Enter');
  await expect(image).toHaveAttribute('src', 'https://exemple.fr/ciel.jpg');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(await stored()).toBe('https://exemple.fr/ciel.jpg');
});

test('a cover image is moved in its band by dragging or with the keyboard, and keeps its place', async ({ page }) => {
  const created = await createDocument(page, 'Texte', 'Page à cadrer');
  // A tall PNG drawn in the page: SVG files are served as downloads, never shown as a cover.
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 800;
    const context = canvas.getContext('2d')!; context.fillStyle = '#9bc'; context.fillRect(0, 0, 400, 400); context.fillStyle = '#cb9'; context.fillRect(0, 400, 400, 400);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.getByRole('button', { name: 'Ajouter une couverture' }).click();
  await page.locator('.cover-menu input[type=file]').setInputFiles({ name: 'haute.png', mimeType: 'image/png', buffer: png });
  const image = page.locator('.page-cover.cover-image img');
  await expect(image).toHaveCSS('object-position', '50% 50%');
  await page.locator('.page-cover').hover();
  await page.getByRole('button', { name: 'Repositionner' }).click();
  await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalHeight)).toBe(800);
  const box = (await image.boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 40); await page.mouse.down(); await page.mouse.move(box.x + 300, box.y + 160, { steps: 4 }); await page.mouse.up();
  const slider = page.getByLabel('Position verticale de la couverture');
  const dragged = Number(await slider.inputValue());
  expect(dragged).toBeLessThan(50);
  await slider.press('ArrowRight');
  await expect(image).toHaveCSS('object-position', `50% ${dragged + 1}%`);
  await page.getByRole('button', { name: 'Terminé' }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await (await page.request.get('/api/pages')).json() as { id: string; coverPosition: number }[]).find(p => p.id === created.id)!.coverPosition).toBe(dragged + 1);
  await page.reload();
  await expect(image).toHaveCSS('object-position', `50% ${dragged + 1}%`);
});

test('weeks can start on Sunday in date pickers and calendars', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('combobox', { name: 'Premier jour de la semaine' }).selectOption('sunday');
  await page.getByRole('button', { name: 'Fermer la fenêtre', exact: true }).click();
  const database = (await (await page.request.post('/api/pages', { data: { title: 'Semaine dimanche', icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, database: { properties: [{ id: 'jour', name: 'Jour', type: 'date' }] } } })).json()) as { id: string };
  const host = (await (await page.request.post('/api/pages', { data: { title: 'Vue dimanche', icon: '', parent: null, favorite: false, cover: '', content: `::database-view{src=${database.id} layout=calendar}`, trashed: false } })).json()) as { id: string };
  await page.goto(`/#${encodeURIComponent(host.id)}`);
  await page.reload();
  const view = page.locator('.fm-database-view');
  await expect(view.locator('.database-calendar-weekday').first()).toHaveText('dim.');
  const first = await view.locator('.database-calendar-day').first().getAttribute('data-day');
  expect(new Date(`${first}T00:00:00`).getDay()).toBe(0);
});

test('a block dropped on a page of the sidebar moves into that page', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fotion-sidebar-sections', JSON.stringify({ private: { collapsed: false, show: 10000, sort: 'manual' } })));
  const target = (await (await page.request.post('/api/pages', { data: { title: 'Destination du bloc', icon: '', parent: null, favorite: false, cover: '', content: 'Déjà là', trashed: false } })).json()) as { id: string };
  const source = await createDocument(page, 'Reste\n\nÀ déplacer', 'Source du bloc');
  await page.locator('.prose > p', { hasText: 'À déplacer' }).hover();
  const grip = page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true });
  const from = (await grip.boundingBox())!, row = page.locator(`.sidebar .page-row[data-page-id="${target.id}"]`);
  await row.scrollIntoViewIfNeeded();
  const to = (await row.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await expect(row).toHaveClass(/block-drop-page/);
  await page.mouse.up();
  await expect(page.locator('.prose > p')).toHaveText(['Reste']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; content: string }[];
  expect(pages.find(p => p.id === target.id)!.content.trim()).toBe('Déjà là\n\nÀ déplacer');
  expect(pages.find(p => p.id === source.id)!.content.trim()).toBe('Reste');

  // With ⌥/Alt held on release, the block is copied: it stays here too.
  await page.locator('.prose > p', { hasText: 'Reste' }).hover();
  const again = (await grip.boundingBox())!;
  await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2); await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.keyboard.down('Alt'); await page.mouse.up(); await page.keyboard.up('Alt');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const after = await (await page.request.get('/api/pages')).json() as { id: string; content: string }[];
  expect(after.find(p => p.id === target.id)!.content.trim()).toBe('Déjà là\n\nÀ déplacer\n\nReste');
  await expect(page.locator('.prose > p')).toHaveText(['Reste']);
});

test('dragging a block of a multi-block selection moves the whole selection in its order', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fotion-sidebar-sections', JSON.stringify({ private: { collapsed: false, show: 10000, sort: 'manual' } })));
  const target = (await (await page.request.post('/api/pages', { data: { title: 'Reçoit la sélection', icon: '', parent: null, favorite: false, cover: '', content: 'Début', trashed: false } })).json()) as { id: string };
  const created = await createDocument(page, 'Un\n\nDeux\n\nTrois\n\nQuatre');
  const lines = page.locator('.prose > p');
  await lines.nth(1).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Deux');
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveText(['Deux', 'Trois']);
  await lines.nth(1).hover();
  const grip = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!;
  const last = (await lines.nth(3).boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(last.x + 40, last.y + last.height - 2, { steps: 10 });
  await page.mouse.up();
  await expect(lines).toHaveText(['Un', 'Quatre', 'Deux', 'Trois']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('Un\n\nQuatre\n\nDeux\n\nTrois');

  // The selection dropped on a sidebar page goes there whole, in order.
  await lines.nth(2).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Deux');
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveText(['Deux', 'Trois']);
  await lines.nth(2).hover();
  const handle = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!;
  const row = page.locator(`.sidebar .page-row[data-page-id="${target.id}"]`);
  await row.scrollIntoViewIfNeeded();
  const to = (await row.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2); await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(lines).toHaveText(['Un', 'Quatre']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; content: string }[];
  expect(pages.find(p => p.id === target.id)!.content.trim()).toBe('Début\n\nDeux\n\nTrois');
});

test('a block dropped on the right side of another one makes two columns', async ({ page }) => {
  const created = await createDocument(page, 'Un\n\nDeux\n\nTrois');
  const lines = page.locator('.prose > p');
  await lines.nth(2).hover();
  const grip = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!;
  const first = (await lines.nth(0).boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(first.x + first.width - 20, first.y + first.height / 2, { steps: 12 });
  await expect(page.locator('.block-drop-line.vertical')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.prose .fm-column')).toHaveText(['Un', 'Trois']);
  await expect(page.locator('.prose > p')).toHaveText(['Deux']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('::::columns\n:::column\nUn\n:::\n:::column\nTrois\n:::\n::::\n\nDeux');
});

test('a block dropped in the middle of a callout goes inside it', async ({ page }) => {
  const created = await createDocument(page, '> [!NOTE]\n> Première ligne\n>\n> Deuxième ligne\n>\n> Troisième ligne\n\nÀ ranger');
  await page.locator('.prose > p', { hasText: 'À ranger' }).hover();
  const grip = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!;
  const callout = (await page.locator('.prose aside').boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(callout.x + callout.width / 3, callout.y + callout.height / 2, { steps: 12 });
  await expect(page.locator('.block-drop-line.inside')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.prose aside p').last()).toHaveText('À ranger');
  // Only the empty line the editor keeps after a block ending the page stays outside.
  await expect(page.locator('.prose > p')).toHaveText(['']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('> [!NOTE]\n> Première ligne\n>\n> Deuxième ligne\n>\n> Troisième ligne\n>\n> À ranger');
});

test('a block dropped on the lower half of a block of a column goes below it', async ({ page }) => {
  const created = await createDocument(page, '::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::\n\nMobile');
  await page.locator('.prose > p', { hasText: 'Mobile' }).hover();
  const grip = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!;
  const left = (await page.locator('.prose .fm-column').first().boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2); await page.mouse.down();
  await page.mouse.move(left.x + left.width / 2, left.y + left.height * 0.7, { steps: 12 });
  await expect(page.locator('.block-drop-line')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.prose .fm-column').first().locator('p')).toHaveText(['Gauche', 'Mobile']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(content.trim()).toBe('::::columns\n:::column\nGauche\n\nMobile\n:::\n:::column\nDroite\n:::\n::::');
});

test('modals keep Tab inside, close on Escape and give focus back to what opened them', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Mon espace');
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('.modal'));
  const sidebar = page.getByRole('complementary', { name: 'Navigation principale' });
  for (const opener of [page.getByRole('button', { name: 'Paramètres', exact: true }), page.getByRole('button', { name: 'Afficher l’aide', exact: true }), sidebar.getByRole('button', { name: /^Rechercher/ })]) {
    const name = await opener.textContent();
    await opener.focus(); await page.keyboard.press('Enter');
    await expect(page.locator('.modal')).toBeVisible();
    // The modal focuses its first control on the next frame.
    await expect.poll(inside).toBe(true);
    for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) { await page.keyboard.press(key); expect(await inside(), `${name} ${key}`).toBe(true); }
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
});

test('a click outside a menu only closes it; Escape closes it and gives focus back', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Mon espace');
  const home = page.getByRole('complementary', { name: 'Navigation principale' }).getByRole('button', { name: 'Accueil', exact: true });
  const box = (await home.boundingBox())!;
  const options = page.getByRole('button', { name: 'Options de la page' });
  await options.click();
  await expect(page.locator('.kit-menu')).toHaveCount(1);
  // The click lands on « Accueil » behind the menu: it closes the menu, it does not open Home.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.kit-menu')).toHaveCount(0);
  await expect(page.locator('.home')).toHaveCount(0);
  await options.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.kit-menu')).toHaveCount(0);
  await expect(options).toBeFocused();
});

test('Escape on the block menu gives the caret back to the text', async ({ page }) => {
  const created = await createDocument(page, 'Bonjour');
  await page.locator('.prose p').first().click(); await page.waitForTimeout(100);
  await page.keyboard.press('End'); await page.waitForTimeout(50);
  await page.keyboard.press('ControlOrMeta+/');
  await expect(page.locator('.block-menu')).toBeVisible();
  await page.locator('.block-menu').getByRole('menuitem', { name: 'Transformer en' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.block-menu')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await page.keyboard.type(' !');
  await expect(page.locator('.prose p').first()).toHaveText('Bonjour !');
  // The slash menu too: Escape closes it, the text typed next lands in the paragraph.
  await page.keyboard.type(' /ti');
  await expect(page.locator('.slash-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.slash-menu')).toHaveCount(0);
  await page.keyboard.type('ret');
  await expect(page.locator('.prose p').first()).toHaveText('Bonjour ! /tiret');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(created.id).toBeTruthy();
});

test('a link to a page in the trash offers to restore it, then opens it', async ({ page }) => {
  const trashed = (await (await page.request.post('/api/pages', { data: { title: 'Page jetée', icon: '', parent: null, favorite: false, cover: '', content: 'Contenu sauvé', trashed: true } })).json()) as { id: string };
  await createDocument(page, `::link-to-page{page=${trashed.id}}`, 'Page qui pointe');
  const link = page.locator('.prose a').first();
  await expect(link).toHaveClass(/mention-unavailable/);
  await link.click();
  const toast = page.getByRole('status').filter({ hasText: 'Cette page est dans la corbeille.' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Restaurer' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Page jetée');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const stored = (await (await page.request.get('/api/pages')).json() as { id: string; trashed: boolean }[]).find(p => p.id === trashed.id)!;
  expect(stored.trashed).toBe(false);
});

test('a page goes to the trash with its sub-pages and comes back with them', async ({ page }) => {
  const parent = await createDocument(page, 'Parent', 'Dossier jeté');
  const child = (await (await page.request.post('/api/pages', { data: { title: 'Sous-page jetée', icon: '', parent: parent.id, favorite: false, cover: '', content: '', trashed: false } })).json()) as { id: string };
  await page.reload();
  const trashedOf = async () => Object.fromEntries((await (await page.request.get('/api/pages')).json() as { id: string; trashed: boolean }[]).filter(p => p.id === parent.id || p.id === child.id).map(p => [p.id === parent.id ? 'parent' : 'child', p.trashed]));
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer', exact: true }).click();
  await expect.poll(trashedOf).toEqual({ parent: true, child: true });
  // The trash lists the top of the subtree only; a search still finds the sub-page.
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  const list = page.locator('.trash-list');
  await expect(list.getByText('Dossier jeté')).toBeVisible();
  await expect(list.getByText('Sous-page jetée')).toHaveCount(0);
  await page.locator('.modal input').first().fill('Sous-page jetée');
  await expect(list.getByText('Sous-page jetée')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto(`/#${encodeURIComponent(parent.id)}`);
  await page.getByRole('status').getByRole('button', { name: 'Restaurer' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Dossier jeté');
  await expect.poll(trashedOf).toEqual({ parent: false, child: false });
});

test('duplicating a page copies its sub-pages, keeping their structure', async ({ page }) => {
  const parent = await createDocument(page, 'Racine', 'Classeur à copier');
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const child = await post({ title: 'Chapitre', parent: parent.id, content: 'Texte du chapitre' });
  await post({ title: 'Section', parent: child.id });
  await post({ title: 'Brouillon jeté', parent: parent.id, trashed: true });
  // The page links to its chapter: in the copy, the link must lead to the copied chapter.
  const current = (await (await page.request.get('/api/pages')).json() as { id: string; version: string }[]).find(p => p.id === parent.id)!;
  await page.request.put(`/api/pages/${parent.id}`, { data: { ...current, content: `Racine\n\n::link-to-page{page=${child.id}}` } });
  await page.reload();
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitem', { name: 'Dupliquer' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Classeur à copier (copie)');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; title: string; parent: string | null; content: string; trashed: boolean }[];
  const copy = pages.find(p => p.title === 'Classeur à copier (copie)')!;
  const chapters = pages.filter(p => p.parent === copy.id);
  expect(chapters.map(p => p.title)).toEqual(['Chapitre']);
  expect(chapters[0].content.trim()).toBe('Texte du chapitre');
  expect(pages.filter(p => p.parent === chapters[0].id).map(p => p.title)).toEqual(['Section']);
  expect(pages.filter(p => p.parent === parent.id).map(p => p.title).sort()).toEqual(['Brouillon jeté', 'Chapitre']);
  expect(copy.content).toContain(`::link-to-page{page=${chapters[0].id}}`);
  expect(pages.find(p => p.id === parent.id)!.content).toContain(`::link-to-page{page=${child.id}}`);
});

test('several Markdown files import at once and their relative links lead to each other', async ({ page }) => {
  await createDocument(page, 'Départ', 'Avant import multiple');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles([
    { name: 'Sommaire importé.md', mimeType: 'text/markdown', buffer: Buffer.from('Voir [le détail](Détail%20importé.md) et [aussi](./Détail importé.md).') },
    { name: 'Détail importé.md', mimeType: 'text/markdown', buffer: Buffer.from('# Détail\n\nTexte du détail.') },
    { name: 'Vide.csv', mimeType: 'text/csv', buffer: Buffer.from('Nom\n') },
  ]);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Sommaire importé');
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText(['Vide.csvCe fichier CSV ne contient aucune ligne.']);
  await page.keyboard.press('Escape');
  await page.locator('.prose a', { hasText: 'le détail' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Détail importé');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; title: string; content: string }[];
  const detail = pages.find(p => p.title === 'Détail importé')!, summary = pages.find(p => p.title === 'Sommaire importé')!;
  expect(summary.content).toContain(`[le détail](./${encodeURIComponent(detail.id)})`);
  expect(summary.content).toContain(`[aussi](./${encodeURIComponent(detail.id)})`);
});

test('a folder imports with its sub-folders, attachments and relative links', async ({ page }, info) => {
  const { mkdirSync, writeFileSync } = await import('node:fs'), { join } = await import('node:path');
  const root = join(info.outputPath('dossier'), 'Carnet');
  mkdirSync(join(root, 'Notes'), { recursive: true }); mkdirSync(join(root, 'img'), { recursive: true });
  writeFileSync(join(root, 'Notes', 'Jour du dossier.md'), '![Photo](../img/photo%20plage.png)\n\nVoir [la suite](Suite%20du%20dossier.md "Suite").');
  writeFileSync(join(root, 'Notes', 'Suite du dossier.md'), 'La suite.');
  writeFileSync(join(root, 'img', 'photo plage.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  await createDocument(page, 'Départ', 'Avant import de dossier');
  await page.getByLabel('Importer un dossier').setInputFiles(root);
  // The import opens the folder's page once every file is in.
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Carnet');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; title: string; content: string }[];
  const day = pages.find(p => p.title === 'Jour du dossier')!, next = pages.find(p => p.title === 'Suite du dossier')!;
  expect(day.content).toMatch(/!\[Photo\]\(attachments\/[0-9a-f]{12}-photo plage\.png\)|!\[Photo\]\(attachments\/[0-9a-f]{12}-photo-plage\.png\)/);
  expect(day.content).toContain(`[la suite](./${encodeURIComponent(next.id)})`);
  // Folders became pages: Carnet ▸ Notes ▸ the two notes.
  const all = pages as unknown as { id: string; title: string; parent: string | null }[];
  // Found through the hierarchy: other scenarios of the run also make pages titled « Notes ».
  const carnet = all.find(p => p.title === 'Carnet')!, notes = all.find(p => p.title === 'Notes' && p.parent === carnet.id)!;
  expect(notes).toBeTruthy();
  expect(all.filter(p => p.parent === notes.id).map(p => p.title).sort()).toEqual(['Jour du dossier', 'Suite du dossier']);
});

test('a Notion export ZIP imports with its hierarchy, without Notion ids or repeated titles', async ({ page }) => {
  const { deflateRawSync } = await import('node:zlib');
  const zip = (entries: [string, string][]) => {
    const locals: Buffer[] = [], central: Buffer[] = []; let offset = 0;
    for (const [path, text] of entries) {
      const name = Buffer.from(path, 'utf8'), data = Buffer.from(text, 'utf8'), body = deflateRawSync(data);
      const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
      const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(0x0800, 8); head.writeUInt16LE(8, 10); head.writeUInt32LE(body.length, 20); head.writeUInt32LE(data.length, 24); head.writeUInt16LE(name.length, 28); head.writeUInt32LE(offset, 42);
      locals.push(local, name, body); central.push(head, name); offset += 30 + name.length + body.length;
    }
    const dir = Buffer.concat(central), end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, dir, end]);
  };
  const a = '0123456789abcdef0123456789abcdef', b = 'fedcba9876543210fedcba9876543210';
  const archive = zip([
    [`Export Notion/Projets Notion ${a}.md`, `# Projets Notion\n\nVoir [Tâche](Projets%20Notion%20${a}/T%C3%A2che%20import%C3%A9e%20${b}.md).`],
    [`Export Notion/Projets Notion ${a}/Tâche importée ${b}.md`, '# Tâche importée\n\nÀ faire.'],
    // A Notion database: the rows' values as CSV, each row's page in the folder of the same name.
    [`Export Notion/Suivi Notion ${b}.csv`, 'Name,Statut\nRelire,Fait\n'],
    [`Export Notion/Suivi Notion ${b}_all.csv`, 'Name,Statut\nRelire,Fait\n'],
    [`Export Notion/Suivi Notion ${b}/Relire ${a}.md`, '# Relire\n\nStatut: Fait\n\nNotes de relecture.'],
  ]);
  await createDocument(page, 'Départ', 'Avant import Notion');
  await page.locator('input[type=file][accept*=".zip"]').setInputFiles({ name: 'Export.zip', mimeType: 'application/zip', buffer: archive });
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Export Notion');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; title: string; parent: string | null; content: string }[];
  const top = pages.find(p => p.title === 'Export Notion')!, projects = pages.find(p => p.title === 'Projets Notion')!, task = pages.find(p => p.title === 'Tâche importée')!;
  expect(projects.parent).toBe(top.id);
  expect(task.parent).toBe(projects.id);
  expect(projects.content.trim()).toBe(`Voir [Tâche](./${encodeURIComponent(task.id)}).`);
  expect(task.content.trim()).toBe('À faire.');
  const tracking = pages.filter(p => p.title === 'Suivi Notion');
  expect(tracking).toHaveLength(1);
  const rows = pages.filter(p => p.parent === tracking[0].id);
  expect(rows.map(p => p.title)).toEqual(['Relire']);
  expect(rows[0].content.trim()).toBe('Notes de relecture.');
});

test('a page exports with its sub-pages and images as a ZIP that imports back', async ({ page }) => {
  const parent = await createDocument(page, 'Racine', 'Dossier exporté');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const image = await (await page.request.post('/api/attachments', { headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'pixel.png' }, data: png })).json() as { path: string };
  const child = (await (await page.request.post('/api/pages', { data: { title: 'Annexe exportée', icon: '', parent: parent.id, favorite: false, cover: '', content: `![](${image.path})`, trashed: false } })).json()) as { id: string };
  const current = (await (await page.request.get('/api/pages')).json() as { id: string }[]).find(p => p.id === parent.id)!;
  await page.request.put(`/api/pages/${parent.id}`, { data: { ...current, content: `Voir [l’annexe](./${encodeURIComponent(child.id)})` } });
  await page.reload();
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Exporter avec les sous-pages (.zip)' }).click()]);
  expect(download.suggestedFilename()).toBe('Dossier exporté.zip');
  const { readFile } = await import('node:fs/promises');
  const bytes = await readFile((await download.path())!);
  const { readZip } = await import('../../engine/pages/zip');
  const files = await readZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer);
  expect(files.map(f => f.path).sort()).toEqual([image.path, 'Dossier exporté.md', 'Dossier exporté/Annexe exportée.md'].sort());
  const text = (path: string) => new TextDecoder().decode(files.find(f => f.path === path)!.bytes);
  expect(text('Dossier exporté.md')).toContain('[l’annexe](Dossier%20export%C3%A9/Annexe%20export%C3%A9e.md)');
  expect(text('Dossier exporté/Annexe exportée.md')).toContain(`![](../${image.path})`);
  expect(files.find(f => f.path === image.path)!.bytes.length).toBe(png.length);

  // The archive imports back: same hierarchy, the link and the image still lead where they should.
  await page.locator('input[type=file][accept*=".zip"]').setInputFiles({ name: 'Dossier exporté.zip', mimeType: 'application/zip', buffer: bytes });
  const all = async () => await (await page.request.get('/api/pages')).json() as { id: string; title: string; parent: string | null; content: string }[];
  // Done once a second « Annexe exportée » exists and the relinked page is saved.
  await expect.poll(async () => (await all()).filter(p => p.title === 'Annexe exportée').length).toBe(2);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await all();
  const copies = pages.filter(p => p.title === 'Dossier exporté' && p.id !== parent.id);
  const annex = pages.find(p => p.title === 'Annexe exportée' && copies.some(copy => copy.id === p.parent))!;
  expect(annex).toBeTruthy();
  expect(annex.content).toMatch(/!\[\]\(attachments\/[0-9a-f]{12}-pixel\.png\)/);
  expect(copies.find(copy => copy.id === annex.parent)!.content).toContain(`(./${encodeURIComponent(annex.id)})`);
});

test('the whole workspace exports from the settings as one ZIP', async ({ page }) => {
  await page.request.post('/api/pages', { data: { title: 'Jetée de l’espace', icon: '', parent: null, favorite: false, cover: '', content: '', trashed: true } });
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Mon espace');
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter (.zip)' }).click()]);
  expect(download.suggestedFilename()).toBe('Espace Fotion.zip');
  const bytes = await (await import('node:fs/promises')).readFile((await download.path())!);
  const { readZip } = await import('../../engine/pages/zip');
  const paths = (await readZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer)).map(f => f.path);
  expect(paths).toContain('Mon espace.md');
  expect(paths).toContain('Premiers pas.md');
  expect(paths.some(path => path.includes('Jetée de l’espace'))).toBe(false);
  // Exported again without changes: the very same archive.
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  const [again] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter (.zip)' }).click()]);
  expect((await (await import('node:fs/promises')).readFile((await again.path())!)).equals(bytes)).toBe(true);
});

test('plain text and HTML files import as pages', async ({ page }) => {
  await createDocument(page, 'Départ', 'Avant import texte');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles([
    { name: 'Brut importé.txt', mimeType: 'text/plain', buffer: Buffer.from('* pas une puce\r\n# pas un titre\r\n\r\nFin') },
    { name: 'Page web importée.html', mimeType: 'text/html', buffer: Buffer.from('<html><head><style>p{color:red}</style><script>alert(1)</script></head><body><h2>Section</h2><p>Du <strong>gras</strong>.</p><ul><li>un</li></ul></body></html>') },
  ]);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Brut importé');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { title: string; content: string }[];
  const text = pages.find(p => p.title === 'Brut importé')!.content, html = pages.find(p => p.title === 'Page web importée')!.content;
  expect(text).toContain('\\* pas une puce');
  expect(text).not.toMatch(/^# /m);
  expect(text).toContain('Fin');
  expect(html).toContain('## Section');
  expect(html).toContain('Du **gras**.');
  expect(html).toContain('- un');
  expect(html).not.toMatch(/alert|color:red/);
});

test('a Word file imports with its headings, bold, italic and lists', async ({ page }) => {
  const { writeZip } = await import('../../engine/pages/zip');
  const w = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  const xml = w([
    '<w:p><w:pPr><w:pStyle w:val="Titre1"/></w:pPr><w:r><w:t>Chapitre Word</w:t></w:r></w:p>',
    '<w:p><w:r><w:t xml:space="preserve">Du </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>gras</w:t></w:r><w:r><w:t xml:space="preserve">, de l’</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>italique</w:t></w:r><w:r><w:rPr><w:b w:val="0"/></w:rPr><w:t xml:space="preserve"> &amp; &lt;rien&gt;.</w:t></w:r></w:p>',
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>premier</w:t></w:r></w:p>',
    '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>second</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Fin.</w:t></w:r></w:p>',
  ].join(''));
  const docx = Buffer.from(writeZip([{ path: '[Content_Types].xml', bytes: new TextEncoder().encode('<Types/>') }, { path: 'word/document.xml', bytes: new TextEncoder().encode(xml) }]));
  await createDocument(page, 'Départ', 'Avant import Word');
  await page.locator('input[type=file][accept*=".docx"]').setInputFiles({ name: 'Rapport Word.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Rapport Word');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = ((await (await page.request.get('/api/pages')).json()) as { title: string; content: string }[]).find(p => p.title === 'Rapport Word')!.content;
  expect(content).toBe('# Chapitre Word\n\nDu **gras**, de l’*italique* & &lt;rien>.\n\n- premier\n- second\n\nFin.');
});

test('a block turns into a page: its text becomes the title, a toggle body the page, a link takes its place', async ({ page }) => {
  const doc = await createDocument(page, 'Idée à creuser\n\n<details>\n<summary>Plan détaillé</summary>\n\nÉtape **une**\n\n</details>\n\nFin', 'Page source');
  const turn = async (block: import('@playwright/test').Locator) => {
    await block.hover();
    await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Options du bloc' });
    await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
    await menu.getByRole('menuitem', { name: 'Page', exact: true }).click();
  };
  await turn(page.locator('.prose > p').first());
  await expect(page.locator('.prose > p').first()).toHaveText('Fin');
  await turn(page.locator('.prose > details, .prose > [data-type=toggle]').first());
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await (await page.request.get('/api/pages')).json() as { id: string; title: string; parent: string | null; content: string }[];
  const idea = pages.find(p => p.title === 'Idée à creuser')!, plan = pages.find(p => p.title === 'Plan détaillé')!;
  expect(idea.parent).toBe(doc.id);
  expect(idea.content).toBe('');
  expect(plan.parent).toBe(doc.id);
  expect(plan.content.trim()).toBe('Étape **une**');
  const source = pages.find(p => p.id === doc.id)!.content;
  expect(source).toContain(`::link-to-page{page=${idea.id}}`);
  expect(source).toContain(`::link-to-page{page=${plan.id}}`);
  expect(source).not.toContain('Plan détaillé');
  expect(source.trim().endsWith('Fin')).toBe(true);

  // And back: the plan's link becomes a toggle again; the page goes to the trash.
  const link = page.locator('.prose > *').nth(1);
  await link.hover();
  await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  await page.getByRole('menu', { name: 'Options du bloc' }).getByRole('menuitem', { name: 'Réintégrer la page ici' }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect.poll(async () => ((await (await page.request.get('/api/pages')).json()) as { id: string; content: string; trashed: boolean }[]).find(p => p.id === doc.id)!.content)
    .toBe(`::link-to-page{page=${idea.id}}\n\n<details>\n<summary>Plan détaillé</summary>\n\nÉtape **une**\n\n</details>\n\nFin`);
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; trashed: boolean }[]).find(p => p.id === plan.id)!.trashed).toBe(true);
});

test('favourites reorder by drag without moving the pages in the tree, and keep their order after reload', async ({ page }) => {
  const tag = Date.now().toString(36);
  for (const name of ['Alpha', 'Bêta']) await page.request.post('/api/pages', { data: { title: `${name} ${tag}`, icon: '', parent: null, favorite: true, cover: '', content: '', trashed: false } });
  await page.goto('/');
  const favorites = page.getByRole('region', { name: 'Favoris' }).locator('.page-row', { hasText: tag });
  // Two pages without an order: whichever comes first, the drag puts the second above it.
  await expect(favorites).toHaveCount(2);
  const [first, second] = (await favorites.allTextContents()).map(text => text.trim());
  const before = await (await page.request.get('/api/pages')).json() as { title: string; order?: number; parent: string | null }[];
  await favorites.nth(1).dragTo(favorites.first(), { targetPosition: { x: 20, y: 2 } });
  await expect(favorites).toHaveText([second, first]);
  // The files are untouched: the tree order stays as it was.
  const after = await (await page.request.get('/api/pages')).json() as { title: string; order?: number; parent: string | null }[];
  expect(after.filter(p => p.title.includes(tag)).map(p => [p.title, p.order, p.parent])).toEqual(before.filter(p => p.title.includes(tag)).map(p => [p.title, p.order, p.parent]));
  await page.reload();
  await expect(page.getByRole('region', { name: 'Favoris' }).locator('.page-row', { hasText: tag })).toHaveText([second, first]);
});

test('find in page highlights matches, steps through them and selects the current one on Escape', async ({ page }) => {
  await createDocument(page, 'Un **renard** brun.\n\nLe Renard saute.\n\nFin du renard');
  await page.locator('.prose > p').first().click();
  await page.keyboard.press('ControlOrMeta+f');
  const bar = page.getByRole('search', { name: 'Rechercher dans la page' });
  await expect(bar.getByRole('textbox')).toBeFocused();
  await page.keyboard.type('renard');
  await expect(page.locator('.prose .find-match')).toHaveCount(3);
  await expect(bar.locator('.find-count')).toHaveText('1/3');
  await page.keyboard.press('Enter');
  await expect(bar.locator('.find-count')).toHaveText('2/3');
  await expect(page.locator('.prose .find-match-current')).toHaveText('Renard');
  await page.keyboard.press('Shift+Enter'); await page.keyboard.press('Shift+Enter');
  await expect(bar.locator('.find-count')).toHaveText('3/3');
  await page.screenshot({ path: test.info().outputPath('find-in-page.png') });
  await bar.getByRole('textbox').fill('loup');
  await expect(bar.locator('.find-count')).toHaveText('Aucun résultat');
  await bar.getByRole('textbox').fill('renard');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.prose .find-match')).toHaveCount(0);
  // The current occurrence (the second) is selected: typing replaces it (once ProseMirror has resynced its focus).
  await page.waitForTimeout(100);
  await page.keyboard.type('chat');
  await expect(page.locator('.prose > p').nth(1)).toHaveText('Le chat saute.');
});

test('a search result found in the text opens at its words, selected and in view', async ({ page }) => {
  const tag = Date.now().toString(36);
  const filler = Array.from({ length: 60 }, (_, n) => `Paragraphe de remplissage ${n}.`).join('\n\n');
  await page.request.post('/api/pages', { data: { title: `Longue ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: `${filler}\n\nIci se cache le mot aiguille${tag} tout en bas.`, trashed: false } });
  await page.goto('/');
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Rechercher une page' });
  await dialog.getByLabel('Rechercher').fill(`aiguille${tag}`);
  // The result is listed before Enter (a large vault from the other scenarios takes a moment to load).
  await expect(dialog.locator('.search-results button').first()).toContainText(`Longue ${tag}`);
  await dialog.getByLabel('Rechercher').press('Enter');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Longue ${tag}`);
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(`aiguille${tag}`);
  await expect(page.locator('.prose p', { hasText: `aiguille${tag}` })).toBeInViewport();
});

test('a page restores from the trash to a chosen place', async ({ page }) => {
  const tag = Date.now().toString(36);
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const home = await post({ title: `Nouveau foyer ${tag}` });
  const lost = await post({ title: `Égarée ${tag}`, trashed: true });
  await page.goto('/');
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  await page.getByRole('dialog', { name: 'Corbeille' }).getByRole('button', { name: `Restaurer ailleurs Égarée ${tag}` }).click();
  await page.getByLabel('Rechercher une destination').fill(`Nouveau foyer ${tag}`);
  await page.locator('.move-destinations button', { hasText: `Nouveau foyer ${tag}` }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Page déplacée' })).toBeVisible();
  const pages: { id: string; parent: string | null; trashed: boolean }[] = await (await page.request.get('/api/pages')).json();
  expect(pages.find(p => p.id === lost.id)).toMatchObject({ parent: home.id, trashed: false });
});

test('a trashed page previews read-only from the trash, with restore and delete in a banner', async ({ page }) => {
  const tag = Date.now().toString(36);
  const thrown = (await (await page.request.post('/api/pages', { data: { title: `Jetée ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: 'Texte gardé', trashed: true } })).json()) as { id: string };
  await page.goto('/');
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  await page.getByRole('button', { name: `Prévisualiser Jetée ${tag}` }).click();
  const banner = page.getByRole('region', { name: 'Page dans la corbeille' });
  await expect(banner).toContainText('Cette page est dans la corbeille.');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Jetée ${tag}`);
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toHaveAttribute('contenteditable', 'false');
  await page.screenshot({ path: test.info().outputPath('trash-preview.png') });
  await expect(page.getByRole('button', { name: 'Ajouter une sous-page', exact: true })).toHaveCount(0);
  await banner.getByRole('button', { name: 'Restaurer la page' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toHaveAttribute('contenteditable', 'true');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; trashed: boolean }[]).find(p => p.id === thrown.id)!.trashed).toBe(false);

  // Thrown away again, then deleted for good from the banner: another page opens.
  await page.request.put(`/api/pages/${thrown.id}`, { data: { ...((await (await page.request.get('/api/pages')).json()) as { id: string }[]).find(p => p.id === thrown.id), trashed: true } });
  await page.reload();
  await page.getByRole('button', { name: 'Corbeille', exact: true }).click();
  await page.getByRole('button', { name: `Prévisualiser Jetée ${tag}` }).click();
  await banner.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.getByRole('dialog', { name: 'Corbeille' }).getByRole('button', { name: 'Oui, supprimer cette page' }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.getByLabel('Titre de la page', { exact: true })).not.toHaveValue(`Jetée ${tag}`);
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string }[]).some(p => p.id === thrown.id)).toBe(false);
});

test('a page dragged onto the trash or the favourites goes there, with an explicit notice', async ({ page }) => {
  const tag = Date.now().toString(36);
  // A negative order puts them first: the section only shows its first pages, and other scenarios add many.
  const post = async (title: string, order: number) => (await (await page.request.post('/api/pages', { data: { title, icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, order } })).json()) as { id: string };
  const thrown = await post(`À jeter ${tag}`, -2), starred = await post(`À aimer ${tag}`, -1);
  await page.goto('/');
  const row = (title: string) => page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: title });
  const stored = async (id: string) => ((await (await page.request.get('/api/pages')).json()) as { id: string; trashed: boolean; favorite: boolean }[]).find(p => p.id === id)!;

  await row(`À jeter ${tag}`).dragTo(page.getByRole('button', { name: 'Corbeille', exact: true }));
  const notice = page.getByRole('status');
  await expect(notice).toContainText(`« À jeter ${tag} » déplacée dans la corbeille`);
  await expect.poll(async () => (await stored(thrown.id)).trashed).toBe(true);
  await notice.getByRole('button', { name: 'Annuler' }).click();
  await expect.poll(async () => (await stored(thrown.id)).trashed).toBe(false);

  await row(`À aimer ${tag}`).dragTo(page.getByRole('region', { name: 'Favoris' }).locator('.section-label'));
  await expect(page.getByRole('status')).toContainText(`« À aimer ${tag} » ajoutée aux favoris`);
  await expect(page.getByRole('region', { name: 'Favoris' }).locator('.page-row', { hasText: `À aimer ${tag}` })).toBeVisible();
  await expect.poll(async () => (await stored(starred.id)).favorite).toBe(true);
});

test('dragging a page over a folded page unfolds it after a moment, to drop among its sub-pages', async ({ page }) => {
  const tag = Date.now().toString(36);
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const moving = await post({ title: `Voyageuse ${tag}`, order: -3 });
  const folder = await post({ title: `Dossier plié ${tag}`, order: -2 });
  const inner = await post({ title: `Intérieur ${tag}`, parent: folder.id });
  await page.goto('/');
  const tree = page.getByRole('region', { name: 'Privé' });
  await expect(tree.locator('.page-row', { hasText: `Intérieur ${tag}` })).toHaveCount(0);
  const from = (await tree.locator('.page-row', { hasText: `Voyageuse ${tag}` }).boundingBox())!;
  const over = (await tree.locator('.page-row', { hasText: `Dossier plié ${tag}` }).boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(over.x + 40, over.y + over.height / 2, { steps: 6 });
  // Held over the middle of the folded row: it unfolds.
  for (let i = 0; i < 6; i++) { await page.waitForTimeout(200); await page.mouse.move(over.x + 41 + (i % 2), over.y + over.height / 2); }
  const innerRow = tree.locator('.page-row', { hasText: `Intérieur ${tag}` });
  await expect(innerRow).toBeVisible();
  const target = (await innerRow.boundingBox())!;
  await page.mouse.move(target.x + 40, target.y + target.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => ((await (await page.request.get('/api/pages')).json()) as { id: string; parent: string | null }[]).find(p => p.id === moving.id)!.parent).toBe(inner.id);
});

test('hovering a page mention shows a preview card of that page, which opens it', async ({ page }) => {
  const tag = Date.now().toString(36);
  const target = (await (await page.request.post('/api/pages', { data: { title: `Cible ${tag}`, icon: '🎯', parent: null, favorite: false, cover: '', content: 'Première ligne de la cible.\n\nSeconde ligne.', trashed: false } })).json()) as { id: string };
  await createDocument(page, `Voir [Cible ${tag}](./${encodeURIComponent(target.id)} "fotion:page") et [lien simple](./${encodeURIComponent(target.id)}).`);
  await page.locator('.prose a.page-mention').hover();
  const card = page.getByRole('button', { name: `Aperçu de Cible ${tag}` });
  await expect(card).toBeVisible();
  await expect(card).toContainText('🎯');
  await expect(card).toContainText('Première ligne de la cible.');
  await page.screenshot({ path: test.info().outputPath('page-hover.png') });
  await page.locator('.prose p').hover({ position: { x: 2, y: 2 } });
  await page.mouse.move(5, 500);
  await expect(card).toHaveCount(0);
  await page.locator('.prose a', { hasText: 'lien simple' }).hover();
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Cible ${tag}`);
});

test('the caret stays where it was after a save, a block move and a conversion', async ({ page }) => {
  await createDocument(page, 'Premier\n\nSecond');
  const lines = page.locator('.prose > *');
  await page.locator('.prose > p').nth(1).click(); await page.keyboard.press('End');
  await page.keyboard.type(' bloc');
  // Saved on the way: typing goes on where it was.
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.keyboard.type(' sauvé');
  await expect(lines.nth(1)).toHaveText('Second bloc sauvé');
  // Moved up with the keyboard: the caret moves with the block.
  await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
  await expect(lines.first()).toHaveText('Second bloc sauvé');
  await page.keyboard.type(' puis monté');
  await expect(lines.first()).toHaveText('Second bloc sauvé puis monté');
  // Turned into a heading from the block menu: the caret is back in the text, at its place.
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
  await lines.first().hover();
  await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  const menu = page.getByRole('menu', { name: 'Options du bloc' });
  await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
  await menu.getByRole('menuitem', { name: 'Titre 1', exact: true }).click();
  await expect(page.locator('.prose > h1')).toHaveCount(1);
  await page.waitForTimeout(100);
  await page.keyboard.type('#');
  await expect(page.locator('.prose > h1')).toHaveText('S#econd bloc sauvé puis monté');
});

test('undo takes back typing, then a slash conversion, then the new line, one step at a time', async ({ page }) => {
  await createDocument(page, 'Un');
  // ProseMirror places the caret a moment after the click: End before that would act on the old position.
  await page.locator('.prose > p').first().click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await page.keyboard.type('/titre1'); await page.waitForTimeout(200); await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  await page.keyboard.type('Titre');
  await expect(page.locator('.prose > h1')).toHaveText('Titre');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > h1')).toHaveText('');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > h1')).toHaveCount(0);
  await expect(page.locator('.prose > p')).toHaveText(['Un', '/titre1']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > p')).toHaveText(['Un', '']);
});

test('undo right after a Markdown shortcut gives back the typed characters', async ({ page }) => {
  await createDocument(page, 'Un');
  await page.locator('.prose > p').first().click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  // The rule applies on the closing « ** »: undo right then.
  await page.keyboard.type(' **gras**');
  await expect(page.locator('.prose strong')).toHaveText('gras');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose strong')).toHaveCount(0);
  await expect(page.locator('.prose > p').first()).toHaveText('Un **gras**');
  // A block shortcut too: « # » then space makes a heading; undo leaves the « # » typed.
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await page.keyboard.type('# ');
  await expect(page.locator('.prose > h1')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > h1')).toHaveCount(0);
  await expect(page.locator('.prose > p').nth(1)).toHaveText('# ');
  // Without a shortcut just before, undo is the ordinary undo.
  await page.keyboard.type('suite');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > p').nth(1)).not.toContainText('suite');
});

/**
 * Long frames (over 100 ms) while typing 10 keys in the first paragraph of the open page. Measured against a tiny page
 * just before, so a busy machine slows both alike; a regression adds one per key.
 */
async function slowKeys(page: import('@playwright/test').Page) {
  await page.locator('.prose > p').first().click({ position: { x: 5, y: 5 } }); await page.waitForTimeout(300);
  await page.evaluate(() => { const w = window as unknown as { long: number[] }; w.long = []; new PerformanceObserver(list => { for (const entry of list.getEntries()) w.long.push(entry.duration); }).observe({ type: 'longtask' }); });
  await page.keyboard.type('abcdefghij');
  await expect(page.locator('.prose > p').first()).toContainText('abcdefghij');
  return page.evaluate(() => (window as unknown as { long: number[] }).long.filter(duration => duration > 100).length);
}

test('typing in one paragraph of 120 000 characters does not block on every key', async ({ page }) => {
  test.setTimeout(90_000);
  await createDocument(page, 'Court', 'Témoin court');
  const baseline = await slowKeys(page);
  await createDocument(page, Array.from({ length: 6000 }, (_, i) => `mot${i} **gras** et`).join(' '), 'Bloc très long');
  expect(await slowKeys(page)).toBeLessThanOrEqual(baseline + 3);
});

test('typing on a page of 3 000 paragraphs does not block on every key', async ({ page }) => {
  test.setTimeout(90_000);
  await createDocument(page, 'Court', 'Témoin court');
  const baseline = await slowKeys(page);
  // Before: ~160 ms of blocking on each key (the search index re-read the whole page).
  const content = Array.from({ length: 3000 }, (_, n) => `Paragraphe **${n}** avec un [lien](https://example.com/${n}) et du texte.`).join('\n\n');
  await createDocument(page, content, 'Très longue page');
  await page.locator('.prose > p').nth(2999).waitFor();
  expect(await slowKeys(page)).toBeLessThanOrEqual(baseline + 3);
});

test('a vault that cannot be read says so and retries, instead of showing an empty workspace', async ({ page }) => {
  let fail = true;
  await page.route('**/api/pages', route => fail && route.request().method() === 'GET' ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Disque indisponible' }) }) : route.fallback());
  await page.goto('/');
  const alert = page.getByRole('alert').filter({ hasText: 'Impossible d’ouvrir votre espace.' });
  await expect(alert).toBeVisible();
  await expect(page.getByText('Une page blanche, mille possibilités.')).toHaveCount(0);
  fail = false;
  await alert.getByRole('button', { name: 'Réessayer' }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByLabel('Titre de la page', { exact: true })).not.toHaveValue('');
});

test('restoring a version shows its progress, blocks closing meanwhile, then brings the old text back', async ({ page }) => {
  const created = await createDocument(page, 'Version un', 'Page versionnée');
  const current = (await (await page.request.get('/api/pages')).json() as { id: string }[]).find(p => p.id === created.id)!;
  await page.request.put(`/api/pages/${created.id}`, { data: { ...current, content: 'Version deux' } });
  await page.reload();
  await expect(page.locator('.prose')).toHaveText('Version deux');
  await page.getByRole('button', { name: 'Historique de la page' }).click();
  const dialog = page.locator('.history-dialog');
  await dialog.getByRole('navigation', { name: 'Versions enregistrées' }).getByRole('button').first().click();
  await expect(dialog.getByRole('region', { name: 'Aperçu de la version' })).toContainText('Version un');
  // The restore answers slowly: meanwhile the dialog says so and cannot be closed.
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/restore', async route => { await held; await route.fallback(); });
  await dialog.getByRole('button', { name: 'Restaurer cette version' }).click();
  await expect(dialog.getByRole('button', { name: 'Restauration…' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Fermer la fenêtre' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.prose')).toHaveText('Version un');
  await expect(page.getByRole('status')).toContainText('Version restaurée');
  // The text it replaced is not lost: it is in the history and can be brought back in turn.
  const versions = await (await page.request.get(`/api/pages/${created.id}/history`)).json() as { version: string }[];
  const texts = await Promise.all(versions.map(async v => ((await (await page.request.get(`/api/pages/${created.id}/history/${v.version}`)).json()) as { page: { content: string } }).page.content));
  expect(texts.map(t => t.trim())).toContain('Version deux');
});

test('undo in the title takes back the last run of typing, redo brings it back, and the page text is untouched', async ({ page }) => {
  await createDocument(page, 'Texte', 'Titre initial');
  const title = page.getByLabel('Titre de la page', { exact: true });
  await title.click(); await page.keyboard.press('End');
  await page.keyboard.type(' modifié');
  await page.waitForTimeout(900);
  await page.keyboard.type(' encore');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveValue('Titre initial modifié');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveValue('Titre initial');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(title).toHaveValue('Titre initial');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(title).toHaveValue('Titre initial modifié');
  await expect(page.locator('.prose')).toHaveText('Texte');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { title: string }[]).some(p => p.title === 'Titre initial modifié')).toBe(true);
});

test('undo outside the text takes back an icon change, redo gives it again', async ({ page }) => {
  const created = await createDocument(page, 'Contenu', 'Icône annulable');
  const icon = page.getByRole('button', { name: 'Changer l’icône de la page' });
  await expect(icon).toHaveText('📝');
  await icon.click();
  const picker = page.getByRole('dialog', { name: 'Icône de la page' });
  await picker.getByLabel('Filtrer les emojis').fill('fusee');
  await picker.getByRole('button', { name: 'Icône 🚀', exact: true }).click();
  await expect(icon).toHaveText('🚀');
  await page.locator('body').click({ position: { x: 900, y: 600 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(icon).toHaveText('📝');
  await expect(page.getByRole('status')).toContainText('Modification annulée');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(icon).toHaveText('🚀');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; icon: string }[]).find(p => p.id === created.id)!.icon).toBe('🚀');
  // Inside the text, ⌘Z stays the text's own undo: the icon is left alone.
  await page.locator('.prose p').click(); await page.keyboard.press('ControlOrMeta+z');
  await expect(icon).toHaveText('🚀');
});

test('a mixed selection shows bold as not pressed; bold applies to all, then removes from all; marks combine', async ({ page }) => {
  await createDocument(page, 'un **deux** trois');
  await page.locator('.prose p').click(); await page.waitForTimeout(100);
  await page.keyboard.press('ControlOrMeta+a');
  const toolbar = page.getByRole('toolbar', { name: 'Mise en forme' });
  const bold = toolbar.getByRole('button', { name: 'Gras' }), italic = toolbar.getByRole('button', { name: 'Italique' });
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
  await bold.click();
  await expect(page.locator('.prose p')).toHaveJSProperty('innerHTML', '<strong>un deux trois</strong>');
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await italic.click();
  await expect(bold).toHaveAttribute('aria-pressed', 'true');
  await expect(italic).toHaveAttribute('aria-pressed', 'true');
  await bold.click();
  await expect(page.locator('.prose p')).toHaveJSProperty('innerHTML', '<em>un deux trois</em>');
  await expect(bold).toHaveAttribute('aria-pressed', 'false');
});

test('IME composition, composed emoji and right-to-left text are typed and kept as they should', async ({ page }) => {
  const created = await createDocument(page, 'مرحبا بالعالم\n\nDébut');
  // The Arabic line ends on the right edge of the text column, the French one starts on the left.
  const edge = async (index: number) => page.locator('.prose p').nth(index).evaluate(p => { const range = document.createRange(); range.selectNodeContents(p); const text = range.getBoundingClientRect(), box = p.getBoundingClientRect(); return { left: text.left - box.left, right: box.right - text.right }; });
  expect((await edge(0)).right).toBeLessThan(6);
  expect((await edge(0)).left).toBeGreaterThan(100);
  expect((await edge(1)).left).toBeLessThan(6);
  await page.locator('.prose p').nth(1).click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  // A Japanese input method: only the committed text is inserted, not the steps of the composition.
  const cdp = await page.context().newCDPSession(page);
  for (const text of ['に', 'にほ', 'にほん']) await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await cdp.send('Input.insertText', { text: '日本' });
  await expect(page.locator('.prose p').nth(1)).toHaveText('Début日本');
  // A family emoji (several code points joined) goes with one Backspace.
  await page.keyboard.type(' 👩‍👩‍👧!');
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await expect(page.locator('.prose p').nth(1)).toHaveText('Début日本 ');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === created.id)!.content).toBe('مرحبا بالعالم\n\nDébut日本');
});

test('back to a page puts the caret where it was left, ready to type', async ({ page }) => {
  const tag = Date.now().toString(36);
  const other = (await (await page.request.post('/api/pages', { data: { title: `Ailleurs ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: 'Autre page', trashed: false, order: -5 } })).json()) as { id: string };
  await createDocument(page, 'Alpha bêta gamma', `Départ ${tag}`);
  await page.locator('.prose p').click(); await page.waitForTimeout(100);
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Ailleurs ${tag}` }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Ailleurs ${tag}`);
  await page.getByRole('button', { name: 'Page précédente' }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Départ ${tag}`);
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await page.keyboard.type('X');
  await expect(page.locator('.prose p')).toHaveText('AlphaX bêta gamma');
  expect(other.id).toBeTruthy();
});

test('a deep page folds its breadcrumb: first ancestor, « … » with the middle ones, last ancestor', async ({ page }) => {
  const tag = Date.now().toString(36);
  let parent: string | null = null;
  for (const level of ['Niveau 1', 'Niveau 2', 'Niveau 3', 'Niveau 4']) {
    parent = ((await (await page.request.post('/api/pages', { data: { title: `${level} ${tag}`, icon: '', parent, favorite: false, cover: '', content: '', trashed: false } })).json()) as { id: string }).id;
  }
  const deep = (await (await page.request.post('/api/pages', { data: { title: `Profonde ${tag}`, icon: '', parent, favorite: false, cover: '', content: 'Texte', trashed: false } })).json()) as { id: string };
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), deep.id);
  await page.goto('/');
  const crumbs = page.locator('.breadcrumb');
  await expect(crumbs.locator('button')).toHaveText([new RegExp(`Niveau 1 ${tag}`), '…', new RegExp(`Niveau 4 ${tag}`)]);
  await crumbs.getByRole('button', { name: 'Pages parentes masquées' }).click();
  const menu = page.getByRole('menu', { name: 'Pages parentes' });
  await expect(menu.getByRole('menuitem')).toHaveText([new RegExp(`Niveau 2 ${tag}`), new RegExp(`Niveau 3 ${tag}`)]);
  await menu.getByRole('menuitem', { name: new RegExp(`Niveau 2 ${tag}`) }).click();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Niveau 2 ${tag}`);
  await expect(crumbs.locator('button')).toHaveText([new RegExp(`Niveau 1 ${tag}`)]);
});

test('« Mes fichiers » lists the attachments no page uses any more, without deleting them', async ({ page }) => {
  const tag = Date.now().toString(36);
  const upload = async (name: string, body: string) => (await (await page.request.post('/api/attachments', { headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': `${name}-${tag}.txt` }, data: Buffer.from(`${body} ${tag}`) })).json()) as { path: string };
  const used = await upload('utilise', 'gardé'), unused = await upload('orphelin', 'oublié');
  await createDocument(page, `Voir [le fichier](${used.path})`);
  await page.getByRole('button', { name: 'Mes fichiers' }).click();
  const region = page.getByRole('region', { name: 'Fichiers inutilisés' });
  await expect(region.getByRole('link', { name: `orphelin-${tag}.txt` })).toBeVisible();
  await expect(region.getByRole('link', { name: `utilise-${tag}.txt` })).toHaveCount(0);
  expect((await page.request.get(`/${unused.path}`)).ok()).toBe(true);
});

test('changes made to the files by another app show up when the window comes back to the front', async ({ page }) => {
  const tag = Date.now().toString(36);
  const created = await createDocument(page, 'Texte de Fotion', `Suivie ${tag}`);
  const stored = async () => (await (await page.request.get('/api/pages')).json()) as { id: string; title: string; content: string; version: string }[];
  const focus = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  // Another app (Obsidian) edits the open page and adds one: back in Fotion, both are there.
  const current = (await stored()).find(p => p.id === created.id)!;
  await page.request.put(`/api/pages/${created.id}`, { data: { ...current, content: 'Texte changé ailleurs' } });
  const added = (await (await page.request.post('/api/pages', { data: { title: `Ajoutée ailleurs ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, order: -9 } })).json()) as { id: string; version: string };
  await focus();
  await expect(page.locator('.prose')).toHaveText('Texte changé ailleurs');
  await expect(page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Ajoutée ailleurs ${tag}` })).toBeVisible();
  // Its file removed outside (straight from the disk, as Obsidian would): gone from the sidebar.
  const { readdirSync, existsSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const vault = readdirSync(tmpdir()).filter(name => name.startsWith('fotion-browser-test-')).map(name => join(tmpdir(), name)).find(dir => existsSync(join(dir, added.id)))!;
  rmSync(join(vault, added.id));
  await focus();
  await expect(page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Ajoutée ailleurs ${tag}` })).toHaveCount(0);
  // Text being typed here and not yet saved is not replaced by the disk.
  const again = (await stored()).find(p => p.id === created.id)!;
  await page.request.put(`/api/pages/${created.id}`, { data: { ...again, content: 'Encore changé ailleurs' } });
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.type(' et ici');
  await focus();
  await expect(page.locator('.prose')).toHaveText('Texte changé ailleurs et ici');
});

test('a file edited on disk while Fotion stays in front shows its new text', async ({ page }) => {
  const created = await createDocument(page, 'Texte d’origine', 'Surveillée');
  const { readdirSync, existsSync, readFileSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const file = readdirSync(tmpdir()).filter(name => name.startsWith('fotion-browser-test-')).map(name => join(tmpdir(), name, created.id)).find(path => existsSync(path))!;
  writeFileSync(file, readFileSync(file, 'utf8').replace('Texte d’origine', 'Texte écrit par Obsidian'));
  await expect(page.locator('.prose')).toHaveText('Texte écrit par Obsidian');
});

test('a page renamed on disk by another app stays open under its new name, its sub-pages still under it', async ({ page }) => {
  const tag = Date.now().toString(36);
  const created = await createDocument(page, `Contenu unique ${tag}`, `Avant renommage ${tag}`);
  const child = (await (await page.request.post('/api/pages', { data: { title: `Enfant ${tag}`, icon: '', parent: created.id, favorite: false, cover: '', content: '', trashed: false } })).json()) as { id: string };
  const { readdirSync, existsSync, renameSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const vault = readdirSync(tmpdir()).filter(name => name.startsWith('fotion-browser-test-')).map(name => join(tmpdir(), name)).find(dir => existsSync(join(dir, created.id)))!;
  renameSync(join(vault, created.id), join(vault, `Renommée ${tag}.md`));
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#${encodeURIComponent(`Renommée ${tag}.md`)}`);
  await expect(page.locator('.prose')).toHaveText(`Contenu unique ${tag}`);
  await expect.poll(async () => ((await (await page.request.get('/api/pages')).json()) as { id: string; parent: string | null }[]).find(p => p.id === child.id)?.parent).toBe(`Renommée ${tag}.md`);
});

test('two tabs editing the same page: the later save does not overwrite the first, it says so', async ({ page, context }) => {
  const created = await createDocument(page, 'Base commune', 'Deux onglets');
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByLabel('Titre de la page', { exact: true })).toHaveValue('Deux onglets');
  // Both tabs start typing before either has saved.
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await other.locator('.prose p').click(); await other.waitForTimeout(100); await other.keyboard.press('End');
  await page.keyboard.type(' premier');
  await other.keyboard.type(' second');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect(other.getByRole('alert')).toBeVisible();
  const saved = ((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(saved).toBe('Base commune premier');
  // The second tab keeps its text and offers to export it.
  await expect(other.locator('.prose')).toHaveText('Base commune second');
  await expect(other.getByRole('button', { name: 'Exporter ma copie' })).toBeVisible();
  // The save keeps failing, so the copy is this tab's text, not the file on disk.
  const [download] = await Promise.all([other.waitForEvent('download'), other.getByRole('button', { name: 'Exporter ma copie' }).click()]);
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(text).toContain('title: "Deux onglets"');
  expect(text.trimEnd().endsWith('Base commune second')).toBe(true);
});

test('a tab shows at once what another tab saved', async ({ page, context }) => {
  const tag = Date.now().toString(36);
  await createDocument(page, 'Texte partagé', `Synchronisée ${tag}`);
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.locator('.prose')).toHaveText('Texte partagé');
  await page.bringToFront();
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.type(' complété');
  await page.getByLabel('Titre de la page', { exact: true }).fill(`Synchronisée ${tag} bis`);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  // Side by side, without coming back to the front: the server's announce is enough.
  await expect(other.locator('.prose')).toHaveText('Texte partagé complété');
  await expect(other.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Synchronisée ${tag} bis`);
});

test('unfolding a page in one tab unfolds it in the other', async ({ page, context }) => {
  const tag = Date.now().toString(36);
  const parent = (await (await page.request.post('/api/pages', { data: { title: `Dossier partagé ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, order: -9 } })).json()) as { id: string };
  await page.request.post('/api/pages', { data: { title: `Dedans ${tag}`, icon: '', parent: parent.id, favorite: false, cover: '', content: '', trashed: false } });
  await page.goto('/');
  const other = await context.newPage();
  await other.goto('/');
  const inside = other.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Dedans ${tag}` });
  await expect(inside).toHaveCount(0);
  await page.bringToFront();
  await page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Dossier partagé ${tag}` }).hover();
  await page.getByRole('button', { name: `Déplier Dossier partagé ${tag}` }).click();
  await expect(page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Dedans ${tag}` })).toBeVisible();
  await expect(inside).toBeVisible();
});

test('a full disk keeps the text: the error says so, the draft survives a reload, « Réessayer » saves it', async ({ page }) => {
  const created = await createDocument(page, 'Avant', 'Disque plein');
  let full = true;
  await page.route(`**/api/pages/${encodeURIComponent(created.id)}`, route => full && route.request().method() === 'PUT' ? route.fulfill({ status: 507, contentType: 'application/json', body: JSON.stringify({ error: 'Espace disque insuffisant.' }) }) : route.fallback());
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.type(' après');
  const alert = page.getByRole('alert').filter({ hasText: 'Espace disque insuffisant.' });
  await expect(alert).toBeVisible();
  await expect(page.locator('.prose')).toHaveText('Avant après');
  // Closed and reopened while the disk is still full: the draft is back.
  await page.reload();
  await expect(page.locator('.prose')).toHaveText('Avant après');
  full = false;
  await page.getByRole('button', { name: 'Réessayer' }).first().click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === created.id)!.content).toBe('Avant après');
});

test('an operation writing several files that fails halfway loses nothing and finishes on retry', async ({ page }) => {
  const tag = Date.now().toString(36);
  const parent = (await (await page.request.post('/api/pages', { data: { title: `Parent partiel ${tag}`, icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, order: -9 } })).json()) as { id: string };
  const child = (await (await page.request.post('/api/pages', { data: { title: `Enfant partiel ${tag}`, icon: '', parent: parent.id, favorite: false, cover: '', content: '', trashed: false } })).json()) as { id: string };
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), parent.id);
  await page.goto('/');
  let fail = true;
  await page.route(`**/api/pages/${encodeURIComponent(child.id)}`, route => fail && route.request().method() === 'PUT' ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Écriture interrompue.' }) }) : route.fallback());
  // Trashing the parent writes both files; the child's write fails.
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Écriture interrompue.' })).toBeVisible();
  const stored = async () => (await (await page.request.get('/api/pages')).json()) as { id: string; trashed: boolean }[];
  expect((await stored()).find(p => p.id === child.id)!.trashed).toBe(false);
  fail = false;
  await page.getByRole('alert').filter({ hasText: 'Écriture interrompue.' }).getByRole('button', { name: 'Réessayer' }).click({ timeout: 5000 });
  await expect.poll(async () => (await stored()).filter(p => [parent.id, child.id].includes(p.id)).map(p => p.trashed), { timeout: 8000 }).toEqual([true, true]);
});

test('a page whose file name holds #, %, ? and accents opens, saves and keeps its address', async ({ page }) => {
  const tag = Date.now().toString(36);
  const start = await createDocument(page, 'Départ');
  const { readdirSync, existsSync, writeFileSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path');
  const vault = readdirSync(tmpdir()).filter(name => name.startsWith('fotion-browser-test-')).map(name => join(tmpdir(), name)).find(dir => existsSync(join(dir, start.id)))!;
  const id = `Notes #1 100% ? été ${tag}.md`;
  writeFileSync(join(vault, id), `---\ntitle: "Signes ${tag}"\norder: -9\n---\n\nTexte signé\n`);
  const row = page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: `Signes ${tag}` });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('.prose')).toHaveText('Texte signé');
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.type(' et modifié');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Signes ${tag}`);
  await expect(page.locator('.prose')).toHaveText('Texte signé et modifié');
});

test('Enter at the end of a toggle title: a first block inside when open, a new toggle below when closed', async ({ page }) => {
  await createDocument(page, '<details>\n<summary>Plier</summary>\n\nCorps\n\n</details>\n\nFin');
  const summary = page.locator('.prose details > summary').first();
  await summary.click({ position: { x: 60, y: 8 } }); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.press('Enter'); await page.keyboard.type('Premier');
  await expect(page.locator('.prose details').first().locator(':scope > :not(summary)')).toHaveText(['Premier', 'Corps']);
  // Closed, Enter makes a toggle of its own under it.
  await page.locator('.prose details').first().evaluate(details => { (details as HTMLDetailsElement).open = false; });
  await summary.click({ position: { x: 60, y: 8 } }); await page.waitForTimeout(100); await page.keyboard.press('End');
  await page.keyboard.press('Enter'); await page.keyboard.type('Suivant');
  await expect(page.locator('.prose details > summary')).toHaveText(['Plier', 'Suivant']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
});

test('a table pasted from Google Docs becomes a table with its bold and italic, and nothing foreign is written', async ({ page }) => {
  const created = await createDocument(page, 'Début');
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End'); await page.keyboard.press('Enter');
  const gdocs = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><div dir="ltr" align="left"><table style="border:none;border-collapse:collapse;"><colgroup><col width="100"><col width="100"></colgroup><tbody><tr><td style="border:solid #000 1pt;"><p dir="ltr"><span style="font-weight:700;">Nom</span></p></td><td><p dir="ltr"><span>Prix</span></p></td></tr><tr><td><p dir="ltr"><span>Pain</span></p></td><td><p dir="ltr"><span style="font-style:italic;">2</span></p></td></tr></tbody></table></div></b>';
  await page.evaluate(html => { const data = new DataTransfer(); data.setData('text/html', html); data.setData('text/plain', 'Nom\tPrix\nPain\t2'); document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, gdocs);
  await expect(page.locator('.prose table td')).toHaveText(['Nom', 'Prix', 'Pain', '2']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = ((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  expect(saved).toContain('<strong>Nom</strong>');
  expect(saved).toContain('<em>2</em>');
  // Reading direction is styling only: never written (it once leaked as dir="auto" into saved tables).
  expect(saved).not.toMatch(/\sdir=|style="font-|docs-internal/);
});

test('blocks copied in one Fotion window paste whole in another; the plain text copied is Markdown', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const source = '> [!NOTE]\n> Un **encadré**\n\n<details>\n<summary>Plier</summary>\n\nCorps\n\n</details>\n\n::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::\n\n- [ ] tâche\n\nFin';
  const a = await (await page.request.post('/api/pages', { data: { title: 'Presse-papiers source', icon: '', parent: null, favorite: false, cover: '', content: source, trashed: false } })).json() as { id: string };
  const b = await (await page.request.post('/api/pages', { data: { title: 'Presse-papiers cible', icon: '', parent: null, favorite: false, cover: '', content: 'Cible', trashed: false } })).json() as { id: string };
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), a.id);
  await page.goto('/');
  await page.locator('.prose p').last().click(); await page.waitForTimeout(100);
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  // What another app (Obsidian, a text editor) receives as plain text: the Markdown itself.
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
  const other = await context.newPage();
  await other.addInitScript(id => localStorage.setItem('fotion-active', id), b.id);
  await other.goto('/');
  await other.locator('.prose p').click(); await other.waitForTimeout(100); await other.keyboard.press('End'); await other.keyboard.press('Enter');
  await other.keyboard.press('ControlOrMeta+v');
  await expect(other.locator('.prose .fm-column')).toHaveCount(2);
  await expect(other.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === b.id)!.content).toBe(`Cible\n\n${source}`);
});

test('a passage pasted from Word keeps its heading, emphasis and lists, as real lists', async ({ page }) => {
  const created = await createDocument(page, 'Début');
  await page.locator('.prose p').click(); await page.waitForTimeout(100); await page.keyboard.press('End'); await page.keyboard.press('Enter');
  const item = (id: string, marker: string, text: string) => `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:${id} level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>${text}<o:p></o:p></p>`;
  const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body lang=FR><!--StartFragment--><h1>Titre Word<o:p></o:p></h1><p class=MsoNormal><b>Gras</b> et <i>italique</i><o:p></o:p></p>${item('l0', '·', 'Premier')}${item('l0', '·', 'Second')}${item('l1', '1.', 'Un')}${item('l1', '2.', 'Deux')}<!--EndFragment--></body></html>`;
  await page.evaluate(html => { const data = new DataTransfer(); data.setData('text/html', html); data.setData('text/plain', 'Titre Word'); document.querySelector('.ProseMirror')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }, word);
  await expect(page.locator('.prose ol li')).toHaveText(['Un', 'Deux']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await (await page.request.get('/api/pages')).json()) as { id: string; content: string }[]).find(p => p.id === created.id)!.content).toBe('Début\n\n# Titre Word\n\n**Gras** et *italique*\n\n- Premier\n- Second\n\n1. Un\n2. Deux');
});

test('no request leaves for another site before the reader agrees (embeds, videos, bookmarks)', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', request => { const host = new URL(request.url()).hostname; if (!['127.0.0.1', 'localhost'].includes(host) && !request.url().startsWith('data:')) outside.push(request.url()); });
  // Nothing outside is really reached during the test.
  await page.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.fulfill({ status: 204, body: '' }));
  await createDocument(page, 'Avant\n\n::video{src="https://www.youtube.com/watch?v=dQw4w9WgXcQ"}\n\n::embed{url=https://example.com/carte}\n\n::bookmark{url=https://example.com title="Exemple"}\n\nAprès', 'Sans requête');
  await expect(page.locator('.prose .media-consent')).toHaveCount(2);
  await page.waitForTimeout(800);
  expect(outside).toEqual([]);
  // Once the reader agrees, that one block loads.
  await page.locator('.prose .fm-video .media-consent').click();
  await expect.poll(() => outside.some(url => url.includes('youtube'))).toBe(true);
  expect(outside.every(url => url.includes('youtube'))).toBe(true);
});

test('a page exports as standard Markdown: Fotion blocks become links or their content', async ({ page }) => {
  await createDocument(page, 'Avant\n\n::video{src="https://www.youtube.com/watch?v=x"}\n\n::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::', 'Page standard');
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Exporter en Markdown standard' }).click()]);
  expect(download.suggestedFilename()).toBe('Page standard.md');
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(text).toBe('# 📝 Page standard\n\nAvant\n\n[Vidéo](https://www.youtube.com/watch?v=x)\n\nGauche\n\nDroite\n');
});

test('exporting a page gives its whole file: cover and properties kept in the front matter', async ({ page }) => {
  const created = await createDocument(page, 'Corps', 'Export complet');
  // The cover is written on disk outside the editor: the export must read it from the file.
  expect((await page.request.put(`/api/pages/${encodeURIComponent(created.id)}`, { data: { ...created, cover: 'sage' } })).ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Export complet');
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Exporter', exact: true }).click()]);
  const text = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  expect(text).toContain('cover: sage');
  expect(text).toContain('title: Export complet');
  expect(text.trimEnd().endsWith('Corps')).toBe(true);
});

test('every « Transformer en » shortcut from every block type keeps the text, and its formatting outside code (FN-056)', async ({ page }) => {
  test.setTimeout(120_000);
  const types = ['P', 'H1', 'H2', 'H3', 'UL[data-type=taskList]', 'UL', 'OL', 'DETAILS', 'DIV'];
  // What the block menu greys out too: a toggle keeps a body that lists and code cannot hold.
  const impossible = (a: number, b: number) => (b === 7 && [4, 5, 6, 8].includes(a)) || (a === 7 && [4, 5, 6, 8].includes(b));
  const sources = ['Texte **riche**', '# Texte **riche**', '## Texte **riche**', '### Texte **riche**', '- [ ] Texte **riche**', '- Texte **riche**', '1. Texte **riche**', '<details>\n<summary>Texte **riche**</summary>\n\n</details>', '```\nTexte riche\n```'];
  const failures: string[] = [];
  const first = () => page.locator('.prose > *').first().evaluate(e => e.tagName + (e.getAttribute('data-type') === 'taskList' ? '[data-type=taskList]' : ''));
  for (let a = 0; a < sources.length; a++) {
    await createDocument(page, `${sources[a]}\n\nAprès`, `Conversions ${a}`);
    for (let b = 0; b < types.length; b++) {
      await page.locator('.prose').locator('p, h1, h2, h3, summary, pre').filter({ hasText: 'Texte riche' }).first().click(); await page.waitForTimeout(80);
      await page.keyboard.press('End');
      await page.keyboard.press(`ControlOrMeta+Alt+${b}`);
      const tag = await first(), text = await page.locator('.prose').innerText(), bold = await page.locator('.prose strong').count();
      if (tag !== types[impossible(a, b) ? a : b]) failures.push(`${a}→${b}: ${tag}`);
      if (!/Texte riche[\s\S]*Après/.test(text)) failures.push(`${a}→${b}: texte ${JSON.stringify(text)}`);
      if (a !== 8 && b !== 8 && !bold) failures.push(`${a}→${b}: gras perdu`);
      if (tag === types[a]) continue;
      // One undo brings the block back; if not, that is a failure too, and the page starts again.
      await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(150);
      if (await first() !== types[a] || !/Texte riche/.test(await page.locator('.prose').innerText())) { failures.push(`${a}→${b}: annulation ${await first()}`); await createDocument(page, `${sources[a]}\n\nAprès`, `Conversions ${a}.${b}`); }
    }
  }
  expect(failures).toEqual([]);
});

test('every « Transformer en » of the block menu from every block type keeps the text, or is greyed out (FN-056)', async ({ page }) => {
  test.setTimeout(240_000);
  const labels = ['Texte', 'Titre 1', 'Titre 2', 'Titre 3', 'Liste de tâches', 'Liste à puces', 'Liste numérotée', 'Liste dépliante', 'Code', 'Citation', 'Encadré'];
  const tags = ['P', 'H1', 'H2', 'H3', 'UL[taskList]', 'UL', 'OL', 'DETAILS', 'DIV', 'BLOCKQUOTE', 'CALLOUT'];
  const sources = ['Texte **riche**', '# Texte **riche**', '## Texte **riche**', '### Texte **riche**', '- [ ] Texte **riche**', '- Texte **riche**', '1. Texte **riche**', '<details>\n<summary>Texte **riche**</summary>\n\n</details>', '```\nTexte riche\n```', '> Texte **riche**', '> [!NOTE]\n> Texte **riche**'];
  const failures: string[] = [];
  const first = () => page.locator('.prose > *').first().evaluate(e => e.matches('[data-type=taskList]') ? 'UL[taskList]' : e.matches('.callout, [data-callout], aside') ? 'CALLOUT' : e.tagName);
  const open = async () => {
    await page.locator('.prose > *').first().hover();
    await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Options du bloc' });
    await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
    return menu;
  };
  for (let a = 0; a < sources.length; a++) {
    await createDocument(page, `${sources[a]}\n\nAprès`, `Menu ${a}`);
    for (let b = 0; b < labels.length; b++) {
      if (a === b) continue;
      const item = (await open()).getByRole('menuitem', { name: labels[b], exact: true });
      if (await item.isDisabled()) { await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); failures.push(`${a}→${b}: grisé`); continue; }
      await item.click(); await page.waitForTimeout(100);
      const tag = await first(), text = await page.locator('.prose').innerText(), bold = await page.locator('.prose strong').count();
      if (tag !== tags[b]) failures.push(`${a}→${b}: ${tag}`);
      if (!/Texte riche[\s\S]*Après/.test(text)) failures.push(`${a}→${b}: texte ${JSON.stringify(text.slice(0, 60))}`);
      if (a !== 8 && b !== 8 && !bold) failures.push(`${a}→${b}: gras perdu`);
      await page.getByRole('textbox', { name: 'Contenu de la page' }).focus();
      await page.keyboard.press('ControlOrMeta+z'); await page.waitForTimeout(150);
      if (await first() !== tags[a] || !/Texte riche/.test(await page.locator('.prose').innerText())) { failures.push(`${a}→${b}: annulation ${await first()}`); await createDocument(page, `${sources[a]}\n\nAprès`, `Menu ${a}.${b}`); }
    }
  }
  // Greyed out: only a toggle with a block that cannot hold its body (lists, code, quote, callout), as the shortcuts.
  const greyed = [4, 5, 6, 8, 9, 10].flatMap(x => [`${x}→7: grisé`, `7→${x}: grisé`]);
  expect(failures.filter(f => !greyed.includes(f))).toEqual([]);
  expect(failures.filter(f => f.endsWith('grisé')).sort()).toEqual(greyed.sort());
});

test('blocks of different types turn into one type at once, one undo brings them all back, greyed items say why (FN-057)', async ({ page }) => {
  await createDocument(page, '# Titre **gras**\n\n- Puce\n\n> Citation\n\nFin', 'Plusieurs blocs');
  await page.locator('.prose > h1').click(); await page.waitForTimeout(100);
  await page.keyboard.press('Escape'); await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press('Shift+ArrowDown');
  await expect(page.locator('.prose .block-selected')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+/');
  const menu = page.locator('.block-menu');
  await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
  await menu.getByRole('menuitem', { name: 'Titre 2', exact: true }).click();
  await expect(page.locator('.prose > h2')).toHaveText(['Titre gras', 'Puce', 'Citation']);
  await expect(page.locator('.prose > h2 strong')).toHaveText('gras');
  await page.getByRole('textbox', { name: 'Contenu de la page' }).focus();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.prose > *')).toHaveText(['Titre gras', 'Puce', 'Citation', 'Fin']);
  await expect(page.locator('.prose > h1, .prose > ul, .prose > blockquote')).toHaveCount(3);
  // One block: what cannot be done says why.
  await createDocument(page, '<details>\n<summary>Plier</summary>\n\nCorps\n\n</details>\n\n- Puce', 'Grisés');
  for (const [block, target, reason] of [['.prose > details', 'Liste à puces', 'Une liste dépliante devient du texte ou un titre'], ['.prose > ul', 'Liste dépliante', 'Seuls un texte ou un titre'], ['.prose > ul', 'Page', 'hors d’une liste']] as const) {
    await page.locator(block).first().hover();
    await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
    const options = page.getByRole('menu', { name: 'Options du bloc' });
    await options.getByRole('menuitem', { name: 'Transformer en' }).click();
    const item = options.getByRole('menuitem', { name: target, exact: true });
    await expect(item).toBeDisabled();
    await expect(item).toHaveAttribute('title', new RegExp(reason));
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  }
});

test('each block of a column has its own handle: reached through the gap, it converts, deletes and drags that block', async ({ page }) => {
  const created = await createDocument(page, '::::columns\n:::column\nGauche\n\nSecond\n:::\n:::column\nDroite\n\n- puce\n:::\n::::\n\nFin', 'Poignées en colonnes');
  const content = async () => (await (await page.request.get('/api/pages')).json() as { id: string; content: string }[]).find(p => p.id === created.id)!.content;
  const grip = page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true });
  const reach = async (text: string) => {
    const box = (await page.locator('.prose').getByText(text, { exact: true }).boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + 8); await page.waitForTimeout(80);
    const handle = (await grip.boundingBox())!;
    expect(handle.x).toBeLessThan(box.x); expect(handle.x).toBeGreaterThan(box.x - 60);
    // On the way to it, across the gap between columns, it stays by that block.
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2, { steps: 8 });
    expect(Math.round((await grip.boundingBox())!.x)).toBe(Math.round(handle.x));
    return handle;
  };
  const menu = page.getByRole('menu', { name: 'Options du bloc' });
  await reach('Droite'); await grip.click();
  await menu.getByRole('menuitem', { name: 'Transformer en' }).click();
  await expect(menu.getByRole('menuitem', { name: 'Page', exact: true })).toHaveAttribute('title', /hors d’une liste ou d’une colonne/);
  await menu.getByRole('menuitem', { name: 'Titre 2', exact: true }).click();
  await reach('puce'); await grip.click(); await menu.getByRole('menuitem', { name: 'Supprimer', exact: true }).click();
  const handle = await reach('Second'); await page.mouse.move(handle.x + 5, handle.y + 8); await page.mouse.down();
  const fin = (await page.locator('.prose > p').last().boundingBox())!;
  await page.mouse.move(fin.x + 30, fin.y + fin.height - 2, { steps: 10 }); await page.mouse.up();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect.poll(content).toBe('::::columns\n:::column\nGauche\n:::\n:::column\n## Droite\n:::\n::::\n\nFin\n\nSecond');
});

test('a synced block is edited from two pages, then detached', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copyTitle = `Page copie ${test.info().repeatEachIndex}`, hostTitle = `Page origine ${test.info().repeatEachIndex}`;
  const all = async () => (await (await page.request.get('/api/pages')).json()) as { id: string; title: string; content: string }[];
  const target = await (await page.request.post('/api/pages', { data: { title: copyTitle, icon: '', parent: null, favorite: true, cover: '', content: 'Début', trashed: false } })).json();
  const host = await (await page.request.post('/api/pages', { data: { title: hostTitle, icon: '', parent: null, favorite: true, cover: '', content: 'Avant', trashed: false } })).json();
  await page.addInitScript(id => { if (!sessionStorage.getItem('opened')) { localStorage.setItem('fotion-active', id); sessionStorage.setItem('opened', '1'); } }, host.id);
  await page.goto('/');
  const title = page.getByLabel('Titre de la page', { exact: true }), prose = page.locator('.prose').first(), block = prose.locator('.fm-synced');
  const content = async (id: string) => (await all()).find(p => p.id === id)!.content;
  await expect(title).toHaveValue(hostTitle);
  await prose.locator('p').first().click(); await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.type('/synchronis');
  await expect(page.locator('.slash-menu .chosen')).toContainText('Bloc synchronisé');
  await page.keyboard.press('Enter'); await page.keyboard.type('Partagé');
  await expect(block.locator('.synced-content')).toHaveText('Partagé');
  await block.hover();
  await page.screenshot({ path: test.info().outputPath('synced.png') });
  await block.getByRole('button', { name: 'Copier pour synchroniser' }).click();
  await expect(block.getByRole('button', { name: 'Copié : collez-le ailleurs' })).toBeVisible();

  // Favourites stay in sight, however many pages the other scenarios made.
  const open = (name: string) => page.locator('.sidebar').getByText(name, { exact: true }).first().click();
  await open(copyTitle); await expect(title).toHaveValue(copyTitle);
  await prose.locator('p').first().click(); await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.press('ControlOrMeta+v');
  await expect(block.locator('.synced-content')).toHaveText('Partagé');
  await block.hover();
  await expect(block.getByRole('link', { name: `Copie de « ${hostTitle} »` })).toBeVisible();
  await block.locator('.synced-content p').click(); await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.type(' partout');
  await expect.poll(() => content(host.id)).toMatch(/^Avant\n\n:::synced\{id=s-[a-z0-9]{10}\}\nPartagé partout\n:::/);
  expect(await content(target.id)).toContain(`:::synced{src=${host.id}#s-`);

  // The original's page shows the edit, and an edit there reaches the copy.
  await block.hover(); await block.getByRole('link', { name: `Copie de « ${hostTitle} »` }).click();
  await expect(title).toHaveValue(hostTitle);
  await expect(block.locator('.synced-content')).toHaveText('Partagé partout');
  await block.locator('.synced-content p').click(); await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.type(' !');
  await expect.poll(() => content(target.id)).toContain('Partagé partout !');

  // Detached, the text stays and no longer follows.
  await open(copyTitle); await expect(title).toHaveValue(copyTitle);
  await block.hover(); await block.getByRole('button', { name: 'Désynchroniser' }).click();
  await expect(block).toHaveCount(0);
  await expect(prose).toContainText('Partagé partout !');
  await expect.poll(() => content(target.id)).not.toContain('synced');
  expect(await content(host.id)).toContain('Partagé partout !');
});

test('a synced block edited in a page follows live in the preview beside it, and from the file', async ({ page }) => {
  const post = async (data: object) => (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json();
  const base = await post({ title: 'Base sync', database: { properties: [{ id: 'note', name: 'Note', type: 'text' }] } });
  const host = await post({ title: 'Hôte sync', content: `:::synced{id=s-abcdefghij}\nCommun\n:::\n\n::database-view{src=${base.id}}` });
  await post({ title: 'Ligne sync', parent: base.id, content: `:::synced{src=${host.id}#s-abcdefghij}\nAncien\n:::` });
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), host.id);
  await page.goto('/');
  const main = page.locator('.fm-synced .synced-content').first(), peek = page.locator('.peek .synced-content');
  await page.locator('.fm-database-view tbody tr').first().hover();
  await page.locator('.fm-database-view').getByRole('button', { name: /^Ouvrir/ }).first().click();
  // The original decides when a copy's file says something else.
  await expect(peek).toHaveText('Commun');
  await peek.locator('p').click(); await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.type(' à tous les deux', { delay: 15 });
  await expect(peek).toHaveText('Commun à tous les deux');
  await expect(main).toHaveText('Commun à tous les deux');
});

test('an import shows its progress, then lists each file it could not read without stopping the others', async ({ page }) => {
  await createDocument(page, 'Départ', 'Avant import partiel');
  // Slowed down so that the progress can be read.
  await page.route('**/api/import', async route => { await new Promise(resolve => setTimeout(resolve, 400)); await route.continue(); });
  const input = page.locator('input[type=file][accept*=".zip"]'), note = (name: string) => ({ name, mimeType: 'text/markdown', buffer: Buffer.from(`Texte de ${name}`) });
  await input.setInputFiles([{ name: 'Abîmée.zip', mimeType: 'application/zip', buffer: Buffer.from('pas une archive') }, note('Un importé.md'), { name: 'Vide.csv', mimeType: 'text/csv', buffer: Buffer.from('Nom') }, note('Deux importé.md')]);
  await expect(page.getByRole('status').filter({ hasText: 'Importation…' })).toContainText('sur 3');
  const report = page.getByRole('dialog');
  await expect(report.getByRole('heading')).toHaveText('2 fichiers n’ont pas été importés');
  await expect(report).toContainText('2 autres fichiers l’ont été.');
  await expect(report.getByRole('listitem')).toHaveText([/^Abîmée\.zip/, /^Vide\.csvCe fichier CSV ne contient aucune ligne\.$/]);
  await expect(page.locator('.error-banner')).toHaveCount(0);
  await expect(page.getByText('Importation…')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('import-report.png') });
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Un importé');
  const titles = (await (await page.request.get('/api/pages')).json() as { title: string }[]).map(p => p.title);
  expect(titles).toEqual(expect.arrayContaining(['Un importé', 'Deux importé']));
  expect(titles).not.toContain('Vide');
});

test('the history shows what changed between a version and the page as it is now', async ({ page }) => {
  const same = Array.from({ length: 8 }, (_, i) => `Ligne ${i}`).join('\n\n');
  const created = await createDocument(page, `Ancien début\n\n${same}\n\nFin`, 'Page comparée');
  const current = (await (await page.request.get('/api/pages')).json() as { id: string }[]).find(p => p.id === created.id)!;
  await page.request.put(`/api/pages/${created.id}`, { data: { ...current, content: `Nouveau début\n\n${same}\n\nFin\n\nAjout` } });
  await page.reload();
  await page.getByRole('button', { name: 'Historique de la page' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Changements' }).click();
  const changes = dialog.getByLabel('Changements depuis cette version');
  await expect(changes.locator('del')).toHaveText(['− Ancien début']);
  await expect(changes.locator('ins')).toHaveText(['+ Nouveau début', /^\+\s*$/, '+ Ajout']);
  await expect(changes).toContainText('lignes identiques');
  await expect(changes).not.toContainText('Ligne 4');
  await expect(dialog.getByRole('button', { name: 'Changements' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByRole('button', { name: 'Aperçu' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: test.info().outputPath('changes.png') });
});

test('a page exports as one HTML file that needs nothing else, and prints the same document', async ({ page, browser }) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const image = await (await page.request.post('/api/attachments', { headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'point.png' }, data: png })).json() as { path: string };
  const create = async (data: object) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as { id: string };
  const base = await create({ title: 'Achats', database: { properties: [{ id: 'prix', name: 'Prix', type: 'number' }, { id: 'fait', name: 'Fait', type: 'checkbox' }] } });
  await create({ title: 'Papier', parent: base.id, values: { prix: 12, fait: true } });
  for (let n = 1; n <= 11; n++) await create({ title: `Stylo ${n}`, parent: base.id });
  await createDocument(page, `## Section\n\nDu **gras** et [un lien](./autre.md) et [un site](https://exemple.fr).\n\n- [x] Faite\n- [ ] À faire\n\n> Citation\n\n![](${image.path})\n\n\`\`\`js\nconst a = '<script>alert(1)</script>';\n\`\`\`\n\n$$\nx^2\n$$\n\n<details><summary>Repliée</summary>\n\nTexte caché\n\n</details>\n\n::database-view{src=${base.id} sort=title:asc limit=10}`, 'Page & « export »');
  await expect(page.locator('.fm-database-view').getByLabel('Prix de Papier')).toHaveValue('12');
  await expect(page.locator('.prose .katex').first()).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Exporter en HTML' }).click()]);
  expect(download.suggestedFilename()).toBe('Page & « export ».html');
  const html = await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8');
  // Opened alone, without a network: everything it shows is in it.
  const context = await browser.newContext(), alone = await context.newPage(), asked: string[] = [];
  await context.route('**/*', route => { asked.push(route.request().url()); return route.abort(); });
  await alone.setContent(html);
  await expect(alone).toHaveTitle('Page & « export »');
  await expect(alone.getByRole('heading', { level: 1 })).toHaveText('Page & « export »');
  await expect(alone.locator('body')).toContainText('Papier'); await expect(alone.locator('body')).toContainText('12');
  await expect(alone.getByRole('link', { name: 'un site' })).toHaveAttribute('href', 'https://exemple.fr');
  await expect(alone.getByText('un lien')).not.toHaveAttribute('href');
  expect(await alone.locator('img').evaluateAll(images => images.every(img => (img as HTMLImageElement).src.startsWith('data:')))).toBe(true);
  expect(await alone.locator('script, [contenteditable], textarea').count()).toBe(0);
  await expect(alone.getByText('Texte caché')).toBeVisible();
  await expect(alone.locator('body')).toContainText('2 autres pages non affichées');
  for (const control of ['Filtrer', 'Nouvelle page', 'Charger plus', 'Calculer', 'Ajouter une']) await expect(alone.locator('body')).not.toContainText(control);
  await expect(alone.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(asked).toEqual([]);
  await alone.screenshot({ path: test.info().outputPath('export.png'), fullPage: true });
  await alone.pdf({ path: test.info().outputPath('export.pdf'), preferCSSPageSize: true, format: 'A4' });
  await context.close();
  // « PDF » opens the print window on that same document, then clears it away.
  await page.evaluate(() => {
    new MutationObserver(list => { for (const node of list.flatMap(change => [...change.addedNodes])) if (node instanceof HTMLIFrameElement) node.addEventListener('load', () => { const view = node.contentWindow!; view.print = () => { document.body.dataset.printed = view.document.title; view.dispatchEvent(new Event('afterprint')); }; }); }).observe(document.body, { childList: true });
  });
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitem', { name: 'Exporter en PDF…' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'Page & « export »');
  await expect(page.locator('body > iframe')).toHaveCount(0);
});

type StoredPage = { id: string; title: string; parent: string | null; favorite: boolean; content: string; order?: number };
const allPages = async (page: Page) => await (await page.request.get('/api/pages')).json() as StoredPage[];
const makePage = async (page: Page, data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as StoredPage;

test('a new page is empty, shown as « Sans titre » without writing it, keeps its id once named (FN-001, FN-004)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).not.toHaveValue('');
  const before = new Set((await allPages(page)).map(p => p.id));
  await page.getByRole('button', { name: 'Nouvelle page', exact: true }).click();
  const title = page.getByLabel('Titre de la page', { exact: true });
  await expect(title).toHaveValue(''); await expect(title).toBeFocused();
  await expect(page.locator('.breadcrumb-current')).toHaveText(/Sans titre/);
  const made = (await allPages(page)).filter(p => !before.has(p.id));
  expect(made.map(p => [p.title, p.parent, p.content])).toEqual([['', null, '']]);
  const source = async () => (await page.request.get(`/api/pages/${encodeURIComponent(made[0].id)}/source`)).text();
  expect(await source()).not.toContain('Sans titre');
  await page.keyboard.type('Nommée enfin'); await page.keyboard.press('Enter'); await page.keyboard.type('Premier texte');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(title).toHaveValue('Nommée enfin'); await expect(page.locator('.prose')).toHaveText('Premier texte');
  expect((await allPages(page)).find(p => p.id === made[0].id)!.title).toBe('Nommée enfin');
  // Emptied again, it is « Sans titre » on screen and still nothing in the file.
  await title.fill('');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect(page.locator('.breadcrumb-current')).toHaveText(/Sans titre/);
  expect(await source()).not.toContain('Sans titre');
});

test('a sub-page is made from the sidebar, the document and /page (FN-002)', async ({ page }) => {
  const parent = await makePage(page, { title: 'Mère FN2', order: -9 });
  await page.goto('/#' + parent.id);
  const title = page.getByLabel('Titre de la page', { exact: true }), children = async () => (await allPages(page)).filter(p => p.parent === parent.id).map(p => p.title).sort();
  await expect(title).toHaveValue('Mère FN2');
  const row = page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: 'Mère FN2' });
  await row.hover(); await row.getByRole('button', { name: 'Ajouter une sous-page à Mère FN2' }).click();
  await expect(title).toHaveValue(''); await title.fill('Par la barre'); await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.goto('/#' + parent.id); await expect(title).toHaveValue('Mère FN2');
  await page.getByRole('button', { name: 'Ajouter une sous-page', exact: true }).click();
  await expect(title).toHaveValue(''); await title.fill('Par le document'); await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.goto('/#' + parent.id); await expect(title).toHaveValue('Mère FN2');
  await page.locator('.prose').click(); await page.keyboard.type('/page');
  await page.getByRole('option', { name: /^Page\b/ }).first().click();
  await expect.poll(async () => (await children()).length).toBe(3);
  expect(await children()).toEqual(['', 'Par la barre', 'Par le document']);
});

test('renaming a page keeps the links to it and their label (FN-003)', async ({ page }) => {
  const target = await makePage(page, { title: 'Ancien nom FN3' });
  const from = await makePage(page, { title: 'Qui pointe FN3', content: `Voir [Ancien nom FN3](./${encodeURIComponent(target.id)} "fotion:page") et [mon texte](./${encodeURIComponent(target.id)}).\n\n::link-to-page{page=${target.id}}` });
  await page.goto('/#' + target.id);
  const title = page.getByLabel('Titre de la page', { exact: true });
  await expect(title).toHaveValue('Ancien nom FN3');
  await title.fill('Nouveau nom FN3'); await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.goto('/#' + from.id);
  await expect(title).toHaveValue('Qui pointe FN3');
  await expect(page.locator('.prose')).toContainText('mon texte');
  await expect(page.locator('.prose')).not.toContainText('Ancien nom');
  await expect(page.locator('.prose').getByText('Nouveau nom FN3')).toHaveCount(2);
  await page.locator('.prose').getByText('Nouveau nom FN3').first().click();
  await expect(title).toHaveValue('Nouveau nom FN3');
});

test('pages nest at several levels, fold, reorder, change parent and go back to the top (FN-005, FN-006, FN-008)', async ({ page }) => {
  const tag = Date.now().toString(36);
  const one = await makePage(page, { title: `Niveau 1 ${tag}`, order: -30 }), two = await makePage(page, { title: `Niveau 2 ${tag}`, parent: one.id }), three = await makePage(page, { title: `Niveau 3 ${tag}`, parent: two.id });
  const other = await makePage(page, { title: `Voisine A ${tag}`, order: -29 }), last = await makePage(page, { title: `Voisine B ${tag}`, order: -28 });
  await page.goto('/#' + one.id);
  const tree = page.getByRole('region', { name: 'Privé' }), row = (name: string) => tree.locator('.page-row', { hasText: name }), at = async (id: string) => (await allPages(page)).find(p => p.id === id)!;
  await expect(row(`Niveau 1 ${tag}`)).toBeVisible();
  const fold = async (name: string, action: string) => { await row(name).hover(); await row(name).getByRole('button', { name: `${action} ${name}` }).click(); };
  for (const name of [`Niveau 1 ${tag}`, `Niveau 2 ${tag}`]) await fold(name, 'Déplier');
  await expect(row(`Niveau 3 ${tag}`)).toBeVisible();
  const left = async (name: string) => (await row(name).locator('.page-emoji').boundingBox())!.x;
  expect(await left(`Niveau 1 ${tag}`)).toBeLessThan(await left(`Niveau 2 ${tag}`)); expect(await left(`Niveau 2 ${tag}`)).toBeLessThan(await left(`Niveau 3 ${tag}`));
  await fold(`Niveau 1 ${tag}`, 'Replier');
  await expect(row(`Niveau 3 ${tag}`)).toHaveCount(0);
  await fold(`Niveau 1 ${tag}`, 'Déplier');
  await expect(row(`Niveau 3 ${tag}`)).toBeVisible();
  // Reordered: the last neighbour goes above the first.
  await row(`Voisine B ${tag}`).dragTo(row(`Voisine A ${tag}`), { targetPosition: { x: 60, y: 2 } });
  await expect.poll(async () => (await at(last.id)).order! < (await at(other.id)).order!).toBe(true);
  const names = (await tree.locator('.page-row').allTextContents()).map(text => text.trim());
  expect(names.indexOf(`Voisine B ${tag}`)).toBeLessThan(names.indexOf(`Voisine A ${tag}`));
  await expect(page.getByRole('status')).toContainText('Page déplacée'); await expect(page.locator('.save-status')).toHaveText('Enregistré');
  // Another parent, by dropping it in the middle of a row.
  await row(`Voisine A ${tag}`).dragTo(row(`Niveau 2 ${tag}`));
  await expect.poll(async () => (await at(other.id)).parent).toBe(two.id);
  // Back to the top from the page's menu.
  await row(`Niveau 3 ${tag}`).click({ button: 'right' });
  await page.locator('.page-context-menu').getByRole('button', { name: 'Déplacer vers', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /À la racine de l’espace/ }).click();
  await expect.poll(async () => (await at(three.id)).parent).toBe(null);
  expect((await at(two.id)).parent).toBe(one.id);
});

test('a page becomes a favourite and stops being one; its copied link opens it (FN-010, FN-013)', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Reads the clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const made = await makePage(page, { title: 'Aimée FN10', order: -40 });
  await page.goto('/#' + made.id);
  const favorites = page.getByRole('region', { name: 'Favoris' }).locator('.page-row', { hasText: 'Aimée FN10' }), stored = async () => (await allPages(page)).find(p => p.id === made.id)!.favorite;
  await page.getByRole('button', { name: 'Ajouter aux favoris' }).click();
  await expect(favorites).toBeVisible(); await expect.poll(stored).toBe(true);
  await favorites.click({ button: 'right' });
  await page.locator('.page-context-menu').getByRole('button', { name: 'Retirer des favoris' }).click();
  await expect(favorites).toHaveCount(0); await expect.poll(stored).toBe(false);
  await page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: 'Aimée FN10' }).click({ button: 'right' });
  await page.locator('.page-context-menu').getByRole('button', { name: 'Copier le lien' }).click();
  await expect(page.getByRole('status')).toContainText('Lien copié');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const second = await context.newPage(); await second.goto(link);
  await expect(second.getByLabel('Titre de la page', { exact: true })).toHaveValue('Aimée FN10');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Aimée FN10');
});

test('Enter in the title of a page opened beside goes to its text', async ({ page }) => {
  const base = await makePage(page, { title: 'Base aperçu titre', database: { properties: [] } }), line = await makePage(page, { title: 'Ligne', parent: base.id }), host = await makePage(page, { title: 'Hôte aperçu', content: `::database-view{src=${base.id}}` });
  await page.goto('/#' + host.id);
  await page.locator('.database-table tbody tr').first().hover();
  await page.locator('.database-table tbody tr').first().getByRole('button', { name: /^Ouvrir/ }).click();
  const peek = page.getByLabel('Aperçu de la page');
  await peek.getByLabel('Titre de la page', { exact: true }).click();
  await page.keyboard.press('End'); await page.keyboard.type(' une'); await page.keyboard.press('Enter'); await page.keyboard.type('Son texte');
  await expect.poll(async () => { const saved = (await allPages(page)).find(p => p.id === line.id)!; return [saved.title, saved.content.trim()]; }).toEqual(['Ligne une', 'Son texte']);
});

test('a web link opens in a new tab, shows its address on hover, is copied, changed and removed (FN-046, FN-047)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.route('https://exemple.fr/**', route => route.fulfill({ contentType: 'text/html', body: 'Site' }));
  await createDocument(page, 'Voir [le site](https://exemple.fr/a) puis la suite.\n\nMot');
  const prose = page.locator('.prose'), link = prose.getByRole('link', { name: 'le site' }), saved = page.locator('.save-status');
  const [opened] = await Promise.all([context.waitForEvent('page'), link.click()]);
  expect(opened.url()).toBe('https://exemple.fr/a'); await opened.close();
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Recette navigateur');
  await page.mouse.move(5, 500); await link.hover();
  const card = page.getByRole('group', { name: 'Lien', exact: true });
  await expect(card).toContainText('exemple.fr/a');
  await page.screenshot({ path: test.info().outputPath('link-hover.png') });
  await card.getByRole('button', { name: 'Copier' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('https://exemple.fr/a');
  await page.mouse.move(5, 500); await link.hover();
  await card.getByRole('button', { name: 'Modifier' }).click();
  const field = page.locator('#link-url');
  await expect(field).toHaveValue('https://exemple.fr/a');
  await field.fill('pas une adresse'); await page.keyboard.press('Enter');
  await expect(page.locator('.field-error')).toBeVisible();
  await field.fill('exemple.fr/b'); await page.keyboard.press('Enter');
  await expect(link).toHaveAttribute('href', 'https://exemple.fr/b'); await expect(link).toHaveText('le site');
  // On a selected word, from the keyboard; the form offers no removal where there is no link.
  await prose.getByText('Mot', { exact: true }).dblclick({ position: { x: 12, y: 12 } }); await page.waitForTimeout(150); await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('button', { name: 'Supprimer le lien' })).toHaveCount(0);
  await field.fill('nom@exemple.fr'); await page.keyboard.press('Enter');
  await expect(prose.getByRole('link', { name: 'Mot' })).toHaveAttribute('href', 'mailto:nom@exemple.fr');
  // Without a selection, the address is written.
  await page.keyboard.press('End'); await page.waitForTimeout(150); await page.keyboard.press('Enter'); await page.keyboard.press('ControlOrMeta+k');
  await field.fill('https://exemple.fr/c'); await page.keyboard.press('Enter');
  await expect(prose.getByRole('link', { name: 'https://exemple.fr/c' })).toBeVisible();
  await page.keyboard.type(' fin ');
  await expect(prose.locator('p').last()).toHaveText('https://exemple.fr/c fin');
  await expect(prose.getByRole('link', { name: 'https://exemple.fr/c' })).toHaveText('https://exemple.fr/c');
  // A page chosen by its name, still without a selection.
  await page.keyboard.press('ControlOrMeta+k'); await field.fill('Premiers pas');
  await page.locator('.link-page-options').getByRole('button', { name: 'Premiers pas' }).click();
  await page.keyboard.type(' après');
  await expect(prose.getByRole('link', { name: 'Premiers pas', exact: true })).toHaveAttribute('href', /^\.\//);
  await page.mouse.move(5, 500); await link.hover(); await card.getByRole('button', { name: 'Modifier' }).click();
  await page.getByRole('button', { name: 'Supprimer le lien' }).click();
  await expect(link).toHaveCount(0); await expect(prose).toContainText('Voir le site puis la suite.');
  await expect(saved).toHaveText('Enregistré');
  const text = (await allPages(page)).find(p => p.content.includes('Voir le site'))!.content;
  expect(text).toContain('[Mot](mailto:nom@exemple.fr)');
});

test('the bar over a selection applies and removes each style; clearing removes them all (FN-044, FN-050, FN-051)', async ({ page }) => {
  await createDocument(page, 'Avant milieu après');
  const prose = page.locator('.prose'), bar = page.getByRole('toolbar', { name: 'Mise en forme' }), content = async () => { const id = decodeURIComponent(new URL(page.url()).hash.slice(1)); return (await allPages(page)).find(p => p.id === id)!.content.trim(); };
  await expect(bar).toHaveCount(0);
  await prose.locator('p').dblclick({ position: { x: 66, y: 12 } });
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!, line = (await prose.locator('p').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(line.y + 4);
  for (const [name, key, tag] of [['Gras', 'b', 'strong'], ['Italique', 'i', 'em'], ['Souligné', 'u', 'u'], ['Barré', 'Shift+s', 's'], ['Code en ligne', 'e', 'code']]) {
    const button = bar.getByRole('button', { name, exact: true }), styled = prose.locator(tag);
    await button.click(); await expect(styled).toHaveText('milieu'); await expect(button).toHaveAttribute('aria-pressed', 'true');
    await button.click(); await expect(styled).toHaveCount(0); await expect(button).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press(`ControlOrMeta+${key}`); await expect(styled).toHaveText('milieu');
    await page.keyboard.press(`ControlOrMeta+${key}`); await expect(styled).toHaveCount(0);
  }
  for (const name of ['Gras', 'Italique', 'Souligné', 'Barré']) await bar.getByRole('button', { name, exact: true }).click();
  await expect.poll(content).not.toBe('Avant milieu après');
  await bar.getByRole('button', { name: 'Effacer la mise en forme' }).click();
  await expect.poll(content).toBe('Avant milieu après');
  await page.keyboard.press('ArrowRight'); await expect(bar).toHaveCount(0);
});

test('the last colour comes back with its shortcut, also after a reload (FN-049)', async ({ page }) => {
  await createDocument(page, 'Premier\n\nSecond\n\nTroisième');
  const prose = page.locator('.prose');
  // In the blank after a line, a double click selects no word: no bar.
  await prose.getByText('Premier').dblclick({ position: { x: 400, y: 12 } });
  await expect(page.getByRole('toolbar', { name: 'Mise en forme' })).toHaveCount(0);
  await prose.getByText('Premier').dblclick({ position: { x: 12, y: 12 } });
  await page.getByRole('button', { name: 'Couleur du texte et du fond' }).click();
  await page.getByRole('menuitemradio', { name: 'Rouge — fond', exact: true }).click();
  await prose.getByText('Second').dblclick({ position: { x: 12, y: 12 } }); await page.waitForTimeout(150); await page.keyboard.press('ControlOrMeta+Shift+h');
  await expect(prose.locator('[data-fotion-background="red"]')).toHaveText(['Premier', 'Second']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré'); await page.reload();
  await prose.getByText('Troisième').dblclick({ position: { x: 12, y: 12 } }); await page.waitForTimeout(150); await page.keyboard.press('ControlOrMeta+Shift+h');
  await expect(prose.locator('[data-fotion-background="red"]')).toHaveText(['Premier', 'Second', 'Troisième']);
});

test('the slash menu finds by alias, is walked with the arrows and lists the last commands first; + opens it under a block (FN-052 to FN-055)', async ({ page }) => {
  await createDocument(page, 'Un\n\nDeux');
  const prose = page.locator('.prose'), menu = page.locator('.slash-menu'), chosen = menu.locator('.chosen');
  await prose.getByText('Deux').click(); await page.keyboard.press('End'); await page.waitForTimeout(150); await page.keyboard.press('Enter'); await page.keyboard.type('/');
  const first = await chosen.textContent();
  await page.keyboard.press('ArrowDown'); expect(await chosen.textContent()).not.toBe(first);
  await page.keyboard.press('ArrowUp'); await expect(chosen).toHaveText(first!);
  await page.keyboard.press('ArrowUp'); await expect(chosen).toBeInViewport(); expect(await chosen.textContent()).not.toBe(first);
  await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0); await expect(prose.locator('p').last()).toHaveText('/');
  await page.keyboard.press('Backspace');
  for (const alias of ['todo', 'divider', 'quote', 'citation']) { await page.keyboard.type('/' + alias); await expect(menu.getByRole('option').first()).toBeVisible(); for (let i = 0; i <= alias.length; i++) await page.keyboard.press('Backspace'); }
  await page.keyboard.type('/quote'); await page.keyboard.press('Enter'); await page.keyboard.type('Cité');
  await expect(prose.locator('blockquote')).toHaveText('Cité');
  await prose.getByText('Un', { exact: true }).hover();
  await page.getByRole('button', { name: /Ajouter un bloc/ }).click();
  await expect(menu).toBeVisible();
  await expect(menu.locator('.slash-group').first()).toHaveText('Récemment utilisés'); await expect(menu.getByRole('option').first()).toContainText('Citation');
  await page.keyboard.type('h1'); await page.keyboard.press('Enter'); await page.keyboard.type('Entre deux');
  await expect(prose.locator(':scope > *').nth(1)).toHaveText('Entre deux'); await expect(prose.locator('h1')).toHaveText('Entre deux');
});

test('search marks the words found, sorts, and filters by place and date (FN-137 to FN-141)', async ({ page }) => {
  const tag = `q${Date.now().toString(36)}`;
  const box = await makePage(page, { title: `Boîte ${tag}` }), inner = await makePage(page, { title: `Été ${tag}`, parent: box.id, content: `Une journée à la plage ${tag}.` });
  await makePage(page, { title: `Plage ${tag}`, content: 'Ailleurs.' }); await makePage(page, { title: `Plage jetée ${tag}`, trashed: true });
  await page.goto('/#' + box.id); await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(`Boîte ${tag}`);
  await page.keyboard.press('ControlOrMeta+p');
  const dialog = page.getByRole('dialog', { name: 'Rechercher une page' }), rows = dialog.locator('.search-results > button'), field = dialog.getByLabel('Rechercher', { exact: true });
  await field.fill(`PLAGE ${tag}`);
  // The title counts more than the text; the trash stays out.
  await expect(rows.locator('strong')).toHaveText([`Plage ${tag}`, `Été ${tag}`]);
  await expect(rows.first().locator('strong mark')).toHaveText(['Plage', tag]); await expect(rows.nth(1).locator('small mark')).toHaveText(['plage', tag]);
  await page.screenshot({ path: test.info().outputPath('search-marks.png') });
  await dialog.getByLabel('Emplacement').selectOption(box.id); await expect(rows.locator('strong')).toHaveText([`Été ${tag}`]);
  await dialog.getByLabel('Emplacement').selectOption('');
  await dialog.getByLabel('Trier les résultats').selectOption('editedOld'); await expect(rows.locator('strong')).toHaveText([`Été ${tag}`, `Plage ${tag}`]);
  await dialog.getByLabel('Trier les résultats').selectOption('created'); await expect(rows.locator('strong')).toHaveText([`Plage ${tag}`, `Été ${tag}`]);
  await dialog.getByLabel('Date de modification').selectOption('1'); await expect(rows).toHaveCount(2);
  await expect(field).toBeFocused(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(encodeURIComponent(inner.id)));
  await page.keyboard.press('ControlOrMeta+p'); await field.fill(`introuvable ${tag}`);
  await expect(dialog.locator('.empty-message')).toBeVisible(); await expect(dialog.locator('.search-group')).toHaveCount(0);
});

test('icon, cover and font are added, changed and removed, and stay with the page (FN-147, FN-149, FN-153)', async ({ page }) => {
  const made = await makePage(page, { title: 'Apparence FN147', content: 'Texte' });
  const stored = async () => { const { icon, cover, font } = (await allPages(page)).find(p => p.id === made.id)! as unknown as { icon: string; cover: string; font?: string }; return [icon, cover, font ?? 'default']; };
  await page.goto('/#' + made.id); await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Apparence FN147');
  await page.locator('.page-customize').getByRole('button', { name: 'Ajouter une icône' }).click();
  const picker = page.getByRole('dialog', { name: 'Icône de la page' });
  await picker.getByLabel('Filtrer les emojis').fill('fusee'); await picker.getByRole('button', { name: 'Icône 🚀', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Changer l’icône de la page' })).toHaveText('🚀');
  await page.locator('.page-customize').getByRole('button', { name: 'Ajouter une couverture' }).click();
  await page.getByRole('button', { name: 'Couverture : montagnes' }).click();
  await expect(page.locator('.page-cover')).toBeVisible();
  await page.keyboard.press('Escape');
  const family = (selector: string) => page.locator(selector).evaluate(node => getComputedStyle(node).fontFamily), before = await family('.prose');
  await page.getByRole('button', { name: 'Options de la page' }).click(); await page.locator('.font-picker').getByRole('button', { name: /Serif/ }).click();
  expect(await family('.prose')).not.toBe(before); expect(await family('.page-title')).toBe(await family('.prose'));
  await expect.poll(async () => (await stored())[2]).toBe('serif');
  expect((await stored())[0]).toBe('🚀'); expect((await stored())[1]).not.toBe('');
  await page.reload();
  await expect(page.locator('.page-cover')).toBeVisible(); expect(await family('.prose')).not.toBe(before);
  await page.getByRole('button', { name: 'Options de la page' }).click(); await page.locator('.font-picker').getByRole('button', { name: /Mono/ }).click();
  expect(await family('.prose')).toMatch(/mono/i);
  await page.locator('.font-picker').getByRole('button', { name: /Par défaut/ }).click(); expect(await family('.prose')).toBe(before);
  await page.keyboard.press('Escape');
  await page.locator('.page-cover').hover(); await page.getByRole('button', { name: 'Changer la couverture' }).first().click();
  await page.locator('.cover-menu').getByRole('button', { name: /Retirer|Supprimer/ }).click();
  await expect(page.locator('.page-cover')).toHaveCount(0);
  await expect.poll(stored).toEqual(['🚀', '', 'default']);
});

test('theme, sidebar width and hidden sidebar come back after a reload (FN-154, FN-156)', async ({ page }) => {
  await page.goto('/'); await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(/./);
  const sidebar = page.getByRole('complementary', { name: 'Navigation principale' }), handle = page.getByRole('separator', { name: 'Largeur de la barre latérale' }), background = () => sidebar.evaluate(node => getComputedStyle(node).backgroundColor);
  const light = await background();
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click(); await page.getByRole('combobox', { name: 'Apparence' }).selectOption('dark'); await page.keyboard.press('Escape');
  const dark = await background(); expect(dark).not.toBe(light);
  const edge = (await handle.boundingBox())!, width = (await sidebar.boundingBox())!.width;
  await page.mouse.move(edge.x + edge.width / 2, 300); await page.mouse.down(); await page.mouse.move(edge.x + edge.width / 2 + 60, 300, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => Math.round((await sidebar.boundingBox())!.width)).toBe(Math.round(width) + 60);
  await page.reload(); await expect(sidebar).toBeVisible();
  expect(Math.round((await sidebar.boundingBox())!.width)).toBe(Math.round(width) + 60); expect(await background()).toBe(dark);
  await page.getByRole('button', { name: 'Fermer la barre latérale' }).click(); await page.mouse.move(700, 400); await expect(sidebar).toHaveCount(0);
  await page.reload(); await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(/./); await expect(sidebar).toHaveCount(0);
  await page.getByRole('button', { name: 'Ouvrir la barre latérale' }).click(); await expect(sidebar).toBeVisible();
});

test('typing is saved by itself, before leaving the page, and survives a reload made before the save (FN-306, FN-307)', async ({ page }) => {
  const one = await makePage(page, { title: 'Sauvegarde A', order: -60 }), two = await makePage(page, { title: 'Sauvegarde B', order: -59 });
  const text = async () => (await allPages(page)).find(p => p.id === one.id)!.content.trim(), prose = page.locator('.prose'), title = page.getByLabel('Titre de la page', { exact: true });
  await page.goto('/#' + one.id); await expect(title).toHaveValue('Sauvegarde A');
  await prose.click(); await page.keyboard.type('Un'); await expect.poll(text).toBe('Un');
  await page.keyboard.type(' deux');
  await page.getByRole('region', { name: 'Privé' }).locator('.page-row', { hasText: 'Sauvegarde B' }).locator('.page-link').click();
  await expect(title).toHaveValue('Sauvegarde B'); expect(await text()).toBe('Un deux'); expect(two.id).toBeTruthy();
  await page.goBack(); await page.goto('/#' + one.id); await expect(title).toHaveValue('Sauvegarde A');
  // The server does not answer any more; the page is closed on what was typed.
  await page.route('**/api/pages/**', route => route.request().method() === 'PUT' ? route.abort() : route.continue());
  await prose.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.type(' trois');
  await expect(page.locator('.save-status')).toHaveClass(/save-error/);
  page.on('dialog', dialog => void dialog.accept());
  await page.unroute('**/api/pages/**'); await page.reload();
  await expect(prose).toHaveText('Un deux trois'); await expect.poll(text).toBe('Un deux trois');
});

const contentOf = async (page: Page) => { const id = decodeURIComponent(new URL(page.url()).hash.slice(1)); return (await allPages(page)).find(p => p.id === id)!.content.trim(); };
/** A caret placed by the browser is read by the editor a moment later. */
const press = async (page: Page, ...keys: string[]) => { for (const key of keys) { await page.keyboard.press(key); await page.waitForTimeout(60); } };

test('every Markdown shortcut makes its block or its style, and is saved as that Markdown (FN-058)', async ({ page }) => {
  test.setTimeout(90_000); // Seventeen pages, one after the other.
  for (const [typed, saved] of [
    ['# Un', '# Un'], ['## Deux', '## Deux'], ['### Trois', '### Trois'], ['- puce', '- puce'], ['* puce', '- puce'], ['+ puce', '- puce'], ['1. un', '1. un'], ['[] tâche', '- [ ] tâche'], ['[ ] tâche', '- [ ] tâche'], ['[x] faite', '- [x] faite'],
    ['" cité', '> cité'], ['``` code', '```\ncode\n```'], ['un **gras** ici', 'un **gras** ici'], ['un *italique* ici', 'un *italique* ici'], ['un `code` ici', 'un `code` ici'], ['un ~barré~ ici', 'un ~~barré~~ ici'],
  ]) {
    await createDocument(page, '', 'Raccourcis Markdown');
    await page.locator('.prose').click(); await page.keyboard.type(typed);
    await expect.poll(() => contentOf(page), typed).toBe(saved);
  }
  await createDocument(page, '', 'Raccourcis Markdown');
  await page.locator('.prose').click(); await page.keyboard.type('---');
  await expect(page.locator('.prose hr')).toHaveCount(1); await page.keyboard.type('dessous');
  await expect.poll(() => contentOf(page)).toBe('---\n\ndessous');
});

test('Enter splits a block at the caret, Backspace at its start merges it back, keeping styles (FN-025, FN-026)', async ({ page }) => {
  await createDocument(page, 'Début **gras** fin\n\n## Titre\n\nSuite');
  const prose = page.locator('.prose');
  await prose.locator('p').first().click({ position: { x: 5, y: 12 } }); await press(page, 'Home', ...Array(8).fill('ArrowRight'), 'Enter');
  await expect(prose.locator('p')).toHaveText(['Début gr', 'as fin', 'Suite']); await expect(prose.locator('strong')).toHaveText(['gr', 'as']);
  await press(page, 'Backspace');
  await expect.poll(() => contentOf(page)).toBe('Début **gras** fin\n\n## Titre\n\nSuite');
  // At the start of a heading, Backspace first gives plain text, then joins the block above.
  await prose.locator('h2').click({ position: { x: 5, y: 12 } }); await press(page, 'Home', 'Backspace');
  await expect.poll(() => contentOf(page)).toBe('Début **gras** fin\n\nTitre\n\nSuite');
  await press(page, 'Backspace'); await expect.poll(() => contentOf(page)).toBe('Début **gras** finTitre\n\nSuite');
  // Delete at the end brings the next block up.
  await press(page, 'End', 'Delete'); await expect.poll(() => contentOf(page)).toBe('Début **gras** finTitreSuite');
  await press(page, 'ControlOrMeta+z'); await expect.poll(() => contentOf(page)).toBe('Début **gras** finTitre\n\nSuite');
});

test('text, one block and several blocks are three selections, extended by click or keyboard (FN-028, FN-029)', async ({ page }) => {
  await createDocument(page, 'Premier bloc\n\nDeuxième bloc\n\nTroisième bloc');
  const lines = page.locator('.prose > p'), blocks = page.locator('.prose .block-selected'), selected = () => page.evaluate(() => getSelection()!.toString());
  await lines.first().click({ position: { x: 2, y: 12 } }); await press(page, 'Home', 'Shift+ArrowRight', 'Shift+ArrowRight', 'Shift+ArrowRight');
  expect(await selected()).toBe('Pre'); await expect(blocks).toHaveCount(0);
  await lines.first().click({ position: { x: 88, y: 12 }, modifiers: ['Shift'] });
  await expect.poll(selected).toMatch(/^Premier blo?c?$/); await expect(blocks).toHaveCount(0);
  await press(page, 'Escape'); await expect(blocks).toHaveText(['Premier bloc']);
  await press(page, 'ArrowDown'); await expect(blocks).toHaveText(['Deuxième bloc']);
  await press(page, 'Shift+ArrowDown'); await expect(blocks).toHaveText(['Deuxième bloc', 'Troisième bloc']);
  await press(page, 'Shift+ArrowUp', 'Shift+ArrowUp'); await expect(blocks).toHaveText(['Premier bloc', 'Deuxième bloc']);
  await press(page, 'Enter'); await expect(blocks).toHaveCount(0); await page.keyboard.type('!');
  await expect(lines).toHaveText(['Premier bloc!', 'Deuxième bloc', 'Troisième bloc']);
});

test('lists nest with their own bullets and numbers; a task keeps its state; quotes hold several paragraphs (FN-062 to FN-068)', async ({ page }) => {
  const source = '# A\n\n## B\n\n### C\n\n- un\n  - deux\n    - trois\n\n1. premier\n   1. dedans\n   2. encore\n2. second\n\n- [x] faite\n- [ ] à faire\n\n> Citation\n>\n> sur deux paragraphes\n\n---\n\nFin';
  await createDocument(page, source);
  const prose = page.locator('.prose'), size = (selector: string) => prose.locator(selector).first().evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  expect(await size('h1')).toBeGreaterThan(await size('h2')); expect(await size('h2')).toBeGreaterThan(await size('h3')); expect(await size('h3')).toBeGreaterThan(await size('p'));
  await expect(prose.locator('blockquote p')).toHaveText(['Citation', 'sur deux paragraphes']); await expect(prose.locator('hr')).toBeVisible();
  const kind = (text: string) => prose.locator('li', { hasText: text }).last().evaluate(node => getComputedStyle(node).listStyleType);
  expect(new Set([await kind('un'), await kind('deux'), await kind('trois')]).size).toBe(3); expect(await kind('second')).not.toBe(await kind('dedans'));
  await prose.getByRole('checkbox').nth(1).click();
  await expect.poll(() => contentOf(page)).toBe(source.replace('- [ ] à faire', '- [x] à faire'));
  await page.reload(); await expect(prose.getByRole('checkbox').nth(1)).toBeChecked();
});

test('the alternative text of an image is written in its Markdown (FN-117)', async ({ page }) => {
  const flag = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#0b6e4f"/></svg>').toString('base64')}`;
  await createDocument(page, `Avant\n\nUn peu\n\n![Ancien](${flag})`);
  const image = page.locator('.prose img').first(), open = page.getByRole('button', { name: 'Texte alternatif de l’image' }), field = page.getByRole('textbox', { name: 'Texte alternatif' });
  const saves: string[] = []; page.on('request', request => { if (request.method() === 'PUT') saves.push(request.url()); });
  await image.hover(); await open.click(); await expect(field).toHaveValue('Ancien');
  await page.waitForTimeout(800); expect(saves).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('image-alt.png') });
  await field.fill('Drapeau vert'); await page.keyboard.press('Enter');
  await expect(image).toHaveAttribute('alt', 'Drapeau vert'); await expect(field).toBeHidden();
  await expect.poll(() => contentOf(page)).toContain('![Drapeau vert](data:');
  await image.hover(); await open.click(); await field.fill('Abandonné'); await page.keyboard.press('Escape');
  await expect(field).toBeHidden(); await expect(image).toHaveAttribute('alt', 'Drapeau vert');
});

const gripOf = async (page: Page, block: ReturnType<Page['locator']>) => { await block.hover(); const box = (await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).boundingBox())!; return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };

test('the handle follows the block under the pointer, a click opens its menu, a drag starts after a few pixels and Escape cancels it (FN-089 to FN-092, FN-097)', async ({ page }) => {
  await createDocument(page, 'Premier\n\nDeuxième\n\nTroisième');
  const lines = page.locator('.prose > p'), controls = page.locator('.block-controls'), preview = page.locator('.block-drag-preview'), marker = page.locator('.block-drop-line'), menu = page.locator('.block-menu');
  const resting = await lines.nth(1).boundingBox();
  for (const n of [0, 1, 2]) {
    const grip = await gripOf(page, lines.nth(n)), box = (await lines.nth(n).boundingBox())!;
    await expect(controls).toHaveCount(1); expect(grip.y).toBeGreaterThan(box.y - 4); expect(grip.y).toBeLessThan(box.y + box.height + 4); expect(grip.x).toBeLessThan(box.x);
  }
  expect(await lines.nth(1).boundingBox()).toEqual(resting);
  // Two pixels are a click.
  let grip = await gripOf(page, lines.first());
  await page.mouse.move(grip.x, grip.y); await page.mouse.down(); await page.mouse.move(grip.x + 2, grip.y + 2); await expect(preview).toHaveCount(0); await page.mouse.up();
  await expect(menu).toBeVisible(); await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0);
  const order = async (...expected: string[]) => { await expect(lines).toHaveText(expected); await expect(preview).toHaveCount(0); await expect(marker).toHaveCount(0); };
  const hold = async (from: number, to: number, bottom: boolean) => {
    grip = await gripOf(page, lines.nth(from)); const box = (await lines.nth(to).boundingBox())!;
    await page.mouse.move(grip.x, grip.y); await page.mouse.down(); await page.mouse.move(box.x + 60, bottom ? box.y + box.height - 3 : box.y + 3, { steps: 8 });
    const line = (await marker.boundingBox())!, edge = bottom ? box.y + box.height : box.y;
    expect(Math.abs(line.y - edge)).toBeLessThan(8); expect(Math.abs(line.x - box.x)).toBeLessThan(4);
  };
  await hold(0, 2, true); await expect(preview).toContainText('Premier'); expect((await preview.boundingBox())!.height).toBeLessThan(60);
  await page.keyboard.press('Escape'); await order('Premier', 'Deuxième', 'Troisième'); await page.mouse.up(); await order('Premier', 'Deuxième', 'Troisième'); await expect(menu).toHaveCount(0);
  for (const type of ['blur', 'pointercancel']) { await hold(0, 2, true); await page.evaluate(name => window.dispatchEvent(new Event(name)), type); await page.mouse.up(); await order('Premier', 'Deuxième', 'Troisième'); }
  await hold(2, 0, false); await page.mouse.up(); await order('Troisième', 'Premier', 'Deuxième');
  await hold(0, 1, true); await page.mouse.up(); await order('Premier', 'Troisième', 'Deuxième');
});

test('one item leaves its list for another one, with its content, by pointer and by keyboard (FN-093, FN-094, FN-112)', async ({ page }) => {
  await createDocument(page, '- un\n- **deux**\n  - dedans\n- trois\n\nEntre\n\n- [x] faite\n- [ ] à faire');
  const items = page.locator('.prose li'), drop = async (from: ReturnType<Page['locator']>, to: ReturnType<Page['locator']>) => {
    const grip = await gripOf(page, from), box = (await to.boundingBox())!;
    await page.mouse.move(grip.x, grip.y); await page.mouse.down(); await page.mouse.move(box.x + 40, box.y + box.height - 3, { steps: 10 }); await page.mouse.up();
  };
  await drop(items.filter({ hasText: 'un' }).first().locator('p').first(), items.filter({ hasText: 'trois' }).locator('p').first());
  await expect.poll(() => contentOf(page)).toBe('- **deux**\n  - dedans\n- trois\n- un\n\nEntre\n\n- [x] faite\n- [ ] à faire');
  await drop(items.filter({ hasText: 'faite' }).locator('p').first(), items.filter({ hasText: 'à faire' }).locator('p').first());
  await expect.poll(() => contentOf(page)).toBe('- **deux**\n  - dedans\n- trois\n- un\n\nEntre\n\n- [ ] à faire\n- [x] faite');
  await drop(items.filter({ hasText: 'deux' }).first().locator('p').first(), items.filter({ hasText: 'faite' }).locator('p').first());
  await expect.poll(() => contentOf(page)).toMatch(/^- trois\n- un\n\nEntre\n\n- \[ \] à faire\n- \[x\] faite\n(- \[ \]|\n?-) \*\*deux\*\*\n  - dedans$/);
  await items.filter({ hasText: 'trois' }).locator('p').click({ position: { x: 4, y: 12 } }); await page.waitForTimeout(150); await press(page, 'ControlOrMeta+Shift+ArrowDown');
  await expect.poll(() => contentOf(page)).toMatch(/^- un\n- trois\n\nEntre/);
  await press(page, 'ControlOrMeta+Shift+ArrowUp'); await expect.poll(() => contentOf(page)).toMatch(/^- trois\n- un\n\nEntre/);
  await page.locator('.prose > p', { hasText: 'Entre' }).click({ position: { x: 4, y: 12 } }); await page.waitForTimeout(150); await press(page, 'ControlOrMeta+Shift+ArrowUp');
  await expect.poll(() => contentOf(page)).toMatch(/Entre\n\n- (trois\n- )?un/);
});

test('a block held near an edge scrolls the page, and is dropped where the page stopped (FN-098)', async ({ page }) => {
  await createDocument(page, Array.from({ length: 80 }, (_, i) => `Ligne ${i + 1}`).join('\n\n'));
  const lines = page.locator('.prose > p'), scroller = page.locator('.main-scroll'), top = () => scroller.evaluate(node => node.scrollTop);
  const grip = await gripOf(page, lines.first()), box = (await scroller.boundingBox())!;
  await page.mouse.move(grip.x, grip.y); await page.mouse.down(); await page.mouse.move(600, box.y + box.height - 8, { steps: 8 });
  await expect.poll(top).toBeGreaterThan(400);
  await page.mouse.move(600, box.y + box.height / 2); await page.waitForTimeout(100);
  const stopped = await top(); await page.waitForTimeout(300); expect(await top()).toBe(stopped);
  await page.mouse.up();
  await expect(lines.first()).toHaveText('Ligne 2'); await expect(lines.filter({ hasText: /^Ligne 1$/ })).toBeInViewport(); await expect(lines).toHaveCount(80);
});

test('a simple table: rows and columns added, moved and removed, headers staying first, a range of cells emptied (FN-074)', async ({ page }) => {
  await createDocument(page, 'Avant.\n\n| Nom | Prix |\n| --- | --- |\n| Pain | **2** |\n| Lait | 1 |\n\nFin.');
  const table = page.locator('.prose table'), bar = page.getByRole('toolbar', { name: 'Modifier le tableau' }), tool = (name: string) => bar.getByRole('button', { name, exact: true }), cell = (text: string) => table.locator('th, td').filter({ hasText: text }).first();
  const markdown = async () => (await contentOf(page)).replace(/ +\|/g, ' |').replace(/-+/g, '-').replace('Avant.\n\n', '');
  await expect(bar).toHaveCount(0);
  await cell('Pain').click(); await expect(bar).toBeVisible(); await tool('Descendre la ligne').click();
  await expect.poll(markdown).toBe('| Nom | Prix |\n| - | - |\n| Lait | 1 |\n| Pain | **2** |\n\nFin.');
  // The caret followed its cell; at the edge nothing moves.
  await tool('Descendre la ligne').click(); await page.keyboard.press('End'); await page.waitForTimeout(100); await page.keyboard.type(' complet');
  await tool('Déplacer la colonne à droite').click();
  await expect.poll(markdown).toBe('| Prix | Nom |\n| - | - |\n| 1 | Lait |\n| **2** | Pain complet |\n\nFin.');
  // A row moved above the header row becomes the header row.
  await cell('Lait').click(); await page.waitForTimeout(100); await tool('Monter la ligne').click();
  await expect(table.locator('th')).toHaveText(['1', 'Lait']); await expect.poll(markdown).toBe('| 1 | Lait |\n| - | - |\n| Prix | Nom |\n| **2** | Pain complet |\n\nFin.');
  await page.keyboard.press('ControlOrMeta+z'); await expect(table.locator('th')).toHaveText(['Prix', 'Nom']);
  await page.screenshot({ path: test.info().outputPath('table-tools.png') });
  await cell('Pain').click(); await page.waitForTimeout(100); await tool('Ligne').click(); await expect(table.locator('tr')).toHaveCount(4);
  await tool('Colonne').click(); await expect(table.locator('tr').first().locator('th')).toHaveCount(3);
  await page.waitForTimeout(100); await tool('Supprimer la ligne').click(); await expect(table.locator('tr')).toHaveCount(3);
  // Tab walks the cells; a range drawn with the mouse is emptied at once, the table staying whole.
  await cell('Prix').click(); await page.waitForTimeout(100); await page.keyboard.press('Tab'); await page.keyboard.type('Article'); await expect(cell('Article')).toBeVisible();
  const from = (await cell('Lait').boundingBox())!, to = (await table.locator('td').first().boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + 10); await page.mouse.down(); await page.mouse.move(to.x + 10, to.y + 10, { steps: 6 }); await page.mouse.up();
  await expect(table.locator('.selectedCell')).toHaveCount(2); await page.keyboard.press('Backspace');
  await expect(table).not.toContainText('Lait'); await expect(table.locator('tr')).toHaveCount(3);
});

test('changing a block above a task list keeps one blank line between them', async ({ page }) => {
  await createDocument(page, 'Avant\n\n- [ ] tâche\n\nEntre\n\n- puce\n\n\nFin');
  await page.locator('.prose > p').first().click(); await press(page, 'End'); await page.keyboard.type(' !');
  await expect.poll(() => contentOf(page)).toBe('Avant !\n\n- [ ] tâche\n\nEntre\n\n- puce\n\n\nFin');
});

test('a locked page offers no tool that changes it, by selection or in a table', async ({ page }) => {
  const made = await makePage(page, { title: 'Page verrouillée', content: 'Premier mot\n\n| A | B |\n| --- | --- |\n| 1 | 2 |', locked: true });
  await page.goto('/#' + made.id); await page.locator('.prose td').first().click(); await page.waitForTimeout(200);
  await expect(page.getByRole('toolbar', { name: 'Modifier le tableau' })).toHaveCount(0);
  await page.locator('.prose > p').first().dblclick({ position: { x: 12, y: 12 } }); await page.waitForTimeout(200);
  await expect.poll(() => page.evaluate(() => getSelection()!.toString().trim())).toBe('Premier');
  await expect(page.getByRole('toolbar', { name: 'Mise en forme' })).toHaveCount(0);
  await press(page, 'ControlOrMeta+b', 'x', 'Backspace'); await page.waitForTimeout(700); expect(await contentOf(page)).toBe(made.content);
});

const attach = async (page: Page, name: string, data: Buffer) => ((await (await page.request.post('/api/attachments', { headers: { 'X-File-Name': encodeURIComponent(name), 'Content-Type': 'application/octet-stream' }, data })).json()) as { path: string }).path;
/** One second of silence. */
const silence = () => { const rate = 8000, wav = Buffer.alloc(44 + rate); wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(rate, 40); wav.fill(128, 44); return wav; };

test('a file of the vault is served whole or in part, as players ask for it', async ({ page }) => {
  const path = `/${await attach(page, 'dix.txt', Buffer.from('0123456789'))}`, ask = async (range?: string) => { const answer = await page.request.get(path, { headers: range ? { Range: range } : {} }); return [answer.status(), (await answer.body()).toString(), answer.headers()['content-range'] ?? '']; };
  expect(await ask()).toEqual([200, '0123456789', '']); expect(await ask('bytes=2-4')).toEqual([206, '234', 'bytes 2-4/10']);
  expect(await ask('bytes=7-')).toEqual([206, '789', 'bytes 7-9/10']); expect(await ask('bytes=-3')).toEqual([206, '789', 'bytes 7-9/10']); expect(await ask('bytes=5-99')).toEqual([206, '56789', 'bytes 5-9/10']);
  expect((await ask('bytes=20-'))[0]).toBe(416);
});

test('audio plays and seeks, a PDF and a file download, a missing media says which one (FN-121 to FN-123)', async ({ page }) => {
  const audio = await attach(page, 'bip.wav', silence()), pdf = await attach(page, 'notice é 100% #1.pdf', Buffer.from('%PDF-1.4\n%%EOF')), file = await attach(page, 'rapport.csv', Buffer.from('a;b'));
  await page.route('https://exemple.fr/**', route => route.fulfill({ status: 403, body: '' }));
  await createDocument(page, `Début\n\n::audio{src=${audio}}\n\n::pdf{src=${pdf}}\n\n::file{src=${file} name=rapport.csv size=3}\n\n::audio{src=attachments/0123456789ab-perdu.wav}\n\n::pdf{src=attachments/0123456789ab-perdu.pdf}\n\n::file{src=attachments/0123456789ab-perdu.txt name=perdu.txt size=3}\n\n![Perdue](attachments/0123456789ab-perdue.png)\n\n![Refusée](https://exemple.fr/refus.png)`);
  const player = page.locator('.prose audio');
  await expect(player).toHaveCount(1); await expect(player).toHaveAttribute('aria-label', 'Audio : bip.wav');
  expect(await player.evaluate(async (node: HTMLAudioElement) => { if (node.readyState < 1) await new Promise(done => node.addEventListener('loadedmetadata', done, { once: true })); node.currentTime = 0.5; await new Promise(done => node.addEventListener('seeked', done, { once: true })); return [Math.round(node.duration * 10) / 10, node.currentTime]; })).toEqual([1, 0.5]);
  for (const [name, saved] of [['Télécharger notice-é-100-1.pdf', 'notice-é-100-1.pdf'], [/rapport\.csv/, 'rapport.csv']] as const) { const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.prose').getByRole('link', { name }).click()]); expect(download.suggestedFilename().normalize('NFC')).toBe(saved); }
  const missing = page.locator('.prose .media-error-box');
  await missing.last().scrollIntoViewIfNeeded();
  await expect(missing.locator('span')).toHaveText(['Fichier introuvable dans le coffre : perdu.wav', 'Fichier introuvable dans le coffre : perdu.pdf', 'Fichier introuvable dans le coffre : perdu.txt', 'Fichier introuvable dans le coffre : perdue.png', 'Média indisponible sur exemple.fr : adresse expirée, accès refusé ou pas de connexion.']);
  await expect(page.locator('.prose img[alt="Perdue"]')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('media-errors.png'), fullPage: true });
  await page.unroute('https://exemple.fr/**');
  await page.route('https://exemple.fr/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>' }));
  await missing.last().getByRole('button', { name: 'Réessayer' }).click(); await expect(missing).toHaveCount(4); await expect(page.locator('.prose img[alt="Refusée"]')).toBeVisible();
});

test('an image is inserted by its address, and a locked page does not offer to replace it (FN-113, FN-118)', async ({ page }) => {
  await page.route('https://exemple.fr/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" fill="#0b6e4f"/></svg>' }));
  await createDocument(page, ''); await page.locator('.prose').click(); await page.keyboard.type('/image'); await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Ajouter une image' }); await dialog.getByRole('tab', { name: 'Intégrer un lien' }).click();
  await dialog.getByLabel('Lien').fill('ciel.png'); await page.keyboard.press('Enter'); await expect(dialog.locator('.media-error')).toBeVisible();
  await dialog.getByLabel('Lien').fill('https://exemple.fr/ciel.svg'); await page.keyboard.press('Enter'); await expect(dialog).toHaveCount(0);
  await expect.poll(() => contentOf(page)).toBe('![](https://exemple.fr/ciel.svg)');
  const made = await makePage(page, { title: 'Image verrouillée', content: 'Avant\n\n![x](https://exemple.fr/ciel.svg)', locked: true });
  await page.goto('/#' + made.id); await page.reload(); await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Image verrouillée');
  await page.locator('.prose img').dblclick(); await expect(page.locator('.image-viewer').getByRole('link', { name: 'Télécharger' })).toBeVisible();
  await expect(page.locator('.image-viewer').getByRole('button', { name: 'Remplacer' })).toHaveCount(0);
});

test('a file whose name has spaces is imported as a block that shows it', async ({ page }) => {
  await createDocument(page, ''); await page.locator('.prose').click(); await page.keyboard.type('/pdf'); await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Ajouter un PDF' }).getByLabel('Choisir un fichier').setInputFiles({ name: 'Mon rapport 100% #1.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await expect(page.locator('.prose .fm-pdf .media-download')).toHaveText('Télécharger Mon-rapport-100-1.pdf');
  await expect.poll(() => contentOf(page)).toMatch(/^::pdf\{src=attachments\/[a-f0-9]{12}-Mon-rapport-100-1\.pdf\}$/);
  await page.reload(); await expect(page.locator('.prose .fm-pdf iframe')).toHaveCount(1);
});

test('blocks go to an exact place in a column, columns change places by dragging and by the menu (FN-075, FN-076, FN-100)', async ({ page }) => {
  await createDocument(page, '::::columns\n:::column\nUn\n\nDeux\n:::\n:::column\nTrois\n:::\n::::\n\nMobile\n\nFin');
  const text = (value: string) => page.locator('.prose').getByText(value, { exact: true }), row = (...cells: string[]) => `::::columns\n${cells.map(cell => `:::column\n${cell}\n:::`).join('\n')}\n::::`;
  const drag = async (from: string, x: number, y: number, marker: string) => {
    const grip = await gripOf(page, text(from)); await page.mouse.move(grip.x, grip.y); await page.mouse.down(); await page.mouse.move(x, y, { steps: 12 });
    await expect(page.locator(marker)).toBeVisible(); await page.screenshot({ path: test.info().outputPath(`${from}.png`) }); await page.mouse.up();
  };
  let box = (await text('Deux').boundingBox())!;
  await drag('Mobile', box.x + 60, box.y + 5, '.block-drop-line:not(.vertical):not(.inside)');
  await expect.poll(() => contentOf(page)).toBe(`${row('Un\n\nMobile\n\nDeux', 'Trois')}\n\nFin`);
  // Out of the row again, then into the gap: a third column in the middle.
  box = (await text('Trois').boundingBox())!;
  await drag('Mobile', box.x - 23, box.y + 10, '.block-drop-line.vertical');
  await expect.poll(() => contentOf(page)).toBe(`${row('Un\n\nDeux', 'Mobile', 'Trois')}\n\nFin`);
  // The empty part of a short column takes the block at its end; the column left empty goes.
  box = (await text('Trois').boundingBox())!; const tall = (await text('Deux').boundingBox())!;
  await drag('Mobile', box.x + 40, tall.y + tall.height - 4, '.block-drop-line.inside');
  await expect.poll(() => contentOf(page)).toBe(`${row('Un\n\nDeux', 'Trois\n\nMobile')}\n\nFin`);
  await gripOf(page, text('Trois')); await page.getByRole('button', { name: 'Déplacer ou modifier le bloc', exact: true }).click();
  const menu = page.locator('.block-menu'); await expect(menu.getByRole('menuitem', { name: 'Déplacer la colonne à droite' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Déplacer la colonne à gauche' }).click();
  await expect.poll(() => contentOf(page)).toBe(`${row('Trois\n\nMobile', 'Un\n\nDeux')}\n\nFin`);
  await press(page, 'ControlOrMeta+z'); await expect.poll(() => contentOf(page)).toBe(`${row('Un\n\nDeux', 'Trois\n\nMobile')}\n\nFin`);
});

test('the edge between two columns: a click writes nothing, Escape cancels', async ({ page }) => {
  const source = '::::columns\n:::column\nGauche\n:::\n:::column\nDroite\n:::\n::::'; await createDocument(page, source);
  const first = page.locator('.prose .fm-column').first(), box = (await first.boundingBox())!, x = box.x + box.width + 23, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up();
  await page.mouse.down(); await page.mouse.move(x + 100, y, { steps: 5 }); expect((await first.boundingBox())!.width).toBeGreaterThan(box.width + 60);
  await page.keyboard.press('Escape'); expect(Math.round((await first.boundingBox())!.width)).toBe(Math.round(box.width)); await page.mouse.up();
  await page.waitForTimeout(700); expect(await contentOf(page)).toBe(source);
});

test('an image is resized under the pointer, in the page and in a column, and aligned (FN-116)', async ({ page }) => {
  await page.route('https://exemple.fr/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600"><rect width="1200" height="600" fill="#0b6e4f"/></svg>' }));
  await createDocument(page, 'Avant\n\n![Page](https://exemple.fr/a.svg)\n\n::::columns\n:::column\n![Colonne](https://exemple.fr/b.svg)\n:::\n:::column\nTexte\n:::\n::::');
  for (const alt of ['Page', 'Colonne']) {
    const image = page.locator(`.prose img[alt="${alt}"]`), figure = page.locator('.prose .image-block').filter({ has: page.locator(`img[alt="${alt}"]`) }), edge = figure.locator('.image-resize-right');
    await image.scrollIntoViewIfNeeded(); await expect.poll(async () => (await image.boundingBox())!.height).toBeGreaterThan(50);
    const before = (await image.boundingBox())!; await image.hover();
    const grip = (await edge.boundingBox())!, x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(100); expect(Math.round((await image.boundingBox())!.width)).toBe(Math.round(before.width));
    await page.mouse.down(); await page.mouse.move(x - before.width / 8, y, { steps: 6 });
    // Centred: both sides come in, the edge stays under the pointer.
    const during = (await edge.boundingBox())!; expect(Math.abs(during.x + during.width / 2 - (x - before.width / 8))).toBeLessThan(4);
    await page.keyboard.press('Escape'); expect(Math.round((await image.boundingBox())!.width)).toBe(Math.round(before.width)); await page.mouse.up();
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - before.width / 8, y, { steps: 6 }); await page.mouse.up();
    await expect.poll(async () => Math.round((await image.boundingBox())!.width / before.width * 100)).toBeGreaterThan(72); expect((await image.boundingBox())!.width / before.width).toBeLessThan(0.78);
    await image.hover(); await figure.getByRole('button', { name: 'Aligner l’image' }).click(); await expect(figure).toHaveClass(/image-align-left/); await expect.poll(async () => Math.abs((await image.boundingBox())!.x - before.x)).toBeLessThan(3);
    await figure.getByRole('button', { name: 'Aligner l’image' }).click(); await expect(figure).toHaveClass(/image-align-right/);
  }
  await expect(page.locator('.save-status')).toHaveText('Enregistré'); await page.reload();
  await expect(page.locator('.prose .image-block.image-align-right')).toHaveCount(2);
});
