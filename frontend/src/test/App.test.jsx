import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'

const DOC = { doc_id: 'd1', filename: 'warranty.pdf', pages: 2 }
const SOURCE = { id: 1, doc_id: 'd1', filename: 'warranty.pdf', page: 2, text: 'Twenty four months from purchase.' }
const ANSWER = { answer: 'It lasts **24 months** [1].', sources: [SOURCE] }

/** Each route is a function returning [status, body], or throwing for a network failure. */
let routes
let calls

beforeEach(() => {
  localStorage.clear()
  calls = []
  routes = {
    'GET /health': () => [200, { status: 'ok' }],
    'GET /documents': () => [200, { documents: [DOC] }],
    'POST /query': () => [200, ANSWER],
    'DELETE /documents/d1': () => [204],
  }
  vi.stubGlobal('fetch', async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${new URL(url).pathname}`
    calls.push({ key, options })
    const [status, body] = await routes[key]()
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const last = key => calls.filter(c => c.key === key).at(-1).options

async function ask(text) {
  await waitFor(() => expect(screen.getByLabelText('Your question')).toBeEnabled())
  await userEvent.type(screen.getByLabelText('Your question'), `${text}{Enter}`)
}

const pdf = (name = 'new.pdf') => new File(['%PDF'], name, { type: 'application/pdf' })
const choose = (...files) =>
  fireEvent.change(screen.getByLabelText('Choose PDF files'), { target: { files } })

test('asks a question and opens the cited passage', async () => {
  render(<App />)
  await ask('How long?')
  expect(await screen.findByText('24 months')).toBeInTheDocument()

  const citation = screen.getAllByRole('button', { name: 'Source 1: warranty.pdf, page 2' })[0]
  await userEvent.click(citation)
  const panel = screen.getByRole('complementary', { name: 'Source 1' })
  expect(within(panel).getByText(SOURCE.text)).toBeInTheDocument()
  expect(panel).toHaveFocus()

  await userEvent.keyboard('{Escape}')
  expect(panel).not.toBeInTheDocument()
  expect(citation).toHaveFocus()
})

test('sends earlier turns with a follow-up, and the same session every time', async () => {
  render(<App />)
  await ask('How long?')
  await screen.findByText('24 months')
  await ask('And repairs?')
  await waitFor(() => expect(calls.filter(c => c.key === 'POST /query')).toHaveLength(2))
  expect(JSON.parse(last('POST /query').body).history).toEqual([
    { role: 'user', content: 'How long?' },
    { role: 'assistant', content: ANSWER.answer },
  ])
  const sessions = new Set(calls.filter(c => c.key !== 'GET /health').map(c => c.options.headers['X-Session-Id']))
  expect(sessions.size).toBe(1)
  expect([...sessions][0]).toMatch(/^[0-9a-f]{32}$/)
})

test('a failed question can be asked again', async () => {
  routes['POST /query'] = () => [429, { detail: 'Quota used up.' }]
  render(<App />)
  await ask('How long?')
  expect(await screen.findByText(/Quota used up/)).toBeInTheDocument()
  routes['POST /query'] = () => [200, ANSWER]
  await userEvent.click(screen.getByRole('button', { name: 'Ask again' }))
  expect(await screen.findByText('24 months')).toBeInTheDocument()
  expect(screen.queryByText(/Quota used up/)).not.toBeInTheDocument()
})

test('explains when the server restarted and lost the files', async () => {
  routes['POST /query'] = () => [409, { detail: 'No documents' }]
  render(<App />)
  await ask('How long?')
  expect(await screen.findByText(/server restarted/)).toBeInTheDocument()
  expect(screen.queryByText('warranty.pdf')).not.toBeInTheDocument()
})

test('one failed upload does not stop the next', async () => {
  let n = 0
  routes['POST /upload'] = () =>
    n++ === 0
      ? [422, { detail: 'bad.pdf: This is not a valid PDF, or it is damaged.' }]
      : [200, { uploaded: [{ doc_id: 'd2', filename: 'good.pdf', pages: 1 }], failed: [] }]
  render(<App />)
  await screen.findByText('warranty.pdf')
  choose(new File(['x'], 'notes.txt'), pdf('bad.pdf'), pdf('good.pdf'))
  expect(await screen.findByText('1 page')).toBeInTheDocument()
  expect(screen.getByText('good.pdf')).toBeInTheDocument()
  expect(screen.getByText('notes.txt: Only PDF files are supported.')).toBeInTheDocument()
  expect(screen.getByText(/bad.pdf: This is not a valid PDF/)).toBeInTheDocument()
  expect(n).toBe(2)
})

test('removes a document, and keeps it when removal fails', async () => {
  routes['DELETE /documents/d1'] = () => [500, null]
  render(<App />)
  const remove = await screen.findByRole('button', { name: 'Remove warranty.pdf' })
  await userEvent.click(remove)
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't remove warranty.pdf")
  expect(screen.getByText('warranty.pdf')).toBeInTheDocument()
  routes['DELETE /documents/d1'] = () => [204]
  await userEvent.click(remove)
  await waitFor(() => expect(screen.queryByText('warranty.pdf')).not.toBeInTheDocument())
})

test('shows that the server is waking, then recovers', async () => {
  vi.useFakeTimers()
  routes['GET /health'] = () => { throw new TypeError('network') }
  render(<App />)
  await act(() => vi.advanceTimersByTimeAsync(2600))
  expect(screen.getByText(/Waking the server/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Upload PDFs' })).toBeDisabled()
  routes['GET /health'] = () => [200, {}]
  await act(() => vi.advanceTimersByTimeAsync(3100))
  expect(screen.queryByText(/Waking the server/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Upload PDFs' })).toBeEnabled()
})

test('gives up after three minutes and offers a retry', async () => {
  vi.useFakeTimers()
  routes['GET /health'] = () => { throw new TypeError('network') }
  render(<App />)
  await act(() => vi.advanceTimersByTimeAsync(190_000))
  expect(screen.getByText(/isn't responding/)).toBeInTheDocument()
  routes['GET /health'] = () => [200, {}]
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await act(() => vi.advanceTimersByTimeAsync(10))
  expect(screen.queryByText(/isn't responding/)).not.toBeInTheDocument()
})

test('never loads images from an answer', async () => {
  routes['POST /query'] = () => [200, { answer: 'Hi ![x](https://evil.test/?q=secret) there', sources: [] }]
  const { container } = render(<App />)
  await ask('How long?')
  await screen.findByText(/there/)
  expect(container.querySelector('img[src*="evil"]')).toBeNull()
})
