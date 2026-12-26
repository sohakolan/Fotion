/** A run of lines two texts share, or what each has in its place. */
export type DiffPart = { same: string[] } | { mine: string[]; theirs: string[] };
export type DiffChoice = 'mine' | 'theirs' | 'both';

/**
 * What two versions of a text share and where they differ, line by line.
 * shortcut: past 4 million line pairs between the first and last difference, that middle is one difference; use a
 * linear-space diff if such pages are really compared.
 */
export function diffLines(mine: string, theirs: string): DiffPart[] {
  const a = mine.split('\n'), b = theirs.split('\n');
  let start = 0; while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0; while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const x = a.slice(start, a.length - end), y = b.slice(start, b.length - end), parts: DiffPart[] = [];
  const same = (line: string) => { const last = parts.at(-1); if (last && 'same' in last) last.same.push(line); else parts.push({ same: [line] }); };
  const differ = (side: 'mine' | 'theirs', lines: string[]) => { if (!lines.length) return; let last = parts.at(-1); if (!last || 'same' in last) parts.push(last = { mine: [], theirs: [] }); last[side].push(...lines); };
  a.slice(0, start).forEach(same);
  if (x.length * y.length > 4_000_000) { differ('mine', x); differ('theirs', y); }
  else {
    // common[i][j]: the longest list of lines shared by x from i and y from j.
    const common = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) common[i][j] = x[i] === y[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { same(x[i]); i++; j++; }
      else if (j >= y.length || (i < x.length && common[i + 1][j] >= common[i][j + 1])) differ('mine', [x[i++]]);
      else differ('theirs', [y[j++]]);
    }
  }
  a.slice(a.length - end).forEach(same);
  return parts;
}

/** The text made of the shared lines and, for each difference in turn, the chosen side. */
export function mergeLines(parts: readonly DiffPart[], choices: readonly DiffChoice[]): string {
  let at = 0;
  return parts.flatMap(part => {
    if ('same' in part) return part.same;
    const choice = choices[at++];
    return choice === 'mine' ? part.mine : choice === 'theirs' ? part.theirs : [...part.mine, ...part.theirs];
  }).join('\n');
}
