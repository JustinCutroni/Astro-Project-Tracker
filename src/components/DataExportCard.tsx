import { useCollection } from '../firebase/firestoreDb'
import { buildDataExportCsv, downloadCsv } from '../lib/dataExport'
import { today } from '../lib/format'
import type { Frame, Project, Session } from '../types/models'

// Downloads every project, session and frame batch as one CSV file, for a
// backup or for working with the data in Excel or Google Sheets. Reads from
// the local copy, so it works offline.
export function DataExportCard() {
  const projects = useCollection<Project>('projects')
  const sessions = useCollection<Session>('sessions')
  const frames = useCollection<Frame>('frames')
  const loaded = projects && sessions && frames

  function handleDownload() {
    if (!loaded) return
    downloadCsv(buildDataExportCsv(projects, sessions, frames), `astro-project-tracker-${today()}.csv`)
  }

  return (
    <div className="card data-export">
      <span className="muted">
        Download all projects, sessions and frames as a CSV file. It opens in Excel or Google Sheets.
      </span>
      <button className="btn btn-sm" onClick={handleDownload} disabled={!loaded}>
        Download CSV
      </button>
    </div>
  )
}
