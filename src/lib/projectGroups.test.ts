import { describe, expect, it } from 'vitest'
import { projectGroup, projectStats, sortProjects, type ProjectStats } from './projectGroups'
import type { Frame, FrameType, Project, Session, Status } from '../types/models'

const STAMP = '2026-01-01T00:00:00.000Z'

function session(id: string, date: string, projectId = 'p'): Session {
  return { id, projectId, date, status: 'capturing', createdAt: STAMP, updatedAt: STAMP }
}

function frame(frameType: FrameType, status: Status, count: number, exposureSeconds: number, projectId = 'p'): Frame {
  return { id: 'f', sessionId: 's', projectId, frameType, count, exposureSeconds, status, createdAt: STAMP, updatedAt: STAMP }
}

function project(id: string, name: string, updatedAt = STAMP): Project {
  return { id, target: name, status: 'capturing', createdAt: STAMP, updatedAt }
}

describe('projectGroup', () => {
  it('puts capturing, transferring and processing in the active group', () => {
    expect(projectGroup('capturing')).toBe('active')
    expect(projectGroup('transferring')).toBe('active')
    expect(projectGroup('processing')).toBe('active')
  })

  it('keeps planning and complete in their own groups', () => {
    expect(projectGroup('planning')).toBe('planning')
    expect(projectGroup('complete')).toBe('complete')
  })
})

describe('projectStats', () => {
  it('counts each capture night once, ignoring future sessions', () => {
    const sessions = [
      session('a', '2026-11-01'),
      session('b', '2026-11-01'), // same night, second session
      session('c', '2026-11-03'),
      session('d', '2026-12-20'), // planned for later
    ]
    const stats = projectStats('p', sessions, [], '2026-12-05')
    expect(stats.nightsCaptured).toBe(2)
    expect(stats.lastCaptureDate).toBe('2026-11-03')
  })

  it('counts today as a capture night', () => {
    expect(projectStats('p', [session('a', '2026-12-05')], [], '2026-12-05').nightsCaptured).toBe(1)
  })

  it('counts only light frames toward integration time', () => {
    const frames = [
      frame('light', 'complete', 10, 300), // 50 min
      frame('dark', 'complete', 10, 300),
      frame('flat', 'complete', 30, 1),
      frame('bias', 'complete', 50, 0.001),
    ]
    expect(projectStats('p', [], frames, '2026-12-05').capturedMinutes).toBe(50)
  })

  it('ignores other projects and handles a project with nothing logged', () => {
    const stats = projectStats('p', [session('x', '2026-11-01', 'other')], [frame('light', 'complete', 10, 60, 'other')], '2026-12-05')
    expect(stats).toEqual({ capturedMinutes: 0, plannedMinutes: 0, nightsCaptured: 0, lastCaptureDate: undefined })
  })
})

describe('sortProjects', () => {
  const m31 = project('m31', 'M31', '2026-11-01T00:00:00.000Z')
  const m8 = project('m8', 'M8', '2026-12-01T00:00:00.000Z')
  const ic = project('ic', 'IC 1805', '2026-10-01T00:00:00.000Z')
  const stats = new Map<string, ProjectStats>([
    ['m31', { capturedMinutes: 600, plannedMinutes: 600, nightsCaptured: 3, lastCaptureDate: '2026-10-01' }],
    ['m8', { capturedMinutes: 60, plannedMinutes: 600, nightsCaptured: 1, lastCaptureDate: '2026-11-20' }],
    ['ic', { capturedMinutes: 0, plannedMinutes: 0, nightsCaptured: 0 }],
  ])
  const ids = (list: Project[]) => list.map((p) => p.id)

  it('sorts by most recently updated', () => {
    expect(ids(sortProjects([m31, m8, ic], stats, 'updated'))).toEqual(['m8', 'm31', 'ic'])
  })

  it('sorts names naturally, so M8 comes before M31', () => {
    expect(ids(sortProjects([m31, m8, ic], stats, 'name'))).toEqual(['ic', 'm8', 'm31'])
  })

  it('sorts by most integration time', () => {
    expect(ids(sortProjects([ic, m8, m31], stats, 'integration'))).toEqual(['m31', 'm8', 'ic'])
  })

  it('sorts by most recent capture, with never-captured projects last', () => {
    expect(ids(sortProjects([ic, m31, m8], stats, 'lastCapture'))).toEqual(['m8', 'm31', 'ic'])
  })

  it('does not change the list it was given', () => {
    const list = [m31, m8, ic]
    sortProjects(list, stats, 'name')
    expect(ids(list)).toEqual(['m31', 'm8', 'ic'])
  })
})
