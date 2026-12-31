import { FRAME_TYPES, type FilterDef, type Frame } from '../types/models'
import { sortFilters } from './filters'

// The order a night's frame batches are shot in, saved as `captureOrder` on
// each batch. Only how the numbers compare matters: deleting a batch can leave
// a gap, so what people see is the batch's place in the list (capturePositions).
// Any type can go anywhere: flats are often shot before the night's lights.

// Sessions from before the order was saved have no numbers, and a damaged
// record could hold anything.
function savedOrder(frame: Frame): number | undefined {
  return Number.isFinite(frame.captureOrder) ? frame.captureOrder : undefined
}

export function hasSavedOrder(frames: Frame[]): boolean {
  return frames.some((f) => savedOrder(f) !== undefined)
}

const typeRank = (f: Frame) => FRAME_TYPES.indexOf(f.frameType)

// Filters rank in catalog order, then filters no longer in it, then no filter.
function filterRanker(filters: FilterDef[]): (f: Frame) => number {
  const ranks = new Map(sortFilters(filters).map((f, i) => [f.id, i]))
  return (f) => (f.filterId ? (ranks.get(f.filterId) ?? filters.length) : filters.length + 1)
}

export function sortByType(frames: Frame[], filters: FilterDef[]): Frame[] {
  const filterRank = filterRanker(filters)
  return [...frames].sort((a, b) => typeRank(a) - typeRank(b) || filterRank(a) - filterRank(b))
}

export function sortByFilter(frames: Frame[], filters: FilterDef[]): Frame[] {
  const filterRank = filterRanker(filters)
  return [...frames].sort((a, b) => filterRank(a) - filterRank(b) || typeRank(a) - typeRank(b))
}

// Batches with no saved place come last, by type and then filter.
export function sortByCaptureOrder(frames: Frame[], filters: FilterDef[]): Frame[] {
  const sorted = sortByType(frames, filters)
  const placed = sorted.filter((f) => savedOrder(f) !== undefined)
  const unplaced = sorted.filter((f) => savedOrder(f) === undefined)
  return [...placed.sort((a, b) => savedOrder(a)! - savedOrder(b)!), ...unplaced]
}

// Each placed batch's number as shown: 1, 2, 3 with no gaps.
export function capturePositions(frames: Frame[], filters: FilterDef[]): Map<string, number> {
  const placed = sortByCaptureOrder(frames, filters).filter((f) => savedOrder(f) !== undefined)
  return new Map(placed.map((f, i) => [f.id, i + 1]))
}

// Saves the order the batches are listed in. Returns only those that changed.
export function renumber(ordered: Frame[], now: string): Frame[] {
  return ordered.flatMap((f, i) => (f.captureOrder === i + 1 ? [] : [{ ...f, captureOrder: i + 1, updatedAt: now }]))
}

// Swaps a batch with its neighbour (-1 is earlier, 1 is later). Returns only
// the batches that changed: none when it's already at that end of the list.
export function moveBatch(ordered: Frame[], id: string, step: -1 | 1, now: string): Frame[] {
  const from = ordered.findIndex((f) => f.id === id)
  const to = from + step
  if (from === -1 || to < 0 || to >= ordered.length) return []
  const next = [...ordered]
  next[from] = ordered[to]
  next[to] = ordered[from]
  return renumber(next, now)
}

// Gives new batches the next places, in the order listed. A session whose
// batches have no saved order keeps having none, since numbering only the new
// ones would put them ahead of everything already there.
export function placeAtEnd(existing: Frame[], added: Frame[]): Frame[] {
  if (existing.length > 0 && !hasSavedOrder(existing)) return added
  const last = Math.max(0, ...existing.map((f) => savedOrder(f) ?? 0))
  return added.map((f, i) => ({ ...f, captureOrder: last + i + 1 }))
}
