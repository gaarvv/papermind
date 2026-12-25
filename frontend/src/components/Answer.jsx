import { createContext, useContext } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { linkCitations } from '../lib/conversation'

const Sources = createContext(null) // { sources, activeSource, onOpenSource }

function Citation({ source }) {
  const { activeSource, onOpenSource } = useContext(Sources)
  return (
    <button
      className="citation"
      aria-label={`Source ${source.id}: ${source.filename}, page ${source.page}`}
      aria-pressed={activeSource === source}
      title={`${source.filename}, page ${source.page}`}
      onClick={e => onOpenSource(source, e.currentTarget)}
    >
      {source.id}
    </button>
  )
}

function Link({ href = '', children }) {
  const { sources } = useContext(Sources)
  const cited = href.match(/^#source-(\d+)$/)
  const source = cited && sources.find(s => s.id === Number(cited[1]))
  if (source) return <Citation source={source} />
  return <a href={href} target="_blank" rel="noreferrer">{children}</a>
}

// Defined once, outside the component. If these were created on each render,
// React would rebuild the citation buttons and keyboard focus would be lost.
const components = {
  a: Link,
  table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
}
const plugins = [remarkGfm]

export default function Answer({ turn, activeSource, onOpenSource }) {
  const { answer, sources } = turn
  return (
    <Sources.Provider value={{ sources, activeSource, onOpenSource }}>
      <div className="answer">
        {/* No images: a malicious PDF could make the model emit one that leaks data through its URL. */}
        <Markdown remarkPlugins={plugins} disallowedElements={['img']} components={components}>
          {linkCitations(answer, sources)}
        </Markdown>
        {sources.length > 0 && (
          <ul className="source-list" aria-label="Sources">
            {sources.map(s => (
              <li key={s.id}>
                <Citation source={s} />
                <span>{s.filename}, page {s.page}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sources.Provider>
  )
}
