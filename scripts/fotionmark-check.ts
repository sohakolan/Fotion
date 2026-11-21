/** `npm run fotionmark:check [dossier]`: checks every page of a vault (default: FOTION_VAULT, else vault/). */
import { resolve } from 'node:path';
import { checkVault } from '../server/storage/fotionmark-check.ts';

const root = resolve(process.argv[2] ?? process.env.FOTION_VAULT ?? 'vault');
const findings = checkVault(root);
for (const finding of findings) console.log(`${finding.file}:${finding.line}  ${finding.severity === 'error' ? 'erreur' : 'avertissement'}  ${finding.message}`);
const errors = findings.filter(finding => finding.severity === 'error').length;
console.log(findings.length ? `${errors} erreur${errors > 1 ? 's' : ''}, ${findings.length - errors} avertissement${findings.length - errors > 1 ? 's' : ''} dans ${root}` : `Coffre valide : ${root}`);
process.exitCode = errors ? 1 : 0;
