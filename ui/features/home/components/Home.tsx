import { For, Show } from 'solid-js';
import { FileText, Plus, Search, Upload } from 'lucide-solid';
import { FotionMark, type Page } from '../../../../engine';
import { modKey } from '../../../kit';

/** Notion's Home: a greeting, the pages opened lately as cards, the favourites, and ways to start. */
export default function Home(props: { pages: Page[]; recent: string[]; onOpen: (id: string) => void; onCreate: () => void; onSearch: () => void; onImport: () => void }) {
  const hour = new Date().getHours();
  const greeting = hour < 5 || hour >= 18 ? 'Bonsoir' : hour < 12 ? 'Bonjour' : 'Bon après-midi';
  const live = (id: string) => props.pages.find(page => page.id === id && !page.trashed);
  const recent = () => props.recent.flatMap(id => live(id) ?? []).slice(0, 8);
  const favorites = () => props.pages.filter(page => page.favorite && !page.trashed);
  const when = (page: Page) => new Date(page.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const icon = (page: Page) => page.icon || <FileText size={22}/>;
  // « À venir »: database pages with a date from today to a week ahead, soonest first (local days).
  const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString('sv-SE'); };
  const upcoming = () => {
    const today = day(0), end = day(7), found: { page: Page; date: string; property: string }[] = [];
    for (const database of props.pages.filter(page => !page.trashed && FotionMark.readDatabase(page.database))) {
      const properties = FotionMark.readDatabase(database.database)!.properties, dates = properties.filter(property => property.type === 'date');
      // A page whose status is in the « Terminé » group is done: it is not coming any more.
      const done = (row: Page) => properties.some(property => property.type === 'status' && property.options.find(option => option.name === FotionMark.readCell(property, row.values?.[property.id]))?.group === 'done');
      for (const row of props.pages.filter(page => page.parent === database.id && !page.trashed && !page.template && !done(page))) for (const property of dates) {
        const value = FotionMark.readCell(property, row.values?.[property.id]);
        if (typeof value === 'string' && value.slice(0, 10) >= today && value.slice(0, 10) <= end) found.push({ page: row, date: value, property: property.name });
      }
    }
    return found.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  };
  const dayLabel = (date: string) => date.slice(0, 10) === day(0) ? 'Aujourd’hui' : date.slice(0, 10) === day(1) ? 'Demain' : new Date(`${date.slice(0, 10)}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return <div class="home">
    <h1 class="home-greeting">{greeting}</h1>
    <section aria-labelledby="home-recent"><h2 id="home-recent">Récemment consultées</h2>
      <Show when={recent().length} fallback={<p class="home-empty">Les pages que vous ouvrez apparaîtront ici.</p>}>
        <div class="home-cards"><For each={recent()}>{page => <button class="home-card" onClick={() => props.onOpen(page.id)}><span class="home-card-icon">{icon(page)}</span><span class="home-card-title">{page.title || 'Sans titre'}</span><small>{when(page)}</small></button>}</For></div>
      </Show>
    </section>
    <Show when={upcoming().length}><section aria-labelledby="home-upcoming"><h2 id="home-upcoming">À venir</h2>
      <div class="home-list"><For each={upcoming()}>{item => <button onClick={() => props.onOpen(item.page.id)}><span>{icon(item.page)}</span>{item.page.title || 'Sans titre'}<small class="home-when">{dayLabel(item.date)}{item.date.length > 10 ? ` ${item.date.slice(11, 16)}` : ''} · {item.property}</small></button>}</For></div>
    </section></Show>
    <Show when={favorites().length}><section aria-labelledby="home-favorites"><h2 id="home-favorites">Favoris</h2>
      <div class="home-list"><For each={favorites()}>{page => <button onClick={() => props.onOpen(page.id)}><span>{icon(page)}</span>{page.title || 'Sans titre'}</button>}</For></div>
    </section></Show>
    <section aria-labelledby="home-start"><h2 id="home-start">Commencer</h2>
      <div class="home-list">
        <button onClick={props.onCreate}><Plus size={16}/>Nouvelle page</button>
        <button onClick={props.onSearch}><Search size={16}/>Rechercher<kbd>{modKey} P</kbd></button>
        <button onClick={props.onImport}><Upload size={16}/>Importer un fichier Markdown ou CSV</button>
      </div>
    </section>
  </div>;
}
