import type { FilterDef, Frame, Session } from '../types/models'
import { sortByCaptureOrder } from './captureOrder'

// An evening is every session with the same date. Each session is one target,
// so an evening with several is one run of frame batches across sessions,
// ordered by the captureOrder already on each batch (see lib/captureOrder.ts).

export interface Evening {
  sessions: Session[] // in the order they were added
  frames: Frame[] // every batch in those sessions
}

export function eveningOf(date: string, sessions: Session[], frames: Frame[]): Evening {
  const own = sessions
    .filter((s) => s.date === date)
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id))
  const ids = new Set(own.map((s) => s.id))
  return { sessions: own, frames: frames.filter((f) => ids.has(f.sessionId)) }
}

export function framesOfOthers(evening: Evening, sessionId: string | undefined): Frame[] {
  return evening.frames.filter((f) => f.sessionId !== sessionId)
}

// True when every batch has its own place, so the list is a real running order.
export function hasEveningOrder(evening: Evening): boolean {
  const places = evening.frames.map((f) => f.captureOrder).filter((n) => Number.isFinite(n))
  return new Set(places).size === evening.frames.length
}

// Two sessions holding the same number were each numbered on their own, so
// their numbers say nothing about which target comes first.
function numberedSeparately(frames: Frame[]): boolean {
  const holder = new Map<number, string>()
  return frames.some((f) => {
    if (!Number.isFinite(f.captureOrder)) return false
    const other = holder.get(f.captureOrder!)
    holder.set(f.captureOrder!, f.sessionId)
    return other !== undefined && other !== f.sessionId
  })
}

// The evening's running order. Until one is saved, targets are listed one
// after another, each in its own session's order.
export function sortEvening(evening: Evening, filters: FilterDef[]): Frame[] {
  const byTarget = evening.sessions.flatMap((s) =>
    sortByCaptureOrder(
      evening.frames.filter((f) => f.sessionId === s.id),
      filters,
    ),
  )
  if (numberedSeparately(evening.frames)) return byTarget
  const placed = byTarget.filter((f) => Number.isFinite(f.captureOrder))
  const unplaced = byTarget.filter((f) => !Number.isFinite(f.captureOrder))
  return [...placed.sort((a, b) => a.captureOrder! - b.captureOrder!), ...unplaced]
}

// The list with one target's run of batches swapped with the run next to it
// (-1 is earlier, 1 is later). Empty when it's already at that end.
export function moveRun(ordered: Frame[], firstId: string, step: -1 | 1): Frame[] {
  const runs: Frame[][] = []
  for (const f of ordered) {
    const run = runs.at(-1)
    if (run?.[0].sessionId === f.sessionId) run.push(f)
    else runs.push([f])
  }
  const from = runs.findIndex((run) => run[0].id === firstId)
  const to = from + step
  if (from === -1 || to < 0 || to >= runs.length) return []
  ;[runs[from], runs[to]] = [runs[to], runs[from]]
  return runs.flat()
}
