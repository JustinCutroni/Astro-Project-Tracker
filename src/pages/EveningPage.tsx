import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { bulkPut, useCollection } from '../firebase/firestoreDb'
import { FrameTable } from '../components/FrameTable'
import { moveBatch, renumber } from '../lib/captureOrder'
import { hasEveningOrder, moveRun, sortEvening } from '../lib/evening'
import { addDays, formatDate, isBareDate, today } from '../lib/format'
import { nowIso } from '../lib/ids'
import { projectName } from '../lib/projectGroups'
import { useEvening } from '../lib/useEvening'
import type { FilterDef, Frame, Project, Session } from '../types/models'

// One evening's frame batches from every target, in the order they're shot.
export function EveningPage() {
  const params = useParams()
  const navigate = useNavigate()
  // The date is in the address, which anyone can mistype.
  const date = isBareDate(params.date) ? params.date : today()

  const evening = useEvening(date)
  const projects = useCollection<Project>('projects')
  const filters = useCollection<FilterDef>('filters')
  const [reordering, setReordering] = useState(false)

  if (!evening || !projects || !filters) return null

  const ordered = sortEvening(evening, filters)
  const arranged = hasEveningOrder(evening)
  const positions = new Map(ordered.filter((f) => Number.isFinite(f.captureOrder)).map((f, i) => [f.id, i + 1]))
  const emptySessions = evening.sessions.filter((s) => !ordered.some((f) => f.sessionId === s.id))

  function openDate(next: string) {
    // The date box is blank or half-typed for a moment while editing.
    if (!isBareDate(next)) return
    setReordering(false)
    navigate(`/evening/${next}`, { replace: true })
  }

  async function saveOrder(next: Frame[]) {
    await bulkPut<Frame>('frames', renumber(next, nowIso()))
  }

  function targetName(session: Session | undefined): string {
    const project = projects!.find((p) => p.id === session?.projectId)
    return project ? projectName(project) : 'Unknown project'
  }

  function sessionLink(session: Session) {
    return <Link to={`/projects/${session.projectId}/sessions/${session.id}`}>{targetName(session)}</Link>
  }

  function sessionHeading(sessionId: string) {
    const session = evening!.sessions.find((s) => s.id === sessionId)
    return session && sessionLink(session)
  }

  return (
    <div>
      <Link to="/" className="back-link">
        &lsaquo; Dashboard
      </Link>
      <div className="page-header">
        <h2>Evening of {formatDate(date)}</h2>
        {reordering ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setReordering(false)}>
            Done
          </button>
        ) : (
          ordered.length > 1 && (
            <button type="button" className="btn btn-sm" onClick={() => setReordering(true)}>
              Reorder
            </button>
          )
        )}
      </div>

      <div className="form-row form-row-end evening-dates">
        <button type="button" className="btn" onClick={() => openDate(addDays(date, -1))}>
          Previous
        </button>
        <div className="form-field">
          <label htmlFor="eveningDate">Date</label>
          <input id="eveningDate" type="date" value={date} onChange={(e) => openDate(e.target.value)} />
        </div>
        <button type="button" className="btn" onClick={() => openDate(addDays(date, 1))}>
          Next
        </button>
      </div>

      {evening.sessions.length === 0 && <div className="empty-state">No sessions on this date.</div>}

      {ordered.length > 1 && !arranged && (
        <p className="muted">
          No order saved for the whole evening yet, so targets are listed one after another. Use Reorder to set one.
        </p>
      )}

      {ordered.length > 0 && (
        <div className="card table-card">
          <FrameTable
            frames={ordered}
            filters={filters}
            positions={positions}
            onMove={reordering ? (id, step) => saveOrder(moveBatch(ordered, id, step)) : undefined}
            onMoveRun={reordering ? (id, step) => saveOrder(moveRun(ordered, id, step)) : undefined}
            frameLink={(frame) => `/projects/${frame.projectId}/sessions/${frame.sessionId}/frames/${frame.id}`}
            sessionHeading={sessionHeading}
          />
        </div>
      )}

      {emptySessions.length > 0 && (
        <div className="card">
          <h3>No frames yet</h3>
          {emptySessions.map((s) => (
            <div className="list-item" key={s.id}>
              {sessionLink(s)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
