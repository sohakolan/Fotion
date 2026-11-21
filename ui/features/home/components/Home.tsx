import { For, Show } from 'solid-js';
import { FileText, Plus, Search, Upload } from 'lucide-solid';
import type { Page } from '../../../../engine';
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
  return <div class="home">
    <h1 class="home-greeting">{greeting}</h1>
    <section aria-labelledby="home-recent"><h2 id="home-recent">Récemment consultées</h2>
      <Show when={recent().length} fallback={<p class="home-empty">Les pages que vous ouvrez apparaîtront ici.</p>}>
        <div class="home-cards"><For each={recent()}>{page => <button class="home-card" onClick={() => props.onOpen(page.id)}><span class="home-card-icon">{icon(page)}</span><span class="home-card-title">{page.title || 'Sans titre'}</span><small>{when(page)}</small></button>}</For></div>
      </Show>
    </section>
    <Show when={favorites().length}><section aria-labelledby="home-favorites"><h2 id="home-favorites">Favoris</h2>
      <div class="home-list"><For each={favorites()}>{page => <button onClick={() => props.onOpen(page.id)}><span>{icon(page)}</span>{page.title || 'Sans titre'}</button>}</For></div>
    </section></Show>
    <section aria-labelledby="home-start"><h2 id="home-start">Commencer</h2>
      <div class="home-list">
        <button onClick={props.onCreate}><Plus size={16}/>Nouvelle page</button>
        <button onClick={props.onSearch}><Search size={16}/>Rechercher<kbd>{modKey} P</kbd></button>
        <button onClick={props.onImport}><Upload size={16}/>Importer un fichier Markdown</button>
      </div>
    </section>
  </div>;
}
