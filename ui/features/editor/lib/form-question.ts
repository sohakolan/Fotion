import { FotionMark } from '../../../../engine';
import { el, openPopover, type DatabaseHost } from './database-cells';
import { valueLine } from './button-actions';

type Property = FotionMark.Property;
type Texts = Partial<Record<'labels' | 'help' | 'showIf' | 'required', string>>;

/** The settings of a form's question: its words, whether it needs an answer, and what must have been answered before it. */
export function questionMenu(anchor: HTMLElement, host: DatabaseHost, questions: Property[], property: Property, read: () => Texts, save: (patch: Texts) => void) {
  openPopover(anchor, 'form-question-menu', function draw(box) {
    const texts = read(), required = (texts.required ?? '').split(',').filter(Boolean);
    const set = (patch: Texts) => { save(patch); draw(box); };
    const field = (label: string, key: 'labels' | 'help', placeholder: string) => {
      const input = el('input', 'database-menu-input'); input.setAttribute('aria-label', label); input.placeholder = placeholder; input.value = FotionMark.formTexts(texts[key])[property.id] ?? '';
      input.addEventListener('change', () => save({ [key]: FotionMark.writeFormText(read()[key], property.id, input.value.trim()) })); return input;
    };
    const must = el('label', 'button-action-check'), check = el('input'); check.type = 'checkbox'; check.checked = required.includes(property.id);
    check.addEventListener('change', () => set({ required: (check.checked ? [...required, property.id] : required.filter(id => id !== property.id)).join(',') || undefined })); must.append(check, 'Réponse obligatoire');
    box.replaceChildren(el('div', 'popover-heading', 'Question'), field('Intitulé', 'labels', property.name), field('Précision', 'help', 'Précision sous l’intitulé'), must);
    // Only what is asked before can decide.
    const before = questions.slice(0, questions.findIndex(p => p.id === property.id));
    if (!before.length) return;
    box.append(el('div', 'popover-heading', 'Afficher seulement si'));
    const text = FotionMark.formTexts(texts.showIf)[property.id], rules = FotionMark.parseAssignments(text);
    if (!rules) { box.append(el('code', 'button-action-raw', text)); return; }
    const write = (next: FotionMark.FilterRule[]) => set({ showIf: FotionMark.writeFormText(read().showIf, property.id, FotionMark.writeFilter(next)) });
    rules.forEach((rule, index) => box.append(valueLine(host, before, rule, 'de la condition', next => write(rules.flatMap((old, i) => i !== index ? [old] : next ? [next] : [])))));
    const free = before.find(p => p.id !== 'title' && !rules.some(rule => rule.property === p.id)) ?? before.find(p => !rules.some(rule => rule.property === p.id));
    if (free) { const more = el('button', 'kit-menu-item', '+ Ajouter une condition'); more.type = 'button'; more.addEventListener('click', () => write([...rules, { property: free.id, op: '=', value: free.type === 'checkbox' ? 'true' : '' }])); box.append(more); }
  });
}
