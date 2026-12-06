import { Link, useNavigate } from 'react-router-dom'
import { formatDate, formatMinutes } from '../lib/format'
import { STATUS_DOT, STATUS_LABEL } from '../lib/status'
import { integrationMinutesForFrames, type Frame, type Session } from '../types/models'

// One row per session, laid out like the frame table on the session page.
// The whole row opens the session; the link in the first cell is there for
// keyboard and screen-reader users.
export function SessionTable({
  sessions,
  frames,
  sessionLink,
}: {
  sessions: Session[]
  frames: Frame[]
  sessionLink: (session: Session) => string
}) {
  const navigate = useNavigate()

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">Date / location</th>
            <th scope="col" className="num">Batches</th>
            <th scope="col" className="num">Integration</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((session) => {
            const sessionFrames = frames.filter((f) => f.sessionId === session.id)
            return (
              <tr key={session.id} onClick={() => navigate(sessionLink(session))}>
                <td className="main-cell">
                  <Link to={sessionLink(session)} onClick={(e) => e.stopPropagation()}>
                    {formatDate(session.date)}
                  </Link>
                  <div className="muted">{session.location || 'No location set'}</div>
                </td>
                <td className="num">{sessionFrames.length}</td>
                <td className="num">
                  {sessionFrames.length > 0 ? formatMinutes(integrationMinutesForFrames(sessionFrames)) : '—'}
                </td>
                <td>
                  <span
                    className="status-dot-label"
                    style={{ '--dot': STATUS_DOT[session.status] } as React.CSSProperties}
                  >
                    <span className="status-text">{STATUS_LABEL[session.status]}</span>
                  </span>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
