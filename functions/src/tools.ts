import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { FRAME_TYPES, STATUSES, type FilterDef, type Frame, type Project, type Session } from '../../src/types/models'
import type { Catalog } from './summaries'
import { eveningDetail, gearList, projectDetail, projectListItem } from './summaries'
import { addFrames, addSession, ChangeError, createProject, loadEvening, requireDate, setEveningOrder, updateFrames, updateProject, updateSession } from './changes'
import type { Store } from './store'

// The tools Claude sees. Each one checks the shape of its input here (zod),
// then hands off to summaries.ts (reads) or changes.ts (writes). There are no
// delete tools on purpose: deleting stays in the app.

const status = z.enum(STATUSES as [string, ...string[]]).transform((s) => s as Project['status'])
const frameType = z.enum(FRAME_TYPES as [string, ...string[]]).transform((t) => t as Frame['frameType'])
const id = z.string().min(1).max(200)
const shortText = z.string().max(500)
const longText = z.string().max(50_000)
const date = z.string().describe('Night of the session, as YYYY-MM-DD.')
const clearable = ' Pass an empty string to clear it.'

const gearFields = {
  cameraId: id.or(z.literal('')).optional().describe('Camera id from list_gear.' + clearable),
  telescopeId: id.or(z.literal('')).optional().describe('Telescope id from list_gear.' + clearable),
  mountId: id.or(z.literal('')).optional().describe('Mount id from list_gear.' + clearable),
  filterIds: z.array(id).max(30).optional().describe("Filter ids from list_gear: the session's whole filter set."),
}

const frameFields = {
  filterId: id.or(z.literal('')).optional().describe("One of the session's filter ids. Leave out for darks and bias."),
  gain: z.number().finite().min(-1_000_000).max(1_000_000).nullable().optional(),
  offset: shortText.optional(),
  tempF: z.number().finite().min(-500).max(500).nullable().optional().describe('Sensor temperature in °F.'),
  binning: shortText.optional().describe('e.g. "1x1"'),
  status: status.optional(),
  filePathPattern: shortText.optional(),
  notes: longText.optional(),
}
const count = z.number().int().min(0).max(1_000_000)
const exposureSeconds = z.number().finite().min(0).max(100_000)

function json(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] }
}

// Problems with the request go back to Claude as a tool error it can read
// and fix; anything else is a real failure.
async function run(work: () => Promise<unknown>) {
  try {
    return json(await work())
  } catch (err) {
    if (err instanceof ChangeError) return { ...json({ error: err.message }), isError: true }
    throw err
  }
}

export function trackerServer(store: Store, today: () => string): McpServer {
  const server = new McpServer(
    { name: 'astro-project-tracker', version: '1.0.0' },
    {
      instructions:
        "Astro Project Tracker holds the user's astrophotography projects. A project has sessions (one per night) and each session has frame batches (Light, Dark, Flat, Flat Dark, Bias). Status runs planning -> capturing -> transferring -> processing -> complete. Integration time counts captured Light frames only. The order a night's batches are shot in is saved with update_session's frameOrder: whenever you plan or change a night's sequence, save it there, not only in the notes. When several targets share a date, use get_evening and set_evening_order instead: one running order across all of them, which can go back and forth between targets. A filter shot in two separate stretches of the night is two batches. Look up ids with list_projects, get_project and list_gear before changing anything, and confirm with the user before large changes.",
    },
  )

  async function catalog(): Promise<Catalog> {
    const [cameras, telescopes, mounts, filters, locations] = await Promise.all([
      store.all<Catalog['cameras'][number]>('cameras'),
      store.all<Catalog['telescopes'][number]>('telescopes'),
      store.all<Catalog['mounts'][number]>('mounts'),
      store.all<FilterDef>('filters'),
      store.all<Catalog['locations'][number]>('locations'),
    ])
    return { cameras, telescopes, mounts, filters, locations }
  }

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'Lists projects with status, goal, captured and planned integration hours (Light frames only), nights captured and last capture date. Most recently updated first.',
      inputSchema: { status: status.optional().describe('Only projects with this status.') },
      annotations: { readOnlyHint: true },
    },
    ({ status: only }) =>
      run(async () => {
        const [projects, sessions, frames] = await Promise.all([
          store.all<Project>('projects'),
          store.all<Session>('sessions'),
          store.all<Frame>('frames'),
        ])
        return projects
          .filter((p) => !only || p.status === only)
          .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
          .map((p) => projectListItem(p, sessions, frames, today()))
      }),
  )

  server.registerTool(
    'get_project',
    {
      title: 'Get a project',
      description:
        'One project in full: its details, integration totals by filter, and every session (oldest first) with its gear and frame batches, listed in capture order. A batch without a captureOrder number has no saved place yet.',
      inputSchema: { projectId: id },
      annotations: { readOnlyHint: true },
    },
    ({ projectId }) =>
      run(async () => {
        const project = await store.one<Project>('projects', projectId)
        if (!project) throw new ChangeError(`No project with id "${projectId}". Use list_projects to find it.`)
        const [sessions, frames, filters] = await Promise.all([
          store.where<Session>('sessions', 'projectId', projectId),
          store.where<Frame>('frames', 'projectId', projectId),
          store.all<FilterDef>('filters'),
        ])
        return projectDetail(project, sessions, frames, filters, today())
      }),
  )

  server.registerTool(
    'list_gear',
    {
      title: 'List gear and locations',
      description: 'Cameras, telescopes, mounts and filters (with the ids sessions use) and saved imaging locations.',
      inputSchema: { includeRetired: z.boolean().optional().describe('Also list retired gear.') },
      annotations: { readOnlyHint: true },
    },
    ({ includeRetired }) => run(async () => gearList(await catalog(), includeRetired ?? false)),
  )

  server.registerTool(
    'create_project',
    {
      title: 'Create a project',
      description: 'Creates a project in Planning. Add its nights with add_session.',
      inputSchema: {
        target: shortText.describe('e.g. "M31 - Andromeda Galaxy"'),
        projectName: shortText.optional().describe('Friendly name; the target is used when blank.'),
        goalHours: shortText.optional().describe('Free text, e.g. "20" or "20+".'),
        targetInfo: longText.optional().describe('Framing pasted from the ASIAIR target export (Name,RA,DEC,Angle), kept as is.'),
        inspiration: longText.optional().describe('Text about images that inspired the project, e.g. from AstroBin.'),
        astrobinUrl: shortText.optional().describe('Full http(s) link to the finished image.'),
      },
    },
    (input) => run(() => createProject(store, input)),
  )

  server.registerTool(
    'update_project',
    {
      title: 'Update a project',
      description:
        "Changes a project's details or status. Only the fields given change. A project can't be set ahead of its least-advanced session; it advances by itself once every session has. Inspiration replaces the whole text, so include anything to keep.",
      inputSchema: {
        projectId: id,
        target: shortText.optional(),
        projectName: shortText.optional().describe(clearable.trim()),
        goalHours: shortText.optional().describe(clearable.trim()),
        targetInfo: longText.optional().describe(clearable.trim()),
        inspiration: longText.optional().describe(clearable.trim()),
        astrobinUrl: shortText.optional().describe('Full http(s) link.' + clearable),
        status: status.optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ projectId, ...fields }) => run(() => updateProject(store, projectId, fields)),
  )

  server.registerTool(
    'get_evening',
    {
      title: 'Get an evening',
      description:
        "Everything shot or planned on one date, across all targets: its sessions, and every frame batch in one running order. If orderSaved is false the order between targets isn't real yet: they're listed one after another.",
      inputSchema: { date },
      annotations: { readOnlyHint: true },
    },
    ({ date }) =>
      run(async () => {
        const [evening, projects, filters] = await Promise.all([
          loadEvening(store, requireDate(date)),
          store.all<Project>('projects'),
          store.all<FilterDef>('filters'),
        ])
        return eveningDetail(date, evening, projects, filters)
      }),
  )

  server.registerTool(
    'set_evening_order',
    {
      title: 'Set the order of an evening',
      description:
        "Saves the order a whole evening is shot in, across every target on that date. Each session's own order follows from it.",
      inputSchema: {
        date,
        frameOrder: z
          .array(id)
          .min(1)
          .max(500)
          .describe("Ids of every frame batch that evening, from every session, in the order they are shot. Targets can be mixed, e.g. lights for two targets and then flats for both."),
      },
      annotations: { idempotentHint: true },
    },
    ({ date, frameOrder }) => run(() => setEveningOrder(store, date, frameOrder)),
  )

  server.registerTool(
    'add_session',
    {
      title: 'Add a session',
      description:
        "Adds a night to a project. Gear not given is copied from the project's latest session (skipping retired gear); pass gear ids from list_gear to choose. The session keeps its own copy of the gear. Starts in Planning unless a status is given.",
      inputSchema: {
        projectId: id,
        date,
        location: shortText.optional(),
        filePath: shortText.optional().describe("Where the night's raw files live."),
        notes: longText.optional(),
        status: status.optional(),
        ...gearFields,
      },
    },
    ({ projectId, ...fields }) => run(() => addSession(store, projectId, fields)),
  )

  server.registerTool(
    'update_session',
    {
      title: 'Update a session',
      description:
        "Changes a session. Only the fields given change. A status change moves its frame batches too (forward lifts batches that are behind, backward pulls back ones further along), and the project advances by itself once every session has. Filters can only change while the session is Planning; a dropped filter's batches move to the filter added in its place, paired in order.",
      inputSchema: {
        sessionId: id,
        date: date.optional(),
        location: shortText.optional().describe(clearable.trim()),
        filePath: shortText.optional().describe(clearable.trim()),
        notes: longText.optional().describe(clearable.trim()),
        status: status.optional(),
        frameOrder: z
          .array(id)
          .max(500)
          .optional()
          .describe('Ids of every frame batch in the session, in the order they are shot. Any type can go anywhere, e.g. flats before lights. On an evening with other targets, the batches trade places among themselves.'),
        ...gearFields,
      },
      annotations: { idempotentHint: true },
    },
    ({ sessionId, ...fields }) => run(() => updateSession(store, sessionId, fields)),
  )

  server.registerTool(
    'add_frames',
    {
      title: 'Add frame batches',
      description:
        "Adds frame batches to a session: one per type, filter and settings. A batch starts at its session's status and its gain defaults to the session camera's. Every new Flat batch automatically gets a matching Flat Dark, so don't add those separately. List batches in the order they are shot: they go after the session's existing batches, and flats listed in a row are all shot before their flat darks. If the existing batches have no saved order, the new ones get none either. Use update_session's frameOrder to arrange them. The session (and project) advance by themselves once all their batches have.",
      inputSchema: {
        sessionId: id,
        batches: z
          .array(z.object({ frameType, count, exposureSeconds, ...frameFields }))
          .min(1)
          .max(50),
      },
    },
    ({ sessionId, batches }) => run(() => addFrames(store, sessionId, batches)),
  )

  server.registerTool(
    'update_frames',
    {
      title: 'Update frame batches',
      description:
        "Changes frame batches in one session. Only the fields given change; pass null to clear gain or temperature. Changing a flat's exposure updates its flat darks. The session (and project) advance by themselves once all their batches have.",
      inputSchema: {
        updates: z
          .array(
            z.object({
              frameId: id,
              frameType: frameType.optional(),
              count: count.optional(),
              exposureSeconds: exposureSeconds.optional(),
              ...frameFields,
            }),
          )
          .min(1)
          .max(50),
      },
      annotations: { idempotentHint: true },
    },
    ({ updates }) => run(() => updateFrames(store, updates)),
  )

  return server
}
