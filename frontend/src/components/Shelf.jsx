import { CloseIcon, PlusIcon } from './Icons'

export default function Shelf({ documents, uploads, canAdd, onAdd, onRemove, onDismiss, onOpen }) {
  return (
    <aside className="shelf" aria-label="Your documents">
      <h1 className="wordmark"><span>PaperMind</span></h1>

      <ul className="tabs">
        {documents.map(doc => (
          <li key={doc.doc_id} className={`tab ink-${doc.ink}`}>
            <button className="tab-open" onClick={() => onOpen(doc)} title={doc.filename}>
              <span className="tab-name">{doc.filename.replace(/\.pdf$/i, '')}</span>
              <span className="tab-meta">{doc.pages} {doc.pages === 1 ? 'page' : 'pages'}</span>
            </button>
            <button className="tab-remove" onClick={() => onRemove(doc)} aria-label={`Remove ${doc.filename}`}>
              <CloseIcon />
            </button>
          </li>
        ))}
        {uploads.map(upload => (
          <li key={upload.id} className={`tab ${upload.error ? 'is-failed' : 'is-reading'}`}>
            <div className="tab-open" role={upload.error ? 'alert' : undefined}>
              <span className="tab-name" title={upload.name}>{upload.name.replace(/\.pdf$/i, '')}</span>
              <span className="tab-meta">{upload.error || 'Reading… long PDFs can take a few minutes'}</span>
            </div>
            {upload.error && (
              <button className="tab-remove" onClick={() => onDismiss(upload.id)} aria-label={`Dismiss error for ${upload.name}`}>
                <CloseIcon />
              </button>
            )}
          </li>
        ))}
      </ul>

      {documents.length + uploads.length > 0 && (
        <button className="shelf-add" onClick={onAdd} disabled={!canAdd}><PlusIcon /> Add PDFs</button>
      )}
      <p className="shelf-note">
        Only this browser can see your files. They're deleted after a day without use, or when the server restarts.
      </p>
    </aside>
  )
}
