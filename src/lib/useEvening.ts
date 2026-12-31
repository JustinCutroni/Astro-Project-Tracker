import { useCollection } from '../firebase/firestoreDb'
import type { Frame, Session } from '../types/models'
import { eveningOf, type Evening } from './evening'

// Every session and frame batch on a date, live. Undefined while loading.
export function useEvening(date: string | undefined): Evening | undefined {
  const sessions = useCollection<Session>('sessions')
  const frames = useCollection<Frame>('frames')
  if (!sessions || !frames || date === undefined) return undefined
  return eveningOf(date, sessions, frames)
}
