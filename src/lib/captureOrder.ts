import { FRAME_TYPES, type FilterDef, type Frame } from '../types/models'
import { sortFilters } from './filters'

// The order a night's frame batches are shot in, saved as `captureOrder` on
// each batch. Only how the numbers compare matters: deleting a batch can leave
// a gap, so what people see is the batch's place in the list (capturePositions).
// Any type can go anywhere: flats are often shot before the night's lights.
// Sessions on the same date share one run of numbers, so the same field also
// holds the order across targets (see lib/evening.ts).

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

function placeAt(ordered: Frame[], numbers: number[], now: string): Frame[] {
  return ordered.flatMap((f, i) => (f.captureOrder === numbers[i] ? [] : [{ ...f, captureOrder: numbers[i], updatedAt: now }]))
}

// Saves the order the batches are listed in, as 1, 2, 3. Returns only those
// that changed. For a list that covers a whole evening (see lib/evening.ts).
export function renumber(ordered: Frame[], now: string): Frame[] {
  return placeAt(ordered, ordered.map((_, i) => i + 1), now)
}

function highestOrder(frames: Frame[]): number {
  return Math.max(0, ...frames.map((f) => savedOrder(f) ?? 0))
}

// Saves a new order for one session's batches without disturbing the other
// targets shot that evening: the batches trade the places they already hold.
// A session without a full set of places goes after the others.
export function renumberSession(ordered: Frame[], othersThatEvening: Frame[], now: string): Frame[] {
  const held = [...new Set(ordered.map(savedOrder).filter((n) => n !== undefined))]
  if (held.length === ordered.length) return placeAt(ordered, held.sort((a, b) => a - b), now)
  const start = highestOrder(othersThatEvening)
  return placeAt(ordered, ordered.map((_, i) => start + i + 1), now)
}

// The list with one batch swapped with its neighbour (-1 is earlier, 1 is
// later). Empty when there's nothing to move: it's already at that end.
export function moveBatch(ordered: Frame[], id: string, step: -1 | 1): Frame[] {
  const from = ordered.findIndex((f) => f.id === id)
  const to = from + step
  if (from === -1 || to < 0 || to >= ordered.length) return []
  const next = [...ordered]
  next[from] = ordered[to]
  next[to] = ordered[from]
  return next
}

// Gives new batches the next places, in the order listed: after the session's
// own batches and any other target's that evening. A session whose batches
// have no saved order keeps having none, since numbering only the new ones
// would put them ahead of everything already there.
export function placeAtEnd(existing: Frame[], added: Frame[], othersThatEvening: Frame[]): Frame[] {
  if (existing.length > 0 && !hasSavedOrder(existing)) return added
  const last = highestOrder([...existing, ...othersThatEvening])
  return added.map((f, i) => ({ ...f, captureOrder: last + i + 1 }))
}

// For a session's batches arriving on an evening from another date: keeps
// their order, after the targets already there. Returns only those that changed.
export function placeAfterEvening(frames: Frame[], othersThatEvening: Frame[], now: string): Frame[] {
  const last = highestOrder(othersThatEvening)
  if (last === 0) return []
  const placed = sortByCaptureOrder(frames, []).filter((f) => savedOrder(f) !== undefined)
  return placeAt(placed, placed.map((_, i) => last + i + 1), now)
}
