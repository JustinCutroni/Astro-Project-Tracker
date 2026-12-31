import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { bulkPut, removeDoc, useCollection, useDocument } from '../firebase/firestoreDb'
import { downloadSessionLog, formatBytes, saveSessionLog } from '../lib/logStore'
import { formatDate, formatMinutes } from '../lib/format'
import { STATUS_DOT, STATUS_LABEL, FRAME_TYPE_LABEL } from '../lib/status'
import { changeSessionStatus } from '../lib/statusSync'
import { sortFilters } from '../lib/filters'
import { optionLabel, selectable } from '../lib/gear'
import { useGearCatalog } from '../lib/useGear'
import { GearList } from '../components/GearList'
import { TextCard } from '../components/TextCard'
import { FrameTable } from '../components/FrameTable'
import { SelectionBar } from '../components/TableSelection'
import { deleteFrames } from '../lib/deleteRecords'
import { deleteFramesPrompt } from '../lib/deletePrompts'
import { capturePositions, hasSavedOrder, moveBatch, renumberSession, sortByCaptureOrder, sortByFilter, sortByType } from '../lib/captureOrder'
import { framesOfOthers } from '../lib/evening'
import { useEvening } from '../lib/useEvening'
import { nowIso } from '../lib/ids'
import { allSelected, selectedAmong, toggleAll, toggleId } from '../lib/selection'
import {
  FRAME_TYPES,
  STATUSES,
  integrationMinutesForFrames,
  type FilterDef,
  type Frame,
  type FrameType,
  type Project,
  type Session,
  type SessionLog,
  type Status,
} from '../types/models'

type SortBy = 'order' | 'type' | 'filter' | 'newest'

export function SessionDetail() {
  const { projectId, sessionId } = useParams()

  const session = useDocument<Session>('sessions', sessionId)
  const frames = useCollection<Frame>('frames', { field: 'sessionId', value: sessionId })
  const filtersRaw = useCollection<FilterDef>('filters')
  const project = useDocument<Project>('projects', projectId)
  const logs = useCollection<SessionLog>('sessionLogs', { field: 'sessionId', value: sessionId })
  const catalog = useGearCatalog()
  const evening = useEvening(session?.date)

  const [typeFilter, setTypeFilter] = useState<FrameType | 'all'>('all')
  const [filterIdFilter, setFilterIdFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortBy>('order')
  const [logError, setLogError] = useState<string>()
  const [logBusy, setLogBusy] = useState(false)
  // Ticked frame batches; null when the table isn't in select mode.
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [deleting, setDeleting] = useState(false)
  // While reordering, every batch is listed in capture order with move buttons.
  const [reordering, setReordering] = useState(false)

  if (!session || !frames || !filtersRaw || !projectId || !evening) return null
  const filters = sortFilters(filtersRaw)

  const gear = session.gear
  const retiredIds = new Set(
    [...(catalog?.cameras ?? []), ...(catalog?.telescopes ?? []), ...(catalog?.mounts ?? []), ...(catalog?.filters ?? [])]
      .filter((g) => g.retiredAt)
      .map((g) => g.id),
  )

  const minutes = integrationMinutesForFrames(frames)
  const othersThatEvening = framesOfOthers(evening, session.id)

  async function handleStatusChange(to: Status) {
    if (!session || to === session.status) return
    await changeSessionStatus(session, frames ?? [], to)
  }

  async function handleLogFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    if (!file || !session || !projectId) return
    setLogError(undefined)
    setLogBusy(true)
    try {
      await saveSessionLog(file, { id: session.id, projectId })
    } catch (err) {
      setLogError(err instanceof Error ? err.message : 'Could not store the log file.')
    } finally {
      setLogBusy(false)
      input.value = ''
    }
  }

  async function handleRemoveLog(log: SessionLog) {
    if (!confirm(`Remove ${log.fileName}? The stored copy will be deleted.`)) return
    await removeDoc('sessionLogs', log.id)
  }

  const orderedFrames = sortByCaptureOrder(frames, filters)
  const sortedFrames: Record<SortBy, () => Frame[]> = {
    order: () => orderedFrames,
    type: () => sortByType(frames, filters),
    filter: () => sortByFilter(frames, filters),
    newest: () => [...frames].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }

  const visibleFrames = sortedFrames[sortBy]()
    .filter((f) => typeFilter === 'all' || f.frameType === typeFilter)
    .filter((f) => {
      if (filterIdFilter === 'all') return true
      if (filterIdFilter === 'none') return !f.filterId
      return f.filterId === filterIdFilter
    })

  const visibleIds = visibleFrames.map((f) => f.id)
  const toDelete = selected ? selectedAmong(selected, visibleIds) : []

  function startReordering() {
    setTypeFilter('all')
    setFilterIdFilter('all')
    setSortBy('order')
    setReordering(true)
  }

  async function handleMove(id: string, step: -1 | 1) {
    await bulkPut<Frame>('frames', renumberSession(moveBatch(orderedFrames, id, step), othersThatEvening, nowIso()))
  }

  async function handleDeleteSelected() {
    if (!session || !projectId || toDelete.length === 0 || deleting) return
    if (!confirm(deleteFramesPrompt(toDelete.length))) return
    setDeleting(true)
    try {
      await deleteFrames(projectId, session.id, toDelete)
      setSelected(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div>
      <Link to={`/projects/${projectId}`} className="back-link">
        &lsaquo; {project?.projectName || project?.target || 'Project'}
      </Link>
      <div className="page-header">
        <div>
          <h2>{formatDate(session.date)}</h2>
          {session.location && <div className="muted">{session.location}</div>}
          {evening.sessions.length > 1 && (
            <Link to={`/evening/${session.date}`} className="btn btn-sm evening-link">
              See the whole evening ({evening.sessions.length} sessions)
            </Link>
          )}
        </div>
      </div>

      <div className="status-picker" style={{ '--dot': STATUS_DOT[session.status] } as React.CSSProperties}>
        <label htmlFor="session-status">Status</label>
        <select
          id="session-status"
          value={session.status}
          onChange={(e) => handleStatusChange(e.target.value as Status)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>

      <div className="stat-grid">
        <div className="stat-box">
          <div className="value">{frames.length}</div>
          <div className="label">Frame batches</div>
        </div>
        <div className="stat-box">
          <div className="value">{formatMinutes(minutes)}</div>
          <div className="label">Integration time</div>
        </div>
      </div>

      {gear && (
        <GearList
          camera={gear.camera}
          telescope={gear.telescope}
          mount={gear.mount}
          filters={gear.filters}
          retiredIds={retiredIds}
        />
      )}

      {project?.targetInfo?.trim() && <TextCard title="Target info" text={project.targetInfo.trim()} />}

      {(session.filePath || session.notes) && (
        <div className="card">
          {session.filePath && (
            <div className="muted" style={{ marginBottom: session.notes ? '0.5rem' : 0 }}>
              Files: {session.filePath}
            </div>
          )}
          {session.notes && <div className="muted">{session.notes}</div>}
        </div>
      )}

      <div className="card">
        <h3>Log files</h3>
        {logs && logs.length === 0 && (
          <div className="muted">
            No logs stored. Upload the session's ASIAIR <code>Autorun_Log_*.txt</code> to keep it with
            this session. It's stored as-is and doesn't change any frames.
          </div>
        )}
        {[...(logs ?? [])]
          .sort((a, b) => b.importedAt.localeCompare(a.importedAt))
          .map((log) => (
            <div className="card-title-row" key={log.id} style={{ marginBottom: '0.5rem' }}>
              <div className="muted">
                {log.fileName} · {formatBytes(log.sizeBytes)} · added {formatDate(log.importedAt)}
              </div>
              <div>
                <button type="button" className="btn btn-sm" onClick={() => downloadSessionLog(log)}>
                  Download
                </button>{' '}
                <button type="button" className="btn btn-sm btn-danger" onClick={() => handleRemoveLog(log)}>
                  Remove
                </button>
              </div>
            </div>
          ))}
        <div className="form-field">
          <label htmlFor="logFile">Upload a log file</label>
          <input
            id="logFile"
            type="file"
            accept=".txt,.log,text/plain"
            disabled={logBusy}
            onChange={handleLogFile}
          />
        </div>
        {logError && <div style={{ color: 'var(--accent)' }}>{logError}</div>}
      </div>

      <div className="form-actions">
        <Link to={`/projects/${projectId}/sessions/${session.id}/edit`} className="btn">
          Edit session
        </Link>
        <Link to={`/projects/${projectId}/sessions/${session.id}/copy`} className="btn">
          Copy session
        </Link>
      </div>

      <div className="page-header" style={{ marginTop: '1.5rem' }}>
        <h2>Frames</h2>
        {reordering ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setReordering(false)}>
            Done
          </button>
        ) : (
          !selected && (
            <div className="selection-actions">
              {frames.length > 1 && (
                <button type="button" className="btn btn-sm" onClick={startReordering}>
                  Reorder
                </button>
              )}
              {visibleFrames.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
                  Select
                </button>
              )}
            </div>
          )
        )}
      </div>

      {frames.length === 0 && <div className="empty-state">No frames logged for this session yet.</div>}

      {frames.length > 0 && !reordering && (
        <div className="form-row">
          <div className="form-field">
            <label htmlFor="frameTypeFilter">Type</label>
            <select
              id="frameTypeFilter"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as FrameType | 'all')}
            >
              <option value="all">All</option>
              {FRAME_TYPES.map((t) => (
                <option key={t} value={t}>
                  {FRAME_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="frameFilterFilter">Filter</label>
            <select
              id="frameFilterFilter"
              value={filterIdFilter}
              onChange={(e) => setFilterIdFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="none">None</option>
              {selectable(filters, frames.map((fr) => fr.filterId)).map((f) => (
                <option key={f.id} value={f.id}>
                  {optionLabel(f)}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="frameSortBy">Sort by</label>
            <select id="frameSortBy" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
              <option value="order">Capture order</option>
              <option value="type">Frame type</option>
              <option value="filter">Filter</option>
              <option value="newest">Newest first</option>
            </select>
          </div>
        </div>
      )}

      {frames.length > 1 && sortBy === 'order' && !reordering && !hasSavedOrder(frames) && (
        <p className="muted">No capture order saved yet, so these are listed by frame type. Use Reorder to set one.</p>
      )}

      {frames.length > 0 && visibleFrames.length === 0 && (
        <div className="empty-state">No frames match this filter.</div>
      )}

      {visibleFrames.length > 0 && (
        <div className="card table-card">
          {selected && (
            <SelectionBar
              count={toDelete.length}
              busy={deleting}
              onDelete={handleDeleteSelected}
              onCancel={() => setSelected(null)}
            />
          )}
          <FrameTable
            frames={visibleFrames}
            filters={filters}
            positions={capturePositions(frames, filters)}
            onMove={reordering ? handleMove : undefined}
            frameLink={(frame) => `/projects/${projectId}/sessions/${session.id}/frames/${frame.id}`}
            selection={
              selected
                ? {
                    selected,
                    allSelected: allSelected(selected, visibleIds),
                    onToggle: (id) => setSelected(toggleId(selected, id)),
                    onToggleAll: () => setSelected(toggleAll(selected, visibleIds)),
                  }
                : undefined
            }
          />
        </div>
      )}

      <Link
        to={`/projects/${projectId}/sessions/${session.id}/frames/new`}
        className="fab"
        aria-label="New frame batch"
      >
        +
      </Link>
    </div>
  )
}
