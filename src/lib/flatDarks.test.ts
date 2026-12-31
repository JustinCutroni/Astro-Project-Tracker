import { describe, expect, it } from 'vitest'
import { withFlatDarks } from './flatDarks'
import type { Frame, FrameType } from '../types/models'

const T = '2026-01-01T00:00:00.000Z'
function frame(frameType: FrameType, filterId: string): Frame {
  return {
    id: `${frameType}-${filterId}`, sessionId: 's', projectId: 'p', frameType, filterId,
    count: 20, exposureSeconds: 1.5, status: 'planning', createdAt: T, updatedAt: T,
  }
}
const list = (frames: Frame[]) => frames.map((f) => `${f.frameType} ${f.filterId}`)

describe('withFlatDarks', () => {
  it('shoots every flat, then every flat dark in the same filter order', () => {
    const created = [frame('light', 'r'), frame('light', 'g'), frame('flat', 'r'), frame('flat', 'g')]
    expect(list(withFlatDarks(created))).toEqual(['light r', 'light g', 'flat r', 'flat g', 'flat-dark r', 'flat-dark g'])
  })

  it('finishes the flat darks before lights that follow the flats', () => {
    const created = [frame('flat', 'r'), frame('flat', 'g'), frame('light', 'r')]
    expect(list(withFlatDarks(created))).toEqual(['flat r', 'flat g', 'flat-dark r', 'flat-dark g', 'light r'])
  })

  it('matches each flat dark to its flat, and adds none without flats', () => {
    const [flat, dark] = withFlatDarks([frame('flat', 'r')])
    expect(dark).toMatchObject({ filterId: 'r', count: 20, exposureSeconds: 1.5 })
    expect(dark.id).not.toBe(flat.id)
    expect(list(withFlatDarks([frame('light', 'r')]))).toEqual(['light r'])
    expect(withFlatDarks([])).toEqual([])
  })
})
