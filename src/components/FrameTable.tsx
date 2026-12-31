import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatMinutes } from '../lib/format'
import { FRAME_TYPE_LABEL, STATUS_DOT, STATUS_LABEL } from '../lib/status'
import { frameFilterName } from '../lib/gear'
import { totalExposureSeconds, type FilterDef, type Frame } from '../types/models'
import { IconArrowDown, IconArrowUp } from './icons'
import { SelectAllHeader, SelectRowCell, type TableSelection } from './TableSelection'

// One row per frame batch, so a whole session can be scanned at a glance.
// The whole row opens the batch; the link in the first cell is there for
// keyboard and screen-reader users. With a selection, each row gets a
// checkbox and clicking the row ticks it instead of opening it. With onMove,
// each row gets buttons to shoot it earlier or later, and rows don't open.
// With sessionHeading, a heading row marks each change of session, for a list
// that covers several targets; onMoveRun then adds buttons to move the whole
// run of batches under a heading.
export function FrameTable({
  frames,
  filters,
  positions,
  frameLink,
  selection,
  onMove,
  sessionHeading,
  onMoveRun,
}: {
  frames: Frame[]
  filters: FilterDef[]
  positions: Map<string, number> // place in the capture order, by batch id
  frameLink: (frame: Frame) => string
  selection?: TableSelection
  onMove?: (id: string, step: -1 | 1) => void
  sessionHeading?: (sessionId: string) => ReactNode
  onMoveRun?: (firstId: string, step: -1 | 1) => void
}) {
  const navigate = useNavigate()
  // Moving a row takes keyboard focus off its button; put it back so the same
  // button can be pressed again.
  const pressed = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    pressed.current?.focus()
    pressed.current = null
  }, [frames])

  function handleRowClick(frame: Frame) {
    if (onMove) return
    if (selection) selection.onToggle(frame.id)
    else navigate(frameLink(frame))
  }

  function moveButton(label: string, step: -1 | 1, atEnd: boolean, move: () => void) {
    return (
      <button
        type="button"
        className="btn btn-sm"
        aria-label={`Move ${step === -1 ? 'earlier' : 'later'}: ${label}`}
        disabled={atEnd}
        onClick={(e) => {
          pressed.current = e.currentTarget
          move()
        }}
      >
        {step === -1 ? <IconArrowUp /> : <IconArrowDown />}
      </button>
    )
  }

  const rowLabel = (frame: Frame) =>
    `${FRAME_TYPE_LABEL[frame.frameType]}, ${frameFilterName(frame, filters) ?? 'no filter'}, ${frame.count} × ${frame.exposureSeconds}s`

  const columns = (selection ? 1 : 0) + (positions.size > 0 ? 1 : 0) + 2 + (onMove ? 1 : 4)

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {selection && <SelectAllHeader selection={selection} label="Select all frame batches shown" />}
            {positions.size > 0 && <th scope="col" className="num" aria-label="Capture order">#</th>}
            <th scope="col">Type / filter</th>
            <th scope="col" className="num">Frames</th>
            {onMove ? (
              <th scope="col">Move</th>
            ) : (
              <>
                <th scope="col" className="num wide-only">Gain</th>
                <th scope="col" className="num wide-only">Bin</th>
                <th scope="col" className="num">Total</th>
                <th scope="col">Status</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {frames.map((frame, i) => (
            <Fragment key={frame.id}>
              {sessionHeading && frame.sessionId !== frames[i - 1]?.sessionId && (
                <tr className="heading-row">
                  <th scope="colgroup" colSpan={onMoveRun ? columns - 1 : columns}>
                    {sessionHeading(frame.sessionId)}
                  </th>
                  {onMoveRun && (
                    <td className="move-cell">
                      {moveButton(`all sets from ${rowLabel(frame)}`, -1, i === 0, () => onMoveRun(frame.id, -1))}
                      {moveButton(
                        `all sets from ${rowLabel(frame)}`,
                        1,
                        frames.slice(i).every((f) => f.sessionId === frame.sessionId),
                        () => onMoveRun(frame.id, 1),
                      )}
                    </td>
                  )}
                </tr>
              )}
              <tr
                className={selection?.selected.has(frame.id) ? 'selected' : undefined}
                onClick={() => handleRowClick(frame)}
              >
                {selection && <SelectRowCell selection={selection} id={frame.id} label={`Select ${rowLabel(frame)}`} />}
                {positions.size > 0 && <td className="num">{positions.get(frame.id) ?? '—'}</td>}
                <td className="main-cell">
                  {selection || onMove ? (
                    <strong>{FRAME_TYPE_LABEL[frame.frameType]}</strong>
                  ) : (
                    <Link to={frameLink(frame)} onClick={(e) => e.stopPropagation()}>
                      {FRAME_TYPE_LABEL[frame.frameType]}
                    </Link>
                  )}
                  <div className="muted">{frameFilterName(frame, filters) ?? 'No filter'}</div>
                </td>
                <td className="num">
                  {frame.count} &times; {frame.exposureSeconds}s
                </td>
                {onMove ? (
                  <td className="move-cell">
                    {moveButton(rowLabel(frame), -1, i === 0, () => onMove(frame.id, -1))}
                    {moveButton(rowLabel(frame), 1, i === frames.length - 1, () => onMove(frame.id, 1))}
                  </td>
                ) : (
                  <>
                    <td className="num wide-only">{frame.gain ?? '—'}</td>
                    <td className="num wide-only">{frame.binning || '—'}</td>
                    <td className="num">{formatMinutes(totalExposureSeconds(frame) / 60)}</td>
                    <td>
                      <span
                        className="status-dot-label"
                        style={{ '--dot': STATUS_DOT[frame.status] } as React.CSSProperties}
                      >
                        <span className="status-text">{STATUS_LABEL[frame.status]}</span>
                      </span>
                    </td>
                  </>
                )}
              </tr>
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
