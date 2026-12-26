import { test, expect, type Page } from '@playwright/test';

type Stored = { id: string; title: string; parent: string | null; content: string; database?: { properties: { id: string; name: string; type: string; options?: { name: string }[] }[] }; values?: Record<string, unknown> };

async function createDocument(page: Page, content: string, title = 'Recette base') {
  const response = await page.request.post('/api/pages', { data: { title, icon: '🗃️', parent: null, favorite: false, cover: '', content, trashed: false } });
  expect(response.ok()).toBeTruthy();
  const created = await response.json();
  await page.addInitScript(id => localStorage.setItem('fotion-active', id), created.id);
  await page.goto('/');
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue(title);
  return created as Stored;
}
async function slash(page: Page, command: string, label: string) {
  await page.locator('.prose > p').first().click();
  // ProseMirror re-applies its own selection 20 ms after focus; keys sent before that land at the start.
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toBeFocused();
  await page.waitForTimeout(50);
  await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.type(command);
  await expect(page.locator('.slash-menu .chosen')).toContainText(label);
  await page.keyboard.press('Enter');
}
const post = async (page: Page, data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as Stored;
const stored = async (page: Page) => (await (await page.request.get('/api/pages')).json()) as Stored[];

test('an inline table database stores rows as pages and survives a reload', async ({ page }) => {
  const host = await createDocument(page, 'Suivi');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  await expect(view.locator('th')).toHaveText(['AaNom', '☰Étiquettes', '+']);
  await view.getByLabel('Nom de la base de données').fill('Projets');
  await view.getByLabel('Nom de la base de données').press('Enter');

  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  const rowTitle = view.getByLabel('Nom de la ligne');
  await expect(rowTitle).toBeFocused();
  await rowTitle.fill('Lancement'); await rowTitle.press('Enter');

  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.database-menu').getByRole('button', { name: 'Date', exact: true }).click();
  await expect(view.locator('th')).toHaveText(['AaNom', '☰Étiquettes', '▦Date', '+']);
  // Notion's date menu: a typed date, or a day picked in the month grid.
  await view.getByLabel('Date de Lancement').click();
  const dates = page.locator('.date-picker');
  await dates.getByLabel('Date', { exact: true }).fill('2026-11-02'); await page.keyboard.press('Enter');
  await expect(view.getByLabel('Date de Lancement')).toHaveText('2 novembre 2026');
  await view.getByLabel('Date de Lancement').click();
  await expect(dates.locator('.date-picker-month')).toHaveText('novembre 2026');
  await expect(dates.locator('[aria-pressed="true"]')).toHaveText('2');
  await dates.getByRole('button', { name: 'Mois suivant' }).click();
  await expect(dates.locator('.date-picker-month')).toHaveText('décembre 2026');
  await page.screenshot({ path: test.info().outputPath('date-picker.png') });
  await dates.getByRole('button', { name: 'Mois précédent' }).click();
  await dates.getByRole('button', { name: '20 novembre 2026' }).click();
  await expect(dates).toHaveCount(0);
  await expect(view.getByLabel('Date de Lancement')).toHaveText('20 novembre 2026');
  // « Inclure l'heure » adds a time to the value; picking another day keeps it; switching it off drops it.
  await view.getByLabel('Date de Lancement').click();
  await dates.getByRole('switch', { name: 'Inclure l’heure' }).click();
  await expect(view.getByLabel('Date de Lancement')).toHaveText('20 novembre 2026 09:00');
  await dates.getByLabel('Heure').fill('14:30');
  await expect(view.getByLabel('Date de Lancement')).toHaveText('20 novembre 2026 14:30');
  await dates.getByRole('button', { name: '21 novembre 2026' }).click();
  await expect(view.getByLabel('Date de Lancement')).toHaveText('21 novembre 2026 14:30');
  await view.getByLabel('Date de Lancement').click();
  await dates.getByRole('switch', { name: 'Inclure l’heure' }).click();
  await page.keyboard.press('Escape');
  await expect(view.getByLabel('Date de Lancement')).toHaveText('21 novembre 2026');
  await view.getByLabel('Date de Lancement').click();
  await dates.getByRole('button', { name: '20 novembre 2026' }).click();
  await expect(view.getByLabel('Date de Lancement')).toHaveText('20 novembre 2026');

  // Notion's option menu: type to create, Enter to add, × to remove.
  await view.getByLabel('Étiquettes de Lancement').click();
  const picker = page.locator('.option-picker');
  await picker.getByLabel('Rechercher ou créer une option').fill('Urgent');
  await expect(picker.locator('.option-picker-create')).toHaveText('Créer Urgent');
  await page.keyboard.press('Enter');
  await picker.getByLabel('Rechercher ou créer une option').fill('Client'); await page.keyboard.press('Enter');
  await picker.getByLabel('Rechercher ou créer une option').fill('Interne'); await page.keyboard.press('Enter');
  await picker.getByRole('button', { name: 'Retirer Interne' }).click();
  await expect(picker.locator('.option-picker-field .database-tag')).toHaveText(['Urgent×', 'Client×']);
  await picker.getByLabel('Rechercher ou créer une option').fill('urg');
  await expect(picker.locator('.option-picker-item')).toHaveText(['Urgent']);
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(view.locator('.database-cell .database-tag')).toHaveText(['Urgent', 'Client']);
  await page.screenshot({ path: test.info().outputPath('database-table.png') });

  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const database = pages.find(p => p.title === 'Projets')!;
  const row = pages.find(p => p.title === 'Lancement')!;
  expect(pages.find(p => p.id === host.id)!.content).toContain(`::database-view{src=${database.id}}`);
  expect(database.parent).toBe(host.id);
  expect(database.database!.properties.map(p => [p.id, p.type, (p.options ?? []).map(o => o.name)])).toEqual([['tags', 'multi-select', ['Urgent', 'Client', 'Interne']], ['date', 'date', []]]);
  expect(row.parent).toBe(database.id);
  expect(row.values).toEqual({ tags: ['Urgent', 'Client'], date: '2026-11-20' });

  await page.reload();
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Lancement');
  await expect(view.getByLabel('Date de Lancement')).toHaveText('20 novembre 2026');
  await expect(view.locator('.database-cell .database-tag')).toHaveText(['Urgent', 'Client']);
  // Rows belong to the view, not to the sidebar tree.
  await expect(page.getByRole('complementary', { name: 'Navigation principale' }).getByText('Lancement')).toHaveCount(0);
});

test('property menu converts a type, deletes a property, and an open row lists its properties', async ({ page }) => {
  await createDocument(page, 'Base');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await view.getByLabel('Nom de la ligne').fill('Ligne A'); await view.getByLabel('Nom de la ligne').press('Enter');
  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.database-menu').getByRole('button', { name: 'Texte' }).click();
  await view.getByLabel('Texte de Ligne A').fill('Haute'); await view.getByLabel('Texte de Ligne A').press('Enter');
  await expect(view.getByLabel('Texte de Ligne A')).toHaveValue('Haute');

  // Text → Select: the value becomes an option, as in Notion.
  await view.getByRole('button', { name: /Texte$/ }).click();
  const menu = page.locator('.property-menu');
  await menu.getByLabel('Nom de la propriété').fill('Priorité'); await menu.getByLabel('Nom de la propriété').press('Enter');
  await view.getByRole('button', { name: /Priorité$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Sélection', exact: true }).click();
  await expect(view.locator('.database-cell-select .database-tag')).toHaveText(['Haute']);

  await view.getByRole('button', { name: /Étiquettes$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Supprimer la propriété' }).click();
  await expect(view.locator('th')).toHaveText(['AaNom', '⌄Priorité', '+']);

  // « Ouvrir » shows the row in Notion's side peek: title, properties (editable there too) and content.
  await view.locator('.database-cell-title').hover();
  await view.getByRole('button', { name: 'Ouvrir' }).click();
  const peek = page.getByRole('complementary', { name: 'Aperçu de la page' });
  await expect(peek.getByLabel('Titre de la page', { exact: true })).toHaveValue('Ligne A');
  await peek.getByLabel('Titre de la page', { exact: true }).fill('Ligne A1');
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Ligne A1');
  await peek.getByLabel('Titre de la page', { exact: true }).fill('Ligne A');
  await peek.getByRole('textbox', { name: 'Contenu de la page' }).click();
  await page.keyboard.type('Notes de la ligne');
  await page.screenshot({ path: test.info().outputPath('row-peek.png') });
  await page.keyboard.press('Escape');
  await expect(peek).toHaveCount(0);
  await view.locator('.database-cell-title').hover();
  await view.getByRole('button', { name: 'Ouvrir' }).click();
  await peek.getByRole('button', { name: 'Ouvrir en pleine page' }).click();
  await expect(peek).toHaveCount(0);
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Ligne A');
  await expect(page.getByRole('textbox', { name: 'Contenu de la page' })).toContainText('Notes de la ligne');
  const properties = page.locator('.page-properties');
  await expect(properties.locator('.page-property-label')).toHaveText(['Priorité']);
  await properties.getByLabel('Priorité de Ligne A').click();
  await page.locator('.option-picker').getByLabel('Rechercher ou créer une option').fill('Basse'); await page.keyboard.press('Enter');
  await expect(properties.locator('.database-tag')).toHaveText(['Basse']);
  await page.screenshot({ path: test.info().outputPath('row-properties.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const row = pages.find(p => p.title === 'Ligne A')!;
  expect(row.values).toEqual({ texte: 'Basse' });
  const database = pages.find(p => p.id === row.parent)!;
  expect(database.database!.properties.map(p => [p.id, p.name, p.type, (p.options ?? []).map(o => o.name)])).toEqual([['texte', 'Priorité', 'select', ['Haute', 'Basse']]]);
});

test('a board groups cards by status and dragging a card changes its value', async ({ page }) => {
  const host = await createDocument(page, 'Tableau de bord');
  await slash(page, '/vue kanban', 'Vue kanban');
  const view = page.locator('.fm-database-view');
  await expect(view.locator('.database-column-header')).toHaveText(['Pas commencé0', 'En cours0', 'Terminé0']);
  await view.locator('.database-column[data-group="Pas commencé"]').getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect(view.locator('.database-column[data-group="Pas commencé"] .database-card')).toHaveCount(1);
  const card = view.locator('.database-card').first();
  await card.dragTo(view.locator('.database-column[data-group="En cours"]'));
  await expect(view.locator('.database-column[data-group="En cours"] .database-card')).toHaveCount(1);
  await expect(view.locator('.database-column-header')).toHaveText(['Pas commencé0', 'En cours1', 'Terminé0']);
  await page.screenshot({ path: test.info().outputPath('database-board.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const database = pages.find(p => p.database && p.parent === host.id)!;
  const row = pages.find(p => p.parent === database.id)!;
  expect(row.values).toEqual({ status: 'En cours' });

  // « Masquer les groupes vides » keeps only the columns that have cards; it is written as hideEmpty.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Masquer les groupes vides' }).click();
  await expect(view.locator('.database-column-header')).toHaveText(['En cours1']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('hideEmpty=true');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Masquer les groupes vides' }).click();
  await expect(view.locator('.database-column-header')).toHaveCount(3);

  // Right-click on a card opens the row menu: duplicating keeps the column value.
  await view.locator('.database-card').first().click({ button: 'right' });
  await page.locator('.row-menu').getByRole('button', { name: 'Dupliquer' }).click();
  await expect(view.locator('.database-column[data-group="En cours"] .database-card')).toHaveCount(2);
  await view.locator('.database-card').nth(1).click({ button: 'right' });
  await page.locator('.row-menu').getByRole('button', { name: 'Supprimer' }).click();
  await expect(view.locator('.database-column[data-group="En cours"] .database-card')).toHaveCount(1);

  // The view menu switches the layout; the choice is written in the directive.
  for (const [label, item] of [['Liste', '.database-list-item'], ['Galerie', '.database-gallery-item']]) {
    await view.getByRole('button', { name: 'Options de la vue' }).click();
    await page.locator('.view-menu').getByRole('button', { name: label }).click();
    await expect(view.locator(item)).toHaveCount(1);
    await expect(view.locator(item).locator('.database-status')).toHaveText('En cours');
  }
  await page.screenshot({ path: test.info().outputPath('database-gallery.png') });
  // Card size of the gallery: written only when it is not the default (medium).
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Grande' }).click();
  await expect(view.locator('.database-gallery')).toHaveAttribute('data-size', 'large');
  await expect(view.locator('.database-gallery-preview')).toHaveCSS('height', '200px');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Moyenne' }).click();
  await expect(view.locator('.database-gallery-preview')).toHaveCSS('height', '120px');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Tableau' }).click();
  await expect(view.locator('.database-table')).toBeVisible();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain(`::database-view{src=${database.id}}`);

  // A locked page shows the view without editing it; unlocking gives the fields back.
  await page.getByRole('button', { name: 'Options de la page' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Verrouiller la page' }).click();
  await page.keyboard.press('Escape');
  await expect(view.getByRole('button', { name: '+ Nouvelle page' })).toBeHidden();
  await expect(view.getByLabel('Nom de la ligne')).toHaveAttribute('readonly', '');
  await expect(view.getByLabel(/^Statut de/)).toBeDisabled();
  await expect(view.getByRole('button', { name: 'Ouvrir' })).toBeEnabled();
  await page.locator('.locked-indicator').click();
  await expect(view.getByLabel(/^Statut de/)).toBeEnabled();
  await expect(view.getByRole('button', { name: '+ Nouvelle page' })).toBeVisible();
});

test('a view filters, sorts and searches its rows and writes them in the directive', async ({ page }) => {
  const host = await createDocument(page, 'Filtres');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  for (const name of ['Banane', 'Abricot', 'Cerise']) {
    await view.getByRole('button', { name: '+ Nouvelle page' }).click();
    const title = view.locator('.database-title-input:focus');
    await expect(title).toHaveCount(1);
    await title.fill(name); await title.press('Enter');
    await expect(view.getByLabel('Nom de la ligne').last()).toHaveValue(name);
  }
  await view.getByLabel('Étiquettes de Cerise').click();
  await page.locator('.option-picker').getByLabel('Rechercher ou créer une option').fill('Rouge'); await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const names = view.getByLabel('Nom de la ligne');
  const values = () => expect.poll(() => names.evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)));

  await view.getByRole('button', { name: 'Trier' }).click();
  await page.locator('.sort-menu').getByRole('button', { name: 'Nom' }).click();
  await values().toEqual(['Abricot', 'Banane', 'Cerise']);
  await page.locator('.sort-menu').getByRole('button', { name: 'Ordre du tri' }).click();
  await page.locator('.sort-menu').getByRole('option', { name: 'Décroissant' }).click();
  await values().toEqual(['Cerise', 'Banane', 'Abricot']);
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-sort-chip')).toHaveText('↓ Nom');

  // A second sort, then dragged above the first: the order of sorts is their priority.
  await view.locator('.database-sort-chip').click();
  await page.locator('.sort-menu').getByRole('button', { name: '+ Ajouter un tri' }).click();
  await expect(page.locator('.sort-menu .database-rule')).toHaveCount(2);
  await page.locator('.sort-menu [data-sort="1"]').dragTo(page.locator('.sort-menu [data-sort="0"]'));
  await expect(page.locator('.sort-menu').getByRole('button', { name: 'Propriété du tri' }).first()).toHaveText(/Étiquettes/);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('sort=tags:asc,title:desc');
  await page.locator('.sort-menu').getByRole('button', { name: 'Supprimer le tri' }).first().click();
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-sort-chip')).toHaveText('↓ Nom');

  await view.getByRole('button', { name: 'Filtrer' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Étiquettes' }).click();
  await page.locator('.filter-rule-menu').getByRole('button', { name: 'Valeur du filtre' }).click();
  await page.locator('.filter-rule-menu').getByRole('option', { name: 'Rouge' }).click();
  await values().toEqual(['Cerise']);
  // Escape closes the open dropdown first, then the menu.
  await page.locator('.filter-rule-menu').getByRole('button', { name: 'Valeur du filtre' }).click();
  await expect(page.locator('.filter-rule-menu').getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.filter-rule-menu').getByRole('listbox')).toBeHidden();
  await expect(page.locator('.filter-rule-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-filter-chip')).toHaveText('Étiquettes: Rouge');

  // A second rule joined by « Ou » keeps rows matching either one; the join is written in the filter.
  await view.getByRole('button', { name: '+ Filtre' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Nom' }).click();
  await page.locator('.filter-rule-menu').getByLabel('Valeur du filtre').fill('Banane');
  await values().toEqual([]);
  await page.locator('.filter-rule-menu').getByRole('button', { name: 'Lien entre les filtres' }).click();
  await page.locator('.filter-rule-menu').getByRole('option', { name: 'Ou : au moins une' }).click();
  await values().toEqual(['Cerise', 'Banane']);
  await expect(view.locator('.database-chip-join')).toHaveText('ou');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('filter="tags contains Rouge or title = Banane"');
  await page.locator('.filter-rule-menu').getByRole('button', { name: 'Supprimer le filtre' }).click();
  await values().toEqual(['Cerise']);

  // The view menu hides a property in this view only; the directive lists the visible ones.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Étiquettes' }).click();
  await expect(page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Étiquettes' })).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(view.locator('th')).toHaveText(['AaNom', '+']);
  await values().toEqual(['Cerise']);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Étiquettes' }).click();
  await page.keyboard.press('Escape');
  await expect(view.locator('th')).toHaveText(['AaNom', '☰Étiquettes', '+']);

  // A row created under the filter takes its value and stays visible.
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect(names).toHaveCount(2);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await stored(page)).find(p => p.id === host.id)!.content;
  expect(content).toMatch(/::database-view\{src=\S+ sort=title:desc filter="tags contains Rouge"\}/);

  await view.locator('.database-filter-chip').click();
  await page.locator('.filter-rule-menu').getByRole('button', { name: 'Supprimer le filtre' }).click();
  await expect(names).toHaveCount(4);
  await view.getByRole('button', { name: 'Rechercher' }).click();
  await view.getByLabel('Rechercher dans la base').fill('ban');
  await values().toEqual(['Banane']);
  await page.screenshot({ path: test.info().outputPath('database-filters.png') });
});

test('a full-page database is a linked child page whose view shows its own rows', async ({ page }) => {
  const host = await createDocument(page, 'Accueil des bases');
  await slash(page, '/base de données pleine', 'Base de données pleine page');
  const title = page.getByLabel('Titre de la page', { exact: true });
  await expect(title).toHaveValue('');
  await title.fill('Lectures');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la base de données')).toHaveCount(0);
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await view.locator('.database-title-input:focus').fill('Dune'); await page.keyboard.press('Enter');
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Dune');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const database = pages.find(p => p.title === 'Lectures')!;
  expect(database.parent).toBe(host.id);
  expect(database.content.trim()).toBe('::database-view');
  expect(pages.find(p => p.title === 'Dune')!.parent).toBe(database.id);
  expect(pages.find(p => p.id === host.id)!.content).toContain(`::link-to-page{page=${database.id}}`);
});

test('a calendar places pages on their date, creates one on a day and moves it by dragging', async ({ page }) => {
  const host = await createDocument(page, 'Agenda');
  await slash(page, '/vue calendrier', 'Vue calendrier');
  const view = page.locator('.fm-database-view');
  const month = new Date().toLocaleDateString('sv-SE').slice(0, 7), tenth = `${month}-10`, eleventh = `${month}-11`;
  await expect(view.locator('.database-calendar-month')).toHaveText(new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
  await expect(view.locator('.database-calendar-number.today')).toHaveCount(1);

  const day = view.locator(`.database-calendar-day[data-day="${tenth}"]`);
  await day.hover();
  await day.locator('.database-calendar-add').click();
  await expect(day.locator('.database-calendar-card')).toHaveCount(1);
  await day.locator('.database-calendar-card').dragTo(view.locator(`.database-calendar-day[data-day="${eleventh}"]`));
  await expect(view.locator(`.database-calendar-day[data-day="${eleventh}"] .database-calendar-card`)).toHaveCount(1);
  await expect(day.locator('.database-calendar-card')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('database-calendar.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const database = pages.find(p => p.database && p.parent === host.id)!;
  expect(database.database!.properties.map(p => p.type)).toEqual(['date', 'multi-select']);
  expect(pages.find(p => p.parent === database.id)!.values).toEqual({ date: eleventh });
  expect(pages.find(p => p.id === host.id)!.content).toContain(`::database-view{src=${database.id} layout=calendar}`);

  // The month is browsed without being saved.
  await view.getByRole('button', { name: 'Mois suivant' }).click();
  await expect(view.locator(`.database-calendar-day[data-day="${eleventh}"]`)).toHaveCount(0);
  await view.getByRole('button', { name: 'Aujourd’hui' }).click();
  await expect(view.locator(`.database-calendar-day[data-day="${eleventh}"] .database-calendar-card`)).toHaveCount(1);

  // A page without a date is listed under « Sans date » and opens from there.
  await expect(view.getByRole('button', { name: /^Sans date/ })).toHaveCount(0);
  await post(page, { title: 'Plus tard', parent: database.id });
  await page.reload();
  await view.getByRole('button', { name: 'Sans date 1' }).click();
  await page.locator('.undated-menu').getByRole('button', { name: /Plus tard/ }).click();
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer l’aperçu' }).click();

  // Dragged from the list onto a day, it takes that date.
  await view.getByRole('button', { name: 'Sans date 1' }).click();
  await page.locator('.undated-menu').getByRole('button', { name: /Plus tard/ }).dragTo(view.locator(`.database-calendar-day[data-day="${tenth}"]`));
  await expect(view.locator(`.database-calendar-day[data-day="${tenth}"] .database-calendar-card`)).toHaveText('Plus tard');
  // Visible properties other than the date show on the entry.
  await post(page, { title: 'Réunion', parent: database.id, values: { date: tenth, tags: ['Équipe'] } });
  await page.reload();
  await expect(view.locator('.database-calendar-card', { hasText: 'Réunion' }).locator('.database-item-values')).toHaveText('Équipe');
  // Timed entries show their time and come first in the day, by time.
  await post(page, { title: 'Café', parent: database.id, values: { date: `${tenth}T08:15` } });
  await post(page, { title: 'Déjeuner', parent: database.id, values: { date: `${tenth}T12:30` } });
  await page.reload();
  const titles = view.locator(`.database-calendar-day[data-day="${tenth}"] .database-card-title`);
  await expect(titles).toHaveCount(4);
  await expect(titles.nth(0)).toHaveText('08:15Café');
  await expect(titles.nth(1)).toHaveText('12:30Déjeuner');

  // « Afficher : Semaine »: the seven days of the current week, browsed a week at a time.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Semaine' }).click();
  await expect(view.locator('.database-calendar-day')).toHaveCount(7);
  await expect(view.locator('.database-calendar-number.today')).toHaveCount(1);
  await expect(view.locator('.database-calendar-month')).toHaveText(/^Semaine du /);
  const firstDay = await view.locator('.database-calendar-day').first().getAttribute('data-day');
  expect(new Date(`${firstDay}T00:00:00`).getDay()).toBe(1);
  await view.getByRole('button', { name: 'Semaine suivante' }).click();
  await expect(view.locator('.database-calendar-number.today')).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('scale=week');
  await expect(view.getByRole('button', { name: /^Sans date/ })).toHaveCount(0);
});

test('a table footer calculates a column on the shown rows; the row menu duplicates and deletes rows', async ({ page }) => {
  const host = await createDocument(page, 'Budget');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.database-menu').getByRole('button', { name: 'Nombre' }).click();
  for (const [name, amount] of [['Loyer', '800'], ['Courses', '250,5']]) {
    await view.getByRole('button', { name: '+ Nouvelle page' }).click();
    const title = view.getByLabel('Nom de la ligne').last();
    await expect(title).toBeFocused();
    await title.fill(name); await title.press('Enter');
    await view.getByLabel(`Nombre de ${name}`).fill(amount); await view.getByLabel(`Nombre de ${name}`).press('Enter');
  }
  await view.getByRole('button', { name: 'Calculer la colonne « Nombre »' }).click();
  await page.locator('.calc-menu').getByRole('button', { name: 'Somme' }).click();
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nombre »' })).toHaveText('Somme1 050,5');
  // « Calculer » shows only while the pointer is over the table.
  await view.locator('.database-table').hover();
  await view.getByRole('button', { name: 'Calculer la colonne « Nom »' }).click();
  await page.locator('.calc-menu').getByRole('button', { name: 'Tout compter' }).click();
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nom »' })).toHaveText('Total2');
  await page.screenshot({ path: test.info().outputPath('database-calc.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await stored(page)).find(p => p.id === host.id)!.content;
  expect(content).toContain("calc=nombre:sum,title:count}");

  // The row menu duplicates a row with its values, then deletes the copy to the trash; the footer follows.
  await view.locator('tr', { has: page.getByLabel('Nombre de Loyer') }).hover();
  await view.getByRole('button', { name: 'Actions de Loyer' }).click();
  await page.locator('.row-menu').getByRole('button', { name: 'Dupliquer' }).click();
  await expect(view.getByLabel('Nombre de Loyer (copie)')).toHaveValue('800');
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nombre »' })).toHaveText('Somme1 850,5');
  await view.locator('tr', { has: page.getByLabel('Nombre de Loyer (copie)') }).hover();
  await view.getByRole('button', { name: 'Actions de Loyer (copie)' }).click();
  await page.locator('.row-menu').getByRole('button', { name: 'Supprimer' }).click();
  await expect(view.getByLabel('Nombre de Loyer (copie)')).toHaveCount(0);
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nom »' })).toHaveText('Total2');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.title === 'Loyer (copie)')).toMatchObject({ trashed: true, values: { nombre: 800 } });

  // A number format changes the display only: the cell, the footer; the file keeps the plain number.
  await view.getByRole('button', { name: /Nombre$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Euro' }).click();
  await expect(view.getByLabel('Nombre de Loyer')).toHaveValue(/^800,00\s€$/);
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nombre »' })).toHaveText(/^Somme1\s050,50\s€$/);
  await view.getByLabel('Nombre de Loyer').focus();
  await expect(view.getByLabel('Nombre de Loyer')).toHaveValue('800');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const budget = (await stored(page)).find(p => p.database && p.parent === host.id)!;
  expect(budget.database!.properties.find(p => p.id === 'nombre')).toMatchObject({ format: 'euro' });
  expect((await stored(page)).find(p => p.title === 'Loyer')!.values).toEqual({ nombre: 800 });

  // Dragging a column header reorders the columns of this view only.
  await view.locator('th[data-property="nombre"]').dragTo(view.locator('th[data-property="tags"]'));
  await expect(view.locator('thead th')).toHaveText(['AaNom', '#Nombre', '☰Étiquettes', '+']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('properties=nombre,tags');

  // « Masquer dans la vue » from the header menu hides the column in this view; the view menu shows it again.
  await view.getByRole('button', { name: /Étiquettes$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Masquer dans la vue' }).click();
  await expect(view.locator('thead th')).toHaveText(['AaNom', '#Nombre', '+']);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Étiquettes' }).click();
  await expect(view.locator('thead th')).toHaveText(['AaNom', '#Nombre', '☰Étiquettes', '+']);

  // The view menu lists visible properties in the view's order; dragging one there reorders the columns too.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  const menu = page.locator('.view-menu');
  await expect(menu.locator('[data-property]')).toHaveText([/Nombre/, /Étiquettes/]);
  await menu.locator('[data-property="tags"]').dragTo(menu.locator('[data-property="nombre"]'));
  await expect(menu.locator('[data-property]')).toHaveText([/Étiquettes/, /Nombre/]);
  await page.keyboard.press('Escape');
  await expect(view.locator('thead th')).toHaveText(['AaNom', '☰Étiquettes', '#Nombre', '+']);
});

test('a gallery card shows the cover of its page, or the start of its content', async ({ page }) => {
  const post = async (data: Record<string, unknown>) => (await (await page.request.post('/api/pages', { data: { icon: '', parent: null, favorite: false, cover: '', content: '', trashed: false, ...data } })).json()) as Stored;
  const database = await post({ title: 'Lieux', database: { properties: [] } });
  await post({ title: 'Lac', parent: database.id, cover: 'sage' });
  await post({ title: 'Col', parent: database.id, cover: 'landscape' });
  await post({ title: 'Notes', parent: database.id, content: '# Départ\n\nPrendre le **train** de 8 h.' });
  await createDocument(page, `::database-view{src=${database.id} layout=gallery}`, 'Voyages');
  const view = page.locator('.fm-database-view');
  await expect(view.locator('.database-gallery-item')).toHaveCount(3);
  await expect(view.locator('.database-gallery-item', { hasText: 'Lac' }).locator('.database-gallery-preview')).toHaveCSS('background-color', 'rgb(209, 220, 209)');
  await expect(view.locator('.database-gallery-item', { hasText: 'Col' }).locator('.database-gallery-preview img')).toHaveAttribute('src', '/landscape.svg');
  // Without a cover, the card previews the start of the page as plain text.
  await expect(view.locator('.database-gallery-item', { hasText: 'Notes' }).locator('.database-gallery-preview')).toHaveText('Départ\nPrendre le train de 8 h.', { useInnerText: true });

  // « Flux »: each page with its title and the start of its content, one under the other.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Flux' }).click();
  await expect(view.locator('.database-feed-item')).toHaveCount(3);
  await expect(view.locator('.database-feed-item', { hasText: 'Notes' }).locator('.database-feed-text')).toHaveText('Départ\nPrendre le train de 8 h.', { useInnerText: true });
  // A page dragged onto another goes before it.
  const lastTitle = (await view.locator('.database-feed-item .database-feed-title').last().textContent())!;
  await view.locator('.database-feed-item').last().dragTo(view.locator('.database-feed-item').first());
  await expect(view.locator('.database-feed-item .database-feed-title').first()).toHaveText(lastTitle);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Galerie' }).click();

  // « Aperçu de la carte »: page content everywhere, then no preview at all.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Contenu de la page' }).click();
  await expect(view.locator('.database-gallery-preview img')).toHaveCount(0);
  await expect(view.locator('.database-gallery-preview[class*="cover-"]')).toHaveCount(0);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Aucun' }).click();
  await expect(view.locator('.database-gallery-preview')).toHaveCount(0);
  await expect(view.locator('.database-gallery-item')).toHaveCount(3);
});

test('URL, e-mail and phone cells offer a link that opens them', async ({ page }) => {
  const database = await post(page, { title: 'Contacts', database: { properties: [{ id: 'site', name: 'Site', type: 'url' }, { id: 'mail', name: 'E-mail', type: 'email' }, { id: 'tel', name: 'Téléphone', type: 'phone' }] } });
  await post(page, { title: 'Alice', parent: database.id, values: { site: 'example.com', mail: 'alice@example.com', tel: '06 12 34 56 78' } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Annuaire');
  const view = page.locator('.fm-database-view');
  await expect(view.getByRole('link', { name: 'Ouvrir Site de Alice' })).toHaveAttribute('href', 'https://example.com');
  await expect(view.getByRole('link', { name: 'Ouvrir Site de Alice' })).toHaveAttribute('target', '_blank');
  await expect(view.getByRole('link', { name: 'Ouvrir E-mail de Alice' })).toHaveAttribute('href', 'mailto:alice@example.com');
  await expect(view.getByRole('link', { name: 'Ouvrir Téléphone de Alice' })).toHaveAttribute('href', 'tel:0612345678');
});

test('a last edited property shows when each row file was saved and cannot be edited', async ({ page }) => {
  await createDocument(page, 'Journal');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  const title = view.getByLabel('Nom de la ligne');
  await expect(title).toBeFocused();
  await title.fill('Note'); await title.press('Enter');
  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.database-menu').getByRole('button', { name: 'Dernière modification' }).click();
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const cell = view.getByLabel('Dernière modification de Note');
  await expect(cell).toContainText(today);
  await expect(cell.locator('input')).toHaveCount(0);
});

test('a board card shows its visible values except the grouping one', async ({ page }) => {
  const database = await post(page, { title: 'Ventes', database: { properties: [{ id: 'status', name: 'Statut', type: 'status' }, { id: 'prix', name: 'Prix', type: 'number', format: 'euro' }, { id: 'tags', name: 'Étiquettes', type: 'multi-select' }] } });
  await post(page, { title: 'Vélo', parent: database.id, values: { status: 'En cours', prix: 800, tags: ['Sport'] } });
  await createDocument(page, `::database-view{src=${database.id} layout=board}`, 'Suivi des ventes');
  const card = page.locator('.fm-database-view .database-card', { hasText: 'Vélo' });
  await expect(card.locator('.database-item-values')).toHaveText(/^800,00\s€Sport$/);
});

test('an ID property numbers existing rows, then each new or duplicated row, with a prefix', async ({ page }) => {
  const database = await post(page, { title: 'Tickets', database: { properties: [] } });
  await post(page, { title: 'Bug A', parent: database.id });
  await post(page, { title: 'Bug B', parent: database.id });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Support');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.database-menu').getByRole('button', { name: 'ID', exact: true }).click();
  await expect(view.getByLabel('ID de Bug A')).toHaveText('1');
  await expect(view.getByLabel('ID de Bug B')).toHaveText('2');

  await view.getByRole('button', { name: /ID$/ }).first().click();
  await page.getByLabel('Préfixe de l’ID').fill('BUG'); await page.keyboard.press('Enter');
  await expect(view.getByLabel('ID de Bug A')).toHaveText('BUG-1');

  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect(view.getByLabel('ID de Sans titre')).toHaveText('BUG-3');
  await view.locator('tr', { has: page.getByLabel('ID de Bug A') }).hover();
  await view.getByRole('button', { name: 'Actions de Bug A' }).click();
  await page.locator('.row-menu').getByRole('button', { name: 'Dupliquer' }).click();
  await expect(view.getByLabel('ID de Bug A (copie)')).toHaveText('BUG-4');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = (await stored(page)).find(p => p.id === database.id)!;
  expect(saved.database!.properties[0]).toMatchObject({ type: 'unique-id', prefix: 'BUG', next: 5 });
});

test('a number can show as a bar or a ring filled to value / divideBy', async ({ page }) => {
  const database = await post(page, { title: 'Projets', database: { properties: [{ id: 'avancement', name: 'Avancement', type: 'number', display: 'bar' }] } });
  await post(page, { title: 'Site', parent: database.id, values: { avancement: 25 } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Portefeuille');
  const view = page.locator('.fm-database-view');
  await expect(view.getByRole('meter', { name: /^Avancement de Site/ })).toHaveAttribute('aria-valuenow', '25');
  await expect(view.locator('.database-number-bar')).toBeVisible();

  await view.getByRole('button', { name: /Avancement$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Anneau' }).click();
  await view.getByRole('button', { name: /Avancement$/ }).click();
  await page.getByLabel('Diviser par').fill('50'); await page.keyboard.press('Enter');
  await expect(view.locator('.database-number-ring')).toHaveAttribute('aria-valuenow', '50');
  await page.screenshot({ path: test.info().outputPath('number-ring.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === database.id)!.database!.properties[0]).toMatchObject({ display: 'ring', divideBy: 50 });

  // Dragging a column edge resizes it in this view; the width survives a reload.
  const head = view.locator('th[data-property="avancement"]');
  const box = (await head.boundingBox())!;
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 100, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const content = (await stored(page)).find(p => p.title === 'Portefeuille')!.content;
  const saved = Number(content.match(/columnWidths=avancement:(\d+)/)?.[1]);
  expect(saved).toBeGreaterThan(box.width + 80);
  await page.reload();
  await expect(view.locator('th[data-property="avancement"]')).toHaveAttribute('style', `width: ${saved}px;`);
  expect((await view.locator('th[data-property="avancement"]').boundingBox())!.width).toBeGreaterThan(box.width + 80);
});

test('a date filter can use a relative date that follows the calendar', async ({ page }) => {
  const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('sv-SE'); };
  const database = await post(page, { title: 'Échéancier', database: { properties: [{ id: 'due', name: 'Échéance', type: 'date' }] } });
  for (const [title, offset] of [['Hier', -1], ['Aujourd’hui', 0], ['Plus tard', 10]] as const) await post(page, { title, parent: database.id, values: { due: day(offset) } });
  const host = await createDocument(page, `::database-view{src=${database.id} sort=due:asc}`, 'À venir');
  const view = page.locator('.fm-database-view');
  const names = () => expect.poll(() => view.getByLabel('Nom de la ligne').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)));
  await view.getByRole('button', { name: 'Filtrer' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Échéance' }).click();
  const menu = page.locator('.filter-rule-menu');
  await menu.getByRole('button', { name: 'Condition du filtre' }).click();
  await menu.getByRole('option', { name: 'Est le ou après' }).click();
  await menu.getByRole('button', { name: 'Date du filtre' }).click();
  await menu.getByRole('option', { name: 'Aujourd’hui' }).click();
  await names().toEqual(['Aujourd’hui', 'Plus tard']);
  await expect(menu.getByLabel('Valeur du filtre')).toBeHidden();
  await menu.getByRole('button', { name: 'Date du filtre' }).click();
  await menu.getByRole('option', { name: 'Dans une semaine' }).click();
  await names().toEqual(['Plus tard']);
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-filter-chip')).toHaveText('Échéance: dans une semaine');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('filter="due >= next-week"');
});

test('a view loads its limit of pages, then more on demand; the footer counts them all', async ({ page }) => {
  const database = await post(page, { title: 'Inventaire', database: { properties: [] } });
  for (let n = 1; n <= 12; n++) await post(page, { title: `Article ${String(n).padStart(2, '0')}`, parent: database.id });
  const host = await createDocument(page, `::database-view{src=${database.id} sort=title:asc calc=title:count}`, 'Stock');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(12);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: '10 pages' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(10);
  await expect(view.getByRole('button', { name: 'Calculer la colonne « Nom »' })).toHaveText('Total12');
  await view.getByRole('button', { name: 'Charger plus (2 restantes)' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(12);
  await expect(view.locator('.database-load-more')).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('limit=10');
});

test('« Retour à la ligne » wraps long titles and texts in the table', async ({ page }) => {
  const long = 'Un titre très long qui ne tient pas dans la largeur de la colonne du tableau';
  const database = await post(page, { title: 'Notes', database: { properties: [{ id: 'resume', name: 'Résumé', type: 'text' }] } });
  await post(page, { title: long, parent: database.id, values: { resume: long } });
  const host = await createDocument(page, `::database-view{src=${database.id}}`, 'Lecture');
  const view = page.locator('.fm-database-view');
  const title = view.getByLabel('Nom de la ligne');
  const oneLine = (await title.boundingBox())!.height;
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Retour à la ligne' }).click();
  await expect(view.locator('textarea.database-title-input')).toHaveValue(long);
  await expect(view.locator(`textarea[aria-label="Résumé de ${long}"]`)).toHaveValue(long);
  expect((await title.boundingBox())!.height).toBeGreaterThan(oneLine * 1.5);
  // Enter still validates the title instead of adding a line break.
  await title.fill('Court'); await title.press('Enter');
  await expect(title).toHaveValue('Court');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  expect(pages.find(p => p.parent === database.id)!.title).toBe('Court');
  expect(pages.find(p => p.id === host.id)!.content).toContain('wrap=true');
});

test('a board group can be hidden and shown again, names with commas included', async ({ page }) => {
  const database = await post(page, { title: 'Pipeline', database: { properties: [{ id: 'etape', name: 'Étape', type: 'select', options: [{ name: 'Lead, froid', color: 'blue' }, { name: 'Signé', color: 'green' }] }] } });
  await post(page, { title: 'Acme', parent: database.id, values: { etape: 'Lead, froid' } });
  await post(page, { title: 'Globex', parent: database.id });
  const host = await createDocument(page, `::database-view{src=${database.id} layout=board}`, 'Ventes');
  const view = page.locator('.fm-database-view');
  await expect(view.locator('.database-column')).toHaveCount(3);
  for (const name of ['Lead, froid', 'Sans étape']) {
    await view.locator('.database-column', { hasText: name }).hover();
    await view.getByRole('button', { name: `Masquer le groupe ${name}` }).click();
  }
  await expect(view.locator('.database-column')).toHaveCount(1);
  const hiddenItems = view.locator('.database-hidden-groups .kit-menu-item');
  await expect(hiddenItems).toHaveCount(2);
  // Listed in the board's column order: « Sans … » first.
  await expect(hiddenItems).toHaveText(['Sans étape1', 'Lead, froid1']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('hiddenGroups=Lead%2C%20froid,}');
  await page.reload();
  await expect(view.locator('.database-column')).toHaveCount(1);
  await view.getByRole('button', { name: 'Afficher le groupe Lead, froid' }).click();
  await view.getByRole('button', { name: 'Afficher le groupe Sans étape' }).click();
  await expect(view.locator('.database-column')).toHaveCount(3);
  await expect(view.locator('.database-hidden-groups')).toHaveCount(0);

  // Dragging a column header before another reorders the options of the property, hence the groups.
  await view.locator('.database-column[data-group="Signé"] .database-column-header').dragTo(view.locator('.database-column[data-group="Lead, froid"] .database-column-header'));
  await expect.poll(() => view.locator('.database-column').evaluateAll(columns => columns.map(c => (c as HTMLElement).dataset.group))).toEqual(['', 'Signé', 'Lead, froid']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === database.id)!.database!.properties[0].options!.map(o => o.name)).toEqual(['Signé', 'Lead, froid']);
});

test('a files property links its files, imports one into the vault and removes one', async ({ page }) => {
  const database = await post(page, { title: 'Dossiers', database: { properties: [{ id: 'pj', name: 'Pièces jointes', type: 'files' }] } });
  await post(page, { title: 'Client', parent: database.id, values: { pj: ['https://exemple.fr/devis.pdf'] } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Clients');
  const view = page.locator('.fm-database-view');
  await expect(view.getByRole('link', { name: 'devis.pdf' })).toHaveAttribute('href', 'https://exemple.fr/devis.pdf');
  await view.getByLabel('Pièces jointes de Client', { exact: true }).hover();
  await view.getByRole('button', { name: 'Modifier Pièces jointes de Client' }).click();
  const menu = page.locator('.files-menu');
  await menu.locator('input[type=file]').setInputFiles({ name: 'contrat.txt', mimeType: 'text/plain', buffer: Buffer.from('Contrat') });
  await expect(menu.locator('.database-rule-name')).toHaveText(['devis.pdf', 'contrat.txt']);
  await menu.getByRole('button', { name: 'Retirer devis.pdf' }).click();
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-file')).toHaveText(['contrat.txt']);
  const href = await view.getByRole('link', { name: 'contrat.txt' }).getAttribute('href');
  expect(href).toMatch(/^\/attachments\//);
  expect(await (await page.request.get(href!)).text()).toBe('Contrat');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.title === 'Client')!.values!.pj).toEqual([href!.slice(1)]);
});

test('a gallery card can preview the first image of a files property', async ({ page }) => {
  const database = await post(page, { title: 'Photos', database: { properties: [{ id: 'pj', name: 'Pièces jointes', type: 'files' }] } });
  await post(page, { title: 'Plage', parent: database.id, values: { pj: ['attachments/abc-notes.pdf', 'https://exemple.fr/plage.png'] } });
  await createDocument(page, `::database-view{src=${database.id} layout=gallery}`, 'Album');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  // The files property is offered as a preview (a button, unlike its visibility checkbox).
  await page.locator('.view-menu').getByRole('button', { name: 'Pièces jointes' }).click();
  await expect(view.locator('.database-gallery-preview img')).toHaveAttribute('src', 'https://exemple.fr/plage.png');
  // In a table cell, the image shows as a thumbnail named for screen readers; the PDF keeps its name.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Tableau' }).click();
  await expect(view.getByRole('link', { name: 'plage.png' }).locator('img')).toHaveAttribute('src', 'https://exemple.fr/plage.png');
  await expect(view.getByRole('link', { name: 'abc-notes.pdf' })).toHaveText('abc-notes.pdf');
});

test('a relation links rows of another database, chosen in its property menu', async ({ page }) => {
  const clients = await post(page, { title: 'Clients', database: { properties: [] } });
  const acme = await post(page, { title: 'Acme', parent: clients.id });
  const globex = await post(page, { title: 'Globex', parent: clients.id });
  const projects = await post(page, { title: 'Projets', database: { properties: [{ id: 'client', name: 'Client', type: 'relation' }] } });
  await post(page, { title: 'Site', parent: projects.id });
  await createDocument(page, `::database-view{src=${projects.id}}`, 'Suivi');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Client de Site', { exact: true })).toContainText('Choisissez la base liée');

  await view.getByRole('button', { name: /Client$/ }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Lier à Clients' }).click();
  await view.getByLabel('Client de Site', { exact: true }).hover();
  await view.getByRole('button', { name: 'Modifier Client de Site' }).click();
  const menu = page.locator('.relation-menu');
  await expect(menu.getByRole('menuitemcheckbox')).toHaveCount(2);
  await menu.getByLabel('Rechercher une page liée').fill('glo');
  await expect(menu.getByRole('menuitemcheckbox')).toHaveCount(1);
  await menu.getByRole('menuitemcheckbox', { name: /Globex/ }).click();
  await expect(menu.getByRole('menuitemcheckbox', { name: /Globex/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-relation')).toHaveText([/Globex/]);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  expect(pages.find(p => p.parent === projects.id)!.values).toEqual({ client: [globex.id] });
  expect(pages.find(p => p.id === projects.id)!.database!.properties[0]).toMatchObject({ target: clients.id });
  expect(acme.id).not.toBe(globex.id);

  // « Afficher dans Clients » adds the reverse property and mirrors the existing link; unlinking clears both sides.
  await view.getByRole('button', { name: /Client$/ }).click();
  await page.locator('.property-menu').getByRole('menuitemcheckbox', { name: /Afficher dans Clients/ }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  let saved = await stored(page);
  const reverse = saved.find(p => p.id === clients.id)!.database!.properties.find(p => p.type === 'relation')!;
  expect(reverse).toMatchObject({ name: 'Projets', target: projects.id, reciprocal: 'client' });
  const site = saved.find(p => p.parent === projects.id)!;
  expect(saved.find(p => p.id === globex.id)!.values).toEqual({ [reverse.id]: [site.id] });
  await view.getByLabel('Client de Site', { exact: true }).hover();
  await view.getByRole('button', { name: 'Modifier Client de Site' }).click();
  await menu.getByRole('menuitemcheckbox', { name: /Globex/ }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  saved = await stored(page);
  expect(saved.find(p => p.id === globex.id)!.values ?? {}).toEqual({});

  await view.getByLabel('Client de Site', { exact: true }).hover();
  await view.getByRole('button', { name: 'Modifier Client de Site' }).click();
  await menu.getByRole('menuitemcheckbox', { name: /Acme/ }).click();
  await page.keyboard.press('Escape');

  // A relation filter picks a page of the related database by its title.
  await view.getByRole('button', { name: 'Filtrer' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Client' }).click();
  const rule = page.locator('.filter-rule-menu');
  await rule.getByRole('button', { name: 'Valeur du filtre' }).click();
  await rule.getByRole('option', { name: 'Globex' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(0);
  await rule.getByRole('button', { name: 'Valeur du filtre' }).click();
  await rule.getByRole('option', { name: 'Acme' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Site');
  await page.keyboard.press('Escape');
  await expect(view.locator('.database-filter-chip')).toHaveText('Client: Acme');
  await view.locator('.database-relation').click();
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toBeVisible();
});

test('a rollup sums a property of the related pages, set up in its property menu', async ({ page }) => {
  const tasks = await post(page, { title: 'Tâches', database: { properties: [{ id: 'heures', name: 'Heures', type: 'number' }] } });
  const a = await post(page, { title: 'Maquette', parent: tasks.id, values: { heures: 3 } });
  const b = await post(page, { title: 'Code', parent: tasks.id, values: { heures: 5.5 } });
  const projects = await post(page, { title: 'Chantiers', database: { properties: [{ id: 'taches', name: 'Tâches', type: 'relation', target: tasks.id }, { id: 'total', name: 'Total', type: 'rollup' }] } });
  await post(page, { title: 'Refonte', parent: projects.id, values: { taches: [a.id, b.id] } });
  await createDocument(page, `::database-view{src=${projects.id}}`, 'Planning');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Total de Refonte')).toContainText('Configurez l’agrégation');
  await view.getByRole('button', { name: /Total$/ }).click();
  const menu = page.locator('.property-menu');
  await menu.getByRole('button', { name: 'Relation Tâches' }).click();
  await expect(view.getByLabel('Total de Refonte')).toHaveText('Maquette, Code');
  await menu.getByRole('button', { name: 'Propriété Heures' }).click();
  await menu.getByRole('button', { name: 'Calcul Somme' }).click();
  await expect(view.getByLabel('Total de Refonte')).toHaveText('8.5');
  await page.keyboard.press('Escape');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = await stored(page);
  expect(saved.find(p => p.id === projects.id)!.database!.properties[1]).toMatchObject({ rollup: { relation: 'taches', property: 'heures', calc: 'sum' } });
  expect(saved.find(p => p.parent === projects.id)!.values).toEqual({ taches: [a.id, b.id] });
});

test('a creation date column shows when each page was made and filters on it', async ({ page }) => {
  const notes = await post(page, { title: 'Journal daté', database: { properties: [{ id: 'ne', name: 'Créée', type: 'created' }] } });
  await post(page, { title: 'Première', parent: notes.id });
  await createDocument(page, `::database-view{src=${notes.id} filter="ne = today"}`, 'Journal');
  const cell = page.locator('.fm-database-view').getByLabel('Créée de Première');
  await expect(cell).toContainText(String(new Date().getFullYear()));
  await expect(cell).toHaveAttribute('aria-readonly', 'true');
});

test('a database block holds several views as tabs, each with its own settings', async ({ page }) => {
  const base = await post(page, { title: 'Tâches', database: { properties: [{ id: 'etat', name: 'État', type: 'status' }] } });
  await post(page, { title: 'Écrire', parent: base.id, values: { etat: 'En cours' } });
  const host = await createDocument(page, `::database-view{src=${base.id}}`, 'Onglets');
  const blocks = page.locator('.fm-database-views'), tabs = blocks.getByRole('tab'), open = page.locator('.fm-database-view:visible'), menu = page.locator('.view-menu');
  const content = async () => (await stored(page)).find(p => p.id === host.id)!.content;
  await page.getByRole('button', { name: 'Ajouter une vue' }).click();
  await menu.getByRole('button', { name: 'Kanban' }).click();
  await expect(tabs).toHaveText(['Tableau', 'Kanban']);
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(open).toHaveCount(1);
  await expect(open.locator('.database-card')).toHaveCount(1);

  await open.getByRole('button', { name: 'Options de la vue' }).click();
  await menu.getByLabel('Nom de la vue').fill('Suivi');
  await menu.getByLabel('Nom de la vue').press('Enter');
  await expect(tabs).toHaveText(['Tableau', 'Suivi']);
  await tabs.nth(1).press('ArrowLeft');
  await expect(tabs.nth(0)).toBeFocused();
  await expect(open.locator('table')).toBeVisible();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await content()).trim()).toBe(`:::database-views\n::database-view{src=${base.id}}\n::database-view[Suivi]{src=${base.id} layout=board}\n:::`);

  await page.reload();
  await expect(tabs).toHaveText(['Tableau', 'Suivi']);
  await open.getByRole('button', { name: 'Options de la vue' }).click();
  await menu.getByRole('button', { name: 'Déplacer la vue à droite' }).click();
  await expect(tabs).toHaveText(['Suivi', 'Tableau']);
  await open.getByRole('button', { name: 'Options de la vue' }).click();
  await menu.getByRole('button', { name: 'Supprimer la vue' }).click();
  await expect(blocks).toHaveCount(0);
  await expect(open.locator('.database-card')).toHaveCount(1);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await content()).trim()).toBe(`::database-view[Suivi]{src=${base.id} layout=board}`);
  expect((await stored(page)).filter(p => p.parent === base.id)).toHaveLength(1);
});

test('a date takes an end date, shown over its days in the calendar and moved as a whole', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:00'));
  const base = await post(page, { title: 'Séjours', database: { properties: [{ id: 'dates', name: 'Dates', type: 'date', dateFormat: 'dmy' }] } });
  const trip = await post(page, { title: 'Lyon', parent: base.id, values: { dates: '2026-11-17' } });
  await createDocument(page, `::database-view{src=${base.id}}\n\n::database-view{src=${base.id} layout=calendar}`, 'Voyages');
  const table = page.locator('.fm-database-view').first(), calendar = page.locator('.fm-database-view').nth(1), dates = page.locator('.date-picker');
  const value = async () => (await stored(page)).find(p => p.id === trip.id)!.values!.dates;
  await table.getByLabel('Dates de Lyon').click();
  await dates.getByRole('switch', { name: 'Date de fin' }).click();
  await dates.getByRole('button', { name: '19 novembre 2026' }).click();
  await expect(table.getByLabel('Dates de Lyon')).toHaveText('17/11/2026 → 19/11/2026');
  await expect.poll(value).toBe('2026-11-17/2026-11-19');
  for (const day of ['17', '18', '19']) await expect(calendar.locator(`[data-day="2026-11-${day}"] .database-card`)).toHaveCount(1);
  await expect(calendar.locator('[data-day="2026-11-20"] .database-card')).toHaveCount(0);
  // Taken by its middle day and dropped a week later: both ends move.
  await calendar.locator('[data-day="2026-11-18"] .database-card').dragTo(calendar.locator('[data-day="2026-11-25"]'));
  await expect.poll(value).toBe('2026-11-24/2026-11-26');
  await table.getByLabel('Dates de Lyon').click();
  await dates.getByLabel('Date de fin', { exact: true }).and(page.locator('input')).fill('2026-11-01');
  await dates.getByLabel('Date de fin', { exact: true }).and(page.locator('input')).press('Enter');
  await expect(dates.getByLabel('Date de fin', { exact: true }).and(page.locator('input'))).toHaveAttribute('aria-invalid', 'true');
  await dates.getByRole('switch', { name: 'Date de fin' }).click();
  await expect.poll(value).toBe('2026-11-24');
});

test('a timeline draws pages from start to end, moves and stretches them with the mouse and the keyboard', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:00'));
  const base = await post(page, { title: 'Chantier', database: { properties: [{ id: 'dates', name: 'Dates', type: 'date' }] } });
  const task = await post(page, { title: 'Peinture', parent: base.id, values: { dates: '2026-11-05T09:00/2026-11-07T17:00' } });
  await post(page, { title: 'Hors période', parent: base.id, values: { dates: '2027-03-01' } });
  await createDocument(page, `::database-view{src=${base.id} layout=timeline}`, 'Planning du chantier');
  const view = page.locator('.fm-database-view'), bar = view.locator(`.database-timeline-bar[data-row="${task.id}"]`);
  const value = async () => (await stored(page)).find(p => p.id === task.id)!.values!.dates;
  await expect(view.locator('.database-timeline-bar')).toHaveCount(1);
  await expect(bar).toHaveCSS('grid-column-start', '5'); await expect(bar).toHaveCSS('grid-column-end', '8');
  const day = (await view.locator('.database-timeline-grid').evaluate(node => node.clientWidth)) / 30;
  const drag = async (x: number, y: number, days: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + day * days, y, { steps: 5 }); await page.mouse.up(); };
  let box = (await bar.boundingBox())!;
  await drag(box.x + 20, box.y + box.height / 2, 3);
  await expect.poll(value).toBe('2026-11-08T09:00/2026-11-10T17:00');
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toHaveCount(0);
  await expect(bar).toHaveCSS('grid-column-start', '8');
  box = (await bar.boundingBox())!;
  await drag(box.x + box.width - 3, box.y + box.height / 2, 2);
  await expect.poll(value).toBe('2026-11-08T09:00/2026-11-12T17:00');
  const title = bar.locator('.database-card-title');
  await title.press('ArrowLeft');
  await expect.poll(value).toBe('2026-11-07T09:00/2026-11-11T17:00');
  await expect(title).toBeFocused();
  await title.press('Shift+ArrowRight');
  await expect.poll(value).toBe('2026-11-07T09:00/2026-11-12T17:00');
  await page.screenshot({ path: test.info().outputPath('timeline.png') });
  await title.click();
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toBeVisible();
});

test('filters are grouped to mix « et » and « ou », and formulas are filtered, sorted and totalled', async ({ page }) => {
  const base = await post(page, { title: 'Stock', database: { properties: [{ id: 'prix', name: 'Prix', type: 'number' }, { id: 'total', name: 'Total', type: 'formula', formula: 'prop("Prix") * 2' }] } });
  for (const [title, prix] of [['Clou', 1], ['Lampe', 30], ['Table', 90]] as const) await post(page, { title, parent: base.id, values: { prix } });
  const host = await createDocument(page, `::database-view{src=${base.id} sort=total:desc calc=total:sum filter="title = Clou or total > 100"}`, 'Inventaire');
  const view = page.locator('.fm-database-view'), chips = view.locator('.database-filter-chip'), names = view.getByLabel('Nom de la ligne');
  const titles = () => names.evaluateAll(nodes => nodes.map(node => (node as HTMLInputElement).value));
  await expect.poll(titles).toEqual(['Table', 'Clou']);
  await expect(view.locator('.database-calc-value')).toHaveText('182');
  await view.getByRole('button', { name: '+ Filtre' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Groupe de conditions…' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Total', exact: true }).click();
  const rule = page.locator('.filter-rule-menu'), group = page.locator('.filter-group-menu');
  await rule.getByRole('button', { name: 'Condition du filtre' }).click();
  await rule.getByRole('option', { name: 'Supérieur à' , exact: true }).click();
  await rule.getByLabel('Valeur du filtre').fill('50');
  await expect.poll(titles).toEqual(['Table', 'Lampe', 'Clou']);
  await rule.getByRole('button', { name: '‹ Tout le groupe' }).click();
  await group.getByRole('button', { name: '+ Ajouter une condition' }).click();
  await page.locator('.filter-menu').getByRole('button', { name: 'Nom', exact: true }).click();
  await rule.getByLabel('Valeur du filtre').fill('Table');
  await expect.poll(titles).toEqual(['Table', 'Clou']);
  await page.keyboard.press('Escape');
  await expect(chips).toHaveText(['Nom: Clou', 'Total: 100', 'Total: 50 et Nom: Table']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('title = Clou or total > 100 or ( total > 50 and title = Table )');
  await chips.nth(2).click();
  await group.getByRole('button', { name: 'Supprimer le groupe' }).click();
  await expect(chips).toHaveCount(2);
});

test('a formula is written in its property menu, reports mistakes, and follows a renamed property', async ({ page }) => {
  const shop = await post(page, { title: 'Boutique', database: { properties: [{ id: 'prix', name: 'Prix', type: 'number' }, { id: 'total', name: 'Total', type: 'formula' }] } });
  await post(page, { title: 'Lampe', parent: shop.id, values: { prix: 10 } });
  await createDocument(page, `::database-view{src=${shop.id}}`, 'Ventes');
  const view = page.locator('.fm-database-view'), menu = page.locator('.property-menu');
  await view.getByRole('button', { name: /Total$/ }).click();
  await menu.locator('.database-formula-input').fill('prop("Pri") * 2');
  await menu.getByRole('button', { name: 'Enregistrer la formule' }).click();
  await expect(menu.getByRole('alert')).toContainText('« Pri » introuvable');
  await menu.locator('.database-formula-input').fill('prop("Prix") * 2');
  await menu.locator('.database-formula-input').press('Enter');
  await expect(view.getByLabel('Total de Lampe')).toHaveText('20');
  await view.getByRole('button', { name: /Prix$/ }).first().click();
  await menu.getByLabel('Nom de la propriété').fill('Coût');
  await menu.getByLabel('Nom de la propriété').press('Enter');
  await expect(view.getByLabel('Total de Lampe')).toHaveText('20');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = await stored(page);
  expect(saved.find(p => p.id === shop.id)!.database!.properties[1]).toMatchObject({ formula: 'prop("Coût") * 2' });
  expect(saved.find(p => p.parent === shop.id)!.values).toEqual({ prix: 10 });
});

test('the formula field completes names and functions, and a formula reads linked pages', async ({ page }) => {
  const tasks = await post(page, { title: 'Travaux', database: { properties: [{ id: 'heures', name: 'Heures', type: 'number' }] } });
  const ids = []; for (const [title, heures] of [['Peindre', 3], ['Poncer', 4]] as const) ids.push((await post(page, { title, parent: tasks.id, values: { heures } })).id);
  const sites = await post(page, { title: 'Sites', database: { properties: [{ id: 'liste', name: 'Liste', type: 'relation', target: tasks.id }, { id: 'duree', name: 'Durée', type: 'formula' }] } });
  await post(page, { title: 'Salon', parent: sites.id, values: { liste: ids } });
  await createDocument(page, `::database-view{src=${sites.id}}`, 'Rénovation');
  const view = page.locator('.fm-database-view'), menu = page.locator('.property-menu'), field = menu.getByRole('textbox', { name: 'Formule' });
  await view.getByRole('button', { name: /Durée$/ }).click();
  await field.click(); await page.keyboard.type('lis');
  await expect(menu.getByRole('option').first()).toContainText('Liste');
  await page.keyboard.press('Tab');
  await expect(field).toHaveValue('prop("Liste")');
  await page.keyboard.type('.ma'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('option', { selected: true })).toContainText('map(liste, calcul)');
  await expect(menu.getByRole('option', { selected: true })).toHaveCSS('background-color', 'rgb(240, 239, 237)');
  await page.screenshot({ path: test.info().outputPath('formule.png') });
  await page.keyboard.press('Enter');
  await page.keyboard.type('current.prop("Heures")'); await page.keyboard.press('ArrowRight'); await page.keyboard.type('.sum()');
  await expect(field).toHaveValue('prop("Liste").map(current.prop("Heures")).sum()');
  await page.keyboard.press('Enter');
  await expect(view.getByLabel('Durée de Salon')).toHaveText('7');
});

test('database templates are hidden from views and make new pages with their content and values', async ({ page }) => {
  const database = await post(page, { title: 'Réunions', database: { properties: [{ id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [{ name: 'Hebdo', color: 'blue' }] }] } });
  await post(page, { title: 'Compte rendu', icon: '📝', parent: database.id, template: true, content: '## Ordre du jour\n\n- [ ] Point 1', values: { tags: ['Hebdo'] } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Équipe');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(0);

  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Nouvelle page depuis Compte rendu' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Compte rendu');
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer l’aperçu' }).click();

  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: '+ Nouveau modèle' }).click();
  await expect(page.getByRole('complementary', { name: 'Aperçu de la page' })).toBeVisible();
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(1);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = (await stored(page)).filter(p => p.parent === database.id) as (Stored & { template?: boolean; icon: string })[];
  const row = pages.find(p => !p.template)!;
  expect(row).toMatchObject({ title: 'Compte rendu', icon: '📝', values: { tags: ['Hebdo'] } });
  // The editor may end the copied content with a newline once the page opens.
  expect(row.content.trimEnd()).toBe('## Ordre du jour\n\n- [ ] Point 1');
  expect(pages.filter(p => p.template)).toHaveLength(2);

  // A template opened with ✎ shows Notion's banner; ★ makes it the view's default for « + Nouvelle page ».
  await page.getByRole('button', { name: 'Fermer l’aperçu' }).click();
  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Modifier le modèle Compte rendu' }).click();
  await expect(page.getByRole('note')).toHaveText('Vous modifiez un modèle de Réunions');
  await page.getByRole('button', { name: 'Fermer l’aperçu' }).click();
  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Définir comme modèle par défaut : Compte rendu' }).click();
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(2);
  await expect(view.getByLabel('Nom de la ligne').nth(1)).toHaveValue('Compte rendu');
});

test('rows ticked in a table are duplicated or deleted together', async ({ page }) => {
  const database = await post(page, { title: 'Courses', database: { properties: [{ id: 'rayon', name: 'Rayon', type: 'select', options: [{ name: 'Frais', color: 'green' }] }] } });
  for (const title of ['Pain', 'Lait', 'Œufs']) await post(page, { title, parent: database.id });
  await createDocument(page, `::database-view{src=${database.id} sort=title:asc}`, 'Liste');
  const view = page.locator('.fm-database-view');
  const names = () => expect.poll(() => view.getByLabel('Nom de la ligne').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)));
  await view.getByRole('checkbox', { name: 'Sélectionner Lait' }).check();
  await view.getByRole('checkbox', { name: 'Sélectionner Pain' }).check();
  await expect(view.getByRole('toolbar', { name: 'Lignes sélectionnées' })).toContainText('2 sélectionnées');
  await view.getByRole('toolbar').getByRole('button', { name: 'Dupliquer' }).click();
  await names().toEqual(['Lait', 'Lait (copie)', 'Œufs', 'Pain', 'Pain (copie)']);
  await expect(view.getByRole('toolbar')).toHaveCount(0);

  await view.getByRole('checkbox', { name: 'Tout sélectionner' }).check();
  await expect(view.getByRole('toolbar')).toContainText('5 sélectionnées');
  // « Modifier »: one value for every ticked row.
  await view.getByRole('toolbar').getByRole('button', { name: 'Modifier' }).click();
  await page.locator('.bulk-menu').getByRole('button', { name: 'Rayon' }).click();
  await page.locator('.bulk-menu').getByRole('button', { name: 'Frais' }).click();
  await expect(view.getByLabel(/^Rayon de/)).toHaveText(Array(5).fill('Frais'));
  await view.getByRole('checkbox', { name: 'Sélectionner Œufs' }).uncheck();
  await view.getByRole('toolbar').getByRole('button', { name: 'Supprimer' }).click();
  await names().toEqual(['Œufs']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).filter(p => p.parent === database.id && (p as Stored & { trashed: boolean }).trashed)).toHaveLength(4);
});

test('cards keep a manual order stored in the schema: new ones at the end, dragged ones before their target', async ({ page }) => {
  const database = await post(page, { title: 'Sprint', database: { properties: [{ id: 'status', name: 'Statut', type: 'status' }] } });
  const ids: string[] = [];
  for (const title of ['Un', 'Deux', 'Trois']) ids.push((await post(page, { title, parent: database.id, values: { status: 'En cours' } })).id);
  // The order is in the schema, not in the rows (FotionMark: `database.order`).
  const schema = { properties: [{ id: 'status', name: 'Statut', type: 'status' }], order: ids };
  const current = (await stored(page)).find(p => p.id === database.id)! as Stored & { version?: string };
  expect((await page.request.put(`/api/pages/${database.id}`, { data: { ...current, database: schema } })).ok()).toBeTruthy();
  await createDocument(page, `::database-view{src=${database.id} layout=board}`, 'Tableau du sprint');
  const view = page.locator('.fm-database-view');
  const cards = view.locator('.database-column[data-group="En cours"] .database-card-title');
  await expect(cards).toHaveText(['Un', 'Deux', 'Trois']);
  await view.locator('.database-card', { hasText: 'Trois' }).dragTo(view.locator('.database-card', { hasText: 'Un' }));
  await expect(cards).toHaveText(['Trois', 'Un', 'Deux']);
  await view.locator('.database-column[data-group="En cours"]').getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect(cards).toHaveText(['Trois', 'Un', 'Deux', 'Sans titre']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const order = ((await stored(page)).find(p => p.id === database.id)!.database as unknown as { order: string[] }).order;
  expect(order.slice(0, 3)).toEqual([ids[2], ids[0], ids[1]]);
  expect(order).toHaveLength(4);

  // The same order in a table: ⋮⋮ drags a row before another one.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Tableau' }).click();
  const names = () => expect.poll(() => view.getByLabel('Nom de la ligne').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value)));
  await names().toEqual(['Trois', 'Un', 'Deux', '']);
  const deux = view.locator(`tr[data-row="${ids[1]}"]`);
  await deux.hover();
  await deux.locator('.database-row-grip').dragTo(view.locator(`tr[data-row="${ids[2]}"]`));
  await names().toEqual(['Deux', 'Trois', 'Un', '']);
});

test('a chart counts the pages of each status, as bars or as a ring', async ({ page }) => {
  const host = await createDocument(page, 'Bilan');
  await slash(page, '/vue graphique', 'Vue graphique');
  const view = page.locator('.fm-database-view');
  const database = (await stored(page)).find(p => p.database && p.parent === host.id)!;
  for (const [title, status] of [['A', 'En cours'], ['B', 'En cours'], ['C', 'Terminé']]) await post(page, { title, parent: database.id, values: { status } });
  await page.reload();
  await expect(view.getByRole('img', { name: 'Statut : Pas commencé 0, En cours 2, Terminé 1' })).toBeVisible();
  await expect(view.locator('.database-chart-bar[data-group="En cours"] .database-chart-fill')).toHaveAttribute('style', /height: 100%/);
  await expect(view.locator('.database-chart-bar[data-group="Terminé"] .database-chart-fill')).toHaveAttribute('style', /height: 50%/);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Anneau' }).click();
  await expect(view.locator('.database-chart-total')).toHaveText('3');
  await expect(view.locator('.database-chart-legend-item')).toHaveText(['Pas commencé0', 'En cours2', 'Terminé1']);
  await page.screenshot({ path: test.info().outputPath('database-chart.png') });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('layout=chart chartType=donut');
});

test('a chart can sum a number per group instead of counting pages', async ({ page }) => {
  const database = await post(page, { title: 'Ventes du mois', database: { properties: [{ id: 'status', name: 'Statut', type: 'status' }, { id: 'prix', name: 'Prix', type: 'number', format: 'euro' }] } });
  for (const [title, status, prix] of [['A', 'En cours', 100], ['B', 'En cours', 50.5], ['C', 'Terminé', 300]] as const) await post(page, { title, parent: database.id, values: { status, prix } });
  const host = await createDocument(page, `::database-view{src=${database.id} layout=chart}`, 'Chiffre');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Somme de Prix' }).click();
  await expect(view.getByRole('img')).toHaveAttribute('aria-label', /^Somme de Prix : Pas commencé 0,00\s€, En cours 150,50\s€, Terminé 300,00\s€$/);
  await expect(view.locator('.database-chart-bar[data-group="Terminé"] .database-chart-fill')).toHaveAttribute('style', /height: 100%/);
  await expect(view.locator('.database-chart-bar[data-group="En cours"] .database-chart-fill')).toHaveAttribute('style', /height: 50\.16/);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain('chartValue=prix:sum');

  // « Lignes »: one point per group, highest value at the top of the plot.
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Lignes' }).click();
  await expect(view.locator('.database-chart-line')).toHaveAttribute('points', '5,95 50,49.85 95,5');
  await expect(view.locator('.database-chart-tick .database-chart-label')).toHaveText(['Pas commencé', 'En cours', 'Terminé']);
});

test('a linked view shows an existing database without copying it', async ({ page }) => {
  const database = await post(page, { title: 'Bibliothèque', database: { properties: [] } });
  await post(page, { title: 'Dune', parent: database.id });
  const host = await createDocument(page, 'Lectures en cours');
  const before = (await stored(page)).length;
  await slash(page, '/vue liée', 'Vue liée de base de données');
  const picker = page.locator('.page-picker');
  await picker.getByLabel('Rechercher une page').fill('Biblio');
  await expect(picker.getByRole('menuitem')).toHaveCount(1);
  await picker.getByRole('menuitem', { name: /Bibliothèque/ }).click();
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveValue('Dune');
  await expect(view.getByLabel('Nom de la base de données')).toHaveValue('Bibliothèque');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  expect(pages.find(p => p.id === host.id)!.content).toContain(`::database-view{src=${database.id}}`);
  expect(pages).toHaveLength(before);
});

test('duplicating a database copies its schema and pages into a new database shown below', async ({ page }) => {
  const host = await createDocument(page, 'Projets 2026');
  const database = await post(page, { title: 'Jalons', parent: host.id, database: { properties: [{ id: 'etat', name: 'État', type: 'select', options: [{ name: 'Prévu', color: 'blue' }] }] } });
  const a = await post(page, { title: 'Cadrage', parent: database.id, values: { etat: 'Prévu' }, content: 'Notes' });
  const b = await post(page, { title: 'Livraison', parent: database.id, values: { avant: [a.id] } });
  await post(page, { title: 'Modèle de jalon', parent: database.id, template: true });
  const current = (await stored(page)).find(p => p.id === database.id)! as Stored & { version?: string };
  await page.request.put(`/api/pages/${database.id}`, { data: { ...current, database: { ...current.database, order: [b.id, a.id] } } });
  const hostNow = (await stored(page)).find(p => p.id === host.id)! as Stored & { version?: string };
  await page.request.put(`/api/pages/${host.id}`, { data: { ...hostNow, content: `::database-view{src=${database.id}}` } });
  await page.reload();
  const views = page.locator('.fm-database-view');
  await expect(views).toHaveCount(1);
  await views.first().getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Dupliquer la base' }).click();
  await expect(views).toHaveCount(2);
  const copyView = views.nth(1);
  await expect(copyView.getByLabel('Nom de la base de données')).toHaveValue('Jalons (copie)');
  await expect.poll(() => copyView.getByLabel('Nom de la ligne').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value))).toEqual(['Livraison', 'Cadrage']);
  await expect(copyView.getByLabel('État de Cadrage')).toContainText('Prévu');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const pages = await stored(page);
  const copy = pages.find(p => p.title === 'Jalons (copie)')!;
  expect(copy.parent).toBe(host.id);
  expect(pages.filter(p => p.parent === copy.id)).toHaveLength(3);
  expect(pages.find(p => p.parent === copy.id && p.title === 'Cadrage')!.content.trim()).toBe('Notes');
  // A row's link to another row of the same database leads, in the copy, to that row's copy.
  const copiedA = pages.find(p => p.parent === copy.id && p.title === 'Cadrage')!;
  expect(pages.find(p => p.parent === copy.id && p.title === 'Livraison')!.values).toEqual({ avant: [copiedA.id] });
  expect(pages.find(p => p.id === b.id)!.values).toEqual({ avant: [a.id] });
  expect(pages.filter(p => p.parent === database.id)).toHaveLength(3);
  expect(pages.find(p => p.id === host.id)!.content).toContain(`::database-view{src=${database.id}}\n\n::database-view{src=${copy.id}}`);
  // A description under the title, stored in the schema, removed when emptied.
  await views.first().getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Ajouter une description' }).click();
  const description = views.first().getByLabel('Description de la base de données');
  await expect(description).toBeFocused();
  await description.fill('Étapes clés du projet'); await description.press('Enter');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === database.id)!.database).toMatchObject({ description: 'Étapes clés du projet' });
  await page.reload();
  await expect(views.first().getByLabel('Description de la base de données')).toHaveValue('Étapes clés du projet');
  await views.first().getByLabel('Description de la base de données').fill(''); await page.keyboard.press('Enter');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === database.id)!.database).not.toHaveProperty('description');
});

test('a form view collects an answer as a new page of the database', async ({ page }) => {
  const database = await post(page, { title: 'Inscriptions', database: { properties: [
    { id: 'age', name: 'Âge', type: 'number' }, { id: 'atelier', name: 'Atelier', type: 'select', options: [{ name: 'Poterie', color: 'brown' }, { name: 'Dessin', color: 'blue' }] },
    { id: 'repas', name: 'Repas', type: 'checkbox' }, { id: 'jour', name: 'Jour', type: 'date' }, { id: 'ref', name: 'ID', type: 'unique-id', prefix: 'INS' },
  ] } });
  await createDocument(page, `::database-view{src=${database.id} layout=form}`, 'Formulaire d’inscription');
  const form = page.locator('.database-form');
  await expect(form.locator('.database-form-label')).toHaveText(['Nom', 'Âge', 'Atelier', 'Repas', 'Jour']);
  // Nom and Atelier made mandatory: an empty one stops the sending.
  for (const name of ['Nom', 'Atelier']) {
    await page.locator('.fm-database-view').getByRole('button', { name: 'Options de la vue' }).click();
    await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: `Obligatoire : ${name}` }).click();
    await page.keyboard.press('Escape');
  }
  await expect(form.locator('.database-form-label')).toHaveText(['Nom *', 'Âge', 'Atelier *', 'Repas', 'Jour']);
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.getByRole('status')).toHaveText('Réponse requise pour « Nom ».');
  await form.getByLabel('Nom').fill('X');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.getByRole('status')).toHaveText('Réponse requise pour « Atelier ».');
  await form.getByLabel('Âge').fill('douze');
  await form.getByLabel('Atelier').selectOption('Poterie');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.getByRole('status')).toHaveText('Réponse invalide pour « Âge ».');
  await form.getByLabel('Nom').fill('Camille');
  await form.getByLabel('Âge').fill('12');
  await form.getByLabel('Atelier').selectOption('Dessin');
  await form.getByLabel('Repas').check();
  await form.getByLabel('Jour').fill('2026-12-05');
  // Clicking elsewhere redraws the view: the answers given so far stay.
  await page.getByLabel('Titre de la page', { exact: true }).click();
  await expect(form.getByLabel('Nom')).toHaveValue('Camille');
  await expect(form.getByLabel('Atelier')).toHaveValue('Dessin');
  await expect(form.getByLabel('Repas')).toBeChecked();
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.getByRole('status')).toHaveText('Réponse enregistrée.');
  await expect(form.getByLabel('Nom')).toHaveValue('');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const answer = (await stored(page)).find(p => p.parent === database.id)!;
  expect(answer).toMatchObject({ title: 'Camille', values: { age: 12, atelier: 'Dessin', repas: true, jour: '2026-12-05', ref: 1 } });
  expect((await stored(page)).find(p => p.title === 'Formulaire d’inscription')!.content).toContain('required=title,atelier');
});

test('a date property can show its dates as day/month/year or relative to today', async ({ page }) => {
  const today = new Date().toLocaleDateString('sv-SE'), [y, m, d] = today.split('-');
  const database = await post(page, { title: 'Agenda formats', database: { properties: [{ id: 'quand', name: 'Quand', type: 'date' }] } });
  await post(page, { title: 'Point', parent: database.id, values: { quand: `${today}T10:00` } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Formats de date');
  const view = page.locator('.fm-database-view'), cell = view.getByLabel('Quand de Point');
  const choose = async (label: string) => { await view.getByRole('button', { name: /Quand$/ }).click(); await page.locator('.property-menu').getByRole('button', { name: label }).click(); };
  await choose('Jour/Mois/Année');
  await expect(cell).toHaveText(`${d}/${m}/${y} 10:00`);
  await choose('Relatif');
  await expect(cell).toHaveText('Aujourd’hui 10:00');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = await stored(page);
  expect(saved.find(p => p.id === database.id)!.database!.properties[0]).toMatchObject({ dateFormat: 'relative' });
  expect(saved.find(p => p.parent === database.id)!.values).toEqual({ quand: `${today}T10:00` });
});

test('Escape closes a database menu and gives the focus back to what opened it', async ({ page }) => {
  const database = await post(page, { title: 'Focus menus', database: { properties: [{ id: 'etat', name: 'État', type: 'text' }] } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Menus au clavier');
  const view = page.locator('.fm-database-view');
  for (const opener of [view.getByRole('button', { name: 'Options de la vue' }), view.getByRole('button', { name: 'Filtrer' }), view.locator('th[data-property="etat"] button').first()]) {
    await opener.click();
    await expect(page.locator('.database-menu')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.database-menu')).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
});

test('a database exports as a CSV file with all its rows', async ({ page }) => {
  const database = await post(page, { title: 'Export CSV', database: { properties: [{ id: 'etat', name: 'État', type: 'select', options: [{ name: 'Ouvert', color: 'blue' }] }] } });
  await post(page, { title: 'Ligne visible', parent: database.id, values: { etat: 'Ouvert' } });
  await post(page, { title: 'Ligne filtrée', parent: database.id });
  await createDocument(page, `::database-view{src=${database.id} filter="etat = Ouvert"}`, 'Vue filtrée');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(1);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.view-menu').getByRole('button', { name: 'Exporter en CSV' }).click()]);
  expect(download.suggestedFilename()).toBe('Export CSV.csv');
  const text = (await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8')).replace(/^﻿/, '');
  const lines = text.trim().split('\r\n');
  expect(lines[0]).toBe('Nom,État');
  expect(lines.slice(1).sort()).toEqual(['Ligne filtrée,', 'Ligne visible,Ouvert']);
});

test('a CSV file imports as a full-page database with typed properties', async ({ page }) => {
  await createDocument(page, 'Départ', 'Avant import CSV');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles({ name: 'Courses importées.csv', mimeType: 'text/csv', buffer: Buffer.from('﻿Nom;Prix;Fait\nPain;1,20;Oui\nLait;0,95;Non\n') });
  await expect(page.getByLabel('Titre de la page', { exact: true })).toHaveValue('Courses importées');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(2);
  await expect(view.locator('thead th')).toHaveText(['AaNom', '#Prix', '☑Fait', '+']);
  await expect(view.getByLabel('Prix de Pain')).toHaveValue('1.2');
  await expect(view.getByLabel('Fait de Pain')).toBeChecked();
});

test('a row opens in side or centre peek, the choice is remembered, the backdrop closes the centre peek', async ({ page }) => {
  await createDocument(page, 'Base');
  await slash(page, '/vue tableau', 'Vue tableau');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await view.getByLabel('Nom de la ligne').fill('Ligne aperçue'); await view.getByLabel('Nom de la ligne').press('Enter');
  const open = async () => { await view.locator('.database-cell-title').first().hover(); await view.getByRole('button', { name: 'Ouvrir' }).click(); };
  await open();
  const peek = page.getByRole('complementary', { name: 'Aperçu de la page' });
  await expect(peek).not.toHaveClass(/peek-center/);
  await peek.getByRole('button', { name: 'Aperçu centré' }).click();
  await expect(peek).toHaveClass(/peek-center/);
  await expect(peek.getByLabel('Titre de la page', { exact: true })).toHaveValue('Ligne aperçue');
  await page.screenshot({ path: test.info().outputPath('center-peek.png') });
  // The properties line up with the title, not centred in a narrower column.
  const titleBox = (await peek.getByLabel('Titre de la page', { exact: true }).boundingBox())!, propertiesBox = (await peek.locator('.page-properties').boundingBox())!;
  expect(Math.abs(propertiesBox.x - titleBox.x)).toBeLessThan(4);
  await page.locator('.peek-backdrop').click({ position: { x: 5, y: 5 } });
  await expect(peek).toHaveCount(0);
  await page.reload();
  await open();
  await expect(peek).toHaveClass(/peek-center/);
  await peek.getByRole('button', { name: 'Aperçu latéral' }).click();
  await expect(peek).not.toHaveClass(/peek-center/);
  await expect(page.locator('.peek-backdrop')).toHaveCount(0);
});

test('searching a view filters that view only, not another view of the same database', async ({ page }) => {
  const database = await post(page, { title: 'Fruits', database: { properties: [] } });
  for (const title of ['Pomme', 'Poire', 'Banane']) await post(page, { title, parent: database.id });
  await createDocument(page, `::database-view{src=${database.id}}\n\n::database-view{src=${database.id}}`, 'Deux vues');
  const [first, second] = [page.locator('.fm-database-view').first(), page.locator('.fm-database-view').nth(1)];
  await expect(second.getByLabel('Nom de la ligne')).toHaveCount(3);
  await first.getByRole('button', { name: 'Rechercher' }).click();
  await first.getByLabel('Rechercher dans la base').fill('po');
  await expect(first.getByLabel('Nom de la ligne')).toHaveCount(2);
  await expect(second.getByLabel('Nom de la ligne')).toHaveCount(3);
  // Not saved: the view's file is unchanged.
  await page.waitForTimeout(300);
  expect((await stored(page)).find(p => p.title === 'Deux vues')!.content).toBe(`::database-view{src=${database.id}}\n\n::database-view{src=${database.id}}`);
});

test('a list view hides or shows page icons, written only when hidden', async ({ page }) => {
  const database = await post(page, { title: 'Lectures', database: { properties: [] } });
  await post(page, { title: 'Roman', icon: '📕', parent: database.id });
  await createDocument(page, `::database-view{src=${database.id} layout=list}`, 'Liste des lectures');
  const view = page.locator('.fm-database-view');
  await expect(view.locator('.database-list-item .database-card-icon')).toHaveText(['📕']);
  const toggle = async () => {
    await view.getByRole('button', { name: 'Options de la vue' }).click();
    await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Afficher l’icône de la page' }).click();
  };
  await toggle();
  await expect(view.locator('.database-list-item .database-card-icon')).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.title === 'Liste des lectures')!.content).toBe(`::database-view{src=${database.id} layout=list icons=false}`);
  await page.reload();
  await expect(view.locator('.database-list-item .database-card-icon')).toHaveCount(0);
  await toggle();
  await expect(view.locator('.database-list-item .database-card-icon')).toHaveText(['📕']);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.title === 'Liste des lectures')!.content).toBe(`::database-view{src=${database.id} layout=list}`);
});

test('a rollup whose relation or property is gone says so instead of staying blank', async ({ page }) => {
  const tasks = await post(page, { title: 'Tâches cassées', database: { properties: [{ id: 'heures', name: 'Heures', type: 'number' }, { id: 'cumul', name: 'Cumul', type: 'rollup', rollup: { relation: 'x', property: 'y', calc: 'sum' } }] } });
  const projects = await post(page, { title: 'Chantiers cassés', database: { properties: [
    { id: 'taches', name: 'Tâches', type: 'relation', target: tasks.id },
    { id: 'sans', name: 'Sans relation', type: 'rollup', rollup: { relation: 'supprimee', property: 'heures', calc: 'sum' } },
    { id: 'perdue', name: 'Sans propriété', type: 'rollup', rollup: { relation: 'taches', property: 'effacee', calc: 'sum' } },
    { id: 'double', name: 'Double', type: 'rollup', rollup: { relation: 'taches', property: 'cumul', calc: 'original' } },
  ] } });
  await post(page, { title: 'Refonte', parent: projects.id });
  await createDocument(page, `::database-view{src=${projects.id}}`, 'Planning cassé');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Sans relation de Refonte')).toHaveText('⚠ Relation introuvable');
  await expect(view.getByLabel('Sans propriété de Refonte')).toHaveText('⚠ Propriété introuvable');
  await expect(view.getByLabel('Double de Refonte')).toHaveText('⚠ Cumul d’un cumul non pris en charge');
});

test('a date column computes its earliest date and its range in the table footer', async ({ page }) => {
  const database = await post(page, { title: 'Jalons', database: { properties: [{ id: 'quand', name: 'Quand', type: 'date' }] } });
  for (const [title, quand] of [['Début', '2026-11-03'], ['Fin', '2026-11-27']]) await post(page, { title, parent: database.id, values: { quand } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Calendrier des jalons');
  const view = page.locator('.fm-database-view');
  // « Calculer » shows when the table is hovered.
  await view.locator('table').hover();
  const footer = view.getByRole('button', { name: 'Calculer la colonne « Quand »' });
  await footer.click();
  await page.locator('.calc-menu').getByRole('button', { name: 'Plage de dates' }).click();
  await expect(footer).toContainText('24 jours');
  await footer.click();
  await page.locator('.calc-menu').getByRole('button', { name: 'Date la plus ancienne' }).click();
  await expect(footer).toContainText('2026');
  await expect(footer).toContainText('nov');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.title === 'Calendrier des jalons')!.content).toBe(`::database-view{src=${database.id} calc=quand:earliest}`);
});

test('cells copied from a spreadsheet fill the table from the cell they are pasted in; selected rows copy as tabs', async ({ page }) => {
  const database = await post(page, { title: 'Collage', database: { properties: [
    { id: 'prix', name: 'Prix', type: 'number' }, { id: 'prio', name: 'Priorité', type: 'select', options: [{ name: 'Haute', color: 'red' }, { name: 'Basse', color: 'gray' }] },
    { id: 'fait', name: 'Fait', type: 'checkbox' }, { id: 'quand', name: 'Quand', type: 'date' },
  ] } });
  const a = await post(page, { title: 'A', parent: database.id, order: 1 }), b = await post(page, { title: 'B', parent: database.id, order: 2 });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Tableur');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(2);
  // Three lines × five columns, from the name of the first row; « Moyenne » becomes a new option, a word in a number is left out.
  const tsv = 'Loyer\t800\thaute\tOui\t03/11/2026\r\nCourses\t1 250,5 €\tMoyenne\tnon\t2026-11-27\r\nÉlectricité\t60\tBasse\tx\t\r\n';
  await view.getByLabel('Nom de la ligne').first().evaluate((input, text) => {
    const data = new DataTransfer(); data.setData('text/plain', text);
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, tsv);
  await expect(view.getByLabel('Nom de la ligne').first()).toHaveValue('Loyer');
  await expect(view.getByLabel('Nom de la ligne').nth(1)).toHaveValue('Courses');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const saved = await stored(page);
  expect(saved.find(p => p.id === a.id)!.values).toEqual({ prix: 800, prio: 'Haute', fait: true, quand: '2026-11-03' });
  expect(saved.find(p => p.id === b.id)!.values).toEqual({ prix: 1250.5, prio: 'Moyenne', quand: '2026-11-27' });
  expect(saved.find(p => p.id === database.id)!.database!.properties[1].options!.map(o => o.name)).toEqual(['Haute', 'Basse', 'Moyenne']);
  // The third line had no row: it made one, at the end.
  await expect(view.getByLabel('Nom de la ligne')).toHaveCount(3);
  await expect(view.getByLabel('Nom de la ligne').nth(2)).toHaveValue('Électricité');
  await expect.poll(async () => (await stored(page)).find(p => p.parent === database.id && p.title === 'Électricité')?.values).toEqual({ prix: 60, prio: 'Basse', fait: true });
  // Copy: the selected rows as tab-separated lines.
  await view.getByRole('checkbox', { name: 'Tout sélectionner' }).check();
  const copied = await view.locator('tbody').evaluate(body => {
    const data = new DataTransfer(); body.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
    return data.getData('text/plain');
  });
  expect(copied).toBe('Loyer\t800\tHaute\tOui\t2026-11-03\nCourses\t1250.5\tMoyenne\tNon\t2026-11-27\nÉlectricité\t60\tBasse\tOui\t');
});

test('a value of the wrong type is shown as invalid and can be replaced; computed values say they are read only', async ({ page }) => {
  const database = await post(page, { title: 'Valeurs', database: { properties: [{ id: 'prix', name: 'Prix', type: 'number' }, { id: 'num', name: 'Numéro', type: 'unique-id', prefix: 'V' }] } });
  const row = await post(page, { title: 'Ligne', parent: database.id, values: { prix: 'pas un nombre', num: 3 } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Valeurs invalides');
  const view = page.locator('.fm-database-view');
  const invalid = view.getByRole('button', { name: /Prix de Ligne : valeur invalide « pas un nombre »/ });
  await expect(invalid).toBeVisible();
  await expect(view.getByLabel('Numéro de Ligne')).toHaveAttribute('aria-readonly', 'true');
  await invalid.click();
  await expect(view.getByLabel('Prix de Ligne')).toBeFocused();
  await page.keyboard.type('42'); await page.keyboard.press('Enter');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === row.id)!.values).toEqual({ prix: 42, num: 3 });
});

test('a template applied to an empty row fills its content, icon, cover and missing values; templates keep their cover', async ({ page }) => {
  const database = await post(page, { title: 'Comptes rendus', database: { properties: [{ id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [{ name: 'Hebdo', color: 'blue' }] }, { id: 'lieu', name: 'Lieu', type: 'text' }] } });
  await post(page, { title: 'Réunion type', icon: '📝', cover: 'sand', parent: database.id, template: true, content: '## Ordre du jour', values: { tags: ['Hebdo'], lieu: 'Salle A' } });
  const empty = await post(page, { title: 'Lundi', parent: database.id, values: { lieu: 'Visio' } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Suivi des réunions');
  const view = page.locator('.fm-database-view');
  await view.locator('tr', { has: page.getByLabel('Nom de la ligne') }).first().hover();
  await view.getByRole('button', { name: 'Actions de Lundi' }).click();
  await page.locator('.row-menu').getByRole('button', { name: 'Appliquer le modèle « Réunion type »' }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const row = (await stored(page)).find(p => p.id === empty.id)! as unknown as { content: string; icon: string; cover: string; values: Record<string, unknown> };
  expect(row.content.trim()).toBe('## Ordre du jour');
  expect(row.icon).toBe('📝');
  expect(row.cover).toBe('sand');
  // The row's own value stays; the template fills only what was missing.
  expect(row.values).toEqual({ tags: ['Hebdo'], lieu: 'Visio' });
  // Not offered any more once the page has content.
  await view.getByRole('button', { name: 'Actions de Lundi' }).click();
  await expect(page.locator('.row-menu').getByRole('button', { name: /Appliquer le modèle/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // A new page from the template takes its cover too.
  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Nouvelle page depuis Réunion type' }).click();
  await expect.poll(async () => ((await stored(page)) as unknown as { parent: string | null; title: string; template?: boolean; cover: string }[]).find(p => p.parent === database.id && p.title === 'Réunion type' && !p.template)?.cover).toBe('sand');
});

test('a template is duplicated or deleted from the templates menu', async ({ page }) => {
  const database = await post(page, { title: 'Fiches', database: { properties: [] } });
  const template = await post(page, { title: 'Fiche type', icon: '🗂️', parent: database.id, template: true, content: 'Contenu type' });
  await createDocument(page, `::database-view{src=${database.id} template=${template.id}}`, 'Classeur');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Dupliquer le modèle Fiche type' }).click();
  await expect.poll(async () => (await stored(page)).filter(p => p.parent === database.id).map(p => p.title).sort()).toEqual(['Fiche type', 'Fiche type (copie)']);
  const copy = (await stored(page)).find(p => p.title === 'Fiche type (copie)')! as unknown as { template?: boolean; content: string };
  expect(copy.template).toBe(true);
  expect(copy.content.trim()).toBe('Contenu type');
  await view.getByRole('button', { name: 'Modèles' }).click();
  await page.locator('.templates-menu').getByRole('button', { name: 'Supprimer le modèle Fiche type', exact: true }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect(((await stored(page)) as unknown as { id: string; trashed: boolean }[]).find(p => p.id === template.id)!.trashed).toBe(true);
  // It was the view's default: the view no longer names it.
  expect((await stored(page)).find(p => p.title === 'Classeur')!.content).toBe(`::database-view{src=${database.id}}`);
  await view.getByRole('button', { name: 'Modèles' }).click();
  await expect(page.locator('.templates-menu').getByRole('button', { name: /Nouvelle page depuis/ })).toHaveText([/Fiche type \(copie\)/]);
});

test('changing a property type that would lose values says how many and asks first', async ({ page }) => {
  const database = await post(page, { title: 'Conversions', database: { properties: [{ id: 'tags', name: 'Étiquettes', type: 'multi-select', options: [{ name: 'A', color: 'red' }, { name: 'B', color: 'blue' }] }] } });
  const row = await post(page, { title: 'Double', parent: database.id, values: { tags: ['A', 'B'] } });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Avant conversion');
  const view = page.locator('.fm-database-view');
  const open = async () => { await view.getByRole('button', { name: /Étiquettes$/ }).click(); await page.locator('.property-menu').getByRole('button', { name: 'Sélection', exact: true }).click(); };
  await open();
  await expect(page.locator('.property-menu .database-menu-note')).toHaveText('1 valeur à plusieurs options n’en gardera qu’une.');
  await page.locator('.property-menu').getByRole('button', { name: 'Annuler' }).click();
  await page.waitForTimeout(300);
  expect((await stored(page)).find(p => p.id === database.id)!.database!.properties[0].type).toBe('multi-select');
  await open();
  await page.locator('.property-menu').getByRole('button', { name: 'Convertir quand même' }).click();
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === database.id)!.database!.properties[0].type).toBe('select');
  expect((await stored(page)).find(p => p.id === row.id)!.values).toEqual({ tags: 'A' });
});

test('the database view module is downloaded only for a page that shows a view', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', request => { if (/database-(view-render|cells)/.test(request.url())) loaded.push(request.url()); });
  await createDocument(page, 'Une page sans base', 'Page simple');
  await page.waitForTimeout(500);
  expect(loaded).toEqual([]);
  const database = await post(page, { title: 'Chargée', database: { properties: [] } });
  await post(page, { title: 'Ligne chargée', parent: database.id });
  await createDocument(page, `::database-view{src=${database.id}}`, 'Page avec base');
  await expect(page.locator('.fm-database-view').getByLabel('Nom de la ligne')).toHaveValue('Ligne chargée');
  expect(loaded.some(url => url.includes('database-view-render'))).toBe(true);
});

test('a button confirms, changes filtered pages, creates one, inserts blocks, in order', async ({ page }) => {
  const name = `Corvées ${test.info().repeatEachIndex}`;
  const base = await post(page, { title: name, database: { properties: [{ id: 'etat', name: 'État', type: 'status', options: [{ name: 'À faire', color: 'gray' }, { name: 'Fait', color: 'green' }] }, { id: 'tours', name: 'Tours', type: 'number' }, { id: 'num', name: 'N°', type: 'unique-id' }] } });
  for (const [title, etat, tours] of [['Lessive', 'Fait', 1], ['Vaisselle', 'À faire', 5]] as const) await post(page, { title, parent: base.id, values: { etat, tours } });
  const host = await createDocument(page, 'Avant\n\n:::button[Relancer]\n::confirm{message="On relance ?"}\n:::', 'Semaine');
  const button = page.locator('.fm-button'), menu = page.locator('.button-action-menu'), status = button.locator('.button-status');
  const row = async (title: string) => (await stored(page)).find(p => p.parent === base.id && p.title === title);
  const pick = async (label: string, option: string) => { await menu.getByRole('button', { name: label, exact: true }).click(); await menu.getByRole('option', { name: option }).click(); };

  await button.hover(); await button.getByRole('button', { name: 'Modifier le bouton' }).click();
  await button.getByRole('button', { name: 'Modifier des propriétés' }).click();
  await pick('Pages à modifier', name);
  await menu.getByRole('button', { name: '+ Ajouter une condition' }).click();
  await pick('Propriété de la condition', 'État'); await pick('Valeur de la condition', 'Fait');
  await menu.getByRole('button', { name: '+ Ajouter une valeur' }).click();
  await pick('Propriété à écrire', 'Tours');
  await menu.getByLabel('Valeur à écrire', { exact: true }).fill('=prop("Tours") + 1'); await menu.getByLabel('Valeur à écrire', { exact: true }).press('Tab');
  await page.keyboard.press('Escape');
  await button.getByRole('button', { name: 'Créer une page', exact: true }).click();
  await pick('Créer dans', name);
  await menu.getByLabel('Titre de la nouvelle page').fill('Repassage'); await menu.getByLabel('Titre de la nouvelle page').press('Tab');
  await menu.getByRole('button', { name: '+ Ajouter une valeur' }).click(); await pick('Valeur à écrire', 'À faire');
  await page.screenshot({ path: test.info().outputPath('button-actions.png') });
  await page.keyboard.press('Escape');
  await button.getByRole('button', { name: 'Insérer des blocs' }).click();
  // The caret is there at once; ProseMirror re-applies its own selection 20 ms after focus (see `slash`).
  await expect(page.locator('.prose').first()).toBeFocused(); await page.waitForTimeout(50);
  await page.keyboard.type('Relancé');
  await expect(button.locator('.button-template')).toContainText('Relancé');
  await expect(button.locator('.button-action-text')).toHaveText(['Demander confirmation : On relance ?', `Modifier les pages de « ${name} » filtrées, 1 valeur`, `Créer une page dans « ${name} », 1 valeur`]);
  await button.getByRole('button', { name: 'Modifier le bouton' }).click();

  // Refused: nothing happens.
  const run = button.getByRole('button', { name: 'Relancer' }), dialog = page.getByRole('alertdialog');
  await run.click(); await expect(dialog).toContainText('On relance ?');
  await page.keyboard.press('Escape'); await expect(status).toHaveText('Annulé');
  expect((await row('Lessive'))!.values!.tours).toBe(1);
  await run.click(); await dialog.getByRole('button', { name: 'Continuer' }).click();
  await expect(status).toHaveText('1 page créée, 1 page modifiée');
  await expect(page.locator('.prose > p').nth(1)).toHaveText('Relancé');
  await expect.poll(async () => (await row('Lessive'))!.values).toMatchObject({ etat: 'Fait', tours: 2 });
  expect((await row('Vaisselle'))!.values).toMatchObject({ tours: 5 });
  await expect.poll(async () => (await row('Repassage'))?.values).toMatchObject({ etat: 'À faire', num: 1 });
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  expect((await stored(page)).find(p => p.id === host.id)!.content).toContain(`::edit-page{in=${base.id} filter="etat = Fait" set="tours = \\"=prop(`);

  // The order changes from the settings, and survives a reload.
  await button.hover(); await button.getByRole('button', { name: 'Modifier le bouton' }).click();
  await button.getByRole('button', { name: 'Monter l’action' }).nth(2).click();
  await expect(button.locator('.button-action-text').nth(1)).toContainText('Créer une page');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload();
  await expect(button.locator('.button-action-text')).toContainText(['Demander', 'Créer', 'Modifier']);
});

test('a button that cannot do everything does nothing and says why; it opens the page it made', async ({ page }) => {
  await createDocument(page, 'Avant\n\n:::button[Casse]\n::add-page{title="Fantôme refusé"}\n::edit-page{in=absente.md set="x = 1"}\n:::\n\n:::button[Ouvre]\n::add-page{title="Née du bouton" open=true}\n:::', 'Boutons');
  await page.getByRole('button', { name: 'Casse' }).click();
  await expect(page.locator('.button-status').first()).toHaveText('⚠ Étape 2 : la page visée est introuvable. Rien n’a été fait.');
  expect((await stored(page)).some(p => p.title === 'Fantôme refusé')).toBe(false);
  await page.getByRole('button', { name: 'Ouvre', exact: true }).click();
  await expect(page.locator('.peek').getByLabel('Titre de la page')).toHaveValue('Née du bouton');
});

test('sub-items nest in a table and a list, fold, and are added from their parent', async ({ page }) => {
  const base = await post(page, { title: 'Déménagement', database: { properties: [{ id: 'jour', name: 'Jour', type: 'date' }] } });
  const parent = await post(page, { title: 'Cartons', parent: base.id });
  await post(page, { title: 'Camion', parent: base.id });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Projet emménager');
  const view = page.locator('.fm-database-view'), titles = () => view.getByLabel('Nom de la ligne').evaluateAll(nodes => nodes.map(node => (node as HTMLInputElement).value));
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Sous-éléments' }).click();
  await expect(view.locator('th')).toContainText(['Nom', 'Jour', 'Élément parent', 'Sous-éléments']);
  for (const name of ['Cuisine', 'Salon']) {
    await view.locator(`tr[data-row="${parent.id}"]`).hover();
    await view.getByRole('button', { name: 'Actions de Cartons' }).click();
    await page.locator('.row-menu').getByRole('button', { name: 'Ajouter un sous-élément' }).click();
    const fresh = view.getByLabel('Nom de la ligne').and(page.locator(':focus'));
    await expect(fresh).toHaveValue(''); await fresh.fill(name); await fresh.press('Enter');
    await expect.poll(titles).toContain(name);
  }
  // « Camion » is before or after: nothing orders these two.
  const beside = async () => (await titles()).filter(title => title !== 'Camion');
  await expect.poll(beside).toEqual(['Cartons', 'Cuisine', 'Salon']);
  await page.screenshot({ path: test.info().outputPath('sub-items.png') });
  await expect.poll(async () => ((await stored(page)).find(p => p.id === parent.id)!.values?.['sous-elements'] as string[])?.length).toBe(2);
  const fold = view.getByRole('button', { name: 'Sous-éléments de Cartons', exact: true });
  await fold.click();
  await expect.poll(beside).toEqual(['Cartons']);
  await expect(fold).toHaveAttribute('aria-expanded', 'false'); await expect(fold).toBeFocused();
  await fold.press('Enter');
  await expect.poll(titles).toHaveLength(4);
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Liste' }).click();
  await expect(view.locator('.database-list-item .database-card-title')).toContainText(['Cartons', 'Cuisine', 'Salon']);
  await expect(view.locator('.database-list-item', { has: page.locator('.database-card-title', { hasText: 'Cuisine' }) })).toHaveCSS('padding-left', '24px');
});

test('a dependency is drawn on the timeline and pushes the next tasks back', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:00'));
  const base = await post(page, { title: 'Ravalement', database: { properties: [{ id: 'dates', name: 'Dates', type: 'date' }] } });
  const task = (title: string, dates: string, by: string[] = []) => post(page, { title, parent: base.id, values: { dates, ...(by.length ? { 'bloque-par': by } : {}) } });
  const a = await task('Échafaudage', '2026-11-02/2026-11-04'), b = await task('Enduit', '2026-11-06/2026-11-07', [a.id]), c = await task('Peindre', '2026-11-08', [b.id]);
  await createDocument(page, `::database-view{src=${base.id} layout=timeline}`, 'Façade');
  const view = page.locator('.fm-database-view'), dates = async (id: string) => (await stored(page)).find(p => p.id === id)!.values!.dates;
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Dépendances' }).click();
  await expect(view.locator('.database-timeline-links path')).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath('dependencies.png') });
  const title = view.locator(`[data-row="${a.id}"] .database-card-title`);
  await title.press('Shift+ArrowRight');
  await expect.poll(() => dates(a.id)).toBe('2026-11-02/2026-11-05');
  expect(await dates(b.id)).toBe('2026-11-06/2026-11-07');
  await title.press('Shift+ArrowRight');
  await expect.poll(() => dates(c.id)).toBe('2026-11-09');
  expect(await dates(b.id)).toBe('2026-11-07/2026-11-08');
});

test('an automation is set in the view, runs on an edit, starts no other and keeps a trace', async ({ page }) => {
  const base = await post(page, { title: 'Commandes', database: { properties: [
    { id: 'etat', name: 'État', type: 'status', options: [{ name: 'En cours', color: 'blue' }, { name: 'Livrée', color: 'green' }] },
    { id: 'recue', name: 'Reçue', type: 'checkbox' }, { id: 'fois', name: 'Fois', type: 'number' }],
    // Would loop if an automation could start another: it changes the value it watches.
    automations: [{ id: 'compte', name: 'Compteur', on: 'edited', property: 'fois', do: '::edit-page{set="fois = \\"=prop(\\\\\\"Fois\\\\\\") + 1\\""}' }] } });
  const one = await post(page, { title: 'Livre', parent: base.id, values: { etat: 'En cours', fois: 1 } });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Boutique');
  const view = page.locator('.fm-database-view'), values = async (id: string) => (await stored(page)).find(p => p.id === id)!.values;
  const list = page.locator('.automations-menu'), menu = page.locator('.automation-menu'), action = page.locator('.button-action-menu');
  const pick = async (box: typeof menu, label: string, option: string) => { await box.getByRole('button', { name: label, exact: true }).click(); await box.getByRole('option', { name: option }).click(); };
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Automatisations (1)…' }).click();
  await list.getByRole('button', { name: '+ Nouvelle automatisation' }).click();
  await menu.getByLabel('Nom de l’automatisation').fill('Réception'); await menu.getByLabel('Nom de l’automatisation').press('Tab');
  await pick(menu, 'Déclencheur', '« État » change');
  await menu.getByRole('button', { name: '+ Ajouter une condition' }).click();
  await pick(menu, 'Valeur de la condition', 'Livrée');
  await menu.getByRole('button', { name: '+ Modifier des propriétés' }).click();
  await action.getByRole('button', { name: '+ Ajouter une valeur' }).click();
  await pick(action, 'Propriété à écrire', 'Reçue');
  await action.getByRole('button', { name: '‹ Automatisation' }).click();
  await expect(menu).toContainText('Modifier la page concernée, 1 valeur');
  // Each setting saved redraws the view: the menu stays by it.
  expect((await menu.boundingBox())!.x).toBeGreaterThan(400);
  await page.screenshot({ path: test.info().outputPath('automation.png') });
  await page.keyboard.press('Escape');

  const state = async (from: string, to: string) => { await view.getByLabel('État de Livre').click(); await page.locator('.option-picker').getByRole('button', { name: to, exact: true }).first().click(); await page.keyboard.press('Escape'); };
  await state('En cours', 'Livrée');
  await expect.poll(async () => (await values(one.id))!.recue).toBe(true);
  expect((await values(one.id))!.fois).toBe(1);
  const times = view.getByLabel('Fois de Livre');
  await times.fill('5'); await times.press('Enter');
  await expect.poll(async () => (await values(one.id))!.fois).toBe(6);

  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Automatisations (2)…' }).click();
  await expect(list.locator('.automation-run')).toContainText(['Compteur · Livre : 1 page modifiée', 'Réception · Livre : 1 page modifiée']);
  await list.getByLabel('Activer Compteur').uncheck();
  await page.keyboard.press('Escape');
  await times.fill('9'); await times.press('Enter');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect.poll(async () => (await values(one.id))!.fois).toBe(9);
});

test('an automation fills a new page, and one that cannot run says why without touching anything', async ({ page }) => {
  const base = await post(page, { title: 'Tickets', database: { properties: [{ id: 'due', name: 'Échéance', type: 'date' }, { id: 'n', name: 'Note', type: 'text' }], automations: [
    { id: 'a', name: 'Délai', on: 'created', do: '::edit-page{set="due = 2026-12-31"}' },
    { id: 'b', name: 'Cassée', on: 'edited', property: 'n', do: '::edit-page{set="absente = 1"}' }] } });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Support');
  const view = page.locator('.fm-database-view'), row = async () => (await stored(page)).find(p => p.parent === base.id);
  await view.getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect.poll(async () => (await row())?.values).toEqual({ due: '2026-12-31' });
  const title = view.getByLabel('Nom de la ligne'); await title.fill('Panne'); await title.press('Enter');
  const note = view.getByLabel('Note de Panne'); await note.fill('urgent'); await note.press('Enter');
  await expect(page.getByText('⚠ Cassée : Étape 1 : propriété introuvable : absente. Rien n’a été fait.')).toBeVisible();
  await expect.poll(async () => (await row())?.values).toEqual({ due: '2026-12-31', n: 'urgent' });
});

test('a button property is set from the column, runs on its row and reports what stops it', async ({ page }) => {
  const base = await post(page, { title: 'Prêts', database: { properties: [
    { id: 'rendu', name: 'Rendu', type: 'checkbox' },
    { id: 'casse', name: 'Cassé', type: 'button', do: '::edit-page{set="absente = 1"}' }] } });
  const one = await post(page, { title: 'Vélo', parent: base.id }), two = await post(page, { title: 'Tente', parent: base.id });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Bibliothèque');
  const view = page.locator('.fm-database-view'), values = async (id: string) => (await stored(page)).find(p => p.id === id)!.values ?? {};
  const menu = page.locator('.automation-menu'), action = page.locator('.button-action-menu'), ask = page.locator('.button-confirm');
  await view.getByRole('button', { name: 'Ajouter une propriété' }).click();
  await page.locator('.property-menu').getByRole('button', { name: 'Bouton', exact: true }).click();
  // Without actions yet, a click opens them.
  await view.getByRole('button', { name: 'Bouton de Vélo' }).click();
  await menu.getByRole('button', { name: '+ Demander confirmation' }).click();
  await action.getByLabel('Question').fill('Vraiment rendu ?'); await action.getByLabel('Question').press('Tab');
  await action.getByRole('button', { name: '‹ Bouton' }).click();
  await menu.getByRole('button', { name: '+ Modifier des propriétés' }).click();
  await action.getByRole('button', { name: '+ Ajouter une valeur' }).click();
  await action.getByRole('button', { name: 'Propriété à écrire', exact: true }).click(); await action.getByRole('option', { name: 'Rendu' }).click();
  await action.getByRole('button', { name: '‹ Bouton' }).click();
  await expect(menu).toContainText('Modifier la page concernée, 1 valeur');
  await page.screenshot({ path: test.info().outputPath('bouton.png') });
  await page.keyboard.press('Escape');

  await view.getByRole('button', { name: 'Bouton de Vélo' }).click();
  await expect(ask).toContainText('Vraiment rendu ?'); await ask.getByRole('button', { name: 'Annuler' }).click();
  await view.getByRole('button', { name: 'Bouton de Vélo' }).click();
  await ask.getByRole('button', { name: 'Continuer' }).click();
  await expect.poll(async () => (await values(one.id)).rendu).toBe(true);
  expect((await values(two.id)).rendu).toBeUndefined();

  await view.getByRole('button', { name: 'Cassé de Tente' }).click();
  await expect(ask.getByRole('alert')).toHaveText('⚠ Étape 1 : propriété introuvable : absente. Rien n’a été fait.');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(view.getByRole('button', { name: 'Bouton de Tente' })).toBeVisible();
});

test('a form has its own words, a question asked only when it applies, a message and can be closed', async ({ page }) => {
  const base = await post(page, { title: 'Repas', database: { properties: [
    { id: 'vient', name: 'Vient', type: 'checkbox' }, { id: 'places', name: 'Places', type: 'number' }, { id: 'mail', name: 'Courriel', type: 'email' }] } });
  await createDocument(page, `::database-view{src=${base.id} layout=form}`, 'Invitation');
  const view = page.locator('.fm-database-view'), form = page.locator('.database-form'), menu = page.locator('.form-question-menu'), labels = form.locator('.database-form-question:visible .database-form-label');
  const setup = async (rank: number) => { await form.locator('.database-form-question').nth(rank - 1).hover(); await form.getByRole('button', { name: `Régler la question ${rank}` }).click(); };
  await setup(3);
  await menu.getByLabel('Intitulé').fill('Combien serez-vous ?'); await menu.getByLabel('Intitulé').press('Tab');
  await menu.getByLabel('Précision').fill('Enfants compris'); await menu.getByLabel('Précision').press('Tab');
  await menu.getByLabel('Réponse obligatoire').check();
  await menu.getByRole('button', { name: '+ Ajouter une condition' }).click();
  await expect(menu.getByRole('button', { name: 'Valeur de la condition', exact: true })).toContainText('Coché');
  await page.screenshot({ path: test.info().outputPath('formulaire.png') });
  await page.keyboard.press('Escape');
  await expect(labels).toHaveText(['Nom', 'Vient', 'Courriel']);
  await form.getByRole('button', { name: 'Question masquée : Combien serez-vous ?' }).click();
  await expect(menu.getByLabel('Précision')).toHaveValue('Enfants compris');
  await page.keyboard.press('Escape');

  await form.getByLabel('Vient').check();
  await expect(labels).toHaveText(['Nom', 'Vient', 'Combien serez-vous ? *', 'Courriel']);
  await expect(form).toContainText('Enfants compris');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.locator('.database-form-error:visible')).toHaveText(['Réponse requise pour « Combien serez-vous ? ».']);
  await expect(form.getByLabel('Combien serez-vous ?')).toBeFocused();
  // Hidden again, its answer is neither required nor written.
  await form.getByLabel('Combien serez-vous ?').fill('4');
  await form.getByLabel('Vient').uncheck();
  await form.getByLabel('Nom').fill('Lou');

  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByLabel('Message après l’envoi').fill('Merci, à bientôt !'); await page.locator('.view-menu').getByLabel('Message après l’envoi').press('Tab');
  await page.keyboard.press('Escape');
  await form.getByRole('button', { name: 'Envoyer' }).click();
  await expect(form.getByRole('status')).toHaveText('Merci, à bientôt !');
  await expect.poll(async () => (await stored(page)).filter(p => p.parent === base.id).map(p => [p.title, p.values ?? {}])).toEqual([['Lou', {}]]);

  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('menuitemcheckbox', { name: 'Fermer le formulaire' }).click();
  await page.keyboard.press('Escape');
  await expect(view).toContainText('Ce formulaire est fermé.'); await expect(form).toHaveCount(0);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await page.reload(); await expect(view).toContainText('Ce formulaire est fermé.');
});

test('a table and a timeline are grouped, a group closes, and a timeline spans a quarter or a year', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:00'));
  const base = await post(page, { title: 'Tournée', database: { properties: [
    { id: 'etat', name: 'État', type: 'status', options: [{ name: 'Prévu', color: 'blue' }, { name: 'Joué', color: 'green' }, { name: 'Annulé', color: 'red' }] }, { id: 'dates', name: 'Dates', type: 'date' }] } });
  const add = (title: string, values: Record<string, unknown>) => post(page, { title, parent: base.id, values });
  await add('Brest', { etat: 'Joué', dates: '2026-10-05/2026-10-20' }); const lille = await add('Lille', { etat: 'Prévu', dates: '2026-12-01' }); await add('Metz', {}); await add('Nice', { etat: 'Prévu', dates: '2027-02-01' });
  await createDocument(page, `::database-view{src=${base.id} sort=title:asc}`, 'Concerts');
  const view = page.locator('.fm-database-view'), menu = page.locator('.view-menu'), names = () => view.getByLabel('Nom de la ligne').evaluateAll(nodes => nodes.map(node => (node as HTMLInputElement).value));
  const option = async (name: string) => { await view.getByRole('button', { name: 'Options de la vue' }).click(); await menu.getByRole('button', { name, exact: true }).click(); };
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await menu.locator('.popover-heading', { hasText: 'Grouper par' }).locator('~ button', { hasText: 'État' }).first().click();
  await expect(view.locator('.database-group')).toHaveText([/Sans état1/, /Prévu2/, /Joué1/, /Annulé0/]);
  await expect.poll(names).toEqual(['Metz', 'Lille', 'Nice', 'Brest']);
  await view.getByRole('button', { name: 'Groupe Prévu' }).click();
  await expect.poll(names).toEqual(['Metz', 'Brest']);
  await expect(view.getByRole('button', { name: 'Groupe Prévu' })).toBeFocused();
  await view.getByRole('button', { name: 'Groupe Prévu' }).press('Enter');
  await view.getByRole('button', { name: 'Nouvelle page dans Annulé' }).click();
  await expect.poll(async () => (await stored(page)).filter(p => p.parent === base.id && p.values?.etat === 'Annulé').length).toBe(1);
  // A row dropped on a group's header joins it.
  const data = await page.evaluateHandle(id => { const transfer = new DataTransfer(); transfer.setData('application/x-fotion-row', id); return transfer; }, lille.id);
  await view.locator('.database-group[data-group="Joué"]').dispatchEvent('drop', { dataTransfer: data });
  await expect.poll(async () => (await stored(page)).find(p => p.id === lille.id)!.values!.etat).toBe('Joué');
  await page.screenshot({ path: test.info().outputPath('groupes.png') });

  await view.getByRole('button', { name: 'Options de la vue' }).click(); await menu.getByRole('button', { name: 'Chronologie' }).click(); await page.keyboard.press('Escape');
  await option('Trimestre');
  const bars = view.locator('.database-timeline-bar'), period = view.locator('.database-calendar-month');
  await expect(period).toHaveText('octobre 2026 – décembre 2026');
  await view.getByRole('button', { name: 'Groupe Annulé' }).click();
  await expect(view.getByRole('button', { name: 'Sans date 2' })).toBeVisible();
  await expect(bars).toHaveText([/Brest/, /Lille/]);
  await expect(bars.first()).toHaveCSS('grid-column-start', '5'); await expect(bars.first()).toHaveCSS('grid-column-end', '21');
  await page.screenshot({ path: test.info().outputPath('trimestre.png') });
  await view.getByRole('button', { name: 'Trimestre suivant' }).click();
  await expect(period).toHaveText('janvier 2027 – mars 2027'); await expect(bars).toHaveText([/Nice/]);
  await option('Année');
  await expect(period).toHaveText('2027'); await expect(view.locator('.database-timeline-days span')).toHaveCount(12);
  await view.getByRole('button', { name: 'Année précédente' }).click();
  await expect(bars).toHaveText([/Brest/, /Lille/]);
  await option('Aucun groupe');
  await expect(view.locator('.database-group')).toHaveCount(0); await expect(bars).toHaveCount(2);
});

test('a board has sub-groups, and rows are grouped by a period or a checkbox', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-10T10:00:00'));
  const base = await post(page, { title: 'Ateliers', database: { properties: [
    { id: 'etat', name: 'État', type: 'status', options: [{ name: 'Ouvert', color: 'blue' }, { name: 'Complet', color: 'green' }] }, { id: 'jour', name: 'Jour', type: 'date' }, { id: 'payant', name: 'Payant', type: 'checkbox' }] } });
  const clay = await post(page, { title: 'Argile', parent: base.id, values: { etat: 'Ouvert', jour: '2026-11-03', payant: true } });
  await post(page, { title: 'Bois', parent: base.id, values: { etat: 'Complet', jour: '2026-12-24' } });
  await createDocument(page, `::database-view{src=${base.id} layout=board sort=title:asc}`, 'Programme');
  const view = page.locator('.fm-database-view'), menu = page.locator('.view-menu'), values = async (id: string) => (await stored(page)).find(p => p.id === id)!.values!;
  const choose = async (name: string) => { await view.getByRole('button', { name: 'Options de la vue' }).click(); await menu.getByRole('button', { name, exact: true }).click(); };
  await choose('Sous-grouper par Payant');
  await expect(view.locator('.database-group')).toHaveText([/Non coché1/, /^.Coché1/]);
  const lane = view.locator('.database-board');
  await expect(lane.nth(0).locator('.database-card')).toHaveText([/Bois/]); await expect(lane.nth(1).locator('.database-card')).toHaveText([/Argile/]);
  await page.screenshot({ path: test.info().outputPath('sous-groupes.png') });
  // Dropped in a column of the other lane, a card takes both values.
  const data = await page.evaluateHandle(id => { const transfer = new DataTransfer(); transfer.setData('application/x-fotion-row', id); return transfer; }, clay.id);
  await lane.nth(0).locator('.database-column[data-group="Complet"]').dispatchEvent('drop', { dataTransfer: data });
  await expect.poll(async () => { const { etat, payant } = await values(clay.id); return [etat, payant ?? false]; }).toEqual(['Complet', false]);
  await lane.nth(1).locator('.database-column[data-group="Ouvert"]').getByRole('button', { name: '+ Nouvelle page' }).click();
  await expect.poll(async () => (await stored(page)).filter(p => p.parent === base.id).map(p => p.values).find(v => v?.payant === true)).toEqual({ payant: true, etat: 'Ouvert' });

  await view.getByRole('button', { name: 'Options de la vue' }).click(); await menu.getByRole('button', { name: 'Tableau' }).click(); await page.keyboard.press('Escape');
  await expect(view.locator('.database-group')).toHaveCount(0);
  await choose('Grouper par Jour');
  await expect(view.locator('.database-group')).toHaveText([/Sans jour1/, /novembre 20261/, /décembre 20261/]);
  await choose('Dates par année');
  await expect(view.locator('.database-group')).toHaveText([/Sans jour1/, /20262/]);
  await view.getByRole('button', { name: 'Nouvelle page dans 2026' }).click();
  await expect.poll(async () => (await stored(page)).filter(p => p.parent === base.id && p.values?.jour === '2026-11-10').length).toBe(1);
});

test('an automation is tried on a page and says what it would do, without doing it', async ({ page }) => {
  const base = await post(page, { title: 'Colis', database: { properties: [{ id: 'etat', name: 'État', type: 'select', options: [{ name: 'Prêt', color: 'blue' }, { name: 'Parti', color: 'green' }] }, { id: 'vu', name: 'Vu', type: 'checkbox' }], automations: [
    { id: 'a', name: 'Départ', on: 'edited', filter: 'vu = true', do: `::edit-page{set="etat = Parti"}\n::add-page{to=PARENT title=Suivi set="etat = Prêt"}` }] } });
  await page.request.put(`/api/pages/${encodeURIComponent(base.id)}`, { data: { ...base, database: JSON.parse(JSON.stringify(base.database).replace('PARENT', base.id)) } });
  await post(page, { title: 'Livres', parent: base.id, values: { vu: true, etat: 'Prêt' } }); await post(page, { title: 'Verres', parent: base.id });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Expédition');
  const before = (await stored(page)).filter(p => p.parent === base.id).map(p => [p.title, p.values ?? {}]).sort();
  await page.locator('.fm-database-view').getByRole('button', { name: 'Options de la vue' }).click();
  await page.locator('.view-menu').getByRole('button', { name: 'Automatisations (1)…' }).click();
  await page.locator('.automations-menu').getByRole('button', { name: 'Départ', exact: true }).click();
  const menu = page.locator('.automation-menu'), test = async (name: string) => { await menu.getByRole('button', { name: 'Page de test' }).click(); await menu.getByRole('option', { name }).click(); };
  await test('Livres');
  await expect(menu.getByRole('status')).toHaveText('Avec « Livres » :Modifier « Livres » : État : Prêt → PartiCréer « Suivi » dans « Colis » (État : Prêt)');
  await test('Verres');
  await expect(menu.getByRole('status')).toContainText('La condition n’est pas remplie');
  expect((await stored(page)).filter(p => p.parent === base.id).map(p => [p.title, p.values ?? {}]).sort()).toEqual(before);
});

test('a rollup totals a formula of the linked pages, passes on its error and stops at a cycle', async ({ page }) => {
  const lines = await post(page, { title: 'Lignes', database: { properties: [] } }), bills = await post(page, { title: 'Factures', database: { properties: [] } });
  const set = (base: Stored, properties: unknown[]) => page.request.put(`/api/pages/${encodeURIComponent(base.id)}`, { data: { ...base, database: { properties } } });
  await set(lines, [{ id: 'prix', name: 'Prix', type: 'number' }, { id: 'ttc', name: 'TTC', type: 'formula', formula: 'prop("Prix") * 2' }, { id: 'inverse', name: 'Inverse', type: 'formula', formula: '1 / prop("Prix")' },
    { id: 'facture', name: 'Facture', type: 'relation', target: bills.id }, { id: 'boucle', name: 'Boucle', type: 'formula', formula: 'prop("Facture").first().prop("Tour")' }]);
  const rollup = (id: string, name: string, property: string) => ({ id, name, type: 'rollup', rollup: { relation: 'lignes', property, calc: 'sum' } });
  await set(bills, [{ id: 'lignes', name: 'Détail', type: 'relation', target: lines.id }, rollup('total', 'Total', 'ttc'), rollup('faux', 'Faux', 'inverse'), rollup('tour', 'Tour', 'boucle')]);
  const bill = await post(page, { title: 'Mars', parent: bills.id }), ids = [];
  for (const prix of [10, 0]) ids.push((await post(page, { title: `Ligne ${prix}`, parent: lines.id, values: { prix, facture: [bill.id] } })).id);
  await page.request.put(`/api/pages/${encodeURIComponent(bill.id)}`, { data: { ...bill, values: { lignes: ids } } });
  await createDocument(page, `::database-view{src=${bills.id}}`, 'Compta');
  const view = page.locator('.fm-database-view');
  await expect(view.getByLabel('Total de Mars')).toHaveText('20');
  await expect(view.getByLabel('Faux de Mars')).toContainText('⚠ Résultat impossible');
  await expect(view.getByLabel('Tour de Mars')).toContainText('dépend de lui-même');
});

test('renaming a property follows in the formulas of other databases, unless its name is ambiguous', async ({ page }) => {
  // The names are unique to this scenario: every database of the vault counts.
  const mark = `${test.info().repeatEachIndex}`, sizes = `Taille ${mark}`, tone = `Teinte ${mark}`;
  const cloths = await post(page, { title: 'Tissus', database: { properties: [{ id: 'taille', name: sizes, type: 'number' }, { id: 'teinte', name: tone, type: 'number' }] } });
  await post(page, { title: 'Papiers', database: { properties: [{ id: 'teinte', name: tone, type: 'number' }] } });
  const roll = await post(page, { title: 'Lin', parent: cloths.id, values: { taille: 6, teinte: 2 } });
  const read = (name: string) => `prop("Tissu").first().prop("${name}")`;
  const models = await post(page, { title: 'Modèles couture', database: { properties: [{ id: 'tissu', name: 'Tissu', type: 'relation', target: cloths.id }, { id: 'a', name: 'A', type: 'formula', formula: read(sizes) }, { id: 'b', name: 'B', type: 'formula', formula: read(tone) }] } });
  await post(page, { title: 'Robe', parent: models.id, values: { tissu: [roll.id] } });
  await createDocument(page, `::database-view{src=${cloths.id}}\n\n::database-view{src=${models.id}}`, 'Atelier couture');
  const source = page.locator('.fm-database-view').first(), result = page.locator('.fm-database-view').nth(1), menu = page.locator('.property-menu');
  await expect(result.getByLabel('A de Robe')).toHaveText('6');
  for (const id of ['taille', 'teinte']) {
    await source.locator(`th[data-property="${id}"] button`).first().click();
    await menu.getByLabel('Nom de la propriété').fill(`Neuf ${id}`); await menu.getByLabel('Nom de la propriété').press('Enter');
    await expect(source.locator(`th[data-property="${id}"]`)).toContainText(`Neuf ${id}`);
  }
  await expect(result.getByLabel('A de Robe')).toHaveText('6');
  await expect(result.getByLabel('B de Robe')).toContainText('introuvable');
  await expect.poll(async () => (await stored(page)).find(p => p.id === models.id)!.database!.properties.slice(1).map(p => p.formula)).toEqual([read('Neuf taille'), read(tone)]);
});

test('an option is renamed, recoloured, merged and removed in every row, without starting automations', async ({ page }) => {
  const base = await post(page, { title: 'Demandes', database: { properties: [{ id: 'genre', name: 'Genre', type: 'multi-select', options: [{ name: 'Bug', color: 'red' }, { name: 'Bogue', color: 'blue' }, { name: 'Idée', color: 'green' }] }],
    automations: [{ id: 'a', name: 'Copie', on: 'edited', do: '::edit-page{set="title = Touchée"}' }] } });
  await post(page, { title: 'Une', parent: base.id, values: { genre: ['Bug', 'Bogue'] } }); await post(page, { title: 'Deux', parent: base.id, values: { genre: ['Bogue'] } }); await post(page, { title: 'Trois', parent: base.id, values: { genre: ['Idée'] } });
  await createDocument(page, `::database-view{src=${base.id} sort="title:asc" filter="genre != Bogue"}\n\n::database-view{src=${base.id} sort="title:asc"}`, 'Support');
  const view = page.locator('.fm-database-view').nth(1), menu = page.locator('.option-picker'), edit = (name: string) => menu.getByRole('button', { name: `Modifier l’option ${name}`, exact: true }).click();
  const rows = async () => Object.fromEntries((await stored(page)).filter(p => p.parent === base.id).map(p => [p.title, p.values?.genre ?? null]));
  await view.getByLabel('Genre de Trois').click(); await edit('Bogue');
  await expect(menu).toContainText('cite « Bogue » dans « Support »');
  // Taller than the list it replaces, the menu still fits above the bottom of the window.
  expect(await menu.evaluate(box => box.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('option-editor.png') });
  await menu.getByLabel('Nom de l’option').fill('Bug');
  await menu.getByRole('button', { name: 'Fusionner avec « Bug »' }).click();
  await expect.poll(rows).toEqual({ Une: ['Bug'], Deux: ['Bug'], Trois: ['Idée'] });
  await edit('Bug'); await menu.getByLabel('Nom de l’option').fill('Panne'); await menu.getByLabel('Nom de l’option').press('Enter');
  await menu.getByRole('button', { name: 'Violet', exact: true }).click();
  await expect(menu.getByRole('button', { name: 'Violet', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByLabel('Genre de Deux').locator('.database-tag')).toHaveAttribute('data-color', 'purple');
  await menu.getByRole('button', { name: '‹ Toutes les options' }).click();
  await edit('Idée'); await menu.getByRole('button', { name: 'Supprimer l’option' }).click();
  await expect(menu).toContainText('sera retirée de 1 page.');
  await menu.getByRole('button', { name: 'Supprimer « Idée »' }).click();
  await expect.poll(rows).toEqual({ Une: ['Panne'], Deux: ['Panne'], Trois: null });
  await expect.poll(async () => (await stored(page)).find(p => p.id === base.id)!.database!.properties[0].options).toEqual([{ name: 'Panne', color: 'purple' }]);
  await page.reload();
  await expect(view.getByLabel('Genre de Une')).toHaveText('Panne');
  expect(Object.keys(await rows()).sort()).toEqual(['Deux', 'Trois', 'Une']);
});

test('the states of a status are ordered and change group from the option menu, and the sort follows', async ({ page }) => {
  const base = await post(page, { title: 'Étapes', database: { properties: [{ id: 'etat', name: 'État', type: 'status', options: [{ name: 'Idée', color: 'gray', group: 'todo' }, { name: 'Prêt', color: 'blue', group: 'todo' }, { name: 'Fini', color: 'green', group: 'done' }] }] } });
  for (const etat of ['Idée', 'Prêt', 'Fini']) await post(page, { title: `Page ${etat}`, parent: base.id, values: { etat } });
  await createDocument(page, `::database-view{src=${base.id} sort="etat:asc"}`, 'Parcours');
  const view = page.locator('.fm-database-view'), menu = page.locator('.option-picker'), states = view.locator('td .database-tag');
  await expect(states).toHaveText(['Idée', 'Prêt', 'Fini']);
  await view.getByLabel('État de Page Fini').click();
  await menu.getByRole('button', { name: 'Modifier l’option Prêt' }).click();
  await menu.getByRole('button', { name: '↑ Monter' }).click();
  await expect(states).toHaveText(['Prêt', 'Idée', 'Fini']);
  await expect(menu.getByRole('button', { name: '↑ Monter' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'En cours', exact: true }).click();
  await expect(menu.getByRole('button', { name: 'En cours', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await stored(page)).find(p => p.id === base.id)!.database!.properties[0].options).toEqual([{ name: 'Prêt', color: 'blue', group: 'doing' }, { name: 'Idée', color: 'gray', group: 'todo' }, { name: 'Fini', color: 'green', group: 'done' }]);
});

test('databases exported in an archive import back with their values, relations and views linked to each other', async ({ page }) => {
  const root = await post(page, { title: 'Dossier archive' });
  const clients = await post(page, { title: 'Clients archive', parent: root.id, database: { properties: [{ id: 'ville', name: 'Ville', type: 'select', options: [{ name: 'Lyon', color: 'blue' }] }] } });
  const jobs = await post(page, { title: 'Missions archive', parent: root.id, database: { properties: [{ id: 'client', name: 'Client', type: 'relation', target: clients.id }], automations: [{ id: 'a', name: 'Non', on: 'edited', do: '::edit-page{set="title = Touchée"}' }] } });
  const acme = await post(page, { title: 'Acme archive', parent: clients.id, values: { ville: 'Lyon' } });
  await post(page, { title: 'Refonte archive', parent: jobs.id, values: { client: [acme.id] } });
  await page.request.put(`/api/pages/${encodeURIComponent(root.id)}`, { data: { ...root, content: `::database-view{src=${jobs.id}}` } });
  await page.addInitScript(id => { if (!localStorage.getItem('fotion-active')) localStorage.setItem('fotion-active', id); }, root.id);
  await page.goto('/');
  await expect(page.locator('.fm-database-view').getByLabel('Client de Refonte archive', { exact: true })).toContainText('Acme archive');
  await page.getByRole('button', { name: 'Options de la page' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Exporter avec les sous-pages (.zip)' }).click()]);
  const buffer = await (await import('node:fs/promises')).readFile((await download.path())!);
  await page.locator('input[type=file][accept*=".zip"]').setInputFiles({ name: 'Archive.zip', mimeType: 'application/zip', buffer });
  const copy = async (title: string, not: string) => (await stored(page)).find(p => p.title === title && p.id !== not);
  await expect.poll(async () => (await copy('Refonte archive', (await stored(page)).find(p => p.title === 'Refonte archive' && p.parent === jobs.id)!.id))?.values?.client).toEqual([expect.not.stringContaining('/')]);
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  const newRoot = (await copy('Dossier archive', root.id))!, newClients = (await copy('Clients archive', clients.id))!, newJobs = (await copy('Missions archive', jobs.id))!, newAcme = (await copy('Acme archive', acme.id))!;
  const newJob = (await stored(page)).find(p => p.title === 'Refonte archive' && p.parent === newJobs.id)!;
  expect(newRoot.content.trim()).toBe(`::database-view{src=${newJobs.id}}`);
  expect([newClients.parent, newJobs.parent, newAcme.parent]).toEqual([newRoot.id, newRoot.id, newClients.id]);
  expect((newJobs.database!.properties[0] as unknown as { target: string }).target).toBe(newClients.id);
  expect([newJob.values, newAcme.values]).toEqual([{ client: [newAcme.id] }, { ville: 'Lyon' }]);
  await expect(page.locator('.fm-database-view').getByLabel('Client de Refonte archive', { exact: true })).toContainText('Acme archive');
});

test('a field reached right after closing a menu keeps the focus', async ({ page }) => {
  const base = await post(page, { title: 'Focus', database: { properties: [{ id: 'n', name: 'Nombre', type: 'number' }] } });
  await post(page, { title: 'Ligne focus', parent: base.id });
  await createDocument(page, `::database-view{src=${base.id}}`, 'Page focus');
  const view = page.locator('.fm-database-view');
  await view.getByRole('button', { name: 'Options de la vue' }).click();
  await expect(page.locator('.view-menu')).toBeVisible();
  // In the same task as Escape, so before the frame in which the menu gives the focus back.
  const focused = await page.evaluate(async () => {
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    // Found here and not before: the view may redraw in between, replacing its fields.
    const field = document.querySelector<HTMLElement>('[aria-label="Nombre de Ligne focus"]')!; field.focus();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return document.activeElement === field;
  });
  await expect(page.locator('.view-menu')).toHaveCount(0);
  expect(focused).toBe(true);
});

test('each board column loads its limit of cards, then more on demand, and keeps them through a redraw', async ({ page }) => {
  const base = await post(page, { title: 'Courses', database: { properties: [{ id: 'rayon', name: 'Rayon', type: 'select', options: [{ name: 'Frais', color: 'blue' }, { name: 'Sec', color: 'red' }] }] } });
  for (let n = 1; n <= 23; n++) await post(page, { title: `Produit ${String(n).padStart(2, '0')}`, parent: base.id, values: { rayon: n <= 21 ? 'Frais' : 'Sec' } });
  await createDocument(page, `::database-view{src=${base.id} layout=board groupBy=rayon sort=title:asc limit=10}`, 'Marché');
  const view = page.locator('.fm-database-view'), fresh = view.locator('.database-column[data-group="Frais"]'), cards = fresh.locator('.database-card');
  await expect(cards).toHaveCount(10);
  await expect(fresh.locator('.database-count')).toHaveText('21');
  await expect(view.locator('.database-column[data-group="Sec"] .database-load-more')).toHaveCount(0);
  await fresh.getByRole('button', { name: 'Charger plus (11 restantes)' }).click();
  await expect(cards).toHaveCount(20);
  // A change made elsewhere redraws the board: what was loaded stays.
  await view.getByLabel('Nom de la base de données').fill('Courses du mois'); await view.getByLabel('Nom de la base de données').press('Tab');
  await expect(page.locator('.save-status')).toHaveText('Enregistré');
  await expect(cards).toHaveCount(20);
  await fresh.getByRole('button', { name: 'Charger plus (1 restantes)' }).click();
  await expect(cards).toHaveCount(21);
  await expect(cards.last()).toContainText('Produit 21');
  await expect(fresh.locator('.database-load-more')).toHaveCount(0);
});
