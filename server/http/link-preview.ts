import { isIP } from 'node:net';
import { lookup } from 'node:dns';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { LookupFunction } from 'node:net';
import { VaultError } from '../storage/vault.ts';

export interface LinkPreview { url: string; title: string; description: string; image: string }

/** Loopback, private, link-local, carrier-grade NAT, unspecified: addresses of the user's own machine or network. */
export function privateAddress(address: string) {
  // An IPv4 address inside IPv6 (« ::ffff:127.0.0.1 », which URLs write « ::ffff:7f00:1 ») is checked as IPv4.
  const ip = address.replace(/^\[|\]$/g, '').toLowerCase().replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/, '$1')
    .replace(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/, (_, high: string, low: string) => [parseInt(high, 16) >> 8, parseInt(high, 16) & 255, parseInt(low, 16) >> 8, parseInt(low, 16) & 255].join('.'));
  if (isIP(ip) === 4) return /^(0|10|127)\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^192\.168\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
  if (isIP(ip) === 6) return /^(::1?$|::$|f[cd]|fe[89ab])/.test(ip);
  return false;
}

// The local server must not become a way to probe the user's own network: names are checked, then every address
// they resolve to (a public name may point at 127.0.0.1, « localhost. » ends with a dot).
async function publicUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { throw new VaultError(400, 'Adresse invalide.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new VaultError(400, 'Seules les adresses http et https sont acceptées.');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  const refused = new VaultError(400, 'Les adresses locales ne sont pas acceptées.');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || privateAddress(host)) throw refused;
  return url;
}

/**
 * Name resolution for the connection itself: the address the request connects to is the one checked, so a name that
 * answers a public address to a first lookup and a private one to the next (DNS rebinding) is still refused.
 */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 4);
    if (!addresses.length || addresses.some(entry => privateAddress(entry.address))) return callback(Object.assign(new Error('Les adresses locales ne sont pas acceptées.'), { code: 'EPRIVATE' }), '', 4);
    if ((options as { all?: boolean }).all) return (callback as unknown as (error: null, list: { address: string; family: number }[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** One request to a public page, without following redirects: status, headers and at most 1 MB of text, 5 s at most. */
export const transport = {
  get(url: URL): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; text: string }> {
    return new Promise((resolve, reject) => {
      const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
      const request = send(url, { method: 'GET', lookup: publicLookup, timeout: 5000, headers: { 'User-Agent': 'Fotion link preview', Accept: 'text/html' } }, response => {
        const chunks: Buffer[] = []; let size = 0;
        response.on('data', (chunk: Buffer) => { size += chunk.length; if (size <= 1_000_000) chunks.push(chunk); else response.destroy(); });
        response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, text: Buffer.concat(chunks).toString('utf8') }));
        response.on('close', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, text: Buffer.concat(chunks).toString('utf8') }));
      });
      request.on('timeout', () => request.destroy(new Error('timeout')));
      request.on('error', error => reject((error as { code?: string }).code === 'EPRIVATE' ? new VaultError(400, 'Les adresses locales ne sont pas acceptées.') : new VaultError(502, 'Le site ne répond pas.')));
      request.end();
    });
  },
};

const decode = (text: string) => text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const meta = (html: string, names: string[]) => {
  for (const name of names) {
    const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i'))?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return '';
};

/** Title, description and image of a web page for Notion's web bookmark, read once when the bookmark is created. */
export async function linkPreview(value: string): Promise<LinkPreview> {
  const url = await publicUrl(value);
  // Redirects followed one by one, each address checked before it is requested (with « follow » a public page could
  // send the request to a private one before any check).
  let target = url, response!: Awaited<ReturnType<typeof transport.get>>;
  for (let hop = 0; hop <= 5; hop++) {
    response = await transport.get(target);
    const location = response.status >= 300 && response.status < 400 ? String(response.headers.location ?? '') : '';
    if (!location) break;
    if (hop === 5) throw new VaultError(502, 'Trop de redirections.');
    target = await publicUrl(new URL(location, target).href);
  }
  if (response.status < 200 || response.status >= 300 || !String(response.headers['content-type'] ?? '').includes('text/html')) return { url: url.href, title: url.hostname, description: '', image: '' };
  const html = response.text;
  const image = meta(html, ['og:image', 'twitter:image']);
  let absoluteImage = '';
  try { absoluteImage = image ? new URL(image, target).href : ''; } catch { absoluteImage = ''; }
  return {
    url: url.href,
    title: meta(html, ['og:title', 'twitter:title']) || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '') || url.hostname,
    description: meta(html, ['og:description', 'description', 'twitter:description']).slice(0, 300),
    image: /^https?:/.test(absoluteImage) ? absoluteImage : '',
  };
}
