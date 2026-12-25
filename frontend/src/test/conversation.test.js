import { linkCitations, toHistory } from '../lib/conversation'

test('links known citations only', () => {
  const sources = [{ id: 1 }, { id: 2 }]
  expect(linkCitations('A [1][2], B [7], C [1](x)', sources))
    .toBe('A [1](#source-1)[2](#source-2), B [7], C [1](x)')
})

test('history keeps the last three finished turns', () => {
  const turn = (n, status = 'done') => ({ question: `q${n}`, answer: `a${n}`, status })
  const history = toHistory([turn(1), turn(2), turn(3), turn(4), turn(5, 'error')])
  expect(history.map(m => m.content)).toEqual(['q2', 'a2', 'q3', 'a3', 'q4', 'a4'])
})
