import { describe, expect, it } from 'vitest'
import { cascadeStatus, earliestStatus, maxProjectStatus, rolledUpStatus, statusRank } from './statusRules'
import type { Status } from '../types/models'

const batch = (status: Status) => ({ status, updatedAt: '2020-01-01T00:00:00.000Z' })

describe('earliestStatus', () => {
  it('returns undefined when there are no items', () => {
    expect(earliestStatus([])).toBeUndefined()
  })

  it('returns the least-advanced status', () => {
    expect(earliestStatus([batch('processing'), batch('capturing'), batch('complete')])).toBe('capturing')
  })
})

describe('statusRank', () => {
  it('orders the pipeline Planning -> Complete', () => {
    const order: Status[] = ['planning', 'capturing', 'transferring', 'processing', 'complete']
    expect(order.map(statusRank)).toEqual([0, 1, 2, 3, 4])
  })
})

describe('cascadeStatus', () => {
  it('moving forward lifts batches that are behind and leaves ones already ahead', () => {
    const batches = [batch('planning'), batch('capturing'), batch('processing')]
    const changed = cascadeStatus(batches, 'planning', 'transferring')
    expect(changed.map((c) => c.status)).toEqual(['transferring', 'transferring'])
  })

  it('moving backward pulls back batches that are further along', () => {
    const batches = [batch('planning'), batch('capturing'), batch('processing')]
    const changed = cascadeStatus(batches, 'complete', 'capturing')
    expect(changed).toHaveLength(1)
    expect(changed[0].status).toBe('capturing')
  })

  it('returns nothing to change when every batch is already in place', () => {
    expect(cascadeStatus([batch('transferring')], 'capturing', 'transferring')).toEqual([])
    expect(cascadeStatus([], 'planning', 'complete')).toEqual([])
  })

  it('stamps a new updatedAt and does not mutate the input', () => {
    const original = batch('planning')
    const [changed] = cascadeStatus([original], 'planning', 'capturing')
    expect(original.status).toBe('planning')
    expect(changed.updatedAt).not.toBe('2020-01-01T00:00:00.000Z')
  })
})

describe('rolledUpStatus', () => {
  it('advances a parent to the least-advanced child once every child is past it', () => {
    expect(rolledUpStatus('capturing', [batch('processing'), batch('transferring')])).toBe('transferring')
  })

  it('leaves the parent alone while any child is still at or behind it', () => {
    expect(rolledUpStatus('capturing', [batch('complete'), batch('capturing')])).toBeUndefined()
  })

  it('never moves a parent backward', () => {
    expect(rolledUpStatus('processing', [batch('planning')])).toBeUndefined()
  })

  it('leaves a parent with no children alone', () => {
    expect(rolledUpStatus('planning', [])).toBeUndefined()
  })
})

describe('maxProjectStatus', () => {
  it('caps a project at its most-advanced session', () => {
    expect(maxProjectStatus([batch('processing'), batch('capturing')])).toBe('processing')
  })

  it('lets a project start capturing once one night has, with the rest still planned', () => {
    expect(maxProjectStatus([batch('capturing'), batch('planning'), batch('planning')])).toBe('capturing')
  })

  it('allows any status when the project has no sessions', () => {
    expect(maxProjectStatus([])).toBe('complete')
  })
})
