/** Finished turns as the message list the backend expects for follow-ups. */
export function toHistory(turns) {
  return turns
    .filter(t => t.status === 'done')
    .slice(-3)
    .flatMap(t => [
      { role: 'user', content: t.question },
      { role: 'assistant', content: t.answer },
    ])
}

/** Turn "[2]" into a Markdown link the answer view draws as a citation button. */
export function linkCitations(answer, sources) {
  const known = new Set(sources.map(s => String(s.id)))
  return answer.replace(/\[(\d+)\](?!\()/g, (match, n) => (known.has(n) ? `[${n}](#source-${n})` : match))
}
