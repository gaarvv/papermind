import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'

const DOC = { doc_id: 'd1', filename: 'kettle.pdf', pages: 2, chunks: 2 }
const SOURCE = {
  number: 1, doc_id: 'd1', filename: 'kettle.pdf', page: 2, text: 'Two years.',
  boxes: [{ x: 0.1, y: 0.1, w: 0.5, h: 0.02 }],
}
const ANSWER = { answer: 'It lasts **24 months** [1].', sources: [SOURCE] }
const HEALTHY = [200, { status: 'ok', llm_configured: true }]

/** Each route returns [status, body], or throws like a network failure. */
let routes
let calls

beforeEach(() => {
  calls = []
  routes = {
    'GET /health': () => HEALTHY,
    'GET /documents': () => [200, { documents: [DOC] }],
    'GET /documents/d1/pages/2': () => [200, {}],
    'DELETE /documents/d1': () => [200, {}],
    'POST /query': () => [200, ANSWER],
  }
  vi.stubGlobal('fetch', async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${new URL(url).pathname}`
    calls.push({ key, options })
    const [status, body] = routes[key]()
    return new Response(JSON.stringify(body), { status })
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const queries = () => calls.filter(c => c.key === 'POST /query').map(c => JSON.parse(c.options.body))

async function ask(text) {
  const box = await screen.findByLabelText('Your question')
  await waitFor(() => expect(box).toBeEnabled())
  await userEvent.type(box, `${text}{Enter}`)
}

const citation = () => screen.findByRole('button', { name: 'Source 1: kettle.pdf, page 2' })

test('opens the cited page with its lines highlighted', async () => {
  const { container } = render(<App />)
  await ask('How long is the warranty?')
  await userEvent.click(await citation())
  fireEvent.load(await screen.findByAltText('Page 2 of kettle.pdf'))
  expect(container.querySelectorAll('.highlight')).toHaveLength(1)
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('button', { name: 'Close page' })).not.toBeInTheDocument()
})

test('sends finished turns with a follow-up, but not failed ones', async () => {
  render(<App />)
  await ask('How long?')
  await citation()
  routes['POST /query'] = () => [429, { detail: 'Too many questions.' }]
  await ask('Broken?')
  await screen.findByText('Too many questions.')
  await ask('And repairs?')
  await waitFor(() => expect(queries()).toHaveLength(3))
  expect(queries()[0].history).toEqual([])
  expect(queries()[2].history).toEqual([
    { role: 'user', content: 'How long?' },
    { role: 'assistant', content: ANSWER.answer },
  ])
})

test('a failed question can be asked again', async () => {
  routes['POST /query'] = () => [429, { detail: 'Too many questions.' }]
  render(<App />)
  await ask('How long?')
  await screen.findByText('Too many questions.')
  routes['POST /query'] = () => [200, ANSWER]
  await userEvent.click(screen.getByRole('button', { name: 'Ask again' }))
  expect(await screen.findByText('24 months')).toBeInTheDocument()
  expect(screen.queryByText('Too many questions.')).not.toBeInTheDocument()
})

test('one failed upload does not stop the next', async () => {
  routes['POST /upload'] = () => [200, { uploaded: [{ doc_id: 'd2', filename: 'good.pdf', pages: 1, chunks: 1 }] }]
  const { container } = render(<App />)
  await screen.findByTitle('kettle.pdf')
  fireEvent.change(container.querySelector('input[type=file]'), {
    target: { files: [new File(['x'], 'notes.txt'), new File(['%PDF'], 'good.pdf')] },
  })
  expect(await screen.findByText('1 page')).toBeInTheDocument()
  expect(screen.getByText('This is not a PDF.')).toBeInTheDocument()
})

test('keeps a document when removing it fails', async () => {
  routes['DELETE /documents/d1'] = () => [500, null]
  render(<App />)
  const remove = await screen.findByRole('button', { name: 'Remove kettle.pdf' })
  await userEvent.click(remove)
  expect(await screen.findByText(/Couldn't remove kettle.pdf/)).toBeInTheDocument()
  expect(remove).toBeInTheDocument()
  routes['DELETE /documents/d1'] = () => [200, {}]
  await userEvent.click(remove)
  await waitFor(() => expect(remove).not.toBeInTheDocument())
})

test('says the server is waking, then recovers', async () => {
  vi.useFakeTimers()
  routes['GET /health'] = () => { throw new TypeError('network') }
  render(<App />)
  await act(() => vi.advanceTimersByTimeAsync(2600))
  expect(screen.getByText(/Waking the server/)).toBeInTheDocument()
  routes['GET /health'] = () => HEALTHY
  await act(() => vi.advanceTimersByTimeAsync(3100))
  expect(screen.queryByText(/Waking the server/)).not.toBeInTheDocument()
})
