import { Component, type ReactNode } from 'react'
import { Link } from '../router'

// A screen that throws while rendering keeps the app around it (item_464): the nav, the rail and a
// card with the error, a retry and a way home. Without it React unmounts the whole tree and the
// page goes blank with no nav. Key it by route so a new screen starts clean.
export class ScreenBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error(`nest: ${this.props.name} screen failed`, error) }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const at = (error.stack ?? '').split('\n').find((l) => /at /.test(l))?.trim()
    return (
      <div className="screen" role="alert">
        <section className="pn card" aria-labelledby="sb" style={{ maxWidth: 640 }}>
          <div className="ph"><h1 id="sb" style={{ font: 'inherit' }}>{this.props.name} hit an error</h1></div>
          <div>{error.message || String(error)}</div>
          {at && <div className="dim">{at}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={() => this.setState({ error: null })}>Try again</button>
            <Link href="/" className="btn">Back to Home</Link>
          </div>
        </section>
      </div>
    )
  }
}
