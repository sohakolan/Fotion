import { defineBlock } from '../schema/define-block.ts';

/**
 * Content shown in several places and edited in any of them. The original has an `id`, a copy names it:
 *   :::synced{id=s-4k2m9x0q1z}            :::synced{src=projets.md#s-4k2m9x0q1z}
 * Each holds the whole text, so every file reads alone (Obsidian) and a copy outlives its original.
 */
export const synced = defineBlock({
  name: 'synced', form: 'container', version: 1,
  description: 'Contenu partagé entre plusieurs endroits.',
  attributes: { src: { type: 'string' } },
  content: { kind: 'markdown' },
});
