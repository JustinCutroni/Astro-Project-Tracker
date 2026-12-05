import { describe, expect, it } from 'vitest'
import { buildAstrobinCsv, parseAstrobinId } from './astrobinCsv'
import type { FilterDef, Frame, Session } from '../types/models'

const HEADER = 'date,filter,number,duration,binning,gain,sensorCooling,darks,flats,flatDarks,bias'

const filters: FilterDef[] = [
  { id: 'ha', description: 'Ha', astrobinId: 111, dateAdded: '2020-01-01' },
  { id: 'oiii', description: 'OIII', astrobinId: 222, dateAdded: '2020-01-01' },
  { id: 'l', description: 'L', dateAdded: '2020-01-01' },
]

function session(id: string, date: string): Session {
  return { id, projectId: 'p', date, status: 'complete', createdAt: '', updatedAt: '' }
}

let nextId = 0
function frame(sessionId: string, fields: Partial<Frame> = {}): Frame {
  return {
    id: `f${nextId++}`,
    sessionId,
    projectId: 'p',
    frameType: 'light',
    filterId: 'ha',
    filterName: 'Ha',
    count: 10,
    exposureSeconds: 300,
    status: 'complete',
    createdAt: '',
    updatedAt: '',
    ...fields,
  }
}

const night = [session('s1', '2026-11-14')]

// The CSV's data lines, without the header.
function rows(sessions: Session[], frames: Frame[]): string[] {
  return buildAstrobinCsv(sessions, frames, filters).csv.split('\n').slice(1)
}

describe('buildAstrobinCsv', () => {
  it('writes the header and one row with converted values', () => {
    const frames = [frame('s1', { count: 60, gain: 100, binning: '1x1', tempF: 14 })]
    expect(buildAstrobinCsv(night, frames, filters)).toEqual({
      csv: `${HEADER}\n2026-11-14,111,60,300,1,100,-10,,,,`,
      rowCount: 1,
      warnings: [],
    })
  })

  it('leaves out batches still in planning, including calibration', () => {
    const frames = [
      frame('s1'),
      frame('s1', { status: 'planning', exposureSeconds: 600 }),
      frame('s1', { status: 'planning', frameType: 'flat' }),
    ]
    expect(rows(night, frames)).toEqual(['2026-11-14,111,10,300,,,,,,,'])
  })

  it('gives an empty result when nothing has been captured', () => {
    const result = buildAstrobinCsv(night, [frame('s1', { status: 'planning' })], filters)
    expect(result).toEqual({ csv: HEADER, rowCount: 0, warnings: [] })
  })

  it('adds together batches with the same night and settings', () => {
    const sessions = [session('s1', '2026-11-14'), session('s2', '2026-11-14')]
    const frames = [frame('s1'), frame('s1', { count: 5 }), frame('s2', { count: 1 })]
    expect(rows(sessions, frames)).toEqual(['2026-11-14,111,16,300,,,,,,,'])
  })

  it('keeps different settings and nights apart, oldest night first', () => {
    const sessions = [session('s2', '2026-11-20'), session('s1', '2026-11-14')]
    const frames = [frame('s2'), frame('s1'), frame('s1', { exposureSeconds: 60 }), frame('s1', { gain: 0 })]
    expect(rows(sessions, frames)).toEqual([
      '2026-11-14,111,10,60,,,,,,,',
      '2026-11-14,111,10,300,,,,,,,',
      '2026-11-14,111,10,300,,0,,,,,',
      '2026-11-20,111,10,300,,,,,,,',
    ])
  })

  it('matches calibration within a session: flats by filter, darks by exposure, bias to all', () => {
    const frames = [
      frame('s1'),
      frame('s1', { filterId: 'oiii', exposureSeconds: 600 }),
      frame('s1', { frameType: 'flat', count: 20, exposureSeconds: 2 }),
      frame('s1', { frameType: 'flat-dark', count: 21, exposureSeconds: 2 }),
      frame('s1', { frameType: 'dark', count: 30, filterId: undefined, exposureSeconds: 600 }),
      frame('s1', { frameType: 'bias', count: 50, filterId: undefined, exposureSeconds: 0 }),
    ]
    expect(rows(night, frames)).toEqual([
      '2026-11-14,111,10,300,,,,,20,21,50',
      '2026-11-14,222,10,600,,,,30,,,50',
    ])
  })

  it('counts a session’s calibration once even when its light batches merge', () => {
    const frames = [frame('s1'), frame('s1'), frame('s1', { frameType: 'flat', count: 20 })]
    expect(rows(night, frames)).toEqual(['2026-11-14,111,20,300,,,,,20,,'])
  })

  it('does not borrow calibration from another session', () => {
    const sessions = [...night, session('s2', '2026-11-15')]
    const frames = [frame('s1'), frame('s2', { frameType: 'flat', count: 20 })]
    expect(rows(sessions, frames)).toEqual(['2026-11-14,111,10,300,,,,,,,'])
  })

  it('leaves the filter blank and names filters that have no AstroBin ID', () => {
    const frames = [
      frame('s1', { filterId: 'l', filterName: 'L' }),
      frame('s1', { filterId: 'gone', filterName: 'Old Ha' }),
    ]
    const result = buildAstrobinCsv(night, frames, filters)
    expect(result.csv.split('\n').slice(1)).toEqual(['2026-11-14,,10,300,,,,,,,', '2026-11-14,,10,300,,,,,,,'])
    expect(result.warnings).toEqual(['No AstroBin ID for: L, Old Ha. The filter column is blank for those rows. Add IDs under Settings > Filters.'])
  })

  it('skips light batches without a usable count or exposure, and says so', () => {
    const frames = [
      frame('s1', { count: 0 }),
      frame('s1', { count: 2.5 }),
      frame('s1', { exposureSeconds: 0 }),
      frame('s1', { exposureSeconds: Number.NaN }),
      frame('s1', { count: '5' as unknown as number }),
    ]
    const result = buildAstrobinCsv(night, frames, filters)
    expect(result.rowCount).toBe(0)
    expect(result.warnings).toEqual(['5 light batches left out: no usable frame count or exposure.'])
  })

  it('blanks unusable values and says so, never writing free text into the CSV', () => {
    const frames = [frame('s1', { binning: '=1+1,2', tempF: 9999, gain: Number.NaN })]
    const result = buildAstrobinCsv([session('s1', '2026-02-30')], frames, filters)
    expect(result.csv).toBe(`${HEADER}\n,111,10,300,,,,,,,`)
    expect(result.warnings).toEqual([
      'Some dates are missing or invalid and were left blank.',
      'Some binning values are not 1x1 to 4x4 and were left blank.',
      'Some temperatures are out of range and were left blank.',
    ])
  })

  it('ignores calibration batches with an unusable count', () => {
    const frames = [frame('s1'), frame('s1', { frameType: 'flat', count: -3 })]
    expect(rows(night, frames)).toEqual(['2026-11-14,111,10,300,,,,,,,'])
  })

  it('rounds duration to 4 decimals and gain to 2', () => {
    const frames = [frame('s1', { exposureSeconds: 1.234567, gain: 1.005001, binning: '2x2' })]
    expect(rows(night, frames)).toEqual(['2026-11-14,111,10,1.2346,2,1.01,,,,,'])
  })
})

describe('parseAstrobinId', () => {
  it('accepts a positive whole number', () => {
    expect(parseAstrobinId(' 4663 ')).toBe(4663)
  })

  it.each(['', '0', '-3', '1.5', '1e3', 'abc', '99999999999999999999'])('rejects %j', (text) => {
    expect(parseAstrobinId(text)).toBeUndefined()
  })
})
