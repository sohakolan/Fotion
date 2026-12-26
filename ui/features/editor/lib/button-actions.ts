import type { Editor } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { FotionMark, type Page } from '../../../../engine';
import { closePopover, computedCell, databaseOf, el, linkedPages, localToday, mirror, openPopover, rollupValue, schemaOf, select, store, type DatabaseHost } from './database-cells';

type Property = FotionMark.Property;
type Rule = FotionMark.FilterRule;
type Attributes = Record<string, string>;
/** `database`: set for an automation or a button property, whose « this page » is a row of that database, known only when it runs. `attended`: someone clicked. */
export type ActionHost = DatabaseHost & { database?: string; attended?: boolean };
const thisPage = (host: ActionHost) => host.database ? 'la page concernée' : 'cette page';
const capital = (text: string) => text[0].toLocaleUpperCase() + text.slice(1);
const titleProperty: Property = { id: 'title', name: 'Nom', type: 'text', options: [] };
const nameOf = (page: Page | undefined) => page ? page.title || 'Sans titre' : 'page introuvable';
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
const live = (host: DatabaseHost, id: string | undefined) => host.pages().find(page => page.id === (id ?? host.pageId()) && !page.trashed);
const assignableIn = (database: Page | undefined) => [titleProperty, ...schemaOf(database).filter(FotionMark.isAssignable)];
/** The database whose properties an action writes. */
const schemaPage = (host: ActionHost, name: string, attributes: Attributes) => name === 'add-page' ? live(host, attributes.to) : attributes.in ? live(host, attributes.in) : host.database ? live(host, host.database) : databaseOf(live(host, undefined), host.pages());

/** What an action does, in a few words. */
export function describeAction(host: ActionHost, name: string, attributes: Attributes): string {
  const count = FotionMark.parseAssignments(attributes.set)?.length ?? 0, set = count ? `, ${plural(count, 'valeur', 'valeurs')}` : '';
  if (name === 'add-page') return `Créer une page dans ${attributes.to ? `« ${nameOf(live(host, attributes.to))} »` : thisPage(host)}${set}`;
  if (name === 'edit-page') return `Modifier ${attributes.in ? `les pages de « ${nameOf(live(host, attributes.in))} »${attributes.filter ? ' filtrées' : ''}` : thisPage(host)}${set}`;
  if (name === 'open') return attributes.page ? `Ouvrir « ${nameOf(live(host, attributes.page))} »` : `Ouvrir ${attributes.url || '…'}`;
  return `Demander confirmation${attributes.message ? ` : ${attributes.message}` : ''}`;
}

/** One value to write or to compare: the property, then a control of its type. */
export function valueLine(host: ActionHost, properties: Property[], rule: Rule, label: string, onChange: (rule: Rule | undefined) => void) {
  const line = el('div', 'database-rule'), property = properties.find(p => p.id === rule.property), value = rule.value ?? '';
  const change = (next: string) => onChange({ ...rule, value: next });
  line.append(select(`Propriété ${label}`, properties.map(p => [p.id, p.name] as const), rule.property, id => onChange({ property: id, op: '=', value: properties.find(p => p.id === id)?.type === 'checkbox' ? 'true' : '' })));
  const known = (choices: (readonly [string, string])[]) => choices.some(([id]) => id === value) ? choices : [...choices, [value, value] as const];
  const name = `Valeur ${label}`;
  if (property?.type === 'checkbox') line.append(select(name, [['true', 'Coché'], ['false', 'Non coché']], value, change));
  else if (property && ['select', 'multi-select', 'status'].includes(property.type)) line.append(select(name, known([['', 'Vide'], ...property.options.map(o => [o.name, o.name] as const)]), value, change));
  else if (property?.type === 'relation') line.append(select(name, known([['', 'Vide'], ['this', capital(thisPage(host))], ...host.pages().filter(p => p.parent === property.target && !p.trashed && !p.template).map(p => [p.id, nameOf(p)] as const)]), value, change));
  else {
    const input = el('input', 'database-menu-input'); input.setAttribute('aria-label', name); input.value = value;
    if (property?.type === 'date') {
      const exact = !['', 'today', 'tomorrow', 'next-week'].includes(value);
      line.append(select(`Date ${label}`, [['', 'Vide'], ['today', 'Aujourd’hui'], ['tomorrow', 'Demain'], ['next-week', 'Dans une semaine'], ['exact', 'Date exacte']], exact ? 'exact' : value, next => change(next === 'exact' ? localToday() : next)));
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) input.type = 'date';
      input.hidden = !exact;
    } else { input.placeholder = 'Valeur ou =formule'; }
    input.addEventListener('change', () => change(input.value));
    line.append(input);
  }
  const remove = el('button', 'database-rule-remove', '×'); remove.type = 'button'; remove.setAttribute('aria-label', `Retirer la valeur ${label}`);
  remove.addEventListener('click', () => onChange(undefined)); line.append(remove);
  return line;
}

/** The settings of an action; `save` stores them and the menu follows. */
export function actionMenu(anchor: HTMLElement, host: ActionHost, name: string, read: () => Attributes, save: (attributes: Attributes) => void, back?: () => void) {
  openPopover(anchor, 'button-action-menu', function draw(box) {
    const attributes = read(), set = (patch: Record<string, string | undefined>) => {
      save(Object.fromEntries(Object.entries({ ...attributes, ...patch }).filter((entry): entry is [string, string] => !!entry[1]))); draw(box);
    };
    const field = (label: string, value: string, onChange: (value: string) => void, placeholder = '') => {
      const input = el('input', 'database-menu-input'); input.setAttribute('aria-label', label); input.placeholder = placeholder || label; input.value = value;
      input.addEventListener('change', () => onChange(input.value.trim())); input.addEventListener('keydown', event => { if (event.key === 'Enter') { input.blur(); closePopover(); } }); return input;
    };
    const pages = host.pages().filter(page => !page.trashed && !page.template), databases = pages.filter(page => FotionMark.readDatabase(page.database));
    const listed = (choices: Page[], id: string | undefined) => [...choices, ...pages.filter(page => page.id === id && !choices.includes(page))].map(page => [page.id, `${page.icon || '📄'} ${nameOf(page)}`] as const);
    box.replaceChildren(el('div', 'popover-heading', { 'add-page': 'Créer une page', 'edit-page': 'Modifier des propriétés', open: 'Ouvrir', confirm: 'Demander confirmation' }[name]));
    if (back) { const button = el('button', 'kit-menu-item', host.attended ? '‹ Bouton' : '‹ Automatisation'); button.type = 'button'; button.addEventListener('click', back); box.prepend(button); }
    if (name === 'confirm') { box.append(field('Question', attributes.message ?? '', message => set({ message }), 'Continuer ?')); return; }
    if (name === 'open') {
      box.append(select('Page à ouvrir', [['', 'Adresse web'], ...listed(pages, attributes.page)], attributes.page ?? '', page => set({ page, url: undefined })));
      if (!attributes.page) box.append(field('Adresse web', attributes.url ?? '', text => {
        const url = !text || /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
        // An address the file format refuses is not stored: the action would come back as an unknown block.
        if (!url || FotionMark.readValue({ type: 'url' }, url) !== undefined) set({ url }); else box.append(el('div', 'field-error', 'Adresse non valide.'));
      }, 'https://…'));
      return;
    }
    const target = name === 'add-page' ? 'to' : 'in';
    box.append(select(name === 'add-page' ? 'Créer dans' : 'Pages à modifier', [['', capital(thisPage(host))], ...listed(databases, attributes[target])], attributes[target] ?? '', id => set({ [target]: id, set: undefined, filter: undefined })));
    if (name === 'add-page') box.append(field('Titre de la nouvelle page', attributes.title ?? '', title => set({ title })));
    const database = schemaPage(host, name, attributes), properties = assignableIn(database);
    const rules = (key: 'set' | 'filter', heading: string, label: string, add: string, choices: Property[]) => {
      const list = key === 'set' ? FotionMark.parseAssignments(attributes.set) : FotionMark.parseAssignments(attributes.filter);
      box.append(el('div', 'popover-heading', heading));
      // A richer filter can be written in the file: it is kept and applied, and shown as it is.
      if (!list) { box.append(el('code', 'button-action-raw', attributes[key])); return; }
      const write = (next: Rule[]) => set({ [key]: FotionMark.writeFilter(next) });
      list.forEach((rule, index) => box.append(valueLine(host, choices, rule, label, next => write(list.flatMap((old, i) => i !== index ? [old] : next ? [next] : [])))));
      const free = choices.find(p => !list.some(rule => rule.property === p.id));
      if (free) { const more = el('button', 'kit-menu-item', add); more.type = 'button'; more.addEventListener('click', () => write([...list, { property: free.id, op: '=', value: free.type === 'checkbox' ? 'true' : '' }])); box.append(more); }
    };
    if (name === 'edit-page' && attributes.in) rules('filter', 'Seulement si', 'de la condition', '+ Ajouter une condition', properties);
    rules('set', 'Valeurs', 'à écrire', '+ Ajouter une valeur', name === 'add-page' ? properties.slice(1) : properties);
    if (name === 'add-page' && (!host.database || host.attended)) {
      const label = el('label', 'button-action-check'), check = el('input'); check.type = 'checkbox'; check.checked = attributes.open === 'true';
      check.addEventListener('change', () => set({ open: check.checked ? 'true' : undefined })); label.append(check, 'Ouvrir la page créée'); box.append(label);
    }
  });
}

/** The actions of an automation or a button property, in order: each opens its settings, and can be moved or removed. */
export function actionList(box: HTMLElement, anchor: HTMLElement, host: ActionHost, text: () => string, save: (text: string) => void, back: () => void) {
  const read = () => FotionMark.readActions(text(), host.attended), actions = read();
  if (!actions) { box.append(el('code', 'button-action-raw', text())); return; }
  const button = (className: string, label: string, run: () => void) => { const b = el('button', className, label); b.type = 'button'; b.addEventListener('click', run); return b; };
  const small = (sign: string, label: string, run: () => void) => { const b = button('database-rule-remove', sign, run); b.setAttribute('aria-label', label); return b; };
  const put = (next: FotionMark.Action[]) => { save(FotionMark.writeActions(next)); back(); };
  const open = (index: number) => actionMenu(anchor, host, read()![index].name, () => read()![index].attributes,
    attributes => save(FotionMark.writeActions(read()!.map((action, i) => i === index ? { ...action, attributes } : action))), back);
  actions.forEach((action, index) => {
    const row = el('div', 'database-rule'); row.append(button('kit-menu-item', describeAction(host, action.name, action.attributes), () => open(index)));
    if (index) row.append(small('↑', 'Monter l’action', () => put(actions.map((other, i) => i === index - 1 ? action : i === index ? actions[index - 1] : other))));
    row.append(small('×', 'Supprimer l’action', () => put(actions.filter((_, i) => i !== index)))); box.append(row);
  });
  const adds: [string, FotionMark.Action][] = [['Modifier des propriétés', { name: 'edit-page', attributes: {} }], ['Créer une page', { name: 'add-page', attributes: { to: host.database! } }],
    ...(host.attended ? [['Ouvrir une page ou une adresse', { name: 'open', attributes: {} }], ['Demander confirmation', { name: 'confirm', attributes: {} }]] as [string, FotionMark.Action][] : [])];
  for (const [label, action] of adds) box.append(button('kit-menu-item', `+ ${label}`, () => { put([...actions, action]); open(actions.length); }));
}

/** The actions of a button property. */
export function buttonMenu(anchor: HTMLElement, page: DatabaseHost, databaseId: string, propertyId: string) {
  const host: ActionHost = { ...page, pageId: () => '', database: databaseId, attended: true };
  const database = () => page.pages().find(other => other.id === databaseId), property = () => schemaOf(database()).find(p => p.id === propertyId);
  const show = () => openPopover(anchor, 'automation-menu', box => {
    box.append(el('div', 'popover-heading', `« ${property()?.name ?? ''} » : au clic, dans l’ordre`));
    actionList(box, anchor, host, () => property()?.do ?? '', text => { const now = database(); if (now) page.update(databaseId, { database: FotionMark.updateProperty(now.database, propertyId, { do: text }) }); }, show);
  });
  show();
}

const clicked = new Set<string>();
/** A click on a button property. `anchor` is asked for each time: the view is redrawn by what the actions write. */
export async function runProperty(page: DatabaseHost, databaseId: string, property: Property, rowId: string, anchor: () => HTMLElement) {
  const key = `${rowId} ${property.id}`, actions = FotionMark.readActions(property.do ?? '', true);
  if (clicked.has(key)) return;
  if (actions && !actions.length) { buttonMenu(anchor(), page, databaseId, property.id); return; }
  clicked.add(key);
  try {
    const result = actions ? await runSteps({ ...page, pageId: () => rowId, database: databaseId, attended: true }, actions.map(action => ({ ...action, nodes: [] })), { get anchor() { return anchor(); } }) : '⚠ Les actions ne sont pas lisibles.';
    if (result.startsWith('⚠')) openPopover(anchor(), 'button-confirm', box => { const text = el('p', '', result); text.setAttribute('role', 'alert'); box.append(text); });
  } finally { clicked.delete(key); }
}

/** Asks before the next actions; any way out of the menu other than « Continuer » stops there. */
const ask = (anchor: HTMLElement, message: string) => new Promise<boolean>(resolve => {
  const box = openPopover(anchor, 'button-confirm', box => {
    box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', message); box.append(el('p', '', message));
    const line = el('div', 'button-confirm-actions');
    for (const [text, answer] of [['Annuler', false], ['Continuer', true]] as const) { const b = el('button', answer ? 'primary' : '', text); b.type = 'button'; b.addEventListener('click', () => { resolve(answer); closePopover(); }); line.append(b); }
    box.append(line);
  });
  const watch = new MutationObserver(() => { if (!box.isConnected) { watch.disconnect(); resolve(false); } });
  watch.observe(document.body, { childList: true });
});

export type Step = { name: string; attributes: Attributes; nodes: ProseMirrorNode[] };
/** A click: the button's content as steps, blocks side by side being one insertion. */
export async function runButton(host: DatabaseHost, editor: Editor, button: ProseMirrorNode, getPos: () => number | undefined, anchor: HTMLElement): Promise<string> {
  const steps: Step[] = [];
  button.forEach(node => {
    if (node.type.spec.group === 'buttonaction') steps.push({ name: node.type.name, attributes: node.attrs.attributes, nodes: [] });
    else if (steps.at(-1)?.name === 'insert') steps.at(-1)!.nodes.push(node);
    else steps.push({ name: 'insert', attributes: {}, nodes: [node] });
  });
  // Beside actions, an empty line is only room to type in.
  const todo = steps.length === 1 ? steps : steps.filter(step => step.name !== 'insert' || step.nodes.some(node => node.type.name !== 'paragraph' || node.content.size));
  return runSteps(host, todo, { editor, getPos, anchor });
}

/**
 * Runs the actions in order and says what was done. Everything that can be checked is checked before the first one.
 * Without `button` (an automation), nothing is asked, inserted or opened. With `preview`, nothing is done at all: what
 * would be is written there, each action read on the pages as they are now.
 */
export async function runSteps(host: ActionHost, todo: Step[], button?: { editor?: Editor; getPos?: () => number | undefined; anchor: HTMLElement }, preview?: string[]): Promise<string> {
  const context = (row: Page | undefined, properties: Property[]) => ({ properties, page: host.pageId(), now: new Date().toLocaleString('sv-SE').replace(' ', 'T').slice(0, 16), ...linkedPages(host), rollup: (p: Property) => row ? rollupValue(host, row, p) : null });
  const targets = ({ attributes }: Step) => {
    if (!attributes.in) { const page = live(host, undefined); return page ? [page] : []; }
    return FotionMark.queryRows(host.pages().filter(p => p.parent === attributes.in && !p.trashed && !p.template), schemaOf(live(host, attributes.in)), { filter: FotionMark.parseCondition(attributes.filter, schemaOf(live(host, attributes.in)), host.pageId()), join: FotionMark.filterJoin(attributes.filter), compute: (row, property) => computedCell(host, row, property) });
  };
  const assign = (step: Step, row: Page | undefined) => FotionMark.assignedValues(FotionMark.parseAssignments(step.attributes.set) ?? [], row ?? { title: step.attributes.title ?? '', values: {} }, context(row, schemaOf(schemaPage(host, step.name, step.attributes))));
  const problem = (step: Step): string | undefined => {
    const { name, attributes } = step;
    if (!button && !['add-page', 'edit-page'].includes(name)) return 'cette action demande un bouton';
    if (name === 'insert') return button!.editor?.isEditable ? undefined : 'la page est verrouillée';
    if (name === 'confirm') return undefined;
    if (name === 'open') return attributes.page ? live(host, attributes.page) ? undefined : 'la page à ouvrir est introuvable' : attributes.url ? undefined : 'aucune page ni adresse à ouvrir';
    if (!live(host, attributes.to ?? attributes.in)) return 'la page visée est introuvable';
    if (attributes.in && !schemaPage(host, name, attributes)?.database) return 'la page visée n’est pas une base de données';
    if (name === 'edit-page' && !attributes.in && button?.editor && !button.editor.isEditable) return 'la page est verrouillée';
    if (!FotionMark.parseAssignments(attributes.set)) return 'les valeurs ne sont pas lisibles';
    // An unreadable filter must not mean « every page ».
    if (!FotionMark.parseFilter(attributes.filter)) return 'le filtre n’est pas lisible';
    return (name === 'add-page' ? [undefined] : targets(step)).flatMap(row => assign(step, row).problems)[0];
  };
  for (const [index, step] of todo.entries()) { const why = problem(step); if (why) return `⚠ Étape ${index + 1} : ${why}. Rien n’a été fait.`; }
  if (preview) {
    for (const step of todo) {
      const database = schemaPage(host, step.name, step.attributes), text = (row: { title: string; values?: Record<string, unknown> }, id: string) => { const property = schemaOf(database).find(p => p.id === id); return property ? FotionMark.cellText(property, row, linkedPages(host).titleOf) || 'vide' : ''; };
      const named = (id: string) => schemaOf(database).find(p => p.id === id)?.name ?? id;
      if (step.name === 'add-page') {
        const { title, values } = assign(step, undefined), given = Object.keys(values).map(id => `${named(id)} : ${text({ title: '', values }, id)}`);
        preview.push(`Créer « ${title ?? (step.attributes.title || 'Sans titre')} » dans « ${nameOf(database)} »${given.length ? ` (${given.join(', ')})` : ''}`); continue;
      }
      const lines = targets(step).flatMap(row => {
        const { title, values } = assign(step, row), changes = Object.keys(values).map(id => [named(id), text(row, id), text({ title: row.title, values }, id)]).filter(([, from, to]) => from !== to).map(([name, from, to]) => `${name} : ${from} → ${to}`);
        if (title !== undefined && title !== row.title) changes.unshift(`Nom : ${title}`);
        return changes.length ? [`Modifier « ${nameOf(row)} » : ${changes.join(', ')}`] : [];
      });
      preview.push(...(lines.length ? lines.slice(0, 10) : [`${describeAction(host, step.name, step.attributes)} : rien à changer`]), ...(lines.length > 10 ? [`… et ${lines.length - 10} autres pages`] : []));
    }
    return '';
  }

  const done = { created: 0, edited: 0 };
  const summary = () => [done.created && plural(done.created, 'page créée', 'pages créées'), done.edited && plural(done.edited, 'page modifiée', 'pages modifiées')].filter(Boolean).join(', ');
  const stopped = (index: number, why: string) => `⚠ Étape ${index + 1} : ${why}. ${summary() ? `Déjà fait : ${summary()}.` : ''}`.trim();
  const write = (database: Page | undefined, row: Page, values: Record<string, unknown>) => {
    for (const [id, value] of Object.entries(values)) {
      const property = schemaOf(database).find(p => p.id === id), current = host.pages().find(p => p.id === row.id);
      if (!database || !property || !current) continue;
      store(host, database, current, property, value); if (property.type === 'relation') mirror(host, database.id, id);
    }
  };
  let inserted = 0, open: string | undefined;
  for (const [index, step] of todo.entries()) {
    const { name, attributes } = step;
    if (name === 'confirm') { if (!await ask(button!.anchor, attributes.message || 'Continuer ?')) return summary() ? `Arrêté. Déjà fait : ${summary()}.` : 'Annulé'; continue; }
    // Checked again: an action before this one may have changed what it reads.
    const why = problem(step); if (why) return stopped(index, why);
    if (name === 'insert') {
      const editor = button!.editor!, pos = button!.getPos?.(); if (typeof pos !== 'number') return stopped(index, 'le bouton n’est plus là');
      const content = Fragment.from(step.nodes);
      editor.chain().insertContentAt(pos + (editor.state.doc.nodeAt(pos)?.nodeSize ?? 0) + inserted, content.toJSON()).run(); inserted += content.size;
    } else if (name === 'open') {
      if (attributes.page) open = attributes.page; else window.open(attributes.url, '_blank', 'noopener');
    } else if (name === 'add-page') {
      const parent = live(host, attributes.to)!, { title, values, problems } = assign(step, undefined);
      if (problems.length) return stopped(index, problems[0]);
      const ids = schemaOf(parent).some(p => p.type === 'unique-id') ? FotionMark.assignUniqueIds(parent.database, [{ id: '', values: {} }]) : undefined;
      if (ids) host.update(parent.id, { database: ids.database });
      const made = await host.createRow(parent.id, ids?.values.get(''), { title: title ?? attributes.title ?? '' });
      if (!made) return stopped(index, 'la page n’a pas pu être créée');
      write(parent, made, values); done.created++; if (attributes.open === 'true') open = made.id;
    } else for (const row of targets(step)) {
      const { title, values } = assign(step, row), before = host.pages().find(p => p.id === row.id);
      if (title !== undefined && title !== row.title) host.update(row.id, { title });
      write(schemaPage(host, name, attributes), row, values);
      if (host.pages().find(p => p.id === row.id) !== before) done.edited++;
    }
  }
  // Last: leaving the page would stop the actions after it.
  if (open && button) host.open(open);
  return summary();
}
