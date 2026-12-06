import { describe, expect, it } from 'vitest'
import { deleteFramesPrompt, deleteSessionsPrompt } from './deletePrompts'

describe('deleteFramesPrompt', () => {
  it('names one batch or several', () => {
    expect(deleteFramesPrompt(1)).toBe("Delete 1 frame batch? This can't be undone.")
    expect(deleteFramesPrompt(6)).toBe("Delete 6 frame batches? This can't be undone.")
  })
})

describe('deleteSessionsPrompt', () => {
  it('says the frame batches go with the sessions', () => {
    expect(deleteSessionsPrompt(3, 14)).toBe("Delete 3 sessions and their 14 frame batches? This can't be undone.")
  })

  it('reads naturally for a single session and a single batch', () => {
    expect(deleteSessionsPrompt(1, 1)).toBe("Delete 1 session and its 1 frame batch? This can't be undone.")
  })

  it('leaves out frame batches when the sessions have none', () => {
    expect(deleteSessionsPrompt(2, 0)).toBe("Delete 2 sessions? This can't be undone.")
  })
})
