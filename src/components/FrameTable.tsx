import { Link, useNavigate } from 'react-router-dom'
import { formatMinutes } from '../lib/format'
import { FRAME_TYPE_LABEL, STATUS_DOT, STATUS_LABEL } from '../lib/status'
import { frameFilterName } from '../lib/gear'
import { totalExposureSeconds, type FilterDef, type Frame } from '../types/models'

// One row per frame batch, so a whole session can be scanned at a glance.
// The whole row opens the batch; the link in the first cell is there for
// keyboard and screen-reader users.
export function FrameTable({
  frames,
  filters,
  frameLink,
}: {
  frames: Frame[]
  filters: FilterDef[]
  frameLink: (frame: Frame) => string
}) {
  const navigate = useNavigate()

  return (
    <div className="table-scroll">
      <table className="frame-table">
        <thead>
          <tr>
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
            <tr key={frame.id} onClick={() => navigate(frameLink(frame))}>
              <td className="batch-cell">
                <Link to={frameLink(frame)} onClick={(e) => e.stopPropagation()}>
                  {FRAME_TYPE_LABEL[frame.frameType]}
                </Link>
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
