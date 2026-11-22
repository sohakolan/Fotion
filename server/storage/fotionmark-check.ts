import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { decode } from './vault.ts';
import { parseBlocks, validate, parseDirective } from '../../engine/fotionmark/index.ts';

export interface Finding { file: string; line: number; severity: 'error' | 'warning'; message: string }

/** The line (from 1) where the n-th top-level block named `name` opens, in the body. */
function lineOf(body: string, name: string, nth: number, offset: number) {
  let seen = 0, code = false;
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(lines[i])) code = !code;
    if (!code && new RegExp(`^:{2,}${name}(?![\\w-])`).test(lines[i]) && seen++ === nth) return i + 1 + offset;
  }
  return 1 + offset;
}

/**
 * FM-098: every page of a vault checked as FotionMark — readable front matter, known blocks with valid attributes
 * and children, containers closed — with the file, the line where the block opens and a message in French.
 */
export function checkVault(root: string): Finding[] {
  const findings: Finding[] = [];
  for (const file of readdirSync(root).filter(name => name.endsWith('.md') && !name.startsWith('.')).sort()) {
    const path = join(root, file);
    if (!lstatSync(path).isFile()) continue;
    // A name the vault refuses: the page is left out when the vault opens.
    if (/[:\\\x00-\x1f]/.test(file) || file.length > 220) { findings.push({ file, line: 1, severity: 'error', message: 'Nom de fichier refusé (« : », barre oblique inverse ou caractère de contrôle) : la page est écartée à l’ouverture. Renommez le fichier.' }); continue; }
    const raw = readFileSync(path, 'utf8');
    let body: string;
    try { body = decode(raw).content; } catch (error) { findings.push({ file, line: 1, severity: 'error', message: `En-tête YAML illisible : ${(error as Error).message}` }); continue; }
    // Lines before the body: the front matter and the blank line after it.
    const normalized = raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), start = normalized.indexOf(body);
    const offset = start > 0 ? normalized.slice(0, start).split('\n').length - 1 : 0;
    const nodes = parseBlocks(body), counts = new Map<string, number>();
    nodes.forEach(node => {
      if (node.type === 'markdown') {
        // A container opened and never closed reads as Markdown text: it is reported, not repaired.
        const unclosed = node.text.split('\n').find(line => /^:{3,}[A-Za-z]/.test(line) && !parseDirective(node.text.slice(node.text.indexOf(line))));
        if (unclosed) {
          const name = unclosed.match(/^:{3,}([A-Za-z][\w-]*)/)![1], at = body.split('\n').indexOf(unclosed);
          findings.push({ file, line: at + 1 + offset, severity: 'error', message: `Bloc « ${name} » non fermé : le reste de la page est conservé tel quel.` });
        }
        return;
      }
      const nth = counts.get(node.name) ?? 0; counts.set(node.name, nth + 1);
      for (const diagnostic of validate([node]).filter(d => !d.message.includes('en double'))) findings.push({ file, line: lineOf(body, node.name, nth, offset), severity: diagnostic.severity === 'error' ? 'error' : 'warning', message: diagnostic.message });
    });
    // Ids repeated across blocks are only seen on the whole page; the line is the top-level block holding the repeat.
    for (const diagnostic of validate(nodes).filter(d => d.message.includes('en double'))) {
      const top = Number(diagnostic.path.split('/')[1].split(':')[0]), node = nodes[top] as { name: string };
      const nth = nodes.slice(0, top).filter(other => other.type !== 'markdown' && other.name === node.name).length;
      findings.push({ file, line: lineOf(body, node.name, nth, offset), severity: 'warning', message: diagnostic.message });
    }
  }
  return findings;
}
