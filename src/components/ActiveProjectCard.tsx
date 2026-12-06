import { Link } from 'react-router-dom'
import { PipelineProgress } from './PipelineProgress'
import { StatusBadge } from './StatusBadge'
import { daysSince, formatMinutes } from '../lib/format'
import { projectName, type ProjectStats } from '../lib/projectGroups'
import { pipelineProgress, STATUS_DOT, STATUS_LABEL } from '../lib/status'
import type { Frame, Project } from '../types/models'

// The full card for a project with work under way: how long since the last
// capture, captured vs. planned time, and where it is in the pipeline.
export function ActiveProjectCard({
  project,
  stats,
  frames,
}: {
  project: Project
  stats: ProjectStats
  frames: Frame[]
}) {
  const { capturedMinutes, plannedMinutes, lastCaptureDate } = stats
  const percentDone =
    plannedMinutes > 0 ? Math.min(100, Math.round((capturedMinutes / plannedMinutes) * 100)) : undefined
  const days = lastCaptureDate ? daysSince(lastCaptureDate) : undefined

  return (
    <Link to={`/projects/${project.id}`} className="card-link">
      <div className="card">
        <div className="card-title-row">
          <h3>{projectName(project)}</h3>
          <StatusBadge label={STATUS_LABEL[project.status]} dot={STATUS_DOT[project.status]} />
        </div>
        <div className="muted">
          {days !== undefined ? `${days} day${days === 1 ? '' : 's'} since last capture` : 'No sessions yet'}
        </div>
        <div className="muted" style={{ marginTop: '0.4rem' }}>
          {formatMinutes(capturedMinutes)} captured / {formatMinutes(plannedMinutes)} planned
          {percentDone !== undefined ? ` · ${percentDone}% captured` : ''}
        </div>
        <PipelineProgress
          percent={pipelineProgress(project, frames.filter((f) => f.projectId === project.id))}
          status={project.status}
        />
      </div>
    </Link>
  )
}
