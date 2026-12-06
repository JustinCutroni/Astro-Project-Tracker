import type { Project } from '../types/models'

// A project's inspiration text, including anything still in the legacy
// `notes` field. Projects made before the field was split keep their notes
// there until they're next saved; a device still running an older version of
// the app can also write notes again later. Showing both means nothing is
// ever hidden or lost.
export function projectInspiration(project: Pick<Project, 'inspiration' | 'notes'>): string {
  const inspiration = project.inspiration?.trim() ?? ''
  const notes = project.notes?.trim() ?? ''
  if (!notes || notes === inspiration) return inspiration
  if (!inspiration) return notes
  return `${inspiration}\n\n${notes}`
}
