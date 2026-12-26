import { defineBlock } from '../schema/define-block.ts';

/**
 * A button and what it does, in order: the label is its text, the body its actions. Ordinary blocks are copied
 * below the button at each click; a directive line does something else:
 *   :::button[Terminer]
 *   ::confirm{message="Clore la semaine ?"}
 *   ::edit-page{in=taches.md filter="statut = Fait" set="archive = true"}
 *   - [ ] Préparer la suite
 *   :::
 */
export const button = defineBlock({
  name: 'button', form: 'container', version: 1,
  description: 'Bouton qui insère des blocs et exécute ses actions dans l’ordre.',
  attributes: {},
  content: { kind: 'markdown' },
});

/** `to`: the page or database receiving the new page (this page by default). `set`: values, as `property = value and …`. */
export const addPage = defineBlock({
  name: 'add-page', form: 'leaf', version: 1, parent: 'button',
  description: 'Action de bouton : crée une page.',
  attributes: { to: { type: 'page' }, title: { type: 'string' }, set: { type: 'string' }, open: { type: 'boolean', default: false } },
});
/** `in`: a database, whose pages passing `filter` are changed; this page by default. */
export const editPage = defineBlock({
  name: 'edit-page', form: 'leaf', version: 1, parent: 'button',
  description: 'Action de bouton : modifie des propriétés.',
  attributes: { in: { type: 'page' }, filter: { type: 'string' }, set: { type: 'string' } },
});
export const openTarget = defineBlock({
  name: 'open', form: 'leaf', version: 1, parent: 'button',
  description: 'Action de bouton : ouvre une page ou une adresse web.',
  attributes: { page: { type: 'page' }, url: { type: 'url' } },
});
export const confirmAction = defineBlock({
  name: 'confirm', form: 'leaf', version: 1, parent: 'button',
  description: 'Action de bouton : demande confirmation avant les suivantes.',
  attributes: { message: { type: 'string' } },
});
