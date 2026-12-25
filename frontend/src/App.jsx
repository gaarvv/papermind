import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './lib/api'
import { toHistory } from './lib/conversation'
import { useServer } from './lib/useServer'
import Conversation from './components/Conversation'
import Documents from './components/Documents'
import ServerNotice from './components/ServerNotice'
import SourcePanel from './components/SourcePanel'

const LOST_FILES =
  'The server restarted and your documents are gone. Upload them again to keep asking.'

export default function App() {
  const server = useServer()
  const ready = server.status === 'ready'

  const [documents, setDocuments] = useState([])
  const [uploads, setUploads] = useState([]) // { id, name, error? }
  const [turns, setTurns] = useState([]) // { id, question, status, answer?, sources?, error? }
  const [source, setSource] = useState(null)
  const [documentsOpen, setDocumentsOpen] = useState(false) // small screens only
  const [error, setError] = useState(null)
  const nextId = useRef(1)
  const citation = useRef(null) // where focus returns when the source closes

  const loadDocuments = useCallback(async () => {
    try {
      setDocuments(await api.listDocuments())
      setError(null)
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => {
    if (ready) loadDocuments()
  }, [ready, loadDocuments])

  async function upload(files) {
    const batch = files.map(file => ({ id: nextId.current++, name: file.name, file }))
    setUploads(list => [...list.filter(u => !u.error), ...batch])
    // One request per file, so each gets its own result as soon as it is ready.
    for (const { id, name, file } of batch) {
      const problem = api.checkFile(file)
      try {
        if (problem) throw new Error(`${name}: ${problem}`)
        const doc = await api.uploadDocument(file)
        setDocuments(list => [...list, doc])
        setUploads(list => list.filter(u => u.id !== id))
      } catch (e) {
        setUploads(list => list.map(u => (u.id === id ? { ...u, error: e.message } : u)))
      }
    }
  }

  async function remove(doc) {
    try {
      await api.deleteDocument(doc.doc_id)
    } catch (e) {
      if (e.status !== 404) return setError(`Couldn't remove ${doc.filename}. ${e.message}`)
    }
    setError(null)
    setDocuments(list => list.filter(d => d.doc_id !== doc.doc_id))
    if (source?.doc_id === doc.doc_id) setSource(null)
  }

  async function run(turn, history) {
    const update = changes =>
      setTurns(list => list.map(t => (t.id === turn.id ? { ...t, ...changes } : t)))
    update({ status: 'pending' })
    try {
      const { answer, sources } = await api.ask(turn.question, history)
      update({ status: 'done', answer, sources })
    } catch (e) {
      if (e.status === 409) {
        setDocuments([])
        update({ status: 'error', error: LOST_FILES })
      } else {
        update({ status: 'error', error: e.message })
      }
    }
  }

  function ask(question) {
    const turn = { id: nextId.current++, question, status: 'pending' }
    setTurns(list => [...list, turn])
    run(turn, toHistory(turns))
  }

  function openSource(s, button) {
    citation.current = button
    setSource(s)
  }

  function closeSource() {
    setSource(null)
    citation.current?.focus()
  }

  return (
    <div className={`app ${source ? 'has-source' : ''}`}>
      <header className="topbar">
        <h1 className="wordmark">
          <img src="/icon.svg" alt="" width="26" height="26" />
          PaperMind
        </h1>
        <button
          className="button documents-toggle"
          aria-expanded={documentsOpen}
          aria-controls="documents"
          onClick={() => setDocumentsOpen(open => !open)}
        >
          {documentsOpen ? 'Hide documents' : documents.length ? `Documents (${documents.length})` : 'Add documents'}
        </button>
      </header>

      <Documents
        open={documentsOpen}
        documents={documents}
        uploads={uploads}
        disabled={!ready}
        error={error}
        onUpload={upload}
        onRemove={remove}
        onRetry={loadDocuments}
        onDismiss={id => setUploads(list => list.filter(u => u.id !== id))}
      />

      <main className="conversation">
        <ServerNotice status={server.status} onRetry={server.retry} />
        <Conversation
          turns={turns}
          ready={ready}
          hasDocuments={documents.length > 0}
          activeSource={source}
          onAsk={ask}
          onRetry={turn => run(turn, toHistory(turns.filter(t => t.id < turn.id)))}
          onClear={() => { setTurns([]); setSource(null) }}
          onOpenSource={openSource}
        />
      </main>

      {source && <SourcePanel source={source} onClose={closeSource} />}
    </div>
  )
}
