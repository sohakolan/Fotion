import { FotionMark } from '../../../../engine';
import { closePopover, computedCell, el, openPopover, schemaOf, select, type DatabaseHost } from './database-cells';
import { actionMenu, describeAction, runSteps, valueLine, type ActionHost } from './button-actions';

type Automation = FotionMark.Automation;
type Run = { at: string; database: string; name: string; page: string; result: string };
const runsKey = 'fotion-automation-runs';
/** The last runs, kept in this browser: they are about what happened here, not part of the pages. */
const runs = (): Run[] => { try { const list = JSON.parse(localStorage.getItem(runsKey) ?? '[]'); return Array.isArray(list) ? list : []; } catch { return []; } };
const remember = (run: Run) => { try { localStorage.setItem(runsKey, JSON.stringify([run, ...runs()].slice(0, 50))); } catch { /* The run itself is done: only its trace is missing. */ } };

/**
 * Runs, in order, what a page's creation or edit starts; `host.pageId` is that page. The caller keeps the changes made
 * here from starting other automations: none can loop. Returns the problems, if any.
 */
export async function runAutomations(host: DatabaseHost, databaseId: string, changed?: string[]): Promise<string> {
  const problems: string[] = [], database = () => host.pages().find(page => page.id === databaseId);
  for (const item of FotionMark.automationsFor(database()?.database, changed)) {
    // Read again each time: the one before may have changed or removed the page.
    const row = host.pages().find(page => page.id === host.pageId() && page.parent === databaseId && !page.trashed);
    if (!row) break;
    const rules = FotionMark.parseFilter(item.filter), actions = FotionMark.readActions(item.do);
    let result: string;
    if (!rules) result = '⚠ La condition n’est pas lisible.';
    else if (!actions) result = '⚠ Les actions ne sont pas lisibles.';
    else {
      if (!actions.length || !FotionMark.queryRows([row], schemaOf(database()), { filter: rules, join: FotionMark.filterJoin(item.filter), compute: (page, property) => computedCell(host, page, property) }).length) continue;
      result = await runSteps({ ...host, database: databaseId }, actions.map(action => ({ ...action, nodes: [] }))) || 'Rien à changer';
    }
    remember({ at: new Date().toISOString(), database: databaseId, name: item.name, page: row.title || 'Sans titre', result });
    if (result.startsWith('⚠')) problems.push(`${item.name || 'Automatisation'} : ${result.slice(2)}`);
  }
  return problems.join(' ');
}

/** The automations of a database: on or off, changed, copied, removed; then their last runs. */
export function automationsMenu(anchor: HTMLElement, page: DatabaseHost, databaseId: string) {
  const database = () => page.pages().find(other => other.id === databaseId);
  const save = (id: string, next?: Automation) => { const now = database(); if (now) page.update(databaseId, { database: FotionMark.setAutomation(now.database, id, next) }); };
  const read = (id: string) => FotionMark.readAutomations(database()?.database).find(item => item.id === id);
  const line = (text: string, run: () => void, className = '') => { const b = el('button', `kit-menu-item ${className}`, text); b.type = 'button'; b.addEventListener('click', run); return b; };
  const small = (text: string, label: string, run: () => void) => { const b = el('button', 'database-rule-remove', text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', run); return b; };

  const list = () => openPopover(anchor, 'automations-menu', function draw(box) {
    box.replaceChildren(el('div', 'popover-heading', 'Automatisations'));
    for (const item of FotionMark.readAutomations(database()?.database)) {
      const name = item.name || 'Sans nom', row = el('div', 'database-rule'), on = el('input'); on.type = 'checkbox'; on.checked = !item.off; on.setAttribute('aria-label', `Activer ${name}`);
      on.addEventListener('change', () => { const { off: _, ...rest } = item; save(item.id, on.checked ? rest : { ...rest, off: true }); draw(box); });
      row.append(on, line(name, () => edit(item.id)),
        small('⧉', `Dupliquer ${name}`, () => { const id = crypto.randomUUID(); save(id, { ...item, id, name: `${name} (copie)`, off: true }); draw(box); }),
        small('×', `Supprimer ${name}`, () => { save(item.id); draw(box); }));
      box.append(row);
    }
    box.append(line('+ Nouvelle automatisation', () => { const id = crypto.randomUUID(); save(id, { id, name: 'Nouvelle automatisation', on: 'created', do: '' }); edit(id); }));
    const last = runs().filter(run => run.database === databaseId).slice(0, 8);
    if (!last.length) return;
    box.append(el('div', 'popover-heading', 'Dernières exécutions'));
    for (const run of last) box.append(el('div', 'automation-run', `${new Date(run.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${run.name} · ${run.page} : ${run.result}`));
  });

  const edit = (id: string) => openPopover(anchor, 'automation-menu', function draw(box) {
    const item = read(id); if (!item) { closePopover(); return; }
    const change = (patch: Partial<Automation>) => { const now = read(id); if (now) save(id, JSON.parse(JSON.stringify({ ...now, ...patch })) as Automation); draw(box); };
    const properties = schemaOf(database()).filter(FotionMark.isAssignable), host: ActionHost = { ...page, pageId: () => '', database: databaseId };
    const name = el('input', 'database-menu-input'); name.value = item.name; name.setAttribute('aria-label', 'Nom de l’automatisation'); name.addEventListener('change', () => change({ name: name.value.trim() }));
    box.replaceChildren(line('‹ Automatisations', list), name, el('div', 'popover-heading', 'Quand'));
    const missing = item.property && !properties.some(p => p.id === item.property) ? [[`edited:${item.property}`, `Propriété introuvable : ${item.property}`] as const] : [];
    box.append(select('Déclencheur', [['created', 'Une page est créée'], ['edited:', 'Une valeur change'], ...properties.map(p => [`edited:${p.id}`, `« ${p.name} » change`] as const), ...missing], item.on === 'created' ? 'created' : `edited:${item.property ?? ''}`,
      value => change(value === 'created' ? { on: 'created', property: undefined } : { on: 'edited', property: value.slice(7) || undefined })));

    box.append(el('div', 'popover-heading', 'Seulement si'));
    // A richer condition can be written in the file: it is kept and applied, and shown as it is.
    const rules = FotionMark.parseAssignments(item.filter), choices: FotionMark.Property[] = [{ id: 'title', name: 'Nom', type: 'text', options: [] }, ...properties];
    const write = (next: FotionMark.FilterRule[]) => change({ filter: FotionMark.writeFilter(next) || undefined });
    if (!rules) box.append(el('code', 'button-action-raw', item.filter));
    else {
      rules.forEach((rule, index) => box.append(valueLine(host, choices, rule, 'de la condition', next => write(rules.flatMap((old, i) => i !== index ? [old] : next ? [next] : [])))));
      const free = [...properties, choices[0]].find(p => !rules.some(rule => rule.property === p.id));
      if (free) box.append(line('+ Ajouter une condition', () => write([...rules, { property: free.id, op: '=', value: free.type === 'checkbox' ? 'true' : '' }])));
    }

    box.append(el('div', 'popover-heading', 'Alors, dans l’ordre'));
    const actions = FotionMark.readActions(item.do);
    if (!actions) { box.append(el('code', 'button-action-raw', item.do)); return; }
    const put = (next: FotionMark.Action[]) => change({ do: FotionMark.writeActions(next) });
    const open = (index: number) => actionMenu(anchor, host, FotionMark.readActions(read(id)!.do)![index].name, () => FotionMark.readActions(read(id)!.do)![index].attributes, attributes => {
      const now = FotionMark.readActions(read(id)!.do)!; save(id, { ...read(id)!, do: FotionMark.writeActions(now.map((action, i) => i === index ? { ...action, attributes } : action)) });
    }, () => edit(id));
    actions.forEach((action, index) => {
      const row = el('div', 'database-rule'); row.append(line(describeAction(host, action.name, action.attributes), () => open(index)));
      if (index) row.append(small('↑', 'Monter l’action', () => put(actions.map((other, i) => i === index - 1 ? action : i === index ? actions[index - 1] : other))));
      row.append(small('×', 'Supprimer l’action', () => put(actions.filter((_, i) => i !== index)))); box.append(row);
    });
    const add = (action: FotionMark.Action) => { put([...actions, action]); open(actions.length); };
    box.append(line('+ Modifier des propriétés', () => add({ name: 'edit-page', attributes: {} })), line('+ Créer une page', () => add({ name: 'add-page', attributes: { to: databaseId } })));
  });
  list();
}
