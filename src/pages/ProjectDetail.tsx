import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { removeDoc, removeWhere, useCollection, useDocument } from '../firebase/firestoreDb'
import { PipelineProgress } from '../components/PipelineProgress'
import { StatusBadge } from '../components/StatusBadge'
import { daysSince, formatDate, formatMinutes, today } from '../lib/format'
import {
  pipelineProgress,
  STATUS_DOT,
  STATUS_LABEL,
} from '../lib/status'
import {
  integrationMinutesForFrames,
  plannedIntegrationMinutesForFrames,
  totalExposureSeconds,
  type FilterDef,
  type Frame,
  type Project,
  type Session,
  type SessionLog,
} from '../types/models'
import { sortFilters } from '../lib/filters'
import { projectInspiration } from '../lib/projectInspiration'
import { TextCard } from '../components/TextCard'
import { SessionTable } from '../components/SessionTable'
import { SelectionBar } from '../components/TableSelection'
import { deleteSessions } from '../lib/deleteRecords'
import { deleteSessionsPrompt } from '../lib/deletePrompts'
import { allSelected, selectedAmong, toggleAll, toggleId } from '../lib/selection'

export function ProjectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()

  const project = useDocument<Project>('projects', id)
  const sessions = useCollection<Session>('sessions', { field: 'projectId', value: id })
  const frames = useCollection<Frame>('frames', { field: 'projectId', value: id })
  const filtersRaw = useCollection<FilterDef>('filters')
  // Ticked sessions; null when the table isn't in select mode.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [deleting, setDeleting] = useState(false)

  if (!project || !sessions || !frames || !filtersRaw) return null
  const filters = sortFilters(filtersRaw)

  const inspiration = projectInspiration(project)
  const sortedSessions = [...sessions].sort((a, b) => b.date.localeCompare(a.date))
  const totalMinutes = integrationMinutesForFrames(frames)
  // Only past/today sessions count as a "capture" - a session scheduled
  // for next week isn't one yet, and would otherwise show a negative
  // "days since".
  const lastCaptureDate = sortedSessions.find((s) => s.date <= today())?.date
  const plannedMinutes = plannedIntegrationMinutesForFrames(frames)
  const percentDone =
    plannedMinutes > 0 ? Math.min(100, Math.round((totalMinutes / plannedMinutes) * 100)) : undefined

  const minutesByFilter = new Map<string, number>()
  for (const frame of frames) {
    if (frame.frameType !== 'light' || frame.status === 'planning' || !frame.filterId) continue
    const minutes = totalExposureSeconds(frame) / 60
    minutesByFilter.set(frame.filterId, (minutesByFilter.get(frame.filterId) || 0) + minutes)
  }

  // One row per filter with light time, in catalog order. A filter that's no
  // longer in the catalog still gets a row, named from the batches themselves.
  const filterRows = [
    ...filters.filter((f) => minutesByFilter.has(f.id)).map((f) => ({ id: f.id, name: f.description })),
    ...[...minutesByFilter.keys()]
      .filter((id) => !filters.some((f) => f.id === id))
      .map((id) => ({
        id,
        name: frames.find((fr) => fr.filterId === id)?.filterName ?? 'Unknown filter',
      })),
  ].map((row) => ({ ...row, minutes: minutesByFilter.get(row.id)! }))

  const sessionIds = sortedSessions.map((s) => s.id)
  const toDelete = selected ? selectedAmong(selected, sessionIds) : []

  async function handleDeleteSelected() {
    if (!project || toDelete.length === 0 || deleting) return
    const batchCount = frames!.filter((f) => toDelete.includes(f.sessionId)).length
    if (!confirm(deleteSessionsPrompt(toDelete.length, batchCount))) return
    setDeleting(true)
    try {
      await deleteSessions(project.id, toDelete)
      setSelected(null)
    } finally {
      setDeleting(false)
    }
  }

  async function handleDelete() {
    if (!project) return
    if (!confirm(`Delete "${project.projectName || project.target}" and all its sessions?`)) return
    await removeWhere<SessionLog>('sessionLogs', 'projectId', project.id)
    await removeWhere<Frame>('frames', 'projectId', project.id)
    await removeWhere<Session>('sessions', 'projectId', project.id)
    await removeDoc('projects', project.id)
    navigate('/projects')
  }

  return (
    <div>
      <Link to="/projects" className="back-link">
        &lsaquo; Projects
      </Link>
      <div className="page-header">
        <div>
          <h2>{project.projectName || project.target}</h2>
          {project.projectName && <div className="muted">{project.target}</div>}
        </div>
        <StatusBadge
          label={STATUS_LABEL[project.status]}
          dot={STATUS_DOT[project.status]}
        />
      </div>

      <div className="card">
        <div className="card-title-row">
          <h3>Overall progress</h3>
          <span className="muted">{pipelineProgress(project, frames)}%</span>
        </div>
        <PipelineProgress percent={pipelineProgress(project, frames)} status={project.status} />
      </div>

      <div className="stat-grid">
        <div className="stat-box">
          <div className="value">{sessions.length}</div>
          <div className="label">Sessions</div>
        </div>
        <div className="stat-box">
          <div className="value">
            {formatMinutes(totalMinutes)} / {formatMinutes(plannedMinutes)}
          </div>
          <div className="label">Captured / planned integration</div>
        </div>
      </div>

      <div className="muted" style={{ marginBottom: percentDone !== undefined ? '0.3rem' : '0.75rem' }}>
        {lastCaptureDate
          ? `${daysSince(lastCaptureDate)} day${daysSince(lastCaptureDate) === 1 ? '' : 's'} since last capture`
          : 'No sessions yet'}
        {percentDone !== undefined && ` · ${percentDone}% of planned light integration captured`}
      </div>
      {percentDone !== undefined && (
        <div className="progress-track" style={{ marginBottom: '0.75rem' }}>
          <div className="progress-fill" style={{ width: `${percentDone}%` }} />
        </div>
      )}

      {minutesByFilter.size > 0 && (
        <div className="card">
          {filterRows.map((row) => (
            <div className="list-item" key={row.id}>
              <span>{row.name}</span>
              <span className="muted">{formatMinutes(row.minutes)}</span>
            </div>
          ))}
        </div>
      )}

      {project.targetInfo?.trim() && <TextCard title="Target info" text={project.targetInfo.trim()} />}
      {inspiration && <TextCard title="Inspiration" text={inspiration} />}

      <div className="muted" style={{ marginBottom: '0.75rem' }}>
        Created {formatDate(project.createdAt)}
        {project.updatedAt !== project.createdAt ? ` · Updated ${formatDate(project.updatedAt)}` : ''}
      </div>

      <div className="form-actions">
        <Link to={`/projects/${project.id}/edit`} className="btn">
          Edit project
        </Link>
        <Link to={`/projects/${project.id}/astrobin`} className="btn">
          Export to AstroBin
        </Link>
        {project.astrobinUrl && (
          <a href={project.astrobinUrl} className="btn" target="_blank" rel="noopener noreferrer">
            View on AstroBin
          </a>
        )}
        <button className="btn btn-danger" onClick={handleDelete}>
          Delete
        </button>
      </div>

      <div className="page-header" style={{ marginTop: '1.5rem' }}>
        <h2>Sessions</h2>
        {!selected && sortedSessions.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
            Select
          </button>
        )}
      </div>

      {sortedSessions.length === 0 && (
        <div className="empty-state">No sessions logged yet.</div>
      )}

      {sortedSessions.length > 0 && (
        <div className="card table-card">
          {selected && (
            <SelectionBar
              count={toDelete.length}
              busy={deleting}
              onDelete={handleDeleteSelected}
              onCancel={() => setSelected(null)}
            />
          )}
          <SessionTable
            sessions={sortedSessions}
            frames={frames}
            sessionLink={(session) => `/projects/${project.id}/sessions/${session.id}`}
            selection={
              selected
                ? {
                    selected,
                    allSelected: allSelected(selected, sessionIds),
                    onToggle: (id) => setSelected(toggleId(selected, id)),
                    onToggleAll: () => setSelected(toggleAll(selected, sessionIds)),
                  }
                : undefined
            }
          />
        </div>
      )}

      <Link to={`/projects/${project.id}/sessions/new`} className="fab" aria-label="New session">
        +
      </Link>
    </div>
  )
}
