import { getSessionId } from './session'

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status // 0 means the server could not be reached
  }
}

async function request(path, options = {}) {
  let res
  try {
    res = await fetch(BASE + path, {
      ...options,
      headers: { 'X-Session-Id': getSessionId(), ...options.headers },
    })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.")
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    const detail = typeof body?.detail === 'string' ? body.detail : null
    throw new ApiError(res.status, detail || `The server had a problem (error ${res.status}). Try again.`)
  }
  return res.status === 204 ? null : res.json()
}

export const listDocuments = () => request('/documents').then(r => r.documents)

export const deleteDocument = id => request(`/documents/${id}`, { method: 'DELETE' })

export function uploadDocument(file) {
  const body = new FormData()
  body.append('files', file)
  return request('/upload', { method: 'POST', body }).then(r => r.uploaded[0])
}

export const ask = (question, history) =>
  request('/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  })

/** True if the server answers. Never throws. */
export async function ping() {
  try {
    // No session header here: that keeps it a simple request without a CORS preflight.
    const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(90_000) })
    return res.ok
  } catch {
    return false
  }
}

const MAX_FILE_MB = 10 // the server enforces this too; checking here saves a pointless upload

export function checkFile(file) {
  if (!file.name.toLowerCase().endsWith('.pdf')) return 'Only PDF files are supported.'
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `This file is larger than ${MAX_FILE_MB} MB.`
  return null
}
