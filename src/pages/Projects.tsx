import { Link, useSearchParams } from 'react-router-dom'
import { useCollection } from '../firebase/firestoreDb'
import { ActiveProjectCard } from '../components/ActiveProjectCard'
import { CompleteProjectList } from '../components/CompleteProjectList'
import { PlanningProjectList } from '../components/PlanningProjectList'
import { today } from '../lib/format'
import {
  PROJECT_SORT_LABEL,
  projectGroup,
  projectStats,
  sortProjects,
  type ProjectGroup,
  type ProjectSort,
} from '../lib/projectGroups'
import type { Frame, Project, Session } from '../types/models'

type Show = 'all' | ProjectGroup

const SHOW_TABS: { id: Show; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'planning', label: 'Planning' },
  { id: 'complete', label: 'Complete' },
]

const SORTS = Object.keys(PROJECT_SORT_LABEL) as ProjectSort[]

export function Projects() {
  const projects = useCollection<Project>('projects')
  const sessions = useCollection<Session>('sessions')
  const frames = useCollection<Frame>('frames')
  // Filter and sort live in the address, so Back (or a "See all" link from
  // the dashboard) lands on the same view. Anything unrecognised falls back
  // to the defaults.
  const [params, setParams] = useSearchParams()
  const showParam = params.get('show')
  const show: Show = SHOW_TABS.find((t) => t.id === showParam)?.id ?? 'all'
  const sortParam = params.get('sort')
  const sort: ProjectSort = SORTS.find((s) => s === sortParam) ?? 'updated'

  if (!projects || !sessions || !frames) return null

  function update(key: 'show' | 'sort', value: string, fallback: string) {
    const next = new URLSearchParams(params)
    if (value === fallback) next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const todayDate = today()
  const stats = new Map(projects.map((p) => [p.id, projectStats(p.id, sessions, frames, todayDate)]))
  const sorted = sortProjects(projects, stats, sort)
  const inGroup = (group: ProjectGroup) =>
    show === 'all' || show === group ? sorted.filter((p) => projectGroup(p.status) === group) : []
  const active = inGroup('active')
  const planning = inGroup('planning')
  const complete = inGroup('complete')
  const showHeadings = show === 'all'

  return (
    <div>
      <div className="page-header">
        <h2>Projects</h2>
        <Link to="/projects/import" className="btn btn-sm">
          Import plan
        </Link>
      </div>

      {projects.length === 0 ? (
        <div className="empty-state">No projects yet. Tap + to start one.</div>
      ) : (
        <>
          <div className="tabs" role="group" aria-label="Show projects">
            {SHOW_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={show === t.id ? 'active' : ''}
                aria-pressed={show === t.id}
                onClick={() => update('show', t.id, 'all')}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="list-controls">
            <label htmlFor="projectSort">Sort by</label>
            <select id="projectSort" value={sort} onChange={(e) => update('sort', e.target.value, 'updated')}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_SORT_LABEL[s]}
                </option>
              ))}
            </select>
          </div>

          {active.length + planning.length + complete.length === 0 && (
            <div className="empty-state">No {SHOW_TABS.find((t) => t.id === show)?.label.toLowerCase()} projects.</div>
          )}

          {active.length > 0 && showHeadings && (
            <div className="section-header">
              <h3>Active</h3>
            </div>
          )}
          {active.map((project) => (
            <ActiveProjectCard key={project.id} project={project} stats={stats.get(project.id)!} frames={frames} />
          ))}

          {planning.length > 0 && (
            <>
              {showHeadings && (
                <div className="section-header">
                  <h3>Planning</h3>
                </div>
              )}
              <PlanningProjectList projects={planning} />
            </>
          )}

          {complete.length > 0 && (
            <>
              {showHeadings && (
                <div className="section-header">
                  <h3>Complete</h3>
                </div>
              )}
              <CompleteProjectList projects={complete} stats={stats} />
            </>
          )}
        </>
      )}

      <Link to="/projects/new" className="fab" aria-label="New project">
        +
      </Link>
    </div>
  )
}
