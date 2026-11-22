import { readdirSync, readFileSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { decode } from './vault.ts';
import { parseBlocks, validate, parseDirective, type FotionNode } from '../../engine/fotionmark/index.ts';

export interface Finding { file: string; line: number; severity: 'error' | 'warning'; message: string }

/** The block a diagnostic path (`/1:indent/0:breadcrumb`) points at. */
function nodeAt(nodes: FotionNode[], path: string) {
  let node: FotionNode | undefined, children = nodes;
  for (const step of path.split('/').slice(1)) { node = children[Number(step.split(':')[0])]; children = node?.type === 'block' ? node.children : []; }
  return node;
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
    const nodes = parseBlocks(body, offset + 1);
    nodes.forEach(node => {
      if (node.type !== 'markdown') return;
      // A container opened and never closed reads as Markdown text: it is reported, not repaired.
      const unclosed = node.text.split('\n').find(line => /^:{3,}[A-Za-z]/.test(line) && !parseDirective(node.text.slice(node.text.indexOf(line))));
      if (unclosed) {
        const name = unclosed.match(/^:{3,}([A-Za-z][\w-]*)/)![1], at = body.split('\n').indexOf(unclosed);
        findings.push({ file, line: at + 1 + offset, severity: 'error', message: `Bloc « ${name} » non fermé : le reste de la page est conservé tel quel.` });
      }
    });
    for (const diagnostic of validate(nodes)) {
      const node = nodeAt(nodes, diagnostic.path);
      findings.push({ file, line: node && node.type !== 'markdown' && node.line ? node.line : 1 + offset, severity: diagnostic.severity === 'error' ? 'error' : 'warning', message: diagnostic.message });
    }
  }
  return findings;
}
