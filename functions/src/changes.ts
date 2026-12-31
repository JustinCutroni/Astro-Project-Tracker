import {
  buildSessionGear,
  defaultGearIds,
  effectiveReplacements,
  filtersEditable,
  idsFromGear,
  remapFilterId,
  selectable,
  sessionFilterOptions,
  type GearCatalog,
  type GearIds,
} from '../../src/lib/gear'
import { placeAfterEvening, placeAtEnd, renumber, renumberSession } from '../../src/lib/captureOrder'
import { eveningOf, framesOfOthers, type Evening } from '../../src/lib/evening'
import { flatDarkFor, flatDarksToResync } from '../../src/lib/flatDarks'
import { newId, nowIso } from '../../src/lib/ids'
import { webUrl } from '../../src/lib/links'
import { cascadeStatus, maxProjectStatus, rolledUpStatus, statusRank } from '../../src/lib/statusRules'
import { STATUS_LABEL } from '../../src/lib/status'
import type { FilterDef, Frame, FrameType, Project, Session, Status } from '../../src/types/models'
import type { CollectionName, Store } from './store'

// Every change Claude can make, applying the same rules as the app's forms:
// status cascades and roll-ups (lib/statusRules), gear copied onto sessions
// (lib/gear), flat darks for new flats (lib/flatDarks). Each call reads what
// it needs, works out every document that changes, and writes them in one
// atomic batch. Nothing here deletes anything.

// A problem with the request, worded for Claude to pass on.
export class ChangeError extends Error {}

type Write = { name: CollectionName; doc: { id: string } }

// Optional text fields: undefined leaves the field alone, '' clears it.
function text(value: string | undefined, current: string | undefined): string | undefined {
  if (value === undefined) return current
  return value.trim() || undefined
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value)
}

export function requireDate(value: string): string {
  if (!isIsoDate(value)) throw new ChangeError(`"${value}" isn't a date. Use YYYY-MM-DD, like 2026-12-08.`)
  return value
}

async function requireProject(store: Store, id: string): Promise<Project> {
  const project = await store.one<Project>('projects', id)
  if (!project) throw new ChangeError(`No project with id "${id}". Use list_projects to find it.`)
  return project
}

async function requireSession(store: Store, id: string): Promise<Session> {
  const session = await store.one<Session>('sessions', id)
  if (!session) throw new ChangeError(`No session with id "${id}". Use get_project to find it.`)
  return session
}

async function loadGear(store: Store): Promise<GearCatalog> {
  const [cameras, telescopes, mounts, filters] = await Promise.all([
    store.all<GearCatalog['cameras'][number]>('cameras'),
    store.all<GearCatalog['telescopes'][number]>('telescopes'),
    store.all<GearCatalog['mounts'][number]>('mounts'),
    store.all<FilterDef>('filters'),
  ])
  return { cameras, telescopes, mounts, filters }
}

// --- Projects ---

export interface ProjectFields {
  target?: string
  projectName?: string
  goalHours?: string
  targetInfo?: string
  inspiration?: string
  astrobinUrl?: string
}

function cleanAstrobinUrl(value: string | undefined, current: string | undefined): string | undefined {
  if (value === undefined) return current
  if (!value.trim()) return undefined
  const url = webUrl(value)
  if (!url) throw new ChangeError('The AstroBin link must be a full http(s):// address.')
  return url
}

export async function createProject(store: Store, fields: ProjectFields & { target: string }): Promise<Project> {
  const target = fields.target.trim()
  if (!target) throw new ChangeError('A project needs a target.')
  const now = nowIso()
  const project: Project = {
    id: newId(),
    target,
    projectName: text(fields.projectName, undefined),
    status: 'planning',
    goalHours: text(fields.goalHours, undefined),
    targetInfo: text(fields.targetInfo, undefined),
    inspiration: text(fields.inspiration, undefined),
    astrobinUrl: cleanAstrobinUrl(fields.astrobinUrl, undefined),
    createdAt: now,
    updatedAt: now,
  }
  await store.put([{ name: 'projects', doc: project }])
  return project
}

export async function updateProject(
  store: Store,
  projectId: string,
  fields: ProjectFields & { status?: Status },
): Promise<Project> {
  const project = await requireProject(store, projectId)
  if (fields.target !== undefined && !fields.target.trim()) throw new ChangeError("A project's target can't be blank.")

  if (fields.status !== undefined && fields.status !== project.status) {
    // A project can't go ahead of its most-advanced session (see
    // maxProjectStatus). Going backward is always allowed.
    const sessions = await store.where<Session>('sessions', 'projectId', projectId)
    const max = maxProjectStatus(sessions)
    if (statusRank(fields.status) > statusRank(max)) {
      throw new ChangeError(
        `Can't set this project to ${STATUS_LABEL[fields.status]}: its furthest session is ${STATUS_LABEL[max]}. Move a session forward first.`,
      )
    }
  }

  const updated: Project = {
    ...project,
    target: fields.target?.trim() || project.target,
    projectName: text(fields.projectName, project.projectName),
    status: fields.status ?? project.status,
    goalHours: text(fields.goalHours, project.goalHours),
    targetInfo: text(fields.targetInfo, project.targetInfo),
    astrobinUrl: cleanAstrobinUrl(fields.astrobinUrl, project.astrobinUrl),
    updatedAt: nowIso(),
  }
  if (fields.inspiration !== undefined) {
    // As in the app: the legacy notes were shown as part of the inspiration,
    // so new inspiration text replaces both.
    updated.inspiration = text(fields.inspiration, undefined)
    updated.notes = undefined
  }
  await store.put([{ name: 'projects', doc: updated }])
  return updated
}

// --- Sessions ---

export interface GearChoice {
  cameraId?: string
  telescopeId?: string
  mountId?: string
  filterIds?: string[]
}

// The session's gear ids: the starting point with any choices laid over it
// ('' clears a slot). Every chosen id must be in the catalog, and in service
// unless this session already uses it.
function chooseGear(start: GearIds, choice: GearChoice, catalog: GearCatalog): GearIds {
  const ids: GearIds = {
    cameraId: choice.cameraId ?? start.cameraId,
    telescopeId: choice.telescopeId ?? start.telescopeId,
    mountId: choice.mountId ?? start.mountId,
    filterIds: choice.filterIds ? [...new Set(choice.filterIds)] : start.filterIds,
  }
  const check = (label: string, items: { id: string; retiredAt?: string }[], id: string, kept: string[]) => {
    if (!id) return
    if (!items.some((i) => i.id === id)) throw new ChangeError(`No ${label} with id "${id}". Use list_gear to see your gear.`)
    if (!selectable(items, kept).some((i) => i.id === id)) throw new ChangeError(`That ${label} ("${id}") is retired.`)
  }
  check('camera', catalog.cameras, ids.cameraId, [start.cameraId])
  check('telescope', catalog.telescopes, ids.telescopeId, [start.telescopeId])
  check('mount', catalog.mounts, ids.mountId, [start.mountId])
  for (const id of ids.filterIds) check('filter', catalog.filters, id, start.filterIds)
  return ids
}

// The project's status after its sessions changed (it only ever advances),
// as a write if it moved.
function projectRollUp(project: Project, sessions: Session[]): Write[] {
  const next = rolledUpStatus(project.status, sessions)
  if (!next) return []
  const advanced: Project = { ...project, status: next, updatedAt: nowIso() }
  return [{ name: 'projects', doc: advanced }]
}

function overlay<T extends { id: string }>(items: T[], changed: T[]): T[] {
  const ids = new Set(changed.map((c) => c.id))
  return [...items.filter((i) => !ids.has(i.id)), ...changed]
}

export interface SessionFields extends GearChoice {
  date?: string
  location?: string
  filePath?: string
  notes?: string
  status?: Status
}

export async function addSession(
  store: Store,
  projectId: string,
  fields: SessionFields & { date: string },
): Promise<Session> {
  const project = await requireProject(store, projectId)
  const [sessions, catalog] = await Promise.all([store.where<Session>('sessions', 'projectId', projectId), loadGear(store)])

  // Like the app: start from the gear of the project's latest session,
  // skipping anything retired since.
  const latest = [...sessions].sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`))[0]
  const start = defaultGearIds(catalog, latest ? idsFromGear(latest.gear) : undefined)
  const ids = chooseGear(start, fields, catalog)

  const now = nowIso()
  const session: Session = {
    id: newId(),
    projectId,
    date: requireDate(fields.date),
    location: text(fields.location, undefined),
    status: fields.status ?? 'planning',
    filePath: text(fields.filePath, undefined),
    notes: text(fields.notes, undefined),
    gear: buildSessionGear(ids, catalog),
    createdAt: now,
    updatedAt: now,
  }
  await store.put([{ name: 'sessions', doc: session }, ...projectRollUp(project, [...sessions, session])])
  return session
}

export async function loadEvening(store: Store, date: string): Promise<Evening> {
  const sessions = await store.where<Session>('sessions', 'date', date)
  const frames = await Promise.all(sessions.map((s) => store.where<Frame>('frames', 'sessionId', s.id)))
  return eveningOf(date, sessions, frames.flat())
}

// The batches in the order given, which must name each one once: a partial
// list would leave the rest with no clear place.
function inGivenOrder(frames: Frame[], frameOrder: string[], scope: 'session' | 'evening'): Frame[] {
  const byId = new Map(frames.map((f) => [f.id, f]))
  const unknown = frameOrder.filter((id) => !byId.has(id))
  if (unknown.length > 0) throw new ChangeError(`Not frame batches in this ${scope}: ${unknown.join(', ')}. Use ${scope === 'session' ? 'get_project' : 'get_evening'} to find them.`)
  if (new Set(frameOrder).size !== frameOrder.length) throw new ChangeError('Each frame batch can only be listed once in frameOrder.')
  const missing = frames.filter((f) => !frameOrder.includes(f.id))
  if (missing.length > 0) {
    const names = missing.map((f) => `${f.id} (${f.frameType}${f.filterName ? `, ${f.filterName}` : ''})`)
    throw new ChangeError(`frameOrder must list every batch in the ${scope}. Missing: ${names.join('; ')}.`)
  }
  return frameOrder.map((id) => byId.get(id)!)
}

export interface SessionUpdate {
  session: Session
  framesChanged: number
}

export async function updateSession(
  store: Store,
  sessionId: string,
  fields: SessionFields & { frameOrder?: string[] },
): Promise<SessionUpdate> {
  const existing = await requireSession(store, sessionId)
  const [project, frames, catalog] = await Promise.all([
    requireProject(store, existing.projectId),
    store.where<Frame>('frames', 'sessionId', sessionId),
    loadGear(store),
  ])
  const status = fields.status ?? existing.status
  const start = idsFromGear(existing.gear)
  const ids = chooseGear(start, fields, catalog)

  const filtersChanged =
    ids.filterIds.length !== start.filterIds.length || ids.filterIds.some((id) => !start.filterIds.includes(id))
  if (filtersChanged && !filtersEditable(status)) {
    throw new ChangeError(
      "A session's filters are locked once it leaves Planning. Set its status to planning in the same call to change them.",
    )
  }

  const session: Session = {
    ...existing,
    date: fields.date === undefined ? existing.date : requireDate(fields.date),
    location: text(fields.location, existing.location),
    filePath: text(fields.filePath, existing.filePath),
    notes: text(fields.notes, existing.notes),
    status,
    gear: buildSessionGear(ids, catalog, existing.gear),
    updatedAt: nowIso(),
  }

  // Batches on a filter that was dropped follow it to the filter added in
  // its place (S dropped, H added: S -> H), as in the app.
  const changed = new Map<string, Frame>()
  if (filtersChanged) {
    const used = frames.map((f) => f.filterId)
    const replacements = effectiveReplacements(start.filterIds, ids.filterIds, used, {})
    const stranded = new Set<string>()
    for (const f of frames) {
      if (!f.filterId || ids.filterIds.includes(f.filterId)) continue
      const filterId = remapFilterId(f.filterId, ids.filterIds, replacements)
      if (!filterId) {
        stranded.add(f.filterName ?? f.filterId)
        continue
      }
      const filterName = session.gear?.filters?.find((x) => x.id === filterId)?.description
      changed.set(f.id, { ...f, filterId, filterName, updatedAt: nowIso() })
    }
    if (stranded.size > 0) {
      throw new ChangeError(
        `Frame batches still use ${[...stranded].join(', ')}. Add a filter to replace each one in the same call (they're paired in order), or move those batches first.`,
      )
    }
  }
  const current = frames.map((f) => changed.get(f.id) ?? f)
  for (const f of cascadeStatus(current, existing.status, status)) changed.set(f.id, f)
  const latest = () => frames.map((f) => changed.get(f.id) ?? f)
  if (fields.frameOrder || session.date !== existing.date) {
    const others = framesOfOthers(await loadEvening(store, session.date), sessionId)
    // On a new date, its batches go after any other target's that evening.
    if (session.date !== existing.date) {
      for (const f of placeAfterEvening(latest(), others, nowIso())) changed.set(f.id, f)
    }
    if (fields.frameOrder) {
      const ordered = inGivenOrder(latest(), fields.frameOrder, 'session')
      for (const f of renumberSession(ordered, others, nowIso())) changed.set(f.id, f)
    }
  }

  const sessions = await store.where<Session>('sessions', 'projectId', project.id)
  await store.put([
    { name: 'sessions', doc: session },
    ...[...changed.values()].map((doc) => ({ name: 'frames' as const, doc })),
    ...projectRollUp(project, overlay(sessions, [session])),
  ])
  return { session, framesChanged: changed.size }
}

// Saves the order a whole evening is shot in, across every target.
export async function setEveningOrder(store: Store, date: string, frameOrder: string[]): Promise<{ framesChanged: number }> {
  const evening = await loadEvening(store, requireDate(date))
  if (evening.sessions.length === 0) throw new ChangeError(`No sessions on ${date}. Use get_project to check the dates.`)
  const changed = renumber(inGivenOrder(evening.frames, frameOrder, 'evening'), nowIso())
  await store.put(changed.map((doc) => ({ name: 'frames' as const, doc })))
  return { framesChanged: changed.length }
}

// --- Frame batches ---

export interface FrameFields {
  frameType?: FrameType
  filterId?: string
  count?: number
  exposureSeconds?: number
  gain?: number | null
  offset?: string
  tempF?: number | null
  binning?: string
  status?: Status
  filePathPattern?: string
  notes?: string
}

// The filter a batch may use: one of its session's filters (or the one it
// already has), with the name it carries from then on.
function chooseFilter(session: Session, filterId: string | undefined, keep?: Frame) {
  if (!filterId) return { filterId: undefined, filterName: undefined }
  if (keep?.filterId === filterId) return { filterId, filterName: keep.filterName }
  const option = sessionFilterOptions(session).find((f) => f.id === filterId)
  if (!option) {
    const names = session.gear?.filters?.map((f) => `${f.description} (${f.id})`).join(', ') || 'none'
    throw new ChangeError(`Filter "${filterId}" isn't one of this session's filters: ${names}. Add it to the session first.`)
  }
  return { filterId, filterName: option.description }
}

// Writes for the session (and through it the project) advancing now that its
// batches are as given.
async function sessionRollUp(store: Store, session: Session, frames: Frame[]): Promise<Write[]> {
  const next = rolledUpStatus(session.status, frames)
  if (!next) return []
  const advanced: Session = { ...session, status: next, updatedAt: nowIso() }
  const project = await store.one<Project>('projects', session.projectId)
  const sessions = await store.where<Session>('sessions', 'projectId', session.projectId)
  return [{ name: 'sessions', doc: advanced }, ...(project ? projectRollUp(project, overlay(sessions, [advanced])) : [])]
}

export async function addFrames(
  store: Store,
  sessionId: string,
  batches: (FrameFields & { frameType: FrameType; count: number; exposureSeconds: number })[],
): Promise<Frame[]> {
  const session = await requireSession(store, sessionId)
  const existing = await store.where<Frame>('frames', 'sessionId', sessionId)
  const others = framesOfOthers(await loadEvening(store, session.date), sessionId)
  const now = nowIso()

  const created: Frame[] = batches.map((b) => ({
    id: newId(),
    sessionId,
    projectId: session.projectId,
    frameType: b.frameType,
    ...chooseFilter(session, b.filterId),
    count: b.count,
    exposureSeconds: b.exposureSeconds,
    // Like the form: gain starts from the session camera's published gain.
    gain: b.gain === undefined ? session.gear?.camera?.defaultGain : (b.gain ?? undefined),
    offset: text(b.offset, undefined),
    tempF: b.tempF ?? undefined,
    binning: text(b.binning, undefined),
    // A new batch starts at its session's status.
    status: b.status ?? session.status,
    filePathPattern: text(b.filePathPattern, undefined),
    notes: text(b.notes, undefined),
    createdAt: now,
    updatedAt: now,
  }))
  // Every new flat gets a matching flat dark, shot right after it, as in the app.
  const withFlatDarks = created.flatMap((f) => (f.frameType === 'flat' ? [f, flatDarkFor(f)] : [f]))
  const written = placeAtEnd(existing, withFlatDarks, others)

  await store.put([
    ...written.map((doc) => ({ name: 'frames' as const, doc })),
    ...(await sessionRollUp(store, session, [...existing, ...written])),
  ])
  return written
}

export async function updateFrames(
  store: Store,
  updates: (FrameFields & { frameId: string })[],
): Promise<Frame[]> {
  const ids = updates.map((u) => u.frameId)
  if (new Set(ids).size !== ids.length) throw new ChangeError('Each frame batch can only be listed once per call.')

  const befores: Frame[] = []
  for (const id of ids) {
    const before = await store.one<Frame>('frames', id)
    if (!before) throw new ChangeError(`No frame batch with id "${id}". Use get_project to find it.`)
    befores.push(before)
  }
  // One session per call keeps the session and project roll-ups simple and
  // correct.
  const sessionIds = new Set(befores.map((f) => f.sessionId))
  if (sessionIds.size > 1) throw new ChangeError('These batches are in different sessions. Update one session per call.')

  const session = await requireSession(store, befores[0].sessionId)
  let frames = await store.where<Frame>('frames', 'sessionId', session.id)
  const changedIds = new Set<string>()
  updates.forEach((u, i) => {
    const before = frames.find((f) => f.id === u.frameId) ?? befores[i]
    const after: Frame = {
      ...before,
      frameType: u.frameType ?? before.frameType,
      ...(u.filterId === undefined
        ? { filterId: before.filterId, filterName: before.filterName }
        : chooseFilter(session, u.filterId || undefined, before)),
      count: u.count ?? before.count,
      exposureSeconds: u.exposureSeconds ?? before.exposureSeconds,
      gain: u.gain === undefined ? before.gain : (u.gain ?? undefined),
      offset: text(u.offset, before.offset),
      tempF: u.tempF === undefined ? before.tempF : (u.tempF ?? undefined),
      binning: text(u.binning, before.binning),
      status: u.status ?? before.status,
      filePathPattern: text(u.filePathPattern, before.filePathPattern),
      notes: text(u.notes, before.notes),
      updatedAt: nowIso(),
    }
    // Flat darks follow their flat's exposure.
    const resynced = flatDarksToResync(before, after, frames)
    frames = overlay(frames, [after, ...resynced])
    for (const f of [after, ...resynced]) changedIds.add(f.id)
  })

  const written = frames.filter((f) => changedIds.has(f.id))
  await store.put([
    ...written.map((doc) => ({ name: 'frames' as const, doc })),
    ...(await sessionRollUp(store, session, frames)),
  ])
  return written
}
