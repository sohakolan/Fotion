import type { NodeView } from '@tiptap/pm/view';
import type { NodeViewRendererProps } from '@tiptap/core';
import { FotionMark, previewText, coverImage, viewTabs, addView, removeView, moveView, type Page } from '../../../../engine';
import type { Transaction } from '@tiptap/pm/state';
import { el, select, freeze, schemaOf, calcLabels, calcText, rollupText, formulaText, computedCell, typeIcons, pill, valueEditor, propertyMenu, addPropertyMenu, openPopover, closePopover, store, mirror, formatDay, formatDateTime, localToday, monthNames, stepMonth, monthDays, dayInWeek, weekdays, type DatabaseHost } from '../lib/database-cells';

type Property = FotionMark.Property;
const layouts = [['table', 'Tableau', '⊞'], ['board', 'Kanban', '▥'], ['list', 'Liste', '☰'], ['gallery', 'Galerie', '▦'], ['calendar', 'Calendrier', '▤'], ['timeline', 'Chronologie', '▬'], ['chart', 'Graphique', '▮'], ['feed', 'Flux', '≣'], ['form', 'Formulaire', '✎']] as const;
const groupable = (property: Property) => property.type === 'select' || property.type === 'status';
const titleProperty: Property = { id: 'title', name: 'Nom', type: 'text', options: [] };
const operatorLabels: Record<FotionMark.Operator, string> = { '=': 'Est', '!=': 'N’est pas', '<': 'Inférieur à', '>': 'Supérieur à', '<=': 'Inférieur ou égal à', '>=': 'Supérieur ou égal à', contains: 'Contient', 'not contains': 'Ne contient pas', 'is empty': 'Est vide', 'is not empty': 'N’est pas vide' };
const relativeDateLabels = [['today', 'Aujourd’hui'], ['yesterday', 'Hier'], ['tomorrow', 'Demain'], ['last-week', 'Il y a une semaine'], ['next-week', 'Dans une semaine'], ['last-month', 'Il y a un mois'], ['next-month', 'Dans un mois'], ['exact', 'Date exacte']] as const;
const dateLabels: Partial<Record<FotionMark.Operator, string>> = { '<': 'Est avant', '>': 'Est après', '<=': 'Est le ou avant', '>=': 'Est le ou après' };
/**
 * Notion's database views (table, board, list, gallery, calendar). Rows are the pages whose parent is the database; values are their
 * front matter keys. The view holds no data: every change goes through the host, which saves the page files.
 */
export function createDatabaseView(host: DatabaseHost, { node, editor, getPos, view }: NodeViewRendererProps): NodeView {
    {
      let current = node;
      const dom = el('div', 'fm-database-view'); dom.contentEditable = 'false';
      const attributes = () => (current.attrs.attributes ?? {}) as Record<string, string>;
      const settings = () => FotionMark.readAttributes(FotionMark.blocks.get('database-view')!.attributes, attributes());
      const source = () => (settings().src as string | undefined) || host.pageId();
      /** Notion's view search is not saved: it lasts while the page is open. */
      let search: string | undefined;
      /** The month a calendar shows is not saved either: it opens on the current month. */
      let month = localToday().slice(0, 7);
      /** A day of the week a week calendar shows (not saved either). */
      let week = localToday();
      const shiftDay = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10); };
      /** Pages loaded beyond the view's limit with « Charger plus »; not saved, like Notion. */
      let extra = 0;
      /** The same for each board column. */
      const extraCards = new Map<string, number>();
      /** « Ajouter une description » shows an empty description field until it loses focus. */
      let describing = false;
      /** Rows whose sub-items are folded; not saved, like the search. */
      const folded = new Set<string>();
      /** The groups drawn (table, list, gallery, timeline), and those closed by hand: not saved either. */
      type Section = { group: Property; name: string; rows: Page[]; open: boolean };
      let sections: Section[] | undefined;
      const closedGroups = new Set<string>();
      /** Where each row stands among its parents, when the database has sub-items. */
      let nesting = new Map<string, { depth: number; children: number }>();
      /** The form's last message survives the re-render its own page creation causes. */
      let formNotice = '';
      /** Answers being filled in: the view re-renders when focus leaves it, the answers must not go with it. */
      let formDraft: Record<string, string | boolean | string[]> = {};
      /** View settings live in the directive: `layout`, `groupBy`, `filter`, `sort`. Defaults are never written. */
      const setAttributes = (patch: Record<string, string | undefined>) => {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        const next = { ...attributes(), ...patch };
        for (const [key, value] of Object.entries(next)) if (!value || (key === 'layout' && value === 'table') || (key === 'cardSize' && value === 'medium') || (key === 'limit' && value === '50') || ((key === 'scale' || key === 'groupDate') && value === 'month') || (key === 'chartType' && value === 'bar')) delete next[key];
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...current.attrs, attributes: next }));
      };

      /**
       * Notion's « Dupliquer » on a database: a new database beside it with the same schema and a copy of every page
       * (templates included, same manual order), shown by a view inserted under this one.
       * A two-way relation stays one-way in the copy: the other database keeps pointing at the original.
       */
      async function duplicateDatabase(database: Page) {
        const raw = database.database ?? {};
        const properties = (Array.isArray(raw.properties) ? raw.properties : []).map(p => (p && typeof p === 'object' && 'reciprocal' in p && p.target !== database.id ? { ...p, reciprocal: '' } : p));
        const copy = await host.createRow(database.parent ?? '', undefined, { parent: database.parent, title: `${database.title || 'Sans titre'} (copie)`, icon: database.icon, database: { ...raw, properties, order: [], automations: undefined } });
        if (!copy) return;
        const ids = new Map<string, string>();
        for (const row of host.pages().filter(p => p.parent === database.id && !p.trashed)) {
          const made = await host.createRow(copy.id, row.values && Object.keys(row.values).length ? { ...row.values } : undefined, { title: row.title, icon: row.icon, content: row.content, ...(row.template ? { template: true } : {}) });
          if (made) ids.set(row.id, made.id);
        }
        const fresh = host.pages().find(p => p.id === copy.id);
        if (fresh) host.update(copy.id, { database: { ...FotionMark.relinkCopy(fresh.database, database.id, copy.id), order: FotionMark.rowOrder(raw).flatMap(id => ids.get(id) ?? []) } });
        // A relation from a copied row to another row of the same database leads to that row's copy (ids are UUIDs).
        for (const made of ids.values()) {
          const row = host.pages().find(p => p.id === made); if (!row?.values) continue;
          let text = JSON.stringify(row.values); for (const [from, to] of ids) text = text.split(from).join(to);
          if (text !== JSON.stringify(row.values)) host.update(made, { values: JSON.parse(text) });
        }
        // Last, so that copying the rows starts none of them; what actions say of this database is said of the copy.
        const ready = host.pages().find(p => p.id === copy.id), toCopy = <T,>(value: T): T => JSON.parse(JSON.stringify(value).split(database.id).join(copy.id)) as T;
        if (ready) {
          let next = ready.database;
          for (const property of schemaOf(ready)) if (property.do) next = FotionMark.updateProperty(next, property.id, { do: toCopy(property.do) });
          host.update(copy.id, { database: { ...next, ...(raw.automations ? { automations: toCopy(raw.automations) } : {}) } });
        }
        const pos = getPos(); if (typeof pos !== 'number') return;
        // The copy's view keeps this view's settings, but not its default template (a page of the original).
        const { template: _, ...kept } = attributes();
        const row = viewTabs(editor.state, pos);
        editor.view.dispatch(editor.state.tr.insert(row ? row.pos + row.node.nodeSize : pos + current.nodeSize, current.type.create({ ...current.attrs, attributes: { ...kept, src: copy.id } })));
      }

      /** Applies a change of the row of tabs, then opens the tab at `index` (the row starts at `row`). */
      function applyTabs(tr: Transaction | null, row: number, index: number) {
        closePopover(); if (!tr || !editor.isEditable) return;
        view.dispatch(tr);
        requestAnimationFrame(() => (view.nodeDOM(row) as HTMLElement | null)?.querySelectorAll?.<HTMLElement>('[role="tab"]')[index]?.click());
      }
      function insertView(next: Record<string, string>, label: string | null = null) {
        const pos = getPos(); if (typeof pos !== 'number') return;
        const tabs = viewTabs(view.state, pos);
        applyTabs(addView(view.state, pos, next, label), tabs?.pos ?? pos, (tabs?.index ?? 0) + 1);
      }
      /** « + » beside the view's name: another view of the same database, in a new tab. */
      function addViewMenu(anchor: HTMLElement) {
        openPopover(anchor, 'view-menu', box => {
          box.append(el('div', 'popover-heading', 'Nouvelle vue'));
          for (const [id, label, icon] of layouts) {
            const button = el('button', 'kit-menu-item'); button.type = 'button'; button.append(el('span', 'database-type-icon', icon), label);
            button.addEventListener('click', () => { const { src } = attributes(); insertView({ ...(src ? { src } : {}), ...(id === 'table' ? {} : { layout: id }) }); });
            box.append(button);
          }
        });
      }
      /** The view's own actions: its name, a copy, its place among the tabs, and its removal. */
      function viewActions(box: HTMLElement) {
        const pos = getPos(); if (typeof pos !== 'number' || !editor.isEditable) return;
        const tabs = viewTabs(view.state, pos), last = (tabs?.node.childCount ?? 1) - 1;
        const name = el('input', 'database-menu-input'); name.value = current.attrs.label ?? ''; name.placeholder = 'Nom de la vue'; name.maxLength = 100; name.setAttribute('aria-label', 'Nom de la vue');
        const rename = () => { const at = getPos(), label = name.value.trim() || null; if (typeof at === 'number' && label !== current.attrs.label) view.dispatch(view.state.tr.setNodeMarkup(at, undefined, { ...current.attrs, label })); };
        name.addEventListener('keydown', event => { if (event.key === 'Enter') { rename(); closePopover(); } });
        name.addEventListener('blur', rename);
        box.append(name);
        const action = (text: string, run: () => void) => { const button = el('button', 'kit-menu-item', text); button.type = 'button'; button.addEventListener('click', run); box.append(button); };
        action('Dupliquer la vue', () => insertView({ ...attributes() }, current.attrs.label ? `${current.attrs.label} (copie)` : null));
        if (tabs && tabs.index > 0) action('Déplacer la vue à gauche', () => applyTabs(moveView(view.state, pos, -1), tabs.pos, tabs.index - 1));
        if (tabs && tabs.index < last) action('Déplacer la vue à droite', () => applyTabs(moveView(view.state, pos, 1), tabs.pos, tabs.index + 1));
        // The database and its pages stay: only this way of showing them goes.
        if (tabs) action('Supprimer la vue', () => applyTabs(removeView(view.state, pos), tabs.pos, Math.max(0, tabs.index - 1)));
        box.append(el('div', 'popover-divider'));
      }

      function viewMenu(anchor: HTMLElement, database: Page) {
        openPopover(anchor, 'view-menu', box => {
          viewActions(box);
          if (editor.isEditable && typeof database.database?.description !== 'string') {
            const describe = el('button', 'kit-menu-item', 'Ajouter une description'); describe.type = 'button';
            describe.addEventListener('click', () => { closePopover(); describing = true; render(); });
            box.append(describe);
          }
          if (editor.isEditable && database.id !== host.pageId()) {
            const copy = el('button', 'kit-menu-item', 'Dupliquer la base'); copy.type = 'button';
            copy.addEventListener('click', () => { closePopover(); void duplicateDatabase(database); });
            box.append(copy, el('div', 'popover-divider'));
          }
          // Every row of the database, in its manual order, whatever this view filters (as Notion's export).
          const exportCsv = el('button', 'kit-menu-item', 'Exporter en CSV'); exportCsv.type = 'button';
          exportCsv.addEventListener('click', () => {
            closePopover();
            const rows = FotionMark.queryRows(host.pages().filter(p => p.parent === database.id && !p.trashed && !p.template), schemaOf(database), { order: FotionMark.rowOrder(database.database) });
            const csv = FotionMark.databaseCsv(schemaOf(database), rows, id => host.pages().find(p => p.id === id)?.title || 'Sans titre', (row, property) => (property.type === 'rollup' ? rollupText : formulaText)(host, row as Page, property));
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
            link.download = `${(database.title || 'Base').replace(/[/\\:*?"<>|]/g, '-')}.csv`;
            link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          });
          box.append(exportCsv, el('div', 'popover-divider'));
          if (editor.isEditable) {
            const automations = FotionMark.readAutomations(database.database).filter(item => !item.off).length;
            const auto = el('button', 'kit-menu-item', `Automatisations${automations ? ` (${automations})` : ''}…`); auto.type = 'button';
            auto.addEventListener('click', () => void import('../lib/automations').then(module => module.automationsMenu(anchor, host, database.id)));
            box.append(auto);
            for (const [kind, text] of [['subItems', 'Sous-éléments'], ['dependencies', 'Dépendances']] as const) {
              const on = !!FotionMark.projectLink(database.database, database.id, kind), button = el('button', 'kit-menu-item', text); button.type = 'button';
              button.setAttribute('role', 'menuitemcheckbox'); button.setAttribute('aria-checked', String(on)); button.append(el('span', 'database-menu-check', on ? '✓' : ''));
              button.addEventListener('click', () => { closePopover(); host.update(database.id, { database: on ? FotionMark.turnOffLink(database.database, kind) : FotionMark.turnOnLink(database.database, database.id, kind, dateProperty(database)?.id) }); });
              box.append(button);
            }
            box.append(el('div', 'popover-divider'));
          }
          box.append(el('div', 'popover-heading', 'Disposition'));
          for (const [id, label, icon] of layouts) {
            const button = el('button', 'kit-menu-item'); button.type = 'button';
            button.append(el('span', 'database-type-icon', icon), label);
            if (settings().layout === id) button.append(el('span', 'database-menu-check', '✓'));
            button.addEventListener('click', () => { closePopover(); setAttributes({ layout: id }); });
            box.append(button);
          }
          box.append(el('div', 'popover-heading', 'Propriétés'));
          // Visible properties first, in the view's order (drag to reorder), then the hidden ones, as in Notion.
          const shownList = visible(database), reopen = () => viewMenu(anchor, host.pages().find(p => p.id === database.id) ?? database);
          for (const property of [...shownList, ...schemaOf(database).filter(p => !shownList.some(s => s.id === p.id))]) {
            const button = el('button', 'kit-menu-item'); button.type = 'button'; button.setAttribute('role', 'menuitemcheckbox');
            const shown = shownList.some(s => s.id === property.id); button.setAttribute('aria-checked', String(shown));
            if (shown && editor.isEditable) {
              button.draggable = true; button.dataset.property = property.id;
              button.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-property', property.id));
              button.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('application/x-fotion-property')) event.preventDefault(); });
              button.addEventListener('drop', event => { event.preventDefault(); const id = event.dataTransfer?.getData('application/x-fotion-property'); if (id) { moveProperty(database, id, property.id); reopen(); } });
            }
            button.append(el('span', 'database-type-icon', typeIcons[property.type]), property.name, el('span', 'database-menu-check', shown ? '👁' : ''));
            button.setAttribute('aria-label', property.name);
            button.addEventListener('click', () => { toggleProperty(database, property.id); reopen(); });
            box.append(button);
          }
          if (settings().layout === 'table') {
            const wrap = el('button', 'kit-menu-item'); wrap.type = 'button'; wrap.setAttribute('role', 'menuitemcheckbox');
            const on = settings().wrap === true; wrap.setAttribute('aria-checked', String(on));
            wrap.append('Retour à la ligne', el('span', 'database-menu-check', on ? '✓' : ''));
            wrap.addEventListener('click', () => { closePopover(); setAttributes({ wrap: on ? undefined : 'true' }); });
            box.append(el('div', 'popover-divider'), wrap);
          }
          // Notion's « Afficher l’icône de la page » on cards and list items; written only when turned off.
          if (['board', 'list', 'gallery', 'calendar', 'timeline', 'feed'].includes(settings().layout as string)) {
            const icons = el('button', 'kit-menu-item'); icons.type = 'button'; icons.setAttribute('role', 'menuitemcheckbox');
            const on = settings().icons !== false; icons.setAttribute('aria-checked', String(on));
            icons.append('Afficher l’icône de la page', el('span', 'database-menu-check', on ? '✓' : ''));
            icons.addEventListener('click', () => { closePopover(); setAttributes({ icons: on ? 'false' : undefined }); });
            box.append(el('div', 'popover-divider'), icons);
          }
          if (['table', 'board', 'list', 'gallery', 'feed'].includes(settings().layout as string)) {
            box.append(el('div', 'popover-heading', settings().layout === 'board' ? 'Limite de chargement par colonne' : 'Limite de chargement'));
            for (const n of ['10', '25', '50', '100']) {
              const button = el('button', 'kit-menu-item', `${n} pages`); button.type = 'button';
              if (settings().limit === n) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); extra = 0; extraCards.clear(); setAttributes({ limit: n }); });
              box.append(button);
            }
          }
          if (settings().layout === 'gallery') {
            box.append(el('div', 'popover-heading', 'Aperçu de la carte'));
            for (const [id, text] of [['none', 'Aucun'], ['page-cover', 'Couverture de la page'], ['page-content', 'Contenu de la page'], ...schemaOf(database).filter(p => p.type === 'files').map(p => [p.id, p.name] as const)]) {
              const button = el('button', 'kit-menu-item', text); button.type = 'button';
              if (settings().cover === id) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ cover: id }); });
              box.append(button);
            }
            box.append(el('div', 'popover-heading', 'Taille des cartes'));
            for (const [size, label] of [['small', 'Petite'], ['medium', 'Moyenne'], ['large', 'Grande']] as const) {
              const button = el('button', 'kit-menu-item', label); button.type = 'button';
              if (settings().cardSize === size) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ cardSize: size }); });
              box.append(button);
            }
          }
          if (settings().layout === 'calendar' || settings().layout === 'timeline') {
            box.append(el('div', 'popover-heading', 'Afficher'));
            for (const [scale, text] of [['month', 'Mois'], ['week', 'Semaine'], ...(settings().layout === 'timeline' ? [['quarter', 'Trimestre'], ['year', 'Année']] as const : [])] as const) {
              const button = el('button', 'kit-menu-item', text); button.type = 'button';
              if (settings().scale === scale) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ scale }); });
              box.append(button);
            }
            box.append(el('div', 'popover-heading', settings().layout === 'timeline' ? 'Placer les pages par' : 'Afficher le calendrier par'));
            for (const property of schemaOf(database).filter(p => p.type === 'date')) {
              const button = el('button', 'kit-menu-item'); button.type = 'button';
              button.append(el('span', 'database-type-icon', typeIcons[property.type]), property.name);
              if (dateProperty(database)?.id === property.id) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ dateProperty: property.id }); });
              box.append(button);
            }
          }
          if (settings().layout === 'form') {
            box.append(el('div', 'popover-heading', 'Questions obligatoires'));
            const required = requiredIds();
            for (const property of [titleProperty, ...questions(database)]) {
              const on = required.includes(property.id), button = el('button', 'kit-menu-item'); button.type = 'button'; button.setAttribute('role', 'menuitemcheckbox'); button.setAttribute('aria-checked', String(on));
              button.append(property.name, el('span', 'database-menu-check', on ? '✓' : '')); button.setAttribute('aria-label', `Obligatoire : ${property.name}`);
              button.addEventListener('click', () => { setAttributes({ required: (on ? required.filter(id => id !== property.id) : [...required, property.id]).join(',') || undefined }); viewMenu(anchor, database); });
              box.append(button);
            }
            const thanks = el('input', 'database-menu-input'); thanks.setAttribute('aria-label', 'Message après l’envoi'); thanks.placeholder = 'Réponse enregistrée.'; thanks.value = (settings().thanks as string | undefined) ?? '';
            thanks.addEventListener('change', () => setAttributes({ thanks: thanks.value.trim() || undefined }));
            const closed = settings().closed === true, close = el('button', 'kit-menu-item', 'Fermer le formulaire'); close.type = 'button'; close.setAttribute('role', 'menuitemcheckbox'); close.setAttribute('aria-checked', String(closed));
            close.append(el('span', 'database-menu-check', closed ? '✓' : '')); close.addEventListener('click', () => { setAttributes({ closed: closed ? undefined : 'true' }); viewMenu(anchor, database); });
            box.append(el('div', 'popover-heading', 'Message après l’envoi'), thanks, close);
          }
          if (settings().layout === 'chart') {
            box.append(el('div', 'popover-heading', 'Type de graphique'));
            for (const [type, text] of [['bar', 'Barres'], ['line', 'Lignes'], ['donut', 'Anneau']] as const) {
              const button = el('button', 'kit-menu-item', text); button.type = 'button';
              if (settings().chartType === type) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ chartType: type }); });
              box.append(button);
            }
            box.append(el('div', 'popover-heading', 'Axe Y'));
            const axes: [string, string][] = [['', 'Nombre de pages'], ...schemaOf(database).filter(p => p.type === 'number').flatMap(p => (['sum', 'average', 'min', 'max'] as const).map(c => [`${p.id}:${c}`, `${calcLabels[c][0]} de ${p.name}`] as [string, string]))];
            for (const [value, text] of axes) {
              const button = el('button', 'kit-menu-item', text); button.type = 'button';
              if ((settings().chartValue ?? '') === value) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ chartValue: value || undefined }); });
              box.append(button);
            }
          }
          const layout = settings().layout as string, optional = ['table', 'list', 'gallery', 'timeline'].includes(layout), groupedBy = optional ? sectionsBy(database) : groupBy(database);
          if (!optional && layout !== 'board' && layout !== 'chart' || optional && !schemaOf(database).some(FotionMark.canGroup)) return;
          const by = (key: 'groupBy' | 'subGroupBy', properties: Property[], chosen: Property | undefined, none: string, name = '') => {
            const line = (content: (string | Node)[], on: boolean, value: string | undefined) => {
              const button = el('button', 'kit-menu-item'); button.type = 'button'; button.append(...content); if (on) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ [key]: value }); }); box.append(button); return button;
            };
            if (none) line([none], !chosen, undefined);
            for (const property of properties) { const button = line([el('span', 'database-type-icon', typeIcons[property.type]), property.name], chosen?.id === property.id, property.id); if (name) button.setAttribute('aria-label', `${name} ${property.name}`); }
          };
          box.append(el('div', 'popover-heading', 'Grouper par'));
          by('groupBy', schemaOf(database).filter(optional ? FotionMark.canGroup : groupable), groupedBy, optional ? 'Aucun groupe' : '', optional ? 'Grouper par' : '');
          const subs = schemaOf(database).filter(p => FotionMark.canGroup(p) && p.id !== groupedBy?.id);
          if (layout === 'board' && subs.length) { box.append(el('div', 'popover-heading', 'Sous-groupes')); by('subGroupBy', subs, sectionsBy(database), 'Aucun sous-groupe', 'Sous-grouper par'); }
          const dated = layout === 'chart' ? undefined : sectionsBy(database);
          if (dated && ['date', 'created', 'edited', 'formula', 'rollup'].includes(dated.type)) {
            box.append(el('div', 'popover-heading', 'Regrouper les dates par'));
            for (const [value, text] of [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois'], ['year', 'Année']] as const) {
              const button = el('button', 'kit-menu-item', text); button.type = 'button'; button.setAttribute('aria-label', `Dates par ${text.toLocaleLowerCase()}`); if (settings().groupDate === value) button.append(el('span', 'database-menu-check', '✓'));
              button.addEventListener('click', () => { closePopover(); setAttributes({ groupDate: value }); }); box.append(button);
            }
          }
          if (!groupedBy) return;
          const hide = el('button', 'kit-menu-item'); hide.type = 'button'; hide.setAttribute('role', 'menuitemcheckbox');
          const hidden = settings().hideEmpty === true; hide.setAttribute('aria-checked', String(hidden));
          hide.append('Masquer les groupes vides', el('span', 'database-menu-check', hidden ? '✓' : ''));
          hide.addEventListener('click', () => { closePopover(); setAttributes({ hideEmpty: hidden ? undefined : 'true' }); });
          box.append(el('div', 'popover-divider'), hide);
        });
      }
      /** `properties` lists the visible ids in order; without it every property shows, in schema order. */
      const shownIds = () => (settings().properties as string | undefined)?.split(',').map(id => id.trim()).filter(Boolean);
      const visible = (database: Page) => { const all = schemaOf(database), ids = shownIds(); return ids ? ids.flatMap(id => all.filter(p => p.id === id)) : all; };
      /** Writes the visible ids in order; nothing when they are every property in schema order (the default). */
      const setShown = (database: Page, next: string[]) => setAttributes({ properties: next.length === schemaOf(database).length && schemaOf(database).every((p, i) => p.id === next[i]) ? undefined : next.join(',') || ' ' });
      const toggleProperty = (database: Page, id: string) => {
        const ids = visible(database).map(p => p.id);
        setShown(database, ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id]);
      };
      /** A column dropped on another takes its place, in this view only. */
      const moveProperty = (database: Page, id: string, target: string) => {
        const ids = visible(database).map(p => p.id), from = ids.indexOf(id), to = ids.indexOf(target);
        if (from < 0 || to < 0 || from === to) return;
        ids.splice(from, 1); ids.splice(to, 0, id); setShown(database, ids);
      };
      const filters = () => FotionMark.parseFilter(settings().filter as string | undefined) ?? [];
      const sorts = () => FotionMark.parseSort(settings().sort as string | undefined);
      const propertyOf = (database: Page, id: string) => id === 'title' ? titleProperty : schemaOf(database).find(p => p.id === id);
      const choices = (database: Page) => [titleProperty, ...schemaOf(database).filter(p => p.type !== 'button')];
      const compute = (row: Page, property: Property) => computedCell(host, row, property);
      const join = () => FotionMark.filterJoin(settings().filter as string | undefined);
      const setFilters = (rules: FotionMark.FilterNode[], how = join()) => setAttributes({ filter: FotionMark.writeFilter(rules, how) });
      const setSorts = (rules: FotionMark.SortRule[]) => setAttributes({ sort: FotionMark.writeSort(rules) });
      const calcs = () => FotionMark.parseCalc(settings().calc as string | undefined);

      /** A table footer cell: « Calculer » (shown on hover) or the chosen calculation and its result on the shown rows. */
      function calcCell(property: Property, rows: Page[]) {
        const td = el('td', 'database-calc'), button = el('button', 'database-calc-button'); button.type = 'button';
        const kind = calcs()[property.id];
        button.setAttribute('aria-label', `Calculer la colonne « ${property.name} »`);
        if (kind) {
          const text = calcText(kind, FotionMark.calculate(rows, property, kind, (row, p) => FotionMark.isComputed(p) ? compute(row as Page, p) : FotionMark.rowCell(row, p)), property);
          button.append(el('span', 'database-calc-label', calcLabels[kind][1]), el('span', 'database-calc-value', text));
        } else button.append(el('span', 'database-calc-label', 'Calculer ⌄'));
        button.classList.toggle('empty', !kind);
        button.addEventListener('click', () => openPopover(button, 'calc-menu', box => {
          const choice = (label: string, value: FotionMark.Calculation | undefined) => {
            const item = el('button', 'kit-menu-item', label); item.type = 'button';
            if (kind === value) item.append(el('span', 'database-menu-check', '✓'));
            item.addEventListener('click', () => { closePopover(); const next = { ...calcs() }; if (value) next[property.id] = value; else delete next[property.id]; setAttributes({ calc: FotionMark.writeCalc(next) }); });
            box.append(item);
          };
          choice('Aucun', undefined);
          for (const option of FotionMark.calculationsFor(property.id === 'title' ? 'title' : property.type)) choice(calcLabels[option][0], option);
        }));
        td.append(button); return td;
      }
      const propertyLabel = (property: Property) => { const label = el('span', 'database-menu-label'); label.append(el('span', 'database-type-icon', property.id === 'title' ? 'Aa' : typeIcons[property.type]), property.name); return label; };

      /** Notion's « Trier » menu: one line per sort (property, direction, ×), then « + Ajouter un tri ». */
      function sortMenu(anchor: HTMLElement, database: Page) {
        openPopover(anchor, 'sort-menu', function draw(box) {
          box.replaceChildren();
          const rules = sorts();
          rules.forEach((rule, index) => {
            const line = el('div', 'database-rule');
            // ⋮⋮ drags a sort above or below another: the first one decides first.
            if (rules.length > 1 && editor.isEditable) {
              const grip = el('span', 'database-rule-grip', '⋮⋮'); grip.setAttribute('aria-hidden', 'true');
              line.draggable = true; line.dataset.sort = String(index); line.prepend(grip);
              line.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-sort', String(index)));
              line.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('application/x-fotion-sort')) event.preventDefault(); });
              line.addEventListener('drop', event => {
                event.preventDefault();
                const from = Number(event.dataTransfer?.getData('application/x-fotion-sort'));
                if (!Number.isInteger(from) || from === index) return;
                const [moved] = rules.splice(from, 1); rules.splice(index, 0, moved); setSorts(rules); draw(box);
              });
            }
            const others = choices(database).filter(p => p.id === rule.property || !rules.some(r => r.property === p.id));
            line.append(
              select('Propriété du tri', others.map(p => [p.id, p.name] as const), rule.property, property => { rules[index] = { ...rule, property }; setSorts(rules); draw(box); }),
              select('Ordre du tri', [['asc', 'Croissant'], ['desc', 'Décroissant']], rule.direction, direction => { rules[index] = { ...rule, direction: direction as 'asc' | 'desc' }; setSorts(rules); draw(box); }),
            );
            const remove = el('button', 'database-rule-remove', '×'); remove.type = 'button'; remove.setAttribute('aria-label', 'Supprimer le tri');
            remove.addEventListener('click', () => { rules.splice(index, 1); setSorts(rules); if (rules.length) draw(box); else closePopover(); });
            line.append(remove); box.append(line);
          });
          const free = choices(database).filter(p => !rules.some(r => r.property === p.id));
          if (rules.length) { if (free.length) { const add = el('button', 'kit-menu-item', '+ Ajouter un tri'); add.type = 'button'; add.addEventListener('click', () => { setSorts([...rules, { property: free[0].id, direction: 'asc' }]); draw(box); }); box.append(add); } return; }
          box.append(el('div', 'popover-heading', 'Trier par'));
          for (const property of free) {
            const button = el('button', 'kit-menu-item'); button.type = 'button'; button.append(propertyLabel(property)); button.setAttribute('aria-label', property.name);
            button.addEventListener('click', () => { setSorts([{ property: property.id, direction: 'asc' }]); draw(box); });
            box.append(button);
          }
        });
      }

      /** A rule by its place: its index, then its index inside a group. */
      type Place = readonly [number] | readonly [number, number];
      const ruleAt = ([index, inner]: Place) => { const node = filters()[index]; return !node ? undefined : inner === undefined ? node : FotionMark.isFilterGroup(node) ? node.rules[inner] : undefined; };
      /** Replaces the rule or group at a place, or removes it; a group left empty goes with its last rule. */
      const setRuleAt = ([index, inner]: Place, next: FotionMark.FilterNode | undefined) => {
        const swap = (list: FotionMark.FilterNode[], at: number, node: FotionMark.FilterNode | undefined) => list.flatMap((old, i) => i !== at ? [old] : node ? [node] : []);
        const rules = filters(), group = rules[index];
        if (inner === undefined || !group || !FotionMark.isFilterGroup(group)) { setFilters(swap(rules, index, next)); return; }
        const inside = swap(group.rules, inner, next);
        setFilters(swap(rules, index, inside.length ? { ...group, rules: inside } : undefined));
      };
      const chipAt = (index: number) => dom.querySelectorAll<HTMLElement>('.database-filter-chip')[index];
      /** A rule in words: « Statut: En cours ». */
      function ruleText(database: Page, rule: FotionMark.FilterRule) {
        const property = propertyOf(database, rule.property);
        const shownValue = property?.type === 'relation' ? host.pages().find(p => p.id === rule.value)?.title || 'Sans titre' : property?.type === 'checkbox' ? (rule.value === 'true' ? 'coché' : 'non coché') : relativeDateLabels.find(([id]) => id === rule.value)?.[1].toLocaleLowerCase() ?? rule.value;
        return `${property?.name ?? rule.property}${rule.op.startsWith('is ') ? `: ${operatorLabels[rule.op].toLocaleLowerCase()}` : rule.value ? `: ${shownValue}` : ''}`;
      }
      const joinSelect = (label: string, value: 'and' | 'or', onChange: (how: 'and' | 'or') => void) => select(label, [['and', 'Et : toutes les conditions'], ['or', 'Ou : au moins une']], value, how => onChange(how as 'and' | 'or'));

      /** The conditions of a group: how they are joined, each one to open, one more, and the removal of all. */
      function groupMenu(anchor: HTMLElement, database: Page, index: number) {
        openPopover(anchor, 'filter-group-menu', box => {
          const group = ruleAt([index]);
          if (!group || !FotionMark.isFilterGroup(group)) return;
          if (group.rules.length > 1) box.append(joinSelect('Lien entre les conditions du groupe', group.join, how => { setRuleAt([index], { ...group, join: how }); groupMenu(anchor, database, index); }));
          group.rules.forEach((rule, inner) => {
            // A group inside a group can be written by hand: it is kept and applied, not edited here.
            const nested = FotionMark.isFilterGroup(rule), button = el('button', 'kit-menu-item', nested ? `Groupe de ${rule.rules.length} conditions` : ruleText(database, rule)); button.type = 'button'; button.disabled = nested;
            button.addEventListener('click', () => filterMenu(anchor, database, [index, inner])); box.append(button);
          });
          const add = el('button', 'kit-menu-item', '+ Ajouter une condition'); add.type = 'button';
          add.addEventListener('click', () => addFilterMenu(anchor, database, index));
          const remove = el('button', 'kit-menu-item database-menu-danger', 'Supprimer le groupe'); remove.type = 'button';
          remove.addEventListener('click', () => { setRuleAt([index], undefined); closePopover(); });
          box.append(el('div', 'popover-divider'), add, remove);
        });
      }

      /** Choose a property; the new rule opens at once. `into`: a new group, or the index of the group it joins. */
      function addFilterMenu(anchor: HTMLElement, database: Page, into?: 'new' | number) {
        openPopover(anchor, 'filter-menu', box => {
          box.append(el('div', 'popover-heading', into === undefined ? 'Filtrer par' : 'Condition du groupe'));
          for (const property of choices(database)) {
            const button = el('button', 'kit-menu-item'); button.type = 'button'; button.append(propertyLabel(property)); button.setAttribute('aria-label', property.name);
            button.addEventListener('click', () => {
              const rule: FotionMark.FilterRule = { property: property.id, op: FotionMark.operatorsFor(property.id === 'title' ? 'title' : property.type)[0], ...(property.type === 'checkbox' ? { value: 'true' } : {}) };
              const rules = filters(), group = typeof into === 'number' ? rules[into] : undefined;
              const place: Place = group && FotionMark.isFilterGroup(group) ? [into as number, group.rules.length] : into === 'new' ? [rules.length, 0] : [rules.length];
              if (group && FotionMark.isFilterGroup(group)) setRuleAt([into as number], { ...group, rules: [...group.rules, rule] });
              // Beside the others a group is useful when it is joined the other way.
              else setFilters([...rules, into === 'new' ? { join: join() === 'or' ? 'and' : 'or', rules: [rule] } : rule]);
              requestAnimationFrame(() => { const chip = chipAt(place[0]); if (chip) filterMenu(chip, database, place); });
            });
            box.append(button);
          }
          if (into === undefined) {
            const group = el('button', 'kit-menu-item', 'Groupe de conditions…'); group.type = 'button';
            group.addEventListener('click', () => addFilterMenu(anchor, database, 'new')); box.append(el('div', 'popover-divider'), group);
          }
        });
      }

      /** One filter rule: operator, value, deletion. Changes apply as they are made. */
      function filterMenu(anchor: HTMLElement, database: Page, place: Place) {
        openPopover(anchor, 'filter-rule-menu', box => {
          const rule = ruleAt(place);
          if (!rule || FotionMark.isFilterGroup(rule)) return;
          const property = propertyOf(database, rule.property);
          if (!property) return;
          const change = (patch: Partial<FotionMark.FilterRule>) => { const next = { ...(ruleAt(place) as FotionMark.FilterRule), ...patch }; if (patch.op?.startsWith('is ')) delete next.value; setRuleAt(place, next); };
          const head = el('div', 'database-rule');
          const ops = FotionMark.operatorsFor(property.id === 'title' ? 'title' : property.type);
          head.append(el('span', 'database-rule-name', property.name));
          const dated = property.type === 'date' || property.type === 'created' || property.type === 'edited';
          if (ops.length > 1) head.append(select('Condition du filtre', ops.map(op => [op, (dated && dateLabels[op]) || operatorLabels[op]] as const), rule.op, op => { change({ op: op as FotionMark.Operator }); value.hidden = op.startsWith('is '); }));
          box.append(head);
          // Notion's « Et » / « Ou » between rules, once there are two.
          if (place.length === 1 && filters().length > 1) box.append(joinSelect('Lien entre les filtres', join(), how => setFilters(filters(), how)));
          if (place.length === 2) { const back = el('button', 'kit-menu-item', '‹ Tout le groupe'); back.type = 'button'; back.addEventListener('click', () => groupMenu(chipAt(place[0]) ?? anchor, database, place[0])); box.prepend(back); }
          let value: HTMLElement;
          if (property.type === 'checkbox') value = select('Valeur du filtre', [['true', 'Coché'], ['false', 'Non coché']], rule.value ?? 'true', v => change({ value: v }));
          // A relation is filtered by one of the pages of its database, chosen by title, stored by id.
          else if (property.type === 'relation') value = select('Valeur du filtre', [['', 'Choisir une page'], ...host.pages().filter(p => p.parent === property.target && !p.trashed && !p.template).map(p => [p.id, p.title || 'Sans titre'] as const)], rule.value ?? '', v => change({ value: v }));
          else if (property.type === 'select' || property.type === 'status' || property.type === 'multi-select') value = select('Valeur du filtre', [['', 'Choisir une option'], ...property.options.map(o => [o.name, o.name] as const)], rule.value ?? '', v => change({ value: v }));
          else {
            const input = el('input', 'database-menu-input'); input.setAttribute('aria-label', 'Valeur du filtre'); input.placeholder = 'Saisir une valeur…';
            if (dated) input.type = 'date';
            if (property.type === 'number') input.inputMode = 'decimal';
            const relative = (FotionMark.relativeDates as readonly string[]).includes(rule.value ?? '');
            input.value = relative ? '' : rule.value ?? '';
            input.addEventListener('input', () => change({ value: input.value }));
            input.addEventListener('keydown', event => { if (event.key === 'Enter') closePopover(); });
            value = input;
            // Notion's relative dates (kept as words, so the filter follows the calendar), or an exact date.
            if (dated) {
              const wrap = el('div', 'database-filter-date');
              input.hidden = relative;
              wrap.append(select('Date du filtre', relativeDateLabels, relative ? rule.value! : 'exact', choice => {
                input.hidden = choice !== 'exact';
                if (choice === 'exact') { input.focus(); change({ value: input.value }); } else change({ value: choice });
              }), input);
              value = wrap;
            }
          }
          value.hidden = rule.op.startsWith('is ');
          box.append(value, el('div', 'popover-divider'));
          const remove = el('button', 'kit-menu-item database-menu-danger', 'Supprimer le filtre'); remove.type = 'button';
          remove.addEventListener('click', () => { setRuleAt(place, undefined); closePopover(); });
          box.append(remove);
        });
      }

      /** Toolbar right of the tabs (Filtrer, Trier, Rechercher) and, under it, the sort and filter chips. */
      function toolbar(database: Page, tabs: HTMLElement, body: () => void) {
        const tools = el('div', 'database-tools');
        const button = (label: string, text: string, active: boolean, onClick: (anchor: HTMLElement) => void) => {
          const b = el('button', `database-tool${active ? ' active' : ''}`, text); b.type = 'button'; b.setAttribute('aria-label', label);
          b.addEventListener('click', () => onClick(b)); tools.append(b); return b;
        };
        button('Filtrer', 'Filtrer', filters().length > 0, anchor => addFilterMenu(anchor, database));
        button('Modèles', 'Modèles ⌄', false, anchor => templatesMenu(anchor, database));
        button('Trier', 'Trier', sorts().length > 0, anchor => sortMenu(anchor, database));
        const field = el('input', 'database-search'); field.placeholder = 'Rechercher…'; field.setAttribute('aria-label', 'Rechercher dans la base');
        field.value = search ?? ''; field.hidden = search === undefined;
        field.addEventListener('input', () => { search = field.value; body(); });
        field.addEventListener('keydown', event => { if (event.key === 'Escape') { search = undefined; field.hidden = true; body(); } });
        field.addEventListener('blur', () => { if (!field.value) { search = undefined; field.hidden = true; } });
        button('Rechercher', '⌕', !!search, () => { search ??= ''; field.hidden = false; field.focus(); });
        tools.append(field); tabs.append(tools);
        const rules = filters(), order = sorts();
        if (!rules.length && !order.length) return undefined;
        const chips = el('div', 'database-chips');
        if (order.length) {
          const chip = el('button', 'database-chip database-sort-chip'); chip.type = 'button';
          const first = propertyOf(database, order[0].property);
          chip.textContent = order.length > 1 ? `${order.length} tris` : `${order[0].direction === 'desc' ? '↓' : '↑'} ${first?.name ?? order[0].property}`;
          chip.addEventListener('click', () => sortMenu(chip, database)); chips.append(chip);
        }
        rules.forEach((rule, index) => {
          if (index && join() === 'or') chips.append(el('span', 'database-chip-join', 'ou'));
          const group = FotionMark.isFilterGroup(rule), ready = group || !!rule.value || rule.op.startsWith('is ');
          const chip = el('button', `database-chip database-filter-chip${ready ? ' active' : ''}`); chip.type = 'button';
          chip.textContent = group ? rule.rules.map(inner => FotionMark.isFilterGroup(inner) ? '(…)' : ruleText(database, inner)).join(rule.join === 'or' ? ' ou ' : ' et ') : ruleText(database, rule);
          chip.addEventListener('click', () => group ? groupMenu(chip, database, index) : filterMenu(chip, database, [index])); chips.append(chip);
        });
        const add = el('button', 'database-chip database-chip-add', '+ Filtre'); add.type = 'button';
        add.addEventListener('click', () => addFilterMenu(add, database)); chips.append(add);
        return chips;
      }
      /** A new row created under a filter gets the values it asks for, so it stays visible (Notion does the same). */
      // Under « Ou » no single value is required, so none is filled in.
      const filterValues = (database: Page) => join() === 'or' ? {} : Object.fromEntries(filters().flatMap(rule => {
        if (FotionMark.isFilterGroup(rule)) return [];
        const property = propertyOf(database, rule.property);
        if (!property || property.id === 'title' || property.type === 'created' || property.type === 'edited' || property.type === 'unique-id' || FotionMark.isComputed(property) || !rule.value) return [];
        if (rule.op === '=' && property.type !== 'date') return [[property.id, FotionMark.writeCell(property, property.type === 'checkbox' ? rule.value === 'true' : rule.value)]];
        if (rule.op === 'contains' && property.type === 'multi-select') return [[property.id, [rule.value]]];
        return [];
      }).filter(([, value]) => value !== undefined));
      const groupBy = (database: Page) => { const properties = schemaOf(database).filter(groupable); return properties.find(p => p.id === settings().groupBy) ?? properties[0]; };
      /** Where grouping is a choice: only by the property asked for. A board's sections are its sub-groups. */
      const sectionsBy = (database: Page) => {
        const layout = settings().layout as string, id = layout === 'board' ? settings().subGroupBy : ['table', 'list', 'gallery', 'timeline'].includes(layout) ? settings().groupBy : undefined;
        return schemaOf(database).find(p => p.id === id && FotionMark.canGroup(p) && !(layout === 'board' && groupBy(database)?.id === p.id));
      };
      const groupDate = () => settings().groupDate as FotionMark.GroupDate;
      const groupOf = (group: Property, row: Page) => FotionMark.groupKey(group, FotionMark.isComputed(group) ? compute(row, group) : FotionMark.rowCell(row, group), groupDate());
      const groupName = (group: Property, name: string) => {
        if (!name || !/^\d{4}(-\d{2}){0,2}$/.test(name) || !['date', 'created', 'edited', 'formula', 'rollup'].includes(group.type)) return FotionMark.groupLabel(group, name);
        return name.length === 4 ? name : name.length === 7 ? monthNames(name) : groupDate() === 'week' ? `Semaine du ${formatDay(name)}` : formatDay(name);
      };
      /** What a page created in the group holds. */
      const groupValues = ({ group, name }: Section) => { const value = FotionMark.groupValue(group, name, groupDate(), localToday()); return value === undefined ? {} : { [group.id]: value }; };
      /** Gives a row the value of the group it is dropped in, when it has one to take. */
      const joinGroup = (database: Page, id: string, { group, name }: Pick<Section, 'group' | 'name'>) => {
        const row = host.pages().find(p => p.id === id);
        if (row?.parent === database.id && FotionMark.canJoin(group) && groupOf(group, row) !== name) store(host, database, row, group, group.type === 'checkbox' ? name === 'true' : group.type === 'number' ? name ? Number(name) : null : FotionMark.writeCell(group, name));
      };
      /** Draws the rows, each group under its header; without groups, the rows alone. */
      const inGroups = <T extends Page | { row: Page }>(items: T[], header: (section: Section) => void, draw: (item: T) => void) => {
        if (!sections) { items.forEach(draw); return; }
        for (const section of sections) { header(section); const own = new Set(section.rows.map(row => row.id)); items.filter(item => own.has('row' in item ? item.row.id : item.id)).forEach(draw); }
      };
      /** A group's name (click: open or close), its count and « + »; a row dropped on it joins the group. */
      function groupHeader(database: Page, section: Section, values: Record<string, unknown> = {}) {
        const { group, name, rows, open } = section, label = groupName(group, name), head = el('div', 'database-group'), toggle = el('button', 'database-group-toggle'); head.dataset.group = name;
        toggle.type = 'button'; toggle.setAttribute('aria-expanded', String(open)); toggle.setAttribute('aria-label', `Groupe ${label}`);
        toggle.append(el('span', 'database-group-caret', open ? '▾' : '▸'), name && groupable(group) ? pill(group, name) : el('span', 'database-tag', label), el('span', 'database-count', String(rows.length)));
        toggle.addEventListener('click', () => {
          const key = `${group.id} ${name}`; if (open) closedGroups.add(key); else closedGroups.delete(key);
          render(); [...dom.querySelectorAll<HTMLElement>('.database-group')].find(other => other.dataset.group === name)?.querySelector<HTMLElement>('button')?.focus();
        });
        head.append(toggle);
        if (!editor.isEditable) return head;
        const add = el('button', 'database-group-add', '+'); add.type = 'button'; add.setAttribute('aria-label', `Nouvelle page dans ${label}`);
        add.addEventListener('click', () => void newRow(database, { ...values, ...groupValues(section) })); head.append(add);
        head.addEventListener('dragover', event => { if (FotionMark.canJoin(group) && event.dataTransfer?.types.includes('application/x-fotion-row')) { event.preventDefault(); head.classList.add('drop-target'); } });
        head.addEventListener('dragleave', () => head.classList.remove('drop-target'));
        head.addEventListener('drop', event => {
          head.classList.remove('drop-target'); const id = event.dataTransfer?.getData('application/x-fotion-row');
          if (!id) return;
          event.preventDefault(); event.stopPropagation(); joinGroup(database, id, section);
        });
        return head;
      }
      const dateProperty = (database: Page) => { const properties = schemaOf(database).filter(p => p.type === 'date'); return properties.find(p => p.id === settings().dateProperty) ?? properties[0]; };
      /** A new row takes the next number of each unique ID property; the counter moves on in the schema. */
      const withIds = (stale: Page, values: Record<string, unknown>) => {
        // The page as saved now: two quick creations must not reuse one counter.
        const database = host.pages().find(page => page.id === stale.id) ?? stale;
        if (!schemaOf(database).some(p => p.type === 'unique-id')) return values;
        const assigned = FotionMark.assignUniqueIds(database.database, [{ id: '', values }]);
        host.update(database.id, { database: assigned.database });
        return assigned.values.get('') ?? values;
      };
      /** Puts a row in the database's manual order, before another one or at the end (`database.order` in the schema). */
      const place = (stale: Page, id: string, before?: string) => {
        const database = host.pages().find(page => page.id === stale.id) ?? stale;
        const existing = host.pages().filter(page => page.parent === database.id && !page.trashed && !page.template).map(page => page.id);
        host.update(database.id, { database: FotionMark.moveRow(database.database, existing, id, before) });
      };
      /** Rows dropped on a row go before it, in the manual order (only when the view has no sort). */
      const reorderable = (target: HTMLElement, database: Page, row: Page) => {
        target.addEventListener('dragover', event => { if (!sorts().length && event.dataTransfer?.types.includes('application/x-fotion-row')) { event.preventDefault(); target.classList.add('drop-before'); } });
        target.addEventListener('dragleave', () => target.classList.remove('drop-before'));
        target.addEventListener('drop', event => {
          target.classList.remove('drop-before');
          const id = event.dataTransfer?.getData('application/x-fotion-row');
          if (!id || id === row.id || sorts().length) return;
          event.preventDefault(); event.stopPropagation();
          // Dropped in another group, a row takes its value.
          const group = sections?.[0]?.group; if (group) joinGroup(database, id, { group, name: groupOf(group, row) });
          place(database, id, row.id);
        });
      };
      const newRow = async (database: Page, values?: Record<string, unknown>) => {
        // The view's default template, when it still exists, makes the page (its values under the column's or the filter's).
        const preset = host.pages().find(p => p.id === settings().template && p.parent === database.id && p.template && !p.trashed);
        if (preset) return fromTemplate(database, preset, values);
        const merged = withIds(database, { ...filterValues(database), ...values });
        const created = await host.createRow(database.id, Object.keys(merged).length ? merged : undefined);
        if (created) place(database, created.id);
        if (created) requestAnimationFrame(() => dom.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(created.id)}"] .database-title-input`)?.focus());
      };
      const newSubItem = async (database: Page, parent: Page) => {
        const link = FotionMark.projectLink(database.database, database.id, 'subItems'); if (!link) return;
        folded.delete(parent.id);
        await newRow(database, { [link.id]: [parent.id] });
        mirror(host, database.id, link.id);
      };
      /** ▾ folds and unfolds a row's sub-items; the space stays on rows without any, so titles line up. */
      const foldButton = (row: Page) => {
        const at = nesting.get(row.id), open = !folded.has(row.id);
        const button = el('button', 'database-fold', at?.children ? open ? '▾' : '▸' : ''); button.type = 'button';
        if (!at?.children) { button.disabled = true; button.setAttribute('aria-hidden', 'true'); return button; }
        button.setAttribute('aria-expanded', String(open)); button.setAttribute('aria-label', `Sous-éléments de ${row.title || 'Sans titre'}`);
        button.addEventListener('click', () => {
          if (open) folded.add(row.id); else folded.delete(row.id);
          render(); dom.querySelector<HTMLElement>(`[data-row="${CSS.escape(row.id)}"] .database-fold`)?.focus();
        });
        return button;
      };
      const titleInput = (row: Page) => {
        const title = (settings().wrap === true ? el('textarea', 'database-input database-title-input database-wrap') : el('input', 'database-input database-title-input')) as HTMLInputElement; title.value = row.title; title.placeholder = 'Sans titre'; title.setAttribute('aria-label', 'Nom de la ligne');
        title.addEventListener('change', () => host.update(row.id, { title: title.value }));
        title.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); title.blur(); } });
        return title;
      };

      /** Notion's templates (« Nouveau ⌄ »): each one makes a new page from it; « Modifier » opens it; « + Nouveau modèle ». */
      function templatesMenu(anchor: HTMLElement, database: Page) {
        openPopover(anchor, 'templates-menu', box => {
          box.append(el('div', 'popover-heading', `Modèles de ${database.title || 'Sans titre'}`));
          for (const template of host.pages().filter(p => p.parent === database.id && p.template && !p.trashed)) {
            const line = el('div', 'database-rule');
            const use = el('button', 'kit-menu-item', `${template.icon || '📄'} ${template.title || 'Sans titre'}`); use.type = 'button'; use.setAttribute('aria-label', `Nouvelle page depuis ${template.title || 'Sans titre'}`);
            use.addEventListener('click', () => { closePopover(); void fromTemplate(database, template); });
            const edit = el('button', 'database-rule-remove', '✎'); edit.type = 'button'; edit.setAttribute('aria-label', `Modifier le modèle ${template.title || 'Sans titre'}`);
            edit.addEventListener('click', () => { closePopover(); host.open(template.id); });
            const isDefault = settings().template === template.id;
            const preset = el('button', `database-rule-remove${isDefault ? ' active' : ''}`, isDefault ? '★' : '☆'); preset.type = 'button';
            preset.setAttribute('aria-label', `${isDefault ? 'Retirer' : 'Définir'} comme modèle par défaut : ${template.title || 'Sans titre'}`); preset.setAttribute('aria-pressed', String(isDefault));
            preset.addEventListener('click', () => { closePopover(); setAttributes({ template: isDefault ? undefined : template.id }); });
            // FN-249: a template is copied (« (copie) », its own page) or sent to the trash (recoverable).
            const name = template.title || 'Sans titre';
            const copy = el('button', 'database-rule-remove', '⧉'); copy.type = 'button'; copy.setAttribute('aria-label', `Dupliquer le modèle ${name}`);
            copy.addEventListener('click', () => { closePopover(); void host.createRow(database.id, template.values && Object.keys(template.values).length ? { ...template.values } : undefined, { template: true, title: `${name} (copie)`, icon: template.icon, cover: template.cover, content: template.content }); });
            const remove = el('button', 'database-rule-remove', '×'); remove.type = 'button'; remove.setAttribute('aria-label', `Supprimer le modèle ${name}`);
            remove.addEventListener('click', () => { closePopover(); if (isDefault) setAttributes({ template: undefined }); host.update(template.id, { trashed: true }); });
            line.append(use, preset, edit, copy, remove); box.append(line);
          }
          const add = el('button', 'kit-menu-item', '+ Nouveau modèle'); add.type = 'button';
          add.addEventListener('click', () => { closePopover(); void host.createRow(database.id, undefined, { template: true }).then(page => { if (page) host.open(page.id); }); });
          box.append(el('div', 'popover-divider'), add);
        });
      }
      /** A page from a template: its title, icon, content and values (filters and new IDs on top, never its IDs). */
      async function fromTemplate(database: Page, template: Page, extra?: Record<string, unknown>) {
        const kept = Object.fromEntries(Object.entries(template.values ?? {}).filter(([key]) => schemaOf(database).find(p => p.id === key)?.type !== 'unique-id'));
        const values = withIds(database, { ...kept, ...filterValues(database), ...extra });
        const created = await host.createRow(database.id, Object.keys(values).length ? values : undefined, { title: template.title, icon: template.icon, cover: template.cover, content: template.content });
        if (created) { place(database, created.id); host.open(created.id); }
      }

      /** A copy of a row: « (copie) » after its title, its icon, content and values, but its own unique IDs. */
      const duplicate = async (database: Page, row: Page) => {
        const values = withIds(database, Object.fromEntries(Object.entries(row.values ?? {}).filter(([key]) => schemaOf(database).find(p => p.id === key)?.type !== 'unique-id')));
        const copy = await host.createRow(database.id, Object.keys(values).length ? values : undefined, { title: row.title ? `${row.title} (copie)` : '', icon: row.icon, cover: row.cover, content: row.content });
        if (copy) place(database, copy.id);
        return copy;
      };
      /** Rows ticked in the table for a bulk action; not saved, emptied of rows that left the view. */
      const selected = new Set<string>();
      const tick = (id: string, label: string, on: boolean, change: (on: boolean) => void) => {
        const box = el('input', 'database-select'); box.type = 'checkbox'; box.checked = on; box.setAttribute('aria-label', label);
        box.addEventListener('change', () => { change(box.checked); render(); }); return box;
      };
      /** Notion's « Modifier la propriété » on a selection: the property, then one value written in every ticked row. */
      function bulkEdit(anchor: HTMLElement, database: Page, rows: Page[]) {
        const editable = schemaOf(database).filter(p => !['created', 'edited', 'unique-id', 'rollup', 'formula', 'relation', 'files', 'button'].includes(p.type));
        openPopover(anchor, 'bulk-menu', function draw(box, chosen?: Property) {
          box.replaceChildren();
          const apply = (input: string | boolean | string[]) => {
            if (!chosen) return;
            for (const row of rows) { const fresh = host.pages().find(p => p.id === row.id); if (fresh) store(host, database, fresh, chosen, FotionMark.writeCell(chosen, input)); }
            closePopover();
          };
          const option = (label: string, run: () => void) => { const b = el('button', 'kit-menu-item', label); b.type = 'button'; b.addEventListener('click', run); box.append(b); };
          if (!chosen) {
            box.append(el('div', 'popover-heading', `Modifier ${rows.length} ligne${rows.length > 1 ? 's' : ''}`));
            for (const property of editable) { const b = el('button', 'kit-menu-item'); b.type = 'button'; b.append(propertyLabel(property)); b.setAttribute('aria-label', property.name); b.addEventListener('click', () => draw(box, property)); box.append(b); }
            return;
          }
          box.append(el('div', 'popover-heading', chosen.name));
          if (chosen.type === 'checkbox') { option('Coché', () => apply(true)); option('Non coché', () => apply(false)); return; }
          if (chosen.type === 'select' || chosen.type === 'status' || chosen.type === 'multi-select') { chosen.options.forEach(o => option(o.name, () => apply(chosen.type === 'multi-select' ? [o.name] : o.name))); option('Vider', () => apply('')); return; }
          const field = el('input', 'database-menu-input'); field.setAttribute('aria-label', `Nouvelle valeur de ${chosen.name}`); field.placeholder = chosen.type === 'date' ? 'AAAA-MM-JJ' : 'Valeur pour toutes les lignes…';
          field.addEventListener('keydown', event => { if (event.key === 'Enter') { if (field.value.trim() && FotionMark.writeCell(chosen, field.value) === undefined) field.setAttribute('aria-invalid', 'true'); else apply(field.value); } });
          box.append(field); requestAnimationFrame(() => field.focus());
        });
      }
      /** Notion's selection bar: how many, then the actions on all of them. */
      function selectionBar(database: Page, rows: Page[]) {
        const bar = el('div', 'database-selection'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Lignes sélectionnées');
        const picked = () => rows.filter(row => selected.has(row.id));
        const action = (text: string, run: (button: HTMLElement) => void, className = '') => { const b = el('button', `database-tool ${className}`, text); b.type = 'button'; b.addEventListener('click', () => run(b)); bar.append(b); };
        bar.append(el('span', 'database-selection-count', `${selected.size} sélectionnée${selected.size > 1 ? 's' : ''}`));
        action('Modifier', button => bulkEdit(button, database, picked()));
        action('Dupliquer', () => { const rows = picked(); selected.clear(); void Promise.all(rows.map(row => duplicate(database, row))); });
        action('Supprimer', () => { for (const row of picked()) host.update(row.id, { trashed: true }); selected.clear(); render(); }, 'database-menu-danger');
        action('Désélectionner', () => { selected.clear(); render(); });
        return bar;
      }

      /** Notion's row menu: open, duplicate (title, icon, values and content), delete (to the trash, restorable). */
      function rowMenu(anchor: HTMLElement, database: Page, row: Page) {
        openPopover(anchor, 'row-menu', box => {
          const item = (label: string, action: () => void, className = '') => { const b = el('button', `kit-menu-item ${className}`, label); b.type = 'button'; b.addEventListener('click', () => { closePopover(); action(); }); box.append(b); };
          item('Ouvrir', () => host.open(row.id));
          item('Dupliquer', () => void duplicate(database, row));
          if (FotionMark.projectLink(database.database, database.id, 'subItems') && !row.template) item('Ajouter un sous-élément', () => void newSubItem(database, row));
          // FN-246: a template applied to a page still empty fills it — content, then icon, cover and values it lacks.
          const templates = host.pages().filter(page => page.parent === database.id && page.template && !page.trashed);
          if (!row.template && !row.content.trim()) for (const template of templates) item(`Appliquer le modèle « ${template.title || 'Sans titre'} »`, () => {
            const values = { ...Object.fromEntries(Object.entries(template.values ?? {}).filter(([key]) => schemaOf(database).find(p => p.id === key)?.type !== 'unique-id')), ...(row.values ?? {}) };
            host.update(row.id, { content: template.content, ...(row.icon ? {} : { icon: template.icon }), ...(row.cover ? {} : { cover: template.cover }), ...(Object.keys(values).length ? { values } : {}) });
          });
          box.append(el('div', 'popover-divider'));
          item('Supprimer', () => host.update(row.id, { trashed: true }), 'database-menu-danger');
        });
      }

      /** Right-click on a card, list item or calendar entry opens the row menu, as in Notion. */
      const withRowMenu = (target: HTMLElement, database: Page, row: Page) => target.addEventListener('contextmenu', event => {
        if (!editor.isEditable) return;
        event.preventDefault(); rowMenu(target, database, row);
      });

      /** Resized columns of this view, `title:320,prix:120`; others keep their default width. */
      const widths = () => Object.fromEntries(((settings().columnWidths as string | undefined) ?? '').split(',').map(part => part.trim().split(':'))
        .filter(([id, px]) => id && Number(px) > 0).map(([id, px]) => [id, Math.round(Number(px))]));
      /** Notion's column edge: drag to resize; the width is saved when the pointer is released. */
      const resizable = (th: HTMLElement, id: string) => {
        const width = widths()[id]; if (width) th.style.width = `${width}px`;
        if (!editor.isEditable) return;
        const handle = el('span', 'database-resize'); handle.setAttribute('aria-hidden', 'true');
        handle.addEventListener('pointerdown', event => {
          // The header is also dragged to reorder columns; not while its edge is being resized.
          event.preventDefault(); event.stopPropagation(); handle.setPointerCapture(event.pointerId);
          const draggable = th.draggable; th.draggable = false;
          const start = event.clientX, from = th.getBoundingClientRect().width;
          const move = (e: PointerEvent) => { th.style.width = `${Math.max(80, Math.round(from + e.clientX - start))}px`; };
          const up = () => {
            handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); th.draggable = draggable;
            setAttributes({ columnWidths: Object.entries({ ...widths(), [id]: parseInt(th.style.width) }).map(([key, px]) => `${key}:${px}`).join(',') });
          };
          handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up);
        });
        th.append(handle);
      };

      /** Lines of tab-separated cells written row by row from `rows[0]`, column by column from `columns[0]` (undefined: the name). */
      async function pasteCells(database: Page, rows: Page[], columns: (Property | undefined)[], text: string) {
        const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t'));
        // Options a select column does not have yet are created first, in one schema change (Notion).
        let schema = database.database;
        columns = columns.map((property, at) => {
          if (property?.type !== 'select' && property?.type !== 'multi-select') return property;
          const options = [...property.options];
          for (const line of lines) for (const name of (line[at] ?? '').split(property.type === 'multi-select' ? ',' : /$^/).map(part => part.trim()).filter(Boolean)) {
            if (!options.some(option => option.name.toLocaleLowerCase() === name.toLocaleLowerCase())) options.push({ name, color: FotionMark.nextOptionColor(options) });
          }
          if (options.length === property.options.length) return property;
          schema = FotionMark.updateProperty(schema, property.id, { options });
          return { ...property, options };
        });
        if (schema !== database.database) { host.update(database.id, { database: schema }); database = { ...database, database: schema }; }
        for (const [index, cells] of lines.entries()) {
          const row = rows[index];
          const values: Record<string, unknown> = { ...(row?.values ?? {}) }; let title: string | undefined;
          cells.forEach((text, at) => {
            if (at >= columns.length) return;
            const property = columns[at];
            if (!property) { title = text.trim(); return; }
            const value = FotionMark.cellFromText(property, text);
            if (value === null) return;
            if (value === undefined) delete values[property.id]; else values[property.id] = value;
          });
          // Lines past the last row make new rows at the end of the database, in order (Notion).
          if (!row) {
            const fresh = host.pages().find(page => page.id === database.id) ?? database;
            const made = await host.createRow(database.id, withIds(fresh, values), title ? { title } : undefined);
            if (made) place(fresh, made.id);
            continue;
          }
          // One update per row: its cells change together.
          const patch = { ...(title !== undefined && title !== row.title ? { title } : {}), ...(JSON.stringify(values) !== JSON.stringify(row.values ?? {}) ? { values } : {}) };
          if (Object.keys(patch).length) host.update(row.id, patch);
        }
      }
      /** `all` is every row the view keeps (filters, search), for the footer; `rows` the ones loaded. */
      function table(database: Page, properties: Property[], rows: Page[], all = rows) {
        const scroll = el('div', 'database-scroll'), table = el('table', 'database-table'), head = el('tr');
        for (const id of selected) if (!rows.some(row => row.id === id)) selected.delete(id);
        const nameHead = el('th', 'database-head');
        if (editor.isEditable && rows.length) nameHead.append(tick('', 'Tout sélectionner', rows.every(row => selected.has(row.id)), on => rows.forEach(row => on ? selected.add(row.id) : selected.delete(row.id))));
        nameHead.append(el('span', 'database-type-icon', 'Aa'), 'Nom'); resizable(nameHead, 'title'); head.append(nameHead);
        for (const property of properties) {
          const th = el('th', 'database-head'), button = el('button'); button.type = 'button';
          button.append(el('span', 'database-type-icon', typeIcons[property.type]), property.name);
          button.addEventListener('click', () => propertyMenu(button, host, database.id, property.id, () => toggleProperty(database, property.id)));
          th.draggable = editor.isEditable; th.dataset.property = property.id;
          th.addEventListener('dragstart', event => { event.dataTransfer?.setData('application/x-fotion-property', property.id); th.classList.add('dragging'); });
          th.addEventListener('dragend', () => th.classList.remove('dragging'));
          th.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('application/x-fotion-property')) { event.preventDefault(); th.classList.add('drop-target'); } });
          th.addEventListener('dragleave', () => th.classList.remove('drop-target'));
          th.addEventListener('drop', event => { event.preventDefault(); th.classList.remove('drop-target'); const id = event.dataTransfer?.getData('application/x-fotion-property'); if (id) moveProperty(database, id, property.id); });
          th.append(button); resizable(th, property.id); head.append(th);
        }
        const add = el('th', 'database-head database-add'), plus = el('button', '', '+'); plus.type = 'button'; plus.setAttribute('aria-label', 'Ajouter une propriété');
        plus.addEventListener('click', () => addPropertyMenu(plus, host, database.id, id => { const ids = shownIds(); if (ids) setAttributes({ properties: [...ids, id].join(',') }); })); add.append(plus); head.append(add);
        const thead = el('thead'), body = el('tbody'); thead.append(head);
        inGroups(rows, section => { const tr = el('tr', 'database-group-row'), cell = el('td'); cell.colSpan = properties.length + 2; cell.append(groupHeader(database, section)); tr.append(cell); body.append(tr); }, row => {
          const tr = el('tr'); tr.dataset.row = row.id;
          const titleCell = el('td', 'database-cell database-cell-title');
          const open = el('button', 'database-open', 'Ouvrir'); open.type = 'button'; open.addEventListener('click', () => host.open(row.id));
          const more = el('button', 'database-open database-row-menu', '⋯'); more.type = 'button'; more.setAttribute('aria-label', `Actions de ${row.title || 'Sans titre'}`);
          more.addEventListener('click', () => rowMenu(more, database, row));
          const actions = el('span', 'database-row-actions'); actions.append(open, more);
          // ⋮⋮ drags the row; the row itself is draggable only from it, so its fields keep their text selection.
          if (editor.isEditable && !sorts().length) {
            const grip = el('span', 'database-open database-row-grip', '⋮⋮'); grip.setAttribute('aria-hidden', 'true');
            grip.addEventListener('pointerdown', () => { tr.draggable = true; });
            tr.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-row', row.id));
            tr.addEventListener('dragend', () => { tr.draggable = false; });
            actions.prepend(grip); reorderable(tr, database, row);
          }
          if (editor.isEditable) titleCell.append(tick(row.id, `Sélectionner ${row.title || 'Sans titre'}`, selected.has(row.id), on => on ? selected.add(row.id) : selected.delete(row.id)));
          tr.classList.toggle('selected', selected.has(row.id));
          if (nesting.size) { titleCell.classList.add('database-nested'); titleCell.style.setProperty('--depth', String(nesting.get(row.id)?.depth ?? 0)); titleCell.append(foldButton(row)); }
          titleCell.append(titleInput(row), actions); tr.append(titleCell);
          for (const property of properties) { const td = el('td', `database-cell database-cell-${property.type}`); td.append(valueEditor(host, database, row, property, { wrap: settings().wrap === true })); tr.append(td); }
          tr.append(el('td', 'database-cell')); body.append(tr);
        });
        const foot = el('tfoot'), sums = el('tr');
        sums.append(calcCell(titleProperty, all), ...properties.map(property => calcCell(property, all)), el('td', 'database-calc'));
        foot.append(sums);
        table.append(thead, body, foot);
        // FN-175: cells copied from a spreadsheet (tabs, lines) fill this table from the cell they are pasted in;
        // selected rows are copied the same way. A single value pastes as usual into its field.
        if (editor.isEditable) body.addEventListener('paste', event => {
          const text = event.clipboardData?.getData('text/plain') ?? '', cell = (event.target as HTMLElement).closest?.('td'), tr = cell?.closest('tr');
          if (!cell || !tr || !/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
          const start = rows.findIndex(row => row.id === tr.dataset.row), column = [...tr.children].indexOf(cell);
          if (start < 0 || column < 0) return;
          event.preventDefault();
          void pasteCells(database, rows.slice(start), [undefined, ...properties].slice(column), text);
        });
        body.addEventListener('copy', event => {
          const field = event.target as HTMLInputElement | null;
          if (!selected.size || (field && 'selectionStart' in field && field.selectionStart !== field.selectionEnd)) return;
          const lines = rows.filter(row => selected.has(row.id)).map(row => [row.title, ...properties.map(property => property.type === 'formula' ? formulaText(host, row, property) : FotionMark.cellText(property, row, id => host.pages().find(page => page.id === id)?.title || id))].join('\t'));
          event.clipboardData?.setData('text/plain', lines.join('\n'));
          event.preventDefault();
        });
        if (selected.size) scroll.append(selectionBar(database, rows));
        scroll.append(table);
        const button = el('button', 'database-new-row', '+ Nouvelle page'); button.type = 'button';
        button.addEventListener('click', () => void newRow(database));
        scroll.append(button);
        return scroll;
      }

      /** Notion's board: one column per option (« Sans … » first), cards dragged between columns change the value. */
      function board(database: Page, properties: Property[], rows: Page[], lane?: Section): HTMLElement {
        if (!lane && sections) {
          const lanes = el('div', 'database-lanes');
          for (const section of sections) { lanes.append(groupHeader(database, section)); if (section.open) lanes.append(board(database, properties, section.rows, section)); }
          return lanes;
        }
        const group = groupBy(database);
        const wrap = el('div', 'database-board');
        if (!group) { wrap.append(el('div', 'database-missing', 'Ajoutez une propriété Sélection ou Statut pour regrouper les cartes.')); return wrap; }
        const valueOf = (row: Page) => { const value = FotionMark.readCell(group, row.values?.[group.id]); return typeof value === 'string' ? value : ''; };
        const names = group.options.map(option => option.name);
        const columns = [...(rows.some(row => !names.includes(valueOf(row))) ? [''] : []), ...names];
        // Option names may hold commas: each one is URI-encoded in `hiddenGroups`.
        const hidden = ((settings().hiddenGroups as string | undefined) ?? '').split(',').filter((part, i, all) => part || all.length > 1).map(decodeURIComponent);
        const setHidden = (list: string[]) => setAttributes({ hiddenGroups: list.length ? list.map(encodeURIComponent).join(',') || ',' : undefined });
        const label = (name: string) => name || `Sans ${group.name.toLocaleLowerCase()}`;
        const hiddenShown: [string, number][] = [];
        for (const name of columns) {
          const cards = rows.filter(row => name ? valueOf(row) === name : !names.includes(valueOf(row)));
          if (!cards.length && settings().hideEmpty === true) continue;
          if (hidden.includes(name)) { hiddenShown.push([name, cards.length]); continue; }
          const column = el('div', 'database-column'); column.dataset.group = name;
          const header = el('div', 'database-column-header');
          header.append(name ? pill(group, name) : el('span', 'database-tag', label(name)), el('span', 'database-count', String(cards.length)));
          // A column header dragged onto another moves its option there: the group order is the option order.
          if (editor.isEditable && name) {
            header.draggable = true;
            header.addEventListener('dragstart', event => { event.stopPropagation(); event.dataTransfer?.setData('application/x-fotion-group', name); });
          }
          header.addEventListener('dragover', event => { if (name && event.dataTransfer?.types.includes('application/x-fotion-group')) { event.preventDefault(); header.classList.add('drop-before'); } });
          header.addEventListener('dragleave', () => header.classList.remove('drop-before'));
          header.addEventListener('drop', event => {
            header.classList.remove('drop-before');
            const moved = event.dataTransfer?.getData('application/x-fotion-group');
            if (!moved || !name || moved === name) return;
            event.preventDefault(); event.stopPropagation();
            const options = group.options.filter(o => o.name !== moved), option = group.options.find(o => o.name === moved)!;
            options.splice(options.findIndex(o => o.name === name), 0, option);
            host.update(database.id, { database: FotionMark.updateProperty(database.database, group.id, { options }) });
          });
          if (editor.isEditable) {
            const hide = el('button', 'database-column-hide'); hide.type = 'button'; hide.setAttribute('aria-label', `Masquer le groupe ${label(name)}`);
            hide.addEventListener('click', () => setHidden([...hidden, name])); header.append(hide);
          }
          column.append(header);
          const cardOf = (row: Page) => {
            const card = el('div', 'database-card'); card.draggable = editor.isEditable; card.dataset.row = row.id; withRowMenu(card, database, row);
            const title = el('button', 'database-card-title', row.title || 'Sans titre'); title.type = 'button';
            if (row.icon && settings().icons !== false) title.prepend(el('span', 'database-card-icon', row.icon));
            title.addEventListener('click', () => host.open(row.id));
            const values = itemValues(properties.filter(p => p.id !== group.id), row);
            card.append(title); if (values.childElementCount) card.append(values);
            card.addEventListener('dragstart', event => { event.dataTransfer?.setData('application/x-fotion-row', row.id); card.classList.add('dragging'); });
            card.addEventListener('dragend', () => card.classList.remove('dragging'));
            // Dropped on a card, a card goes before it (manual order, only without a sort) and takes its column's value.
            card.addEventListener('drop', event => {
              const moved = host.pages().find(page => page.id === event.dataTransfer?.getData('application/x-fotion-row'));
              if (!moved || moved.id === row.id) return;
              event.preventDefault(); event.stopPropagation(); column.classList.remove('drop-target');
              if (valueOf(moved) !== name) store(host, database, moved, group, FotionMark.writeCell(group, name));
              if (lane) joinGroup(database, moved.id, lane);
              if (!sorts().length) place(database, moved.id, row.id);
            });
            return card;
          };
          // Each column loads `limit` cards, then « Charger plus » adds as many again below, without redrawing the board.
          const key = `${lane?.name ?? ''}\n${name}`, step = Number(settings().limit);
          let loaded = step + (extraCards.get(key) ?? 0);
          column.append(...cards.slice(0, loaded).map(cardOf));
          if (cards.length > loaded) {
            const more = el('button', 'database-load-more'), count = () => { more.textContent = `Charger plus (${cards.length - loaded} restantes)`; }; more.type = 'button'; count();
            more.addEventListener('click', () => {
              more.before(...cards.slice(loaded, loaded + step).map(cardOf)); loaded += step; extraCards.set(key, loaded - step);
              if (cards.length > loaded) count(); else more.remove();
            });
            column.append(more);
          }
          column.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('application/x-fotion-row')) { event.preventDefault(); column.classList.add('drop-target'); } });
          column.addEventListener('dragleave', () => column.classList.remove('drop-target'));
          column.addEventListener('drop', event => {
            event.preventDefault(); column.classList.remove('drop-target');
            const row = host.pages().find(page => page.id === event.dataTransfer?.getData('application/x-fotion-row'));
            if (row && valueOf(row) !== name) store(host, database, row, group, FotionMark.writeCell(group, name));
            if (row && lane) joinGroup(database, row.id, lane);
          });
          const add = el('button', 'database-column-add', '+ Nouvelle page'); add.type = 'button';
          add.addEventListener('click', () => void newRow(database, name || lane ? { ...(lane ? groupValues(lane) : {}), ...(name ? { [group.id]: name } : {}) } : undefined));
          column.append(add); wrap.append(column);
        }
        // Notion's « Groupes masqués »: each one with its count, a click shows it again.
        if (hiddenShown.length) {
          const aside = el('div', 'database-hidden-groups'); aside.append(el('div', 'popover-heading', 'Groupes masqués'));
          for (const [name, count] of hiddenShown) {
            const show = el('button', 'kit-menu-item'); show.type = 'button'; show.setAttribute('aria-label', `Afficher le groupe ${label(name)}`);
            show.append(name ? pill(group, name) : el('span', 'database-tag', label(name)), el('span', 'database-count', String(count)));
            show.addEventListener('click', () => setHidden(hidden.filter(n => n !== name)));
            aside.append(show);
          }
          wrap.append(aside);
        }
        return wrap;
      }

      /** The non-empty visible values of a row, as list items, gallery cards and calendar entries show them. */
      function itemValues(properties: Property[], row: Page) {
        const values = el('div', 'database-item-values');
        for (const property of properties) {
          if (property.type === 'button') { const database = host.pages().find(p => p.id === row.parent); if (database) values.append(valueEditor(host, database, row, property)); continue; }
          // Computed, so never stored in the row: read before empty values are skipped.
          if (property.type === 'rollup' || property.type === 'formula') { const text = (property.type === 'rollup' ? rollupText : formulaText)(host, row, property); if (text) values.append(el('span', 'database-item-value', text)); continue; }
          const value = FotionMark.rowCell(row, property);
          if (value === null || value === undefined || (Array.isArray(value) && !value.length)) continue;
          if (property.type === 'created' || property.type === 'edited') { values.append(el('span', 'database-item-value', formatDateTime(String(value)))); continue; }
          if (property.type === 'relation') { (value as string[]).forEach(id => { const page = host.pages().find(p => p.id === id && !p.trashed); if (page) values.append(el('span', 'database-item-value', `↗ ${page.title || 'Sans titre'}`)); }); continue; }
          if (property.type === 'files') { (value as string[]).forEach(source => values.append(el('span', 'database-item-value', `📎 ${FotionMark.fileLink(source).name}`))); continue; }
          if (property.type === 'unique-id') { values.append(el('span', 'database-item-value', FotionMark.formatUniqueId(property, Number(value)))); continue; }
          if (property.type === 'select' || property.type === 'multi-select' || property.type === 'status') FotionMark.optionNames(value).forEach(n => values.append(pill(property, n)));
          else values.append(el('span', 'database-item-value', property.type === 'checkbox' ? `☑ ${property.name}` : typeof value === 'number' ? FotionMark.formatNumber(value, property.format) : property.type === 'date' ? FotionMark.formatDateValue(String(value), property.dateFormat) : String(value)));
        }
        return values;
      }

      /** Notion's list and gallery: each page with its title (opens the peek) and its non-empty visible properties. */
      function pages(database: Page, properties: Property[], rows: Page[], kind: 'list' | 'gallery') {
        const wrap = el('div', `database-${kind}`);
        if (kind === 'gallery') wrap.dataset.size = settings().cardSize as string;
        inGroups(rows, section => wrap.append(groupHeader(database, section)), row => {
          const item = el('div', `database-${kind}-item`); item.dataset.row = row.id; withRowMenu(item, database, row);
          if (editor.isEditable) {
            item.draggable = true;
            item.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-row', row.id));
            reorderable(item, database, row);
          }
          const title = el('button', 'database-card-title', row.title || 'Sans titre'); title.type = 'button';
          if (settings().icons !== false) title.prepend(el('span', 'database-card-icon', row.icon || '📄'));
          title.addEventListener('click', () => host.open(row.id));
          const values = itemValues(properties, row);
          // « Aperçu de la carte »: none, the page cover, the page content; unset, the cover when there is one, else the content.
          const choice = settings().cover as string | undefined;
          const filesProperty = schemaOf(database).find(p => p.id === choice && p.type === 'files');
          if (kind === 'gallery' && filesProperty) {
            // A files property: its first image fills the preview, nothing else is shown.
            const files = FotionMark.readCell(filesProperty, row.values?.[filesProperty.id]);
            const image = Array.isArray(files) ? (files as string[]).find(FotionMark.isImageFile) : undefined;
            const preview = el('div', 'database-gallery-preview');
            if (image) { const img = el('img'); img.src = FotionMark.fileLink(image).href; img.alt = ''; img.referrerPolicy = 'no-referrer'; preview.append(img); }
            item.append(preview);
          } else if (kind === 'gallery' && choice !== 'none') {
            const cover = choice === 'page-content' ? '' : row.cover, image = cover ? coverImage(cover) : undefined;
            const preview = el('div', `database-gallery-preview${cover ? ` cover-${image ? 'image' : cover}` : ''}`);
            if (cover === 'landscape' || image) { const img = el('img'); img.src = image ?? '/landscape.svg'; img.alt = ''; img.referrerPolicy = 'no-referrer'; preview.append(img); }
            else if (!cover && choice !== 'page-cover') preview.textContent = previewText(row.content ?? '');
            item.append(preview);
          }
          if (kind === 'list' && nesting.size) { item.classList.add('database-nested'); item.style.setProperty('--depth', String(nesting.get(row.id)?.depth ?? 0)); item.append(foldButton(row)); }
          item.append(title, values); wrap.append(item);
        });
        const button = el('button', 'database-new-row', '+ Nouvelle page'); button.type = 'button';
        button.addEventListener('click', () => void newRow(database));
        wrap.append(button);
        return wrap;
      }

      /**
       * Notion's form: one question per visible property (computed ones aside), « Envoyer » makes a page of the answers.
       * Each answer is checked by its type before anything is written; an unreadable one stops the sending.
       */
      const requiredIds = () => ((settings().required as string | undefined) ?? '').split(',').map(id => id.trim()).filter(Boolean);
      /** The properties a form asks about: visible ones a person can answer (not computed, related or files). */
      const questions = (database: Page) => visible(database).filter(p => !['created', 'edited', 'unique-id', 'rollup', 'formula', 'relation', 'files', 'button'].includes(p.type));
      function form(database: Page, properties: Property[]) {
        if (settings().closed === true) return el('p', 'database-form-closed', 'Ce formulaire est fermé.');
        const wrap = el('form', 'database-form'); wrap.noValidate = true;
        const asked = [titleProperty, ...properties.filter(p => questions(database).some(q => q.id === p.id))], required = requiredIds();
        const texts = (key: 'labels' | 'help' | 'showIf') => settings()[key] as string | undefined;
        const labels = FotionMark.formTexts(texts('labels')), help = FotionMark.formTexts(texts('help')), nameOf = (property: Property) => labels[property.id] || property.name;
        const rows = new Map<string, { row: HTMLElement; error: HTMLElement; input: HTMLElement }>(), answers = new Map<string, () => string | boolean | string[]>();
        const field = (property: Property, input: HTMLElement, read: () => string | boolean | string[]) => {
          const row = el('div', 'database-form-question'), line = el('label', 'database-form-field'), name = el('span', 'database-form-label', nameOf(property)), key = `form-${crypto.randomUUID()}`;
          if (required.includes(property.id)) { name.append(el('span', 'database-form-required', ' *')); input.setAttribute('aria-required', 'true'); }
          const more = el('span', 'database-form-help', help[property.id] ?? ''), error = el('p', 'database-form-error'); more.id = `${key}-help`; error.id = `${key}-error`; error.hidden = true;
          input.setAttribute('aria-describedby', `${more.id} ${error.id}`);
          line.append(name, ...(more.textContent ? [more] : []), input); row.append(line, error);
          if (editor.isEditable) {
            // Named by its rank: the question's own name belongs to its field.
            const setup = el('button', 'database-form-setup', '⋯'); setup.type = 'button'; setup.setAttribute('aria-label', `Régler la question ${rows.size + 1}`);
            setup.addEventListener('click', () => configure(setup, property)); row.append(setup);
          }
          rows.set(property.id, { row, error, input }); answers.set(property.id, read); wrap.append(row);
        };
        // Every answer is kept in the draft as it is given, and given back when the form is drawn again.
        const keep = <T extends HTMLInputElement | HTMLSelectElement>(input: T, key: string, read: (input: T) => string | boolean | string[]) => { const save = () => { formDraft[key] = read(input); refresh(); }; input.addEventListener('input', save); input.addEventListener('change', save); return input; };
        /** What is answered, by type; an unreadable answer counts as none until it is sent. */
        const given = () => ({ title: String(answers.get('title')!()).trim(), values: Object.fromEntries(asked.slice(1).map(p => [p.id, FotionMark.writeCell(p, answers.get(p.id)!()) ?? null])) });
        const shown = () => FotionMark.askedQuestions(asked, texts('showIf'), given());
        const configure = (anchor: HTMLElement, property: Property) => void import('../lib/form-question').then(module => module.questionMenu(anchor, host, asked, property, () => attributes(), patch => setAttributes(patch)));
        // Whoever edits the form still reaches the questions a condition hides.
        const waiting = el('div', 'database-form-waiting');
        const refresh = () => {
          const ids = shown(); for (const [id, { row }] of rows) row.hidden = !ids.has(id);
          if (editor.isEditable) waiting.replaceChildren(...asked.filter(p => !ids.has(p.id)).map(property => { const open = el('button', 'kit-menu-item', `Question masquée : ${nameOf(property)}`); open.type = 'button'; open.addEventListener('click', () => configure(open, property)); return open; }));
        };
        for (const property of asked) {
          const draft = formDraft[property.id];
          if (property.type === 'checkbox') { const box = keep(el('input'), property.id, input => input.checked); box.type = 'checkbox'; box.checked = draft === true; field(property, box, () => box.checked); continue; }
          if (property.type === 'multi-select') {
            const group = el('div', 'database-form-choices'), boxes: HTMLInputElement[] = [], read = () => boxes.filter(b => b.checked).map(b => b.value);
            for (const o of property.options) { const choice = el('label'), box = keep(el('input'), property.id, read); box.type = 'checkbox'; box.value = o.name; box.checked = Array.isArray(draft) && draft.includes(o.name); choice.append(box, o.name); group.append(choice); boxes.push(box); }
            field(property, group, read); continue;
          }
          if (property.type === 'select' || property.type === 'status') {
            const choice = keep(el('select', 'database-menu-input'), property.id, input => input.value); choice.append(new Option('—', ''), ...property.options.map(o => new Option(o.name, o.name))); choice.value = typeof draft === 'string' ? draft : '';
            field(property, choice, () => choice.value); continue;
          }
          const input = keep(el('input', 'database-menu-input'), property.id, field => field.value);
          input.value = typeof draft === 'string' ? draft : '';
          input.type = ({ number: 'text', date: 'date', url: 'url', email: 'email', phone: 'tel' } as Record<string, string>)[property.type] ?? 'text';
          if (property.type === 'number') input.inputMode = 'decimal';
          field(property, input, () => input.value);
        }
        const status = el('p', 'database-form-status', formNotice); status.setAttribute('role', 'status');
        const send = el('button', 'database-tool active', 'Envoyer'); send.type = 'submit';
        wrap.append(send, status, waiting); refresh();
        wrap.addEventListener('submit', event => {
          event.preventDefault();
          const values: Record<string, unknown> = {}, ids = shown(), problems: HTMLElement[] = [];
          for (const property of asked) {
            const { error, input } = rows.get(property.id)!, answer = answers.get(property.id)!();
            const empty = answer === false || (typeof answer === 'string' ? !answer.trim() : Array.isArray(answer) && !answer.length);
            // A question not asked is neither checked nor written, whatever was typed before it was hidden.
            const stored = empty || !ids.has(property.id) ? null : FotionMark.writeCell(property, answer);
            const problem = !ids.has(property.id) ? '' : empty && required.includes(property.id) ? `Réponse requise pour « ${nameOf(property)} ».` : stored === undefined ? `Réponse invalide pour « ${nameOf(property)} ».` : '';
            error.textContent = problem; error.hidden = !problem; input.setAttribute('aria-invalid', String(!!problem));
            if (problem) { if (!problems.length) formNotice = status.textContent = problem; problems.push(input); }
            else if (stored !== null && property.id !== 'title') values[property.id] = stored;
          }
          if (problems.length) { (problems[0].matches('input, select') ? problems[0] : problems[0].querySelector<HTMLElement>('input'))?.focus(); return; }
          const filled = withIds(database, values);
          send.disabled = true;
          void host.createRow(database.id, Object.keys(filled).length ? filled : undefined, { title: ids.has('title') ? given().title : '' }).then(created => {
            if (!created) return;
            formNotice = (settings().thanks as string | undefined) || 'Réponse enregistrée.'; formDraft = {}; place(database, created.id); wrap.reset(); refresh(); status.textContent = formNotice;
          }).finally(() => { send.disabled = false; });
        });
        return wrap;
      }

      /** Notion's feed: pages one under the other, each with its title, values and the start of its content. */
      function feed(database: Page, properties: Property[], rows: Page[]) {
        const wrap = el('div', 'database-feed');
        for (const row of rows) {
          const post = el('article', 'database-feed-item'); post.dataset.row = row.id; withRowMenu(post, database, row);
          if (editor.isEditable) {
            post.draggable = true;
            post.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-row', row.id));
            reorderable(post, database, row);
          }
          const title = el('button', 'database-card-title database-feed-title', row.title || 'Sans titre'); title.type = 'button';
          if (settings().icons !== false) title.prepend(el('span', 'database-card-icon', row.icon || '📄'));
          title.addEventListener('click', () => host.open(row.id));
          const values = itemValues(properties, row), text = previewText(row.content ?? '', 12);
          post.append(title); if (values.childElementCount) post.append(values);
          if (text) post.append(el('p', 'database-feed-text', text));
          wrap.append(post);
        }
        const button = el('button', 'database-new-row', '+ Nouvelle page'); button.type = 'button';
        button.addEventListener('click', () => void newRow(database));
        wrap.append(button);
        return wrap;
      }

      /** Notion's chart: how many pages per option of the grouping property, as bars or a ring, with a text summary. */
      function chart(database: Page, rows: Page[]) {
        const group = groupBy(database), wrap = el('div', 'database-chart');
        if (!group) { wrap.append(el('div', 'database-missing', 'Ajoutez une propriété Sélection ou Statut pour faire un graphique.')); return wrap; }
        const valueOf = (row: Page) => { const value = FotionMark.readCell(group, row.values?.[group.id]); return typeof value === 'string' ? value : ''; };
        const names = group.options.map(o => o.name);
        // Y axis: the page count, or `chartValue` = `number id:sum|average|min|max` over each group's pages.
        const [axisId, axisCalc] = ((settings().chartValue as string | undefined) ?? '').split(':');
        const axis = schemaOf(database).find(p => p.id === axisId && p.type === 'number'), calc = (['sum', 'average', 'min', 'max'] as const).find(c => c === axisCalc);
        const measure = (pages: Page[]) => axis && calc ? FotionMark.calculate(pages, axis, calc) ?? 0 : pages.length;
        const pagesOf = (name: string) => rows.filter(r => name ? valueOf(r) === name : !names.includes(valueOf(r)));
        const bars = [...group.options.map(o => ({ name: o.name, color: o.color, pages: pagesOf(o.name) })), { name: '', color: 'default', pages: pagesOf('') }]
          .filter(bar => bar.name || bar.pages.length).map(bar => ({ ...bar, count: measure(bar.pages) }));
        const shownNumber = (n: number) => axis && calc ? FotionMark.formatNumber(Math.round(n * 100) / 100, axis.format) : String(n);
        const label = (name: string) => name || `Sans ${group.name.toLocaleLowerCase()}`;
        // Bars start at zero: a negative value draws an empty bar, its number still shown.
        const max = Math.max(Number.EPSILON, ...bars.map(bar => bar.count)), total = bars.reduce((sum, bar) => sum + Math.max(0, bar.count), 0);
        wrap.setAttribute('role', 'img');
        wrap.setAttribute('aria-label', `${axis && calc ? `${calcLabels[calc][0]} de ${axis.name}` : group.name} : ${bars.map(bar => `${label(bar.name)} ${shownNumber(bar.count)}`).join(', ')}`);
        const color = (name: string) => `var(--tag-${name}-text, var(--muted))`;
        if (settings().chartType === 'donut') {
          let at = 0;
          const stops = bars.map(bar => { const from = at; at += total ? Math.max(0, bar.count) / total * 100 : 0; return `${color(bar.color)} ${from}% ${at}%`; });
          const ring = el('div', 'database-chart-ring'); ring.style.background = total ? `conic-gradient(${stops.join(', ')})` : 'var(--line)';
          // The total sits beside the ring, not in it: the ring is masked to its band.
          const holder = el('div', 'database-chart-ring-box'); holder.append(ring, el('span', 'database-chart-total', shownNumber(total)));
          const legend = el('div', 'database-chart-legend');
          for (const bar of bars) { const line = el('div', 'database-chart-legend-item'); const dot = el('span', 'database-chart-dot'); dot.style.background = color(bar.color); line.append(dot, label(bar.name), el('span', 'database-count', shownNumber(bar.count))); legend.append(line); }
          wrap.classList.add('donut'); wrap.append(holder, legend); return wrap;
        }
        if (settings().chartType === 'line') {
          // One point per group, in option order, joined by a line; values and labels under the plot.
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.classList.add('database-chart-plot');
          const x = (i: number) => bars.length > 1 ? 5 + i * 90 / (bars.length - 1) : 50, y = (n: number) => Math.round((95 - Math.max(0, n) / max * 90) * 100) / 100;
          const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); line.setAttribute('points', bars.map((bar, i) => `${x(i)},${y(bar.count)}`).join(' ')); line.classList.add('database-chart-line');
          svg.append(line);
          const labels = el('div', 'database-chart-axis');
          bars.forEach(bar => { const tick = el('div', 'database-chart-tick'); tick.dataset.group = bar.name; tick.append(el('span', 'database-chart-count', shownNumber(bar.count)), el('span', 'database-chart-label', label(bar.name))); labels.append(tick); });
          wrap.classList.add('line'); wrap.append(svg, labels); return wrap;
        }
        for (const bar of bars) {
          const column = el('div', 'database-chart-bar'); column.dataset.group = bar.name;
          const fill = el('div', 'database-chart-fill'); fill.style.height = `${Math.max(0, bar.count) / max * 100}%`; fill.style.background = color(bar.color);
          const track = el('div', 'database-chart-track'); track.append(fill);
          column.append(el('span', 'database-chart-count', shownNumber(bar.count)), track, el('span', 'database-chart-label', label(bar.name)));
          wrap.append(column);
        }
        return wrap;
      }

      /** Notion's calendar: the weeks of a month, each page on the day of its date; « + » on a day, drag to move. */
      /** The first day of the week shown (Monday, or Sunday when set so). */
      const weekFirst = () => shiftDay(week, -dayInWeek(new Date(`${week}T00:00:00Z`).getUTCDay()));
      /** The period shown, the pages without a date and the arrows, above a calendar or a timeline. */
      function dateHead(rows: Page[], dayOf: (row: Page) => string, weekly: boolean, monday: string, months = 1) {
        const head = el('div', 'database-calendar-head');
        const navigation = (label: string, text: string, delta: number) => {
          const b = el('button', 'database-calendar-nav', text); b.type = 'button'; b.setAttribute('aria-label', label);
          b.addEventListener('click', () => {
            if (weekly) week = delta ? shiftDay(week, delta * 7) : localToday(); else month = delta ? stepMonth(month, delta * months) : localToday().slice(0, 7);
            render();
          }); return b;
        };
        head.append(el('span', 'database-calendar-month', weekly ? `Semaine du ${formatDay(monday)}` : months === 12 ? month.slice(0, 4) : months === 3 ? `${monthNames(monday.slice(0, 7))} – ${monthNames(stepMonth(monday.slice(0, 7), 2))}` : monthNames(month)));
        // Notion's « Pas de date »: pages the calendar cannot place, listed on demand; each one opens.
        const undated = rows.filter(row => !dayOf(row));
        if (undated.length) {
          const button = el('button', 'database-calendar-nav', `Sans date ${undated.length}`); button.type = 'button';
          button.addEventListener('click', () => openPopover(button, 'undated-menu', box => {
            box.append(el('div', 'popover-heading', 'Pages sans date'));
            for (const row of undated) {
              const item = el('button', 'kit-menu-item', `${row.icon || '📄'} ${row.title || 'Sans titre'}`); item.type = 'button';
              item.addEventListener('click', () => { closePopover(); host.open(row.id); });
              // Dragged onto a day, it takes that date (the day cells' drop handler).
              item.draggable = editor.isEditable;
              item.addEventListener('dragstart', event => event.dataTransfer?.setData('application/x-fotion-row', row.id));
              item.addEventListener('dragend', () => closePopover());
              box.append(item);
            }
          }));
          head.append(button);
        }
        const [before, after] = weekly ? ['Semaine précédente', 'Semaine suivante'] : months === 12 ? ['Année précédente', 'Année suivante'] : months === 3 ? ['Trimestre précédent', 'Trimestre suivant'] : ['Mois précédent', 'Mois suivant'];
        head.append(navigation(before, '‹', -1), navigation('Aujourd’hui', 'Aujourd’hui', 0), navigation(after, '›', 1));
        return head;
      }

      /** Each dated page as a bar from its start to its end, over two weeks, a month, a quarter or a year. */
      function timeline(database: Page, properties: Property[], rows: Page[]) {
        const date = dateProperty(database), wrap = el('div', 'database-timeline');
        if (!date) { wrap.append(el('div', 'database-missing', 'Ajoutez une propriété Date pour placer les pages sur la chronologie.')); return wrap; }
        const valueOf = (row: Page) => { const value = FotionMark.readCell(date, row.values?.[date.id]); return typeof value === 'string' ? value : ''; };
        const weekly = settings().scale === 'week', months = settings().scale === 'year' ? 12 : settings().scale === 'quarter' ? 3 : 1, today = localToday();
        // A quarter starts in January, April, July or October; a year in January.
        const from = stepMonth(month, -((Number(month.slice(5)) - 1) % months)), first = weekly ? weekFirst() : `${from}-01`;
        const count = weekly ? 14 : Math.round((Date.parse(`${stepMonth(from, months)}-01`) - Date.parse(first)) / 864e5), days = Array.from({ length: count }, (_, i) => shiftDay(first, i));
        const save = (row: Page, value: string) => { if (value !== valueOf(row)) store(host, database, row, date, FotionMark.writeCell(date, value)); };
        /** Moves the whole bar, or only its end; the end never goes before the start. */
        const change = (value: string, shift: number, endOnly: boolean) => {
          if (!endOnly) return FotionMark.shiftDateValue(value, shift);
          const { start, end } = FotionMark.dateEnds(value), next = FotionMark.shiftDateValue(end, shift);
          return next <= start ? start : `${start}/${next}`;
        };
        const grid = el('div', 'database-timeline-grid'); grid.style.setProperty('--days', String(count));
        const header = el('div', 'database-timeline-row database-timeline-days');
        grid.classList.toggle('dense', months > 1);
        // One mark per day; per week on a quarter, per month on a year.
        const marks = days.flatMap((day, index) => !index || months === 1 || (months === 3 ? !dayInWeek(new Date(`${day}T00:00:00Z`).getUTCDay()) : day.endsWith('-01')) ? [index] : []);
        marks.forEach((index, i) => {
          const day = days[index], until = marks[i + 1] ?? count, short = (options: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00`).toLocaleDateString('fr-FR', options);
          const cell = el('span', days.indexOf(today) >= index && days.indexOf(today) < until ? 'today' : '', months === 12 ? short({ month: 'short' }) : months === 3 ? until - index < 4 ? '' : short({ day: 'numeric', month: 'short' }) : String(Number(day.slice(8))));
          cell.style.gridColumn = `${index + 1} / ${until + 1}`; cell.title = formatDay(day); header.append(cell);
        });
        grid.append(header);
        const placed = rows.map(row => ({ row, value: valueOf(row) })).filter(entry => entry.value)
          .filter(({ value }) => { const { start, end } = FotionMark.dateEnds(value); return start.slice(0, 10) <= days[count - 1] && end.slice(0, 10) >= first; });
        const blockedBy = FotionMark.projectLink(database.database, database.id, 'dependencies'), spans = new Map<string, [number, number]>();
        const arrows = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); arrows.classList.add('database-timeline-links'); arrows.setAttribute('aria-hidden', 'true'); arrows.setAttribute('preserveAspectRatio', 'none');
        /** A line from the end of each bar to the start of those it blocks; across in days, so it follows the width. */
        const connect = () => {
          if (!blockedBy) return;
          const middle = (id: string) => { const bar = grid.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`), line = bar?.parentElement; return line && !line.hidden ? line.offsetTop + line.offsetHeight / 2 : undefined; };
          arrows.setAttribute('viewBox', `0 0 ${count} ${grid.clientHeight || 1}`);
          arrows.replaceChildren(...placed.flatMap(({ row }) => {
            const blockers = FotionMark.readCell(blockedBy, row.values?.[blockedBy.id]), to = spans.get(row.id), y = middle(row.id);
            return !to || y === undefined || !Array.isArray(blockers) ? [] : (blockers as string[]).flatMap(id => {
              const from = spans.get(id), start = middle(id); if (!from || start === undefined) return [];
              const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'), bend = Math.max(from[1], to[0]) - .15;
              path.dataset.from = id; path.dataset.to = row.id; path.classList.toggle('late', to[0] < from[1]);
              path.setAttribute('d', `M ${from[1]} ${start} H ${bend} V ${y} H ${to[0]}`); return [path];
            });
          }));
        };
        inGroups(placed, section => { const line = groupHeader(database, section, { [date.id]: days.includes(today) ? today : first }); line.classList.add('database-timeline-group'); grid.append(line); }, ({ row, value }) => {
          const line = el('div', 'database-timeline-row'), bar = el('div', 'database-timeline-bar'); bar.dataset.row = row.id; withRowMenu(bar, database, row);
          const place = (shown: string) => {
            const { start, end } = FotionMark.dateEnds(shown), from = start.slice(0, 10), to = end.slice(0, 10);
            line.hidden = to < first || from > days[count - 1];
            bar.style.gridColumn = `${from < first ? 1 : days.indexOf(from) + 1} / ${to > days[count - 1] ? count + 1 : days.indexOf(to) + 2}`;
            // A bar cut by the edge of the period shows it goes on.
            spans.set(row.id, [Math.max(0, days.indexOf(from)), to > days[count - 1] ? count : days.indexOf(to) + 1]);
            bar.classList.toggle('from-before', from < first); bar.classList.toggle('goes-on', to > days[count - 1]);
            title.setAttribute('aria-label', `${row.title || 'Sans titre'}, ${FotionMark.formatDateValue(shown)}`);
          };
          const title = el('button', 'database-card-title', row.title || 'Sans titre'); title.type = 'button';
          if (row.icon && settings().icons !== false) title.prepend(el('span', 'database-card-icon', row.icon));
          const values = itemValues(properties.filter(p => p.id !== date.id), row);
          bar.append(title); if (values.childElementCount) bar.append(values);
          let dragged = false;
          title.addEventListener('click', () => { if (!dragged) host.open(row.id); dragged = false; });
          if (editor.isEditable) {
            title.title = 'Flèches gauche et droite pour déplacer, avec Maj pour changer la fin';
            title.addEventListener('keydown', event => {
              const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (!step) return;
              event.preventDefault(); save(row, change(valueOf(host.pages().find(p => p.id === row.id) ?? row), step, event.shiftKey));
            });
            const handle = el('span', 'database-timeline-end'); handle.setAttribute('aria-hidden', 'true'); bar.append(handle);
            // Else the browser drags the whole block and cancels this pointer.
            bar.addEventListener('mousedown', event => { if (event.button === 0) event.preventDefault(); });
            bar.addEventListener('pointerdown', event => {
              if (event.button !== 0) return;
              const endOnly = event.target === handle, from = event.clientX, width = grid.clientWidth / count; let next = value;
              dragged = false;
              const move = (e: PointerEvent) => {
                if (!dragged && Math.abs(e.clientX - from) < 5) return;
                if (!dragged) { dragged = true; bar.setPointerCapture(event.pointerId); }
                next = change(value, Math.round((e.clientX - from) / width), endOnly); place(next); connect();
              };
              const stop = (e: Event) => {
                window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); window.removeEventListener('pointercancel', stop); window.removeEventListener('keydown', cancel);
                if (e.type === 'pointerup' && dragged) save(row, next); else { place(value); connect(); }
              };
              const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') stop(e); };
              window.addEventListener('pointermove', move); window.addEventListener('pointerup', stop); window.addEventListener('pointercancel', stop); window.addEventListener('keydown', cancel);
            });
          }
          place(value); line.append(bar); grid.append(line);
        });
        if (blockedBy) { grid.append(arrows); requestAnimationFrame(connect); }
        if (!placed.length && !sections) grid.append(el('div', 'database-timeline-empty', 'Aucune page sur cette période.'));
        const add = el('button', 'database-new-row', '+ Nouvelle page'); add.type = 'button';
        add.addEventListener('click', () => void newRow(database, { [date.id]: days.includes(today) ? today : first }));
        wrap.append(dateHead(sections?.flatMap(section => section.rows) ?? rows, row => valueOf(row).slice(0, 10), weekly, first, months), grid, add);
        return wrap;
      }

      function calendar(database: Page, properties: Property[], rows: Page[]) {
        const date = dateProperty(database), wrap = el('div', 'database-calendar');
        if (!date) { wrap.append(el('div', 'database-missing', 'Ajoutez une propriété Date pour placer les pages sur le calendrier.')); return wrap; }
        const dayOf = (row: Page) => { const value = FotionMark.readCell(date, row.values?.[date.id]); return typeof value === 'string' ? value.slice(0, 10) : ''; };
        const weekly = settings().scale === 'week', monday = weekFirst(), head = dateHead(rows, dayOf, weekly, monday);
        const grid = el('div', 'database-calendar-grid');
        grid.append(...weekdays(['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.']).map(day => el('div', 'database-calendar-weekday', day)));
        const days = weekly ? Array.from({ length: 7 }, (_, i) => shiftDay(monday, i)) : monthDays(month), today = localToday();
        // Six weeks always fit; a last week wholly in the next month is dropped, as Notion shows five rows then.
        if (!weekly && days.slice(35).every(day => day.slice(0, 7) !== month)) days.length = 35;
        grid.classList.toggle('weekly', weekly);
        for (const day of days) {
          const cell = el('div', 'database-calendar-day'); cell.dataset.day = day;
          cell.classList.toggle('outside', !weekly && day.slice(0, 7) !== month);
          const number = el('span', `database-calendar-number${day === today ? ' today' : ''}`, String(Number(day.slice(8))));
          const add = el('button', 'database-calendar-add', '+'); add.type = 'button'; add.setAttribute('aria-label', `Nouvelle page le ${formatDay(day)}`);
          add.addEventListener('click', () => void newRow(database, { [date.id]: day }));
          const top = el('div', 'database-calendar-day-head'); top.append(add, number); cell.append(top);
          // Timed entries come first, by time, then the all-day ones in view order (Notion's day cell).
          const timeOf = (row: Page) => { const value = FotionMark.readCell(date, row.values?.[date.id]); return typeof value === 'string' ? FotionMark.dateEnds(value).start.slice(11, 16) : ''; };
          // An interval shows on each of its days.
          const covers = (row: Page) => { const from = dayOf(row), value = FotionMark.readCell(date, row.values?.[date.id]); return !!from && from <= day && day <= FotionMark.dateEnds(value as string).end.slice(0, 10); };
          const entries = rows.filter(covers).map((row, index) => ({ row, index, time: timeOf(row) }))
            .sort((a, b) => (a.time ? 0 : 1) - (b.time ? 0 : 1) || a.time.localeCompare(b.time) || a.index - b.index);
          for (const { row, time } of entries) {
            const card = el('div', 'database-card database-calendar-card'); card.draggable = editor.isEditable; card.dataset.row = row.id; withRowMenu(card, database, row);
            const title = el('button', 'database-card-title', row.title || 'Sans titre'); title.type = 'button';
            if (row.icon && settings().icons !== false) title.prepend(el('span', 'database-card-icon', row.icon));
            if (time) title.prepend(el('span', 'database-calendar-time', time));
            title.addEventListener('click', () => host.open(row.id));
            card.addEventListener('dragstart', event => { event.dataTransfer?.setData('application/x-fotion-row', row.id); event.dataTransfer?.setData('application/x-fotion-day', day); card.classList.add('dragging'); });
            card.addEventListener('dragend', () => card.classList.remove('dragging'));
            const values = itemValues(properties.filter(p => p.id !== date.id), row);
            card.append(title); if (values.childElementCount) card.append(values); cell.append(card);
          }
          cell.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('application/x-fotion-row')) { event.preventDefault(); cell.classList.add('drop-target'); } });
          cell.addEventListener('dragleave', () => cell.classList.remove('drop-target'));
          cell.addEventListener('drop', event => {
            event.preventDefault(); cell.classList.remove('drop-target');
            const row = host.pages().find(page => page.id === event.dataTransfer?.getData('application/x-fotion-row'));
            const stored = row && FotionMark.readCell(date, row.values?.[date.id]);
            // Times and length are kept: the entry moves by the days between where it was taken and where it is dropped.
            const from = event.dataTransfer?.getData('application/x-fotion-day') || (row ? dayOf(row) : '');
            if (row && from !== day) store(host, database, row, date, FotionMark.writeCell(date, typeof stored === 'string' ? FotionMark.shiftDateValue(stored, Math.round((Date.parse(day) - Date.parse(from)) / 86_400_000)) : day));
          });
          grid.append(cell);
        }
        wrap.append(head, grid);
        return wrap;
      }

      function render() {
        dom.classList.remove('database-readonly');
        // A field being typed in is never replaced; the view re-renders when it loses focus.
        const typing = (document.activeElement instanceof HTMLInputElement && document.activeElement.type !== 'checkbox') || document.activeElement instanceof HTMLTextAreaElement;
        if (typing && dom.contains(document.activeElement)) return;
        // A timeline bar moved with the keyboard keeps the focus through the redraw its own save causes.
        const held = dom.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('.database-timeline-bar')?.dataset.row : undefined;
        redrawing = true; dom.replaceChildren(); redrawing = false;
        draw();
        if (held) barTitle(held)?.focus();
      }
      /** True while the view removes its own content: the focus lost then must not ask for another redraw. */
      let redrawing = false;
      const barTitle = (row: string) => dom.querySelector<HTMLElement>(`.database-timeline-bar[data-row="${CSS.escape(row)}"] .database-card-title`);
      function draw() {
        const database = host.pages().find(page => page.id === source());
        if (!database || database.trashed || !FotionMark.readDatabase(database.database)) {
          dom.append(el('div', 'database-missing', database ? 'Cette page n’est pas une base de données.' : 'Base de données introuvable.'));
          return;
        }
        const properties = visible(database);
        // Templates are pages of the database too, but never rows (FotionMark: `template: true`).
        const rows = host.pages().filter(row => row.parent === database.id && !row.trashed && !row.template);
        if (database.id !== host.pageId()) {
          const title = el('input', 'database-title'); title.value = database.title; title.placeholder = 'Sans titre'; title.setAttribute('aria-label', 'Nom de la base de données');
          title.addEventListener('change', () => host.update(database.id, { title: title.value }));
          title.addEventListener('keydown', event => { if (event.key === 'Enter') title.blur(); });
          dom.append(title);
        }
        // Notion's database description, under the title (`database.description`); an emptied one is removed.
        const description = typeof database.database?.description === 'string' ? database.database.description : '';
        if (description || describing) {
          const field = el('input', 'database-description'); field.value = description; field.placeholder = 'Ajouter une description…'; field.setAttribute('aria-label', 'Description de la base de données');
          field.addEventListener('change', () => {
            const { description: _, ...rest } = database.database ?? {};
            host.update(database.id, { database: field.value.trim() ? { ...rest, description: field.value.trim() } : rest });
          });
          field.addEventListener('keydown', event => { if (event.key === 'Enter') field.blur(); });
          field.addEventListener('blur', () => { describing = false; });
          dom.append(field);
          if (describing) requestAnimationFrame(() => field.focus());
        }
        const layout = layouts.find(([id]) => id === settings().layout) ?? layouts[0];
        const tabs = el('div', 'database-tabs'), tab = el('button', 'database-tab'); tab.type = 'button';
        // Among tabs the name is already in the row above.
        const at = getPos(), grouped = typeof at === 'number' && !!viewTabs(editor.state, at);
        tab.append(el('span', 'database-type-icon', layout[2]), grouped ? 'Options' : current.attrs.label || layout[1]);
        tab.setAttribute('aria-label', 'Options de la vue');
        tab.addEventListener('click', () => viewMenu(tab, database));
        tabs.append(tab);
        if (editor.isEditable) {
          const add = el('button', 'database-view-add', '+'); add.type = 'button'; add.setAttribute('aria-label', 'Ajouter une vue');
          add.addEventListener('click', () => addViewMenu(add)); tabs.append(add);
        }
        const content = el('div', 'database-content');
        const body = () => {
          const found = FotionMark.queryRows(rows, schemaOf(database), { filter: filters(), join: join(), sort: sorts(), search, compute, order: FotionMark.rowOrder(database.database) });
          const parent = layout[0] === 'table' || layout[0] === 'list' ? FotionMark.projectLink(database.database, database.id, 'subItems') : undefined;
          const by = sectionsBy(database), members = new Map<string, Page[]>();
          if (by) for (const row of found) { const key = groupOf(by, row), own = members.get(key); if (own) own.push(row); else members.set(key, [row]); }
          sections = by && FotionMark.groupKeys(by, members.keys()).flatMap(name => {
            const own = members.get(name) ?? [];
            return own.length || name && settings().hideEmpty !== true ? [{ group: by, name, rows: own, open: !closedGroups.has(`${by.id} ${name}`) }] : [];
          });
          // In groups, a sub-item stands under its parent when both are in the same one.
          const lists = sections ? sections.filter(section => section.open).map(section => section.rows) : [found];
          const nested = parent ? lists.flatMap(list => FotionMark.nestRows(list, parent, folded)) : [];
          nesting = new Map(nested.map(({ row, depth, children }) => [row.id, { depth, children }]));
          const shown = parent ? nested.map(({ row }) => row) : lists.flat();
          // Table, list and gallery load `limit` pages, then « Charger plus » adds as many again.
          const paged = layout[0] === 'table' || layout[0] === 'list' || layout[0] === 'gallery' || layout[0] === 'feed';
          const limit = Number(settings().limit) + extra, loaded = paged ? shown.slice(0, limit) : shown;
          content.replaceChildren(layout[0] === 'board' ? board(database, properties, shown) : layout[0] === 'table' ? table(database, properties, loaded, found) : layout[0] === 'calendar' ? calendar(database, properties, shown) : layout[0] === 'timeline' ? timeline(database, properties, shown) : layout[0] === 'chart' ? chart(database, shown) : layout[0] === 'feed' ? feed(database, properties, loaded) : layout[0] === 'form' ? form(database, properties) : pages(database, properties, loaded, layout[0]));
          if (loaded.length < shown.length) {
            const more = el('button', 'database-load-more', `Charger plus (${shown.length - loaded.length} restantes)`); more.type = 'button';
            more.addEventListener('click', () => { extra += Number(settings().limit); body(); });
            content.append(more);
          }
          if (!editor.isEditable) freeze(content);
        };
        const chips = toolbar(database, tabs, body);
        dom.append(tabs); if (chips) dom.append(chips); dom.append(content); body();
        if (!editor.isEditable) freeze(dom);
      }
      // Pages changed (saved, renamed, created): the editor marks those transactions.
      const changed = ({ transaction }: { transaction: Transaction }) => { if (transaction.getMeta('pageMentionsChanged')) render(); };
      const refocusOut = (event: FocusEvent) => { if (!redrawing && !dom.contains(event.relatedTarget as globalThis.Node)) requestAnimationFrame(render); };
      // Locking the page toggles contenteditable on the editor; the view follows.
      const lock = new MutationObserver(() => render()); lock.observe(view.dom, { attributes: true, attributeFilter: ['contenteditable'] });
      editor.on('transaction', changed); dom.addEventListener('focusout', refocusOut); render();
      return {
        dom,
        update(updated) { if (updated.type !== current.type) return false; current = updated; render(); return true; },
        // Keys, clicks and card drags inside the view belong to its fields, not to the document.
        stopEvent: event => !!(event.target as HTMLElement).closest?.('input, textarea, button, select, .database-table tr, .database-card, .database-column, .database-calendar-day, .database-timeline-bar, .database-head, .database-list-item, .database-gallery-item, .database-feed-item, .database-form, .database-link-action, .database-file'),
        ignoreMutation: () => true,
        destroy() { lock.disconnect(); editor.off('transaction', changed); dom.removeEventListener('focusout', refocusOut); closePopover(); },
      } as NodeView;
    }
}
