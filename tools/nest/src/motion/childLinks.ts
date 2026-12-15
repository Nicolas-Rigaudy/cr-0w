// I1 (Desk wires): the children section (item_411) as parent → child links between Desk rows.
// A parent is a session (its session_id), a child is a run (its run id).
export interface Child {
  id: string
  kind?: string
  parent_session?: string | null
  state?: string
  live?: boolean
  last_event?: string
  updated_at?: string
  launch_pid?: number | null
  conversation_id?: string | null
}

// The registry id of a Desk unit (item_449): the id child_send takes. A run is its own id; a
// session matches its cdx launch pid or its conversation id.
export function childIdOf(unit: { kind: string; source: { ref: string } }, children: Child[], sessionId?: string): string | undefined {
  const ref = unit.source.ref
  if (unit.kind === 'run') return children.find((c) => c.id === ref)?.id
  if (unit.kind !== 'session') return undefined
  return children.find((c) => c.kind === 'session' && c.live !== false &&
    ((c.launch_pid != null && String(c.launch_pid) === ref) || (!!sessionId && c.conversation_id === sessionId)))?.id
}

export interface Link { parent: string; child: string; stamp: string; state: string }

export function childrenOf(data: unknown): Child[] {
  const c = (data as { children?: unknown } | null)?.children
  return Array.isArray(c) ? c.filter((x): x is Child => !!x && typeof (x as Child).id === 'string') : []
}

export const linksOf = (children: Child[]): Link[] =>
  children.filter((c) => c.parent_session).map((c) => ({
    parent: c.parent_session!, child: c.id, stamp: `${c.updated_at ?? ''}|${c.last_event ?? ''}|${c.state ?? ''}`, state: c.state ?? '',
  }))

// A packet's direction: a start goes parent → child (dispatch), anything else comes back.
export const packetDown = (state: string) => state === 'started' || state === 'running' || state === 'setup'
