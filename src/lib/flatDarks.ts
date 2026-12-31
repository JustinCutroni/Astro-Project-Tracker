import { newId } from './ids'
import type { Frame } from '../types/models'

// Flat darks calibrate flats, so they're shot at the flat's exposure, gain,
// temperature and filter. Every flat batch gets one built from it. It has its
// own place in the capture order, so the flat's isn't copied.
export function flatDarkFor(flat: Frame, count: number = flat.count): Frame {
  return { ...flat, id: newId(), frameType: 'flat-dark', count, captureOrder: undefined }
}

// New batches with a flat dark added for every flat. Flats in a row are all
// shot before the first of their flat darks, so the light panel is switched
// off once.
export function withFlatDarks(created: Frame[]): Frame[] {
  const result: Frame[] = []
  let waiting: Frame[] = []
  for (const f of created) {
    if (f.frameType === 'flat') {
      waiting.push(flatDarkFor(f))
    } else {
      result.push(...waiting)
      waiting = []
    }
    result.push(f)
  }
  return [...result, ...waiting]
}

// A flat's exposure is only known once it's captured, so it's usually filled
// in after the flat dark was created from a blank (0s). Flat darks always
// match their flat's exposure, so when a flat's exposure changes, the flat
// darks that still carried its old exposure (same session and filter) follow.
export function flatDarksToResync(before: Frame, after: Frame, sessionFrames: Frame[]): Frame[] {
  if (before.frameType !== 'flat' || before.exposureSeconds === after.exposureSeconds) return []
  return sessionFrames
    .filter(
      (f) =>
        f.frameType === 'flat-dark' &&
        f.filterId === before.filterId &&
        f.exposureSeconds === before.exposureSeconds,
    )
    .map((f) => ({ ...f, exposureSeconds: after.exposureSeconds, updatedAt: after.updatedAt }))
}
