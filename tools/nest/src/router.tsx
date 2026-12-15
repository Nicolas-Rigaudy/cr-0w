import type { ChatTarget } from './data/conversation'
import { BRICK_PAGE_KEYS } from './modules/nav'
import { changePage, ROUTE_RELOAD_KEY } from './motion/system'
import { createContext, useContext, useEffect, useRef, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react'

const PathContext = createContext('/')
const SearchContext = createContext('')
export const usePath = () => useContext(PathContext)
// Query string of the current route (e.g. ?project= on Ops).
export const useQuery = () => new URLSearchParams(useContext(SearchContext))

// Set once core serves a new Nest build (item_283): the next route change loads the
// page from core instead of routing in place, so it runs the new build.
let reloadOnRoute = false
export function setReloadOnRoute(on: boolean) { reloadOnRoute = on }
// That load is a route change for the eye: only the page under the header enters (motion/system).
function markRouteReload() { try { sessionStorage.setItem(ROUTE_RELOAD_KEY, '1') } catch { /* storage off: full entry */ } }

export function navigate(to: string) {
  if (to === location.pathname + location.search) return
  if (reloadOnRoute) { markRouteReload(); return location.assign(to) }
  history.pushState(null, '', to)
  dispatchEvent(new PopStateEvent('popstate'))
}

// A mission opens on Desk (item_292): /missions/<id> and /ops?mission=<id> land on /desk?mission=<id>.
// The bare /missions list still lands on Ops (item_190). The query is kept.
// A project page (/p/<name>, the older /projects/<name>) is the Projects board with it selected.
export const missionHref = (id: string) => `/desk?mission=${encodeURIComponent(id)}`
export function redirect(path: string, search = ''): string | null {
  const m = /^\/missions(?:\/([^/]+))?\/?$/.exec(path)
  if (m) return m[1] ? missionHref(decodeURIComponent(m[1])) : '/ops'
  const om = /^\/ops\/?$/.test(path) ? new URLSearchParams(search).get('mission') : null
  if (om) return missionHref(om)
  const pj = /^\/(?:p|projects)\/([^/]+)\/?$/.exec(path)
  return pj ? projectHref(decodeURIComponent(pj[1])) : null
}

const fixUrl = () => {
  const to = redirect(location.pathname, location.search)
  if (!to) return
  const u = new URL(to, location.origin)
  new URLSearchParams(location.search).forEach((v, k) => { if (!u.searchParams.has(k)) u.searchParams.set(k, v) })
  history.replaceState(null, '', u.pathname + u.search)
}

export function Router({ children }: { children: React.ReactNode }) {
  fixUrl()
  const [path, setPath] = useState(location.pathname)
  const [search, setSearch] = useState(location.search)
  const shown = useRef(location.pathname)
  useEffect(() => {
    const on = () => {
      if (reloadOnRoute) { markRouteReload(); return location.reload() }
      fixUrl()
      const update = () => {
        setPath(location.pathname)
        setSearch(location.search)
        document.querySelector('.main')?.scrollTo(0, 0)
      }
      // A new page runs the shared page change; a query change or a move inside the same page (one Desk
      // session to another, /desk/<a> to /desk/<b>) stays in place.
      const page = (p: string) => p.split('/')[1] ?? ''
      const moved = page(location.pathname) !== page(shown.current)
      shown.current = location.pathname
      if (moved) changePage(update); else update()
    }
    addEventListener('popstate', on)
    return () => removeEventListener('popstate', on)
  }, [])
  return <PathContext.Provider value={path}><SearchContext.Provider value={search}>{children}</SearchContext.Provider></PathContext.Provider>
}

// Keeps a page's place in the URL so a reload lands back there. replaceState: no history entry and
// no re-route. An empty, null or false value drops its key (pass null for a default).
type Kept = Record<string, string | number | boolean | null | undefined>
export function keptUrl(href: string, values: Kept): string {
  const u = new URL(href)
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined || v === false || v === '') u.searchParams.delete(k)
    else u.searchParams.set(k, String(v))
  }
  return u.pathname + u.search + u.hash
}

export function useKeepQuery(values: Kept) {
  const key = JSON.stringify(values)
  useEffect(() => {
    const to = keptUrl(location.href, JSON.parse(key) as Kept)
    if (to !== location.pathname + location.search + location.hash) history.replaceState(history.state, '', to)
    savePlace(location.pathname, location.search)
  }, [key])
}

// The last query of each page in this tab, so a nav link lands back where the owner left it.
type PlaceStore = Pick<Storage, 'getItem' | 'setItem'>
const places = (): PlaceStore | undefined => (typeof sessionStorage === 'undefined' ? undefined : sessionStorage)
const PLACE = 'nest.place:'
export function savePlace(path: string, search: string, store = places()) {
  try { store?.setItem(PLACE + path, search) } catch { /* storage blocked */ }
}
export function placeOf(path: string, store = places()): string {
  try { return path + (store?.getItem(PLACE + path) ?? '') } catch { return path }
}

// A real <a href> that routes in place on a plain click. `resume` goes back to the page's last place.
export function Link({ href, onClick, resume, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; resume?: boolean }) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(resume ? placeOf(href) : href)
  }
  return <a href={href} onClick={click} {...rest} />
}

export type Route =
  | { tab: 'home' | 'projects' | 'desk' | 'ops' | 'inbox' | 'mrs' | 'agenda' | 'reports' }
  | { tab: 'chat'; target: ChatTarget }
  // A brick page (nest/pages/<key>.tsx, item_267).
  | { tab: 'brick'; key: string }
  // Nest settings (item_284); ?pane= picks the pane.
  | { tab: 'settings' }
  | { tab: 'lab' }
  // The Usage page (item_227), opened on one account from its header gauge.
  | { tab: 'usage'; account?: string }
  | { tab: 'missing' }

export const usagePath = (account?: string) => (account ? `/usage/${encodeURIComponent(account)}` : '/usage')
// A project or a system group (item_222): the Projects board with it selected.
export const projectHref = (name: string) => `/projects?p=${encodeURIComponent(name)}`
// The Desk, opening the session started in tmux session `tmux` once it shows up.
export const deskOpening = (tmux: string) => `/desk?tmux=${encodeURIComponent(tmux)}`

export function match(path: string, brickPages: readonly string[] = BRICK_PAGE_KEYS): Route {
  const p = path.replace(/\/+$/, '') || '/'
  if (p === '/') return { tab: 'home' }
  const old = redirect(p)
  if (old) return match(old.split('?')[0], brickPages)
  // The chat of a live session or run (/desk/<pid>) or of a mission's last run (/desk/m/<id>).
  const c = /^\/desk\/(?:(\d+)|m\/([^/]+))$/.exec(p)
  if (c) return { tab: 'chat', target: c[1] ? { pid: Number(c[1]) } : { mission: decodeURIComponent(c[2]) } }
  const u = /^\/usage(?:\/([^/]+))?$/.exec(p)
  if (u) return u[1] ? { tab: 'usage', account: decodeURIComponent(u[1]) } : { tab: 'usage' }
  const key = p.slice(1)
  if (['projects', 'desk', 'ops', 'inbox', 'mrs', 'agenda', 'reports'].includes(key)) return { tab: key as 'desk' }
  if (key === 'settings') return { tab: 'settings' }
  if (key === 'lab') return { tab: 'lab' }
  if (brickPages.includes(key)) return { tab: 'brick', key }
  return { tab: 'missing' }
}
