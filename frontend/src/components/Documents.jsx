import { useRef, useState } from 'react'

export default function Documents({
  open, documents, uploads, disabled, error, onUpload, onRemove, onRetry, onDismiss,
}) {
  const input = useRef(null)
  const [dragging, setDragging] = useState(false)

  function take(files) {
    if (files.length && !disabled) onUpload(Array.from(files))
  }

  return (
    <aside
      id="documents"
      aria-label="Documents"
      className={`documents ${open ? 'is-open' : ''} ${dragging ? 'is-dragging' : ''}`}
      onDragOver={e => { e.preventDefault(); if (!disabled) setDragging(true) }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); take(e.dataTransfer.files) }}
    >
      <h2>Your documents</h2>

      <button className="button is-primary" disabled={disabled} onClick={() => input.current.click()}>
        Upload PDFs
      </button>
      <input
        ref={input}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        hidden
        aria-label="Choose PDF files"
        onChange={e => { take(e.target.files); e.target.value = '' }}
      />
      <p className="hint">Or drop them here. Up to 5 files, 10 MB each.</p>

      {error && (
        <p className="problem" role="alert">
          {error} <button className="link" onClick={onRetry}>Reload list</button>
        </p>
      )}

      <ul className="document-list" aria-live="polite">
        {documents.map(doc => (
          <li key={doc.doc_id}>
            <span className="document-name" title={doc.filename}>{doc.filename}</span>
            <span className="document-pages">{doc.pages} {doc.pages === 1 ? 'page' : 'pages'}</span>
            <button className="icon-button" aria-label={`Remove ${doc.filename}`} onClick={() => onRemove(doc)}>
              <CloseIcon />
            </button>
          </li>
        ))}
        {uploads.map(u => (
          <li key={u.id} className={u.error ? 'is-failed' : 'is-uploading'}>
            {u.error ? (
              <>
                <span className="document-error">{u.error}</span>
                <button className="icon-button" aria-label={`Dismiss error for ${u.name}`} onClick={() => onDismiss(u.id)}>
                  <CloseIcon />
                </button>
              </>
            ) : (
              <>
                <span className="document-name" title={u.name}>{u.name}</span>
                <span className="document-pages">Reading</span>
                <span className="spinner" aria-hidden="true" />
              </>
            )}
          </li>
        ))}
      </ul>
      {uploads.some(u => !u.error) && (
        <p className="hint">Long documents can take a minute or two.</p>
      )}

      <p className="hint privacy">
        Only this browser can see your files. They are deleted after two hours without use, or when
        the server restarts. Questions and matching passages are sent to Groq to write the answer.
      </p>
    </aside>
  )
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
