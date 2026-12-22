// The row the Inbox reader shows (owner 2026-12-22): answering one brings the next one.
// `sel` stays on the answered row, so a refused answer comes back in view with its error.

export interface Keyed { key: string }

// orderOf: the list order to walk from `sel`. It is frozen once `sel` has left the list, so
// answering several rows in a row keeps walking down.
export function orderOf(prev: string[], rows: Keyed[], sel: string | undefined): string[] {
  return rows.some((r) => r.key === sel) || !prev.length ? rows.map((r) => r.key) : prev
}

// shownRow: the selected row, else the next one still open after it, else the first one left.
export function shownRow<T extends Keyed>(shown: T[], order: string[], sel: string | undefined): T | undefined {
  const same = shown.find((r) => r.key === sel)
  if (same) return same
  const n = sel === undefined ? -1 : order.indexOf(sel)
  const after = n < 0 ? [] : order.slice(n + 1)
  for (const k of after) {
    const r = shown.find((x) => x.key === k)
    if (r) return r
  }
  return shown[0]
}

// strayClick: the second click of a double click whose first click made its row leave. It
// would land on the next row's button and answer it unread.
export const strayClick = (detail: number, first: string | undefined, rows: Keyed[]): boolean =>
  detail > 1 && first !== undefined && !rows.some((r) => r.key === first)
