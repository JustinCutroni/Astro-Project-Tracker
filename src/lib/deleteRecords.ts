import { bulkRemove, removeWhere } from '../firebase/firestoreDb'
import { rollUpProject, rollUpSession } from './statusSync'
import type { Frame, SessionLog } from '../types/models'

// Deletes frame batches from one session, then lets the session (and project)
// advance if every batch left is now ahead of it.
export async function deleteFrames(projectId: string, sessionId: string, frameIds: string[]): Promise<void> {
  if (frameIds.length === 0) return
  await bulkRemove('frames', frameIds)
  await rollUpSession(sessionId, projectId, { removedIds: frameIds })
}

// Deletes sessions with their frame batches and stored logs, then lets the
// project advance if every session left is now ahead of it.
export async function deleteSessions(projectId: string, sessionIds: string[]): Promise<void> {
  if (sessionIds.length === 0) return
  for (const sessionId of sessionIds) {
    await removeWhere<SessionLog>('sessionLogs', 'sessionId', sessionId)
    await removeWhere<Frame>('frames', 'sessionId', sessionId)
  }
  await bulkRemove('sessions', sessionIds)
  await rollUpProject(projectId, { removedIds: sessionIds })
}
