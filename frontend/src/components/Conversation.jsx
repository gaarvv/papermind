import { useEffect, useRef, useState } from 'react'
import Answer from './Answer'

const MAX_QUESTION = 2000

export default function Conversation({
  turns, ready, hasDocuments, activeSource, onAsk, onRetry, onClear, onOpenSource,
}) {
  const [draft, setDraft] = useState('')
  const latest = useRef(null)
  const input = useRef(null)
  const pending = turns.some(t => t.status === 'pending')
  const canAsk = ready && hasDocuments && !pending

  // Show the newest question at the top, so a long answer is read from its start.
  useEffect(() => {
    latest.current?.scrollIntoView?.({ block: 'start' })
  }, [turns.length])

  // Grow the box with its text. CSS caps the height.
  useEffect(() => {
    const box = input.current
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight + 2}px` // plus the border
  }, [draft])

  function submit(e) {
    e?.preventDefault()
    const question = draft.trim()
    if (!question || !canAsk) return
    setDraft('')
    onAsk(question)
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
  }

  return (
    <>
      <div className="transcript">
        {turns.length === 0 && <Welcome hasDocuments={hasDocuments} />}
        <div aria-live="polite">
          {turns.map((turn, i) => (
            <article key={turn.id} className="turn" ref={i === turns.length - 1 ? latest : null}>
              <h2 className="question">{turn.question}</h2>
              {turn.status === 'pending' && <p className="pending">Searching your documents</p>}
              {turn.status === 'done' && (
                <Answer turn={turn} activeSource={activeSource} onOpenSource={onOpenSource} />
              )}
              {turn.status === 'error' && (
                <p className="problem">
                  {turn.error}{' '}
                  <button className="link" disabled={!canAsk} onClick={() => onRetry(turn)}>Ask again</button>
                </p>
              )}
            </article>
          ))}
        </div>
      </div>

      <form className="composer" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="question">Your question</label>
        <textarea
          id="question"
          ref={input}
          rows={1}
          maxLength={MAX_QUESTION}
          value={draft}
          disabled={!ready || !hasDocuments}
          placeholder={hasDocuments ? 'Ask about your documents' : 'Upload a PDF to start asking'}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button className="button is-primary" disabled={!canAsk || !draft.trim()}>Ask</button>
        {turns.length > 0 && (
          <button type="button" className="link clear" disabled={pending} onClick={onClear}>
            Clear conversation
          </button>
        )}
      </form>
    </>
  )
}

function Welcome({ hasDocuments }) {
  return (
    <div className="welcome">
      <p className="welcome-lead">Ask your PDFs a question. Check the answer against the page it came from.</p>
      <p>
        {hasDocuments
          ? 'Your documents are ready. Ask something below.'
          : 'Upload a report, contract or paper to begin.'}{' '}
        Answers carry numbers like <span className="citation is-sample">1</span>. Select one to read
        the original passage.
      </p>
    </div>
  )
}
