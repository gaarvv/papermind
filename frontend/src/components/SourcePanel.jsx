import { useEffect, useRef } from 'react'
import { CloseIcon } from './Documents'

/** PDFs break lines to fit their page. Join the ones that fall mid-sentence. */
const joinLines = text => text.replace(/ ?\n(?=[a-z(])/g, ' ')

export default function SourcePanel({ source, onClose }) {
  const panel = useRef(null)

  useEffect(() => {
    panel.current.focus()
  }, [source])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <aside className="source" ref={panel} tabIndex={-1} aria-label={`Source ${source.id}`}>
      <div className="source-head">
        <h2>
          <span className="source-file">{source.filename}</span>
          <span className="source-page">Page {source.page}</span>
        </h2>
        <button className="icon-button" aria-label="Close source" onClick={onClose}><CloseIcon /></button>
      </div>
      {/* The key restarts the highlight when another passage opens. */}
      <blockquote key={`${source.doc_id}-${source.id}-${source.text.length}`}>
        <mark>{joinLines(source.text)}</mark>
      </blockquote>
      <p className="hint">This is the text the answer was based on, as extracted from the PDF.</p>
    </aside>
  )
}
