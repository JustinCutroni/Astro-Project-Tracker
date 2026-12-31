import { describe, expect, it } from 'vitest'
import {
  addFrames,
  addSession,
  ChangeError,
  createProject,
  loadEvening,
  setEveningOrder,
  updateFrames,
  updateProject,
  updateSession,
} from '../src/changes'
import type { Frame, Project, Session, Status } from '../../src/types/models'
import { memoryStore } from './memoryStore'

const T = '2026-01-01T00:00:00.000Z'

function project(status: Status = 'capturing', extra: Partial<Project> = {}): Project {
  return { id: 'p1', target: 'M31', status, createdAt: T, updatedAt: T, ...extra }
}
function session(id: string, status: Status, extra: Partial<Session> = {}): Session {
  return { id, projectId: 'p1', date: '2026-11-01', status, createdAt: T, updatedAt: T, ...extra }
}
function frame(id: string, sessionId: string, status: Status, extra: Partial<Frame> = {}): Frame {
  return {
    id,
    sessionId,
    projectId: 'p1',
    frameType: 'light',
    count: 10,
    exposureSeconds: 300,
    status,
    createdAt: T,
    updatedAt: T,
    ...extra,
  }
}

const catalog = {
  cameras: [
    { id: 'cam1', description: 'ASI2600MM', dateAdded: T, defaultGain: 100 },
    { id: 'cam-old', description: 'Old cam', dateAdded: T, retiredAt: T },
  ],
  telescopes: [{ id: 'scope1', description: 'RC8', dateAdded: T }],
  mounts: [{ id: 'mount1', description: 'AM5', dateAdded: T }],
  filters: [
    { id: 'ha', description: 'Ha', dateAdded: T },
    { id: 'oiii', description: 'OIII', dateAdded: T },
    { id: 's', description: 'S', dateAdded: T },
    { id: 'gone', description: 'Old L', dateAdded: T, retiredAt: T },
  ],
}

describe('createProject and updateProject', () => {
  it('creates a project in Planning with tidied text', async () => {
    const store = memoryStore()
    const p = await createProject(store, { target: '  M42 ', goalHours: '20+', projectName: '' })
    expect(p).toMatchObject({ target: 'M42', status: 'planning', goalHours: '20+' })
    expect(store.get<Project>('projects', p.id)).not.toHaveProperty('projectName')
  })

  it('rejects a blank target and a non-web AstroBin link', async () => {
    const store = memoryStore()
    await expect(createProject(store, { target: '   ' })).rejects.toThrow(ChangeError)
    await expect(createProject(store, { target: 'M42', astrobinUrl: 'javascript:alert(1)' })).rejects.toThrow(/http/)
    expect(store.writes).toBe(0)
  })

  it("won't set a project ahead of its most-advanced session", async () => {
    const store = memoryStore({ projects: [project('capturing')], sessions: [session('s1', 'capturing'), session('s2', 'processing')] })
    await expect(updateProject(store, 'p1', { status: 'complete' })).rejects.toThrow(/furthest session is Processing/)
    expect(store.get<Project>('projects', 'p1')?.status).toBe('capturing')
  })

  it('lets a project move up to its most-advanced session while others are still planned', async () => {
    const store = memoryStore({ projects: [project('planning')], sessions: [session('s1', 'capturing'), session('s2', 'planning')] })
    expect((await updateProject(store, 'p1', { status: 'capturing' })).status).toBe('capturing')
  })

  it('lets a project go backward, and anywhere when it has no sessions', async () => {
    const store = memoryStore({ projects: [project('processing')], sessions: [session('s1', 'processing')] })
    expect((await updateProject(store, 'p1', { status: 'planning' })).status).toBe('planning')
    const empty = memoryStore({ projects: [project('planning')] })
    expect((await updateProject(empty, 'p1', { status: 'complete' })).status).toBe('complete')
  })

  it('changes only the fields given, clears with an empty string, and folds legacy notes into inspiration', async () => {
    const store = memoryStore({ projects: [project('planning', { goalHours: '10', notes: 'old notes', targetInfo: 'M31,1,2,3' })] })
    const updated = await updateProject(store, 'p1', { goalHours: '', inspiration: 'old notes\n\nnew idea' })
    expect(updated.goalHours).toBeUndefined()
    expect(updated.targetInfo).toBe('M31,1,2,3')
    expect(updated.inspiration).toBe('old notes\n\nnew idea')
    expect(updated.notes).toBeUndefined()
  })

  it('names a missing project', async () => {
    await expect(updateProject(memoryStore(), 'nope', {})).rejects.toThrow(/No project with id "nope"/)
  })
})

describe('addSession', () => {
  it("copies gear from the project's latest session, skipping retired gear", async () => {
    const last = session('s1', 'complete', {
      date: '2026-11-20',
      gear: {
        camera: { id: 'cam-old', description: 'Old cam' },
        telescope: { id: 'scope1', description: 'RC8' },
        filters: [
          { id: 'ha', description: 'Ha' },
          { id: 'gone', description: 'Old L' },
        ],
      },
    })
    const store = memoryStore({ projects: [project('complete')], sessions: [last], ...catalog })
    const s = await addSession(store, 'p1', { date: '2026-12-08' })
    expect(s.gear?.camera).toBeUndefined()
    expect(s.gear?.telescope?.description).toBe('RC8')
    expect(s.gear?.filters?.map((f) => f.id)).toEqual(['ha'])
    expect(s.status).toBe('planning')
  })

  it('uses the gear chosen, as a copy of the catalog entry', async () => {
    const store = memoryStore({ projects: [project('planning')], ...catalog })
    const s = await addSession(store, 'p1', { date: '2026-12-08', cameraId: 'cam1', filterIds: ['oiii', 'ha', 'ha'] })
    expect(s.gear?.camera).toMatchObject({ id: 'cam1', description: 'ASI2600MM', defaultGain: 100 })
    expect(s.gear?.filters?.map((f) => f.id)).toEqual(['oiii', 'ha'])
  })

  it('refuses retired or unknown gear and bad dates', async () => {
    const store = memoryStore({ projects: [project('planning')], ...catalog })
    await expect(addSession(store, 'p1', { date: '2026-12-08', cameraId: 'cam-old' })).rejects.toThrow(/retired/)
    await expect(addSession(store, 'p1', { date: '2026-12-08', filterIds: ['x'] })).rejects.toThrow(/No filter/)
    await expect(addSession(store, 'p1', { date: '2026-02-30' })).rejects.toThrow(/YYYY-MM-DD/)
    await expect(addSession(store, 'p1', { date: '12/08/2026' })).rejects.toThrow(/YYYY-MM-DD/)
    expect(store.writes).toBe(0)
  })

  it("doesn't advance the project when a planned night is added", async () => {
    const store = memoryStore({ projects: [project('capturing')], sessions: [session('s1', 'processing')], ...catalog })
    await addSession(store, 'p1', { date: '2026-12-08' })
    expect(store.get<Project>('projects', 'p1')?.status).toBe('capturing')
  })
})

describe('updateSession', () => {
  it('moving forward lifts batches that are behind and advances the project once every session has', async () => {
    const store = memoryStore({
      projects: [project('capturing')],
      sessions: [session('s1', 'capturing'), session('s2', 'transferring')],
      frames: [frame('f1', 's1', 'capturing'), frame('f2', 's1', 'processing')],
      ...catalog,
    })
    const { framesChanged } = await updateSession(store, 's1', { status: 'transferring' })
    expect(framesChanged).toBe(1)
    expect(store.get<Frame>('frames', 'f1')?.status).toBe('transferring')
    expect(store.get<Frame>('frames', 'f2')?.status).toBe('processing')
    expect(store.get<Project>('projects', 'p1')?.status).toBe('transferring')
  })

  it('moving backward pulls back batches that are further along but never moves the project back', async () => {
    const store = memoryStore({
      projects: [project('processing')],
      sessions: [session('s1', 'processing')],
      frames: [frame('f1', 's1', 'processing'), frame('f2', 's1', 'planning')],
      ...catalog,
    })
    await updateSession(store, 's1', { status: 'capturing' })
    expect(store.get<Frame>('frames', 'f1')?.status).toBe('capturing')
    expect(store.get<Frame>('frames', 'f2')?.status).toBe('planning')
    expect(store.get<Project>('projects', 'p1')?.status).toBe('processing')
  })

  it("locks filters once the session has left Planning", async () => {
    const gear = { filters: [{ id: 'ha', description: 'Ha' }] }
    const store = memoryStore({ projects: [project()], sessions: [session('s1', 'capturing', { gear })], ...catalog })
    await expect(updateSession(store, 's1', { filterIds: ['ha', 'oiii'] })).rejects.toThrow(/locked/)
  })

  it("moves a dropped filter's batches to the filter added in its place", async () => {
    const gear = { filters: [{ id: 's', description: 'S' }, { id: 'oiii', description: 'OIII' }] }
    const store = memoryStore({
      projects: [project('planning')],
      sessions: [session('s1', 'planning', { gear })],
      frames: [frame('f1', 's1', 'planning', { filterId: 's', filterName: 'S' })],
      ...catalog,
    })
    await updateSession(store, 's1', { filterIds: ['ha', 'oiii'] })
    expect(store.get<Frame>('frames', 'f1')).toMatchObject({ filterId: 'ha', filterName: 'Ha' })
  })

  it("refuses to drop a filter that batches use when nothing replaces it", async () => {
    const gear = { filters: [{ id: 's', description: 'S' }, { id: 'oiii', description: 'OIII' }] }
    const store = memoryStore({
      projects: [project('planning')],
      sessions: [session('s1', 'planning', { gear })],
      frames: [frame('f1', 's1', 'planning', { filterId: 's', filterName: 'S' })],
      ...catalog,
    })
    await expect(updateSession(store, 's1', { filterIds: ['oiii'] })).rejects.toThrow(/still use S/)
    expect(store.get<Frame>('frames', 'f1')?.filterId).toBe('s')
  })

  it('keeps the stored gear copy when the catalog entry has changed since', async () => {
    const gear = { camera: { id: 'cam1', description: 'Name when logged' } }
    const store = memoryStore({ projects: [project()], sessions: [session('s1', 'capturing', { gear })], ...catalog })
    const { session: saved } = await updateSession(store, 's1', { notes: 'clear skies' })
    expect(saved.gear?.camera?.description).toBe('Name when logged')
  })
})

describe('addFrames', () => {
  const gear = { camera: { id: 'cam1', description: 'ASI2600MM', defaultGain: 100 }, filters: [{ id: 'ha', description: 'Ha' }] }

  it("starts batches at the session's status with the camera's gain, and adds a flat dark for each flat", async () => {
    const store = memoryStore({ projects: [project('capturing')], sessions: [session('s1', 'capturing', { gear })], ...catalog })
    const written = await addFrames(store, 's1', [
      { frameType: 'light', filterId: 'ha', count: 30, exposureSeconds: 300 },
      { frameType: 'flat', filterId: 'ha', count: 20, exposureSeconds: 0, gain: null },
    ])
    expect(written).toHaveLength(3)
    expect(written[0]).toMatchObject({ status: 'capturing', gain: 100, filterName: 'Ha' })
    expect(written[1].gain).toBeUndefined()
    expect(written[2]).toMatchObject({ frameType: 'flat-dark', filterId: 'ha', count: 20 })
  })

  it("refuses a filter that isn't one of the session's", async () => {
    const store = memoryStore({ projects: [project()], sessions: [session('s1', 'capturing', { gear })], ...catalog })
    await expect(addFrames(store, 's1', [{ frameType: 'light', filterId: 'oiii', count: 1, exposureSeconds: 1 }])).rejects.toThrow(
      /isn't one of this session's filters: Ha/,
    )
  })

  it('advances the session and project once every batch is ahead', async () => {
    const store = memoryStore({
      projects: [project('capturing')],
      sessions: [session('s1', 'capturing', { gear })],
      frames: [frame('f1', 's1', 'transferring')],
      ...catalog,
    })
    await addFrames(store, 's1', [{ frameType: 'dark', count: 20, exposureSeconds: 300, status: 'transferring' }])
    expect(store.get<Session>('sessions', 's1')?.status).toBe('transferring')
    expect(store.get<Project>('projects', 'p1')?.status).toBe('transferring')
  })
})

describe('updateFrames', () => {
  it("updates only the fields given, and a flat's flat darks follow its exposure", async () => {
    const store = memoryStore({
      projects: [project()],
      sessions: [session('s1', 'capturing')],
      frames: [
        frame('flat', 's1', 'capturing', { frameType: 'flat', filterId: 'ha', exposureSeconds: 0, gain: 100 }),
        frame('fd', 's1', 'capturing', { frameType: 'flat-dark', filterId: 'ha', exposureSeconds: 0 }),
      ],
    })
    const written = await updateFrames(store, [{ frameId: 'flat', exposureSeconds: 1.5, gain: null }])
    expect(written.map((f) => f.id).sort()).toEqual(['fd', 'flat'])
    expect(store.get<Frame>('frames', 'flat')).toMatchObject({ exposureSeconds: 1.5, count: 10 })
    expect(store.get<Frame>('frames', 'flat')).not.toHaveProperty('gain')
    expect(store.get<Frame>('frames', 'fd')?.exposureSeconds).toBe(1.5)
  })

  it('refuses batches from different sessions, duplicates and unknown ids', async () => {
    const store = memoryStore({
      projects: [project()],
      sessions: [session('s1', 'capturing'), session('s2', 'capturing')],
      frames: [frame('a', 's1', 'capturing'), frame('b', 's2', 'capturing')],
    })
    await expect(updateFrames(store, [{ frameId: 'a' }, { frameId: 'b' }])).rejects.toThrow(/different sessions/)
    await expect(updateFrames(store, [{ frameId: 'a' }, { frameId: 'a' }])).rejects.toThrow(/only be listed once/)
    await expect(updateFrames(store, [{ frameId: 'zzz' }])).rejects.toThrow(/No frame batch/)
    expect(store.writes).toBe(0)
  })

  it('advances the session when its last batch catches up', async () => {
    const store = memoryStore({
      projects: [project('capturing')],
      sessions: [session('s1', 'capturing')],
      frames: [frame('a', 's1', 'complete'), frame('b', 's1', 'capturing')],
    })
    await updateFrames(store, [{ frameId: 'b', status: 'processing' }])
    expect(store.get<Session>('sessions', 's1')?.status).toBe('processing')
    expect(store.get<Project>('projects', 'p1')?.status).toBe('processing')
  })
})

describe('capture order', () => {
  const orders = (store: ReturnType<typeof memoryStore>, ids: string[]) =>
    ids.map((id) => store.get<Frame>('frames', id)?.captureOrder)

  it('numbers new batches as listed, with flat darks after the flats', async () => {
    const store = memoryStore({ ...catalog, projects: [project()], sessions: [session('s1', 'planning')] })
    await addFrames(store, 's1', [
      { frameType: 'flat', count: 20, exposureSeconds: 0 },
      { frameType: 'flat', count: 25, exposureSeconds: 0 },
      { frameType: 'light', count: 30, exposureSeconds: 300 },
    ])
    const more = await addFrames(store, 's1', [{ frameType: 'bias', count: 50, exposureSeconds: 0 }])
    const all = (await store.all<Frame>('frames')).sort((a, b) => a.captureOrder! - b.captureOrder!)
    expect(all.map((f) => f.frameType)).toEqual(['flat', 'flat', 'flat-dark', 'flat-dark', 'light', 'bias'])
    expect(more[0].captureOrder).toBe(6)
  })

  it('saves the order given, alongside a status change', async () => {
    const store = memoryStore({
      ...catalog,
      projects: [project()],
      sessions: [session('s1', 'planning')],
      frames: [frame('light', 's1', 'planning'), frame('flat', 's1', 'planning', { frameType: 'flat' })],
    })
    await updateSession(store, 's1', { frameOrder: ['flat', 'light'], status: 'capturing' })
    expect(orders(store, ['flat', 'light'])).toEqual([1, 2])
    expect(store.get<Frame>('frames', 'light')?.status).toBe('capturing')
  })

  it('refuses an order that misses, repeats or invents a batch, and saves nothing', async () => {
    const store = memoryStore({
      ...catalog,
      projects: [project()],
      sessions: [session('s1', 'planning')],
      frames: [frame('a', 's1', 'planning'), frame('b', 's1', 'planning')],
    })
    await expect(updateSession(store, 's1', { frameOrder: ['a'] })).rejects.toThrow(/Missing: b/)
    await expect(updateSession(store, 's1', { frameOrder: ['a', 'b', 'a'] })).rejects.toThrow(/once/)
    await expect(updateSession(store, 's1', { frameOrder: ['a', 'b', 'zzz'] })).rejects.toThrow(/zzz/)
    expect(store.writes).toBe(0)
  })
})

describe('evening order across targets', () => {
  // Two targets on one date, already arranged: a1, b1, a2, b2.
  const seed = () =>
    memoryStore({
      ...catalog,
      projects: [project(), project('capturing', { id: 'p2' })],
      sessions: [session('a', 'planning'), session('b', 'planning', { projectId: 'p2' }), session('later', 'planning', { date: '2026-11-02' })],
      frames: [
        frame('a1', 'a', 'planning', { captureOrder: 1 }),
        frame('b1', 'b', 'planning', { captureOrder: 2 }),
        frame('a2', 'a', 'planning', { captureOrder: 3 }),
        frame('b2', 'b', 'planning', { captureOrder: 4 }),
        frame('l1', 'later', 'planning', { captureOrder: 1 }),
      ],
    })
  const order = async (store: ReturnType<typeof memoryStore>, date = '2026-11-01') =>
    (await loadEvening(store, date)).frames.sort((x, y) => x.captureOrder! - y.captureOrder!).map((f) => f.id)

  it('saves one order for every target, and leaves other dates alone', async () => {
    const store = seed()
    await setEveningOrder(store, '2026-11-01', ['b1', 'a1', 'b2', 'a2'])
    expect(await order(store)).toEqual(['b1', 'a1', 'b2', 'a2'])
    expect(store.get<Frame>('frames', 'l1')?.captureOrder).toBe(1)
  })

  it('refuses a partial order, a batch from another date, an empty date or a bad one', async () => {
    const store = seed()
    await expect(setEveningOrder(store, '2026-11-01', ['a1', 'a2'])).rejects.toThrow(/in the evening. Missing: b1/)
    await expect(setEveningOrder(store, '2026-11-01', ['a1', 'a2', 'b1', 'b2', 'l1'])).rejects.toThrow(/l1/)
    await expect(setEveningOrder(store, '2026-12-25', ['a1'])).rejects.toThrow(/No sessions/)
    await expect(setEveningOrder(store, 'tonight', ['a1'])).rejects.toThrow(/YYYY-MM-DD/)
    expect(store.writes).toBe(0)
  })

  it("reorders one session without moving the other target's batches", async () => {
    const store = seed()
    await updateSession(store, 'a', { frameOrder: ['a2', 'a1'] })
    expect(await order(store)).toEqual(['a2', 'b1', 'a1', 'b2'])
  })

  it('puts new batches, and a session moved to that date, after everything already there', async () => {
    const store = seed()
    const [added] = await addFrames(store, 'a', [{ frameType: 'bias', count: 5, exposureSeconds: 0 }])
    await updateSession(store, 'later', { date: '2026-11-01' })
    expect(await order(store)).toEqual(['a1', 'b1', 'a2', 'b2', added.id, 'l1'])
  })
})
