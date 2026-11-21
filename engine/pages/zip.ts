/**
 * Reads the files of a ZIP archive (a Notion export) without a library: the central directory gives each
 * entry; stored entries are copied, deflated ones go through the platform's `DecompressionStream`.
 * Folders, encrypted entries and other methods are skipped. Names are UTF-8 (as Notion writes them).
 * Limits against a decompression bomb (a small file swelling to gigabytes): at most `maxFiles` entries and
 * `maxBytes` once decompressed, counted while decompressing, whatever sizes the archive claims.
 */
export async function readZip(data: ArrayBuffer, { maxFiles = 20_000, maxBytes = 512 * 1024 * 1024 } = {}): Promise<{ path: string; bytes: Uint8Array }[]> {
  const view = new DataView(data), bytes = new Uint8Array(data), text = new TextDecoder();
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Ce fichier n’est pas une archive ZIP lisible.');
  const count = view.getUint16(end + 10, true);
  if (count > maxFiles) throw new Error(`Archive trop grande : plus de ${maxFiles} fichiers.`);
  let total = 0;
  const tooBig = () => new Error(`Archive trop grande une fois décompressée (plus de ${Math.round(maxBytes / 1024 / 1024)} Mo).`);
  const inflate = async (raw: Uint8Array) => {
    const reader = new Blob([raw as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length; total += value.length;
      if (total > maxBytes) { await reader.cancel(); throw tooBig(); }
      chunks.push(value);
    }
    const out = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
    return out;
  };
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
    if (method === 0) { total += raw.length; if (total > maxBytes) throw tooBig(); files.push({ path, bytes: raw.slice() }); }
    else if (method === 8) files.push({ path, bytes: await inflate(raw) });
  }
  return files;
}

/** A Notion export name without the 32-character id Notion appends: `Projets 1a2b…3c.md` → `Projets.md`. */
export const withoutNotionId = (name: string) => name.replace(/ [0-9a-f]{32}(?=(\.[a-z0-9]+)?$)/i, '');

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes: Uint8Array) => { let c = 0xffffffff; for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** A ZIP archive of files, stored without compression (Markdown is small; images are compressed already). UTF-8 names. */
export function writeZip(files: { path: string; bytes: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.path), crc = crc32(file.bytes);
    const local = new Uint8Array(30), l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint32(14, crc, true); l.setUint32(18, file.bytes.length, true); l.setUint32(22, file.bytes.length, true); l.setUint16(26, name.length, true);
    const head = new Uint8Array(46), h = new DataView(head.buffer);
    h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint32(16, crc, true); h.setUint32(20, file.bytes.length, true); h.setUint32(24, file.bytes.length, true); h.setUint16(28, name.length, true); h.setUint32(42, offset, true);
    parts.push(local, name, file.bytes); central.push(head, name);
    offset += 30 + name.length + file.bytes.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0), end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22); let at = 0;
  for (const part of [...parts, ...central, end]) { out.set(part, at); at += part.length; }
  return out;
}
