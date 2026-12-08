import { describe, expect, it } from 'vitest'
import { allSelected, selectedAmong, toggleAll, toggleId } from './selection'

describe('toggleId', () => {
  it('ticks an unticked row and unticks a ticked one', () => {
    const once = toggleId(new Set(), 'a')
    expect([...once]).toEqual(['a'])
    expect([...toggleId(once, 'a')]).toEqual([])
  })

  it('leaves the original selection alone', () => {
    const original = new Set(['a'])
    toggleId(original, 'b')
    expect([...original]).toEqual(['a'])
  })
})

describe('selectedAmong', () => {
  it('returns only ticked rows that are still shown, in on-screen order', () => {
    expect(selectedAmong(new Set(['c', 'a', 'gone']), ['a', 'b', 'c'])).toEqual(['a', 'c'])
  })

  it('returns nothing when nothing is shown', () => {
    expect(selectedAmong(new Set(['a']), [])).toEqual([])
  })
})

describe('allSelected', () => {
  it('is true only when every shown row is ticked', () => {
    expect(allSelected(new Set(['a', 'b']), ['a', 'b'])).toBe(true)
    expect(allSelected(new Set(['a']), ['a', 'b'])).toBe(false)
  })

  it('is false for an empty table', () => {
    expect(allSelected(new Set(), [])).toBe(false)
  })

  it('ignores ticked rows that are no longer shown', () => {
    expect(allSelected(new Set(['a', 'gone']), ['a'])).toBe(true)
  })
})

describe('toggleAll', () => {
  it('ticks every shown row when some are unticked', () => {
    expect([...toggleAll(new Set(['a']), ['a', 'b'])].sort()).toEqual(['a', 'b'])
  })

  it('unticks everything when every shown row is ticked', () => {
    expect([...toggleAll(new Set(['a', 'b']), ['a', 'b'])]).toEqual([])
  })

  it('drops rows that are no longer shown when ticking all', () => {
    expect([...toggleAll(new Set(['gone']), ['a'])]).toEqual(['a'])
  })
})
