import { useEffect, useRef, useState } from 'react'
import { getPageUrl } from '../api'
import { CloseIcon, NextIcon, PreviousIcon } from './Icons'

/** The original page, with the cited lines marked in the document's colour. */
export default function PagePane({ source, pageCount, ink, takeFocus, onClose }) {
  const [page, setPage] = useState(source.page)
  const [image, setImage] = useState({}) // { url } or { error }
  const [loaded, setLoaded] = useState(false)
  const scroller = useRef(null)
  const closeButton = useRef(null)

  useEffect(() => {
    setPage(source.page)
    if (takeFocus) closeButton.current?.focus({ preventScroll: true })
  }, [source, takeFocus])

  useEffect(() => {
    let current = true
    setImage({})
    setLoaded(false)
    getPageUrl(source.doc_id, page).then(
      url => current && setImage({ url }),
      e => current && setImage({ error: e.message }),
    )
    return () => { current = false }
  }, [source.doc_id, page])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const boxes = page === source.page ? source.boxes : []

  useEffect(() => {
    if (!loaded) return
    const el = scroller.current
    const top = boxes.length ? Math.min(...boxes.map(b => b.y)) : 0
    el.scrollTo({ top: Math.max(0, top * el.scrollHeight - 120) })
  }, [loaded, source, page]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <aside className={`pane ink-${ink ?? 'none'}`} aria-label={`${source.filename}, page ${page}`}>
      <header className="pane-bar">
        <p className="pane-name" title={source.filename}>{source.filename}</p>
        <div className="pane-nav">
          <button onClick={() => setPage(page - 1)} disabled={page <= 1} aria-label="Previous page"><PreviousIcon /></button>
          <span>{page} of {pageCount ?? '?'}</span>
          <button onClick={() => setPage(page + 1)} disabled={!pageCount || page >= pageCount} aria-label="Next page"><NextIcon /></button>
        </div>
        <button ref={closeButton} onClick={onClose} aria-label="Close page"><CloseIcon /></button>
      </header>

      <div className="pane-scroll" ref={scroller} tabIndex={0}>
        {image.error && <p className="pane-message">{image.error}</p>}
        {!image.error && !loaded && <p className="pane-message">Opening page {page}…</p>}
        {image.url && (
          <div className="sheet" hidden={!loaded}>
            <img src={image.url} alt={`Page ${page} of ${source.filename}`} onLoad={() => setLoaded(true)} />
            {loaded && boxes.map((b, i) => (
              <span
                key={`${source.number}-${source.text}-${i}`}
                className="highlight"
                style={{
                  left: `${b.x * 100}%`,
                  top: `${b.y * 100}%`,
                  width: `${b.w * 100}%`,
                  height: `${b.h * 100}%`,
                  animationDelay: `${i * 90}ms`,
                }}
              />
            ))}
          </div>
        )}
      </div>
      {source.text && boxes.length === 0 && page === source.page && (
        <blockquote className="pane-quote">{source.text}</blockquote>
      )}
    </aside>
  )
}
