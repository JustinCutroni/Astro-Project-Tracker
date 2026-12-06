// Shown above a table while rows are being ticked: how many are ticked, a
// delete button for them, and a way out of select mode.
export function SelectionBar({
  count,
  busy,
  onDelete,
  onCancel,
}: {
  count: number
  busy: boolean
  onDelete: () => void
  onCancel: () => void
}) {
  return (
    <div className="selection-bar" role="toolbar" aria-label="Selected rows">
      <span className="muted" aria-live="polite">
        {count} selected
      </span>
      <div className="selection-actions">
        <button type="button" className="btn btn-sm" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={onDelete} disabled={busy || count === 0}>
          {busy ? 'Deleting…' : `Delete selected (${count})`}
        </button>
      </div>
    </div>
  )
}

// What a table needs to show checkboxes: which rows are ticked, and what
// happens when one row or the select-all box is clicked.
export interface TableSelection {
  selected: ReadonlySet<string>
  allSelected: boolean
  onToggle: (id: string) => void
  onToggleAll: () => void
}

// The header cell with the select-all box.
export function SelectAllHeader({ selection, label }: { selection: TableSelection; label: string }) {
  return (
    <th scope="col" className="select-cell">
      <input
        type="checkbox"
        aria-label={label}
        checked={selection.allSelected}
        onChange={selection.onToggleAll}
      />
    </th>
  )
}

// One row's checkbox. Clicking it does not also count as a row click.
export function SelectRowCell({ selection, id, label }: { selection: TableSelection; id: string; label: string }) {
  return (
    <td className="select-cell" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        aria-label={label}
        checked={selection.selected.has(id)}
        onChange={() => selection.onToggle(id)}
      />
    </td>
  )
}
