import { useEffect, useRef } from 'react'
import Markdown from 'react-markdown'

export default function Thread({
  entries, inkOf, openSource, onSource, onRetry, canRetry, suggestions, onSuggestion,
}) {
  const lastRef = useRef(null)
  const lastId = entries.at(-1)?.id

  // Bring a new question to the top, so its answer reads downwards from there.
  useEffect(() => {
    if (lastId === undefined) return
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    lastRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }, [lastId])

  if (entries.length === 0) {
    return (
      <div className="thread is-ready">
        <h2>What do you want to know?</h2>
        <p>Ask about a specific fact, term or finding. Each question is answered on its own, so include the details it needs.</p>
        {suggestions.length > 0 && (
          <ul className="suggestions">
            {suggestions.map(q => <li key={q}><button onClick={() => onSuggestion(q)}>{q}</button></li>)}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div className="thread" aria-live="polite">
      {entries.map((entry, i) => (
        <article key={entry.id} className="entry" ref={i === entries.length - 1 ? lastRef : null}>
          <h2>{entry.question}</h2>
          {entry.error ? (
            <div className="entry-error">
              <p>{entry.error}</p>
              <button className="button is-quiet" onClick={() => onRetry(entry)} disabled={!canRetry}>Ask again</button>
            </div>
          ) : entry.answer ? (
            <Answer entry={entry} inkOf={inkOf} openSource={openSource} onSource={onSource} />
          ) : (
            <div className="searching" role="status">
              <span>Searching your documents…</span>
              <i /><i /><i />
            </div>
          )}
        </article>
      ))}
    </div>
  )
}

function Answer({ entry, inkOf, openSource, onSource }) {
  const { answer, sources } = entry

  const components = {
    a({ href, children }) {
      const number = Number(href?.match(/^#source-(\d+)$/)?.[1])
      const source = sources.find(s => s.number === number)
      if (!source) return <a href={href} target="_blank" rel="noreferrer">{children}</a>
      return (
        <button
          className={`cite ink-${inkOf(source.doc_id) ?? 'none'}`}
          aria-label={`Source ${number}: ${source.filename}, page ${source.page}`}
          title={`${source.filename}, page ${source.page}`}
          onClick={() => onSource(source)}
        >{number}</button>
      )
    },
  }

  return (
    <>
      <div className="answer">
        <Markdown components={components}>{answer.replace(/\[(\d+)\](?!\()/g, '[$1](#source-$1)')}</Markdown>
      </div>
      {sources.length > 0 && (
        <ol className="sources" aria-label="Sources">
          {sources.map(source => {
            const ink = inkOf(source.doc_id)
            return (
              <li key={source.number}>
                <button onClick={() => onSource(source)} aria-pressed={source === openSource} disabled={!ink}>
                  <span className={`cite ink-${ink ?? 'none'}`}>{source.number}</span>
                  <span className="source-name">{source.filename}</span>
                  <span className="source-page">{ink ? `page ${source.page}` : 'removed'}</span>
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </>
  )
}
