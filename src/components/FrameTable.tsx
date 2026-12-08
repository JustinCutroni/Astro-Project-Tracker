import { Link, useNavigate } from 'react-router-dom'
import { formatMinutes } from '../lib/format'
import { FRAME_TYPE_LABEL, STATUS_DOT, STATUS_LABEL } from '../lib/status'
import { frameFilterName } from '../lib/gear'
import { totalExposureSeconds, type FilterDef, type Frame } from '../types/models'
import { SelectAllHeader, SelectRowCell, type TableSelection } from './TableSelection'

// One row per frame batch, so a whole session can be scanned at a glance.
// The whole row opens the batch; the link in the first cell is there for
// keyboard and screen-reader users. With a selection, each row gets a
// checkbox and clicking the row ticks it instead of opening it.
export function FrameTable({
  frames,
  filters,
  frameLink,
  selection,
}: {
  frames: Frame[]
  filters: FilterDef[]
  frameLink: (frame: Frame) => string
  selection?: TableSelection
}) {
  const navigate = useNavigate()
  const rowLabel = (frame: Frame) =>
    `${FRAME_TYPE_LABEL[frame.frameType]}, ${frameFilterName(frame, filters) ?? 'no filter'}, ${frame.count} × ${frame.exposureSeconds}s`

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {selection && <SelectAllHeader selection={selection} label="Select all frame batches shown" />}
            <th scope="col">Type / filter</th>
            <th scope="col" className="num">Frames</th>
            <th scope="col" className="num wide-only">Gain</th>
            <th scope="col" className="num wide-only">Bin</th>
            <th scope="col" className="num">Total</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {frames.map((frame) => (
            <tr
              key={frame.id}
              className={selection?.selected.has(frame.id) ? 'selected' : undefined}
              onClick={() => (selection ? selection.onToggle(frame.id) : navigate(frameLink(frame)))}
            >
              {selection && <SelectRowCell selection={selection} id={frame.id} label={`Select ${rowLabel(frame)}`} />}
              <td className="main-cell">
                {selection ? (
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
