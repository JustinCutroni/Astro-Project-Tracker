import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCollection, useDocument } from '../firebase/firestoreDb'
import { buildAstrobinCsv } from '../lib/astrobinCsv'
import type { FilterDef, Frame, Project, Session } from '../types/models'

export function AstrobinExport() {
  const { id } = useParams()
  const project = useDocument<Project>('projects', id)
  const sessions = useCollection<Session>('sessions', { field: 'projectId', value: id })
  const frames = useCollection<Frame>('frames', { field: 'projectId', value: id })
  const filters = useCollection<FilterDef>('filters')
  // The outcome of the last copy, and the text it was for, so the message
  // goes away if the data changes underneath it.
  const [copy, setCopy] = useState<{ csv: string; ok: boolean }>()

  if (!project || !sessions || !frames || !filters) return null
  const { csv, rowCount, warnings, missingAstrobinIds } = buildAstrobinCsv(sessions, frames, filters)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(csv)
      setCopy({ csv, ok: true })
    } catch {
      setCopy({ csv, ok: false })
    }
  }

  return (
    <div>
      <Link to={`/projects/${project.id}`} className="back-link">
        &lsaquo; {project.projectName || project.target}
      </Link>
      <div className="page-header">
        <h2>Export to AstroBin</h2>
      </div>

      {missingAstrobinIds.length > 0 && (
        <div className="card" role="note">
          <strong>
            {missingAstrobinIds.length === 1 ? 'This filter has' : 'These filters have'} no AstroBin ID:{' '}
            {missingAstrobinIds.join(', ')}
          </strong>
          <p className="muted">
            Their rows are exported with the filter left blank, so AstroBin won’t know which filter you used.{' '}
            <Link to="/settings?tab=filters">Add AstroBin IDs in Settings &rsaquo; Filters</Link>
          </p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="card">
          {warnings.map((warning) => (
            <div className="list-item" key={warning}>
              {warning}
            </div>
          ))}
        </div>
      )}

      {rowCount === 0 ? (
        <div className="empty-state">
          Nothing to export yet. Only captured light frames are included, not batches still in Planning.
        </div>
      ) : (
        <>
          <p className="muted">
            Copy this, then in AstroBin edit your image, open Acquisition, choose to import from CSV, and paste.
          </p>
          <div className="form-field">
            <label htmlFor="csv">
              CSV ({rowCount} row{rowCount === 1 ? '' : 's'})
            </label>
            <textarea id="csv" readOnly value={csv} rows={Math.min(rowCount + 2, 16)} wrap="off" />
          </div>
          <div className="form-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={handleCopy}>
              Copy CSV
            </button>
          </div>
          <p className="muted" role="status">
            {copy?.csv === csv && (copy.ok ? 'Copied.' : 'Couldn’t copy. Select the text above and copy it yourself.')}
          </p>
        </>
      )}
    </div>
  )
}
