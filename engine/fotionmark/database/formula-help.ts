import { formulaFunctions } from './formula.ts';
import type { Property } from './properties.ts';

/** What each function takes and gives, for the formula field. */
export const formulaHelp: Record<string, readonly [string, string]> = {
  prop: ['"Nom"', 'Valeur d’une propriété ; page.prop("Nom") pour une page liée'], let: ['nom, valeur, résultat', 'Donne un nom à une valeur'], lets: ['a, valeur, b, valeur, résultat', 'Donne plusieurs noms'],
  if: ['test, oui, non', 'Choisit selon une condition'], ifs: ['test, valeur, …, sinon', 'La première condition vraie'], and: ['a, b', 'Tout est vrai'], or: ['a, b', 'Au moins un est vrai'], not: ['a', 'Le contraire'], empty: ['a', 'Rien n’est rempli'], equal: ['a, b', 'Les deux sont égaux'], unequal: ['a, b', 'Les deux sont différents'],
  concat: ['a, b', 'Met bout à bout des textes ou des listes'], format: ['a', 'En texte'], length: ['a', 'Nombre de caractères ou d’éléments'], contains: ['texte, partie', 'Le texte contient la partie'], lower: ['texte', 'En minuscules'], upper: ['texte', 'En majuscules'], trim: ['texte', 'Sans espaces au début ni à la fin'],
  substring: ['texte, début, fin', 'Une partie du texte, comptée depuis 0'], repeat: ['texte, fois', 'Répète le texte'], replace: ['texte, partie, par', 'Remplace la première partie trouvée'], replaceAll: ['texte, partie, par', 'Remplace partout'], split: ['texte, séparateur', 'Découpe en liste'], join: ['liste, séparateur', 'Réunit une liste en texte'],
  toNumber: ['texte', 'Lit un nombre'], formatNumber: ['nombre, "euro"', 'Affiche en number, comma, percent, euro ou dollar'],
  add: ['a, b', 'a + b'], subtract: ['a, b', 'a - b'], multiply: ['a, b', 'a * b'], divide: ['a, b', 'a / b'], mod: ['a, b', 'Le reste de a / b'], pow: ['a, b', 'a puissance b'],
  round: ['nombre, décimales', 'Arrondit'], floor: ['nombre', 'Arrondit en dessous'], ceil: ['nombre', 'Arrondit au-dessus'], abs: ['nombre', 'Sans le signe'], sign: ['nombre', '-1, 0 ou 1'], sqrt: ['nombre', 'Racine carrée'], cbrt: ['nombre', 'Racine cubique'], exp: ['nombre', 'Exponentielle'], ln: ['nombre', 'Logarithme népérien'], log10: ['nombre', 'Logarithme décimal'], log2: ['nombre', 'Logarithme binaire'], pi: ['', '3,14159…'], e: ['', '2,71828…'],
  sum: ['liste', 'La somme'], min: ['liste', 'Le plus petit nombre'], max: ['liste', 'Le plus grand nombre'], mean: ['liste', 'La moyenne'], median: ['liste', 'La médiane'],
  now: ['', 'Date et heure actuelles'], today: ['', 'La date du jour'], dateStart: ['date', 'Le début d’un intervalle'], dateEnd: ['date', 'La fin d’un intervalle'], dateRange: ['début, fin', 'Un intervalle'], dateAdd: ['date, nombre, "days"', 'Avance une date (minutes, hours, days, weeks, months, quarters, years)'], dateSubtract: ['date, nombre, "days"', 'Recule une date'], dateBetween: ['fin, début, "days"', 'La durée entre deux dates'],
  parseDate: ['"2026-12-31"', 'Lit une date'], formatDate: ['date, "D MMMM YYYY"', 'Affiche une date ; [texte] est gardé tel quel'], minute: ['date', 'Les minutes'], hour: ['date', 'L’heure'], day: ['date', 'Le jour de la semaine, 1 pour lundi'], date: ['date', 'Le jour du mois'], week: ['date', 'Le numéro de semaine'], month: ['date', 'Le mois, de 1 à 12'], year: ['date', 'L’année'],
  at: ['liste, rang', 'L’élément à ce rang, compté depuis 0'], first: ['liste', 'Le premier élément'], last: ['liste', 'Le dernier élément'], slice: ['liste, début, fin', 'Une partie de la liste'], reverse: ['liste', 'Dans l’autre sens'], unique: ['liste', 'Sans doublons'], flat: ['liste', 'Réunit les listes de la liste'], includes: ['liste, valeur', 'La liste contient la valeur'],
  map: ['liste, calcul', 'Calcule pour chaque élément, nommé current'], filter: ['liste, test', 'Garde les éléments où le test est vrai'], find: ['liste, test', 'Le premier élément où le test est vrai'], findIndex: ['liste, test', 'Son rang, ou -1'], some: ['liste, test', 'Vrai pour au moins un élément'], every: ['liste, test', 'Vrai pour tous les éléments'], count: ['liste, test', 'Combien d’éléments'], sort: ['liste, calcul', 'Trie, selon le calcul s’il est donné'],
};

export interface FormulaChoice { label: string; help: string; /** What replaces the text from `from` to the caret, and where the caret then goes. */ insert: string; caret: number }
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
const quoted = (name: string) => `"${name.replace(/["\\]/g, '\\$&')}"`;

/** What can be written at the caret: the properties and functions that start like the word being typed. */
export function completeFormula(text: string, caret: number, properties: readonly Property[]): { from: number; choices: FormulaChoice[] } {
  const before = text.slice(0, caret), names = [...new Set(['Nom', ...properties.map(property => property.name)])];
  // Those that start with it first.
  const matching = (typed: string) => { const part = fold(typed), found = names.filter(name => fold(name).includes(part)); return [...found.filter(name => fold(name).startsWith(part)), ...found.filter(name => !fold(name).startsWith(part))]; };
  // Everything read up to an open quote: only the name in prop("…") of this page can be completed.
  const open = /^(?:[^"]|"(?:[^"\\]|\\.)*")*"((?:[^"\\]|\\.)*)$/.exec(before);
  if (open) {
    const at = caret - open[1].length - 1;
    if (!/(^|[^.\p{L}\p{N}_])prop\(\s*$/u.test(before.slice(0, at))) return { from: caret, choices: [] };
    const closing = /^"?\)?/.exec(text.slice(caret))![0];
    return { from: at, choices: closing ? [] : matching(open[1]).map(name => ({ label: name, help: 'Propriété', insert: `${quoted(name)})`, caret: quoted(name).length + 1 })) };
  }
  const word = /[\p{L}_][\p{L}\p{N}_]*$/u.exec(before)?.[0] ?? '', from = caret - word.length, method = text[from - 1] === '.', called = text[caret] === '(';
  const functions = formulaFunctions.filter(name => fold(name).startsWith(fold(word))).map(name => {
    const [args, help] = formulaHelp[name];
    return { label: `${name}(${args})`, help, insert: called ? name : `${name}()`, caret: name.length + (called || args ? 1 : 2) };
  });
  return { from, choices: [...(method ? [] : matching(word).map(name => ({ label: name, help: 'Propriété', insert: `prop(${quoted(name)})`, caret: quoted(name).length + 6 }))), ...functions] };
}
