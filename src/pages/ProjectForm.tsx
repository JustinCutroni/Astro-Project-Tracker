import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { putDoc, useCollection, useDocument } from '../firebase/firestoreDb'
import { newId, nowIso } from '../lib/ids'
import { STATUSES, type Project, type Session, type Status } from '../types/models'
import { STATUS_LABEL } from '../lib/status'
import { earliestStatus, statusRank } from '../lib/statusRules'
import { formatTarget, searchTargets } from '../lib/targetSearch'
import { projectInspiration } from '../lib/projectInspiration'
import { webUrl } from '../lib/links'

export function ProjectForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isEdit = Boolean(id)

  const existing = useDocument<Project>('projects', id)
  const sessions = useCollection<Session>('sessions', { field: 'projectId', value: id })

  const [target, setTarget] = useState('')
  const [projectName, setProjectName] = useState('')
  const [status, setStatus] = useState<Status>('planning')
  const [goalHours, setGoalHours] = useState('')
  const [targetInfo, setTargetInfo] = useState('')
  const [inspiration, setInspiration] = useState('')
  const [astrobinUrl, setAstrobinUrl] = useState('')
  const [astrobinUrlError, setAstrobinUrlError] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [showTargetSuggestions, setShowTargetSuggestions] = useState(false)
  const targetSuggestions = showTargetSuggestions ? searchTargets(target) : []

  if (isEdit && existing && !loaded) {
    setTarget(existing.target)
    setProjectName(existing.projectName || '')
    setStatus(existing.status)
    setGoalHours(existing.goalHours || '')
    setTargetInfo(existing.targetInfo || '')
    // Older projects' notes start out here, and move for good on save.
    setInspiration(projectInspiration(existing))
    setAstrobinUrl(existing.astrobinUrl || '')
    setLoaded(true)
  }

  if (isEdit && !existing) return null

  // A project can't be moved ahead of its least-advanced session; it advances
  // by itself once they all catch up. With no sessions there's nothing to wait
  // on. Going backward, or staying where it is, is always allowed.
  const earliestSession = sessions && earliestStatus(sessions)
  const maxStatusRank = earliestSession ? statusRank(earliestSession) : STATUSES.length - 1

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!target.trim()) return
    const cleanAstrobinUrl = webUrl(astrobinUrl)
    if (astrobinUrl.trim() && !cleanAstrobinUrl) {
      setAstrobinUrlError(true)
      return
    }

    const base = {
      target: target.trim(),
      projectName: projectName.trim() || undefined,
      status,
      goalHours: goalHours.trim() || undefined,
      targetInfo: targetInfo.trim() || undefined,
      inspiration: inspiration.trim() || undefined,
      astrobinUrl: cleanAstrobinUrl,
      notes: undefined, // legacy field: its text is now part of inspiration
      updatedAt: nowIso(),
    }

    if (isEdit && existing) {
      await putDoc<Project>('projects', { ...existing, ...base })
      navigate(`/projects/${existing.id}`)
    } else {
      const project: Project = { id: newId(), createdAt: nowIso(), ...base }
      await putDoc<Project>('projects', project)
      navigate(`/projects/${project.id}`)
    }
  }

  return (
    <div>
      <Link to={isEdit ? `/projects/${id}` : '/projects'} className="back-link">
        &lsaquo; {isEdit ? 'Project' : 'Projects'}
      </Link>
      <div className="page-header">
        <h2>{isEdit ? 'Edit project' : 'New project'}</h2>
      </div>
      <form onSubmit={handleSubmit}>
        <div className="form-field autocomplete-wrap">
          <label htmlFor="target">Target *</label>
          <input
            id="target"
            placeholder="e.g. M31 - Andromeda Galaxy"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            onFocus={() => setShowTargetSuggestions(true)}
            onBlur={() => setTimeout(() => setShowTargetSuggestions(false), 150)}
            autoComplete="off"
            required
          />
          {targetSuggestions.length > 0 && (
            <ul className="suggestion-list">
              {targetSuggestions.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault()
                      setTarget(formatTarget(s))
                      setShowTargetSuggestions(false)
                    }}
                  >
                    {formatTarget(s)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="form-field">
          <label htmlFor="projectName">Project name (optional)</label>
          <input
            id="projectName"
            placeholder="Defaults to target name"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
          />
        </div>
        <div className="form-row">
          <div className="form-field">
            <label htmlFor="status">Status</label>
            <select
              id="status"
              value={status}
              onChange={(e) => setStatus(e.target.value as Status)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s} disabled={statusRank(s) > maxStatusRank && s !== existing?.status}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            {earliestSession && (
              <div className="muted">
                Can't move past {STATUS_LABEL[earliestSession]} until every session has.
              </div>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="goalHours">Goal hours</label>
            <input
              id="goalHours"
              placeholder="e.g. 20+"
              value={goalHours}
              onChange={(e) => setGoalHours(e.target.value)}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="targetInfo">Target info</label>
          <textarea
            id="targetInfo"
            placeholder={'Paste the ASIAIR target export, e.g.\nName,RA,DEC,Angle\nIC 1805|IC 1805,02h 44m 14s,+61° 01′ 25″,313.7'}
            value={targetInfo}
            onChange={(e) => setTargetInfo(e.target.value)}
            spellCheck={false}
          />
          <div className="muted">The coordinates and framing every session uses. Kept exactly as pasted.</div>
        </div>
        <div className="form-field">
          <label htmlFor="inspiration">Inspiration</label>
          <textarea
            id="inspiration"
            placeholder="Paste details of an image you like, e.g. from AstroBin"
            value={inspiration}
            onChange={(e) => setInspiration(e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="astrobinUrl">AstroBin link</label>
          <input
            id="astrobinUrl"
            type="url"
            inputMode="url"
            placeholder="https://app.astrobin.com/i/..."
            value={astrobinUrl}
            onChange={(e) => {
              setAstrobinUrl(e.target.value)
              setAstrobinUrlError(false)
            }}
            aria-invalid={astrobinUrlError}
            aria-describedby="astrobinUrlHelp"
          />
          <div className="muted" id="astrobinUrlHelp">
            {astrobinUrlError
              ? 'Enter a full web address starting with https://'
              : 'Where the finished image is published. Shown with the project once it is complete.'}
          </div>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary btn-block">
            {isEdit ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </div>
  )
}
