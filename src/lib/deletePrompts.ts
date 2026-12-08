// The question asked before deleting ticked rows. It names what goes, so the
// user can see a session's frame batches go with it.

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

export function deleteFramesPrompt(frameCount: number): string {
  return `Delete ${plural(frameCount, 'frame batch', 'frame batches')}? This can't be undone.`
}

export function deleteSessionsPrompt(sessionCount: number, frameCount: number): string {
  const sessions = plural(sessionCount, 'session', 'sessions')
  if (frameCount === 0) return `Delete ${sessions}? This can't be undone.`
  const owner = sessionCount === 1 ? 'its' : 'their'
  return `Delete ${sessions} and ${owner} ${plural(frameCount, 'frame batch', 'frame batches')}? This can't be undone.`
}
