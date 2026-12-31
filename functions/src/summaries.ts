import { frameFilterName } from '../../src/lib/gear'
import { capturePositions, sortByCaptureOrder } from '../../src/lib/captureOrder'
import { hasEveningOrder, sortEvening, type Evening } from '../../src/lib/evening'
import { projectName, projectStats } from '../../src/lib/projectGroups'
import { projectInspiration } from '../../src/lib/projectInspiration'
import type { Camera, FilterDef, Frame, Location, Mount, Project, Session, Telescope } from '../../src/types/models'

// What Claude is shown when it looks something up: plain objects, with
// integration time worked out by the app's own rules (Light frames only,
// batches still in Planning not counted yet).

const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100

// Garbage numbers in a stored record shouldn't turn every total into NaN.
const safe = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0)
function safeFrames(frames: Frame[]): Frame[] {
  return frames.map((f) => ({ ...f, count: safe(f.count), exposureSeconds: safe(f.exposureSeconds) }))
}

export function projectListItem(project: Project, sessions: Session[], frames: Frame[], todayDate: string) {
  const stats = projectStats(project.id, sessions, safeFrames(frames), todayDate)
  return {
    id: project.id,
    name: projectName(project),
    target: project.target,
    status: project.status,
    goalHours: project.goalHours,
    capturedHours: hours(stats.capturedMinutes),
    plannedHours: hours(stats.plannedMinutes),
    nightsCaptured: stats.nightsCaptured,
    lastCaptureDate: stats.lastCaptureDate,
    sessionCount: sessions.filter((s) => s.projectId === project.id).length,
    updatedAt: project.updatedAt,
  }
}

// Captured light time per filter, by the name each batch was logged with.
function capturedHoursByFilter(frames: Frame[], filters: FilterDef[]): Record<string, number> {
  const minutes: Record<string, number> = {}
  for (const f of safeFrames(frames)) {
    if (f.frameType !== 'light' || f.status === 'planning') continue
    const name = frameFilterName(f, filters) ?? 'No filter'
    minutes[name] = (minutes[name] ?? 0) + (f.count * f.exposureSeconds) / 60
  }
  return Object.fromEntries(Object.entries(minutes).map(([name, m]) => [name, hours(m)]))
}

function frameDetail(frame: Frame, filters: FilterDef[], captureOrder: number | undefined) {
  return {
    id: frame.id,
    captureOrder,
    frameType: frame.frameType,
    filterId: frame.filterId,
    filter: frameFilterName(frame, filters),
    count: frame.count,
    exposureSeconds: frame.exposureSeconds,
    gain: frame.gain,
    offset: frame.offset,
    tempF: frame.tempF,
    binning: frame.binning,
    status: frame.status,
    filePathPattern: frame.filePathPattern,
    notes: frame.notes,
  }
}

function sessionDetail(session: Session, frames: Frame[], filters: FilterDef[]) {
  const own = frames.filter((f) => f.sessionId === session.id)
  const positions = capturePositions(own, filters)
  return {
    id: session.id,
    date: session.date,
    location: session.location,
    status: session.status,
    filePath: session.filePath,
    notes: session.notes,
    gear: {
      camera: session.gear?.camera?.description,
      telescope: session.gear?.telescope?.description,
      mount: session.gear?.mount?.description,
      filters: session.gear?.filters?.map((f) => ({ id: f.id, name: f.description })),
    },
    capturedHoursByFilter: capturedHoursByFilter(own, filters),
    frameBatches: sortByCaptureOrder(own, filters).map((f) => frameDetail(f, filters, positions.get(f.id))),
  }
}

export function projectDetail(
  project: Project,
  sessions: Session[],
  frames: Frame[],
  filters: FilterDef[],
  todayDate: string,
) {
  const own = sessions
    .filter((s) => s.projectId === project.id)
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
  const ownFrames = frames.filter((f) => f.projectId === project.id)
  return {
    ...projectListItem(project, own, ownFrames, todayDate),
    targetInfo: project.targetInfo,
    inspiration: projectInspiration(project) || undefined,
    astrobinUrl: project.astrobinUrl,
    capturedHoursByFilter: capturedHoursByFilter(ownFrames, filters),
    sessions: own.map((s) => sessionDetail(s, ownFrames, filters)),
  }
}

// One evening across every target, as a single running list.
export function eveningDetail(date: string, evening: Evening, projects: Project[], filters: FilterDef[]) {
  return {
    date,
    orderSaved: hasEveningOrder(evening),
    sessions: evening.sessions.map((s) => {
      const project = projects.find((p) => p.id === s.projectId)
      return {
        id: s.id,
        projectId: s.projectId,
        project: project ? projectName(project) : undefined,
        location: s.location,
        status: s.status,
        notes: s.notes,
      }
    }),
    frameBatches: sortEvening(evening, filters).map((f, i) => ({
      sessionId: f.sessionId,
      ...frameDetail(f, filters, Number.isFinite(f.captureOrder) ? i + 1 : undefined),
    })),
  }
}

export interface Catalog {
  cameras: Camera[]
  telescopes: Telescope[]
  mounts: Mount[]
  filters: FilterDef[]
  locations: Location[]
}

export function gearList(catalog: Catalog, includeRetired: boolean) {
  const keep = <T extends { retiredAt?: string }>(items: T[]) => items.filter((i) => includeRetired || !i.retiredAt)
  const retired = (i: { retiredAt?: string }) => (i.retiredAt ? { retired: true } : {})
  return {
    cameras: keep(catalog.cameras).map((c) => ({
      id: c.id,
      name: c.description,
      sensorType: c.sensorType,
      defaultGain: c.defaultGain,
      ...retired(c),
    })),
    telescopes: keep(catalog.telescopes).map((t) => ({ id: t.id, name: t.description, focalLength: t.focalLength, ...retired(t) })),
    mounts: keep(catalog.mounts).map((m) => ({ id: m.id, name: m.description, ...retired(m) })),
    filters: keep(catalog.filters).map((f) => ({ id: f.id, name: f.description, position: f.position, ...retired(f) })),
    locations: catalog.locations.map((l) => l.description),
  }
}
