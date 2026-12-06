import { Link } from 'react-router-dom'
import { formatMinutes } from '../lib/format'
import { projectName, type ProjectStats } from '../lib/projectGroups'
import type { Project } from '../types/models'

// Finished projects: no progress to track, just the final numbers and a link
// to the published image when there is one.
export function CompleteProjectList({
  projects,
  stats,
}: {
  projects: Project[]
  stats: Map<string, ProjectStats>
}) {
  return (
    <div className="card">
      {projects.map((project) => {
        const s = stats.get(project.id)
        const nights = s?.nightsCaptured ?? 0
        return (
          <div className="list-item" key={project.id}>
            <Link to={`/projects/${project.id}`} className="list-item-main">
              <span className="list-item-name">{projectName(project)}</span>
              <span className="muted">
                {formatMinutes(s?.capturedMinutes ?? 0)} · {nights} night{nights === 1 ? '' : 's'}
              </span>
            </Link>
            {project.astrobinUrl && (
              <a href={project.astrobinUrl} className="btn btn-sm" target="_blank" rel="noopener noreferrer">
                AstroBin
              </a>
            )}
          </div>
        )
      })}
    </div>
  )
}
