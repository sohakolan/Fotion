import { parseAssignments, parseCondition } from './assign.ts';
import type { Property } from './properties.ts';
import { filterJoin, queryRows, writeFilter, type QueryRow } from './query.ts';

/** What a form view says of each question, one text per property: `title = "Votre nom" and age = "Quel âge ?"`. */
export const formTexts = (text: string | undefined): Record<string, string> => Object.fromEntries((parseAssignments(text) ?? []).map(rule => [rule.property, rule.value ?? '']));
/** The same with one question's text changed; an empty one is removed. */
export const writeFormText = (text: string | undefined, id: string, value: string): string | undefined =>
  writeFilter(Object.entries({ ...formTexts(text), [id]: value }).filter(([, value]) => value).map(([property, value]) => ({ property, op: '=' as const, value }))) || undefined;

/** The questions to ask given the answers so far. A condition reads the questions before it; one not asked has no answer. */
export function askedQuestions(questions: readonly Property[], showIf: string | undefined, answers: QueryRow): Set<string> {
  const conditions = formTexts(showIf), asked = new Set<string>(), given = { title: '', values: {} as Record<string, unknown> };
  for (const { id } of questions) {
    const filter = parseCondition(conditions[id], questions);
    if (filter && !queryRows([given], questions, { filter, join: filterJoin(conditions[id]) }).length) continue;
    asked.add(id);
    if (id === 'title') given.title = answers.title; else given.values[id] = answers.values?.[id];
  }
  return asked;
}
