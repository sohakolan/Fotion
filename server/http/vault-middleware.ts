import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readFileSync, watch, type FSWatcher } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Vault, VaultError } from '../storage/vault.ts';
import { AssetStore, maxAssetBytes } from '../storage/assets.ts';
import { linkPreview } from './link-preview.ts';

/** What the disk refused, said plainly (FN-314): rights, read-only disk, full disk, vault folder gone. */
function diskError(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'EACCES' || code === 'EPERM') return new VaultError(403, 'Fotion n’a pas le droit d’écrire dans le dossier du coffre. Vérifiez ses permissions.');
  if (code === 'EROFS') return new VaultError(403, 'Le dossier du coffre est sur un disque en lecture seule.');
  if (code === 'ENOSPC') return new VaultError(507, 'Espace disque insuffisant : libérez de la place puis réessayez.');
  if (code === 'ENOENT') return new VaultError(404, 'Le dossier du coffre est introuvable (déplacé ou supprimé ?).');
  return undefined;
}

export function vaultMiddleware(vault: Vault) {
  const assets = new AssetStore(vault.root);
  // Page files changed on disk are announced to the open pages (FN-309, FN-319): one server-sent event per burst,
  // each file with its new version (null: gone). A tab knows its own saves by their version and ignores them; another
  // tab's or another app's change makes it read the disk again. The folder is watched only while a page listens.
  const listeners = new Set<ServerResponse>(), changed = new Set<string>();
  let watcher: FSWatcher | undefined, burst: ReturnType<typeof setTimeout> | undefined;
  const announce = (id: string) => {
    changed.add(id); clearTimeout(burst);
    burst = setTimeout(() => {
      const changes = [...changed].map(each => { const path = join(vault.root, each); return { id: each, version: existsSync(path) ? createHash('sha256').update(readFileSync(path, 'utf8')).digest('hex') : null }; });
      changed.clear();
      for (const listener of listeners) listener.write(`data: ${JSON.stringify(changes)}\n\n`);
    }, 250);
  };
  const listen = (req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': fotion\n\n');
    listeners.add(res);
    watcher ??= watch(vault.root, { recursive: true }, (_, file) => { if (file && /\.md$/i.test(file) && !/[/\\]/.test(file)) announce(file); });
    req.on('close', () => { listeners.delete(res); if (!listeners.size) { watcher?.close(); watcher = undefined; } });
  };
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url || '/', 'http://localhost');
    // Pages reference imported files relatively (`attachments/…`), so they are also served from the site root.
    if (url.pathname.startsWith('/attachments/')) url.pathname = `/api${url.pathname}`;
    if (!url.pathname.startsWith('/api/')) return next();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    try {
      const host = req.headers.host || '';
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (req.headers.origin && req.headers.origin !== `http://${host}`)) throw new VaultError(403, 'Accès local uniquement.');
      const versions = url.pathname.match(/^\/api\/pages\/([^/]+)\/history(?:\/([^/]+))?$/);
      if (req.method === 'GET' && versions) {
        const id = decodeURIComponent(versions[1]);
        res.end(JSON.stringify(versions[2] ? vault.snapshot(id, versions[2]) : vault.history(id))); return;
      }
      if (req.method === 'GET' && url.pathname === '/api/events') { listen(req, res); return; }
      const source = url.pathname.match(/^\/api\/pages\/([^/]+)\/source$/);
      if (req.method === 'GET' && source) { res.setHeader('Content-Type', 'text/markdown; charset=utf-8'); res.end(vault.source(decodeURIComponent(source[1]))); return; }
      if (req.method === 'GET' && url.pathname === '/api/link-preview') { res.end(JSON.stringify(await linkPreview(url.searchParams.get('url') || ''))); return; }
      const asset = url.pathname.match(/^\/api\/attachments\/([^/]+)$/);
      if ((req.method === 'GET' || req.method === 'HEAD') && asset) {
        const file = assets.read(decodeURIComponent(asset[1]));
        res.setHeader('Content-Type', file.type);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        // Imported files never run code in the app's origin.
        res.setHeader('Content-Security-Policy', `default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'${file.type === 'application/pdf' ? '' : '; sandbox'}`);
        if (file.download) res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(decodeURIComponent(asset[1]).replace(/^[a-f0-9]{12}-/, ''))}`);
        res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
        // A part of the file: how players seek in a video, and the only way Safari plays one.
        res.setHeader('Accept-Ranges', 'bytes');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? ''), size = file.bytes.length;
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
          if (start > end) { res.statusCode = 416; res.setHeader('Content-Range', `bytes */${size}`); res.end(); return; }
          res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
          res.end(file.bytes.subarray(start, end + 1)); return;
        }
        res.end(file.bytes); return;
      }
      if (req.method === 'GET' && url.pathname === '/api/attachments') { res.end(JSON.stringify(assets.list())); return; }
      if (req.method === 'POST' && url.pathname === '/api/attachments') {
        if (req.headers['content-type'] !== 'application/octet-stream') throw new VaultError(415, 'Un fichier brut est requis.');
        const chunks: Buffer[] = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > maxAssetBytes) throw new VaultError(413, 'Fichier trop volumineux (50 Mo maximum).'); chunks.push(chunk); }
        const name = decodeURIComponent(String(req.headers['x-file-name'] || 'fichier'));
        res.end(JSON.stringify(assets.save(name, Buffer.concat(chunks)))); return;
      }
      const restore = url.pathname.match(/^\/api\/pages\/([^/]+)\/restore$/);
      if (url.pathname === '/api/pages' && req.method === 'GET') { res.end(JSON.stringify(vault.list())); return; }
      if (!['POST', 'PUT', 'DELETE'].includes(req.method || '') || (!/^\/api\/(?:pages(?:\/[^/]+)?|import)$/.test(url.pathname) && !(req.method === 'POST' && restore))) throw new VaultError(404, 'Route introuvable.');
      if (!req.headers['content-type']?.startsWith('application/json')) throw new VaultError(415, 'Un contenu JSON est requis.');
      // Sized for the vault's own limit, 2 million characters of up to 4 bytes each, plus the JSON around them; the
      // vault then says plainly if the text itself is too long. Bytes are added up as they come.
      const chunks: Buffer[] = []; let size = 0;
      for await (const chunk of req) {
        size += (chunk as Buffer).length;
        if (size > 9_000_000) throw new VaultError(413, 'Page trop volumineuse : 2 millions de caractères au plus. Découpez-la en sous-pages.');
        chunks.push(chunk as Buffer);
      }
      const body = Buffer.concat(chunks).toString('utf8');
      let data;
      try { data = JSON.parse(body); } catch { throw new VaultError(400, 'JSON invalide.'); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new VaultError(400, 'Objet JSON requis.');
      let result;
      if (req.method === 'POST' && restore) result = vault.restore(decodeURIComponent(restore[1]), data.snapshotVersion, data.version);
      else if (req.method === 'POST' && url.pathname === '/api/import') result = vault.import(data.name, data.raw);
      else if (req.method === 'POST' && url.pathname === '/api/pages') result = vault.create(data);
      else if (req.method === 'DELETE' && url.pathname.startsWith('/api/pages/')) result = vault.remove(decodeURIComponent(url.pathname.slice('/api/pages/'.length)), data.version);
      else if (req.method === 'PUT' && url.pathname.startsWith('/api/pages/')) result = vault.write(decodeURIComponent(url.pathname.slice('/api/pages/'.length)), data, data.version);
      else throw new VaultError(404, 'Route introuvable.');
      res.end(JSON.stringify(result));
    } catch (error) {
      const known = error instanceof VaultError ? error : diskError(error);
      res.statusCode = known?.status ?? 500;
      res.end(JSON.stringify({ error: known?.message ?? 'Impossible de lire ou d’enregistrer le fichier. Vérifiez le dossier vault.' }));
    }
  };
}
