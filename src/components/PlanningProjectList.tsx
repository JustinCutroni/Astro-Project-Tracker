import { Link } from 'react-router-dom'
import { projectName } from '../lib/projectGroups'
import type { Project } from '../types/models'

// Projects still in planning: nothing captured yet, so just their names.
export function PlanningProjectList({ projects }: { projects: Project[] }) {
  return (
    <div className="card">
      {projects.map((project) => (
        <Link to={`/projects/${project.id}`} className="list-item" key={project.id}>
          <span className="list-item-name">{projectName(project)}</span>
          <span className="muted" aria-hidden="true">
            &rsaquo;
          </span>
        </Link>
      ))}
    </div>
  )
}
