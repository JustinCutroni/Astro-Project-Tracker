import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useCollection } from '../firebase/firestoreDb'
import { ActiveProjectCard } from '../components/ActiveProjectCard'
import { CompleteProjectList } from '../components/CompleteProjectList'
import { PlanningProjectList } from '../components/PlanningProjectList'
import { formatMinutes, relativeDayLabel, today, tonightDate } from '../lib/format'
import { projectGroup, projectStats, sortProjects } from '../lib/projectGroups'
import { integrationMinutesForFrames, type Frame, type Project, type Session } from '../types/models'

// Finished projects only need a glance here; the Projects page has them all.
const COMPLETE_SHOWN = 5

export function Dashboard() {
  const navigate = useNavigate()
  const projects = useCollection<Project>('projects')
  const sessions = useCollection<Session>('sessions')
  const frames = useCollection<Frame>('frames')
  const [planProjectId, setPlanProjectId] = useState('')

  if (!projects || !sessions || !frames) return null

  const todayDate = today()
  const stats = new Map(projects.map((p) => [p.id, projectStats(p.id, sessions, frames, todayDate)]))
  const sorted = sortProjects(projects, stats, 'updated')
  const inProgressProjects = sorted.filter((p) => projectGroup(p.status) === 'active')
  const planningProjects = sortProjects(
    sorted.filter((p) => projectGroup(p.status) === 'planning'),
    stats,
    'name',
  )
  const completeProjects = sorted.filter((p) => projectGroup(p.status) === 'complete')
  // Anything not finished can still get a session tonight.
  const plannableProjects = [...inProgressProjects, ...planningProjects]
  const totalMinutes = integrationMinutesForFrames(frames)

  const tonight = tonightDate(sessions.map((s) => s.date))
  const tonightSessions = sessions.filter((s) => s.date === tonight)
  const upcomingSessions = [...sessions]
    .filter((s) => s.date >= tonight)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5)

  // Sessions are dated by when the capture happens, so a session planned for
  // next week isn't "recent" yet. Tonight stays in Upcoming, keeping the two
  // lists from overlapping.
  const recentSessions = [...sessions]
    .filter((s) => s.date < tonight)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5)

  function handlePlanTonight() {
    if (planProjectId) navigate(`/projects/${planProjectId}/sessions/new`)
  }

  return (
    <div>
      {tonightSessions.length === 1 && (
        <Link
          to={`/projects/${tonightSessions[0].projectId}/sessions/${tonightSessions[0].id}`}
          className="card-link"
        >
          <div className="card" style={{ borderColor: 'var(--accent)' }}>
            <div className="card-title-row">
              <h3>Tonight</h3>
            </div>
            <div className="muted">
              {projects.find((p) => p.id === tonightSessions[0].projectId)?.projectName ||
                projects.find((p) => p.id === tonightSessions[0].projectId)?.target ||
                'Unknown project'}
              {tonightSessions[0].location ? ` · ${tonightSessions[0].location}` : ''}
            </div>
          </div>
        </Link>
      )}

      {tonightSessions.length > 1 && (
        <div className="card" style={{ borderColor: 'var(--accent)' }}>
          <div className="card-title-row">
            <h3>Tonight</h3>
            <Link to={`/evening/${tonight}`} className="btn btn-sm">
              Evening order
            </Link>
          </div>
          {tonightSessions.map((session) => {
            const project = projects.find((p) => p.id === session.projectId)
            return (
              <Link
                to={`/projects/${session.projectId}/sessions/${session.id}`}
                className="list-item"
                key={session.id}
              >
                <span>{project?.projectName || project?.target || 'Unknown project'}</span>
                <span className="muted">{session.location || ''}</span>
              </Link>
            )
          })}
        </div>
      )}

      {tonightSessions.length === 0 && plannableProjects.length > 0 && (
        <div className="card">
          <div className="card-title-row">
            <h3>Tonight</h3>
          </div>
          <div className="muted" style={{ marginBottom: '0.6rem' }}>
            No session planned yet.
          </div>
          <div className="form-row form-row-end">
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="planProject">Project</label>
              <select
                id="planProject"
                value={planProjectId}
                onChange={(e) => setPlanProjectId(e.target.value)}
              >
                <option value="">Choose a project</option>
                {plannableProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectName || p.target}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!planProjectId}
              onClick={handlePlanTonight}
            >
              Plan session
            </button>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <div className="stat-box">
          <div className="value">{inProgressProjects.length}</div>
          <div className="label">Active projects</div>
        </div>
        <div className="stat-box">
          <div className="value">{sessions.length}</div>
          <div className="label">Sessions logged</div>
        </div>
        <div className="stat-box">
          <div className="value">{formatMinutes(totalMinutes)}</div>
          <div className="label">Total integration time</div>
        </div>
        <div className="stat-box">
          <div className="value">{projects.length}</div>
          <div className="label">All-time projects</div>
        </div>
      </div>

      <div className="page-header">
        <h2>Projects</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link to="/projects" className="muted">
            See all
          </Link>
          <Link to="/projects/new" className="btn btn-primary btn-sm">
            Add project
          </Link>
        </div>
      </div>

      {projects.length === 0 && (
        <div className="empty-state">
          No projects yet.
          <br />
          <Link to="/projects/new" className="btn btn-primary" style={{ marginTop: '1rem' }}>
            Start a project
          </Link>
        </div>
      )}

      {inProgressProjects.length > 0 && (
        <div className="section-header">
          <h3>Active</h3>
        </div>
      )}
      {inProgressProjects.map((project) => (
        <ActiveProjectCard key={project.id} project={project} stats={stats.get(project.id)!} frames={frames} />
      ))}

      {planningProjects.length > 0 && (
        <>
          <div className="section-header">
            <h3>Planning</h3>
          </div>
          <PlanningProjectList projects={planningProjects} />
        </>
      )}

      {completeProjects.length > 0 && (
        <>
          <div className="section-header">
            <h3>Complete</h3>
            {completeProjects.length > COMPLETE_SHOWN && (
              <Link to="/projects?show=complete" className="muted">
                See all {completeProjects.length}
              </Link>
            )}
          </div>
          <CompleteProjectList projects={completeProjects.slice(0, COMPLETE_SHOWN)} stats={stats} />
        </>
      )}

      {upcomingSessions.length > 0 && (
        <>
          <div className="page-header" style={{ marginTop: '1.5rem' }}>
            <h2>Upcoming sessions</h2>
          </div>
          <div className="card">
            {upcomingSessions.map((session) => {
              const project = projects.find((p) => p.id === session.projectId)
              return (
                <Link
                  to={`/projects/${session.projectId}/sessions/${session.id}`}
                  className="list-item"
                  key={session.id}
                >
                  <span>{project?.projectName || project?.target || 'Unknown project'}</span>
                  <span className="muted">{relativeDayLabel(session.date, tonight)}</span>
                </Link>
              )
            })}
          </div>
        </>
      )}

      {recentSessions.length > 0 && (
        <>
          <div className="page-header" style={{ marginTop: '1.5rem' }}>
            <h2>Recent sessions</h2>
          </div>
          <div className="card">
            {recentSessions.map((session) => {
              const project = projects.find((p) => p.id === session.projectId)
              return (
                <div className="list-item" key={session.id}>
                  <span>{project?.projectName || project?.target || 'Unknown project'}</span>
                  <span className="muted">{session.date}</span>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
