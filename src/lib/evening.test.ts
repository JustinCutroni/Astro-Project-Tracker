import { describe, expect, it } from 'vitest'
import { eveningOf, framesOfOthers, hasEveningOrder, moveRun, sortEvening } from './evening'
import type { FilterDef, Frame, FrameType, Session } from '../types/models'

const T = '2026-01-01T00:00:00.000Z'
const DATE = '2027-01-04'
const filters: FilterDef[] = [{ id: 'h', description: 'Ha', dateAdded: T }]

function session(id: string, date = DATE, createdAt = T): Session {
  return { id, projectId: `p-${id}`, date, status: 'planning', createdAt, updatedAt: T }
}
function frame(id: string, sessionId: string, frameType: FrameType, captureOrder?: number): Frame {
  return {
    id, sessionId, projectId: `p-${sessionId}`, frameType, captureOrder,
    count: 10, exposureSeconds: 300, status: 'planning', createdAt: T, updatedAt: T,
  }
}
const ids = (frames: Frame[]) => frames.map((f) => f.id)
const sorted = (frames: Frame[], sessions = [session('jelly'), session('kone')]) =>
  ids(sortEvening(eveningOf(DATE, sessions, frames), filters))

describe('eveningOf', () => {
  it("takes only that date's sessions and their batches, oldest session first", () => {
    const sessions = [session('b', DATE, '2026-02-01'), session('a', DATE, '2026-03-01'), session('other', '2027-01-05')]
    const evening = eveningOf(DATE, sessions, [frame('1', 'a', 'light'), frame('2', 'other', 'light'), frame('3', 'gone', 'light')])
    expect(evening.sessions.map((s) => s.id)).toEqual(['b', 'a'])
    expect(ids(evening.frames)).toEqual(['1'])
  })
})

describe('sortEvening', () => {
  it('mixes targets: lights for both, then flats for both', () => {
    const frames = [
      frame('jl', 'jelly', 'light', 1), frame('jf', 'jelly', 'flat', 3),
      frame('kl', 'kone', 'light', 2), frame('kf', 'kone', 'flat', 4),
    ]
    expect(sorted(frames)).toEqual(['jl', 'kl', 'jf', 'kf'])
  })

  it('lists targets one after another when each session was numbered on its own', () => {
    const frames = [
      frame('kl', 'kone', 'light', 2), frame('kf', 'kone', 'flat', 1),
      frame('jl', 'jelly', 'light', 1), frame('jf', 'jelly', 'flat', 2),
    ]
    expect(sorted(frames)).toEqual(['jl', 'jf', 'kf', 'kl'])
  })

  it('puts batches with no saved place last, target by target', () => {
    const frames = [frame('jf', 'jelly', 'flat'), frame('kl', 'kone', 'light', 1), frame('jl', 'jelly', 'light', NaN), frame('kf', 'kone', 'flat', NaN)]
    expect(sorted(frames)).toEqual(['kl', 'jl', 'jf', 'kf'])
  })

  it('handles an evening with nothing in it', () => {
    expect(sorted([], [])).toEqual([])
  })
})

describe('moveRun', () => {
  const list = [frame('j1', 'jelly', 'light'), frame('j2', 'jelly', 'flat'), frame('k1', 'kone', 'light'), frame('j3', 'jelly', 'bias')]

  it("swaps a target's run of batches with the run next to it", () => {
    expect(ids(moveRun(list, 'k1', -1))).toEqual(['k1', 'j1', 'j2', 'j3'])
    expect(ids(moveRun(list, 'j1', 1))).toEqual(['k1', 'j1', 'j2', 'j3'])
  })

  it('moves nothing past either end', () => {
    expect(moveRun(list, 'j1', -1)).toEqual([])
    expect(moveRun(list, 'j3', 1)).toEqual([])
    expect(moveRun([], 'x', 1)).toEqual([])
  })
})

describe('hasEveningOrder', () => {
  const has = (...orders: (number | undefined)[]) =>
    hasEveningOrder(eveningOf(DATE, [session('jelly'), session('kone')], orders.map((n, i) => frame(`${i}`, i % 2 ? 'kone' : 'jelly', 'light', n))))

  it('needs every batch to have its own place', () => {
    expect(has(1, 2, 5)).toBe(true)
    expect(has(1, 1)).toBe(false)
    expect(has(1, undefined)).toBe(false)
  })
})

describe('framesOfOthers', () => {
  it('leaves out the session itself', () => {
    const evening = eveningOf(DATE, [session('jelly'), session('kone')], [frame('j', 'jelly', 'light'), frame('k', 'kone', 'light')])
    expect(ids(framesOfOthers(evening, 'jelly'))).toEqual(['k'])
    expect(ids(framesOfOthers(evening, undefined))).toEqual(['j', 'k'])
  })
})
