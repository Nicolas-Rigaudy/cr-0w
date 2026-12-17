import { Component, type ReactNode } from 'react'
import { reportClientError } from '../data/clientErrors'
import { Link } from '../router'

type Props = { name: string; home?: boolean; retry?: () => Promise<void>; children: ReactNode }

// A screen that throws while rendering keeps the app around it (item_464): the nav, the rail and a
// card with the error, a retry and a way home. Without it React unmounts the whole tree and the
// page goes blank with no nav. App keys it by path, so every page starts clean.
export class ScreenBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) {
    console.error(`nest: ${this.props.name} screen failed`, error)
    reportClientError({ kind: 'render', screen: this.props.name, message: error.message || String(error), stack: error.stack })
  }
  // Try again refetches first, so a throw on stale data does not come straight back.
  private again = async () => {
    try { await this.props.retry?.() } catch { /* the card stays readable; the render below retries anyway */ }
    this.setState({ error: null })
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const at = (error.stack ?? '').split('\n').find((l) => /at /.test(l))?.trim()
    return (
      <div className="screen" role="alert">
        <section className="pn card" aria-labelledby="sb">
          <div className="ph"><h1 id="sb" style={{ font: 'inherit' }}>{this.props.name} hit an error</h1></div>
          <div>{error.message || String(error)}</div>
          {at && <div className="dim">{at}</div>}
          <div className="btns">
            <button type="button" className="btn" onClick={() => void this.again()}>Try again</button>
            {!this.props.home && <Link href="/" className="btn">Back to Home</Link>}
          </div>
        </section>
      </div>
    )
  }
}
