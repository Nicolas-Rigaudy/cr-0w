import type { UiState } from '../data/state'
import { uiState } from '../data/state'
import type { InboxItem, Mission } from '../data/types'

const RANK: Record<UiState, number> = { needs: 0, failed: 1, working: 2, paused: 3, sleeping: 4, queued: 5, idle: 6, done: 7 }

// Owner first: what needs you, then what broke, then what runs.
export function byUrgency(missions: Mission[], inbox: InboxItem[]) {
  return [...missions].sort((a, b) => RANK[uiState(a, inbox)] - RANK[uiState(b, inbox)] || b.updated.localeCompare(a.updated))
}
