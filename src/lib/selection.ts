// Ticking rows in a table to act on several at once. The selection is a plain
// set of ids; these helpers never change the set they are given.

// Ticks the id if it is unticked, unticks it if it is ticked.
export function toggleId(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

// The ticked ids among the rows on screen, in on-screen order. Anything ticked
// but no longer shown (filtered out, or deleted on another device) is left
// out, so an action only ever touches rows the user can see.
export function selectedAmong(selected: ReadonlySet<string>, shownIds: string[]): string[] {
  return shownIds.filter((id) => selected.has(id))
}

// True when every row on screen is ticked (and there is at least one row).
export function allSelected(selected: ReadonlySet<string>, shownIds: string[]): boolean {
  return shownIds.length > 0 && shownIds.every((id) => selected.has(id))
}

// "Select all" for the rows on screen: ticks them all, or unticks them all if
// they are already all ticked.
export function toggleAll(selected: ReadonlySet<string>, shownIds: string[]): Set<string> {
  return allSelected(selected, shownIds) ? new Set() : new Set(shownIds)
}
