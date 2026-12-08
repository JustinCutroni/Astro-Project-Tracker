import { useCollection } from '../firebase/firestoreDb'
import type { GearCatalog } from './gear'
import type { Camera, FilterDef, Frame, Mount, Session, Telescope } from '../types/models'

// Live gear data for components. Kept apart from gear.ts so its pure rules
// can also run on the server (the Claude connector in functions/).

// All four gear collections, or undefined until every one has loaded.
export function useGearCatalog(): GearCatalog | undefined {
  const cameras = useCollection<Camera>('cameras')
  const telescopes = useCollection<Telescope>('telescopes')
  const mounts = useCollection<Mount>('mounts')
  const filters = useCollection<FilterDef>('filters')
  if (!cameras || !telescopes || !mounts || !filters) return undefined
  return { cameras, telescopes, mounts, filters }
}

// How many records point at each piece of gear (by id), so Settings can tell
// what is safe to delete outright and what must be retired instead.
export function useGearUsage(): Map<string, number> | undefined {
  const sessions = useCollection<Session>('sessions')
  const frames = useCollection<Frame>('frames')
  if (!sessions || !frames) return undefined

  const usage = new Map<string, number>()
  const bump = (id: string | undefined) => {
    if (id) usage.set(id, (usage.get(id) ?? 0) + 1)
  }
  for (const s of sessions) {
    bump(s.gear?.camera?.id)
    bump(s.gear?.telescope?.id)
    bump(s.gear?.mount?.id)
    s.gear?.filters?.forEach((f) => bump(f.id))
  }
  for (const f of frames) bump(f.filterId)
  return usage
}
