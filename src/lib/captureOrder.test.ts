import { describe, expect, it } from 'vitest'
import {
  capturePositions,
  hasSavedOrder,
  moveBatch,
  placeAfterEvening,
  placeAtEnd,
  renumber,
  renumberSession,
  sortByCaptureOrder,
  sortByFilter,
  sortByType,
} from './captureOrder'
import type { FilterDef, Frame, FrameType } from '../types/models'

const T = '2026-01-01T00:00:00.000Z'
const NOW = '2026-01-02T00:00:00.000Z'
const filters: FilterDef[] = [
  { id: 'o', description: 'OIII', dateAdded: T },
  { id: 'h', description: 'Ha', dateAdded: T },
]

function frame(id: string, frameType: FrameType, filterId?: string, captureOrder?: number): Frame {
  return {
    id, sessionId: 's', projectId: 'p', frameType, filterId, captureOrder,
    count: 10, exposureSeconds: 300, status: 'planning', createdAt: T, updatedAt: T,
  }
}
const ids = (frames: Frame[]) => frames.map((f) => f.id)

describe('sorting', () => {
  it('follows the saved order whatever the type, so flats can come before lights', () => {
    const frames = [frame('light', 'light', 'h', 3), frame('dark', 'flat-dark', 'h', 2), frame('flat', 'flat', 'h', 1)]
    expect(ids(sortByCaptureOrder(frames, filters))).toEqual(['flat', 'dark', 'light'])
  })

  it('falls back to type, then filter, when no order is saved', () => {
    const frames = [frame('b', 'bias'), frame('fh', 'flat', 'h'), frame('lo', 'light', 'o'), frame('lh', 'light', 'h')]
    expect(ids(sortByCaptureOrder(frames, filters))).toEqual(['lh', 'lo', 'fh', 'b'])
    expect(ids(sortByType(frames, filters))).toEqual(['lh', 'lo', 'fh', 'b'])
    expect(ids(sortByFilter(frames, filters))).toEqual(['lh', 'fh', 'lo', 'b'])
  })

  it('puts batches with a missing or damaged number last', () => {
    const frames = [frame('none', 'light', 'h'), frame('bad', 'light', 'o', NaN), frame('one', 'bias', undefined, 1)]
    expect(ids(sortByCaptureOrder(frames, filters))).toEqual(['one', 'none', 'bad'])
  })
})

describe('capturePositions', () => {
  it('counts 1, 2, 3 across gaps and repeats, and leaves out batches with no saved place', () => {
    const frames = [frame('a', 'light', 'h', 2), frame('b', 'light', 'o', 2), frame('c', 'flat', 'h', 9), frame('d', 'bias')]
    expect([...capturePositions(frames, filters)]).toEqual([['a', 1], ['b', 2], ['c', 3]])
  })
})

describe('moveBatch', () => {
  const ordered = [frame('a', 'light', 'h', 1), frame('b', 'light', 'o', 2), frame('c', 'flat', 'h', 3)]

  it('swaps a batch with its neighbour', () => {
    expect(ids(moveBatch(ordered, 'c', -1))).toEqual(['a', 'c', 'b'])
    expect(ids(moveBatch(ordered, 'a', 1))).toEqual(['b', 'a', 'c'])
  })

  it('moves nothing past either end or for an unknown batch', () => {
    expect(moveBatch(ordered, 'a', -1)).toEqual([])
    expect(moveBatch(ordered, 'c', 1)).toEqual([])
    expect(moveBatch(ordered, 'x', 1)).toEqual([])
  })
})

const places = (frames: Frame[]) => frames.map((f) => [f.id, f.captureOrder])

describe('renumber', () => {
  it('numbers the list and returns only batches whose number changed', () => {
    const changed = renumber([frame('a', 'light', 'h', 1), frame('b', 'flat', 'h', 5), frame('c', 'flat', 'o')], NOW)
    expect(changed.map((f) => [f.id, f.captureOrder, f.updatedAt])).toEqual([['b', 2, NOW], ['c', 3, NOW]])
  })
})

describe('renumberSession', () => {
  const others = [frame('x', 'light', 'h', 2), frame('y', 'flat', 'h', 5)]

  it("trades the places the session already holds, leaving the evening's other targets where they are", () => {
    const changed = renumberSession([frame('b', 'flat', 'h', 4), frame('a', 'light', 'h', 1), frame('c', 'bias', undefined, 9)], others, NOW)
    expect(places(changed)).toEqual([['b', 1], ['a', 4]])
  })

  it('numbers the whole session on the first move, after any other target that evening', () => {
    const unsaved = [frame('b', 'flat'), frame('a', 'light')]
    expect(places(renumberSession(unsaved, [], NOW))).toEqual([['b', 1], ['a', 2]])
    expect(places(renumberSession(unsaved, others, NOW))).toEqual([['b', 6], ['a', 7]])
  })

  it('repairs repeated or damaged numbers', () => {
    const damaged = [frame('b', 'flat', 'h', 1), frame('a', 'light', 'h', 1), frame('c', 'light', 'o', NaN)]
    expect(places(renumberSession(damaged, [], NOW))).toEqual([['a', 2], ['c', 3]])
  })

  it('changes nothing when nothing moved', () => {
    expect(renumberSession([], others, NOW)).toEqual([])
  })
})

describe('placeAtEnd', () => {
  const added = [frame('x', 'flat', 'h'), frame('y', 'flat-dark', 'h')]

  it('starts at 1 in an empty session and carries on from the highest number', () => {
    expect(placeAtEnd([], added, []).map((f) => f.captureOrder)).toEqual([1, 2])
    expect(placeAtEnd([frame('a', 'light', 'h', 7)], added, []).map((f) => f.captureOrder)).toEqual([8, 9])
  })

  it('goes after the other targets that evening', () => {
    const others = [frame('o', 'light', 'h', 7)]
    expect(placeAtEnd([], added, others).map((f) => f.captureOrder)).toEqual([8, 9])
    expect(placeAtEnd([frame('a', 'light', 'h', 3)], added, others).map((f) => f.captureOrder)).toEqual([8, 9])
  })

  it('leaves a session with no saved order without one', () => {
    expect(hasSavedOrder(placeAtEnd([frame('a', 'light')], added, [frame('o', 'light', 'h', 7)]))).toBe(false)
  })
})

describe('placeAfterEvening', () => {
  const arriving = [frame('b', 'flat', 'h', 4), frame('a', 'light', 'h', 1), frame('c', 'bias')]

  it("keeps the session's order, after the targets already there", () => {
    expect(places(placeAfterEvening(arriving, [frame('o', 'light', 'h', 6)], NOW))).toEqual([['a', 7], ['b', 8]])
  })

  it('changes nothing when no other target has a place that evening', () => {
    expect(placeAfterEvening(arriving, [frame('o', 'light', 'h')], NOW)).toEqual([])
  })
})
