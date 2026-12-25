import { useCallback, useEffect, useRef, useState } from 'react'
import * as api from './api'
import Composer from './components/Composer'
import PagePane from './components/PagePane'
import Shelf from './components/Shelf'
import Thread from './components/Thread'
import Welcome from './components/Welcome'
import './App.css'

const MAX_FILE_MB = 20
const INK_COUNT = 6
const SAMPLE = 'how-paper-is-made.pdf'
const SAMPLE_QUESTIONS = [
  'Why does old newspaper turn yellow?',
  'How do mechanical and chemical pulping differ?',
  'How many times can paper be recycled?',
]

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

export default function App() {
  const [server, setServer] = useState('connecting') // connecting | waking | ready | down
  const [canAnswer, setCanAnswer] = useState(true)
  const [documents, setDocuments] = useState([])
  const [uploads, setUploads] = useState([]) // { id, name, error? }
  const [entries, setEntries] = useState([]) // { id, question, answer?, sources?, error? }
  const [open, setOpen] = useState(null) // { source, byClick }
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const nextId = useRef(1)
  const fileInput = useRef(null)

  // ── Server ───────────────────────────────────────────────────────────────

  // Free hosting sleeps when idle and takes up to a minute to come back.
  const connect = useCallback(async () => {
    setServer('connecting')
    const slow = setTimeout(() => setServer('waking'), 2500)
    const giveUpAt = Date.now() + 100_000
    try {
      for (;;) {
        try {
          const health = await api.getHealth()
          const docs = await api.getDocuments()
          setCanAnswer(health.llm_configured)
          setDocuments(prev => mergeDocuments(prev, docs))
          setServer('ready')
          return
        } catch {
          if (Date.now() > giveUpAt) { setServer('down'); return }
          await wait(3000)
        }
      }
    } finally {
      clearTimeout(slow)
    }
  }, [])

  useEffect(() => { connect() }, [connect])

  // ── Documents ────────────────────────────────────────────────────────────

  async function addFiles(files) {
    const queue = Array.from(files).map(file => ({ id: nextId.current++, name: file.name, file }))
    setNotice('')
    setUploads(prev => [...prev, ...queue.map(({ id, name }) => ({ id, name }))])

    for (const { id, name, file } of queue) {
      try {
        if (!name.toLowerCase().endsWith('.pdf')) throw new Error('This is not a PDF.')
        if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`This is larger than ${MAX_FILE_MB} MB.`)
        const doc = await api.uploadPdf(file)
        setDocuments(prev => mergeDocuments(prev, [...prev, doc]))
        setUploads(prev => prev.filter(u => u.id !== id))
      } catch (e) {
        setUploads(prev => prev.map(u => (u.id === id ? { ...u, error: e.message } : u)))
      }
    }
  }

  async function addSample() {
    try {
      const res = await fetch(`/${SAMPLE}`)
      if (!res.ok) throw new Error()
      await addFiles([new File([await res.blob()], SAMPLE, { type: 'application/pdf' })])
    } catch {
      setNotice("Couldn't load the sample. Add a PDF of your own instead.")
    }
  }

  async function removeDocument(doc) {
    try {
      await api.deleteDocument(doc.doc_id)
    } catch (e) {
      if (e.status !== 404) {
        setNotice(`Couldn't remove ${doc.filename}. ${e.message}`)
        return
      }
    }
    setDocuments(prev => prev.filter(d => d.doc_id !== doc.doc_id))
    setOpen(prev => (prev?.source.doc_id === doc.doc_id ? null : prev))
  }

  // Dropping works anywhere in the window.
  const addFilesRef = useRef(addFiles)
  useEffect(() => { addFilesRef.current = addFiles })
  useEffect(() => {
    let depth = 0
    const hasFiles = e => e.dataTransfer?.types.includes('Files')
    const enter = e => { if (hasFiles(e)) { depth++; setDragging(true) } }
    const leave = e => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false) } }
    const over = e => { if (hasFiles(e)) e.preventDefault() }
    const drop = e => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      addFilesRef.current(e.dataTransfer.files)
    }
    const events = { dragenter: enter, dragleave: leave, dragover: over, drop }
    for (const [name, fn] of Object.entries(events)) window.addEventListener(name, fn)
    return () => { for (const [name, fn] of Object.entries(events)) window.removeEventListener(name, fn) }
  }, [])

  // ── Questions ────────────────────────────────────────────────────────────

  async function ask(question, retryId) {
    const id = retryId ?? nextId.current++
    // Earlier answers let a follow-up like "why?" make sense.
    const history = entries
      .filter(e => e.answer && e.id !== id)
      .slice(-3)
      .flatMap(e => [{ role: 'user', content: e.question }, { role: 'assistant', content: e.answer }])
    setNotice('')
    setEntries(prev => [...prev.filter(e => e.id !== id), { id, question }])
    let result
    try {
      result = await api.askQuestion(question, history)
      // Put the evidence beside the answer when there is room for both.
      if (result.sources.length && window.matchMedia('(min-width: 1100px)').matches) {
        setOpen({ source: result.sources[0], byClick: false })
      }
    } catch (e) {
      result = { error: e.message }
      // The server restarted and forgot our files; show the shelf as it really is.
      if (e.status === 409) api.getDocuments().then(docs => setDocuments(p => mergeDocuments(p, docs)), () => {})
    }
    setEntries(prev => prev.map(e => (e.id === id ? { ...e, ...result } : e)))
  }

  // ── View ─────────────────────────────────────────────────────────────────

  const pickFiles = () => fileInput.current.click()
  const showSource = source => setOpen({ source, byClick: true })
  const closePane = useCallback(() => setOpen(null), [])
  const inkOf = docId => documents.find(d => d.doc_id === docId)?.ink
  const asking = entries.some(e => !e.answer && !e.error)
  const ready = server === 'ready'
  const isEmpty = documents.length === 0 && entries.length === 0

  return (
    <div className={`app ${open ? 'has-pane' : ''}`}>
      <Shelf
        documents={documents}
        uploads={uploads}
        canAdd={ready}
        onAdd={pickFiles}
        onRemove={removeDocument}
        onDismiss={id => setUploads(prev => prev.filter(u => u.id !== id))}
        onOpen={doc => showSource({ doc_id: doc.doc_id, filename: doc.filename, page: 1, boxes: [] })}
      />

      <main className="desk">
        <Status server={server} canAnswer={canAnswer} onRetry={connect} notice={notice} onDismiss={() => setNotice('')} />
        {isEmpty ? (
          <Welcome onAdd={pickFiles} onSample={addSample} disabled={!ready} busy={uploads.some(u => !u.error)} />
        ) : (
          <>
            <Thread
              entries={entries}
              inkOf={inkOf}
              openSource={open?.source}
              onSource={showSource}
              onRetry={entry => ask(entry.question, entry.id)}
              canRetry={!asking && documents.length > 0}
              suggestions={documents.some(d => d.filename === SAMPLE) ? SAMPLE_QUESTIONS : []}
              onSuggestion={question => ask(question)}
            />
            <Composer onAsk={question => ask(question)} disabled={!ready || documents.length === 0} asking={asking} />
          </>
        )}
      </main>

      {open && (
        <PagePane
          source={open.source}
          pageCount={documents.find(d => d.doc_id === open.source.doc_id)?.pages}
          ink={inkOf(open.source.doc_id)}
          takeFocus={open.byClick}
          onClose={closePane}
        />
      )}

      {dragging && <div className="drop-veil"><p>Drop PDFs to add them</p></div>}
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={e => { addFiles(e.target.files); e.target.value = '' }}
      />
    </div>
  )
}

function Status({ server, canAnswer, onRetry, notice, onDismiss }) {
  let content = null
  if (server === 'waking') content = <p>Waking the server. This can take up to a minute.</p>
  else if (server === 'down') content = <><p>The server isn't responding.</p><button onClick={onRetry}>Try again</button></>
  else if (notice) content = <><p>{notice}</p><button onClick={onDismiss}>Dismiss</button></>
  else if (!canAnswer) content = <p>Answers are off: the server has no GROQ_API_KEY set. You can still add and read PDFs.</p>
  return <div role="status">{content && <div className="status">{content}</div>}</div>
}

/** Keep each document's highlighter colour, and give new ones the least-used colour. */
function mergeDocuments(previous, next) {
  const inks = new Map(previous.map(d => [d.doc_id, d.ink]))
  const used = next.map(d => inks.get(d.doc_id)).filter(Boolean)
  return next.map(doc => {
    let ink = inks.get(doc.doc_id)
    if (!ink) {
      const uses = Array.from({ length: INK_COUNT }, (_, i) => used.filter(u => u === i + 1).length)
      ink = uses.indexOf(Math.min(...uses)) + 1
      used.push(ink)
    }
    return { ...doc, ink }
  })
}
