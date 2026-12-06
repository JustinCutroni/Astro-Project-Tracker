import type { FilterDef, Frame, FrameType, Session } from '../types/models'

// AstroBin's "import acquisition sessions from CSV" format:
// https://welcome.astrobin.com/importing-acquisitions-from-csv/
// Every value written here is a number or a checked date, so nothing needs
// quoting and no free text can end up in the file.
const COLUMNS = [
  'date',
  'filter',
  'number',
  'duration',
  'binning',
  'gain',
  'sensorCooling',
  'darks',
  'flats',
  'flatDarks',
  'bias',
] as const

type Column = (typeof COLUMNS)[number]
type CalibrationColumn = 'darks' | 'flats' | 'flatDarks' | 'bias'

export interface AstrobinCsv {
  csv: string
  rowCount: number
  warnings: string[]
  // Names of the filters used whose catalog entry has no AstroBin ID, so their
  // rows go out with a blank filter. Kept apart from `warnings` so the page can
  // point the user to where they fix it.
  missingAstrobinIds: string[]
}

// One line of the CSV. `undefined` means the cell is left blank.
interface Row extends Record<CalibrationColumn, number> {
  date?: string
  filter?: number
  number: number
  duration: number
  binning?: number
  gain?: number
  sensorCooling?: number
  filterName: string // for ordering only; not written
}

// Which calibration batches belong with a light batch from the same session.
const CALIBRATION: { column: CalibrationColumn; type: FrameType; matches: (cal: Frame, light: Frame) => boolean }[] = [
  { column: 'darks', type: 'dark', matches: (cal, light) => cal.exposureSeconds === light.exposureSeconds },
  { column: 'flats', type: 'flat', matches: (cal, light) => cal.filterId === light.filterId },
  { column: 'flatDarks', type: 'flat-dark', matches: (cal, light) => cal.filterId === light.filterId },
  { column: 'bias', type: 'bias', matches: () => true },
]

// An AstroBin filter ID as typed by the user, or undefined if it isn't one.
export function parseAstrobinId(text: string): number | undefined {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const id = Number(trimmed)
  return isPositiveWhole(id) ? id : undefined
}

function isPositiveWhole(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) > 0
}

function round(n: number, decimals: number): number {
  return Math.round(n * 10 ** decimals) / 10 ** decimals
}

function validDate(text: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return undefined
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? text : undefined
}

function validDuration(seconds: number): number | undefined {
  if (!Number.isFinite(seconds)) return undefined
  const rounded = round(seconds, 4)
  return rounded >= 0.0001 && rounded <= 999999.9999 ? rounded : undefined
}

// AstroBin sets no range for gain. This one keeps it a plain decimal: a huge
// or infinite value would otherwise be written as "1e+21" or "Infinity".
function validGain(gain: number): number | undefined {
  if (!Number.isFinite(gain)) return undefined
  const rounded = round(gain, 2)
  return Math.abs(rounded) <= 999999.99 ? rounded : undefined
}

// "2x2" (or "2") becomes 2. AstroBin only knows square binning from 1 to 4.
function binningFrom(text: string): number | undefined {
  const match = /^([1-4])(?:\s*[x×]\s*\1)?$/i.exec(text.trim())
  return match ? Number(match[1]) : undefined
}

// The app records °F; AstroBin wants whole °C.
function celsiusFrom(tempF: number): number | undefined {
  if (!Number.isFinite(tempF)) return undefined
  const celsius = Math.round(((tempF - 32) * 5) / 9)
  return celsius >= -274 && celsius <= 100 ? celsius : undefined
}

// A project's captured acquisition data as AstroBin CSV: one line per night
// and combination of light-frame settings. Batches still in Planning haven't
// been shot, so they're left out, as they are from integration time.
export function buildAstrobinCsv(sessions: Session[], frames: Frame[], filters: FilterDef[]): AstrobinCsv {
  const rows = new Map<string, Row>()
  const missingIds = new Set<string>()
  const blanked = new Set<string>()
  let skipped = 0

  for (const session of sessions) {
    const captured = frames.filter((f) => f.sessionId === session.id && f.status !== 'planning')
    // This session's rows, each with one of its light batches to match calibration against.
    const own = new Map<string, { row: Row; light: Frame }>()

    for (const light of captured.filter((f) => f.frameType === 'light')) {
      const duration = validDuration(light.exposureSeconds)
      if (!isPositiveWhole(light.count) || duration === undefined) {
        skipped++
        continue
      }

      const filterDef = filters.find((f) => f.id === light.filterId)
      const filterName = light.filterName ?? filterDef?.description ?? ''
      const filter = isPositiveWhole(filterDef?.astrobinId) ? filterDef.astrobinId : undefined
      if (light.filterId && filter === undefined) missingIds.add(filterName || 'Unknown filter')

      const date = validDate(session.date)
      if (!date) blanked.add('Some dates are missing or invalid and were left blank.')

      const binning = light.binning ? binningFrom(light.binning) : undefined
      if (light.binning && binning === undefined) {
        blanked.add('Some binning values are not 1x1 to 4x4 and were left blank.')
      }

      const gain = light.gain == null ? undefined : validGain(light.gain)
      if (light.gain != null && gain === undefined) {
        blanked.add('Some gain values are out of range and were left blank.')
      }

      // `== null`: a stored null means no temperature was logged, same as missing.
      const sensorCooling = light.tempF == null ? undefined : celsiusFrom(light.tempF)
      if (light.tempF != null && sensorCooling === undefined) {
        blanked.add('Some temperatures are out of range and were left blank.')
      }

      // Grouped by the app's filter, not the AstroBin ID, so two filters that
      // have no ID yet are never added together.
      const key = JSON.stringify([date ?? session.id, light.filterId, duration, binning, gain, sensorCooling])
      const entry = own.get(key)
      if (entry) {
        entry.row.number += light.count
      } else {
        own.set(key, {
          light,
          row: {
            date,
            filter,
            filterName,
            number: light.count,
            duration,
            binning,
            gain,
            sensorCooling,
            darks: 0,
            flats: 0,
            flatDarks: 0,
            bias: 0,
          },
        })
      }
    }

    // Calibration is added once per session row, then sessions from the same
    // night with the same settings are added together.
    for (const [key, { row, light }] of own) {
      for (const { column, type, matches } of CALIBRATION) {
        for (const cal of captured) {
          if (cal.frameType === type && isPositiveWhole(cal.count) && matches(cal, light)) row[column] += cal.count
        }
      }
      const merged = rows.get(key)
      if (!merged) {
        rows.set(key, row)
        continue
      }
      merged.number += row.number
      for (const { column } of CALIBRATION) merged[column] += row[column]
    }
  }

  const sorted = [...rows.values()].sort(
    (a, b) =>
      (a.date ?? '').localeCompare(b.date ?? '') ||
      a.filterName.localeCompare(b.filterName) ||
      a.duration - b.duration,
  )

  const warnings = [...blanked]
  if (skipped > 0) {
    warnings.push(`${skipped} light batch${skipped === 1 ? '' : 'es'} left out: no usable frame count or exposure.`)
  }

  return {
    csv: [COLUMNS.join(','), ...sorted.map(toLine)].join('\n'),
    rowCount: sorted.length,
    warnings,
    missingAstrobinIds: [...missingIds].sort(),
  }
}

// A calibration total of zero means none were logged, so the cell stays blank.
function toLine(row: Row): string {
  const cell = (column: Column) => {
    const value = row[column]
    const isNoCalibration = value === 0 && CALIBRATION.some((c) => c.column === column)
    return value === undefined || isNoCalibration ? '' : String(value)
  }
  return COLUMNS.map(cell).join(',')
}
