const API = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')

// A random ID kept in this browser. The server files documents under it, so
// visitors only ever see their own.
function workspaceId() {
  const key = 'papermind-workspace'
  let id = null
  try { id = localStorage.getItem(key) } catch { /* storage blocked */ }
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    try { localStorage.setItem(key, id) } catch { /* lasts until the tab closes */ }
  }
  return id
}

const WORKSPACE = workspaceId()

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status // undefined when the server couldn't be reached
  }
}

async function request(path, options = {}) {
  let res
  try {
    res = await fetch(API + path, {
      ...options,
      headers: { 'X-Workspace-Id': WORKSPACE, ...options.headers },
    })
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.")
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const detail = typeof body?.detail === 'string' ? body.detail : `The server returned an error (${res.status}).`
    throw new ApiError(detail, res.status)
  }
  return res
}

const json = async (...args) => (await request(...args)).json()

export const getHealth = () => json('/health', { signal: AbortSignal.timeout(20_000) })

export const getDocuments = async () => (await json('/documents')).documents

export async function uploadPdf(file) {
  const form = new FormData()
  form.append('files', file)
  return (await json('/upload', { method: 'POST', body: form })).uploaded[0]
}

export const deleteDocument = id => request(`/documents/${id}`, { method: 'DELETE' })

export const askQuestion = (question, history) =>
  json('/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  })

const pages = new Map()

/** URL of a rendered page. Fetched by hand because <img> can't send our header. */
export function getPageUrl(docId, page) {
  const key = `${docId}/${page}`
  if (!pages.has(key)) {
    const url = request(`/documents/${docId}/pages/${page}`)
      .then(res => res.blob())
      .then(blob => URL.createObjectURL(blob))
    url.catch(() => pages.delete(key))
    pages.set(key, url)
  }
  return pages.get(key)
}
