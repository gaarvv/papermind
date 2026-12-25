export default function Welcome({ onAdd, onSample, disabled, busy }) {
  return (
    <div className="welcome">
      <div className="welcome-text">
        <h2>Ask your PDFs a question. See the lines that answer it.</h2>
        <p>
          Add papers, reports or contracts and ask in plain language. Every answer links to its source,
          highlighted on the original page.
        </p>
        <div className="welcome-actions">
          <button className="button" onClick={onAdd} disabled={disabled || busy}>Add PDFs</button>
          <button className="button is-quiet" onClick={onSample} disabled={disabled || busy}>
            {busy ? 'Reading…' : 'Try a sample'}
          </button>
        </div>
        <p className="welcome-hint">Up to 10 PDFs, 20 MB each. <span>You can also drop them anywhere on this page.</span></p>
      </div>

      <figure className="specimen" aria-label="Example: a question and the highlighted passage that answers it">
        <p className="specimen-question">Why does old newspaper turn yellow?</p>
        <div className="specimen-page">
          <h3>Why old paper turns yellow</h3>
          <p>
            <mark>Lignin darkens when it is exposed to light and oxygen. A newspaper left on a windowsill
            can yellow within days because mechanical pulp keeps its lignin.</mark> Paper made from
            chemical pulp has far less and stays white for much longer.
          </p>
          <p>
            Acid is the other enemy. From the middle of the nineteenth century many mills sized paper
            with alum and rosin, which leaves the sheet acidic.
          </p>
        </div>
      </figure>
    </div>
  )
}
