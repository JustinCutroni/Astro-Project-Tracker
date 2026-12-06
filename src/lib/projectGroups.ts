import {
  integrationMinutesForFrames,
  plannedIntegrationMinutesForFrames,
  type Frame,
  type Project,
  type Session,
  type Status,
} from '../types/models'

// How a project is shown in lists. Only projects with work under way get the
// full progress card; planning ones just need a name, and complete ones only
// their final stats.
export type ProjectGroup = 'planning' | 'active' | 'complete'

export function projectGroup(status: Status): ProjectGroup {
  if (status === 'planning') return 'planning'
  if (status === 'complete') return 'complete'
  return 'active'
}

export interface ProjectStats {
  capturedMinutes: number // light frames only, like every integration total
  plannedMinutes: number
  nightsCaptured: number // distinct session dates up to today
  lastCaptureDate?: string
}

// Totals for one project. Sessions dated after today are plans, not
// captures, so they don't count as nights or as the last capture.
export function projectStats(
  projectId: string,
  sessions: Session[],
  frames: Frame[],
  todayDate: string,
): ProjectStats {
  const projectFrames = frames.filter((f) => f.projectId === projectId)
  const pastDates = [
    ...new Set(
      sessions.filter((s) => s.projectId === projectId && s.date <= todayDate).map((s) => s.date),
    ),
  ].sort()
  return {
    capturedMinutes: integrationMinutesForFrames(projectFrames),
    plannedMinutes: plannedIntegrationMinutesForFrames(projectFrames),
    nightsCaptured: pastDates.length,
    lastCaptureDate: pastDates.at(-1),
  }
}

export type ProjectSort = 'updated' | 'name' | 'integration' | 'lastCapture'

export const PROJECT_SORT_LABEL: Record<ProjectSort, string> = {
  updated: 'Recently updated',
  name: 'Name A–Z',
  integration: 'Most integration time',
  lastCapture: 'Most recent capture',
}

export function projectName(project: Pick<Project, 'projectName' | 'target'>): string {
  return project.projectName || project.target
}

function byName(a: Project, b: Project): number {
  return projectName(a).localeCompare(projectName(b), undefined, { sensitivity: 'base', numeric: true })
}

// A sorted copy. Ties (and projects with nothing to sort on, like no
// captures yet) fall back to name order so the list never jumps around.
export function sortProjects(
  projects: Project[],
  stats: Map<string, ProjectStats>,
  sort: ProjectSort,
): Project[] {
  const minutes = (p: Project) => stats.get(p.id)?.capturedMinutes ?? 0
  const lastCapture = (p: Project) => stats.get(p.id)?.lastCaptureDate ?? ''
  return [...projects].sort((a, b) => {
    let diff = 0
    if (sort === 'updated') diff = (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')
    if (sort === 'integration') diff = minutes(b) - minutes(a)
    if (sort === 'lastCapture') diff = lastCapture(b).localeCompare(lastCapture(a))
    return diff || byName(a, b)
  })
}
