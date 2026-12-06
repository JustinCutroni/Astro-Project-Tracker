import { integrationMinutesForFrames, totalExposureSeconds } from '../types/models'
import type { Frame, Project, Session } from '../types/models'
import { projectInspiration } from './projectInspiration'

// Every project, session and frame batch as one spreadsheet: one row per
// frame batch, with its session and project repeated on each row so the file
// can be sorted, filtered and pivoted in Excel or Google Sheets. A session
// with no batches, or a project with no sessions, still gets a row so nothing
// is missing from a backup.

type Cell = string | number | undefined

const COLUMNS: { header: string; cell: (p: Project, s?: Session, f?: Frame) => Cell }[] = [
  { header: 'Project', cell: (p) => p.projectName || p.target },
  { header: 'Target', cell: (p) => p.target },
  { header: 'Project status', cell: (p) => p.status },
  { header: 'Goal hours', cell: (p) => p.goalHours },
  { header: 'Session date', cell: (_, s) => s?.date },
  { header: 'Location', cell: (_, s) => s?.location },
  { header: 'Session status', cell: (_, s) => s?.status },
  { header: 'Mount', cell: (_, s) => s?.gear?.mount?.description },
  { header: 'Telescope', cell: (_, s) => s?.gear?.telescope?.description },
  { header: 'Camera', cell: (_, s) => s?.gear?.camera?.description },
  { header: 'Frame type', cell: (_, __, f) => f?.frameType },
  { header: 'Filter', cell: (_, s, f) => f && filterName(f, s) },
  { header: 'Frames', cell: (_, __, f) => f?.count },
  { header: 'Exposure (s)', cell: (_, __, f) => f?.exposureSeconds },
  { header: 'Total exposure (min)', cell: (_, __, f) => f && totalExposureSeconds(f) / 60 },
  { header: 'Integration (min)', cell: (_, __, f) => f && integrationMinutesForFrames([f]) },
  { header: 'Gain', cell: (_, __, f) => f?.gain },
  { header: 'Offset', cell: (_, __, f) => f?.offset },
  { header: 'Temp (°F)', cell: (_, __, f) => f?.tempF },
  { header: 'Binning', cell: (_, __, f) => f?.binning },
  { header: 'Frame status', cell: (_, __, f) => f?.status },
  { header: 'Frame file path', cell: (_, __, f) => f?.filePathPattern },
  { header: 'Frame notes', cell: (_, __, f) => f?.notes },
  { header: 'Session file path', cell: (_, s) => s?.filePath },
  { header: 'Session notes', cell: (_, s) => s?.notes },
  { header: 'Target info', cell: (p) => p.targetInfo },
  { header: 'Inspiration', cell: (p) => projectInspiration(p) },
  { header: 'AstroBin link', cell: (p) => p.astrobinUrl },
  { header: 'Project ID', cell: (p) => p.id },
  { header: 'Session ID', cell: (_, s) => s?.id },
  { header: 'Frame batch ID', cell: (_, __, f) => f?.id },
]

// The name the batch was logged with, else the session's copy of the filter.
function filterName(frame: Frame, session: Session | undefined): string | undefined {
  return frame.filterName ?? session?.gear?.filters?.find((f) => f.id === frame.filterId)?.description
}

export function buildDataExportCsv(projects: Project[], sessions: Session[], frames: Frame[]): string {
  const lines = [COLUMNS.map((c) => csvCell(c.header))]
  const byName = (a: Project, b: Project) =>
    (a.projectName || a.target || '').localeCompare(b.projectName || b.target || '')
  const byDate = (a: Session, b: Session) => (a.date ?? '').localeCompare(b.date ?? '')
  const byCreated = (a: Frame, b: Frame) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '')

  for (const project of [...projects].sort(byName)) {
    const projectSessions = sessions.filter((s) => s.projectId === project.id).sort(byDate)
    if (projectSessions.length === 0) lines.push(row(project))
    for (const session of projectSessions) {
      const sessionFrames = frames.filter((f) => f.sessionId === session.id).sort(byCreated)
      if (sessionFrames.length === 0) lines.push(row(project, session))
      for (const frame of sessionFrames) lines.push(row(project, session, frame))
    }
  }

  return lines.map((line) => line.join(',')).join('\r\n')
}

function row(project: Project, session?: Session, frame?: Frame): string[] {
  return COLUMNS.map((c) => csvCell(c.cell(project, session, frame)))
}

// Numbers are written as-is (blank if not a real number). Text is quoted when
// it holds a comma, quote or line break, and text a spreadsheet would run as a
// formula (starting with = + - @) gets a leading apostrophe so it stays text.
export function csvCell(value: Cell): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : ''
  if (typeof value !== 'string') return ''
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// Saves the CSV as a file. The byte-order mark tells Excel the file is UTF-8,
// so accents and emoji show correctly.
export function downloadCsv(csv: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}
