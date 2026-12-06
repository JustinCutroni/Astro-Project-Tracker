import { describe, expect, it } from 'vitest'
import { buildDataExportCsv, csvCell } from './dataExport'
import type { Frame, Project, Session } from '../types/models'

function project(id: string, fields: Partial<Project> = {}): Project {
  return { id, target: `Target ${id}`, status: 'capturing', createdAt: '', updatedAt: '', ...fields }
}

function session(id: string, projectId: string, date: string, fields: Partial<Session> = {}): Session {
  return { id, projectId, date, status: 'capturing', createdAt: '', updatedAt: '', ...fields }
}

function frame(id: string, sessionId: string, fields: Partial<Frame> = {}): Frame {
  return {
    id,
    sessionId,
    projectId: 'p1',
    frameType: 'light',
    filterName: 'Ha',
    count: 10,
    exposureSeconds: 300,
    status: 'complete',
    createdAt: id,
    updatedAt: '',
    ...fields,
  }
}

// Parses the CSV back into rows of named cells, so tests read by column name.
function parse(csv: string): Record<string, string>[] {
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  const endCell = () => {
    rows[rows.length - 1].push(cell)
    cell = ''
  }
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]
    const next = csv[i + 1]
    if (quoted && ch === '"' && next === '"') {
      cell += '"'
      i++
    } else if (ch === '"') {
      quoted = !quoted
    } else if (!quoted && ch === ',') {
      endCell()
    } else if (!quoted && ch === '\r' && next === '\n') {
      endCell()
      rows.push([])
      i++
    } else {
      cell += ch
    }
  }
  endCell()
  const [header, ...body] = rows
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])))
}

describe('buildDataExportCsv', () => {
  it('writes one row per frame batch, with its session and project', () => {
    const rows = parse(
      buildDataExportCsv(
        [project('p1', { projectName: 'Andromeda' })],
        [session('s1', 'p1', '2026-10-01', { location: 'Backyard' })],
        [frame('f1', 's1'), frame('f2', 's1', { frameType: 'dark' })],
      ),
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      Project: 'Andromeda',
      'Session date': '2026-10-01',
      Location: 'Backyard',
      'Frame type': 'light',
      Filter: 'Ha',
      Frames: '10',
      'Total exposure (min)': '50',
      'Frame batch ID': 'f1',
    })
    expect(rows[1]['Frame type']).toBe('dark')
  })

  it('counts integration time for captured light frames only', () => {
    const rows = parse(
      buildDataExportCsv(
        [project('p1')],
        [session('s1', 'p1', '2026-10-01')],
        [
          frame('f1', 's1'),
          frame('f2', 's1', { frameType: 'flat' }),
          frame('f3', 's1', { status: 'planning' }),
        ],
      ),
    )
    expect(rows.map((r) => r['Integration (min)'])).toEqual(['50', '0', '0'])
    expect(rows.map((r) => r['Total exposure (min)'])).toEqual(['50', '50', '50'])
  })

  it('keeps projects with no sessions and sessions with no batches', () => {
    const rows = parse(
      buildDataExportCsv(
        [project('p1', { projectName: 'Empty' }), project('p2', { projectName: 'No frames' })],
        [session('s1', 'p2', '2026-10-01')],
        [],
      ),
    )
    expect(rows.map((r) => [r.Project, r['Session ID'], r['Frame batch ID']])).toEqual([
      ['Empty', '', ''],
      ['No frames', 's1', ''],
    ])
  })

  it('sorts by project name, then session date', () => {
    const rows = parse(
      buildDataExportCsv(
        [project('p1', { projectName: 'Zeta' }), project('p2', { projectName: 'Alpha' })],
        [session('s2', 'p2', '2026-10-05'), session('s1', 'p2', '2026-10-01'), session('s3', 'p1', '2026-09-01')],
        [],
      ),
    )
    expect(rows.map((r) => r['Session ID'])).toEqual(['s1', 's2', 's3'])
  })

  it('falls back to the target and to the session copy of the filter', () => {
    const rows = parse(
      buildDataExportCsv(
        [project('p1')],
        [session('s1', 'p1', '2026-10-01', { gear: { filters: [{ id: 'oiii', description: 'OIII' }] } })],
        [frame('f1', 's1', { filterName: undefined, filterId: 'oiii' })],
      ),
    )
    expect(rows[0]).toMatchObject({ Project: 'Target p1', Filter: 'OIII' })
  })

  it('round-trips notes with commas, quotes, line breaks and emoji', () => {
    const notes = 'Clouds, then "clear" 🌙\nGreat seeing'
    const rows = parse(
      buildDataExportCsv([project('p1')], [session('s1', 'p1', '2026-10-01', { notes })], []),
    )
    expect(rows[0]['Session notes']).toBe(notes)
  })

  it('leaves the header only when there is no data', () => {
    expect(parse(buildDataExportCsv([], [], []))).toEqual([])
  })
})

describe('csvCell', () => {
  it('blanks missing values and numbers that are not real', () => {
    expect(csvCell(undefined)).toBe('')
    expect(csvCell(NaN)).toBe('')
    expect(csvCell(Infinity)).toBe('')
  })

  it('writes numbers as numbers, even negative ones', () => {
    expect(csvCell(-4)).toBe('-4')
    expect(csvCell(0)).toBe('0')
    expect(csvCell(1 / 3)).toBe('0.33')
  })

  it('stops text from running as a spreadsheet formula', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('-tidy')).toBe("'-tidy")
    expect(csvCell('@me')).toBe("'@me")
  })
})
