import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { setClientErrorSink, type ClientError } from '../data/clientErrors'
import { ScreenBoundary } from './ScreenBoundary'

// No DOM in the test env: drive the boundary's own lifecycle by hand (item_464).
describe('ScreenBoundary (item_464)', () => {
  it('renders its screen while nothing throws', () => {
    expect(renderToStaticMarkup(<ScreenBoundary name="Ops"><p>ops body</p></ScreenBoundary>)).toContain('ops body')
  })
  it('turns a render throw into a readable card with a way home', () => {
    const b = new ScreenBoundary({ name: 'Ops', children: <p>ops body</p> })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('lanes is undefined'))
    const html = renderToStaticMarkup(<>{b.render()}</>)
    expect(html).toContain('Ops hit an error')
    expect(html).toContain('lanes is undefined')
    expect(html).toContain('href="/"')
    expect(html).toContain('Try again')
    expect(html).not.toContain('ops body')
  })
  it('drops the way home when Home itself failed', () => {
    const b = new ScreenBoundary({ name: 'Home', home: true, children: null })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('boom'))
    expect(renderToStaticMarkup(<>{b.render()}</>)).not.toContain('Back to Home')
  })

  afterEach(() => setClientErrorSink(null))
  it('Try again refetches, then clears the error so the screen renders again (item_380 AC1)', async () => {
    let fetched = 0
    const b = new ScreenBoundary({ name: 'Desk', retry: async () => { fetched++ }, children: <p>desk body</p> })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('boom'))
    b.setState = ((next: { error: Error | null }) => { b.state = { ...b.state, ...next } }) as typeof b.setState
    await (b as unknown as { again: () => Promise<void> }).again()
    expect(fetched).toBe(1)
    expect(b.state.error).toBeNull()
    expect(renderToStaticMarkup(<>{b.render()}</>)).toContain('desk body')
  })
  it('Try again still clears when the refetch fails', async () => {
    const b = new ScreenBoundary({ name: 'Desk', retry: async () => { throw new Error('offline') }, children: <p>desk body</p> })
    b.state = ScreenBoundary.getDerivedStateFromError(new Error('boom'))
    b.setState = ((next: { error: Error | null }) => { b.state = { ...b.state, ...next } }) as typeof b.setState
    await (b as unknown as { again: () => Promise<void> }).again()
    expect(b.state.error).toBeNull()
  })
  it('reports a render throw to core with its screen (item_380 AC2)', () => {
    const got: ClientError[] = []
    setClientErrorSink((ev) => { got.push(ev) })
    const b = new ScreenBoundary({ name: 'Desk', children: null })
    const quiet = console.error
    console.error = () => {}
    try { b.componentDidCatch(new Error('lanes is undefined')) } finally { console.error = quiet }
    expect(got).toHaveLength(1)
    expect(got[0]).toMatchObject({ kind: 'render', screen: 'Desk', message: 'lanes is undefined' })
  })
})
