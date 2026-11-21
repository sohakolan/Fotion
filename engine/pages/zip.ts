/**
 * Reads the files of a ZIP archive (a Notion export) without a library: the central directory gives each
 * entry; stored entries are copied, deflated ones go through the platform's `DecompressionStream`.
 * Folders, encrypted entries and other methods are skipped. Names are UTF-8 (as Notion writes them).
 */
export async function readZip(data: ArrayBuffer): Promise<{ path: string; bytes: Uint8Array }[]> {
  const view = new DataView(data), bytes = new Uint8Array(data), text = new TextDecoder();
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Ce fichier n’est pas une archive ZIP lisible.');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const files: { path: string; bytes: Uint8Array }[] = [];
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Archive ZIP abîmée.');
    const flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true), extra = view.getUint16(at + 30, true), comment = view.getUint16(at + 32, true), local = view.getUint32(at + 42, true);
    const path = text.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extra + comment;
    if (path.endsWith('/') || flags & 1) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), raw = bytes.subarray(start, start + size);
    if (method === 0) files.push({ path, bytes: raw.slice() });
    else if (method === 8) files.push({ path, bytes: new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
  }
  return files;
}

/** A Notion export name without the 32-character id Notion appends: `Projets 1a2b…3c.md` → `Projets.md`. */
export const withoutNotionId = (name: string) => name.replace(/ [0-9a-f]{32}(?=(\.[a-z0-9]+)?$)/i, '');
