export default function ServerNotice({ status, onRetry }) {
  return (
    <div role="status" className="server-notice-slot">
      {status === 'waking' && (
        <p className="server-notice">
          <span className="spinner" aria-hidden="true" />
          Waking the server. It sleeps when nobody is using it, and starting up takes about a minute.
        </p>
      )}
      {status === 'down' && (
        <p className="server-notice is-down">
          The server isn't responding.
          <button className="button" onClick={onRetry}>Try again</button>
        </p>
      )}
    </div>
  )
}
