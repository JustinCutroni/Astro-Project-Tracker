import { describe, expect, it } from 'vitest'
import { addDays, formatDeclination, formatRightAscension, isBareDate, relativeDayLabel, tonightDate } from './format'

describe('formatRightAscension', () => {
  it('writes decimal hours as hours, minutes and seconds', () => {
    expect(formatRightAscension(5.5861)).toBe('5h 35m 10s')
    expect(formatRightAscension(0)).toBe('0h 0m 0s')
    expect(formatRightAscension(12.5)).toBe('12h 30m 0s')
  })

  it('rolls over to 0h rather than showing 24h', () => {
    expect(formatRightAscension(23.99999)).toBe('0h 0m 0s')
  })
})

describe('formatDeclination', () => {
  it('writes decimal degrees as degrees, minutes and seconds', () => {
    expect(formatDeclination(-5.1769)).toBe('-5° 10′ 37″')
    expect(formatDeclination(41.2689)).toBe('41° 16′ 8″')
    expect(formatDeclination(0)).toBe('0° 0′ 0″')
  })

  it('keeps the minus sign for a position just south of the equator', () => {
    expect(formatDeclination(-0.5)).toBe('-0° 30′ 0″')
  })

  it('never shows a minus sign for zero', () => {
    expect(formatDeclination(-0.00001)).toBe('0° 0′ 0″')
  })
})

describe('tonightDate', () => {
  const at = (hour: number) => new Date(2027, 0, 5, hour)

  it("stays on last night's evening until noon, if it had a session", () => {
    expect(tonightDate(['2027-01-04', '2027-01-05'], at(1))).toBe('2027-01-04')
    expect(tonightDate(['2027-01-04', '2027-01-05'], at(11))).toBe('2027-01-04')
    expect(tonightDate(['2027-01-04', '2027-01-05'], at(12))).toBe('2027-01-05')
  })

  it('is today when there was no session last night', () => {
    expect(tonightDate(['2027-01-05'], at(1))).toBe('2027-01-05')
    expect(tonightDate([], at(1))).toBe('2027-01-05')
  })
})

describe('relativeDayLabel', () => {
  it('names tonight and tomorrow relative to the evening in progress', () => {
    expect(relativeDayLabel('2026-12-31', '2026-12-31')).toBe('Tonight')
    expect(relativeDayLabel('2027-01-01', '2026-12-31')).toBe('Tomorrow')
    expect(relativeDayLabel('2027-01-02', '2026-12-31')).toContain('2027')
  })
})

describe('calendar dates', () => {
  it('steps across months, years and clock changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(addDays('2027-03-13', 1)).toBe('2027-03-14')
  })

  it('accepts only real dates', () => {
    expect(isBareDate('2027-01-04')).toBe(true)
    for (const bad of [undefined, '', 'tonight', '2027-02-30', '2027-1-4', '2027-01-04T00:00']) expect(isBareDate(bad)).toBe(false)
  })
})
