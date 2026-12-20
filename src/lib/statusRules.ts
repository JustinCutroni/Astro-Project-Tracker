import { nowIso } from './ids'
import { STATUSES, type Status } from '../types/models'

// The status rules for project -> session -> frame, as pure functions (no
// database), so the app (lib/statusSync.ts) and the Claude connector
// (functions/) apply exactly the same ones.

export function statusRank(status: Status): number {
  return STATUSES.indexOf(status)
}

// The least-advanced status among the items, or undefined if there are none.
export function earliestStatus(items: { status: Status }[]): Status | undefined {
  return items.reduce<Status | undefined>(
    (earliest, item) => (earliest === undefined || statusRank(item.status) < statusRank(earliest) ? item.status : earliest),
    undefined,
  )
}

// The most-advanced status among the items, or undefined if there are none.
export function latestStatus(items: { status: Status }[]): Status | undefined {
  return items.reduce<Status | undefined>(
    (latest, item) => (latest === undefined || statusRank(item.status) > statusRank(latest) ? item.status : latest),
    undefined,
  )
}

// Children (a session's frames) that must change when their parent moves from
// one status to another. Moving forward brings laggards up to the new status
// and leaves any that are already ahead alone; moving backward pulls back
// anything that's further along than the new status.
export function cascadeStatus<T extends { status: Status; updatedAt: string }>(
  children: T[],
  from: Status,
  to: Status,
): T[] {
  const forward = statusRank(to) > statusRank(from)
  return children
    .filter((c) => (forward ? statusRank(c.status) < statusRank(to) : statusRank(c.status) > statusRank(to)))
    .map((c) => ({ ...c, status: to, updatedAt: nowIso() }))
}

// The status a parent (session or project) should advance to now that its
// children are as given, or undefined to leave it alone. It advances only
// when every child has moved past it, and only ever forward.
export function rolledUpStatus(parent: Status, children: { status: Status }[]): Status | undefined {
  const earliest = earliestStatus(children)
  if (earliest === undefined || statusRank(earliest) <= statusRank(parent)) return undefined
  return earliest
}

// The furthest status a project may be set to by hand: no further than its
// most-advanced session, so one night captured lets it move to Capturing even
// with more nights still planned. With no sessions, any status is allowed.
export function maxProjectStatus(sessions: { status: Status }[]): Status {
  return latestStatus(sessions) ?? STATUSES[STATUSES.length - 1]
}
