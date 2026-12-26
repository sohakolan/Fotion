import { FotionMark, normalizeSearch, textColors, type Page, type PageEdit } from '../../../../engine';
import { upload } from './upload';

type Property = FotionMark.Property;
type PropertyType = FotionMark.PropertyType;

/** What database views need from the application: pages, saving and navigation. */
export interface DatabaseHost {
  pageId: () => string;
  pages: () => Page[];
  /** `quiet`: a change of the schema carried to the rows; it starts no automation and is not a step of ⌘Z. */
  update: (id: string, patch: Partial<PageEdit>, quiet?: boolean) => void;
  createRow: (database: string, values?: Record<string, unknown>, extra?: Partial<PageEdit>) => Promise<Page | undefined>;
  open: (id: string) => void;
}

export const typeLabels: Record<PropertyType, string> = { text: 'Texte', number: 'Nombre', select: 'Sélection', 'multi-select': 'Sélection multiple', status: 'Statut', date: 'Date', checkbox: 'Case à cocher', url: 'URL', email: 'E-mail', phone: 'Téléphone', created: 'Date de création', edited: 'Dernière modification', 'unique-id': 'ID', files: 'Fichiers et médias', relation: 'Relation', rollup: 'Agrégation', formula: 'Formule', button: 'Bouton' };
export const typeIcons: Record<PropertyType, string> = { text: '≡', number: '#', select: '⌄', 'multi-select': '☰', status: '◔', date: '▦', checkbox: '☑', url: '🔗', email: '@', phone: '☏', created: '◴', edited: '◷', 'unique-id': '№', files: '📎', relation: '↗', rollup: '⤴', formula: 'ƒ', button: '▷' };
/** Notion's « Calculer » menu labels, then the short label shown before the result. */
export const calcLabels: Record<FotionMark.Calculation, readonly [string, string]> = {
  count: ['Tout compter', 'Total'], values: ['Compter les valeurs', 'Valeurs'], unique: ['Compter les valeurs uniques', 'Uniques'],
  empty: ['Compter les vides', 'Vides'], 'not-empty': ['Compter les non-vides', 'Non vides'], 'percent-empty': ['Pourcentage de vides', 'Vides'],
  'percent-not-empty': ['Pourcentage de non-vides', 'Non vides'], sum: ['Somme', 'Somme'], average: ['Moyenne', 'Moyenne'], min: ['Min', 'Min'], max: ['Max', 'Max'],
  checked: ['Cochées', 'Cochées'], unchecked: ['Non cochées', 'Non cochées'], 'percent-checked': ['Pourcentage de cochées', 'Cochées'],
  earliest: ['Date la plus ancienne', 'Plus ancienne'], latest: ['Date la plus récente', 'Plus récente'], range: ['Plage de dates', 'Plage'],
};
/** A calculation's result as shown (table footer, rollup): dates as dates, a range in days, percentages, number formats. */
export function calcText(kind: FotionMark.Calculation, value: number | undefined, property: Property | undefined) {
  if (value === undefined) return '—';
  if (kind === 'earliest' || kind === 'latest') return FotionMark.formatDateValue(new Date(value).toISOString().slice(0, 10), property?.dateFormat);
  if (kind === 'range') return `${value} jour${value > 1 ? 's' : ''}`;
  if (kind.startsWith('percent')) return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
  if (['sum', 'average', 'min', 'max'].includes(kind) && property?.type === 'number' && property.format && property.format !== 'number') return FotionMark.formatNumber(value, property.format);
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}
const numberFormatLabels = [['number', 'Nombre'], ['comma', 'Nombre avec séparateurs'], ['percent', 'Pourcentage'], ['euro', 'Euro'], ['dollar', 'Dollar']] as const;
const statusGroups = [['todo', 'À faire'], ['doing', 'En cours'], ['done', 'Terminé']] as const;
const choice = (type: PropertyType) => type === 'select' || type === 'multi-select' || type === 'status';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
export const schemaOf = (page: Page | undefined) => FotionMark.readDatabase(page?.database)?.properties ?? [];
/** The database page of a row, when its parent is a database. */
export const databaseOf = (row: Page | undefined, pages: Page[]) => { const parent = pages.find(page => page.id === row?.parent); return parent && FotionMark.readDatabase(parent.database) ? parent : undefined; };

// One popover at a time, closed by a click outside or Escape, like Notion's menus.
let popover: HTMLElement | undefined;
/** What opened the menu: Escape gives it the focus back, or to its twin when the view has been redrawn since. */
let popoverAnchor: { element: HTMLElement; container: HTMLElement | null; name: string } | undefined;
const nameOf = (element: Element) => element.getAttribute('aria-label') ?? element.textContent ?? '';
function focusAnchor() {
  if (!popoverAnchor) return;
  const { element, container, name } = popoverAnchor;
  // A frame later: a view that lost the focus to the menu redraws on the next frame, replacing the anchor.
  requestAnimationFrame(() => {
    // A field reached meanwhile keeps the focus: taking it back would lose what is typed there.
    if (document.activeElement && document.activeElement !== document.body) return;
    const twin = element.isConnected ? element : [...(container?.querySelectorAll<HTMLElement>('button, input') ?? [])].find(other => nameOf(other) === name);
    twin?.focus();
  });
}
export function closePopover() { popover?.remove(); popover = undefined; }
let listening = false;
// Escape first closes a dropdown open inside the menu, then the menu.
const openDropdown = (target: EventTarget | null) => !!(target as Element | null)?.closest?.('.database-dropdown')?.querySelector(':scope > .database-dropdown-list:not([hidden])');
export function openPopover(anchor: HTMLElement, className: string, build: (box: HTMLElement) => void) {
  // A menu opened from another one whose view was redrawn since: its anchor is gone, it takes the other's place.
  const replaced = anchor.isConnected ? undefined : popover?.getBoundingClientRect();
  closePopover();
  // Registered on first use, so the module also loads without a DOM (unit tests of the editor schema).
  if (!listening) {
    listening = true;
    document.addEventListener('pointerdown', event => { if (popover && !popover.contains(event.target as globalThis.Node)) closePopover(); }, true);
    document.addEventListener('keydown', event => {
      if (!popover || event.key !== 'Escape' || openDropdown(event.target)) return;
      event.stopPropagation(); closePopover();
      focusAnchor();
    }, true);
  }
  const box = el('div', `database-menu popover kit-menu ${className}`);
  build(box);
  const rect = anchor.getBoundingClientRect(), left = replaced?.left ?? rect.left, top = replaced?.top ?? rect.bottom + 4;
  // 368: the tallest menu (`max-height` of .database-menu) and a margin.
  Object.assign(box.style, { position: 'fixed', left: `${Math.max(8, Math.min(left, window.innerWidth - 268))}px`, top: `${Math.max(8, Math.min(top, window.innerHeight - 368))}px` });
  document.body.append(box); popover = box; if (!replaced) popoverAnchor = { element: anchor, container: anchor.closest('.fm-database-view, .page-properties'), name: nameOf(anchor) };
  box.querySelector<HTMLElement>('input, button')?.focus();
  return box;
}
/** Notion's small dropdown inside a menu: the current choice with ⌄, the choices listed under it, ✓ on the chosen one. */
export const select = (label: string, choices: readonly (readonly [string, string])[], value: string, onChange: (value: string) => void) => {
  const wrap = el('div', 'database-dropdown'), trigger = el('button', 'database-dropdown-trigger'); trigger.type = 'button';
  trigger.setAttribute('aria-label', label); trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false');
  trigger.append(el('span', 'database-dropdown-value', choices.find(([id]) => id === value)?.[1] ?? value), el('span', 'database-dropdown-caret', '⌄'));
  const list = el('div', 'database-dropdown-list'); list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', label); list.hidden = true;
  const toggle = (open: boolean) => { list.hidden = !open; trigger.setAttribute('aria-expanded', String(open)); if (open) list.querySelector<HTMLElement>('[aria-selected="true"], button')?.focus(); };
  for (const [id, text] of choices) {
    const option = el('button', 'kit-menu-item database-dropdown-option', text); option.type = 'button'; option.setAttribute('role', 'option'); option.setAttribute('aria-selected', String(id === value));
    if (id === value) option.append(el('span', 'database-menu-check', '✓'));
    option.addEventListener('click', () => { toggle(false); if (id !== value) onChange(id); });
    list.append(option);
  }
  trigger.addEventListener('click', () => toggle(list.hidden === true));
  wrap.addEventListener('focusout', event => { if (!wrap.contains(event.relatedTarget as globalThis.Node)) toggle(false); });
  wrap.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !list.hidden) { event.stopPropagation(); toggle(false); trigger.focus(); }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !list.hidden) {
      event.preventDefault(); const items = [...list.children] as HTMLElement[], at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });
  wrap.append(trigger, list); return wrap;
};
function item(label: string | Node, onClick: () => void, className = '') {
  const button = el('button', `kit-menu-item ${className}`); button.type = 'button';
  button.append(label); button.addEventListener('click', onClick); return button;
}

/** Fresh state each time: popovers stay open while the pages they edit are saved and replaced. */
interface Target { host: DatabaseHost; database: string; row?: string; property: string }
const fresh = (target: Target) => {
  const pages = target.host.pages(), database = pages.find(page => page.id === target.database);
  return { database, row: pages.find(page => page.id === target.row), property: schemaOf(database).find(p => p.id === target.property) };
};

/** Stores a value in a row (undefined removes the key); option names not yet in the schema are added with Notion's next colour. */
export function store(host: DatabaseHost, database: Page, row: Page, property: Property, stored: unknown) {
  const values = { ...(row.values ?? {}) };
  if (stored === undefined) delete values[property.id]; else values[property.id] = stored;
  if (JSON.stringify(values) === JSON.stringify(row.values ?? {})) return;
  addOptions(host, database, property, FotionMark.optionNames(stored));
  host.update(row.id, { values });
  // Dependencies: the rows this one blocks are pushed back when they would overlap it.
  const blockedBy = property.type === 'date' ? FotionMark.projectLink(database.database, database.id, 'dependencies') : undefined;
  if (!blockedBy || property.id !== (database.database?.dependencyDate ?? schemaOf(database).find(p => p.type === 'date')?.id)) return;
  const rows = host.pages().filter(page => page.parent === database.id && !page.trashed && !page.template);
  for (const [id, value] of FotionMark.reschedule(rows, blockedBy, property, row.id)) host.update(id, { values: { ...rows.find(page => page.id === id)!.values, [property.id]: value } });
}
function addOptions(host: DatabaseHost, database: Page, property: Property, names: string[]) {
  if (!choice(property.type)) return;
  const options = [...property.options];
  for (const name of names) if (!options.some(option => option.name === name)) options.push({ name, color: FotionMark.nextOptionColor(options) });
  if (options.length !== property.options.length) host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { options }) });
}

export function pill(property: Property, name: string) {
  const tag = el('span', 'database-tag', name); tag.dataset.color = property.options.find(option => option.name === name)?.color ?? 'default';
  if (property.type === 'status') { tag.classList.add('database-status'); tag.prepend(el('span', 'database-status-dot')); }
  return tag;
}

/** Changes an option (or removes it, without `change`) in the schema and in every row using it. */
function changeOption(target: Target, name: string, change?: Partial<FotionMark.PropertyOption>) {
  const { database, property } = fresh(target); if (!database || !property) return;
  target.host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { options: FotionMark.editOption(property.options, name, change) }) });
  if (change && change.name === undefined) return;
  for (const row of rowsWith(target, name)) {
    const values = { ...row.values }, next = FotionMark.replaceOption(values[property.id], name, change?.name);
    if (next === undefined) delete values[property.id]; else values[property.id] = next;
    target.host.update(row.id, { values }, true);
  }
}
const rowsWith = (target: Target, name: string) => target.host.pages().filter(page => page.parent === target.database && FotionMark.optionNames(page.values?.[target.property]).includes(name));
/** Pages whose views, buttons, automations or formulas name the option: they are text, and keep the name they were given. */
const namedIn = (host: DatabaseHost, name: string) => host.pages().filter(page => {
  const quoted = [name, encodeURIComponent(name)], says = (text: string) => quoted.some(part => text.includes(part));
  return page.content.split('\n').some(line => /^\s*::+(database-view|add-page|edit-page)\b/.test(line) && says(line))
    || FotionMark.readAutomations(page.database).some(item => says(`${item.filter ?? ''} ${item.do}`)) || schemaOf(page).some(p => says(`${p.formula ?? ''} ${p.do ?? ''}`));
}).map(page => `« ${page.title || 'Sans titre'} »`);

/** One option: its name (that of another one merges them), colour, group for a status, and deletion. */
function optionEditor(box: HTMLElement, target: Target, name: string, back: () => void) {
  const { property } = fresh(target), option = property?.options.find(o => o.name === name);
  if (!property || !option) return back();
  const again = (next = name) => optionEditor(box, target, next, back), rows = rowsWith(target, name).length, pages = `${rows} page${rows > 1 ? 's' : ''}`;
  const input = el('input', 'database-menu-input'), merge = el('div'); input.value = name; input.setAttribute('aria-label', 'Nom de l’option');
  const other = () => property.options.find(o => o.name === input.value.trim() && o.name !== name);
  const rename = () => { const next = input.value.trim(); if (!next || next === name || other()) return; changeOption(target, name, { name: next }); again(next); };
  input.addEventListener('input', () => {
    const into = other(); merge.replaceChildren();
    if (into) merge.append(el('p', 'database-menu-note', `« ${into.name} » existe déjà. Fusionner remplace « ${name} » dans ${pages}.`), item(`Fusionner avec « ${into.name} »`, () => { changeOption(target, name, { name: into.name }); back(); }));
  });
  // `change` comes on Enter or when leaving the field, not when the menu is redrawn or closed with Escape.
  input.addEventListener('change', rename);
  box.replaceChildren(item('‹ Toutes les options', back), input, merge);
  const uses = namedIn(target.host, name);
  if (uses.length) box.append(el('p', 'database-menu-note', `Une vue, un bouton, une automatisation ou une formule cite « ${name} » dans ${uses.slice(0, 3).join(', ')}${uses.length > 3 ? ` et ${uses.length - 3} autres` : ''} : à corriger à la main si le nom change.`));
  const choices = (title: string, entries: readonly (readonly [string, string])[], current: string, change: (id: string) => Partial<FotionMark.PropertyOption>) => {
    box.append(el('div', 'popover-heading', title));
    for (const [id, label] of entries) {
      const text = el('span', 'database-menu-label', label); if (title === 'Couleur') { const dot = el('span', 'database-tag option-color'); dot.dataset.color = id; text.prepend(dot); }
      if (id === current) text.append(el('span', 'database-menu-check', '✓'));
      const button = item(text, () => { changeOption(target, name, change(id)); again(); }); button.setAttribute('aria-label', label); button.setAttribute('aria-pressed', String(id === current)); box.append(button);
    }
  };
  const moves = ([['↑ Monter', -1], ['↓ Descendre', 1]] as const).flatMap(([label, step]) => {
    const options = FotionMark.moveOption(property.options, name, step); if (!options) return [];
    return item(label, () => { const { database } = fresh(target); if (database) target.host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { options }) }); again(); });
  });
  if (moves.length) box.append(el('div', 'popover-heading', 'Ordre'), ...moves);
  if (property.type === 'status') choices('Groupe', statusGroups, option.group ?? 'todo', group => ({ group: group as FotionMark.PropertyOption['group'] }));
  choices('Couleur', textColors.map(color => [color.id, color.label] as const), option.color, color => ({ color }));
  // A status always has a state: without any, the default ones would come back.
  if (property.type === 'status' && property.options.length === 1) return;
  box.append(item('Supprimer l’option', () => box.replaceChildren(
    el('p', 'database-menu-note', rows ? `« ${name} » sera retirée de ${pages}. Les pages restent.` : `« ${name} » n’est utilisée par aucune page.`),
    item(`Supprimer « ${name} »`, () => { changeOption(target, name); back(); }, 'database-menu-danger'), item('Annuler', () => again())), 'database-menu-danger'));
}

/** Notion's option menu: chosen options with ×, a search field that also creates, and the options by group for a status. */
export function optionPicker(anchor: HTMLElement, target: Target) {
  openPopover(anchor, 'option-picker', box => {
    const field = el('div', 'option-picker-field'), input = el('input', 'option-picker-input'), list = el('div', 'option-picker-list');
    input.placeholder = 'Rechercher une option…'; input.setAttribute('aria-label', 'Rechercher ou créer une option');
    const chosen = () => { const { row, property } = fresh(target); return property ? FotionMark.optionNames(FotionMark.readCell(property, row?.values?.[property.id])) : []; };
    const set = (names: string[]) => { const { database, row, property } = fresh(target); if (database && row && property) store(target.host, database, row, property, FotionMark.writeCell(property, names)); };
    const pick = (name: string) => {
      const { property } = fresh(target); if (!property) return;
      if (property.type === 'multi-select') { const current = chosen(); set(current.includes(name) ? current : [...current, name]); input.value = ''; draw(); input.focus(); }
      else { set([name]); closePopover(); }
    };
    function draw() {
      const { property } = fresh(target); if (!property) return closePopover();
      // The search field stays in place: moving a focused input would drop the focus.
      field.querySelectorAll('.database-tag').forEach(tag => tag.remove());
      for (const name of chosen()) {
        const tag = pill(property, name), remove = el('button', 'database-tag-remove', '×'); remove.type = 'button'; remove.setAttribute('aria-label', `Retirer ${name}`);
        remove.addEventListener('click', () => { set(chosen().filter(n => n !== name)); draw(); input.focus(); });
        tag.append(remove); field.insertBefore(tag, input);
      }
      const query = input.value.trim(), lower = query.toLocaleLowerCase();
      const options = property.options.filter(option => option.name.toLocaleLowerCase().includes(lower));
      list.replaceChildren(el('div', 'popover-heading', 'Sélectionnez une option ou créez-en une'));
      const groups = property.type === 'status' ? statusGroups.map(([id, label]) => [label, options.filter(o => (o.group ?? 'todo') === id)] as const) : [['', options] as const];
      for (const [label, entries] of groups) {
        if (label && entries.length) list.append(el('div', 'popover-heading', label));
        for (const option of entries) {
          const row = el('div', 'option-picker-row'), edit = el('button', 'database-rule-remove', '⋯'); edit.type = 'button'; edit.setAttribute('aria-label', `Modifier l’option ${option.name}`);
          edit.addEventListener('click', () => optionEditor(box, target, option.name, () => { box.replaceChildren(field, list); draw(); input.focus(); }));
          row.append(item(pill(property, option.name), () => pick(option.name), 'option-picker-item'), edit); list.append(row);
        }
      }
      if (query && !property.options.some(option => option.name === query)) {
        const create = el('span'); create.append('Créer ', pill({ ...property, options: [...property.options, { name: query, color: FotionMark.nextOptionColor(property.options) }] }, query));
        list.append(item(create, () => pick(query), 'option-picker-create'));
      }
    }
    input.addEventListener('input', draw);
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); list.querySelector<HTMLButtonElement>('.kit-menu-item')?.click(); }
      if (event.key === 'Backspace' && !input.value) { const current = chosen(); if (current.length && fresh(target).property?.type === 'multi-select') { set(current.slice(0, -1)); draw(); } }
    });
    field.append(input); box.append(field, list); draw();
  });
}

/**
 * A rollup as text for one row; empty when it is not set up or has nothing to show. A setup whose relation, base or
 * property is gone, or that points at another rollup (not computed, to rule out cycles), says so instead of staying blank.
 */
export function rollupText(host: DatabaseHost, row: Page, property: Property): string {
  const found = resolveRollup(host, row, property);
  if (typeof found === 'string') return found;
  const { value, target, calc } = found;
  if (value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  // A rollup of a number property keeps its number format (as before); the rest reads like the table footer.
  if (['sum', 'average', 'min', 'max'].includes(calc) && target.type === 'number') return FotionMark.formatNumber(value, target.format);
  return calcText(calc as FotionMark.Calculation, value, target);
}

type Resolved = string | { value: number | string[] | undefined; target: Property; calc: string };
/** Rollups being worked out, a formula they read may ask for another: one asked for again is a cycle, one done is kept until the first ends. */
const running = new Set<string>(), resolved = new Map<string, Resolved>();
function resolveRollup(host: DatabaseHost, row: Page, property: Property): Resolved {
  const key = `${row.id} ${property.id}`, known = resolved.get(key);
  if (known !== undefined) return known;
  if (running.has(key)) return `⚠ « ${property.name} » dépend de lui-même`;
  if (running.size > 40) return '⚠ Trop de calculs en chaîne';
  running.add(key);
  try { const found = readRollup(host, row, property); resolved.set(key, found); return found; }
  // A formula that fails in a linked page is said here: left out, it would make a wrong total.
  catch (error) { if (error instanceof FotionMark.FormulaError) return `⚠ ${error.message}`; throw error; }
  finally { running.delete(key); if (!running.size) resolved.clear(); }
}
/** A rollup's result and what it reads, or the message to show when its setup is missing or broken. */
function readRollup(host: DatabaseHost, row: Page, property: Property): Resolved {
  const pages = host.pages(), database = databaseOf(row, pages), setup = property.rollup;
  const relation = schemaOf(database).find(p => p.id === setup?.relation && p.type === 'relation');
  const other = pages.find(p => p.id === relation?.target);
  const target = setup?.property === 'title' ? { id: 'title', name: 'Nom', type: 'text' as const, options: [] } : schemaOf(other).find(p => p.id === setup?.property);
  if (!setup) return '';
  if (!relation) return '⚠ Relation introuvable';
  if (!other) return '⚠ Base liée introuvable';
  if (!target) return '⚠ Propriété introuvable';
  if (target.type === 'rollup') return '⚠ Cumul d’un cumul non pris en charge';
  return { value: FotionMark.rollupValue(property, relation, target, row, pages.filter(p => p.parent === other.id && !p.trashed && !p.template), target.type === 'formula' ? (page, formula) => cellOf(evaluate(host, page as Page, formula)) : undefined), target, calc: setup.calc };
}
/** A rollup as a formula reads it: a number, a date or a list; a broken setup stops the formula with its message. */
export function rollupValue(host: DatabaseHost, row: Page, property: Property): FotionMark.FormulaValue {
  const found = resolveRollup(host, row, property);
  if (typeof found === 'string') { if (found) throw new FotionMark.FormulaError(found.replace('⚠ ', '')); return null; }
  if (found.value !== undefined && (found.calc === 'earliest' || found.calc === 'latest')) return { date: new Date(found.value as number).toISOString().slice(0, 10) };
  return found.value ?? null;
}

/** The pages by id, worked out once for each list of pages. */
const indexes = new WeakMap<Page[], Map<string, Page>>();
const pageOf = (pages: Page[], id: string) => { let index = indexes.get(pages); if (!index) indexes.set(pages, index = new Map(pages.map(page => [page.id, page]))); return index.get(id); };
/** How a formula reads the pages it is linked to: their title, and their properties when they are in a database. */
export const linkedPages = (host: DatabaseHost) => {
  const pages = host.pages();
  return {
    titleOf: (id: string) => pageOf(pages, id)?.title || 'Sans titre',
    related: (id: string) => { const page = pageOf(pages, id); return page && !page.trashed ? { row: page, properties: schemaOf(pageOf(pages, page.parent ?? '')), rollup: (source: Property) => rollupValue(host, page, source) } : undefined; },
  };
};
const evaluate = (host: DatabaseHost, row: Page, property: Property) => {
  const pages = host.pages();
  return FotionMark.formulaValue(property, row, {
    properties: schemaOf(databaseOf(row, pages)), now: new Date().toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16),
    ...linkedPages(host), rollup: source => rollupValue(host, row, source),
  });
};
/** A formula's result as text for one row, or why it cannot be computed. */
export function formulaText(host: DatabaseHost, row: Page, property: Property): string {
  const show = (value: FotionMark.FormulaValue): string => value === null ? '' : Array.isArray(value) ? value.map(show).join(', ') : typeof value === 'object' ? 'page' in value ? value.title : FotionMark.formatDateValue(value.end ? `${value.date}/${value.end}` : value.date)
    : typeof value === 'number' ? FotionMark.formatNumber(value, 'comma') : typeof value === 'boolean' ? (value ? 'Oui' : 'Non') : value;
  try { return show(evaluate(host, row, property)); }
  catch (error) { if (error instanceof FotionMark.FormulaError) return `⚠ ${error.message}`; throw error; }
}
const cellOf = (value: FotionMark.FormulaValue): FotionMark.CellValue => typeof value === 'number' ? value : typeof value === 'boolean' ? (value ? 'Oui' : 'Non') : FotionMark.formulaPlain(value) || null;
/** A formula or rollup as filters, sorts and totals read it: a number, an ISO date or a text; empty when it fails. */
export function computedCell(host: DatabaseHost, row: Page, property: Property): FotionMark.CellValue {
  try {
    return cellOf(property.type === 'rollup' ? rollupValue(host, row, property) : evaluate(host, row, property));
  } catch (error) { if (error instanceof FotionMark.FormulaError) return null; throw error; }
}

/** Writes the other side of a two-way relation from this side's links (a no-op for a one-way relation). */
export function mirror(host: DatabaseHost, databaseId: string, propertyId: string) {
  const pages = host.pages(), source = pages.find(p => p.id === databaseId), property = schemaOf(source).find(p => p.id === propertyId);
  const other = pages.find(p => p.id === property?.target), reciprocal = schemaOf(other).find(p => p.id === property?.reciprocal);
  if (!property || !other || !reciprocal) return;
  const changes = FotionMark.mirrorRelation(property, pages.filter(p => p.parent === databaseId && !p.template), pages.filter(p => p.parent === other.id && !p.template), reciprocal);
  for (const [id, list] of changes) {
    const row = pages.find(p => p.id === id); if (!row) continue;
    const values = { ...row.values }; if (list.length) values[reciprocal.id] = list; else delete values[reciprocal.id];
    host.update(id, { values });
  }
}

/** Notion's relation menu: search the rows of the target database, ✓ on the linked ones; a click links or unlinks. */
function relationMenu(anchor: HTMLElement, target: Target) {
  openPopover(anchor, 'relation-menu', box => {
    const search = el('input', 'database-menu-input'); search.placeholder = 'Rechercher une page…'; search.setAttribute('aria-label', 'Rechercher une page liée');
    const list = el('div', 'database-relation-list');
    const current = () => { const { row, property } = fresh(target); const value = property && FotionMark.readCell(property, row?.values?.[property.id]); return Array.isArray(value) ? value as string[] : []; };
    const draw = () => {
      const { property } = fresh(target), linked = current(), query = normalizeSearch(search.value.trim());
      const rows = target.host.pages().filter(page => page.parent === property?.target && !page.trashed && !page.template && normalizeSearch(page.title).includes(query));
      list.replaceChildren(...rows.map(page => {
        const on = linked.includes(page.id), button = el('button', 'kit-menu-item'); button.type = 'button'; button.setAttribute('role', 'menuitemcheckbox'); button.setAttribute('aria-checked', String(on));
        button.append(`${page.icon || '📄'} ${page.title || 'Sans titre'}`, el('span', 'database-menu-check', on ? '✓' : ''));
        button.addEventListener('click', () => {
          const { database, row, property: p } = fresh(target);
          if (database && row && p) { store(target.host, database, row, p, FotionMark.writeCell(p, on ? current().filter(id => id !== page.id) : [...current(), page.id])); mirror(target.host, database.id, p.id); }
          draw();
        });
        return button;
      }));
      if (!rows.length) list.append(el('div', 'database-empty', 'Aucune page'));
    };
    search.addEventListener('input', draw);
    box.append(search, list); draw();
  });
}

/** Notion's files menu: the files with ×, « Importer un fichier » into the vault, or a pasted link. */
function filesMenu(anchor: HTMLElement, target: Target) {
  openPopover(anchor, 'files-menu', function draw(box) {
    box.replaceChildren();
    const current = () => { const { row, property } = fresh(target); const value = property && FotionMark.readCell(property, row?.values?.[property.id]); return Array.isArray(value) ? value as string[] : []; };
    const set = (list: string[]) => { const { database, row, property } = fresh(target); if (database && row && property) store(target.host, database, row, property, FotionMark.writeCell(property, list)); draw(box); };
    for (const source of current()) {
      const line = el('div', 'database-rule'), remove = el('button', 'database-rule-remove', '×'); remove.type = 'button';
      const { name } = FotionMark.fileLink(source); remove.setAttribute('aria-label', `Retirer ${name}`);
      remove.addEventListener('click', () => set(current().filter(s => s !== source)));
      line.append(el('span', 'database-rule-name', name), remove); box.append(line);
    }
    const picker = el('input'); picker.type = 'file'; picker.hidden = true; picker.multiple = true;
    picker.addEventListener('change', async () => {
      const added: string[] = [];
      for (const file of picker.files ?? []) { try { added.push((await upload(file)).path); } catch (error) { box.append(el('div', 'database-missing', (error as Error).message)); } }
      if (added.length) set([...current(), ...added]);
    });
    const importer = el('button', 'kit-menu-item', 'Importer un fichier'); importer.type = 'button'; importer.addEventListener('click', () => picker.click());
    const link = el('input', 'database-menu-input'); link.placeholder = 'Coller un lien https://…'; link.setAttribute('aria-label', 'Lien du fichier');
    link.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      const { property } = fresh(target);
      if (property && FotionMark.writeCell(property, [link.value]) !== undefined) set([...current(), link.value.trim()]); else link.setAttribute('aria-invalid', 'true');
    });
    box.append(el('div', 'popover-divider'), importer, picker, link);
  });
}

/** `2026-11-20` → « 20 novembre 2026 », as Notion shows a date property. */
export const formatDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const localToday = () => new Date().toLocaleDateString('sv-SE');
export const monthNames = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
/** `2026-11` moved by `delta` months. */
export const stepMonth = (month: string, delta: number) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7); };
/** The day weeks start on, a setting of this browser (Paramètres): 1 Monday (default), 0 Sunday. */
export const weekStart = () => { try { return localStorage.getItem('fotion-week-start') === 'sunday' ? 0 : 1; } catch { return 1; } };
/** How many days a date is after the start of its week. */
export const dayInWeek = (weekday: number) => (weekday - weekStart() + 7) % 7;
/** Weekday names in grid order, from French names listed Monday first. */
export const weekdays = (mondayFirst: string[]) => weekStart() === 1 ? mondayFirst : [mondayFirst[6], ...mondayFirst.slice(0, 6)];
/** The 42 days (six weeks, from the week's first day) of a month grid, as ISO days. */
export function monthDays(month: string) {
  const [y, m] = month.split('-').map(Number), first = new Date(Date.UTC(y, m - 1, 1)), start = Date.UTC(y, m - 1, 1 - dayInWeek(first.getUTCDay()));
  return Array.from({ length: 42 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** Notion's date menu: typed date, month grid (Monday first, today and the chosen day marked), « Effacer ». */
export function datePicker(anchor: HTMLElement, target: Target) {
  openPopover(anchor, 'date-picker', box => {
    const stored = () => { const { row, property } = fresh(target); const value = property && FotionMark.readCell(property, row?.values?.[property.id]); return typeof value === 'string' ? value : ''; };
    const ends = () => FotionMark.dateEnds(stored());
    const current = () => ends().start.slice(0, 10), last = () => ends().end.slice(0, 10);
    // « Inclure l'heure »: the value becomes `2026-11-20T14:30` (local time); picking a day keeps the time.
    let withTime = ends().start.length > 10, time = ends().start.slice(11, 16) || '09:00', endTime = ends().end.slice(11, 16) || '10:00';
    // « Date de fin »: the value becomes an interval; the grid then sets its start, then its end.
    let ranged = ends().ranged, picking: 'start' | 'end' = 'start';
    const write = (value: string) => { const { database, row, property } = fresh(target); if (database && row && property) store(target.host, database, row, property, FotionMark.writeCell(property, value)); };
    const set = (day: string, end = last() || day) => {
      if (!day) { write(''); return; }
      const from = withTime ? `${day}T${time}` : day, to = withTime ? `${end}T${endTime}` : end;
      // An end before the start follows it: an interval never runs backwards.
      write(ranged ? `${from}/${to < from ? from : to}` : from);
    };
    let month = (current() || localToday()).slice(0, 7);
    const dayField = (label: string, value: string) => { const input = el('input', 'database-menu-input'); input.setAttribute('aria-label', label); input.placeholder = 'AAAA-MM-JJ'; input.value = value; return input; };
    const clockField = (label: string, value: string) => { const input = el('input', 'database-menu-input date-picker-time'); input.type = 'time'; input.setAttribute('aria-label', label); input.value = value; input.hidden = !withTime; return input; };
    const field = dayField('Date', current()), clock = clockField('Heure', time);
    clock.addEventListener('change', () => { if (!clock.value) return; time = clock.value; set(current() || localToday()); });
    const fields = el('div', 'date-picker-fields'); fields.append(field, clock);
    const endField = dayField('Date de fin', last()), endClock = clockField('Heure de fin', endTime);
    endClock.addEventListener('change', () => { if (!endClock.value) return; endTime = endClock.value; set(current() || localToday()); });
    const endFields = el('div', 'date-picker-fields'); endFields.append(endField, endClock);
    field.addEventListener('focus', () => { picking = 'start'; }); endField.addEventListener('focus', () => { picking = 'end'; });
    endField.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const { property } = fresh(target), day = endField.value.trim();
      if (!property || day.length !== 10 || FotionMark.writeCell(property, day) === undefined || day < current()) { endField.setAttribute('aria-invalid', 'true'); return; }
      set(current() || day, day); closePopover();
    });
    const switchButton = (text: string, on: () => boolean, flip: () => void) => {
      const button = el('button', 'kit-menu-item date-picker-toggle'); button.type = 'button'; button.setAttribute('role', 'switch');
      const paint = () => { button.setAttribute('aria-checked', String(on())); button.replaceChildren(text, el('span', `date-picker-switch${on() ? ' on' : ''}`)); };
      button.addEventListener('click', () => { flip(); paint(); if (current()) set(current()); refresh(); }); paint(); return button;
    };
    const refresh = () => { field.value = current(); endField.value = last(); clock.hidden = endClock.hidden = !withTime; if (ranged) fields.after(endFields); else endFields.remove(); draw(); };
    const endToggle = switchButton('Date de fin', () => ranged, () => { ranged = !ranged; picking = ranged && current() ? 'end' : 'start'; });
    const toggle = switchButton('Inclure l’heure', () => withTime, () => { withTime = !withTime; });
    field.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const { property } = fresh(target); const day = field.value.trim();
      if (!day) { set(''); closePopover(); return; }
      if (property && !day.includes('/') && FotionMark.writeCell(property, day) !== undefined) {
        // A typed time (`2026-11-20T14:30`) is kept as typed.
        if (day.length > 10) { withTime = true; time = day.slice(11, 16); }
        set(day.slice(0, 10)); closePopover();
      } else field.setAttribute('aria-invalid', 'true');
    });
    const head = el('div', 'date-picker-head'), grid = el('div', 'date-picker-grid');
    const step = (delta: number) => { month = stepMonth(month, delta); draw(); };
    function draw() {
      const navigation = (label: string, text: string, action: () => void) => { const b = el('button', 'date-picker-nav', text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', action); return b; };
      head.replaceChildren(el('span', 'date-picker-month', monthNames(month)), navigation('Aujourd’hui', 'Aujourd’hui', () => { month = localToday().slice(0, 7); draw(); }), navigation('Mois précédent', '‹', () => step(-1)), navigation('Mois suivant', '›', () => step(1)));
      grid.replaceChildren(...weekdays(['lu', 'ma', 'me', 'je', 've', 'sa', 'di']).map(day => el('span', 'date-picker-weekday', day)));
      const chosen = current(), until = last(), today = localToday();
      for (const day of monthDays(month)) {
        const button = el('button', 'date-picker-day', String(Number(day.slice(8)))); button.type = 'button';
        button.setAttribute('aria-label', formatDay(day));
        button.classList.toggle('outside', day.slice(0, 7) !== month); button.classList.toggle('today', day === today);
        if (day === chosen || (ranged && day === until)) button.setAttribute('aria-pressed', 'true');
        button.classList.toggle('between', ranged && !!chosen && day > chosen && day < until);
        button.addEventListener('click', () => {
          if (!ranged) { set(day); closePopover(); return; }
          // The first click sets the start, the second the end; a day before the start becomes the new start.
          if (picking === 'start' || !current() || day < current()) { set(day); picking = 'end'; refresh(); } else { set(current(), day); closePopover(); }
        });
        grid.append(button);
      }
    }
    const clear = el('button', 'kit-menu-item', 'Effacer'); clear.type = 'button';
    clear.addEventListener('click', () => { set(''); closePopover(); });
    box.append(fields, ...(ranged ? [endFields] : []), head, grid, el('div', 'popover-divider'), endToggle, toggle, clear); draw();
  });
}

/** `2026-11-21T10:42:00Z` → « 21 novembre 2026 11:42 », as Notion shows a last edited time. */
export const formatDateTime = (iso: string) => `${formatDay(new Date(iso).toLocaleDateString('sv-SE'))} ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

/** The editor of one value, for a table cell, a board card or the properties of an open row. */
export function valueEditor(host: DatabaseHost, database: Page, row: Page, property: Property, options: { placeholder?: string; wrap?: boolean } = {}) {
  // Computed from the file, never edited.
  if (property.type === 'created' || property.type === 'edited' || property.type === 'unique-id') {
    const stored = FotionMark.readCell(property, row.values?.[property.id]);
    const text = property.type === 'edited' ? (row.updated ? formatDateTime(row.updated) : '') : property.type === 'created' ? (row.created ? formatDateTime(row.created) : '') : typeof stored === 'number' ? FotionMark.formatUniqueId(property, stored) : '';
    const value = el('div', 'database-value database-value-computed', text); value.setAttribute('aria-label', `${property.name} de ${row.title || 'Sans titre'}`);
    value.setAttribute('aria-readonly', 'true'); value.title = property.type === 'edited' ? 'Calculée : date du dernier enregistrement du fichier' : property.type === 'created' ? 'Notée à la création de la page' : 'Calculé : numéro donné à la création'; return value;
  }
  if (property.type === 'button') {
    const wrap = el('div', 'database-value'), run = el('button', 'database-button', property.name); run.type = 'button';
    run.setAttribute('aria-label', `${property.name} de ${row.title || 'Sans titre'}`); run.dataset.runs = `${row.id} ${property.id}`;
    const here = () => run.isConnected ? run : [...document.querySelectorAll<HTMLElement>('.database-button')].find(other => other.dataset.runs === run.dataset.runs) ?? run;
    run.addEventListener('click', () => void import('./button-actions').then(module => module.runProperty(host, database.id, property, row.id, here)));
    wrap.append(run); return wrap;
  }
  const stored = row.values?.[property.id], value = FotionMark.readCell(property, stored);
  const label = `${property.name} de ${row.title || 'Sans titre'}`;
  if (value === undefined) {
    // A value of another type (written by hand, by Obsidian) is kept and shown as such; a click opens the column's
    // editor, empty, so it can be replaced (FN-201).
    const kept = el('button', 'database-value database-value-invalid', String(Array.isArray(stored) ? stored.join(', ') : stored)); kept.type = 'button';
    kept.title = 'Valeur conservée : elle ne correspond pas au type de la propriété. Cliquez pour la remplacer.';
    kept.setAttribute('aria-label', `${label} : valeur invalide « ${kept.textContent} », cliquez pour la remplacer`);
    kept.addEventListener('click', () => {
      const values = { ...(row.values ?? {}) }; delete values[property.id];
      const editor = valueEditor(host, database, { ...row, values }, property, options);
      kept.replaceWith(editor);
      (editor.matches('input, textarea, button') ? editor : editor.querySelector<HTMLElement>('input, textarea, button'))?.focus();
      if (editor.matches('button.database-tags')) editor.click();
    });
    return kept;
  }
  if (property.type === 'checkbox') {
    const wrap = el('div', 'database-value database-value-checkbox'), box = el('input'); box.type = 'checkbox'; box.checked = value === true; box.setAttribute('aria-label', label);
    box.addEventListener('change', () => store(host, database, row, property, FotionMark.writeCell(property, box.checked)));
    wrap.append(box); return wrap;
  }
  if (choice(property.type)) {
    const tags = el('button', 'database-value database-tags'); tags.type = 'button'; tags.setAttribute('aria-label', label);
    for (const name of FotionMark.optionNames(value)) tags.append(pill(property, name));
    if (!tags.childElementCount && options.placeholder) tags.append(el('span', 'database-empty', options.placeholder));
    tags.addEventListener('click', () => optionPicker(tags, { host, database: database.id, row: row.id, property: property.id }));
    return tags;
  }
  if (property.type === 'rollup') {
    const text = rollupText(host, row, property), cell = el('div', 'database-value database-value-computed', text);
    cell.setAttribute('aria-readonly', 'true'); cell.title = 'Calculé à partir des pages liées';
    if (!property.rollup) cell.append(el('span', 'database-empty', 'Configurez l’agrégation dans le menu de la propriété'));
    cell.setAttribute('aria-label', label); return cell;
  }
  if (property.type === 'formula') {
    const cell = el('div', 'database-value database-value-computed', formulaText(host, row, property));
    cell.setAttribute('aria-readonly', 'true'); cell.title = 'Calculé par la formule de la propriété';
    if (!property.formula?.trim()) cell.append(el('span', 'database-empty', 'Écrivez la formule dans le menu de la propriété'));
    cell.setAttribute('aria-label', label); return cell;
  }
  if (property.type === 'relation') {
    const wrap = el('div', 'database-value database-files'); wrap.setAttribute('aria-label', label);
    if (!property.target) wrap.append(el('span', 'database-empty', 'Choisissez la base liée dans le menu de la propriété'));
    for (const id of Array.isArray(value) ? value as string[] : []) {
      const page = host.pages().find(p => p.id === id && !p.trashed);
      const link = el('button', 'database-file database-relation', page ? `${page.icon || '📄'} ${page.title || 'Sans titre'}` : 'Page introuvable'); link.type = 'button';
      if (page) link.addEventListener('click', () => host.open(page.id)); else link.disabled = true;
      wrap.append(link);
    }
    if (property.target) {
      const edit = el('button', 'database-files-edit', '+'); edit.type = 'button'; edit.setAttribute('aria-label', `Modifier ${label}`);
      edit.addEventListener('click', () => relationMenu(edit, { host, database: database.id, row: row.id, property: property.id }));
      wrap.append(edit);
    }
    return wrap;
  }
  if (property.type === 'files') {
    const wrap = el('div', 'database-value database-files'); wrap.setAttribute('aria-label', label);
    for (const source of Array.isArray(value) ? value as string[] : []) {
      const { href, name } = FotionMark.fileLink(source), link = el('a', 'database-file', name);
      link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer';
      // An image shows as a thumbnail, its name kept for screen readers and the tooltip.
      if (FotionMark.isImageFile(source)) { const img = el('img', 'database-file-thumb'); img.src = href; img.alt = name; img.referrerPolicy = 'no-referrer'; link.replaceChildren(img); link.title = name; link.classList.add('database-file-image'); }
      wrap.append(link);
    }
    const edit = el('button', 'database-files-edit', '+'); edit.type = 'button'; edit.setAttribute('aria-label', `Modifier ${label}`);
    edit.addEventListener('click', () => filesMenu(edit, { host, database: database.id, row: row.id, property: property.id }));
    wrap.append(edit); return wrap;
  }
  if (property.type === 'date') {
    const button = el('button', 'database-value database-date', typeof value === 'string' ? FotionMark.formatDateValue(value, property.dateFormat) : ''); button.type = 'button'; button.setAttribute('aria-label', label);
    if (value === null && options.placeholder) button.append(el('span', 'database-empty', options.placeholder));
    button.addEventListener('click', () => datePicker(button, { host, database: database.id, row: row.id, property: property.id }));
    return button;
  }
  // « Retour à la ligne »: a text grows on several lines (a textarea answers the same calls an input does here).
  const input = (options.wrap && property.type === 'text' ? el('textarea', 'database-value database-input database-wrap') : el('input', 'database-value database-input')) as HTMLInputElement;
  input.setAttribute('aria-label', label);
  if (options.placeholder) input.placeholder = options.placeholder;
  const shown = value === null ? '' : String(value);
  input.value = shown;
  let visual: HTMLElement | undefined;
  if (property.type === 'number') {
    input.inputMode = 'decimal';
    // Shown in its format; the plain number comes back while it is edited.
    const formatted = typeof value === 'number' ? FotionMark.formatNumber(value, property.format) : shown;
    input.value = formatted;
    input.addEventListener('focus', () => { input.value = shown; });
    input.addEventListener('blur', () => { if (input.value === shown) input.value = formatted; });
    // « Afficher comme » Barre or Anneau: the value, then how much of divideBy it fills.
    if (typeof value === 'number' && property.display) {
      const percent = Math.round(FotionMark.numberShare(value, property) * 100);
      visual = el('span', `database-number-${property.display}`); visual.style.setProperty('--share', `${percent}%`);
      visual.setAttribute('role', 'meter'); visual.setAttribute('aria-valuenow', String(percent)); visual.setAttribute('aria-valuemin', '0'); visual.setAttribute('aria-valuemax', '100');
      visual.setAttribute('aria-label', `${label} : ${percent} %`);
    }
  }
  if (property.type === 'email') input.type = 'email';
  if (property.type === 'url') input.type = 'url';
  input.addEventListener('change', () => store(host, database, row, property, FotionMark.writeCell(property, input.value)));
  input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); input.blur(); } if (event.key === 'Escape') { input.value = shown; input.blur(); } });
  if (visual) { const wrap = el('div', 'database-value-visual'); wrap.append(input, visual); return wrap; }
  // A URL, e-mail or phone gets Notion's action: ↗ opens the site, the mail or the call.
  const href = typeof value === 'string' ? FotionMark.contactHref(property.type, value) : undefined;
  if (!href) return input;
  const wrap = el('div', 'database-value-link'), link = el('a', 'database-link-action', '↗');
  link.href = href; link.setAttribute('aria-label', `Ouvrir ${label}`);
  if (property.type === 'url') { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  wrap.append(input, link); return wrap;
}

/**
 * Numbers the rows of a database that lack a unique ID (trashed included, so a restored row never collides).
 * shortcut: oldest save first stands in for creation order, which the vault does not record; use it once pages carry a creation date.
 */
function numberRows(host: DatabaseHost, databaseId: string, raw: unknown) {
  const rows = host.pages().filter(page => page.parent === databaseId && !page.template).sort((a, b) => (a.created ?? a.updated).localeCompare(b.created ?? b.updated));
  const { database, values } = FotionMark.assignUniqueIds(raw, rows);
  host.update(databaseId, { database });
  for (const [id, rowValues] of values) host.update(id, { values: rowValues });
}

/** Rewrites every row after a type change; values that cannot convert are left as they are. */
function changeType(host: DatabaseHost, database: Page, property: Property, type: PropertyType) {
  const names = new Set<string>();
  for (const row of host.pages().filter(page => page.parent === database.id)) {
    if (!(property.id in (row.values ?? {}))) continue;
    const converted = FotionMark.convertValue(row.values![property.id], type);
    if (converted === undefined) continue;
    FotionMark.optionNames(converted).forEach(name => names.add(name));
    const values = { ...row.values }; if (converted === null) delete values[property.id]; else values[property.id] = converted;
    host.update(row.id, { values }, true);
  }
  const options = choice(type) ? [...property.options] : [];
  if (choice(type)) for (const name of names) if (!options.some(o => o.name === name)) options.push({ name, color: FotionMark.nextOptionColor(options) });
  const raw = FotionMark.updateProperty(database.database, property.id, { type, ...(choice(type) ? { options } : {}) });
  if (type === 'unique-id') numberRows(host, database.id, raw); else host.update(database.id, { database: raw });
}

/** Notion's property menu: name, type (with conversion), « Masquer dans la vue » when opened from a view, and deletion. */
export function propertyMenu(anchor: HTMLElement, host: DatabaseHost, databaseId: string, propertyId: string, onHide?: () => void) {
  openPopover(anchor, 'property-menu', box => {
    const { database, property } = fresh({ host, database: databaseId, property: propertyId });
    if (!database || !property) return;
    const name = el('input', 'database-menu-input'); name.value = property.name; name.setAttribute('aria-label', 'Nom de la propriété');
    const rename = () => { const { database: db, property: p } = fresh({ host, database: databaseId, property: propertyId }); const value = name.value.trim(); if (!db || !p || !value || value === p.name) return;
      // The formulas that use this property follow its new name.
      let raw = FotionMark.updateProperty(db.database, p.id, { name: value });
      for (const other of schemaOf(db)) if (other.formula) { const formula = FotionMark.renameInFormula(other.formula, p.name, value); if (formula !== other.formula) raw = FotionMark.updateProperty(raw, other.id, { formula }); }
      // So do those reading it from a linked page, when no other database has a property of that name: it can only be this one.
      const bases = host.pages().filter(page => FotionMark.readDatabase(page.database));
      const only = !bases.some(base => schemaOf(base).some(other => other.name === p.name && (base.id !== db.id || other.id !== p.id)));
      for (const base of only ? bases : []) {
        let next = base.id === db.id ? raw : base.database;
        for (const other of schemaOf({ ...base, database: next })) if (other.formula) { const formula = FotionMark.renameInFormula(other.formula, p.name, value, true); if (formula !== other.formula) next = FotionMark.updateProperty(next, other.id, { formula }); }
        if (base.id === db.id) raw = next as typeof raw; else if (next !== base.database) host.update(base.id, { database: next });
      }
      host.update(db.id, { database: raw }); };
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { rename(); closePopover(); } });
    name.addEventListener('blur', rename);
    box.append(name, el('div', 'popover-heading', 'Type'));
    for (const type of FotionMark.propertyTypes) {
      const label = el('span', 'database-menu-label'); label.append(el('span', 'database-type-icon', typeIcons[type]), typeLabels[type]);
      if (type === property.type) label.append(el('span', 'database-menu-check', '✓'));
      const button = item(label, () => {
        if (type === property.type) { closePopover(); return; }
        // Before a conversion that would lose values or leave some unreadable, say how many and ask (FN-173).
        const rows = host.pages().filter(page => page.parent === database.id && property.id in (page.values ?? {}));
        const { kept, lost } = FotionMark.conversionPreview(rows.map(row => row.values![property.id]), type);
        if (!kept && !lost) { changeType(host, database, property, type); closePopover(); return; }
        box.replaceChildren(el('div', 'popover-heading', `${typeLabels[property.type]} → ${typeLabels[type]}`));
        const note = el('p', 'database-menu-note');
        note.textContent = [lost ? `${lost} valeur${lost > 1 ? 's' : ''} à plusieurs options n’en garder${lost > 1 ? 'ont' : 'a'} qu’une.` : '', kept ? `${kept} valeur${kept > 1 ? 's' : ''} ne se lit${kept > 1 ? 'ent' : ''} pas comme ${typeLabels[type].toLowerCase()} : conservée${kept > 1 ? 's' : ''} telle${kept > 1 ? 's' : ''} quelle${kept > 1 ? 's' : ''}, à corriger.` : ''].filter(Boolean).join(' ');
        box.append(note);
        box.append(item('Convertir quand même', () => { changeType(host, database, property, type); closePopover(); }), item('Annuler', () => closePopover()));
      });
      button.setAttribute('aria-label', typeLabels[type]); box.append(button);
    }
    if (property.type === 'relation') {
      // The related database: any database page but this one's rows.
      box.append(el('div', 'popover-heading', 'Base liée'));
      for (const page of host.pages().filter(p => !p.trashed && FotionMark.readDatabase(p.database))) {
        const label = el('span', 'database-menu-label', `${page.icon || '🗃️'} ${page.title || 'Sans titre'}`);
        if (page.id === property.target) label.append(el('span', 'database-menu-check', '✓'));
        const choose = item(label, () => { host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { target: page.id, reciprocal: '' }) }); closePopover(); });
        choose.setAttribute('aria-label', `Lier à ${page.title || 'Sans titre'}`); box.append(choose);
      }
      // « Afficher dans … »: a relation property in the other database, kept in step with this one.
      const other = host.pages().find(p => p.id === property.target);
      if (other && other.id !== database.id) {
        const on = schemaOf(other).some(p => p.id === property.reciprocal);
        const toggle = item(el('span', 'database-menu-label', `Afficher dans ${other.title || 'Sans titre'}`), () => {
          if (on) {
            host.update(other.id, { database: FotionMark.removeProperty(other.database, property.reciprocal!) });
            host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { reciprocal: '' }) });
          } else {
            const name = database.title || 'Relation', id = FotionMark.newPropertyId(name, schemaOf(other).map(p => p.id));
            host.update(other.id, { database: FotionMark.addProperty(other.database, { id, name, type: 'relation', target: database.id, reciprocal: property.id }) });
            host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { reciprocal: id }) });
            mirror(host, database.id, property.id);
          }
          closePopover();
        });
        toggle.setAttribute('role', 'menuitemcheckbox'); toggle.setAttribute('aria-checked', String(on)); toggle.querySelector('span')!.append(el('span', 'database-menu-check', on ? '✓' : ''));
        box.append(toggle);
      }
    }
    if (property.type === 'rollup') {
      // Notion's rollup setup: the relation, the property of the related pages, then what to show.
      const setup = property.rollup ?? { relation: '', property: 'title', calc: 'original' };
      const save = (patch: Partial<typeof setup>) => { const { database: db } = fresh({ host, database: databaseId, property: propertyId }); if (db) host.update(db.id, { database: FotionMark.updateProperty(db.database, propertyId, { rollup: { ...setup, ...patch } }) }); propertyMenu(anchor, host, databaseId, propertyId, onHide); };
      const choice = (label: string, chosen: boolean, aria: string, action: () => void) => { const text = el('span', 'database-menu-label', label); if (chosen) text.append(el('span', 'database-menu-check', '✓')); const b = item(text, action); b.setAttribute('aria-label', aria); box.append(b); };
      box.append(el('div', 'popover-heading', 'Relation'));
      for (const relation of schemaOf(database).filter(p => p.type === 'relation')) choice(relation.name, relation.id === setup.relation, `Relation ${relation.name}`, () => save({ relation: relation.id, property: 'title', calc: 'original' }));
      const other = host.pages().find(p => p.id === schemaOf(database).find(r => r.id === setup.relation)?.target);
      if (other) {
        const targets = [{ id: 'title', name: 'Nom', type: 'text' as const, options: [] }, ...schemaOf(other).filter(p => p.type !== 'rollup' && p.type !== 'button')];
        box.append(el('div', 'popover-heading', 'Propriété'));
        for (const target of targets) choice(target.name, target.id === setup.property, `Propriété ${target.name}`, () => save({ property: target.id, calc: 'original' }));
        const target = targets.find(p => p.id === setup.property);
        box.append(el('div', 'popover-heading', 'Calculer'));
        choice('Afficher l’original', setup.calc === 'original', 'Calcul Afficher l’original', () => save({ calc: 'original' }));
        for (const calc of target ? FotionMark.calculationsFor(target.id === 'title' ? 'title' : target.type) : []) choice(calcLabels[calc][0], setup.calc === calc, `Calcul ${calcLabels[calc][0]}`, () => save({ calc }));
      }
    }
    if (property.type === 'formula') {
      const field = el('textarea', 'database-menu-input database-formula-input'); field.rows = 3; field.spellcheck = false; field.value = property.formula ?? ''; field.placeholder = 'prop("Prix") * 1.2'; field.setAttribute('aria-label', 'Formule');
      const problem = el('p', 'database-menu-note database-menu-danger'); problem.setAttribute('role', 'alert'); problem.hidden = true;
      const save = () => {
        const { database: db } = fresh({ host, database: databaseId, property: propertyId }); if (!db) return;
        const error = field.value.trim() ? FotionMark.formulaProblem(field.value, schemaOf(db)) : undefined;
        problem.hidden = !error; problem.textContent = error ? `${error.message}${error.at === undefined ? '' : ` (caractère ${error.at + 1})`}` : ''; field.setAttribute('aria-invalid', String(!!error));
        if (error) { field.focus(); if (error.at !== undefined) field.setSelectionRange(error.at, error.at); return; }
        host.update(db.id, { database: FotionMark.updateProperty(db.database, propertyId, { formula: field.value.trim() }) }); closePopover();
      };
      // What can be written at the caret: ↓ and ↑ choose, Tab or Enter on a choice writes it; Enter alone saves.
      const choices = el('div', 'database-formula-choices'); choices.setAttribute('role', 'listbox'); choices.id = `formula-${crypto.randomUUID()}`; field.setAttribute('aria-controls', choices.id);
      let found = FotionMark.completeFormula('', 0, []), active = -1;
      const mark = (index: number) => {
        active = index; [...choices.children].forEach((line, i) => line.setAttribute('aria-selected', String(i === index)));
        const line = choices.children[index]; line?.scrollIntoView({ block: 'nearest' }); if (line) field.setAttribute('aria-activedescendant', line.id); else field.removeAttribute('aria-activedescendant');
      };
      const write = (index: number) => {
        const choice = found.choices[index]; if (!choice) return;
        const at = found.from + choice.caret; field.setRangeText(choice.insert, found.from, field.selectionStart); field.focus(); field.setSelectionRange(at, at); suggest();
      };
      const suggest = () => {
        const { database: db } = fresh({ host, database: databaseId, property: propertyId });
        found = FotionMark.completeFormula(field.value, field.selectionStart, schemaOf(db).filter(p => p.id !== propertyId && p.type !== 'button'));
        choices.replaceChildren(...found.choices.map((choice, index) => {
          const line = el('button', 'kit-menu-item database-formula-choice'); line.type = 'button'; line.id = `${choices.id}-${index}`; line.tabIndex = -1; line.setAttribute('role', 'option');
          line.append(el('span', 'database-formula-name', choice.label), el('span', 'database-formula-help', choice.help)); line.addEventListener('click', () => write(index)); return line;
        }));
        mark(-1);
      };
      field.addEventListener('input', suggest); field.addEventListener('click', suggest);
      field.addEventListener('keyup', event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) suggest(); });
      field.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' && found.choices.length) { event.preventDefault(); mark(Math.min(active + 1, found.choices.length - 1)); }
        else if (event.key === 'ArrowUp' && active >= 0) { event.preventDefault(); mark(active - 1); }
        // Without a word begun or a choice made, Tab leaves the field as anywhere else.
        else if (event.key === 'Tab' && !event.shiftKey && found.choices.length && (active >= 0 || found.from < field.selectionStart)) { event.preventDefault(); write(Math.max(0, active)); }
        else if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (active >= 0) write(active); else save(); }
      });
      box.append(el('div', 'popover-heading', 'Formule'), field, problem, item('Enregistrer la formule', save), choices);
      suggest();
    }
    if (property.type === 'button') box.append(item('Modifier les actions…', () => void import('./button-actions').then(module => module.buttonMenu(anchor, host, databaseId, propertyId))));
    if (property.type === 'unique-id') {
      const prefix = el('input', 'database-menu-input'); prefix.placeholder = 'Préfixe (ex. TÂCHE sans accent)'; prefix.value = property.prefix ?? ''; prefix.setAttribute('aria-label', 'Préfixe de l’ID');
      prefix.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        const value = prefix.value.trim();
        if (value && !FotionMark.uniquePrefix.test(value)) { prefix.setAttribute('aria-invalid', 'true'); return; }
        const { database: db } = fresh({ host, database: databaseId, property: propertyId });
        if (db) host.update(db.id, { database: FotionMark.updateProperty(db.database, propertyId, { prefix: value }) });
        closePopover();
      });
      box.append(el('div', 'popover-heading', 'Préfixe'), prefix);
    }
    if (property.type === 'date') {
      box.append(el('div', 'popover-heading', 'Format de date'));
      for (const [format, text] of [['full', 'Complet'], ['dmy', 'Jour/Mois/Année'], ['ymd', 'Année/Mois/Jour'], ['relative', 'Relatif']] as const) {
        const label = el('span', 'database-menu-label', text);
        if (format === (property.dateFormat ?? 'full')) label.append(el('span', 'database-menu-check', '✓'));
        box.append(item(label, () => { host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { dateFormat: format }) }); closePopover(); }));
      }
    }
    if (property.type === 'number') {
      box.append(el('div', 'popover-heading', 'Afficher comme'));
      for (const [display, text] of [['number', 'Nombre'], ['bar', 'Barre'], ['ring', 'Anneau']] as const) {
        const label = el('span', 'database-menu-label', text);
        if (display === (property.display ?? 'number')) label.append(el('span', 'database-menu-check', '✓'));
        box.append(item(label, () => { host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { display }) }); closePopover(); }));
      }
      if (property.display) {
        const divide = el('input', 'database-menu-input'); divide.inputMode = 'decimal'; divide.value = String(property.divideBy ?? 100); divide.setAttribute('aria-label', 'Diviser par');
        divide.addEventListener('keydown', event => {
          if (event.key !== 'Enter') return;
          const n = Number(divide.value.replace(',', '.'));
          if (!(n > 0) || !Number.isFinite(n)) { divide.setAttribute('aria-invalid', 'true'); return; }
          const { database: db } = fresh({ host, database: databaseId, property: propertyId });
          if (db) host.update(db.id, { database: FotionMark.updateProperty(db.database, propertyId, { divideBy: n }) });
          closePopover();
        });
        box.append(el('div', 'popover-heading', 'Diviser par'), divide);
      }
      box.append(el('div', 'popover-heading', 'Format du nombre'));
      for (const [format, text] of numberFormatLabels) {
        const label = el('span', 'database-menu-label', text);
        if (format === (property.format ?? 'number')) label.append(el('span', 'database-menu-check', '✓'));
        box.append(item(label, () => { host.update(database.id, { database: FotionMark.updateProperty(database.database, property.id, { format }) }); closePopover(); }));
      }
    }
    box.append(el('div', 'popover-divider'));
    if (onHide) box.append(item('Masquer dans la vue', () => { closePopover(); onHide(); }));
    box.append(item('Supprimer la propriété', () => { const { database: db } = fresh({ host, database: databaseId, property: propertyId }); if (db) host.update(db.id, { database: FotionMark.removeProperty(db.database, propertyId) }); closePopover(); }, 'database-menu-danger'));
  });
}

/** « + » : choose a type; the property is named after it, like Notion. */
export function addPropertyMenu(anchor: HTMLElement, host: DatabaseHost, databaseId: string, onAdded?: (id: string) => void) {
  openPopover(anchor, 'property-menu', box => {
    box.append(el('div', 'popover-heading', 'Type'));
    for (const type of FotionMark.propertyTypes) {
      const label = el('span', 'database-menu-label'); label.append(el('span', 'database-type-icon', typeIcons[type]), typeLabels[type]);
      const button = item(label, () => {
        const database = host.pages().find(page => page.id === databaseId); if (!database) return;
        const taken = schemaOf(database), used = new Set(taken.map(p => p.name));
        let name = typeLabels[type];
        for (let n = 2; used.has(name); n++) name = `${typeLabels[type]} ${n}`;
        const id = FotionMark.newPropertyId(name, taken.map(p => p.id));
        const raw = FotionMark.addProperty(database.database, { id, name, type });
        if (type === 'unique-id') numberRows(host, database.id, raw); else host.update(database.id, { database: raw });
        onAdded?.(id);
        closePopover();
      });
      button.setAttribute('aria-label', typeLabels[type]); box.append(button);
    }
  });
}

/** Notion's properties under the title of an open row: icon and name (menu), value editor, then « Ajouter une propriété ». */
export function renderProperties(container: HTMLElement, host: DatabaseHost, row: Page) {
  if ((document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) && container.contains(document.activeElement)) return;
  container.replaceChildren();
  const database = databaseOf(row, host.pages());
  if (!database) return;
  // Notion's banner on a template: what is typed here goes into every page made from it.
  if (row.template) { const banner = el('div', 'database-template-banner', `Vous modifiez un modèle de ${database.title || 'Sans titre'}`); banner.setAttribute('role', 'note'); container.append(banner); }
  for (const property of schemaOf(database)) {
    const line = el('div', 'page-property');
    const name = el('button', 'page-property-name'); name.type = 'button';
    name.append(el('span', 'database-type-icon', typeIcons[property.type]), el('span', 'page-property-label', property.name));
    name.addEventListener('click', () => propertyMenu(name, host, database.id, property.id));
    line.append(name, valueEditor(host, database, row, property, { placeholder: 'Vide' }));
    container.append(line);
  }
  const add = el('button', 'page-property-add', '+ Ajouter une propriété'); add.type = 'button';
  add.addEventListener('click', () => addPropertyMenu(add, host, database.id));
  container.append(add);
}

/** A locked page: values and menus are shown, not edited; opening a row and searching still work. */
export function freeze(container: HTMLElement) {
  container.classList.add('database-readonly');
  for (const field of container.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, textarea, button')) {
    if (field.matches('.database-open, .database-card-title, .database-calendar-nav, .database-load-more, .database-search, .database-tool[aria-label="Rechercher"]')) continue;
    if (field instanceof HTMLInputElement && field.type !== 'checkbox') field.readOnly = true; else field.disabled = true;
  }
}
