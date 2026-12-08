import { bulkMerge, bulkPut, getAllFromServer, getOne, getWhere, putDoc } from '../firebase/firestoreDb'
import { nowIso } from './ids'
import { cascadeStatus, rolledUpStatus } from './statusRules'
import type { Frame, Project, Session, Status } from '../types/models'

// Status flows two ways through project -> session -> frame:
//
// - Down, when you change a session by hand: its frames follow (see
//   cascadeStatus).
// - Up, automatically: a session advances once *every* one of its frames has
//   reached the next stage, and a project once every session has (see
//   rollUpSession / rollUpProject). Up only ever moves forward - a session
//   you've left planned (bad weather) or a freshly added planned batch holds
//   its parent where it is rather than dragging it back.
//
// The rules themselves are pure functions in statusRules.ts, shared with the
// Claude connector (functions/); this file reads and writes the app's data.

// Overlays just-made changes onto what was read, since writes are fire-and-
// forget and a read right after one may not reflect it yet.
function overlay<T extends { id: string }>(items: T[], put: T[], removedIds: string[]): T[] {
  const putIds = new Set(put.map((p) => p.id))
  return [...items.filter((i) => !putIds.has(i.id) && !removedIds.includes(i.id)), ...put]
}

interface Changes<T> {
  put?: T[]
  removedIds?: string[]
}

// A session's frames just changed: advance the session (and, through it, the
// project) if every frame is now ahead of it.
export async function rollUpSession(
  sessionId: string,
  projectId: string,
  { put = [], removedIds = [] }: Changes<Frame> = {},
): Promise<void> {
  const [frames, session] = await Promise.all([
    getWhere<Frame>('frames', 'sessionId', sessionId),
    getOne<Session>('sessions', sessionId),
  ])
  if (!session) return
  const next = rolledUpStatus(session.status, overlay(frames, put, removedIds))
  if (!next) return

  const advanced: Session = { ...session, status: next, updatedAt: nowIso() }
  await putDoc<Session>('sessions', advanced)
  await rollUpProject(projectId, { put: [advanced] })
}

// A project's sessions just changed: advance the project if every session is
// now ahead of it.
export async function rollUpProject(
  projectId: string,
  { put = [], removedIds = [] }: Changes<Session> = {},
): Promise<void> {
  const [sessions, project] = await Promise.all([
    getWhere<Session>('sessions', 'projectId', projectId),
    getOne<Project>('projects', projectId),
  ])
  if (!project) return
  const next = rolledUpStatus(project.status, overlay(sessions, put, removedIds))
  if (!next) return

  await putDoc<Project>('projects', { ...project, status: next, updatedAt: nowIso() })
}

// Moves a session to a new status by hand: its frame batches follow (see
// cascadeStatus) and the project may advance (see rollUpProject). Returns the
// updated session.
export async function changeSessionStatus(session: Session, frames: Frame[], to: Status): Promise<Session> {
  const saved: Session = { ...session, status: to, updatedAt: nowIso() }
  await putDoc<Session>('sessions', saved)
  const cascaded = cascadeStatus(frames, session.status, to)
  if (cascaded.length > 0) await bulkPut<Frame>('frames', cascaded)
  await rollUpProject(session.projectId, { put: [saved] })
  return saved
}

// Records saved before the statuses were unified used past-tense names, and
// projects called capturing "imaging".
const LEGACY_STATUS: Record<string, Status> = {
  captured: 'capturing',
  transferred: 'transferring',
  imaging: 'capturing',
}

// One-time rewrite of old status values, run per account the first time the
// app loads after the change. Marked done only after every collection has been
// rewritten, so a failure (offline, mid-way) simply retries on the next launch.
export async function migrateLegacyStatuses(uid: string): Promise<void> {
  const flag = `status-migration-v1:${uid}`
  try {
    if (localStorage.getItem(flag)) return
  } catch {
    // storage unavailable: just run it, it's idempotent
  }

  for (const name of ['projects', 'sessions', 'frames'] as const) {
    const docs = await getAllFromServer<{ id: string; status: string }>(name)
    const stale = docs.filter((d) => d.status in LEGACY_STATUS)
    await bulkMerge(
      name,
      stale.map((d) => ({ id: d.id, status: LEGACY_STATUS[d.status] })),
    )
  }

  try {
    localStorage.setItem(flag, '1')
  } catch {
    // ignore
  }
}
