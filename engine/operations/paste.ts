/**
 * Whether pasted plain text is Markdown worth reading as blocks (Notion converts it): a line starts a heading,
 * a list, a task, a quote, a code fence, a table or a FotionMark directive (`::name`, `:::name`), or the text holds bold or a link. Ordinary prose is pasted as is.
 */
export function looksLikeMarkdown(text: string) {
  return /^(#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>\s?|```|~~~|\|.*\|\s*$|:{2,}[a-z])/m.test(text) || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\)/.test(text);
}
