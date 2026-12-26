import { createSignal, onMount, For, Show } from 'solid-js';
import { diffLines, mergeLines, type DiffChoice, type DiffPart, type Page } from '../../../../engine';

const settings = { icon: 'icône', cover: 'couverture', coverPosition: 'cadrage de la couverture', parent: 'emplacement', order: 'ordre', favorite: 'favori', trashed: 'corbeille', values: 'propriétés', database: 'base de données', template: 'modèle', fullWidth: 'pleine largeur', smallText: 'petit texte', font: 'police', locked: 'verrouillage', backlinks: 'rétroliens' } as const;
/** A key left out of a save keeps its stored value: these two are sent as their default instead. */
const unset: Partial<Record<keyof typeof settings, unknown>> = { coverPosition: 50, template: false };
const labels: Record<DiffChoice, string> = { mine: 'Ma version', theirs: 'Celle du fichier', both: 'Les deux' };
type Difference = { title: string; mine: string; theirs: string; both: boolean };

/** A page edited here while its file changed: each difference shown on both sides, with what to keep. Nothing is written before « Enregistrer ». */
export default function ConflictResolver(props: { draft: Page; load: () => Promise<Page | undefined>; onResolve: (merged: Page) => void }) {
  const [disk, setDisk] = createSignal<Page>(), [error, setError] = createSignal(''), [choices, setChoices] = createSignal<DiffChoice[]>([]);
  // The draft as it was compared: what is saved is what was shown.
  const draft = props.draft;
  let parts: DiffPart[] = [], fields: (keyof typeof settings)[] = [], differences: Difference[] = [];
  onMount(async () => {
    try {
      const file = await props.load();
      if (!file) { setError('Le fichier de cette page n’existe plus. « Conserver les deux versions » enregistre la vôtre dans une nouvelle page.'); return; }
      parts = diffLines(draft.content, file.content);
      fields = (Object.keys(settings) as typeof fields).filter(key => JSON.stringify(draft[key]) !== JSON.stringify(file[key]));
      differences = [
        ...(draft.title !== file.title ? [{ title: 'Titre', mine: draft.title, theirs: file.title, both: false }] : []),
        ...(fields.length ? [{ title: 'Réglages et propriétés', mine: `Garder : ${fields.map(key => settings[key]).join(', ')}`, theirs: `Reprendre : ${fields.map(key => settings[key]).join(', ')}`, both: false }] : []),
        ...parts.flatMap(part => 'same' in part ? [] : [{ title: 'Texte', mine: part.mine.join('\n'), theirs: part.theirs.join('\n'), both: true }]),
      ];
      setChoices(differences.map(() => 'mine')); setDisk(file);
    } catch (e) { setError((e as Error).message); }
  });
  function save() {
    const file = disk()!, own = [...choices()];
    const title = draft.title !== file.title && own.shift() === 'theirs' ? file.title : draft.title;
    const kept = fields.length && own.shift() === 'theirs' ? file : draft;
    props.onResolve({ ...draft, ...Object.fromEntries(fields.map(key => [key, kept[key] ?? unset[key]])), title, content: mergeLines(parts, own), version: file.version });
  }
  const all = (choice: DiffChoice) => setChoices(list => list.map(() => choice));
  return <div class="conflict">
    <header><h2>Comparer les deux versions</h2><p>« {draft.title || 'Sans titre'} » a changé dans son fichier pendant que vous l’écriviez ici. Choisissez ce qu’il faut garder.</p></header>
    <Show when={error()}><p role="alert">{error()}</p></Show>
    <Show when={disk()} fallback={<Show when={!error()}><p role="status">Lecture du fichier…</p></Show>}>
      <Show when={differences.length} fallback={<p>Les deux versions sont identiques.</p>}>
        <div class="conflict-all"><button class="secondary-button" onClick={() => all('mine')}>Tout garder de ma version</button><button class="secondary-button" onClick={() => all('theirs')}>Tout prendre du fichier</button></div>
        <For each={differences}>{(difference, index) => <section class="conflict-part" role="group" aria-label={`Différence ${index() + 1} : ${difference.title}`}>
          <h3>{difference.title}</h3>
          <div class="conflict-sides"><For each={['mine', 'theirs'] as const}>{side => <div classList={{ dropped: ![side, 'both'].includes(choices()[index()]) }}><small>{labels[side]}</small><pre>{difference[side].trim() ? difference[side] : '(rien)'}</pre></div>}</For></div>
          <div class="conflict-choice"><For each={difference.both ? ['mine', 'theirs', 'both'] as const : ['mine', 'theirs'] as const}>{choice => <button aria-pressed={choices()[index()] === choice} onClick={() => setChoices(list => list.map((other, i) => i === index() ? choice : other))}>{labels[choice]}</button>}</For></div>
        </section>}</For>
      </Show>
      <footer><p>La version du fichier remplacée reste dans l’historique de la page. Ce que vous écartez de votre version est perdu.</p><button class="primary-button" onClick={save}>Enregistrer</button></footer>
    </Show>
  </div>;
}
