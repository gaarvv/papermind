import { useLayoutEffect, useRef, useState } from 'react'

export default function Composer({ onAsk, disabled, asking }) {
  const [text, setText] = useState('')
  const ref = useRef(null)
  const question = text.trim()

  useLayoutEffect(() => {
    ref.current.style.height = 'auto'
    ref.current.style.height = `${ref.current.scrollHeight}px`
  }, [text])

  function submit(e) {
    e.preventDefault()
    if (!question || disabled || asking) return
    onAsk(question)
    setText('')
  }

  return (
    <form className="composer" onSubmit={submit}>
      <textarea
        ref={ref}
        rows={1}
        maxLength={2000}
        aria-label="Your question"
        placeholder={disabled ? 'Add a PDF to ask a question' : 'Ask about your documents'}
        value={text}
        disabled={disabled}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
        }}
      />
      <button className="button" disabled={disabled || asking || !question}>Ask</button>
    </form>
  )
}
