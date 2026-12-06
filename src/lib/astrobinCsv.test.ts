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
      missingAstrobinIds: [],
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
    expect(result).toEqual({ csv: HEADER, rowCount: 0, warnings: [], missingAstrobinIds: [] })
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
    expect(result.missingAstrobinIds).toEqual(['L', 'Old Ha'])
    expect(result.warnings).toEqual([])
  })

  it('names each filter without an ID once, sorted, and never one that was skipped or has no filter', () => {
    const frames = [
      frame('s1', { filterId: 'l', filterName: 'L' }),
      frame('s1', { filterId: 'l', filterName: 'L', exposureSeconds: 60 }),
      frame('s1', { filterId: 'gone', filterName: undefined }),
      frame('s1', { filterId: 'other', filterName: 'Zeta', count: 0 }),
      frame('s1', { filterId: undefined, filterName: undefined }),
      frame('s1', { filterId: 'ha' }),
    ]
    expect(buildAstrobinCsv(night, frames, filters).missingAstrobinIds).toEqual(['L', 'Unknown filter'])
  })

  it('reports no missing IDs when every filter used has one', () => {
    const frames = [frame('s1'), frame('s1', { filterId: 'oiii', filterName: 'OIII' })]
    expect(buildAstrobinCsv(night, frames, filters).missingAstrobinIds).toEqual([])
  })

  it('uses the filter catalog’s current AstroBin ID, ignoring a zero or non-number ID', () => {
    const odd: FilterDef[] = [
      { id: 'ha', description: 'Ha', astrobinId: 0, dateAdded: '' },
      { id: 'oiii', description: 'OIII', astrobinId: '222' as unknown as number, dateAdded: '' },
    ]
    const frames = [frame('s1'), frame('s1', { filterId: 'oiii', filterName: 'OIII' })]
    const result = buildAstrobinCsv(night, frames, odd)
    expect(result.csv.split('\n').slice(1)).toEqual(['2026-11-14,,10,300,,,,,,,', '2026-11-14,,10,300,,,,,,,'])
    expect(result.missingAstrobinIds).toEqual(['Ha', 'OIII'])
  })

  it('keeps several filters on the same night as separate rows, sorted by filter name', () => {
    const frames = [
      frame('s1', { filterId: 'oiii', filterName: 'OIII', count: 3 }),
      frame('s1', { count: 4 }),
      frame('s1', { filterId: 'l', filterName: 'L', count: 5 }),
    ]
    expect(rows(night, frames)).toEqual([
      '2026-11-14,111,4,300,,,,,,,',
      '2026-11-14,,5,300,,,,,,,',
      '2026-11-14,222,3,300,,,,,,,',
    ])
  })

  it('never adds two filters together, even when neither has an AstroBin ID', () => {
    const frames = [frame('s1', { filterId: 'l', filterName: 'L' }), frame('s1', { filterId: 'gone', filterName: 'R' })]
    expect(rows(night, frames)).toEqual(['2026-11-14,,10,300,,,,,,,', '2026-11-14,,10,300,,,,,,,'])
  })

  it('writes nothing for sessions with no subs, or only calibration frames', () => {
    const sessions = [session('s1', '2026-11-14'), session('s2', '2026-11-15'), session('s3', '2026-11-16')]
    const frames = [frame('s2', { frameType: 'flat', count: 20 }), frame('s2', { frameType: 'bias', count: 50 })]
    expect(buildAstrobinCsv(sessions, frames, filters)).toEqual({
      csv: HEADER,
      rowCount: 0,
      warnings: [],
      missingAstrobinIds: [],
    })
  })

  it('gives an empty result with no sessions at all', () => {
    expect(buildAstrobinCsv([], [frame('s1')], filters).csv).toBe(HEADER)
  })

  it('writes dates exactly as YYYY-MM-DD, with no time zone shift', () => {
    const sessions = [session('s1', '2026-12-31'), session('s2', '2024-02-29'), session('s3', '2026-01-01')]
    const frames = [frame('s1'), frame('s2'), frame('s3')]
    expect(rows(sessions, frames).map((line) => line.split(',')[0])).toEqual(['2024-02-29', '2026-01-01', '2026-12-31'])
  })

  it.each([
    ['a time on the end', '2026-11-14T22:00:00Z'],
    ['US order', '11/14/2026'],
    ['no leading zeros', '2026-1-5'],
    ['a day that does not exist', '2025-02-29'],
    ['a blank', ''],
    ['nothing at all', undefined],
  ])('blanks a date with %s and says so', (_label, date) => {
    const result = buildAstrobinCsv([session('s1', date as string)], [frame('s1')], filters)
    expect(result.csv).toBe(`${HEADER}\n,111,10,300,,,,,,,`)
    expect(result.warnings).toEqual(['Some dates are missing or invalid and were left blank.'])
  })

  it('does not add together sessions whose dates are both blank', () => {
    const sessions = [session('s1', ''), session('s2', '')]
    expect(rows(sessions, [frame('s1'), frame('s2')])).toEqual([',111,10,300,,,,,,,', ',111,10,300,,,,,,,'])
  })

  it('never writes text, quotes, commas or line breaks from user data into the CSV', () => {
    const nasty: FilterDef[] = [{ id: 'x', description: '=HYPERLINK("evil"),\n"Ha"', astrobinId: 7, dateAdded: '' }]
    const frames = [
      frame('s1', {
        filterId: 'x',
        filterName: 'Ha, "quoted"\n🌌',
        binning: '2x2\n,3',
        notes: 'a,b\n"c"',
        offset: '=1+1',
      }),
    ]
    const result = buildAstrobinCsv([session('s1', '2026-11-14\n,1')], frames, nasty)
    const lines = result.csv.split('\n')
    expect(lines).toEqual([HEADER, ',7,10,300,,,,,,,'])
    for (const line of lines) expect(line).toMatch(/^[a-zA-Z0-9.,-]*$/)
  })

  it('writes gain as a plain number and blanks one too large to be real', () => {
    const frames = [frame('s1', { gain: 1e21 }), frame('s1', { gain: Number.MAX_VALUE, exposureSeconds: 60 })]
    const result = buildAstrobinCsv(night, frames, filters)
    expect(result.csv.split('\n').slice(1)).toEqual(['2026-11-14,111,10,60,,,,,,,', '2026-11-14,111,10,300,,,,,,,'])
    expect(result.warnings).toEqual(['Some gain values are out of range and were left blank.'])
  })

  it('treats a stored null like a missing value, without a warning', () => {
    const empty = { gain: null, tempF: null, binning: null, filterName: null } as unknown as Partial<Frame>
    const result = buildAstrobinCsv(night, [frame('s1', empty)], filters)
    expect(result.csv).toBe(`${HEADER}\n2026-11-14,111,10,300,,,,,,,`)
    expect(result.warnings).toEqual([])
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
      'Some gain values are out of range and were left blank.',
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
