// What the owner is looking at, sent with each butler message so CR-0W can answer about
// the screen: the tab from the path, plus the item a screen marks as picked.

let picked: { tab: string; what: string } | null = null

// A screen names its picked item; the label holds only while that tab is shown.
export function setPicked(tab: string, what: string | null) {
  picked = what ? { tab, what } : picked?.tab === tab ? null : picked
}

export function viewOf(path: string): string {
  const tab = path.split('/').filter(Boolean)[0] || 'home'
  return picked?.tab === tab ? `${tab}, picked: ${picked.what}` : tab
}

export const viewNow = () => viewOf(location.pathname)
